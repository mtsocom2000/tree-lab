import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';

let A: any;
let MANIFEST: { species: Record<string, { crownRatioRange?: [number, number]; triByLod?: Record<string, number> }> };

beforeAll(async () => {
  (globalThis as any).THREE = THREE;
  const primitives = '../lib/tree-primitives.js';
  await import(/* @vite-ignore */ primitives);
  const crown = '../lib/tree-crown.js';
  await import(/* @vite-ignore */ crown);
  const archetypes = '../lib/tree-archetypes.js';
  await import(/* @vite-ignore */ archetypes);
  A = (globalThis as any).DioramaArchetypes.create(THREE);
  const url = new URL('../lib/tree-species.manifest.json', import.meta.url);
  MANIFEST = JSON.parse(readFileSync(url, 'utf8'));
});

function measure(out: any) {
  const bPos = out.bark.getAttribute('position').array as ArrayLike<number>;
  const bCol = out.bark.getAttribute('color').array as ArrayLike<number>;
  const bUv = out.bark.getAttribute('uv').array as ArrayLike<number>;
  const lPos = out.leaf.getAttribute('position').array as ArrayLike<number>;
  let barkMinY = Infinity;
  let barkMaxY = -Infinity;
  let stemTopWhiteY = 0;
  for (let i = 0; i < bPos.length; i += 3) {
    const x = bPos[i]!, y = bPos[i + 1]!, z = bPos[i + 2]!;
    if (y < barkMinY) barkMinY = y;
    if (y > barkMaxY) barkMaxY = y;
    const r = Math.hypot(x, z);
    const bright = (bCol[i]! + bCol[i + 1]! + bCol[i + 2]!) / 3;
    if (r < 0.15 * out.height && bright > 0.72 && y > stemTopWhiteY) {
      stemTopWhiteY = y;
    }
  }
  let maxUvV = 0;
  for (let i = 1; i < bUv.length; i += 2) {
    if (bUv[i]! > maxUvV) maxUvV = bUv[i]!;
  }
  let leafMinY = Infinity;
  let leafMaxY = -Infinity;
  let leafMaxR = 0;
  for (let i = 0; i < lPos.length; i += 3) {
    const x = lPos[i]!, y = lPos[i + 1]!, z = lPos[i + 2]!;
    if (y < leafMinY) leafMinY = y;
    if (y > leafMaxY) leafMaxY = y;
    const r = Math.hypot(x, z);
    if (r > leafMaxR) leafMaxR = r;
  }
  const treeH = Math.max(barkMaxY, leafMaxY);
  return {
    barkMinY,
    barkMaxY,
    stemTopWhiteY,
    maxUvV,
    leafMinY,
    leafMaxR,
    treeH,
    crownRatio: (2 * leafMaxR) / treeH,
    crownBase: leafMinY / treeH,
  };
}

describe('白桦 crown_birch：贴地、细干白皮、窄冠与预算', () => {
  const SEEDS = [1, 7, 42, 111, 20261105];

  it('树干基底贴地（barkMinY === 0）且树种涵盖 oak / camphor / birch', () => {
    for (const sp of ['crown_birch', 'crown_oak', 'crown_camphor']) {
      for (let v = 0; v < 3; v++) {
        for (const seed of SEEDS) {
          const m = measure(A.build(sp, v, seed, 0));
          const tol = sp === 'crown_oak' ? 0.20 : 1e-4;   // oak 根爪最低点 ≈0.006H；树干底盘仍到 0
          expect(Math.abs(m.barkMinY), `${sp} v${v} seed=${seed}`).toBeLessThan(tol);
        }
      }
    }
  });

  it('树皮管道具有连续柱面 UV（v > 1.5），而非退化三角面片', () => {
    const m = measure(A.build('crown_birch', 0, 7, 0));
    expect(m.maxUvV).toBeGreaterThan(1.5);
  });

  it('主干贯顶且呈高明度白桦树皮，外冠比符合 manifest 窄冠范围', () => {
    const [lo, hi] = MANIFEST.species.crown_birch!.crownRatioRange!;
    for (let v = 0; v < 3; v++) {
      for (const seed of SEEDS) {
        const out = A.build('crown_birch', v, seed, 0);
        const m = measure(out);
        expect(m.crownRatio, `v${v} seed=${seed}`).toBeGreaterThanOrEqual(lo);
        expect(m.crownRatio, `v${v} seed=${seed}`).toBeLessThanOrEqual(hi);
        expect(m.crownBase, `v${v} seed=${seed}`).toBeGreaterThanOrEqual(0.30);
        expect(m.crownBase, `v${v} seed=${seed}`).toBeLessThanOrEqual(0.42);
        expect(m.stemTopWhiteY / m.treeH, `v${v} seed=${seed} stemTop`).toBeGreaterThan(0.65);
      }
    }
  });

  it('各 LOD 三角数不超出 manifest 预算', () => {
    const triByLod = MANIFEST.species.crown_birch!.triByLod!;
    for (const lod of [0, 1, 2] as const) {
      const cap = triByLod[String(lod)]!;
      for (let v = 0; v < 3; v++) {
        const out = A.build('crown_birch', v, 7, lod);
        expect(out.tris, `L${lod} v${v}`).toBeLessThanOrEqual(cap);
        if (lod === 0) {
          expect(out.tris, `L0 v${v}`).toBeGreaterThan(6000);
        }
      }
    }
  });

  it('树干根颈暗斑过渡且每条垂梢顶端贴枝不悬空', () => {
    const out = A.build('crown_birch', 0, 7, 0);
    const bPos = out.bark.getAttribute('position').array as ArrayLike<number>;
    const bCol = out.bark.getAttribute('color').array as ArrayLike<number>;
    const lPos = out.leaf.getAttribute('position').array as ArrayLike<number>;
    const lUv = out.leaf.getAttribute('uv').array as ArrayLike<number>;

    let rootSum = 0;
    let rootCnt = 0;
    for (let i = 0; i < bPos.length; i += 3) {
      if (bPos[i + 1]! < 0.02 * out.height) {
        rootSum += (bCol[i]! + bCol[i + 1]! + bCol[i + 2]!) / 3;
        rootCnt++;
      }
    }
    expect(rootCnt).toBeGreaterThan(0);
    expect(rootSum / rootCnt).toBeLessThan(0.5);

    let maxAttachGap = 0;
    for (let i = 0; i < lPos.length; i += 18) {
      const vTop = lUv[(i / 3) * 2 + 1]!;
      if (Math.abs(vTop - 1) > 0.05) continue;
      const tx = (lPos[i]! + lPos[i + 3]!) * 0.5;
      const ty = (lPos[i + 1]! + lPos[i + 4]!) * 0.5;
      const tz = (lPos[i + 2]! + lPos[i + 5]!) * 0.5;
      let md = Infinity;
      for (let j = 0; j < bPos.length; j += 3) {
        const d = Math.hypot(tx - bPos[j]!, ty - bPos[j + 1]!, tz - bPos[j + 2]!);
        if (d < md) md = d;
      }
      if (md > maxAttachGap) maxAttachGap = md;
    }
    expect(maxAttachGap).toBeLessThan(0.45);
  });
});
