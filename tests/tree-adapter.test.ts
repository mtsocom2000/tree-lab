import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import MANIFEST from '../lib/tree-species.manifest.json';

// web/ 下是经典 <script>（IIFE 挂全局），不是 ESM 模块。
// 用计算出来的说明符导入，避免 tsc 去解析一个没有 .d.ts 的 .js。
let A: any;

beforeAll(async () => {
  (globalThis as any).THREE = THREE;
  const primitives = '../lib/tree-primitives.js';
  await import(/* @vite-ignore */ primitives);
  const crown = '../lib/tree-crown.js';
  await import(/* @vite-ignore */ crown);
  const archetypes = '../lib/tree-archetypes.js';
  await import(/* @vite-ignore */ archetypes);
  const adapter = '../lib/tree-adapter.js';
  await import(/* @vite-ignore */ adapter);
  A = (globalThis as any).DioramaTreeAdapter;
  A.registerManifest(MANIFEST);
});

function yRange(parts: { geometry: THREE.BufferGeometry }[]) {
  let max = -Infinity;
  let min = Infinity;
  for (const { geometry: g } of parts) {
    const a = g.getAttribute('position').array as ArrayLike<number>;
    for (let i = 1; i < a.length; i += 3) {
      if (a[i]! > max) max = a[i]!;
      if (a[i]! < min) min = a[i]!;
    }
  }
  return { min, max };
}

/** 测试自己量叶片水平半径（归一化单位），不信任适配器报的 crownRatio。 */
function leafRadius(parts: { geometry: THREE.BufferGeometry; materialSlot: string }[]) {
  let r = 0;
  for (const { geometry: g, materialSlot } of parts) {
    if (materialSlot !== 'leaf') continue;
    const a = g.getAttribute('position').array as ArrayLike<number>;
    for (let i = 0; i < a.length; i += 3) {
      const d = Math.hypot(a[i]!, a[i + 2]!);
      if (d > r) r = d;
    }
  }
  return r;
}

describe('契约 C1：归一化', () => {
  it('banyan 的最高点 = 1，根不低于 manifest 声明的埋深', () => {
    const inst = A.buildTreeInstance({ speciesId: 'banyan', variant: 0, seed: 7, lod: 0 });
    const { min, max } = yRange(inst.parts);
    expect(max).toBeCloseTo(1, 2);
    expect(min).toBeGreaterThanOrEqual(-(inst.rootDepthRatio + 1e-3));
  });
});

describe('契约 C2：实例尺寸还原', () => {
  it('按契约公式缩放后，世界冠径 = 目标冠幅（±2%）', () => {
    const inst = A.buildTreeInstance({ speciesId: 'banyan', variant: 0, seed: 7, lod: 0 });
    const h = 20; // core 给的树高（米）
    const canopy = 19.2; // 0.96 × h
    const radial = canopy / (h * inst.crownRatio);
    const worldCrownDiameter = 2 * leafRadius(inst.parts) * h * radial;
    expect(Math.abs(worldCrownDiameter / canopy - 1)).toBeLessThan(0.02);
  });
});

describe('契约 C4：manifest 一致性', () => {
  it('crownRatio 落在 manifest 声明的区间内', () => {
    const spec = MANIFEST.species.banyan;
    const inst = A.buildTreeInstance({ speciesId: 'banyan', variant: 0, seed: 7, lod: 0 });
    expect(inst.crownRatio).toBeGreaterThanOrEqual(spec.crownRatioRange[0]!);
    expect(inst.crownRatio).toBeLessThanOrEqual(spec.crownRatioRange[1]!);
  });

  it('tri 不超过该 LOD 的预算', () => {
    const spec = MANIFEST.species.banyan;
    const inst = A.buildTreeInstance({ speciesId: 'banyan', variant: 0, seed: 7, lod: 0 });
    expect(inst.tri).toBeLessThanOrEqual(spec.triByLod['0']);
  });

  it('香樟实测冠幅与 L0 预算必须落在 manifest 声明内', () => {
    const spec = MANIFEST.species.crown_camphor;
    for (let variant = 0; variant < spec.variants; variant++) {
      for (const seed of [1, 7, 111, 20261105]) {
        const inst = A.buildTreeInstance({ speciesId: 'crown_camphor', variant, seed, lod: 0 });
        expect(inst.crownRatio).toBeGreaterThanOrEqual(spec.crownRatioRange[0]);
        expect(inst.crownRatio).toBeLessThanOrEqual(spec.crownRatioRange[1]);
        expect(inst.tri).toBeLessThanOrEqual(spec.triByLod['0']);
      }
    }
  });

  it('materialSlots 只用 bark/leaf', () => {
    const inst = A.buildTreeInstance({ speciesId: 'banyan', variant: 0, seed: 7, lod: 0 });
    for (const slot of inst.materialSlots) expect(['bark', 'leaf']).toContain(slot);
  });
});

