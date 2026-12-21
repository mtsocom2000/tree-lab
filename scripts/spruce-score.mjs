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
import { summarise, verdict } from '../lib/tree-score-report.js';
import { leafBandStatus, branchZoneStats } from '../lib/tree-score-metrics.js';
import { serveLocalThree } from './local-three.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const configPath = join(ROOT, 'spruce.config.json');
const config = JSON.parse(readFileSync(configPath, 'utf8'));
const seeds = (arg('seeds', config.seeds.join(',')))
  .split(',').map(Number).filter((n) => Number.isFinite(n));
const base = arg('base', 'http://127.0.0.1:4100');
const outRoot = join(ROOT, arg('out', config.outDir || 'scoring-spruce'));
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
  await serveLocalThree(page, ROOT);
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
    await page.waitForFunction('window.__ready === true && window.__treeLab && window.__treeLab.lastBuild', { timeout: 180000 });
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

  const metrics = {
    variant: variant.id,
    label: variant.label,
    seed,
    provisional: true,
    fixed: { lod: 0, targetHeight, measureRes: res },
    build: { ...data.build, urlSeed: seed },
    morphology: null,
    spruce: data.build.spruceTopology || null,
    geometry: { ...data.geometry, leafBandCheck: leafBandStatus(data.geometry.leafBands) },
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

const fmt = (v, digits = 3) => (Number.isFinite(v) ? v.toFixed(digits) : '—');
const fmtInt = (v) => (Number.isFinite(v) ? String(Math.round(v)) : '—');
const pct = (v) => (Number.isFinite(v) ? `${(v * 100).toFixed(1)}%` : '—');
const list = (v) => (Array.isArray(v) ? v.map((x) => pct(x)).join(' / ') : '—');
const yes = (v) => (v ? '✓' : '✗');

function valuesOf(m) {
  const view = (name) => m.views[name];
  const worst = (key) => Math.max(...['front', 'side', 'back', 'top', 'quarter'].map((name) => view(name)[key]));
  const zones = m.spruce && m.spruce.tierDetails ? branchZoneStats(m.spruce.tierDetails) : null;
  const lm = zones && zones.lengthByZone.lowerMid;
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
    spruce: m.spruce,
    spruceZones: zones,
    spruceTopLengthRatio: zones && lm ? zones.lengthByZone.top / lm : null,
    spruceBaseLengthRatio: zones && lm ? zones.lengthByZone.base / lm : null,
  };
}

