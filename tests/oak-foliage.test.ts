import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';

let Arche: any;

beforeAll(async () => {
  (globalThis as any).THREE = THREE;
  for (const mod of [
    '../lib/tree-prng.js',
    '../lib/tree-primitives.js',
    '../lib/tree-skeleton.js',
    '../lib/tree-crown.js',
    '../lib/tree-archetypes.js',
  ]) {
    await import(/* @vite-ignore */ mod);
  }
  Arche = (globalThis as any).DioramaArchetypes.create(THREE);
});

function pointSegDist(p: any, a: any, b: any) {
  const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
  const apx = p.x - a.x, apy = p.y - a.y, apz = p.z - a.z;
  const denom = abx * abx + aby * aby + abz * abz || 1;
  const t = Math.max(0, Math.min(1, (apx * abx + apy * aby + apz * abz) / denom));
  return Math.hypot(apx - abx * t, apy - aby * t, apz - abz * t);
}

function axisPolylineDist(p: any, axis: any) {
  let min = Infinity;
  for (let i = 0; i < axis.nodes.length - 1; i++) {
    min = Math.min(min, pointSegDist(p, axis.nodes[i].pos, axis.nodes[i + 1].pos));
  }
  return min;
}

function triCount(geo: any) {
  return geo.getAttribute('position').count / 3;
}

