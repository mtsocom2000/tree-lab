import { beforeAll, describe, expect, it } from 'vitest';

let S: any;

beforeAll(async () => {
  const skeleton = '../lib/tree-skeleton.js';
  await import(/* @vite-ignore */ skeleton);
  S = (globalThis as any).DioramaTreeSkeleton;
});

describe('TreeIR 契约', () => {
  it('主干有节点、芽位，且不生成叶几何', () => {
    const ir = S.buildOakSkeleton({ height: 18, variant: 0, seed: 7 });
    expect(ir.species).toBe('Quercus robur');
    expect(ir.axes.length).toBeGreaterThanOrEqual(2);
    expect(ir.leafAttachPoints).toHaveLength(0);

    const trunk = ir.axes[0];
    expect(trunk.id).toBe('trunk');
    expect(trunk.parentId).toBeNull();
    expect(trunk.order).toBe(0);
    expect(trunk.nodes.length).toBeGreaterThanOrEqual(10);
    expect(trunk.buds.length).toBeGreaterThanOrEqual(10);

    const ts = trunk.nodes.map((n: any) => n.t);
    for (let i = 1; i < ts.length; i++) expect(ts[i]).toBeGreaterThan(ts[i - 1]);

    const azimuths = trunk.buds.map((b: any) => b.azimuth.toFixed(3));
    expect(new Set(azimuths).size).toBeGreaterThan(6);
  });

  it('同 seed 输出逐字节一致，不同 seed 不同', () => {
    const a = JSON.stringify(S.buildOakSkeleton({ height: 18, variant: 0, seed: 7 }));
    const b = JSON.stringify(S.buildOakSkeleton({ height: 18, variant: 0, seed: 7 }));
    const c = JSON.stringify(S.buildOakSkeleton({ height: 18, variant: 0, seed: 8 }));
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });

  it('validator 接受合法 TreeIR', () => {
    const ir = S.buildOakSkeleton({ height: 18, variant: 0, seed: 7 });
    expect(S.validateTreeIR(ir)).toBe(true);
  });

  it('validator 拒绝没有父轴来源的枝', () => {
    const ir = S.buildOakSkeleton({ height: 18, variant: 0, seed: 7 });
    const bad = structuredClone(ir);
    bad.axes.push({
      id: 'floating-branch',
      parentId: 'trunk',
      order: 1,
      originNodeT: 0.5,
      origin: { x: 9, y: 9, z: 9 },
      dir: { x: 1, y: 0, z: 0 },
      length: 4,
      r0: 0.2,
      r1: 0.05,
      nodes: [
        { t: 0, pos: { x: 9, y: 9, z: 9 }, radius: 0.2 },
        { t: 1, pos: { x: 13, y: 9, z: 9 }, radius: 0.05 },
      ],
      buds: [],
    });
    expect(() => S.validateTreeIR(bad)).toThrow(/不在父轴节点附近/);
  });

  it('validator 拒绝非法 originNodeT', () => {
    const ir = S.buildOakSkeleton({ height: 18, variant: 0, seed: 7 });
    const bad = structuredClone(ir);
    bad.axes.push({
      id: 'bad-t',
      parentId: 'trunk',
      order: 1,
      originNodeT: 1.5,
      origin: { x: 0, y: 9, z: 0 },
      dir: { x: 1, y: 0, z: 0 },
      length: 1,
      r0: 0.1,
      r1: 0.05,
      nodes: [{ t: 0, pos: { x: 0, y: 9, z: 0 }, radius: 0.1 }],
      buds: [],
    });
    expect(() => S.validateTreeIR(bad)).toThrow(/originNodeT 无效/);
  });
});

