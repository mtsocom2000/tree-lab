# 橡树生长驱动骨架 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把橡树 L0 从“环带落点 → 反推枝”改成“逐段生长 + 逐段软裁切”，让 `?skeleton=1` 四视图读成低分叉、粗短主枝、中段分叉、末梢短密的冬态橡树。

**Architecture:** 在 `lib/tree-crown.js` 内加 `growOak(profile, rnd, H)`：每段先 `clipSegment` 再决定是否 push/分叉，没有事后整树裁切。橡树 L0 直接按最终冠坐标建模，跳过现有的叶片极值归一（`s=kyTop=ky=1`）。叶仍先挂 L4 临时球，Task 2 再沿 L5 小枝贴叶。

**Tech Stack:** JavaScript + three.js；vitest；Playwright 截图。

**Spec:** `docs/superpowers/specs/2026-12-06-oak-growth-skeleton-design.md`

## Global Constraints

- 只改 `crown_oak` L0；L1/L2、香樟、白桦、其它树种顶点逐位不变。
- 橡树 L0 的骨架/叶/诊断全在最终坐标；不跑叶片极值归一。
- 总卡数 15,000–25,000；L0 总面数 ≤ manifest `triByLod["0"]`（500,000）。
- 不改材质/贴图/受光/颜色/UI；确定性：(species,variant,seed,lod) 两次一致。
- 提交前缀：`feat(oak):` / `test(oak):` / `docs(oak):`。

## Review Focus

- **裁切后在原处留后代**：必须先裁当前段、再决定 push/分叉；任务 1 断言 `orphanSegments=0`，`clippedShare` 分母是尝试段。
- **坐标混用**：橡树 L0 跳过归一后，所有诊断/裁切/测试都在最终坐标；任务 1 断言 `forkY/H` 与 `growth.tips` 的 `rRatio` 都在最终单位下成立。
- **分叉角被向性带出界**：子枝方向先做 25–50° 旋转，再叠 `outward/up`；任务 1 断言最终夹角 20–55°。
- **L4→L5 长度比**：通用弧长比只查 L1–L4；L5 单独 0.20–0.70 m。
- **叶球冠比**：Task 1 临时球 0.75 m 可能让冠比落到 0.96–0.98；只调叶球半径，不回写骨架。

---

### Task 1: 生长骨架 + 逐段软裁切

**Files:**
- Modify: `lib/tree-crown.js`（橡树 L0 主枝块；归一段；`oakTop` 诊断）
- Test: `tests/tree-crown.test.ts`

**Interfaces:**
- Consumes: `V`、`addTube`、`shade`、`rnd`、`H`、`Rmax`、`leanDir`、`barkB`、`barkBase`、`nodes`。
- Produces（Task 2 与测试使用）:
  - `build()` 的 `oakTop.growth`：
    ```ts
    {
      forkY: number; primaryCount: number;
      terminalCount: number; twigCount: number; maxDepth: number;
      attemptedSegments: number; clippedSegments: number; clippedShare: number;
      orphanSegments: number;
      maxSegLenByLevel: number[];       // index 1..4，米
      angles: number[];                 // 度，L2..L4 子枝对父切线
      lenRatios: number[];              // childArc / parentArc，L2..L4
      radiusRatios: number[];           // childBase / parentAtFork，L2..L4
      primaryPitches: number[];         // 度，相对水平
      twigLens: number[];               // 米，裁切后
      tips: Array<{ x,y,z, r, yRatio, rRatio }>;
      maxTipOutside: number;            // 米
    }
    ```
  - `oakTop.tips` = L4 节点（最终坐标），供临时叶球和 Task 2 使用。
  - `oakTop.leaderAngles / leaderAzimuths / leaderReaches / leaderTopRatio / leaderStartSpread` 从 4 根 L1 生成。

- [ ] **Step 1: 写失败测试**

在 `tests/tree-crown.test.ts` 删除 `describe('橡树椭圆包络骨架')` 整块，换成：

