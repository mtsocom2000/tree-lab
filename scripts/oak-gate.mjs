#!/usr/bin/env node
/**
 * 橡树骨架回合门禁。
 *
 * 目的：每轮改完 TreeIR 后，先跑数值对照，再看截图；
 * 不再靠“看起来差不多”判断。视觉仍由四视图截图/人工复核，
 * 这里只负责能自动量化的部分。
 *
 * 用法：
 *   npm run gate:oak
 *   npm run gate:oak -- --form forked
 *   npm run gate:oak -- --json
 */
import { existsSync } from 'node:fs';
import '../lib/tree-skeleton.js';

const S = globalThis.DioramaTreeSkeleton;
const args = process.argv.slice(2);
const formArg = args.find((a) => a.startsWith('--form='))?.split('=')[1]
  || (args.includes('--form') ? args[args.indexOf('--form') + 1] : 'monopodial');
const jsonOnly = args.includes('--json');
const form = formArg === 'forked' ? 'forked' : formArg === 'open' ? 'open' : 'monopodial';

const ir = S.buildOakSkeleton({ height: 18, variant: 0, seed: 7, form });
const trunk = ir.axes[0];
const primary = ir.axes.filter((a) => a.order === 1);
const leaders = ir.axes.filter((a) => a.isLeader);
const byId = new Map(ir.axes.map((a) => [a.id, a]));

function atHeight(axis, y) {
  const t = Math.max(0, Math.min(1, y / 18));
  for (let i = 1; i < axis.nodes.length; i++) {
    const a = axis.nodes[i - 1];
    const b = axis.nodes[i];
    if (t <= b.t) {
      const k = (t - a.t) / Math.max(1e-9, b.t - a.t);
      return a.radius + (b.radius - a.radius) * k;
    }
  }
  return axis.nodes[axis.nodes.length - 1].radius;
}

function diameterRatio(b) {
  return b.pipeParentR ? b.r0 / b.pipeParentR : null;
}

function taper(b) {
  return b.r0 ? b.r1 / b.r0 : null;
}

const heights = primary.map((b) => b.originNodeT).sort((a, b) => a - b);
const gaps = heights.slice(1).map((t, i) => t - heights[i]);
const maxH = Math.max(...ir.axes.flatMap((a) => a.nodes.map((n) => n.pos.y)));
const crownRadius = Math.max(...ir.axes.flatMap((a) => a.nodes.map((n) => Math.hypot(n.pos.x, n.pos.z))));
const dbh = 2 * atHeight(trunk, 1.3);
const orderCounts = {};
for (const a of ir.axes) orderCounts[a.order] = (orderCounts[a.order] || 0) + 1;

const refs = {
  reference: 'reference/Quercus_robur-oak-reference.png',
  branchReference: 'reference/Quercus_robur-oak-branch-reference.jpg',
  measurements: 'docs/oak-skeleton-measurements.md',
  morphology: 'docs/oak-branch-morphology-study.md',
};
const referenceOk = Object.values(refs).every((f) => existsSync(new URL(`../${f}`, import.meta.url)));

const metrics = {
  form,
  height: ir.height,
  trunkTermination: +trunk.nodes[trunk.nodes.length - 1].t.toFixed(3),
  trunkLength: +trunk.length.toFixed(2),
  dbh: +dbh.toFixed(3),
  dbhOverHeight: +(dbh / ir.height).toFixed(4),
  maxHeight: +maxH.toFixed(2),
  crownDiameter: +(crownRadius * 2).toFixed(2),
  crownOverHeight: +((crownRadius * 2) / ir.height).toFixed(4),
  primaryCount: primary.length,
  leaderCount: leaders.length,
  leaderParents: leaders.map((l) => l.parentId),
  primaryOrigins: heights.map((t) => +t.toFixed(3)),
  primaryGapMax: gaps.length ? +Math.max(...gaps).toFixed(3) : 0,
  primaryDiameterRatio: primary.map((b) => +diameterRatio(b).toFixed(3)),
  primaryTaper: primary.map((b) => +taper(b).toFixed(3)),
  axes: ir.axes.length,
  orderCounts,
  leafAttachPoints: ir.leafAttachPoints.length,
  referenceFiles: referenceOk,
};

