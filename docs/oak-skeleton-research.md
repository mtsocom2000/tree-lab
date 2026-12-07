# 橡树骨架生成：研究结论与项目方案

> 状态：设计文档，不是实现完成报告。
> 适用：`crown_oak` 的骨架重建；后续叶卡与 LOD 在此之前不启动。
> 参考图：`reference/Quercus_robur-oak-reference.png`、`reference/Quercus_robur-oak-branch-reference.jpg`。
> 当前代码：`lib/tree-crown.js` 的 `CROWN.build()` 与 `oak` profile。

## 0. 结论

当前橡树的问题不是“叶卡不够”，而是**主骨架的生成层级错了**：

- 现在是在约 `0.42H` 处做一次分叉，四根 leader 基本从同一位置出发；
- 主枝方位由手写方位表决定，不是树干节点上的芽位；
- 二级分叉固定在 `0.55L / 0.80L` 附近；
- 树冠最后再整体归一化到目标冠径，掩盖了枝干没有覆盖到冠幅的问题；
- 叶卡最后把外轮廓填满，于是出现“中央有叶、枝干没有对应支撑”的山字形。

因此，仅调 `reach`、`topY`、方位抖动或叶卡数量都不能解决。需要把橡树骨架改成：

```text
Rauh 结构规则
  → 主干节点序列
  → 节点上的芽位
  → 芽命运 / 顶端控制
  → 多级枝（参数化 L-system）
  → pipe model 计算枝径
  → 末级细枝（可选 space colonization）
  → 输出 TreeIR
```

本文给出研究依据、技术取舍和骨架验收标准。具体实现任务见
`docs/superpowers/plans/2026-12-07-oak-skeleton-phase1.md`。

## 1. 问题证据

### 1.1 参考图与当前骨架

对照图：

- `docs/superpowers/screenshots/oak-skeleton-reference-comparison.jpg`
- `docs/superpowers/screenshots/oak-reference-local-branch.jpg`

精确到像素/比例的测量基线见 `docs/oak-skeleton-measurements.md`。
实拍与图鉴对照见 `docs/oak-branch-morphology-study.md`。
形态指标定义见 `docs/oak-morphology-contract.md`。

参考图是夏栎（*Quercus robur*）冬态建模参考，不是测绘图：

- 成株高 18–24 m，冠径约 18–24 m；
- 枝下高约 1/3H；
- 主干粗壮，低位分出数条粗大主枝；
- 主枝横向、斜向外展，树冠宽阔、略不对称；
- 多级分叉，外围有密集细枝；
- 树皮深灰褐、纵裂，基部略有根盘；
- 叶互生、倒卵形、短叶柄、每侧 5–7 对圆钝裂片（叶形阶段再用）。

当前 `skeleton=1` 的实测观感：

- 下部约 1/3 基本没有大侧枝；
- 主枝集中在中上部，整体呈 Y/漏斗形；
- 正视和侧视轮廓接近，三维纵深不足；
- 枝级少，外围缺少细枝网络；
- 树冠外轮廓主要由叶卡撑出，骨架本身没有填满冠幅。

### 1.2 当前代码的结构性原因

`CROWN.build()` 的 oak 路径目前是“低位单点分叉 + 四根 leader”的递归结构：

- `forkY` 约 `0.42H`；
- `leaderStartYs` 只在 fork 附近做很小的随机；
- 主枝方位来自手写角度表；
- 二级分叉在 `0.55L / 0.80L` 附近做固定 Y 形；
- 中央再额外加人工内拱或叶团；
- 生成结束后用 `s = (ratio * H / 2) / maxHoriz` 把整棵树归一化到目标冠径。

这更接近 Honda 式递归分枝，而不是橡树的 Rauh 结构。方位表只能改变“四根枝朝向哪里”，不能改变“枝从哪个节点、哪一层、什么芽命运产生”。

## 2. 研究现状

### 2.1 植物结构模型：Rauh 模型

在 Hallé–Oldeman 的植物建筑学分类中，栎属通常归入 **Rauh 模型**：

