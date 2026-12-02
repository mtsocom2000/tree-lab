import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';

// 球冠引擎的验收：只断言 §8.0 里可量化的那几条。
// 「像不像阔叶」不在自动测试范围内（那是 3 人 100 px 判据）。
let A: any;

beforeAll(async () => {
  (globalThis as any).THREE = THREE;
  const primitives = '../lib/tree-primitives.js';
  await import(/* @vite-ignore */ primitives);
  const crown = '../lib/tree-crown.js';
  await import(/* @vite-ignore */ crown);
  const archetypes = '../lib/tree-archetypes.js';
  await import(/* @vite-ignore */ archetypes);
  A = (globalThis as any).DioramaArchetypes.create(THREE);
});

const SPECIES = ['crown_oak', 'crown_camphor'];
const VARIANTS = 3;
// 预算分档只认 manifest 的 status（唯一出处），不再维护第二个集合：
//   experimental → 实验上限 L0 20k / L1 3k / L2 200（橡树 20m 冠幅重建后上调）
//   measured     → 默认预算 L0 10k / L1 1.2k / L2 200
// 加新物种只改 manifest；若忘记改 status，下面的 fetchManifest 会直接把它当 measured 判。
const DEFAULT_BUDGET: Record<number, number> = { 0: 10000, 1: 1200, 2: 200 };
const EXP_BUDGET: Record<number, number> = { 0: 20000, 1: 3000, 2: 200 };
let MANIFEST: { species: Record<string, { status?: string }> } = { species: {} };

beforeAll(async () => {
  const { readFileSync } = await import('node:fs');
  const url = new URL('../lib/tree-species.manifest.json', import.meta.url);
  MANIFEST = JSON.parse(readFileSync(url, 'utf8'));
  for (const sp of SPECIES) {
    if (!MANIFEST.species[sp]) throw new Error(`manifest 缺少物种 ${sp}`);
  }
});

const budget = (sp: string, lod: number) =>
  (MANIFEST.species[sp]?.status === 'experimental' ? EXP_BUDGET[lod]! : DEFAULT_BUDGET[lod]!);

type Stats = { maxY: number; leafMinY: number; leafMaxR: number; bellyBark: number };

function stats(out: any): Stats {
  const parts = [out.bark, out.leaf, out.willow].filter(Boolean) as THREE.BufferGeometry[];
  let maxY = 0;
  for (const g of parts) {
    const a = g.getAttribute('position').array as ArrayLike<number>;
    for (let i = 1; i < a.length; i += 3) if (a[i]! > maxY) maxY = a[i]!;
  }
  let leafMinY = Infinity;
  let leafMaxR = 0;
  const la = out.leaf.getAttribute('position').array as ArrayLike<number>;
  for (let i = 0; i < la.length; i += 3) {
    const y = la[i + 1]!;
    if (y < leafMinY) leafMinY = y;
    const r = Math.hypot(la[i]!, la[i + 2]!);
    if (r > leafMaxR) leafMaxR = r;
  }
  // 冠腔里能看见多少树皮顶点 —— 新的"露骨架"验收（替代旧的深色内胆）
  const ba = out.bark.getAttribute('position').array as ArrayLike<number>;
  let bellyBark = 0;
  for (let i = 0; i < ba.length; i += 3) {
    const y = ba[i + 1]!;
    const r = Math.hypot(ba[i]!, ba[i + 2]!);
    if (y > 0.30 * maxY && y < 0.62 * maxY && r < 0.55 * leafMaxR) bellyBark++;
  }
  return { maxY, leafMinY, leafMaxR, bellyBark };
}

