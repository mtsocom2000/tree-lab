# 云杉（Picea asperata）参考对齐设计

- 日期：2026-12-20
- 状态：已批准（路线 A；验收规格切到 Picea asperata，保留 `speciesId = "spruce"`）
- 范围：`spruce` 的 LOD0/LOD1/LOD2、云杉专用贴图与特写、云杉评分与参考规格
- 参考图：`assets/reference/trees/picea-asperata/picea-asperata-4view.png`
- 参考说明：`assets/reference/trees/picea-asperata/picea-asperata-modeling-notes.md`

## 1. 意图与目标

当前 `spruce` 的 L0 已能看出锥形云杉，但枝层仍偏规则梯状、枝团和树尖偏稀、针叶簇偏扁平，树皮、球果和近景连接与 Picea asperata 参考板差距明显；LOD1/LOD2 虽然满足面数与几何覆盖测试，实际画面仍是稀疏横条或细柱加树桩。现有云杉评分也已经接入，但参考规格仍指向 Picea abies，缺少背面视图、LOD 画面门禁和分区枝形统计。

本轮要交付：

1. L0 在固定四视图与特写下接近 Picea asperata 参考板的形态：树冠层叠饱满、下部枝长而下垂、上部短而上举、树尖收尖但不裸杆。
2. LOD1/LOD2 是从同一轮生布局派生的简化云杉，保高度、冠幅和锥形轮廓，不出现横杆、细柱、断开的树桩。
3. 针叶簇、树皮、球果和三个特写达到可辨识、可复核的细节水平。
4. 云杉评分切到 Picea asperata 规格，加入背面视图、分区枝形、LOD 轮廓门禁；仍不输出加权总分。
5. 预算保持 L0 ≤ 50,000 tris、L1 ≤ 1,200、L2 ≤ 200；L0 建议留 1,000 tri 余量。

## 2. 非目标

- 不改其他物种的生成器、材质、评分和测试阈值。
- 不把 `speciesId` 从 `spruce` 改名为 `picea_asperata`；不改 manifest 结构、adapter 返回字段的既有名字。
- 不为单根针叶建独立几何；参考图允许枝簇/卡片，近景优先读得出针叶、叶枕方向和体积。
- 不把 45 m 物种上限当成每棵资产的高度；现有 `heightRange [18, 28]` 保留为中型偏大成树，评分测量高度仍用 24 m。
- 不增加运行依赖、后端或新渲染模式；不改变既有渲染基线（MeshStandardMaterial、sRGB/ACES、曝光与阴影）。
- 不合成审美总分；`report` 项在未校准前不判 PASS/FAIL。

## 3. 参考规格与目标值

| 项目 | 新目标（Picea asperata） | 当前处理 |
|---|---|---|
| 学名/标签 | 云杉（中国云杉）· *Picea asperata* Mast. | 新增 `reference/specs/picea-asperata.json`，保留 `picea-abies.json` 作历史对照 |
| 树高 | 小型 5–10、中型 15–25、大型 30–45 m | 生成器仍 [18, 28] m；评分 `targetHeight = 24` |
| 冠径 | 中型 4–8、大型 8–14 m | manifest 与评分 `crownRatioRange` 从 [0.44, 0.58] 调为 **[0.30, 0.50]**（provisional，5 seed 后复核） |
| 冠底 | 树冠从约 10% H 起进入下层枝 | `crownBaseRatio` 保持 0.10；评分继续 `report` |
| 主枝层数 | 约 15–30 层（建模参考） | 硬门禁 [15, 30]；目标 22–26 层 |
| 每层主枝 | 约 6–12 根 | 检验每层生成后 ≥ 6、均值 [6, 12] |
| 层间距 | 约 0.5–1.5 m | 均值硬门禁 [0.5, 1.5]；单层允许顶层稍密，报告 min/max |
| 四段比例 | 顶 15–20%、中上 30%、中下 30%、基部 20–25% | 用于扇区长度/俯仰角/缺枝调度与分区报告 |
| 枝形 | 顶短略上举；中长近水平；下长、略下垂；基部长而下垂、层间空隙明显 | 顶/基分区均值与排序断言；全树 hatch 度报告 |
| 针叶 | 1–2 cm、单生、近四棱、蓝绿至深绿 | 用 sprig 图集与卡片比例表达，不做逐针高模 |
| 球果 | 5–16 cm、圆柱形、下垂；绿→浅褐/红褐 | 独立锥形几何或图集区域，挂中上部枝梢附近；数量克制 |
| 树皮 | 灰褐、不规则鳞片状；下粗上细 | 云杉专用树皮图集，含鳞片/浅裂与球果种鳞区 |
| DBH/H | 约 0.01–0.04（0.3–0.6 m / 15–25 m，0.6–1.0 m / 30–45 m） | 保持硬门禁 [0.01, 0.04] |
| 四视图 | front / side / back / top 一致，俯视略不对称 | 评分新增 back 正交视图；quarter 保留为透视图 |

