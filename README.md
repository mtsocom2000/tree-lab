# tree-lab

按**形态特征**分类的程序化树库，配四视图 / Orbit 预览。从 `diorama` 的资产层（B）抽出，只保留树，不带地形。

## 快速开始

```bash
npm install
npm run dev          # http://127.0.0.1:4100/
npm test             # 6 个树测试
npm run shot -- --page index.html --out /tmp/tree.png
node scripts/hash.mjs   # 几何/纹理哈希对比（需本地服务）
```

页面三栏：左四视图（front / side / 45° / top），中 Orbit 自由视角，右细节栏（资产选项、枝叶特写、叶片特写、读数）；顶栏切树种。`?branch=0` / `?leaf=0` 可分别关闭两块特写。

## 种子

同一颗种子驱动**几何 + 纹理**：

- `?seed=111` → 固定一棵，刷新完全一致；
- `?seed=random` → 每次刷新随机一颗，顶栏“随机”按钮同效；
- 不传时默认 `20261105`。

页面顶栏可改种子，回车应用；左侧信息卡显示当前 seed。同 species + variant + seed，树高、冠幅、枝数、枝粗细/方向、叶卡尺寸与树皮/叶片贴图都逐字节一致。

## 树丛模式

`grove.html?species=spruce&seed=111&count=24&patch=46`

- 分层抖动网格落位，避免一边挤一边空；
- 最小间距 = 该树种平均冠径 × 系数（云杉 0.80、橡树/香樟 0.85、竹 0.42），两树取较大 `minD`，小树可靠近大树；
- 大小混生：25% 幼树、55% 中等、20% 近成熟；
- 固定留一处林窗；
- 不传 `patch` 时按 `count` 和冠幅自动选地块（橡树 24 棵 → 109 m）；
- 毛竹有“竹林”预设：48 丛 / 18 m，间距系数 0.36；
- 叶片特写按树种切换：毛竹显示实体竹叶（0.30–0.36 m），针叶树显示针叶簇卡，其余显示 0.4 m sprig 卡；
- 枝叶特写：单枝 + 3–5 个叶簇，叶基/叶柄固定在枝上；白桦按 atlas 单 lane 取单片叶，`?branch=0` 可关；
- 左下角显示实际放置数、间距、tri；`__grove` 暴露 scene/camera/box 供探针用。

## 7 个物种

| id | 轮廓 | 物候 | 高度 (m) | 冠/高 | LOD0/1/2 tri | 状态 |
|---|---|---|---|---|---|---|
| `banyan` | umbrella | 常绿 | 19–22 | 2.05–2.25 | 40k / 1.5k / 300 | pipeline-only |
| `spruce` | conical | 常绿 | 18–28 | 0.44–0.56 | 20k / 1.2k / 200 | experimental |
| `weeping` | weeping | 落叶 | 10–16 | 1.03–1.42 | 16k / 1.2k / 200 | experimental |
| `twisted_pine` | umbrella | 常绿 | 8–15 | 1.12–1.75 | 12k / 1.2k / 200 | experimental |
| `crown_oak` | rounded | 落叶 | 18–24 | 1.00 | 16k / 1.2k / 200 | experimental |
| `crown_camphor` | rounded | 常绿 | 18–24 | 1.02 | 16k / 1.2k / 200 | experimental |
| `bamboo` | columnar | 常绿 | 7–11 | 0.42–0.50 | 16k / 3.5k / 1.2k | experimental |

“按特征分类”指：`silhouetteClass`（轮廓）、`phenology`（落叶/常绿）、`heightRange`、`crownRatioRange`、`crownBaseRatio`、`maxTiltDeg`、`triByLod`、`materialSlots`、`atlasSlotsNeeded`、`budgetTier`、`variants`。生成器、场景放置、预算校验都从这份 manifest 取数。

## 结构

```
index.html              四视图 + Orbit 预览
card-probe.html         叶片卡近景探针
lib/
  tree-prng.js          确定性 RNG（FNV-1a / xorshift32）
  tree-primitives.js    几何原语（tube / blob / star card …）
  tree-crown.js         冠形生成
  tree-archetypes.js    骨架 builder（7 物种）
  tree-textures.js      树皮 / 叶片纹理
  tree-adapter.js       manifest → builder 参数
  tree-scene-bridge.js  manifest → 场景放置契约
  tree-scene-hook.js    经典脚本挂钩
  tree-species.manifest.json / .js   物种清单（JSON 为唯一真相源）
legacy/tree-model.js    旧 greybox 装载器（保留对照）
vendor/                 从 diorama web/ 借出的共享材质/面板（materials / grass-model / ui-panel）
docs/                   asset-tree / tree-scene-contract / tree-topology-coverage / asset-species
reference/              场景参考图（1–4；树专用参考板待补）
tests/                  6 个树测试
scripts/                serve / shot
```

## 来源

- 代码与清单：`diorama` 的 `layers/assets/tree/`（MIT/项目内授权，见上游仓库）；
- 文档：`doc/asset-tree.md`、`doc/tree-scene-contract.md`、`doc/tree-topology-coverage.md`、`doc/asset-species.md`；
- 参考图：`concept/1–4.jpg`，是场景参考，不是逐树种参考板。

## 已知边界

- `lib/*.js` 是**经典脚本**（挂全局），不是 ESM；`index.html` 用 importmap 加载 three 0.169；
- `vendor/` 三个文件来自 diorama 的 `web/`，属于共享样式/面板，暂未精简；
- `tree-suit` 与 `patch-trees` 测试依赖 `layers/compose`，未迁入；
- `banyan` 的 LOD0 40k tri 超预算 1.5×，文档标了 `pipeline-only`。
