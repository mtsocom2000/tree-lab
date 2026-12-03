import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';

// L1 覆盖率闸门：叶几何三视图栅格化，只抓“中距离掉密度”，不是像素验收。
let A: any;
let MANIFEST: any;

beforeAll(async () => {
  (globalThis as any).THREE = THREE;
  await import(/* @vite-ignore */ '../lib/tree-primitives.js');
  await import(/* @vite-ignore */ '../lib/tree-crown.js');
  await import(/* @vite-ignore */ '../lib/tree-archetypes.js');
  A = (globalThis as any).DioramaArchetypes.create(THREE);
  const { readFileSync } = await import('node:fs');
  MANIFEST = JSON.parse(readFileSync(new URL('../lib/tree-species.manifest.json', import.meta.url), 'utf8'));
});

function coverage(geos: any[], H: number, R: number, S = 72): number {
  const arrs = geos.filter((g) => g && g.attributes.position.count).map((g) => g.attributes.position.array as ArrayLike<number>);
  if (!arrs.length) return 0;
  let sum = 0;
  for (const [ui, vi] of [[0, 1], [2, 1], [0, 2]] as const) {
    const grid = new Uint8Array(S * S);
    for (const a of arrs) {
      for (let i = 0; i < a.length; i += 9) {
        const pts = [0, 1, 2].map((k) => [
          (((a[i + k * 3 + ui]! + R) / (2 * R)) * (S - 1)),
          ((a[i + k * 3 + vi]! / H) * (S - 1)),
        ] as [number, number]);
        const minx = Math.max(0, Math.floor(Math.min(pts[0]![0], pts[1]![0], pts[2]![0])));
        const maxx = Math.min(S - 1, Math.ceil(Math.max(pts[0]![0], pts[1]![0], pts[2]![0])));
        const miny = Math.max(0, Math.floor(Math.min(pts[0]![1], pts[1]![1], pts[2]![1])));
        const maxy = Math.min(S - 1, Math.ceil(Math.max(pts[0]![1], pts[1]![1], pts[2]![1])));
        const den = (pts[1]![1] - pts[2]![1]) * (pts[0]![0] - pts[2]![0]) + (pts[2]![0] - pts[1]![0]) * (pts[0]![1] - pts[2]![1]);
        if (Math.abs(den) < 1e-9) continue;
        for (let yy = miny; yy <= maxy; yy++) for (let xx = minx; xx <= maxx; xx++) {
          const x = xx + 0.5, y = yy + 0.5;
          const l0 = ((pts[1]![1] - pts[2]![1]) * (x - pts[2]![0]) + (pts[2]![0] - pts[1]![0]) * (y - pts[2]![1])) / den;
          const l1 = ((pts[2]![1] - pts[0]![1]) * (x - pts[2]![0]) + (pts[0]![0] - pts[2]![0]) * (y - pts[2]![1])) / den;
          if (l0 >= -1e-6 && l1 >= -1e-6 && 1 - l0 - l1 >= -1e-6) grid[yy * S + xx] = 1;
        }
      }
    }
    let n = 0;
    for (const v of grid) n += v;
    sum += n / (S * S);
  }
  return sum / 3;
}

describe('L1 叶覆盖率', () => {
  it('常规树种 L1/L0 ≥ 0.45，且不超过 L0 的 1.25 倍', () => {
    for (const id of Object.keys(MANIFEST.species)) {
      if (id === 'bamboo') continue;   // 细长竹叶投影面积天然低，单独放宽
      const outs = [0, 1].map((lod) => A.build(id, 0, 7, lod));
      const H = outs[0].height, R = outs[0].crownRadius * 1.05;
      const c0 = coverage([outs[0].leaf, outs[0].willow].filter(Boolean), H, R);
      const c1 = coverage([outs[1].leaf, outs[1].willow].filter(Boolean), H, R);
      expect(c0, `${id} L0 coverage`).toBeGreaterThan(0.02);
      expect(c1 / c0, `${id} L1/L0 coverage`).toBeGreaterThanOrEqual(0.45);
      expect(c1 / c0, `${id} L1/L0 coverage`).toBeLessThanOrEqual(1.25);
    }
  });

  it('毛竹 L1 只要求 ≥ 0.08（细叶投影口径）', () => {
    const outs = [0, 1].map((lod) => A.build('bamboo', 0, 7, lod));
    const H = outs[0].height, R = outs[0].crownRadius * 1.05;
    const c0 = coverage([outs[0].leaf], H, R);
    const c1 = coverage([outs[1].leaf], H, R);
    expect(c1 / c0).toBeGreaterThanOrEqual(0.08);
  });
});
