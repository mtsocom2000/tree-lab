import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import MANIFEST from '../lib/tree-species.manifest.json';
import { bandAreaFractions } from '../lib/tree-score-metrics.js';

let Arche: any;
let Adapter: any;
let Prng: any;
let Textures: any;

beforeAll(async () => {
  (globalThis as any).THREE = THREE;
  const prng = '../lib/tree-prng.js';
  await import(/* @vite-ignore */ prng);
  Prng = (globalThis as any).DioramaTreePrng;
  const primitives = '../lib/tree-primitives.js';
  await import(/* @vite-ignore */ primitives);
  const crown = '../lib/tree-crown.js';
  await import(/* @vite-ignore */ crown);
  const archetypes = '../lib/tree-archetypes.js';
  await import(/* @vite-ignore */ archetypes);
  const textures = '../lib/tree-textures.js';
  await import(/* @vite-ignore */ textures);
  Textures = (globalThis as any).DioramaTreeTextures;
  const adapter = '../lib/tree-adapter.js';
  await import(/* @vite-ignore */ adapter);
  Arche = (globalThis as any).DioramaArchetypes.create(THREE);
  Adapter = (globalThis as any).DioramaTreeAdapter;
  Adapter.registerManifest(MANIFEST);
});

type SprigCard = { u: number; dyN: number; len: number; r: number };

