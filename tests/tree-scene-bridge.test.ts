import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import MANIFEST from '../lib/tree-species.manifest.json';

// 场景侧桥：把「树实例描述」变成分组好的 InstancedMesh。
// 纯新增文件；greybox.js 不参与，所以这些测试不需要浏览器。
let A: any;
let S: any;

beforeAll(async () => {
  (globalThis as any).THREE = THREE;
  const prng = '../lib/tree-prng.js';
  await import(/* @vite-ignore */ prng);
  const primitives = '../lib/tree-primitives.js';
  await import(/* @vite-ignore */ primitives);
  const crown = '../lib/tree-crown.js';
  await import(/* @vite-ignore */ crown);
  const archetypes = '../lib/tree-archetypes.js';
  await import(/* @vite-ignore */ archetypes);
  const adapter = '../lib/tree-adapter.js';
  await import(/* @vite-ignore */ adapter);
  const bridge = '../lib/tree-scene-bridge.js';
  await import(/* @vite-ignore */ bridge);
  A = (globalThis as any).DioramaTreeAdapter;
  S = (globalThis as any).DioramaTreeScene;
  A.registerManifest(MANIFEST);
});

const materials = () => ({ bark: new THREE.MeshLambertMaterial(), leaf: new THREE.MeshLambertMaterial() });

function twoTrees() {
  return [
    { speciesId: 'banyan', variant: 0, x: 0, y: 0, z: 0, h: 20, canopy: 19.2, rotY: 0 },
    { speciesId: 'banyan', variant: 0, x: 5, y: 0, z: 0, h: 18, canopy: 19.2, rotY: 1.5 },
  ];
}

describe('场景桥：LOD', () => {
  it('auto（无 view 时退回米制）：<25 m 走 L0，25–80 m 走 L1，>80 m 走 L2', () => {
    const out = S.attach({
      THREE, adapter: A, manifest: MANIFEST, lod: 'auto', maxLod: 2,   // 放开 L2：这一条验的是三档机件
      materials: materials(), allowPipelineOnly: true, allowExperimental: true,
      trees: [
        { speciesId: 'crown_camphor', variant: 0, x: 0, y: 0, z: 0, h: 20, canopy: 19.2, dist: 10 },
        { speciesId: 'crown_camphor', variant: 0, x: 0, y: 0, z: 0, h: 20, canopy: 19.2, dist: 40 },
        { speciesId: 'crown_camphor', variant: 0, x: 0, y: 0, z: 0, h: 20, canopy: 19.2, dist: 120 },
      ],
    });
    expect(out.stats.byLod).toEqual({ 0: 1, 1: 1, 2: 1 });
    // 三档几何不同 → 至少 3 个组 × 2 材质槽
    expect(out.group.children.length).toBeGreaterThanOrEqual(6);
  });

  it('默认 maxLod = 1：L2 是占位件，远处封顶在 L1（不是 Math.max 的下限）', () => {
    const out = S.attach({
      THREE, adapter: A, manifest: MANIFEST, lod: 'auto',
      materials: materials(), allowPipelineOnly: true, allowExperimental: true,
      trees: [
        { speciesId: 'crown_camphor', variant: 0, x: 0, y: 0, z: 0, h: 20, canopy: 19.2, dist: 10 },
        { speciesId: 'crown_camphor', variant: 0, x: 0, y: 0, z: 0, h: 20, canopy: 19.2, dist: 400 },
      ],
    });
    // 近的照旧 L0；远的本来会落 L2，被封顶成 L1
    expect(out.stats.byLod).toEqual({ 0: 1, 1: 1, 2: 0 });
  });

  it('给了 view 就按像素分档：treePx = 树高 × pxPerM（≥220→L0，≥90→L1，其余→L2）', () => {
    const view = { heightPx: 900, fovDeg: 28 };
    // pxPerM = 900/(2·d·tan14°)，20 m 树：d=50 → 3610 px(L0)；d=300 → 120 px(L1)；d=700 → 52 px(L2)
    const mk = (dist: number) => ({ speciesId: 'crown_camphor', variant: 0, x: 0, y: 0, z: 0, h: 20, canopy: 19.2, dist });
    const near = S.attach({ THREE, adapter: A, manifest: MANIFEST, lod: 'auto', maxLod: 2, view, materials: materials(), allowPipelineOnly: true, allowExperimental: true, trees: [mk(50)] });
    const mid = S.attach({ THREE, adapter: A, manifest: MANIFEST, lod: 'auto', maxLod: 2, view, materials: materials(), allowPipelineOnly: true, allowExperimental: true, trees: [mk(300)] });
    const far = S.attach({ THREE, adapter: A, manifest: MANIFEST, lod: 'auto', maxLod: 2, view, materials: materials(), allowPipelineOnly: true, allowExperimental: true, trees: [mk(700)] });
    expect(near.stats.byLod).toEqual({ 0: 1, 1: 0, 2: 0 });   // ≈3610 px
    expect(mid.stats.byLod).toEqual({ 0: 0, 1: 1, 2: 0 });    // ≈120 px
    expect(far.stats.byLod).toEqual({ 0: 0, 1: 0, 2: 1 });     // ≈52 px
  });

  it('强制 lod 时所有树同档', () => {
    const out = S.attach({
      THREE, adapter: A, manifest: MANIFEST, lod: 1,
      materials: materials(), allowPipelineOnly: true, allowExperimental: true, trees: twoTrees(),
    });
    expect(out.stats.byLod).toEqual({ 0: 0, 1: 2, 2: 0 });
  });
});

