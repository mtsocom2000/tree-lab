/**
 * 树种原型注册与分发：仅保留夏栎（crown_oak）一棵标杆树。
 *
 * 骨架生成、挂叶规划与网格构建分别在 tree-skeleton.js / tree-crown.js；
 * 本文件只持有物种参数并把请求转给单一主路径。
 */
(function (global) {
  'use strict';

  function hash32(str) {
    const P = global.DioramaTreePrng;
    if (P && P.hash32) return P.hash32(str);
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function makeRng(seed) {
    const P = global.DioramaTreePrng;
    if (P && P.makeRng) return P.makeRng((seed >>> 0) || 1);
    let s = (seed >>> 0) || 1;
    return () => {
      s ^= s << 13; s >>>= 0;
      s ^= s >>> 17;
      s ^= s << 5; s >>>= 0;
      return s / 4294967296;
    };
  }

  const SPECIES = {
    crown_oak: {
      id: 'crown_oak',
      label: '夏栎',
      latin: 'Quercus robur',
      budgetMax: 500000,
      variants: 3,
      variantLabels: ['v0', 'v1', 'v2'],
      dimensions: {
        heightRange: [18, 24],
        crownDiameterRange: [18, 24],
        trunkRadiusRange: [0.48, 0.62],
        crownBaseRatio: [0.20, 0.24],
        rootFlareScale: 1.0,
      },
      topology: {
        builder: 'crown',
        profile: 'oak',
        trunkCount: [1, 1],
        primaryCountRange: [6, 8],
        branchLevels: 5,
      },
      foliage: {
        allowSubterminalFoliage: true,
        innerDark: 0.35,
        color: '#3f5f33',
      },
    },
  };

  function create(THREE) {
    let CROWN = null;
    function build(speciesId, variant, seed, lod, opts) {
      const cfg = SPECIES[speciesId];
      if (!cfg) throw new Error('unknown species: ' + speciesId);
      const derived = seed === undefined
        ? (7919 * ((variant || 0) + 3) + 104729 * speciesId.length) >>> 0
        : (seed >>> 0);
      const v = Number.isFinite(variant) ? variant : 0;
      const hr = makeRng(hash32('crown_oak:height:' + derived + ':' + v));
      const rnd = makeRng(derived);
      const H = cfg.dimensions.heightRange[0]
        + hr() * (cfg.dimensions.heightRange[1] - cfg.dimensions.heightRange[0]);
      if (!CROWN) {
        if (!global.DioramaCrown) throw new Error('tree-archetypes: load tree-crown.js first');
        CROWN = global.DioramaCrown.create(THREE);
      }
      const out = CROWN.build(cfg, rnd, H, v, lod || 0, Object.assign({}, opts || {}, { seed: derived }));
      out.speciesId = speciesId;
      return out;
    }
    return { build, SPECIES: Object.keys(SPECIES), config: SPECIES };
  }

  global.DioramaArchetypes = { create, SPECIES: Object.keys(SPECIES) };
})(typeof window !== 'undefined' ? window : globalThis);
