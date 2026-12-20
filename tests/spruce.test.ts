import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import MANIFEST from '../lib/tree-species.manifest.json';
import { bandAreaFractions } from '../lib/tree-score-metrics.js';

let Arche: any;
let Adapter: any;

beforeAll(async () => {
  (globalThis as any).THREE = THREE;
  const prng = '../lib/tree-prng.js';
  await import(/* @vite-ignore */ prng);
  const primitives = '../lib/tree-primitives.js';
  await import(/* @vite-ignore */ primitives);
  const crown = '../lib/tree-crown.js';
  await import(/* @vite-ignore */ crown);
  const archetypes = '../lib/tree-archetypes.js';
  await import(/* @vite-ignore */ archetypes);
  const adapter = '../lib/tree-adapter.js';
  await import(/* @vite-ignore */ adapter);
  Arche = (globalThis as any).DioramaArchetypes.create(THREE);
  Adapter = (globalThis as any).DioramaTreeAdapter;
  Adapter.registerManifest(MANIFEST);
});

describe('云杉 spruce 几何与适配验收', () => {
  const [lo, hi] = MANIFEST.species.spruce.crownRatioRange;

  it('3 变体 × 4 seed 实测冠比均落在 manifest [0.30, 0.50] 内且不超预算', () => {
    for (let v = 0; v < 3; v++) {
      for (const s of [1, 7, 111, 20261105]) {
        const inst = Adapter.buildTreeInstance({ speciesId: 'spruce', variant: v, seed: s, lod: 0 });
        expect(inst.materialSlots).toEqual(['bark', 'leaf']);
        expect(inst.tri, `v${v} seed=${s} tri`).toBeLessThanOrEqual(MANIFEST.species.spruce.triByLod['0']);
        expect(inst.crownRatio, `v${v} seed=${s} crownRatio`).toBeGreaterThanOrEqual(lo!);
        expect(inst.crownRatio, `v${v} seed=${s} crownRatio`).toBeLessThanOrEqual(hi!);
      }
    }
  });

  it('L1 塔形轮生代理与 L2 代理在预算与冠比内', () => {
    for (const s of [1, 7, 111, 20261105]) {
      const inst = Adapter.buildTreeInstance({ speciesId: 'spruce', variant: 0, seed: s, lod: 1 });
      expect(inst.tri, `L1 s=${s} tri`).toBeGreaterThanOrEqual(300);
      expect(inst.tri, `L1 s=${s} tri`).toBeLessThanOrEqual(MANIFEST.species.spruce.triByLod['1']);
      expect(inst.crownRatio, `L1 s=${s} crownRatio`).toBeGreaterThanOrEqual(lo!);
      expect(inst.crownRatio, `L1 s=${s} crownRatio`).toBeLessThanOrEqual(hi!);
    }
    const l2 = Arche.build('spruce', 0, 20261105, 2);
    expect(l2.tris).toBeLessThanOrEqual(MANIFEST.species.spruce.triByLod['2']);
  });

  it('轮生布局满足 Picea asperata 目标并确定', () => {
    for (const s of [1, 7, 42, 20261105, 99]) {
      const out = Arche.build('spruce', 0, s, 0);
      const topo = out.spruceTopology;
      expect(topo.tierCount).toBeGreaterThanOrEqual(15);
      expect(topo.tierCount).toBeLessThanOrEqual(30);
      expect(topo.branchesPerTier).toHaveLength(topo.tierCount);
      for (const b of topo.branchesPerTier) {
        expect(b).toBeGreaterThanOrEqual(6);
        expect(b).toBeLessThanOrEqual(12);
      }
      expect(topo.tierSpacingMean).toBeGreaterThanOrEqual(0.5);
      expect(topo.tierSpacingMean).toBeLessThanOrEqual(1.5);
      expect(typeof topo.layoutSignature).toBe('string');
      expect(topo.tierYs.every((y: number, i: number) => i === 0 || y > topo.tierYs[i - 1])).toBe(true);
    }
    const a = Arche.build('spruce', 0, 7, 0).spruceTopology;
    const b = Arche.build('spruce', 0, 7, 0).spruceTopology;
    expect(a.layoutSignature).toBe(b.layoutSignature);
    expect(Arche.build('spruce', 0, 8, 0).spruceTopology.layoutSignature).not.toBe(a.layoutSignature);
  });

  it('L0 叶卡使用多格图集与成对体积卡片，UV 不跨格', () => {
    const o = Arche.build('spruce', 0, 20261105, 0);
    expect(o.spruceTopology.sprigAtlasCellsUsed.length).toBeGreaterThanOrEqual(3);
    const uv = o.leaf.getAttribute('uv');
    const pos = o.leaf.getAttribute('position');
    expect(uv.count).toBe(pos.count);
    let minU = Infinity, maxU = -Infinity;
    for (let i = 0; i < uv.count; i++) { minU = Math.min(minU, uv.getX(i)); maxU = Math.max(maxU, uv.getX(i)); }
    expect(minU).toBeGreaterThanOrEqual(0);
    expect(maxU).toBeLessThanOrEqual(1);
    expect(o.spruceTopology.sprigCardCount).toBeGreaterThanOrEqual(1500);
  });

  it('L0 达到预算分配、球果数量、实际枝形与顶部叶量', () => {
    for (const s of [1, 7, 42, 20261105, 99]) {
      const o = Arche.build('spruce', 0, s, 0);
      const barkTris = o.bark.getAttribute('position').count / 3;
      const leafTris = o.leaf.getAttribute('position').count / 3;
      expect(barkTris, `bark s=${s}`).toBeLessThanOrEqual(15000);
      expect(leafTris, `leaf s=${s}`).toBeLessThanOrEqual(33500);
      expect(barkTris + leafTris, `total s=${s}`).toBeLessThanOrEqual(48500);
      expect(o.spruceTopology.coneCount).toBeGreaterThanOrEqual(2);
      expect(o.spruceTopology.coneCount).toBeLessThanOrEqual(6);
      const topo = o.spruceTopology;
      expect(topo.tierDetails).toHaveLength(topo.tierCount);
      expect(topo.branchPitchByZone.top).toBeGreaterThanOrEqual(5);
      expect(topo.branchPitchByZone.base).toBeLessThanOrEqual(0);
      expect(topo.branchLengthByZone.top / topo.branchLengthByZone.lowerMid).toBeLessThanOrEqual(0.75);
      expect(topo.branchLengthByZone.base / topo.branchLengthByZone.lowerMid).toBeGreaterThanOrEqual(0.70);
      const pos = o.leaf.getAttribute('position').array as Float32Array;
      let minY = Infinity, maxY = -Infinity;
      for (let i = 1; i < pos.length; i += 3) { minY = Math.min(minY, pos[i]); maxY = Math.max(maxY, pos[i]); }
      const bands = bandAreaFractions(pos, minY, maxY, 5);
      expect(bands[4], `top band s=${s}`).toBeGreaterThanOrEqual(0.10);
    }
  });
});
