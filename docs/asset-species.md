# 树种目录

> 本目录记录项目实际生成的树种、形态识别点和 profile。
> 可见结构分类见 [`tree-topology-coverage.md`](tree-topology-coverage.md)，当前参数以 [`../lib/tree-species.manifest.json`](../lib/tree-species.manifest.json) 和生成器代码为准。

## 已实现物种

| ID | 中文名 / 学名 | 形态识别点 | 生成 profile | 状态 |
|---|---|---|---|---|
| `spruce` | 云杉 · 中国云杉 (*Picea asperata*) | 单主轴、轮生枝层、狭圆锥针叶冠、灰褐鳞片树皮与下垂球果；参考 `assets/reference/trees/picea-asperata/`，评分见 `docs/spruce-scoring.md` | 针叶树专用 | experimental |
| `weeping` | 垂柳 (*Salix* spp.) | 柔性枝条形成下垂帘状冠 | 垂枝 profile | experimental |
| `twisted_pine` | 黄山松 (*Pinus hwangshanensis*) | 宽冠、长水平枝、偏平枝团 | pine / huangshan | experimental |
| `masson_pine` | 马尾松 (*Pinus massoniana*) | 较高枝下、上段窄冠 | pine / masson | experimental |
| `oil_pine` | 油松 (*Pinus tabuliformis*) | 较直主干、多层圆顶或平顶枝冠 | pine / oil | experimental |
| `crown_oak` | 夏栎 / 橡树 (*Quercus robur*) | 粗低主枝、宽阔落叶冠 | crown / oak | experimental |
| `crown_camphor` | 香樟 (*Cinnamomum camphora*) | A 方案：较高枝下、紧凑卵圆树冠；契约见 `docs/camphor-morphology-contract.md` | crown / camphor | experimental |
| `crown_birch` | 垂枝白桦 (*Betula pendula*) | 细干、白色横纹树皮、疏冠垂枝 | crown / birch | experimental |
| `banyan` | 榕树 (*Ficus* spp.) | 多干、气根和宽阔叶冠 | banyan 专用 | pipeline-only |
| `bamboo` | 毛竹 (*Phyllostachys edulis*) | 多秆丛生、节环明显、上部生叶 | bamboo 专用 | experimental |
| `palm` | 棕榈 (*Trachycarpus fortunei*) | 单干顶生掌状深裂叶、叶柄和宿存老叶裙 | palm_fan | experimental |
| `areca_palm` | 槟榔 (*Areca catechu*) | 单干、绿色冠轴、羽状复叶与成对小叶 | areca | experimental |

项目内当前有 12 个实现物种。UI 的树形分组不表示新的物种分类。

## 棕榈参数参考

棕榈与槟榔使用不同叶片架构，参数来源和几何口径单列在 [`palm-species-lock.md`](palm-species-lock.md)。棕榈为掌状深裂叶；槟榔为羽状复叶。不得把两者的叶片尺寸、叶数或叶轴结构混作一个通用 palm profile。

## 维护规则

- 物种 ID 是稳定的程序接口；更改前同步 manifest、builder、预览 UI 和相关测试。
- 表中状态应与 manifest 一致；尺寸、冠幅比和面数不要在本目录复制维护。
- 文献或参考图支持的物种参数记录在相应物种锁定文档，并标明测量口径；未经核对的数值不要写成物种事实。
- 新增树种时说明其可见形态与现有 profile 的区别；若只是树高、冠宽或颜色差异，优先评估是否应做成配置或变体。
