# 云杉（Picea asperata）参考对齐 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让 `spruce` 的 LOD0/1/2、贴图细节与特写对齐 Picea asperata 参考板，并把云杉评分切到新规格、补齐 LOD 轮廓门禁。

**Architecture:** 在 `lib/tree-archetypes.js` 中用独立的确定性云杉布局函数同时驱动 L0 完整树与 L1/L2 简化代理；`lib/tree-textures.js` 提供 sprig/bark/cone/bough 图集；评分在现有 `tree-score.js` + `spruce-score.mjs` 上新增 back 视图、分区枝形统计与独立 LOD 轮廓门禁，不合成加权总分。

**Tech Stack:** Node 26, Three.js 0.187, puppeteer-core, vitest, 经典全局脚本 + 现有页面运行时。

**Spec:** `docs/superpowers/specs/2026-12-20-spruce-picea-asperata-alignment-design.md`

## Global Constraints

- 只改 `spruce`，不改其他物种的生成器、材质、评分规则与测试阈值。
- `speciesId` 保持 `"spruce"`；manifest 结构不变；只保留 `["bark","leaf"]` 两个 material slot。
- 预算：LOD0 ≤ 50,000 tris（目标 ≤ 48,500；树皮含球果 ≤ 15,000，叶 ≤ 33,500）；LOD1 ≤ 1,200；LOD2 ≤ 200。
- 同一 `(species, variant, seed, lod)` 确定性一致；同一 seed 的 L0/L1/L2 共享同一轮生布局。
- 评分只输出 `report/pass/warn/fail/n/a`，不输出加权总分；未校准项标 `provisional`；跨 seed 取 worst。
- 当前工作区有未提交的云杉 WIP 与未跟踪参考文件；WIP 是起点：先检查 `git status`/`git diff`，在不丢改动的前提下 checkpoint commit 或保留为基线补丁，禁止 `reset --hard`/覆盖。保留有效部分（球果雏形、`branchPart`/特写、树皮 UV、评分接入）；明确可重写/废弃的是与路线 A 冲突的旧 12 层 L1 代理、`buildLegacyProxy` 的云杉分支、多肩线冠形 profile 实验。
- 几何/结构硬目标（预算、冠比、层数/枝数/间距、DBH、顶部叶量、同布局）先改几何达到，不靠 Task 7 改阈值；Task 7 只校准图像类 provisional 阈值，且 LOD 阈值不得低于 spec §5.5 硬底线（front IoU L1≥0.50/L2≥0.35，top IoU L1≥0.40/L2≥0.25，覆盖比 L1≥0.45/L2≥0.30，bbox 偏差上限 L1≤20%/L2≤25%），人工 contact sheet 可否决。
- 不提交 `scoring-spruce/` 生成物；测试运行使用 `node node_modules/vitest/vitest.mjs run ...`（避免 PowerShell 的 `npm.ps1` 执行策略问题）。

## Review Focus

- **WIP 基线污染**：当前 `tests/spruce.test.ts` 已因 `v0 seed=111 crownRatio 0.407 < manifest 0.44` 失败；Task 1 必须先把新规格与基线说明落清，后续失败才可归因于新改动。测试：`tests/spruce.test.ts` + `tests/spruce-reference.test.ts`。
- **LOD 几何测试假阳性**：现有 `lod-coverage.test.ts` 在 LOD 画面坏掉时仍通过；Task 5 必须测试叶几何水平跨度、叶高范围与连续主干，Task 6 再加渲染 mask IoU/覆盖门禁。测试：`tests/spruce.test.ts` 的 LOD 结构断言、`tests/tree-score-metrics.test.ts` 的 `bboxNormalizedMaskIoU`。
- **同 seed 跨 LOD 轮廓漂移**：L0/L1/L2 若各自继续消费主 RNG，轮廓会不一致；布局必须使用独立派生 RNG，且在 `build()` 中所有 LOD 分支之前生成。测试：同 seed 的 `tierDetails` 在 L0/L1/L2 输入布局中一致（通过导出的布局或 builder 统计断言）。
- **alpha 图集与透明裁切**：`spruceSprigTex` 改为 2×2 图集后，卡片 UV 不能跨格采到邻格，`alphaTest` 不能把枝簇切没；`box` probe 检查 UV 落在单格内（归一化余量 ≥ 0.01）。测试：`tests/spruce.test.ts` 检查 `sprigAtlasCellsUsed` 与 UV 范围。
- **预算与退化**：L0 已接近 50k；减少枝管边数/叶卡后不得出现空叶、冠比越界或顶端裸杆；测试覆盖 3 变体 × 5 seeds 预算、冠比、顶段叶面积 ≥10%。
- **图集材质槽回归**：球果 UV 必须落在云杉树皮/球果图集的种鳞区，仍走 bark slot；不能新增第三个材质槽或影响其它树种的 `barkTex`。测试：`tests/spruce-reference.test.ts` 检查 manifest/materialSlots 不变，`tests/spruce.test.ts` 检查 `coneCount` 与 bark 几何非空。

---

### Task 1: Picea asperata 规格、manifest 与新基线

**Files:**
- Create: `reference/specs/picea-asperata.json`
- Create: `tests/spruce-reference.test.ts`
- Modify: `lib/tree-species.manifest.json` (`spruce.crownRatioRange` [0.44, 0.58] → [0.30, 0.50]，更新 note)
- Modify: `lib/tree-species.manifest.js`（同步镜像同样两处）
- Modify: `spruce.config.json`（只先加 `referenceSpec` 与云杉标签；阈值在 Task 6 改）
- Modify: `tests/spruce.test.ts`（测试标题改为新区间 [0.30, 0.50]）

**Interfaces:**
- Produces: `reference/specs/picea-asperata.json`，字段沿用 `reference/specs/picea-abies.json`：`species/commonName/scientificName/reference/height/heightCommon/crownDiameter/crownDiameterCommon/dbh/dbhCommon/branchTiers/branchesPerTier/tierSpacing/needleLength/coneLength/crownRatioRange/verticalBandRatios/qualityCriteria`。
- Produces: `spruce.config.json` 新增 `"referenceSpec": "reference/specs/picea-asperata.json"`，`variants[0].label` 为 `"云杉（中国云杉 · Picea asperata）"`。

