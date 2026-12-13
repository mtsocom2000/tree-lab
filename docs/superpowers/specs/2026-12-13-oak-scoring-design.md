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
| 视口 | 页面截图 1600×1000；所有测量 pass 统一 2048×2048（color/mask/class 同分辨率，暗叶才能逐像素对齐） |
| 色调 | 测量彩色 pass：sRGB + ACES，exposure 1.25 + PCFSoft 阴影；mask pass 不受色调影响 |

测量缩放只作用于评分场景，结束后恢复。彩色人工复核图同时保留页面原始取景截图，避免把测量缩放误当产品效果。

## 4. 数据来源

1. **几何/TreeIR（精确）**：`treeGroup` 的 bark/leaf BufferGeometry；open 变体的 `TreeIR` 由 Node 侧用同一 `height/seed/form` 重建。
2. **投影 mask（图像）**：页内离屏 renderer 渲染五个 pass：
   - `card`：叶片卡整卡轮廓，白、无贴图、无光照；**只代表“叶卡包络”，不代表可见叶片**。用于包络覆盖/放置密度诊断。
   - `leaf`：叶片真实 alpha 轮廓，白 + 原贴图 + alphaTest；**用于可见叶片覆盖、冠层空隙、暗叶对齐**。mask pass 克隆贴图并关闭 mipmap（`generateMipmaps=false`, `minFilter=LinearFilter`），避免 alpha 被 mip 平均后侵蚀；默认 2048 分辨率。
   - `bark`：枝干轮廓，白、无光照。
   - `class`：同一帧里 bark 染红、叶染绿，保留深度测试；用于“可见枝干/可见叶片”分类。**叶片的覆写材质必须保留原 `map`、`alphaTest`、`DoubleSide` 和 depth test/write**（从 live `leaf.material` 读取，不硬编码 0.38/0.28），否则每张叶卡会变成实心矩形，枝/叶分类和裸枝比例都会失真。这解决分离 mask 没有深度对应的问题，不是绿色像素猜测。
   - `color`：原材质 + 场景灯光 + 阴影；用于暗叶比例和人工复核。
3. **渲染统计**：`treeGroup` 三角面数、可见 mesh 数、预算占比、页面异常。

不靠“绿色像素”判断材质；叶/枝分类来自材质覆写的 `class` pass。`card` 与 `leaf` 必须分名、分指标，不能混用。

## 5. 指标定义

### 5.1 形态（M）

| 指标 | 来源 | 定义 | 初值 |
|---|---|---|---|
| H | bbox | 缩放后 18.0；同时记录缩放前几何 bbox H | 记录 |
| 冠径/H（几何） | 几何 bbox | 叶/枝水平最大跨度 / 实际 H；**包含透明卡片角**，与现有 gate 同口径 | 0.90–1.10 |
| 冠径/H（可见） | alpha mask | front/side/top 正交视图的可见叶片 bbox 宽 / 实际 H；用 `worldPerPixel` 换算成米 | **v1 只报告，不判定** |
| 冠底/H（几何） | 叶几何 | 最低叶片顶点 y / 实际 H | 0.30–0.40 |
| 冠底/H（可见） | alpha mask | 最低可见叶片像素 y / 实际 H | **v1 只报告** |
| 冠层宽高比（正/侧） | alpha mask | front/side 可见叶片 bbox 宽 / 高 | 1.10–1.60（阔叶宽冠，provisional） |
| 俯视圆度 | alpha mask | top 可见叶片 bbox 宽 / 深 | 0.85–1.15（近圆，provisional） |
| 整树宽高比 | 几何 bbox | 整树 bbox 宽 / 实际 H | 0.90–1.10（与几何冠径/H 同口径，保留对照） |
| 一级主枝数 | TreeIR | order=1 轴数 | **3–4（open，gate 有此项，判定）** |
| trunk 终止高度 | TreeIR | trunk 末节点 t | **0.30–0.45H（gate 有此项，判定）** |
| 起枝高度分层 | TreeIR | 按 `originNodeT` 分 `<0.45 / 0.45–0.64 / ≥0.64` 三层，报每层根数 | **v1 只报告**（gate 没有“层数”检查，不硬判） |
| 主枝方位间隔 | TreeIR | 相邻方位角差 | **v1 只报告** |
| 主枝仰角（分层） | TreeIR | `axis.angleDeg` 已是相对水平线（`atan2(dir.y, hypot(dir.x,dir.z))`）；按上面三层分别报 min/mean/max | **v1 只报告**；contract 目标低 5–30°、中 25–50°、高 40–60°，但 gate 无角度检查，且生成器低位实际 12–34°，不能拿来硬判 |
| 主枝长度 max/min | TreeIR | 一级枝长度比 | **v1 只报告**（gate 无此项） |
| 枝级计数 | TreeIR | order 0–4 的轴数 | 0–4 级均 >0（gate 有此项，判定） |

