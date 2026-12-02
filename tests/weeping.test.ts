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

function maxYOf(g: THREE.BufferGeometry): number {
  const a = g.getAttribute('position').array as ArrayLike<number>;
  let m = -Infinity;
  for (let i = 1; i < a.length; i += 3) if (a[i]! > m) m = a[i]!;
  return m;
}

describe('垂柳 weeping 几何与适配验收', () => {
  const SEEDS = [1, 2, 3, 7, 42, 111, 999, 20261105];

  it('L0 面数、贴地与顶冠高度均在约束内（多 seed）', () => {
    for (const s of SEEDS) {
      const out = Arche.build('weeping', 0, s, 0);
      const barkMaxY = maxYOf(out.bark);
      expect(out.tris, `seed=${s} tris`).toBeLessThanOrEqual(14000);
      expect(out.willowMinY, `seed=${s} willowMinY`).toBeGreaterThan(0);
      expect(out.willowMaxY, `seed=${s} willowMaxY`).toBeGreaterThanOrEqual(out.height * 0.90);
      expect(out.willowMaxY, `seed=${s} willow>=bark`).toBeGreaterThanOrEqual(barkMaxY);
      expect(out.blobFrac, `seed=${s} blobFrac`).toBe(0);
      expect(out.leafInnerFrac, `seed=${s} leafInnerFrac`).toBeGreaterThanOrEqual(0.32);
      expect(out.leaf.getAttribute('position').count).toBe(0);
    }
  });

  it('Adapter 输出严格两槽位（bark + leaf），冠比落在 manifest 区间内', () => {
    const [lo, hi] = MANIFEST.species.weeping.crownRatioRange;
    for (let v = 0; v < 3; v++) {
      for (const s of [1, 7, 42, 111, 20261105]) {
        const inst = Adapter.buildTreeInstance({ speciesId: 'weeping', variant: v, seed: s, lod: 0 });
        expect(inst.materialSlots).toEqual(['bark', 'leaf']);
        expect(inst.crownRatio, `v${v} seed=${s}`).toBeGreaterThanOrEqual(lo);
        expect(inst.crownRatio, `v${v} seed=${s}`).toBeLessThanOrEqual(hi);
      }
    }
  });

  it('UI 的真实 seed（hash32 字符串）L0 也在预算内', () => {
    const hash32 = (str: string) => {
      let h = 2166136261;
      for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
      return h >>> 0;
    };
    for (const raw of Array.from({ length: 12 }, (_, i) => String(i + 1))) {
      const out = Arche.build('weeping', 0, hash32(`${raw}:weeping:0`), 0);
      expect(out.tris, `ui seed=${raw}`).toBeLessThanOrEqual(14000);
    }
  });

  it('L1 / L2 LOD 预算与垂柳代理有效', () => {
    const l1 = Arche.build('weeping', 0, 20261105, 1);
    const l2 = Arche.build('weeping', 0, 20261105, 2);
    expect(l1.tris).toBeGreaterThanOrEqual(300);
    expect(l1.tris).toBeLessThanOrEqual(1200);
    expect(l1.willow.getAttribute('position').count).toBeGreaterThan(0);
    expect(l1.leaf.getAttribute('position').count).toBeGreaterThan(0);
    expect(l2.tris).toBeLessThanOrEqual(200);
  });

  it('确定性：同 seed 输出一致，不同 seed 不同', () => {
    const sig = (s: number) =>
      Array.from(Arche.build('weeping', 0, s, 0).willow.getAttribute('position').array as ArrayLike<number>)
        .slice(0, 3000)
        .join(',');
    expect(sig(20261105)).toBe(sig(20261105));
    expect(sig(20261105)).not.toBe(sig(7));
  });
});
