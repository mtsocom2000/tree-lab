# 棕榈物种锁定（2026-12-04）

之前 `palm` 同时混用了“常见棕榈”的树形和“大型羽状棕榈”的叶尺寸，`leafCardSize 2.6–4.2 m / 26 片` 没有单一物种依据。现在拆成两个独立物种，参数按文献锚定。

## `palm` = 常见棕榈 / 棕树

学名：**Trachycarpus fortunei**（Windmill palm / Chusan palm）

| 指标 | 取值 | 依据 |
|---|---:|---|
| 树高 | 7.5–7.7 m（成株约 7.6 m） | 参考图成株约 7.0 m；项目选定约 7.6 m 作为建模参考高度 |
| 冠幅 | 约 3.8 m（实测） | 参考图文字写 2.8 m，但正视图里冠幅约为树高的 0.6 倍；叶片放大后实测 3.8 m |
| 绿叶数 | 14 片（文献 10–12 片） | 参考图冠层比 12 片更饱满，按图取 14 片 |
| 扇面角 | 约 270°，叶柄缺口约 90° | `reference/Trachycarpus_fortunei-palm-reference.png` ③ |
| 扇叶半径 | 0.65–0.95 m（顶部大而舒展，下部发黄叶片小而稀） | 参考图 ③ 单片叶面明显大于叶柄；文献叶片可达 1–1.25 m |
| 裂片数 | 30–50 片（模型 L0 取 40） | Oregon State：40–50 segments；Palmpedia：30–50 leaflets |
| 叶柄 | 0.75–1.0 m | 参考图；Palmpedia：60–100 cm |
| 老叶 | 8 片枯黄下垂 | 棕榈叶基宿存，形成叶裙/纤维干 |

代码：`SPECIES.palm` → `buildPalmFan()`，叶为真实扇形裂片几何（底窄、中宽、尖端收尖，受重力下垂成弧；按老嫩由绿转黄）；预览页两个特写小窗也直接渲染这份几何，不再用 `palmFanTex` 贴图卡。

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
- Palmpedia, *Trachycarpus fortunei*: https://palmpedia.net/wiki/index.php5?oldid=166015&title=Trachycarpus_fortunei
- Oregon State Landscape Plants, *Trachycarpus fortunei*: https://landscapeplants.oregonstate.edu/plants/trachycarpus-fortunei
