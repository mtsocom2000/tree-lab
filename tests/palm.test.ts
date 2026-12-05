import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';

// 棕榈 / 槟榔的可量化验收：冠形、老叶裙、裂片形状、叶片老嫩变色、树干结节、冠轴与果串。
// 只量几何与顶点色，不看渲染。
let A: any;
let hash32: (s: string) => number;

beforeAll(async () => {
  (globalThis as any).THREE = THREE;
  const prng = '../lib/tree-prng.js';
  await import(/* @vite-ignore */ prng);
  hash32 = (globalThis as any).DioramaTreePrng.hash32;
  const primitives = '../lib/tree-primitives.js';
  await import(/* @vite-ignore */ primitives);
  const crown = '../lib/tree-crown.js';
  await import(/* @vite-ignore */ crown);
  const archetypes = '../lib/tree-archetypes.js';
  await import(/* @vite-ignore */ archetypes);
  A = (globalThis as any).DioramaArchetypes.create(THREE);
});

/** 与 tree-adapter 相同的派生规则：原始小 seed 直接喂 xorshift32 只会得到几乎相同的树。 */
const seedOf = (id: string, v: number, seed: number) => hash32(`${seed}:${id}:${v}`);

type P3 = { x: number; y: number; z: number };
type C3 = { r: number; g: number; b: number };

const GREEN = (c: C3) => c.g > c.r;
const YELLOW = (c: C3) => c.r > c.g && c.g >= 0.35;
const DEAD = (c: C3) => c.r > c.g && c.g < 0.35;

function eachVert(geo: THREE.BufferGeometry, fn: (p: P3, c: C3) => void) {
  const pa = geo.getAttribute('position').array as ArrayLike<number>;
  const ca = geo.getAttribute('color').array as ArrayLike<number>;
  for (let i = 0; i < pa.length; i += 3) {
    fn({ x: pa[i]!, y: pa[i + 1]!, z: pa[i + 2]! }, { r: ca[i]!, g: ca[i + 1]!, b: ca[i + 2]! });
  }
}

function countVerts(geo: THREE.BufferGeometry, pred: (p: P3, c: C3) => boolean) {
  let n = 0;
  eachVert(geo, (p, c) => { if (pred(p, c)) n++; });
  return n;
}

type Leaflet = { tip: P3; midA: P3; midB: P3; tipColor: C3; midColor: C3 };

/**
 * 裂片 = 末端一个尖点 + 中段两个顶点。尖点只被一个三角形引用，
 * 而且是"最短边的对角顶点"（末端三角形的短边是中段的宽度）；
 * 扇面两端裂片的底边顶点也只出现一次，但它们是短边的端点，不算叶尖。
 */
function leaflets(geo: THREE.BufferGeometry): Leaflet[] {
  const pa = geo.getAttribute('position').array as ArrayLike<number>;
  const ca = geo.getAttribute('color').array as ArrayLike<number>;
  const key = (i: number) => `${pa[i]!.toFixed(4)},${pa[i + 1]!.toFixed(4)},${pa[i + 2]!.toFixed(4)}`;
  const dist = (i: number, j: number) => Math.hypot(pa[i]! - pa[j]!, pa[i + 1]! - pa[j + 1]!, pa[i + 2]! - pa[j + 2]!);
  const use = new Map<string, number>();
  for (let i = 0; i < pa.length; i += 3) use.set(key(i), (use.get(key(i)) ?? 0) + 1);
  const out: Leaflet[] = [];
  for (let i = 0; i < pa.length; i += 9) {
    for (let k = 0; k < 3; k++) {
      const at = i + k * 3;
      if (use.get(key(at)) !== 1) continue;
      const a = i + ((k + 1) % 3) * 3;
      const b = i + ((k + 2) % 3) * 3;
      if (!(dist(a, b) <= dist(at, a) && dist(a, b) <= dist(at, b))) continue;
      out.push({
        tip: { x: pa[at]!, y: pa[at + 1]!, z: pa[at + 2]! },
        midA: { x: pa[a]!, y: pa[a + 1]!, z: pa[a + 2]! },
        midB: { x: pa[b]!, y: pa[b + 1]!, z: pa[b + 2]! },
        tipColor: { r: ca[at]!, g: ca[at + 1]!, b: ca[at + 2]! },
        midColor: { r: ca[a]!, g: ca[a + 1]!, b: ca[a + 2]! },
      });
    }
  }
  return out;
}

function maxYOf(out: any) {
  let maxY = 0;
  for (const g of [out.bark, out.leaf] as THREE.BufferGeometry[]) {
    const a = g.getAttribute('position').array as ArrayLike<number>;
    for (let i = 1; i < a.length; i += 3) if (a[i]! > maxY) maxY = a[i]!;
  }
  return maxY;
}

