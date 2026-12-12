import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';

let A: any;

beforeAll(async () => {
  (globalThis as any).THREE = THREE;
  for (const p of [
    '../lib/tree-skeleton.js',
    '../lib/tree-camphor-skeleton.js',
    '../lib/tree-primitives.js',
    '../lib/tree-crown.js',
    '../lib/tree-archetypes.js',
  ]) {
    await import(/* @vite-ignore */ p);
  }
  A = (globalThis as any).DioramaArchetypes.create(THREE);
});

describe('香樟 L0 单片叶原型', () => {
  it('沿新骨架挂单片叶，保留 camphorleaf 材质槽', () => {
    const out = A.build('crown_camphor', 0, 7, 0, {
      camphorSkeleton: true,
      camphorLeaf: true,
    });
    expect(out.leafMaterial).toBe('camphorleaf');
    expect(out.leaf.getAttribute('position').count).toBeGreaterThan(1000);
    expect(out.tris).toBeGreaterThan(15000);
    expect(out.tris).toBeLessThanOrEqual(60000);
  });

  it('同 seed 的香樟叶几何稳定', () => {
    const a = A.build('crown_camphor', 0, 7, 0, { camphorSkeleton: true, camphorLeaf: true });
    const b = A.build('crown_camphor', 0, 7, 0, { camphorSkeleton: true, camphorLeaf: true });
    expect(a.leaf.getAttribute('position').array).toEqual(b.leaf.getAttribute('position').array);
    expect(a.height).toBeCloseTo(b.height, 6);
  });

  it('L1 代理在预算内，L2 仍是远景代理', () => {
    const l1 = A.build('crown_camphor', 0, 7, 1, { camphorSkeleton: true, camphorLeaf: true });
    expect(l1.tris).toBeGreaterThan(500);
    expect(l1.tris).toBeLessThanOrEqual(2600);
    expect(l1.leaf.getAttribute('position').count).toBeGreaterThan(0);
    const l2 = A.build('crown_camphor', 0, 7, 2, { camphorSkeleton: true, camphorLeaf: true });
    expect(l2.tris).toBeLessThanOrEqual(200);
  });

  it('branchPart 输出真实子树、叶序着生和 attachment', () => {
    const out = A.build('crown_camphor', 0, 7, 0, {
      camphorSkeleton: true, camphorLeaf: true, branchPart: true,
    });
    expect(out.branchPart).toBeTruthy();
    expect(out.branchPart.bark.attributes.position.count).toBeGreaterThan(0);
    expect(out.branchPart.leaf.attributes.position.count).toBeGreaterThan(0);
    expect(out.branchPart.attachments.length).toBeGreaterThan(0);
    expect(out.branchPart.leaf.attributes.position.count / 3)
      .toBe(out.branchPart.attachments.length * 2);
    expect(out.branchPart.focus).toBeTruthy();
  });
});
