/**
 * 夏栎（Quercus robur）挂叶规划与网格构建。
 *
 * 单一主路径：TreeIR 骨架 → FoliagePlan（8 叶末梢小枝卡）→ L0/L1/L2 网格。
 * L0 直接网格化真实 TreeIR；L1/L2 复用同一份 TreeIR 简化代理。
 * 不调用 Math.random / Date.now；不持有 Texture / Material。
 */
(function (global) {
  'use strict';

  const SPECIES = 'Quercus robur';
  const CARD = {
    baseHeight: 0.28,      // 28 cm 高
    baseWidth: 0.22,       // 22 cm 宽
    minScale: 0.85,
    maxScale: 1.15,
    foldedShare: 0.50,     // 50% 浅 V 折（4 tris），其余平面卡（2 tris）
  };
  const FOLIAGE = {
    minCards: 52000,
    maxCards: 56000,
    preCount: 74000,
    o3Share: 0.17,         // Order 3 外半段枝簇约 17%
    rosettePerTip: 8,
    o3tMin: 0.40,
    o3tMax: 0.95,
    o4tMin: 0.30,
    o4tMax: 0.98,
    innerKeep: 0.78,       // 冠心保留率提高至 78%，配合 2,800–3,100 细梢杜绝中空甜甜圈
    subterminalEnabled: true,
  };

  function hash32(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function create(THREE) {
    if (!global.DioramaTreePrimitives) throw new Error('tree-crown: load tree-primitives.js first');
    if (!global.DioramaTreeSkeleton) throw new Error('tree-crown: load tree-skeleton.js first');
    const P = global.DioramaTreePrimitives.create(THREE);
    const { Builder, addTube, V } = P;
    const SK = global.DioramaTreeSkeleton;

    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const lerp = (a, b, t) => a + (b - a) * t;
    const vec = (x, y, z) => ({ x, y, z });
    const add = (a, b) => vec(a.x + b.x, a.y + b.y, a.z + b.z);
    const sub = (a, b) => vec(a.x - b.x, a.y - b.y, a.z - b.z);
    const mul = (a, k) => vec(a.x * k, a.y * k, a.z * k);
    const cross = (a, b) => vec(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
    const norm = (a) => {
      const l = Math.hypot(a.x, a.y, a.z) || 1;
      return vec(a.x / l, a.y / l, a.z / l);
    };
    const UP = vec(0, 1, 0);

    function makeRng(seed) {
      const PR = global.DioramaTreePrng;
      if (PR && PR.makeRng) return PR.makeRng((seed >>> 0) || 1);
      let s = (seed >>> 0) || 1;
      return () => {
        s ^= s << 13; s >>>= 0;
        s ^= s >>> 17;
        s ^= s << 5; s >>>= 0;
        return s / 4294967296;
      };
    }

    function shade(base, k) {
      return {
        r: clamp(base.r * k, 0, 1),
        g: clamp(base.g * k, 0, 1),
        b: clamp(base.b * k, 0, 1),
      };
    }

    // 叶色允许少量 HDR 顶点色增益（>1），把受光外层提成暖黄绿，同时不抬亮树皮。
    function shadeLeaf(base, k) {
      return {
        r: clamp(base.r * k, 0, 1.8),
        g: clamp(base.g * k, 0, 1.8),
        b: clamp(base.b * k, 0, 1.8),
      };
    }

    function mixColor(a, b, t) {
      return {
        r: lerp(a.r, b.r, t),
        g: lerp(a.g, b.g, t),
        b: lerp(a.b, b.b, t),
      };
    }

    // 第一步：树皮顶点色略提亮（仅影响树皮/枝干，不动叶与冠包络），避免远看发黑。
    const BARK_BASE = { r: 1.45, g: 1.38, b: 1.28 };
    // 第三步：外层暖亮黄绿（HDR 提亮），内膛压深绿；蓝通道略抬避免纯绿发死。
    const LEAF_INNER = { r: 0.52, g: 0.70, b: 0.46 };
    const LEAF_OUTER = { r: 1.08, g: 1.26, b: 0.80 };

    // ---------------------------------------------------------------- TreeIR 采样
    function sampleAxis(axis, t) {
      const nodes = axis.nodes;
      const tt = clamp(t, 0, 1);
      for (let i = 0; i < nodes.length - 1; i++) {
        const a = nodes[i], b = nodes[i + 1];
        if (tt <= b.t + 1e-9) {
          const k = b.t > a.t ? clamp((tt - a.t) / (b.t - a.t), 0, 1) : 0;
          const pos = vec(
            lerp(a.pos.x, b.pos.x, k),
            lerp(a.pos.y, b.pos.y, k),
            lerp(a.pos.z, b.pos.z, k),
          );
          return {
            pos,
            radius: lerp(a.radius, b.radius, k),
            dir: norm(vec(
              lerp(a.dir.x, b.dir.x, k),
              lerp(a.dir.y, b.dir.y, k),
              lerp(a.dir.z, b.dir.z, k),
            )),
            sunExposure: lerp(a.sunExposure, b.sunExposure, k),
          };
        }
      }
      const last = nodes[nodes.length - 1];
      return {
        pos: vec(last.pos.x, last.pos.y, last.pos.z),
        radius: last.radius,
        dir: vec(last.dir.x, last.dir.y, last.dir.z),
        sunExposure: last.sunExposure,
      };
    }

    function basisFor(tangent) {
      let side = cross(tangent, UP);
      if (V.len(side) < 1e-4) side = cross(tangent, vec(1, 0, 0));
      side = norm(side);
      const upPerp = norm(cross(side, tangent));
      return { side, upPerp };
    }

    // ---------------------------------------------------------------- 挂叶规划
    function attachmentFrom(axis, t, opts) {
      const s = sampleAxis(axis, t);
      const tangent = s.dir;
      const { side, upPerp } = basisFor(tangent);
      const theta = opts.phase + opts.serial * (Math.PI * 2 * 2 / 5) + opts.angleJitter;
      // 阔叶水平叶扇：theta 压向枝条左右水平两侧，只保留小幅上下错落，不再 360° 绕枝裹成叶管。
      const verticalMix = opts.rosette ? Math.sin(theta) : Math.sin(theta) * 0.38;
      const radialRaw = add(mul(side, Math.cos(theta)), mul(upPerp, verticalMix));
      const radial = norm(radialRaw);
      const offsetR = s.radius * 0.62 + 0.004;
      const base = add(s.pos, mul(radial, offsetR));
      // 「顺枝前伸」：叶卡从挂点朝枝梢方向 + 侧外展 + 轻微上扬。
      let dir = norm(add(add(mul(tangent, opts.forward), mul(radial, opts.spread)), mul(UP, opts.lift)));
      if (opts.rosette) {
        // 梢端簇生：绕枝梢按水平扁圆盘均匀放射，相邻叶团自然叠合。
        const az = opts.phase + opts.serial * (Math.PI * 2 / FOLIAGE.rosettePerTip);
        dir = norm(vec(Math.cos(az), opts.lift, Math.sin(az)));
      }
      // 叶面朝外兼朝上（约 33° 仰角），不再随世界坐标米数把法线压成近水平。
      const ox = base.x + radial.x * 0.8;
      const oz = base.z + radial.z * 0.8;
      const olen = Math.hypot(ox, oz) || 1;
      const outward = norm(vec(ox / olen, 0.65, oz / olen));
      let nrm = sub(outward, mul(dir, outward.x * dir.x + outward.y * dir.y + outward.z * dir.z));
      if (V.len(nrm) < 1e-4) nrm = radial;
      nrm = norm(nrm);
      const depth = SK.crownShellDepth ? SK.crownShellDepth(opts.ir, base) : 0;
      const sun = clamp(lerp(s.sunExposure, 1 - depth, 0.35), 0, 1);
      const rnd = opts.rng;
      // 受光外层略紧凑；阴面/内膛略大（严格 ±15%）。
      let scale = lerp(1.00, 1.15, 1 - sun) + (rnd() - 0.5) * 0.02;
      scale += (depth - 0.35) * 0.02;
      scale = clamp(scale, CARD.minScale, CARD.maxScale);
      const size = CARD.baseHeight * scale;
      // 受光渐变：外层高受光接近暖黄绿，越往内膛越压向深绿（压暗斜率柔化，暗部保持中深绿）。
      const col = mixColor(LEAF_INNER, LEAF_OUTER, clamp(0.16 + sun * 0.90 - depth * 0.46, 0, 1));
      const jitter = 0.94 + rnd() * 0.12;
      const color = shadeLeaf(col, jitter);
      const folded = rnd() < CARD.foldedShare;
      return {
        axisId: axis.id,
        axisOrder: axis.order,
        t,
        axisPoint: vec(s.pos.x, s.pos.y, s.pos.z),
        axisRadius: s.radius,
        pos: base,
        dir,
        normal: nrm,
        sunExposure: sun,
        shellDepth: depth,
        scale,
        size,
        folded,
        color,
      };
    }

    function planFoliage(ir, cfg, opts) {
      const o = opts || {};
      const H = ir.height;
      const allowSub = (cfg && cfg.foliage && cfg.foliage.allowSubterminalFoliage !== false)
        && FOLIAGE.subterminalEnabled;
      const leafSeed = ((ir.seed >>> 0) ^ 0x9e3779b9 ^ Math.imul(ir.variant + 1, 0x85ebca6b)) >>> 0;
      const rng = makeRng(leafSeed || 1);
      const o4Axes = ir.axes.filter((a) => a.order === 4);
      const o3Axes = ir.axes.filter((a) => a.order === 3);
      const o4Len = o4Axes.reduce((sum, a) => sum + a.length * (FOLIAGE.o4tMax - FOLIAGE.o4tMin), 0);
      const o3Len = allowSub
        ? o3Axes.reduce((sum, a) => sum + a.length * (FOLIAGE.o3tMax - FOLIAGE.o3tMin), 0)
        : 0;
      const preCount = FOLIAGE.preCount + Math.floor(rng() * 500);
      const o3Pre = allowSub ? Math.round(preCount * FOLIAGE.o3Share) : 0;
      const o4Pre = preCount - o3Pre;
      const rosettePre = Math.min(o4Pre * 0.35, o4Axes.length * FOLIAGE.rosettePerTip);
      const o4LinearPre = Math.max(o4Axes.length, o4Pre - rosettePre);
      const dO4 = o4Len > 1e-6 ? o4LinearPre / o4Len : 0;
      const dO3 = o3Len > 1e-6 ? o3Pre / o3Len : 0;

      const all = [];
      let serial = 0;

      // 第一批：Order 4 末梢短梢（t 0.30–0.98）+ 梢端 8 叶扁圆盘簇生：叶垫宽展叠合，消“绿香肠”
      for (const axis of o4Axes) {
        const phase = rng() * Math.PI * 2;
        const span = axis.length * (FOLIAGE.o4tMax - FOLIAGE.o4tMin);
        const n = Math.max(1, Math.round(span * dO4));
        for (let j = 0; j < n; j++) {
          const f = (j + 0.5) / n;
          const t = lerp(FOLIAGE.o4tMin, FOLIAGE.o4tMax, f);
          all.push(attachmentFrom(axis, t, {
            ir, rng, serial: serial++, phase,
            angleJitter: (rng() - 0.5) * 0.36,
            forward: 0.18, spread: 0.94, lift: 0.14,
          }));
        }
        const rosettePhase = rng() * Math.PI * 2;
        for (let k = 0; k < FOLIAGE.rosettePerTip; k++) {
          all.push(attachmentFrom(axis, lerp(0.97, 1.0, rng()), {
            ir, rng, serial: serial++, phase: rosettePhase,
            angleJitter: 0, forward: 0.18, spread: 0.94, lift: 0.16, rosette: true,
          }));
        }
      }

      // 第二批：Order 3 外半段短枝叶簇（按物种开关）
      if (allowSub) {
        for (const axis of o3Axes) {
          const phase = rng() * Math.PI * 2;
          const span = axis.length * (FOLIAGE.o3tMax - FOLIAGE.o3tMin);
          const n = Math.max(0, Math.round(span * dO3));
          for (let j = 0; j < n; j++) {
            const f = (j + 0.5) / Math.max(1, n);
            const t = lerp(FOLIAGE.o3tMin, FOLIAGE.o3tMax, f);
            all.push(attachmentFrom(axis, t, {
              ir, rng, serial: serial++, phase,
              angleJitter: (rng() - 0.5) * 0.30,
              forward: 0.32, spread: 0.84, lift: 0.14,
            }));
          }
        }
      }

      // 冠壳偏好：外 100%，深处线性稀疏至 innerKeep。
      for (const a of all) {
        const keepProb = 1 - (1 - FOLIAGE.innerKeep) * clamp(a.shellDepth, 0, 1);
        a.keep = rng() < keepProb;
      }
      let kept = all.filter((a) => a.keep);
      if (kept.length < FOLIAGE.minCards) {
        const rejected = all.filter((a) => !a.keep)
          .sort((a, b) => a.shellDepth - b.shellDepth);
        for (const a of rejected) {
          if (kept.length >= FOLIAGE.minCards) break;
          a.keep = true;
          kept.push(a);
        }
      } else if (kept.length > FOLIAGE.maxCards) {
        // 按确定性随机权重均匀抽稀超额叶卡，而非一刀切删光最深内膛叶（避免把冠心剃秃）
        const excess = kept.length - FOLIAGE.maxCards;
        const drop = new Set(
          kept.map((a) => ({ a, key: a.shellDepth * 0.28 + rng() }))
            .sort((x, y) => y.key - x.key)
            .slice(0, excess)
            .map((x) => x.a)
        );
        for (const a of drop) a.keep = false;
        kept = kept.filter((a) => a.keep);
      }
      // 按原有生成顺序输出（确定性）
      const attachments = all.filter((a) => a.keep);
      for (const a of attachments) {
        delete a.keep;
        a.size = CARD.baseHeight * a.scale;
        a.triCount = a.folded ? 4 : 2;
      }
      return {
        baseCardSize: CARD.baseHeight,
        baseCardWidth: CARD.baseWidth,
        minScale: CARD.minScale,
        maxScale: CARD.maxScale,
        attachments,
        stats: {
          cards: attachments.length,
          ordered4: attachments.filter((a) => a.axisOrder === 4).length,
          ordered3: attachments.filter((a) => a.axisOrder === 3).length,
          meanScale: attachments.reduce((s, a) => s + a.scale, 0) / Math.max(1, attachments.length),
        },
      };
    }

    // ---------------------------------------------------------------- 叶卡几何
    function addSprigCard(b, att) {
      const h = att.size;
      const w = h * (CARD.baseWidth / CARD.baseHeight);
      const up = norm(att.dir);
      const nOut = norm(att.normal);
      const right = norm(cross(up, nOut));
      const base = att.pos;
      const cBot = shadeLeaf(att.color, 0.95);
      const cTop = shadeLeaf(att.color, 1.08);
      if (att.folded) {
        const fold = h * 0.075;
        const bl = sub(base, mul(right, w * 0.5));
        const bc = add(base, mul(nOut, fold));
        const br = add(base, mul(right, w * 0.5));
        const top = add(base, mul(up, h));
        const tl = sub(top, mul(right, w * 0.5));
        const tc = add(top, mul(nOut, fold));
        const tr = add(top, mul(right, w * 0.5));
        const nL = norm(sub(nOut, mul(right, 0.42)));
        const nR = norm(add(nOut, mul(right, 0.42)));
        b.tri(bl, bc, tc, nL, nL, nL, cBot, cBot, cTop, [0, 0, 0.5, 0, 0.5, 1]);
        b.tri(bl, tc, tl, nL, nL, nL, cBot, cTop, cTop, [0, 0, 0.5, 1, 0, 1]);
        b.tri(bc, br, tr, nR, nR, nR, cBot, cBot, cTop, [0.5, 0, 1, 0, 1, 1]);
        b.tri(bc, tr, tc, nR, nR, nR, cBot, cTop, cTop, [0.5, 0, 1, 1, 0.5, 1]);
        return 4;
      }
      const bl = sub(base, mul(right, w * 0.5));
      const br = add(base, mul(right, w * 0.5));
      const top = add(base, mul(up, h));
      const tl = sub(top, mul(right, w * 0.5));
      const tr = add(top, mul(right, w * 0.5));
      b.tri(bl, br, tr, nOut, nOut, nOut, cBot, cBot, cTop, [0, 0, 1, 0, 1, 1]);
      b.tri(bl, tr, tl, nOut, nOut, nOut, cBot, cTop, cTop, [0, 0, 1, 1, 0, 1]);
      return 2;
    }

    function leafGeometry(attachments) {
      const b = new Builder();
      for (const att of attachments) addSprigCard(b, att);
      return b.geometry();
    }

    // ---------------------------------------------------------------- L0 树皮
    const L0_SIDES = { 0: 12, 1: 7, 2: 6, 3: 4, 4: 3 };

    function addAxisTube(b, axis, sides, segs) {
      let nodes = axis.nodes;
      let pts = nodes.map((n) => n.pos);
      let radii = nodes.map((n) => n.radius);
      if (segs && segs < nodes.length - 1) {
        const outP = [];
        const outR = [];
        for (let i = 0; i <= segs; i++) {
          const s = i / segs;
          const sm = sampleAxis(axis, s);
          outP.push(sm.pos);
          outR.push(sm.radius);
        }
        pts = outP;
        radii = outR;
      } else if (axis.order === 0 && pts.length >= 2) {
        // 主干分叉顶收圆封口，消除“平切树桩/花盆口”硬边
        const last = pts.length - 1;
        const pTop = pts[last];
        const rTop = radii[last];
        const endDir = norm(sub(pTop, pts[last - 1]));
        radii[last] = rTop * 0.94;
        pts.push(
          add(pTop, mul(endDir, rTop * 0.18)),
          add(pTop, mul(endDir, rTop * 0.36)),
          add(pTop, mul(endDir, rTop * 0.50)),
        );
        radii.push(rTop * 0.82, rTop * 0.52, rTop * 0.12);
      } else if (axis.order === 1 && pts.length >= 2) {
        // 一级主枝根部枝领外扩并嵌入主干心，让分叉平滑过渡
        const p0 = pts[0];
        const p1 = pts[1];
        const r0 = radii[0];
        const d0 = norm(sub(p1, p0));
        const collarR = Math.min((axis.pipeParentR || r0 * 1.5) * 0.90, r0 * 1.48);
        const midP = vec(lerp(p0.x, p1.x, 0.35), lerp(p0.y, p1.y, 0.35), lerp(p0.z, p1.z, 0.35));
        const midR = lerp(r0 * 1.18, radii[1], 0.35);
        pts = [sub(p0, mul(d0, r0 * 0.65)), p0, midP, ...pts.slice(1)];
        radii = [collarR, r0 * 1.32, midR, ...radii.slice(1)];
      }
      addTube(b, pts, radii, sides, (t) => shade(BARK_BASE, 0.70 + 0.28 * t));
    }

    function barkGeometry(ir, opts) {
      const o = opts || {};
      const b = new Builder();
      const filter = o.filter || null;
      const sides = o.sides || L0_SIDES;
      const simple = !!o.simple;
      for (const axis of ir.axes) {
        if (filter && !filter.has(axis.id)) continue;
        const s = sides[axis.order] || 4;
        if (simple) {
          // L1/L2 简化：主干/主枝/二级枝保留关键节点
          const segs = axis.order === 0 ? 8 : axis.order === 1 ? 4 : axis.order === 2 ? 3 : 2;
          addAxisTube(b, axis, s, segs);
        } else {
          addAxisTube(b, axis, s, 0);
        }
      }
      return b;
    }

    function subtreeIds(ir, rootId) {
      const ids = new Set([rootId]);
      let grew = true;
      while (grew) {
        grew = false;
        for (const a of ir.axes) {
          if (a.parentId && ids.has(a.parentId) && !ids.has(a.id)) {
            ids.add(a.id);
            grew = true;
          }
        }
      }
      return ids;
    }

    function buildBranchPart(ir, plan, root) {
      const ids = subtreeIds(ir, root.id);
      const b = barkGeometry(ir, { filter: ids });
      // 父枝挂点附近的一小段真实父枝，避免子树根部悬空
      if (root.parentId) {
        const parent = ir.axes.find((a) => a.id === root.parentId);
        if (parent) {
          const idx = parent.nodes.reduce((best, n, i) =>
            Math.abs(n.t - root.originNodeT) < Math.abs(parent.nodes[best].t - root.originNodeT) ? i : best, 0);
          const from = Math.max(0, idx - 1);
          const to = Math.min(parent.nodes.length - 1, idx + 1);
          const pts = parent.nodes.slice(from, to + 1).map((n) => n.pos);
          const radii = parent.nodes.slice(from, to + 1).map((n) => n.radius);
          if (pts.length >= 2) {
            addTube(b, pts, radii, L0_SIDES[parent.order] || 4, (t) => shade(BARK_BASE, 0.68 + 0.24 * t));
          }
        }
      }
      const partAtts = plan.attachments.filter((a) => ids.has(a.axisId));
      const lb = new Builder();
      for (const a of partAtts) addSprigCard(lb, a);
      return {
        axisId: root.id,
        axisOrder: root.order,
        axis: root.dir,
        focus: vec(root.origin.x, root.origin.y, root.origin.z),
        ids: [...ids],
        bark: b.geometry(),
        leaf: lb.geometry(),
        stats: { axes: ids.size, leafCards: partAtts.length },
      };
    }

    // ---------------------------------------------------------------- L1 / L2 同源代理
    function buildL1(ir, cfg) {
      const H = ir.height;
      const rng = makeRng(((ir.seed >>> 0) ^ 0x51ed270b ^ (ir.variant * 7919)) >>> 0);
      // 只网格化 Order 0/1/2 简模主干主枝
      const b = new Builder();
      for (const axis of ir.axes) {
        if (axis.order > 2) continue;
        const sides = axis.order === 0 ? 6 : axis.order === 1 ? 5 : 4;
        const segs = axis.order === 0 ? 8 : axis.order === 1 ? 4 : 3;
        addAxisTube(b, axis, sides, segs);
      }
      const barkTris = b.pos.length / 9;
      const leafCapTris = 3000 - 40 - barkTris;
      const maxCards = Math.max(1, Math.floor(leafCapTris / 2));

      // Order 2/3 外围节点：大号枝团卡（每卡 2 tris），按叶面预算动态选取
      const candidates = [];
      for (const axis of ir.axes) {
        if (axis.order !== 2 && axis.order !== 3) continue;
        const nodes = axis.nodes;
        const orderPick = axis.order === 3 ? [2, 4, 6] : [2, 5, 7];
        for (const idx of orderPick) {
          const n = nodes[Math.min(nodes.length - 1, idx)];
          if (!n) continue;
          candidates.push({ axis, node: n, sun: n.sunExposure });
        }
      }
      candidates.sort((a, b2) => b2.sun - a.sun || b2.node.pos.y - a.node.pos.y);
      const chosen = candidates.slice(0, maxCards);
      const lb = new Builder();
      const cardH = Math.max(0.85, H * 0.068);
      const cardW = cardH * (CARD.baseWidth / CARD.baseHeight);
      for (const c of chosen) {
        const p = c.node.pos;
        const out = norm(vec(p.x, 0.25 * H, p.z));
        const yaw = rng() * Math.PI * 2;
        const tilt = (rng() - 0.5) * 0.8;
        const up = norm(vec(Math.cos(yaw) * 0.55, 1, Math.sin(yaw) * 0.55));
        const right = norm(cross(up, out));
        const nrm = norm(cross(right, add(up, mul(out, tilt))));
        const base = add(p, mul(out, -cardH * 0.08));
        const top = add(base, mul(up, cardH));
        const bl = sub(base, mul(right, cardW * 0.5));
        const br = add(base, mul(right, cardW * 0.5));
        const tl = sub(top, mul(right, cardW * 0.5));
        const tr = add(top, mul(right, cardW * 0.5));
        const col = mixColor(LEAF_INNER, LEAF_OUTER, clamp(c.sun * 0.9, 0, 1));
        const c0 = shadeLeaf(col, 0.88 + rng() * 0.08);
        const c1 = shadeLeaf(col, 1.02 + rng() * 0.10);
        lb.tri(bl, br, tr, nrm, nrm, nrm, c0, c0, c1, [0, 0, 1, 0, 1, 1]);
        lb.tri(bl, tr, tl, nrm, nrm, nrm, c0, c1, c1, [0, 0, 1, 1, 0, 1]);
      }
      return {
        bark: b.geometry(),
        leaf: lb.geometry(),
        leafMaterial: 'oaksprig',
        stats: { leafCards: chosen.length },
        tris: (b.pos.length + lb.pos.length) / 9,
      };
    }

    function buildL2(ir) {
      const H = ir.height;
      // 简模主干 + 一级枝
      const b = new Builder();
      for (const axis of ir.axes) {
        if (axis.order === 0) addAxisTube(b, axis, 4, 2);
        else if (axis.order === 1) addAxisTube(b, axis, 3, 1);
      }
      // 交叉冠面代理：3 片竖切 + 1 片横切，共用 oaksprig 贴图
      const lb = new Builder();
      const cx = 0, cy = H * 0.64, cz = 0;
      const cardH = H * 0.70;
      const cardW = H * 0.80;
      const col = mixColor(LEAF_INNER, LEAF_OUTER, 0.55);
      for (let i = 0; i < 3; i++) {
        const yaw = (i / 3) * Math.PI;
        const dx = Math.cos(yaw) * cardW * 0.5;
        const dz = Math.sin(yaw) * cardW * 0.5;
        const nrm = vec(-Math.sin(yaw), 0, Math.cos(yaw));
        const bl = vec(cx - dx, cy - cardH * 0.5, cz - dz);
        const br = vec(cx + dx, cy - cardH * 0.5, cz + dz);
        const tr = vec(cx + dx, cy + cardH * 0.5, cz + dz);
        const tl = vec(cx - dx, cy + cardH * 0.5, cz - dz);
        const c0 = shadeLeaf(col, 0.86), c1 = shadeLeaf(col, 1.04);
        lb.tri(bl, br, tr, nrm, nrm, nrm, c0, c0, c1, [0, 0, 1, 0, 1, 1]);
        lb.tri(bl, tr, tl, nrm, nrm, nrm, c0, c1, c1, [0, 0, 1, 1, 0, 1]);
      }
      // 顶部压扁的一层冠面
      const nTop = vec(0, 1, 0);
      const y = cy + cardH * 0.12;
      const a = vec(-cardW * 0.42, y, -cardW * 0.25);
      const b2 = vec(cardW * 0.42, y, -cardW * 0.25);
      const c2 = vec(cardW * 0.42, y, cardW * 0.25);
      const d = vec(-cardW * 0.42, y, cardW * 0.25);
      const c0 = shadeLeaf(col, 0.92), c1 = shadeLeaf(col, 1.06);
      lb.tri(a, b2, c2, nTop, nTop, nTop, c0, c0, c1, [0, 0, 1, 0, 1, 1]);
      lb.tri(a, c2, d, nTop, nTop, nTop, c0, c1, c1, [0, 0, 1, 1, 0, 1]);
      // 树皮和叶都保留顶点色/法线/UV 约定
      return {
        bark: b.geometry(),
        leaf: lb.geometry(),
        leafMaterial: 'oaksprig',
        stats: { leafCards: 4 },
        tris: (b.pos.length + lb.pos.length) / 9,
      };
    }

    // ---------------------------------------------------------------- 构建主入口
    function build(cfg, rnd, H, variant, lod, opts) {
      const o = opts || {};
      const LOD = Math.max(0, Math.min(2, lod | 0));
      const v = Number.isFinite(variant) ? variant : 0;
      const seed = o.seed == null ? 7 : o.seed;
      const primaryCountRange = (cfg && cfg.topology && cfg.topology.primaryCountRange) || undefined;
      const ir = SK.buildOakSkeleton({ height: H, variant: v, seed, primaryCountRange });
      SK.validateTreeIR(ir);

      if (LOD === 1) {
        const out = buildL1(ir, cfg);
        return {
          bark: out.bark,
          leaf: out.leaf,
          leafMaterial: out.leafMaterial,
          height: H,
          crownRadius: maxRadial(out.bark, out.leaf),
          tris: out.tris,
          stats: { axes: ir.axes.length, leafCards: out.stats.leafCards },
          treeIR: ir,
          lod: LOD,
        };
      }
      if (LOD === 2) {
        const out = buildL2(ir);
        return {
          bark: out.bark,
          leaf: out.leaf,
          leafMaterial: out.leafMaterial,
          height: H,
          crownRadius: maxRadial(out.bark, out.leaf),
          tris: out.tris,
          stats: { axes: ir.axes.length, leafCards: out.stats.leafCards },
          treeIR: ir,
          lod: LOD,
        };
      }

      // L0：真实 TreeIR 树皮
      const b0 = barkGeometry(ir, {});
      const bark = b0.geometry();
      const wantLeaf = o.oakLeaf !== false;
      let plan = null;
      let leaf = null;
      let leafStats = { cards: 0, ordered4: 0, ordered3: 0 };
      if (wantLeaf) {
        plan = planFoliage(ir, cfg, o);
        leaf = leafGeometry(plan.attachments);
        leafStats = plan.stats;
      } else {
        leaf = new Builder().geometry();
      }

      let branchPart = null;
      if (o.branchPart && wantLeaf) {
        const o2Axes = ir.axes.filter((a) => a.order === 2);
        // 选挂叶最丰富的真实 Order 2 子树，避免主干半径变化顺带把分枝特写换成稀疏枝。
        const cardsByAxis = new Map();
        for (const att of plan.attachments) cardsByAxis.set(att.axisId, (cardsByAxis.get(att.axisId) || 0) + 1);
        const ranked = o2Axes.map((a) => {
          const ids = subtreeIds(ir, a.id);
          let cards = 0;
          for (const id of ids) cards += cardsByAxis.get(id) || 0;
          return { a, cards, axes: ids.size };
        }).sort((x, y) => y.cards - x.cards || y.axes - x.axes || x.a.id.localeCompare(y.a.id));
        const root = ranked[0]?.a;
        if (root) branchPart = buildBranchPart(ir, plan, root);
      }

      const barkTris = bark.getAttribute('position').count / 3;
      const leafTris = leaf.getAttribute('position').count / 3;
      return {
        bark,
        leaf,
        leafMaterial: 'oaksprig',
        height: H,
        crownRadius: maxRadial(bark, leaf),
        tris: barkTris + leafTris,
        stats: {
          axes: ir.axes.length,
          primaryAxes: ir.axes.filter((a) => a.order === 1).length,
          barkTris,
          leafTris,
          leafCards: leafStats.cards,
          ordered4Cards: leafStats.ordered4,
          ordered3Cards: leafStats.ordered3,
        },
        foliagePlan: plan,
        treeIR: ir,
        branchPart,
        lod: LOD,
      };
    }

    function maxRadial(...geoms) {
      let r = 0;
      for (const g of geoms) {
        if (!g) continue;
        const a = g.getAttribute('position')?.array;
        if (!a) continue;
        for (let i = 0; i < a.length; i += 3) {
          const d = Math.hypot(a[i], a[i + 2]);
          if (d > r) r = d;
        }
      }
      return r;
    }

    return { build, planFoliage, CARD, FOLIAGE };
  }

  global.DioramaCrown = { create, CARD: CARD, FOLIAGE: FOLIAGE };
})(typeof window !== 'undefined' ? window : globalThis);
