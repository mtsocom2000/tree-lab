# tree-lab

按形态特征分类的程序化树资产库，提供 Three.js 四视图与 Orbit 实时预览，专注树形生成、几何/材质构建和实时渲染诊断。

## 快速开始

```bash
npm install
npm run dev          # http://127.0.0.1:4100/
npm test
npm run shot -- --page index.html --out /tmp/tree.png
node scripts/hash.mjs   # 几何/纹理哈希对比（需本地服务）
```

`index.html` 提供 front / side / 45° / top 四视图、Orbit 视口和资产信息栏；可切换物种、LOD、seed，并查看枝叶与叶片细节。`?branch=0` / `?leaf=0` 可关闭对应特写；顶栏「仅枝干」或 `?skeleton=1` 只显示树干与枝，便于检查骨架和剪影（变体选择已移除，`?variant=` 仍可指定）。

画质基线（L0）默认使用 `MeshStandardMaterial`、sRGB 贴图和 ACES 色调映射；`?look=legacy` 可回退旧 Lambert 光照作 A/B。见 [`docs/render-baseline.md`](docs/render-baseline.md)。

LOD：`?lod=0|1|2` 预览三档；预算和已知问题见 [`docs/lod-status.md`](docs/lod-status.md)，几何覆盖率诊断见 [`docs/lod-coverage.md`](docs/lod-coverage.md)。橡树 L0 默认约 5.6 万张八叶复合小枝卡（`oakSprigTex`，单叶约 13–15 cm × 7.8–8.8 cm，冠径≈1.1 倍树高），`?oakleaf=1` 旧开关已无差异。

## 确定性

同一 `(species, variant, seed, lod)` 稳定生成一致几何；seed 同时驱动纹理变化。

- `?seed=111` 固定预览一棵树；
- `?seed=random` 每次刷新随机；
- 不传时使用默认 seed `20261105`。

## 多树预览

`grove.html?species=spruce&seed=111&count=24&patch=46` 用于检查多株树同时渲染时的视觉变化、性能统计和 LOD。

## 物种与文档

当前实现 12 个物种：云杉、垂柳、黄山松、马尾松、油松、夏栎、香樟、垂枝白桦、榕树、毛竹、棕榈和槟榔。棕榈为掌状深裂叶，槟榔为羽状复叶。

- [树形分类基线](docs/tree-topology-coverage.md)：结构角色与拆分依据。
- [橡树评分脚本](docs/oak-scoring.md)：固定条件四视图、叶片/枝干 mask 与多 seed 报告。
- [树种目录](docs/asset-species.md)：物种名称、形态特征与实现 profile。
- [树资产建模与验收](docs/asset-tree.md)：几何、连接、姿态与多视图检查。
- [阔叶球冠验收卡](docs/crown-acceptance.md)：橡树/香樟参考图口径、硬验收项与升级顺序。
- [树生成与实时渲染契约](docs/tree-render-contract.md)：adapter、manifest、LOD 与实例化接口。
- [棕榈物种锁定](docs/palm-species-lock.md)：棕榈/槟榔参数依据与叶片口径。
- [树种状态体检](docs/species-status.md)：历史视觉观察；当前预算以 manifest 和 LOD 文档为准。
- [渲染基线](docs/render-baseline.md)、[LOD 状态](docs/lod-status.md)、[LOD 覆盖诊断](docs/lod-coverage.md)。

## 结构

```
index.html                 四视图 + Orbit 预览
grove.html                 多树渲染诊断预览
card-probe.html            叶片卡近景探针
lib/
  tree-prng.js             确定性随机数
  tree-primitives.js       几何原语
  tree-crown.js            冠形生成
  tree-archetypes.js       物种 builder
  tree-textures.js         树皮 / 叶片纹理
  tree-adapter.js          manifest 到 builder 的适配
  tree-scene-bridge.js     Three.js 实例化与视距 LOD bridge
  tree-species.manifest.*  物种清单（JSON 为唯一真相源）
docs/                      树形、物种、生成、实时渲染与诊断文档
reference/                 物种参考图
tests/                     生成器与渲染接口测试
scripts/                    本地服务、截图及几何审计工具
```

## 已知边界

- `lib/*.js` 使用经典脚本和全局对象；网页与 Node 测试统一使用 Three.js。
- `tree-scene-bridge.js` 仅做 Three.js 树实例批处理；多树位置和变换由本地预览调用方提供。
- `vendor/` 保留了共享材质/面板代码；`legacy/tree-model.js` 仅作对照。
- 榕树目前标为 `pipeline-only`；其他树种状态以 manifest 为准。
