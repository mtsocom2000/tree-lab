# 橡树评分脚本设计（v1）

- 日期：2026-12-13
- 状态：待批准
- 范围：`crown_oak`（球冠版）与 `crown_oak_open`（open 骨架版）的固定条件对比评分
- 决策：路线 A（Node runner + 页内 mask 模块）；seeds `1,7,42,20261105,99`；报告中文；不输出加权总分

## 1. 目标

用一条命令，对同一 seed 集合下的两个橡树变体重复产出：

1. 形态：树高/冠径、冠层轮廓、主枝分布；
2. 枝叶：叶片在冠层各高度的分布、枝端簇团与裸枝、冠层空隙；
3. 渲染：画面错误、三角面数、绘制调用数、暗叶比例。

三类结果分开记录，分别给 PASS/WARN/FAIL；**不合成一个未经校准的总分**。输出四视图彩色图和叶片/枝干 mask 图，供人工复核。

## 2. 非目标

- 不改树生成算法、材质、相机或 LOD 逻辑。
- 不把 LOD 1/2 纳入评分；v1 只评 LOD 0。
- 不把 headless FPS 当评分项；记录 tris / draw calls。
- 不为球冠版补造 TreeIR；没有的数据标 `N/A`，不用图像猜测冒充。
- 不做自动审美判决；报告只给可复核指标和人工复核区。

## 3. 固定比较条件

| 项目 | 取值 |
|---|---|
| 变体 | `crown_oak` / `crown_oak_open` |
| seeds | `1,7,42,20261105,99` |
| LOD | `0` |
| 测量高度 | 测量场景内把整树按 bbox 等比缩放到 `18.0 m`（仅测量，不改资产） |
| 视图 | front（方位 0°，仰角 0°）、side（90°/0°）、top（0°/89.9°）、45°（45°/28°，透视 FOV 32°） |
| 相机 | front/side/top 正交，45° 透视；四视图都按整树 bbox 居中取景 |
| 灯光 | 沿用 `index.html` 场景灯光，不额外加灯 |
| 视口 | 页面截图 1600×1000；mask/测量分辨率默认 1024×1024 |
| 色调 | 测量彩色 pass：sRGB + ACES，exposure 1.25；mask pass 不受色调影响 |

测量缩放只作用于评分场景，结束后恢复。彩色人工复核图同时保留页面原始取景截图，避免把测量缩放误当产品效果。

## 4. 数据来源

1. **几何/TreeIR（精确）**：`treeGroup` 的 bark/leaf BufferGeometry；open 变体的 `TreeIR` 由 Node 侧用同一 `height/seed/form` 重建。
2. **投影 mask（图像）**：页内离屏 renderer 渲染三/四个 pass：
   - `card`：叶片卡轮廓，白、无贴图、无光照；用于冠层闭合度/覆盖率。
   - `leaf`：叶片真实 alpha 轮廓，白 + 原贴图 + alphaTest；用于叶片轮廓、暗部对齐。
   - `bark`：枝干轮廓，白、无光照。
   - `color`：原材质 + 场景灯光；用于暗叶比例和人工复核。
3. **渲染统计**：`treeGroup` 三角面数、可见 mesh 数、预算占比、页面异常。

不靠“绿色像素”判断材质；叶/枝分类只来自独立 mask。

## 5. 指标定义

### 5.1 形态（M）

| 指标 | 来源 | 定义 | 初值 |
|---|---|---|---|
| H | bbox | 缩放后 18.0；同时记录缩放前实际 bbox H | 记录 |
| 冠径/H | bbox | 叶/枝水平最大跨度 / 实际 H | 0.90–1.10 |
| 冠底/H | 叶几何 | 最低叶片 y / 实际 H | 0.30–0.40 |
| 冠层宽高比（冠层轮廓） | card mask | 叶片/叶卡 bbox 宽 / 高（front/side/top） | 1.10–1.60（阔叶宽冠，provisional） |
| 整树宽高比 | bbox | 整树 bbox 宽 / 实际 H | 0.90–1.10（与冠径/H 同口径，保留对照） |
| 一级主枝数 | TreeIR | order=1 轴数 | **3–4（open，复用 gate）** |
| 起枝高度层数 | TreeIR | order=1 的 `originNodeT` 分层数 | **复用 gate/contract 的 open 窗口；trunk 终止 0.30–0.45H** |
| 主枝方位间隔 | TreeIR | 相邻方位角差 | **报告值；除非 contract 有判定，否则 report-only** |
| 主枝仰角 | TreeIR | 相对水平线，按枝级分层 | **低位约 5–30°、中位 25–50°、高位 40–60°（复用 contract）** |
| 主枝长度 max/min | TreeIR | 一级枝长度比 | **复用 gate/contract；无判定则 report-only** |
| 枝级计数 | TreeIR | order 0–4 的轴数 | 0–4 级均 >0 |

