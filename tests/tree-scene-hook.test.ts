import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import MANIFEST from '../lib/tree-species.manifest.json';

// 场景接线：只验证 `greybox` 需要的那条缝 —— 相机移动走 hook.update()，
// 不再重新 install()（重复 install 会每次新建一整套几何，几何/DC 都往上漂）。
let A: any;
let Hook: any;

beforeAll(async () => {
  (globalThis as any).THREE = THREE;
  const modules = [
    '../lib/tree-prng.js',
    '../lib/tree-primitives.js',
    '../lib/tree-skeleton.js',
    '../lib/tree-crown.js',
    '../lib/tree-archetypes.js',
    '../lib/tree-adapter.js',
    '../lib/tree-scene-bridge.js',
    '../lib/tree-scene-hook.js',
  ];
  for (const path of modules) await import(/* @vite-ignore */ path);
  A = (globalThis as any).DioramaTreeAdapter;
  Hook = (globalThis as any).DioramaTreeHook;
  A.registerManifest(MANIFEST);
});

// 这个 helper 放开 maxLod: 2 —— 本文件验的是"三档机件能重分档"，不是生产默认值；
// 生产默认（maxLod=1，L2 占位件不进场景）由下面单独一条断言。
function install(trees: any[], scene = new THREE.Scene()) {
  return Hook.install({
    THREE,
    scene,
    adapter: A,
    manifest: MANIFEST,
    textures: { barkTex: new THREE.Texture(), leafTex: new THREE.Texture() },
    oldMeshes: [],
    trees,
    maxLod: 2,
    allowExperimental: true,
    enabled: true,
  });
}

describe('场景接线：hook.update', () => {
  it('相机移动只重分档，不新增 mesh / 几何', () => {
    const hook = install([
      { speciesId: 'crown_oak', variant: 0, x: 0, y: 0, z: 0, h: 20, canopy: 22.8 },
      { speciesId: 'crown_oak', variant: 0, x: 0, y: 0, z: 50, h: 20, canopy: 22.8 },
      { speciesId: 'crown_oak', variant: 0, x: 0, y: 0, z: 200, h: 20, canopy: 22.8 },
    ]);
    const meshes = hook.group.children.length;
    // 未给相机时，桥按旧口径把世界原点当相机 → 0/50/200 m。
    expect(hook.stats.byLod).toEqual({ 0: 1, 1: 1, 2: 1 });

    const stats = hook.update({ x: 0, y: 0, z: 180 });
    expect(stats).toBe(hook.stats);
    expect(hook.stats.byLod).toEqual({ 0: 1, 1: 0, 2: 2 });
    expect(hook.group.children.length).toBe(meshes);
    hook.dispose();
  });

  it('生产默认 maxLod = 1：远处的树不会掉进 L2 占位件', () => {
    const scene = new THREE.Scene();
    const hook = Hook.install({
      THREE, scene, adapter: A, manifest: MANIFEST,
      textures: { barkTex: new THREE.Texture(), leafTex: new THREE.Texture() },
      oldMeshes: [],
      trees: [
        { speciesId: 'crown_oak', variant: 0, x: 0, y: 0, z: 0, h: 20, canopy: 22.8 },
        { speciesId: 'crown_oak', variant: 0, x: 0, y: 0, z: 200, h: 20, canopy: 22.8 },
      ],
      enabled: true,
      allowExperimental: true,
    });
    expect(hook.stats.byLod[2]).toBe(0);
    expect(hook.stats.byLod[1]).toBeGreaterThan(0);
    hook.dispose();
  });

  it('未启用时返回 null（默认路径零对象）', () => {
    expect(Hook.install({ THREE, scene: new THREE.Scene(), adapter: A, manifest: MANIFEST,
      textures: { barkTex: new THREE.Texture(), leafTex: new THREE.Texture() },
      trees: [], enabled: false })).toBeNull();
  });

  it('hook 默认拒绝 experimental 树，调用方必须显式授权', () => {
    expect(() => Hook.install({
      THREE, scene: new THREE.Scene(), adapter: A, manifest: MANIFEST,
      textures: { barkTex: new THREE.Texture(), leafTex: new THREE.Texture() },
      trees: [{ speciesId: 'crown_oak', variant: 0, x: 0, y: 0, z: 0, h: 20, canopy: 19.2 }],
      enabled: true,
    })).toThrow(/experimental/);
  });
});