describe('夏栎挂叶规划（FoliagePlan）', () => {
  it('第一批挂 Order 4，第二批按物种开关补 Order 3 外半段；叶量落 5.2–5.8 万', () => {
    const out = Arche.build('crown_oak', 0, 7, 0, { branchPart: true });
    const plan = out.foliagePlan;
    expect(plan).toBeTruthy();
    expect(out.stats.leafCards).toBeGreaterThanOrEqual(52000);
    expect(out.stats.leafCards).toBeLessThanOrEqual(58000);
    expect(out.stats.ordered4Cards).toBeGreaterThan(out.stats.ordered3Cards);
    expect(out.stats.ordered3Cards / out.stats.leafCards).toBeGreaterThanOrEqual(0.12);
    expect(out.stats.ordered3Cards / out.stats.leafCards).toBeLessThanOrEqual(0.22);
    expect(Arche.config.crown_oak.foliage.allowSubterminalFoliage).toBe(true);
  });

  it('线性叶卡压成阔叶水平叶扇：叶面法线朝上/朝外，不再 360° 绕枝裹管', () => {
    const out = Arche.build('crown_oak', 0, 20261105, 0);
    const lin = out.foliagePlan.attachments.filter((a: any) => a.axisOrder === 4 && a.t < 0.96);
    expect(lin.length).toBeGreaterThan(20000);
    const meanNy = lin.reduce((s: number, a: any) => s + a.normal.y, 0) / lin.length;
    const upFacing = lin.filter((a: any) => a.normal.y > 0.3).length / lin.length;
    const flat = lin.filter((a: any) => Math.abs(a.dir.y) < 0.5).length / lin.length;
    expect(meanNy).toBeGreaterThan(0.4);
    expect(upFacing).toBeGreaterThanOrEqual(0.7);
    expect(flat).toBeGreaterThanOrEqual(0.6);
  });

  it('外冠细梢改为梢端 8 叶扁圆盘簇生，叶卡重心移到 t≥0.30（消绿手指）', () => {
    const F = (globalThis as any).DioramaCrown.FOLIAGE;
    expect(F.o4tMin).toBeGreaterThanOrEqual(0.30);
    expect(F.rosettePerTip).toBeGreaterThanOrEqual(8);
    const out = Arche.build('crown_oak', 0, 20261105, 0);
    const rosettes = out.foliagePlan.attachments.filter((a: any) => a.axisOrder === 4 && a.t >= 0.97);
    expect(rosettes.length).toBeGreaterThanOrEqual(8000);
    // 簇生方向近似水平放射（扁圆盘），不再沿细梢轴向聚成绿手指。
    const flat = rosettes.filter((a: any) => Math.abs(a.dir.y) <= 0.25).length;
    expect(flat / rosettes.length).toBeGreaterThanOrEqual(0.7);
  });

  it('所有叶挂点都附着在真实 Order 4 或允许的 Order 3 外段上（距离枝轴 ≤ 阈值，无悬浮云团）', () => {
    const out = Arche.build('crown_oak', 0, 7, 0);
    const ir = out.treeIR;
    const byId = new Map(ir.axes.map((a: any) => [a.id, a]));
    for (const att of out.foliagePlan.attachments) {
      const axis = byId.get(att.axisId) as any;
      expect(axis, att.axisId).toBeTruthy();
      expect([3, 4]).toContain(att.axisOrder);
      if (att.axisOrder === 4) {
        expect(att.t).toBeGreaterThanOrEqual(0.30);
        expect(att.t).toBeLessThanOrEqual(1.0);
      } else {
        expect(att.t).toBeGreaterThanOrEqual(0.40);
        expect(att.t).toBeLessThanOrEqual(0.95);
      }
      const d = axisPolylineDist(att.pos, axis);
      expect(d, `${att.axisId} t=${att.t.toFixed(3)}`).toBeLessThanOrEqual(0.06);
    }
  });

  it('第三步：外层叶片更亮更暖黄绿，内膛保持较深绿的受光渐变', () => {
    const out = Arche.build('crown_oak', 0, 20261105, 0);
    const atts = out.foliagePlan.attachments;
    const mean = (list: any[]) => {
      const m = list.reduce((s, a) => ({
        r: s.r + a.color.r, g: s.g + a.color.g, b: s.b + a.color.b,
      }), { r: 0, g: 0, b: 0 });
      const n = Math.max(1, list.length);
      m.r /= n; m.g /= n; m.b /= n;
      return { ...m, lum: 0.2126 * m.r + 0.7152 * m.g + 0.0722 * m.b };
    };
    const outer = mean(atts.filter((a: any) => a.shellDepth < 0.15));
    const inner = mean(atts.filter((a: any) => a.shellDepth > 0.45));
    expect(outer.lum).toBeGreaterThan(inner.lum * 1.12);
    // G/R 越低越偏暖黄（外层 R 抬得比 G 多）；内膛 G/R 更高，保持深绿。
    expect(outer.g / outer.r).toBeLessThan(inner.g / inner.r);
  });

  it('每片/每簇叶尺寸严格在基准 28 cm 的 ±15% 内（杜绝 2× 拉伸）', () => {
    const out = Arche.build('crown_oak', 0, 7, 0);
    const base = out.foliagePlan.baseCardSize;
    expect(base).toBeCloseTo(0.28, 5);
    let min = Infinity, max = 0;
    for (const att of out.foliagePlan.attachments) {
      const k = att.size / base;
      expect(k).toBeGreaterThanOrEqual(0.85 - 1e-9);
      expect(k).toBeLessThanOrEqual(1.15 + 1e-9);
      expect(att.scale).toBeGreaterThanOrEqual(0.85 - 1e-9);
      expect(att.scale).toBeLessThanOrEqual(1.15 + 1e-9);
      min = Math.min(min, k);
      max = Math.max(max, k);
    }
    // 确实存在自然涨落，而不是全部死锁 1.0
    expect(max - min).toBeGreaterThan(0.08);
  });

  it('skeleton=1 模式（oakLeaf:false）输出 0 叶面', () => {
    const out = Arche.build('crown_oak', 0, 7, 0, { oakLeaf: false });
    expect(out.leaf.getAttribute('position').count).toBe(0);
    expect(out.stats.leafCards).toBe(0);
    expect(out.stats.leafTris).toBe(0);
    expect(triCount(out.bark)).toBeGreaterThan(25000);
  });
});

