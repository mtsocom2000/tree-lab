# 橡树主干与分枝形态：图鉴、实拍与研究对照

> 数值化的验收指标见 `docs/oak-morphology-contract.md`。

> 2026-12-07
> 目的：回答“主干、一级分枝的粗细、疏密到底应该是什么样”，并检查 V3 骨架差在哪里。
> 结论先行：V3 的**一级枝粗细大致在合理区间**，最大问题是**高位枝缺失、上部角度偏平、末级细枝密度严重不足、枝形太直**。

## 0. 图像对照

![参考图、实拍与 V3](superpowers/screenshots/oak-branch-photo-study.jpg)

六格从左到右、从上到下：

1. 参考线稿（冬态正视图）
2. 实拍：开阔地成熟橡树（Adolfseiche，德国）
3. 实拍：成熟橡树冬态（Nuthurst，英国）
4. 实拍：冬季橡树林，低分枝（Langaa，丹麦）
5. 实拍：粗枝与树皮局部（Nuthurst）
6. 当前 V3 TreeIR 骨架

## 1. 图片来源与许可

| 图片 | 来源 | 作者/许可 |
|---|---|---|
| 参考线稿 | 项目 `reference/Quercus_robur-oak-branch-reference.jpg` | 用户提供的建模参考 |
| Adolfseiche | Wikimedia Commons: `Adolfseiche Quercus robur Naturdenkmal Bornich (01).jpg` | Marion Halft, CC BY-SA 4.0 |
| Nuthurst 整树 | Wikimedia Commons: `'Quercus robur' oak in Nuthurst West Sussex England.jpg` | Acabashi, CC BY-SA 4.0 |
| Nuthurst 粗枝 | Wikimedia Commons: `'Quercus robur' trunk Nuthurst West Sussex England.jpg` | Acabashi, CC BY-SA 4.0 |
| Langaa 林地 | Wikimedia Commons: `Langaa egeskov rimfrost.jpg` | Malene Thyssen, CC BY 2.5 |

这些都是**目视参考照片**，有透视、遮挡、镜头畸变；不能当作精确测绘图。下文的“比例/间距”是目视估计，用于定模型区间，不是测量值。

## 2. 实拍里看到的共同结构

### 2.1 主干

- 开阔地成熟橡树的主干通常**短、粗、基部略膨大**，不是细长通直的电线杆。
- 低位就分出多条粗壮主枝；参考图给的是“枝下高约 1/3H”，实拍老树常见更低（约 1/4–1/3H）。
- 主干在分叉以上往往不再保持绝对优势，而是被多条主枝分担；树冠中心不是一根细主干顶着一个球。
- 树干与主枝的分叉处有明显的**枝领/膨大过渡**，不是圆柱直接插进另一根圆柱。

### 2.2 一级主枝的粗细

- 目视实拍：最粗一级主枝的基部直径，大约是分叉处主干直径的 **0.4–0.6**；老树、开放生长的粗大主枝可接近 **0.6–0.7**。
- 树艺学结构修剪的经验阈值：**branch-to-trunk diameter ratio 不超过 1:2（0.5）**，超过就容易形成 codominant stem / 夹皮。
- 因此：
  - 一级主枝必须**明显细于主干**；
  - 但不能细成“小棍子”；
  - 0.4–0.55 是比较稳的造型区间，超过 0.6 要按“竞争主枝/重复领导干”处理。

V3 当前一级枝的 `pipeAreaRatio` 为 0.247–0.382，换算成直径比约 **0.50–0.62**：粗细基本在合理区间，但上端偏高，部分枝接近“竞争主枝”，不是主要短板。

### 2.3 主枝间距与排列

- 实拍中一级主枝**不等距、不轮生、不正对**：
  - 下部相邻大枝的高差常见约 **0.5–1.5 m**；
  - 越往上间距变小，约 **0.2–0.8 m**；
  - 同一高度附近可以有不同方向的枝，但不是四向对称。
- 树艺学对幼树骨架枝的指导是**垂直间距 12–18 英寸（约 30–45 cm）**，且要错位；成熟大树的主枝间距会拉大到米级。
- 关键不是“均匀分层”，而是**错位 + 不等距 + 方位分散**。

V3 的五个一级起点是：

`0.317 / 0.388 / 0.447 / 0.525 / 0.600 H`

按 H=18 m 换算，垂直间距约 **1.06–1.40 m**。间距本身不算离谱，但全部挤在 5.7–10.8 m 这一段，**没有高位主枝**，所以上部树冠只能靠细枝和叶团补，骨架不完整。

### 2.4 分枝角度

实拍中角度有明显层次：

- 下部主枝：近水平到略下垂，约 **与水平 5–30°**（与竖直 60–85°）；
- 中部主枝：约 **与水平 25–50°**；
- 上部主枝：更向上，约 **与水平 40–60°**（与竖直 30–50°）。

