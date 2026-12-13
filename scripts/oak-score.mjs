#!/usr/bin/env node
/**
 * 橡树评分 runner：驱动 index.html，调用页内 __treeScore，写 PNG/JSON。
 *
 * 用法：
 *   npm run dev                     # 另一个终端
 *   node scripts/oak-score.mjs --seeds 1
 *   node scripts/oak-score.mjs       # 用 scoring.config.json 的 seeds
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { morphologyFromIR } from '../lib/tree-score-morphology.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const configPath = join(ROOT, 'scoring.config.json');
const config = JSON.parse(readFileSync(configPath, 'utf8'));
const seeds = (arg('seeds', config.seeds.join(',')))
  .split(',').map(Number).filter((n) => Number.isFinite(n));
const base = arg('base', 'http://127.0.0.1:4100');
const outRoot = join(ROOT, arg('out', config.outDir || 'scoring'));
const targetHeight = Number(arg('target-height', config.targetHeight || 18));
const res = Number(arg('res', config.measureRes || 2048));
const previewRes = Number(arg('preview-res', config.previewRes || 512));

function findChrome() {
  if (process.env.PUPPETEER_EXECUTABLE_PATH) return process.env.PUPPETEER_EXECUTABLE_PATH;
  const candidates = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  ];
  return candidates.find((p) => existsSync(p)) || null;
}

async function launch() {
  const executablePath = findChrome();
  const options = {
    headless: true,
    args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
  };
  if (executablePath) options.executablePath = executablePath;
  else options.channel = 'chrome';
  console.log('browser', executablePath || 'channel:chrome');
  return puppeteer.launch(options);
}

function writeDataUrl(path, dataUrl) {
  const base64 = String(dataUrl).split(',')[1];
  if (!base64) return false;
  writeFileSync(path, Buffer.from(base64, 'base64'));
  return true;
}

async function scoreOne(browser, variant, seed) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1600, height: 1000, deviceScaleFactor: 1 });
  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300));
  });

  const url = `${base}/?species=${encodeURIComponent(variant.id)}&seed=${seed}&lod=0`;
  console.log('goto', url);
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  try {
    await page.waitForFunction('window.__ready === true && window.__treeLab && window.__treeLab.lastBuild', { timeout: 60000 });
  } catch (err) {
    console.log('page errors', pageErrors, consoleErrors.filter((e) => !e.includes('favicon.ico')));
    throw err;
  }

  const dir = join(outRoot, variant.id, `seed-${seed}`);
  mkdirSync(join(dir, 'color'), { recursive: true });
  mkdirSync(join(dir, 'mask'), { recursive: true });
  const quad = await page.$('#quad');
  if (quad) await quad.screenshot({ path: join(dir, 'page.png') });

  const moduleText = readFileSync(join(ROOT, 'lib/tree-score.js'), 'utf8');
  await page.addScriptTag({ type: 'module', content: moduleText });
  await page.waitForFunction('typeof window.__treeScore === "function"', { timeout: 30000 });
  const data = await page.evaluate(
    (opts) => window.__treeScore(opts),
    { targetHeight, res, previewRes },
  );

  for (const [view, passes] of Object.entries(data.views)) {
    writeDataUrl(join(dir, 'color', `${view}.png`), passes.color);
    for (const pass of ['card', 'leaf', 'bark', 'class']) {
      writeDataUrl(join(dir, 'mask', `${pass}-${view}.png`), passes[pass]);
    }
  }

  let morphology = null;
  if (data.build.oakSkeleton) {
    await import('../lib/tree-skeleton.js');
    const S = globalThis.DioramaTreeSkeleton;
    const ir = S.buildOakSkeleton({
      height: data.build.nominalHeight,
      variant: 0,
      seed: data.build.buildSeed,
      form: data.build.form,
    });
    morphology = morphologyFromIR(ir, data.build.form);
  }

  const metrics = {
    variant: variant.id,
    label: variant.label,
    seed,
    fixed: { lod: 0, targetHeight, measureRes: res },
    build: data.build,
    morphology,
    geometry: data.geometry,
    views: Object.fromEntries(Object.entries(data.views).map(([name, v]) => [name, v.metrics])),
    render: {
      pageErrors,
      // 预览页固定请求 /favicon.ico；Chrome 的控制台消息不带 URL，只能按已知 404 文本过滤。
      consoleErrors: consoleErrors.filter((e) => !e.includes('favicon.ico') && !e.includes('status of 404')),
    },
  };
  writeFileSync(join(dir, 'metrics.json'), JSON.stringify(metrics, null, 2));
  await page.close();
  return { metrics, dir };
}

const median = (values) => {
  const s = values.filter(Number.isFinite).slice().sort((a, b) => a - b);
  if (!s.length) return null;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const min = (values) => {
  const s = values.filter(Number.isFinite);
  return s.length ? Math.min(...s) : null;
};
const max = (values) => {
  const s = values.filter(Number.isFinite);
  return s.length ? Math.max(...s) : null;
};
const fmt = (v, digits = 3) => (Number.isFinite(v) ? v.toFixed(digits) : '—');
const fmtInt = (v) => (Number.isFinite(v) ? String(Math.round(v)) : '—');
const pct = (v) => (Number.isFinite(v) ? `${(v * 100).toFixed(1)}%` : '—');
const list = (v) => (Array.isArray(v) ? v.map((x) => pct(x)).join(' / ') : '—');
const yes = (v) => (v ? '✓' : '✗');

function valuesOf(m) {
  const view = (name) => m.views[name];
  const worst = (key) => Math.max(...['front', 'side', 'top', 'quarter'].map((name) => view(name)[key]));
  return {
    seed: m.seed,
    actualH: m.geometry.actualH,
    crownOverHGeom: m.geometry.actualH ? m.geometry.crownDiameterGeom / m.geometry.actualH : null,
    crownBaseGeom: m.geometry.crownBaseGeom,
    crownOverHVisible: m.views.front.crownDiameterVisible,
    crownBaseVisible: m.views.front.crownBaseVisible,
    crownAspectFront: m.views.front.crownAspect,
    topRoundness: m.views.top.crownAspect,
    frontCoverage: m.views.front.visibleLeafCoverage,
    topCoverage: m.views.top.visibleLeafCoverage,
    cardFront: m.views.front.cardEnvelopeCoverage,
    cardTop: m.views.top.cardEnvelopeCoverage,
    maxGapWorst: worst('maxInteriorGap'),
    asymFront: m.views.front.asymmetry,
    barkWorst: worst('visibleBarkOuter'),
    darkWorst: worst('darkLeaf'),
    tris: m.geometry.tris,
    meshes: m.geometry.visibleMeshCount,
    drawCalls: m.geometry.drawCalls,
    pageErrors: m.render.pageErrors.length,
    consoleErrors: m.render.consoleErrors.length,
    leafBands: m.geometry.leafBands,
    morphology: m.morphology,
  };
}

function verdict(value, key) {
  const rule = config.thresholds && config.thresholds[key];
  if (!rule || rule.report || !rule.pass) return 'report';
  if (!Number.isFinite(value)) return 'n/a';
  return value >= rule.pass[0] && value <= rule.pass[1] ? 'pass' : 'fail';
}

function summary(rows, keyFn, verdictKey) {
  const values = rows.map((r) => keyFn(valuesOf(r.metrics))).filter(Number.isFinite);
  return {
    median: median(values),
    min: min(values),
    max: max(values),
    verdict: verdictKey ? verdict(median(values), verdictKey) : 'report',
  };
}

function counts(verdicts) {
  const out = { report: 0, pass: 0, warn: 0, fail: 0, na: 0 };
  for (const v of verdicts) out[v] = (out[v] || 0) + 1;
  return out;
}

function renderVariant(rows, variant) {
  const vs = rows.map((r) => valuesOf(r.metrics));
  const morph = rows[0].metrics.morphology;
  const lines = [];
  lines.push(`## ${variant.label}（${variant.id}）`);
  lines.push('');
  lines.push('### 汇总（中位数 / min–max）');
  lines.push('');
  lines.push('| 指标 | 中位数 | min–max | 判定 |');
  lines.push('|---|---:|---:|---|');
  const summaryRows = [
    ['冠径/H（几何）', summary(rows, (v) => v.crownOverHGeom, 'crownOverHGeom')],
    ['冠底/H（几何）', summary(rows, (v) => v.crownBaseGeom, 'crownBaseGeom')],
    ['冠径/H（可见）', summary(rows, (v) => v.crownOverHVisible)],
    ['冠底/H（可见）', summary(rows, (v) => v.crownBaseVisible)],
    ['冠层宽高比（正/侧）', summary(rows, (v) => v.crownAspectFront, 'crownAspectFrontSide')],
    ['俯视圆度', summary(rows, (v) => v.topRoundness, 'topRoundness')],
    ['可见叶片覆盖 front', summary(rows, (v) => v.frontCoverage, 'visibleLeafCoverageFront')],
    ['可见叶片覆盖 top', summary(rows, (v) => v.topCoverage, 'visibleLeafCoverageTop')],
    ['叶卡包络覆盖 front', summary(rows, (v) => v.cardFront, 'cardEnvelopeCoverageFront')],
    ['叶卡包络覆盖 top', summary(rows, (v) => v.cardTop, 'cardEnvelopeCoverageTop')],
    ['最大内部空洞 worst', summary(rows, (v) => v.maxGapWorst, 'maxInteriorGap')],
    ['不对称度 front', summary(rows, (v) => v.asymFront, 'asymmetry')],
    ['外缘可见枝干 worst', summary(rows, (v) => v.barkWorst, 'visibleBarkOuter')],
    ['暗叶比例 worst', summary(rows, (v) => v.darkWorst, 'darkLeaf')],
    ['total tris', summary(rows, (v) => v.tris, 'totalTris')],
    ['页面异常', summary(rows, (v) => v.pageErrors, 'pageErrors')],
  ];
  for (const [label, s] of summaryRows) {
    const f = label === 'total tris' || label === '页面异常' ? fmtInt : fmt;
    lines.push(`| ${label} | ${f(s.median)} | ${f(s.min)}–${f(s.max)} | ${s.verdict} |`);
  }
  lines.push('');

  lines.push('### 逐 seed · 形态');
  lines.push('');
  lines.push('| seed | H | 冠径/H 几何 | 冠底/H 几何 | 冠径/H 可见 | 冠底/H 可见 | 正/侧宽高比 | 俯视圆度 | 叶片高度分层（底→顶） |');
  lines.push('|---|---:|---:|---:|---:|---:|---:|---:|---|');
  for (const v of vs) {
    lines.push(`| ${v.seed} | ${fmt(v.actualH, 1)} m | ${fmt(v.crownOverHGeom)} | ${fmt(v.crownBaseGeom)} | ${fmt(v.crownOverHVisible)} | ${fmt(v.crownBaseVisible)} | ${fmt(v.crownAspectFront)} | ${fmt(v.topRoundness)} | ${list(v.leafBands)} |`);
  }
  lines.push('');

  lines.push('### 逐 seed · 枝叶');
  lines.push('');
  lines.push('| seed | 可见覆盖 front | 可见覆盖 top | card front | card top | 最大空洞 | 不对称 front | 可见枝干 worst | 暗叶 worst |');
  lines.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|');
  for (const v of vs) {
    lines.push(`| ${v.seed} | ${pct(v.frontCoverage)} | ${pct(v.topCoverage)} | ${pct(v.cardFront)} | ${pct(v.cardTop)} | ${pct(v.maxGapWorst)} | ${fmt(v.asymFront)} | ${pct(v.barkWorst)} | ${pct(v.darkWorst)} |`);
  }
  lines.push('');

  lines.push('### 逐 seed · 渲染');
  lines.push('');
  lines.push('| seed | tris | 可见 Mesh | draw calls | page errors | console errors |');
  lines.push('|---|---:|---:|---:|---:|---:|');
  for (const v of vs) {
    lines.push(`| ${v.seed} | ${fmtInt(v.tris)} | ${fmtInt(v.meshes)} | ${fmtInt(v.drawCalls)} | ${fmtInt(v.pageErrors)} | ${fmtInt(v.consoleErrors)} |`);
  }
  lines.push('');

  if (morph) {
    lines.push('### open 主枝（只报告项 + gate 检查）');
    lines.push('');
    lines.push('| seed | 一级枝 | leader | trunk 终止 | 分层 low/mid/high | 仰角 low mean | 仰角 mid mean | 仰角 high mean | 方位最大间隔 | 长度 max/min |');
    lines.push('|---|---:|---:|---:|---|---:|---:|---:|---:|---:|');
    for (const r of rows) {
      const m = r.metrics.morphology;
      if (!m) continue;
      const elev = (layer) => (m.primaryElevationByLayer[layer].count ? `${fmt(m.primaryElevationByLayer[layer].mean)}°` : '—');
      lines.push(`| ${r.seed} | ${m.primaryCount} | ${m.leaderCount} | ${fmt(m.trunkTermination)}H | ${m.primaryLayerCounts.low}/${m.primaryLayerCounts.mid}/${m.primaryLayerCounts.high} | ${elev('low')} | ${elev('mid')} | ${elev('high')} | ${fmt(m.primaryAzimuthGaps.max)}° | ${fmt(m.primaryLengthRatio)} |`);
    }
    lines.push('');
    const checkNames = morph.checks.map((c) => c.name);
    lines.push('| gate 检查 | ' + rows.map((r) => `seed ${r.seed}`).join(' | ') + ' |');
    lines.push('|---|' + rows.map(() => '---').join('|') + '|');
    for (const name of checkNames) {
      const cells = rows.map((r) => {
        const c = r.metrics.morphology && r.metrics.morphology.checks.find((x) => x.name === name);
        return c ? yes(c.ok) : '—';
      });
      lines.push(`| ${name} | ${cells.join(' | ')} |`);
    }
    lines.push('');
  } else {
    lines.push('### 主枝');
    lines.push('');
    lines.push('球冠版没有 TreeIR；主枝分布项 `N/A`，仅报几何/投影形态。');
    lines.push('');
  }

  lines.push('### 四视图');
  lines.push('');
  for (const r of rows) {
    const rel = (p) => `${r.variant}/seed-${r.seed}/${p}`;
    lines.push(`**seed ${r.seed}**`);
    lines.push('');
    lines.push(`<table><tr>` +
      `<td><img src="${rel('color/front.png')}" width="240"><br>front</td>` +
      `<td><img src="${rel('color/side.png')}" width="240"><br>side</td>` +
      `<td><img src="${rel('color/top.png')}" width="240"><br>top</td>` +
      `<td><img src="${rel('color/quarter.png')}" width="240"><br>quarter</td>` +
      `</tr></table>`);
    lines.push('');
  }
  return lines.join('\n');
}

function renderReport(rows, meta) {
  const lines = [];
  lines.push('# 橡树评分报告');
  lines.push('');
  lines.push(`- 生成时间：${meta.generatedAt}`);
  lines.push(`- seeds：${seeds.join(', ')}`);
  lines.push(`- LOD：0`);
  lines.push(`- 测量：${targetHeight} m 等比归一 / ${res}×${res}（预览 ${previewRes}）`);
  lines.push(`- 浏览器：${meta.browserVersion}`);
  lines.push('- 口径：形态 = 几何 + TreeIR；枝叶 = alpha/card/class mask；渲染 = tris / mesh / draw calls / 异常。');
  lines.push('- **本报告没有加权总分。** `report` = 只记录不判定；`provisional` = 阈值尚未校准。');
  lines.push('- `draw calls` 来自 color pass 的 `renderer.info.render.calls`，包含阴影 pass；`可见 Mesh` 另列。');
  lines.push('');
  for (const variant of config.variants) {
    const variantRows = rows.filter((r) => r.variant === variant.id);
    if (!variantRows.length) continue;
    lines.push(renderVariant(variantRows, variant));
    const allVerdicts = [];
    for (const r of variantRows) {
      const v = valuesOf(r.metrics);
      allVerdicts.push(verdict(v.crownOverHGeom, 'crownOverHGeom'));
      allVerdicts.push(verdict(v.crownBaseGeom, 'crownBaseGeom'));
      allVerdicts.push(verdict(v.crownAspectFront, 'crownAspectFrontSide'));
      allVerdicts.push(verdict(v.topRoundness, 'topRoundness'));
      allVerdicts.push(verdict(v.darkWorst, 'darkLeaf'));
      allVerdicts.push(verdict(v.tris, 'totalTris'));
      allVerdicts.push(verdict(v.pageErrors, 'pageErrors'));
      allVerdicts.push(verdict(v.frontCoverage, 'visibleLeafCoverageFront'));
      allVerdicts.push(verdict(v.topCoverage, 'visibleLeafCoverageTop'));
      allVerdicts.push(verdict(v.maxGapWorst, 'maxInteriorGap'));
      allVerdicts.push(verdict(v.asymFront, 'asymmetry'));
      allVerdicts.push(verdict(v.barkWorst, 'visibleBarkOuter'));
      if (r.metrics.morphology) {
        for (const c of r.metrics.morphology.checks) allVerdicts.push(c.ok ? 'pass' : 'fail');
      }
    }
    const c = counts(allVerdicts);
    lines.push(`**${variant.label} 判定计数**：pass ${c.pass} / fail ${c.fail} / report ${c.report} / warn ${c.warn} / n/a ${c.na}`);
    lines.push('');
  }
  lines.push('## 人工复核');
  lines.push('');
  lines.push('- 看四视图：冠形、冠层空隙、枝端簇团、裸枝、暗叶。');
  lines.push('- `mask/card-*` 是叶卡包络；`mask/leaf-*` 是可见叶片 alpha；`mask/class-*` 是枝红/叶绿。');
  lines.push('- 暗叶比例只做同环境跨 seed 比较；不同 GPU/浏览器不直接比。');
  lines.push('');
  return lines.join('\n');
}

async function main() {
  const browser = await launch();
  try {
    const rows = [];
    for (const variant of config.variants) {
      for (const seed of seeds) {
        const { metrics, dir } = await scoreOne(browser, variant, seed);
        rows.push({ variant: variant.id, seed, dir, metrics });
        console.log(`${variant.id} seed=${seed} -> ${dir}`);
      }
    }
    const generatedAt = new Date().toISOString();
    const browserVersion = await browser.version();
    const meta = { generatedAt, browserVersion };
    writeFileSync(join(outRoot, 'run.json'), JSON.stringify({
      generatedAt, base, seeds, targetHeight, res, browserVersion,
      rows: rows.map((r) => ({ variant: r.variant, seed: r.seed, dir: r.dir })),
    }, null, 2));
    writeFileSync(join(outRoot, 'report.md'), renderReport(rows, meta));
    console.log(`report -> ${join(outRoot, 'report.md')}`);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exitCode = 1;
});
