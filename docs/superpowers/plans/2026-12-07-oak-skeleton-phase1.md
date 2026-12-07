# 橡树骨架 Phase 1 执行计划

> **For agentic workers:** 本计划只做骨架，不做叶卡、不做 LOD。每个 Task 完成后停下做 A/B 目检；骨架验收门通过后，另开叶卡/LOD 计划。
> 设计依据：`docs/oak-skeleton-research.md`。
> 参考图：`reference/Quercus_robur-oak-reference.png`、`reference/Quercus_robur-oak-branch-reference.jpg`。
> 当前基线：`5103bff`，107 例测试通过，`tsc` 通过。

**Goal:** 把 `crown_oak` 的单点分叉、四 leader 骨架，替换为 Rauh 结构 + 节点/芽位驱动的确定性骨架；在骨架验收前不启动叶卡和 LOD。

**Architecture:** 新增 `lib/tree-skeleton.js`（纯 JS，不依赖 three），输出 `TreeIR`（axes / buds / leafAttachPoints）；`lib/tree-crown.js` 的 oak 路径改为消费 `TreeIR`。旧的 `CROWN.build()` 保留为 fallback，用 `?oakskeleton=0` 对比。

**Tech Stack:** JavaScript + three.js；vitest；现有 `scripts/shot.mjs` 截图；不新增依赖。

## Global Constraints

- 只改 `crown_oak`；`crown_camphor`、`crown_birch`、其他树种顶点逐位不变。
- 骨架阶段不生成叶卡、不生成 LOD 代理；`leafAttachPoints` 只记录位置。
- 确定性：同 `(species, variant, seed, lod)` 两次生成一致；禁止 `Math.random()` / `Date.now()`。
- 所有枝必须有 `parentId` + `originNodeT`；禁止无父轴的悬空枝。
- 生成后不再用整体归一化掩盖错误：先按绝对尺寸生成，再做**受限**尺寸校准；校准前后都记录起枝高度。
- 每步独立 commit；每步保留 A/B 截图；不通过骨架门不进下一步。
- 预算：L0 骨架（不含叶）目标 < 30k tri；最终 500k 预算不变。

---

## Task 0: 参考骨架测量与对照底图

**目的:** 先把“参考图哪里是高、哪里是宽、主枝从哪起”量成可复核的数据，不再凭目测改参数。

**Files:**
- Create: `docs/oak-skeleton-measurements.md`
- Create: `docs/superpowers/screenshots/oak-skeleton-reference-comparison.jpg`
- Create: `docs/superpowers/screenshots/oak-reference-local-branch.jpg`
- Read: `reference/Quercus_robur-oak-branch-reference.jpg`

**Steps:**
- [ ] 从参考图裁出正视图、侧视图、局部②枝干骨架；保存到 `docs/superpowers/screenshots/`。
- [ ] 以树高 18–24 m 为统一尺度，量取：
  - 主干分叉/第一根大枝高度（相对 H）；
  - 一级主枝数量、起枝高度分布、方位分布；
  - 主枝与主干的夹角范围；
  - 冠幅/树高、侧视/正视冠幅比；
  - 枝级数量与末级枝密度（目视分级即可）。
- [ ] 对当前 `seed=7, variant=0, skeleton=1` 做同尺度正/侧视截图，叠加参考轮廓，标出差异。
- [ ] 把数据写成表格，明确“参考值 / 当前值 / 目标值 / 口径”。
- [ ] 不修改任何代码。

**Deliverable:** `docs/oak-skeleton-measurements.md`，包含对照图和数值表。

**Gate:** 没有这张量测表，不进入 Task 1。

---

## Task 1: TreeIR 契约与失败测试

**目的:** 先把“枝必须有父轴/起点来自节点”变成类型和测试，再写生成器。

**Files:**
- Create: `lib/tree-skeleton.js`
- Create: `tests/oak-skeleton.test.ts`
- Modify: `tests/tree-crown.test.ts`（只加 import / 调用，不改旧断言）

