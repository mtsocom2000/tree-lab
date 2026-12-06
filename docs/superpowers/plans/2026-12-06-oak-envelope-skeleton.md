# 橡树椭圆包络骨架 + 附着叶簇 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把橡树 L0 从“少数大枝 + 1.6–2.0 m 大叶球”改成“椭圆包络上的 88 个末梢 + 小簇贴枝叶”，先让枝干剪影成为圆润椭球，再让每张叶卡贴住小枝。

**Architecture:** 保留 4 根一级主枝与 3 根中央拱枝作为内部骨架，新增 4 根肩腰上拱枝；按 `Rleaf(y)` 椭圆包络生成 88 个末梢节点，每个节点从最近的骨架点长出一根两级过渡枝。叶簇先临时缩到 0.75 m 验证骨架（任务 1），再改为每个末梢 3 根四级小枝、每张小枝挂 90 张叶卡（任务 2）。

**Tech Stack:** JavaScript + three.js；vitest；页内四视图截图脚本 `scripts/shot.mjs`。

**Spec:** `docs/superpowers/specs/2026-12-06-oak-dense-twig-envelope-design.md`

## Global Constraints

- 只改 `crown_oak` 的 L0；L1/L2、香樟、白桦、其它树种的顶点逐位不变。
- 总叶卡数保持 15,000–25,000；L0 总面数仍 ≤ manifest `triByLod["0"]`（500,000）。
- 树皮面数增量控制在 **≤ 4,000 tri**（spec 写的 1–1.5k 在 88 末梢 × 3 小枝下做不到，任务 3 同步修正 spec）。
- 叶卡尺寸公式不变：卡长 0.022–0.024 H、宽/长 0.76–0.84。
- 不改材质、贴图、受光、颜色分层；不新增 UI 选项。
- 确定性：同 `(species, variant, seed, lod)` 两次生成逐顶点一致。
- 提交信息用 `feat(oak):` / `test(oak):` / `docs(oak):` 前缀；只提交本任务相关文件。

## Review Focus

- **归一化会二次缩放骨架**：`s`、`kyTop`、`ky` 由叶片极值反推，任务 1 的叶球若太小会把枝干整体放大。任务 1 用最终坐标的 `rRatio/yRatio` 断言，容差 ±0.10R；任务 2 再用 `maxLeafToTwig` 与叶团 P95 锁住最终距离。
- **末梢挂错父枝**：每个环点必须从最近骨架点长出，不能悬空。任务 1 断言 `maxParentDist ≤ 0.5 Rmax`。
- **黄金角分布在某个方位留空**：88 个节点若挤在 4 个主枝方向，俯视仍是四叶草。任务 1 断言 12 个方位扇区 `min/mean ≥ 0.50`。
- **非等比归一后叶卡离枝**：`x/z×s`、`y×kyTop×ky` 会把“作者空间 0.40 m”变成别的距离。任务 2 在归一后的坐标里量叶基到小枝段的最大距离，断言 ≤0.45 m。
- **顶/底叶越界触发二次平移**：顶部叶超过 H、底部叶低于 `base*H` 会让 `kyTop/ky` 把整个冠拉扁。任务 2 断言 `apexLeafTop ≤ 1.02H`、`leafMinY ≥ 0.30H`。

---

### Task 1: 椭圆包络骨架 + 示意叶球

**Files:**
- Modify: `lib/tree-crown.js`（`build()` 的橡树 L0 主枝块约 550–671 行；橡树叶块约 823–941 行；归一段约 953–1032 行）
- Test: `tests/tree-crown.test.ts`

