/**
 * 物种清单（同步版）。
 *
 * `tree-species.manifest.json` 是唯一真相源；这个文件只是它的**同步镜像**，
 * 经典脚本预览同步读取清单，没法在构建过程中 await fetch。
 *
 * **同步由测试保证**：`test/tree-manifest-sync.test.ts` 断言本文件与 JSON 深度相等。
 * 改 JSON 后请跑 `node tools/sync-manifest.mjs` 或直接改两边 —— 测试会红。
 */
(function (global) {
  'use strict';
  global.DioramaTreeManifest = {
    "version": 1,
    "note": "契约见 docs/tree-render-contract.md。单位米；几何由适配器归一化到 maxY = 1。加树时同步更新清单、builder、预览选项和测试。",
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
          0.30,
          0.50
        ],
        "crownBaseRatio": 0.1,
        "rootDepthRatio": 0.001,
        "maxTiltDeg": 4,
        "triByLod": {
          "0": 50000,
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
        "note": "Picea asperata 验收口径：建模参考冠比 [0.30, 0.50]，实测随生成器与 seed 校准；锥形，不适用 forest 阔叶角色带。"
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
        "note": "棕榈（Trachycarpus fortunei）：L0 建模目标 24 片掌状深裂叶（个体叶数差异大），约 40 条窄裂片；扇面几何约270°、基部缺口约90°，叶柄直达扇心圆盘（短 costa 位置）；棕褐叶鞘纤维形成棕衣，树干有叶痕、纤维和黄褐小叶基，老叶下垂成裙。"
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
          25
        ],
        "crownRatioRange": [
          1.0,
          1.0
        ],
        "crownBaseRatio": 0.325,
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
        "note": "合轴球冠 · 夏栎（参考 Quercus robur）。冠径≈树高（ratio 1.00），3–4 根粗主枝低位横展；L0 为约 2.4 万张八叶复合小枝卡（oakSprigTex，单叶约 0.12 m），归一后局部逆缩放保证枝径/叶尺寸落地。实测 H 19.9 / 冠径 19.9 / 总 tris 约 55k。"
      },
      "crown_camphor": {
        "speciesId": "crown_camphor",
        "silhouetteClass": "rounded",
        "phenology": "evergreen",
        "heightRange": [
          16,
          20
        ],
        "crownRatioRange": [
          0.55,
          0.7
        ],
        "crownBaseRatio": 0.28,
        "rootDepthRatio": 0.001,
        "maxTiltDeg": 4,
        "triByLod": {
          "0": 50000,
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
        "note": "A 方案行道树形香樟（Cinnamomum camphora）：H 16–20 m、冠径 10–12.5 m、枝下高 0.24–0.32H、5–7 根一级主枝、保留 0.65–0.72H 领导干；当前仅完成骨架入口，叶卡/材质待结构门后接入。"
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
