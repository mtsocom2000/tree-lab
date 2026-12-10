/**
 * 橡树骨架生成器（Phase 1）。
 *
 * 这一版只建立 TreeIR 契约和主干节点/芽位；主枝生成在后续 Task 3。
 * 约束：
 *   - 纯 JS，不依赖 three；
 *   - 不使用 Math.random / Date.now；
 *   - 每个 Axis 必须有 parentId（主干除外）和 originNodeT；
 *   - 叶着生点只记录位置，不在这里生成叶卡。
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

  function vec(x, y, z) {
    return { x, y, z };
  }

  /**
   * 生成主干节点与芽位。
   * 现在只输出主干；主枝从这些芽位中选择，不能从固定 fork 点放射。
   */
  function buildOakSkeleton(opts) {
    const o = opts || {};
    const H = Number.isFinite(o.height) ? Number(o.height) : 18;
    const variant = Number.isFinite(o.variant) ? Number(o.variant) : 0;
    const seed = o.seed == null ? 7 : o.seed;
    const form = o.form === 'forked' ? 'forked' : o.form === 'open' ? 'open' : 'monopodial';
    const rng = makeRng(`${SPECIES}:${variant}:${seed}:trunk`);

    // 约 1.2 m 一个节间；顶端节间缩短，避免主干像等距刻度杆。
    const nodeCount = clamp(Math.round(H / 1.2), 10, 20);
    const rawShoots = [];
    for (let i = 1; i <= nodeCount; i++) {
      const base = 0.88 + 0.38 * rng();
      rawShoots.push(i === nodeCount ? base * 0.66 : base);
    }
    const totalShoot = rawShoots.reduce((a, b) => a + b, 0);
    const nodeTs = [0];
    let acc = 0;
    for (const len of rawShoots) {
      acc += len;
      nodeTs.push(acc / totalShoot);
    }
    const nodes = [];
    const buds = [];
    const divergence = 144 * Math.PI / 180; // 夏栎 2/5 叶序：相邻芽约 144° // 互生/螺旋的初始值，后续按物种标定
    // 老树主干不是绝对垂直：加入低频倾斜/弯曲，避免“电线杆”。
    const leanX = (rng() - 0.5) * 0.105 * H;
    const leanZ = (rng() - 0.5) * 0.080 * H;
    const swayPhase = rng() * Math.PI * 2;

    for (let i = 0; i <= nodeCount; i++) {
      const t = nodeTs[i];
      const y = t * H;
      const sway = Math.sin(t * Math.PI * 1.4 + swayPhase) * 0.028 * H + leanX * t;
      const swayZ = Math.cos(t * Math.PI * 1.1 + swayPhase * 0.7) * 0.018 * H + leanZ * t;
      const radius = lerp(0.62, 0.15, Math.pow(t, 0.78));
      const pos = vec(sway, y, swayZ);
      const internode = i === 0 ? 0 : (nodeTs[i] - nodeTs[i - 1]) * H;
      nodes.push({ t, pos, radius, internode });

      if (i < nodeCount) {
        const az = i * divergence + (rng() - 0.5) * 0.16;
        buds.push({
          nodeT: t,
          azimuth: ((az % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2),
          fate: 'dormant',
          vigor: 0.15 + 0.55 * rng(),
        });
      }
    }

    // 默认形态是 Rauh 单轴：主干贯通到 0.95H，侧枝从不同高度发出。
    // forked 是老树/受损后的 reiteration 变体，主干只到 0.60H。
    const sympodialTop = form === 'forked' ? 0.60 : form === 'open' ? 0.42 : 1.0;
    const trunkNodes = nodes.filter((n) => n.t <= sympodialTop);
    const trunkBuds = buds.filter((b) => b.nodeT <= sympodialTop);
    const trunk = {
      id: 'trunk',
      parentId: null,
      order: 0,
      originNodeT: 0,
      origin: vec(0, 0, 0),
      dir: vec(0, 1, 0),
      length: H * sympodialTop,
      r0: trunkNodes[0].radius,
      r1: trunkNodes[trunkNodes.length - 1].radius,
      nodes: trunkNodes,
      buds: trunkBuds,
      sympodial: form === 'forked',
      form,
    };

    const norm = (v) => {
      const l = Math.hypot(v.x, v.y, v.z) || 1;
      return { x: v.x / l, y: v.y / l, z: v.z / l };
    };
    const cross = (a, b) => ({
      x: a.y * b.z - a.z * b.y,
      y: a.z * b.x - a.x * b.z,
      z: a.x * b.y - a.y * b.x,
    });

    const angleDist = (a, b) => {
      const d = Math.abs(a - b) % (Math.PI * 2);
      return Math.min(d, Math.PI * 2 - d);
    };

    // ---- 一级主枝：从主干不同高度的芽位中选择，不能从同一个 fork 点放射。
    // 参考图的一级主枝约 0.36–0.90H；这里先覆盖低位到中位，高位枝留给
    // Task 4 的多级枝；候选窗口不包含主干顶端。
    let lower = trunk.buds.filter((b) => b.nodeT >= 0.20 && b.nodeT <= (form === 'open' ? 0.48 : 0.55));
    if (lower.length < 4) {
      lower = trunk.buds.filter((b) => b.nodeT >= 0.16 && b.nodeT <= (form === 'open' ? 0.50 : 0.58));
    }
    // 低位枝控制为左右各 2 根：先保证左右平衡，再给高位枝留 1–2 个名额。
    // 只按方位角抽 5 根时，容易因为芽位分布不均变成 3:2 偏冠。
    if (lower.length > 4) {
      const left = lower.filter((b) => Math.cos(b.azimuth) < 0).sort((a, b) => a.nodeT - b.nodeT);
      const right = lower.filter((b) => Math.cos(b.azimuth) >= 0).sort((a, b) => a.nodeT - b.nodeT);
      const picked = [];
      for (let i = 0; i < 2; i++) {
        if (left[i]) picked.push(left[i]);
        if (right[i]) picked.push(right[i]);
      }
      if (picked.length < 4) {
        for (const b of lower) {
          if (!picked.includes(b)) picked.push(b);
          if (picked.length >= 4) break;
        }
      }
      lower = picked.sort((a, b) => a.nodeT - b.nodeT);
    }
    // 单轴形态还需 2 根不同高度的高位主枝，不能让主干上段裸露；
    // forked 形态不取高位枝，上部由低位枝延续出的 leader 接手。
    let high = [];
    if (form === 'monopodial') {
      const hs = trunk.buds.filter((b) => b.nodeT >= 0.58 && b.nodeT <= 0.90).sort((a, b) => a.nodeT - b.nodeT);
      high = hs.length >= 3
        ? [hs[0], hs[Math.floor((hs.length - 1) / 2)], hs[hs.length - 1]]
        : hs;
    }
    const candidates = [...lower, ...high].sort((a, b) => a.nodeT - b.nodeT);

    const branches = [];
    for (let i = 0; i < candidates.length; i++) {
      const bud = candidates[i];
      bud.fate = 'scaffold';
      const parentNode = trunk.nodes.reduce((best, n) =>
        Math.abs(n.t - bud.nodeT) < Math.abs(best.t - bud.nodeT) ? n : best
      );
      const az = bud.azimuth + (rng() - 0.5) * 0.35;
      // 角度随高度分层：下部平、中部斜、上部陡。角度是“相对水平”的度数。
      const highMono = form === 'monopodial' && bud.nodeT >= 0.62;
      // 角度按“相对水平”存；换算成相对主干的夹角时，下层约 56–78°，
      // 上层约 40–58°，即下层更横、上层更直立。
      const angleFromHorizontal = highMono
        ? 32 + 18 * rng()
        : bud.nodeT < 0.45
          ? 12 + 22 * rng()
          : bud.nodeT < 0.64
            ? 24 + 22 * rng()
            : 40 + 16 * rng();
      const tilt = (90 - angleFromHorizontal) * Math.PI / 180;
      const dir = vec(
        Math.sin(tilt) * Math.cos(az),
        Math.cos(tilt),
        Math.sin(tilt) * Math.sin(az)
      );
      const lengthK = highMono
        ? 0.21 + 0.04 * rng()
        : bud.nodeT < 0.40
          ? 0.44 + 0.08 * rng()
          : bud.nodeT < 0.62
            ? 0.35 + 0.07 * rng()
            : 0.27 + 0.05 * rng();
      const length = H * lengthK * (0.80 + 0.40 * rng());
      const r0 = parentNode.radius * Math.min(0.58, 0.42 + 0.13 * rng() + (bud.nodeT > 0.62 ? 0.04 : 0));
      const r1 = r0 * (0.25 + 0.10 * rng());
      const nSeg = 5;
      const nodes = [];
      const branchBuds = [];
      const bend = norm(cross(dir, Math.abs(dir.y) > 0.9 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 }));
      for (let k = 0; k <= nSeg; k++) {
        const t = k / nSeg;
        const sway = Math.sin(t * Math.PI) * length * 0.100;
        const p = vec(
          parentNode.pos.x + dir.x * length * t + bend.x * sway,
          parentNode.pos.y + dir.y * length * t + bend.y * sway - Math.sin(t * Math.PI) * length * (0.018 + 0.032 * (1 - bud.nodeT)),
          parentNode.pos.z + dir.z * length * t + bend.z * sway
        );
        nodes.push({
          t,
          pos: p,
          radius: lerp(r0, r1, t),
          internode: k === 0 ? 0 : length / nSeg,
        });
        if (k < nSeg) {
          branchBuds.push({
            nodeT: t,
            azimuth: ((az + k * 137.5 * Math.PI / 180) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2),
            fate: 'dormant',
            vigor: 0.10 + 0.45 * rng(),
          });
        }
      }
      branches.push({
        id: `branch-${i + 1}`,
        parentId: 'trunk',
        order: 1,
        originNodeT: parentNode.t,
        origin: vec(parentNode.pos.x, parentNode.pos.y, parentNode.pos.z),
        dir,
        length,
        r0,
        r1,
        nodes,
        buds: branchBuds,
        angleDeg: angleFromHorizontal,
        pipeParentR: parentNode.radius,
        pipeAreaRatio: (r0 * r0) / (parentNode.radius * parentNode.radius),
      });
    }

    // 低位主枝左右长度平衡：按世界 x 方向两侧的均值收放，避免单侧长枝独大。
    const lowPrimary = branches.filter((b) => b.originNodeT <= 0.55);
    const lowLeft = lowPrimary.filter((b) => b.dir.x < 0);
    const lowRight = lowPrimary.filter((b) => b.dir.x >= 0);
    if (lowLeft.length && lowRight.length) {
      const mean = (arr) => arr.reduce((s, b) => s + b.length, 0) / arr.length;
      const target = (mean(lowLeft) + mean(lowRight)) / 2;
      for (const group of [lowLeft, lowRight]) {
        const sideMean = mean(group);
        const k = Math.max(0.84, Math.min(1.16, target / sideMean));
        for (const b of group) {
          b.length *= k;
          for (const n of b.nodes) {
            n.pos.x = b.origin.x + (n.pos.x - b.origin.x) * k;
            n.pos.y = b.origin.y + (n.pos.y - b.origin.y) * k;
            n.pos.z = b.origin.z + (n.pos.z - b.origin.z) * k;
          }
        }
      }
    }

    // ---- 低位枝收幅与末段上翘：减少冠幅，并把“水平枝突然接直立 leader”的折角拉开。
    const widthK = form === 'monopodial' ? 0.71 : form === 'open' ? 0.84 : 0.56;
    for (const b of branches) {
      b.length *= widthK;
      for (const n of b.nodes) {
        n.pos.x = b.origin.x + (n.pos.x - b.origin.x) * widthK;
        n.pos.z = b.origin.z + (n.pos.z - b.origin.z) * widthK;
        if (n.t > 0.52) {
          const u = (n.t - 0.52) / 0.48;
          n.pos.y += b.length * 0.10 * u * u;
        }
      }
    }

    // ---- 重/轻主枝：V36 结构版让一棵树有明显的主侧，不再是均衡型。
    if (form === 'monopodial') {
      const low = branches.filter((b) => b.originNodeT <= 0.55);
      const left = low.filter((b) => b.dir.x < 0);
      const right = low.filter((b) => b.dir.x >= 0);
      const strength = (b) => b.r0 * b.length;
      const dominant = (left.length ? left : low).slice().sort((a, b) => strength(b) - strength(a))[0];
      const suppressed = (right.length ? right : low).filter((b) => b !== dominant).sort((a, b) => strength(a) - strength(b))[0];
      if (dominant) {
        dominant.isDominant = true;
        const k = 1.10;
        dominant.length *= k;
        dominant.r0 *= 1.10; dominant.r1 *= 1.10;
        for (const n of dominant.nodes) {
          n.pos.x = dominant.origin.x + (n.pos.x - dominant.origin.x) * k;
          n.pos.y = dominant.origin.y + (n.pos.y - dominant.origin.y) * k;
          n.pos.z = dominant.origin.z + (n.pos.z - dominant.origin.z) * k;
          n.radius *= 1.10;
        }
      }
      if (suppressed) {
        suppressed.isSuppressed = true;
        const k = 0.70;
        suppressed.length *= k;
        suppressed.r0 *= 0.80; suppressed.r1 *= 0.80;
        for (const n of suppressed.nodes) {
          n.pos.x = suppressed.origin.x + (n.pos.x - suppressed.origin.x) * k;
          n.pos.y = suppressed.origin.y + (n.pos.y - suppressed.origin.y) * k;
          n.pos.z = suppressed.origin.z + (n.pos.z - suppressed.origin.z) * k;
          n.radius *= 0.80;
        }
      }
    }

    // ---- 合轴 leaders：不再从 trunk 的同一个 fork 点放射。
    // 三条 leader 分别由低位主枝的 0.62 节点向上延续，形成“主枝接手冠顶”。
    const leaders = [];
    // forked：主 leader 从最高的低位枝接手，另外两条依次减弱。
    const leaderBranches = form === 'forked' || form === 'open'
      ? branches.slice().sort((a, b) => b.originNodeT - a.originNodeT).slice(0, 3)
      : [];
    for (let j = 0; j < leaderBranches.length; j++) {
      const parentBranch = leaderBranches[j];
      const dom = [1.0, 0.78, 0.62][j];
      const pn = parentBranch.nodes.reduce((best, n) =>
        Math.abs(n.t - 0.62) < Math.abs(best.t - 0.62) ? n : best
      );
      const horizontal = norm({ x: parentBranch.dir.x, y: 0, z: parentBranch.dir.z });
      const dir = norm({
        x: horizontal.x * (0.52 + 0.06 * j),
        y: form === 'open' ? 0.70 + 0.05 * (1 - dom) : 0.82 + 0.06 * (1 - dom),
        z: horizontal.z * (0.52 + 0.06 * j),
      });
      const length = H * (0.18 + 0.32 * dom + 0.04 * rng()) * (form === 'open' ? 0.58 : 1);
      const r0 = pn.radius * (0.55 + 0.30 * dom);
      const r1 = r0 * (0.27 + 0.06 * rng());
      const nSeg = 5;
      const nodes = [];
      const buds = [];
      const bend = norm(cross(dir, { x: 0, y: 1, z: 0 }));
      for (let k = 0; k <= nSeg; k++) {
        const t = k / nSeg;
        const sway = Math.sin(t * Math.PI) * length * 0.065;
        nodes.push({
          t,
          pos: {
            x: pn.pos.x + dir.x * length * t + bend.x * sway,
            y: pn.pos.y + dir.y * length * t + bend.y * sway,
            z: pn.pos.z + dir.z * length * t + bend.z * sway,
          },
          radius: lerp(r0, r1, t),
          internode: k === 0 ? 0 : length / nSeg,
        });
        if (k < nSeg) {
          buds.push({
            nodeT: t,
            azimuth: ((j * 2.399963 + k * 2.399963) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2),
            fate: 'dormant',
            vigor: 0.12 + 0.42 * rng(),
          });
        }
      }
      leaders.push({
        id: `leader-${j + 1}`,
        parentId: parentBranch.id,
        order: 2,
        isLeader: true,
        leaderOf: parentBranch.id,
        originNodeT: pn.t,
        origin: { x: pn.pos.x, y: pn.pos.y, z: pn.pos.z },
        dir,
        length,
        r0,
        r1,
        nodes,
        buds,
        angleDeg: Math.atan2(dir.y, Math.hypot(dir.x, dir.z)) * 180 / Math.PI,
        pipeParentR: pn.radius,
        pipeAreaRatio: (r0 * r0) / (pn.radius * pn.radius),
      });
    }

    // ---- 二/三/四级枝：从父轴的节点继续分叉。
    // 这里仍是“骨架”，不生成叶；每条子枝必须绑定父轴节点，不能用冠内随机点。
    let axisSerial = 0;
    function makeChildAxes(parent, order, count, lengthK, radiusK, azBias) {
      const out = [];
      const candidates = parent.nodes.filter((n) => n.t >= 0.20 && n.t <= 0.88);
      if (!candidates.length) return out;
      for (let j = 0; j < count; j++) {
        // 少量自然枯损：不追求每个父枝都长满子枝。
        if (j > 0 && rng() < 0.07) continue;
        const pn = candidates[Math.min(candidates.length - 1, Math.round((j + 0.5) / count * (candidates.length - 1)))];
        // 70% 替代式分叉：第一子枝承接主生长，第二子枝明显弱化。
        const replacement = count >= 2 && rng() < 0.70;
        const dom = replacement ? (j === 0 ? 1.16 : 0.74) : 1;
        const az = (j * 2.399963 + parent.originNodeT * 3.1 + order * 0.7 + (azBias || 0) + (rng() - 0.5) * 0.75) % (Math.PI * 2);
        const tiltDeg = order >= 4 ? 8 + 12 * rng() : order === 3 ? 12 + 14 * rng() : 28 + 22 * rng();
        const tilt = tiltDeg * Math.PI / 180;
        const up = Math.abs(parent.dir.y) > 0.9 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 };
        const side = norm(cross(parent.dir, up));
        const side2 = norm(cross(parent.dir, side));
        let dir = norm({
          x: parent.dir.x * Math.cos(tilt) + (side.x * Math.cos(az) + side2.x * Math.sin(az)) * Math.sin(tilt),
          y: parent.dir.y * Math.cos(tilt) + (side.y * Math.cos(az) + side2.y * Math.sin(az)) * Math.sin(tilt) + 0.04,
          z: parent.dir.z * Math.cos(tilt) + (side.z * Math.cos(az) + side2.z * Math.sin(az)) * Math.sin(tilt),
        });
        // 低位枝的腹面芽不能直接向下抽条：先保证出生仰角为正，
        // 再让重力只做末段微弧，不出现“倒钩扎地”的逆生枝。
        const minRise = parent.origin.y < H * 0.45 ? 0.10 : 0.035;
        if (dir.y < minRise) {
          const horiz = Math.hypot(dir.x, dir.z) || 1;
          const hk = Math.sqrt(Math.max(0, 1 - minRise * minRise));
          dir = { x: (dir.x / horiz) * hk, y: minRise, z: (dir.z / horiz) * hk };
        }
        const rawLength = parent.length * (lengthK + 0.16 * rng()) * dom;
        const length = Math.min(rawLength, parent.length * (order === 4 ? 0.40 : order === 3 ? 0.58 : 0.90));
        const r0 = Math.min(pn.radius * 0.98, pn.radius * (radiusK * dom + 0.10 * rng()));
        const r1 = r0 * ((order >= 3 ? 0.80 : 0.15) + 0.10 * rng());
        const nSeg = 4;
        const bend = norm(cross(dir, side));
        const wigglePhase = rng() * Math.PI * 2;
        const wiggleAmp = length * (order >= 3 ? 0.030 : 0.012);
        const nodes = [];
        const childBuds = [];
        for (let k = 0; k <= nSeg; k++) {
          const t = k / nSeg;
          const sway = Math.sin(t * Math.PI) * length * 0.100;
          nodes.push({
            t,
            pos: {
              x: pn.pos.x + dir.x * length * t + bend.x * (sway + Math.sin(t * Math.PI * 2 + wigglePhase) * wiggleAmp * t),
              y: Math.max(H * 0.20,
                pn.pos.y + dir.y * length * t
                + bend.y * (sway + Math.sin(t * Math.PI * 2 + wigglePhase) * wiggleAmp * t)
                - Math.sin(t * Math.PI) * length * 0.025),
              z: pn.pos.z + dir.z * length * t + bend.z * (sway + Math.sin(t * Math.PI * 2 + wigglePhase) * wiggleAmp * t),
            },
            radius: lerp(r0, r1, t),
            internode: k === 0 ? 0 : length / nSeg,
          });
          if (k < nSeg && order < 4) {
            childBuds.push({
              nodeT: t,
              azimuth: ((az + k * 2.399963) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2),
              fate: 'dormant',
              vigor: 0.08 + 0.34 * rng(),
            });
          }
        }
        out.push({
          id: `${parent.id}-${order}-${++axisSerial}`,
          parentId: parent.id,
          order,
          originNodeT: pn.t,
          origin: { x: pn.pos.x, y: pn.pos.y, z: pn.pos.z },
          dir,
          length,
          r0,
          r1,
          nodes,
          buds: childBuds,
          angleDeg: tilt * 180 / Math.PI,
          pipeParentR: pn.radius,
          pipeAreaRatio: (r0 * r0) / (pn.radius * pn.radius),
        });
      }
      return out;
    }

    const secondary = [];
    for (const b of branches) secondary.push(...makeChildAxes(b, 2, 3 + Math.round(rng() * 1.5), 0.68, 0.62));
    // 低位/中位内膛短枝：直接挂在主枝内侧，不等它长成末端细枝。
    const innerLow = [];
    for (const b of branches) innerLow.push(...makeChildAxes(b, 2, 7, 0.16, 0.34));
    // 前后方向的纵深枝：从一级枝中段向 ±90° 方位补两枝，专门改善侧视厚度。
    const depth = [];
    for (const b of branches) {
      depth.push(...makeChildAxes(b, 2, 1, 0.34, 0.46, Math.PI / 2));
      depth.push(...makeChildAxes(b, 2, 1, 0.30, 0.44, -Math.PI / 2));
    }
    // 纵深枝也参与后续分级，避免只成为两根短桩。
    secondary.push(...depth);

    // open：从两条低位主枝中段向顶心补 2 根内拱枝，填住 U 型中空。
    const centralArches = [];
    if (form === 'open') {
      for (const b of branches.slice(0, 3)) {
        const pn = b.nodes.reduce((best, n) =>
          Math.abs(n.t - 0.52) < Math.abs(best.t - 0.52) ? n : best
        );
        const inward = norm({ x: -b.dir.x * 0.58, y: 0.80, z: -b.dir.z * 0.58 });
        const length = H * (0.34 + 0.06 * rng());
        const r0 = pn.radius * 0.60;
        const r1 = r0 * 0.66;
        const nSeg = 4;
        const nodes = [];
        const buds = [];
        const bend = norm(cross(inward, { x: 0, y: 1, z: 0 }));
        for (let k = 0; k <= nSeg; k++) {
          const t = k / nSeg;
          const sway = Math.sin(t * Math.PI) * length * 0.07;
          nodes.push({
            t,
            pos: {
              x: pn.pos.x + inward.x * length * t + bend.x * sway,
              y: pn.pos.y + inward.y * length * t + bend.y * sway,
              z: pn.pos.z + inward.z * length * t + bend.z * sway,
            },
            radius: lerp(r0, r1, t),
            internode: k === 0 ? 0 : length / nSeg,
          });
          if (k < nSeg) buds.push({
            nodeT: t,
            azimuth: ((k * 2.399963) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2),
            fate: 'dormant',
            vigor: 0.12 + 0.4 * rng(),
          });
        }
        centralArches.push({
          id: `central-arch-${centralArches.length + 1}`,
          parentId: b.id,
          order: 2,
          isCentralArch: true,
          originNodeT: pn.t,
          origin: { x: pn.pos.x, y: pn.pos.y, z: pn.pos.z },
          dir: inward,
          length,
          r0,
          r1,
          nodes,
          buds,
          angleDeg: Math.atan2(inward.y, Math.hypot(inward.x, inward.z)) * 180 / Math.PI,
          pipeParentR: pn.radius,
          pipeAreaRatio: (r0 * r0) / (pn.radius * pn.radius),
        });
      }
      secondary.push(...centralArches);
    }

    // V43：从内拱枝上再分 2 根向内侧偏转的三级枝，长到 0.65–0.85H。
    const centralUpper = [];
    if (form === 'open') {
      for (const arch of centralArches) {
        const pn = arch.nodes.reduce((best, n) =>
          Math.abs(n.t - 0.55) < Math.abs(best.t - 0.55) ? n : best
        );
        const centerAz = Math.atan2(-pn.pos.z, -pn.pos.x);
        for (let j = 0; j < 2; j++) {
          const az = centerAz + (j === 0 ? -1 : 1) * (0.26 + 0.12 * rng());
          const tilt = (55 + 14 * rng()) * Math.PI / 180;
          const dir = norm({
            x: Math.cos(az) * Math.sin(tilt),
            y: Math.cos(tilt),
            z: Math.sin(az) * Math.sin(tilt),
          });
          const length = H * (0.27 + 0.06 * rng());
          const r0 = pn.radius * 0.62;
          const r1 = r0 * 0.72;
          const nSeg = 4;
          const nodes = [];
          const buds = [];
          const bend = norm(cross(dir, { x: 0, y: 1, z: 0 }));
          for (let k = 0; k <= nSeg; k++) {
            const t = k / nSeg;
            const sway = Math.sin(t * Math.PI) * length * 0.07;
            nodes.push({
              t,
              pos: {
                x: pn.pos.x + dir.x * length * t + bend.x * sway,
                y: pn.pos.y + dir.y * length * t + bend.y * sway,
                z: pn.pos.z + dir.z * length * t + bend.z * sway,
              },
              radius: lerp(r0, r1, t),
              internode: k === 0 ? 0 : length / nSeg,
            });
            if (k < nSeg) buds.push({
              nodeT: t,
              azimuth: ((k * 2.399963 + j) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2),
              fate: 'dormant',
              vigor: 0.12 + 0.4 * rng(),
            });
          }
          centralUpper.push({
            id: `central-upper-${centralUpper.length + 1}`,
            parentId: arch.id,
            order: 3,
            isCentralUpper: true,
            originNodeT: pn.t,
            origin: { x: pn.pos.x, y: pn.pos.y, z: pn.pos.z },
            dir,
            length,
            r0,
            r1,
            nodes,
            buds,
            angleDeg: Math.atan2(dir.y, Math.hypot(dir.x, dir.z)) * 180 / Math.PI,
            pipeParentR: pn.radius,
            pipeAreaRatio: (r0 * r0) / (pn.radius * pn.radius),
          });
        }
      }
    }
    // V45：左侧主枝中段向上补一条粗二级支撑，抬高中上部左肩。
    const upperSupport = [];
    if (form === 'open' && branches.length) {
      const leftBranch = branches.slice().sort((a, b) => a.origin.x - b.origin.x)[0];
      const pn = leftBranch.nodes.reduce((best, n) =>
        Math.abs(n.t - 0.56) < Math.abs(best.t - 0.56) ? n : best
      );
      const dir = norm({ x: leftBranch.dir.x * 0.70, y: 0.74, z: leftBranch.dir.z * 0.70 });
      const length = H * (0.36 + 0.04 * rng());
      const r0 = pn.radius * 0.62;
      const r1 = r0 * 0.72;
      const nSeg = 4;
      const nodes = [];
      const buds = [];
      const bend = norm(cross(dir, { x: 0, y: 1, z: 0 }));
      for (let k = 0; k <= nSeg; k++) {
        const t = k / nSeg;
        const sway = Math.sin(t * Math.PI) * length * 0.07;
        nodes.push({
          t,
          pos: {
            x: pn.pos.x + dir.x * length * t + bend.x * sway,
            y: pn.pos.y + dir.y * length * t + bend.y * sway,
            z: pn.pos.z + dir.z * length * t + bend.z * sway,
          },
          radius: lerp(r0, r1, t),
          internode: k === 0 ? 0 : length / nSeg,
        });
        if (k < nSeg) buds.push({
          nodeT: t,
          azimuth: ((k * 2.399963) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2),
          fate: 'dormant',
          vigor: 0.12 + 0.4 * rng(),
        });
      }
      upperSupport.push({
        id: 'upper-support-1',
        parentId: leftBranch.id,
        order: 2,
        isUpperSupport: true,
        originNodeT: pn.t,
        origin: { x: pn.pos.x, y: pn.pos.y, z: pn.pos.z },
        dir,
        length,
        r0,
        r1,
        nodes,
        buds,
        angleDeg: Math.atan2(dir.y, Math.hypot(dir.x, dir.z)) * 180 / Math.PI,
        pipeParentR: pn.radius,
        pipeAreaRatio: (r0 * r0) / (pn.radius * pn.radius),
      });
      secondary.push(...upperSupport);
    }

    // V46：主枝之间的横向交织枝，专门织住俯视图的扇形空隙。
    const crossLinks = [];
    if (form === 'open') {
      for (const b of branches) {
        for (const anchorT of [0.40, 0.62]) {
          for (let side = -1; side <= 1; side += 2) {
          const pn = b.nodes.reduce((best, n) =>
            Math.abs(n.t - anchorT) < Math.abs(best.t - anchorT) ? n : best
          );
          const baseAz = Math.atan2(b.dir.z, b.dir.x);
          const az = baseAz + side * (Math.PI * 0.52) + (rng() - 0.5) * 0.28;
          const tilt = (14 + 18 * rng()) * Math.PI / 180;
          const dir = norm({
            x: Math.cos(az) * Math.cos(tilt),
            y: Math.sin(tilt),
            z: Math.sin(az) * Math.cos(tilt),
          });
          const length = H * (0.18 + 0.04 * rng());
          const r0 = pn.radius * 0.48;
          const r1 = r0 * 0.72;
          const nSeg = 3;
          const nodes = [];
          const buds = [];
          const bend = norm(cross(dir, { x: 0, y: 1, z: 0 }));
          for (let k = 0; k <= nSeg; k++) {
            const t = k / nSeg;
            const sway = Math.sin(t * Math.PI) * length * 0.05;
            nodes.push({
              t,
              pos: {
                x: pn.pos.x + dir.x * length * t + bend.x * sway,
                y: pn.pos.y + dir.y * length * t + bend.y * sway,
                z: pn.pos.z + dir.z * length * t + bend.z * sway,
              },
              radius: lerp(r0, r1, t),
              internode: k === 0 ? 0 : length / nSeg,
            });
            if (k < nSeg) buds.push({
              nodeT: t,
              azimuth: ((k * 3.1 + side) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2),
              fate: 'dormant',
              vigor: 0.1 + 0.35 * rng(),
            });
          }
          crossLinks.push({
            id: `cross-link-${crossLinks.length + 1}`,
            parentId: b.id,
            order: 3,
            isCrossLink: true,
            originNodeT: pn.t,
            origin: { x: pn.pos.x, y: pn.pos.y, z: pn.pos.z },
            dir,
            length,
            r0,
            r1,
            nodes,
            buds,
            angleDeg: Math.atan2(dir.y, Math.hypot(dir.x, dir.z)) * 180 / Math.PI,
            pipeParentR: pn.radius,
            pipeAreaRatio: (r0 * r0) / (pn.radius * pn.radius),
          });
          }
        }
      }
    }

    // 内膛短枝：从二级枝的内侧节点生出，长度短、数量少，填补主枝之间的空腔。
    const inner = [];
    for (const b of secondary) inner.push(...makeChildAxes(b, 3, 2, 0.22, 0.42));
    const tertiary = [];
    tertiary.push(...centralUpper);
    tertiary.push(...crossLinks);
    for (const b of secondary) tertiary.push(...makeChildAxes(b, 3, 2 + Math.round(rng()), 0.70, 0.82));
    for (const b of inner) tertiary.push(...makeChildAxes(b, 4, 1, 0.32, 0.44));
    // leader 也需要上部细枝，否则冠顶只有三根光杆。
    for (const l of leaders) tertiary.push(...makeChildAxes(l, 3, 2, 0.34, 0.46));
    const fine = [];
    for (const b of tertiary) fine.push(...makeChildAxes(b, 4, 1 + Math.round(0.8 * rng()), 0.72, 0.84));

    // 删掉极短、只为凑末梢数量的四级毛刺；保留有长度的有效细梢。
    const fineKept = fine.filter((a) => a.length >= H * 0.006);
    const axes = [trunk, ...branches, ...leaders, ...innerLow, ...secondary, ...inner, ...tertiary, ...fineKept];
    // V37 冠幅兜底：所有轴按最大水平半径归一化到约 0.98H，保证不同 seed 的 UI 冠幅稳定。
    let maxR = 0;
    for (const a of axes) for (const n of a.nodes) maxR = Math.max(maxR, Math.hypot(n.pos.x, n.pos.z));
    const targetR = H * 0.49;
    const crownK = Math.min(1, targetR / Math.max(1e-6, maxR));
    if (crownK < 0.999) {
      for (const a of axes) {
        a.length *= crownK;
        a.origin.x *= crownK; a.origin.z *= crownK;
        for (const n of a.nodes) { n.pos.x *= crownK; n.pos.z *= crownK; }
      }
    }

    return {
      species: SPECIES,
      form,
      height: H,
      variant,
      seed,
      axes,
      leafAttachPoints: [],
    };
  }

  function isVec(v) {
    return !!v && Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
  }

  function dist(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  }

  /**
   * 契约校验：先保证结构正确，再谈形态。
   * 任何枝必须有父轴，且起点必须落在父轴节点附近。
   */
  function validateTreeIR(ir) {
    if (!ir || !Array.isArray(ir.axes)) throw new Error('TreeIR.axes 缺失');
    if (!Number.isFinite(ir.height) || ir.height <= 0) throw new Error('TreeIR.height 无效');
    const byId = new Map();
    for (const axis of ir.axes) {
      if (!axis || !axis.id) throw new Error('Axis.id 缺失');
      if (byId.has(axis.id)) throw new Error(`Axis.id 重复: ${axis.id}`);
      byId.set(axis.id, axis);
    }
    for (const axis of ir.axes) {
      if (!Number.isFinite(axis.originNodeT) || axis.originNodeT < 0 || axis.originNodeT > 1) {
        throw new Error(`Axis.originNodeT 无效: ${axis.id}`);
      }
      if (!isVec(axis.origin) || !isVec(axis.dir)) throw new Error(`Axis.origin/dir 无效: ${axis.id}`);
      if (!Array.isArray(axis.nodes) || axis.nodes.length < 2) throw new Error(`Axis.nodes 不足: ${axis.id}`);
      if (axis.parentId != null) {
        const parent = byId.get(axis.parentId);
        if (!parent) throw new Error(`Axis.parentId 不存在: ${axis.id}`);
        const parentNode = parent.nodes.reduce((best, n) =>
          Math.abs(n.t - axis.originNodeT) < Math.abs(best.t - axis.originNodeT) ? n : best
        );
        if (Math.abs(parentNode.t - axis.originNodeT) > 0.05) {
          throw new Error(`Axis.originNodeT 不在父轴节点上: ${axis.id}`);
        }
        if (dist(parentNode.pos, axis.origin) > 0.05) {
          throw new Error(`Axis.origin 不在父轴节点附近: ${axis.id}`);
        }
      } else if (axis.order !== 0) {
        throw new Error(`非主干 Axis 必须有 parentId: ${axis.id}`);
      }
    }
    return true;
  }

  global.DioramaTreeSkeleton = {
    SPECIES,
    buildOakSkeleton,
    validateTreeIR,
  };
})(typeof window !== 'undefined' ? window : globalThis);