**Interfaces:**
- Consumes: `Pf.oak`、`Pf.leaders`、`Rmax`、`forkY`、`leanDir`、`nodes`、`barkB`、`shade`、`V`、`lerp`、`addTube`、现有 `at(tf)` 采样器。
- Produces（任务 2 与测试使用）:
  - `oakTop.tips: Array<{ y:number; r:number; az:number; parentDist:number; yRatio:number; rRatio:number; targetRatio:number; tipPos:{x,y,z}; _dp:{x,y,z}; twigs:Array<[{x,y,z},{x,y,z}]> }>`（`y/r` 在归一段末尾改成最终坐标；`_dp` 是父点差值，用来在归一段重算 `parentDist`）
  - `oakTop.tipCount:number`
  - `oakTop.maxParentDist:number`
  - `oakTop.shoulderTips:number`（最终 `0.76≤y/H≤0.84`、`0.60≤r/Rmax≤0.80`）
  - `oakTop.topTips:number`（最终 `0.90≤y/H≤0.96`、`0.25≤r/Rmax≤0.45`）
  - `oakTop.envelopeRms:number`
  - `oakTop.tipClusterRadius:number`（任务 1 = `0.75*s`）

- [ ] **Step 1: 写失败测试：包络骨架**

在 `tests/tree-crown.test.ts` 删除 `describe('橡树中央拱枝三级托举')` 整块，换成：

```ts
describe('橡树椭圆包络骨架', () => {
  it('末梢 60–90 个，肩腰/顶心/方位都有挂点，且从真实骨架长出', () => {
    for (const seed of [1, 7, 42, 111]) {
      const out = A.build('crown_oak', 0, seed, 0);
      const d = (out as any).oakTopology;
      const R = out.crownRadius as number;
      expect(d.tipCount, `seed=${seed} 末梢数`).toBeGreaterThanOrEqual(60);
      expect(d.tipCount, `seed=${seed} 末梢数`).toBeLessThanOrEqual(90);
      expect(d.maxParentDist, `seed=${seed} 最远父枝距离`).toBeLessThanOrEqual(0.5 * R);
      expect(d.shoulderTips, `seed=${seed} 肩腰末梢`).toBeGreaterThanOrEqual(8);
      expect(d.topTips, `seed=${seed} 顶心末梢`).toBeGreaterThanOrEqual(4);
      expect(d.envelopeRms, `seed=${seed} 包络残差`).toBeLessThanOrEqual(0.08);
      for (const t of d.tips) {
        expect(t.yRatio, `seed=${seed} 末梢高度`).toBeGreaterThanOrEqual(0.38);
        expect(t.yRatio, `seed=${seed} 末梢高度`).toBeLessThanOrEqual(0.99);
        expect(t.rRatio, `seed=${seed} 末梢半径`).toBeLessThanOrEqual(t.targetRatio + 0.10);
        expect(t.rRatio, `seed=${seed} 末梢半径`).toBeGreaterThanOrEqual(t.targetRatio - 0.10);
      }
      const sectors = new Array(12).fill(0);
      for (const t of d.tips) {
        sectors[Math.floor(((t.az + Math.PI) / (2 * Math.PI)) * 12) % 12]++;
      }
      const mean = d.tipCount / 12;
      expect(Math.min(...sectors) / mean, `seed=${seed} 最稀方位扇区`).toBeGreaterThanOrEqual(0.50);
    }
  });

  it('正视剪影从中心到外缘单调下降，不再出现“中峰 + 两沟 + 两肩”', () => {
    for (const seed of [1, 7, 42, 111]) {
      const out = A.build('crown_oak', 0, seed, 0);
      const d = (out as any).oakTopology;
      const R = out.crownRadius as number;
      const bins = new Array(18).fill(0);
      for (const t of d.tips) {
        const x = Math.abs(t.r * Math.cos(t.az)) / R;
        const k = Math.min(17, Math.floor(x * 18));
        bins[k] = Math.max(bins[k], t.yRatio);
      }
      const filled = bins.map((v, k) => [k, v] as const).filter(([, v]) => v > 0);
      expect(Math.max(...bins), `seed=${seed} 冠顶高度`).toBeGreaterThanOrEqual(0.94);
      for (let i = 1; i < filled.length; i++) {
        expect(filled[i][1], `seed=${seed} x 外侧回弹 bin${filled[i][0]}`)
          .toBeLessThanOrEqual(filled[i - 1][1] + 0.03);
      }
    }
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run tests/tree-crown.test.ts -t '橡树椭圆包络骨架'`
Expected: FAIL，`d.tipCount` 为 `undefined`。

