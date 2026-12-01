import { beforeAll, describe, expect, it } from 'vitest';

// PRNG 抽离的第一条纪律：**算法必须与历史实现逐位一致**，
// 否则已入库的冠比 / IoU / 截图全部会漂。
let P: any;

beforeAll(async () => {
  const spec = '../lib/tree-prng.js';
  await import(/* @vite-ignore */ spec);
  P = (globalThis as any).DioramaTreePrng;
});

// 参考实现（抽离前 layers/assets/tree/lib/tree-archetypes.js 里的那份，逐字抄下来）
function refRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

describe('PRNG 抽离', () => {
  it('makeRng 与历史 xorshift32 逐位一致', () => {
    for (const seed of [1, 7, 12345, 0xdeadbeef]) {
      const a = P.makeRng(seed);
      const b = refRng(seed);
      for (let i = 0; i < 32; i++) {
        expect(a(), `seed=${seed} i=${i}`).toBe(b());
      }
    }
  });

  it('同 seed 可复现，不同 seed 不同', () => {
    expect(Array.from({ length: 8 }, P.makeRng(7))).toEqual(Array.from({ length: 8 }, P.makeRng(7)));
    expect(Array.from({ length: 8 }, P.makeRng(7))).not.toEqual(Array.from({ length: 8 }, P.makeRng(8)));
  });

  it('hash32 是 FNV-1a，且对同一字符串稳定', () => {
    // FNV-1a 32 位对 'a' 的已知值
    expect(P.hash32('a')).toBe(0xe40c292c);
    expect(P.hash32('crown_camphor:0:7')).toBe(P.hash32('crown_camphor:0:7'));
    expect(P.hash32('a')).not.toBe(P.hash32('b'));
  });

  it('输出的随机数落在 [0,1)', () => {
    const r = P.makeRng(99);
    for (let i = 0; i < 200; i++) {
      const v = r();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});
