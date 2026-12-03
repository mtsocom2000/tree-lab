import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';

// LOD 预算契约：manifest 的 triByLod 是唯一上限。
// 这里只验「档位递减 + 每档不超 caps + 两部件存在」，不把 silhouette 做成脆弱的像素测试。
let A: any;
let MANIFEST: any;

beforeAll(async () => {
  (globalThis as any).THREE = THREE;
  for (const mod of ['../lib/tree-primitives.js', '../lib/tree-crown.js', '../lib/tree-archetypes.js']) {
    await import(/* @vite-ignore */ mod);
  }
  A = (globalThis as any).DioramaArchetypes.create(THREE);
  const { readFileSync } = await import('node:fs');
  MANIFEST = JSON.parse(readFileSync(new URL('../lib/tree-species.manifest.json', import.meta.url), 'utf8'));
});

describe('LOD 预算（manifest triByLod）', () => {
  it('多种子 L0 > L1 > L2，且 L0/L1/L2 不超 manifest caps', () => {
    for (const id of Object.keys(MANIFEST.species)) {
      for (const seed of [1, 7, 42, 111, 20261105]) {
        const l0 = A.build(id, 0, seed, 0);
        const l1 = A.build(id, 0, seed, 1);
        const l2 = A.build(id, 0, seed, 2);
        expect(l1.tris, `${id} s=${seed} L1 > 0`).toBeGreaterThan(20);
        expect(l2.tris, `${id} s=${seed} L2 > 0`).toBeGreaterThan(8);
        expect(l1.tris, `${id} s=${seed} L1 < L0`).toBeLessThan(l0.tris);
        expect(l2.tris, `${id} s=${seed} L2 < L1`).toBeLessThan(l1.tris);
        // crown_camphor 目前为“不设 L0 上限”的试形阶段（tests/tree-crown.test.ts 已说明）
        if (id !== 'crown_camphor') {
          expect(l0.tris, `${id} s=${seed} L0 cap`).toBeLessThanOrEqual(MANIFEST.species[id].triByLod['0']);
        }
        expect(l1.tris, `${id} s=${seed} L1 cap`).toBeLessThanOrEqual(MANIFEST.species[id].triByLod['1']);
        expect(l2.tris, `${id} s=${seed} L2 cap`).toBeLessThanOrEqual(MANIFEST.species[id].triByLod['2']);
      }
    }
  });

  it('L1/L2 都保留树皮 + 叶片两个部件', () => {
    for (const id of Object.keys(MANIFEST.species)) {
      for (const lod of [1, 2]) {
        const out = A.build(id, 0, 7, lod);
        expect(out.bark.getAttribute('position').count, `${id} L${lod} bark`).toBeGreaterThan(0);
        expect(out.leaf.getAttribute('position').count, `${id} L${lod} leaf`).toBeGreaterThan(0);
      }
    }
  });
});
