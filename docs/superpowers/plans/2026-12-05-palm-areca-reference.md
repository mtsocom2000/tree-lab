# 棕榈 / 槟榔 按参考图重做 Implementation Plan

> 本计划已被 [`docs/palm-species-lock.md`](../../palm-species-lock.md) 和当前代码取代。计划中的旧叶数、物种参数与形态说法不再适用；不要按下方历史任务清单执行。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让 `palm`（Trachycarpus fortunei）与 `areca_palm`（Areca catechu）的程序化几何读出参考图的形态与结构。

**Architecture:** 只改 `lib/tree-archetypes.js` 里 `buildPalmFan` / `buildArecaPalm` 两个 builder 的几何与顶点色；叶片、冠轴、果串都进 `leaf` 槽（预览用 `mats.palmblade`，只吃顶点色），树干与环痕留在 `bark` 槽。测试用 Node 侧几何量测（叶包围盒、顶点色分类），不看渲染。

**Tech Stack:** three ^0.187（BufferGeometry + 顶点色）、vitest、预览页 `index.html?species=…&seed=…`

**Spec:** `docs/superpowers/specs/2026-12-05-palm-areca-reference-design.md`

## Global Constraints

- 不改 `lib/tree-species.manifest.js` / `.json` 的数值、不改 `SPECIES` 的 `dimensions` 范围、不改其它树种、不改 `lib/tree-textures.js`。
- 三角面预算：palm L0 ≤ 12000 / L1 ≤ 1200；areca_palm L0 ≤ 10000 / L1 ≤ 1200（L2 走 `buildLegacyProxy`，不动）。
- `lib/tree-archetypes.js` 工作区里已有未提交改动（扇叶张开角与裂片长短起伏），保留并在其上改。
- L1 只减叶数/裂片数，结构不变。

## Review Focus

- 随机种子与变体：每个断言都跑 3 变体 × seed 1–4，不能只在 seed=7 成立。
- L1 档：面数必须真的 ≤ 1200，否则 `tree-adapter` 会在场景里抛错。
- 叶片材质是 `DoubleSide` + 顶点色：老叶裙与果串的颜色必须靠顶点色区分（褐色 / 橙红），不能靠贴图。

---

### Task 1: 棕榈（Trachycarpus）扇叶冠、老叶裙、树干

**Files:**
- Create: `tests/palm.test.ts`
- Modify: `lib/tree-archetypes.js`（`buildPalmFan`，约 1729–1836；`build()` 里 palm 的 bark 顶点色，约 2139）
- Modify: `docs/palm-species-lock.md`（叶柄/扇径/裂片数口径）

**Interfaces:**
- Consumes: `A.build(speciesId, variant, seed, lod)` → `{ bark, leaf, height, crownRadius, tris }`（`bark`/`leaf` 为 `THREE.BufferGeometry`，带 `position` 与 `color` 属性）。
- Produces: 无（Task 2 不依赖 Task 1）。

- [ ] **Step 1: 写失败的测试**

`tests/palm.test.ts`：照 `tests/tree-crown.test.ts` 的 `beforeAll` 载入 `tree-primitives.js` → `tree-crown.js` → `tree-archetypes.js`，取 `DioramaArchetypes.create(THREE)`。

```ts
it('棕榈：冠成球形，不是水平圆盘', () => {
  for (let v = 0; v < 3; v++) for (let seed = 1; seed <= 4; seed++) {
    const s = leafStats(A.build('palm', v, seed, 0));
    const ratio = s.height / (2 * s.maxR);          // 叶包围盒高 / 冠径
    expect(ratio, `v${v} seed=${seed}`).toBeGreaterThanOrEqual(0.55);
    expect(ratio, `v${v} seed=${seed}`).toBeLessThanOrEqual(1.4);
  }
});

it('棕榈：老叶裙垂在绿冠之下', () => {
  for (let v = 0; v < 3; v++) for (let seed = 1; seed <= 4; seed++) {
    const s = leafStats(A.build('palm', v, seed, 0));
    expect(s.greenMinY - s.brownMinY, `v${v} seed=${seed}`).toBeGreaterThanOrEqual(0.5);
  }
});

it('棕榈：L0/L1 不超 manifest 预算', () => {
  expect(A.build('palm', 0, 7, 0).tris).toBeLessThanOrEqual(12000);
  expect(A.build('palm', 0, 7, 1).tris).toBeLessThanOrEqual(1200);
});
```

