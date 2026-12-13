# 橡树评分脚本 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 用一条命令对 `crown_oak` / `crown_oak_open` 做固定条件、多 seed 的可重复评分，输出分项报告卡。

**Architecture:** Node runner 用 `puppeteer-core` 驱动页面；页内 `lib/tree-score.js` 用离屏 renderer 渲染 color/card/leaf/bark/class 五个 pass，调用纯函数算指标；`lib/tree-score-morphology.js` 在 Node 侧从 TreeIR 算主枝指标。输出 JSON/PNG/Markdown，不合成加权总分。

**Tech Stack:** Node 26, Three.js 0.187, puppeteer-core, vitest, 现有 `lib/tree-skeleton.js`。

**Spec:** `docs/superpowers/specs/2026-12-13-oak-scoring-design.md`

## Global Constraints

- 不输出加权总分；只给 `report/pass/warn/fail/n/a`。
- 变体：`crown_oak`、`crown_oak_open`；LOD 0。
- seeds：`1,7,42,20261105,99`。
- 测量高度 18 m；测量 pass 2048×2048；报告预览 512×512。
- open 形态只复用 `oak-gate.mjs` 实际存在的检查；角度/层数/长度比/方位间隔为 `report`。
- 报告中文；`scoring/` 生成物不提交。

## Review Focus

- 透明叶卡：class pass 必须保留 alphaTest，否则裸枝指标失真。测试：`tests/tree-score-metrics.test.ts` 的 `colorClassMasks`；smoke 检查 `class` mask 同时有红/绿。
- color 与 leaf mask 分辨率：两者必须同 2048、同相机；`darkFraction` 测试用同尺寸 buffer；smoke 检查 `darkLeaf` 有限。
- 页面 API 缺失：`scene/quadRenderer/lastBuild` 必须在评分前存在；smoke 等待 `lastBuild`，缺失时报明确错误。
- TreeIR 种子错配：必须用 `lastBuild.buildSeed`，不是 URL seed；smoke 检查轮询结果里有 `buildSeed`。
- 空 mask/退化 bbox：所有指标遇空 mask 返回 0，不产生 NaN；单测覆盖空 mask。

---

### Task 1: 纯 mask/几何指标

**Files:**
- Create: `lib/tree-score-metrics.js`
- Test: `tests/tree-score-metrics.test.ts`

**Interfaces:**
- Produces: `maskStats(mask: Uint8Array, width: number, height: number): {count,bbox:{minX,minY,maxX,maxY,width,height},fill}`
- Produces: `bandAreaFractions(positions: Float32Array, minY: number, maxY: number, bands=5): number[]`
- Produces: `largestInteriorGap(mask, width, height, bbox): number`
- Produces: `mirrorAsymmetry(mask, width, height, bbox): number`
- Produces: `darkFraction(rgba, mask, width, height, threshold=25): number`
- Produces: `distanceTransform(mask, width, height): Uint16Array`
- Produces: `exposedBarkOuter(redMask, greenMask, width, height, bbox, radiusPx): number`
- Produces: `colorClassMasks(rgba, width, height): {redMask, greenMask}`

- [ ] **Step 1: 写失败测试**

