# 树 ↔ 场景 集成契约（v1，2026-11-15）

> **类：L2（设计，随设计演进；不改判据）。**
> **本文不重写概念契约**：元素该回答哪些问题，看
> [`terrain-element-generator.md`](terrain-element-generator.md) §9.1/§9.2/§10。
> 本文只做那套概念契约在**树这一类**上的**实现级落定**：单位、函数签名、字段名、验收测试。
> 与 §9 冲突时以 §9 为准；§9 没写死的实现细节以本文为准。
>
> **目标**：树生成器（`layers/assets/tree/lib/tree-archetypes.js` 及后续骨架）可以独立细化形状、独立加树种，
> **不需要改场景生成器**；场景生成器只认本文的 ABI 与 manifest。

---

## 0. 一句话

**场景不认识树，只认识 manifest 行和一次 `buildTreeInstance()` 调用。**
加一棵新树 = 加一行 manifest + 注册一个 builder + 跑契约测试；`web/greybox.js` 不动。

---

## 1. 三方边界（谁决定什么）

| 决定 | 归属 | 依据 |
|---|---|---|
| 树长什么样（几何、轮廓、枝干结构） | **树生成器** | §9.2：元素只提供几何 |
| 每个 LOD 各多少面 | **树生成器**（声明） | §10.3：层级面数是元素属性 |
| **运行时用哪个 LOD** | **场景**（全局策略） | §9.2 禁止项：元素不得决定层级 |
| 放在哪、朝哪、缩放抖动 | **场景（散布层）** | §10.3：元素不知道自己被放在哪 |
| 目标树高 `h`、冠幅 `canopy` | **场景**（core 的 `TREE_SPECIES`） | E5 用 `canopy/h` 判，不能让树自定 |
| 单位换算、归一化反解 | **适配器**（本文 §3） | 唯一换算点 |
| 材质分组、图集槽分配 | **场景**（图集管理器） | §9.2：元素不得持有 `Texture` |
| 生态约束默认值（坡度/湿度/离水） | **树生成器**给默认，**群系**可覆盖 | §10.3 |
| 物种 → core 三分类的映射 | **场景**（本文 §7） | core 只有 `conifer/broadleaf/birch` |

> 一句话：**树负责形状与预算，场景负责尺寸、层级、位置与材质。**

---

## 2. ABI：唯一调用面

```js
// —— 场景调用树，只有这一个入口。树不得被 greybox 以别的方式直接构建。
const inst = buildTreeInstance({
  speciesId,   // string，manifest 主键
  variant,     // int，同种形态变体
  seed,        // uint32，场景注入（见 §6）
  lod,         // 0 | 1 | 2，场景决定
  atlasSlots,  // { bark, leaf } → 图集槽描述符；树不得自建 THREE.Texture
});

// inst 的形状（字段名冻结，值随树种变）
{
  parts,             // [{ geometry, materialSlot: 'bark' | 'leaf' }] —— 已归一化：地面 y=0，最高点 y=1
  normHeight,        // 归一化除数（米）——场景反解缩放用
  sourceHeight,      // 原型原始高度（米）——只做记账
  crownRatio,        // 2 × **叶冠**水平半径 / normHeight（不是名义 crownRadius）
  crownBaseRatio,    // 冠底高度 / normHeight（§10.4 第一个漏项）
  rootDepthRatio,    // 根系埋深（归一化单位）；banyan 的气根/板根低于 0
  bounds: { radius, height },  // radius = **占位足迹**（含板根），不是冠半径
  tri,               // 该 LOD 的三角面数（记账，不是估算）
  materialSlots: ['bark', 'leaf'],  // 该几何用到哪几组材质
}
```

> **为什么是 `parts` 不是单个 `geometry`**：树皮与叶片必须走两套材质（§5），
> 合成一个几何就只能有一张贴图。切片（banyan L0）证明这条不是可选项。
>
> **`crownRatio` 只量叶片**：banyan 的全顶点水平半径是 2.15 倍（板根 + 气根），
> 用全顶点会得到 2.15 而名义冠只有 1.4 —— 场景按 2.15 反解会把树压成饼。