不是所有主枝都同一个角度。V3 的一级枝角度是 **15.4–25.9°（与水平）**，全部偏平，缺少上部的上升枝，所以树冠上部会显得“摊开、没顶”。

### 2.5 细枝密度

这是 V3 与实拍差距最大的一项。

- 实拍成熟橡树在冬季呈现：
  - 粗骨架：主干 + 数条一级主枝 + 二级大枝；
  - 骨架之外是**大量三级、四级和末级短枝**；
  - 外围细枝形成连续的网状轮廓，内部仍有天空缝隙。
- 参考线稿也明确写了“多级分枝、细枝密集”，不是五根长枝加少量分叉。
- V3 目前：
  - 52 条轴；
  - 17 条四级枝；
  - 3,716 tri；
  - 末级枝是少量“端点”，没有形成连续枝网。

所以从视觉上，V3 不是“枝干粗细不对”，而是**枝的数量级不够**：粗骨架有了，细枝网没有。

### 2.6 枝形

- 实拍主枝有弯曲、波状、局部下垂和回折，不是直线。
- 一级枝到二级枝的粗细过渡明显，分叉处有膨大。
- 参考图中的主枝也不是笔直的，枝条在水平伸展中有上下起伏。

V3 现在仍以直线段为主，分叉处是简单的圆柱相交，所以即使枝位正确，仍然“像棍子”。

## 3. V3 对照结论

| 项目 | 实拍/参考 | V3 | 判断 |
|---|---|---|---|
| 主干 | 短粗、基部膨大、低分叉 | 通直、等径收缩 | 形态偏简单 |
| 一级枝直径/主干 | 约 0.4–0.6，老树可到 0.7 | 约 0.50–0.62 | **基本合理，略偏粗** |
| 一级枝数量 | 多条，低位为主 | 5 根 | 数量可接受 |
| 起枝高度 | 低位到高位，错落 | 0.317–0.600H | **缺高位枝** |
| 枝间距 | 下大上小、不规则 | 1.06–1.40 m，较均匀 | 偏均匀 |
| 分枝角 | 下部平、上部陡 | 15–26° 全部偏平 | **上部角度不对** |
| 细枝密度 | 连续末级枝网 | 52 轴、17 根四级枝 | **严重不足** |
| 枝形 | 弯曲、波状、渐细 | 直段、简单圆柱 | 偏机械 |
| 树皮/枝领 | 纵裂、分叉膨大 | 简单管状 | 缺细节 |

## 4. 对模型的直接修正方向

按优先级：

1. **先补高位一级枝**：在 0.62–0.85H 增加 1–2 根较细的高位骨架枝，避免上部只靠细枝和叶团。
2. **角度按高度分层**：下部 5–30°、中部 25–50°、上部 40–60°（相对水平），不要全用同一分布。
3. **末级枝数量提升一个数量级**：不是把每根细枝都做成独立 tube，而是：
   - 骨架管只做到三级；
   - 四级/末级用低面数的 twig 段或小枝卡表示；
   - 保证每个末级点有父枝，不允许悬空。
4. **打散间距**：主枝起点不要形成近似等距序列；至少保留一个较大的空档和一个较密的簇。
5. **枝形加弯曲**：一级、二级枝加低频弯曲和轻微下垂；分叉处做半径过渡，不要直角插管。
6. **一级枝直径略收**：把直径比从 0.50–0.62 收到约 **0.42–0.55**，避免多根“竞争主枝”。

## 5. 参考与依据

- 参考线稿：`reference/Quercus_robur-oak-branch-reference.jpg`。
- 实拍：Wikimedia Commons，见 §1 的来源表。
- Gilman, E.F. *Branch-To-Stem Diameter Ratio Affects Strength of Attachment.* Journal of Arboriculture 29(5), 2003.  
  https://auf.isa-arbor.com/content/29/5/291
- Vermont Urban & Community Forestry, *A Deeper Dive into Branch Arrangement*, 2025（引 Arborists Certification Study Guide：branch-to-trunk diameter ≤1:2；scaffold spacing 12–18 in）.  
  https://vtcommunityforestry.org/community-stories/urban-foresters-column-deeper-dive-branch-arrangement
- Kint, V. et al. *Modelling self-pruning and branch attributes for young Quercus robur L. and Fagus sylvatica L. trees.* Forest Ecology and Management 260(11), 2010.  
  https://doi.org/10.1016/j.foreco.2010.09.008
- Buck-Sorlin, G. & Bell, A.D. *Models of crown architecture in Quercus petraea and Q. robur: shoot lengths and bud numbers.* Forestry 73(1), 2000.  
  https://doi.org/10.1093/forestry/73.1.1