- [ ] **Step 1: 写失败测试**

```ts
// tests/spruce-reference.test.ts
import { describe, expect, it } from 'vitest';
import spec from '../reference/specs/picea-asperata.json';
import config from '../spruce.config.json';
import manifest from '../lib/tree-species.manifest.json';

describe('Picea asperata 参考规格与云杉配置', () => {
  it('规格使用 Picea asperata 数据', () => {
    expect(spec.scientificName).toBe('Picea asperata');
    expect(spec.needleLength).toEqual([1, 2]);
    expect(spec.coneLength).toEqual([5, 16]);
    expect(spec.branchTiers).toEqual([15, 30]);
    expect(spec.branchesPerTier).toEqual([6, 12]);
    expect(spec.tierSpacing).toEqual([0.5, 1.5]);
    expect(spec.crownRatioRange).toEqual([0.30, 0.50]);
    expect(spec.verticalBandRatios).toEqual({
      top: [0.15, 0.20], upperMid: [0.30, 0.30], lowerMid: [0.30, 0.30], base: [0.20, 0.25],
    });
  });

  it('manifest 与评分配置指向新规格', () => {
    expect((manifest as any).species.spruce.crownRatioRange).toEqual([0.30, 0.50]);
    expect((config as any).referenceSpec).toBe('reference/specs/picea-asperata.json');
    expect((config as any).variants[0].label).toContain('Picea asperata');
    expect((manifest as any).species.spruce.materialSlots).toEqual(['bark', 'leaf']);
  });
});
```

把 `tests/spruce.test.ts` 第 28 行测试名改为 `'3 变体 × 4 seed 实测冠比均落在 manifest [0.30, 0.50] 内且不超预算'`。

- [ ] **Step 2: 跑测试确认失败**

Run: `node node_modules/vitest/vitest.mjs run tests/spruce.test.ts tests/spruce-reference.test.ts`
Expected: FAIL；`picea-asperata.json` 不存在，且 manifest 仍是 `[0.44, 0.58]`。

- [ ] **Step 3: 写规格、改 manifest 镜像与配置**

`reference/specs/picea-asperata.json` 固定值：
`species:"spruce"`, `commonName:"云杉（中国云杉）"`, `scientificName:"Picea asperata"`, `reference:"assets/reference/trees/picea-asperata/picea-asperata-4view.png"`, `height:[5,45]`, `heightCommon:[15,25]`, `crownDiameter:[2,14]`, `crownDiameterCommon:[4,8]`, `dbh:[0.08,1.0]`, `dbhCommon:[0.3,0.6]`, `branchTiers:[15,30]`, `branchesPerTier:[6,12]`, `tierSpacing:[0.5,1.5]`, `needleLength:[1,2]`, `coneLength:[5,16]`, `crownRatioRange:[0.30,0.50]`, `verticalBandRatios` 同 Step 1，`qualityCriteria` 写锥形轮廓、轮生枝层、主干锥度、一→二→三级分枝、针叶单生叶枕、冠内疏密体积、四视图一致、LOD/预算。

同步修改 `lib/tree-species.manifest.json` 与 `lib/tree-species.manifest.js` 中 `spruce.crownRatioRange` 和 `note`；`spruce.config.json` 加 `referenceSpec` 并改标签。

- [ ] **Step 4: 跑测试确认通过**

