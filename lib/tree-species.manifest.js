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
  global.DioramaTreeManifest = {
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
        1.8,
        2.5
      ],
      "crownBaseRatio": 0.42,
      "rootDepthRatio": 0.015,
      "maxTiltDeg": 4,
      "triByLod": {
        "0": 80000,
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
      "note": "2026-12-01 重做冠层（椭球填充 + 弯枝 + 侧小枝）后实测冠径/树高 1.66，tris 28.7k/30k；气根已减量。"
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
        15,
        25
      ],
      "crownRatioRange": [
        0.75,
        1.0
      ],
      "crownBaseRatio": 0.34,
      "rootDepthRatio": 0.001,
      "maxTiltDeg": 12,
      "triByLod": {
        "0": 18000,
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
      "note": "黄山松 Pinus hwangshanensis 的物种级形态（非迎客松个体）：15–25 m，冠幅很大、冠顶较平、主枝长而水平；针叶 2 针一束 5–8 cm。"
    },
    "masson_pine": {
      "speciesId": "masson_pine",
      "silhouetteClass": "pyramidal",
      "phenology": "evergreen",
      "heightRange": [
        24,
        32
      ],
      "crownRatioRange": [
        0.3,
        0.45
      ],
      "crownBaseRatio": 0.5,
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
        "evergreen"
      ],
      "budgetTier": "normal",
      "variants": 3,
      "status": "experimental",
      "note": "马尾松 Pinus massoniana：24–32 m（野外可达 45 m），树干较直、枝下高约 0.5H，冠宽塔形/伞形；针叶 2 针一束 12–20 cm、细柔微扭；上部树皮红褐。与黄山松的宽冠平顶、短针叶形成对照。"
    },
    "oil_pine": {
      "speciesId": "oil_pine",
      "silhouetteClass": "domed",
      "phenology": "evergreen",
      "heightRange": [
        16,
        25
      ],
      "crownRatioRange": [
        0.45,
        0.68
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
        "evergreen"
      ],
      "budgetTier": "normal",
      "variants": 3,
      "status": "experimental",
      "note": "油松 Pinus tabuliformis：16–25 m，树干较直、树冠圆顶/平顶、枝条平展或下垂；针叶 2(3) 针一束 6–15 cm、较硬。与黄山松的宽冠、马尾松的高窄冠形成第三种松属对照。"
    },
    "palm": {
      "speciesId": "palm",
      "silhouetteClass": "palm",
      "phenology": "evergreen",
      "heightRange": [
        7.5,
        7.7
      ],
      "crownRatioRange": [
        0.24,
        1.1
      ],
      "crownBaseRatio": 0.91,
      "rootDepthRatio": 0.001,
      "maxTiltDeg": 10,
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
      "note": "棕榈（常见棕树，Trachycarpus fortunei）：成株约 7.6 m（7.5–7.7 m）单干，冠顶 14 片掌状深裂叶，扇面约270°、叶柄缺口约90°，扇叶半径 0.65–0.95 m（顶部大而舒展、下部小而稀），裂片40条（底窄、中宽、尖端收尖，受重力下垂成弧），叶柄0.75–1 m；叶片按老嫩由绿转黄（中部只叶尖黄、下部整片黄），老叶下垂成裙；树干有结节。"
    },
    "crown_birch": {
      "speciesId": "crown_birch",
      "silhouetteClass": "oval",
      "phenology": "deciduous",
      "heightRange": [
        15,
        22
      ],
      "crownRatioRange": [
        0.38,
        0.6
      ],
      "crownBaseRatio": 0.35,
      "rootDepthRatio": 0.001,
      "maxTiltDeg": 5,
      "triByLod": {
        "0": 14000,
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
      "note": "垂枝白桦 Betula pendula（weeping birch）：15–22 m，细干、垂枝、白树皮带横向皮孔；三角状卵形锯齿叶。原白桦 B. platyphylla 的直立窄冠版本保留为后续变体。"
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
        1.04,
        1.04
      ],
      "crownBaseRatio": 0.3,
      "rootDepthRatio": 0.001,
      "maxTiltDeg": 6,
      "triByLod": {
        "0": 20000,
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
        0.68,
        0.8
      ],
      "crownBaseRatio": 0.34,
      "rootDepthRatio": 0.001,
      "maxTiltDeg": 4,
      "triByLod": {
        "0": 40000,
        "1": 2600,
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
      "note": "行道树形香樟（tree-02B），冠幅/树高实测带 0.68–0.80。L0 为高密度试形，seed 111 实测 37,194 tri；上限 40,000。视觉仍在实验验收中。"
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
        "1": 3800,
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
    },
    "areca_palm": {
      "speciesId": "areca_palm",
      "silhouetteClass": "palm",
      "phenology": "evergreen",
      "heightRange": [
        10,
        20
      ],
      "crownRatioRange": [
        0.125,
        0.32
      ],
      "crownBaseRatio": 0.92,
      "rootDepthRatio": 0.001,
      "maxTiltDeg": 8,
      "triByLod": {
        "0": 10000,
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
      "note": "槟榔 Areca catechu：10–20 m 单干，冠幅2.5–3 m，8–12片羽状复叶，单叶1–1.5 m（含叶柄可达2–2.7 m），小叶30–50对；热带庭院/行道树。"
    }
  }
};
})(typeof window !== 'undefined' ? window : globalThis);
