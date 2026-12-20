import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import MANIFEST from '../lib/tree-species.manifest.json';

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
});