```ts
describe('橡树生长骨架', () => {
  const CAP = [0, 0.13, 0.09, 0.06, 0.045];
  it('低分叉、4 主枝、弧长/分叉角/半径递减都在界内', () => {
    for (const seed of [1, 7, 42, 111]) {
      const out = A.build('crown_oak', 0, seed, 0);
      const g = (out as any).oakTopology.growth;
      const H = out.height as number;
      expect(g, `seed=${seed} growth`).toBeTruthy();
      expect(g.forkY / H, `seed=${seed} 分叉高`).toBeGreaterThanOrEqual(0.32);
      expect(g.forkY / H, `seed=${seed} 分叉高`).toBeLessThanOrEqual(0.38);
      expect(g.primaryCount, `seed=${seed} 主枝数`).toBe(4);
      expect(g.maxDepth, `seed=${seed} 深度`).toBeLessThanOrEqual(5);
      expect(g.terminalCount, `seed=${seed} L4 末梢`).toBeGreaterThanOrEqual(70);
      expect(g.terminalCount, `seed=${seed} L4 末梢`).toBeLessThanOrEqual(100);
      expect(g.twigCount, `seed=${seed} L5 小枝`).toBeGreaterThanOrEqual(140);
      expect(g.twigCount, `seed=${seed} L5 小枝`).toBeLessThanOrEqual(300);
      expect(g.orphanSegments, `seed=${seed} 孤儿段`).toBe(0);
      expect(g.clippedShare, `seed=${seed} 裁切比例`).toBeLessThanOrEqual(0.10);
      for (let l = 1; l <= 4; l++) {
        expect(g.maxSegLenByLevel[l] || 0, `seed=${seed} L${l} 单段`).toBeLessThanOrEqual(CAP[l]! * H + 1e-6);
      }
      for (const a of g.angles) {
        expect(a, `seed=${seed} 分叉角=${a.toFixed(1)}°`).toBeGreaterThanOrEqual(20);
        expect(a, `seed=${seed} 分叉角=${a.toFixed(1)}°`).toBeLessThanOrEqual(55);
      }
      for (const r of g.lenRatios) {
        expect(r, `seed=${seed} 弧长比=${r.toFixed(2)}`).toBeGreaterThanOrEqual(0.45);
        expect(r, `seed=${seed} 弧长比=${r.toFixed(2)}`).toBeLessThanOrEqual(0.78);
      }
      for (const r of g.radiusRatios) {
        expect(r, `seed=${seed} 半径比=${r.toFixed(2)}`).toBeGreaterThanOrEqual(0.55);
        expect(r, `seed=${seed} 半径比=${r.toFixed(2)}`).toBeLessThanOrEqual(0.80);
      }
      for (const p of g.primaryPitches) {
        expect(p, `seed=${seed} 主枝 pitch=${p.toFixed(1)}°`).toBeGreaterThanOrEqual(35);
        expect(p, `seed=${seed} 主枝 pitch=${p.toFixed(1)}°`).toBeLessThanOrEqual(55);
      }
      for (const l of g.twigLens) {
        expect(l, `seed=${seed} L5 长=${l.toFixed(2)}m`).toBeGreaterThanOrEqual(0.20);
        expect(l, `seed=${seed} L5 长=${l.toFixed(2)}m`).toBeLessThanOrEqual(0.70);
      }
      expect(g.maxTipOutside, `seed=${seed} 越界`).toBeLessThanOrEqual(0.08 * out.crownRadius);
    }
  });

  it('径向剪影单调，顶部 ≥0.94H', () => {
    for (const seed of [1, 7, 42, 111]) {
      const out = A.build('crown_oak', 0, seed, 0);
      const g = (out as any).oakTopology.growth;
      const bins = new Array(20).fill(0);
      for (const t of g.tips) {
        if (t.yRatio < 0.55) continue;
        const k = Math.min(19, Math.floor(t.rRatio * 20));
        bins[k] = Math.max(bins[k], t.yRatio);
      }
      const filled = bins.map((v, k) => [k, v] as const).filter(([, v]) => v > 0);
      expect(Math.max(...bins), `seed=${seed} 冠顶`).toBeGreaterThanOrEqual(0.94);
      for (let i = 1; i < filled.length; i++) {
        expect(filled[i]![1], `seed=${seed} 径向外弹 bin${filled[i]![0]}`)
          .toBeLessThanOrEqual(filled[i - 1]![1] + 0.04);
      }
    }
  });
});
```

