import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';

let Adapter: any;
let Bridge: any;
let manifest: any;

beforeAll(async () => {
  (globalThis as any).THREE = THREE;
  for (const p of [
    '../lib/tree-prng.js',
    '../lib/tree-primitives.js',
    '../lib/tree-skeleton.js',
    '../lib/tree-crown.js',
    '../lib/tree-archetypes.js',
    '../lib/tree-adapter.js',
    '../lib/tree-scene-bridge.js',
  ]) {
    await import(/* @vite-ignore */ p);
  }
  Adapter = (globalThis as any).DioramaTreeAdapter;
  Bridge = (globalThis as any).DioramaTreeScene;
  manifest = JSON.parse(readFileSync(new URL('../lib/tree-species.manifest.json', import.meta.url), 'utf8'));
  Adapter.registerManifest(manifest);
});

describe('橡树 adapter / scene bridge 最小接入', () => {
  it('新骨架可以通过 adapter 归一化，并被 bridge 实例化', () => {
    const inst = Adapter.buildTreeInstance({
      speciesId: 'crown_oak',
      variant: 0,
      seed: 7,
      lod: 0,
      buildOptions: { oakSkeleton: true, oakForm: 'open', oakLeaf: true },
    });
    expect(inst.parts.length).toBe(2);
    expect(inst.crownRatio).toBeGreaterThan(0.8);
    let maxY = 0;
    for (const part of inst.parts) {
      const ys = part.geometry.getAttribute('position').array;
      for (let i = 1; i < ys.length; i += 3) maxY = Math.max(maxY, ys[i]);
    }
    expect(maxY).toBeCloseTo(1, 2);

    const materials = {
      bark: new THREE.MeshBasicMaterial(),
      leaf: new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
    };
    const trees = [{ speciesId: 'crown_oak', x: 0, z: 0, h: 20, canopy: 20, variant: 0, geometrySeed: 7, rotY: 0 }];
    const bridge = Bridge.attach({
      THREE,
      adapter: Adapter,
      manifest,
      trees,
      materials,
      allowExperimental: true,
      buildOptions: { oakSkeleton: true, oakForm: 'open', oakLeaf: true },
      lod: 'auto',
      maxLod: 2,
      cam: { x: 0, y: 0, z: 0 },
      view: { heightPx: 1000, fovDeg: 38 },
    });
    expect(bridge.group.children.length).toBeGreaterThan(0);
    expect(bridge.stats.meshes).toBe(2);
    expect(bridge.stats.instances).toBe(2);
    expect(bridge.stats.byLod[0]).toBe(1);
    expect(bridge.stats.tri).toBeGreaterThan(1000);
  });

  it('相机拉远时 bridge 会切到 L1/L2，且实例矩阵有限', () => {
    const materials = {
      bark: new THREE.MeshBasicMaterial(),
      leaf: new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
    };
    const trees = [{ speciesId: 'crown_oak', x: 0, z: 0, h: 20, canopy: 20, variant: 0, geometrySeed: 7, rotY: 0 }];
    const bridge = Bridge.attach({
      THREE,
      adapter: Adapter,
      manifest,
      trees,
      materials,
      allowExperimental: true,
      buildOptions: { oakSkeleton: true, oakForm: 'open', oakLeaf: true },
      lod: 'auto',
      maxLod: 2,
      cam: { x: 0, y: 0, z: 0 },
      view: { heightPx: 1000, fovDeg: 38 },
    });
    const far = bridge.update({ x: 0, y: 0, z: 1000 });
    expect(far.byLod[2]).toBe(1);
    expect(far.meshes).toBe(2);
    const mids = bridge.update({ x: 0, y: 0, z: 200 });
    expect(mids.byLod[1] + mids.byLod[2]).toBe(1);
    for (const mesh of bridge.group.children) {
      for (const v of mesh.instanceMatrix.array) expect(Number.isFinite(v)).toBe(true);
    }
  });
});
