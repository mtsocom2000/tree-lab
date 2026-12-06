import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { coverageOfGeos } from '../scripts/coverage-util.mjs';

// L1 覆盖率闸门：叶几何三视图栅格化，只抓“中距离掉密度”，不是像素验收。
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

describe('L1 叶覆盖率', () => {
  it('常规树种多种子/变体 L1/L0 ≥ 0.45，且不超过 L0 的 1.25 倍', () => {
    for (const id of Object.keys(MANIFEST.species)) {
      if (id === 'bamboo') continue;   // 细长竹叶投影面积天然低，单独放宽
      if (id === 'crown_oak') continue;   // L0 八叶小枝卡、L1 仍是叶簇代理，口径不可比
      for (const v of [0, 1]) {
        for (const seed of [7, 111]) {
          const outs = [0, 1].map((lod) => A.build(id, v, seed, lod));
          const H = outs[0].height, R = outs[0].crownRadius * 1.05;
          const c0 = coverageOfGeos([outs[0].leaf, outs[0].willow].filter(Boolean), H, R);
          const c1 = coverageOfGeos([outs[1].leaf, outs[1].willow].filter(Boolean), H, R);
          expect(c0, `${id} v${v} s=${seed} L0 coverage`).toBeGreaterThan(0.02);
          expect(c1 / c0, `${id} v${v} s=${seed} L1/L0 coverage`).toBeGreaterThanOrEqual(0.45);
          expect(c1 / c0, `${id} v${v} s=${seed} L1/L0 coverage`).toBeLessThanOrEqual(1.25);
        }
      }
    }
  });

  it('毛竹 L1 只要求 ≥ 0.08（细叶投影口径）', () => {
    const outs = [0, 1].map((lod) => A.build('bamboo', 0, 7, lod));
    const H = outs[0].height, R = outs[0].crownRadius * 1.05;
    const c0 = coverageOfGeos([outs[0].leaf], H, R);
    const c1 = coverageOfGeos([outs[1].leaf], H, R);
    expect(c1 / c0).toBeGreaterThanOrEqual(0.08);
  });
});
