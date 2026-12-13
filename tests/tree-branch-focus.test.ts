import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';

let A: any;
let BranchFocus: any;

beforeAll(async () => {
  (globalThis as any).THREE = THREE;
  for (const path of [
    '../lib/tree-primitives.js',
    '../lib/tree-skeleton.js',
    '../lib/tree-camphor-skeleton.js',
    '../lib/tree-crown.js',
    '../lib/tree-archetypes.js',
    '../lib/tree-branch-focus.js',
  ]) await import(/* @vite-ignore */ path);
  A = (globalThis as any).DioramaArchetypes.create(THREE);
  BranchFocus = (globalThis as any).DioramaTreeBranchFocus;
});

describe('枝叶特写焦点', () => {
  it('所有物种的焦点都来自实际生成的枝叶几何，且固定 seed 下稳定', () => {
    for (const species of A.SPECIES) {
      const first = A.build(species, 0, 20261105, 0);
      const second = A.build(species, 0, 20261105, 0);
      const focus = BranchFocus.find(first);
      const repeat = BranchFocus.find(second);

      expect(focus, species).toBeTruthy();
      expect(Number.isFinite(focus.x), species).toBe(true);
      expect(Number.isFinite(focus.y), species).toBe(true);
      expect(Number.isFinite(focus.z), species).toBe(true);
      expect([focus.x, focus.y, focus.z, focus.source], species)
        .toEqual([repeat.x, repeat.y, repeat.z, repeat.source]);
      expect(['branch-part', 'branch-focus', 'attached-geometry', 'foliage-geometry'])
        .toContain(focus.source);

      const patch = BranchFocus.extract(THREE, first, focus, Math.max(0.72, (focus.distance || 0) + 0.18));
      const sourceVertices = ['bark', 'leaf', 'willow', 'willowLeaf']
        .reduce((sum, key) => sum + (first[key]?.getAttribute('position')?.count || 0), 0);
      const patchVertices = Object.values(patch || {})
        .reduce((sum: number, geometry: any) => sum + geometry.getAttribute('position').count, 0);
      expect(patchVertices, `${species} local patch`).toBeGreaterThan(0);
      expect(patchVertices, `${species} smaller than tree`).toBeLessThan(sourceVertices);
    }
  });

  it('橡树 branchPart 存在时从语义子树裁特写，而不是整树 patch', () => {
    const out = A.build('crown_oak', 0, 7, 0, {
      oakSkeleton: true, oakForm: 'open', oakLeaf: true, branchPart: true,
    });
    const focus = BranchFocus.find(out);
    expect(focus.source).toBe('branch-part');
    const patch = BranchFocus.extract(THREE, out, focus, 0.9);
    expect(patch.bark.getAttribute('position').count).toBeGreaterThan(0);
    expect(patch.leaf.getAttribute('position').count).toBeGreaterThan(0);
    expect(patch.bark.getAttribute('position').count)
      .toBeLessThanOrEqual(out.branchPart.bark.getAttribute('position').count);
    expect(patch.leaf.getAttribute('position').count)
      .toBeLessThanOrEqual(out.branchPart.leaf.getAttribute('position').count);
  });

  it('云杉优先选择靠近枝干的真实叶片位置', () => {
    const spruce = A.build('spruce', 0, 20261105, 0);
    const focus = BranchFocus.find(spruce);
    expect(focus.source).toBe('attached-geometry');
    expect(focus.distance).toBeLessThanOrEqual(Math.max(0.42, spruce.height * 0.035));

    const patch = BranchFocus.extract(THREE, spruce, focus, 0.78);
    expect(patch.bark.getAttribute('position').count).toBeGreaterThan(0);
    expect(patch.leaf.getAttribute('position').count).toBeGreaterThan(0);
    expect(patch.bark.getAttribute('position').count)
      .toBeLessThan(spruce.bark.getAttribute('position').count);
    expect(patch.leaf.getAttribute('position').count)
      .toBeLessThan(spruce.leaf.getAttribute('position').count);
  });
});
