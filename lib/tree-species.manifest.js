/**
 * 物种清单（同步版）。
 * tree-species.manifest.json 是唯一真相源；本文件只是同步镜像。
 */
(function (global) {
  'use strict';
  global.DioramaTreeManifest = {
  "version": 1,
  "note": "契约见 docs/tree-render-contract.md。单位米；仅保留夏栎（crown_oak）标杆树；几何由适配器归一化到 maxY = 1。",
  "roles": {
    "forest.broadleaf": {
      "crownBand": [
        0.95,
        1.15
      ],
      "status": "measured",
      "source": "concept/1.jpg 原生像素量三棵阔叶 0.93/1.06/1.15（§6 §7.8、spec D23/D28）"
    }
  },
  "species": {
    "crown_oak": {
      "speciesId": "crown_oak",
      "silhouetteClass": "rounded",
      "phenology": "deciduous",
      "heightRange": [
        18,
        24
      ],
      "crownRatioRange": [
        1.08,
        1.14
      ],
      "crownBaseRatio": 0.22,
      "rootDepthRatio": 0.001,
      "maxTiltDeg": 6,
      "triByLod": {
        "0": 500000,
        "1": 3000,
        "2": 200
      },
      "materialSlots": [
        "bark",
        "leaf"
      ],
      "atlasSlotsNeeded": [
        "bark",
        "deciduous"
      ],
      "budgetTier": "normal",
      "variants": 3,
      "status": "experimental",
      "note": "夏栎 Quercus robur：5 级 TreeIR 骨架（约 2,000–2,140 枝轴）+ 固定 28×22 cm 八叶末梢小枝卡约 5.6 万张（±15% 微调），L0 约 21–24 万 tris（< 50 万上限），L1 ≤ 3,000，L2 ≤ 200。"
    }
  }
};
})(typeof window !== 'undefined' ? window : globalThis);