## 4. 方案取舍

| 方案 | 做法 | 取舍 | 结论 |
|---|---|---|---|
| A. 共享轮生布局 + 专用 LOD | 同一 `buildSpruceLayout` 输出层高、枝数、枝长、枝角、缺枝，L0 用完整枝条/叶卡，L1/L2 用简化枝蓬卡片 | 改 builder 与测试较多，但三档轮廓一致、调参只改一处 | **采用** |
| B. 只修 LOD 代理，再局部修 L0 | 保留两套逻辑，分别补卡片 | 快；L0/L1/L2 会继续漂移，当前“测试过但画面坏”会复发 | 不采用 |
| C. 重写云杉为新 builder 模块 | 脱离现有 legacy builder 全量重写 | 风险大，容易回归其它物种共享路径 | 不采用 |

## 5. 结构设计

### 5.1 共享云杉布局 `buildSpruceLayout`

在 `lib/tree-archetypes.js` 内新增只服务于 `speciesId === 'spruce'` 的内部函数；用独立确定性 RNG（由 `derived` 与固定盐派生）生成一次布局，L0/L1/L2 消费同一布局，避免 LOD 间 RNG 消耗顺序不同造成轮廓漂移。

输出约定（内部对象）：

```
SpruceLayout = {
  H, crownR, trunkR,
  trunk: { topRatio: 0.995, sections: [...] },
  crownBaseY: max(0.10 * H, crownBaseRatio * H) + 0.30,
  tiers: [{
    index, u, y,
    zone: 'base' | 'lowerMid' | 'upperMid' | 'top',
    branches: [{ azimuth, length, pitchRad, skipped }]
  }],
  apex: { startY, endY, cardCount },
  coneAnchors: [{ tier, branchIndex, u }]
}
```

规则：

- 总层数取 22–26，硬上限 30；四段按参考比例分配（顶 15–20%、中上 30%、中下 30%、基部 20–25%），层高带 ±20% 扰动并夹在 `[0.5, 1.5]` m 内（顶层允许下限 0.45 m）。若夹取后总层数变化，重新分配直到满足 15–30。
- 每层基础枝数 8–10，带 ±2 扰动后夹到 `[6, 12]`；每层随机跳过 0–15% 枝条，跳过 0–2 根，保证生成后仍 ≥ 6 根。
- 日内方位先等分，再加 ±10° 扰动；相邻层相位错开，不形成上下对齐辐条。
- 枝长由平滑、近似单调收窄的冠形包络决定：中下/基部最长（约 `1.0 * crownR * taper`），中上约 0.75，顶约 0.35–0.50；每枝再乘 0.85–1.15 随机。包络不再使用多肩线波峰。
- 初始俯仰角（相对水平）：顶部 +12°–+30°，中上 -5°–+15°，中下 -15°–+5°，基部 -25°–0°；末段保留轻微下垂与梢端微翘。布局的 `pitchRad` 只是生成输入；门禁用的 `spruceTopology.tierDetails` 必须从生成后的实际一级枝几何测量（见 §5.2），不能直接回抄布局输入。
- 顶部不裸露：`apex` 控制最后 5–10% H 的短枝/针叶簇，使顶部 20% 叶面积按五等分统计顶段 ≥ 10%，并保持参考图的尖顶。

