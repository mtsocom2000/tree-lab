# 2026-12-06 橡树冠幅展开与叶卡抖动修正

## 意图
上一版解决了毛刺和亮度，但主枝方位重叠成左右两团、有效冠幅远小于几何包围盒、冠底被硬裁成平刀口、叶卡朝向过于一致形成平行刷痕。

## 目标
1. 4 根一级枝按四象限近似均匀放射（间隔 90° ±15°），仰角 25–40°，长度/高度差异 ≤15%；横向包络放大约 1.6×，使有效冠径/树高回到 0.95–1.05。
2. 中央拱枝强化，把左右两大团缝合成完整穹顶。
3. 删除 `base.y >= forkY + 0.14H` 硬截断，改为每簇独立 ±0.6 m 随机高度偏移，冠底呈波浪。
4. 每张叶卡在 pitch/yaw/roll 叠加 ±28° 随机抖动，打破平行刷痕。

## 非目标
- 不重做材质与贴图，不增加面数（维持约 24k 卡 / 50k tris）。
- 不改 L1/L2 与其它树种。

## 做法
- `lib/tree-crown.js` 橡树 L0 主枝：`ang = leanDir + i*PI/2 + jitter(±15°)`；`topY` 取统一基准 ±2%H；`elev=25–40°`，`reach=(topY-startY)/tan(elev)`；记录 `leaderAzimuths` / `leaderReaches` 诊断。
- 中央拱枝从左右两侧主枝中段指向 (0, 0.86–0.92H, 0)，保留 3 根并增加挂叶节点。
- 叶簇高度：去掉 clamp，改为 `tip.y + u*Rcluster*0.55*rad + (rnd()-0.5)*1.2`，诊断 `leafClampEnabled=false`。
- 叶卡朝向：在名义 `dir/side` 上叠加 ±28° pitch/yaw/roll 随机旋转，再正交化；诊断 `leafJitterDeg`。
- 测试：四象限方位、长度差异、冠比、无硬裁、抖动幅度、原有朝向/亮度断言。

## 验证
- `node node_modules/vitest/vitest.mjs run`（105/105）、`tsc --noEmit` 全绿。
- 浏览器实测（seed 7）：H 19.9 m / 冠径 19.9 m；绿色像素 16.31% → **21.28%**，亮绿 3.03% → **3.29%**；总 tris 50,544。截图 `docs/superpowers/screenshots/oak-final.png`：冠幅横展、底缘波浪、无平行刷痕。
