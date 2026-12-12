# 树生成器复用能力矩阵（2026-12-11）

> 用途：回答“新树种能不能只改配置”的问题。  
> 结论先说：**同一 builder / 同一拓扑的变体可以接近配置化；新拓扑不能只改配置。**

## 1. 当前 builder 家族

| 物种 | `builder` | 生成入口 | 新的球冠/TreeIR 路径 | 备注 |
|---|---|---|---|---|
| `crown_oak` | `crown` + `profile:'oak'` | `tree-crown.js` / `tree-skeleton.js` | 是（`?oakskeleton=1`） | 当前垂直切片对象 |
| `crown_camphor` | `crown` + `profile:'camphor'` | `tree-crown.js` / `tree-camphor-skeleton.js` | 独立骨架，尚未挂叶 | 半合轴，不能复用橡树 `open` |
| `crown_birch` | `crown` + `profile:'birch'` | `tree-crown.js` | 否 | 走旧 crown profile，不是新 oak/camphor skeleton |
| `spruce` | 无独立 `builder` 字段 | `tree-archetypes.js` 通用分支 | 否 | 轮生层是专用代码 |
| `twisted_pine` / `masson_pine` / `oil_pine` | `pine` + `pineForm` | `buildTwistedPine()` | 否 | 三种松共用同一 builder，靠 `pineForm` 区分 |
| `banyan` | `banyan` | `buildBanyan()` | 否 | 气根、偏心冠、缺口扇区都是专用逻辑 |
| `weeping` | `sympodial` trunk mode | `buildWeeping()` | 否 | 柳丝/垂帘是专用逻辑 |
| `bamboo` | `bamboo` | `buildBamboo()` | 否 | 丛生秆、节环是专用逻辑 |
| `palm` | `palm_fan` | `buildPalmFan()` | 否 | 掌状扇叶、老叶裙 |
| `areca_palm` | `areca` | `buildArecaPalm()` | 否 | 羽状复叶、冠茎 |

## 2. 可复用的层次

### 2.1 跨所有树种可复用

- seeded PRNG / 确定性约束；
- `Builder`、`addTube`、`addStarCard`、`addBlob`、`addTaperedSegment` 等几何原语；
- 树皮/叶片 CanvasTexture 生成框架；
- manifest / adapter / `tree-scene-bridge`；
- LOD 预算、覆盖率、连接距离审计脚本；
- 四视图 / Orbit / grove 预览；
- 材质槽、sRGB/ACES 基线、测试工具。

### 2.2 同一 builder 内可复用、可配置

- 高度、冠幅、枝下高、主干半径；
- 主枝数量、起点高度、仰角、方位抖动；
- 枝级长度/半径衰减；
- 叶簇概率、叶卡尺寸、颜色；
- LOD 的卡数/层数。

这些已经部分体现在 `SPECIES` 配置、`PROFILES` 和 `pineForm` 中。

### 2.3 不能跨拓扑复用

- 竹的丛生秆 / 节；
- 棕榈的扇叶 / 羽叶 / 老叶裙；
- 榕树的气根 / 多干 / 缺口冠；
- 垂柳的垂帘；
- 云杉的轮生层；
- 松树的云片；
- 橡树的 Rauh 单轴 / `open` 低位拆轴；
- 香樟的半合轴领导干。

这些不是“参数不同”，而是**生长规则不同**。

## 3. 配置化的三种程度

| 场景 | 配置化程度 | 典型工作量 |
|---|---|---|
| 同一物种的新 variant / ecotype | 高，主要改 `SPECIES` / profile | 几十行配置 + 验收 |
| 同 builder 的新物种，拓扑相同 | 中，配置 + 少量 profile 条件 | 50–200 行 + 测试 |
| 新拓扑 / 新器官（气根、秆、扇叶、垂帘） | 低，必须新 builder | 300–800 行 + 测试/审计 |

因此“只改配置文件”不是总目标，只能是**同一 builder 家族内的目标**。

## 4. 当前代码耦合点

- `lib/tree-crown.js` 约 1541 行，包含 `oak` / `camphor` / `birch` 三个 profile，但仍有 `Pf.oak`、`Pf.street`、`Pf.birch` 条件分支；不是通用配置引擎。
- `lib/tree-archetypes.js` 约 2600 行，含 6 个专用 builder；`build()` 用 `builder` 字段分派。
- `lib/tree-skeleton.js` 约 820 行，只服务橡树；`lib/tree-camphor-skeleton.js` 约 315 行，只服务香樟。
- `branchPart` 目前只覆盖橡树；香樟、白桦和其他树种没有同一套真实子树特写。

## 5. 建议的目标架构

不要追求“一棵万能树引擎”，而是：

```text
SPECIES config
  ├─ trunkStrategy: monopodial | sympodial | culm | rosette
  ├─ branchStrategy: ball-crown | pine-pad | whorl | banyan | weeping
  ├─ leafStrategy: sprig | single | needle | fan | pinnate
  ├─ crownEnvelope: ellipsoid | irregular | columnar | flat-top
  └─ lodStrategy: sprig-proxy | card-proxy | cross-card
```

- 一个 strategy 一个 builder 模块；
- 新物种优先组合已有 strategy；
- `TreeIR` 和 `branchPart` 做成通用契约，而不是橡树专属；
- 只有组合不了时才新增模块；
- 测试按 strategy 做契约测试，不按物种堆 `if`。

## 6. 结论

- **现在不能做到“新树种只改配置”。**
- **同一 builder 的变体可以接近配置化。**
- **新树种如果拓扑/器官不同，必须新增 builder。**
- 合理目标是：**新物种 = 一个 strategy 模块 + 配置 + 测试**，而不是每次改核心。
- 当前橡树垂直切片仍应优先完成；在它通过前，不建议为了“配置化”重构整个生成器。
