# Oak Leaf Size Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让橡树 L0 的成品单叶尺寸回到建模输入（0.006H 长、约 0.48 倍宽），不被球冠引擎的事后归一压小。

**Architecture:** 不改枝条生成与冠层归一：归一照旧保证冠比/冠底；只在归一段末尾，对 `Pf.oak && !L1` 的每个叶 quad，以叶基为支点把局部偏移按 `1/s` 和 `1/(kyTop*ky)` 还原，并重算该面法线。

**Tech Stack:** JavaScript + three.js；vitest 测试。

**Spec:** `docs/superpowers/specs/2026-12-06-oak-leaf-size-design.md`

## Global Constraints

- 不修改卡数（约 32,000 张单叶卡）、枝条几何、材质映射、LOD 预算、树高/冠径参数。
- 仅影响 `crown_oak` 的 L0；其它物种和 L1/L2 顶点逐位不变。
- 顶点数、UV、顶点色不变。

## Review Focus

- 不同 seed 下 `s` 变化很大（0.53–0.76）：补偿必须用实际 `s`，不能写死常数 → 任务 1 的多 seed 测试。
- 补偿后叶片外缘可能超出目标冠半径 → 任务 1 同时断言冠比仍在 0.75–0.90。
- 纵向归一系数 `kyTop*ky ≈ 1.05` 不能漏：只补 X/Z 会让叶片比例失真 → 任务 1 断言长宽比。
- quad 的顶点顺序是 `[a,b,c,a,c,d]`，叶基是 `v0`/`v1` 中点 → 任务 1 的长度测量按 `v0→v5`，宽度按 `v0→v1`。
- 法线在逆缩放后需重算，否则光照方向错误 → 任务 1 断言法线近似垂直于还原后的叶片平面。

---

### Task 1: 归一化后还原橡树 L0 叶片局部尺寸

**Files:**
- Modify: `lib/tree-crown.js`（`build()` 末尾归一段，约 750–800 行）
- Test: `tests/tree-crown.test.ts`

**Interfaces:**
- Consumes: `build()` 内部已有 `leafB.pos` / `leafB.nrm`、`s`、`kyTop`、`ky`、`Pf.oak`、`L1`。
- Produces: `out.leaf` 中橡树 L0 叶片 quad 的成品尺寸；其它输出签名不变。

- [ ] **Step 1: 写失败测试**

在 `tests/tree-crown.test.ts` 增加 `describe('橡树 L0 单叶成品尺寸')`，对 seed `[1, 7, 111]` 调用 `A.build('crown_oak', 0, seed, 0)`，按每 18 个 float 一个 quad（`v0=i`、`v1=i+3`、`v5=i+15`）计算：
  - `len = |v5 - v0|`，`wid = |v1 - v0|`，对全部 quad 求平均；
  - `expect(avgLen / out.height).toBeGreaterThanOrEqual(0.006 * 0.90)`，`toBeLessThanOrEqual(0.006 * 1.10)`；
  - `expect(avgWid / avgLen).toBeGreaterThanOrEqual(0.43)`，`toBeLessThanOrEqual(0.53)`；
  - 用现有 `stats()` 断言 `2 * leafMaxR / maxY` 仍在 `[0.75, 0.90]`；
  - 对每个 quad，取第一条边 `v1-v0` 与 `v5-v0` 的叉积归一化后，和该 quad 六顶点共用法线点积绝对值应 `>= 0.99`。

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run tests/tree-crown.test.ts -t '橡树 L0 单叶成品尺寸'`
Expected: FAIL，当前 `avgLen / H ≈ 0.0048`，低于 0.0054 下限。

- [ ] **Step 3: 实现补偿**

在 `lib/tree-crown.js` 归一段中，沿用现有 `s`、`kyTop`、`ky`、`lp`、`ln`，在法线缩放循环之后：若 `Pf.oak && !L1`，按步长 18 遍历 `lp`：
  - 以 `base = (v0 + v1) / 2` 为支点；
  - 每个顶点 `p` 改为 `base + ((p - base).x / s, (p - base).y / (kyTop * ky), (p - base).z / s)`；
  - 用还原后的 `v1 - v0` 与 `v5 - v0` 叉积归一化，写入该 quad 六个顶点的 `ln`。

- [ ] **Step 4: 运行测试确认通过且无回归**

Run: `npm test`
Expected: 全部 PASS；`crown_oak` L1/L2、香樟、白桦几何不受影响。

- [ ] **Step 5: 删除临时探针并提交**

删除 `scripts/probe-oak.mjs`（调查用临时文件）。提交时只包含 `lib/tree-crown.js`、`tests/tree-crown.test.ts` 与两份 `docs/superpowers/` 文档，不提交无关未跟踪文件。
