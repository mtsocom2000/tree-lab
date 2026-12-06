# 橡树 Scaffold-first Bare-branch Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans. Steps use checkbox (`- [ ]`).

**Goal:** 把橡树 L0 的 scaffold 从“单轮生锥形杆 + 4 根等角长主枝”改成参考图里的“粗壮弯曲主干 + 低位错落粗主枝 + 多级粗二级 + 主干延续封顶”，先交付纯无叶四视图。

**Architecture:** `lib/tree-crown.js` 的橡树 L0：新增 `buildOakScaffold()` 负责主干/根爪/主枝起点/中央延续；`growOak()` 负责从主枝/中央枝递归出 L2–L5。主枝第一段 35–42°/1 m 斜肩，之后 20–35° 近水平；L1 taper 0.90；L2 粗二级 0.35H；L5 4 边、8 tri。

**Spec:** `docs/superpowers/specs/2026-12-06-oak-scaffold-rewrite-design.md`

## Global Constraints

- 只改 `crown_oak` L0；L1/L2、其它树种不变。
- 橡树 L0 最终坐标，不跑叶片归一。
- 纯无叶四视图用 `?skeleton=1`；叶仍保留临时球但不在本轮验收。
- 木质 tri 22k–28k；总预算 500k。
- 确定性、无 NaN。

## Review Focus

- DBH 是**直径**，spec 的 0.025–0.030H 是**半径**；测试字段必须叫 `dbhRadius`。
- 低位主枝不能垂扫地面：第一段 35–42°/1 m 斜肩，之后才压平；冠底 0.22–0.40H。
- 主干不能在 0.36H 截断：延续到 0.62–0.68H 并生 3 条中央枝，否则顶心仍空。
- 千级细梢的面数：L5 4 边、8 tri；L4 的 3–4 根；总数 900–1700。
- 主枝中远端不能细：taper 0.90，tip/base ≥0.50；L2 半径比 0.70。

---

### Task 1: 主干 / 根爪 / 错落主枝 / 粗二级 / 主干延续

**Files:** `lib/tree-crown.js`, `tests/tree-crown.test.ts`

**Interfaces（driving the tests）:**

```ts
oakTop.scaffold = {
  trunk: { baseRadius, dbhRadius, topRadius, topY, rootCount, dbhY },
  limbs: [{ startY, az, baseRadius, tipRadius, length, firstPitch, firstLen, pitch }],
  central: [{ startY, pitch, length, radius }],
  counts: { l1, l2, l3, l4, l5, woodTris },
}
```

- [ ] **Step 1: 写失败测试**

```ts
describe('橡树 scaffold', () => {
  it('主干胸半径/根盘/延续 + 5 条错落粗主枝', () => {
    for (const seed of [1, 7, 42]) {
      const out = A.build('crown_oak', 0, seed, 0);
      const s = (out as any).oakTopology.scaffold;
      const H = out.height;
      expect(s.trunk.dbhRadius / H).toBeGreaterThanOrEqual(0.025);
      expect(s.trunk.dbhRadius / H).toBeLessThanOrEqual(0.030);
      expect(s.trunk.baseRadius / H).toBeGreaterThanOrEqual(0.045);
      expect(s.trunk.baseRadius / H).toBeLessThanOrEqual(0.055);
      expect(s.trunk.topY / H).toBeGreaterThanOrEqual(0.62);
      expect(s.trunk.topY / H).toBeLessThanOrEqual(0.70);
      expect(s.trunk.rootCount).toBeGreaterThanOrEqual(3);
      expect(s.trunk.rootCount).toBeLessThanOrEqual(5);
      expect(s.limbs.length).toBe(5);
      const ys = s.limbs.map((l: any) => l.startY);
      expect((Math.max(...ys) - Math.min(...ys)) / H).toBeGreaterThanOrEqual(0.04);
      expect((Math.max(...ys) - Math.min(...ys)) / H).toBeLessThanOrEqual(0.14);
      for (const l of s.limbs) {
        expect(l.baseRadius / H).toBeGreaterThanOrEqual(0.011);
        expect(l.baseRadius / H).toBeLessThanOrEqual(0.014);
        expect(l.tipRadius / l.baseRadius).toBeGreaterThanOrEqual(0.50);
        expect(l.firstPitch).toBeGreaterThanOrEqual(35);
        expect(l.firstPitch).toBeLessThanOrEqual(42);
        expect(l.firstLen).toBeGreaterThanOrEqual(0.8);
        expect(l.firstLen).toBeLessThanOrEqual(1.2);
        expect(l.pitch).toBeGreaterThanOrEqual(20);
        expect(l.pitch).toBeLessThanOrEqual(35);
        expect(l.startY / H).toBeGreaterThanOrEqual(0.22);
        expect(l.startY / H).toBeLessThanOrEqual(0.36);
      }
      expect(s.central.length).toBeGreaterThanOrEqual(2);
      expect(s.central.length).toBeLessThanOrEqual(3);
      expect(s.central.every((c: any) => c.startY / H >= 0.55)).toBe(true);
      expect(s.counts.l4).toBeGreaterThanOrEqual(300);
      expect(s.counts.l4).toBeLessThanOrEqual(450);
      expect(s.counts.l5).toBeGreaterThanOrEqual(900);
      expect(s.counts.l5).toBeLessThanOrEqual(1700);
      expect(s.counts.woodTris).toBeGreaterThanOrEqual(22000);
      expect(s.counts.woodTris).toBeLessThanOrEqual(28000);
    }
  });
});
```

