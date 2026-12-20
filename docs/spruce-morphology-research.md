# 云杉形态与建模依据

日期：2026-12-18。此说明用于评估项目的通用 `spruce` 资产；项目页面未锁定到具体 `Picea` 物种，因此下列 genus-level 特征作为基线。`Picea abies` 的特征单独标出，不应不加区分地套到所有云杉。

## 形态依据

- **树体骨架**：云杉属通常是直立主干，幼树为明显塔形/圆锥形，成熟后可趋向圆锥至柱形；一级枝呈规则的假轮生，初期上举，之后近水平或下弯。[Trees and Shrubs Online：Picea 属形态](https://www.treesandshrubsonline.org/articles/picea/)
- **枝叶序**：针叶单生，螺旋排列且通常向枝条周围放射；每片叶基部有持久的木质叶枕（pulvinus）。因此特写中叶片应逐片从小枝表面发出，具有可读的基部连接，不能让叶片簇以叶片中段/末端接枝，也不应把整束针叶当成单片宽叶。[Trees and Shrubs Online：Picea 属形态](https://www.treesandshrubsonline.org/articles/picea/)，[Ohio State Extension：松、云杉、冷杉识别](https://mastergardener.osu.edu/sites/mgv/files/imce/FactSheet-Is_It_Pine-Spruce-or-Fir_Branded%20%281%29.pdf)
- **枝梢形态**：属级描述允许枝条从上举变为水平或弯垂，不能把所有侧枝都建成同角度的硬直“层板”。对欧洲云杉（*P. abies*），侧枝宽展、梢端微上扬，次级枝梢常明显下垂，是值得表现的识别点。[Virginia Tech Dendrology：Norway spruce](https://dendro.cnre.vt.edu/dendrology/syllabus/factsheet.cfm?ID=99)，[College of DuPage：P. abies branch/twig](https://dc.cod.edu/horticulture-2242-picea-abies/10/)
- **物种差异**：云杉属针叶可为四棱或扁平，不同种的针长、颜色、枝条下垂程度也不同。比如 Purdue 对 *P. abies* 描述为暗绿、约 1 英寸针叶和菱形截面；这些不应当作整个属的固定数值。[Purdue Arboretum：P. abies](https://www.arboretum.purdue.edu/explorer/plants/469/)

## 转换为可检查的建模建议

以下是根据上述形态推导的图形实现建议，并非来源声称的唯一建模方法：

1. 用一个连续主干、明确的顶端主梢和有节律但不完全等距的一级轮生枝建立树的识别轮廓；轮生枝长度总体随高度收短，同时保留轻微个体差异。
2. 一级枝从枝领向外生长；二级、三级枝沿母枝逐步变细、缩短。枝梢可略上扬，末级枝梢与一部分枝条轻垂，避免整层完全水平、相互平行。
3. 把针叶作为沿小枝切线方向排列的独立细针/窄卡片：针基落在小枝表面，针尖朝向枝梢并向周围辐射，方向有有限随机偏转。尺寸和枝条截面从母枝基部向梢端逐级减小。
4. 冠层轮廓应受树高位置约束：低处较宽，向顶端连续收窄；枝叶几何不应越过该包络形成无连接的散叶。四视图检查冠形、轮生与径向分布；枝叶特写单独检查针基连接、尺度递减、枝梢方向和材质是否仍可辨识。
5. 特写优先直接展示同一生成器输出中的一段完整枝条层级（带主轴、侧枝和叶），再做取景；若只按空间半径截取三角形，可能切断枝梢、叶片或母子枝连接，不能作为结构正确性的证据。

## 项目内对照

项目已有云杉评分口径和参考参数：`docs/spruce-scoring.md`、`spruce.config.json`、`reference/specs/picea-abies.json`。这些资料可用于尺寸、冠幅、轮生数量等项目阈值；它们与本页外部形态描述应分别看待。尤其 `spruce-scoring.md` 中的“参考 15–30 轮生层”等是项目验收阈值，不是本次检索到的普适植物学定律。

