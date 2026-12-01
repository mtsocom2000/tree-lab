/**
 * 物种清单（同步版）。
 *
 * `tree-species.manifest.json` 是唯一真相源；这个文件只是它的**同步镜像**，
 * 因为 `greybox.js` 是同步构建场景的，没法在构建途中 await fetch。
 *
 * **同步由测试保证**：`test/tree-manifest-sync.test.ts` 断言本文件与 JSON 深度相等。
 * 改 JSON 后请跑 `node tools/sync-manifest.mjs` 或直接改两边 —— 测试会红。
 */
(function (global) {
  'use strict';
  global.DioramaTreeManifest =   {
    "version": 1,
    "note": "契约见 doc/tree-scene-contract.md。单位米；几何由适配器归一化到 maxY = 1。加树只改这张表 + 注册 builder。",
    "roles": {
      "forest.broadleaf": {
        "crownBand": [
          0.95,
          1.15
        ],
        "status": "measured",
        "source": "concept/1.jpg 原生像素量三棵阔叶 0.93/1.06/1.15（06 §7.8、spec D23/D28）"
      }
    },
    "species": {
      "banyan": {
        "speciesId": "banyan",
        "silhouetteClass": "umbrella",
        "phenology": "evergreen",
        "heightRange": [
          19,
          22
        ],
        "crownRatioRange": [
          2.05,
          2.25
        ],
        "crownBaseRatio": 0.42,
        "rootDepthRatio": 0.01,
        "maxTiltDeg": 4,
        "triByLod": {
          "0": 40000,
          "1": 1500,
          "2": 300
        },
        "materialSlots": [
          "bark",
          "leaf"
        ],
        "atlasSlotsNeeded": [
          "bark",
          "deciduous"
        ],
        "budgetTier": "heavy",
        "variants": 3,
        "status": "pipeline-only",
        "note": "实测叶冠比 2.15（含卡片外沿）。2.15 → 0.96 需要 1.78x 压扁，超出 1.35 的允许范围，所以只能做管线验证，不能进默认路径。"
      },
      "spruce": {
        "speciesId": "spruce",
        "silhouetteClass": "conical",
        "phenology": "evergreen",
        "heightRange": [
          18,
          28
        ],
        "crownRatioRange": [
          0.44,
          0.56
        ],
        "crownBaseRatio": 0.1,
        "rootDepthRatio": 0.001,
        "maxTiltDeg": 4,
        "triByLod": {
          "0": 20000,
          "1": 1200,
          "2": 200
        },
        "materialSlots": [
          "bark",
          "leaf"
        ],
        "atlasSlotsNeeded": [
          "bark",
          "evergreen"
        ],
        "budgetTier": "heavy",
        "variants": 3,
        "status": "experimental",
        "note": "实测叶冠比 0.44–0.56（3 变体 × 4 seed，适配器口径）。锥形，不适用 forest 阔叶角色带。"
      },
      "weeping": {
        "speciesId": "weeping",
        "silhouetteClass": "weeping",
        "phenology": "deciduous",
        "heightRange": [
          10,
          16
        ],
        "crownRatioRange": [
          1.03,
          1.42
        ],
        "crownBaseRatio": 0.3,
        "rootDepthRatio": 0.001,
        "maxTiltDeg": 5,
        "triByLod": {
          "0": 16000,
          "1": 1200,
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
        "note": "实测 1.03–1.42：区间宽于 forest.broadleaf 的 0.95–1.15，故不胜任该角色（变体资格见契约 §4.1）。"
      },
      "twisted_pine": {
        "speciesId": "twisted_pine",
        "silhouetteClass": "umbrella",
        "phenology": "evergreen",
        "heightRange": [
          8,
          15
        ],
        "crownRatioRange": [
          1.12,
          1.75
        ],
        "crownBaseRatio": 0.45,
        "rootDepthRatio": 0.001,
        "maxTiltDeg": 12,
        "triByLod": {
          "0": 12000,
          "1": 1200,
          "2": 200
        },
        "materialSlots": [
          "bark",
          "leaf"
        ],
        "atlasSlotsNeeded": [
          "bark",
          "evergreen"
        ],
        "budgetTier": "normal",
        "variants": 3,
        "status": "experimental",
        "note": "实测 1.12–1.75；偏冠云盘，允许最大倾角 12°。"
      },
      "crown_oak": {
        "speciesId": "crown_oak",
        "silhouetteClass": "rounded",
        "phenology": "deciduous",
        "heightRange": [
          18,
          24
        ],
        "crownRatioRange": [
          1.0,
          1.0
        ],
        "crownBaseRatio": 0.32,
        "rootDepthRatio": 0.001,
        "maxTiltDeg": 6,
        "triByLod": {
          "0": 16000,
          "1": 1200,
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
        "note": "合轴球冠 · 橡树。主枝水平伸展（仅末根收顶 0.94H）、二级枝下垂、方位等分（顶视放射+顶端优势）；冠层为**连续体**：叶簇 0.74R 互相压叠，外轮廓读成圆弧，只在最下层（<0.40H）略稀；枝干与叶同归一（无长裸枝）、密叶簇贴图 crownLeafTex。L0 实测 15,422 tri（皮 1,874 / 叶 13,548）；H 19.0 / 冠径 19.0。"
      },
      "crown_camphor": {
        "speciesId": "crown_camphor",
        "silhouetteClass": "rounded",
        "phenology": "evergreen",
        "heightRange": [
          18,
          24
        ],
        "crownRatioRange": [
          1.02,
          1.02
        ],
        "crownBaseRatio": 0.34,
        "rootDepthRatio": 0.001,
        "maxTiltDeg": 4,
        "triByLod": {
          "0": 16000,
          "1": 1200,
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
        "note": "合轴球冠 · 香樟（tree-02B）。骨架与橡树同引擎，靠 profile.cards 提高叶密度（28/26）。L0 实测 15,784 tri（皮 1,192 / 叶 14,592）。视觉未验收。"
      },
      "bamboo": {
        "speciesId": "bamboo",
        "silhouetteClass": "columnar",
        "phenology": "evergreen",
        "heightRange": [
          7,
          11
        ],
        "crownRatioRange": [
          0.42,
          0.5
        ],
        "crownBaseRatio": 0.5,
        "rootDepthRatio": 0.0,
        "maxTiltDeg": 3,
        "triByLod": {
          "0": 16000,
          "1": 3500,
          "2": 1200
        },
        "materialSlots": [
          "bark",
          "leaf"
        ],
        "atlasSlotsNeeded": [
          "bark",
          "evergreen"
        ],
        "budgetTier": "light",
        "variants": 2,
        "status": "experimental",
        "note": "垂直梯度（w=sin(π(t-0.18)/0.80)）：0.18H 以下与 0.98H 以上不出枝，0.55–0.65H 最旺——枝条最长、每枝叶最多（≤5）、叶片最大；梢头 8% 为裸梢，仅 2 片幼叶且尺寸 ×0.55。基部收紧 0.34R、16–22 秆黄金角铺满、倾角 ±0.5rad 抖动；节上斜向上细杆；老嫩差 + 三点硬节环 + 节下白粉环。实测 L0（资产页）：H 9.9 m / 冠径 4.6 m / tris 15,513（秆 8,646 · 叶 6,867）。L1/L2 为预算目标值，尚未逐档实测。"
      }
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