球冠版没有 TreeIR，主枝分布相关项记 `N/A`；其形态只报 H/冠径/冠底/轮廓/投影指标。

**几何 vs 可见**：`Box3.setFromObject(treeGroup)` 会把叶卡四角算进 bbox，透明区域也占宽度；所以几何冠径/冠底保留为“与现有 gate 可比”的口径，另用 alpha mask 报“可见冠径/冠底”。两者都写进 JSON，不互相替代。可见冠径在 v1 只报告不判定，等参考样本校准后再决定是否当门禁。

**口径来源**：open 的形态判定只复用 `scripts/oak-gate.mjs` 里**实际存在**的检查：一级主枝 3–4、leader 3–5、trunk 终止 0.30–0.45H、DBH/H、冠径/H、主枝直径比/锥度、最大间距、枝级计数。`oak-gate.mjs` 没有角度、层数、长度比、方位间隔检查；这些项按上面的定义计算，v1 只报告，不冒充 gate。设计早先的“4–7 根、15–50° 单带”作废。

### 5.2 枝叶（F）

| 指标 | 来源 | 定义 | 初值 |
|---|---|---|---|
| 叶片高度分层 | 叶几何 | 每三角形质心 y，按冠底→冠顶五等分，按面积占比 | 五段都 >0；顶段 ≥10%；任一段 ≤50% |
| 可见叶片覆盖（正/俯） | leaf alpha mask | alpha 像素 / **该视图 card 包络 bbox 面积**，front/top | provisional，首轮校准后定 |
| 叶卡包络覆盖（正/俯） | card mask | card 像素 / card bbox 面积 | **只报告**；它是放置密度，不是可见叶面积 |
| 最大内部空洞 | leaf alpha mask | 从 card bbox 边界 flood fill 后，未连通的背景最大连通块 / card bbox 面积；**四视图都算，判定取 worst** | provisional，首轮校准后定 |
| 左右不对称度 | card mask（包络） | 水平镜像后 `1 - IoU`；**v1 只报告**。用包络而非 alpha 点彩：alpha 的镜像 IoU 主要反映纹理噪声，对称树也会到 0.6+ | 无判定；校准后再定 |
| 外缘可见枝干占比 | class pass | `class` 合成图中，以 bbox 中心为圆心、`R=max(宽,深)/2`；`r>0.75R` 的红色枝干像素中，距绿色叶片像素超过 **0.15 m 世界距离**（按该视图 `worldPerPixel` 换算）的比例；**四视图都算，判定取 worst** | **v1 只报告**；阈值校准后再定 |
| 暗叶比例 | color + leaf mask | color pass 内 alpha leaf mask 区域亮度 <25/255 的像素占比；**四视图都算，判定取 worst** | ≤0.20（provisional；首轮 0.05 会误杀球冠版 0.09，已按首轮分布上调） |

