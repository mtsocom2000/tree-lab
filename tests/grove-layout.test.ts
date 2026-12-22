import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

let L: any;
const makeRng = (s: number) => {
  s >>>= 0;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
};

beforeAll(async () => {
  const layoutMod = '../lib/grove-layout.js';
  await import(/* @vite-ignore */ layoutMod);
  L = (globalThis as any).DioramaGroveLayout;
});

const opts = (seed: number, count = 24, patch = 46) => ({
  crownDia: 7.2, factor: 0.8, count, patch, rnd: makeRng(seed),
});

describe('树丛落位', () => {
  it('同 seed 完全一致，异 seed 不同', () => {
    const a = L.place(opts(111));
    const b = L.place(opts(111));
    const c = L.place(opts(222));
    expect(a.trees.map((t: any) => [t.x, t.z, t.scale, t.rot]))
      .toEqual(b.trees.map((t: any) => [t.x, t.z, t.scale, t.rot]));
    expect(a.trees.map((t: any) => [t.x, t.z]))
      .not.toEqual(c.trees.map((t: any) => [t.x, t.z]));
  });

  it('任意两树间距不小于双方 minD 的较大值', () => {
    const { trees } = L.place(opts(111, 24, 46));
    for (let i = 0; i < trees.length; i++) {
      for (let j = i + 1; j < trees.length; j++) {
        const d = Math.hypot(trees[i].x - trees[j].x, trees[i].z - trees[j].z);
        expect(d + 1e-9).toBeGreaterThanOrEqual(Math.max(trees[i].minD, trees[j].minD));
      }
    }
  });

  it('全部落在 patch 内地面上', () => {
    const patch = 46;
    const { trees } = L.place(opts(111, 24, patch));
    for (const t of trees) {
      expect(Math.abs(t.x)).toBeLessThanOrEqual(patch / 2);
      expect(Math.abs(t.z)).toBeLessThanOrEqual(patch / 2);
    }
  });

  it('林窗内没有树，且大小混生', () => {
    const { trees, clearing } = L.place(opts(111, 24, 46));
    for (const t of trees) {
      expect(Math.hypot(t.x - clearing.x, t.z - clearing.z)).toBeGreaterThanOrEqual(clearing.r);
    }
    const scales = trees.map((t: any) => t.scale);
    expect(Math.max(...scales) - Math.min(...scales)).toBeGreaterThan(0.4);
  });

  it('树丛模式云杉 L0/L1 叶材质与专用树皮接线完整（不会退回默认白材质）', () => {
    const html = readFileSync(join(process.cwd(), 'grove.html'), 'utf8');
    expect(html).toMatch(/spruce:\s*new THREE\.MeshLambertMaterial\(\{[^}]*tex\.spruceSprigTex/);
    expect(html).toMatch(/spruceBough:\s*new THREE\.MeshLambertMaterial\(\{[^}]*tex\.spruceBoughTex/);
    expect(html).toMatch(/spruceBarkMat\s*=\s*new THREE\.MeshLambertMaterial\(\{[^}]*tex\.spruceBarkTex/);
    expect(html).toMatch(/spruceBough'\s*\?\s*mats\.spruceBough\s*:\s*mats\.spruce/);
  });
});