/** 叶几何的包围盒高度、冠半径，以及绿叶 / 枯叶各自的最低点。 */
function leafStats(out: any) {
  let minY = Infinity;
  let maxY = -Infinity;
  let maxR = 0;
  let greenMinY = Infinity;
  let deadMinY = Infinity;
  eachVert(out.leaf, (p, c) => {
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
    maxR = Math.max(maxR, Math.hypot(p.x, p.z));
    if (GREEN(c)) greenMinY = Math.min(greenMinY, p.y);
    if (DEAD(c)) deadMinY = Math.min(deadMinY, p.y);
  });
  return { height: maxY - minY, maxR, greenMinY, deadMinY };
}

/** 树干在 0.25 m 高度窗内的半径起伏：结节会让窗内 max/min 明显大于 1。 */
function trunkBumps(geo: THREE.BufferGeometry) {
  const win = new Map<number, { min: number; max: number }>();
  const pa = geo.getAttribute('position').array as ArrayLike<number>;
  for (let i = 0; i < pa.length; i += 3) {
    const w = Math.floor(pa[i + 1]! / 0.25);
    const r = Math.hypot(pa[i]!, pa[i + 2]!);
    const e = win.get(w) ?? { min: Infinity, max: 0 };
    e.min = Math.min(e.min, r);
    e.max = Math.max(e.max, r);
    win.set(w, e);
  }
  return [...win.values()].filter((e) => e.max / e.min > 1.09).length;
}

const LEAFLETS_L0 = 14 * 40 + 8 * 28;   // 14 片绿叶 × 40 裂片 + 8 片枯叶 × 28 裂片

describe('棕榈（Trachycarpus fortunei）', () => {
  it('冠成球形，不是水平圆盘', () => {
    for (let v = 0; v < 3; v++) {
      for (let seed = 1; seed <= 4; seed++) {
        const s = leafStats(A.build('palm', v, seedOf('palm', v, seed), 0));
        const ratio = s.height / (2 * s.maxR);          // 叶包围盒高 / 冠径
        expect(ratio, `v${v} seed=${seed}`).toBeGreaterThanOrEqual(0.55);
        expect(ratio, `v${v} seed=${seed}`).toBeLessThanOrEqual(1.4);
      }
    }
  });

  it('老叶裙垂在绿冠之下', () => {
    for (let v = 0; v < 3; v++) {
      for (let seed = 1; seed <= 4; seed++) {
        const s = leafStats(A.build('palm', v, seedOf('palm', v, seed), 0));
        expect(s.greenMinY - s.deadMinY, `v${v} seed=${seed}`).toBeGreaterThanOrEqual(0.3);
      }
    }
  });

  it('裂片是"底端平、中段最宽、尖端收尖"的多段叶片', () => {
    for (let v = 0; v < 3; v++) {
      for (let seed = 1; seed <= 4; seed++) {
        const out = A.build('palm', v, seedOf('palm', v, seed), 0);
        const ls = leaflets(out.leaf);
        expect(ls.length, `叶尖数 v${v} seed=${seed}`).toBe(LEAFLETS_L0);
        // 每片裂片至少 3 个三角形（多段）；末端三角形在 80% 长度处仍有宽度（不是一条线）
        expect(out.leaf.getAttribute('position').count / 3).toBeGreaterThanOrEqual(3 * LEAFLETS_L0);
        for (const l of ls) {
          const w = Math.hypot(l.midA.x - l.midB.x, l.midA.y - l.midB.y, l.midA.z - l.midB.z);
          expect(w).toBeGreaterThan(0.005);
        }
      }
    }
  });

  it('裂片长短不一', () => {
    for (let v = 0; v < 3; v++) {
      for (let seed = 1; seed <= 4; seed++) {
        const ls = leaflets(A.build('palm', v, seedOf('palm', v, seed), 0).leaf);
        const lens = ls.map((l) => Math.hypot(l.tip.x - l.midA.x, l.tip.y - l.midA.y, l.tip.z - l.midA.z));
        const mean = lens.reduce((a, b) => a + b, 0) / lens.length;
        const sd = Math.sqrt(lens.reduce((a, b) => a + (b - mean) ** 2, 0) / lens.length);
        expect(sd / mean, `v${v} seed=${seed}`).toBeGreaterThan(0.06);
      }
    }
  });

  it('叶片按老嫩变色：顶部全绿、中部只叶尖变黄、下部整片变黄', () => {
    for (let v = 0; v < 3; v++) {
      for (let seed = 1; seed <= 4; seed++) {
        const ls = leaflets(A.build('palm', v, seedOf('palm', v, seed), 0).leaf);
        const tipOnly = ls.filter((l) => YELLOW(l.tipColor) && GREEN(l.midColor)).length;
        const wholeYellow = ls.filter((l) => YELLOW(l.tipColor) && YELLOW(l.midColor)).length;
        expect(tipOnly, `只叶尖黄 v${v} seed=${seed}`).toBeGreaterThanOrEqual(20);
        expect(wholeYellow, `整片黄 v${v} seed=${seed}`).toBeGreaterThanOrEqual(20);
        const top = [...ls].sort((a, b) => b.tip.y - a.tip.y).slice(0, 60);
        expect(top.every((l) => GREEN(l.tipColor)), `顶部全绿 v${v} seed=${seed}`).toBe(true);
      }
    }
  });

  it('树干有结节，颜色不比现在深', () => {
    for (let v = 0; v < 3; v++) {
      for (let seed = 1; seed <= 4; seed++) {
        const out = A.build('palm', v, seedOf('palm', v, seed), 0);
        const ca = out.bark.getAttribute('color').array as ArrayLike<number>;
        let maxC = 0;
        for (let i = 0; i < ca.length; i++) maxC = Math.max(maxC, ca[i]!);
        expect(maxC, `树皮亮度 v${v} seed=${seed}`).toBeGreaterThan(0.9);
        expect(trunkBumps(out.bark), `结节 v${v} seed=${seed}`).toBeGreaterThanOrEqual(5);
      }
    }
  });

  it('几何总高不超过标称树高（±3%）', () => {
    for (let v = 0; v < 3; v++) {
      for (let seed = 1; seed <= 4; seed++) {
        const out = A.build('palm', v, seedOf('palm', v, seed), 0);
        const maxY = maxYOf(out);
        expect(maxY, `v${v} seed=${seed}`).toBeLessThanOrEqual(out.height * 1.03);
        expect(maxY, `v${v} seed=${seed}`).toBeGreaterThanOrEqual(out.height * 0.90);
      }
    }
  });

  it('成株高度约 7.6 m（参考图），几何总高同步', () => {
    for (let v = 0; v < 3; v++) {
      for (let seed = 1; seed <= 4; seed++) {
        const out = A.build('palm', v, seedOf('palm', v, seed), 0);
        expect(out.height, `v${v} seed=${seed}`).toBeGreaterThanOrEqual(7.5);
        expect(out.height, `v${v} seed=${seed}`).toBeLessThanOrEqual(7.7);
        expect(maxYOf(out), `v${v} seed=${seed}`).toBeGreaterThanOrEqual(7.5);
      }
    }
  });

  it('叶片没有零面积三角形（扇心底/老叶柄都不能退化）', () => {
    for (const lod of [0, 1]) {
      const out = A.build('palm', 0, seedOf('palm', 0, 7), lod);
      const p = out.leaf.getAttribute('position').array as ArrayLike<number>;
      let min = Infinity;
      for (let i = 0; i < p.length; i += 9) {
        const ax = p[i]!, ay = p[i + 1]!, az = p[i + 2]!;
        const bx = p[i + 3]!, by = p[i + 4]!, bz = p[i + 5]!;
        const cx = p[i + 6]!, cy = p[i + 7]!, cz = p[i + 8]!;
        const ux = bx - ax, uy = by - ay, uz = bz - az;
        const vx = cx - ax, vy = cy - ay, vz = cz - az;
        const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
        if (area < min) min = area;
      }
      expect(min, `palm L${lod}`).toBeGreaterThan(1e-9);
    }
  });

  it('L0/L1 不超 manifest 预算', () => {
    expect(A.build('palm', 0, seedOf('palm', 0, 7), 0).tris).toBeLessThanOrEqual(12000);
    expect(A.build('palm', 0, seedOf('palm', 0, 7), 1).tris).toBeLessThanOrEqual(1200);
  });
});

