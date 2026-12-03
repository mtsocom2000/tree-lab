import { readFileSync } from 'node:fs';
import { loadArchetypes } from './coverage-util.mjs';

const MANIFEST = JSON.parse(readFileSync(new URL('../lib/tree-species.manifest.json', import.meta.url), 'utf8'));
const A = await loadArchetypes();
const hash32 = (str) => {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
};

const rows = Object.keys(MANIFEST.species).map((id) => {
  const cfg = A.config[id];
  const spec = MANIFEST.species[id];
  const seed = hash32(`111:${id}:0`);
  const t0 = A.build(id, 0, seed, 0);
  const t1 = A.build(id, 0, seed, 1);
  const t2 = A.build(id, 0, seed, 2);
  return {
    id,
    label: cfg.label,
    builder: cfg.topology.builder ?? 'default',
    cluster: cfg.foliage.clusterShape ?? '',
    status: spec?.status ?? '',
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
    cap1: spec?.triByLod?.['1'] ?? null,
    cap2: spec?.triByLod?.['2'] ?? null,
    heightRange: cfg.dimensions.heightRange,
    crownRange: cfg.dimensions.crownDiameterRange,
  };
});

console.log(JSON.stringify(rows, null, 2));
