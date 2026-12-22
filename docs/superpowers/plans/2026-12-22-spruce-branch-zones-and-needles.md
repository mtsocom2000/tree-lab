# 云杉分区枝形与针叶尺度 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让云杉四段枝长/俯仰符合参考（上短上举、中部中长近水平、下部较长略下垂），并把 sprig 贴图中的针叶校准为 1–2 cm 单生刚性近四棱形。

**Architecture:** 改 `buildSpruceLayout` 的俯仰区间与分区长度偏置；新增 `SPRUCE_SPRIG_SCALE` 共享常量，`addSpruceSprigCard` 按卡片尺寸选 2×2 图集格，`makeSpruceSprig` 用 2048² 四格按世界尺度绘制细针并保持 alpha 覆盖。

**Tech Stack:** 经典全局脚本 + Canvas/Three.js，vitest。

**Spec:** `docs/superpowers/specs/2026-12-22-spruce-branch-zones-and-needles-design.md`

## Global Constraints

- 只改 `spruce`；不改其他物种、manifest、评分阈值、LOD 硬底线。
- 预算不变：LOD0 ≤ 50,000（叶 ≤ 33,500，树皮 ≤ 15,000），L1 ≤ 1,200，L2 ≤ 200。
- 同 seed L0/L1/L2 共享布局签名；确定性不变。
- 测试命令：`node node_modules/vitest/vitest.mjs run ...`。

## Review Focus

- 调整俯仰后下部枝变短/冠径缩水，或上部枝被压平：分区测试 + 5-seed 评分。
- 针叶缩小后贴图 alpha 覆盖下降，导致 L0 可见覆盖降、LOD top 覆盖比超过 1.25：评分 + LOD 门禁复核。
- 大卡片档位针叶过细糊成噪点：近景 `leafInset` 选中等卡片并目视检查。

---

### Task 1: 分区枝长与俯仰

**Files:**
- Modify: `lib/tree-archetypes.js` (`buildSpruceLayout`)
- Test: `tests/spruce.test.ts`

**Interfaces:**
- Consumes: `spruceLayout.tiers`、`tierDetails`、`branchLengthByZone`、`branchPitchByZone`。
- Produces: 实测分区枝弦角与枝长满足目标表。

- [ ] Step 1: 写失败测试：新增“四段枝形符合上短上举/中部近水平/下部较长略下垂”，按 5 seeds 断言：
  - top pitch ≥ 8°；upperMid pitch ∈ [-10, 6]；lowerMid pitch ∈ [-14, 4]；
  - base pitch ∈ [-26, -6] 且 ≤ lowerMid - 4°；
  - 长度：base ≥ 1.04 × lowerMid，lowerMid ≥ 1.15 × upperMid，upperMid ≥ 1.5 × top。
- [ ] Step 2: 运行失败。
- [ ] Step 3: 调整 `pitches` 与分区长度偏置 / 冠幅包络，达成目标且保持轮生/层间距/冠比。
- [ ] Step 4: 运行 `tests/spruce.test.ts` 通过；记录实测分区数据。
- [ ] Step 5: 提交。

### Task 2: 针叶 1–2 cm 单生近四棱贴图

**Files:**
- Modify: `lib/tree-textures.js` (`SPRUCE_SPRIG_SCALE`、`makeSpruceSprig`、`drawSpruceShoot` fine 模式)
- Modify: `lib/tree-archetypes.js` (`addSpruceSprigCard` 按尺寸选格；`branchPart.sampleLeaf` 选中等卡片)
- Test: `tests/spruce.test.ts`

**Interfaces:**
- Produces: `global.DioramaTreeTextures.SPRUCE_SPRIG_SCALE = { cellCardMidM: [0.24,0.48,0.96,1.92], needleNominalCm: 1.5 }`。
- Consumes: `addSpruceSprigCard` 按 `size` 落档选 cell 0..3。

- [ ] Step 1: 写失败测试：读 `SPRUCE_SPRIG_SCALE`，校验档位边界对应 1–2 cm；遍历 L0 叶卡首顶点 UV 还原 cell，断言卡长落在对应档位 `[mid*2/3, mid*4/3]`，且 5 seeds 合计用齐 4 格。
- [ ] Step 2: 运行失败。
- [ ] Step 3: 实现图集分档、2048² 细针绘制、按尺寸选格与 example card 选择。
- [ ] Step 4: 跑 `tests/spruce.test.ts`、全量 vitest、`spruce-score` 与 `spruce-lod-gate`，目视 `leafInset`/四视图。
- [ ] Step 5: 提交并更新 `docs/spruce-scoring.md` 基线。