### 5.2 L0 生成

- 主干 10–12 边，连续锥度与根颈外扩；一级枝 5–6 边、二级 3–4 边、三级 3 边；主干/一级枝保留树皮 UV。
- 一级枝从布局直接生成；保留现有二级、三级分叉，但每根一级枝的二级枝数量按部门控制：基部/中下 2–3 根、顶 0–1 根，末级枝短而下垂，翘梢只做小比例末端。
- 现有 sprig 条带只是基础覆盖，需与成对/交叉叶簇卡片组合：每个枝段 6–10 个交叉簇 + 端部簇；底部/中下更密，顶部短而紧；所有叶簇保持附着在枝表面。
- 预算目标：L0 总 tris ≤ 48,500（硬上限 50,000）；树皮（含主干、枝、球果）≤ 15,000，叶 ≤ 33,500。通过减少枝条截面边数、避免重复 `cardsAlong` 覆盖与精简主干段达成，不靠减层换面数。
- `spruceTopology` 保留既有字段并增补：
  - `layoutSignature: string`：由布局的层高、枝数、方位、计划枝长/俯仰角稳定序列化后 hash，L0/L1/L2 同 seed 必须一致（用于跨 LOD 同布局测试）。
  - `tierDetails: [{ y, u, zone, branches, meanLength, meanPitchDeg }]`：**从实际生成的一级枝几何测得**。`branches` 为实际生成的一级枝数；每根一级枝取主干表面根点到最远末梢的折线累计长度作为 `length`，取根点到最远末梢的弦仰角 `atan2(dy, hypot(dx, dz))` 作为 `pitchDeg`（正值向上、负值向下）；层内取均值。droop/翘梢改变弦角，不能从布局输入直接拷贝。
  - `coneCount: number`
  - `tierSpacingMean`
  - `branchLengthByZone: { top, upperMid, lowerMid, base }` 与 `branchPitchByZone: { ... }`：由 `tierDetails` 的 realized 值汇总。
  - `coneAnchors`

### 5.3 LOD1 / LOD2 专用代理

两档都直接消费 `SpruceLayout`，不再调用 `buildLegacyProxy('spruce')`，也不把 `spruceSprigTex` 拉伸到大卡片上。

- 新贴图 `spruceBoughTex`：水平枝蓬图集，表现一根向外伸展的云杉枝带左右针叶与次级枝，alpha 覆盖约 65–75%，而不是单根细长 sprig。
- L1：选 16–18 层，每层 6–8 根一级枝卡片，每根用两张交叉卡片（4 tris）贴 `spruceBoughTex`；主干 4 段 6–8 边。预计 650–1,000 tris，≤ 1,200。
- L2：选 10–12 层，每层 5–6 根单面枝蓬卡片（2 tris/层枝）或等价的锥形剪影代理；主干连续到顶 4–6 边，不用夸张根颈桩。预计 120–190 tris，≤ 200。
- L1/L2 保留 `bark`/`leaf` 两部件和两材质槽；L2 树干必须从基部连续到顶部附近，叶冠从 ≤ 15% H 延伸到 ≥ 95% H，叶片几何水平宽度达到 L0 的 ≥ 65%。
- L1/L2 的材质与 L0 一致（`mats.spruce` + 云杉树皮材质），可按 `leafMaterial` 或 species 选择贴图；不新增 manifest slot。

### 5.4 贴图、材质与细节

