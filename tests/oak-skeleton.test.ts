import { beforeAll, describe, expect, it } from 'vitest';

let S: any;

beforeAll(async () => {
  const prngMod = '../lib/tree-prng.js';
  await import(/* @vite-ignore */ prngMod);
  const skelMod = '../lib/tree-skeleton.js';
  await import(/* @vite-ignore */ skelMod);
  S = (globalThis as any).DioramaTreeSkeleton;
});

function build(seed = 7, variant = 0, height = 20) {
  return S.buildOakSkeleton({ height, variant, seed });
}

describe('夏栎 TreeIR 契约', () => {
  it('只输出纯骨架：无叶面挂点、五级齐全、数量落在目标区间', () => {
    const ir = build();
    expect(ir.species).toBe('Quercus robur');
    expect(ir.leafAttachPoints).toEqual([]);
    expect(S.validateTreeIR(ir)).toBe(true);
    const byOrder = (o: number) => ir.axes.filter((a: any) => a.order === o);
    expect(byOrder(0)).toHaveLength(1);
    expect(byOrder(1).length).toBeGreaterThanOrEqual(6);
    expect(byOrder(1).length).toBeLessThanOrEqual(8);
    expect(byOrder(2).length).toBeGreaterThanOrEqual(42);
    expect(byOrder(2).length).toBeLessThanOrEqual(54);
    expect(byOrder(3).length).toBeGreaterThanOrEqual(310);
    expect(byOrder(3).length).toBeLessThanOrEqual(365);
    expect(byOrder(4).length).toBeGreaterThanOrEqual(2750);
    expect(byOrder(4).length).toBeLessThanOrEqual(3150);
  });

  it('同 seed 逐字节一致，不同 seed/variant 不同', () => {
    const a = JSON.stringify(build(7));
    const b = JSON.stringify(build(7));
    const c = JSON.stringify(build(8));
    const d = JSON.stringify(build(7, 1));
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).not.toBe(d);
  });

  it('每个节点都有半径、切向、受光；每根轴有冠壳深度且半径严格收细', () => {
    const ir = build();
    for (const axis of ir.axes) {
      expect(axis.crownShellT).toBeGreaterThanOrEqual(0);
      expect(axis.crownShellT).toBeLessThanOrEqual(1);
      expect(axis.r1).toBeLessThan(axis.r0);
      for (let i = 0; i < axis.nodes.length; i++) {
        const n = axis.nodes[i];
        expect(n.radius).toBeGreaterThan(0);
        expect(Number.isFinite(n.dir.x + n.dir.y + n.dir.z)).toBe(true);
        expect(Math.hypot(n.dir.x, n.dir.y, n.dir.z)).toBeCloseTo(1, 4);
        expect(n.sunExposure).toBeGreaterThanOrEqual(0);
        expect(n.sunExposure).toBeLessThanOrEqual(1);
        if (i > 0) expect(n.radius).toBeLessThan(axis.nodes[i - 1].radius);
      }
    }
  });

  it('validator 拒绝悬空枝、非法 originNodeT 与端点单点炸刺', () => {
    const ir = build();
    const floating = structuredClone(ir);
    floating.axes.push({
      id: 'floating', parentId: 'trunk', order: 1, originNodeT: 0.8,
      origin: { x: 9, y: 9, z: 9 }, dir: { x: 1, y: 0, z: 0 }, length: 2,
      r0: 0.05, r1: 0.02, crownShellT: 0.5,
      nodes: [
        { t: 0, pos: { x: 9, y: 9, z: 9 }, radius: 0.05, dir: { x: 1, y: 0, z: 0 }, sunExposure: 0.5 },
        { t: 1, pos: { x: 11, y: 9, z: 9 }, radius: 0.02, dir: { x: 1, y: 0, z: 0 }, sunExposure: 0.5 },
      ],
    });
    expect(() => S.validateTreeIR(floating)).toThrow(/不在父轴节点附近/);

    const badT = structuredClone(ir);
    badT.axes.push({ ...structuredClone(badT.axes[1]), id: 'bad-t', originNodeT: 1.5 });
    expect(() => S.validateTreeIR(badT)).toThrow(/originNodeT 无效/);

    // 同一父节点塞 3 根子枝：模拟“端点海胆刺”
    const urchin = structuredClone(ir);
    const parent = urchin.axes.find((a: any) => a.order === 0);
    const node = parent.nodes[parent.nodes.length - 1];
    for (let k = 0; k < 3; k++) {
      urchin.axes.push({
        id: `spike-${k}`, parentId: parent.id, order: 1, originNodeT: node.t,
        origin: { ...node.pos }, dir: { x: 1, y: 0, z: 0 }, length: 0.5,
        r0: node.radius * 0.01, r1: node.radius * 0.005, crownShellT: 0,
        nodes: [
          { t: 0, pos: { ...node.pos }, radius: node.radius * 0.01, dir: { x: 1, y: 0, z: 0 }, sunExposure: 0.5 },
          { t: 1, pos: { x: node.pos.x + 0.5, y: node.pos.y, z: node.pos.z }, radius: node.radius * 0.005, dir: { x: 1, y: 0, z: 0 }, sunExposure: 0.5 },
        ],
      });
    }
    expect(() => S.validateTreeIR(urchin)).toThrow(/单节点出度超限/);
  });
});

