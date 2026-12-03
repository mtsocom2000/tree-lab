import { readFileSync } from 'node:fs';
import { coverageOfGeos, loadArchetypes } from './coverage-util.mjs';

// LOD 覆盖率诊断：把叶几何正交投影到 front/side/top，栅格化后算覆盖面积。
// 纯 Node 运行，不依赖 Puppeteer 与固定本机路径。
const MANIFEST = JSON.parse(readFileSync(new URL('../lib/tree-species.manifest.json', import.meta.url), 'utf8'));
const A = await loadArchetypes();
const hash32 = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
};

const rows = Object.keys(MANIFEST.species).map((id) => {
  const seed = hash32(`111:${id}:0`);
  const outs = [0, 1, 2].map((lod) => A.build(id, 0, seed, lod));
  const H = outs[0].height;
  const R = outs[0].crownRadius * 1.05;
  const cov = outs.map((t) => coverageOfGeos([t.leaf, t.willow].filter(Boolean), H, R, 96));
  return {
    id,
    c0: +cov[0].toFixed(3),
    c1: +cov[1].toFixed(3),
    c2: +cov[2].toFixed(3),
    r1: +(cov[1] / Math.max(1e-6, cov[0])).toFixed(2),
    r2: +(cov[2] / Math.max(1e-6, cov[0])).toFixed(2),
  };
});

console.log(JSON.stringify(rows, null, 2));