`describe('橡树合轴拓扑与叶簇挂载')` 改为只保留主枝与叶簇：

- `leaderAngles` 区间改 `[35, 55]`；`leaderTopRatio` 改 `[0.56, 0.66]`；
- 删除 `childAngles`、`clusterScatterShare`、`archCount`、`archTipYRatio`；
- 保留 `leaderAzimuths` 间隔、`leaderReaches`、`leaderStartSpread`、`coarseLeafCards`、`tipClusterRadius`、`cardSize`。

- [ ] **Step 2: 运行确认失败**

Run: `node node_modules/vitest/vitest.mjs run tests/tree-crown.test.ts`
Expected: FAIL，`oakTopology.growth` 为 `undefined`。

- [ ] **Step 3: 实现 `growOak`**

在 `build()` 内、`const nodes = []` 之后加入局部函数。关键算法：

```js
const growOak = (forkY, leanDir, baseX, baseZ) => {
  const segments = [], branches = [], terminals = [];
  const stats = { attemptedSegments: 0, clippedSegments: 0, orphanSegments: 0,
    maxSegLenByLevel: [0,0,0,0,0], angles: [], lenRatios: [], radiusRatios: [],
    primaryPitches: [], twigLens: [] };
  const CAP_H = [0, 0.13, 0.09, 0.06, 0.045, 0];
  const ARC_H = [0, 0.42, 0.25, 0.135, 0.07, 0];
  const MIN_LEN = [0, 0.25, 0.25, 0.25, 0.25, 0.20];
  const rLeaf = (y) => { const t = Math.max(-1, Math.min(1, (y / H - 0.56) / 0.44));
    return Rmax * Math.sqrt(Math.max(0, 1 - t * t)); };
  const rLimit = (y, level) => Math.max(0, rLeaf(y) - (level === 5 ? 0.45 : 0.95));

  // 沿 dir 从 a 走 len；超界时解 |a.xz + t·d.xz| = limit 的二次方程，缩短不转向
  const clip = (a, dir, len, level) => {
    const b = V.add(a, V.mul(dir, len));
    if (b.y < 0.30 * H) return { len: 0, clipped: false };
    const lim = rLimit(b.y, level);
    const r = Math.hypot(b.x, b.z);
    if (r <= lim + 1e-9) return { len, clipped: false };
    const ax = a.x, az = a.z, dx = dir.x, dz = dir.z;
    const A = dx * dx + dz * dz, B = 2 * (ax * dx + az * dz), C = ax * ax + az * az - lim * lim;
    const disc = Math.max(0, B * B - 4 * A * C);
    const t = A > 1e-9 ? (-B + Math.sqrt(disc)) / (2 * A) : 0;
    return { len: Math.max(0, Math.min(len, t)), clipped: true };
  };

  const bend = (dir, p, level) => {
    const rad = Math.hypot(p.x, p.z);
    const out = rad > 1e-4 ? { x: p.x / rad, y: 0, z: p.z / rad } : { x: 0, y: 0, z: 0 };
    const up = p.y / H < 0.55 ? -0.04 : 0.06;
    return V.norm(V.add(dir, V.add(V.mul(out, 0.10), { x: 0, y: up, z: 0 })));
  };

  const forkDir = (dir, p, sideSign) => {
    const rad = Math.hypot(p.x, p.z);
    const side = rad > 1e-4
      ? V.norm(V.cross(dir, { x: 0, y: 1, z: 0 }))
      : V.norm({ x: Math.cos(leanDir), y: 0, z: Math.sin(leanDir) });
    const ang = (25 + 25 * rnd()) * Math.PI / 180;
    const out = rad > 1e-4 ? { x: p.x / rad, y: 0, z: p.z / rad } : side;
    const up = p.y / H < 0.55 ? -0.03 : 0.06;
    return V.norm(V.add(V.add(V.mul(dir, Math.cos(ang)), V.mul(side, Math.sin(ang) * sideSign)),
      V.add(V.mul(out, 0.06), { x: 0, y: up, z: 0 })));
  };

  const addBranch = (a, dir, arcLen, radius, level, parentId) => {
    const nSeg = Math.max(2, Math.ceil(arcLen / (CAP_H[level] * H)));
    const segLen = arcLen / nSeg;
    const pts = [a], rads = [radius];
    let p = a, d = dir, r = radius;
    const forks = level === 1 ? [1, nSeg - 1] : level === 2 ? [1, nSeg - 1] : [1];
    for (let i = 1; i <= nSeg; i++) {
      stats.attemptedSegments++;
      const c = clip(p, d, segLen, level);
      if (c.len < MIN_LEN[level]) break;
      const b = V.add(p, V.mul(d, c.len));
      const r1 = r * (level === 1 ? 0.80 : 0.78);
      const id = segments.length;
      segments.push({ a: { ...p }, b: { ...b }, r0: r, r1, level, parentId,
        clipped: c.clipped });
      branches.push({ points: [{ ...p }, { ...b }], radii: [r, r1], level });
      stats.maxSegLenByLevel[level] = Math.max(stats.maxSegLenByLevel[level], c.len);
      if (c.clipped) stats.clippedSegments++;
      pts.push(b); rads.push(r1);

      if (level < 4 && forks.includes(i)) {
        const nKids = level === 1 ? 2 : level === 2 ? (i === forks[0] ? 2 : 1) : 1 + (rnd() < 0.5 ? 1 : 0);
        for (let k = 0; k < nKids; k++) {
          const cd = forkDir(d, b, k === 0 ? 1 : -1);
          const angle = Math.acos(Math.max(-1, Math.min(1,
            cd.x * d.x + cd.y * d.y + cd.z * d.z))) * 180 / Math.PI;
          stats.angles.push(angle);
          const childArc = Math.min(ARC_H[level + 1] * H, arcLen * (0.55 + 0.17 * rnd()));
          stats.lenRatios.push(childArc / arcLen);
          stats.radiusRatios.push(r1 / r);
          const cid = addBranch(b, cd, childArc, r1 * (0.62 + 0.13 * rnd()), level + 1, id);
          if (cid < 0) stats.orphanSegments++;
        }
      }

      p = b; r = r1;
      if (i < nSeg) d = bend(d, p, level);
    }
    if (level === 4) {
      const twigs = [];
      const nT = 2 + (rnd() < 0.5 ? 1 : 0);
      for (let k = 0; k < nT; k++) {
        const td = forkDir(d, p, k % 2 === 0 ? 1 : -1);
        const want = 0.40 + 0.30 * rnd();
        const c = clip(p, td, want, 5);
        if (c.len < MIN_LEN[5]) continue;
        const b = V.add(p, V.mul(td, c.len));
        const id = segments.length;
        segments.push({ a: { ...p }, b: { ...b }, r0: 0.0012 * H, r1: 0.0006 * H,
          level: 5, parentId, clipped: c.clipped });
        branches.push({ points: [{ ...p }, { ...b }], radii: [0.0012 * H, 0.0006 * H], level: 5 });
        stats.twigLens.push(c.len);
        if (c.clipped) stats.clippedSegments++;
        twigs.push([{ ...p }, { ...b }]);
      }
      terminals.push({ p: { ...p }, dir: { ...d }, id: parentId, twigs });
    }
    return segments.length - 1;
  };

  // 4 根 L1：pitch 42–52°，方位 90° 间隔
  for (let i = 0; i < 4; i++) {
    const az = leanDir + i * Math.PI / 2 + (rnd() - 0.5) * 0.35;
    const pitch = (42 + 10 * rnd()) * Math.PI / 180;
    const start = { x: baseX + Math.cos(az) * 0.015 * H, y: forkY + (rnd() - 0.5) * 0.01 * H,
      z: baseZ + Math.sin(az) * 0.015 * H };
    const dir = { x: Math.cos(az) * Math.cos(pitch), y: Math.sin(pitch), z: Math.sin(az) * Math.cos(pitch) };
    stats.primaryPitches.push(pitch * 180 / Math.PI);
    addBranch(start, dir, ARC_H[1] * H * (0.95 + 0.10 * rnd()),
      0.0112 * H, 1, -1);
  }
  stats.terminalCount = terminals.length;
  stats.twigCount = stats.twigLens.length;
  stats.clippedShare = stats.clippedSegments / Math.max(1, stats.attemptedSegments);
  stats.maxDepth = 5;
  stats.tips = terminals.map((t) => ({ x: t.p.x, y: t.p.y, z: t.p.z,
    r: Math.hypot(t.p.x, t.p.z), yRatio: t.p.y / H, rRatio: Math.hypot(t.p.x, t.p.z) / Rmax }));
  stats.maxTipOutside = Math.max(0, ...stats.tips.map((t) => t.r - (rLeaf(t.y) - 0.95)));
  return { segments, branches, terminals, stats };
};
```