describe('主干节点与芽位分布', () => {
  it('节间不等距，单轴主干到冠顶', () => {
    const trunk = S.buildOakSkeleton({ height: 18, variant: 0, seed: 7 }).axes[0];
    const internodes = trunk.nodes.slice(1).map((n: any) => n.internode);
    const avg = internodes.reduce((a: number, b: number) => a + b, 0) / internodes.length;
    expect(Math.max(...internodes) / Math.min(...internodes)).toBeGreaterThan(1.15);
    expect(trunk.nodes[trunk.nodes.length - 1].t).toBeGreaterThanOrEqual(0.90);
    expect(trunk.nodes[trunk.nodes.length - 1].t).toBeLessThanOrEqual(1.0);
  });

  it('主干半径从基部到顶端严格递减', () => {
    const trunk = S.buildOakSkeleton({ height: 18, variant: 0, seed: 7 }).axes[0];
    for (let i = 1; i < trunk.nodes.length; i++) {
      expect(trunk.nodes[i].radius).toBeLessThan(trunk.nodes[i - 1].radius);
    }
    expect(trunk.nodes[0].radius).toBeGreaterThan(0.5);
    expect(trunk.nodes[trunk.nodes.length - 1].radius).toBeLessThan(0.35);
  });

  it('每个节点有芽，芽方位覆盖整圈且不是固定 90°', () => {
    const trunk = S.buildOakSkeleton({ height: 18, variant: 0, seed: 7 }).axes[0];
    expect(trunk.buds.length).toBeGreaterThanOrEqual(trunk.nodes.length - 1);
    expect(trunk.buds.length).toBeLessThanOrEqual(trunk.nodes.length);
    const az = trunk.buds.map((b: any) => b.azimuth);
    expect(Math.min(...az)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...az)).toBeLessThan(Math.PI * 2 + 1e-9);
    const gaps = az.map((a: number, i: number) => {
      const prev = i === 0 ? az[az.length - 1] : az[i - 1];
      return ((a - prev + Math.PI * 2) % (Math.PI * 2)) * 180 / Math.PI;
    });
    expect(new Set(gaps.map((g: number) => g.toFixed(1))).size).toBeGreaterThan(3);
    for (const b of trunk.buds) {
      expect(['dormant', 'scaffold']).toContain(b.fate);
      expect(b.vigor).toBeGreaterThanOrEqual(0);
      expect(b.vigor).toBeLessThanOrEqual(1);
    }
  });
});

describe('一级主枝与芽命运', () => {
  it('4–7 根一级主枝，从不同高度的芽位出发', () => {
    const ir = S.buildOakSkeleton({ height: 18, variant: 0, seed: 7 });
    const branches = ir.axes.filter((a: any) => a.order === 1);
    expect(branches.length).toBeGreaterThanOrEqual(4);
    expect(branches.length).toBeLessThanOrEqual(7);
    const heights = branches.map((b: any) => b.originNodeT);
    expect(new Set(heights.map((h: number) => h.toFixed(2))).size).toBeGreaterThanOrEqual(3);
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThanOrEqual(0.15);
    expect(ir.form).toBe('monopodial');
    expect(ir.axes.filter((a: any) => a.isLeader).length).toBe(0);
    for (const b of branches) {
      expect(b.parentId).toBe('trunk');
      expect(b.originNodeT).toBeGreaterThanOrEqual(0.24);
      expect(b.originNodeT).toBeLessThanOrEqual(0.92);
      expect(b.angleDeg).toBeGreaterThanOrEqual(5);
      expect(b.angleDeg).toBeLessThanOrEqual(60);
      expect(b.pipeAreaRatio).toBeLessThan(1);
      expect(b.r1).toBeLessThan(b.r0);
    }
    const scaffoldBuds = ir.axes[0].buds.filter((b: any) => b.fate === 'scaffold');
    expect(scaffoldBuds.length).toBeGreaterThanOrEqual(4);
  });

  it('forked 变体保留低位分叉和三 leader，但不再是默认形态', () => {
    const ir = S.buildOakSkeleton({ height: 18, variant: 0, seed: 7, form: 'forked' });
    expect(ir.form).toBe('forked');
    expect(ir.axes[0].nodes[ir.axes[0].nodes.length - 1].t).toBeGreaterThanOrEqual(0.55);
    expect(ir.axes[0].nodes[ir.axes[0].nodes.length - 1].t).toBeLessThanOrEqual(0.65);
    expect(ir.axes.filter((a: any) => a.order === 1).length).toBe(4);
    expect(ir.axes.filter((a: any) => a.isLeader).length).toBe(3);
    for (const l of ir.axes.filter((a: any) => a.isLeader)) {
      expect(l.parentId).not.toBe('trunk');
    }
  });

  it('open 形态在 0.30–0.45H 拆轴，leader 不挂 trunk', () => {
    const ir = S.buildOakSkeleton({ height: 18, variant: 0, seed: 7, form: 'open' });
    expect(ir.form).toBe('open');
    const trunk = ir.axes[0];
    expect(trunk.nodes[trunk.nodes.length - 1].t).toBeGreaterThanOrEqual(0.30);
    expect(trunk.nodes[trunk.nodes.length - 1].t).toBeLessThanOrEqual(0.45);
    expect(ir.axes.filter((a: any) => a.order === 1).length).toBeGreaterThanOrEqual(3);
    const leaders = ir.axes.filter((a: any) => a.isLeader);
    expect(leaders.length).toBeGreaterThanOrEqual(3);
    for (const l of leaders) expect(l.parentId).not.toBe('trunk');
    expect(S.validateTreeIR(ir)).toBe(true);
  });

  it('主枝方位不是四向 90° 等分，且枝长有差异', () => {
    const branches = S.buildOakSkeleton({ height: 18, variant: 0, seed: 7 }).axes.filter((a: any) => a.order === 1);
    const az = branches.map((b: any) => (Math.atan2(b.dir.z, b.dir.x) * 180 / Math.PI + 360) % 360).sort((a: number, b: number) => a - b);
    const gaps = az.map((a: number, i: number) => (az[(i + 1) % az.length] - a + 360) % 360);
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeGreaterThanOrEqual(15);
    const reaches = branches.map((b: any) => b.length);
    expect(Math.max(...reaches) / Math.min(...reaches)).toBeGreaterThan(1.05);
  });
});