Run: `node node_modules/vitest/vitest.mjs run tests/spruce.test.ts tests/spruce-reference.test.ts tests/tree-manifest-sync.test.ts`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add reference/specs/picea-asperata.json lib/tree-species.manifest.json lib/tree-species.manifest.js spruce.config.json tests/spruce.test.ts tests/spruce-reference.test.ts
git commit -m "feat(spruce): add Picea asperata reference spec"
```

---

### Task 2: 共享轮生布局与 `spruceTopology` 扩展

**Files:**
- Modify: `lib/tree-archetypes.js`（`SPECIES.spruce`、`build()`、L0 轮生生成、`growBranch` 需要的 pitch/length）
- Test: `tests/spruce.test.ts`

**Interfaces:**
- Produces（builder 内部函数）: `buildSpruceLayout(cfg, H, crownR, trunkR, variant, seed): SpruceLayout`，由独立 `makeRng((derived ^ 0x85ebca6b) >>> 0)` 生成一次，位于 `build()` 的 `H/crownR/trunkR` 计算之后、任何 LOD 分支之前。
- Produces: `out.spruceTopology` 新增字段：
  - `layoutSignature: string`（由布局的层高、方位、计划枝长、pitch 稳定序列化后 hash；L0/L1/L2 相同 seed 必须相同）
- 保留既有字段：`tierCount, tiers, branchesPerTier, tierYs, trunkRadius, dbh, dbhOverH`。
- 本任务只产出布局/计数/间距/签名；从实际一级枝几何测得的 `tierDetails`、分区聚合与 `coneCount` 在 Task 3 产出。

- [ ] **Step 1: 写失败测试**

在 `tests/spruce.test.ts` 追加：

```ts
it('轮生布局满足 Picea asperata 目标并确定', () => {
  for (const s of [1, 7, 42, 20261105, 99]) {
    const out = Arche.build('spruce', 0, s, 0);
    const topo = out.spruceTopology;
    expect(topo.tierCount).toBeGreaterThanOrEqual(15);
    expect(topo.tierCount).toBeLessThanOrEqual(30);
    expect(topo.branchesPerTier).toHaveLength(topo.tierCount);
    for (const b of topo.branchesPerTier) {
      expect(b).toBeGreaterThanOrEqual(6);
      expect(b).toBeLessThanOrEqual(12);
    }
    expect(topo.tierSpacingMean).toBeGreaterThanOrEqual(0.5);
    expect(topo.tierSpacingMean).toBeLessThanOrEqual(1.5);
    expect(typeof topo.layoutSignature).toBe('string');
    expect(topo.tierYs.every((y: number, i: number) => i === 0 || y > topo.tierYs[i - 1])).toBe(true);
  }
  const a = Arche.build('spruce', 0, 7, 0).spruceTopology;
  const b = Arche.build('spruce', 0, 7, 0).spruceTopology;
  expect(a.layoutSignature).toBe(b.layoutSignature);
  expect(Arche.build('spruce', 0, 8, 0).spruceTopology.layoutSignature).not.toBe(a.layoutSignature);
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `node node_modules/vitest/vitest.mjs run tests/spruce.test.ts`
Expected: FAIL，`tierSpacingMean` / `layoutSignature` 等字段缺失。

- [ ] **Step 3: 实现 `buildSpruceLayout` 与接入**

实现要点：
- 四段按树高比例划分：base `[0,0.225)`、lowerMid `[0.225,0.525)`、upperMid `[0.525,0.825)`、top `[0.825,1]`；生成 22–26 层，层高带 0.8–1.2 扰动，夹到单个间距 `[0.45, 1.5]`（均值必须 0.5–1.5），按四段目标数量分配。总层数不满足 15–30 则重分配，不能用无限循环。
- `crownBaseY = Math.max(0.10 * H, crownBaseRatio * H) + 0.30`；`apex.startY = H * 0.93` 左右。
- 每层基础枝数 8–10，扰动 ±2 后夹 `[6,12]`；随机跳过 0–15% 且最多 2 根，生成后 branches ≥6。方位等分 + ±10° 扰动 + 层相位 `tier * 2.399963`（黄金角）避免上下对齐。
- 枝长包络用平滑单峰/单调递减曲线：u=0 起 0.9，u=0.10–0.22 为 1.0，之后单调降至 u=0.90 的 0.22、u=1.0 的 0.04；每枝乘 0.85–1.15，轻扇区偏置（偏冠侧 ±8%）。
- 分区初始俯仰角：top +12°…+30°，upperMid -5°…+15°，lowerMid -15°…+5°，base -25°…0°；`meanPitchDeg` 为正值向上、负值向下。
- `buildSpruceLayout` 使用独立 RNG；L0 的 `while (y < ...)` 改成遍历 `layout.tiers`，枝条起点、`len`、初始 `dir` 由 `layout` 的 azimuth/length/pitch 得出；`growBranch` 保持二级/三级派生 RNG。
- 聚合 `tierSpacingMean`、`layoutSignature`（L0 可先写入，L1/L2 在 Task 5 复用同一函数）；不在此任务写 `tierDetails`（实际几何测量在 Task 3）。

- [ ] **Step 4: 跑测试确认通过**

Run: `node node_modules/vitest/vitest.mjs run tests/spruce.test.ts`
Expected: PASS（新增布局测试通过；旧测试在 Task 1 新 manifest 下已通过）。

- [ ] **Step 5: 提交**

```bash
git add lib/tree-archetypes.js tests/spruce.test.ts
git commit -m "feat(spruce): share deterministic whorl layout across LODs"
```

---

### Task 3: 重建 L0 树冠、顶部叶量与预算

**Files:**
- Modify: `lib/tree-archetypes.js`（`SPECIES.spruce.crownProfile/growthForces/foliage`、主干/枝条边数、`cardsAlong`/交叉叶簇、球果生成）
- Test: `tests/spruce.test.ts`

**Interfaces:**
- Consumes: `buildSpruceLayout`、`SpruceLayout.tiers/coneAnchors`（cone 候选可在布局阶段记录 tier/branch/u，Task 3 生成时计数）。
- Produces: `addSpruceCone(b, anchor, dir, length, radius, atlasUv)` 生成 4–6 段下垂球果；L0 生成 2–6 枚。
- Produces: `growBranch(...)` 返回 `{ tip:{x,y,z}, arcLength:number }`（一级枝取根到最远末梢）；L0 在每层收集实际一级枝测量值并写入：
  - `out.spruceTopology.tierDetails: { y, u, zone, branches, meanLength, meanPitchDeg }[]`（`meanLength` = 实际一级枝折线累计长度均值；`meanPitchDeg` = 根→最远末梢弦仰角均值，正上负下；不得回抄布局输入）
  - `branchLengthByZone` / `branchPitchByZone`（由 `tierDetails` 加权/平均汇总）
  - `coneCount`, `tierSpacingMean`, `layoutSignature`（从 Task 2 保留）。

- [ ] **Step 1: 写失败测试**

在 `tests/spruce.test.ts` 追加：

```ts
it('L0 达到预算分配、球果数量与顶部叶量', () => {
  for (const s of [1, 7, 42, 20261105, 99]) {
    const o = Arche.build('spruce', 0, s, 0);
    const barkTris = o.bark.getAttribute('position').count / 3;
    const leafTris = o.leaf.getAttribute('position').count / 3;
    expect(barkTris, `bark s=${s}`).toBeLessThanOrEqual(15000);
    expect(leafTris, `leaf s=${s}`).toBeLessThanOrEqual(33500);
    expect(barkTris + leafTris, `total s=${s}`).toBeLessThanOrEqual(48500);
    expect(o.spruceTopology.coneCount).toBeGreaterThanOrEqual(2);
    expect(o.spruceTopology.coneCount).toBeLessThanOrEqual(6);
    const topo = o.spruceTopology;
    expect(topo.tierDetails).toHaveLength(topo.tierCount);
    expect(topo.branchPitchByZone.top).toBeGreaterThanOrEqual(5);
    expect(topo.branchPitchByZone.base).toBeLessThanOrEqual(0);
    expect(topo.branchLengthByZone.top / topo.branchLengthByZone.lowerMid).toBeLessThanOrEqual(0.75);
    expect(topo.branchLengthByZone.base / topo.branchLengthByZone.lowerMid).toBeGreaterThanOrEqual(0.70);
    const pos = o.leaf.getAttribute('position').array as Float32Array;
    let minY = Infinity, maxY = -Infinity;
    for (let i = 1; i < pos.length; i += 3) { minY = Math.min(minY, pos[i]); maxY = Math.max(maxY, pos[i]); }
    const bands = bandAreaFractions(pos, minY, maxY, 5);
    expect(bands[4], `top band s=${s}`).toBeGreaterThanOrEqual(0.10);
  }
});
```

顶部 import `bandAreaFractions` from `../lib/tree-score-metrics.js`。

- [ ] **Step 2: 跑测试确认失败**

Run: `node node_modules/vitest/vitest.mjs run tests/spruce.test.ts`
Expected: FAIL；当前 bark 17,992 > 15,000、总 48,492 > 48,500（或 `coneCount` 未产生）、顶部带 9.6% < 10%。

- [ ] **Step 3: 实现 L0 调整**

实现要点：
- `crownProfile` 改成平滑锥形包络（去掉 WIP 多肩线）：控制点从 `[0,0.92],[0.10,1],[0.22,1],[0.38,0.83],[0.55,0.60],[0.72,0.38],[0.86,0.20],[0.95,0.08],[1,0.02]` 起步，按 5-seed 冠比 [0.30,0.50] 微调，不再用锯齿起伏充当枝层。
- 分区枝形由 Task 2 布局给出初始 pitch/length；`growBranch` 必须返回实际末梢与折线长度，`tierDetails` 记录实际生成的枝长/弦角；下/中下保留明显的末段下垂与翘梢，顶段（u>0.82）减少 secondary 分叉并保持上举，分区 realized 统计由 `tierDetails` 汇总。`growBranch` 还要保留一级枝的所有二级/三级端点用于最远末梢计算。
- 顶部 `tipCards` 与 `apex` 由布局控制：短枝 + 短叶簇沿主干四周布 5–8 层，叶簇基贴主干/短枝表面，顶 5% 留尖不裸杆；顶部 20% 叶面积 ≥ 10%。
- 预算：主干 12 边；一级枝 5 边（首段）/4 边（后段）或 5/4；二级 3 边；三级 2–3 边；减少 `cardsAlong` 中与末端簇重复的卡片（主枝 8–10 簇 + 2 端簇）；sprig 交叉卡每簇 2 张（每张 2 tris，共 4 tris）。
- 球果按 `layout.coneAnchors` 生成 2–6 枚，长 0.05–0.16 m（`length = 0.06 + 0.10 * rnd()`），直径 0.02–0.035 m，4–6 段下垂，UV 先暂用纯色/顶点色，Task 4 接图集；`coneCount` 统计。球果全部放入 `barkB`。
- 保留 `leafInnerFrac`/`spruceTopology` 输出；不改变 adapter 字段。

- [ ] **Step 4: 跑测试确认通过**

Run: `node node_modules/vitest/vitest.mjs run tests/spruce.test.ts`
Expected: PASS（5 seeds 预算、球果、顶段叶量、布局与冠比）。

- [ ] **Step 5: 提交**

```bash
git add lib/tree-archetypes.js tests/spruce.test.ts
git commit -m "feat(spruce): denser L0 crown with cones and budget headroom"
```

---

### Task 4: 云杉图集、立体叶簇、树皮与材质

**Files:**
- Modify: `lib/tree-textures.js`
- Modify: `lib/tree-archetypes.js`
- Modify: `index.html`
- Test: `tests/spruce.test.ts` + `tests/spruce-reference.test.ts`

**Interfaces:**
- Produces（textures）: `tex.spruceSprigTex`（1024×1024 2×2 图集）、`tex.spruceBarkTex`（含树皮区 + 球果种鳞区的图集）、`tex.spruceBoughTex`（L1/L2 水平枝蓬图集，Task 5 使用）。
- Produces（geometry/topology）: `out.spruceTopology.sprigAtlasCellsUsed: number[]`（实际用到的 0–3 格）、`out.spruceTopology.sprigCardCount: number`；`addSpruceSprigCard(b, base, grow, size, color, rnd, cell)` 使用单格 UV `[u0+eps,v0+eps]…[u1-eps,v1-eps]`，`eps=0.02`。
- Produces（index）: `spruceBarkMat` 仅用于 `speciesId === 'spruce'`；`mats.spruceBough`（基于 `tex.spruceBoughTex`，供 Task 5 的 LOD1/L2 使用，`alphaTest: 0.4`、`vertexColors: true`、低自发光）；`mats.spruce` 的 `alphaTest` 保持 0.45、`emissiveIntensity` 0.20–0.30；`branchInset` 捕获完整一级枝 bbox，`leafInset` 显示交叉叶簇，`trunkInset` 展示根颈与鳞片树皮。

- [ ] **Step 1: 写失败测试**

在 `tests/spruce.test.ts` 追加：

```ts
it('L0 叶卡使用多格图集与成对体积卡片，UV 不跨格', () => {
  const o = Arche.build('spruce', 0, 20261105, 0);
  expect(o.spruceTopology.sprigAtlasCellsUsed.length).toBeGreaterThanOrEqual(3);
  const uv = o.leaf.getAttribute('uv');
  const pos = o.leaf.getAttribute('position');
  expect(uv.count).toBe(pos.count);
  let minU = Infinity, maxU = -Infinity;
  for (let i = 0; i < uv.count; i++) { minU = Math.min(minU, uv.getX(i)); maxU = Math.max(maxU, uv.getX(i)); }
  expect(minU).toBeGreaterThanOrEqual(0);
  expect(maxU).toBeLessThanOrEqual(1);
  // 每张叶卡 2 个 quad 的配对检查由 sprigAtlasCellsUsed + sprigCardCount 共同覆盖
  expect(o.spruceTopology.sprigCardCount).toBeGreaterThanOrEqual(1500);
});
```

（`sprigCardCount >= 1500` 是下限，按 Task 3 实际卡片数校准；实现时在 topology 写入 `sprigCardCount`。）

- [ ] **Step 2: 跑测试确认失败**

Run: `node node_modules/vitest/vitest.mjs run tests/spruce.test.ts tests/spruce-reference.test.ts`
Expected: FAIL；`sprigAtlasCellsUsed` 未定义。

- [ ] **Step 3: 实现贴图、材质与特写**

实现要点：
- `tree-textures.js`：
  - `makeSpruceSprig` 改为 2×2 四格；每格独立随机子流（由 tile 派生），绘制从枝轴两侧/四周发散的密集针叶+叶枕暗部；轮廓 4 种（直、弯、疏、密），针叶长度/宽度按 1–2 cm 比例；RGB 用中性高亮灰绿，顶点色负责蓝绿/深绿。
  - `makeSpruceBarkAtlas`: 1024×1024，左侧 0–768 px 平铺树皮：灰褐底色、不规则鳞片块、纵向浅裂/阴影缝、`wrap` 平铺；右侧 768–1024 px 放两行球果种鳞（上行偏绿、下行红褐），外圈留 4px 安全边。`spruceBarkTex` 设 `colorSpace = SRGBColorSpace`、`wrapS/wrapT = ClampToEdge` 用于图集（树皮平铺通过 UV 重复实现？若 Clamp 则树皮不能平铺；实现用 `RepeatWrapping` 并在 UV 上对树皮区做 0–1 映射重采样，或改用 512 树皮 + 单独 `spruceConeTex` 但会多材质；本任务固定用 atlas，bark 段 UV 在 `[0,0.75]×[0,1]` 内平铺次数由 geometry 控制，允许 `ClampToEdge`）。
  - `makeSpruceBough`（供 Task 5）：512×256 横向枝蓬卡片图，透明底，主枝沿中轴向两侧密排针叶短枝，alpha 覆盖 65–75%，颜色同样中性亮绿。
- `tree-archetypes.js`：`addSpruceSprigCard` 增加 `cell`/`profile` 参数，生成两张夹角 55–75°、沿枝轴滚转不同的卡片（每张仍然是一个 quad？若双卡则每个簇 4 tris，控制簇数避免超预算）；UV 用图集单格并内缩 `0.02`；返回使用的 cell 并统计。更新 `addSpruceCone` 使用右侧球果区 UV；`growBranch` 调用双卡簇。
- `index.html`：生成 `spruceBarkMat`（`map/bumpMap: tex.spruceBarkTex`，roughness 0.9），`speciesId==='spruce'` 时使用它；`mats.spruce.emissiveIntensity` 降到 0.25 左右，用 `seed` 渲染检查；`branchInset` 捕获 Task 3 完整一级枝（`branchPart` 在 branch 生成时记录 root→全部支链+叶+球果，不再只 slice 末尾），相机按完整 bbox 留 10% 边距；`leafInset` 显示实际叶簇样本（两张交叉卡或完整小枝簇）；`trunkInset` 相机对准根颈上方 ~0.35H 以下，展示树皮图集和根颈外扩。
- `README`/`docs` 不在此任务改。

- [ ] **Step 4: 跑测试确认通过**

Run: `node node_modules/vitest/vitest.mjs run tests/spruce.test.ts tests/spruce-reference.test.ts`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add lib/tree-textures.js lib/tree-archetypes.js index.html tests/spruce.test.ts
git commit -m "feat(spruce): add sprig/bark atlases and volumetric detail"
```

---

### Task 5: 从共享布局重建 L1 / L2

**Files:**
- Modify: `lib/tree-archetypes.js`（删除 `lod === 1 && spruce` 旧代理与 `buildLegacyProxy` 的 spruce 分支；新增 L1/L2 生成）
- Test: `tests/spruce.test.ts`

**Interfaces:**
- Consumes: `SpruceLayout` from Task 2；`tex.spruceBoughTex` + `mats.spruceBough` from Task 4；L1/L2 生成时设 `out.leafMaterial = 'spruceBough'`（manifest materialSlots 仍为 `['bark','leaf']`）。
- Produces: `L1` 16–18 层 × 6–8 根枝 × 2 交叉 quad/枝（`spruceBoughTex`）；`L2` 10–12 层 × 5–6 根单 quad 枝或等效剪影；主干连续到 0.97H。

- [ ] **Step 1: 写失败测试**

在 `tests/spruce.test.ts` 追加：

```ts
it('L1/L2 与 L0 同布局、保轮廓且预算内', () => {
  for (const s of [1, 7, 111, 20261105]) {
    const l0 = Arche.build('spruce', 0, s, 0);
    const l1 = Arche.build('spruce', 0, s, 1);
    const l2 = Arche.build('spruce', 0, s, 2);
    for (const [lod, o] of [['L1', l1], ['L2', l2]] as const) {
      expect(o.tris).toBeGreaterThan(30);
      expect(o.tris).toBeLessThanOrEqual(lod === 'L1' ? 1200 : 200);
      expect(o.spruceTopology.layoutSignature).toBe(l0.spruceTopology.layoutSignature);
    }
    const span = (o: any) => {
      const a = o.leaf.getAttribute('position').array as Float32Array;
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, minY = Infinity, maxY = -Infinity;
      for (let i = 0; i < a.length; i += 3) {
        minX = Math.min(minX, a[i]); maxX = Math.max(maxX, a[i]);
        minY = Math.min(minY, a[i + 1]); maxY = Math.max(maxY, a[i + 1]);
        minZ = Math.min(minZ, a[i + 2]); maxZ = Math.max(maxZ, a[i + 2]);
      }
      return { w: Math.max(maxX - minX, maxZ - minZ), h: maxY - minY, top: maxY, bottom: minY };
    };
    const s0 = span(l0), s1 = span(l1), s2 = span(l2);
    expect(s1.w).toBeGreaterThanOrEqual(0.80 * s0.w);
    expect(s2.w).toBeGreaterThanOrEqual(0.65 * s0.w);
    expect(s1.h).toBeGreaterThanOrEqual(0.80 * s0.h);
    expect(s2.h).toBeGreaterThanOrEqual(0.80 * s0.h);
    expect(s2.top).toBeGreaterThanOrEqual(0.93 * l0.height);
    expect(s2.bottom).toBeLessThanOrEqual(0.20 * l0.height);
    const b2 = l2.bark.getAttribute('position').array as Float32Array;
    let bMaxY = 0;
    for (let i = 1; i < b2.length; i += 3) bMaxY = Math.max(bMaxY, b2[i]);
    expect(bMaxY).toBeGreaterThanOrEqual(0.95 * l0.height);
  }
});
```

在 `layoutSignature` 由布局计算（例如 tiers 的 `y` 与 branches 的 azimuth/length 四舍五入到 3 位后的短哈希），L0/L1/L2 的 `spruceTopology` 都写入。

- [ ] **Step 2: 跑测试确认失败**

Run: `node node_modules/vitest/vitest.mjs run tests/spruce.test.ts`
Expected: FAIL；当前 L2 叶宽仅细柱、主干顶只到 ~0.1H、无 `layoutSignature`。

- [ ] **Step 3: 实现专用 L1/L2**

实现要点：
- 删除/停用 `lod === 1 && spruce` 旧分支和 `buildLegacyProxy` 中 spruce 的调用；`build()` 对 spruce 统一先 `buildSpruceLayout`，再 `if (lod === 1) return buildSpruceL1(...)` / `if (lod === 2) ...` / else L0。
- L1：从 `layout.tiers` 均匀抽 16–18 层；每层保留 6–8 根非 skipped 枝；每枝生成两张交叉 quad，使用 `spruceBoughTex` 图集（或同一 bough 贴图沿长度重复 1–2 次），宽度按布局枝长；主干 4 段 6–8 边、无根颈夸张桩；球果可选 1–2 个极简卡或省略（见验收）；总 tris ≤ 1200。
- L2：从 `layout.tiers` 均匀抽 10–12 层；每层 5–6 根单 quad，使用 bough 贴图纵向/横向适当缩放，宽度达 L0 的 ≥ 65%；主干连续 4 段 4–6 边直达 0.97H；总 tris ≤ 200。
- 返回 `bark/leaf/tris/height/crownRadius/spruceTopology:{ ...layout signature, tiers, tierCount }`；L1/L2 的 `out.leafMaterial = 'spruceBough'`（如采用约定，index 与 score 材质选择同步加入；`tree-score.js`/`spruce-score.mjs` 不依赖 material 名）。
- `index.html` 材质：`spruce && LOD_VIEW > 0 ? mats.spruceBough : mats.spruce`；`mats.spruceBough` 使用 `spruceBoughTex`、`alphaTest: 0.4`、`vertexColors: true`、相同 roughness/低自发光。

- [ ] **Step 4: 跑测试确认通过**

Run: `node node_modules/vitest/vitest.mjs run tests/spruce.test.ts tests/lod-coverage.test.ts tests/lod-budget.test.ts`
Expected: PASS；L1/L2 结构、预算、冠比与既有全局 LOD 测试均通过。

- [ ] **Step 5: 提交**

```bash
git add lib/tree-archetypes.js lib/tree-textures.js index.html tests/spruce.test.ts
git commit -m "feat(spruce): rebuild L1/L2 from shared whorl layout"
```

---

### Task 6: 评分升级与 LOD 轮廓门禁

**Files:**
- Modify: `lib/tree-score.js`
- Modify: `lib/tree-score-metrics.js`
- Modify: `spruce.config.json`
- Modify: `scripts/spruce-score.mjs`
- Create: `scripts/spruce-lod-gate.mjs`
- Modify: `package.json`
- Modify: `tests/tree-score-metrics.test.ts`
- Modify: `tests/spruce-reference.test.ts`

**Interfaces:**
- Produces（metrics）: `bboxNormalizedMaskIoU(maskA: Uint8Array, width: number, height: number, boxA: BBox, maskB: Uint8Array, boxB: BBox, size = 64): number`（A/B 共享同一 width/height；按各自 bbox 最近邻重采样到 `size×size` 后 IoU；空 mask/空 bbox 返回 0）。
- Produces（metrics）: `branchZoneStats(tierDetails): { countsByZone:{base,lowerMid,upperMid,top}, lengthByZone:{...}, pitchByZone:{...}, spacingMean:number }`；`pitchByZone` 为各区均值（度），空区为 `null`。
- Produces（tree-score）: `views.back` 与 front/side 同尺寸；每个视图 `metrics.leafMaskBBox` 为 `ls.bbox` 拷贝；`valuesOf` 的 worst 集合含 `back`。
- Produces（lod gate）: `scripts/spruce-lod-gate.mjs` 读取 `spruce.config.json` 的 `lodChecks` 与 `seeds`，写 `scoring-spruce/lod-gate.json`、`scoring-spruce/lod-report.md`，任一 seed 不达标退出码 1。
- Produces（config）:
  - `referenceSpec: "reference/specs/picea-asperata.json"`，`variants[0].label` 保持 Task 1 值。
  - thresholds 按 spec §5.5：`crownOverHGeom`/`treeAspect` [0.30,0.50] provisional；`crownAspectFrontSide` [0.20,0.65] provisional；`topRoundness` [0.70,1.30] provisional；`darkLeaf` [0,0.20] provisional；`totalTris` [0,50000]；`pageErrors` [0,0]；`spruceTierCount` [15,30]、`spruceBranchesPerTier` [6,12]、`spruceTierSpacing` [0.5,1.5]、`spruceDbhOverH` [0.01,0.04] provisional；新增 `spruceTopPitch` `{pass:[5,90],provisional:true}`、`spruceBasePitch` `{pass:[-90,0],provisional:true}`、`spruceTopLengthRatio` `{pass:[0,0.75],provisional:true}`、`spruceBaseLengthRatio` `{pass:[0.70,1.5],provisional:true}`；保留覆盖/空洞/不对称/外缘枝干/带宽 `report:true`。
  - `lodChecks`: `{ "lods":[1,2], "res":512, "previewRes":256, "targetHeight":24, "frontIouMin":{"1":0.60,"2":0.45}, "topIouMin":{"1":0.50,"2":0.35}, "leafCoverageRatio":{"1":[0.55,1.25],"2":[0.40,1.25]}, "bboxAspectDeltaMax":{"1":0.15,"2":0.20} }`。
  - `lodFloors`: 与 `lodChecks` 同结构的硬下限（frontIouMin `{"1":0.50,"2":0.35}`, topIouMin `{"1":0.40,"2":0.25}`, leafCoverageRatio `{"1":[0.45,1.25],"2":[0.30,1.25]}`, bboxAspectDeltaMax `{"1":0.20,"2":0.25}`）；runner 取 `max(lodChecks, lodFloors)`（覆盖下限）/ `min(上限)`，校准不得突破底线。

- [ ] **Step 1: 写失败测试**

在 `tests/tree-score-metrics.test.ts` 追加：

```ts
import { bboxNormalizedMaskIoU, branchZoneStats } from '../lib/tree-score-metrics.js';

it('bboxNormalizedMaskIoU aligns masks by their own bbox and handles empty', () => {
  const w = 8, a = new Uint8Array(w * w), shifted = new Uint8Array(w * w), dot = new Uint8Array(w * w);
  for (const [x, y] of [[1, 1], [2, 1], [1, 2], [2, 2]]) a[y * w + x] = 1;
  for (const [x, y] of [[5, 5], [6, 5], [5, 6], [6, 6]]) shifted[y * w + x] = 1;
  dot[0] = 1;
  const box = (mask: Uint8Array) => maskStats(mask, w, w).bbox;
  expect(bboxNormalizedMaskIoU(a, w, w, box(a), a, box(a))).toBe(1);
  expect(bboxNormalizedMaskIoU(a, w, w, box(a), shifted, box(shifted))).toBe(1);
  expect(bboxNormalizedMaskIoU(a, w, w, box(a), dot, box(dot))).toBeLessThan(0.1);
  expect(bboxNormalizedMaskIoU(new Uint8Array(w * w), w, w, { minX: 0, minY: 0, maxX: -1, maxY: -1, width: 0, height: 0 }, a, box(a))).toBe(0);
});

it('branchZoneStats aggregates length, pitch and mean spacing by zone', () => {
  const d = [
    { y: 2, u: 0.1, zone: 'base', branches: 8, meanLength: 4, meanPitchDeg: -15 },
    { y: 4, u: 0.3, zone: 'lowerMid', branches: 9, meanLength: 5, meanPitchDeg: -5 },
    { y: 6, u: 0.6, zone: 'upperMid', branches: 10, meanLength: 3, meanPitchDeg: 8 },
    { y: 8, u: 0.9, zone: 'top', branches: 7, meanLength: 1.5, meanPitchDeg: 20 },
  ];
  const s = branchZoneStats(d as any);
  expect(s.countsByZone).toEqual({ base: 8, lowerMid: 9, upperMid: 10, top: 7 });
  expect(s.lengthByZone.top).toBeCloseTo(1.5);
  expect(s.lengthByZone.base).toBeCloseTo(4);
  expect(s.pitchByZone.base).toBeCloseTo(-15);
  expect(s.pitchByZone.top).toBeCloseTo(20);
  expect(s.spacingMean).toBeCloseTo((8 - 2) / 3);
});
```

在 `tests/spruce-reference.test.ts` 追加配置断言：`config.thresholds.spruceTierCount.pass` 为 `[15,30]`、`config.lodChecks.frontIouMin["1"]` 为 `0.60`、`config.lodFloors.frontIouMin["1"]` 为 `0.50`、`config.thresholds.spruceTopPitch.pass` 为 `[5,90]`。

- [ ] **Step 2: 跑测试确认失败**

Run: `node node_modules/vitest/vitest.mjs run tests/tree-score-metrics.test.ts tests/spruce-reference.test.ts`
Expected: FAIL；新函数/配置字段缺失。

- [ ] **Step 3: 实现指标、runner、LOD gate**

实现要点：
- `tree-score-metrics.js`：`bboxNormalizedMaskIoU` 用 `maskStats` 取/接收 bbox；空 bbox 或 count=0 返回 0；每个输出像素 `(ox,oy)` 中心映射回源 bbox，取最近邻 mask；两个 64×64 数组求交并。`branchZoneStats` 汇总权重取 `branches`，`spacingMean` 用 `(last.y-first.y)/(n-1)`（n<2 返回 0）。
- `tree-score.js`：相机列表加 `back`（`center + (0,0,-1000)`，up=(0,1,0)，正交同 front，`worldPerPixel` 同 front）；把每个视图的 `ls.bbox` 复制为 `metrics.leafMaskBBox`；返回 `views.back`；不改 `card/leaf/bark/class` pass 逻辑。`lib/tree-score.js` 的 `result.build` 已含 `spruceTopology`，保持传递。
- `scripts/spruce-score.mjs`：`worst` 视图数组加 `back`；`valuesOf` 加 `spruceZones = branchZoneStats(m.spruce.tierDetails)` 和比值；`summaryRows` 加分区行与球果数量（report）；逐 seed 云杉表加 top/base 枝长与俯仰、coneCount；`verdict` 计数加新阈值项；`metrics.json` 保留 `build.spruceTopology`。
- `scripts/spruce-lod-gate.mjs`：
  - 读取 `spruce.config.json`，对每个 seed 启动页面（`?species=spruce&seed=${seed}&lod=${lod}`），注入 `tree-score.js`，以 `{ targetHeight, res, previewRes }` 调用 `__treeScore`；
  - 取 `views.front` / `views.top` 的 `leaf`（叶片 mask PNG）与 `metrics`；在页面内 `page.evaluate` 把 `leaf` data URL 画到 canvas 读回 `{ width, height, mask: Uint8Array }`（同一 `res=512`），用 `metrics.leafMaskBBox` 作 bbox；只使用 `leaf` mask 计算 L1/L2 相对 L0 的 front/top `bboxNormalizedMaskIoU`、可见叶覆盖率比（`visibleLeafCoverage`）、bbox 宽高比差；`card` 不参与判定；逐项按 `lodChecks` 初始目标判 `pass/fail`，同时用 `lodFloors` 校验实际阈值不低于硬底线（阈值取 `max(lodChecks, lodFloors)` 语义：IoU/覆盖下限取较大者、上限/偏差取较小者），突破底线直接配置错误 fail；写 JSON 与 Markdown；全部通过 exit 0，否则 1。`package.json` 加 `"score:spruce:lod": "node scripts/spruce-lod-gate.mjs"`。
  - `spruce.config.json` 更新阈值、`lodChecks` 与 `lodFloors`；`spruce-score.mjs` 报告元数据注明 `referenceSpec` 与新标签；`tests/spruce-reference.test.ts` 增加 `lodFloors` 断言。
- `docs/spruce-scoring.md` 的用法/口径在 Task 7 改，不在本任务混入。

- [ ] **Step 4: 跑测试确认通过（不跑全量浏览器基线）**

Run: `node node_modules/vitest/vitest.mjs run tests/tree-score-metrics.test.ts tests/spruce-reference.test.ts`
Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add lib/tree-score.js lib/tree-score-metrics.js spruce.config.json scripts/spruce-score.mjs scripts/spruce-lod-gate.mjs package.json tests/tree-score-metrics.test.ts tests/spruce-reference.test.ts
git commit -m "feat(spruce): add back view, zone metrics and LOD silhouette gate"
```

---

### Task 7: 全量基线、校准、文档与视觉验收

**Files:**
- Modify: `spruce.config.json`（仅当 5-seed 基线需要校准图像类 provisional 阈值；几何/结构目标不动，LOD 阈值不得低于 `lodFloors`）
- Modify: `tests/spruce-reference.test.ts`（仅当阈值按实测校准后同步断言）
- Modify: `docs/spruce-scoring.md`
- Modify: `docs/asset-species.md`
- 生成（gitignored）：`scoring-spruce/` 报告与图片

**Interfaces:**
- Consumes: 前 6 个任务的全部接口与运行脚本。
- Produces: `scoring-spruce/report.md`（5 seeds L0 新规格）、`scoring-spruce/lod-report.md`（LOD gate）、特写与四视图截图证据（仅本地/说明引用）。

- [ ] **Step 1: 全量自动化**

Run:
```bash
node node_modules/vitest/vitest.mjs run
node node_modules/typescript/bin/tsc --noEmit
```
Expected: 全部测试通过，typecheck 0 error。

- [ ] **Step 2: 跑 LOD0 5-seed 基线（全分辨率）**

启动本地服务（PowerShell 执行策略下用 `node scripts/serve.mjs`，不要依赖 `npm.ps1`），然后：
```bash
node scripts/spruce-score.mjs --res 2048
```
Expected: 生成 `spruce/seed-{1,7,42,20261105,99}/color/{front,side,back,top,quarter}.png`、mask 与 `metrics.json`；无页面异常；所有 seed 的预算/冠比/轮生/分区 provisional 门禁通过；暗叶 ≤ 20%；报告无加权总分。

- [ ] **Step 3: 跑 LOD 轮廓门禁**

```bash
node scripts/spruce-lod-gate.mjs
```
Expected: 5 seeds × LOD1/L2 按 `lodChecks` 初始目标通过。若实测略低于目标，只能在校准边界内调整 `lodChecks`：仍须满足 `lodFloors` 硬底线（front IoU L1≥0.50/L2≥0.35；top IoU L1≥0.40/L2≥0.25；覆盖比 L1≥0.45/L2≥0.30；bbox 偏差 L1≤20%/L2≤25%），并且必须先在 5-seed contact sheet 上确认 L1/L2 是同一锥形云杉。低于底线或画面仍是横条/细柱/树桩时只能改几何，不能改阈值。

- [ ] **Step 4: 人工视觉验收（固定 `seed=20261105` 与 5-seed 拼图）**

检查并记录：
- 四视图：狭圆锥、层叠饱满、下部枝长略下垂、上部短而上举、树尖无裸杆；俯视有自然不对称与空隙，不是规则辐条；正面/侧面/背面不是镜像。
- LOD 对比：L0/L1/L2 同 seed 并排仍是同一棵锥形云杉；没有横杆、细柱、独立树桩。
- 特写：`branchInset` 完整含主干连接处到枝梢，能看到一级→二级枝、叶簇、球果；`leafInset` 显示交叉叶簇体积与蓝绿→深绿；`trunkInset` 显示根颈外扩与灰褐鳞片树皮。
- 对照 `assets/reference/trees/picea-asperata/picea-asperata-4view.png`：针叶长度/密度、球果下垂、树皮鳞片、四段比例；记录仍存在但可接受的人工复核差异。

- [ ] **Step 5: 更新文档并提交**

`docs/spruce-scoring.md` 更新：Picea asperata 规格路径、back 视图、新阈值、`score:spruce:lod` 用法、5-seed 基线表（日期、中位数/min–max/worst、通过/失败 seed）与人工复核记录、已知限制（参考板为生成图、LOD IoU 为 provisional/校准后状态）。`docs/asset-species.md` 把 `spruce` 名称/参考说明更新为中国云杉（Picea asperata）验收，仍标注 experimental。

```bash
git add spruce.config.json tests/spruce-reference.test.ts docs/spruce-scoring.md docs/asset-species.md
git commit -m "docs(spruce): record Picea asperata baseline and scoring thresholds"
```

---

## Self-Review Notes

- Spec 覆盖：规格/非目标/约束在 Global Constraints 与 Tasks 1–7 全覆盖；LOD 轮廓门禁在 Task 5（几何）与 Task 6（渲染 leaf mask）双层验证；贴图/特写在 Task 4；评分/文档在 Task 6–7。
- 类型一致性：`buildSpruceLayout` 输出 `layoutSignature` 在 Task 2 定义、Task 5 消费；`tierDetails`（实际生成后测量）在 Task 3 定义、Task 6 `branchZoneStats` 消费；`sprigAtlasCellsUsed`/`sprigCardCount`/`mats.spruceBough` 在 Task 4 定义并消费；`leafMaskBBox` 在 Task 6 `tree-score.js` 定义并供 LOD gate 消费。
- 未定值处理：`lodChecks`/`lodFloors` 与分区阈值初值已固定；Task 7 只校准图像类 provisional 阈值且在硬底线内，几何/结构目标不靠改阈值过关，不用加权总分。