**Interfaces:**
- Produces: `buildOakSkeleton({ height, variant, seed }) -> TreeIR`
- `TreeIR` 字段见 `docs/oak-skeleton-research.md` §4.3。

**Steps:**
- [ ] 在 `tests/oak-skeleton.test.ts` 写失败测试：
  - 每个 `Axis` 有 `parentId`（主干除外）和 `originNodeT`；
  - `origin` 必须位于父轴对应节点附近（容差 ≤ 0.05 m）；
  - 一级主枝至少分布在 3 个不同高度层；
  - 主枝方位不出现四向 90° 等分（最大/最小间隔差 ≥ 20°）；
  - 同 seed 两次输出 JSON 深度相等；不同 seed 不同；
  - 无叶卡：`leafAttachPoints` 存在，但不含叶几何。
- [ ] 运行测试确认失败：`npx vitest run tests/oak-skeleton.test.ts`。
- [ ] 写最小 `TreeIR` 构造器和空实现，让测试进入“结构存在但枝未生成”的失败态。
- [ ] 运行 `npx tsc --noEmit`。

**Gate:** 测试能明确失败在“起枝高度/父轴/方位”，而不是语法错误。

---

## Task 2: 主干节点与芽位

**目的:** 把“树干”从一条线变成可着生枝条的节点序列。

**Files:**
- Modify: `lib/tree-skeleton.js`
- Test: `tests/oak-skeleton.test.ts`

**Steps:**
- [ ] 生成主干节点序列：`t=0..1`，节点间距按 H 的 annual shoot 分段，末段略短。
- [ ] 每个节点生成芽位：
  - 方位用互生/螺旋分布，参数化 `divergence`；
  - 记录 `nodeT`、`azimuth`、`fate`、`vigor`；
  - 不允许全部芽同方位或固定 90°。
- [ ] 主干半径按高度递减；先给线性/幂函数，Task 3 再接 pipe model。
- [ ] 增加测试：
  - 节点数随 H 变化但落在合理范围；
  - 相邻芽方位差不是 0 或 90°；
  - 同 seed 节点序列稳定。
- [ ] 输出仅主干 `skeleton=1` 截图；此时还没有主枝。

**Expected screenshot:** 一根有节点感、略有弯曲的主干；没有侧枝、没有叶。

---

## Task 3: 一级主枝与芽命运

**目的:** 让主枝从不同高度的节点长出，而不是从 `0.42H` 同点放射。

**Files:**
- Modify: `lib/tree-skeleton.js`
- Modify: `lib/tree-crown.js`（只接 `oakSkeleton` 输出，不碰其他 profile）
- Test: `tests/oak-skeleton.test.ts`、`tests/tree-crown.test.ts`

**Steps:**
- [ ] 从 Task 2 的芽池中选择一级主枝：
  - 目标 4–7 根；
  - 起枝高度至少 3 层，低位主枝保留；
  - 芽命运由高度、受光、顶端控制共同决定，不能只按顺序取前 N 个；
  - 方位来自芽位，不读旧方位表。
- [ ] 主枝初始方向：横向/斜向外展；角度按参考量测表取值，不写死 20–25°。
- [ ] 一级枝长度按 allometric 分布；低位枝不短于高位枝（允许个体差异）。
- [ ] 枝径用 pipe model 初值：`r_parent² ≈ Σ r_child²`。
- [ ] 在 `CROWN.build()` 的 oak 分支接 `buildOakSkeleton`，旧的 `Pf.oak` leader 循环用 `?oakskeleton=0` 保留。
- [ ] 测试：
  - 一级主枝起枝高度分布 ≥3 层；
  - 不存在四根主枝都落在 `0.42H ± 0.02H`；
  - 主枝方位间隔最大/最小差 ≥20°；
  - 旧测试 107 例不回归。
- [ ] 截图：`skeleton=1` 正/侧视，标出每根主枝的 `originNodeT`。

**Expected screenshot:** 正视图能看出低位主枝和不同高度的起枝点；侧视图不再是正视的复制。

