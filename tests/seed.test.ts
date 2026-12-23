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

function signature(out: any) {
  const parts = [out.bark, out.leaf].filter(Boolean);
  const chunks: number[] = [];
  for (const g of parts) {
    chunks.push(...Array.from((g.getAttribute('position').array as ArrayLike<number>)).slice(0, 6000));
  }
  return chunks.join(',');
}

describe('seed 驱动', () => {
  it('同 species + variant + seed，几何逐值一致', () => {
    const a = Arche.build('crown_oak', 0, 12345);
    const b = Arche.build('crown_oak', 0, 12345);
    expect(signature(a)).toBe(signature(b));
    expect(a.height).toBe(b.height);
    expect(a.crownRadius).toBe(b.crownRadius);
  });

  it('换 seed，几何与高度至少有一项变化', () => {
    const a = Arche.build('crown_oak', 0, 111);
    const b = Arche.build('crown_oak', 0, 222);
    const changed = signature(a) !== signature(b) || a.height !== b.height || a.crownRadius !== b.crownRadius;
    expect(changed).toBe(true);
  });

  it('换 variant，同 seed 也是不同的树', () => {
    const a = Arche.build('crown_oak', 0, 777);
    const b = Arche.build('crown_oak', 1, 777);
    expect(signature(a)).not.toBe(signature(b));
  });
});