- `spruceSprigTex` 升级为 1024×1024、2×2 四格图集，每格一种枝簇轮廓（密/中/疏、长短不同）；针叶围绕叶轴更密，保留细枝和叶枕暗部。RGB 采用高亮中性绿信息，细节色由顶点色（深松绿/蓝绿，新梢略亮）乘出，避免单色荧光薄荷绿。
- `addSpruceSprigCard` 按变体选择 atlas cell UV；卡片围绕枝轴 45–75° 夹角成对/交叉布置，保证侧视/俯视都有体积；不再全部单平面同向。
- 新增 `makeSpruceBarkAtlas`（建议 512×1024 或 1024×1024 图集）：约 75% 区域是灰褐不规则鳞片、浅纵裂、下粗上细的树皮平铺纹理；约 25% 是球果种鳞区域（可用顶点色区分绿/褐）。`index.html` 仅为 `spruce` 选云杉树皮材质（`map/bumpMap` 同此贴图，roughness 约 0.9）。
- 球果：独立下垂圆柱形，长 0.05–0.16 m，直径约 0.02–0.035 m，4–6 段锥化截面，UV 指向球果种鳞区；基部挂在 `coneAnchors`（u 0.45–0.78 的主枝距枝梢约 15–25% 处），每树 2–6 枚，颜色从青绿（未熟）到红褐（成熟）由顶点色区分，保持 bark 部件与单材质槽。
- `mats.spruce` 的 emissiveIntensity 从当前 0.55 降到约 0.20–0.30，并用固定光照截图校准暗叶比例（≤ 20%）和针叶明度，避免“补光→发灰”。
- 特写：
  - `branchInset`：取完整一级枝（从主干连接处到梢端，含 1–2 根二级枝、交叉叶簇，必要时 1 枚球果），相机框完整 bbox 留 10% 边距，不允许裁掉枝基或枝梢；`branchPart` 不再只按几何切片，捕获完整语义枝条（根→梢）。
  - `leafInset`：显示实际树体使用的两张交叉 sprig 卡或所选 atlas cell 的实物几何，不带树干背景碎片；标注针叶长度比例。
  - `trunkInset`：对准下部主干根颈外扩与树皮鳞片，相机距离约 1.5–2.0 m，能看到根颈到中干过渡。

### 5.5 评分与门禁

- 新增 `reference/specs/picea-asperata.json`：字段沿用 `picea-abies.json` 结构，更新学名、参考图、推荐高度/冠径/胸径、针叶 1–2 cm、球果 5–16 cm、四段比例与质量项；`spruce.config.json` 显式写 `"referenceSpec": "reference/specs/picea-asperata.json"`，标签改“云杉（中国云杉）”。
- `lib/tree-score.js`：新增 `back` 正交视图（相机位于 `center - (0,0,1000)`，`up` 同 front），与 front/side 同取景；`window.__treeScore` 返回 `views.back`。`oak-score.mjs` 仍只使用既有四视图键，不回归。
- `scripts/spruce-score.mjs`：
  - `valuesOf` 的 worst 集合含 `back`；
  - 报告显示参考规格标签、back 视图、`tierDetails` 分区统计、`coneCount`；
  - 保留无总分、worst seed、provisional 标注。
- `lib/tree-score-metrics.js` 新增纯函数：
  - `bboxNormalizedMaskIoU(a, w, h, aBox, b, bBox, size = 64): number`：按各自 bbox 裁切最近邻缩放到 `size×size` 后算 IoU；空 mask 返回 0。
  - `maskFill(mask, w, h, bbox): number`：bbox 内前景占比（复用 `maskStats` 可，不必新增）。
  - `branchZoneStats(tierDetails): { lengthByZone, pitchByZone, spacingMean, countsByZone }`（纯函数，便于单测）。
- 新增 `scripts/spruce-lod-gate.mjs`（`npm run score:spruce:lod`）：
  - 5 seeds × LOD 0/1/2，页面 URL 指到对应 lod，用 `__treeScore({ targetHeight: 24, res: 512, previewRes: 256 })` 取 front/top 的 **`leaf` alpha mask** 与 `leafMaskBBox`；**轮廓 IoU 与覆盖比都只用 leaf mask/`visibleLeafCoverage`**，`card` 包络只作报告，避免透明卡片角把稀疏代理判过。
  - 计算 L1/L2 相对 L0 的归一化轮廓 IoU（front/top）、可见叶覆盖比值、bbox 高宽比差值。
  - 初始目标（provisional，优先按目标调几何）：front IoU L1 ≥ 0.60、L2 ≥ 0.45；top IoU L1 ≥ 0.50、L2 ≥ 0.35；可见叶覆盖比值 L1 ∈ [0.55, 1.25]、L2 ∈ [0.40, 1.25]；bbox 宽高比相对 L0 偏差 ≤ 15%（L1）/ 20%（L2）。
  - 校准边界（见 §7）：若几何与画面已对齐参考但仍略低于上述目标，可把 provisional 阈值下调，但**不得低于硬底线**：front IoU L1 ≥ 0.50、L2 ≥ 0.35；top IoU L1 ≥ 0.40、L2 ≥ 0.25；覆盖比 L1 ≥ 0.45、L2 ≥ 0.30；bbox 偏差上限不得放宽超过 L1 20%、L2 25%。低于底线必须继续改几何，不得改阈值；人工 contact sheet 有否决权。
  - 输出 `scoring-spruce/lod-gate.json` 与 `lod-report.md`，附各 seed 三档 front/top 对比图。
