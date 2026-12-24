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
