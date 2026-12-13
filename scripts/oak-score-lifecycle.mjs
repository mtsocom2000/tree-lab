#!/usr/bin/env node
/**
 * 页内评分生命周期 smoke：
 * - 正常调用后 scale/可见性/材质/背景/override 全部恢复；
 * - 连续两次调用指标一致；
 * - 强制 setup 抛错后仍能恢复（finally 覆盖 setup）。
 *
 * 用法：node scripts/oak-score-lifecycle.mjs [--module path/to/tree-score.js]
 */
import { readFileSync } from 'node:fs';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { serveLocalThree } from './local-three.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const modulePath = arg('module', 'lib/tree-score.js');
const base = arg('base', 'http://127.0.0.1:4100');

function findChrome() {
  if (process.env.PUPPETEER_EXECUTABLE_PATH) return process.env.PUPPETEER_EXECUTABLE_PATH;
  return [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  ].find((p) => existsSync(p)) || null;
}

const browser = await puppeteer.launch({
  headless: true,
  ...(findChrome() ? { executablePath: findChrome() } : { channel: 'chrome' }),
  args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage();
await serveLocalThree(page, ROOT);
let failed = false;
const loadPage = async () => {
  await page.goto(`${base}/?species=crown_oak_open&seed=1&lod=0`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction('window.__ready === true && window.__treeLab && window.__treeLab.lastBuild', { timeout: 90000 });
};
try {
  try {
    await loadPage();
  } catch {
    // unpkg 偶尔慢；再给一次干净加载。
    await loadPage();
  }
  await page.addScriptTag({ type: 'module', content: readFileSync(modulePath, 'utf8') });
  await page.waitForFunction('typeof window.__treeScore === "function"', { timeout: 30000 });

  const before = await page.evaluate(() => {
    const tg = window.__treeLab.treeGroup;
    const root = tg.parent;
    const scene = window.__treeLab.scene;
    const meshes = tg.children.filter((c) => c.isMesh);
    const leaf = meshes.find((c) => ((c.material && c.material.alphaTest) || 0) > 0);
    const bark = meshes.find((c) => c !== leaf);
    window.__life = {
      scale: tg.scale.toArray(),
      bg: scene.background,
      barkMat: bark.material,
      leafMat: leaf.material,
      leafMap: leaf.material.map,
      children: root.children.filter((c) => c !== tg && c.visible),
    };
    return { scale: tg.scale.toArray(), children: window.__life.children.length, bark: !!bark, leaf: !!leaf, hasMap: !!(leaf.material && leaf.material.map) };
  });

  const first = await page.evaluate(() => window.__treeScore({ res: 512, previewRes: 128 }).then((r) => r.views.front.metrics));
  const restored1 = await page.evaluate(() => {
    const tg = window.__treeLab.treeGroup;
    const scene = window.__treeLab.scene;
    const meshes = tg.children.filter((c) => c.isMesh);
    const leaf = meshes.find((c) => ((c.material && c.material.alphaTest) || 0) > 0);
    const bark = meshes.find((c) => c !== leaf);
    return {
      scale: tg.scale.toArray(),
      childrenVisible: window.__life.children.every((c) => c.visible),
      bg: scene.background === window.__life.bg,
      override: scene.overrideMaterial,
      barkMat: bark.material === window.__life.barkMat,
      leafMat: leaf.material === window.__life.leafMat,
    };
  });

  const second = await page.evaluate(() => window.__treeScore({ res: 512, previewRes: 128 }).then((r) => r.views.front.metrics));
  const deterministic = Math.abs(first.visibleLeafCoverage - second.visibleLeafCoverage) < 1e-9;

  await page.evaluate(() => {
    const tg = window.__treeLab.treeGroup;
    const leaf = tg.children.filter((c) => c.isMesh).find((c) => ((c.material && c.material.alphaTest) || 0) > 0);
    leaf.material.map = { clone() { throw new Error('forced setup error'); } };
  });
  let forcedError = false;
  try {
    await page.evaluate(() => window.__treeScore({ res: 512, previewRes: 128 }));
  } catch {
    forcedError = true;
  }
  const restored2 = await page.evaluate(() => {
    const tg = window.__treeLab.treeGroup;
    const scene = window.__treeLab.scene;
    const meshes = tg.children.filter((c) => c.isMesh);
    const leaf = meshes.find((c) => ((c.material && c.material.alphaTest) || 0) > 0);
    const bark = meshes.find((c) => c !== leaf);
    const out = {
      scale: tg.scale.toArray(),
      childrenVisible: window.__life.children.every((c) => c.visible),
      bg: scene.background === window.__life.bg,
      override: scene.overrideMaterial,
      barkMat: bark.material === window.__life.barkMat,
      leafMat: leaf.material === window.__life.leafMat,
    };
    leaf.material.map = window.__life.leafMap;
    return out;
  });

  const sameScale = (a) => JSON.stringify(a) === JSON.stringify(before.scale);
  const clean = (r) => sameScale(r.scale) && r.childrenVisible && r.bg && r.override === null && r.barkMat && r.leafMat;
  const checks = {
    restoredAfterSuccess: clean(restored1),
    deterministic,
    forcedError,
    restoredAfterError: clean(restored2),
  };
  failed = !Object.values(checks).every(Boolean);
  console.log(JSON.stringify({ module: modulePath, before, checks, restored1, restored2, deterministic, forcedError }, null, 2));
} catch (err) {
  failed = true;
  console.error(err && err.stack ? err.stack : err);
} finally {
  await browser.close();
}
process.exitCode = failed ? 1 : 0;