- [ ] **Step 2: 运行确认失败**（`oakTopology.scaffold` undefined）

- [ ] **Step 3: 主干 + 根爪**

把橡树 L0 主干 `addTube` 改为 11 点序列（spec 的 y/H 与半径序列），x/z 加 `sin(y/H*π*1.7)*0.015H` 的 S 曲 + lean；根爪 4 条从 `(cos a*0.02H, 0.004H, sin a*0.02H)` 到 `(cos a*0.055H, 0.01H, ...)`，半径 `0.014H→0.004H`。记录 `scaffold.trunk`。

- [ ] **Step 4: 主枝 5 条 + 斜肩过渡**

主枝起点取主干在 `[0.22,0.255,0.29,0.325,0.36]H` 的位置；方位 `leanDir + i*2π/5 + 抖动`；第一段 `firstLen = H*(0.045+0.01*rnd)`（0.9–1.1 m @20 m）、`firstPitch=38°±3°`；之后 `bend` 的 L1 目标 pitch 25°；主枝弧长 `0.45–0.55H`；基部半径 `0.0125H`；`addBranch` 的 L1 段 taper 0.90。

- [ ] **Step 5: 粗二级 + 细梢**

L1 forks at 0.25/0.55/0.80；每处 1 根粗 L2（`0.35H`，半径比 0.70）；L2 forks 3 处 → L3 `0.20H`；L3 3–4 处 → L4 `0.11H`；L4 3–4 根 L5（`0.25–0.40 m`）。L5 `addTube` 3 点、4 边（8 tri）。

- [ ] **Step 6: 主干延续 + 3 条中央枝**

主干继续到 `0.68H`；在 `0.55/0.62/0.68H` 各生 1 条中央枝（pitch 55–70°、弧长 0.25–0.30H、半径 0.008–0.010H），走 L2–L5 的同一递归；记录 `scaffold.central`。

- [ ] **Step 7: 诊断与计数**

`oakTop.scaffold` 按接口填 `trunk/limbs/central/counts`；`counts.woodTris = barkB.pos.length/9`。

- [ ] **Step 8: 测试 + 无叶四视图**

`node node_modules/vitest/vitest.mjs run tests/tree-crown.test.ts`；`tsc --noEmit`。
Playwright `?species=crown_oak&seed=1|7|42&skeleton=1&refs=0` 截图到 `docs/superpowers/screenshots/oak-scaffold-{seed}.png`。
目视：主干粗/根盘、5 条错落粗主枝、主枝中远端仍粗、粗二级多级、宽冠、主枝不垂地。

- [ ] **Step 9: 提交** `feat(oak): scaffold-first 主干/错落主枝/粗二级`

---

### Task 2: 叶（已完成，2026-12-06；2026-12-07 空间填充重构）

- 叶沿 L5 小枝段分布，叶基离小枝 ≤0.379 m；总计约 24.1k 卡。
- 2026-12-07：L2/L3 水平侧向分叉 45–65°、软包络+细梢收尾、冠比 1.10–1.15、中央枝 52–60°。
- 实测 seed 1/7/42/111：L4 359–370、L5 1250–1286、木质 24.8–25.5k tri、冠比 1.13–1.15、冠底 0.307–0.313H。
- 测试：`leafBaseMaxTwig ≤ 0.45 m`；截图 `oak-spacefill-{skeleton,leaf}-{1,7,42}.png`。

### Task 3: 文档（后续，不执行）

- 更新 acceptance/spec 的冠比、冠底、主枝/主干比例；记录实测 woodTris 与 L5 数量。