`leafStats(out)` 遍历 `out.leaf` 的 `position` 与 `color`：返回 `{ height: maxY - minY, maxR: max hypot(x,z), greenMinY: g > r 的顶点最小 y, brownMinY: r > g 的顶点最小 y }`。

- [ ] **Step 2: 跑测试确认失败**

Run: `npx vitest run tests/palm.test.ts`
Expected: 前两条 FAIL（当前冠高/冠径约 0.2；老叶与绿叶同高）。

- [ ] **Step 3: 实现 `buildPalmFan`**

按参考图：

- 绿叶 12 片（L1 8 片）。第 i 片（f = i/(n-1)）的叶柄仰角 `elev = lerp(72°, -20°, f) + range(-8°, 8°)`，方位角 `a = i * 2.399963 + range(-0.25, 0.25)`（黄金角）。
- 叶柄长 `range(0.75, 1.0)` m，从冠轴表面（`trunkR * 1.25`）出发到扇心；绿色，进 `leafB`（`addTaperedSegment(leafB, …)`，半径 `trunkR*0.22 → trunkR*0.08`）。
- 扇叶半径 `range(0.45, 0.60)` m；扇面 `span = Math.PI * 1.5`（270°），缺口 90° 朝叶柄来的方向；裂片数 L0 = 40、L1 = 28、老叶 28；裂片半角宽 `step * 0.30`（窄剑形，留缝）；保留工作区里已有的 `shape`/`wave` 长短起伏。
- 扇面法线：扇面所在平面由 `side`（水平切向）与 `forward`（叶柄方向）张成，`forward = 沿叶柄方向`（不再固定 0.86 水平 + up 混合），这样上举的叶面朝外、下垂的叶面朝下。
- 老叶裙 8 片（L0）：扇心在冠顶下方 `range(0.35, 1.15)` m、离轴 `trunkR * range(1.2, 1.8)`，`forward` 指向正下偏外（仰角 `-72° ~ -85°`），半径 `range(0.50, 0.70)`，颜色 `{ r: 0.38, g: 0.27, b: 0.12 }`，不加叶柄。
- 环状叶痕：间距约 0.14 m（`nRing = Math.round(H / 0.14)`，u 从 0.06 到 0.86），颜色 `{ r: 0.52, g: 0.45, b: 0.37 }`。
- `build()` 里 palm 的 bark 顶点色改为 `{ r: 0.78, g: 0.70, b: 0.62 }`（`palmBarkTex` 已是棕色，原来 0.30/0.24/0.16 乘完近黑）。

- [ ] **Step 4: 跑测试确认通过**

Run: `npx vitest run tests/palm.test.ts`
Expected: 3 条 PASS。

- [ ] **Step 5: 目视对照参考图**

打开 `http://127.0.0.1:4100/index.html?species=palm&seed=7`（`npm run serve` 已在 4100 端口）截四视图。
Expected: 冠成球形、叶片姿态各异；老叶贴干下垂成裙；叶柄可见且止于缺口；树干深褐、环痕连续可读。

- [ ] **Step 6: 同步 `docs/palm-species-lock.md`**

把 palm 的"单叶叶展 0.5–0.7 m / 叶柄 0.6–1.0 m / 裂片 30–50"改为按参考图取值：叶柄 0.75–1.0 m、扇叶半径 0.45–0.60 m（冠径 2.8 m 反推）、裂片 40 条、扇面 270° + 缺口 90°，并注明依据是 `reference/Trachycarpus_fortunei-palm-reference.png`。

- [ ] **Step 7: 提交**

```bash
git add tests/palm.test.ts lib/tree-archetypes.js docs/palm-species-lock.md
git commit -m "fix(palm): 按参考图重做扇叶冠姿态、老叶裙与树干环痕"
```

---

### Task 2: 槟榔（Areca）羽叶、冠轴、果串、树干

**Files:**
- Modify: `tests/palm.test.ts`（追加槟榔断言）
- Modify: `lib/tree-archetypes.js`（`buildArecaPalm`，约 1839–1946；`build()` 里 areca 的 bark 顶点色，约 2144）

**Interfaces:**
- Consumes: 同 Task 1 的 `A.build` / `leafStats`。
- Produces: 无。

- [ ] **Step 1: 写失败的测试**

追加到 `tests/palm.test.ts`：

