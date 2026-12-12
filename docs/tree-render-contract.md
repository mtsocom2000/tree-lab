# 树生成与实时渲染契约

> 本契约定义树几何、实例变换、LOD 与材质在 Three.js 实时渲染中的接口。
> 权威树种参数位于 [`../lib/tree-species.manifest.json`](../lib/tree-species.manifest.json)。

## 1. 组成

- `tree-archetypes.js` 按物种、变体、确定性 seed 和 LOD 生成几何。
- `tree-adapter.js` 读取 manifest、调用 builder、计算属性并把模型高度归一到 1。
- `tree-scene-bridge.js` 是可选的 Three.js InstancedMesh 批处理器：接收调用方提供的实例描述、材质和相机状态，负责实例化、LOD 选择与统计。
- `index.html`、`grove.html` 是本仓库的树资产预览与诊断页面；grove 展示多株树同时渲染的效果。

## 2. 生成接口

```js
const instance = adapter.buildTreeInstance({
  speciesId, // manifest 中的物种 ID
  variant,   // 同一物种内的形态变体
  seed,      // 确定性几何种子
  lod,       // 0、1 或 2
});
```

输出包含 `parts`（几何与 `bark` / `leaf` 材质槽）、`normHeight`、`sourceHeight`、`crownRatio`、`crownBaseRatio`、`rootDepthRatio`、`bounds`、`tri` 和 `materialSlots`。

可选 `buildOptions` 会原样转发给 builder；当前橡树新骨架用 `{ oakSkeleton: true, oakForm: 'open', oakLeaf: true }`。`tree-scene-bridge.attach()` 也接受同一个 `buildOptions`，并允许单个 tree descriptor 覆盖它。几何部件按实际最高点归一化到 `maxY = 1`；尺寸值描述树资产并用于实例缩放。

材质由渲染调用方按材质槽提供。生成器不应隐式创建 WebGL 纹理或持有渲染器状态。相同 `(speciesId, variant, seed, lod)` 应稳定地产生一致几何。

## 3. LOD 与批处理

- LOD 0、1、2 的面数上限以 manifest 的 `triByLod` 为准，实际三角数由生成几何统计。
- bridge 的自动 LOD 优先依据投影像素高度和调用方提供的视口信息计算；无法取得投影信息时才使用兼容的距离回退。
- 当前默认把自动档位限制在 LOD 1，因为多数物种 LOD 2 仍是极简代理；只有明确诊断时才开放 LOD 2。
- bridge 只使用调用方传入的实例变换、树高、冠幅和相机信息。
- `experimental` 与 `pipeline-only` 状态由 bridge 的显式开关控制。状态依据和当前质量记录见 manifest、[`species-status.md`](species-status.md) 与 [`lod-status.md`](lod-status.md)。

## 4. Manifest 维护

JSON 文件是物种参数唯一真相源；`tree-species.manifest.js` 是同步镜像。新增或修改物种时同步 builder、manifest 镜像、预览选项和对应测试。参数应描述树本身，例如高度范围、叶冠比例、枝下比例、材质槽、LOD 面数和变体数量。

manifest 中的 `roles` / `forest.broadleaf` 冠幅资格字段仍由适配器兼容校验，但不参与当前形态分类。移除这些字段时需同步迁移适配器与测试。

## 5. 质量检查入口

- `tests/`：生成确定性、树种参数同步、LOD 预算及形态行为检查。
- `scripts/audit-coverage.mjs`：按 front / side / top 投影测量叶几何覆盖率。
- `scripts/audit-attachment.mjs`：诊断叶片与枝干几何的连接距离。
- `docs/render-baseline.md`：Three.js 资产预览的材质与光照基线。
- `docs/lod-status.md`、`docs/lod-coverage.md`：当前 LOD 数据及投影覆盖诊断。