- [ ] **Step 3: 生成包络骨架**

在 `lib/tree-crown.js` 的橡树 L0 分支里：

1. 在 `const nodes = [];` 附近加：
   ```js
   const oakLeaderPaths = [], oakArchPaths = [], oakLeaderWeights = [];
   ```
2. 主枝循环里的橡树分支：
   - `topY` 由 `H * (0.60 + 0.04 * rnd())` 改为 `H * 0.56`；
   - `reach` 改为 `Rmax * (0.78 + 0.04 * rnd())`；
   - 保留 `addTube`、`oakTop.leaderAngles/Azimuths/Reaches`；
   - 删除 `for (const tf of [0.55, 0.80]) { … }` 整段（旧的 c1/c2/三级/四级枝）；
   - 在 `addTube` 后加入：
     ```js
     oakLeaderPaths.push([p0, p1, p2, p3]);
     oakLeaderWeights.push(leaderWeight);
     ```
3. 拱枝块（`if (i < 3)`）：
   - 保留 `from/mid/archTip` 与 `addTube`、`oakTop.archCount++`、`oakTop.archTipYRatio = archTip.y / H`；
   - 删除 `for (let k = 0; k < 3; k++) { … }` 三级末梢整段；
   - `addTube` 后加入 `oakArchPaths.push([from, mid, archTip]);`。