场景侧反解（**这段是契约，不是示例**）：

```js
const h = tree.height;                        // core 给的树高（米）
const radial = tree.canopy / (h * inst.crownRatio);
dummy.scale.set(h * radial, h, h * radial);   // y 用 h，x/z 用冠径反解
```

> `canopy/h` 仍由 E5 的 0.95–1.15 控制；树只决定"在这个比例下长什么样"。
> 反解公式与 `07-tree-integration-plan.md` §1.1 一致，本文是它的冻结版。

---

## 3. 单位与归一化

- 树生成器输出**归一化几何**：地面 `y = 0`，最高点 `y = 1`。**不输出米制绝对尺寸。**
  （例外：板根/气根可以低于 0，深度由 manifest 的 `rootDepthRatio` 声明。）
- 归一化除数是 **实际最高点 `maxY`**，不是名义高度 `H`：

```text
Hnorm = max(bark/leaf/root 的 maxY)   // 气根低于 0 不影响
geometry.position /= Hnorm
normHeight = Hnorm
sourceHeight = 原型名义高度
crownRatio = 2 * crownRadius / Hnorm
```

> 用 `maxY` 而不是 `H`：云杉叶顶只到名义高度的 ~96%，按 `H` 归一化会让渲染树高凭空少 4%，
> E5 的"树高/块宽"会假性下滑。这条教训来自 `07` §1.1，写进契约防止重复踩。

- 倾角、风向、坡度对齐由场景在实例矩阵上做，树保持 `+Y` 向上、正面朝 `+Z`。

---

## 4. species manifest（扩树的唯一入口）

`layers/assets/tree/lib/tree-species.manifest.json`（新建）。**这是本文最有约束力的一张表**：
场景只读这张表，不认具体的 `speciesId` 分支。

| 字段 | 类型 | 说明 |
|---|---|---|
| `speciesId` | string | 主键，稳定不变（`banyan`、`spruce`、`crown-broadleaf-v1`） |
| `silhouetteClass` | enum | `conical` / `rounded` / `umbrella` / `columnar` / `weeping` / `palm` |
| `phenology` | enum | `evergreen` / `deciduous`（§14 #4 开放；不做季节就不拆材质） |
| `heightRange` | `[min, max]` m | 原型**原始**高度，供 `sourceHeight` 核对 |
| `crownRatioRange` | `[min, max]` | **实测**叶冠比（由适配器从几何量出来，不是参数区间）；资格判定用它 |
| `crownBaseRatio` | number | 冠底 / 树高；决定树下能否穿行 |
| `rootDepthRatio` | number | 板根/气根低于地面的深度（归一化单位）；C1 用它定下界 |
| `maxTiltDeg` | number | 允许最大倾角（榕树低、松高） |
| `triByLod` | `{0,1,2}` | 各层级面数上限 |
| `materialSlots` | string[] | `bark` / `leaf` 的子集 |
| `atlasSlotsNeeded` | string[] | 需要哪些图集槽（`bark` / `deciduous` / `evergreen`） |
| `budgetTier` | `heavy`/`normal`/`light` | 降级倾向：heavy 更早切 L1（§10.4 第三个漏项） |
| `variants` | int | 形态变体数；`variant` 的取值范围 |
| `status` | `experimental`/`default`/`retired` | `experimental` 只能由调用方显式授权；场景桥默认拒绝 |

**扩树的操作步骤（三步，场景零改动）：**

1. 在 manifest 加一行（上面这张表的字段全填）。
2. 在树生成器注册 `speciesId → builder`。
3. 跑 §9 的契约测试（归一化 / 确定性 / 预算 / manifest 一致性）。

