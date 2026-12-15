# 云杉评分脚本

首版把 `spruce` 接入现有橡树评分框架；测量的是几何/四视图 mask 和渲染统计，暂未从 legacy builder 提取轮生枝层 IR。

## 用法

```bash
npm run dev
PUPPETEER_EXECUTABLE_PATH=/path/to/chrome npm run score:spruce -- --seeds 1
```

默认配置在 `spruce.config.json`；参考参数在 `reference/specs/picea-abies.json`。

输出到 `scoring-spruce/`：

```text
scoring-spruce/
  spruce/seed-1/
    page.png
    color/{front,side,top,quarter}.png
    mask/{card,leaf,bark,class}-{front,side,top,quarter}.png
    metrics.json
  run.json
  report.md
```

## 当前口径

- 目标高度 24 m（参考图常见 20–30 m 的中点），LOD 0；
- 冠径/H、冠底/H、冠层宽高比、俯视圆度；
- 叶片覆盖、叶卡包络、内部空洞、不对称、暗叶；
- tris、可见 Mesh、draw calls、页面异常；
- 预算 50,000 tri（`spruce` manifest 的 `budgetMax`）。

## 首轮 smoke（seed 1，512，含 builder 枝层统计）

```text
H 24.0 m
冠径/H 0.452
冠底/H 0.044       report（参考图未给出冠底下限）
暗叶 10.8%         pass（阈值 20%）
叶片高度分层 18.5 / 30.0 / 27.6 / 17.3 / 6.5   fail（顶段 6.5% < 10%）
轮生层数 30         pass（参考 15–30）
每层主枝均值 7.53   pass（参考 6–12）
层间距均值 0.718 m  pass（参考 0.5–1.5）
DBH/H 0.031        pass（参考 0.01–0.04）
tris 34,140        pass（< 50,000）
```

## 待补

1. 已从 `tree-archetypes` 的云杉 builder 输出轮生层数、每层枝数、层间距和 DBH；
2. 已把 `reference/specs/picea-abies.json` 对应阈值接入 `spruce.config.json`；
3. 增加树干锥度测量；
4. 用 5 seeds × 全量分辨率跑 baseline，再校准 provisional 阈值。