球冠版没有 TreeIR，主枝分布相关项记 `N/A`；其形态只报 H/冠径/冠底/轮廓/投影指标。

**口径来源**：open 的形态判定直接复用 `scripts/oak-gate.mjs` 与 `docs/oak-morphology-contract.md` 的 open 阈值，不在评分脚本里另造一套。设计早期写的“4–7 根、15–50° 单带”作废；按 contract 的 3–4 根和分层仰角执行。

### 5.2 枝叶（F）

| 指标 | 来源 | 定义 | 初值 |
|---|---|---|---|
| 叶片高度分层 | 叶几何 | 每三角形质心 y，按冠底→冠顶五等分，按面积占比 | 五段都 >0；顶段 ≥10%；任一段 ≤50% |
| 正视叶片覆盖 | card mask | card 像素 / 叶片 bbox 面积，front | ≥0.50 |
| 俯视叶片覆盖 | card mask | 同上，top | ≥0.55 |
| 最大内部空洞 | card mask | 从 bbox 边界 flood fill 后，未连通的背景最大连通块 / bbox 面积；**四视图都算，判定取 worst** | ≤0.10 |
| 左右不对称度 | card mask | 水平镜像后 `1 - IoU`；**front 判定，side/top 只报告** | 0.05–0.30 |
| 外缘裸枝比例 | bark/leaf mask | 该视图 card bbox 中心为圆心、半径 `R = max(bbox 宽, 高)/2`；`r > 0.75R` 的 bark 像素中，距 leaf 像素 >4 px 的比例；**四视图都算，判定取 worst** | ≤0.25 |
| 暗叶比例 | color + leaf mask | color pass 内 leaf mask 区域亮度 <25/255 的像素占比；**四视图都算，判定取 worst** | ≤0.05 |

叶片高度分层用 3D 几何，不用某一视图猜；mask 只负责投影覆盖、空洞、外缘裸枝。

**逐视图聚合规则**：`最大内部空洞`、`外缘裸枝比例`、`暗叶比例` 在 `metrics.json` 里存 `{front, side, top, quarter, worst}`；`左右不对称度` 存 `{front, side, top, quarter}`，判定只读 `front`。这样不会用一个视图的结果掩盖另一个视图的失败。

### 5.3 渲染（R）

| 指标 | 来源 | 初值 |
|---|---|---|
| 页面异常 | pageerror / console.error | 0（favicon 404 除外） |
| bark/leaf/total tris | 几何 | 记录；total ≤ 500,000 |
| 可见 mesh / draw calls | `treeGroup` | 记录；oak 预期 2 |
| 预算占比 | total / budgetMax | ≤1.0 |
| 暗叶比例 | 见 5.2 | ≤0.05 |

**暗叶比例的测量基准**：color pass 必须和 `index.html` 的 `quadRenderer` 同口径——`outputColorSpace = SRGBColorSpace`、`ACESFilmicToneMapping`、`exposure 1.25`、阴影开启（`shadowMap.enabled = true`，`PCFSoftShadowMap`，灯光的 2048 shadow map 保持原样）。读回的是 tone mapping 之后的 8-bit sRGB 像素，再按 `<25/255` 统计。不匹配这些设置，亮度和暗叶比例会整体漂移。

**draw calls**：v1 用 `treeGroup` 内可见 Mesh 数（oak 预期 2）；不用 `renderer.info`，因为离屏 renderer 还包含被隐藏的地面/人形，且以后实例化会改变语义。若以后加实例化，再补 `renderer.info.render.calls` 并改口径。

## 6. 判定与报告

- 每个指标输出 `pass | warn | fail | n/a`，阈值来自 `scoring.config.json`。
- `warn` 是**可选**的：config 的每个指标写 `{pass:[min,max], warn?:[min,max]}`；没有 `warn` 就只出 `pass/fail/n/a`，不临时发明 ±10% 容差。v1 只给有把握的指标配 `warn`，其余留空，报告里 `warn` 计数可以是 0。
- 类别只汇总“通过/警告/失败/不适用”计数，不合成加权分。
- 需要排序时用字典序：先“渲染阻断项”，再“形态”，再“枝叶”；或输出 Pareto 前沿。
- 多 seed：逐 seed 一行 + 中位数/min/max；不挑最好看的 seed。
- 阈值标 `provisional`，直到用参考图/实拍校准；报告中明确写出。open 的形态阈值不是 provisional，直接复用现有 gate/contract。

