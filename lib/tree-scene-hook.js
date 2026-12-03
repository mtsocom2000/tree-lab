/**
 * **场景接线**（P0-Bridge 第 4 步的落地件）。
 *
 * 职责：把一个 240 m 场景的"旧树"整体换成 archetype 树。
 * 设计成**独立模块**，`greybox.js` 将来只需两行：
 *
 *   const hook = DioramaTreeHook.install({
 *     THREE, scene, adapter, scene: ..., manifest: DioramaTreeManifest,
 *     textures: tex, oldMeshes: treeMeshes.map(m => m.mesh),
 *     trees: treeInstances, enabled: params.get('tree') === 'archetype',
 *     allowExperimental: params.get('tree') === 'archetype',
 *   });
 *
 * 关掉时（enabled=false）返回 null，**不创建任何对象、不改任何状态** —— 默认路径零变化。
 *
 * 契约边界：材质由场景提供（这里从 tree-textures 造），元素不持有 Texture；
   * LOD 选择由桥按距离决定（'auto'），接线层不干预。
 * allowExperimental 必须由预览/评估调用显式设置；正式默认保持关闭。
 */
(function (global) {
  'use strict';

  function makeMaterials(THREE, textures) {
    const bark = new THREE.MeshLambertMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      map: textures.barkTex,
      bumpMap: textures.barkTex,
      bumpScale: 0.07,
    });
    const leaf = new THREE.MeshLambertMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      alphaTest: 0.5,
      map: textures.leafTex,
    });
    return { bark, leaf };
  }

  /**
   * @returns {{group, stats, update, dispose}|null} 未启用时返回 null。
   */
  function install(opts) {
    const {
      THREE, scene, adapter, manifest, textures, oldMeshes, trees, enabled, cam,
    } = opts || {};
    if (!enabled) return null;
    if (!THREE || !scene || !adapter || !manifest || !textures) {
      throw new Error('tree-hook: install() needs { THREE, scene, adapter, manifest, textures }');
    }

    adapter.registerManifest(manifest);
    const materials = makeMaterials(THREE, textures);

    const out = global.DioramaTreeScene.attach({
      THREE,
      adapter,
      manifest,
      trees: trees || [],
      materials,
      lod: opts.lod ?? 'auto',
      view: opts.view,          // {heightPx, fovDeg} 或返回它的函数：LOD 按像素判
      maxLod: opts.maxLod ?? 1, // 封顶在 L1：L2 是占位实现，默认不许进场景
      cam,
      allowPipelineOnly: false,
      allowExperimental: opts.allowExperimental === true,
    });

    scene.add(out.group);

    const hidden = [];
    for (const m of (oldMeshes || [])) {
      if (m && m.visible) {
        m.visible = false;
        hidden.push(m);
      }
    }

    return {
      group: out.group,
      materials,
      stats: out.stats,
      /** 相机移动时调用：只重算分档/矩阵，不新建几何（§6.2 ①）。 */
      update(camPos) {
        return out.update(camPos);
      },
      dispose() {
        scene.remove(out.group);
        for (const m of hidden) m.visible = true;
        out.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
        materials.bark.dispose();
        materials.leaf.dispose();
      },
    };
  }

  global.DioramaTreeHook = { install };
})(typeof window !== 'undefined' ? window : globalThis);