function sum(rows, keyFn, ruleKey) {
  return summarise(
    rows.map((r) => ({ seed: r.seed, value: keyFn(valuesOf(r.metrics)) })),
    config.thresholds && config.thresholds[ruleKey],
  );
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
  lines.push('| 指标 | 中位数 | min–max | 判定（worst） | 失败/警告 seed |');
  lines.push('|---|---:|---:|---|---|');
  const prov = (ruleKey, v) => {
    const r = config.thresholds && config.thresholds[ruleKey];
    return r && r.provisional ? `${v} (provisional)` : v;
  };
  const seedList = (s) => [...new Set([...s.failedSeeds, ...s.warnSeeds])].join(', ') || '—';
  const summaryRows = [
    ['冠径/H（几何）', sum(rows, (v) => v.crownOverHGeom, 'crownOverHGeom'), 'crownOverHGeom'],
    ['冠底/H（几何）', sum(rows, (v) => v.crownBaseGeom, 'crownBaseGeom'), 'crownBaseGeom'],
    ['冠径/H（可见）', sum(rows, (v) => v.crownOverHVisible), undefined],
    ['冠底/H（可见）', sum(rows, (v) => v.crownBaseVisible), undefined],
    ['冠层宽高比（正/侧）', sum(rows, (v) => v.crownAspectFront, 'crownAspectFrontSide'), 'crownAspectFrontSide'],
    ['俯视圆度', sum(rows, (v) => v.topRoundness, 'topRoundness'), 'topRoundness'],
    ['可见叶片覆盖 front', sum(rows, (v) => v.frontCoverage, 'visibleLeafCoverageFront'), 'visibleLeafCoverageFront'],
    ['可见叶片覆盖 top', sum(rows, (v) => v.topCoverage, 'visibleLeafCoverageTop'), 'visibleLeafCoverageTop'],
    ['叶卡包络覆盖 front', sum(rows, (v) => v.cardFront, 'cardEnvelopeCoverageFront'), 'cardEnvelopeCoverageFront'],
    ['叶卡包络覆盖 top', sum(rows, (v) => v.cardTop, 'cardEnvelopeCoverageTop'), 'cardEnvelopeCoverageTop'],
    ['最大内部空洞 worst', sum(rows, (v) => v.maxGapWorst, 'maxInteriorGap'), 'maxInteriorGap'],
    ['不对称度 front', sum(rows, (v) => v.asymFront, 'asymmetry'), 'asymmetry'],
    ['外缘可见枝干（含露出主干） worst', sum(rows, (v) => v.barkWorst, 'visibleBarkOuter'), 'visibleBarkOuter'],
    ['暗叶比例 worst', sum(rows, (v) => v.darkWorst, 'darkLeaf'), 'darkLeaf'],
    ['total tris', sum(rows, (v) => v.tris, 'totalTris'), 'totalTris'],
    ['页面异常', sum(rows, (v) => v.pageErrors, 'pageErrors'), 'pageErrors'],
  ];
  const hasSpruce = vs.some((v) => v.spruce);
  if (hasSpruce) {
    summaryRows.push(
      ['轮生层数', sum(rows, (v) => v.spruce?.tierCount, 'spruceTierCount'), 'spruceTierCount'],
      ['每层主枝数（均值）', sum(rows, (v) => v.spruce ? v.spruce.branchesPerTier.reduce((a, b) => a + b, 0) / Math.max(1, v.spruce.branchesPerTier.length) : null, 'spruceBranchesPerTier'), 'spruceBranchesPerTier'],
      ['层间距（均值 m）', sum(rows, (v) => {
        const ys = v.spruce?.tierYs || [];
        return ys.length > 1 ? (ys[ys.length - 1] - ys[0]) / (ys.length - 1) : null;
      }, 'spruceTierSpacing'), 'spruceTierSpacing'],
      ['DBH/H', sum(rows, (v) => v.spruce?.dbhOverH, 'spruceDbhOverH'), 'spruceDbhOverH'],
      ['顶段枝弦仰角均值 (°)', sum(rows, (v) => v.spruceZones?.pitchByZone.top, 'spruceTopPitch'), 'spruceTopPitch'],
      ['基部枝弦仰角均值 (°)', sum(rows, (v) => v.spruceZones?.pitchByZone.base, 'spruceBasePitch'), 'spruceBasePitch'],
      ['顶/中下枝长比', sum(rows, (v) => v.spruceTopLengthRatio, 'spruceTopLengthRatio'), 'spruceTopLengthRatio'],
      ['基部/中下枝长比', sum(rows, (v) => v.spruceBaseLengthRatio, 'spruceBaseLengthRatio'), 'spruceBaseLengthRatio'],
      ['球果数量（报告）', sum(rows, (v) => v.spruce?.coneCount, undefined), undefined],
    );
  }
  for (const [label, s, ruleKey] of summaryRows) {
    const f = label === 'total tris' || label === '页面异常' ? fmtInt : fmt;
    lines.push(`| ${label} | ${f(s.median)} | ${f(s.min)}–${f(s.max)} | ${prov(ruleKey, s.worst)} | ${seedList(s)} |`);
  }
  const bandFails = rows.filter((r) => !leafBandStatus(valuesOf(r.metrics).leafBands).ok).map((r) => r.seed);
  lines.push(`| 叶片高度分层 | — | — | ${bandFails.length ? 'fail' : 'pass'} | ${bandFails.join(', ') || '—'} |`);
  lines.push('');

  lines.push('### 逐 seed · 形态');
  lines.push('');
  lines.push('| seed | H | 冠径/H 几何 | 冠底/H 几何 | 冠径/H 可见 | 冠底/H 可见 | 正/侧宽高比 | 俯视圆度 | 叶片高度分层（底→顶） | 分层判定 |');
  lines.push('|---|---:|---:|---:|---:|---:|---:|---:|---|---|');
  for (const v of vs) {
    lines.push(`| ${v.seed} | ${fmt(v.actualH, 1)} m | ${fmt(v.crownOverHGeom)} | ${fmt(v.crownBaseGeom)} | ${fmt(v.crownOverHVisible)} | ${fmt(v.crownBaseVisible)} | ${fmt(v.crownAspectFront)} | ${fmt(v.topRoundness)} | ${list(v.leafBands)} | ${yes(leafBandStatus(v.leafBands).ok)} |`);
  }
  lines.push('');

  lines.push('### 逐 seed · 枝叶');
  lines.push('');
  lines.push('| seed | 可见覆盖 front | 可见覆盖 top | card front | card top | 最大空洞 | 不对称 front | 可见枝干（含露出主干） worst | 暗叶 worst |');
  lines.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|');
  for (const v of vs) {
    lines.push(`| ${v.seed} | ${pct(v.frontCoverage)} | ${pct(v.topCoverage)} | ${pct(v.cardFront)} | ${pct(v.cardTop)} | ${pct(v.maxGapWorst)} | ${fmt(v.asymFront)} | ${pct(v.barkWorst)} | ${pct(v.darkWorst)} |`);
  }
  lines.push('');

  if (hasSpruce) {
    lines.push('### 逐 seed · 云杉枝层与实际枝形');
    lines.push('');
    lines.push('| seed | 轮生层数 | 每层主枝 min/mean/max | 层间距 min/max (m) | DBH/H | 顶/基弦仰角 (°) | 顶/基部枝长比 | 球果 |');
    lines.push('|---|---:|---|---|---:|---|---|---:|');
    for (const v of vs) {
      const sp = v.spruce;
      if (!sp) continue;
      const b = sp.branchesPerTier || [];
      const ys = sp.tierYs || [];
      const gaps = ys.slice(1).map((y, i) => y - ys[i]);
      const mean = (arr) => arr.length ? arr.reduce((a, x) => a + x, 0) / arr.length : null;
      const z = v.spruceZones;
      lines.push(`| ${v.seed} | ${fmtInt(sp.tierCount)} | ${fmtInt(Math.min(...b))}/${fmt(mean(b))}/${fmtInt(Math.max(...b))} | ${fmt(Math.min(...gaps))}/${fmt(Math.max(...gaps))} | ${fmt(sp.dbhOverH, 4)} | ${fmt(z?.pitchByZone.top, 1)} / ${fmt(z?.pitchByZone.base, 1)} | ${fmt(v.spruceTopLengthRatio)} / ${fmt(v.spruceBaseLengthRatio)} | ${fmtInt(sp.coneCount)} |`);
    }
    lines.push('');
  }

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
    lines.push('云杉使用 builder 的轮生层统计（无 TreeIR）；几何/投影形态与枝层 gate 分列。');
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
  lines.push('# 云杉评分报告（Picea asperata）');
  lines.push('');
  lines.push(`- 生成时间：${meta.generatedAt}`);
  lines.push(`- 参考规格：\`${config.referenceSpec || 'N/A'}\``);
  lines.push(`- 变体标签：${config.variants.map((v) => v.label).join(' / ')}`);
  lines.push(`- seeds：${seeds.join(', ')}`);
  lines.push(`- LOD：0`);
  lines.push(`- 测量：${targetHeight} m 等比归一 / ${res}×${res}（预览 ${previewRes}）`);
  lines.push(`- 浏览器：${meta.browserVersion}`);
  lines.push('- 口径：形态 = 几何；枝叶 = alpha/card/class mask；渲染 = tris / mesh / draw calls / 异常。');
  lines.push('- **本报告没有加权总分。** `report` = 只记录不判定；`provisional` = 阈值尚未校准。');
  lines.push('- `draw calls` 来自 color pass 的 `renderer.info.render.calls`，包含阴影 pass；`可见 Mesh` 另列。');
  lines.push('');
  const vd = (value, key) => verdict(value, config.thresholds && config.thresholds[key]);
  for (const variant of config.variants) {
    const variantRows = rows.filter((r) => r.variant === variant.id);
    if (!variantRows.length) continue;
    lines.push(renderVariant(variantRows, variant));
    const allVerdicts = [];
    for (const r of variantRows) {
      const v = valuesOf(r.metrics);
      allVerdicts.push(vd(v.crownOverHGeom, 'crownOverHGeom'));
      allVerdicts.push(vd(v.crownBaseGeom, 'crownBaseGeom'));
      allVerdicts.push(vd(v.crownAspectFront, 'crownAspectFrontSide'));
      allVerdicts.push(vd(v.topRoundness, 'topRoundness'));
      allVerdicts.push(vd(v.darkWorst, 'darkLeaf'));
      allVerdicts.push(vd(v.tris, 'totalTris'));
      allVerdicts.push(vd(v.pageErrors, 'pageErrors'));
      allVerdicts.push(vd(v.frontCoverage, 'visibleLeafCoverageFront'));
      allVerdicts.push(vd(v.topCoverage, 'visibleLeafCoverageTop'));
      allVerdicts.push(vd(v.maxGapWorst, 'maxInteriorGap'));
      allVerdicts.push(vd(v.asymFront, 'asymmetry'));
      allVerdicts.push(vd(v.barkWorst, 'visibleBarkOuter'));
      allVerdicts.push(leafBandStatus(v.leafBands).ok ? 'pass' : 'fail');
      if (v.spruce) {
        allVerdicts.push(vd(v.spruce.tierCount, 'spruceTierCount'));
        allVerdicts.push(vd(v.spruce.branchesPerTier.reduce((a, b) => a + b, 0) / Math.max(1, v.spruce.branchesPerTier.length), 'spruceBranchesPerTier'));
        allVerdicts.push(vd((v.spruce.tierYs[v.spruce.tierYs.length - 1] - v.spruce.tierYs[0]) / Math.max(1, v.spruce.tierYs.length - 1), 'spruceTierSpacing'));
        allVerdicts.push(vd(v.spruce.dbhOverH, 'spruceDbhOverH'));
        allVerdicts.push(vd(v.spruceZones?.pitchByZone.top, 'spruceTopPitch'));
        allVerdicts.push(vd(v.spruceZones?.pitchByZone.base, 'spruceBasePitch'));
        allVerdicts.push(vd(v.spruceTopLengthRatio, 'spruceTopLengthRatio'));
        allVerdicts.push(vd(v.spruceBaseLengthRatio, 'spruceBaseLengthRatio'));
      }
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