```ts
import { describe, expect, it } from 'vitest';
import {
  maskStats, bandAreaFractions, largestInteriorGap, mirrorAsymmetry,
  darkFraction, distanceTransform, exposedBarkOuter, colorClassMasks,
} from '../lib/tree-score-metrics.js';

const mask = (w: number, h: number, fn: (x: number, y: number) => boolean) => {
  const m = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) m[y * w + x] = fn(x, y) ? 1 : 0;
  return m;
};

describe('tree-score-metrics', () => {
  it('maskStats counts, bbox and fill', () => {
    const m = mask(4, 4, (x, y) => x >= 1 && x <= 2 && y >= 1 && y <= 2);
    const s = maskStats(m, 4, 4);
    expect(s.count).toBe(4);
    expect(s.bbox).toEqual({ minX: 1, minY: 1, maxX: 2, maxY: 2, width: 2, height: 2 });
    expect(s.fill).toBe(1);
  });

  it('empty mask returns zero, not NaN', () => {
    const s = maskStats(new Uint8Array(16), 4, 4);
    expect(s.count).toBe(0);
    expect(s.fill).toBe(0);
    expect(largestInteriorGap(new Uint8Array(16), 4, 4, s.bbox)).toBe(0);
    expect(mirrorAsymmetry(new Uint8Array(16), 4, 4, s.bbox)).toBe(0);
  });

  it('largestInteriorGap finds a ring hole', () => {
    const m = mask(5, 5, (x, y) => x === 0 || x === 4 || y === 0 || y === 4);
    expect(largestInteriorGap(m, 5, 5, maskStats(m, 5, 5).bbox)).toBeCloseTo(9 / 25);
  });

  it('largestInteriorGap ignores edge-connected background', () => {
    const m = mask(5, 5, (x) => x < 3);
    expect(largestInteriorGap(m, 5, 5, maskStats(m, 5, 5).bbox)).toBe(0);
  });

  it('mirrorAsymmetry 0 for symmetric, >0.5 for diagonal', () => {
    const sym = mask(4, 4, (x) => x === 1 || x === 2);
    expect(mirrorAsymmetry(sym, 4, 4, maskStats(sym, 4, 4).bbox)).toBeCloseTo(0);
    const diag = mask(4, 4, (x, y) => x === y);
    expect(mirrorAsymmetry(diag, 4, 4, maskStats(diag, 4, 4).bbox)).toBeGreaterThan(0.5);
  });

  it('bandAreaFractions splits equal triangles by centroid y', () => {
    const pos = new Float32Array([
      0,0,0, 1,0,0, 0,1,0,
      0,3,0, 1,3,0, 0,4,0,
    ]);
    const f = bandAreaFractions(pos, 0, 4, 2);
    expect(f[0]).toBeCloseTo(0.5);
    expect(f[1]).toBeCloseTo(0.5);
  });

  it('darkFraction uses mask and Rec.709 luminance', () => {
    const rgba = new Uint8Array([0,0,0,255, 255,255,255,255, 0,0,0,255, 0,0,0,255]);
    const m = new Uint8Array([1,1,0,0]);
    expect(darkFraction(rgba, m, 2, 2, 25)).toBeCloseTo(0.5);
  });

  it('distanceTransform and exposedBarkOuter use pixels', () => {
    const green = mask(5, 5, (x, y) => x === 2 && y === 2);
    const red = mask(5, 5, (x, y) => x === 0 && y === 0);
    expect(distanceTransform(green, 5, 5)[0]).toBe(4);
    expect(exposedBarkOuter(
      red, green, 5, 5,
      { minX: 0, minY: 0, maxX: 4, maxY: 4, width: 5, height: 5 }, 1,
    )).toBeCloseTo(1);
  });

  it('colorClassMasks separates pure red and green', () => {
    const rgba = new Uint8Array([255,0,0,255, 0,255,0,255, 0,0,255,255, 0,0,0,255]);
    const { redMask, greenMask } = colorClassMasks(rgba, 2, 2);
    expect(Array.from(redMask)).toEqual([1, 0, 0, 0]);
    expect(Array.from(greenMask)).toEqual([0, 1, 0, 0]);
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npx vitest run tests/tree-score-metrics.test.ts`
Expected: FAIL，`Cannot find module '../lib/tree-score-metrics.js'`

- [ ] **Step 3: 实现 `lib/tree-score-metrics.js`**

实现要点：
- `maskStats` 遍历一次，记录 count/bbox；`fill = count/(w*h)`，空 mask 返回 0。
- `bandAreaFractions` 每 9 个 float 一个三角形；面积 `0.5*|cross(b-a,c-a)|`；按质心 y 分桶；总和为 0 时返回全 0。
- `largestInteriorGap`：bbox 内背景从外周 flood fill；未被访问的背景是内部空洞；取最大 4 连通块 / bbox 面积。
- `mirrorAsymmetry`：bbox 内水平镜像 `mx = minX + maxX - x`；`1 - inter/union`；union 0 返回 0。
- `darkFraction`：`0.2126r + 0.7152g + 0.0722b < threshold`，分母是 mask 像素数。
- `distanceTransform`：多源 BFS（4 邻域），返回每个像素到最近 mask 像素的曼哈顿距离。
- `exposedBarkOuter`：`R=max(bbox.width,bbox.height)/2`，圆心 bbox 中心；统计 `r>0.75R` 的 red 像素中 `distance>radiusPx` 的比例；分母是外环 red 像素数。
- `colorClassMasks`：`r>32 && r>g+16` 为 red；`g>32 && g>r+16` 为 green。

