# 云杉评分脚本（Picea asperata）

`spruce` 接入现有评分框架，但验收规格已切到 **中国云杉 *Picea asperata***（`reference/specs/picea-asperata.json`）。主参考图为 `assets/reference/trees/picea-asperata/picea-asperata-4view-google.jpg`（生成记录 `picea-asperata-google-generation.json`）；早先的 `picea-asperata-4view.png` 保留为备选/历史对照。旧 `picea-abies.json` 仅保留为历史对照，不再驱动当前阈值。

## 用法

```bash
node scripts/serve.mjs          # 终端 A，保持 4100 端口
node scripts/spruce-score.mjs --res 2048   # 终端 B，默认 5 seeds LOD0
node scripts/spruce-lod-gate.mjs           # LOD1/L2 轮廓门禁（512 测量）
# 或 npm run score:spruce / npm run score:spruce:lod
```

输出到 `scoring-spruce/`（git-ignored）：`report.md`、`run.json`、每 seed 的 `color/` + `mask/` + `metrics.json`；LOD 门禁写 `lod-report.md`、`lod-gate.json` 与 `lod/*.png`。

## 固定口径

- 规格：`reference/specs/picea-asperata.json`（针叶 1–2 cm、球果 5–16 cm、层数 15–30、每层 6–12 根、层间距 0.5–1.5 m、四段 15–20/30/30/20–25%）。
- seeds：`1,7,42,20261105,99`；LOD0 主评分；测量目标高度 24 m；默认测量图 1024×1024（`--res 2048` 可全分辨率，预览 256）；LOD 门禁 512。
- 视图：front / side / **back** / top / quarter；`back` 与 front/side 同正交取景，纳入 worst 判定与图片输出。
- 形态 = `tree-spruce` 几何 + `spruceTopology`；枝叶 = color/card/leaf/bark/class mask；渲染 = tris / mesh / draw calls / 页面异常。
- **没有加权总分**；`report` 只记录不判定；`provisional` 表示阈值尚未完成分布标定，汇总取 worst seed。

### 关键阈值（`spruce.config.json`，`provisional`）

| 指标 | 规则 |
|---|---|
| 冠径/H（几何）、整树宽高比 | `[0.30, 0.50]` |
| 冠层宽高比（正/侧） | `[0.20, 0.65]` |
| 俯视圆度 | `[0.70, 1.30]` |
| 暗叶比例 worst | `[0.03, 0.20]`（下界只防把针叶刷成无阴影平涂） |
| total tris | `[0, 50000]`；页面异常 `[0, 0]` |
| 轮生层数 / 每层主枝均值 / 层间距 / DBH/H | `[15,30]` / `[6,12]` / `[0.5,1.5]` / `[0.01,0.04]` |
| 顶段枝弦仰角均值 / 基部枝弦仰角均值 | `[5,90]°` / `[-90,0]°`（由实际一级枝根→最远末梢弦角测得） |
| 顶/中下枝长比 / 基部/中下枝长比 | `[0,0.75]` / `[0.70,1.5]` |
| 叶片高度分层 | 五段均 >0、顶段 ≥10%、最大段 ≤50% |

报告/人工复核项：冠底、可见覆盖、叶卡包络、最大内部空洞、不对称、外缘可见枝干（worst 含 back；含露出主干）、球果数量（4–6 枚/树报告）。

### LOD 轮廓门禁（`spruce-lod-gate.mjs`）

只使用 `leaf` alpha mask/可见叶覆盖，`card` 不参与判定。按各自 bbox 最近邻重采样 64×64 后算 front/top 轮廓 IoU；比较 `visibleLeafCoverage` 比值与可见叶 bbox 宽高比偏差。硬底线 `lodFloors` 不得下调：front IoU L1≥0.50 / L2≥0.35；top IoU L1≥0.40 / L2≥0.25；覆盖比 L1≥0.45 / L2≥0.30；bbox 偏差 L1≤20% / L2≤25%。

校准（2026-12-20/21，5-seed 生产派生基线）：初始目标 front IoU L1 0.60 / L2 0.45 高于实测分布，2026-12-20 调到 0.505/0.38；增密与冠底修正后实测 L1 0.730–0.772 / L2 0.612–0.692，当前配置仍保留 0.505/0.38 硬标定（明显高于硬底线 0.50/0.35，后续可单独校准提升）。top IoU、覆盖比、bbox 偏差目标保持 0.50/0.35、0.55–1.25/0.40–1.25、15%/20%。几何/结构目标没有放宽：`tests/spruce.test.ts` 以 3 变体 × 5 配置 seed × L0/1/2 的生产派生 seed 扫描预算、冠比、DBH/H、冠底、顶段叶量与树尖分布。

## 5-seed 基线（2026-12-21，1024，L0）

`spruce-score.mjs`；完整报告在本地 `scoring-spruce/report.md`。叶簇重力下垂与枝梢尺寸递减后重跑。

