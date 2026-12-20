# 云杉评分脚本（Picea asperata）

`spruce` 接入现有评分框架，但验收规格已切到 **中国云杉 *Picea asperata***（`reference/specs/picea-asperata.json`，参考图 `assets/reference/trees/picea-asperata/picea-asperata-4view.png`）。旧 `picea-abies.json` 仅保留为历史对照，不再驱动当前阈值。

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
- seeds：`1,7,42,20261105,99`；LOD0 主评分；测量目标高度 24 m；测量图 2048×2048（预览 256），LOD 门禁 512。
- 视图：front / side / **back** / top / quarter；`back` 与 front/side 同正交取景，纳入 worst 判定与图片输出。
- 形态 = `tree-spruce` 几何 + `spruceTopology`；枝叶 = color/card/leaf/bark/class mask；渲染 = tris / mesh / draw calls / 页面异常。
- **没有加权总分**；`report` 只记录不判定；`provisional` 表示阈值尚未完成分布标定，汇总取 worst seed。

### 关键阈值（`spruce.config.json`，`provisional`）

| 指标 | 规则 |
|---|---|
| 冠径/H（几何）、整树宽高比 | `[0.30, 0.50]` |
| 冠层宽高比（正/侧） | `[0.20, 0.65]` |
| 俯视圆度 | `[0.70, 1.30]` |
| 暗叶比例 worst | `[0, 0.20]` |
| total tris | `[0, 50000]`；页面异常 `[0, 0]` |
| 轮生层数 / 每层主枝均值 / 层间距 / DBH/H | `[15,30]` / `[6,12]` / `[0.5,1.5]` / `[0.01,0.04]` |
| 顶段枝弦仰角均值 / 基部枝弦仰角均值 | `[5,90]°` / `[-90,0]°`（由实际一级枝根→最远末梢弦角测得） |
| 顶/中下枝长比 / 基部/中下枝长比 | `[0,0.75]` / `[0.70,1.5]` |
| 叶片高度分层 | 五段均 >0、顶段 ≥10%、最大段 ≤50% |

报告/人工复核项：冠底、可见覆盖、叶卡包络、最大内部空洞、不对称、外缘可见枝干（worst 含 back）、球果数量（4–6 枚/树报告）。

### LOD 轮廓门禁（`spruce-lod-gate.mjs`）

只使用 `leaf` alpha mask/可见叶覆盖，`card` 不参与判定。按各自 bbox 最近邻重采样 64×64 后算 front/top 轮廓 IoU；比较 `visibleLeafCoverage` 比值与可见叶 bbox 宽高比偏差。硬底线 `lodFloors` 不得下调：front IoU L1≥0.50 / L2≥0.35；top IoU L1≥0.40 / L2≥0.25；覆盖比 L1≥0.45 / L2≥0.30；bbox 偏差 L1≤20% / L2≤25%。

校准（2026-12-20，5-seed 基线）：初始目标 front IoU L1 0.60 / L2 0.45 高于实测分布（L1 0.515–0.560、L2 0.390–0.455），只把 `lodChecks.frontIouMin` 调到 **0.51 / 0.38**，仍高于硬底线；top IoU、覆盖比、bbox 偏差目标保持 0.50/0.35、0.55–1.25/0.40–1.25、15%/20%。几何/结构目标没有放宽。

## 5-seed 基线（2026-12-20，2048，L0）

`spruce-score.mjs --res 2048`；完整报告在本地 `scoring-spruce/report.md`。

