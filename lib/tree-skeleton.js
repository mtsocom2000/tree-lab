/**
 * 夏栎（Quercus robur）冬态 TreeIR 骨架生成器。
 *
 * 纯几何：不生成叶片、贴图或 Three.js 对象；不使用 Math.random / Date.now。
 * 五级结构（order 0..4）自底向上生成，Order 2/3/4 的子枝方向由
 * 3D 空间占据网格 + 冠包络 + 受光共同挑选，不生成补丁枝或端点海胆刺。
 */
(function (global) {
  'use strict';

  const SPECIES = 'Quercus robur';

  function hash32(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function makeRng(seed) {
    const P = global.DioramaTreePrng;
    if (P && P.makeRng) return P.makeRng((seed >>> 0) || 1);
    let s = (seed >>> 0) || 1;
    return function rng() {
      s ^= s << 13; s >>>= 0;
      s ^= s >>> 17;
      s ^= s << 5; s >>>= 0;
      return s / 4294967296;
    };
  }

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const vec = (x, y, z) => ({ x, y, z });
  const add = (a, b) => vec(a.x + b.x, a.y + b.y, a.z + b.z);
  const sub = (a, b) => vec(a.x - b.x, a.y - b.y, a.z - b.z);
  const mul = (a, k) => vec(a.x * k, a.y * k, a.z * k);
  const len = (a) => Math.hypot(a.x, a.y, a.z);
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  const cross = (a, b) => vec(
    a.y * b.z - a.z * b.y,
    a.z * b.x - a.x * b.z,
    a.x * b.y - a.y * b.x,
  );
  const norm = (a) => {
    const l = Math.hypot(a.x, a.y, a.z) || 1;
    return vec(a.x / l, a.y / l, a.z / l);
  };
  const UP = vec(0, 1, 0);
  /** 把方向钳制到指定仰角（按目标 y 分量），避免裸 y 分量钳制在水平分量很小时留下近垂直方向。 */
  function clampElev(d, yTarget) {
    const h = Math.hypot(d.x, d.z);
    if (h < 1e-5) return vec(Math.sqrt(Math.max(0, 1 - yTarget * yTarget)), yTarget, 0);
    const k = Math.sqrt(Math.max(0, 1 - yTarget * yTarget)) / h;
    return vec(d.x * k, yTarget, d.z * k);
  }

  /** 3D 空间占据网格：生成子枝时避开已经拥挤的方向。 */
  function makeOccupancy(cell) {
    const map = new Map();
    const key = (p) => `${Math.floor(p.x / cell)},${Math.floor(p.y / cell)},${Math.floor(p.z / cell)}`;
    return {
      add(p) {
        const k = key(p);
        map.set(k, (map.get(k) || 0) + 1);
      },
      addAxis(axis) {
        for (const n of axis.nodes) this.add(n.pos);
      },
      count(p) {
        let c = 0;
        const x = Math.floor(p.x / cell), y = Math.floor(p.y / cell), z = Math.floor(p.z / cell);
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            for (let dz = -1; dz <= 1; dz++) {
              c += map.get(`${x + dx},${y + dy},${z + dz}`) || 0;
            }
          }
        }
        return c;
      },
    };
  }

  function distribute(total, count, min, max, rng) {
    const lo = min * count;
    const hi = max * count;
    let left = clamp(Math.round(total), lo, hi) - lo;
    const out = new Array(count).fill(min);
    let guard = 0;
    let i = Math.floor(rng() * count);
    while (left > 0 && guard++ < 10000) {
      if (out[i] < max) {
        out[i]++;
        left--;
      }
      i = (i + 1) % count;
    }
    return out;
  }

  function orthoBasis(dir) {
    let side = cross(dir, UP);
    if (len(side) < 1e-4) side = cross(dir, vec(1, 0, 0));
    side = norm(side);
    const upPerp = norm(cross(side, dir));
    return { side, upPerp };
  }

  /**
   * 沿方向积分出一条带低频曲折的枝轴。
   * dirAt(s) 由起始方向 + 向光抬升 + 两组低频弯曲叠加得到。
   */
  function traceAxis(spec) {
    const {
      start, dir0, length, segs, r0, r1, liftY, a1, a2, f1, f2, p1, p2, skew1 = 0, skew2 = 0, maxDy = null,
    } = spec;
    const d0 = norm(dir0);
    const { side, upPerp } = orthoBasis(d0);
    const dirAt = (s) => {
      const bend1 = a1 * Math.sin(f1 * Math.PI * s + p1) + skew1 * s;
      const bend2 = a2 * Math.sin(f2 * Math.PI * s + p2) + skew2 * s;
      const d = vec(
        d0.x + side.x * bend1 + upPerp.x * bend2,
        d0.y + liftY * s * s + upPerp.y * bend2 + side.y * bend1,
        d0.z + side.z * bend1 + upPerp.z * bend2,
      );
      // 允许低位外缘枝自然微垂，但禁止倒钩扎地
      if (d.y < -0.32) d.y = -0.32;
      const out = norm(d);
      // 高冠枝弯曲后也不得越过仰角上限，杜绝竖向探头。
      if (maxDy != null && out.y > maxDy) return clampElev(out, maxDy);
      return out;
    };
    const ds = length / segs;
    const nodes = [];
    let pos = vec(start.x, start.y, start.z);
    nodes.push({
      t: 0,
      pos: vec(pos.x, pos.y, pos.z),
      radius: r0,
      dir: dirAt(0),
      sunExposure: 0,
    });
    for (let k = 1; k <= segs; k++) {
      const s = k / segs;
      const mid = dirAt((k - 0.5) / segs);
      pos = add(pos, mul(mid, ds));
      nodes.push({
        t: s,
        pos: vec(pos.x, pos.y, pos.z),
        radius: lerp(r0, r1, s),
        dir: dirAt(s),
        sunExposure: 0,
      });
    }
    return nodes;
  }

  function buildOakSkeleton(opts) {
    const o = opts || {};
    const H = Number.isFinite(o.height) && o.height > 0 ? Number(o.height) : 20;
    const variant = Number.isFinite(o.variant) ? Number(o.variant) : 0;
    const seed = o.seed == null ? 7 : o.seed;
    const rng = makeRng(hash32(`${SPECIES}:${variant}:${seed}:skeleton`));
    const rand = (lo, hi) => lo + (hi - lo) * rng();

    const cell = Math.max(0.8, H * 0.06);
    const occupancy = makeOccupancy(cell);

    // ---- Order 0：主干（同一连续样条，0–0.28H 为根颈+枝下裸干，0.28–0.49H 向上延伸并逐级收细，
    // 在中下部错落分出 2–3 根近水平主枝后，顶端自然二分/三分演化为 3 根斜上举主枝） ----
    const trunkLen = H * rand(0.44, 0.49);
    // 壮硕成年主干：根颈雕塑感外扩舒展到 0.125H，对应参考图成树胸径 0.8–1.5 m（DBH/H ≈ 0.065–0.078）。
    const rBase = H * rand(0.056, 0.062);
    const rEndFlare = H * 0.0320;
    const rCrownBase = H * 0.0305;
    const rTop = H * rand(0.0148, 0.0162);
    const yFlare = H * 0.125;
    const yCrownBase = H * rand(0.20, 0.22);
    const flareA = Math.max(0.005, rBase - rEndFlare);
    const taperB = Math.max(1e-4, rEndFlare - rCrownBase);
    const taperUpper = Math.max(0.005, rCrownBase - rTop);
    const trunkRadiusAt = (y) => {
      if (y <= yFlare) {
        const k = clamp(1 - y / yFlare, 0, 1);
        return rEndFlare + flareA * Math.pow(k, 2.4);
      }
      if (y <= yCrownBase) {
        const k = clamp((yCrownBase - y) / Math.max(1e-6, yCrownBase - yFlare), 0, 1);
        return rCrownBase + taperB * Math.pow(k, 1.35);
      }
      const k = clamp((trunkLen - y) / Math.max(1e-6, trunkLen - yCrownBase), 0, 1);
      return rTop + taperUpper * Math.pow(k, 1.15);
    };
    const leanAz = rng() * Math.PI * 2;
    const leanAmt = H * rand(0.006, 0.015);
    const phaseX = rng() * Math.PI * 2;
    const phaseZ = rng() * Math.PI * 2;
    const trunkTs = [0, 0.04, 0.08, 0.12, 0.16, 0.22, 0.28, 0.34, 0.40, 0.46, 0.50, 0.56, 0.62, 0.68, 0.74, 0.80, 0.86, 0.90, 0.94, 0.97, 1];
    const trunkNodes = trunkTs.map((t, i) => {
      const y = t * trunkLen;
      const bend = Math.sin(t * Math.PI * 1.15 + phaseX) * H * 0.012 * Math.pow(t, 1.3);
      const bendZ = Math.sin(t * Math.PI * 0.95 + phaseZ) * H * 0.009 * Math.pow(t, 1.3);
      const px = Math.cos(leanAz) * leanAmt * t + bend;
      const pz = Math.sin(leanAz) * leanAmt * t + bendZ;
      const pos = vec(px, y, pz);
      return {
        t,
        pos,
        radius: trunkRadiusAt(y),
        dir: vec(0, 1, 0),
        sunExposure: 0,
      };
    });
    // 主干节点切向（先占位再回填，避免循环引用）
    for (let i = 0; i < trunkNodes.length; i++) {
      const a = trunkNodes[Math.max(0, i - 1)].pos;
      const b = trunkNodes[Math.min(trunkNodes.length - 1, i + 1)].pos;
      trunkNodes[i].dir = norm(sub(b, a));
    }
    const trunk = {
      id: 'trunk',
      parentId: null,
      order: 0,
      originNodeT: 0,
      origin: vec(trunkNodes[0].pos.x, trunkNodes[0].pos.y, trunkNodes[0].pos.z),
      dir: norm(sub(trunkNodes[trunkNodes.length - 1].pos, trunkNodes[0].pos)),
      length: trunkLen,
      r0: trunkNodes[0].radius,
      r1: trunkNodes[trunkNodes.length - 1].radius,
      nodes: trunkNodes,
      crownShellT: 0,
      pipeParentR: 0,
      pipeAreaRatio: 0,
      angleDeg: 90,
    };
    occupancy.addAxis(trunk);

    const axes = [trunk];
    const byId = new Map([[trunk.id, trunk]]);
    const addAxis = (axis) => {
      axes.push(axis);
      byId.set(axis.id, axis);
      occupancy.addAxis(axis);
      return axis;
    };

    // ---- 冠包络评分（宽圆拱冠：0.20H ~ 1.00H，半径 0.54H） ----
    const envRx = H * 0.54;
    const envYc = H * 0.60;
    const envRy = H * 0.40;
    const envelopeR = (y) => {
      const v = (y - envYc) / envRy;
      if (Math.abs(v) >= 1) return 0;
      return envRx * Math.sqrt(1 - v * v);
    };
    // 生成期 1:1 真实尺度包络限长：直接对齐最终 envRx（0.54H），让 kXZ 自然落在 ~0.95–1.05（所见即所得）。
    const softCapRx2 = Math.pow(H * 0.545, 2);
    const softCapRy2 = envRy * envRy;
    const rayExitDistance = (origin, dir) => {
      const ox = origin.x, oz = origin.z, oy = origin.y - envYc;
      const dx = dir.x, dz = dir.z, dy = dir.y;
      const A = (dx * dx + dz * dz) / softCapRx2 + (dy * dy) / softCapRy2;
      const B = 2 * (ox * dx + oz * dz) / softCapRx2 + 2 * oy * dy / softCapRy2;
      const C = (ox * ox + oz * oz) / softCapRx2 + (oy * oy) / softCapRy2 - 1;
      if (C >= 0 || A <= 1e-12) return 0;
      const disc = Math.max(0, B * B - 4 * A * C);
      return (-B + Math.sqrt(disc)) / (2 * A);
    };
    const softCapLength = (origin, dir, want, minLen) => {
      const reach = rayExitDistance(origin, dir);
      if (!(reach > 0)) return Math.min(want, minLen);
      return Math.max(minLen, Math.min(want, reach * 0.92));
    };
    const tipScore = (origin, dir, length) => {
      const tip = add(origin, mul(dir, length));
      const envR = envelopeR(tip.y);
      const radial = envR > 1e-6 ? Math.hypot(tip.x, tip.z) / envR : 2;
      const outside = Math.max(0, radial - 0.96) * 5.5
        + Math.max(0, tip.y / H - 0.97) * 14
        + Math.max(0, 0.20 - tip.y / H) * 10;
      const dense = occupancy.count(add(origin, mul(dir, length * 0.55))) * 0.90
        + occupancy.count(tip) * 1.35;
      const sun = clamp(0.55 * Math.min(1.1, radial) + 0.45 * clamp((tip.y / H - 0.20) / 0.80, 0, 1), 0, 1);
      // 冠顶禁止直立扫帚毛刺；中下部允许水平展开与轻微下垂
      const tooSteepTop = tip.y > H * 0.72 && dir.y > 0.52 ? (dir.y - 0.52) * 8 : 0;
      const tooLow = dir.y < -0.26 ? (-0.26 - dir.y) * 9 : 0;
      return outside * 1.3 + dense * 0.95 - sun * 0.85 + tooSteepTop + tooLow;
    };
    const pickChildDir = (parentNode, preferredSide, tilt, length, rngLocal) => {
      const pdir = norm(parentNode.dir);
      const { side, upPerp } = orthoBasis(pdir);
      const sideSign = preferredSide || 1;
      const offsets = [0, 0.42, -0.42, 0.86, -0.86, 1.28, -1.28];
      const yFrac = parentNode.pos.y / H;
      let bestDir = null;
      let bestScore = Infinity;
      for (const off of offsets) {
        const az = sideSign * (Math.PI / 2) + off;
        const t = tilt * (0.88 + 0.24 * rngLocal());
        const lateral = add(mul(side, Math.cos(az) * Math.sin(t)), mul(upPerp, Math.sin(az) * Math.sin(t)));
        let dir = norm(add(mul(pdir, Math.cos(t)), lateral));
        // 分高度姿态引导：下部宽展微垂，中上部侧展缓升垫厚穹顶肩部，顶端再收平避免竖刺。
        const yBias = yFrac < 0.50 ? (-0.12 + 0.10 * rngLocal())
          : yFrac < 0.74 ? (0.02 + 0.14 * rngLocal())
          : yFrac < 0.90 ? (0.08 + 0.14 * rngLocal())
          : (-0.02 + 0.12 * rngLocal());
        dir = norm(add(dir, mul(UP, yBias)));
        const minY = yFrac < 0.52 ? -0.24 : -0.14;
        if (dir.y < minY) dir = clampElev(dir, minY);
        if (yFrac > 0.76 && dir.y > 0.75) dir = clampElev(dir, 0.75);
        // 低层水平/微垂父枝的子枝不得向上翘起（下层压平、杜绝梳子齿/天线）。
        if (yFrac < 0.55 && pdir.y < 0.35) {
          const lowCap = yFrac < 0.48 ? 0.28 : 0.42;
          if (dir.y > lowCap) dir = clampElev(dir, lowCap);
        }
        // 分叉角严格不超过 90°：避免侧枝绕回过陡父枝形成回勾/探针。
        const cosA = clamp(dir.x * pdir.x + dir.y * pdir.y + dir.z * pdir.z, -1, 1);
        if (cosA < 0.05) {
          dir = norm(add(dir, mul(pdir, 0.08 - cosA)));
        }
        const cosA2 = clamp(dir.x * pdir.x + dir.y * pdir.y + dir.z * pdir.z, -1, 1);
        const over = Math.max(0, Math.acos(cosA2) - Math.PI / 2);
        const score = tipScore(parentNode.pos, dir, length) + off * off * 0.03 + over * over * 40;
        if (score < bestScore) {
          bestScore = score;
          bestDir = dir;
        }
      }
      return bestDir || norm(add(pdir, mul(UP, 0.05)));
    };

    function pickParentNodes(parent, tMin, tMax, count, rngLocal) {
      const candidates = parent.nodes
        .map((n, i) => ({ n, i }))
        .filter(({ n }) => n.t >= tMin - 1e-6 && n.t <= tMax + 1e-6);
      if (!candidates.length) return [];
      const picked = [];
      const uses = new Map();
      for (let j = 0; j < count; j++) {
        const want = tMin + (tMax - tMin) * ((j + 0.5) / Math.max(1, count));
        const order = candidates
          .map((c, idx) => ({ c, idx, d: Math.abs(c.n.t - want) }))
          .sort((a, b) =>
            (uses.get(a.c.i) || 0) - (uses.get(b.c.i) || 0) || a.d - b.d);
        const chosen = order[0];
        uses.set(chosen.c.i, (uses.get(chosen.c.i) || 0) + 1);
        picked.push(chosen.c);
      }
      // 保持沿父轴的 t 升序
      picked.sort((a, b) => a.n.t - b.n.t);
      // 少量自然错位：给每个挂点一个小的 jitter 用于角度
      return picked.map((x, j) => ({ node: x.n, index: x.i, jitter: rngLocal() - 0.5 }));
    }

    // ---- Order 1：从可配置范围 primaryCountRange（默认 [6, 8]）随机取主枝数，
    // 按 1:1 目标尺度下/中/上三层错落排布，避免事后 kXZ 挤压或膨胀 ----
    const rawRange = Array.isArray(o.primaryCountRange) && o.primaryCountRange.length >= 2
      ? o.primaryCountRange
      : [6, 8];
    const pMin = Math.max(4, Math.round(rawRange[0]));
    const pMax = Math.max(pMin, Math.round(rawRange[1]));
    const nPrimary = pMin + Math.floor(rng() * (pMax - pMin + 1));
    const nUpper = Math.min(3, Math.max(2, nPrimary >= 6 ? 3 : 2));
    const nMid = nPrimary >= 8 ? 2 : (nPrimary >= 6 ? 1 : 0);
    const nLow = Math.max(2, nPrimary - nUpper - nMid);
    const allTrunkNodes = trunk.nodes.map((n, i) => ({ n, i }));
    const usedSlotIdx = new Set();
    const pickSlotNear = (yFracTarget) => {
      let best = null, bestD = Infinity;
      for (const s of allTrunkNodes) {
        if (usedSlotIdx.has(s.i)) continue;
        const d = Math.abs(s.n.pos.y / H - yFracTarget);
        if (d < bestD) { bestD = d; best = s; }
      }
      usedSlotIdx.add(best.i);
      return best;
    };
    const spreadTargets = (count, y0, y1) => {
      const out = [];
      for (let k = 0; k < count; k++) {
        out.push(count === 1 ? (y0 + y1) * 0.5 : lerp(y0, y1, k / (count - 1)));
      }
      return out;
    };
    // 最低主枝约 0.20–0.24H（枝下高），中/上两层在主干上错落接出
    const lowSlots = spreadTargets(nLow, 0.215, 0.265).map(pickSlotNear);
    const midSlots = spreadTargets(nMid, 0.315, 0.355).map(pickSlotNear);
    const upperSlots = allTrunkNodes.slice().sort((a, b) => b.n.pos.y - a.n.pos.y)
      .filter((s) => !usedSlotIdx.has(s.i)).slice(0, nUpper)
      .map((s) => { usedSlotIdx.add(s.i); return s; });
    const layerOrder = [];
    const queues = { upper: upperSlots.slice(), lower: lowSlots.slice(), mid: midSlots.slice() };
    const cycle = ['upper', 'lower', 'mid'];
    let ci = 0;
    while (layerOrder.length < nPrimary) {
      const L = cycle[ci % cycle.length];
      ci++;
      if (queues[L].length > 0) layerOrder.push({ layer: L, slot: queues[L].shift() });
    }
    const azOffset = rng() * Math.PI * 2;
    const deg = Math.PI / 180;
    const primarySpecs = layerOrder.map((item, idx) => ({
      layer: item.layer,
      azDeg: (idx / nPrimary) * 360,
      slot: item.slot,
    }));
    const primaries = [];
    for (let i = 0; i < primarySpecs.length; i++) {
      const spec = primarySpecs[i];
      const pn = spec.slot.n;
      const az = azOffset + spec.azDeg * deg + (rng() - 0.5) * 0.20;
      const elevDeg = spec.layer === 'upper' ? rand(38, 48)
        : spec.layer === 'mid' ? rand(24, 34) : rand(10, 18);
      const elev = elevDeg * deg;
      const d0 = vec(Math.cos(elev) * Math.cos(az), Math.sin(elev), Math.cos(elev) * Math.sin(az));
      // 1:1 真实尺度下三层主枝自然长度：留出 ~0.16–0.22H 空间给 Order 2/3/4 填满内膛与外肩
      const lengthK = spec.layer === 'upper' ? rand(0.405, 0.485)
        : spec.layer === 'mid' ? rand(0.40, 0.48) : rand(0.38, 0.46);
      const length = H * lengthK;
      let r0;
      if (spec.layer === 'upper') {
        // 顶梢演化枝与收细主干局部半径衔接（≥0.62 父径）
        r0 = Math.min(pn.radius * 0.88, pn.radius * rand(0.62, 0.74));
      } else if (spec.layer === 'mid') {
        r0 = Math.min(pn.radius * 0.88, H * rand(0.0102, 0.0110));
      } else {
        r0 = Math.min(pn.radius * 0.88, H * rand(0.0112, 0.0122));
      }
      const r1 = r0 * rand(0.32, 0.42);
      const nodes = traceAxis({
        start: pn.pos,
        dir0: d0,
        length,
        segs: 9,
        r0,
        r1,
        // 底层平展微垂、中层舒展，上层缓弧收穹顶
        liftY: spec.layer === 'upper' ? rand(-0.08, 0.06)
          : spec.layer === 'mid' ? rand(-0.10, 0.04) : rand(-0.16, 0.02),
        a1: rand(0.24, 0.44),
        a2: rand(0.12, 0.24),
        f1: rand(1.4, 2.4),
        f2: rand(1.1, 1.9),
        p1: rng() * Math.PI * 2,
        p2: rng() * Math.PI * 2,
        skew1: rand(-0.14, 0.14),
        skew2: rand(-0.10, 0.10),
      });
      const axis = {
        id: `primary-${i + 1}`,
        parentId: 'trunk',
        order: 1,
        isPrimary: true,
        layer: spec.layer,
        originNodeT: pn.t,
        origin: vec(pn.pos.x, pn.pos.y, pn.pos.z),
        dir: nodes[nodes.length - 1].dir,
        length,
        r0,
        r1,
        angleDeg: elevDeg,
        pipeParentR: pn.radius,
        pipeAreaRatio: (r0 * r0) / (pn.radius * pn.radius),
        nodes,
        crownShellT: 0,
      };
      primaries.push(axis);
      addAxis(axis);
    }

    // ---- Order 2：沿一级枝 t∈[0.18,0.92] 提前生出内中层二级枝（44–50 根，填实冠心与肩部） ----
    const o2Target = Math.min(nPrimary * 8, 44 + Math.floor(rng() * 7));
    const o2Counts = distribute(o2Target, nPrimary, 5, 8, rng);
    const secondaries = [];
    let o2Serial = 0;
    for (let bi = 0; bi < primaries.length; bi++) {
      const parent = primaries[bi];
      const count = o2Counts[bi];
      const attach = pickParentNodes(parent, 0.18, 0.92, count, rng);
      let sideSign = rng() < 0.5 ? 1 : -1;
      for (let j = 0; j < count; j++) {
        const pn = attach[j].node;
        const upper = pn.pos.y > H * 0.46;
        // 1:1 真实尺度下二级枝长度，并受精确 envRx 包络限长（kXZ ≈ 1.0）。
        const wantLen = H * (upper ? rand(0.20, 0.28) : rand(0.18, 0.25));
        const tilt = (upper ? rand(38, 58) : rand(42, 64)) * Math.PI / 180;
        const d0 = pickChildDir(pn, sideSign, tilt, wantLen, rng);
        const length = softCapLength(pn.pos, d0, wantLen, H * 0.06);
        sideSign *= -1;
        // 解除过严半径硬上限，保持一级 → 二级苍劲平滑过渡
        const r0 = Math.min(pn.radius * 0.88, clamp(pn.radius * rand(0.56, 0.72), H * 0.0052, H * 0.0110));
        const r1 = r0 * rand(0.40, 0.54);
        const low2 = pn.pos.y < H * 0.52;
        const nodes = traceAxis({
          start: pn.pos,
          dir0: d0,
          length,
          segs: 7,
          r0,
          r1,
          liftY: low2 ? rand(-0.12, 0.00) : rand(0.04, 0.20),
          a1: rand(0.18, 0.34),
          a2: rand(0.08, 0.20),
          f1: rand(1.2, 2.2),
          f2: rand(1.0, 1.8),
          p1: rng() * Math.PI * 2,
          p2: rng() * Math.PI * 2,
          skew1: rand(-0.10, 0.10),
          skew2: rand(-0.08, 0.08),
          maxDy: pn.pos.y / H > 0.76 ? 0.75 : (pn.pos.y / H < 0.48 ? 0.30 : null),
        });
        const axis = {
          id: `${parent.id}-2-${++o2Serial}`,
          parentId: parent.id,
          order: 2,
          originNodeT: pn.t,
          origin: vec(pn.pos.x, pn.pos.y, pn.pos.z),
          dir: nodes[nodes.length - 1].dir,
          length,
          r0,
          r1,
          angleDeg: Math.acos(clamp(d0.x * pn.dir.x + d0.y * pn.dir.y + d0.z * pn.dir.z, -1, 1)) * 180 / Math.PI,
          pipeParentR: pn.radius,
          pipeAreaRatio: (r0 * r0) / (pn.radius * pn.radius),
          nodes,
          crownShellT: 0,
        };
        secondaries.push(axis);
        addAxis(axis);
      }
    }

    // ---- Order 3：沿二级枝 t∈[0.14,0.95] 分 6–9 根横向展开细枝（320–355 根，内外膛同步覆盖） ----
    const o3Target = Math.min(secondaries.length * 9, 320 + Math.floor(rng() * 36));
    const o3Counts = distribute(o3Target, secondaries.length, 6, 9, rng);
    const tertiaries = [];
    let o3Serial = 0;
    for (let bi = 0; bi < secondaries.length; bi++) {
      const parent = secondaries[bi];
      const count = o3Counts[bi];
      const attach = pickParentNodes(parent, 0.14, 0.95, count, rng);
      let sideSign = rng() < 0.5 ? 1 : -1;
      for (let j = 0; j < count; j++) {
        const pn = attach[j].node;
        const upper = pn.pos.y > H * 0.56;
        const wantLen = H * (upper ? rand(0.10, 0.15) : rand(0.10, 0.15));
        const tilt = (upper ? rand(34, 56) : rand(38, 60)) * Math.PI / 180;
        const d0 = pickChildDir(pn, sideSign, tilt, wantLen, rng);
        const length = softCapLength(pn.pos, d0, wantLen, H * 0.04);
        sideSign *= -1;
        const r0 = Math.min(pn.radius * 0.85, clamp(pn.radius * rand(0.46, 0.62), H * 0.0020, H * 0.0046));
        const r1 = r0 * rand(0.42, 0.58);
        const lowCrown = pn.pos.y < H * 0.52;
        const nodes = traceAxis({
          start: pn.pos,
          dir0: d0,
          length,
          segs: 8,
          r0,
          r1,
          liftY: lowCrown ? rand(-0.12, 0.00) : rand(0.04, 0.20),
          a1: rand(0.13, 0.29),
          a2: rand(0.06, 0.16),
          f1: rand(1.3, 2.3),
          f2: rand(1.0, 1.8),
          p1: rng() * Math.PI * 2,
          p2: rng() * Math.PI * 2,
          skew1: rand(-0.08, 0.08),
          skew2: rand(-0.06, 0.06),
          maxDy: pn.pos.y / H > 0.76 ? 0.75 : (pn.pos.y / H < 0.48 ? 0.30 : null),
        });
        const axis = {
          id: `${parent.id}-3-${++o3Serial}`,
          parentId: parent.id,
          order: 3,
          originNodeT: pn.t,
          origin: vec(pn.pos.x, pn.pos.y, pn.pos.z),
          dir: nodes[nodes.length - 1].dir,
          length,
          r0,
          r1,
          angleDeg: Math.acos(clamp(d0.x * pn.dir.x + d0.y * pn.dir.y + d0.z * pn.dir.z, -1, 1)) * 180 / Math.PI,
          pipeParentR: pn.radius,
          pipeAreaRatio: (r0 * r0) / (pn.radius * pn.radius),
          nodes,
          crownShellT: 0,
        };
        tertiaries.push(axis);
        addAxis(axis);
      }
    }

    // ---- Order 4：沿三级枝 t∈[0.24,0.96] 分 8–10 根短细梢（共 2,800–3,100 根，消除叶卡原地叠罗汉与冠心中空） ----
    const o4Target = Math.min(tertiaries.length * 10, 2800 + Math.floor(rng() * 301));
    const o4Counts = distribute(o4Target, tertiaries.length, 8, 10, rng);
    const fines = [];
    let o4Serial = 0;
    for (let bi = 0; bi < tertiaries.length; bi++) {
      const parent = tertiaries[bi];
      const count = o4Counts[bi];
      const attach = pickParentNodes(parent, 0.24, 0.96, count, rng);
      let sideSign = rng() < 0.5 ? 1 : -1;
      for (let j = 0; j < count; j++) {
        const pn = attach[j].node;
        const length = rand(0.62, 0.92);
        const tilt = rand(40, 65) * Math.PI / 180;
        const d0 = pickChildDir(pn, sideSign, tilt, length, rng);
        sideSign *= -1;
        const r0 = Math.min(pn.radius * 0.80, clamp(pn.radius * rand(0.38, 0.54), H * 0.00060, H * 0.0014));
        const r1 = Math.max(H * 0.00020, r0 * rand(0.42, 0.56));
        const nodes = traceAxis({
          start: pn.pos,
          dir0: d0,
          length,
          segs: 3,
          r0,
          r1,
          liftY: pn.pos.y < H * 0.52 ? rand(-0.16, 0.04) : rand(-0.08, 0.10),
          a1: rand(0.05, 0.13),
          a2: rand(0.03, 0.09),
          f1: rand(1.2, 2.2),
          f2: rand(1.0, 1.7),
          p1: rng() * Math.PI * 2,
          p2: rng() * Math.PI * 2,
          skew1: rand(-0.05, 0.05),
          skew2: rand(-0.04, 0.04),
          maxDy: pn.pos.y / H > 0.76 ? 0.75 : null,
        });
        const axis = {
          id: `${parent.id}-4-${++o4Serial}`,
          parentId: parent.id,
          order: 4,
          originNodeT: pn.t,
          origin: vec(pn.pos.x, pn.pos.y, pn.pos.z),
          dir: nodes[nodes.length - 1].dir,
          length,
          r0,
          r1,
          angleDeg: Math.acos(clamp(d0.x * pn.dir.x + d0.y * pn.dir.y + d0.z * pn.dir.z, -1, 1)) * 180 / Math.PI,
          pipeParentR: pn.radius,
          pipeAreaRatio: (r0 * r0) / (pn.radius * pn.radius),
          nodes,
          crownShellT: 0,
        };
        fines.push(axis);
        addAxis(axis);
      }
    }

    // ---- 统一到名义高度 H 与目标冠幅比例（≈0.98–1.02 H） ----
    let maxY = 0;
    for (const axis of axes) for (const n of axis.nodes) if (n.pos.y > maxY) maxY = n.pos.y;
    const kY = maxY > 1e-6 ? H / maxY : 1;
    if (Math.abs(kY - 1) > 1e-6) {
      for (const axis of axes) {
        for (const n of axis.nodes) {
          n.pos.y *= kY;
        }
      }
    }
    let maxR = 0;
    for (const axis of axes) {
      for (const n of axis.nodes) maxR = Math.max(maxR, Math.hypot(n.pos.x, n.pos.z));
    }
    const targetR = H * rand(0.532, 0.545);
    const kXZ = maxR > 1e-6 ? targetR / maxR : 1;
    if (Math.abs(kXZ - 1) > 1e-6) {
      for (const axis of axes) {
        for (const n of axis.nodes) {
          n.pos.x *= kXZ;
          n.pos.z *= kXZ;
        }
      }
    }

    // Order 4 短细梢固定 0.62–0.92 m：树高归一后按目标区间微调本轴长度，且不越过树顶 H。
    for (const axis of axes) {
      if (axis.order !== 4) continue;
      let L = 0;
      for (let i = 1; i < axis.nodes.length; i++) L += dist(axis.nodes[i].pos, axis.nodes[i - 1].pos);
      const target = clamp(L, 0.62, 0.92);
      if (target > 1e-6 && Math.abs(target - L) > 1e-6) {
        const k = target / L;
        const o = axis.nodes[0].pos;
        for (const n of axis.nodes) {
          n.pos = vec(
            o.x + (n.pos.x - o.x) * k,
            Math.min(H, o.y + (n.pos.y - o.y) * k),
            o.z + (n.pos.z - o.z) * k,
          );
        }
        // 顶梢撞 H 后长度被截短时，用横向微展补回 0.62 m 下限（保持不越过树顶）。
        for (let guard = 0; guard < 40 && L < target - 1e-6; guard++) {
          let L2 = 0;
          for (let i = 1; i < axis.nodes.length; i++) L2 += dist(axis.nodes[i].pos, axis.nodes[i - 1].pos);
          if (L2 >= target - 1e-6) break;
          const k2 = target / Math.max(1e-6, L2);
          for (let i = 1; i < axis.nodes.length; i++) {
            const n = axis.nodes[i];
            n.pos = vec(o.x + (n.pos.x - o.x) * k2, n.pos.y, o.z + (n.pos.z - o.z) * k2);
          }
          L = 0;
          for (let i = 1; i < axis.nodes.length; i++) L += dist(axis.nodes[i].pos, axis.nodes[i - 1].pos);
        }
      }
    }
    // 若冠顶细梢被收短导致 maxY 略低于 H，再做一次微量对齐（<0.2%）严格满足 maxY = H
    let finalMaxY = 0;
    for (const axis of axes) for (const n of axis.nodes) if (n.pos.y > finalMaxY) finalMaxY = n.pos.y;
    if (finalMaxY > 1e-6 && Math.abs(H - finalMaxY) > 1e-4) {
      const kY2 = H / finalMaxY;
      for (const axis of axes) for (const n of axis.nodes) n.pos.y *= kY2;
    }

    // ---- 回填几何语义：origin / dir / length / 半径端点 / 受光 / 冠壳深度 ----
    const shellR = H * 0.5;
    const shellYc = H * 0.56;
    const shellRy = H * 0.44;
    const nodeExposure = (p) => {
      const envR = envelopeR(p.y);
      const radial = envR > 1e-6 ? Math.hypot(p.x, p.z) / envR : 1.15;
      const heightK = clamp((p.y / H - 0.20) / 0.80, 0, 1);
      const jitter = Math.sin(p.x * 12.9898 + p.z * 78.233 + p.y * 4.1) * 0.035;
      return clamp(0.24 + 0.46 * clamp(radial, 0, 1) + 0.30 * heightK + jitter, 0.05, 1);
    };
    for (const axis of axes) {
      const nodes = axis.nodes;
      axis.origin = vec(nodes[0].pos.x, nodes[0].pos.y, nodes[0].pos.z);
      axis.r0 = nodes[0].radius;
      axis.r1 = nodes[nodes.length - 1].radius;
      axis.dir = norm(sub(nodes[nodes.length - 1].pos, nodes[0].pos));
      let totalLen = 0;
      let shellSum = 0;
      for (let i = 0; i < nodes.length; i++) {
        if (i > 0) totalLen += dist(nodes[i].pos, nodes[i - 1].pos);
        const a = nodes[Math.max(0, i - 1)].pos;
        const b = nodes[Math.min(nodes.length - 1, i + 1)].pos;
        nodes[i].dir = norm(sub(b, a));
        nodes[i].sunExposure = nodeExposure(nodes[i].pos);
        const envR = envelopeR(nodes[i].pos.y);
        const radial = envR > 1e-6 ? Math.hypot(nodes[i].pos.x, nodes[i].pos.z) / envR : 1.15;
        const depth = clamp(1 - radial, 0, 1);
        shellSum += depth;
      }
      axis.length = totalLen;
      axis.crownShellT = shellSum / nodes.length;
      if (axis.parentId != null) {
        const parent = byId.get(axis.parentId);
        const pn = parent.nodes.reduce((best, n) =>
          Math.abs(n.t - axis.originNodeT) < Math.abs(best.t - axis.originNodeT) ? n : best
        );
        axis.pipeParentR = pn.radius;
        axis.pipeAreaRatio = (axis.r0 * axis.r0) / Math.max(1e-9, pn.radius * pn.radius);
      }
    }

    return {
      species: SPECIES,
      form: 'sympodial',
      height: H,
      variant,
      seed,
      axes,
      leafAttachPoints: [],
      normalization: { kY, kXZ },
    };
  }

  function isVec(v) {
    return !!v && Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
  }

  /**
   * 契约校验：拓扑、挂点贴合、半径锥度、节点语义与端点出度。
   */
  function validateTreeIR(ir) {
    if (!ir || !Array.isArray(ir.axes)) throw new Error('TreeIR.axes 缺失');
    if (!Number.isFinite(ir.height) || ir.height <= 0) throw new Error('TreeIR.height 无效');
    const byId = new Map();
    let roots = 0;
    for (const axis of ir.axes) {
      if (!axis || !axis.id) throw new Error('Axis.id 缺失');
      if (byId.has(axis.id)) throw new Error(`Axis.id 重复: ${axis.id}`);
      byId.set(axis.id, axis);
    }
    const orders = new Set();
    const childPerNode = new Map();
    for (const axis of ir.axes) {
      if (!Number.isInteger(axis.order) || axis.order < 0 || axis.order > 4) {
        throw new Error(`Axis.order 无效: ${axis.id}`);
      }
      orders.add(axis.order);
      if (!Number.isFinite(axis.originNodeT) || axis.originNodeT < 0 || axis.originNodeT > 1) {
        throw new Error(`Axis.originNodeT 无效: ${axis.id}`);
      }
      if (!isVec(axis.origin) || !isVec(axis.dir)) throw new Error(`Axis.origin/dir 无效: ${axis.id}`);
      if (!Number.isFinite(axis.length) || axis.length <= 0) throw new Error(`Axis.length 无效: ${axis.id}`);
      if (!Number.isFinite(axis.crownShellT)) throw new Error(`Axis.crownShellT 无效: ${axis.id}`);
      if (!Array.isArray(axis.nodes) || axis.nodes.length < 2) throw new Error(`Axis.nodes 不足: ${axis.id}`);
      for (let i = 0; i < axis.nodes.length; i++) {
        const n = axis.nodes[i];
        if (!isVec(n.pos)) throw new Error(`Node.pos 无效: ${axis.id}`);
        if (!Number.isFinite(n.radius) || n.radius <= 0) throw new Error(`Node.radius 无效: ${axis.id}`);
        if (!Number.isFinite(n.t)) throw new Error(`Node.t 无效: ${axis.id}`);
        if (!isVec(n.dir)) throw new Error(`Node.dir 无效: ${axis.id}`);
        if (!Number.isFinite(n.sunExposure) || n.sunExposure < 0 || n.sunExposure > 1) {
          throw new Error(`Node.sunExposure 无效: ${axis.id}`);
        }
        if (i > 0 && !(n.t > axis.nodes[i - 1].t)) throw new Error(`Node.t 非递增: ${axis.id}`);
        if (i > 0 && !(n.radius <= axis.nodes[i - 1].radius + 1e-9)) {
          throw new Error(`Node.radius 非递减锥度: ${axis.id}`);
        }
      }
      if (!Number.isFinite(axis.r0) || !Number.isFinite(axis.r1) || axis.r1 > axis.r0 + 1e-9) {
        throw new Error(`Axis.r0/r1 无效: ${axis.id}`);
      }
      if (axis.parentId != null) {
        const parent = byId.get(axis.parentId);
        if (!parent) throw new Error(`Axis.parentId 不存在: ${axis.id}`);
        if (parent.order !== axis.order - 1) throw new Error(`Axis 层级越级: ${axis.id}`);
        const parentNode = parent.nodes.reduce((best, n) =>
          Math.abs(n.t - axis.originNodeT) < Math.abs(best.t - axis.originNodeT) ? n : best
        );
        if (Math.abs(parentNode.t - axis.originNodeT) > 0.02) {
          throw new Error(`Axis.originNodeT 不在父轴节点上: ${axis.id}`);
        }
        if (dist(parentNode.pos, axis.nodes[0].pos) > 0.05) {
          throw new Error(`Axis.origin 不在父轴节点附近: ${axis.id}`);
        }
        if (!(axis.r0 < parentNode.radius + 1e-9)) {
          throw new Error(`Axis.r0 未收细: ${axis.id}`);
        }
        const key = `${parent.id}:${Math.round(axis.originNodeT * 100)}`;
        childPerNode.set(key, (childPerNode.get(key) || 0) + 1);
        if (childPerNode.get(key) > 2) {
          throw new Error(`单节点出度超限: ${key}`);
        }
      } else {
        roots++;
        if (axis.order !== 0) throw new Error(`非主干 Axis 必须有 parentId: ${axis.id}`);
      }
    }
    if (roots !== 1) throw new Error('TreeIR 必须有且只有一根主干');
    for (const o of [0, 1, 2, 3, 4]) {
      if (!orders.has(o)) throw new Error(`TreeIR 缺少 Order ${o}`);
    }
    return true;
  }

  /** 点到冠外缘的归一化深度：0 = 冠表，1 = 冠心（供挂叶疏密与叶寸）。 */
  function crownShellDepth(ir, p) {
    const H = ir.height;
    const yc = H * 0.60;
    const ry = H * 0.40;
    const rx = H * 0.54;
    const v = (p.y - yc) / ry;
    if (Math.abs(v) >= 1) return Math.abs(v) > 1 ? 0 : 0;
    const envR = rx * Math.sqrt(1 - v * v);
    if (envR <= 1e-6) return 0;
    return clamp(1 - Math.hypot(p.x, p.z) / envR, 0, 1);
  }

  global.DioramaTreeSkeleton = {
    SPECIES,
    buildOakSkeleton,
    validateTreeIR,
    crownShellDepth,
  };
})(typeof window !== 'undefined' ? window : globalThis);