- 单主轴，主干逐年向上生长；
- 生长有节律，侧枝从主干上的芽位分出；
- 侧枝成层或间隔分布，不是单点放射；
- 存在顶端控制/偏上性（acrotony），上部芽更容易形成强枝；
- 成熟橡树会发生反复分叉和 reiteration，不能简化成一次对称分叉。

Kędra 对成熟橡树的观测进一步指出，老橡树常见两类结构：

1. 主枝分布在不同高度，主干不分叉；
2. 反复分叉，但第一次分叉以下没有大型侧枝。

这说明“一个 fork 点 + 四根等强 leader”不是成熟的橡树骨架。

参考：

- Barthélémy & Caraglio, *Plant Architecture: A Dynamic, Multilevel and Comprehensive Approach to Plant Form, Structure and Ontogeny*, Annals of Botany, 2007.
  https://pmc.ncbi.nlm.nih.gov/articles/PMC2802949/
- Kędra, *Architectural analyses of tree forking habit with single-image photogrammetry: a case study of post-mature temperate oaks*, bioRxiv, 2019.
  https://www.biorxiv.org/content/10.1101/795286v2

### 2.2 参数化 L-system

L-system 是用字符串重写描述植物拓扑的经典方法。参数化 L-system 可以把节间、芽、分枝延迟、枝角和枝长写进规则，并由 turtle 解释成几何。

研究结论：

- 适合表达“枝从哪个节点出发、什么顺序、什么角度”；
- 适合做确定性的、可复现的骨架；
- 规则编写和参数标定是主要成本；
- 逆建模和神经网络可以被用来从已有树模型反推规则，但运行时仍是 L-system 结构。

参考：

- Prusinkiewicz & Lindenmayer, *The Algorithmic Beauty of Plants*, 1990.
- Pirk et al., *Inverse Procedural Modelling of Trees*, Computer Graphics Forum, 2014.
- Lee et al., *Latent L-systems: Transformer-based Tree Generator*, ACM TOG, 2023.
  https://dl.acm.org/doi/full/10.1145/3627101

### 2.3 Space colonization

Runions 等提出的空间殖民算法：

- 输入树冠包络和空间吸引点；
- 枝条迭代地向附近吸引点生长；
- 枝条之间竞争空间，产生自然分叉；
- 可以适应障碍物和邻树；
- 参数对应树冠形状、枝条密度等视觉特征。

研究结论：

- 对成熟树和灌木的自然形态很有效；
- 但它生成的是“空间竞争结果”，不保存物种特有的芽位和分枝历史；
- 它不能可靠决定低位主枝从哪个节出发；
- 更适合末级细枝和冠形填充，不适合主骨架定位。

参考：

- Runions, Lane & Prusinkiewicz, *Modeling Trees with a Space Colonization Algorithm*, Eurographics Workshop on Natural Phenomena, 2007.
  https://algorithmicbotany.org/papers/colonization.egwnp2007.large.pdf

### 2.4 自组织树模型

Palubicki 等提出：

- 芽和枝竞争光照/空间；
- 内部信号控制顶端优势；
- 可以生成有明显主干的 excurrent 形，也可以生成无强主干的 decurrent 形；
- 比纯递归模型更接近成熟温带树。

研究结论：

- 真实感提升明显；
- 计算和参数复杂度高；
- 更适合离线高质量生成，不适合浏览器端每棵树的完整模拟。

参考：

- Pałubicki et al., *Self-organizing Tree Models for Image Synthesis*, SIGGRAPH 2009.
  https://algorithmicbotany.org/papers/selforg.sig2009.pdf

### 2.5 FSPM / GreenLab / AMAP

功能-结构植物模型用光合产物、源库关系和生物量分配驱动生长：

- 能模拟多年生长、修剪和环境响应；
- 科学性强，但参数标定成本高；
- 通常用于农业、林业和科研，不是实时资产生成。

参考：

- GreenLab 综述，Plant Phenomics，2024.
  https://spj.science.org/doi/10.34133/plantphenomics.0118
