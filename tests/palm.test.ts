import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';

// 棕榈 / 槟榔按参考图（reference/*.png）的可量化验收：
// 冠形、老叶裙、小叶密度、冠轴与果串。只量几何与顶点色，不看渲染。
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

type P3 = { x: number; y: number; z: number };
type C3 = { r: number; g: number; b: number };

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

/** 叶几何的包围盒高度、冠半径，以及绿叶 / 枯叶各自的最低点。 */
function leafStats(out: any) {
  let minY = Infinity;
  let maxY = -Infinity;
  let maxR = 0;
  let greenMinY = Infinity;
  let brownMinY = Infinity;
  eachVert(out.leaf, (p, c) => {
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
    maxR = Math.max(maxR, Math.hypot(p.x, p.z));
    if (c.g > c.r) greenMinY = Math.min(greenMinY, p.y);
    else brownMinY = Math.min(brownMinY, p.y);
  });
  return { height: maxY - minY, maxR, greenMinY, brownMinY };
}

describe('棕榈（Trachycarpus fortunei）', () => {
  it('冠成球形，不是水平圆盘', () => {
    for (let v = 0; v < 3; v++) {
      for (let seed = 1; seed <= 4; seed++) {
        const s = leafStats(A.build('palm', v, seed, 0));
        const ratio = s.height / (2 * s.maxR);          // 叶包围盒高 / 冠径
        expect(ratio, `v${v} seed=${seed}`).toBeGreaterThanOrEqual(0.55);
        expect(ratio, `v${v} seed=${seed}`).toBeLessThanOrEqual(1.4);
      }
    }
  });

  it('老叶裙垂在绿冠之下', () => {
    for (let v = 0; v < 3; v++) {
      for (let seed = 1; seed <= 4; seed++) {
        const s = leafStats(A.build('palm', v, seed, 0));
        expect(s.greenMinY - s.brownMinY, `v${v} seed=${seed}`).toBeGreaterThanOrEqual(0.5);
      }
    }
  });

  it('L0/L1 不超 manifest 预算', () => {
    expect(A.build('palm', 0, 7, 0).tris).toBeLessThanOrEqual(12000);
    expect(A.build('palm', 0, 7, 1).tris).toBeLessThanOrEqual(1200);
  });
});

describe('槟榔（Areca catechu）', () => {
  it('小叶 30–50 对（按面数反推）', () => {
    for (let v = 0; v < 3; v++) {
      for (let seed = 1; seed <= 4; seed++) {
        const out = A.build('areca_palm', v, seed, 0);
        const leafTris = out.leaf.getAttribute('position').count / 3;
        // 10 片复叶 × 30 对 × 2 侧 × 2 三角 = 1200 是下限
        expect(leafTris, `v${v} seed=${seed}`).toBeGreaterThanOrEqual(1200);
      }
    }
  });

  it('有绿色冠轴与橙红果串', () => {
    for (let v = 0; v < 3; v++) {
      for (let seed = 1; seed <= 4; seed++) {
        const out = A.build('areca_palm', v, seed, 0);
        const shaft = countVerts(out.leaf, (p, c) =>
          c.g > c.r + 0.08 && p.y > 0.85 * out.height && Math.hypot(p.x, p.z) < 0.25);
        expect(shaft, `冠轴 v${v} seed=${seed}`).toBeGreaterThanOrEqual(24);
        const fruit = countVerts(out.leaf, (p, c) => c.r > 0.55 && c.g < 0.5 && c.b < 0.25);
        expect(fruit, `果串 v${v} seed=${seed}`).toBeGreaterThanOrEqual(20);
      }
    }
  });

  it('L0/L1 不超 manifest 预算', () => {
    expect(A.build('areca_palm', 0, 7, 0).tris).toBeLessThanOrEqual(10000);
    expect(A.build('areca_palm', 0, 7, 1).tris).toBeLessThanOrEqual(1200);
  });
});