// addSpruceSprigCard 每张卡 3 个 0°/60°/120° 交叉 quad = 6 个三角 = 18 个顶点；取首个 quad 的底边/顶边中点。
function spruceLeafCards(o: any): SprigCard[] {
  const pos = o.leaf.getAttribute('position').array as Float32Array;
  const H = o.height;
  const cards: SprigCard[] = [];
  for (let i = 0; i + 53 < pos.length; i += 54) {
    const bx = (pos[i] + pos[i + 3]) / 2;
    const by = (pos[i + 1] + pos[i + 4]) / 2;
    const bz = (pos[i + 2] + pos[i + 5]) / 2;
    const tx = (pos[i + 6] + pos[i + 15]) / 2;
    const ty = (pos[i + 7] + pos[i + 16]) / 2;
    const tz = (pos[i + 8] + pos[i + 17]) / 2;
    const dx = tx - bx, dy = ty - by, dz = tz - bz;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-6) continue;
    cards.push({
      u: ((by + ty) / 2) / H,
      dyN: dy / len,
      len,
      r: Math.hypot((bx + tx) / 2, (bz + tz) / 2),
    });
  }
  return cards;
}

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

  it('L0 叶卡使用多格图集与成对体积卡片，UV 有效', () => {
    const o = Arche.build('spruce', 0, 20261105, 0);
    expect(o.spruceTopology.sprigAtlasCellsUsed.length).toBeGreaterThanOrEqual(3);
    const uv = o.leaf.getAttribute('uv');
    const pos = o.leaf.getAttribute('position');
    expect(uv.count).toBe(pos.count);
    let finite = true;
    for (let i = 0; i < uv.count; i++) {
      if (!Number.isFinite(uv.getX(i)) || !Number.isFinite(uv.getY(i))) finite = false;
    }
    expect(finite).toBe(true);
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

  it('L1/L2 与 L0 同布局、保轮廓且预算内', () => {
    for (const s of [1, 7, 111, 20261105]) {
      const l0 = Arche.build('spruce', 0, s, 0);
      const l1 = Arche.build('spruce', 0, s, 1);
      const l2 = Arche.build('spruce', 0, s, 2);
      for (const [lod, o] of [['L1', l1], ['L2', l2]] as const) {
        expect(o.tris).toBeGreaterThan(30);
        expect(o.tris).toBeLessThanOrEqual(lod === 'L1' ? 1200 : 200);
        expect(o.spruceTopology.layoutSignature).toBe(l0.spruceTopology.layoutSignature);
      }
      const span = (o: any) => {
        const a = o.leaf.getAttribute('position').array as Float32Array;
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, minY = Infinity, maxY = -Infinity;
        for (let i = 0; i < a.length; i += 3) {
          minX = Math.min(minX, a[i]); maxX = Math.max(maxX, a[i]);
          minY = Math.min(minY, a[i + 1]); maxY = Math.max(maxY, a[i + 1]);
          minZ = Math.min(minZ, a[i + 2]); maxZ = Math.max(maxZ, a[i + 2]);
        }
        return { w: Math.max(maxX - minX, maxZ - minZ), h: maxY - minY, top: maxY, bottom: minY };
      };
      const s0 = span(l0), s1 = span(l1), s2 = span(l2);
      expect(s1.w).toBeGreaterThanOrEqual(0.80 * s0.w);
      expect(s2.w).toBeGreaterThanOrEqual(0.65 * s0.w);
      expect(s1.h).toBeGreaterThanOrEqual(0.80 * s0.h);
      expect(s2.h).toBeGreaterThanOrEqual(0.80 * s0.h);
      expect(s2.top).toBeGreaterThanOrEqual(0.93 * l0.height);
      expect(s2.bottom).toBeLessThanOrEqual(0.20 * l0.height);
      const b2 = l2.bark.getAttribute('position').array as Float32Array;
      let bMaxY = 0;
      for (let i = 1; i < b2.length; i += 3) bMaxY = Math.max(bMaxY, b2[i]);
      expect(bMaxY).toBeGreaterThanOrEqual(0.95 * l0.height);
    }
  });

  it('3 变体 × 5 生产派生 seed × LOD0/1/2 满足预算、冠比、DBH 与叶量目标', () => {
    for (let v = 0; v < 3; v++) {
      for (const seed of [1, 7, 42, 20261105, 99]) {
        const derived = Prng.hash32(`${seed}:spruce:${v}`);
        const l0 = Arche.build('spruce', v, derived, 0);
        const l1 = Arche.build('spruce', v, derived, 1);
        const l2 = Arche.build('spruce', v, derived, 2);
        const sig = l0.spruceTopology.layoutSignature;
        expect(l1.spruceTopology.layoutSignature).toBe(sig);
        expect(l2.spruceTopology.layoutSignature).toBe(sig);
        for (const [lod, o] of [[0, l0], [1, l1], [2, l2]] as const) {
          const inst = Adapter.buildTreeInstance({ speciesId: 'spruce', variant: v, seed, lod });
          expect(inst.tri, `v${v} s=${seed} L${lod} tri`).toBeLessThanOrEqual((MANIFEST.species.spruce.triByLod as any)[lod]);
          expect(inst.crownRatio, `v${v} s=${seed} L${lod} crown`).toBeGreaterThanOrEqual(0.30);
          expect(inst.crownRatio, `v${v} s=${seed} L${lod} crown`).toBeLessThanOrEqual(0.50);
          const bark = inst.parts.find((p: any) => p.materialSlot === 'bark');
          const leaf = inst.parts.find((p: any) => p.materialSlot === 'leaf');
          const barkTris = bark.geometry.getAttribute('position').count / 3;
          const leafTris = leaf.geometry.getAttribute('position').count / 3;
          if (lod === 0) {
            expect(barkTris, `v${v} s=${seed} bark`).toBeLessThanOrEqual(15000);
            expect(leafTris, `v${v} s=${seed} leaf`).toBeLessThanOrEqual(33500);
            expect(barkTris + leafTris, `v${v} s=${seed} total`).toBeLessThanOrEqual(48500);
          }
        }
        const topo = l0.spruceTopology;
        expect(topo.dbhOverH, `v${v} s=${seed} dbh`).toBeGreaterThanOrEqual(0.01);
        expect(topo.dbhOverH, `v${v} s=${seed} dbh`).toBeLessThanOrEqual(0.04);
        const pos = l0.leaf.getAttribute('position').array as Float32Array;
        let minY = Infinity, maxY = -Infinity;
        for (let i = 1; i < pos.length; i += 3) { minY = Math.min(minY, pos[i]); maxY = Math.max(maxY, pos[i]); }
        expect(minY / l0.height, `v${v} s=${seed} crownBase`).toBeGreaterThanOrEqual(0.085);
        expect(minY / l0.height, `v${v} s=${seed} crownBase`).toBeLessThanOrEqual(0.13);
        expect(bandAreaFractions(pos, minY, maxY, 5)[4], `v${v} s=${seed} top band`).toBeGreaterThanOrEqual(0.10);
      }
    }
  });

  it('中下层叶卡朝枝梢方向下垂，树尖保持上举', () => {
    const mean = (arr: number[]) => arr.reduce((a, b) => a + b, 0) / arr.length;
    for (const s of [1, 7, 42, 20261105, 99]) {
      const cards = spruceLeafCards(Arche.build('spruce', 0, s, 0));
      const low = cards.filter((c) => c.u >= 0.12 && c.u <= 0.45);
      const mid = cards.filter((c) => c.u > 0.45 && c.u <= 0.65);
      const top = cards.filter((c) => c.u > 0.85);
      expect(low.length, `low count s=${s}`).toBeGreaterThan(100);
      expect(mid.length, `mid count s=${s}`).toBeGreaterThan(100);
      expect(top.length, `top count s=${s}`).toBeGreaterThan(50);
      expect(mean(low.map((c) => c.dyN)), `low s=${s}`).toBeLessThan(-0.15);
      expect(mean(mid.map((c) => c.dyN)), `mid s=${s}`).toBeLessThan(-0.10);
      expect(mean(top.map((c) => c.dyN)), `top s=${s}`).toBeGreaterThan(0.20);
    }
  });

  it('四段枝形符合上短上举、中部近水平、下部较长略下垂', () => {
    for (const s of [1, 7, 42, 20261105, 99]) {
      const t = Arche.build('spruce', 0, s, 0).spruceTopology;
      const P = t.branchPitchByZone;
      const L = t.branchLengthByZone;
      expect(P.top, `top pitch s=${s}`).toBeGreaterThanOrEqual(8);
      expect(P.upperMid, `upperMid pitch s=${s}`).toBeGreaterThanOrEqual(-10);
      expect(P.upperMid, `upperMid pitch s=${s}`).toBeLessThanOrEqual(6);
      expect(P.lowerMid, `lowerMid pitch s=${s}`).toBeGreaterThanOrEqual(-14);
      expect(P.lowerMid, `lowerMid pitch s=${s}`).toBeLessThanOrEqual(4);
      expect(P.base, `base pitch s=${s}`).toBeGreaterThanOrEqual(-26);
      expect(P.base, `base pitch s=${s}`).toBeLessThanOrEqual(-6);
      expect(P.base, `base droop vs lowerMid s=${s}`).toBeLessThanOrEqual(P.lowerMid - 4);
      expect(L.base / L.lowerMid, `base/lowerMid len s=${s}`).toBeGreaterThanOrEqual(1.04);
      expect(L.lowerMid / L.upperMid, `lowerMid/upperMid len s=${s}`).toBeGreaterThanOrEqual(1.15);
      expect(L.upperMid / L.top, `upperMid/top len s=${s}`).toBeGreaterThanOrEqual(1.5);
    }
  });

  it('L0 叶卡严格映射到 2×2 多尺度图集单格，且世界针叶长度落 1–2.1 cm', () => {
    const scale = Textures?.SPRUCE_SPRIG_SCALE;
    expect(scale, 'SPRUCE_SPRIG_SCALE 已导出').toBeTruthy();
    expect(scale.cellNeedleFrac, 'cellNeedleFrac 已导出').toHaveLength(4);
    for (const s of [1, 7, 42, 20261105, 99]) {
      const o = Arche.build('spruce', 0, s, 0);
      const pos = o.leaf.getAttribute('position').array as Float32Array;
      const uv = o.leaf.getAttribute('uv').array as Float32Array;
      let count = 0;
      for (let i = 0; i + 53 < pos.length; i += 54) {
        const ui = (i / 3) * 2;
        const u0 = uv[ui], v0 = uv[ui + 1];
        const u1 = uv[ui + 2], v2 = uv[ui + 5];
        expect(Math.abs(u1 - u0), `s=${s} du`).toBeCloseTo(0.5, 4);
        expect(Math.abs(v2 - v0), `s=${s} dv`).toBeCloseTo(0.5, 4);
        expect(u0).toBeGreaterThanOrEqual(-1e-4);
        expect(u1).toBeLessThanOrEqual(1 + 1e-4);
        expect(v0).toBeGreaterThanOrEqual(-1e-4);
        expect(v2).toBeLessThanOrEqual(1 + 1e-4);
        const col = u0 >= 0.25 ? 1 : 0;
        const row = v2 <= 0.75 ? 1 : 0;
        const cell = row * 2 + col;
        const bx = (pos[i] + pos[i + 3]) / 2, by = (pos[i + 1] + pos[i + 4]) / 2, bz = (pos[i + 2] + pos[i + 5]) / 2;
        const tx = (pos[i + 6] + pos[i + 15]) / 2, ty = (pos[i + 7] + pos[i + 16]) / 2, tz = (pos[i + 8] + pos[i + 17]) / 2;
        const size = Math.hypot(tx - bx, ty - by, tz - bz);
        const needleCm = size * 100 * scale.cellNeedleFrac[cell];
        expect(needleCm, `s=${s} cell=${cell} size=${size.toFixed(3)}`).toBeGreaterThanOrEqual(0.95);
        expect(needleCm, `s=${s} cell=${cell} size=${size.toFixed(3)}`).toBeLessThanOrEqual(2.15);
        count++;
      }
      expect(count, `cards s=${s}`).toBeGreaterThan(1000);
    }
  });

  it('中段树冠外缘叶卡明显小于内侧叶卡（沿枝梢递减）', () => {
    const mean = (arr: number[]) => arr.reduce((a, b) => a + b, 0) / arr.length;
    for (const s of [1, 7, 42, 20261105, 99]) {
      const cards = spruceLeafCards(Arche.build('spruce', 0, s, 0))
        .filter((c) => c.u >= 0.30 && c.u <= 0.65 && c.r > 0.15)
        .sort((a, b) => a.r - b.r);
      expect(cards.length, `count s=${s}`).toBeGreaterThan(200);
      const q = Math.floor(cards.length * 0.25);
      const inner = mean(cards.slice(0, q).map((c) => c.len));
      const outer = mean(cards.slice(-q).map((c) => c.len));
      expect(outer / inner, `outer/inner s=${s}`).toBeLessThanOrEqual(0.55);
    }
  });

  it('树尖叶卡沿短枝展开，不是贴主干等半径圆柱套筒', () => {
    for (let v = 0; v < 3; v++) {
      for (const seed of [1, 7, 42, 20261105, 99]) {
        const derived = Prng.hash32(`${seed}:spruce:${v}`);
        const o = Arche.build('spruce', v, derived, 0);
        const a = o.leaf.getAttribute('position').array as Float32Array;
        const H = o.height, R = o.crownRadius;
        let top = 0, core = 0;
        for (let i = 0; i + 8 < a.length; i += 9) {
          const cy = (a[i + 1] + a[i + 4] + a[i + 7]) / 3;
          if (cy <= H * 0.75) continue;
          top++;
          const cx = (a[i] + a[i + 3] + a[i + 6]) / 3;
          const cz = (a[i + 2] + a[i + 5] + a[i + 8]) / 3;
          if (Math.hypot(cx, cz) < R * 0.06) core++;
        }
        expect(top, `v${v} s=${seed} top tris`).toBeGreaterThan(0);
        expect(core / top, `v${v} s=${seed} top core fraction`).toBeLessThanOrEqual(0.14);
      }
    }
  });
});