> 任何需要改 `web/greybox.js` 才能加树的做法，都说明契约漏了一项 —— 先补契约，不要补分支。

### 4.1 `roles`：冠幅带挂在**角色**上，不挂在物种上

E5 的 `冠幅/树高 0.95–1.15` 是**在 `concept/1.jpg` 上量出来的森林阔叶**，不是"所有树"的公理
（spec §7.2 D28）。所以 manifest 分两层：

```json
{
  "roles": {
    "forest.broadleaf": {
      "crownBand": [0.95, 1.15],
      "status": "measured",
      "source": "concept/1.jpg 三棵阔叶 0.93/1.06/1.15"
    }
  },
  "species": { "banyan": { "crownRatioRange": [2.05, 2.25], "status": "pipeline-only" } }
}
```

| 概念 | 归谁 | 含义 |
|---|---|---|
| `crownRatioRange` | **物种** | 全部变体的**实测包络**。生成端的事实，只做合理性上界。 |
| `variantRatios` | **物种**（可选） | 每个变体的**实测区间** `[[lo,hi], ...]`，下标 = `variant`。 |
| `crownBand` | **角色** | 这个角色能接受的区间。场景端的验收口径。 |
| 资格 | **校验** | **(物种, 变体) 的区间 ⊆ 角色带**。**不是"压多少倍能塞进去"。** |

**四个层级，别混**（每个数字回答一个不同的问题）：

```text
族包络   0.75–1.33   参数能抽到哪（tree-topology-coverage §可复算口径）
物种包络 2.05–2.25   这个物种实际长出来多少（manifest.crownRatioRange）
变体区间 [1.00,1.05] 这个变体在各 seed 下的包络（manifest.variantRatios[i]）
角色带   0.95–1.15   这个角色能接受什么（manifest.roles[*].crownBand）
```

**资格判在"变体区间 ⊆ 角色带"这一层。** 粒度不用物种级，是因为变体之间的跨度可能比带宽还大
（垂柳 3 变体实测跨 **0.47**，带宽只有 **0.20**）—— 按物种整段判，多变异物种**永远进不了带**。

四条硬规则：

1. **没有压扁这条路**。不合格的物种/变体不让演这个角色，不允许靠非等比缩放把比例"调"进带。
   （`maxCrownSquash` 字段已删除 —— 它存在的唯一作用就是掩盖压扁。）
2. **`measured` 角色必须有 `source`**，否则 `validateManifest` 报错。没有出处的带就是拍的。
3. **`provisional` 角色不能用来判 E6**。目前只有 `forest.broadleaf` 是 measured；
   wetland / desert / canyon 的带**还没测**，登记但不判分。
4. **`variantRatios` 必须跨 seed 采样（≥8 个）后写区间，禁止单样本。**
   反例就在仓库里：垂柳 v2 单样本量到 **1.05**（恰好进带），跨 10 个 seed 后是 **1.16–1.47**，根本不进带。

> 为什么不留"全局一个带"：加棕榈、平顶伞、垂柳、竹时，全局带会积累一串"除 X 以外"，
> 那就是判据死了。角色带让每个预设各自成立，物种只在"能不能演"这一层被比较。

### 4.2 祖父条款：旧树豁免，但不得当作"符合契约"

现有默认树（`layers/assets/tree/legacy/tree-model.js`）的**模型冠宽是 0.47·h**（`greybox.js` L3046 的实测常数），
场景靠 `radial = canopy / (h × 0.47) ≈ 2.04` 把它**横向拉伸 2 倍**才得到 E5 的 0.96。

也就是说：**现在森林里的树本来就被拉宽了一倍**，和"压扁 banyan"是同一个机制，方向相反。

- 旧树**豁免**到 P3-C 的树替换，不在本契约的判定范围内；
- 但**不得**用"E5 冠幅比 0.96 已达标"来证明旧树符合本契约的形态要求；
- 新接入的树（含球冠引擎）一律按 §4.1 判 —— 生成端就要是角色带里的比例。