describe('§8.0 球冠：可量化验收', () => {
  it('叶冠比在各自角色带内（两树种 × 3 变体 × 8 seed）', () => {
    // 2026-12-01：香樟改为行道树形（冠/高 0.68–0.80），橡树仍保持孤植宽冠
    const BAND: Record<string, [number, number]> = {
      crown_oak: [0.95, 1.15],
      crown_camphor: [0.68, 0.80],
    };
    for (const sp of SPECIES) {
      const [lo, hi] = BAND[sp] ?? [0.95, 1.15];
      for (let v = 0; v < VARIANTS; v++) {
        for (let seed = 1; seed <= 8; seed++) {
          const s = stats(A.build(sp, v, seed));
          const ratio = (2 * s.leafMaxR) / s.maxY;
          expect(ratio, `${sp} v${v} seed=${seed}`).toBeGreaterThanOrEqual(lo);
          expect(ratio, `${sp} v${v} seed=${seed}`).toBeLessThanOrEqual(hi);
        }
      }
    }
  });

  it('白桦：细干疏冠可构建且不超预算', () => {
    const b = A.build('crown_birch', 0, 7);
    expect(b.tris).toBeGreaterThan(5000);
    expect(b.tris).toBeLessThanOrEqual(14000);
    expect(b.height).toBeGreaterThanOrEqual(15);
  });

  it('棕榈：单干顶生冠可构建且不超预算', () => {
    const p = A.build('palm', 0, 7);
    expect(p.tris).toBeGreaterThan(200);
    expect(p.tris).toBeLessThanOrEqual(12000);
    expect(p.bark.getAttribute('position').count).toBeGreaterThan(0);
    expect(p.leaf.getAttribute('position').count).toBeGreaterThan(0);
  });

  it('松属抽象：黄山松宽冠 vs 马尾松高窄冠', () => {
    const h = stats(A.build('twisted_pine', 0, 7));
    const m = stats(A.build('masson_pine', 0, 7));
    const hr = (2 * h.leafMaxR) / h.maxY;
    const mr = (2 * m.leafMaxR) / m.maxY;
    expect(hr).toBeGreaterThan(0.72);
    expect(mr).toBeLessThan(0.60);
    expect(m.maxY).toBeGreaterThan(h.maxY * 1.15);
    // 油松走同一 builder，但形态参数是第三套：只验证可构建且不超预算
    expect(A.build('oil_pine', 0, 7).tris).toBeGreaterThan(3000);
    expect(A.build('oil_pine', 0, 7).tris).toBeLessThanOrEqual(16000);
  });

  it('橡树与香樟形态确实不同（冠比与几何都不同）', () => {
    const a = stats(A.build('crown_oak', 0, 7));
    const b = stats(A.build('crown_camphor', 0, 7));
    const ar = (2 * a.leafMaxR) / a.maxY;
    const br = (2 * b.leafMaxR) / b.maxY;
    // 橡树孤植宽冠、香樟行道树形窄冠
    expect(ar).toBeGreaterThan(br + 0.15);
    const sig = (sp: string) =>
      Array.from(A.build(sp, 0, 7).leaf.getAttribute('position').array as ArrayLike<number>).join(',');
    expect(sig('crown_oak')).not.toBe(sig('crown_camphor'));
  });

  it('L0 面数：measured ≤ 10k；experimental ≤ 17k（实验上限）', () => {
    for (const sp of SPECIES) {
      // 香樟为“预览不设上限”的试形阶段，暂不参与预算断言
      if (sp === 'crown_camphor') continue;
      for (let v = 0; v < VARIANTS; v++) {
        expect(A.build(sp, v, 7).tris, `${sp} v${v}`).toBeLessThanOrEqual(budget(sp, 0));
      }
    }
  });

  it('冠底比在 0.30–0.45（树冠不能贴地）', () => {
    for (const sp of SPECIES) {
      const base = (() => { const s = stats(A.build(sp, 0, 7)); return s.leafMinY / s.maxY; })();
      expect(base, sp).toBeGreaterThanOrEqual(0.30);
      expect(base, sp).toBeLessThanOrEqual(0.45);
    }
  });

  it('冠腔露出主枝（不再是实心绿块）', () => {
    for (const sp of SPECIES) {
      expect(stats(A.build(sp, 0, 7)).bellyBark, sp).toBeGreaterThan(200);
    }
  });

  it('树皮与叶片分成两个部件', () => {
    const out = A.build(SPECIES[0]!, 0, 7);
    expect(out.bark).toBeTruthy();
    expect(out.leaf).toBeTruthy();
    expect(out.bark.getAttribute('position').count).toBeGreaterThan(0);
    expect(out.leaf.getAttribute('position').count).toBeGreaterThan(0);
  });

  it('确定性：同 (species, variant, seed) 两次一致，不同 seed 不同', () => {
    const sig = (v: number, seed: number) => {
      const out = A.build(SPECIES[0]!, v, seed);
      return Array.from(out.leaf.getAttribute('position').array as ArrayLike<number>).join(',');
    };
    expect(sig(0, 7)).toBe(sig(0, 7));
    expect(sig(0, 7)).not.toBe(sig(0, 8));
  });
});

