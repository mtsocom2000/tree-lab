# 渲染基线（L0，2026-12-03）

> **性质**：画质基线，不是最终美术验收，也不包含 LOD。
> **目的**：先把「贴图 / 材质 / 光照」统一到与 `rms-3d` 一致的坐标，再做 LOD，避免 LOD 基于错误的材质返工。
> **A/B**：默认 `?look=base`；`?look=legacy` 回退旧 `MeshLambertMaterial` + 旧光照。

## 1. 改了什么

| 项 | legacy | base |
|---|---|---|
| 树体材质 | `MeshLambertMaterial` | `MeshStandardMaterial`，`roughness 0.78–0.92`、`metalness 0` |
| 贴图色彩空间 | 未标 sRGB | 所有树体 CanvasTexture 标 `SRGBColorSpace` |
| 各向异性 | 固定 8 | 取 `min(16, maxAnisotropy)` |
| 渲染 | 默认 | `ACESFilmicToneMapping`，`toneMappingExposure = 1.25` |
| 主光 | `#fff3dc` 2.2，高角度 | `#FFD29D` 2.5，保留旧高度角以保证预览阴影可见 |
| 半球光 | `#cfe3ff / #5a4a35` 1.05 | `#A9BDD0 / #8A6D53` 1.15 |
| 叶片暗部 | 无 | 叶卡加 `0x0a1406`、强度 0.35 的极低绿色自发光，模拟冠内反弹 |

说明：`rms-3d` 的秋季规格是低仰角主光；资产页为了四视图阴影不跑出画面，暂时保留较高的太阳位置，只对齐颜色与强度。场景接入时以 `SceneManager` 的季节规格为准。

## 2. 验证

- 橡树、云杉、棕榈、垂枝白桦、毛竹均检查过 L0：颜色/透明度/树干无异常。
- 橡树 1600×1000 主视口亮度均值：base 200.8 / legacy 197.5；base 不再整体偏暗，树冠暗部仍偏重。
- 原有 11 文件 / 75 例测试保持通过。

## 3. 还没做

- **树皮**：只有颜色 + bump，缺少真正的 roughness/normal 变化；近看仍偏平。
- **叶片**：没有透光/次表面散射；冠内暗部靠光照补，未做叶片背面提亮。
- **alpha 远处稳定性**：mip + alphaTest 的叶缘 coverage 还没做专门处理；这是 LOD 阶段的前置项。
- **图集**：仍是每树种独立 CanvasTexture，未合并成 rms-3d 的图集槽。
- **反射**：树不需要镜面反射；水面/湿叶反射不在本基线范围。

## 4. 下一步

按 `species-status.md` 的 LOD 债继续：先定 L1/L2 目标与轮廓检查，再逐树种替换。