---

## 5. 材质与图集槽

- 材质分组沿用 `terrain-element-generator.md` §11.1：**`Bark` / `Evergreen` / `Deciduous`，树专用 ≤3 组**。
- 树生成器**不得持有独立 `THREE.Texture`**（§9.2）。贴图通过 `atlasSlots` 传入。
- v1 实现允许"两套材质"（`archBarkMat` / `archLeafMat`）作为**临时实现**，但 `atlasSlots` 参数必须先占位，
  否则后补图集时要改 ABI —— 那就是破坏契约。
- 叶片的 `customDepthMaterial` 必须带同一张 `map` + 同一 `alphaTest`，否则阴影是方块（`07` §1.2 的教训）。

---

## 6. 确定性

- 树**不得调用 `Math.random()`**（§9.2）。随机流由场景注入。
- 派生规则冻结为：

```text
rng = sfc32(hash32(seed, speciesId, variant))
```

- `hash32` 用 FNV-1a 或等价实现，写进 `layers/assets/tree/lib/tree-prng.js`，树与场景共用同一份。
- 验收：同 `(seed, speciesId, variant, lod)` 连续构建 100 次，顶点缓冲**字节一致**。

---

## 7. 物种 → core 三分类的映射（场景侧，`07` §1.3 的冻结版）

| preset | `conifer` (sp=0) | `broadleaf` (sp=1) | `birch` (sp=2) |
|---|---|---|---|
| forest | `spruce` | `banyan` 2/3 · `weeping` 1/3 | 旧树 |
| canyon | `spruce` | `twisted-pine` | 旧树 |
| wetland | — | `weeping` | 旧树 |
| meadow | `spruce` | `banyan` / `weeping` | 旧树 |
| desert | — | `twisted-pine`（少量） | 旧树 |

> 上表的 `banyan` / `weeping` / `twisted-pine` 在球冠引擎建成前都是**临时占位**，
> manifest 里标 `status: experimental`。**映射表归场景维护**，加树不改这张表 ——
> 只改被映射到的 `speciesId`。
>
> **⚠ 2026-11-15 起：这张表是"想用谁"，不是"谁合格"。**
> 合格与否按 §4.1 的角色带判：当前只有 `forest.broadleaf` 是 `measured`，而 banyan 的
> 实测叶冠比 2.05–2.25 **不被** 0.95–1.15 包含 ⇒ **forest 阔叶角色现在没有合格物种**。
> 所以本表在 `forest` 行仍是"管线验证用"，不能据此宣布视觉合格。

---

## 8. 预算

- 总量目标沿用原 P3-A 的 A4：240 m 单帧 **43–72 万 tri**。
- 树的预算公式：`Σ(species 实例数 × triByLod[当前层]) ≤ 树预算份额`。
- `tri` 必须来自真实 `geometry.index.count/3`，**不写估算值**；`?tree=archetype` 打开时在
  `__treeStats` 里暴露 `{count, tri, materials, drawCalls, builtMeshes}` 供 `tools/shot.mjs` 读
  （2026-11-16 起写入截图元数据）。`drawCalls` = 当前帧**可见**的 InstancedMesh 数；
  预建但当前档不用的 mesh 不计 draw call。
- 记账口径与 `AGENTS.md` §3 一致：任何写进文档的数字都要能复现。

---

## 9. 契约的验收（这就是 T1/T2 的测试清单）

