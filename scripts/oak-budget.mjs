#!/usr/bin/env node
/**
 * 橡树骨架 tri 预算探测。
 *
 * 不是“越低越好”：细枝截面边数降到一定程度，覆盖率会明显掉，
 * 视觉上会从枝网变成线框。这里同时记录：
 *   - axes / tri
 *   - 三投影骨架覆盖率（coverageOfGeos）
 *
 * 用法：
 *   node scripts/oak-budget.mjs
 *   node scripts/oak-budget.mjs --form forked
 */
import { loadArchetypes } from './coverage-util.mjs';
import { coverageOfGeos } from './coverage-util.mjs';
import '../lib/tree-skeleton.js';

const form = process.argv.includes('--form=forked') || process.argv[process.argv.indexOf('--form') + 1] === 'forked'
  ? 'forked'
  : 'monopodial';
const A = await loadArchetypes();

const configs = [
  { name: 'original-7-7', sides: { 0: 8, 1: 7, 2: 7, 3: 7 } },
  { name: 'current-5-3', sides: { 0: 8, 1: 7, 2: 5, 3: 3 } },
  { name: 'mid-4-2', sides: { 0: 8, 1: 7, 2: 4, 3: 2 } },
  { name: 'low-4-2', sides: { 0: 6, 1: 5, 2: 4, 3: 2 } },
  { name: 'ultra-3-2', sides: { 0: 6, 1: 4, 2: 3, 3: 2 } },
];

const rows = [];
for (const cfg of configs) {
  const t0 = A.build('crown_oak', 0, 7, 0, {
    oakSkeleton: true,
    oakForm: form,
    oakSides: cfg.sides,
  });
  const tri = Math.round(t0.tris);
  const R = Math.max(1, t0.crownRadius);
  const cov = coverageOfGeos([t0.bark], t0.height, R, 72);
  rows.push({
    variant: cfg.name,
    form,
    tri,
    axes: globalThis.DioramaTreeSkeleton
      ? globalThis.DioramaTreeSkeleton.buildOakSkeleton({ height: 18, variant: 0, seed: 7, form }).axes.length
      : 0,
    coverage: +(cov * 100).toFixed(2),
    crown: +(t0.crownRadius * 2).toFixed(2),
    h: +t0.height.toFixed(2),
  });
}

console.log(JSON.stringify(rows, null, 2));