4. 主枝循环结束后（仍在 `if (Pf.birch) {} else { … }` 内），加：
   ```js
   if (Pf.oak && !L1) {
     const samplePath = (pts, tf) => {
       const segs = [];
       let total = 0;
       for (let i = 1; i < pts.length; i++) {
         const l = V.len(V.sub(pts[i], pts[i - 1]));
         segs.push(l);
         total += l;
       }
       let want = tf * total;
       for (let i = 0; i < segs.length; i++) {
         if (want <= segs[i]) return lerp(pts[i], pts[i + 1], want / Math.max(1e-6, segs[i]));
         want -= segs[i];
       }
       return pts[pts.length - 1];
     };
     const nearestOnPaths = (paths, p) => {
       let best = null, bestD = Infinity;
       for (const path of paths) {
         for (let k = 0; k <= 20; k++) {
           const q = samplePath(path, k / 20);
           const d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2 + (q.z - p.z) ** 2;
           if (d < bestD) { bestD = d; best = q; }
         }
       }
       return best;
     };

     // 4 根肩腰上拱枝：内部支撑，不作为剪影
     const oakUpperPaths = [];
     for (let i = 0; i < oakLeaderPaths.length; i++) {
       const tip = oakLeaderPaths[i][3];
       const az = oakTop.leaderAzimuths[i] * Math.PI / 180;
       const uTip = { x: Math.cos(az) * 0.46 * Rmax, y: 0.80 * H, z: Math.sin(az) * 0.46 * Rmax };
       const uMid = { x: Math.cos(az) * 0.56 * Rmax, y: 0.70 * H, z: Math.sin(az) * 0.56 * Rmax };
       addTube(barkB, [tip, uMid, uTip],
         [0.0088, 0.0048, 0.0022].map((k) => k * H * oakLeaderWeights[i]), 5,
         (t) => shade(barkBase, 0.78 + 0.20 * t));
       oakUpperPaths.push([tip, uMid, uTip]);
     }
     oakTop.upperPathCount = oakUpperPaths.length;

     // 椭圆包络：Rleaf 是叶冠外缘；枝梢节点向内让出 0.70 小枝 + 0.40 叶基偏移
     const LEAF_REACH = 1.10;
     const rLeaf = (y) => {
       const t = (y / H - 0.56) / 0.44;
       return Rmax * Math.sqrt(Math.max(0, 1 - t * t));
     };
     const rNode = (y) => Math.max(0, rLeaf(y) - LEAF_REACH);
     const RINGS = [
       [0.400, 10], [0.460, 12], [0.560, 14], [0.665, 12], [0.765, 10],
       [0.835, 10], [0.885, 8], [0.930, 6], [0.965, 4], [0.985, 2],
     ];
     const allPaths = [...oakLeaderPaths, ...oakUpperPaths, ...oakArchPaths];
     oakTop.tips = [];
     for (let ri = 0; ri < RINGS.length; ri++) {
       const [yf, n] = RINGS[ri];
       for (let k = 0; k < n; k++) {
         const az = leanDir + ri * 0.71 + k * 2.3999632 + (rnd() - 0.5) * 0.10;
         const y = Math.min(0.995 * H, Math.max(0.40 * H, (yf + (rnd() - 0.5) * 0.018) * H));
         const r = rNode(y) * (0.97 + 0.06 * rnd());
         const tip = { x: Math.cos(az) * r, y, z: Math.sin(az) * r };
         const parent = nearestOnPaths(allPaths, tip);
         const dist = V.len(V.sub(tip, parent));
         const mid = lerp(parent, tip, 0.55);
         mid.y += 0.02 * H * (1 - Math.min(1, dist / (0.4 * H)));
         mid.x += (tip.x - parent.x) * 0.05;
         mid.z += (tip.z - parent.z) * 0.05;
         addTube(barkB, [parent, mid, tip],
           [Math.min(0.006 * H, 0.0012 * H + dist * 0.004), 0.003 * H, 0.0012 * H], 4,
           (t) => shade(barkBase, 0.76 + 0.22 * t));
         tip.fine = true;
         tip.twigs = [];
         nodes.push(tip);
         oakTop.tips.push({
           y, r, az, parentDist: dist, twigs: tip.twigs,
           tipPos: { x: tip.x, y: tip.y, z: tip.z },
           _dp: { x: tip.x - parent.x, y: tip.y - parent.y, z: tip.z - parent.z },
         });
       }
     }
     oakTop.tipCount = oakTop.tips.length;
     oakTop.maxParentDist = Math.max(...oakTop.tips.map((t) => t.parentDist));
     oakTop.shoulderTips = oakTop.tips.filter((t) =>
       t.y / H >= 0.76 && t.y / H <= 0.84 && t.r / Rmax >= 0.60 && t.r / Rmax <= 0.80).length;
     oakTop.topTips = oakTop.tips.filter((t) =>
       t.y / H >= 0.90 && t.y / H <= 0.96 && t.r / Rmax >= 0.25 && t.r / Rmax <= 0.45).length;
   }
   ```
5. 在 `oakTop` 初始化对象里补 `tips: [], tipCount: 0, maxParentDist: 0, shoulderTips: 0, topTips: 0, envelopeRms: 0, tipClusterRadius: 0, upperPathCount: 0`；删除 `archTipCards/archTertiaryTips/archTertiaryTipYRatio/archTipClusterRadius/clusterScatterShare`。

- [ ] **Step 4: 把叶球临时缩到 0.75 m**

在橡树 L0 叶块（`if (Pf.oak && !L1) { … continue; }`）内：

- 删除 `archNodes/archPer/isArchTip/nOther` 计算，改成：
  ```js
  const nSprig = Math.max(1, Math.round(24000 / fineNodes.length));
  ```
- `Rcluster` 改为 `0.75`，删掉 `tipYOffset`、`clusterScatterShare`、`upper` 压缩、`base.y > 0.94H` 截断、`scatter` 分支；
- 采样半径 `rad` 用 `0.20 + 0.80 * Math.cbrt(rnd())`；
- 在叶块末尾赋值 `oakTop.tipClusterRadius = 0.75;`。