| # | 测试 | 通过条件 |
|---|---|---|
| C1 | 归一化 | 对每个 manifest 物种：`maxY ≈ 1`（±1e-3）、`minY ≥ -(rootDepthRatio + 1e-3)`（板根/气根允许低于 0） |
| C2 | 归一化反解 | `sourceHeight × (1/normHeight)` 的缩放链走完，实例包围盒高度 = 场景给的 `h`（±2%） |
| C3 | 确定性 | 同 `(seed, speciesId, variant, lod)` 100 次，顶点缓冲字节一致 |
| C4 | manifest 一致性 | `crownRatio` 落在 `crownRatioRange` 内；`tri ≤ triByLod[lod]`；`materialSlots ⊆ {bark,leaf}` |
| C4b | 角色资格 | `(物种, 变体)` 的实测区间 ⊆ `role.crownBand`；`measured` 角色必须带 `source`；`variantRatios` 跨 seed 采样（≥8）后写区间；标 `default` 的物种至少要能被一个 `measured` 角色接受 |
| C5 | 无泄漏 | 构建过程不产生新 `THREE.Texture`；`THREE.Material` 计数不随实例数增长 |
| C6 | 默认路径零变化 | `?tree=archetype` **关**时，同 seed 两图**逐像素差 = 0**（`tools/img-diff.py`（未入库）） |
| C7 | 预算 | 75 棵全 L0 时，`__treeStats.tri` 落在 §8 的树预算份额内 |

**纵向切片（不是可选项）**：契约必须用**一棵真实的树**（banyan，L0，默认关）走完 C1–C7。
纯文档契约没有切片验证等于没冻结 —— 切片失败就改契约，不要改树的形状去迁就接口。

---

## 10. 与 `07` §0.3 五个待拍板项的关系

| # | 07 的问题 | 本文的取值 | 理由 |
|---|---|---|---|
| 1 | 范围：banyan 单树种 vs 四树种 | **banyan 单树种纵切** | 契约需要一个最小切片验证；四树种一起上会把契约错误放大 4 倍 |
| 2 | forest broadleaf 映射 | **banyan 2/3 + weeping 1/3，birch 留旧树** | 都标 `experimental`；球冠引擎到位后只改映射目标，不改表结构 |
| 3 | 材质：两套 vs 重映射图集 | **两套材质（临时）+ `atlasSlots` 参数先占位** | 实现快；ABI 已留图集槽，后补不改签名 |
| 4 | LOD：回退旧 L1/L2 vs 补新 LOD | **`?lod=auto` 先回退旧 `tree-model.js`** | 当前默认全 L0，回退不产生回归；新 LOD 留给 P3-D |
| 5 | 球冠引擎先建 vs banyan 占位 | **不互斥：契约用 banyan 验证，球冠作为新 `speciesId` 并行开发** | 这正是 manifest 存在的意义 —— 球冠到位即接入，场景零改动 |

> 第 5 条直接回答"树生成器那边还能不能继续细化/扩树"：**能，而且不用等场景。**
> 球冠引擎在树侧按 manifest 字段开发，`status: experimental` 挂进去就能 A/B。

---

## 11. 切片发现（2026-11-15，banyan L0，测试驱动）

契约不是写完就算数。第一次纵向切片（`test/tree-adapter.test.ts`，11 个测试）改了契约三处，
每一处都是"照着文档实现会做错"的地方：

| # | 原契约写法 | 实际 | 改法 |
|---|---|---|---|
| 1 | `min.y ≈ 0`（根在地面） | banyan 板根/气根到 **-0.15 m** | 加 `rootDepthRatio`，C1 下界按它算 |
| 2 | 单个 `geometry` | 树皮与叶片两套材质，合成一个就没法贴图 | ABI 改 `parts: [{geometry, materialSlot}]` |
| 3 | `crownRatio = 2×冠半径/H` | 名义冠 1.4，**实际叶冠 2.15**（卡片外沿） | 只量叶片顶点；`bounds.radius` 另存**占位足迹**（含板根） |
| 4 | 资格按**物种**整段判 | 变体跨度 0.47 > 带宽 0.20 ⇒ 多变异物种永远进不了带 | 资格改到 **(物种, 变体)**；`variantRatios` 写区间，≥8 seed 采样 |