叶片高度分层用 3D 几何，不用某一视图猜。`card` 做包络/放置诊断，也做不对称度；**可见覆盖、空洞读 alpha mask**；枝干可见性读 `class` pass，因为分离 mask 没有深度对应，前后叶片会互相误判。叶片高度分层按 spec 的五段规则判定（都 >0、顶段 ≥10%、任一段 ≤50%）。

`外缘可见枝干占比` 是**二维投影可见性**，不是三维裸枝长度。它用世界尺度的 0.15 m 邻近半径，按该视图 `worldPerPixel` 换算成像素，所以分辨率变化不改变含义；但 45° 透视视图的 `worldPerPixel` 随深度变化，只按树心距离换算，报告时标明。

**逐视图聚合规则**：`最大内部空洞`、`外缘可见枝干占比`、`暗叶比例` 在 `metrics.json` 里存 `{front, side, top, quarter, worst}`；`左右不对称度` 存 `{front, side, top, quarter}`，v1 不判定。这样不会用一个视图的结果掩盖另一个视图的失败。

### 5.3 渲染（R）

| 指标 | 来源 | 初值 |
|---|---|---|
| 页面异常 | pageerror / console.error | 0（favicon 404 除外） |
| bark/leaf/total tris | 几何 | 记录；total ≤ 500,000 |
| 可见 Mesh 数 | `treeGroup` | 记录；oak 预期 2；**字段名不是 draw calls** |
| draw calls | 离屏 renderer 的 `renderer.info.render.calls` | 记录每个测量 pass 的实际值；oak 预期 2 |
| 预算占比 | total / budgetMax | ≤1.0 |
| 暗叶比例 | 见 5.2 | ≤0.20（provisional） |

**暗叶比例的测量基准**：color pass 必须和 `index.html` 的 `quadRenderer` 同口径——`outputColorSpace = SRGBColorSpace`、`ACESFilmicToneMapping`、`exposure 1.25`、阴影开启（`shadowMap.enabled = true`，`PCFSoftShadowMap`，灯光的 2048 shadow map 保持原样）。读回的是 tone mapping 之后的 8-bit sRGB 像素，再按 `<25/255` 统计。不匹配这些设置，亮度和暗叶比例会整体漂移。

**同分辨率对齐**：暗叶比例要求 color 和 leaf alpha mask 使用**同一相机、同一 2048×2048 分辨率**渲染，不用缩放 mask。这样掩码和颜色逐像素对齐，边缘不会因为重采样多算/少算。所有测量 pass 统一 2048；报告可以另存 1024 缩略图，但缩略图不参与计算。

**场景/灯光访问**：评分模块用 `__treeLab.scene` 取现有场景及其灯光，用 `__treeLab.quadRenderer` **只读取** `outputColorSpace/toneMapping/toneMappingExposure/shadowMap` 设置；自己新建离屏 renderer，不复用页面 renderer（避免破坏实时四视图的 scissor/viewport）。这就是 §8.2 需要暴露 `scene` 和 `quadRenderer` 的原因。

**Mesh 与 draw calls 分开**：`可见 Mesh 数` 只说明场景里有几个 Mesh；`draw calls` 取离屏 renderer 的 `renderer.info.render.calls`，在只显示树的 pass 里读。两者都记，不互相代替。若以后加实例化，draw calls 会比 Mesh 数更有意义。

## 6. 判定与报告