| 指标（中位数 / min–max / worst） | 实测 |
|---|---|
| 冠径/H（几何） | 0.399 / 0.375–0.418（pass） |
| 冠层宽高比（正/侧） / 俯视圆度 | 0.430 / 0.391–0.449；0.964 / 0.934–1.032（pass） |
| 冠底/H（几何 / 可见） | 0.102 / 0.094–0.110；0.102 / 0.096–0.110（report；自然冠底 0.09–0.11，不压平顶点） |
| 可见叶片覆盖 front / top | **49.3% / 43.2–50.6%**；**47.3% / 44.5–49.6%**（report） |
| 最大内部空洞 / 不对称 front | 0.2% / 0.2–0.4%；0.243 / 0.205–0.280（report） |
| 外缘可见枝干（含露出主干） worst | 79.7% / 78.1–85.5%（report；冠底抬高后露出更多主干） |
| 暗叶比例 worst | **8.1% / 7.6–8.5%**（pass；阈值 `[0.03, 0.20]`） |
| 轮生层数 / 每层主枝均值 | 26 / 22–26；7.636 / 7.577–8.115（pass） |
| 层间距 / DBH/H | 0.792 m / 0.742–0.945；0.031 / 0.026–0.039（pass） |
| 顶/基弦仰角；顶/基部枝长比 | 19.7° / 19.5–20.3；-28.0° / -28.2–-26.0；0.231 / 1.017（pass） |
| 球果数量（report） | 4–6 枚/树 |
| total tris | 40,558 / 35,978–42,914（pass；硬上限 50,000） |
| 可见 Mesh / draw calls / 页面异常 | 2 / 3 / 0（pass） |
| 叶片高度分层 | 顶段 12.3–13.2%，五段判定 pass |
| 判定计数 | pass 75 / fail 0 / report 30 / warn 0 / n/a 0 |

> 评分 runner 只渲染默认 variant 0；3 变体 × 5 配置 seed（生产派生） × LOD0/1/2 的预算、冠比、DBH/H、冠底（`0.085–0.13 H`）、顶段叶量与树尖分布由 `tests/spruce.test.ts` 扫描。L0 顶端为 12 层短上举顶梢枝 + 1600 个沿枝 sprig 簇 + 16 个顶芽簇；冠底由布局签名派生 0.09–0.11H 边界，低于边界的叶卡整张跳过或整体上移，不压平顶点。

### LOD 门禁基线（2026-12-21，512，5 seeds）

`spruce-lod-gate.mjs`，10/10 pass；`L1` tris 488，`L2` tris 182。

| LOD | front IoU | top IoU | front 覆盖比 | top 覆盖比 | front bbox 偏差 | top bbox 偏差 |
|---|---|---|---|---|---|---|
| L1 | **0.661–0.694** | **0.731–0.803** | 0.81–1.00 | 1.11–1.23 | 6.9–12.7% | 0.1–6.8% |
| L2 | **0.576–0.649** | **0.725–0.779** | 0.68–0.85 | 0.96–1.13 | 0.4–7.6% | 0.1–7.8% |

## 人工复核记录（2026-12-21）

- 四视图：L0 为窄圆锥、轮生枝层；正面/侧面/背面剪影同尺度但枝条分布不同（非镜像）；俯视有自然不对称与开放空隙，不是规则辐条；树尖为短上举顶梢枝上的叶簇，不是贴主干的绿色圆柱套筒，也没有长裸杆。中下层叶卡随重力朝枝梢下垂、树尖保持上举；叶卡尺寸沿“主干→枝基→枝梢”递减，枝层间透空更明显。
- L1/L2 对比：同 seed 三档仍是同一棵锥形云杉；L1 为 18 层交叉枝蓬，L2 为 10 层粗枝蓬 + 连续主干，无横条梯、细柱或独立树桩；`scoring-spruce/lod-report.md` 附 5 seeds × 3 档 front/top 拼图。
- 特写：`branchInset` 展示从主干连接处到枝梢的完整一级枝（含二级枝/叶簇/球果），不再裁掉枝基；`leafInset` 显示实际使用的交叉 sprig 卡；`trunkInset` 对准下部主干与灰褐鳞片图集。
- 对照 `picea-asperata-4view-google.jpg`：整体密度、层叠轮廓和露出的根颈主干已接近；仍存在的差异为枝层更规整、叶簇偏平面/风格化，球果几何多数被枝叶遮挡、远景不醒目，树皮图集偏浅暖、鳞片较几何化，叶色仍比参考的深蓝绿偏亮；L0 最高 43,184 tris（硬上限 50,000，叶 ≤33,500）。
- 树尖已从“850 张叶卡贴主干套筒”改为 12 层短上举顶梢枝 + 1600 个沿枝 sprig 簇 + 16 个顶芽簇；新增生产 3 变体 × 5 seed 的“树尖非套筒”分布测试（顶部 25% 高度、半径 < 0.06×冠半径的三角面占比 ≤ 0.14）。
- 参考板为 AI 生成、四视图并非严格同一三维模型，仅作视觉目标；LOD 阈值与图像指标仍为 provisional，后续以更多实拍/资产校准。

## 已知限制

- `spruceTopology` 来自 builder 几何而非 TreeIR；分区枝形使用实际一级枝折线长与根→最远末梢弦角，不替代逐枝解剖。
- 暗叶比例使用 albedo/顶点色与规格内低自发光（0.25/0.22，alphaTest 0.45/0.40）校准，阈值 `[0.03, 0.20]` 只防过亮平涂；只做同环境跨 seed 比较，不跨 GPU/浏览器，改材质/灯光后需重跑。
- LOD 轮廓 IoU 依赖 512 像素 headless mask，阈值只对当前渲染口径有效；L0 冠底由布局签名派生 0.09–0.11H 边界，低叶卡整张跳过（LOD 代理整体上移），不再压平顶点；manifest `crownBaseRatio = 0.10` 与 `SPECIES.dimensions.crownBaseRatio [0.09, 0.11]` 统一表示叶冠底范围。
- 评分 runner 只渲染 variant 0；3 变体 × 5 生产派生 seed 的预算/冠比/DBH/冠底/顶段叶量由 `tests/spruce.test.ts` 覆盖。L1 实际为 18 层 × 6 枝交叉枝蓬（较窄枝蓬以匹配 L0 较小的枝梢叶卡）、L2 为 10 层 × 4 枝交叉枝蓬 + 顶部封尖卡。
- 生成物 `scoring-spruce/` 与 `**/screenshots/` 不提交；仓库内不保存基线 PNG。