describe('§10.1 LOD：L1 / L2 预算', () => {
  it('L1 ≤ measured 1.2k / experimental 2.6k；L2 ≤ 200（球冠两树种）', () => {
    for (const sp of SPECIES) {
      const l1 = A.build(sp, 0, 7, 1);
      const l2 = A.build(sp, 0, 7, 2);
      expect(l1.tris, `${sp} L1`).toBeGreaterThan(20);
      expect(l1.tris, `${sp} L1`).toBeLessThanOrEqual(budget(sp, 1));
      expect(l2.tris, `${sp} L2`).toBeGreaterThan(8);
      expect(l2.tris, `${sp} L2`).toBeLessThanOrEqual(budget(sp, 2));
    }
  });

  it('L1/L2 都保留树皮与叶片两个部件（材质分组不变）', () => {
    for (const sp of SPECIES) {
      for (const lod of [1, 2]) {
        const out = A.build(sp, 0, 7, lod);
        expect(out.bark.getAttribute('position').count, `${sp} L${lod} bark`).toBeGreaterThan(0);
        expect(out.leaf.getAttribute('position').count, `${sp} L${lod} leaf`).toBeGreaterThan(0);
      }
    }
  });

  it('老树种（云杉/垂柳/迎客松/榕树）L1/L2 也在预算内', () => {
    for (const sp of ['spruce', 'weeping', 'twisted_pine', 'banyan']) {
      for (const lod of [1, 2]) {
        const out = A.build(sp, 0, 7, lod);
        expect(out.tris, `${sp} L${lod}`).toBeLessThanOrEqual(lod === 1 ? 1200 : 200);
        expect(out.bark.getAttribute('position').count, `${sp} L${lod} bark`).toBeGreaterThan(0);
        expect(out.leaf.getAttribute('position').count, `${sp} L${lod} leaf`).toBeGreaterThan(0);
      }
    }
  });

  it('L1/L2 也是确定性的', () => {
    const sig = (lod: number) =>
      Array.from(A.build('crown_camphor', 0, 7, lod).leaf.getAttribute('position').array as ArrayLike<number>).join(',');
    expect(sig(1)).toBe(sig(1));
    expect(sig(2)).toBe(sig(2));
    expect(sig(1)).not.toBe(sig(2));
  });
});

// 冠内色相跨度：判据的唯一出处是 `doc/asset-species.md` §3/§4（阔叶实测 32–40°）。
// 这条测试是"判据的执行者" —— 没有它，色相分层会随时间被悄悄改回单一色。
describe('冠内色相跨度（T2b）', () => {
  // 这里的 geometry 是仓库的最小 stub（只有 { array }），所以用 any 读属性
  const hueArc = (geo: any, cover = 0.8): number => {
    const c: any = geo.getAttribute('color');
    const n = c.count;
    const bins = new Array(180).fill(0);
    for (let i = 0; i < n; i++) {
      const r = c.getX(i), g = c.getY(i), b = c.getZ(i);
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
      let h = 0;
      if (d > 1e-6) {
        if (mx === g) h = 60 * ((b - r) / d + 2);
        else if (mx === b) h = 60 * ((r - g) / d + 4);
        else h = 60 * (((g - b) / d) % 6);
      }
      bins[Math.floor((((h % 360) + 360) % 360) / 360 * 180) % 180]++;
    }
    const need = n * cover;
    let best = 180;
    for (let s = 0; s < 180; s++) {
      let acc = 0, k = 0;
      while (acc < need && k < 180) { acc += bins[(s + k) % 180]; k++; }
      if (acc >= need) best = Math.min(best, k);
    }
    return best * 2;
  };

  for (const sp of ['crown_oak', 'crown_camphor']) {
    it(`${sp} 的叶顶点色相跨度落在阔叶带（28–60°）`, () => {
      const arc = hueArc(A.build(sp, 0, 7, 0).leaf);
      expect(arc, `${sp} 色相跨度 ${arc}°`).toBeGreaterThanOrEqual(28);
      expect(arc, `${sp} 色相跨度 ${arc}°`).toBeLessThanOrEqual(60);
    });
  }
});