- AMAPstudio, Ecological Modelling, 2013.
  https://www.sciencedirect.com/science/article/abs/pii/S030438001300536X

### 2.6 数据驱动与神经生成

- QSM / 点云重建可以从真实树扫描中提取枝干骨架，精度高，但不是生成模型；
- DeepTree、Latent L-systems 等方法可以学习分枝规则，生成结果与输入在枝角/枝长上有较高一致性；
- 但需要训练数据、模型体积大、确定性和可控性弱，不适合当前纯 JS、seed 确定的运行时。

参考：

- Zhou et al., *DeepTree: Modeling Trees with Situated Latents*, 2023.
  https://arxiv.org/pdf/2305.05153v1
- Lee et al., *Latent L-systems*, ACM TOG, 2023.
  https://dl.acm.org/doi/full/10.1145/3627101

## 3. 技术适用性

| 技术 | 研究成熟度 | 对 tree-lab 的适用性 | 建议用途 |
|---|---|---|---|
| Rauh 结构模型 | 高 | 高 | 定义橡树骨架规则 |
| 参数化 L-system | 高 | 高 | 主干节点、芽位、主枝拓扑 |
| Pipe model / Leonardo 规则 | 高 | 高 | 分叉处枝径 |
| 实测 allometric 分布 | 高 | 高 | 枝长、芽数、枝角范围 |
| Space colonization | 高 | 中高 | 只生成末级细枝和冠形 |
| Self-organizing 光照竞争 | 高 | 中 | 简化为枝条存活/透光 |
| GreenLab / AMAP | 高 | 低-中 | 离线校准，不进运行时 |
| 点云 QSM | 高 | 中 | 从真实树提取参考参数 |
| 神经网络生成 | 实验中 | 低 | 离线拟合，不进浏览器 |

结论：**可以应用到 tree-lab，但必须是“骨架规则 + 轻量参数化 + 局部空间殖民”的组合，不是把某个研究算法整套搬进来。**

## 4. 选定方案

### 4.1 总体

为 `crown_oak` 新增独立的骨架生成阶段，输出 `TreeIR`；现有 `CROWN.build()` 的叶卡、LOD、材质只消费 `TreeIR`，不再自己决定主枝位置。

```text
OakSkeletonSpec
  ├─ trunk: 节点序列、节间长度、主干半径
  ├─ buds: 节点上的芽位、方位、芽命运
  ├─ scaffold: 一级主枝（4–7 根，起枝高度分散）
  ├─ orders: 二/三/四级枝
  ├─ fineTwigs: 末级细枝（可选空间殖民）
  └─ leaves: 仅记录着生点，不生成叶卡
        ↓
     TreeIR
        ↓
  CROWN 的叶卡 / LOD / 渲染
```

### 4.2 规则

1. **主干节点**：主干是连续轴，不是一次 fork 后消失；节点按 annual shoot / phytomer 排列。
2. **芽位**：每个节点有芽，芽的方位用互生/螺旋分布；不使用四向方位表。
3. **芽命运**：主枝、侧枝、休眠、死亡由节点相对高度、受光、顶端控制共同决定；上部芽更强（acrotony）。
4. **起枝高度**：一级主枝分布在多个高度，不能全部落在 `0.42H` 附近；参考图目标为枝下高约 1/3H，但主枝层要错开。
5. **分枝顺序**：一级 → 二级 → 三级 → 细枝；每一级有独立的长度、角度、方位分布。
6. **枝径**：分叉处用 pipe model：
   `r_parent² ≈ Σ r_child²`
   作为设计约束，不要求每根枝绝对精确。
7. **reiteration**：允许少量老节点上的 reiteration，但不能用中央补叶代替。
8. **叶**：骨架阶段不生成叶卡；叶只允许挂在末级 shoot / 短枝节点上，后续单独接入。

### 4.3 TreeIR 草案

