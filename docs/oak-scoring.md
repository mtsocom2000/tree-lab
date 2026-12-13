# 橡树评分脚本

用固定条件对 `crown_oak`（球冠版）和 `crown_oak_open`（open 骨架版）做多 seed 对比，输出 JSON、mask PNG 和中文 Markdown 报告。

## 用法

```bash
npm run dev          # 终端 A，保持 4100 端口
npm run score:oak    # 终端 B，默认 5 seeds × 2 变体
npm run score:oak -- --seeds 1          # 单 seed smoke
npm run score:oak -- --target-height 18 --res 2048
npm run score:oak:lifecycle             # 页内评分生命周期 smoke
```

输出到 `scoring/`（已 git-ignore）：

```
scoring/
  crown_oak/seed-1/
    page.png
    color/{front,side,top,quarter}.png
    mask/{card,leaf,bark,class}-{front,side,top,quarter}.png
    metrics.json
  crown_oak_open/seed-1/...
  run.json
  report.md
```

`report.md` 是三张逐 seed 表（形态 / 枝叶 / 渲染）+ 汇总 + open 主枝检查 + 四视图。

## 固定条件

- 变体：`crown_oak` / `crown_oak_open`；LOD 0。
- seeds：`1,7,42,20261105,99`（`scoring.config.json` 可改）。
- 测量场景内按 bbox 等比归一到 18 m；结束后恢复。
- 四视图：front / side / top（正交）、45°（透视 FOV 32°）。
- 所有测量 pass 2048×2048；报告预览 512×512。
- 灯光沿用 `index.html` 场景；color pass 复制页面 renderer 的 sRGB/ACES/exposure/阴影设置。
- TreeIR 用页面实际派生种子 `lastBuild.buildSeed` 重建，不用 URL seed。

## 指标口径

### 形态

- `冠径/H（几何）`：`Box3` 水平跨度 / 实际 H。包含叶卡透明角，与现有 `oak-gate` 同口径，用于 PASS/FAIL。
- `冠径/H（可见）`、`冠底/H（可见）`：alpha mask 的可见叶片 bbox；只在正交视图换算成米。v1 只 `report`。
- `冠层宽高比（正/侧）`：可见叶片 bbox 宽/高，目标 1.10–1.60（阔叶宽冠，provisional）。
- `俯视圆度`：top 可见叶片 bbox 宽/深，目标 0.85–1.15（provisional）。
- `叶片高度分层`：五段都 >0、顶段 ≥10%、任一段 ≤50%；按 spec 判定，逐 seed ✓/✗。
- open 主枝：只复用 `scripts/oak-gate.mjs` 实际存在的检查（一级枝 3–4、leader 3–5、trunk 终止 0.30–0.45H、DBH/H、冠径/H、直径比/锥度、最大间距、枝级）。仰角、分层、方位间隔、长度比只报告。
- 分层：`originNodeT < 0.45 / 0.45–0.64 / ≥0.64`；仰角用 `axis.angleDeg`（相对水平线）。

### 枝叶

- `可见叶片覆盖`：alpha mask 像素 / 叶卡包络 bbox 面积。front 和 top 分开。
- `叶卡包络覆盖`：card mask 像素 / card bbox 面积。只做放置密度诊断，不代表可见叶面积。
- `最大内部空洞`：alpha mask 内、与外周不连通的背景最大连通块 / 包络 bbox 面积；四视图取 worst。轮廓边缘的开口空洞由 `可见叶片覆盖` 反映。
- `不对称度`：叶卡包络水平镜像 `1 - IoU`；v1 只报告。用包络而不是 alpha 点彩，避免纹理噪声把对称树算成 0.6+。
- `外缘可见枝干`：`class` 合成 pass（bark 红 / 叶绿 + 深度 + 叶 alphaTest）中，外环红色枝干距绿色叶片超过 0.15 m 世界距离的比例；v1 只报告。它是二维投影可见性，不是三维裸枝长度。
- `暗叶比例`：color pass 内 alpha leaf mask 区域亮度 <25/255 的占比；四视图取 worst。阈值 0.20 provisional。

### 渲染

- `tris`：bark + leaf 三角面数；预算 500,000。
- `可见 Mesh`：`treeGroup` 内可见 Mesh 数（oak 预期 2）。
- `draw calls`：color pass 的 `renderer.info.render.calls`，包含阴影 pass（2 Mesh + 阴影可能为 4）。
- 页面异常：`pageerror` + 非 favicon 404 的 console error。

## 判定

- 汇总判定取 **worst**：任一 seed fail 就 fail，并列出失败/警告 seed；不会用中位数掩盖单 seed 失败。
- `pass/fail` 只用于有把握的项：几何冠径/冠底/整树宽高比、正侧宽高比与俯视圆度（provisional）、暗叶（provisional）、叶片高度分层、tris、页面异常，以及 open 的 gate 检查。
- `report` 用于未校准项：可见冠径/冠底、可见覆盖、叶卡包络、最大空洞、不对称、外缘可见枝干、open 的仰角/分层/方位/长度比。
- verdict 后会标 `(provisional)`；`metrics.json` 顶层有 `provisional: true`，`build` 里有 `urlSeed` 和 `buildSeed`。
- 不输出加权总分。排序用字典序或 Pareto。

## 校准

1. 先跑 `npm run score:oak`，看 `report.md` 的分布，不要拿单 seed 调阈值。
2. 用参考图/实拍给 `visibleLeafCoverage`、`maxInteriorGap`、`topRoundness`、`darkLeaf` 定范围。
3. 改 `scoring.config.json` 的 `thresholds`；`report: true` 改为 `pass: [min,max]`。
4. 在 `docs` 里记录校准日期和样本；在报告里去掉 `provisional`。

## 已知限制

- 页面本身从 unpkg 加载 three；runner/lifecycle 会拦截 `unpkg.com/three@0.187.0/*` 并改由本地 `node_modules/three` 响应，所以评分可以离线跑。前提是 `node_modules/three` 已安装；页面预览仍需要 unpkg。
- headless 使用 swiftshader；mask 稳定，color 暗叶比例只做同环境跨 seed 比较，不跨机器。
- 球冠版没有 TreeIR，主枝项 `N/A`。
- `draw calls` 含阴影 pass，不等同于 Mesh 数。
- 测量缩放只用于评分，不改变资产。
