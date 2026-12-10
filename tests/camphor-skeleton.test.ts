import { beforeAll, describe, expect, it } from 'vitest';

let S: any;
let V: any;

beforeAll(async () => {
  const core = '../lib/tree-skeleton.js';
  const camphor = '../lib/tree-camphor-skeleton.js';
  await import(/* @vite-ignore */ core);
  await import(/* @vite-ignore */ camphor);
  S = (globalThis as any).DioramaCamphorSkeleton;
  V = (globalThis as any).DioramaTreeSkeleton;
});

describe('香樟 A 方案 TreeIR', () => {
  it('H / 冠径 / 冠下高 / 中轴终止符合契约', () => {
    const ir = S.build({ height: 18, variant: 0, seed: 7 });
    expect(ir.species).toBe('Cinnamomum camphora');
    expect(ir.trunkTop).toBeCloseTo(0.72, 6);
    expect(ir.axes[0].nodes.at(-1).t).toBeCloseTo(0.72, 6);
    expect(ir.axes[0].nodes.at(-1).pos.y / 18).toBeCloseTo(0.72, 6);
    expect(ir.crownRadius * 2 / ir.height).toBeGreaterThanOrEqual(0.55);
    expect(ir.crownRadius * 2 / ir.height).toBeLessThanOrEqual(0.70);
  });

  it('一级主枝 5–7 根，起点和仰角进入 A 方案区间', () => {
    const ir = S.build({ height: 18, variant: 0, seed: 7 });
    const ps = ir.axes.filter((a: any) => a.isPrimary);
    expect(ps.length).toBeGreaterThanOrEqual(5);
    expect(ps.length).toBeLessThanOrEqual(7);
    for (const a of ps) {
      expect(a.originNodeT).toBeGreaterThanOrEqual(0.25);
      expect(a.originNodeT).toBeLessThanOrEqual(0.56);
      expect(a.angleDeg).toBeGreaterThanOrEqual(35);
      expect(a.angleDeg).toBeLessThanOrEqual(55);
    }
  });

  it('没有向下出生的二级/三级枝，节点不低于 0.22H', () => {
    const ir = S.build({ height: 18, variant: 0, seed: 7 });
    for (const a of ir.axes.filter((x: any) => x.order >= 2)) {
      expect(a.dir.y).toBeGreaterThan(0);
      for (const n of a.nodes) expect(n.pos.y).toBeGreaterThanOrEqual(0.22 * ir.height);
    }
  });

  it('同 seed 逐字节一致，不同 seed 不同；validator 通过', () => {
    const a = JSON.stringify(S.build({ height: 18, variant: 0, seed: 7 }));
    const b = JSON.stringify(S.build({ height: 18, variant: 0, seed: 7 }));
    const c = JSON.stringify(S.build({ height: 18, variant: 0, seed: 8 }));
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(V.validateTreeIR(JSON.parse(a))).toBe(true);
  });
});
