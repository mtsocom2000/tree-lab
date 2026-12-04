# tree-lab

按**形态特征**分类的程序化树库，配四视图 / Orbit 预览。从 `diorama` 的资产层（B）抽出，只保留树，不带地形。

## 快速开始

```bash
npm install
npm run dev          # http://127.0.0.1:4100/
npm test             # 13 文件 / 79 例
npm run shot -- --page index.html --out /tmp/tree.png
node scripts/hash.mjs   # 几何/纹理哈希对比（需本地服务）
```

页面三栏：左四视图（front / side / 45° / top），中 Orbit 自由视角，右细节栏（资产选项、枝叶特写、叶片特写、读数）；顶栏切树种。`?branch=0` / `?leaf=0` 可分别关闭两块特写。

画质基线（L0）：默认使用与 rms-3d 同族的 `MeshStandardMaterial` + sRGB 贴图 + ACES 曝光 1.25；`?look=legacy` 回退旧 Lambert 光照，用于 A/B。说明见 `docs/render-baseline.md`。

LOD：`?lod=0|1|2` 预览三档；上限与实测见 `docs/lod-status.md`，`tests/lod-budget.test.ts` 直接校验 manifest 的 `triByLod`。橡树 L0 默认用 3–5 叶小枝卡；`?oakleaf=1` 可看单叶卡原型。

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

## 12 个物种

当前下拉：云杉、垂柳、黄山松、马尾松、油松、棕榈、槟榔、垂枝白桦、榕树、毛竹；球冠（实验）分组：橡树、香樟、香樟 hero。

完整清单、生态位与逐树种实测 L0/L1 见 `docs/asset-species.md`、`docs/species-status.md`；画质基线见 `docs/render-baseline.md`；LOD 预算见 `docs/lod-status.md`，覆盖率体检见 `docs/lod-coverage.md`。

“按特征分类”指：`silhouetteClass`（轮廓）、`phenology`（落叶/常绿）、`heightRange`、`crownRatioRange`、`crownBaseRatio`、`maxTiltDeg`、`triByLod`、`materialSlots`、`atlasSlotsNeeded`、`budgetTier`、`variants`。生成器、场景放置、预算校验都从这份 manifest 取数。

## 结构

```
index.html              四视图 + Orbit 预览
card-probe.html         叶片卡近景探针
lib/
  tree-prng.js          确定性 RNG（FNV-1a / xorshift32）
  tree-primitives.js    几何原语（tube / blob / star card …）
  tree-crown.js         冠形生成
  tree-archetypes.js    骨架 builder（12 物种）
  tree-textures.js      树皮 / 叶片纹理
  tree-adapter.js       manifest → builder 参数
  tree-scene-bridge.js  manifest → 场景放置契约
  tree-scene-hook.js    经典脚本挂钩
  tree-species.manifest.json / .js   物种清单（JSON 为唯一真相源）
legacy/tree-model.js    旧 greybox 装载器（保留对照）
vendor/                 从 diorama web/ 借出的共享材质/面板（materials / grass-model / ui-panel）
docs/                   asset-tree / tree-scene-contract / tree-topology-coverage / asset-species / species-status / render-baseline / lod-status / lod-coverage
reference/              场景参考图（1–4；树专用参考板待补）
tests/                  13 文件 / 79 例
scripts/                serve / shot
```

`index.html` 和 `grove.html` 是直接调用 archetype builder 的诊断/预览页；场景接入契约由 `tree-adapter`、`tree-scene-bridge` 和 `tree-scene-hook` 提供，目前这两页不代表真实场景已切换到桥接路径。场景桥默认拒绝 `experimental` 与 `pipeline-only` 资产；只有评估代码显式传 `allowExperimental: true` 才能使用实验树，`pipeline-only` 仍需在直接调用场景桥时单独显式放行。需要同树种内部树形差异时，可给每株树传 `geometrySeed`（或 `seed`）；相同种子仍会合并实例。

## 来源

- 代码与清单：`diorama` 的 `layers/assets/tree/`（MIT/项目内授权，见上游仓库）；
- 文档：`doc/asset-tree.md`、`doc/tree-scene-contract.md`、`doc/tree-topology-coverage.md`、`doc/asset-species.md`；
- 参考图：`concept/1–4.jpg`，是场景参考，不是逐树种参考板。

## 已知边界

- `lib/*.js` 是**经典脚本**（挂全局），不是 ESM；网页与 Node 测试统一使用 Three.js 0.187；
- `vendor/` 三个文件来自 diorama 的 `web/`，属于共享样式/面板，暂未精简；
- `tree-suit` 与 `patch-trees` 测试依赖 `layers/compose`，未迁入；
- `banyan` 的 LOD0 40k tri 超预算 1.5×，文档标了 `pipeline-only`。