**第 3 条的连带结论（重要）**：banyan 的叶冠比 2.15 不被 `forest.broadleaf` 角色带 0.95–1.15 包含，
**场景不能靠横向压扁把它"调"进带**（压 1.78 倍就是饼状树）。
所以契约把冠幅带挂到**角色**上（§4.1），并把 banyan 标成 `status: pipeline-only`：
它只用于验证管线，`registerManifest` / `attach` 都会拒绝把它当默认树。

> 这条同时给树侧下了明确的工单：**球冠引擎必须在生成端把叶冠比做到 0.95–1.15**，
> 不能指望场景压扁。这是"扩更多树"时最容易踩的坑，现在写进契约了。

**尚未验证**：C7（预算）等场景侧实例数确定后再测。C6（默认路径逐像素零差）已在
`?tree=archetype` 接进 `greybox.js` 后测过：关掉开关，改前/改后同 seed 两图 `changed_px = 0`
（2026-11-16，`12-lod-bridge-2026-11-16.md` §4）。

**场景侧桥（2026-11-15，2026-11-16 扩为两段式）**：`layers/assets/tree/lib/tree-scene-bridge.js` 职责是把
`trees[]` 变成按 `species+variant+geometrySeed+lod` 分组的 `InstancedMesh`，接入 `greybox.js` 只需：

```js
const bridge = DioramaTreeScene.attach({
  THREE, adapter, manifest, trees, materials,
  allowExperimental: true, // 只用于预览/评估；默认树无需此项
});
scene.add(bridge.group);
bridge.update(camera.position);   // 相机一动只重分档，不重建几何
```

树记录可选带 `geometrySeed`（或 `seed`）：相同种子共享几何、保留 instancing；不同种子生成不同树形。未提供时使用 `attach({seed})` 的公共 seed，最大化几何复用。

`attach()` 一次建好所有 `(species, variant, geometrySeed, lod, 材质槽)`；`update(camPos)` 只重写实例矩阵与
`count`/`visible`。变体在每一档都建 —— `crown` 引擎的 L1/L2 也按 variant 取 profile，
“只给 L0 建变体”会改变变体 1 的远景形态。

它默认拒绝 `pipeline-only` 与 `experimental` 物种；预览/评估必须显式传 `allowExperimental: true`，
`pipeline-only` 还需单独传 `allowPipelineOnly: true`。几何按 `(species, variant, geometrySeed, lod)` 复用；
相同种子的 75 棵树不会变成 75 份独立几何。
`update()` 的验收（2026-11-16）：转相机 `byLod` 0/0/75 → 7/23/45 → 0/23/52 → 0/0/75，
可见 mesh 10–20、总 draw call 30–38（≤54），同机位 tri 与改动前一致。

---

## 12. 风险与已知缺口

| 风险 | 触发信号 | 处理 |
|---|---|---|
| 契约漂移 | `greybox.js` 里出现 `speciesId === 'xxx'` 分支 | 说明缺 manifest 字段；补字段，不加分支 |
| 材质碎片化 | 每加一个树种，`renderer.info.materials` 涨 | 违反 §9.2；回退到 `atlasSlots` |
| 树自选 LOD | 树内部按距离切层 | 违反 §9.2；层级判断只允许在场景 |
| 预算账对不上 | 文档里的 tri 与 `__treeStats` 不一致 | 以 `__treeStats` 为准，改文档 |
| 球冠接入时才发现单位不对 | 切片时实例高度 ≠ `h` | C2 不通过 → 改契约的归一化定义，不改树的形状 |
| **角色带被当成放宽判据的出口** | 新角色一加就带一条刚好容纳某个物种的 `crownBand` | `measured` 角色必须有 `source`；无出处只能 `provisional`，且不得用于 E6 |

**已知缺口（v1 明确不做）**：季节/物候切换（§14 #4 未决）、新 LOD 分级（P3-D）、
图集真实合并（v1 只有槽位占位）、放置清单导出（`terrain-element-generator.md` §11.2，等 `P3-A` 的契约落地后再接）。
