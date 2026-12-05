# 棕榈物种锁定（2026-12-05）

之前 `palm` 同时混用了“常见棕榈”的树形和“大型羽状棕榈”的叶尺寸，`leafCardSize 2.6–4.2 m / 26 片` 没有单一物种依据。现在拆成两个独立物种，参数按文献锚定。

## `palm` = 棕榈 / 棕树 / 唐棕

学名：**Trachycarpus fortunei**（Windmill palm / Chusan palm）

中文名采用《中国植物志》的“棕榈”，属于棕榈科棕榈属。蒲葵是另一个物种 **Livistona chinensis**，不作为本项目 `palm` 的别名。

| 指标 | 取值 | 依据 |
|---|---:|---|
| 树高 | 项目成株参考约 7.6 m | 参考板用约 7.0 m 作为示意比例；《中国植物志》资料记载可达约 12 m，个体差异明显 |
| 冠幅 | manifest 范围 2.5–3.2 m | 项目模型范围；不是该物种固定冠幅 |
| 活叶数 | L0 建模目标 24 片；可在 22–30 范围调整 | 园艺资料有“冠部约 30 片”描述；PALMS 比较表记录可达 100 片活叶。年龄、养护与统计口径影响很大，不把任一数字写成物种常数 |
| 扇叶形态 | 掌状深裂；叶柄基部向叶片内有短 costa，裂片约分裂至叶片长度的 3/4 | Flora of China；棕榈形态资料将其列作 costapalmate 类型；项目几何取约 270° 扇面、约 90° 基部缺口 |
| 扇叶半径 | 模型约 0.50–0.73 m | `buildPalmFan()` 的几何范围；需以冠幅与参考板共同复核 |
| 窄裂片数 | 40 条左右（模型 L0 取 40） | Flora of China：40–50 segments；Oregon State：40–50 segments |
| 叶柄 | 模型约 0.55–0.78 m | 生成器范围；文献记录通常约 0.6–1.0 m |
| 老叶 | 模型 8 片枯黄下垂叶 | 叶裙用于表现宿存老叶，是资产造型选择，不是固定数量 |
| 树干 | 深褐色叶鞘纤维形成棕衣 | 纤维通常明显且在上部更密；老干纤维会脱落，修剪也会露出树干，不要求整段均匀包满 |

代码：`SPECIES.palm` → `buildPalmFan()`。叶片使用掌状扇形的连续深裂几何，叶柄直达扇心圆盘（对应参考图的短 costa 位置），放射裂片从圆盘外缘向外展开、末端收尖并随重力下垂，裂片之间留可见缝隙；不生成槟榔式羽状长叶轴。冠顶叶数 L0 为 24，LOD1 简化为 8。树干使用深褐纤维纹理，不叠加规则浅色整圈箍带。预览页两个特写小窗直接渲染这份几何，不再用 `palmFanTex` 贴图卡。

## `areca_palm` = 槟榔

学名：**Areca catechu**（Betel nut palm）

| 指标 | 取值 | 依据 |
|---|---:|---|
| 树高 | 10–20 m（可达 30 m） | Staples & Bevacqua；NParks |
| 冠幅 | 2.5–3.2 m | Staples & Bevacqua：canopy 2.5–3 m |
| 绿叶数 | 8–12 片 | Staples & Bevacqua：8–12 fronds |
| 单叶长度 | 1.0–1.5 m | Staples & Bevacqua：fronds 1–1.5 m；NParks：up to 1.5–2 m |
| 小叶 | 30–50 对 | NParks：30–50 leaflets |
| 叶柄/冠茎 | 有绿色冠茎 | NParks：prominent green crown shaft |

代码：`SPECIES.areca_palm` → `buildArecaPalm()`，保留上一版羽状复叶的观感。

## 口径说明

- “叶长”可能指**叶片本身**、**连叶柄的整片叶**，或**叶展直径**；三者不能直接互换。本文按“模型叶片几何长度”记录。
- 棕榈科叶尺寸随树龄、光照、栽培条件变化很大，表中是成树常见范围，不是单株绝对值。
- 现有 LOD 仍按每物种预算分档：`palm` L0 12k / L1 1.2k / L2 200；`areca_palm` L0 10k / L1 1.2k / L2 200。

## 参考

- Staples & Bevacqua, *Areca catechu (betel nut palm)*: https://agroforestry.org/images/pdfs/Areca-catechu-betel-nut.pdf
- NParks Flora & Fauna Web, *Areca catechu*: https://www.nparks.gov.sg/florafaunaweb/flora/2/5/2587
- Flora of China, *Trachycarpus fortunei*: https://efloras.org/florataxon.aspx?flora_id=2&taxon_id=200027121
- Botanical Survey of India, *A Manual of Cultivated Palms of India* (palmate and costapalmate leaf forms): https://bsi.gov.in/uploads/documents/publications/e-publications/english/A_Manual_of_Cultivated_Palms_of_India.pdf#page=15
- Gibbons & Spanner, “Trachycarpus takil”, *PALMS* 53(2), comparative table of live leaves: https://palms.org/wp-content/uploads/2016/05/v53n2p96-102.pdf#page=5
- Lorenz von Ehren Nursery, *Trachycarpus fortunei*: https://www.lve-baumschule.com/trachycarpus-fortunei/6355670
- Stanford Trees, trunk fiber and pruning variation: https://trees.stanford.edu/ENCYC/TRAfo.htm
- Oregon State Landscape Plants, *Trachycarpus fortunei*: https://landscapeplants.oregonstate.edu/plants/trachycarpus-fortunei