describe('场景桥：attach', () => {
  it('同 species+variant 的树合到同一个 InstancedMesh（每个材质槽一个）', () => {
    const out = S.attach({
      THREE, adapter: A, manifest: MANIFEST, trees: twoTrees(),
      materials: materials(), allowPipelineOnly: true, allowExperimental: true,
    });
    // 分档不再在 attach 时冻结：L0/L1/L2 各建一组（每档 × 2 材质槽）。
    expect(out.group.children.length).toBe(6);
    const visible = out.group.children.filter((m: any) => m.visible);
    expect(visible.length).toBe(2);
    for (const mesh of visible) expect(mesh.count).toBe(2);
    expect(out.stats.meshes).toBe(2);
    expect(out.stats.builtMeshes).toBe(6);
    expect(out.stats.instances).toBe(4); // 2 棵树 × 2 个材质槽
    expect(out.stats.trees).toBe(2);
  });

  it('实例矩阵按契约公式缩放：x/z = h × 冠径反解，y = h', () => {
    const out = S.attach({
      THREE, adapter: A, manifest: MANIFEST, trees: twoTrees(),
      materials: materials(), allowPipelineOnly: true, allowExperimental: true,
    });
    const bark = out.group.children.find((m: any) => m.material === out.materials.bark);
    const m = new THREE.Matrix4();
    bark.getMatrixAt(0, m);
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    m.decompose(pos, quat, scale);

    const inst = A.buildTreeInstance({ speciesId: 'banyan', variant: 0, seed: 1, lod: 0 });
    const radial = 19.2 / (20 * inst.crownRatio);
    expect(scale.y).toBeCloseTo(20, 4);
    expect(scale.x).toBeCloseTo(20 * radial, 4);
    expect(scale.z).toBeCloseTo(20 * radial, 4);
    expect(pos.x).toBeCloseTo(0, 4);
  });

  it('默认拒绝 pipeline-only 物种（防止饼状树进默认路径）', () => {
    expect(() =>
      S.attach({ THREE, adapter: A, manifest: MANIFEST, trees: twoTrees(), materials: materials() }),
    ).toThrow(/pipeline-only/);
  });

  it('默认拒绝 experimental；显式授权后才允许用于预览/评估', () => {
    const trees = [{ speciesId: 'crown_camphor', variant: 0, x: 0, y: 0, z: 0, h: 20, canopy: 19.2 }];
    expect(() => S.attach({ THREE, adapter: A, manifest: MANIFEST, trees, materials: materials() }))
      .toThrow(/experimental/);
    expect(() => S.attach({ THREE, adapter: A, manifest: MANIFEST, trees, materials: materials(), allowExperimental: true }))
      .not.toThrow();
  });

  it('geometrySeed 可区分同树种同变体的实例，同时相同 seed 仍可实例化复用', () => {
    const out = S.attach({
      THREE, adapter: A, manifest: MANIFEST, lod: 0, allowExperimental: true,
      materials: materials(),
      trees: [
        { speciesId: 'crown_camphor', variant: 0, geometrySeed: 101, x: 0, y: 0, z: 0, h: 20, canopy: 19.2 },
        { speciesId: 'crown_camphor', variant: 0, geometrySeed: 202, x: 5, y: 0, z: 0, h: 20, canopy: 19.2 },
        { speciesId: 'crown_camphor', variant: 0, geometrySeed: 101, x: 10, y: 0, z: 0, h: 20, canopy: 19.2 },
      ],
    });
    const barkMeshes = out.group.children.filter((m: any) => m.name.endsWith(':0:bark'));
    expect(barkMeshes).toHaveLength(2);
    expect(barkMeshes[0].geometry).not.toBe(barkMeshes[1].geometry);
    expect(barkMeshes.map((m: any) => m.count).sort()).toEqual([1, 2]);
  });

  it('tri 记账 = 单株 tri × 实例数', () => {
    const out = S.attach({
      THREE, adapter: A, manifest: MANIFEST, trees: twoTrees(),
      materials: materials(), allowPipelineOnly: true, allowExperimental: true,
    });
    const inst = A.buildTreeInstance({ speciesId: 'banyan', variant: 0, seed: 1, lod: 0 });
    expect(out.stats.tri).toBe(inst.tri * 2);
  });
});