describe('契约 C5：不泄漏材质/贴图', () => {
  it('返回体只有 slot 名，不含 Material / Texture 对象', () => {
    const inst = A.buildTreeInstance({ speciesId: 'banyan', variant: 0, seed: 7, lod: 0 });
    for (const p of inst.parts) {
      expect(['bark', 'leaf']).toContain(p.materialSlot);
      expect(p.material).toBeUndefined();
      expect(p.geometry.material).toBeUndefined();
    }
    const keys = Object.keys(inst).filter((k) => /material|texture/i.test(k));
    expect(keys).toEqual(['materialSlots']);
  });
});

describe('契约 C4b：角色带与物种资格', () => {
  const m0 = () => ({
    roles: {
      'forest.broadleaf': { crownBand: [0.95, 1.15], status: 'measured', source: 'concept/1.jpg' },
    },
    species: {
      x: { speciesId: 'x', crownRatioRange: [2.05, 2.25], status: 'experimental' },
    },
  });

  it('变体资格：只判被点到的那一个变体（区间口径）', () => {
    const m: any = m0();
    m.species.x.variants = 3;
    m.species.x.variantRatios = [[1.25, 1.30], [1.15, 1.20], [1.00, 1.05]];
    m.species.x.status = 'experimental';
    expect(A.eligible(m, 'x', 'forest.broadleaf', 2)).toBe(true);
    expect(A.eligible(m, 'x', 'forest.broadleaf', 0)).toBe(false);
  });

  it('变体区间有一端出带就不算胜任', () => {
    const m: any = m0();
    m.species.x.variants = 1;
    m.species.x.variantRatios = [[1.10, 1.30]];
    m.species.x.status = 'experimental';
    expect(A.eligible(m, 'x', 'forest.broadleaf', 0)).toBe(false);
  });

  it('不给变体时按物种整段判（保守）', () => {
    const m: any = m0();
    m.species.x.variants = 3;
    m.species.x.variantRatios = [[1.25, 1.30], [1.15, 1.20], [1.00, 1.05]];
    expect(A.eligible(m, 'x', 'forest.broadleaf')).toBe(false);
  });

  it('variantRatios 越出物种包络 → validateManifest 报问题', () => {
    const m: any = m0();
    m.species.x.variants = 2;
    m.species.x.variantRatios = [[1.10, 1.10], [2.80, 2.90]];
    expect(A.validateManifest(m).join(' ')).toMatch(/variantRatios/);
  });

  it('variantRatios 长度与 variants 不符 → 报问题', () => {
    const m: any = m0();
    m.species.x.variants = 3;
    m.species.x.variantRatios = [[1.10, 1.10], [1.20, 1.20]];
    expect(A.validateManifest(m).join(' ')).toMatch(/variantRatios/);
  });

  it('banyan 不胜任 forest 阔叶角色（2.05–2.25 不被 0.95–1.15 包含）', () => {
    expect(A.eligible(MANIFEST, 'banyan', 'forest.broadleaf')).toBe(false);
  });

  it('measured 角色缺 source → validateManifest 报问题', () => {
    const bad: any = m0();
    delete bad.roles['forest.broadleaf'].source;
    expect(A.validateManifest(bad).length).toBeGreaterThan(0);
  });

  it('标 default 但没有任何实测角色能胜任 → 报问题', () => {
    const bad: any = m0();
    bad.species.x.status = 'default';
    expect(A.validateManifest(bad).length).toBeGreaterThan(0);
  });

  it('真实 manifest 自身通过校验', () => {
    expect(A.validateManifest(MANIFEST)).toEqual([]);
  });

  it('球冠：夏栎冠比 1.1–1.15 已落入 forest 阔叶角色带，香樟仍不在', () => {
    // 夏栎按参考图建模：冠径≈1.1–1.15 倍树高，落在 forest.broadleaf 0.95–1.15。
    for (let v = 0; v < (MANIFEST as any).species.crown_oak.variants; v++) {
      expect(A.eligible(MANIFEST, 'crown_oak', 'forest.broadleaf', v), `crown_oak v${v}`).toBe(true);
    }
    // 香樟行道树冠比 0.68–0.80 仍不在旧角色带内
    for (let v = 0; v < (MANIFEST as any).species.crown_camphor.variants; v++) {
      expect(A.eligible(MANIFEST, 'crown_camphor', 'forest.broadleaf', v), `crown_camphor v${v}`).toBe(false);
    }
  });
});

describe('契约 C3：确定性', () => {
  const sig = (inst: any) =>
    inst.parts
      .map((p: any) => Array.from(p.geometry.getAttribute('position').array as ArrayLike<number>).join(','))
      .join('|');

  it('同 (species, variant, seed) 两次构建逐字节一致', () => {
    const a = A.buildTreeInstance({ speciesId: 'banyan', variant: 0, seed: 7, lod: 0 });
    const b = A.buildTreeInstance({ speciesId: 'banyan', variant: 0, seed: 7, lod: 0 });
    expect(sig(a)).toBe(sig(b));
  });

  it('不同 seed 产出不同几何', () => {
    const a = A.buildTreeInstance({ speciesId: 'banyan', variant: 0, seed: 7, lod: 0 });
    const c = A.buildTreeInstance({ speciesId: 'banyan', variant: 0, seed: 8, lod: 0 });
    expect(sig(a)).not.toBe(sig(c));
  });
});