```ts
type Vec3 = { x: number; y: number; z: number };

interface Bud {
  nodeT: number;        // 在主轴上 0..1
  azimuth: number;      // 弧度，来自叶序/芽位
  fate: 'scaffold' | 'lateral' | 'dormant';
  vigor: number;        // 0..1
}

interface Axis {
  id: string;
  parentId: string | null;
  order: number;        // 0=主干，1=一级主枝...
  originNodeT: number;  // 必须来自父轴节点
  origin: Vec3;
  dir: Vec3;
  length: number;
  r0: number;
  r1: number;
  buds: Bud[];
}

interface TreeIR {
  species: 'Quercus robur';
  height: number;
  axes: Axis[];
  leafAttachPoints: Vec3[]; // 骨架阶段只记录，不建叶卡
}
```

约束：

- 每个 `Axis` 必须有 `parentId` 和 `originNodeT`；禁止无父轴的悬空枝；
- 同一种子、variant、LOD 必须逐字节一致；
- 不使用 `Math.random()`、`Date.now()`；
- 生成阶段只输出骨架，不生成叶卡、不生成 LOD 代理。

## 5. 骨架验收标准

在叶卡和 LOD 之前，先通过以下门槛：

1. **起枝高度**：一级主枝至少分布在 3 个不同高度层，不能全部落在同一个 fork 附近。
2. **方位**：主枝方位不能是 90° 等分；相邻方位差应有明显离散。
3. **三维纵深**：侧视冠幅与正视冠幅不是同一个扁平面；侧视应能看到前后枝层。
4. **层级**：至少 4 级枝；末级枝形成可读的细枝网络。
5. **枝径连续性**：分叉处满足 pipe model 的近似关系，粗细过渡不跳变。
6. **无悬空枝**：每个枝有父轴、每个叶着生点有末级枝；骨架阶段不允许“叶团补冠”。
7. **参考对照**：同尺度正/侧视叠加，主枝起始高度、主枝角度、冠形轮廓与参考图同量级。

验收输出：

- `skeleton=1` 正/侧/45° 截图；
- 一张与参考图同尺度并排的对照图；
- 一份起枝高度、方位、枝径、枝级的数值表；
- 只有以上通过，才进入叶卡和 LOD。

## 6. 非目标

- 不在本阶段做叶卡、叶形、树皮贴图、LOD 代理；
- 不引入 GreenLab/AMAP 运行时；
- 不引入神经网络模型；
- 不追求逐枝复刻参考插画；参考图是建模参考，不是测绘图；
- 不重写 `crown_camphor`、`crown_birch` 或其它树种。

## 7. 参考

1. Barthélémy, D. & Caraglio, Y. *Plant Architecture: A Dynamic, Multilevel and Comprehensive Approach to Plant Form, Structure and Ontogeny.* Annals of Botany 99(3), 2007.
2. Kędra, K. *Architectural analyses of tree forking habit with single-image photogrammetry: a case study of post-mature temperate oaks.* bioRxiv, 2019.
3. Buck-Sorlin, G. & Bell, A.D. *Models of crown architecture in Quercus petraea and Q. robur: shoot lengths and bud numbers.* Forestry 73(1), 2000.
4. Runions, A., Lane, B. & Prusinkiewicz, P. *Modeling Trees with a Space Colonization Algorithm.* Eurographics Workshop on Natural Phenomena, 2007.
5. Pałubicki, W. et al. *Self-organizing Tree Models for Image Synthesis.* ACM Transactions on Graphics 28(3), 2009.
6. Prusinkiewicz, P. & Lindenmayer, A. *The Algorithmic Beauty of Plants.* Springer, 1990.
7. Pirk, S. et al. *Inverse Procedural Modelling of Trees.* Computer Graphics Forum 33(6), 2014.
8. Lee, J.J., Li, B. & Benes, B. *Latent L-systems: Transformer-based Tree Generator.* ACM Transactions on Graphics, 2023.
9. Zhou, X. et al. *DeepTree: Modeling Trees with Situated Latents.* 2023.
10. GreenLab review, *Plant Phenomics*, 2024.