- [ ] **Step 4: 跑测试确认通过**

Run: `npx vitest run tests/tree-score-metrics.test.ts`
Expected: PASS（9 tests）

- [ ] **Step 5: 提交**

```bash
git add lib/tree-score-metrics.js tests/tree-score-metrics.test.ts
git commit -m "feat: add pure tree scoring mask metrics"
```

---

### Task 2: TreeIR 形态指标

**Files:**
- Create: `lib/tree-score-morphology.js`
- Test: `tests/tree-score-morphology.test.ts`

**Interfaces:**
- Produces: `morphologyFromIR(ir, form='open'): {form,height,trunkTermination,dbh,dbhOverH,crownDiameter,crownOverH,primaryCount,leaderCount,primaryOrigins,primaryLayerCounts,primaryElevationByLayer,primaryAzimuthGaps,primaryLengthRatio,primaryDiameterRatio,primaryTaper,primaryGapMax,orderCounts,checks}`
- `checks: {name:string, ok:boolean, detail:string}[]` 只包含 `oak-gate.mjs` 实际有的检查。

- [ ] **Step 1: 写失败测试**

```ts
import { beforeAll, describe, expect, it } from 'vitest';
import { morphologyFromIR } from '../lib/tree-score-morphology.js';

let S: any;
beforeAll(async () => {
  await import('../lib/tree-skeleton.js');
  S = (globalThis as any).DioramaTreeSkeleton;
});

describe('tree-score-morphology', () => {
  it('open seed 7 uses gate thresholds', () => {
    const ir = S.buildOakSkeleton({ height: 18, variant: 0, seed: 7, form: 'open' });
    const m = morphologyFromIR(ir, 'open');
    expect(m.primaryCount).toBeGreaterThanOrEqual(3);
    expect(m.primaryCount).toBeLessThanOrEqual(4);
    expect(m.leaderCount).toBeGreaterThanOrEqual(3);
    expect(m.leaderCount).toBeLessThanOrEqual(5);
    expect(m.trunkTermination).toBeGreaterThanOrEqual(0.30);
    expect(m.trunkTermination).toBeLessThanOrEqual(0.45);
    expect(m.primaryLayerCounts.low + m.primaryLayerCounts.mid + m.primaryLayerCounts.high).toBe(m.primaryCount);
    expect(m.checks.find((c: any) => c.name === '一级主枝数')?.ok).toBe(true);
    expect(m.checks.find((c: any) => c.name === 'trunk 终止')?.ok).toBe(true);
  });

  it('angle and layer are reported, not gated', () => {
    const ir = S.buildOakSkeleton({ height: 18, variant: 0, seed: 7, form: 'open' });
    const m = morphologyFromIR(ir, 'open');
    expect(m.primaryElevationByLayer.low.count).toBeGreaterThanOrEqual(0);
    expect(Number.isFinite(m.primaryElevationByLayer.low.mean)).toBe(true);
    expect(m.checks.some((c: any) => c.name.includes('仰角'))).toBe(false);
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npx vitest run tests/tree-score-morphology.test.ts`
Expected: FAIL，模块不存在

- [ ] **Step 3: 实现 `lib/tree-score-morphology.js`**

复刻 `oak-gate.mjs` 的计算：`atHeight`、`diameterRatio`、`taper`、`crownRadius`、`dbh`、`primaryGapMax`。分层：`low < 0.45`、`mid 0.45–0.64`、`high >= 0.64`。仰角用 `axis.angleDeg`。`primaryAzimuthGaps` 用 `atan2(dir.z,dir.x)` 排序取相邻差。`checks` 只包含 gate 的 open 检查：一级主枝 3–4、leader 3–5、trunk 终止 0.30–0.45H、DBH/H 0.045–0.065、冠径/H 0.90–1.10、主枝直径比 ≤0.58、锥度 0.25–0.38、最大间距 ≤0.20H、枝级 0–4 全 >0。不要加仰角/层数/长度比检查。