- [ ] **Step 5: 归一段补最终坐标诊断**

在 `lib/tree-crown.js` 归一段 `crownRadiusH = …` 之前，加入：

```js
if (Pf.oak && !L1 && oakTop.tips.length) {
  const Rfin = Pf.ratio * H * 0.5;
  const yScale = kyTop * ky;
  const mapY = (y) => H + (y * kyTop - H) * ky;
  for (const t of oakTop.tips) {
    t.y = mapY(t.y);
    t.r *= s;
    t.yRatio = t.y / H;
    t.rRatio = t.r / Rfin;
    const env = Math.sqrt(Math.max(0, 1 - Math.pow((t.yRatio - 0.56) / 0.44, 2)));
    t.targetRatio = Math.max(0, env - 1.10 / Rfin);
    t.parentDist = Math.hypot(t._dp.x * s, t._dp.y * yScale, t._dp.z * s);
    t.tipPos = { x: t.tipPos.x * s, y: mapY(t.tipPos.y), z: t.tipPos.z * s };
  }
  oakTop.envelopeRms = Math.sqrt(oakTop.tips.reduce((a, t) =>
    a + (t.rRatio - t.targetRatio) ** 2, 0) / oakTop.tips.length);
  oakTop.maxParentDist = Math.max(...oakTop.tips.map((t) => t.parentDist));
  oakTop.shoulderTips = oakTop.tips.filter((t) =>
    t.yRatio >= 0.76 && t.yRatio <= 0.84 && t.rRatio >= 0.60 && t.rRatio <= 0.80).length;
  oakTop.topTips = oakTop.tips.filter((t) =>
    t.yRatio >= 0.90 && t.yRatio <= 0.96 && t.rRatio >= 0.25 && t.rRatio <= 0.45).length;
  oakTop.tipClusterRadius = 0.75 * s;
}
```

- [ ] **Step 6: 改旧断言**

`tests/tree-crown.test.ts`：

- `describe('橡树合轴拓扑与叶簇挂载')`：
  - 删除 `childAngles` 两条、`clusterScatterShare`、`archTipCards` 相关断言；
  - `leaderTopRatio` 区间改 `[0.54, 0.58]`；
  - `clusterRadius` 两条改为 `tipClusterRadius` 的 `[0.65, 0.95]`；
  - 保留 `leaderAngles`、`archCount`、`leaderAzimuths`、`leaderReaches`、`coarseLeafCards`、`cardSize`。
- `describe('球冠骨架与剪影')`：只对 `crown_camphor` 保留 `minFrac/topSpread`；橡树改为只断言 `branchVerts > 800`。
- `describe('橡树叶卡朝向与穿帮')`：删除 `leafClampEnabled` 断言（或保留 false）。

- [ ] **Step 7: 运行测试确认通过**

Run: `npx vitest run tests/tree-crown.test.ts`
Expected: PASS。若 `envelopeRms > 0.08`，先把 `s` 量出来；任务 1 的 0.75 m 叶球会让冠底被归一拉宽，必要时把底部环半径乘以 0.95，并在任务 2 收紧到 ≤0.05。

- [ ] **Step 8: 截图看骨架**

Run: `npm run dev`（后台，默认 4100）
Run: `npm run shot -- --query "species=crown_oak&seed=7&skeleton=1&refs=0" --out docs/superpowers/screenshots/oak-envelope-skeleton-7.png`
Expected: 正/侧/俯四视图里冠顶是连续圆顶，没有中央平顶 + 两道沟；肩腰 0.76–0.84H 有枝。seed 1/42 各拍一张。

- [ ] **Step 9: 提交**

```bash
git add lib/tree-crown.js tests/tree-crown.test.ts docs/superpowers/screenshots/oak-envelope-skeleton-*.png
git commit -m "feat(oak): 椭圆包络骨架与肩腰过渡枝"
```