- 阈值初值（新规格写入 `spruce.config.json`）：
  - `crownOverHGeom` / `treeAspect`: pass [0.30, 0.50]（provisional）
  - `crownAspectFrontSide`: pass [0.20, 0.65]（provisional）
  - `topRoundness`: pass [0.70, 1.30]（provisional）
  - 叶片高度分层：五段均 >0、顶段 ≥10%、最大段 ≤50%（沿用现有 `leafBandStatus`，按参考图尖顶体量校准）
  - `spruceTierCount` [15, 30]、`spruceBranchesPerTier` [6, 12]、`spruceTierSpacing` [0.5, 1.5]、`spruceDbhOverH` [0.01, 0.04]（provisional）
  - 分区枝形按 `branchZoneStats` 新增（输入为实际几何测得的 `tierDetails`）：`topPitchMean ≥ 5°`、`basePitchMean ≤ 0°`、`topLength / lowerMidLength ≤ 0.75`、`baseLength / lowerMidLength ≥ 0.70`（provisional；几何先按目标实现，Task 7 仅按实测微调且不得反转方向：顶必须上举、基必须下垂/近水平、上短下长）
  - `darkLeaf`: pass [0, 0.20]（provisional）
  - `totalTris`: pass [0, 50000]；`pageErrors`: [0, 0]
  - 其余覆盖/空洞/不对称/外缘可见枝干/球果数量继续 report；球果数量建议报告 [2, 6] 供校准，不先硬判。

## 6. 文件清单

| 文件 | 改动 |
|---|---|
| `lib/tree-archetypes.js` | 共享布局、L0 冠形/枝层/球果/预算、L1/L2 代理、`spruceTopology` 扩展 |
| `lib/tree-textures.js` | sprig 图集、云杉树皮/球果图集、云杉专用 bough 贴图 |
| `index.html` | 云杉树皮材质、sprig 材质/自发光、完整三特写取景 |
| `lib/tree-species.manifest.json` + `lib/tree-species.manifest.js` | `spruce.crownRatioRange` → [0.30, 0.50]，note 更新；两边同步 |
| `reference/specs/picea-asperata.json`（新） | Picea asperata 评分规格 |
| `spruce.config.json` | referenceSpec、标签、阈值、LOD 门禁配置 |
| `lib/tree-score.js` | back 视图；返回 build 时带上完整 `spruceTopology` |
| `lib/tree-score-metrics.js` | `bboxNormalizedMaskIoU`、`branchZoneStats` |
| `scripts/spruce-score.mjs` | worst 含 back；云杉分区枝形/球果报告 |
| `scripts/spruce-lod-gate.mjs`（新） | LOD 0/1/2 轮廓与覆盖门禁 |
| `package.json` | `score:spruce:lod` 脚本 |
| `tests/spruce.test.ts` | 新规格、布局约束、L0 预算、L1/L2 几何约束 |
| `tests/tree-score-metrics.test.ts` | IoU、分区统计纯函数测试 |
| `tests/spruce-reference.test.ts`（新） | 参考规格/配置/manifest 一致性测试 |
| `docs/spruce-scoring.md`、`docs/asset-species.md` | 新口径、基线、人工复核记录 |
| `scoring-spruce/`（生成物，git-ignore） | 报告与图片证据 |

## 7. 验收

### 自动