describe('场景桥：相机更新（update）', () => {
  const camphors = () => [
    { speciesId: 'crown_camphor', variant: 0, x: 0, y: 0, z: 0, h: 20, canopy: 22.8 },
    { speciesId: 'crown_camphor', variant: 0, x: 0, y: 0, z: 50, h: 20, canopy: 22.8 },
    { speciesId: 'crown_camphor', variant: 0, x: 0, y: 0, z: 200, h: 20, canopy: 22.8 },
  ];

  it('update 按新相机位置重分档，几何不重建', () => {
    const out = S.attach({
      THREE, adapter: A, manifest: MANIFEST, lod: 'auto', maxLod: 2,   // 验三档重分档
      materials: materials(), allowPipelineOnly: true, allowExperimental: true,
      trees: camphors(), cam: { x: 0, y: 0, z: 0 },
    });
    expect(out.stats.byLod).toEqual({ 0: 1, 1: 1, 2: 1 });
    const geoms = out.group.children.map((m: any) => m.geometry);

    // 相机移到 z=180：0 号 180 m(L2)、1 号 130 m(L2)、2 号 20 m(L0)
    out.update({ x: 0, y: 0, z: 180 });
    expect(out.stats.byLod).toEqual({ 0: 1, 1: 0, 2: 2 });
    expect(out.group.children.map((m: any) => m.geometry)).toEqual(geoms);
  });

  it('update 后每个 InstancedMesh 的 count / visible 与当前分档一致', () => {
    const out = S.attach({
      THREE, adapter: A, manifest: MANIFEST, lod: 'auto', maxLod: 2,   // 验三档重分档
      materials: materials(), allowPipelineOnly: true, allowExperimental: true,
      trees: camphors(), cam: { x: 0, y: 0, z: 0 },
    });
    out.update({ x: 0, y: 0, z: 180 });
    const byName = new Map<string, any>(out.group.children.map((m: any) => [m.name, m]));
    const l0 = byName.get('tree:crown_camphor:0:1:0:leaf');
    const l1 = byName.get('tree:crown_camphor:0:1:1:leaf');
    const l2 = byName.get('tree:crown_camphor:0:1:2:leaf');
    expect(l0.count).toBe(1);
    expect(l0.visible).toBe(true);
    expect(l1.count).toBe(0);
    expect(l1.visible).toBe(false);
    expect(l2.count).toBe(2);
    expect(l2.visible).toBe(true);
  });

  it('update 返回最新 stats（同一对象），tri 随档位变化', () => {
    const out = S.attach({
      THREE, adapter: A, manifest: MANIFEST, lod: 'auto', maxLod: 2,   // 验三档重分档
      materials: materials(), allowPipelineOnly: true, allowExperimental: true,
      trees: camphors(), cam: { x: 0, y: 0, z: 0 },
    });
    const before = out.stats.tri;
    const stats = out.update({ x: 0, y: 0, z: 180 });
    expect(stats).toBe(out.stats);
    expect(stats.tri).not.toBe(before);
    expect(stats.instances).toBe(3 * 2); // 3 棵 × bark+leaf
  });

  it('强制档不被 update 改动', () => {
    const out = S.attach({
      THREE, adapter: A, manifest: MANIFEST, lod: 1,
      materials: materials(), allowPipelineOnly: true, allowExperimental: true, trees: camphors(),
    });
    out.update({ x: 0, y: 0, z: 0 });
    expect(out.stats.byLod).toEqual({ 0: 0, 1: 3, 2: 0 });
  });
});
