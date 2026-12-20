#!/usr/bin/env node
/**
 * 云杉 LOD 轮廓门禁：5 seeds × LOD0/1/2，只用 leaf alpha mask 比较轮廓 IoU、
 * 可见叶覆盖比与 bbox 宽高比；card 不参与判定。
 *
 * 用法：
 *   npm run dev  # 另一个终端，4100 端口
 *   node scripts/spruce-lod-gate.mjs
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { bboxNormalizedMaskIoU } from '../lib/tree-score-metrics.js';
import { serveLocalThree } from './local-three.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const config = JSON.parse(readFileSync(join(ROOT, 'spruce.config.json'), 'utf8'));
const checks = config.lodChecks;
const floors = config.lodFloors;
const seeds = arg('seeds', config.seeds.join(',')).split(',').map(Number).filter(Number.isFinite);
const base = arg('base', 'http://127.0.0.1:4100');
const outRoot = join(ROOT, arg('out', config.outDir || 'scoring-spruce'));
const imgDir = join(outRoot, 'lod');
mkdirSync(imgDir, { recursive: true });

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

function writeDataUrl(path, dataUrl) {
  const b64 = String(dataUrl).split(',')[1];
  if (b64) writeFileSync(path, Buffer.from(b64, 'base64'));
}

function effectiveRules() {
  const violations = [];
  const minOf = (obj, lod) => obj && obj[String(lod)];
  const front = {}, top = {}, aspect = {};
  const coverage = {};
  for (const lod of checks.lods) {
    front[lod] = Math.max(minOf(checks.frontIouMin, lod) ?? 0, minOf(floors.frontIouMin, lod) ?? 0);
    if ((minOf(checks.frontIouMin, lod) ?? 0) < (minOf(floors.frontIouMin, lod) ?? 0) - 1e-9) violations.push(`L${lod} frontIouMin 低于底线`);
    top[lod] = Math.max(minOf(checks.topIouMin, lod) ?? 0, minOf(floors.topIouMin, lod) ?? 0);
    if ((minOf(checks.topIouMin, lod) ?? 0) < (minOf(floors.topIouMin, lod) ?? 0) - 1e-9) violations.push(`L${lod} topIouMin 低于底线`);
    const c = minOf(checks.leafCoverageRatio, lod) || [0, Infinity];
    const f = minOf(floors.leafCoverageRatio, lod) || [0, Infinity];
    if (c[0] < f[0] - 1e-9 || c[1] > f[1] + 1e-9) violations.push(`L${lod} leafCoverageRatio 超出允许校准范围`);
    coverage[lod] = [Math.max(c[0], f[0]), Math.min(c[1], f[1])];
    const am = minOf(checks.bboxAspectDeltaMax, lod) ?? Infinity;
    const af = minOf(floors.bboxAspectDeltaMax, lod) ?? Infinity;
    aspect[lod] = Math.min(am, af);
    if (am > af + 1e-9) violations.push(`L${lod} bboxAspectDeltaMax 超过允许上限`);
  }
  return { front, top, coverage, aspect, violations };
}

async function decodeLeafMask(page, dataUrl, res) {
  const dim = Math.round(res / 2);
  const arr = await page.evaluate(async ({ url, dim }) => {
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = dim; c.height = dim;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0, dim, dim);
    const d = g.getImageData(0, 0, dim, dim).data;
    const out = new Uint8Array(dim * dim);
    for (let i = 0; i < dim * dim; i++) {
      out[i] = d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2] > 60 ? 1 : 0;
    }
    return Array.from(out);
  }, { url: dataUrl, dim });
  return { mask: Uint8Array.from(arr), width: dim, height: dim, scale: dim / res };
}

const browser = await puppeteer.launch({
  headless: true,
  executablePath: findChrome() || undefined,
  channel: findChrome() ? undefined : 'chrome',
  args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
});

let exitCode = 0;
try {
  const rules = effectiveRules();
  const records = [];
  const score = async (seed, lod) => {
    const page = await browser.newPage();
    await serveLocalThree(page, ROOT);
    await page.setViewport({ width: 1200, height: 800, deviceScaleFactor: 1 });
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(String(e)));
    await page.goto(`${base}/?species=spruce&seed=${seed}&lod=${lod}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction('window.__ready === true && window.__treeLab && window.__treeLab.lastBuild', { timeout: 180000 });
    await page.addScriptTag({ type: 'module', content: readFileSync(join(ROOT, 'lib/tree-score.js'), 'utf8') });
    await page.waitForFunction('typeof window.__treeScore === "function"', { timeout: 30000 });
    const data = await page.evaluate((opts) => window.__treeScore(opts), {
      targetHeight: checks.targetHeight, res: checks.res, previewRes: checks.previewRes,
    });
    const out = { lod, views: {}, pageErrors };
    for (const view of ['front', 'top']) {
      const passes = data.views[view];
      const box = passes.metrics.leafMaskBBox;
      const decoded = await decodeLeafMask(page, passes.leaf, checks.res);
      const maskBox = {
        minX: box.minX * decoded.scale, minY: box.minY * decoded.scale,
        width: box.width * decoded.scale, height: box.height * decoded.scale,
        maxX: (box.minX + box.width) * decoded.scale, maxY: (box.minY + box.height) * decoded.scale,
      };
      out.views[view] = {
        mask: decoded.mask, width: decoded.width, height: decoded.height,
        bbox: maskBox,
        color: data.views[view].color,
        metrics: {
          visibleLeafCoverage: passes.metrics.visibleLeafCoverage,
          crownAspect: passes.metrics.crownAspect,
          leafMaskBBox: box,
        },
      };
    }
    out.build = data.build;
    out.tris = data.geometry.tris;
    await page.close();
    return out;
  };

  for (const seed of seeds) {
    const byLod = {};
    for (const lod of [0, ...checks.lods]) byLod[lod] = await score(seed, lod);
    for (const view of ['front', 'top']) {
      for (const lod of [0, ...checks.lods]) {
        writeDataUrl(join(imgDir, `seed-${seed}-lod${lod}-${view}.png`), byLod[lod].views[view].color);
      }
    }
    const baseL0 = byLod[0];
    for (const lod of checks.lods) {
      const cur = byLod[lod];
      const result = { seed, lod, views: {}, pass: true, tris: cur.tris, pageErrors: cur.pageErrors };
      for (const view of ['front', 'top']) {
        const a = baseL0.views[view], b = cur.views[view];
        const iou = bboxNormalizedMaskIoU(a.mask, a.width, a.height, a.bbox, b.mask, b.bbox);
        const aspectA = a.bbox.height > 0 ? a.bbox.width / a.bbox.height : 0;
        const aspectB = b.bbox.height > 0 ? b.bbox.width / b.bbox.height : 0;
        const aspectDelta = aspectA > 1e-6 ? Math.abs(aspectB - aspectA) / aspectA : 1;
        const covRatio = a.metrics.visibleLeafCoverage > 1e-6
          ? b.metrics.visibleLeafCoverage / a.metrics.visibleLeafCoverage : 0;
        const iouMin = view === 'front' ? rules.front[lod] : rules.top[lod];
        const covRange = rules.coverage[lod];
        const checksOut = {
          silhouetteIou: { value: iou, min: iouMin, ok: iou >= iouMin },
          leafCoverageRatio: { value: covRatio, range: covRange, ok: covRatio >= covRange[0] && covRatio <= covRange[1] },
          bboxAspectDelta: { value: aspectDelta, max: rules.aspect[lod], ok: aspectDelta <= rules.aspect[lod] },
        };
        if (!checksOut.silhouetteIou.ok || !checksOut.leafCoverageRatio.ok || !checksOut.bboxAspectDelta.ok) result.pass = false;
        result.views[view] = checksOut;
      }
      if (cur.pageErrors.length) result.pass = false;
      records.push(result);
    }
  }
  if (rules.violations.length) exitCode = 1;
  if (records.some((r) => !r.pass)) exitCode = 1;

  const meta = {
    generatedAt: new Date().toISOString(),
    base, seeds, checks, floors, effective: rules,
    browserVersion: await browser.version(),
    records,
  };
  writeFileSync(join(outRoot, 'lod-gate.json'), JSON.stringify(meta, null, 2));

  const lines = ['# 云杉 LOD 轮廓门禁报告', ''];
  lines.push(`- 生成时间：${meta.generatedAt}`);
  lines.push(`- seeds：${seeds.join(', ')}`);
  lines.push(`- 口径：只使用 leaf alpha mask；按各自 bbox 重采样 64×64 后比较轮廓 IoU；覆盖比用 visibleLeafCoverage；bbox 宽高比为可见叶 bbox 的宽/高。`);
  lines.push(`- 目标：${JSON.stringify(checks)}`);
  lines.push(`- 硬底线：${JSON.stringify(floors)}`);
  lines.push(`- 配置违规：${rules.violations.length ? rules.violations.join('；') : '无'}`);
  lines.push('');
  lines.push('| seed | LOD | front IoU | top IoU | front 覆盖比 | top 覆盖比 | front 宽高偏差 | top 宽高偏差 | tris | 判定 |');
  lines.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|---|');
  for (const r of records) {
    const f = r.views.front, t = r.views.top;
    lines.push(`| ${r.seed} | L${r.lod} | ${f.silhouetteIou.value.toFixed(3)} (≥${f.silhouetteIou.min}) | ${t.silhouetteIou.value.toFixed(3)} (≥${t.silhouetteIou.min}) | ${f.leafCoverageRatio.value.toFixed(2)} | ${t.leafCoverageRatio.value.toFixed(2)} | ${(f.bboxAspectDelta.value * 100).toFixed(1)}% | ${(t.bboxAspectDelta.value * 100).toFixed(1)}% | ${r.tris} | ${r.pass ? 'pass' : 'fail'} |`);
  }
  lines.push('', '## 三档对照图', '');
  for (const seed of seeds) {
    lines.push(`**seed ${seed}**`, '');
    lines.push('<table><tr><th>LOD</th><th>front</th><th>top</th></tr>');
    for (const lod of [0, ...checks.lods]) {
      lines.push(`<tr><td>L${lod}</td><td><img src="lod/seed-${seed}-lod${lod}-front.png" width="150"></td><td><img src="lod/seed-${seed}-lod${lod}-top.png" width="150"></td></tr>`);
    }
    lines.push('</table>', '');
  }
  writeFileSync(join(outRoot, 'lod-report.md'), lines.join('\n'));
  console.log(`lod gate: ${records.filter((r) => r.pass).length}/${records.length} pass -> ${join(outRoot, 'lod-report.md')}`);
} finally {
  await browser.close();
}
process.exitCode = exitCode;