describe('夏栎 L0 面数预算与 L1/L2 同源代理', () => {
  it('L0 树皮 65–88k、叶 160–180k、整树 22.5–26.5 万 tris（<50 万上限）', () => {
    const t0 = Date.now();
    const out = Arche.build('crown_oak', 0, 7, 0);
    const elapsed = Date.now() - t0;
    const barkTri = triCount(out.bark);
    const leafTri = triCount(out.leaf);
    expect(barkTri).toBeGreaterThanOrEqual(65000);
    expect(barkTri).toBeLessThanOrEqual(88000);
    expect(leafTri).toBeGreaterThanOrEqual(160000);
    expect(leafTri).toBeLessThanOrEqual(180000);
    expect(barkTri + leafTri).toBe(out.tris);
    expect(out.tris).toBeGreaterThanOrEqual(225000);
    expect(out.tris).toBeLessThanOrEqual(265000);
    expect(elapsed).toBeLessThan(5000);
  });

  it('宽冠加厚层：seed 20261105 锁 56,000 卡、kY/kXZ≈1.0，总 tris 仍远低于 50 万', () => {
    const out = Arche.build('crown_oak', 0, 20261105, 0);
    expect(out.stats.leafCards).toBe(56000);
    expect(out.stats.leafTris).toBeGreaterThanOrEqual(160000);
    expect(out.stats.leafTris).toBeLessThanOrEqual(180000);
    expect(out.stats.barkTris).toBeGreaterThanOrEqual(65000);
    expect(out.stats.barkTris).toBeLessThanOrEqual(88000);
    expect(out.stats.leafTris + out.stats.barkTris).toBe(out.tris);
    expect(out.tris).toBeGreaterThanOrEqual(225000);
    expect(out.tris).toBeLessThanOrEqual(265000);
    expect(Math.abs(out.treeIR.normalization.kY - 1)).toBeLessThan(0.05);
    expect(Math.abs(out.treeIR.normalization.kXZ - 1)).toBeLessThan(0.10);
    // 上冠（≥0.8H）叶片占比充足，肩部不再是稀疏孤枝。
    let upper = 0;
    for (const a of out.foliagePlan.attachments) if (a.pos.y / out.treeIR.height >= 0.8) upper++;
    expect(upper / out.stats.leafCards).toBeGreaterThanOrEqual(0.12);
  });

  it('L1 ≤ 3000 tris、L2 ≤ 200 tris，且都保留树皮与叶片两个部件', () => {
    const l0 = Arche.build('crown_oak', 0, 7, 0);
    const l1 = Arche.build('crown_oak', 0, 7, 1);
    const l2 = Arche.build('crown_oak', 0, 7, 2);
    expect(l1.tris).toBeGreaterThan(20);
    expect(l1.tris).toBeLessThanOrEqual(3000);
    expect(l2.tris).toBeGreaterThan(8);
    expect(l2.tris).toBeLessThanOrEqual(200);
    expect(l2.tris).toBeLessThan(l1.tris);
    expect(l1.tris).toBeLessThan(l0.tris);
    for (const out of [l1, l2]) {
      expect(triCount(out.bark)).toBeGreaterThan(0);
      expect(triCount(out.leaf)).toBeGreaterThan(0);
    }
    // L1/L2 复用了同一份 TreeIR
    expect(l1.treeIR.axes.length).toBe(l0.treeIR.axes.length);
    expect(l2.treeIR.axes.length).toBe(l0.treeIR.axes.length);
  });

  it('branchPart 选挂叶最丰富的 Order 2 子树（主干加粗不把近景换成稀疏枝）', () => {
    const out = Arche.build('crown_oak', 0, 20261105, 0, { branchPart: true });
    const ir = out.treeIR;
    const root = ir.axes.find((a: any) => a.id === out.branchPart.axisId);
    expect(root.order).toBe(2);
    const byId = new Map(ir.axes.map((a: any) => [a.id, a]));
    const counts = new Map<string, number>();
    for (const att of out.foliagePlan.attachments) {
      let cur = byId.get(att.axisId) as any;
      while (cur && cur.order > 2) cur = byId.get(cur.parentId) as any;
      if (cur && cur.order === 2) counts.set(cur.id, (counts.get(cur.id) || 0) + 1);
    }
    const best = Math.max(...counts.values());
    expect(out.branchPart.stats.leafCards).toBe(best);
  });

  it('branchPart 是真实 Order 2 子树：只含该子树及其真实挂叶', () => {
    const out = Arche.build('crown_oak', 0, 7, 0, { branchPart: true });
    const part = out.branchPart;
    expect(part).toBeTruthy();
    const ir = out.treeIR;
    const root = ir.axes.find((a: any) => a.id === part.axisId);
    expect(root.order).toBe(2);
    const children = new Map<string, string[]>();
    for (const a of ir.axes) {
      if (!a.parentId) continue;
      if (!children.has(a.parentId)) children.set(a.parentId, []);
      children.get(a.parentId)!.push(a.id);
    }
    const expected = new Set<string>([root.id]);
    const queue = [root.id];
    while (queue.length) {
      const id = queue.pop()!;
      for (const c of children.get(id) || []) {
        expected.add(c);
        queue.push(c);
      }
    }
    expect(new Set(part.ids)).toEqual(expected);
    const expectedLeaves = out.foliagePlan.attachments.filter((a: any) => expected.has(a.axisId));
    expect(part.stats.leafCards).toBe(expectedLeaves.length);
    expect(part.stats.leafCards).toBeGreaterThan(20);
    expect(triCount(part.bark)).toBeGreaterThan(0);
    expect(triCount(part.leaf)).toBeGreaterThan(0);
  });
});