describe('槟榔（Areca catechu）', () => {
  it('小叶 30–50 对（按面数反推）', () => {
    for (let v = 0; v < 3; v++) {
      for (let seed = 1; seed <= 4; seed++) {
        const out = A.build('areca_palm', v, seedOf('areca_palm', v, seed), 0);
        const leafTris = out.leaf.getAttribute('position').count / 3;
        // 10 片复叶 × 30 对 × 2 侧 × 2 三角 = 1200 是下限
        expect(leafTris, `v${v} seed=${seed}`).toBeGreaterThanOrEqual(1200);
      }
    }
  });

  it('有绿色冠轴与橙红果串', () => {
    for (let v = 0; v < 3; v++) {
      for (let seed = 1; seed <= 4; seed++) {
        const out = A.build('areca_palm', v, seedOf('areca_palm', v, seed), 0);
        // 冠轴是唯一用 shaftGreen 平涂的部件；按颜色精确匹配，删掉或变色都会红
        const shaft = countVerts(out.leaf, (p, c) =>
          Math.abs(c.r - 0.34) < 1e-3 && Math.abs(c.g - 0.52) < 1e-3 && Math.abs(c.b - 0.20) < 1e-3);
        expect(shaft, `冠轴 v${v} seed=${seed}`).toBeGreaterThanOrEqual(24);
        const fruit = countVerts(out.leaf, (p, c) => c.r > 0.55 && c.g < 0.5 && c.b < 0.25);
        expect(fruit, `果串 v${v} seed=${seed}`).toBeGreaterThanOrEqual(20);
      }
    }
  });

  it('L0/L1 不超 manifest 预算', () => {
    expect(A.build('areca_palm', 0, seedOf('areca_palm', 0, 7), 0).tris).toBeLessThanOrEqual(10000);
    expect(A.build('areca_palm', 0, seedOf('areca_palm', 0, 7), 1).tris).toBeLessThanOrEqual(1200);
  });
});
