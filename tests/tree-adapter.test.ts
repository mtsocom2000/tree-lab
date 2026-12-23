import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import MANIFEST from '../lib/tree-species.manifest.json';

let A: any;

beforeAll(async () => {
  (globalThis as any).THREE = THREE;
  for (const mod of [
    '../lib/tree-prng.js',
    '../lib/tree-primitives.js',
    '../lib/tree-skeleton.js',
    '../lib/tree-crown.js',
    '../lib/tree-archetypes.js',
    '../lib/tree-adapter.js',
  ]) {
    await import(/* @vite-ignore */ mod);
  }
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

const oak = () => A.buildTreeInstance({ speciesId: 'crown_oak', variant: 0, seed: 7, lod: 0 });

describe('契约 C1：归一化', () => {
  it('夏栎最高点 = 1，根不低于 manifest 声明的埋深', () => {
    const inst = oak();
    const { min, max } = yRange(inst.parts);
    expect(max).toBeCloseTo(1, 2);
    expect(min).toBeGreaterThanOrEqual(-(inst.rootDepthRatio + 1e-3));
  });
});

describe('契约 C2：实例尺寸还原', () => {
  it('按契约公式缩放后，世界冠幅 = 目标冠幅（<2%）', () => {
    const inst = oak();
    const h = 20;
    const canopy = 20;
    const radial = canopy / (h * inst.crownRatio);
    const worldCrownDiameter = 2 * leafRadius(inst.parts) * h * radial;
    expect(Math.abs(worldCrownDiameter / canopy - 1)).toBeLessThan(0.02);
  });
});

describe('契约 C4：manifest 一致性', () => {
  it('crownRatio 落在 manifest 声明的区间内', () => {
    const spec = MANIFEST.species.crown_oak;
    const inst = oak();
    expect(inst.crownRatio).toBeGreaterThanOrEqual(spec.crownRatioRange[0]!);
    expect(inst.crownRatio).toBeLessThanOrEqual(spec.crownRatioRange[1]!);
  });

  it('tri 不超过该 LOD 的预算', () => {
    const spec = MANIFEST.species.crown_oak;
    const inst = oak();
    expect(inst.tri).toBeLessThanOrEqual(spec.triByLod['0']);
  });

  it('manifest 只保留 crown_oak 一个物种', () => {
    expect(Object.keys(MANIFEST.species)).toEqual(['crown_oak']);
  });

  it('materialSlots 只用 bark/leaf', () => {
    const inst = oak();
    for (const slot of inst.materialSlots) expect(['bark', 'leaf']).toContain(slot);
  });
});

describe('契约 C5：不泄漏材质/贴图', () => {
  it('返回体只含 slot 名，不含 Material / Texture 对象', () => {
    const inst = oak();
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
    expect(A.eligible(m, 'x', 'forest.broadleaf', 2)).toBe(true);
    expect(A.eligible(m, 'x', 'forest.broadleaf', 0)).toBe(false);
  });

  it('变体区间有一端出带就不算胜任', () => {
    const m: any = m0();
    m.species.x.variants = 1;
    m.species.x.variantRatios = [[1.10, 1.30]];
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

  it('真实 manifest 自身通过校验', () => {
    expect(A.validateManifest(MANIFEST)).toEqual([]);
  });

  it('夏栎落在 forest.broadleaf 角色带', () => {
    expect(A.eligible(MANIFEST, 'crown_oak', 'forest.broadleaf', 0)).toBe(true);
  });
});

describe('契约 C3：确定性', () => {
  const sig = (inst: any) =>
    inst.parts
      .map((p: any) => Array.from(p.geometry.getAttribute('position').array as ArrayLike<number>).join(','))
      .join('|');

  it('同一 (species, variant, seed) 两次构建逐字节一致', () => {
    const a = A.buildTreeInstance({ speciesId: 'crown_oak', variant: 0, seed: 7, lod: 0 });
    const b = A.buildTreeInstance({ speciesId: 'crown_oak', variant: 0, seed: 7, lod: 0 });
    expect(sig(a)).toBe(sig(b));
  });

  it('不同 seed 产出不同几何', () => {
    const a = A.buildTreeInstance({ speciesId: 'crown_oak', variant: 0, seed: 7, lod: 0 });
    const c = A.buildTreeInstance({ speciesId: 'crown_oak', variant: 0, seed: 8, lod: 0 });
    expect(sig(a)).not.toBe(sig(c));
  });
});