## 7. 输出

```
scoring/
  crown_oak/seed-1/
    color/front.png side.png top.png quarter.png
    mask/card-front.png leaf-front.png bark-front.png ...（四视图）
    metrics.json
  crown_oak_open/seed-1/...
report.md
```

`metrics.json` 顶层：

```json
{
  "variant": "crown_oak",
  "seed": 1,
  "fixed": { "lod": 0, "targetHeight": 18, "maskRes": 1024 },
  "build": { "urlSeed": 1, "buildSeed": 1234567890, "form": "open", "nominalHeight": 21.7 },
  "morphology": {},
  "foliage": {
    "maxInteriorGap": { "front": 0.04, "side": 0.05, "top": 0.12, "quarter": 0.06, "worst": 0.12 },
    "asymmetry": { "front": 0.18, "side": 0.22, "top": 0.31, "quarter": 0.20 },
    "exposedBarkOuter": { "front": 0.11, "side": 0.14, "top": 0.09, "quarter": 0.12, "worst": 0.14 },
    "darkLeaf": { "front": 0.03, "side": 0.04, "top": 0.02, "quarter": 0.05, "worst": 0.05 }
  },
  "render": {},
  "verdict": { "morphology": {"pass":0,"warn":0,"fail":0,"na":0}, "foliage": {}, "render": {} },
  "provisional": true
}
```

`report.md` 包含运行元数据、逐 seed 表、聚合表、四视图 contact sheet、类别判定汇总、人工复核区。

## 8. 实现

### 8.1 文件

| 文件 | 作用 |
|---|---|
| `lib/tree-score-metrics.js` | 纯函数：mask 统计、空洞、镜像不对称、高度分层、暗叶比例。ESM，供 vitest 直接导入。 |
| `lib/tree-score.js` | 页内模块：读取 `window.__treeLab`，建离屏 renderer/相机，渲染 mask/color，调用纯函数，暴露 `window.__treeScore(opts)`。 |
| `scripts/oak-score.mjs` | Node runner：`puppeteer-core` 启动系统 Chrome，循环变体 × seed，注入模块，保存 PNG/JSON，写 `report.md`。 |
| `scoring.config.json` | seeds、变体、阈值、分辨率、目标高度。 |
| `tests/tree-score-metrics.test.ts` | 纯函数单测（合成 mask）。 |
| `docs/oak-scoring.md` | 使用说明 + 阈值校准记录。 |

### 8.2 对现有代码的最小改动

`index.html` 三处小改：

1. `window.__treeLab` 增加 `THREE`。
2. `load()` 里把已经算好的构建种子存下来：`const buildSeed = hash32(...)` 只算一次，传给 `Arche.build`，并写到 `out.buildSeed`；同时写 `out.oakForm = oakForm`。
3. `load()` 末尾记录 `window.__treeLab.lastBuild = out`（供读取 nominal H、stats、三角面、buildSeed、form）。

不改生成器、材质、相机、LOD。**TreeIR 重建必须用 `lastBuild.buildSeed`（派生种子），不是 URL 里的 `seed`**；高度用 `lastBuild.height`（seed 决定的 nominal H，18–25 m），不是测量用的 18 m。否则 runner 量到的是一棵不同的树。IR 在 Node 侧重建，不把整棵 IR 塞进 `oakTopology`。

### 8.3 页内评分流程

1. 等待 `window.__ready && window.__treeLab.lastBuild`。
2. 取 `treeGroup`，按 bbox 等比缩放到 18 m（记原始 H，结束后恢复）。
3. 设黑底、隐藏地面/网格/人形/标尺，只留树。
4. 建 1024×1024 离屏 renderer；建四视图相机。
5. 每个视图渲染：color（原材质 + 灯光 + 阴影，sRGB/ACES/exposure 1.25）、card（白、无贴图）、leaf-alpha（白 + 原 alpha 贴图 + alphaTest）、bark（白、双面）。
6. 读回像素；调用纯函数算逐视图指标和 `worst`；取 bbox、tris、mesh 数。
7. 返回 JSON + 四视图 PNG data URL；恢复场景。
8. 页面原始 `#quad` 另存一张，供 UI 上下文复核。

### 8.4 浏览器自动化

