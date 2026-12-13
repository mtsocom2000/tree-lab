# 橡树垂直切片落地计划（2026-12-11）

> 状态：工作基线 v0 / 试验期，不是硬冻结
> 对象：`crown_oak` · `open` 宽冠变体（V50 路线 A）
> 目标：先交付一个可验收的橡树垂直切片，而不是继续扩树种或继续为单个 seed 叠规则。
> 说明：数值是工作带，不是试验期的死线；允许按实际观感和场景预算上下浮动。

## 1. 工作范围与基线

### 1.1 资产角色（方向固定）

橡树 `open` 定位为 **Hero / 前景锚点树**：

- 单株或极少量使用，不是 mass planting；
- 允许近景和绕树观察；
- 不要求整片林地都使用同一 L0；
- 近景检查使用 `branchPart`，不是把整树树冠都切成单片叶。

这个定位决定预算：单株可以用比 focal 更高的 L0，但不能用 `500,000 tri` 这种预览上限当交付预算。

### 1.2 几何与形态基线（软约束）

沿用 V50 `open` 契约，不再改骨架拓扑：

| 项目 | 冻结值 |
|---|---|
| 高度 | 18–25 m（seed 1/7/13/99 实测 18.1–21.7 m） |
| 冠径 / 树高 | 0.98（允许 0.95–1.02） |
| 主干终止 | 0.38H |
| 低位一级主枝 | 4 根 |
| 中央结构 | 3 条内拱枝 + 横向交织枝 |
| 骨干枝数量 | 不再为 seed 42 追加业务补丁 |
| 验收 seed | 1 / 7 / 13 / 99；42 只做压力样本 |

### 1.3 LOD 预算（试验期工作带）

| 档位 | 用途 | 三角面上限 | 渲染部件 | draw calls |
|---|---|---:|---|---:|
| L0 | 6–30 m 主树 | **55,000–75,000**（硬上限 90,000） | 树皮 + 叶 | 2 |
| L1 | 30–80 m 中景 | **3,000–6,000** | 树皮 + 叶 | 2 |
| L2 | >80 m 远景 | **240–500** | 交叉叶卡 + 树干 | 2 |
| `branchPart` | <3 m 近景检查 | **20,000–30,000** | 子树树皮 + 单叶 | 2 |

说明：

- L0 以当前 sprig 版本的 **48,296 tri** 为基线，55k 留约 14% 余量；当前整树单叶版本 **75,822 tri** 不进入主 L0。
- `branchPart` 单独计预算，不把近景单叶塞进整树 L0；它的 tri 不算在 L0 的 55k 里，但必须单独压到 20k 以内。
- 当前 `branchPart` 约 `13,518 bark + 3,702 leaf`，仍有余量；优化目标是叶柄 2-tri 化，而不是继续加面。
- 上述是**试验期工作带**，不是全库最终预算，也不是硬门禁；超出时先记录原因，不为了过数字压形态。通过后再制定 anchor/focal/mass 的最终带宽。

### 1.4 视角与切换距离（方向固定，阈值可调）

| 距离 | 叶表示 | 用途 |
|---|---|---|
| `D < 3 m` | `branchPart` 单叶 + 叶柄 | Hero 近景、叶基/叶柄检查 |
| `3 m ≤ D < 30 m` | 整树 L0 `oakSprigTex` 小枝卡 | 主树观察 |
| `30 m ≤ D < 80 m` | L1 sprig 代理 | 中景 |
| `D ≥ 80 m` | L2 三片交叉卡 | 远景 |

明确边界：

- **整树 L0 不使用单片叶**。单片叶只用于 `branchPart` 近景；否则会出现当前 75.8k tri、冠层偏稀、叶柄压过叶片的问题。
- 如果未来需要“整树 3 m 以内也能看单叶”，那是一个独立的 Hero Macro 变体，不在本切片范围。
- 远景/近景切换距离先在预览页和场景 bridge 中共用同一份常量，不允许页面一套、场景一套；阈值可按实际镜头调整。

## 2. 叶片表示契约

### 2.1 远景：sprig 卡

- `oakSprigTex` 一张 quad 代表 8 片小叶的小枝；
- 卡尺寸约 `0.021H`，卡内单叶约 0.12 m；
- 用于 L0 整树、L1 中景；
- 保留现有 alphaTest、sRGB、自发光基线；
- 不在 sprig 卡上做单片叶的叶柄。

### 2.2 近景：单叶 + 叶柄

- 一个叶卡只承载一片叶；
- 叶基必须落在叶柄末端；
- 叶柄起点必须落在实际枝节点表面；
- 叶柄必须与叶片同属一个 `branchPart` 子树；
- 叶柄使用 2–6 tri，不允许再用 3 cm 粗管；
- 近景材质使用 `oakLeafBrightTex` + `mats.oakleaftree`，不把深色 inset 纹理直接给整树。