- 每个指标输出 `report | pass | warn | fail | n/a`，阈值来自 `scoring.config.json`。
- `report` 表示“只记录、不判定”：可见冠径/冠底、叶卡包络覆盖、左右不对称度、外缘可见枝干占比，以及 open 的起枝分层/主枝仰角/方位间隔/长度比在 v1 都是 `report`。没有校准或 gate 没有对应检查时，不用 PASS/FAIL 假装客观。
- `warn` 是**可选**的：config 的每个指标写 `{pass:[min,max], warn?:[min,max]}`；没有 `warn` 就只出 `pass/fail/n/a`，不临时发明 ±10% 容差。
- 类别只汇总“报告/通过/警告/失败/不适用”计数，不合成加权分。
- 需要排序时用字典序：先“渲染阻断项”，再“形态”，再“枝叶”；或输出 Pareto 前沿。
- 多 seed：逐 seed 一行 + 中位数/min/max；不挑最好看的 seed。
- **汇总判定取 worst**：任一 seed fail 就 fail，并列出失败/警告 seed；不让中位数掩盖单 seed 失败。
- `叶片高度分层` 按五段规则（都 >0、顶段 ≥10%、任一段 ≤50%）判定，逐 seed ✓/✗。
- 阈值标 `provisional`，直到用参考图/实拍校准；报告中每个 provisional 判定后标 `(provisional)`，`metrics.json` 顶层写 `provisional: true`。open 的形态阈值不是 provisional，直接复用现有 gate/contract。

## 7. 输出

```
scoring/
  crown_oak/seed-1/
    color/front.png side.png top.png quarter.png
    mask/card-front.png leaf-front.png bark-front.png class-front.png ...（四视图）
    metrics.json
  crown_oak_open/seed-1/...
report.md
```

`metrics.json` 顶层：

