import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';

let A: any;

beforeAll(async () => {
  (globalThis as any).THREE = THREE;
  for (const p of ['../lib/tree-primitives.js', '../lib/tree-skeleton.js', '../lib/tree-crown.js', '../lib/tree-archetypes.js']) {
    await import(/* @vite-ignore */ p);
  }
  A = (globalThis as any).DioramaArchetypes.create(THREE);
});

describe('橡树 TreeIR 渲染接入', () => {
  it('opt-in 时只输出骨架，不生成叶几何，且保留旧路径默认值', () => {
    const sk = A.build('crown_oak', 0, 7, 0, { oakSkeleton: true });
    expect(sk.oakTopology.skeleton).toBe(true);
    expect(sk.oakTopology.branchCount).toBeGreaterThanOrEqual(4);
    expect(sk.bark.getAttribute('position').count).toBeGreaterThan(100);
    expect(sk.leaf.getAttribute('position').count).toBe(0);

    const old = A.build('crown_oak', 0, 7, 0);
    expect(old.leaf.getAttribute('position').count).toBeGreaterThan(1000);
  });

  it('oakLeaf 原型只在末梢生成叶卡，同 seed 稳定', () => {
    const a = A.build('crown_oak', 0, 7, 0, { oakSkeleton: true, oakLeaf: true });
    const b = A.build('crown_oak', 0, 7, 0, { oakSkeleton: true, oakLeaf: true });
    expect(a.leaf.getAttribute('position').count).toBeGreaterThan(0);
    expect(a.leaf.getAttribute('position').array).toEqual(b.leaf.getAttribute('position').array);
    expect(a.tris).toBeGreaterThan(30000);
  });

  it('oak skeleton exposes a real branch focus for the branch inset', () => {
    const out = A.build('crown_oak', 0, 7, 0, { oakSkeleton: true, oakLeaf: true });
    expect(out.branchFocus).toBeTruthy();
    expect(Number.isFinite(out.branchFocus.x)).toBe(true);
    expect(Number.isFinite(out.branchFocus.y)).toBe(true);
    expect(Number.isFinite(out.branchFocus.z)).toBe(true);
  });

  it('branch part contains real bark/leaf vertices with matching UVs', () => {
    const out = A.build('crown_oak', 0, 7, 0, {
      oakSkeleton: true, oakForm: 'open', oakLeaf: true, branchPart: true,
    });
    expect(out.branchPart).toBeTruthy();
    expect(out.branchPart.bark.attributes.position.count).toBeGreaterThan(0);
    expect(out.branchPart.leaf.attributes.position.count).toBeGreaterThan(0);
    expect(out.branchPart.leaf.attributes.uv.count).toBe(out.branchPart.leaf.attributes.position.count);
    expect(out.branchPart.focus).toBeTruthy();
    expect(out.leafMaterial).toBe('oaksprig');

    const att = out.branchPart.attachments;
    expect(Array.isArray(att)).toBe(true);
    expect(att.length).toBeGreaterThan(100);
    expect(out.branchPart.axisIds).toContain(att[0].axisId);
    expect(att.length * 2).toBe(out.branchPart.leaf.attributes.position.count / 3);
    for (const a of att.slice(0, 80)) {
      expect(a.petioleEnd.x).toBeCloseTo(a.leafBase.x, 8);
      expect(a.petioleEnd.y).toBeCloseTo(a.leafBase.y, 8);
      expect(a.petioleEnd.z).toBeCloseTo(a.leafBase.z, 8);
      expect(a.petioleStart.x).toBeCloseTo(a.surface.x, 8);
      expect(a.petioleStart.y).toBeCloseTo(a.surface.y, 8);
      expect(a.petioleStart.z).toBeCloseTo(a.surface.z, 8);
    }
  });

  it('同一 seed 的骨架渲染稳定，且不依赖 Math.random', () => {
    const a = A.build('crown_oak', 0, 7, 0, { oakSkeleton: true });
    const b = A.build('crown_oak', 0, 7, 0, { oakSkeleton: true });
    expect(a.bark.getAttribute('position').array).toEqual(b.bark.getAttribute('position').array);
    expect(a.height).toBeCloseTo(b.height, 6);
  });
});