- `npm test`（Node 下用 `node node_modules/vitest/vitest.mjs run`）全绿；`npm run typecheck` 通过。
- 3 变体 × 5 seeds：L0/L1/L2 不超预算；L0 冠比在 manifest [0.30, 0.50]；L1/L2 冠比与 L0 同档。
- 轮生层 15–30、每层枝数 6–12、层间距 0.5–1.5 m、DBH/H 0.01–0.04；由实际一级枝几何算出的分区枝形 provisional 门禁通过。
- `spruce-lod-gate` 5 seeds 通过：先按初始目标调几何；只有几何/画面已对齐参考且 5-seed 分布接近目标时，才允许把 provisional 阈值调到实测分布附近，且不能低于 §5.5 硬底线，并记录校准依据。人工 contact sheet 有否决权；不得用改阈值让横条/细柱/树桩通过。
- `score:spruce` 5 seeds 输出 front/side/back/top/quarter 五图与 mask，无页面异常；总 tris ≤ 50,000。

### 人工视觉复核（固定 `seed=20261105` 及 5 seed 汇总）

- 四视图：L0 是层叠饱满的狭圆锥，下部枝长而下垂、上部短而上举、树尖连续收尖；俯视是自然略不对称的放射冠层，不是规则辐条。
- L1/L2：缩略图仍是云杉锥形，无横条、细柱、树桩；与 L0 并排不跳形。
- 特写：针叶簇有体积与蓝绿→深绿变化；树皮灰褐鳞片；球果下垂可见；branch inset 完整不裁切。
- 对比 `picea-asperata-4view.png`：针叶长度比例、树皮/球果特征与四段枝形均能对应；不出现冷杉/松/欧洲云杉式错误特征。

## 8. 风险与已知局限

1. 新参考板为 AI 生成、四视图非严格同一模型投影；只用作视觉目标与参数参考，不拿像素级比对当自动阈值。
2. LOD 轮廓 IoU 对视角/贴图覆盖敏感，先以 provisional 阈值跑 5 seeds，再按实测分布校准；若数值抖动，以 contact sheet 人工复核兜底。
3. L0 预算距离 50k 仅约 1.5k；减少枝管边数或叶卡必须保持轮廓和覆盖，不得用删层换预算。
4. 球果共用 bark 材质槽依赖图集 UV；若图集实现导致树皮拉伸，可把球果单独 UV 子区而非新增材质槽。
5. 当前工作区含未提交的云杉 WIP 和未跟踪参考文件。WIP 作为本设计的起点：先审查并在保持通过的测试前提下 checkpoint commit；保留球果、`branchPart`/特写、树皮 UV 与评分接入等有效部分，明确废弃或重写与路线 A 冲突的旧 12 层 L1 缺条/`buildLegacyProxy` 云杉分支/多肩线冠形实验，不能整体回退。
6. `spruce.config.json` 的目标高度 24 m 与参考“中型 15–25 m”相邻；资产采用中型偏大成年树，不代表所有个体。

## 9. Builder check 处理（2026-12-20）

1. **WIP 状态**：当前 WIP 是起点而非可丢弃草稿。Plan 的 Global Constraints/Review Focus 明确先 checkpoint；保留有效 WIP，路线 A 明确要替换的旧 L1 代理、`buildLegacyProxy` 调用、多肩线 profile 属已批准重写范围，不视为丢失用户工作。
2. **LOD 轮廓 mask**：统一用 `leaf` alpha mask 计算轮廓 IoU 和可见叶覆盖比；`card` 只作包络/放置诊断。阈值按 leaf 口径校准。
3. **目标与校准边界**：几何/结构硬目标（预算、冠比、层数/枝数/间距、DBH、顶部叶量）先改几何达标，不靠 Task 7 重标定；图像类 provisional 阈值（LOD IoU/覆盖、bbox 偏差）允许按 5-seed 分布校准但不得低于 §5.5 硬底线，且人工 contact sheet 可否决。
4. **tierDetails 口径**：使用生成后实际一级枝几何（折线长度 + 根到末梢弦角），不回抄布局输入；布局输入仅用于 `layoutSignature` 与初始生成。分区门禁测 realized 值，Task 2 只测布局约束，realized 断言在 Task 3 生效。