### 2.3 连接的可检查定义

`branchPart` 输出附件元数据：

```js
{
  axisId,
  leafBase: {x,y,z},
  petioleStart: {x,y,z},
  petioleEnd: {x,y,z},
  leafTri,
  petioleTri
}
```

自动检查：

1. 叶柄数 == 叶片数；
2. `petioleEnd` 与 `leafBase` 距离 ≤ 1e-6；
3. `petioleStart` 到所属枝轴表面距离 ≤ 0.02 m；
4. 叶柄所属 axis 必须在 `branchPart` 的 axis 集合里；
5. 不存在没有叶柄的叶卡；
6. 不存在没有叶卡的孤立叶柄。

## 3. 落地任务

### Task 0：冻结本文件

- 评审并确认角色、55k L0、近景 3 m、主 L0 使用 sprig。
- 不改代码。
- 产出：本文件从“草案”改为“冻结”。

### Task 1：恢复主 L0 的 sprig 表示（已完成原型）

- 主树 L0 回到 `oakSprigTex`；
- 当前单片叶整树路径保留为显式的 `macro` 实验开关，不参与默认资产；
- 保留 `branchPart` 单叶；
- 更新 `leafMaterial` 选择逻辑，避免把 sprig 卡贴上单叶纹理；
- 页面默认入口不显示 75.8k 单叶树冠。

当前实测：主 L0 50,838 tri，`branchPart` 20,476 tri（略高于 20k，待压到 20k 以内）。

验收：

- 默认橡树 L0 总 tri ≤ 55k；
- 四视图与 V50 sprig 基线一致；
- `branchPart` 仍为单叶 + 叶柄；
- 测试和 `tsc` 通过。

### Task 2：branchPart 连接元数据与审计（已完成原型）

- 在 `lib/tree-crown.js` 生成 `branchPart.attachments`；
- 新建 `scripts/audit-branch-connection.mjs`，纯 Node 输出 JSON；
- 新增 `tests/oak-branch-connection.test.ts`，检查上述 6 条；
- 在页面特写图注中显示 `attachment` 数量与失败数（或只在 HUD 显示 PASS）。

当前实测（`node scripts/audit-branch-connection.mjs`）：

- seed 1：1,736 片叶，1,736 个 attachment，PASS
- seed 7：1,544 片叶，1,544 个 attachment，PASS
- seed 13：2,045 片叶，PASS
- seed 99：2,162 片叶，PASS
- `maxBaseGap = 0`，`maxStartGap = 0`

验收：

- seed 1 / 7 / 13 / 99 全部 PASS；
- 失败时给出 axis id 和坐标，不只给一个布尔值；
- 不依赖浏览器或截图。

### Task 3：场景级验收（原型已跑通）

- 扩展 `grove.html`，暴露 `window.__groveStats`：
  - `renderer.info.render.calls`
  - `triangles`
  - `textures`
  - `leafTri / barkTri`
  - `visibleTrees`
  - `lodCounts`
- 新建 `scripts/audit-scene.mjs`，用固定相机和 1 / 8 / 24 株跑：
  - LOD 0/1/2 切换是否命中预期档位；
  - draw calls 是否随实例增长；
  - 场景总 tri 是否在预算内；
  - 页面是否掉帧到不可接受。
- alpha overdraw 先用可复现代理指标：
  - 叶片屏幕覆盖像素 / 视口像素；
  - 叶片 tri / 像素；
  - 记录基线，不把代理指标冒充真实 GPU overdraw。

当前实测（`npm run audit:scene`，1600×1000，seed 7，`crown_oak` + `oakskeleton=1&oakform=open`）：

| 株数 | L0 tri | L1 tri | L2 tri | draw calls |
|---:|---:|---:|---:|---:|
| 1 | 50,290 | 1,628 | 14 | 14 |
| 8 | 364,788 | 13,746 | 112 | 48 |
| 24 | 1,135,886 | 41,046 | 336 | 111 |

结论：24 株 L0 已经超过 1.1M tri，橡树不能按 L0 铺量；必须依赖 L1/L2 或减少实例。FPS 在 headless SwiftShader 下为 0–2，不能当真实 GPU 帧率。

另外，`merge=1` 的静态合批实测：24 株 L0 仍是 1,135,886 tri，但 draw calls 从 **111 → 20**，merge groups = 2（树皮 / 叶片）。
合批限制：静态场景、关闭自动 LOD、失去逐树 culling；如果要保留 LOD/剔除，应按空间分块合并，而不是整片合成一个 mesh。