```ts
it('槟榔：小叶 30–50 对（按面数反推）', () => {
  for (let v = 0; v < 3; v++) for (let seed = 1; seed <= 4; seed++) {
    const out = A.build('areca_palm', v, seed, 0);
    const leafTris = out.leaf.getAttribute('position').count / 3;
    // 10 片复叶 × 30 对 × 2 侧 × 2 三角 = 1200 是下限
    expect(leafTris, `v${v} seed=${seed}`).toBeGreaterThanOrEqual(1200);
  }
});

it('槟榔：有绿色冠轴与橙红果串', () => {
  for (let v = 0; v < 3; v++) for (let seed = 1; seed <= 4; seed++) {
    const out = A.build('areca_palm', v, seed, 0);
    expect(countVerts(out.leaf, (p, c) => c.g > c.r + 0.08 && p.y > 0.85 * out.height && Math.hypot(p.x, p.z) < 0.25), `冠轴 v${v} seed=${seed}`).toBeGreaterThanOrEqual(24);
    expect(countVerts(out.leaf, (p, c) => c.r > 0.55 && c.g < 0.5 && c.b < 0.25), `果串 v${v} seed=${seed}`).toBeGreaterThanOrEqual(20);
  }
});

it('槟榔：L0/L1 不超 manifest 预算', () => {
  expect(A.build('areca_palm', 0, 7, 0).tris).toBeLessThanOrEqual(10000);
  expect(A.build('areca_palm', 0, 7, 1).tris).toBeLessThanOrEqual(1200);
});
```

`countVerts(geo, pred)` 遍历 `position`/`color`，对每个顶点调 `pred({x,y,z}, {r,g,b})` 计数。

- [ ] **Step 2: 跑测试确认失败**

Run: `npx vitest run tests/palm.test.ts`
Expected: 前两条 FAIL（小叶 17 对 ⇒ 叶面数不足；无冠轴与果串顶点色）。

- [ ] **Step 3: 实现 `buildArecaPalm`**

按参考图：

- 树干 ctrl 顶端降到 `H * 0.88`；冠轴是一段平滑绿色圆柱进 `leafB`：`addSweptTube(leafB, [trunkTop, 冠轴中点, 冠轴顶], trunkR * 1.16, trunkR * 1.02, 8, green, 4)`，长度 `range(0.9, 1.2)` m，颜色 `{ r: 0.34, g: 0.52, b: 0.20 }`。
- 复叶 10 片（L1 6 片），方位角黄金角 + 抖动；叶柄自冠轴上半段抽出（进 `leafB`，绿色），叶轴（rachis）也进 `leafB`，颜色比小叶略浅。
- 单叶长度 `range(1.0, 1.5)` m（L1 × 1.25）；整叶拱形：起点上扬、末段下垂（保留现有三次贝塞尔，把 p1 抬高、p3 压低）。
- 小叶对数 L0 = 40、L1 = 12；小叶狭长披针形：宽 `len * 0.10`，尖端收窄（`w * 0.35`）；**下垂**：方向 y 分量 `-0.22 - 0.20 * t`（越靠叶梢越垂）。
- 果串（L0）：冠轴下方 1 串 = 3 根果序，每根从冠轴基部向外下方垂 `range(0.35, 0.55)` m，每根 8 粒小果；小果是橙红 `{ r: 0.85, g: 0.36, b: 0.12 }` 的小菱形（两片交叉 quad），果序梗 `{ r: 0.45, g: 0.42, b: 0.18 }`。
- 环痕：间距约 0.35 m 的浅色环带，颜色 `{ r: 0.95, g: 0.90, b: 0.80 }`（参考图 ① 是灰褐干上的浅色环）。
- `build()` 里 areca 的 bark 顶点色改为 `{ r: 0.80, g: 0.76, b: 0.70 }`。

- [ ] **Step 4: 跑测试确认通过**

Run: `npx vitest run tests/palm.test.ts`
Expected: 全部 PASS。

- [ ] **Step 5: 目视对照参考图**

打开 `http://127.0.0.1:4100/index.html?species=areca_palm&seed=7` 截四视图。
Expected: 8–12 片拱形羽叶、冠幅接近 2.8 m；小叶成对密排、下垂；冠轴明显绿色；冠轴下方有橙红果串；树干灰褐细平滑、浅色环痕。

- [ ] **Step 6: 全量回归**

Run: `npm test` 然后 `npm run typecheck`
Expected: 全部 PASS，无类型错误。

- [ ] **Step 7: 提交**

```bash
git add tests/palm.test.ts lib/tree-archetypes.js
git commit -m "fix(areca): 按参考图重做羽叶密度、绿色冠轴、果串与树干"
```