---

### Task 2: 四级小枝 + 叶卡贴枝

**Files:**
- Modify: `lib/tree-crown.js`（Task 1 的包络末梢块、橡树 L0 叶块、归一段诊断）
- Test: `tests/tree-crown.test.ts`

**Interfaces:**
- Consumes: `oakTop.tips[i].twigs`、`Rmax`、`H`、`nodes`、`addSingleLeafCard`、`leafColorFor`、`cardColors`。
- Produces:
  - `oakTop.maxLeafToTwig:number`（最终坐标里叶基到最近小枝段的最大距离）
  - `oakTop.leafClusterP95:number`（最终坐标里叶基到最近末梢节点的 95 分位距离）
  - `oakTop.apexLeafTopRatio:number`
  - `oakTop.tipClusterRadius:number`（0.65–0.95）

- [ ] **Step 1: 写失败测试：贴枝**

在 `tests/tree-crown.test.ts` 增加：

```ts
describe('橡树叶片附着', () => {
  it('叶基到小枝 ≤0.45 m，叶团 0.65–0.95 m，顶/底不越界', () => {
    for (const seed of [1, 7, 42]) {
      const out = A.build('crown_oak', 0, seed, 0);
      const d = (out as any).oakTopology;
      expect(d.maxLeafToTwig, `seed=${seed} 叶基到小枝`).toBeGreaterThan(0);
      expect(d.maxLeafToTwig, `seed=${seed} 叶基到小枝`).toBeLessThanOrEqual(0.45);
      expect(d.leafClusterP95, `seed=${seed} 叶团 P95`).toBeGreaterThanOrEqual(0.60);
      expect(d.leafClusterP95, `seed=${seed} 叶团 P95`).toBeLessThanOrEqual(0.95);
      expect(d.tipClusterRadius, `seed=${seed} 叶团半径`).toBeGreaterThanOrEqual(0.65);
      expect(d.tipClusterRadius, `seed=${seed} 叶团半径`).toBeLessThanOrEqual(0.95);
      expect(d.apexLeafTopRatio, `seed=${seed} 顶叶`).toBeLessThanOrEqual(1.02);
      expect(d.coarseLeafCards, `seed=${seed} 粗枝叶卡`).toBe(0);
      const cards = out.leaf.getAttribute('position').count / 6;
      expect(cards, `seed=${seed} 卡数`).toBeGreaterThanOrEqual(15000);
      expect(cards, `seed=${seed} 卡数`).toBeLessThanOrEqual(25000);
    }
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run tests/tree-crown.test.ts -t '橡树叶片附着'`
Expected: FAIL，`d.maxLeafToTwig` 为 `undefined`。

- [ ] **Step 3: 每个末梢长 3 根四级小枝**

在 Task 1 的包络末梢循环 `nodes.push(tip);` 之前，加入：

```js
const rad = Math.hypot(tip.x, tip.z);
const ox = rad > 1e-4 ? tip.x / rad : 1;
const oz = rad > 1e-4 ? tip.z / rad : 0;
const tx = -oz, tz = ox;
const pitchBase = tip.y / H > 0.90 ? -0.35 : tip.y / H < 0.48 ? -0.45 : 0.18;
for (let w = 0; w < 3; w++) {
  const yawOff = (w - 1) * 0.85 + (rnd() - 0.5) * 0.20;
  const pitch = pitchBase + (rnd() - 0.5) * 0.50;
  const cy = Math.cos(pitch);
  const dir = V.norm({
    x: ox * cy * Math.cos(yawOff) + tx * cy * Math.sin(yawOff),
    y: Math.sin(pitch),
    z: oz * cy * Math.cos(yawOff) + tz * cy * Math.sin(yawOff),
  });
  const len = 0.40 + 0.30 * rnd();   // 绝对长度 0.40–0.70 m，不随 H 放大
  const tip4 = V.add(tip, V.mul(dir, len));
  addTube(barkB, [tip, lerp(tip, tip4, 0.5), tip4],
    [0.0014, 0.0008, 0.00035].map((k) => k * H), 3,
    (t) => shade(barkBase, 0.78 + 0.22 * t));
  tip.twigs.push([{ x: tip.x, y: tip.y, z: tip.z }, tip4]);
}
```