验收：

- 1 / 8 / 24 株均有记录；
- 任何 LOD 切换不出现空白或树冠断层；
- 记录目标硬件和视口尺寸；
- 把实测值写回本文件。

### Task 4：导出 / 接入验收（adapter/bridge 已接通；branchPart 特写已恢复）

- 用 `tree-adapter` / `tree-scene-bridge` 构建一个最小场景；
- 检查 `parts`、材质槽、实例变换、LOD 选择；
- 确认不需要 tree-lab 预览页的特有全局变量；
- 产出最小接入示例或测试，不只写文档。

当前已通过 `tests/oak-bridge-integration.test.ts`：

- `tree-adapter` 接受 `buildOptions` 并完成归一化；
- `tree-scene-bridge` 接受同一份 `buildOptions`，按 variant/seed/lod 建 InstancedMesh；
- 近相机命中 L0，远相机命中 L1/L2；
- 实例矩阵全部有限；
- 页面 `updateBranchInset()` 对 oak `branchPart` 直接渲染完整语义子树，不走 generic patch；
- `DioramaTreeBranchFocus.extract()` 在 `branchPart` 存在时优先从子树几何裁切；
- `tree-crown` 增加叶片独立 `leafRnd`，改叶序/叶量不再推进枝干随机流。

验收：

- 场景能加载 1 株橡树；
- 材质槽、高度归一、冠幅、LOD 都正确；
- 失败时能定位到 adapter / bridge，而不是页面。

### Task 5：复用同一契约到香樟（L0 叶片原型已起步）

橡树 Task 1–4 已通过；香樟先做 L0 叶片原型：

- 香樟新骨架 `camphorLeaf` 开始沿真实枝轴挂单片叶；
- seed 7：H 16.0 m、冠径 9.9 m、总 tri 27,936（bark 2,214 + leaf 25,722，L0 使用叶团卡）；
- 当前树冠仍偏稀、偏暗；`branchPart` 已接到 `camphor-1-1` 子树（seed 7 约 376 attachments），但近景视觉仍偏碎，需要继续修。
- L1 新骨架代理 1,438 tri（cap 2,600），L2 14 tri；L1/L2 预算链路已接上。

只有 Task 1–4 通过后开始：

- 香樟 A 骨架先过结构门；
- 复用 sprig/far + branchPart/near 的表示契约；
- 不复制橡树的叶序、主枝拓扑、`open` 变形；
- 香樟通过后再扩其他树种。

## 4. 不做什么

- 不再为 seed 42 增加业务规则；
- 不再为了“填满”继续加叶卡或主枝；
- 不在本切片里新增树种；
- 不把整树单叶 75.8k 版本当默认 L0；
- 不用单元测试替代四视图/近景验收；
- 不用 `500,000` 预览上限当资产预算。

## 5. 当前基线

| 项目 | 当前值 |
|---|---:|
| 默认 sprig L0（seed7，Task 1 后） | 50,838 tri（bark 11,398 + leaf 39,440） |
| 整树单叶原型（seed7，不进入默认） | 75,822 tri（bark 59,716 + leaf 16,106） |
| branchPart（seed7，Task 1 后） | bark 15,960 + leaf 4,516 |
| L1（manifest 实测） | 2,712 |
| L2 | 14 |
| 测试 | 17 文件 / 131 例 |
| 当前分支 | `feat/oak-l0-single-leaf` |

## 6. 风险

1. **主 L0 回到 sprig 后，近景单叶与整树看起来不是同一套叶**
   这是表示分层，不是 bug；必须在图注/文档里明确“近景为 branchPart 单叶”。
2. **55k 对 Hero 是否偏低**
   如果场景只放 1–3 棵，可放宽到 65–75k；先按 55k 做，实测后再调，不先放宽。
3. **场景级 overdraw 无法精确测**
   先记录代理指标，后续有 GPU timer 再替换；不要把代理指标写成真实 GPU 数字。
4. **branchPart 只覆盖橡树**
   这是本切片的有意范围；香樟复用要等契约通过，不能提前并行扩散。

## 7. 初始验收线（不是最终冻结）

当且仅当以下全部成立，橡树垂直切片才算完成：

- 默认橡树 L0 在 55k–75k 工作带内，L1 3k–6k，L2 240–500；
- 近景 `branchPart` 在 20k–30k 工作带内，连接审计 100% PASS；
- 四视图 + 近景均有固定机位截图；
- 1 / 8 / 24 株场景审计有数字；
- adapter/bridge 最小接入通过；
- 文档中的预算、截图、实测数字与代码一致；
- 不再需要为 seed 42 追加规则。