describe('二/三/四级枝与细枝网络', () => {
  it('每个子枝都绑定父轴节点，且至少到 4 级', () => {
    const ir = S.buildOakSkeleton({ height: 18, variant: 0, seed: 7 });
    const orders = new Set(ir.axes.map((a: any) => a.order));
    for (const o of [0, 1, 2, 3, 4]) expect(orders.has(o)).toBe(true);
    const byId = new Map(ir.axes.map((a: any) => [a.id, a]));
    for (const a of ir.axes.filter((x: any) => x.order > 0)) {
      const parent = byId.get(a.parentId) as any;
      expect(parent).toBeTruthy();
      const pn = parent.nodes.reduce((best: any, n: any) =>
        Math.abs(n.t - a.originNodeT) < Math.abs(best.t - a.originNodeT) ? n : best
      );
      expect(Math.abs(pn.t - a.originNodeT)).toBeLessThan(0.001);
      expect(Math.hypot(pn.pos.x - a.origin.x, pn.pos.y - a.origin.y, pn.pos.z - a.origin.z)).toBeLessThan(0.001);
      expect(a.r0).toBeLessThan(pn.radius);
      expect(a.r1).toBeLessThan(a.r0);
      expect(a.pipeAreaRatio).toBeLessThan(1);
    }
    expect(ir.axes.filter((a: any) => a.order === 2).length).toBeGreaterThan(0);
    expect(ir.axes.filter((a: any) => a.order === 3).length).toBeGreaterThan(0);
    expect(ir.axes.filter((a: any) => a.order === 4).length).toBeGreaterThan(0);
  });

  it('细枝数量受控，且同 seed 稳定', () => {
    const a = S.buildOakSkeleton({ height: 18, variant: 0, seed: 7 });
    const b = S.buildOakSkeleton({ height: 18, variant: 0, seed: 7 });
    expect(a.axes.length).toBeLessThan(1500);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.axes.filter((x: any) => x.order >= 2).length).toBeGreaterThan(10);
  });
});

describe('形态契约 v1 的关键数值', () => {
  it('一级枝直径比、锥度和间距落在契约内', () => {
    const p = S.buildOakSkeleton({ height: 18, variant: 0, seed: 7 }).axes.filter((a: any) => a.order === 1);
    for (const b of p) {
      expect(b.r0 / b.pipeParentR, `直径比 ${b.id}`).toBeLessThanOrEqual(0.58);
      expect(b.r1 / b.r0, `锥度 ${b.id}`).toBeGreaterThanOrEqual(0.25);
      expect(b.r1 / b.r0, `锥度 ${b.id}`).toBeLessThanOrEqual(0.38);
    }
    const origins = p.map((b: any) => b.originNodeT).sort((a: number, b: number) => a - b);
    const gaps = origins.slice(1).map((t: number, i: number) => t - origins[i]);
    expect(Math.max(...gaps)).toBeLessThanOrEqual(0.20);
  });
});
