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
    expect(ir.axes).toHaveLength(1);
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