实现时把 `branches` 逐根 `addTube`（L1 7 边、L2 6、L3 5、L4 4、L5 3）；只把 L4 的 `terminals` push 到 `nodes` 并标 `fine`。L1 的末端/起枝高/半径写回 `oakTop.leader*`。

- [ ] **Step 4: 橡树 L0 跳过归一**

在 `build()` 归一段：

- 若 `Pf.oak && !L1`：直接 `crownRadiusH = Rmax`，`leaderDiameter = 2 * 0.0112 * H * (leaderWeightSum / 4)`，`oakTop.clusterRadius = 0.75`；**不**执行 `s/kyTop/ky`、叶片补偿、bark 映射。
- 其它树种/橡树 L1 保持现有归一段。
- 橡树 L0 的 `forkY` 用 `H * (0.34 + 0.01 * (rnd() - 0.5))`；L1 仍用 `Pf.fork`，不动。

- [ ] **Step 5: 临时叶球**

橡树 L0 叶块保持 Task 1 的 0.75 m 球（`nSprig = round(24000 / fineNodes.length)`），只把 `fineNodes` 换成 L4 末梢；`oakTop.tipClusterRadius = 0.75`。

- [ ] **Step 6: 运行测试**

Run: `node node_modules/vitest/vitest.mjs run tests/tree-crown.test.ts`
Expected: PASS。若 `terminalCount` 不在 70–100，调 L2/L3 的子数（`nKids`）或 `ARC_H`，不要改角度/裁切规则。

