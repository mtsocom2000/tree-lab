import { beforeAll, describe, expect, it } from 'vitest';

let T: any;

beforeAll(async () => {
  const mod = '../lib/tree-textures.js';
  await import(/* @vite-ignore */ mod);
  T = (globalThis as any).DioramaTreeTextures;
});

describe('夏栎树皮贴图参数（第一步）', () => {
  it('底色灰褐 #968c7e，细密低摆幅纵裂 + 粗糙脊板', () => {
    expect(T.OAK_BARK).toBeTruthy();
    expect(T.OAK_BARK.base.toLowerCase()).toBe('#968c7e');
    expect(T.OAK_BARK.fissureWidth[1]).toBeLessThanOrEqual(2.2);
    expect(T.OAK_BARK.wobble[1]).toBeLessThanOrEqual(2.4);
    expect(T.OAK_BARK.fissureCount).toBeGreaterThanOrEqual(220);
    expect(T.OAK_BARK.plateCount).toBeGreaterThanOrEqual(60);
  });
});

describe('夏栎末梢小枝卡（第二步）', () => {
  it('22×28 cm 卡保持等比，6 叶增至 7–8 叶交叠（零面数成本补覆盖率）', () => {
    expect(T.OAK_SPRIG).toBeTruthy();
    expect(T.OAK_SPRIG.slots.length).toBeGreaterThanOrEqual(7);
    expect(T.OAK_SPRIG.slots.length).toBeLessThanOrEqual(8);
    expect(T.OAK_SPRIG.width / T.OAK_SPRIG.height).toBeCloseTo(22 / 28, 2);
  });
});
