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
    writeFileSync(join(outRoot, 'run.json'), JSON.stringify({
      generatedAt: new Date().toISOString(),
      base, seeds, targetHeight, res,
      rows: rows.map((r) => ({ variant: r.variant, seed: r.seed, dir: r.dir })),
    }, null, 2));
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exitCode = 1;
});
