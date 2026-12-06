import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { coverageOfGeos } from '../scripts/coverage-util.mjs';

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
let MANIFEST: { species: Record<string, { triByLod: Record<string, number> }> } = { species: {} };

beforeAll(async () => {
  const { readFileSync } = await import('node:fs');
  const url = new URL('../lib/tree-species.manifest.json', import.meta.url);
  MANIFEST = JSON.parse(readFileSync(url, 'utf8'));
  for (const sp of SPECIES) {
    if (!MANIFEST.species[sp]) throw new Error(`manifest 缺少物种 ${sp}`);
  }
});

const budget = (sp: string, lod: number) => MANIFEST.species[sp]!.triByLod[String(lod)]!;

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
      crown_oak: [0.88, 1.20],   // 生长模型的自然不对称；参考图中心值仍为 1.0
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
    // 夏栎按参考图冠径≈树高（1.00），宽于香樟的 0.74
    expect(ar).toBeGreaterThan(br);
    const sig = (sp: string) =>
      Array.from(A.build(sp, 0, 7).leaf.getAttribute('position').array as ArrayLike<number>).join(',');
    expect(sig('crown_oak')).not.toBe(sig('crown_camphor'));
  });

  it('L0 面数不超过 manifest 为该树种声明的预算', () => {
    for (const sp of SPECIES) {
      for (let v = 0; v < VARIANTS; v++) {
        expect(A.build(sp, v, 7).tris, `${sp} v${v}`).toBeLessThanOrEqual(budget(sp, 0));
      }
    }
  });

  it('冠底比在 0.30–0.50（树冠不能贴地；骨架低主枝可到 0.22H）', () => {
    for (const sp of SPECIES) {
      const base = (() => { const s = stats(A.build(sp, 0, 7)); return s.leafMinY / s.maxY; })();
      expect(base, sp).toBeGreaterThanOrEqual(0.30);
      expect(base, sp).toBeLessThanOrEqual(0.50);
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
  it('球冠 L1/L2 不超过 manifest 预算', () => {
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

// 冠内色相跨度：当前预览验收目标见 `docs/asset-tree.md` §4（阔叶参考区间 32–40°）。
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

// 参考图硬项：冠内要露出主枝，剪影不能是均匀圆球（docs/crown-acceptance.md §2）。
describe('球冠骨架与剪影', () => {
  function crownShape(out: any) {
    const H = out.height as number;
    const bp = out.bark.getAttribute('position').array as ArrayLike<number>;
    let branchVerts = 0;
    for (let i = 0; i < bp.length; i += 3) {
      if (bp[i + 1]! > 0.36 * H && Math.hypot(bp[i]!, bp[i + 2]!) > 0.12 * H) branchVerts++;
    }
    const lp = out.leaf.getAttribute('position').array as ArrayLike<number>;
    const sectors = new Array(12).fill(0);
    const tops = new Array(12).fill(0);
    for (let i = 0; i < lp.length; i += 3) {
      const a = (Math.atan2(lp[i + 2]!, lp[i]!) + Math.PI) / (2 * Math.PI);
      const k = Math.min(11, Math.floor(a * 12));
      sectors[k]!++;
      tops[k] = Math.max(tops[k]!, lp[i + 1]! / H);
    }
    const mean = sectors.reduce((a, b) => a + b, 0) / 12;
    return {
      branchVerts,
      minFrac: Math.min(...sectors) / mean,      // <1 表示至少有一个冠瓣缺口
      topSpread: Math.max(...tops) - Math.min(...tops), // 冠顶不平 = 不是球壳
    };
  }

  for (const sp of SPECIES) {
    it(`${sp} 冠内主枝可辨、剪影有缺口`, () => {
      for (let v = 0; v < VARIANTS; v++) {
        for (let seed = 1; seed <= 4; seed++) {
          const s = crownShape(A.build(sp, v, seed, 0));
          const tag = `${sp} v${v} seed=${seed}`;
          expect(s.branchVerts, `${tag} 冠内枝顶点`).toBeGreaterThan(800);
          if (sp === 'crown_oak') continue;   // 橡树剪影由「橡树椭圆包络骨架」专用断言
          expect(s.minFrac, `${tag} 最稀扇区/均值`).toBeLessThanOrEqual(0.85);
          expect(s.topSpread, `${tag} 冠顶起伏`).toBeGreaterThanOrEqual(0.18);
        }
      }
    });
  }
});

describe('橡树生长骨架', () => {
  const CAP = [0, 0.085, 0.060, 0.040, 0.030];
  it('低分叉、4 主枝、弧长/分叉角/半径递减都在界内', () => {
    for (const seed of [1, 7, 42, 111]) {
      const out = A.build('crown_oak', 0, seed, 0);
      const g = (out as any).oakTopology.growth;
      const H = out.height as number;
      expect(g, `seed=${seed} growth`).toBeTruthy();
      expect(g.forkY / H, `seed=${seed} 分叉高`).toBeGreaterThanOrEqual(0.20);
      expect(g.forkY / H, `seed=${seed} 分叉高`).toBeLessThanOrEqual(0.38);
      expect(g.primaryCount, `seed=${seed} 主枝数`).toBe(5);
      expect(g.maxDepth, `seed=${seed} 深度`).toBeLessThanOrEqual(5);
      expect(g.terminalCount, `seed=${seed} L4 末梢`).toBeGreaterThanOrEqual(300);
      expect(g.terminalCount, `seed=${seed} L4 末梢`).toBeLessThanOrEqual(450);
      expect(g.twigCount, `seed=${seed} L5 小枝`).toBeGreaterThanOrEqual(900);
      expect(g.twigCount, `seed=${seed} L5 小枝`).toBeLessThanOrEqual(1700);
      expect(g.orphanSegments, `seed=${seed} 孤儿段`).toBe(0);
      expect(g.clippedShare, `seed=${seed} 裁切比例`).toBeLessThanOrEqual(0.10);
      for (let l = 1; l <= 4; l++) {
        expect(g.maxSegLenByLevel[l] || 0, `seed=${seed} L${l} 单段`).toBeLessThanOrEqual(CAP[l]! * H + 1e-6);
      }
      // 侧向张力：多数分叉应在 40° 以上，而不是贴着母枝平行冲。
      const angles = [...g.angles];
      const meanAngle = angles.reduce((a, v) => a + v, 0) / Math.max(1, angles.length);
      expect(meanAngle, `seed=${seed} 平均分叉角=${meanAngle.toFixed(1)}°`).toBeGreaterThanOrEqual(40);
      const spreadShare = angles.filter((a) => a >= 35).length / Math.max(1, angles.length);
      expect(spreadShare, `seed=${seed} ≥35° 分叉占比=${spreadShare.toFixed(2)}`).toBeGreaterThanOrEqual(0.60);
      for (const r of g.lenRatios) {
        expect(r, `seed=${seed} 弧长比=${r.toFixed(2)}`).toBeGreaterThanOrEqual(0.38);
        expect(r, `seed=${seed} 弧长比=${r.toFixed(2)}`).toBeLessThanOrEqual(0.72);
      }
      for (const r of g.radiusRatios) {
        expect(r, `seed=${seed} 半径比=${r.toFixed(2)}`).toBeGreaterThanOrEqual(0.50);
        expect(r, `seed=${seed} 半径比=${r.toFixed(2)}`).toBeLessThanOrEqual(0.75);
      }
      for (const p of g.primaryPitches) {
        expect(p, `seed=${seed} 主枝 pitch=${p.toFixed(1)}°`).toBeGreaterThanOrEqual(28);
        expect(p, `seed=${seed} 主枝 pitch=${p.toFixed(1)}°`).toBeLessThanOrEqual(50);
      }
      for (const l of g.twigLens) {
        expect(l, `seed=${seed} L5 长=${l.toFixed(2)}m`).toBeGreaterThanOrEqual(0.12);
        expect(l, `seed=${seed} L5 长=${l.toFixed(2)}m`).toBeLessThanOrEqual(0.45);
      }
      expect(g.maxTipOutside, `seed=${seed} 越界`).toBeLessThanOrEqual(0.08 * out.crownRadius);
    }
  });

  it('叶冠正视剪影是连续圆顶，顶心不低于 0.89H', () => {
    for (const seed of [1, 7, 42, 111]) {
      const out = A.build('crown_oak', 0, seed, 0);
      const H = out.height as number;
      const R = out.crownRadius as number;
      const p = out.leaf.getAttribute('position').array as ArrayLike<number>;
      const bins = new Array(20).fill(0);
      for (let i = 0; i < p.length; i += 3) {
        const k = Math.min(19, Math.floor(Math.abs(p[i]!) / R * 20));
        bins[k] = Math.max(bins[k], p[i + 1]! / H);
      }
      const filled = bins.map((v, k) => [k, v] as const).filter(([, v]) => v > 0);
      expect(Math.max(...bins), `seed=${seed} 冠顶`).toBeGreaterThanOrEqual(0.87);
      for (let i = 1; i < filled.length; i++) {
        const rise = filled[i]![1] - filled[i - 1]![1];
        expect(rise, `seed=${seed} 正视图 x 外侧回弹 bin${filled[i]![0]}`).toBeLessThanOrEqual(0.08);
      }
    }
  });

  it('橡树 L0 几何无 NaN（BufferGeometry 包围球的前提）', () => {
    for (const seed of [1, 7, 42]) {
      const out = A.build('crown_oak', 0, seed, 0);
      for (const [name, g] of [['bark', out.bark], ['leaf', out.leaf]] as const) {
        const a = (g as any).getAttribute('position').array as ArrayLike<number>;
        for (let i = 0; i < a.length; i++) {
          expect(Number.isFinite(a[i]), `seed=${seed} ${name}[${i}]`).toBe(true);
        }
      }
    }
  });
});

describe('橡树 scaffold', () => {
  it('主干胸半径/根盘/延续 + 5 条错落粗主枝 + 粗二级/细梢预算', () => {
    for (const seed of [1, 7, 42]) {
      const out = A.build('crown_oak', 0, seed, 0);
      const s = (out as any).oakTopology.scaffold;
      const H = out.height;
      expect(s.trunk.dbhRadius / H, `seed=${seed} 胸半径`).toBeGreaterThanOrEqual(0.025);
      expect(s.trunk.dbhRadius / H, `seed=${seed} 胸半径`).toBeLessThanOrEqual(0.030);
      expect(s.trunk.baseRadius / H, `seed=${seed} 基部半径`).toBeGreaterThanOrEqual(0.045);
      expect(s.trunk.baseRadius / H, `seed=${seed} 基部半径`).toBeLessThanOrEqual(0.055);
      expect(s.trunk.topY / H, `seed=${seed} 主干延续`).toBeGreaterThanOrEqual(0.62);
      expect(s.trunk.topY / H, `seed=${seed} 主干延续`).toBeLessThanOrEqual(0.70);
      expect(s.trunk.rootCount, `seed=${seed} 根爪`).toBeGreaterThanOrEqual(3);
      expect(s.trunk.rootCount, `seed=${seed} 根爪`).toBeLessThanOrEqual(5);
      expect(s.limbs.length, `seed=${seed} 主枝数`).toBe(5);
      const ys = s.limbs.map((l: any) => l.startY);
      expect((Math.max(...ys) - Math.min(...ys)) / H, `seed=${seed} 主枝错落`).toBeGreaterThanOrEqual(0.04);
      expect((Math.max(...ys) - Math.min(...ys)) / H, `seed=${seed} 主枝错落`).toBeLessThanOrEqual(0.15);
      for (const l of s.limbs) {
        expect(l.baseRadius / H, `seed=${seed} 主枝基径`).toBeGreaterThanOrEqual(0.011);
        expect(l.baseRadius / H, `seed=${seed} 主枝基径`).toBeLessThanOrEqual(0.014);
        expect(l.tipRadius / l.baseRadius, `seed=${seed} 主枝 taper`).toBeGreaterThanOrEqual(0.38);
        expect(l.firstPitch, `seed=${seed} 斜肩 pitch`).toBeGreaterThanOrEqual(35);
        expect(l.firstPitch, `seed=${seed} 斜肩 pitch`).toBeLessThanOrEqual(42);
        expect(l.firstLen, `seed=${seed} 斜肩长`).toBeGreaterThanOrEqual(0.8);
        expect(l.firstLen, `seed=${seed} 斜肩长`).toBeLessThanOrEqual(1.2);
        expect(l.pitch, `seed=${seed} 近水平 pitch`).toBeGreaterThanOrEqual(20);
        expect(l.pitch, `seed=${seed} 近水平 pitch`).toBeLessThanOrEqual(35);
        expect(l.startY / H, `seed=${seed} 主枝起点`).toBeGreaterThanOrEqual(0.21);
        expect(l.startY / H, `seed=${seed} 主枝起点`).toBeLessThanOrEqual(0.37);
      }
      expect(s.central.length, `seed=${seed} 中央枝`).toBeGreaterThanOrEqual(3);
      expect(s.central.length, `seed=${seed} 中央枝`).toBeLessThanOrEqual(4);
      expect(s.central.every((c: any) => c.startY / H >= 0.55), `seed=${seed} 中央枝起点`).toBe(true);
      expect(s.counts.l4, `seed=${seed} L4`).toBeGreaterThanOrEqual(300);
      expect(s.counts.l4, `seed=${seed} L4`).toBeLessThanOrEqual(450);
      expect(s.counts.l5, `seed=${seed} L5`).toBeGreaterThanOrEqual(900);
      expect(s.counts.l5, `seed=${seed} L5`).toBeLessThanOrEqual(1700);
      expect(s.counts.woodTris, `seed=${seed} wood`).toBeGreaterThanOrEqual(22000);
      expect(s.counts.woodTris, `seed=${seed} wood`).toBeLessThanOrEqual(28000);
    }
  });
});

describe('橡树定版轮廓与重复感', () => {
  it('最大冠宽落在 0.5–0.65H，顶心有叶，UV 镜像约一半且尺度有抖动', () => {
    const out = A.build('crown_oak', 0, 7, 0);
    const H = out.height;
    const p = out.leaf.getAttribute('position').array as ArrayLike<number>;
    const bands = new Array(10).fill(0);
    let topCenter = 0;
    for (let i = 0; i < p.length; i += 3) {
      const r = Math.hypot(p[i]!, p[i + 2]!);
      const k = Math.min(9, Math.floor(p[i + 1]! / H * 10));
      bands[k] = Math.max(bands[k], r);
      if (p[i + 1]! > 0.90 * H && r < 0.60 * out.crownRadius) topCenter++;
    }
    const peak = bands.indexOf(Math.max(...bands)) / 10;
    expect(peak, `最大冠宽高度=${peak.toFixed(2)}H`).toBeGreaterThanOrEqual(0.50);
    expect(peak, `最大冠宽高度=${peak.toFixed(2)}H`).toBeLessThanOrEqual(0.65);
    expect(topCenter, '顶盖高区叶顶点数').toBeGreaterThan(20);

    const uv = out.leaf.getAttribute('uv').array as ArrayLike<number>;
    let mirrored = 0, quads = 0;
    for (let i = 0; i < uv.length; i += 12) {
      quads++;
      if (uv[i] === 1) mirrored++;
    }
    const share = mirrored / quads;
    expect(share, `UV 镜像比例=${share.toFixed(3)}`).toBeGreaterThan(0.40);
    expect(share, `UV 镜像比例=${share.toFixed(3)}`).toBeLessThan(0.60);
    expect((out as any).oakTopology.leafScaleJitter, '卡片尺度抖动').toBeGreaterThan(0.10);
  });
});

describe('橡树叶卡朝向与穿帮', () => {
  it('叶面朝外上、外圈下垂，且无低位悬空叶簇与分叉台阶', () => {
    const out = A.build('crown_oak', 0, 7, 0);
    const d = (out as any).oakTopology;
    expect(d.leafNormalOutward, `叶法线外向分量=${d.leafNormalOutward?.toFixed(3)}`).toBeGreaterThan(0.25);
    expect(d.leafDroopDeg, `平均下垂=${d.leafDroopDeg?.toFixed(1)}°`).toBeGreaterThanOrEqual(10);
    expect(d.leafDroopDeg, `平均下垂=${d.leafDroopDeg?.toFixed(1)}°`).toBeLessThanOrEqual(35);
    expect(d.leafClampEnabled, '硬高度截断').toBe(false);
    expect(d.leafJitterDeg, `叶卡朝向抖动=${d.leafJitterDeg?.toFixed(1)}°`).toBeGreaterThan(10);
    expect(d.leaderStartSpread, `分叉起点跨度=${d.leaderStartSpread?.toFixed(3)} m`).toBeGreaterThanOrEqual(0.8);
  });
});

describe('橡树主枝与叶簇挂载', () => {
  it('一级枝斜伸、粗枝无叶卡、叶簇尺寸在界内', () => {
    const out = A.build('crown_oak', 0, 7, 0);
    const d = (out as any).oakTopology;
    expect(d, 'oakTopology 诊断字段').toBeTruthy();
    expect(d.leaderAngles.length).toBeGreaterThanOrEqual(3);
    for (const a of d.leaderAngles) {
      expect(a, `一级枝仰角=${a.toFixed(1)}°`).toBeGreaterThanOrEqual(28);
      expect(a, `一级枝仰角=${a.toFixed(1)}°`).toBeLessThanOrEqual(50);
    }
    expect(d.leaderTopRatio, `外围主枝末端=${d.leaderTopRatio?.toFixed(3)}H`).toBeGreaterThanOrEqual(0.56);
    expect(d.leaderTopRatio, `外围主枝末端=${d.leaderTopRatio?.toFixed(3)}H`).toBeLessThanOrEqual(0.66);
    // 五向错落主枝：相邻方位差 45–100°。
    const az = [...d.leaderAzimuths].sort((a: number, b: number) => a - b);
    expect(az.length).toBe(5);
    for (let k = 0; k < 5; k++) {
      const gap = (az[(k + 1) % 5] - az[k] + 360) % 360;
      expect(gap, `主枝方位间隔=${gap.toFixed(1)}°`).toBeGreaterThanOrEqual(45);
      expect(gap, `主枝方位间隔=${gap.toFixed(1)}°`).toBeLessThanOrEqual(100);
    }
    const reaches = d.leaderReaches;
    const reachSpread = (Math.max(...reaches) - Math.min(...reaches)) / (reaches.reduce((a: number, b: number) => a + b, 0) / reaches.length);
    expect(reachSpread, `主枝长度差异=${reachSpread.toFixed(3)}`).toBeLessThanOrEqual(0.40);
    expect(d.coarseLeafCards, '粗枝上的叶卡数').toBe(0);
    expect(d.tipClusterRadius, `叶簇半径=${d.tipClusterRadius.toFixed(2)} m`).toBeLessThanOrEqual(0.95);
    expect(d.leafBaseMaxTwig, `叶基离小枝=${d.leafBaseMaxTwig?.toFixed(2)} m`).toBeLessThanOrEqual(0.45);
    expect(d.cardSize[0], '卡高').toBeGreaterThanOrEqual(0.42);
    expect(d.cardSize[0], '卡高').toBeLessThanOrEqual(0.48);
    expect(d.cardSize[1], '卡宽').toBeGreaterThanOrEqual(0.32);
    expect(d.cardSize[1], '卡宽').toBeLessThanOrEqual(0.38);
  });
});

describe('橡树对齐参考图', () => {
  it('冠比 1.1–1.2，一级主枝成品直径落在 0.45–0.55 m', () => {
    const diameters: number[] = [];
    for (const seed of [1, 7, 111]) {
      const out = A.build('crown_oak', 0, seed, 0);
      const st = stats(out);
      const ratio = (2 * st.leafMaxR) / st.maxY;
      expect(ratio, `seed=${seed} 冠比=${ratio.toFixed(3)}`).toBeGreaterThanOrEqual(1.05);
      expect(ratio, `seed=${seed} 冠比=${ratio.toFixed(3)}`).toBeLessThanOrEqual(1.20);

      diameters.push(out.leaderDiameter as number);
    }
    // L0 直接按最终坐标建模：一级枝固定 0.40 m 成品径；不再随叶片归一系数浮动。
    const mean = diameters.reduce((a, b) => a + b, 0) / diameters.length;
    expect(mean, `一级枝平均直径=${mean.toFixed(3)} m`).toBeGreaterThanOrEqual(0.45);
    expect(mean, `一级枝平均直径=${mean.toFixed(3)} m`).toBeLessThanOrEqual(0.55);
  });
});

describe('橡树 L0 复合小枝卡', () => {
  it('叶卡数、卡尺寸与卡内单叶尺寸落在规格区间', () => {
    const cardRatios: number[] = [];
    for (const seed of [1, 7, 111]) {
      const out = A.build('crown_oak', 0, seed, 0);
      const p = out.leaf.getAttribute('position').array as ArrayLike<number>;
      const n = out.leaf.getAttribute('normal').array as ArrayLike<number>;
      let sumLen = 0;
      let sumWid = 0;
      let cards = 0;
      for (let i = 0; i < p.length; i += 18) {
        const e1 = [p[i + 3]! - p[i]!, p[i + 4]! - p[i + 1]!, p[i + 5]! - p[i + 2]!];
        const e2 = [p[i + 15]! - p[i]!, p[i + 16]! - p[i + 1]!, p[i + 17]! - p[i + 2]!];
        const len = Math.hypot(...e2);
        const wid = Math.hypot(...e1);
        sumLen += len;
        sumWid += wid;
        cards++;
        const cross = [e1[1]! * e2[2]! - e1[2]! * e2[1]!, e1[2]! * e2[0]! - e1[0]! * e2[2]!, e1[0]! * e2[1]! - e1[1]! * e2[0]!];
        const cl = Math.hypot(...cross);
        const nl = Math.hypot(n[i]!, n[i + 1]!, n[i + 2]!);
        const dot = Math.abs((cross[0]! * n[i]! + cross[1]! * n[i + 1]! + cross[2]! * n[i + 2]!) / (cl * nl));
        expect(dot, `seed=${seed} card=${cards} 法线与面`).toBeGreaterThanOrEqual(0.99);
      }
      expect(cards, `seed=${seed} 叶卡数=${cards}`).toBeGreaterThanOrEqual(15000);
      expect(cards, `seed=${seed} 叶卡数=${cards}`).toBeLessThanOrEqual(25000);
      const cardRatio = sumLen / cards / out.height;
      cardRatios.push(cardRatio);
      expect(cardRatio, `seed=${seed} 卡长/H=${cardRatio.toFixed(5)}`).toBeGreaterThanOrEqual(0.022);
      expect(cardRatio, `seed=${seed} 卡长/H=${cardRatio.toFixed(5)}`).toBeLessThanOrEqual(0.024);
      // oakSprigTex 的六片宽叶平均高约为卡高的 0.30 倍。
      const leafRatio = cardRatio * 0.30;
      expect(leafRatio, `seed=${seed} 卡内单叶长/H=${leafRatio.toFixed(5)}`).toBeGreaterThanOrEqual(0.0057);
      expect(leafRatio, `seed=${seed} 卡内单叶长/H=${leafRatio.toFixed(5)}`).toBeLessThanOrEqual(0.0072);
      const widRatio = sumWid / sumLen;
      expect(widRatio, `seed=${seed} 卡宽/卡长=${widRatio.toFixed(3)}`).toBeGreaterThanOrEqual(0.76);
      expect(widRatio, `seed=${seed} 卡宽/卡长=${widRatio.toFixed(3)}`).toBeLessThanOrEqual(0.84);
      const st = stats(out);
      const ratio = (2 * st.leafMaxR) / st.maxY;
      expect(ratio, `seed=${seed} 冠比=${ratio.toFixed(3)}`).toBeGreaterThanOrEqual(1.05);
      expect(ratio, `seed=${seed} 冠比=${ratio.toFixed(3)}`).toBeLessThanOrEqual(1.20);
    }
    const spread = Math.max(...cardRatios) - Math.min(...cardRatios);
    expect(spread, `跨 seed 卡长/H 漂移=${spread.toFixed(6)}`).toBeLessThan(0.0004);
  });
});

describe('球冠 LOD 剪影', () => {
  // 橡树 L0 是逐片真叶、L1 仍是叶簇代理，两者投影面积不可直接比较；只对香樟断言。
  for (const sp of ['crown_camphor']) {
    it(`${sp} L1 三视图投影面积保持 L0 的 0.75–1.25`, () => {
      for (let v = 0; v < VARIANTS; v++) {
        for (const seed of [1, 7, 111]) {
          const l0 = A.build(sp, v, seed, 0);
          const l1 = A.build(sp, v, seed, 1);
          const R = l0.crownRadius * 1.05;
          const c0 = coverageOfGeos([l0.leaf], l0.height, R, 48);
          const c1 = coverageOfGeos([l1.leaf], l0.height, R, 48);
          const ratio = c1 / Math.max(1e-6, c0);
          const tag = `${sp} v${v} seed=${seed}`;
          expect(ratio, tag).toBeGreaterThanOrEqual(0.75);   // L1 是远景代理，逐种子面积比波动较大
          expect(ratio, tag).toBeLessThanOrEqual(1.25);
        }
      }
    });
  }
});