- devDependency：`puppeteer-core`（不下载 Chromium）。
- 启动优先级：`PUPPETEER_EXECUTABLE_PATH` → `puppeteer-core` 的 `channel: "chrome"` → 常见 Chrome/Edge 路径。
- headless + `--use-gl=swiftshader --enable-unsafe-swiftshader`，与现有 `shot.mjs` 一致。
- 假定 `npm run dev` 已在 4100 端口运行；runner 启动前探测，未启动则给出明确提示。v1 不自动拉起 dev server。

## 9. 测试与验收

- `tests/tree-score-metrics.test.ts`：合成 mask 覆盖满圆、半圆、环、空洞、暗叶；高度分层和不对称度有确定期望。
- `npm run typecheck`、`npm test` 全绿。
- 手动 smoke：`npm run score:oak -- --seeds 1` 产出 4 视图 + 3 mask + JSON + report，无页面异常。
- 正式验收：默认 5 seeds × 2 变体跑通；报告中球冠版主枝项为 `N/A`，open 版有主枝数据；不出现加权总分。

## 10. 风险与未决

1. **图像类阈值未校准**：冠层宽高比、覆盖率、空洞、暗叶的初值来自参考图，不是统计标定；正式当门禁前需要 10+ 参考样本校准。open 的形态阈值不在此列，直接复用现有 gate/contract。
2. **alpha mask 低分辨率低估**：1024 的 alpha leaf mask 会把亚像素叶片切掉；覆盖类指标以 card mask 为准，alpha mask 只做轮廓/暗叶。可 `--maskRes 2048`。
3. **球冠版无 TreeIR**：主枝分布无法与 open 同口径比较，报告明确 `N/A`。
4. **headless 渲染差异**：mask 是几何/无光照，稳定；color 暗叶比例受 GPU/浏览器影响，即使固定 sRGB/ACES/阴影也仍有 swiftshader 偏差。报告必须记录环境，且暗叶比例只做“同环境跨 seed 比较”，不跨机器比较。
5. **unpkg 依赖**：页面从 unpkg 加载 three；离线时 runner 超时。v1 记录为已知前置条件，不改 import map。
6. **测量缩放**：只用于评分，不改变资产；彩色产品图仍以页面原始取景为准。

## 11. 方案取舍

| 方案 | 取舍 | 结论 |
|---|---|---|
| A. Node runner + 页内 mask 模块 | 复用真实材质/场景/相机；只加 `puppeteer-core`；可单测纯函数 | **采用** |
| B. 纯 Node 几何 + CPU 投影 | 零依赖、快；但测不到真实材质、暗叶和画面异常 | 不满足第 3 类 |
| C. 独立 `score.html` + PNG 解码库 | 隔离好；但复制材质/相机，易漂移，多图像依赖 | 维护成本高 |

## 12. 里程碑

1. M1：纯函数 + 单测；`lib/tree-score.js` 能在页面返回四视图 mask 指标。
2. M2：runner + 配置 + JSON/PNG；单 seed smoke 通过。
3. M3：5 seeds × 2 变体 report；中文报告和人工复核区。
4. M4（后续）：用参考图/实拍校准阈值，去掉 `provisional`。

## 13. Builder check 处理（2026-12-13）

独立 reviewer 提了 6 个问题，全部按“项目现有契约优先”处理，无需用户再拍板：

1. **TreeIR 种子**：页面用的是 `hash32(URL seed:species:variant)` 派生种子。新增 `out.buildSeed` / `out.oakForm`，runner 用它重建 IR；高度用 `lastBuild.height`，不用 18 m 测量高度。不复刻哈希格式。
2. **warn**：v1 的 `warn` 是可选项；config 没写 `warn` 范围就只出 pass/fail/n/a，不发明容差。
3. **无视图归属的指标**：空洞、外缘裸枝、暗叶四视图全算，判定取 `worst`；不对称度 front 判定，其余报告。JSON 存逐视图对象。
4. **冠层宽高比**：拆成两个指标——叶片/叶卡 bbox 宽高比（宽冠，1.10–1.60，provisional）和整树 bbox 宽/实际 H（0.90–1.10，与冠径/H 同口径）。不再用 0.85–1.15 卡叶片 bbox。
5. **暗叶基准**：color pass 与页面 `quadRenderer` 同口径（sRGB + ACES + exposure 1.25 + PCFSoft 阴影 + 2048 shadow map），读回 tone mapping 后的 8-bit；只做同环境跨 seed 比较。
6. **阈值冲突**：open 形态直接复用 `scripts/oak-gate.mjs` / `docs/oak-morphology-contract.md`：3–4 根一级主枝、分层仰角（低位 5–30°、中位 25–50°、高位 40–60°）、trunk 终止 0.30–0.45H。设计早期的 4–7 根、15–50° 单带作废；contract 未定义的项 report-only。