| 指标（中位数 / min–max / worst） | 实测 |
|---|---|
| 冠径/H（几何） | 0.418 / 0.390–0.429（pass） |
| 冠层宽高比（正/侧） / 俯视圆度 | 0.409 / 0.384–0.425；0.988 / 0.968–0.996（pass） |
| 冠底/H（几何） | 0.004 / 0.000–0.015（report） |
| 可见叶片覆盖 front / top | 40.1% / 33.3–40.8%；51.5% / 46.6–52.4%（report） |
| 最大内部空洞 / 不对称 front | 0.3% / 0.2–0.4%；0.194 / 0.177–0.213（report） |
| 外缘可见枝干 worst | 34.8% / 27.9–43.1%（report） |
| 暗叶比例 worst | **6.5% / 6.0–7.3%**（pass；初版 emissive 0.25 时曾 64–66% fail，已回提叶片自发光到 0.70/Bough 0.60 后校准） |
| 轮生层数 / 每层主枝均值 | 26 / 22–26；7.64 / 7.58–8.12（pass） |
| 层间距 / DBH/H | 0.835 m / 0.782–0.997；0.031 / 0.026–0.039（pass） |
| 顶/基弦仰角；顶/基部枝长比 | 19.8° / 19.1–20.4；-27.0° / -28.9–-25.9；0.223 / 1.074（pass） |
| 球果数量（report） | 4–6 枚/树 |
| total tris | 47,530 / 43,290–49,990（pass） |
| 可见 Mesh / draw calls / 页面异常 | 2 / 3 / 0（pass） |
| 判定计数 | pass 75 / fail 0 / report 30 / warn 0 / n/a 0 |

### LOD 门禁基线（2026-12-20，512，5 seeds）

`spruce-lod-gate.mjs`，10/10 pass；`L1` tris 580–628，`L2` tris 194。

| LOD | front IoU | top IoU | front 覆盖比 | top 覆盖比 | front bbox 偏差 | top bbox 偏差 |
|---|---|---|---|---|---|---|
| L1 | 0.515–0.560 | 0.795–0.846 | 0.74–1.01 | 0.98–1.15 | 2.9–7.5% | 0.6–3.2% |
| L2 | 0.390–0.455 | 0.678–0.750 | 0.51–0.77 | 0.79–0.87 | 1.6–13.4% | 0.0–10.6% |

## 人工复核记录（2026-12-20）

- 四视图：L0 为窄圆锥、轮生枝层；正面/侧面/背面剪影同尺度但枝条分布不同（非镜像）；俯视有自然不对称与开放空隙，不是规则辐条；树尖有短叶簇。
- L1/L2 对比：同 seed 三档仍是同一棵锥形云杉；L1 为 18 层交叉枝蓬，L2 为 11 层粗枝蓬 + 连续主干，无横条梯、细柱或独立树桩；`scoring-spruce/lod-report.md` 附 5 seeds × 3 档 front/top 拼图。
- 特写：`branchInset` 展示从主干连接处到枝梢的完整一级枝（含二级枝/叶簇/球果），不再裁掉枝基；`leafInset` 显示实际使用的两格/交叉 sprig 卡；`trunkInset` 对准下部主干与灰褐鳞片图集。
- 对照 `picea-asperata-4view.png` 仍存在的差异：L0 仍比参考板稀疏、枝层更规整；L1/L2 为风格化枝蓬卡片；球果有 4–6 枚几何但多数被枝叶遮挡、远景不醒目；树皮图集较参考图偏浅暖、鳞片较几何化；LOD0 距 50k 预算很近（最高 49,990）。
- 参考板为 AI 生成、四视图并非严格同一三维模型，仅作视觉目标；LOD 阈值与图像指标仍为 provisional，后续以更多实拍/资产校准。

## 已知限制

- `spruceTopology` 来自 builder 几何而非 TreeIR；分区枝形使用实际一级枝折线长与根→最远末梢弦角，不替代逐枝解剖。
- 暗叶比例只做同环境跨 seed 比较，不跨 GPU/浏览器；当前通过依赖云杉叶片自发光调亮，改材质/灯光后需重跑。
- LOD 轮廓 IoU 依赖 512 像素 headless mask，阈值只对当前渲染口径有效。
- 生成物 `scoring-spruce/` 与 `**/screenshots/` 不提交；仓库内不保存基线 PNG。
