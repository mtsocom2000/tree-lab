/**
 * 香樟（Cinnamomum camphora）行道树形骨架生成器（A 方案）。
 *
 * 与橡树的 buildOakSkeleton 分开：香樟是半合轴、保留中轴主干、主枝斜上抱合，
 * 不能复用橡树的 monopodial/forked/open 拓扑。这里只输出 TreeIR，不生成叶卡。
 *
 * 约束沿用 tree-lab 的确定性契约：
 * - 纯 JS，不依赖 three；
 * - 不使用 Math.random / Date.now；
 * - 每个非主干 Axis 必须有 parentId，origin 落在父轴节点上。
 */
(function (global) {
  'use strict';

  const SPECIES = 'Cinnamomum camphora';
  const DEG = Math.PI / 180;

  function hash32(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function makeRng(seed) {
    let a = hash32(String(seed)) >>> 0;
    return function rng() {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), 1 | t);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const vec = (x, y, z) => ({ x, y, z });
  const norm = (v) => {
    const l = Math.hypot(v.x, v.y, v.z) || 1;
    return { x: v.x / l, y: v.y / l, z: v.z / l };
  };
  const cross = (a, b) => ({
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  });

  let serial = 0;

  function makeAxis(opts) {
    const {
      id, parentId, order, originNodeT, origin, dir, length, r0, r1,
      nodes, buds, extra,
    } = opts;
    return Object.assign({
      id,
      parentId,
      order,
      originNodeT,
      origin: { ...origin },
      dir: { ...dir },
      length,
      r0,
      r1,
      nodes,
      buds: buds || [],
      angleDeg: Math.atan2(dir.y, Math.hypot(dir.x, dir.z)) / DEG,
      pipeParentR: opts.pipeParentR || r0,
      pipeAreaRatio: opts.pipeAreaRatio == null ? 1 : opts.pipeAreaRatio,
    }, extra || {});
  }

  /** 在父轴上按 t 取最近节点，确保 TreeIR 的 parent/origin 契约成立。 */
  function nearestNode(axis, t) {
    return axis.nodes.reduce((best, n) =>
      Math.abs(n.t - t) < Math.abs(best.t - t) ? n : best
    );
  }

  function makeChildAxis(opts) {
    const {
      parent, order, nodeT, dir, length, r0, r1, isLeader, isPrimary, isTopLeader,
    } = opts;
    const pn = nearestNode(parent, nodeT);
    const d = norm(dir);
    const nSeg = order >= 3 ? 3 : 4;
    const nodes = [];
    const buds = [];
    const bend = norm(cross(d, { x: 0, y: 1, z: 0 }));
    for (let k = 0; k <= nSeg; k++) {
      const t = k / nSeg;
      // 只做很小的自然弯曲；香樟主枝斜上抱合，不做橡树式重力下垂。
      const sway = Math.sin(t * Math.PI) * length * 0.045;
      nodes.push({
        t,
        pos: {
          x: pn.pos.x + d.x * length * t + bend.x * sway,
          y: pn.pos.y + d.y * length * t + 0.015 * length * t * t,
          z: pn.pos.z + d.z * length * t + bend.z * sway,
        },
        radius: lerp(r0, r1, t),
        internode: k === 0 ? 0 : length / nSeg,
      });
      if (k < nSeg) buds.push({
        nodeT: t,
        azimuth: ((k * 2.399963 + serial * 0.31) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2),
        fate: 'dormant',
        vigor: 0.12 + 0.45 * opts.rng(),
      });
    }
    return makeAxis({
      id: `camphor-${order}-${++serial}`,
      parentId: parent.id,
      order,
      originNodeT: pn.t,
      origin: pn.pos,
      dir: d,
      length,
      r0,
      r1,
      nodes,
      buds,
      pipeParentR: pn.radius,
      extra: { isLeader: !!isLeader, isPrimary: !!isPrimary, isTopLeader: !!isTopLeader },

      pipeAreaRatio: (r0 * r0) / Math.max(1e-9, pn.radius * pn.radius),
    });
  }

  function build(opts) {
    const o = opts || {};
    const H = Number.isFinite(o.height) ? Number(o.height) : 18;
    const variant = Number.isFinite(o.variant) ? Number(o.variant) : 0;
    const seed = o.seed == null ? 7 : o.seed;
    const rng = makeRng(`${SPECIES}:${variant}:${seed}:avenue`);
    serial = 0;

    const trunkTop = 0.72;
    const baseR = H * 0.032 * 0.5; // DBH/H ≈ 0.032
    const trunkN = clamp(Math.round(H / 1.3), 10, 16);
    const trunkNodes = [];
    const trunkBuds = [];
    const divergence = 144 * DEG;
    let acc = 0;
    const shoot = [];
    for (let i = 1; i <= trunkN; i++) {
      const s = 0.90 + 0.30 * rng();
      shoot.push(i === trunkN ? s * 0.72 : s);
    }
    const total = shoot.reduce((a, b) => a + b, 0);
    for (let i = 0; i <= trunkN; i++) {
      if (i > 0) acc += shoot[i - 1];
      const t = (i === 0 ? 0 : acc / total) * trunkTop;
      const y = t * H;
      const lean = (rng() - 0.5) * H * 0.008 * t; // 通直主干，只有很轻的低频偏摆
      trunkNodes.push({
        t,
        pos: vec(lean, y, lean * 0.42),
        radius: lerp(baseR, baseR * 0.18, Math.pow(t, 0.82)),
        internode: i === 0 ? 0 : y - trunkNodes[i - 1].pos.y,
      });
      if (i < trunkN) {
        trunkBuds.push({
          nodeT: t,
          azimuth: ((i * divergence + (rng() - 0.5) * 0.12) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2),
          fate: 'dormant',
          vigor: 0.18 + 0.50 * rng(),
        });
      }
    }
    const trunk = makeAxis({
      id: 'camphor-trunk',
      parentId: null,
      order: 0,
      originNodeT: 0,
      origin: vec(0, 0, 0),
      dir: vec(0, 1, 0),
      length: H * trunkTop,
      r0: trunkNodes[0].radius,
      r1: trunkNodes[trunkNodes.length - 1].radius,
      nodes: trunkNodes,
      buds: trunkBuds,
      isLeader: true,
      pipeParentR: baseR,
      pipeAreaRatio: 1,
    });

    // 5–7 根一级主枝：起点 0.25–0.56H，仰角 35–55°，方位近似均布 + 18° 抖动。
    const primaryCount = 5 + Math.round(rng() * 2);
    const primaries = [];
    for (let i = 0; i < primaryCount; i++) {
      const targetT = 0.27 + (i / Math.max(1, primaryCount - 1)) * 0.27 + (rng() - 0.5) * 0.018;
      const pn = nearestNode(trunk, clamp(targetT, 0.25, 0.56));
      const az = (i / primaryCount) * Math.PI * 2 + (rng() - 0.5) * 36 * DEG;
      const pitch = (35 + 20 * rng()) * DEG;
      const dir = vec(Math.cos(az) * Math.cos(pitch), Math.sin(pitch), Math.sin(az) * Math.cos(pitch));
      // 下部长、上部短：把倒三角/扫帚头收成卵形腰线。
      const heightFrac = clamp((pn.t - 0.25) / 0.31, 0, 1);
      const length = H * (0.235 - 0.075 * heightFrac + 0.040 * rng());
      primaries.push(makeChildAxis({
        parent: trunk, order: 1, nodeT: pn.t, dir, length,
        r0: pn.radius * (0.42 + 0.06 * rng()), r1: pn.radius * 0.14,
        isPrimary: true, rng,
      }));
    }

    // 顶部保留中轴：1 条近垂直中央领导枝 + 2 条短侧顶枝。
    // 不再做 3 条等长斜枝，否则正视/45° 会读成“大弹弓 V 叉”。
    const leaders = [];
    const topAz = rng() * Math.PI * 2;
    const topPitch = (82 + 4 * rng()) * DEG;
    leaders.push(makeChildAxis({
      parent: trunk, order: 1, nodeT: trunkTop,
      dir: vec(Math.cos(topAz) * Math.cos(topPitch), Math.sin(topPitch), Math.sin(topAz) * Math.cos(topPitch)),
      length: H * (0.20 + 0.035 * rng()),
      r0: trunk.r1 * 0.86, r1: trunk.r1 * 0.18,
      isLeader: true, isTopLeader: true, rng,
    }));
    for (let i = 0; i < 2; i++) {
      const az = topAz + (i === 0 ? -1 : 1) * (1.15 + 0.20 * rng());
      const pitch = (47 + 9 * rng()) * DEG;
      const dir = vec(Math.cos(az) * Math.cos(pitch), Math.sin(pitch), Math.sin(az) * Math.cos(pitch));
      leaders.push(makeChildAxis({
        parent: trunk, order: 1, nodeT: trunkTop, dir,
        length: H * (0.095 + 0.025 * rng()),
        r0: trunk.r1 * 0.50, r1: trunk.r1 * 0.16,
        isLeader: true, rng,
      }));
    }

    // 二级枝：从主枝中段斜上分出，避免低位向下倒钩。
    const secondary = [];
    for (const b of [...primaries, ...leaders]) {
      const count = b.isTopLeader ? 2 : b.isLeader ? 1 : 2 + Math.round(rng() * 1.6);
      for (let j = 0; j < count; j++) {
        const pn = nearestNode(b, 0.35 + (j / Math.max(1, count - 1)) * 0.48 + (rng() - 0.5) * 0.04);
        const side = norm(cross(b.dir, vec(0, 1, 0)));
        const side2 = norm(cross(b.dir, side));
        const az = rng() * Math.PI * 2;
        const tilt = (24 + 18 * rng()) * DEG;
        const dir = norm({
          x: b.dir.x * Math.cos(tilt) + (side.x * Math.cos(az) + side2.x * Math.sin(az)) * Math.sin(tilt),
          y: b.dir.y * Math.cos(tilt) + Math.sin(tilt) * 0.55,
          z: b.dir.z * Math.cos(tilt) + (side.z * Math.cos(az) + side2.z * Math.sin(az)) * Math.sin(tilt),
        });
        const d = dir.y < 0.10 ? norm({ x: dir.x, y: 0.10, z: dir.z }) : dir;
        secondary.push(makeChildAxis({
          parent: b, order: 2, nodeT: pn.t, dir: d,
          length: b.length * (0.42 + 0.18 * rng()),
          r0: pn.radius * (0.48 + 0.10 * rng()), r1: pn.radius * 0.11,
          rng,
        }));
      }
    }

    // 三级枝：只补末级结构；叶卡在后续阶段再挂。
    const tertiary = [];
    for (const b of secondary) {
      const count = 1 + Math.round(rng() * 1.4);
      for (let j = 0; j < count; j++) {
        const pn = nearestNode(b, 0.42 + 0.45 * rng());
        const side = norm(cross(b.dir, vec(0, 1, 0)));
        const side2 = norm(cross(b.dir, side));
        const az = rng() * Math.PI * 2;
        const tilt = (18 + 16 * rng()) * DEG;
        const dir = norm({
          x: b.dir.x * Math.cos(tilt) + (side.x * Math.cos(az) + side2.x * Math.sin(az)) * Math.sin(tilt),
          y: b.dir.y * Math.cos(tilt) + Math.sin(tilt) * 0.45,
          z: b.dir.z * Math.cos(tilt) + (side.z * Math.cos(az) + side2.z * Math.sin(az)) * Math.sin(tilt),
        });
        const d = dir.y < 0.08 ? norm({ x: dir.x, y: 0.08, z: dir.z }) : dir;
        tertiary.push(makeChildAxis({
          parent: b, order: 3, nodeT: pn.t, dir: d,
          length: b.length * (0.38 + 0.18 * rng()),
          r0: pn.radius * 0.54, r1: pn.radius * 0.12,
          rng,
        }));
      }
    }

    const axes = [trunk, ...primaries, ...leaders, ...secondary, ...tertiary];
    let maxR = 0;
    for (const a of axes) for (const n of a.nodes) maxR = Math.max(maxR, Math.hypot(n.pos.x, n.pos.z));
    // A 方案冠径/H 目标约 0.62：按所有轴统一收到 0.31H 半径。
    const targetR = H * 0.31;
    const k = targetR / Math.max(1e-6, maxR);
    if (Math.abs(k - 1) > 1e-4) {
      for (const a of axes) {
        a.length *= k;
        a.origin.x *= k; a.origin.z *= k;
        for (const n of a.nodes) { n.pos.x *= k; n.pos.z *= k; }
      }
      maxR = targetR;
    }
    // 中央领导枝归一化后可能略超出 H；只裁顶端节点，保持 0.72H 主干与树冠腰线不变。
    for (const a of axes) for (const n of a.nodes) n.pos.y = Math.min(n.pos.y, H * 0.97);

    return {
      species: SPECIES,
      variant,
      seed,
      height: H,
      trunkTop,
      primaryCount,
      crownRadius: maxR,
      axes,
      leafAttachPoints: [],
    };
  }

  global.DioramaCamphorSkeleton = { SPECIES, build };
})(typeof window !== 'undefined' ? window : globalThis);
