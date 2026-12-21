# 云杉叶簇下垂与叶片尺寸递减 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让云杉 L0 叶簇受重力下垂并拉开枝层空隙，再让叶片尺寸从枝基/中部向枝梢单调减小，同时保持 LOD 轮廓与既有预算。

**Architecture:** 只改 `lib/tree-archetypes.js` 的云杉路径：`growBranch` / `cardsAlong` 负责 L0 叶卡方向与尺寸，`buildSpruceLod` 负责 LOD1/LOD2 枝蓬末端下压；测试加在 `tests/spruce.test.ts`，直接从叶几何统计卡片方向与尺寸趋势。

**Tech Stack:** 经典全局脚本 + Three.js BufferGeometry，vitest。

**Spec:** `docs/superpowers/specs/2026-12-21-spruce-foliage-droop-and-size-taper-design.md`

## Global Constraints

- 只改 `spruce`，不改其他物种、manifest、评分阈值与 LOD 硬底线。
- 预算不变：LOD0 ≤ 50,000 tris（叶 ≤ 33,500，树皮 ≤ 15,000），L1 ≤ 1,200，L2 ≤ 200。
- 同一 seed 的 L0/L1/L2 继续共享同一布局签名；确定性不变。
- 测试命令用 `node node_modules/vitest/vitest.mjs run ...`。

## Review Focus

- 上层/树尖被一起压垂导致塔尖变钝：顶层叶卡方向测试与四视图检查。
- 尺寸渐减过强导致冠幅/覆盖下降或枝叶稀疏：先做方向，再做尺寸，分别跑评分复核。
- LOD1/LOD2 未同步下压导致 LOD IoU 下降：改完后立即跑 `score:spruce:lod`。

---

### Task 1: 云杉叶簇重力下垂

**Files:**
- Modify: `lib/tree-archetypes.js` (`growBranch` / `cardsAlong` / 二级枝分叉 / `addSpruceSprigCard` 调用参数)
- Modify: `lib/tree-archetypes.js` (`buildSpruceLod` 枝蓬末端)
- Test: `tests/spruce.test.ts`

**Interfaces:**
- Consumes: `cfg.id === 'spruce'`、`ctx.H`、`ctx.crownR`、`level`、`grav`。
- Produces: L0 叶卡在树冠中下部朝枝梢方向下垂（`tip.y < base.y`），树尖仍上举；LOD 枝蓬末端同步下垂。

- [ ] **Step 1: 写失败测试**

`tests/spruce.test.ts` 新增：对 5 个配置 seed 的 L0 叶几何按 4 三角形（12 顶点）还原每张 sprig 卡，取第一张 quad 的底边中点 `base` 与顶边中点 `tip`，按卡片中点高度分带：
- 中下部（0.12H–0.65H）平均 `(tip.y - base.y) / cardLen < -0.12`；
- 树尖（> 0.85H）平均 `(tip.y - base.y) / cardLen > 0.10`。

- [ ] **Step 2: 运行测试确认失败**

Run: `node node_modules/vitest/vitest.mjs run tests/spruce.test.ts`
Expected: 新增测试 FAIL（中下部平均方向不向下）。

- [ ] **Step 3: 实现下垂**

- `growBranch` 中新增云杉按高度插值的下垂权重（下层 ~0.95、0.6H 处 ~0.55、0.85H 以上趋近 0、树尖 0），二级/三级枝权重更高。
- `cardsAlong` 的 `grow` 改为 `radial * lateral + dir * along + DOWN * droop`：下垂强时去掉 `+0.16` 向上偏置、`radial` 以向下半球为主；树尖保留上举/放射。
- 二级枝 `childDir.y` 对云杉额外向下（随重力权重），让侧小枝本身也下垂；`droopSegment` 保留。
- `buildSpruceLod` 枝蓬 `p1` 按高度加入向下的偏移（沿用同一高度权重），L1/L2 同步；树尖 spire 不变。

- [ ] **Step 4: 运行测试并复核渲染/评分**

Run: `node node_modules/vitest/vitest.mjs run tests/spruce.test.ts`
Expected: PASS。再跑 `node scripts/spruce-score.mjs --seeds 1 --res 512` 与 `node scripts/spruce-lod-gate.mjs`，查看 front/quarter 与 LOD 报告。

- [ ] **Step 5: 提交**

```bash
git add lib/tree-archetypes.js tests/spruce.test.ts docs/superpowers/specs/2026-12-21-spruce-foliage-droop-and-size-taper-design.md docs/superpowers/plans/2026-12-21-spruce-foliage-droop-and-size-taper.md
git commit -m "feat(spruce): droop foliage under gravity across crown tiers"
```

---

### Task 2: 叶片尺寸沿枝梢递减

**Files:**
- Modify: `lib/tree-archetypes.js` (`growBranch` / `cardsAlong` / 子枝进度传递 / 末梢扇叶 / 顶梢叶卡)
- Test: `tests/spruce.test.ts`

**Interfaces:**
- Consumes: Task 1 的卡方向与 LOD 代理。
- Produces: L0 叶卡尺寸沿“主干→枝基→枝梢”单调递减；子枝继承母枝锚点进度；末梢叶簇最小。

- [ ] **Step 1: 写失败测试**

`tests/spruce.test.ts` 新增：对 5 个 seed 的 L0 叶卡在中部高度带（0.30H–0.65H）按卡片中心到树干轴的平面半径分组，比较最靠外 25% 与最靠内 25% 卡片的平均卡长；断言外缘平均卡长 ≤ 内缘的 0.80。

- [ ] **Step 2: 运行测试确认失败**

Run: `node node_modules/vitest/vitest.mjs run tests/spruce.test.ts`
Expected: 新增测试 FAIL（当前尺寸不随枝梢明显减小）。

- [ ] **Step 3: 实现尺寸递减**

- `growBranch` 计算自身 `0..1` 的枝内进度（按段权重/总长），结合 `ctx.inheritedT` 得到全局进度 `tGlobal = inheritedT + (1 - inheritedT) * localT`。
- `cardsAlong` 接收段起止全局进度，卡片尺寸乘 `lerp(1.0, 0.42, tGlobal)`（下限保留但不要抹平梯度）。
- `midNodes` 记录锚点全局进度并传给子枝 `inheritedT`；二级枝末端进度为 1，末梢扇叶按最小档（约 0.42 倍）收小；顶梢叶卡按 `frac` 单调减小。

- [ ] **Step 4: 运行测试并复核渲染/评分**

Run: `node node_modules/vitest/vitest.mjs run tests/spruce.test.ts`
Expected: PASS。再跑 `node scripts/spruce-score.mjs --seeds 1 --res 512` 与 `node scripts/spruce-lod-gate.mjs`，确认覆盖、冠幅、LOD 门禁不退化。

- [ ] **Step 5: 提交**

```bash
git add lib/tree-archetypes.js tests/spruce.test.ts
git commit -m "feat(spruce): taper sprig size from branch base to tip"
```