const checks = [];
const check = (name, ok, detail) => checks.push({ name, ok, detail });

if (form === 'monopodial') {
  check('trunk 到冠顶', metrics.trunkTermination >= 0.90, `${metrics.trunkTermination}H`);
  check('无 co-dominant leader', metrics.leaderCount === 0, `${metrics.leaderCount} leaders`);
  check('一级主枝 6–7 根', metrics.primaryCount >= 6 && metrics.primaryCount <= 7, `${metrics.primaryCount}`);
} else if (form === 'forked') {
  check('trunk 低分叉', metrics.trunkTermination >= 0.55 && metrics.trunkTermination <= 0.65, `${metrics.trunkTermination}H`);
  check('leader 3–5 条', metrics.leaderCount >= 3 && metrics.leaderCount <= 5, `${metrics.leaderCount}`);
  check('一级主枝 4–7 根', metrics.primaryCount >= 4 && metrics.primaryCount <= 7, `${metrics.primaryCount}`);
  check('leader 不挂 trunk', leaders.every((l) => l.parentId !== 'trunk'), metrics.leaderParents.join(', '));
} else {
  check('open trunk 0.30–0.45H', metrics.trunkTermination >= 0.30 && metrics.trunkTermination <= 0.45, `${metrics.trunkTermination}H`);
  check('open leader 3–5 条', metrics.leaderCount >= 3 && metrics.leaderCount <= 5, `${metrics.leaderCount}`);
  check('open 一级主枝 3–4 根', metrics.primaryCount >= 3 && metrics.primaryCount <= 4, `${metrics.primaryCount}`);
  check('open leader 不挂 trunk', leaders.every((l) => l.parentId !== 'trunk'), metrics.leaderParents.join(', '));
}
check('DBH/H 0.045–0.065', metrics.dbhOverHeight >= 0.045 && metrics.dbhOverHeight <= 0.065, `${metrics.dbhOverHeight}`);
check('冠径/H 0.90–1.10', metrics.crownOverHeight >= 0.90 && metrics.crownOverHeight <= 1.10, `${metrics.crownOverHeight}`);
check('一级枝直径比 ≤0.58', metrics.primaryDiameterRatio.every((x) => x <= 0.58), metrics.primaryDiameterRatio.join(' / '));
check('一级枝锥度 0.25–0.38', metrics.primaryTaper.every((x) => x >= 0.25 && x <= 0.38), metrics.primaryTaper.join(' / '));
check('一级枝最大间距 ≤0.20H', metrics.primaryGapMax <= 0.20, `${metrics.primaryGapMax}H`);
check('枝级 ≥4', [0, 1, 2, 3, 4].every((o) => orderCounts[o] > 0), JSON.stringify(orderCounts));
check('骨架阶段无叶', metrics.leafAttachPoints === 0, `${metrics.leafAttachPoints}`);
check('TreeIR 合法', S.validateTreeIR(ir), 'ok');
check('参考图/量测文档存在', referenceOk, referenceOk ? '4/4' : 'missing');

const failed = checks.filter((c) => !c.ok);
if (jsonOnly) {
  console.log(JSON.stringify({ metrics, checks, failed: failed.length }, null, 2));
} else {
  console.log(`\n橡树骨架门禁 · form=${form} · seed=7 · H=${ir.height}m`);
  console.log('------------------------------------------------------------');
  for (const c of checks) console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.name}  (${c.detail})`);
  console.log('------------------------------------------------------------');
  console.log(JSON.stringify(metrics, null, 2));
  console.log(failed.length ? `\n${failed.length} 项未通过` : '\n全部通过');
}
process.exit(failed.length ? 1 : 0);