- [ ] **Step 4: 跑测试确认通过**

Run: `npx vitest run tests/tree-score-morphology.test.ts`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add lib/tree-score-morphology.js tests/tree-score-morphology.test.ts
git commit -m "feat: add TreeIR morphology scoring"
```

---

### Task 3: 页面钩子 + 页内评分模块 + 单 seed runner

**Files:**
- Modify: `index.html`（4 处：`window.__treeLab`、`load()` 的 `buildSeed`、`out.buildSeed/oakForm`、`lastBuild`）
- Create: `lib/tree-score.js`
- Create: `scripts/oak-score.mjs`
- Create: `scoring.config.json`
- Modify: `package.json`（`score:oak` script；`puppeteer-core` devDependency）

**Interfaces:**
- Produces: `window.__treeScore({targetHeight=18,res=2048,previewRes=512})`
- Runner expects `window.__treeLab.{THREE,scene,quadRenderer,treeGroup,lastBuild,Arche}`.

- [ ] **Step 1: 安装 `puppeteer-core`**

Run: `npm install -D puppeteer-core`
Expected: `package.json`/lock 更新，不下载 Chromium。

- [ ] **Step 2: 修改 `index.html` 的 4 处**

1. `load()` 里：
```js
const buildSeed = hash32(`${SEED}:${speciesId}:${variant || 0}`);
const out = Arche.build(speciesId, variant || 0, buildSeed, LOD_VIEW, { ... });
out.buildSeed = buildSeed;
out.oakForm = oakForm;
```
2. `load()` 末尾：`window.__treeLab.lastBuild = out;`
3. `window.__treeLab` 增加 `THREE, scene, quadRenderer, lastBuild: null`。
4. 不改生成器/材质/相机/LOD。

- [ ] **Step 3: 创建 `lib/tree-score.js`**

以 ES module 形式导入 `maskStats` 等纯函数（`import ... from '/lib/tree-score-metrics.js'`），暴露 `window.__treeScore`。实现顺序：
1. 取 `THREE/tg/scene/pageRenderer/lastBuild`；隐藏 `tg.parent` 里除 `tg` 外的子对象。
2. 按 bbox 等比缩放到 `targetHeight`，记录原始 H。
3. 建 2048 renderer（`preserveDrawingBuffer:true`）、四视图相机（front/side/top 正交，45° 透视 FOV32）。
4. 每视图渲染 color（原材质+灯光+阴影，复制 `quadRenderer` 的 sRGB/ACES/exposure/shadowMap）、card（白、无贴图）、leaf（白+克隆贴图+alphaTest，关闭 mipmap）、bark（白、双面）、class（bark 红/叶绿；叶保留 map+alphaTest+DoubleSide+depth）。
5. `gl.readPixels` 读回；`colorClassMasks` 生成红/绿 mask。
6. 调纯函数算：`visibleLeafCoverage`、`cardEnvelopeCoverage`、`maxInteriorGap`、`asymmetry`、`visibleBarkOuter`、`darkLeaf`、`crownAspectFrontSide`、`topRoundness`、`crownDiameterVisible`、`crownBaseVisible`、`leafBands`。
7. 512 预览 dataURL（`drawImage` 到 2D canvas）。
8. 恢复 scale/材质/背景/可见性，dispose renderer。
9. 返回 `{views, geometry:{actualH,originalH,crownDiameterGeom,crownBaseGeom,treeAspect,leafBands,tris,visibleMeshCount,drawCalls,budgetMax}, build:{buildSeed,form,nominalHeight,oakSkeleton}}`。

关键相机：
```js
front: pos=(cx,cy,cz+1000), up=(0,1,0)
side:  pos=(cx+1000,cy,cz), up=(0,1,0)
top:   pos=(cx,cy+1000,cz+0.001), up=(0,0,-1)
quarter: az=45°,el=28°,dist=half/sin(16°)*1.10
ortho half = max(H, D) * 0.56
```

- [ ] **Step 4: 创建 `scoring.config.json` 和 runner 骨架**

Config：seeds/variants/targetHeight/measureRes/previewRes/lod/thresholds（未校准的先 `"report": true`）。
Runner：
1. 解析 `--seeds/--out/--base`。
2. 启动 Chrome：`PUPPETEER_EXECUTABLE_PATH` → 常见 Chrome/Edge 路径；headless + swiftshader。
3. `page.goto(?species=<variant>&seed=<seed>&lod=0)`，等 `window.__ready && window.__treeLab.lastBuild`。
4. `page.screenshot({target:'#quad', path:.../page.png})`。
5. `page.addScriptTag({type:'module', content: readFile('lib/tree-score.js')})`，等 `__treeScore`。
6. `page.evaluate(() => window.__treeScore({targetHeight,res,previewRes}))`。
7. 写 `color/*.png`、`mask/*.png`、`metrics.json`。
8. 若 `lastBuild.oakTopology?.skeleton`，Node 侧用 `lastBuild.buildSeed/height/oakForm` 重建 IR，调 `morphologyFromIR`，合并进 metrics。
9. 记录 pageerror/console.error。

- [ ] **Step 5: 跑单 seed smoke**

Run: `npm run dev`（另一个终端），然后 `npm run score:oak -- --seeds 1`
Expected：`scoring/crown_oak/seed-1/` 与 `scoring/crown_oak_open/seed-1/` 存在；每个有 4 张 color、4 视图 × 4 mask、`metrics.json`；`visibleLeafCoverage`/`maxInteriorGap`/`darkLeaf` 是有限数；无 pageerror。

- [ ] **Step 6: 提交**

```bash
git add index.html lib/tree-score.js scripts/oak-score.mjs scoring.config.json package.json package-lock.json
git commit -m "feat: add in-page oak scoring and single-seed runner"
```

---

### Task 4: 多 seed 聚合 + 中文报告 + 文档

**Files:**
- Modify: `scripts/oak-score.mjs`（聚合/report）
- Create: `docs/oak-scoring.md`
- Modify: `.gitignore`（`scoring/`）
- Modify: `README.md`（文档链接）

**Interfaces:**
- Produces: `scoring/report.md`，含逐 seed 表、中位数/min/max、四视图 contact sheet、类别判定计数、人工复核区。
- 不产生任何加权总分字段。

- [ ] **Step 1: 扩展 runner**

循环 config 的 variants × seeds；每个变体收集 rows；写 `report.md`：
- 元数据：日期、seeds、LOD、目标高度、分辨率、浏览器、provisional。
- 三张表：形态 / 枝叶 / 渲染；每行一个 seed，末尾 median/min/max。
- 每个 seed 的四视图 `<img>` 表格（512 预览）。
- 判定计数：`{report,pass,warn,fail,n/a}`。
- 人工复核空区。
- 不出现 `score`/加权总分。

- [ ] **Step 2: 写 `docs/oak-scoring.md`**

命令、输出结构、指标口径、哪些是 `report`、如何校准阈值、已知限制（alpha mask、swiftshader、unpkg）。

- [ ] **Step 3: `.gitignore` + README 链接**

`.gitignore` 加 `scoring/`；README 文档列表加一行。

- [ ] **Step 4: 跑全量**

Run: `npm run score:oak`
Expected：10 个 seed 目录、`report.md`、无 pageerror；报告中球冠版主枝为 `N/A`，open 有主枝数据；可见覆盖/不对称/可见枝干为 `report`。

- [ ] **Step 5: 提交**

```bash
git add scripts/oak-score.mjs docs/oak-scoring.md .gitignore README.md
git commit -m "feat: add oak scoring report and docs"
```

---

### Task 5: 全量验收与修正

- [ ] **Step 1: 跑 `npm run typecheck`、`npm test`**
- [ ] **Step 2: 全量 `npm run score:oak`，检查 10 个 seed 目录和 report**
- [ ] **Step 3: 若 alpha 覆盖为 0/NaN，修 mask 分辨率或 mipmap；若 class mask 只有一种颜色，修叶片 alpha 覆写材质**
- [ ] **Step 4: 提交修正**

```bash
git add -A
git commit -m "fix: stabilize oak scoring masks"
```