`oakTop.tips[i].twigs` 与 `tip.twigs` 是同一数组引用，归一段可直接映射。

- [ ] **Step 4: 叶卡改为沿小枝采样**

把橡树 L0 叶块的整球采样替换为：

```js
const CARDS_PER_TWIG = 90;
for (const tip of fineNodes) {
  for (const [a, b] of tip.twigs) {
    const seg = V.sub(b, a);
    const dir = V.norm(seg);
    let s1 = V.cross(dir, { x: 0, y: 1, z: 0 });
    if (V.len(s1) < 1e-4) s1 = V.cross(dir, { x: 1, y: 0, z: 0 });
    s1 = V.norm(s1);
    const s2 = V.norm(V.cross(dir, s1));
    for (let i = 0; i < CARDS_PER_TWIG; i++) {
      const t = 0.15 + 0.85 * rnd();
      const along = V.add(a, V.mul(seg, t));
      const ang = rnd() * Math.PI * 2;
      const off = 0.05 + 0.35 * rnd();          // ≤0.40 m，留 0.05 余量
      const base = V.add(along, V.add(V.mul(s1, Math.cos(ang) * off), V.mul(s2, Math.sin(ang) * off)));
      // 朝向、下垂、颜色、尺寸沿用原橡树代码：radial = norm(base - tip)（水平），
      // droop 10–35°，pitch/yaw/roll ±28°，addSingleLeafCard(..., 0.78, flipU)。
    }
  }
}
```

保留原有的 `addSingleLeafCard` 调参与尺寸公式，只把 `base` 来源换成上面的小枝采样。删除 `Rhi/RhYi/lobeK/taper` 对橡树的调制（橡树 `lobeK=1`、`taper=1`），香樟/白桦不动。

- [ ] **Step 5: 归一段量最终距离**

在 Task 1 的诊断块之后、`crownRadiusH = …` 之前加入：

```js
if (Pf.oak && !L1) {
  const mapY = (y) => H + (y * kyTop - H) * ky;
  const mapP = (p) => ({ x: p.x * s, y: mapY(p.y), z: p.z * s });
  const segs = [];
  for (const t of oakTop.tips) {
    for (const [a, b] of t.twigs) segs.push([mapP(a), mapP(b)]);
  }
  const starts = segs.map(([a]) => a);
  const segDist = (p, a, b) => {
    const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
    const apx = p.x - a.x, apy = p.y - a.y, apz = p.z - a.z;
    const den = abx * abx + aby * aby + abz * abz || 1;
    const u = Math.max(0, Math.min(1, (apx * abx + apy * aby + apz * abz) / den));
    return Math.hypot(apx - abx * u, apy - aby * u, apz - abz * u);
  };
  let maxTwig = 0;
  const startDists = [];
  for (let i = 0; i < lp.length; i += 18) {
    const p = { x: (lp[i] + lp[i + 3]) / 2, y: (lp[i + 1] + lp[i + 4]) / 2, z: (lp[i + 2] + lp[i + 5]) / 2 };
    let md = Infinity;
    for (const [a, b] of segs) md = Math.min(md, segDist(p, a, b));
    if (md > maxTwig) maxTwig = md;
    let ma = Infinity;
    for (const a of starts) {
      const d = Math.hypot(p.x - a.x, p.y - a.y, p.z - a.z);
      if (d < ma) ma = d;
    }
    startDists.push(ma);
  }
  startDists.sort((x, y) => x - y);
  oakTop.maxLeafToTwig = maxTwig;
  oakTop.leafClusterP95 = startDists[Math.floor(startDists.length * 0.95)] || 0;
  let top = 0;
  for (let i = 1; i < lp.length; i += 3) if (lp[i] > top) top = lp[i];
  oakTop.apexLeafTopRatio = top / H;
  oakTop.tipClusterRadius = 0.75 * s;
}
```

