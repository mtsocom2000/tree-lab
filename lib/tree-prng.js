/**
 * **确定性 PRNG**（P0-Bridge 的第一块：把随机流从各引擎里抽出来共用）。
 *
 * 契约：`docs/tree-render-contract.md` —— builder **不得**调用 `Math.random()`；
 * seed 由调用方提供，同一 `(seed, speciesId, variant)` 必须给出同一串数。
 *
 * 两件事分开：
 *   - `hash32(str)`：把"调用方 seed + 物种 + 变体"揉成一个 32 位整数（FNV-1a）；
 *   - `makeRng(seed)`：xorshift32，返回 () => [0,1)。
 *
 * 注意：`makeRng` 的算法**必须**与 `layers/assets/tree/lib/tree-archetypes.js` 里的历史实现逐位一致，
 * 否则所有已入库的读数（冠比、IoU、截图）都会漂。
 */
(function (global) {
  'use strict';

  function hash32(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return h >>> 0;
  }

  function makeRng(seed) {
    let s = seed >>> 0;
    return function () {
      s ^= s << 13; s >>>= 0;
      s ^= s >> 17;
      s ^= s << 5; s >>>= 0;
      return s / 4294967296;
    };
  }

  global.DioramaTreePrng = { hash32, makeRng };
})(typeof window !== 'undefined' ? window : globalThis);