**Gate:** 若起枝高度仍集中在一个 fork，停止，不进入 Task 4。

---

## Task 4: 二/三级枝与细枝网络

**目的:** 补足参考图的多级分叉和外围细枝，但仍不生成叶。

**Files:**
- Modify: `lib/tree-skeleton.js`
- Test: `tests/oak-skeleton.test.ts`

**Steps:**
- [ ] 一级枝上按节点继续生成二级枝；二级枝再生成三级/细枝。
- [ ] 每级使用独立的长度/角度/方位分布；不再固定 `0.55L / 0.80L` 的 Y 形。
- [ ] 分叉角从参考量测范围采样，保留不对称。
- [ ] 细枝生成两种方案 A/B：
  - A：纯 L-system 递归细枝；
  - B：在冠包络内用受限 space colonization 生成末级细枝。
  - 只比较骨架，不接叶。
- [ ] 用 pipe model 回算各级半径；检查分叉处半径跳变。
- [ ] 测试：
  - 至少 4 级枝；
  - 末级枝端点数量达到目标区间；
  - 每个末级枝有父轴；
  - 侧视/正视冠幅比在目标范围；
  - L0 骨架 tri < 30k。
- [ ] 截图：正/侧/45° 骨架；局部细枝特写。

**Expected screenshot:** 外围出现可读细枝网络；侧视有前后层次；主枝骨架仍可读，不被细枝淹没。

---

## Task 5: 骨架验收门与 A/B

**目的:** 在接叶之前，用参考图和数值表判定骨架是否合格。

**Files:**
- Create: `docs/superpowers/screenshots/oak-skeleton-v2-front.png`
- Create: `docs/superpowers/screenshots/oak-skeleton-v2-side.png`
- Create: `docs/superpowers/screenshots/oak-skeleton-v2-45.png`
- Create: `docs/superpowers/screenshots/oak-skeleton-v2-compare.jpg`
- Modify: `docs/oak-skeleton-measurements.md`

**Steps:**
- [ ] 以 `seed=7`、`variant=0` 生成 `skeleton=1` 正/侧/45° 截图。
- [ ] 与参考图同尺度并排；标出主枝起点、冠幅、枝下高。
- [ ] 填验收表：
  - 起枝高度层数；
  - 方位间隔；
  - 主枝角度；
  - 侧/正冠幅比；
  - 枝级数；
  - pipe 误差；
  - 骨架 tri。
- [ ] 如果不通过：只改 Task 2/3/4 的参数或规则，不回退到旧 `CROWN.build` 做“补叶掩盖”。
- [ ] 如果通过：才允许开“叶卡/LOD 接入”新计划。

**Gate:** 这是硬门。未通过不得做叶卡、LOD、材质或“中央补叶”。

---

## Task 6: 文档收尾

**Files:**
- Modify: `docs/species-status.md`
- Modify: `docs/crown-acceptance.md`（加指向新骨架文档的说明，不删除旧记录）
- Modify: `docs/oak-skeleton-research.md`（如研究结论有更新）
- Modify: `docs/oak-skeleton-measurements.md`

**Steps:**
- [ ] 把旧文档中“4 根主枝 / 已完成”的表述标注为旧状态，指向新骨架文档。
- [ ] 记录最终参数、测试数、截图路径。
- [ ] 不把未通过的实验写成已完成。

---

## 执行顺序与停止点

```text
Task 0 量测
  ↓
Task 1 TreeIR + 失败测试
  ↓
Task 2 主干节点/芽位
  ↓
Task 3 一级主枝/芽命运      ← 先解决“位置不对”
  ↓
Task 4 多级枝/细枝
  ↓
Task 5 骨架验收门           ← 不过不接叶
  ↓
Task 6 文档收尾
```

本计划明确**不包含**：

- 叶卡生成；
- 叶形/树皮材质；
- L1/L2 代理；
- 中央补叶；
- 其它树种。

这些必须在 Task 5 通过后另开计划。