describe('夏栎冬态骨架几何约束', () => {
  it('主干根颈在自身节点半径上平滑外扩：全段半径严格递减，无葫芦腰', () => {
    for (const seed of [7, 42, 111]) {
      const ir = build(seed);
      const trunk = ir.axes[0];
      for (let i = 1; i < trunk.nodes.length; i++) {
        expect(trunk.nodes[i].radius).toBeLessThan(trunk.nodes[i - 1].radius);
      }
      expect(trunk.r0 / ir.height).toBeGreaterThan(0.035);
      expect(trunk.r1 / ir.height).toBeLessThan(0.017);
      expect(trunk.nodes[trunk.nodes.length - 1].pos.y / ir.height).toBeLessThanOrEqual(0.54);
    }
  });

  it('主干粗壮低分枝并继续向上收细：枝下高 0.20–0.25H，顶分叉 0.42–0.53H，DBH/H 保持契约', () => {
    const lowBases: number[] = [];
    for (const seed of [1, 7, 42, 111, 20261105]) {
      const ir = build(seed);
      const trunk = ir.axes[0];
      const prim = ir.axes.filter((a: any) => a.order === 1);
      const lowBaseT = Math.min(...prim.map((a: any) => a.origin.y / ir.height));
      lowBases.push(lowBaseT);
      const top = trunk.nodes[trunk.nodes.length - 1];
      const topT = top.pos.y / ir.height;
      // 最低一级主枝锁定枝下高 ~20–25%，主干继续向上延伸至 42–53% 并显著收细演化出上层主枝
      expect(lowBaseT, `seed=${seed} crownBase`).toBeGreaterThanOrEqual(0.20);
      expect(lowBaseT, `seed=${seed} crownBase`).toBeLessThanOrEqual(0.25);
      expect(topT, `seed=${seed} trunkTop`).toBeGreaterThanOrEqual(0.42);
      expect(topT, `seed=${seed} trunkTop`).toBeLessThanOrEqual(0.53);
      expect(trunk.r0 / ir.height, `seed=${seed} rBase`).toBeGreaterThanOrEqual(0.044 - 1e-6);
      expect(trunk.r1 / ir.height, `seed=${seed} rTop`).toBeGreaterThanOrEqual(0.012);
      expect(trunk.r1 / ir.height, `seed=${seed} rTop`).toBeLessThanOrEqual(0.0165);
      expect(trunk.r0 / trunk.r1, `seed=${seed} taper`).toBeGreaterThan(2.8);
      let dbhR = trunk.nodes[trunk.nodes.length - 1].radius;
      for (let i = 1; i < trunk.nodes.length; i++) {
        const a = trunk.nodes[i - 1], b = trunk.nodes[i];
        if (1.3 <= b.pos.y) {
          const k = (1.3 - a.pos.y) / (b.pos.y - a.pos.y);
          dbhR = a.radius + (b.radius - a.radius) * k;
          break;
        }
      }
      const dbhOverH = 2 * dbhR / ir.height;
      expect(dbhOverH, `seed=${seed} DBH/H`).toBeGreaterThanOrEqual(0.045);
      expect(dbhOverH, `seed=${seed} DBH/H`).toBeLessThanOrEqual(0.080);
    }
    expect(lowBases.reduce((a, b) => a + b, 0) / lowBases.length).toBeLessThanOrEqual(0.26);
  });

  it('一级主枝 6–8 根按配置范围随机生成，分下/中/上三层错落，顶端主枝与收细主干平滑衔接', () => {
    const counts = new Set<number>();
    for (const seed of [1, 7, 42, 111, 20261105, 99, 123, 456]) {
      const ir = build(seed);
      const trunk = ir.axes[0];
      const prim = ir.axes.filter((a: any) => a.order === 1);
      counts.add(prim.length);
      expect(prim.length, `seed=${seed} primary count`).toBeGreaterThanOrEqual(6);
      expect(prim.length, `seed=${seed} primary count`).toBeLessThanOrEqual(8);
      // 三层错落：下层近水平、中层斜展、上层斜上举填肩
      const lowN = prim.filter((a: any) => a.angleDeg <= 19).length;
      const midN = prim.filter((a: any) => a.angleDeg >= 22 && a.angleDeg <= 36).length;
      const upN = prim.filter((a: any) => a.angleDeg >= 37).length;
      expect(lowN, `seed=${seed} low layer`).toBeGreaterThanOrEqual(2);
      expect(midN, `seed=${seed} mid layer`).toBeGreaterThanOrEqual(1);
      expect(upN, `seed=${seed} upper layer`).toBeGreaterThanOrEqual(2);
      // 冠基处主干截面积与全部一级主枝截面积总和符合达芬奇守恒
      const lowestY = Math.min(...prim.map((a: any) => a.origin.y));
      const baseNode = trunk.nodes.reduce((best: any, n: any) =>
        Math.abs(n.pos.y - lowestY) < Math.abs(best.pos.y - lowestY) ? n : best);
      const areaRatio = prim.reduce((s: number, a: any) => s + a.r0 * a.r0, 0) / (baseNode.radius * baseNode.radius);
      expect(areaRatio, `seed=${seed} area`).toBeGreaterThan(0.68);
      expect(areaRatio, `seed=${seed} area`).toBeLessThanOrEqual(1.18);
      const heights = prim.map((a: any) => a.origin.y / ir.height);
      expect(Math.min(...heights)).toBeGreaterThanOrEqual(0.20);
      expect(Math.max(...heights)).toBeLessThanOrEqual(0.53);
      // 顶端演化主枝半径接近主干顶半径（杜绝粗树桩插细棍）
      const topPrim = prim.reduce((best: any, a: any) => (a.origin.y > best.origin.y ? a : best));
      expect(topPrim.r0 / trunk.r1, `seed=${seed} topRatio`).toBeGreaterThanOrEqual(0.60);
      for (const a of prim) {
        expect(a.r0 * 2 / ir.height).toBeGreaterThan(0.018);
        expect(a.r0 * 2 / ir.height).toBeLessThan(0.0265);
        expect(a.angleDeg).toBeGreaterThanOrEqual(9);
        expect(a.angleDeg).toBeLessThanOrEqual(68);
      }
    }
    expect(counts.size).toBeGreaterThanOrEqual(2);
  });

  it('二/三/四级枝逐级挂接父节点，所有子枝分叉角 ≤ 90°且无端点炸刺', () => {
    for (const seed of [1, 7, 42, 111, 20261105, 99]) {
      const irAll = build(seed);
      for (const a of irAll.axes) {
        if (a.parentId == null) continue;
        expect(a.angleDeg, `seed=${seed} ${a.id}`).toBeLessThanOrEqual(90);
      }
    }
    const ir = build(7);
    const byId = new Map(ir.axes.map((a: any) => [a.id, a]));
    for (const a of ir.axes.filter((x: any) => x.order > 0)) {
      const parent = byId.get(a.parentId) as any;
      expect(parent).toBeTruthy();
      const pn = parent.nodes.reduce((best: any, n: any) =>
        Math.abs(n.t - a.originNodeT) < Math.abs(best.t - a.originNodeT) ? n : best);
      expect(Math.abs(pn.t - a.originNodeT)).toBeLessThan(0.001);
      expect(Math.hypot(pn.pos.x - a.origin.x, pn.pos.y - a.origin.y, pn.pos.z - a.origin.z)).toBeLessThan(0.001);
      expect(a.r0).toBeLessThan(pn.radius);
      if (a.order === 4) {
        expect(a.length).toBeGreaterThanOrEqual(0.62 - 1e-6);
        expect(a.length).toBeLessThanOrEqual(0.92 + 1e-6);
        expect(a.originNodeT).toBeGreaterThanOrEqual(0.24);
        expect(a.originNodeT).toBeLessThanOrEqual(0.96 + 1e-9);
        // 第二步：中上层侧展枝与陡父枝可接近垂直夹角，但细梢仍须前伸（≤90°）。
        expect(a.angleDeg).toBeLessThanOrEqual(90);
      }
    }
    // 每个父节点最多只挂 2 根子枝（生成规则），杜绝端点放射刺
    const counts = new Map<string, number>();
    for (const a of ir.axes.filter((x: any) => x.order > 0)) {
      const k = `${a.parentId}:${Math.round(a.originNodeT * 100)}`;
      counts.set(k, (counts.get(k) || 0) + 1);
    }
    expect(Math.max(...counts.values())).toBeLessThanOrEqual(2);
  });

  it('第二步：kY 接近 1（不再竖向拉伸陡枝），中上层 Order 2/3 加厚穹顶肩部', () => {
    for (const seed of [1, 7, 42, 111, 20261105, 99]) {
      const ir = build(seed);
      const kY = ir.normalization.kY;
      expect(kY, `seed=${seed} kY`).toBeGreaterThanOrEqual(0.93);
      expect(kY, `seed=${seed} kY`).toBeLessThanOrEqual(1.08);
      expect(ir.axes.filter((a: any) => a.order === 1).length).toBeGreaterThanOrEqual(5);
      expect(ir.axes.filter((a: any) => a.order === 2).length).toBeGreaterThanOrEqual(34);
      expect(ir.axes.filter((a: any) => a.order === 3).length).toBeGreaterThanOrEqual(250);
    }
    const def = build(20261105);
    expect(Math.abs(def.normalization.kY - 1)).toBeLessThan(0.05);
    // 上冠 0.8H 以上应有多于单侧枝簇的骨架节点（肩部连续而非孤枝探头）。
    let upperNodes = 0;
    let upperPrimaries = new Set<string>();
    const byId = new Map(def.axes.map((a: any) => [a.id, a]));
    for (const a of def.axes) {
      for (const n of a.nodes) {
        if (n.pos.y / def.height >= 0.8) {
          upperNodes++;
          let cur: any = a;
          while (cur && cur.order > 1) cur = byId.get(cur.parentId);
          if (cur) upperPrimaries.add(cur.id);
        }
      }
    }
    expect(upperNodes).toBeGreaterThan(800);
    expect(upperPrimaries.size).toBeGreaterThanOrEqual(3);
  });

  it('下层主枝近水平舒展，Order 2/3 收回长度且无逃逸枝/竖翘', () => {
    const prim = build(20261105).axes.filter((a: any) => a.order === 1);
    const low = prim.filter((a: any) => a.angleDeg <= 19);
    const up = prim.filter((a: any) => a.angleDeg >= 37);
    expect(low.length).toBeGreaterThanOrEqual(2);
    expect(up.length).toBeGreaterThanOrEqual(2);
    for (const a of low) {
      expect(a.angleDeg).toBeGreaterThanOrEqual(9);
      expect(a.angleDeg).toBeLessThanOrEqual(19);
    }
    for (const seed of [1, 7, 42, 111, 20261105, 99]) {
      const ir = build(seed);
      const H = ir.height;
      const kXZ = ir.normalization.kXZ;
      let maxNatR = 0, minY = 9, maxO2 = 0, maxO3 = 0;
      for (const a of ir.axes) {
        if (a.order < 2) continue;
        for (const n of a.nodes) {
          maxNatR = Math.max(maxNatR, Math.hypot(n.pos.x, n.pos.z) / kXZ / H);
          minY = Math.min(minY, n.pos.y / H);
        }
        if (a.order === 2) maxO2 = Math.max(maxO2, a.length / H);
        if (a.order === 3) maxO3 = Math.max(maxO3, a.length / H);
      }
      // 1:1 真实尺度生成：kXZ 接近 1（0.88–1.12），不再靠大缩放压扁中上冠。
      expect(kXZ, `seed=${seed} kXZ`).toBeGreaterThanOrEqual(0.88);
      expect(kXZ, `seed=${seed} kXZ`).toBeLessThanOrEqual(1.12);
      expect(maxNatR, `seed=${seed} maxNatR`).toBeLessThanOrEqual(0.65);
      expect(minY, `seed=${seed} minY`).toBeGreaterThanOrEqual(0.19);
      expect(maxO2, `seed=${seed} max O2`).toBeLessThanOrEqual(0.34);
      expect(maxO3, `seed=${seed} max O3`).toBeLessThanOrEqual(0.19);
    }
  });

  it('多种子/多变异冠径比放宽到 [1.04, 1.14]，冠顶封圆无中央撑杆', () => {
    for (const variant of [0, 1, 2]) {
      for (const seed of [1, 7, 42, 111, 20261105]) {
        const ir = build(seed, variant);
        let maxY = 0, maxR = 0, tipTop = 0;
        for (const a of ir.axes) {
          for (const n of a.nodes) {
            maxY = Math.max(maxY, n.pos.y);
            maxR = Math.max(maxR, Math.hypot(n.pos.x, n.pos.z));
            if (a.order >= 3) tipTop = Math.max(tipTop, n.pos.y);
          }
        }
        expect(maxY, `v${variant} s${seed} H`).toBeCloseTo(ir.height, 2);
        const ratio = (2 * maxR) / maxY;
        expect(ratio, `v${variant} s${seed} ratio`).toBeGreaterThanOrEqual(1.04);
        expect(ratio, `v${variant} s${seed} ratio`).toBeLessThanOrEqual(1.14);
        expect(tipTop / ir.height, `v${variant} s${seed} crown top`).toBeGreaterThanOrEqual(0.93);
        expect(ir.axes[0].nodes[ir.axes[0].nodes.length - 1].pos.y / ir.height).toBeLessThanOrEqual(0.54);
      }
    }
  });
});