```json
{
  "variant": "crown_oak",
  "seed": 1,
  "fixed": { "lod": 0, "targetHeight": 18, "measureRes": 2048 },
  "build": { "urlSeed": 1, "buildSeed": 1234567890, "form": "open", "nominalHeight": 21.7 },
  "morphology": {},
  "foliage": {
    "visibleLeafCoverage": { "front": 0.41, "top": 0.33 },
    "cardEnvelopeCoverage": { "front": 0.58, "top": 0.64 },
    "maxInteriorGap": { "front": 0.04, "side": 0.05, "top": 0.12, "quarter": 0.06, "worst": 0.12 },
    "asymmetry": { "front": 0.18, "side": 0.22, "top": 0.31, "quarter": 0.20 },
    "visibleBarkOuter": { "front": 0.11, "side": 0.14, "top": 0.09, "quarter": 0.12, "worst": 0.14 },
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

`index.html` 四处小改：

1. `window.__treeLab` 增加 `THREE`、`scene`、`quadRenderer`（评分模块只读渲染设置，不直接使用页面 renderer）。
2. `load()` 里把已经算好的构建种子存下来：`const buildSeed = hash32(...)` 只算一次，传给 `Arche.build`，并写到 `out.buildSeed`；同时写 `out.oakForm = oakForm`。
3. `load()` 末尾记录 `window.__treeLab.lastBuild = out`（供读取 nominal H、stats、三角面、buildSeed、form）。

不改生成器、材质、相机、LOD。**TreeIR 重建必须用 `lastBuild.buildSeed`（派生种子），不是 URL 里的 `seed`**；高度用 `lastBuild.height`（seed 决定的 nominal H，18–25 m），不是测量用的 18 m。否则 runner 量到的是一棵不同的树。IR 在 Node 侧重建，不把整棵 IR 塞进 `oakTopology`。

### 8.3 页内评分流程

1. 等待 `window.__ready && window.__treeLab.lastBuild`。
2. 取 `treeGroup`，按 bbox 等比缩放到 18 m（记原始 H，结束后恢复）。
3. 设黑底、隐藏地面/网格/人形/标尺，只留树。
4. 建 2048×2048 离屏 renderer；建四视图相机。
5. 每个视图渲染：color（原材质 + `__treeLab.scene` 灯光 + 阴影，设置复制自 `quadRenderer`）、card（白、无贴图）、leaf-alpha（白 + 克隆贴图 + alphaTest，关闭 mipmap）、bark（白、双面）、class（bark 红 / 叶绿；叶保留原 map + alphaTest + DoubleSide + depth write，bark 双面）。
6. 读回像素；调用纯函数算逐视图指标和 `worst`；取几何 bbox、可见 alpha bbox、tris、mesh 数。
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
- 手动 smoke：`npm run score:oak -- --seeds 1` 产出 4 视图 + 5 mask（card/leaf/bark/class/color）+ JSON + report，无页面异常。
- 正式验收：默认 5 seeds × 2 变体跑通；报告中球冠版主枝项为 `N/A`，open 版有主枝数据；可见覆盖/不对称/可见枝干为 `report`，不出现加权总分。

## 10. 风险与未决

1. **图像类阈值未校准**：冠层宽高比、覆盖率、空洞、暗叶的初值来自参考图，不是统计标定；正式当门禁前需要 10+ 参考样本校准。open 的形态阈值不在此列，直接复用现有 gate/contract。
2. **alpha mask 会侵蚀**：alphaTest + mipmap 会把小叶片平均掉。alpha mask 默认 2048，且克隆贴图关闭 mipmap；仍不稳定时以 `card` 做包络诊断、alpha 做可见覆盖，二者分开报，不互相替代。
3. **透明卡片角会虚增几何冠幅**：几何 bbox 含叶卡四角；可见冠幅必须从 alpha mask 量。几何口径保留给现有 gate 对照，可见口径 v1 只报告。
4. **俯视不能用正/侧视的宽高比**：俯视是平面圆度，另设 0.85–1.15；正/侧视宽冠用 1.10–1.60。
5. **分离 mask 没有深度**：外缘裸枝必须用 `class` 合成 pass；它仍是二维投影可见性，不是三维裸枝长度。
6. **球冠版无 TreeIR**：主枝分布无法与 open 同口径比较，报告明确 `N/A`。
7. **headless 渲染差异**：mask 是几何/无光照，稳定；color 暗叶比例受 GPU/浏览器影响，即使固定 sRGB/ACES/阴影也仍有 swiftshader 偏差。报告必须记录环境，且暗叶比例只做“同环境跨 seed 比较”，不跨机器比较。
8. **unpkg 依赖**：页面从 unpkg 加载 three；runner/lifecycle 拦截 `unpkg.com/three@0.187.0/*` 并用本地 `node_modules/three` 响应，评分可离线（前提是 `node_modules/three` 已安装）；页面预览本身仍需要 unpkg。
9. **测量缩放**：只用于评分，不改变资产；彩色产品图仍以页面原始取景为准。
10. **class pass 的叶片必须保留 alpha**：覆写材质只用颜色会把整张叶卡染绿；实现时必须从 live `leaf.material` 取 `map/alphaTest/side`，否则枝/叶分类失真。
11. **暗叶必须同分辨率对齐**：color 和 alpha mask 都 2048，同相机；不缩放 mask。缩略图只给人看，不参与暗叶计算。
12. **角度/层数/长度比不是 gate 检查**：`oak-gate.mjs` 没有这些项，v1 只报告；不能因为生成器的低位角度 12–34° 超出 contract 的 5–30° 就把一棵合规树判失败。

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
3. **无视图归属的指标**：空洞、外缘可见枝干、暗叶四视图全算，判定取 `worst`；不对称度 v1 只报告。JSON 存逐视图对象。
4. **冠层宽高比**：正/侧视用可见叶片 bbox 宽高比（宽冠，1.10–1.60，provisional），俯视另设圆度（0.85–1.15），并保留整树 bbox 宽/实际 H（0.90–1.10，与冠径/H 同口径）。不再用一个 0.85–1.15 卡所有视图。
5. **暗叶基准**：color pass 与页面 `quadRenderer` 同口径（sRGB + ACES + exposure 1.25 + PCFSoft 阴影 + 2048 shadow map），读回 tone mapping 后的 8-bit；只做同环境跨 seed 比较。
6. **阈值冲突**：open 形态直接复用 `scripts/oak-gate.mjs` / `docs/oak-morphology-contract.md`：3–4 根一级主枝、分层仰角（低位 5–30°、中位 25–50°、高位 40–60°）、trunk 终止 0.30–0.45H。设计早期的 4–7 根、15–50° 单带作废；contract 未定义的项 report-only。

### 13.1 第二轮审查处理（透明卡片 / 尺度 / 深度）

1. **透明卡片不算可见叶**：`card` 改名“叶卡包络”，只做放置密度诊断；可见覆盖、空洞、不对称改用 alpha mask（2048 + 关闭 mipmap）。JSON 同时保留 `cardEnvelopeCoverage` 和 `visibleLeafCoverage`。
2. **几何 bbox 含透明角**：几何冠径/冠底保留为现有 gate 口径；另报 alpha mask 的可见冠径/冠底，v1 只报告不判定。
3. **俯视宽高比**：正/侧视宽冠 1.10–1.60；俯视另设圆度 0.85–1.15，二者分开。
4. **裸枝尺度/深度**：4 px 改为 0.15 m 世界距离；外缘裸枝改用 `class` 合成 pass（bark 红 / 叶绿 + 深度），并明确它是二维投影可见性。v1 只报告。
5. **对称度惩罚完全对称**：去掉 0.05 下限，v1 只报告；校准前不设 PASS/FAIL。
6. **场景/灯光访问**：`window.__treeLab` 增加 `scene` 和 `quadRenderer`；评分模块只读 `quadRenderer` 设置，自建离屏 renderer，复用 `scene` 灯光。§8.2 已相应改成四处小改。

### 13.2 第三轮审查处理（class alpha / 分辨率 / 角度 / draw calls）

1. **class pass 保留叶片透明裁切**：叶片覆写材质从 live `leaf.material` 取 `map`、`alphaTest`、`DoubleSide`，并保留 depth test/write；bark 双面。否则每张卡变实心矩形，枝/叶分类和裸枝比例失真。
2. **暗叶同分辨率**：所有测量 pass 统一 2048×2048；color 和 alpha mask 同相机、同分辨率，逐像素对齐，不缩放 mask。1024 只作为报告缩略图，不参与计算。
3. **主枝角度可计算但不硬判**：`axis.angleDeg` 本来就是相对水平线；按 `originNodeT` 分 `<0.45 / 0.45–0.64 / ≥0.64` 三层，报每层 min/mean/max。`oak-gate.mjs` 没有角度/层数/长度比检查，v1 全部 `report`；contract 的 5–30/25–50/40–60° 作为报告目标，不当作 PASS/FAIL。
4. **Mesh 数不是 draw calls**：字段拆成 `visibleMeshCount` 和 `drawCalls`；后者取离屏 renderer 的 `renderer.info.render.calls`，在只显示树的 pass 里读。

### 13.3 最终 review 修正

1. **汇总判定取 worst**：`lib/tree-score-report.js` 的 `summarise` 同时返回 median/min/max、worst、逐 seed verdict、failedSeeds/warnSeeds；报告汇总表用 worst，并列出失败/警告 seed。中位数不再掩盖单 seed 失败（如球冠 seed 99 冠径/H 0.873）。
2. **叶片高度分层进门禁**：`leafBandStatus` 按 spec 的五段规则判定，逐 seed ✓/✗，并计入类别计数。
3. **provisional 标注**：汇总表 verdict 后标 `(provisional)`；`metrics.json` 顶层 `provisional: true`，`build.urlSeed` 保留 URL seed。
4. **生命周期 try/finally**：`lib/tree-score.js` 的所有场景改动（隐藏 sibling、缩放、renderer、材质、pass 循环）都在 try 内；finally null-safe 恢复 scale/可见性/材质/背景/override 并释放资源。`scripts/oak-score-lifecycle.mjs` 覆盖正常调用、二次调用确定性、强制 setup 抛错后的恢复。
5. **离线 runner**：`scripts/local-three.mjs` 拦截 unpkg 的 three 请求，改由本地 `node_modules/three` 响应；页面 import map 不变。