- [ ] **Step 6: 保留诊断计数与作者坐标**

- 叶采样循环里继续累加 `normalOutwardSum/droopSum/jitterSum/cardCount/scaleSum/scaleSqSum/mirrorCount` 和 `oakTop.leafBaseMinY`，否则 `橡树叶卡朝向` 与 `定版轮廓` 两组测试会拿到 0。
- `oakTop.tips[i].twigs` 保持作者坐标，不要在归一段改写；所有最终距离都用 `mapP` 临时映射。
- `oakTop.cardSize`、`oakTop.uvMirrorShare`、`oakTop.leafScaleJitter` 的赋值逻辑不变。

- [ ] **Step 7: 运行测试确认通过**

Run: `npx vitest run tests/tree-crown.test.ts`
Expected: PASS。重点看 `crown_oak` 冠比仍在 0.95–1.05、冠底 0.30–0.45、最大冠宽 0.50–0.65H、UV 镜像 0.40–0.60。

- [ ] **Step 8: 截图看叶**

Run: `npm run shot -- --query "species=crown_oak&seed=7&refs=0" --out docs/superpowers/screenshots/oak-envelope-leaf-7.png`
Expected: 冠顶和左上角无脱离小枝的碎叶；正/侧/45° 轮廓为连续圆顶。再拍 seed 1/42。

- [ ] **Step 9: 提交**

```bash
git add lib/tree-crown.js tests/tree-crown.test.ts docs/superpowers/screenshots/oak-envelope-leaf-*.png
git commit -m "feat(oak): 四级小枝与贴枝叶簇"
```

---

### Task 3: 验收文档同步与全量验证

**Files:**
- Modify: `docs/crown-acceptance.md`
- Modify: `docs/superpowers/specs/2026-12-06-oak-dense-twig-envelope-design.md`

**Interfaces:**
- Consumes: Task 1/2 的 `oakTop` 诊断字段与截图。
- Produces: 与新形态一致的验收口径。

- [ ] **Step 1: 改验收卡**

`docs/crown-acceptance.md` §2.2：
- 橡树改为“宽阔、略不对称的连续椭球冠，不要求冠瓣缺口”；
- 香樟保留“至少一个冠瓣缺口”；
- 增加：枝梢节点数 60–90、肩腰 0.76–0.84H/0.60–0.80Rmax、顶心 0.90–0.96H/0.25–0.45Rmax、叶基到小枝 ≤0.45 m。

- [ ] **Step 2: 修 spec 的几何口径**

在 `2026-12-06-oak-dense-twig-envelope-design.md` 末尾加“实现修正”：
- `R(y)` 是**叶冠外缘**；枝梢节点半径为 `R(y) − 1.10 m`（0.70 小枝 + 0.40 叶基偏移）。
- 88 个末梢的环表；每末梢 3 根四级小枝、270 张卡。
- 树皮增量实测约 +2.5–3.5k tri，取代原“1–1.5k”。

- [ ] **Step 3: 全量验证**

Run: `npm test`
Expected: 全部 PASS（含 LOD、其它树种、确定性）。
Run: `npm run typecheck`
Expected: 无输出。
Run: `node scripts/audit-attachment.mjs`
Expected: `crown_oak` L0 的 `gt1_5` 明显低于改动前（记录数值，不设硬门槛；硬门槛是测试里的 `maxLeafToTwig`）。

- [ ] **Step 4: 提交**

```bash
git add docs/crown-acceptance.md docs/superpowers/specs/2026-12-06-oak-dense-twig-envelope-design.md
git commit -m "docs(oak): 同步包络骨架与贴叶验收口径"
```