- [ ] **Step 7: 截图**

Run: `npm run dev`（4100）
Playwright 打开 `?species=crown_oak&seed=1|7|42&skeleton=1&refs=0`，截图到 `docs/superpowers/screenshots/oak-growth-skeleton-{seed}.png`。
Expected: 0.34H 低分叉、4 根粗短主枝、中段分叉、末梢短密、无 >55° 反折、无细长铁丝。

- [ ] **Step 8: 提交**

```bash
git add lib/tree-crown.js tests/tree-crown.test.ts docs/superpowers/screenshots/oak-growth-skeleton-*.png
git commit -m "feat(oak): 生长驱动骨架与逐段软裁切"
```

---

### Task 2: L5 贴叶（暂不执行）

- 删除临时叶球；按 spec 的 `cardsPerCluster = clamp(round(24000 / terminalCount), 240, 343)`，每 L4 簇沿 2–3 根 L5 小枝撒卡，叶基到小枝轴 ≤0.45 m。
- 新增 `maxLeafToTwig`、`leafClusterP95`、`apexLeafTopRatio` 测试；冠比/冠底/最大冠宽/UV/卡片尺寸保持。
- 截图 `oak-growth-leaf-*.png`。

### Task 3: 验收文档（暂不执行）

- `docs/crown-acceptance.md`：橡树改为“低分叉、粗短主枝、连续略不对称椭球冠”，删除“必须有冠瓣缺口”。
- 新 spec 追加“生长参数/裁切口径”实现修正；记录实测 bark tri 与叶簇数。
- `npm test`、`tsc --noEmit`、`audit-attachment` 全绿。
