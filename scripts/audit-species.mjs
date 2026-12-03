import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
const require = createRequire('/home/ubuntu/repos/rms-3d/tools/x.mjs');
const puppeteer = require('puppeteer');

const MANIFEST = JSON.parse(readFileSync(new URL('../lib/tree-species.manifest.json', import.meta.url), 'utf8'));
const IDS = ['spruce', 'weeping', 'twisted_pine', 'masson_pine', 'oil_pine', 'palm', 'crown_birch', 'banyan', 'crown_oak', 'crown_camphor', 'crown_camphor_hero', 'bamboo'];
const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.goto('http://127.0.0.1:4100/index.html?species=spruce', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction('window.__treeLab', { timeout: 60000 });

const rows = await page.evaluate((ids) => ids.map((id) => {
  const A = window.__treeLab.Arche;
  const cfg = A.config[id];
  const hash32 = (str) => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  const seed = hash32(`111:${id}:0`);
  const t0 = A.build(id, 0, seed, 0);
  const t1 = A.build(id, 0, seed, 1);
  const t2 = A.build(id, 0, seed, 2);
  return {
    id,
    label: cfg.label,
    builder: cfg.topology.builder ?? 'default',
    cluster: cfg.foliage.clusterShape ?? '',
    status: (window.__MANIFEST_STATUS && window.__MANIFEST_STATUS[id]) || '',
    variants: cfg.variants ?? 3,
    budget: cfg.budgetMax,
    height: +t0.height.toFixed(1),
    crown: +(t0.crownRadius * 2).toFixed(1),
    tris0: Math.round(t0.tris),
    tris1: Math.round(t1.tris),
    tris2: Math.round(t2.tris),
    ratio1: +(t1.tris / Math.max(1, t0.tris)).toFixed(3),
    ratio2: +(t2.tris / Math.max(1, t0.tris)).toFixed(3),
    bark0: Math.round(t0.bark.attributes.position.count / 3),
    leaf0: Math.round(t0.leaf.attributes.position.count / 3),
    heightRange: cfg.dimensions.heightRange,
    crownRange: cfg.dimensions.crownDiameterRange,
  };
}), IDS);
for (const r of rows) {
  r.cap1 = MANIFEST.species[r.id]?.triByLod?.['1'] ?? null;
  r.cap2 = MANIFEST.species[r.id]?.triByLod?.['2'] ?? null;
}

writeFileSync('/tmp/species-audit.json', JSON.stringify(rows, null, 2));
console.log(JSON.stringify(rows, null, 2));
await browser.close();
