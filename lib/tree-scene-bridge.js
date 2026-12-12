/**
 * **Three.js 实例桥** —— 把树实例描述变成分组好的 InstancedMesh。
 *
 * 契约见 `docs/tree-render-contract.md`。它只消费调用方提供的 `trees[]` 描述数组，
 * 不依赖预览页面，可独立测试和复用。
 *
 * 在任意 Three.js 渲染器中使用：
 *   const bridge = DioramaTreeScene.attach({ THREE, adapter, manifest, trees, materials });
 *   scene.add(bridge.group);
 *   bridge.update(camera.position);   // 相机移动时重分档
 *
 * **两段式 LOD**（2026-11-16，P0-Bridge 欠账 ①）：
 *   1. `attach()` 一次建好 `species × variant × lod × 材质槽` 的全部 mesh；
 *   2. `update(camPos)` 每帧只重算距离 → 重写实例矩阵 → 改 `count` / `visible`。
 * 几何只在 attach 时构建一次，相机移动不新建任何对象。
 *
 * 不生成树木布局；实例的位置、尺寸与朝向由调用方提供。
 */
(function (global) {
  'use strict';

  const LOD_LEVELS = 3;

  /** 同一 species+variant+geometrySeed+lod 只构建一次几何，靠实例矩阵复用。 */
  function groupKey(speciesId, variant, geometrySeed, lod) {
    return speciesId + '|' + variant + '|' + geometrySeed + '|' + lod;
  }

  /** 相机参数接受 Vector3（x/z）或 [x,y,z]；都没有时退回树描述自带的距离。 */
  function cameraXZ(cam) {
    if (!cam || typeof cam !== 'object') return null;
    const x = Array.isArray(cam) ? cam[0] : cam.x;
    const z = Array.isArray(cam) ? cam[2] : cam.z;
    if (typeof x !== 'number' || typeof z !== 'number') return null;
    return { x, z };
  }

  function distanceToCamera(t, cam) {
    const c = cameraXZ(cam);
    if (c) return Math.hypot((t.x || 0) - c.x, (t.z || 0) - c.z);
    if (typeof t.dist === 'number') return t.dist;
    return Math.hypot((t.x || 0) - (t.camX || 0), (t.z || 0) - (t.camZ || 0));
  }

  function geometrySeedOf(tree, fallback) {
    const value = tree.geometrySeed === undefined ? tree.seed : tree.geometrySeed;
    return value === undefined ? fallback : (value >>> 0);
  }

  /**
   * LOD 选择。**阈值按像素，不按米**（坑 #124：换 fov/画幅后米制阈值就错）。
   *
   *   treePx = t.h · pxPerM，pxPerM = H_px / (2·d·tan(fov/2))
   *   ≥220 px → L0 / ≥90 px → L1 / 其余 → L2
   *
   * `maxLod` 默认 **1**（把 LOD 号**封顶**在 1）：L2 是极简代理，
   * 而 `'auto'` 会在投影尺寸很小时选择它；
   * 于是所有"树像不像"的判断都在看 3 片交叉面。诊断要 L2 时显式传 `lod: 2`。
   * 没给 `view`（老调用方）时才退回米制阈值。
   *
   * ⚠ 这是**上限**不是下限：第一版写成 `Math.max(lod, floor)`，结果 `Math.max(2, 1) = 2`
   * 反而把最远的 6 棵钉死在 L2 上。要的是 `Math.min(lod, 1)`。
   */
  function resolveLod(mode, t, cam, view, maxLod) {
    if (typeof mode === 'number') return mode;
    if (mode !== 'auto') return 0;
    const v = typeof view === 'function' ? view() : view;
    let lod;
    if (v && v.heightPx > 0 && v.fovDeg > 0) {
      const d = Math.max(1, distanceToCamera(t, cam));
      const pxPerM = v.heightPx / (2 * d * Math.tan((v.fovDeg * Math.PI) / 360));
      const treePx = (t.h || 10) * pxPerM;
      lod = treePx >= 220 ? 0 : treePx >= 90 ? 1 : 2;
    } else {
      const d = distanceToCamera(t, cam);
      lod = d < 25 ? 0 : d < 80 ? 1 : 2;
    }
    const cap = typeof maxLod === 'number' ? maxLod : 1;
    return Math.min(lod, cap);
  }

  function assertAllowed(speciesId, spec, allowPipelineOnly, allowExperimental) {
    if (spec.status === 'pipeline-only' && !allowPipelineOnly) {
      throw new Error(
        'tree-scene: "' + speciesId + '" is pipeline-only (leaf crown ratio ' +
        JSON.stringify(spec.crownRatioRange) + ' needs too much squash). ' +
        'Pass allowPipelineOnly:true for pipeline tests; do not ship it as default.'
      );
    }
    if (spec.status === 'experimental' && !allowExperimental) {
      throw new Error(
        'tree-scene: "' + speciesId + '" is experimental. ' +
        'Pass allowExperimental:true only for preview or evaluation.'
      );
    }
    if (spec.status !== 'default' && spec.status !== 'experimental' && spec.status !== 'pipeline-only') {
      throw new Error('tree-scene: "' + speciesId + '" has non-shippable status "' + spec.status + '"');
    }
  }

  function attach(opts) {
    const o = opts || {};
    const THREE = o.THREE;
    const adapter = o.adapter;
    const manifest = o.manifest;
    const trees = o.trees || [];
    const materials = o.materials || {};
    const allowPipelineOnly = !!o.allowPipelineOnly;
    const allowExperimental = !!o.allowExperimental;
    const seed = o.seed === undefined ? 1 : o.seed;
    const defaultBuildOptions = o.buildOptions && typeof o.buildOptions === 'object' ? o.buildOptions : undefined;

    if (!THREE || !adapter || !manifest) {
      throw new Error('tree-scene: attach() needs { THREE, adapter, manifest }');
    }

    // 先收集每个物种实际用到的变体 —— 只构建调用方请求的形态。
    const variantsBySpecies = new Map();
    for (const t of trees) {
      const spec = manifest.species[t.speciesId];
      if (!spec) throw new Error('tree-scene: unknown species ' + t.speciesId);
      assertAllowed(t.speciesId, spec, allowPipelineOnly, allowExperimental);
      const variant = t.variant === undefined ? 0 : t.variant;
      const geometrySeed = geometrySeedOf(t, seed);
      let byVariant = variantsBySpecies.get(t.speciesId);
      if (!byVariant) {
        byVariant = new Map();
        variantsBySpecies.set(t.speciesId, byVariant);
      }
      let seeds = byVariant.get(variant);
      if (!seeds) {
        seeds = new Set();
        byVariant.set(variant, seeds);
      }
      seeds.add(geometrySeed);
    }

    const group = new THREE.Group();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const axisY = new THREE.Vector3(0, 1, 0);
    const matrix = new THREE.Matrix4();

    // ---- 第一段：为每个 (species, variant, geometrySeed, lod, 材质槽) 建一次 mesh ----
    // 相同 geometrySeed 可共享实例；同一棵树切档时保留种子和变体形态。
    const rows = [];
    const rowByKey = new Map();
    for (const [speciesId, variantsBySeed] of variantsBySpecies) {
      const variants = Array.from(variantsBySeed.keys()).sort((a, b) => a - b);
      for (let lod = 0; lod < LOD_LEVELS; lod++) {
        for (const variant of variants) {
          const geometrySeeds = Array.from(variantsBySeed.get(variant)).sort((a, b) => a - b);
          for (const geometrySeed of geometrySeeds) {
            const buildOptions = (trees.find((x) => x.speciesId === speciesId && (x.variant === undefined ? 0 : x.variant) === variant) || {}).buildOptions || defaultBuildOptions;
            const inst = adapter.buildTreeInstance({ speciesId, variant, seed: geometrySeed, lod, buildOptions });
            const row = { speciesId, variant, geometrySeed, lod, inst, tri: inst.tri, count: 0, meshes: [] };
            for (const part of inst.parts) {
              const material = materials[part.materialSlot];
              if (!material) {
                throw new Error('tree-scene: missing material for slot "' + part.materialSlot + '"');
              }
              const mesh = new THREE.InstancedMesh(part.geometry, material, Math.max(1, trees.length));
              if (THREE.DynamicDrawUsage) mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
              mesh.castShadow = true;
              mesh.receiveShadow = true;
              mesh.count = 0;
              mesh.visible = false;
              mesh.name = 'tree:' + speciesId + ':' + variant + ':' + geometrySeed + ':' + lod + ':' + part.materialSlot;
              group.add(mesh);
              row.meshes.push(mesh);
            }
            rowByKey.set(groupKey(speciesId, variant, geometrySeed, lod), row);
            rows.push(row);
          }
        }
      }
    }

    const stats = {
      trees: trees.length,
      meshes: 0,                          // 当前帧可见的 InstancedMesh 数（≈ 树贡献的 draw call）
      builtMeshes: group.children.length, // 预建总数，与相机无关
      instances: 0,
      tri: 0,
      byLod: { 0: 0, 1: 0, 2: 0 },
    };

    // ---- 第二段：只重算距离 + 重写矩阵，不建对象 ----
    function update(camPos) {
      for (const row of rows) row.count = 0;

      for (const t of trees) {
        const lod = resolveLod(o.lod, t, camPos, o.view, o.maxLod);
        const variant = t.variant === undefined ? 0 : t.variant;
        const geometrySeed = geometrySeedOf(t, seed);
        const row =
          rowByKey.get(groupKey(t.speciesId, variant, geometrySeed, lod)) ||
          rowByKey.get(groupKey(t.speciesId, 0, geometrySeed, lod));
        if (!row) continue;
        const i = row.count++;
        const h = t.h;
        const radial = t.canopy / (h * row.inst.crownRatio);
        pos.set(t.x || 0, t.y || 0, t.z || 0);
        quat.setFromAxisAngle(axisY, t.rotY || 0);
        scale.set(h * radial, h, h * radial);
        matrix.compose(pos, quat, scale);
        for (const mesh of row.meshes) mesh.setMatrixAt(i, matrix);
      }

      stats.meshes = 0;
      stats.instances = 0;
      stats.tri = 0;
      stats.byLod = { 0: 0, 1: 0, 2: 0 };
      for (const row of rows) {
        stats.byLod[row.lod] = (stats.byLod[row.lod] || 0) + row.count;
        if (row.count > 0) {
          stats.tri += row.tri * row.count;
          stats.instances += row.count * row.meshes.length;
          stats.meshes += row.meshes.length;
        }
        for (const mesh of row.meshes) {
          mesh.count = row.count;
          mesh.visible = row.count > 0;
          if (row.count > 0) mesh.instanceMatrix.needsUpdate = true;
        }
      }
      return stats;
    }

    update(o.cam || null);

    return { group, materials, stats, update };
  }

  global.DioramaTreeScene = { attach };
})(typeof window !== 'undefined' ? window : globalThis);
