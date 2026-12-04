/**
 * **合轴球冠引擎**（阔叶族基底）。
 *
 * 规格：`doc/tree-topology-coverage.md` §8.0。契约：`doc/tree-scene-contract.md` §4.1 / §9。
 *
 * 六条硬教训（都是实拍 + 剪影剖面逼出来的）：
 *   1. 叶簇必须交叉叶卡；球面 UV 会把 alpha 镂空透成白点。
 *   2. 分叉点 0.45H = 电线杆；0.32–0.40H 才有主枝骨架。
 *   3. 单个大椭球必然平顶直壁。
 *   4. 少数大球 = 绿沙袋；要小而多、水平压扁、上移贴合枝条。
 *   5. 叶团必须挂在真实枝梢上，按数学圆环摆会和枝条脱节。
 *   6. 二级枝要**沿主枝连续生出**；分成上下两档会在 0.6H 留出"汉堡横沟"。
 *
 * 尺寸推导：实测叶冠比 = 2 × max(叶顶点水平半径) / H，
 * 末端三步归一钉死：顶点 → H、水平 → ratio、冠底 → base × H。
 */
(function (global) {
  'use strict';

  function create(THREE) {
    if (!global.DioramaTreePrimitives) throw new Error('tree-crown: load tree-primitives.js first');
    const P = global.DioramaTreePrimitives.create(THREE);
    const { Builder, addTube, addStarCard, addBlob, V } = P;

    const shade = (base, k) => ({ r: base.r * k, g: base.g * k, b: base.b * k });

    /**
     * 冠内色相分层（2026-11-20，依据 `doc/asset-species.md` §3 的 8 树种实测）。
     *
     * 参考照片的阔叶冠内色相跨度是 32–40°（夏栎 33°、垂柳 35°、香樟 37°），
     * 而我们原来只有一个色相（99°）在亮度上做斜坡，实测只有 18° —— 冠读成一块塑料。
     *
     * 分层：内层**冷绿** H≈105（背光、偏蓝）→ 外层**暖黄绿** H≈86（受光、偏黄），
     * 每张卡再按 `±HUE_TWIG` 抖动（枝梢向阳的叶更黄）。
     * 只用顶点色，不依赖光照 —— 2026-11-15 的约束是"先别做光照相关的东西"。
     */
    const HUE_IN = 108, HUE_OUT = 84, HUE_TWIG = 7;
    const hsl2rgb = (h, s, l) => {
      const hh = ((h % 360) + 360) % 360 / 60;
      const c = (1 - Math.abs(2 * l - 1)) * s;
      const x = c * (1 - Math.abs((hh % 2) - 1));
      const m = l - c / 2;
      let r = 0, g = 0, b = 0;
      if (hh < 1) { r = c; g = x; }
      else if (hh < 2) { r = x; g = c; }
      else if (hh < 3) { g = c; b = x; }
      else if (hh < 4) { g = x; b = c; }
      else if (hh < 5) { r = x; b = c; }
      else { r = c; b = x; }
      return { r: r + m, g: g + m, b: b + m };
    };
    // 位置哈希：只为颜色服务，**不消耗 rnd()** —— 保证几何与改动前逐顶点一致
    const hueHash = (x, z) => {
      const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
      return (v - Math.floor(v)) * 2 - 1;
    };
    /**
     * 色相只按"径向距离"分层是不够的：叶卡全挂在枝梢上，径向距离本来就挤在 0.7–1.0，
     * 实测顶点色相只铺开 18°（82–100°）。所以混入**高度**项 —— 冠底/内侧偏冷、冠顶/外侧偏暖，
     * 再叠每卡抖动。三个量加起来在整个可见冠面上都有分布。
     */
    const HUE_JIT = 12;         // 每卡随机：打破"每张卡一个颜色的平涂块"
    const HUE_COH = 16;         // 空间相干项：约 2.5 m 一档的冷暖起伏（读成受光/背光片，不是噪点）
    const leafColorFor = (radial, vy01, jit, coh, bright) => {
      const k = Math.min(1, Math.max(0, radial));
      const v = Math.min(1, Math.max(0, vy01));
      const t = 0.25 * k + 0.75 * v;
      const hIn = bright ? HUE_IN - 8 : HUE_IN;
      const hOut = bright ? HUE_OUT - 6 : HUE_OUT;
      const h = hIn + (hOut - hIn) * t + (jit || 0) + HUE_COH * (coh || 0);
      const sat = bright ? 0.56 : 0.62;
      const lMin = bright ? 0.22 : 0.075;
      const lSpan = bright ? 0.22 : 0.195;
      return hsl2rgb(h, sat, lMin + lSpan * k);
    };
    const hueCoherence = (x, z) => Math.sin(x * 2.5) * Math.cos(z * 2.5 + 1.1);
    /** 卡内渐变：下沿冷 6°、上沿暖 6°（光自上方；整卡一色会读成平涂块） */
    const HUE_CARD_GRAD = 6;
    const cardColors = (radial, vy01, jit, coh, bright) => {
      const cold = leafColorFor(radial, vy01, jit - HUE_CARD_GRAD, coh, bright);
      const warm = leafColorFor(radial, vy01, jit + HUE_CARD_GRAD, coh, bright);
      return [cold, cold, warm, warm];          // a, b2 = 下沿；c2, d = 上沿
    };

    const PROFILES = [
      // 橡树（tree-02A）：枝下高更低、枝条屈曲、干更粗；冠比锁角色带上沿
      {
        id: 'oak', ratio: 1.04, base: 0.30, fork: 0.29,
        tiers: [0.20, 0.46, 0.68], topY: 0.90,
        clusterR: 0.150, cards: 18, crook: 1.0, trunk: 1.25, oak: true,
      },
      // 香樟（tree-02B）：枝下高更低（参考实测 ~0.34）、分叉对称、叶更密
      {
        id: 'camphor', ratio: 0.74, base: 0.30, fork: 0.32,
        tiers: [0.20, 0.46, 0.70], topY: 0.90,
        clusterR: 0.165, cards: 64, crook: 0.15, trunk: 0.95, street: true,
      },
      // 桦树：细直贯顶白干、高分枝陡上举主枝、下垂细梢飘叶疏冠
      {
        id: 'birch', ratio: 0.50, base: 0.35, fork: 0.38,
        tiers: [0.22, 0.48, 0.74], topY: 0.96,
        clusterR: 0.095, cards: 14, crook: 0.25, trunk: 0.46, birch: true,
      },
      // hero spike（半天验证）：0.40 m 单面小卡、只铺外壳、约 13.8k 张 / 27.6k tri。
      // 目的：验证"卡片的表达力上限"，不是要直接进场景。
      {
        id: 'camphor_hero', ratio: 1.14, base: 0.34, fork: 0.32,
        tiers: [0.20, 0.46, 0.70], topY: 0.90,
        clusterR: 0.150, cards: 120, cardM: 0.40, shellCards: 14000, hero: true, crook: 0.4, trunk: 0.95,
      },
    ];

    function profileOf(cfg, variant) {
      const id = cfg && cfg.topology && cfg.topology.profile;
      const byId = PROFILES.findIndex((p) => p.id === id);
      if (byId >= 0) return PROFILES[byId];
      return PROFILES[((variant | 0) % PROFILES.length + PROFILES.length) % PROFILES.length];
    }

    /** L2 代理：树干方管 + 3 片交叉冠卡（≈20 tri），远景用。 */
    function buildProxy(Pf, H) {
      const barkB = new Builder();
      const leafB = new Builder();
      const barkBase = Pf.birch ? { r: 0.94, g: 0.92, b: 0.88 } : { r: 0.40, g: 0.31, b: 0.24 };
      const leafBase = { r: 0.227, g: 0.388, b: 0.141 };
      addTube(barkB, [{ x: 0, y: 0, z: 0 }, { x: 0, y: H * (Pf.base + 0.06), z: 0 }],
        [0.07 * H, 0.045 * H], 4, () => shade(barkBase, 0.9));
      const R = 0.5 * Pf.ratio * H;
      const CY = (1 + Pf.base) * 0.5 * H;
      const RV = (1 - Pf.base) * 0.5 * H;
      const col = shade(leafBase, 0.62);
      const nrm = { x: 0, y: 0, z: 1 };
      for (let i = 0; i < 3; i++) {
        const yaw = (i / 3) * Math.PI;
        const ux = Math.cos(yaw);
        const uz = -Math.sin(yaw);
        const hw = R * 0.92;
        const hh = RV * 1.02;
        const a = { x: -ux * hw, y: CY - hh, z: -uz * hw };
        const b = { x: ux * hw, y: CY - hh, z: uz * hw };
        const c = { x: ux * hw, y: CY + hh, z: uz * hw };
        const d = { x: -ux * hw, y: CY + hh, z: -uz * hw };
        leafB.quad(a, b, c, d, nrm, nrm, nrm, nrm, col, col, col, col, [0, 0, 1, 0, 1, 1, 0, 1]);
      }
      return {
        leafInnerFrac: 0,
        bark: barkB.geometry(),
        leaf: leafB.geometry(),
        height: H,
        crownRadius: R,
        tris: (barkB.pos.length + leafB.pos.length) / 9,
      };
    }

    /**
     * 老树种的 LOD 代理（L1/L2）。
     * 它们的 L0 builder 内部耦合很深（轮生层、叶卡数、藤蔓…），直接参数化风险大；
     * 这里按"物种比例"给一个椭球叠层/交叉卡代理，**不改动原 builder**。
     * 只用于 25 m 以外；L0 的剪影仍是唯一近景依据。
     */
    const LEGACY = {
      spruce:       { ratio: 0.34, base: 0.10, tiers: 4, squash: 1.5 },
      weeping:      { ratio: 0.95, base: 0.30, tiers: 2, squash: 1.0 },
      twisted_pine: { ratio: 1.25, base: 0.45, tiers: 2, squash: 0.5 },
      banyan:       { ratio: 1.50, base: 0.34, tiers: 2, squash: 0.5 },
      masson_pine:  { ratio: 0.30, base: 0.50, tiers: 2, squash: 1.6 },
      oil_pine:     { ratio: 0.55, base: 0.35, tiers: 2, squash: 1.2 },
      palm:         { ratio: 0.40, base: 0.18, tiers: 1, squash: 0.8 },
      areca_palm:   { ratio: 0.15, base: 0.18, tiers: 1, squash: 0.8 },
      bamboo:       { ratio: 0.40, base: 0.06, tiers: 1, squash: 1.6 },
    };

    function buildLegacyProxy(speciesId, H, lod) {
      const P = LEGACY[speciesId];
      if (!P) return null;
      const barkB = new Builder();
      const leafB = new Builder();
      const barkBase = { r: 0.40, g: 0.31, b: 0.24 };
      const leafBase = { r: 0.227, g: 0.388, b: 0.141 };
      const forkY = H * P.base;
      addTube(barkB, [{ x: 0, y: 0, z: 0 }, { x: 0, y: forkY, z: 0 }],
        [0.05 * H, 0.03 * H], 5, () => shade(barkBase, 0.9));

      const R = 0.5 * P.ratio * H;
      const col = shade(leafBase, 0.62);
      if (lod >= 2) {
        const CY = (1 + P.base) * 0.5 * H;
        const RV = (1 - P.base) * 0.5 * H;
        const nrm = { x: 0, y: 0, z: 1 };
        for (let i = 0; i < 3; i++) {
          const yaw = (i / 3) * Math.PI;
          const ux = Math.cos(yaw);
          const uz = -Math.sin(yaw);
          const hw = R * 0.92;
          const hh = RV * 1.02;
          leafB.quad(
            { x: -ux * hw, y: CY - hh, z: -uz * hw },
            { x: ux * hw, y: CY - hh, z: uz * hw },
            { x: ux * hw, y: CY + hh, z: uz * hw },
            { x: -ux * hw, y: CY + hh, z: -uz * hw },
            nrm, nrm, nrm, nrm, col, col, col, col, [0, 0, 1, 0, 1, 1, 0, 1]);
        }
      } else {
        for (let i = 0; i < P.tiers; i++) {
          const t = (i + 0.5) / P.tiers;
          const y = forkY + (H - forkY) * t;
          const rr = Math.max(0.04 * H, R * (1 - 0.32 * t));
          addBlob(leafB, 0, y, 0, rr, P.squash * 0.5, () => col, 8, 4, 0.15, i * 1.7);
        }
      }

      return {
        leafInnerFrac: 0,
        bark: barkB.geometry(),
        leaf: leafB.geometry(),
        height: H,
        crownRadius: R,
        tris: (barkB.pos.length + leafB.pos.length) / 9,
      };
    }

    // 单片叶卡：叶基固定在枝上，叶尖沿 dir 伸出；一个 quad = 一片叶。
    // 只用于橡树 L0 原型；L1/L2 仍用叶簇卡。
    function addSingleLeafCard(b, base, dir, size, color, rnd) {
      const D = V.norm(dir);
      let S = V.cross(D, { x: 0, y: 1, z: 0 });
      if (V.len(S) < 1e-4) S = V.cross(D, { x: 1, y: 0, z: 0 });
      S = V.norm(S);
      const w = size * (0.48 + 0.12 * rnd());
      const tip = V.add(base, V.mul(D, size));
      const a = V.add(base, V.mul(S, -w * 0.5));
      const b0 = V.add(base, V.mul(S, w * 0.5));
      const c0 = V.add(tip, V.mul(S, w * 0.5));
      const d0 = V.add(tip, V.mul(S, -w * 0.5));
      const n = V.norm(V.cross(S, D));
      b.quad(a, b0, c0, d0, n, n, n, n, color, color, color, color, [0, 0, 1, 0, 1, 1, 0, 1]);
    }

    function build(cfg, rnd, H, variant, lod, opts) {
      const LOD = lod | 0;
      const LEAF_PROTO = !!(opts && opts.leafProto);
      if (LOD >= 2) return buildProxy(profileOf(cfg, variant === undefined ? 0 : variant), H);
      const barkB = new Builder();
      const leafB = new Builder();
      const jit = (k) => 1 + (rnd() - 0.5) * 2 * k;
      const Pf = profileOf(cfg, variant === undefined ? 0 : variant);

      const barkBase = Pf.birch ? { r: 0.96, g: 0.95, b: 0.92 } : { r: 0.40, g: 0.31, b: 0.24 };
      const leafBase = { r: 0.227, g: 0.388, b: 0.141 };   // #3a6324

      const forkY = H * (Pf.fork + 0.02 * (rnd() - 0.5));
      const leanDir = rnd() * Math.PI * 2;
      const leanAmt = Pf.street ? H * 0.006 * (0.6 + 0.8 * rnd()) : H * 0.05 * (0.6 + 0.8 * rnd());
      const lx = Math.cos(leanDir) * leanAmt;
      const lz = Math.sin(leanDir) * leanAmt;
      const tk = Pf.trunk;
      const L1 = LOD === 1;
      const SIDES_TRUNK = L1 ? 4 : 8;
      const SIDES_LEADER = L1 ? 4 : 7;
      const SIDES_TIER = L1 ? 4 : 6;
      const TIERS = L1 ? Pf.tiers.slice(0, 2) : [0.22, 0.44, 0.66, 0.86];

      const Rmax = 0.5 * Pf.ratio * H;
      const EQ = 0.62 * H;

      const nodes = [];
      const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });

      if (Pf.birch) {
        // ---- 白桦骨架（02C 合轴垂枝白桦）：高分枝细直白干 + 陡上举主枝 + 细柔挂垂飘枝条带
        const rootBase = { r: 0.28, g: 0.25, b: 0.21 };
        const twigBase = { r: 0.52, g: 0.46, b: 0.40 };
        const swayDir = leanDir + (rnd() - 0.5) * 0.65;
        const swayAmp = H * (0.008 + 0.012 * rnd());
        const stemPt = (y) => {
          const u = Math.max(0, Math.min(1, y / (0.89 * H)));
          const sCurve = Math.sin(u * Math.PI * 1.1) * swayAmp * 0.42;
          return {
            x: lx * 0.75 * Math.pow(u, 1.35) + Math.cos(swayDir) * sCurve,
            y,
            z: lz * 0.75 * Math.pow(u, 1.35) + Math.sin(swayDir) * sCurve,
          };
        };
        const stemYs = [0, 0.028 * H, 0.068 * H, 0.14 * H, forkY, 0.57 * H, 0.74 * H, 0.89 * H];
        const stemPts = stemYs.map(stemPt);
        const stemRs = [
          0.034 * H, 0.024 * H, 0.019 * H, 0.0165 * H, 0.014 * H, 0.0102 * H, 0.0066 * H, 0.0034 * H,
        ];
        addTube(barkB, stemPts, stemRs, SIDES_TRUNK, (t) => {
          const kCollar = Math.min(1, t / 0.085);
          const col = {
            r: rootBase.r + (barkBase.r - rootBase.r) * kCollar,
            g: rootBase.g + (barkBase.g - rootBase.g) * kCollar,
            b: rootBase.b + (barkBase.b - rootBase.b) * kCollar,
          };
          return shade(col, 0.88 + 0.12 * t);
        });

        // 垂枝飘叶条带生成器：起点紧接枝条 top，先顺着 outDir 微拱外伸，再受重力柔顺垂落
        const sprayAnchors = [];
        const addBirchSpray = (top, len, wid, outDir, flareK, pitchDrop = 1.0) => {
          const yaw = rnd() * Math.PI * 2;
          const cy = Math.cos(yaw), sy = Math.sin(yaw);
          const planes = [{ x: cy, z: sy }, { x: -sy, z: cy }];
          const odLen = Math.hypot(outDir.x, outDir.z) || 1;
          const ox = outDir.x / odLen, oz = outDir.z / odLen;
          const slices = L1 ? 1 : 2;
          const flare = len * flareK;
          const swayPhase = rnd() * Math.PI * 2;
          const swayAmp = len * (0.04 + 0.06 * rnd());
          const lane = Math.floor(rnd() * 4);
          const u0 = lane * 0.25 + 0.014;
          const u1 = (lane + 1) * 0.25 - 0.014;
          const dropY = len * pitchDrop;
          const posAt = (t) => {
            const arch = Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.5);
            const sw = Math.sin(t * 2.4 + swayPhase) * swayAmp * t;
            return {
              x: top.x + ox * flare * arch - oz * sw,
              y: top.y + len * 0.06 * arch * (1 - t) - dropY * t,
              z: top.z + oz * flare * arch + ox * sw,
            };
          };
          const dist0 = Math.hypot(top.x, top.z) / Math.max(1e-6, Rmax);
          const vy01 = (top.y / H - Pf.base) / Math.max(1e-6, 1 - Pf.base);
          const jit = HUE_JIT * hueHash(top.x, top.z);
          const coh = hueCoherence(top.x, top.z);
          const baseCol = leafColorFor(dist0, vy01, jit, coh, true);
          for (const pl of planes) {
            const n = V.norm({ x: ox * 0.50 + pl.z * 0.30, y: 0.72, z: oz * 0.50 - pl.x * 0.30 });
            for (let i = 0; i < slices; i++) {
              const t0 = i / slices, t1 = (i + 1) / slices;
              const p0 = posAt(t0), p1 = posAt(t1);
              const w0 = wid * 0.5 * (1.0 - 0.14 * t0);
              const w1 = wid * 0.5 * (1.0 - 0.14 * t1);
              const a = { x: p0.x - pl.x * w0, y: p0.y, z: p0.z - pl.z * w0 };
              const bb = { x: p0.x + pl.x * w0, y: p0.y, z: p0.z + pl.z * w0 };
              const cc = { x: p1.x + pl.x * w1, y: p1.y, z: p1.z + pl.z * w1 };
              const d = { x: p1.x - pl.x * w1, y: p1.y, z: p1.z - pl.z * w1 };
              const cTop = shade(baseCol, 0.80 + 0.24 * t0);
              const cBot = shade(baseCol, 0.80 + 0.24 * t1);
              // toMipmapAlphaTexture flipY=true: v=1 为顶部枝端，v=0 为末梢尖端
              const v0 = 1 - t0, v1 = 1 - t1;
              leafB.quad(a, bb, cc, d, n, n, n, n, cTop, cTop, cBot, cBot, [u0, v0, u1, v0, u1, v1, u0, v1]);
            }
          }
        };

        // 冠顶细上冲领导枝
        const topBase = stemPts[stemPts.length - 1];
        for (let k = 0; k < 3; k++) {
          const ka = leanDir + (k / 3) * Math.PI * 2 + (rnd() - 0.5) * 0.5;
          const kr = Rmax * (0.14 + 0.10 * rnd());
          const tipTop = {
            x: topBase.x + Math.cos(ka) * kr,
            y: H * (0.95 + 0.03 * rnd()),
            z: topBase.z + Math.sin(ka) * kr,
          };
          addTube(barkB, [topBase, lerp(topBase, tipTop, 0.55), tipTop],
            [0.0034 * H, 0.0020 * H, 0.0008 * H], 4, (t) => shade(t < 0.5 ? barkBase : twigBase, 0.90));
          const dirOut = { x: Math.cos(ka), z: Math.sin(ka) };
          sprayAnchors.push({ p: lerp(topBase, tipTop, 0.60), dir: dirOut, lenK: 0.62, pitch: 0.78, count: L1 ? 2 : 4 });
          sprayAnchors.push({ p: tipTop, dir: dirOut, lenK: 0.68, pitch: 0.88, count: L1 ? 2 : 5 });
        }

        // 高分枝陡上举侧主枝：沿主干从 forkY 到 0.84H 螺旋分布，呈一束束放射形态
        const boughCount = L1 ? 6 : 11;
        const golden = 2.3999632;
        for (let i = 0; i < boughCount; i++) {
          const ts = i / Math.max(1, boughCount - 1);
          const yStart = forkY + H * (0.01 + 0.44 * ts);
          const p0 = stemPt(yStart);
          const ang = leanDir + i * golden + (rnd() - 0.5) * 0.28;
          const uMid = Math.min(0.95, (yStart + 0.14 * H) / H);
          const env = Math.sqrt(Math.max(0.18, 1 - Math.pow((uMid - 0.60) / 0.38, 2)));
          const reach = Rmax * env * (0.84 + 0.22 * rnd());
          // 陡上举角度（约 45°–58°），中后段舒展弧出
          const riseTotal = H * (0.14 + 0.14 * (1 - ts * 0.45) + 0.04 * rnd());
          const tipY = Math.min(H * 0.95, yStart + riseTotal);
          const p1 = {
            x: p0.x + Math.cos(ang) * reach * 0.28,
            y: yStart + (tipY - yStart) * 0.52,
            z: p0.z + Math.sin(ang) * reach * 0.28,
          };
          const p2 = {
            x: p0.x + Math.cos(ang) * reach * 0.68 + (rnd() - 0.5) * 0.025 * H,
            y: yStart + (tipY - yStart) * 0.88,
            z: p0.z + Math.sin(ang) * reach * 0.68 + (rnd() - 0.5) * 0.025 * H,
          };
          const p3 = {
            x: p0.x + Math.cos(ang) * reach,
            y: tipY,
            z: p0.z + Math.sin(ang) * reach,
          };
          const bScale = 1 - 0.46 * ts;
          addTube(barkB, [p0, p1, p2, p3],
            [0.0105 * bScale * H, 0.0072 * bScale * H, 0.0040 * bScale * H, 0.0014 * bScale * H],
            SIDES_LEADER, (t) => shade(t < 0.72 ? barkBase : twigBase, 0.92 - 0.14 * t));

          const bAt = (tf) => {
            const segs = [[p0, p1], [p1, p2], [p2, p3]];
            let total = 0;
            const lens = segs.map(([a, b]) => { const l = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z); total += l; return l; });
            let want = tf * total;
            for (let k = 0; k < segs.length; k++) {
              if (want <= lens[k]) return lerp(segs[k][0], segs[k][1], want / Math.max(1e-6, lens[k]));
              want -= lens[k];
            }
            return p3;
          };

          const bTiers = L1 ? [0.60] : [0.38, 0.66, 0.90];
          for (const tf of bTiers) {
            const from = bAt(tf);
            for (const sgn of [-1, 1]) {
              const a2 = ang + sgn * (0.46 + 0.34 * rnd());
              const len2 = reach * (0.34 + 0.18 * rnd());
              const arcMid = len2 * (0.12 + 0.08 * rnd());
              const tipDip = -len2 * (0.16 + 0.14 * rnd());
              const mid2 = {
                x: from.x + Math.cos(a2) * len2 * 0.52,
                y: Math.min(H * 0.96, from.y + arcMid),
                z: from.z + Math.sin(a2) * len2 * 0.52,
              };
              const tip2 = {
                x: from.x + Math.cos(a2) * len2,
                y: Math.min(H * 0.96, from.y + tipDip),
                z: from.z + Math.sin(a2) * len2,
              };
              addTube(barkB, [from, mid2, tip2],
                [0.0038 * H, 0.0022 * H, 0.0010 * H], 4,
                (t) => shade(t < 0.4 ? barkBase : twigBase, 0.88 + 0.10 * t));

              const dir2 = { x: Math.cos(a2), z: Math.sin(a2) };
              sprayAnchors.push({ p: mid2, dir: dir2, lenK: 0.78 - 0.18 * ts, pitch: 0.88, count: L1 ? 3 : 3 });
              sprayAnchors.push({ p: tip2, dir: dir2, lenK: 0.95 - 0.20 * ts, pitch: 0.96, count: L1 ? 4 : 4 });

              if (!L1) {
                for (let w = 0; w < 2; w++) {
                  const a3 = a2 + (w === 0 ? 1 : -1) * (0.38 + 0.36 * rnd());
                  const len3 = len2 * (0.40 + 0.22 * rnd());
                  const tip3 = {
                    x: tip2.x + Math.cos(a3) * len3,
                    y: Math.min(H * 0.97, tip2.y - len3 * (0.28 + 0.24 * rnd())),
                    z: tip2.z + Math.sin(a3) * len3,
                  };
                  addTube(barkB, [tip2, tip3], [0.0012 * H, 0.0007 * H], 4,
                    (t) => shade(twigBase, 0.84 + 0.14 * t));
                  const dir3 = { x: Math.cos(a3), z: Math.sin(a3) };
                  sprayAnchors.push({ p: lerp(tip2, tip3, 0.55), dir: dir3, lenK: 0.92 - 0.22 * ts, pitch: 0.96, count: 2 });
                  sprayAnchors.push({ p: tip3, dir: dir3, lenK: 1.05 - 0.24 * ts, pitch: 1.00, count: 3 });
                }
              }
            }
          }
          const dirMain = { x: Math.cos(ang), z: Math.sin(ang) };
          sprayAnchors.push({ p: bAt(0.76), dir: dirMain, lenK: 0.80 - 0.18 * ts, pitch: 0.84, count: L1 ? 2 : 3 });
          sprayAnchors.push({ p: p3, dir: dirMain, lenK: 0.90 - 0.20 * ts, pitch: 0.92, count: L1 ? 3 : 4 });
        }

        // 沿所有枝梢挂上柔垂白桦丝条（L0 ~1100 束 / ~8800 tri；L1 ~150 束 / ~600 tri）
        for (const anc of sprayAnchors) {
          for (let j = 0; j < anc.count; j++) {
            const angOff = (rnd() - 0.5) * 1.1;
            const ca = Math.cos(angOff), sa = Math.sin(angOff);
            const d = {
              x: anc.dir.x * ca - anc.dir.z * sa,
              z: anc.dir.x * sa + anc.dir.z * ca,
            };
            const attach = {
              x: anc.p.x + d.x * H * (0.006 * rnd()),
              y: anc.p.y - H * (0.003 * rnd()),
              z: anc.p.z + d.z * H * (0.006 * rnd()),
            };
            const baseLen = H * (0.088 + 0.052 * rnd()) * anc.lenK;
            const len = Math.min(baseLen, Math.max(H * 0.04, attach.y - H * 0.26));
            const wid = len * (L1 ? (0.42 + 0.12 * rnd()) : (0.28 + 0.08 * rnd()));
            const flareK = (anc.pitch < 0.90 ? 0.42 : 0.30) + 0.14 * rnd();
            addBirchSpray(attach, len, wid, d, flareK, anc.pitch);
          }
        }
      } else {
        // ---- 主干：基部喇叭状外扩（0–0.12H 缓收）
        addTube(barkB, [
          { x: 0, y: 0, z: 0 },
          { x: lx * 0.04, y: H * 0.03, z: lz * 0.04 },
          { x: lx * 0.16, y: H * 0.08, z: lz * 0.16 },
          { x: lx * 0.45, y: H * 0.18, z: lz * 0.45 },
          { x: lx, y: forkY, z: lz },
        ], [0.086 * tk * H, 0.074 * tk * H, 0.058 * tk * H, 0.043 * tk * H, 0.032 * tk * H], SIDES_TRUNK,
        (t) => shade(barkBase, 0.78 + 0.22 * t));

        // ---- 主枝 → 二级枝 → 三级枝：每根枝独立采样方位/仰角/长度，不再投影到同一个包络面。
        // 参考 tree-02A 的三条要求（大枝屈曲、冠缘参差、枝干可见）都指向同一件事：
        // 枝梢不能都落在同一个椭球壳上，否则无论怎么调参都只是"球的变化"。
        const leaders = Pf.oak ? 9 : 7;

        for (let i = 0; i < leaders; i++) {
          // 方位等分：顶视要读成"自冠心放射 + 顶端优势"，黄金角会读成随机填充
          const ang = leanDir + (i / leaders) * Math.PI * 2 + (rnd() - 0.5) * (Pf.street ? 0.06 : Pf.oak ? 0.55 : 0.22);
          const isTop = i === leaders - 1;
          // 主枝高度沿冠层均匀铺开；冠幅按椭圆包络从 0.66H 向顶平滑收窄
          const topY = H * (isTop
            ? 0.93 + (Pf.street ? 0.005 : 0.02) * (rnd() - 0.5)
            : 0.56 + 0.30 * (i / (leaders - 2)) + (Pf.street ? 0.01 * (rnd() - 0.5) : (Pf.oak ? 0.07 * (rnd() - 0.5) : 0)));
          const u = topY / H;
          const env = Math.sqrt(Math.max(0.16, 1 - Math.pow((u - 0.62) / 0.36, 2)));
          const oakLobe = 0.62 + 0.40 * (0.5 + 0.5 * Math.sin(ang * 3 + 1.3));
          const reach = Rmax * env * (Pf.street ? 0.98 + 0.04 * rnd()
            : Pf.oak ? oakLobe * (0.92 + 0.12 * rnd())
            : 0.96 + 0.08 * rnd());
          const p0 = { x: lx, y: forkY, z: lz };
          const p1 = {
            x: lx + Math.cos(ang) * reach * 0.26,
            y: forkY + (isTop ? (topY - forkY) * 0.30 : 0.02 * H),
            z: lz + Math.sin(ang) * reach * 0.26,
          };
          const p2 = {
            x: lx + Math.cos(ang) * reach * (isTop ? 0.55 : 0.70) + (rnd() - 0.5) * 0.10 * Pf.crook * H,
            y: forkY + (topY - forkY) * (isTop ? 0.70 : 0.42),
            z: lz + Math.sin(ang) * reach * (isTop ? 0.55 : 0.70) + (rnd() - 0.5) * 0.10 * Pf.crook * H,
          };
          const p3 = {
            x: lx + Math.cos(ang) * reach + (rnd() - 0.5) * 0.05 * Pf.crook * H,
            y: topY,
            z: lz + Math.sin(ang) * reach + (rnd() - 0.5) * 0.05 * Pf.crook * H,
          };
          addTube(barkB, [p0, p1, p2, p3],
            [0.030 * tk * H, 0.023 * tk * H, 0.016 * tk * H, 0.010 * tk * H], SIDES_LEADER,
            (t) => shade(barkBase, 0.80 + 0.20 * t));

          const path = [p0, p1, p2, p3];
          const at = (tf) => {
            const segs = [[p0, p1], [p1, p2], [p2, p3]];
            let total = 0;
            const lens = segs.map(([a, b]) => { const l = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z); total += l; return l; });
            let want = tf * total;
            for (let k = 0; k < segs.length; k++) {
              if (want <= lens[k]) return lerp(segs[k][0], segs[k][1], want / Math.max(1e-6, lens[k]));
              want -= lens[k];
            }
            return p3;
          };

          // 二级枝：沿主枝 3 档，每档左右各 1 根，起翘角各自随机
          for (const tf of TIERS) {
            const from = at(tf);
            for (const sgn of [-1, 1]) {
              const a2 = ang + sgn * (0.55 + 0.35 * rnd());
              const len2 = reach * (0.30 + 0.25 * rnd());
              const rise = -len2 * (0.12 + 0.18 * rnd());   // 小枝下垂
              const tip2 = {
                x: from.x + Math.cos(a2) * len2,
                y: Math.min(H * 0.97, from.y + rise),
                z: from.z + Math.sin(a2) * len2,
              };
              addTube(barkB, [from, lerp(from, tip2, 0.55), tip2],
                [0.0105 * H, 0.0072 * H, 0.0042 * H], SIDES_TIER,
                (t) => shade(barkBase, 0.74 + 0.24 * t));

              // 三级枝：二级枝梢再分 2 根细枝 —— 叶只挂这两级枝梢
              for (let w = 0; w < 2; w++) {
                const a3 = a2 + (w === 0 ? 1 : -1) * (0.45 + 0.5 * rnd());
                const len3 = len2 * (0.32 + 0.25 * rnd());
                const tip3 = {
                  x: tip2.x + Math.cos(a3) * len3,
                  y: Math.min(H * 0.99, tip2.y + H * (0.01 + 0.05 * rnd())),
                  z: tip2.z + Math.sin(a3) * len3,
                };
                addTube(barkB, [tip2, tip3], [0.0042 * H, 0.0022 * H], 4,
                  (t) => shade(barkBase, 0.74 + 0.22 * t));
                nodes.push(tip3);
              }
              nodes.push(lerp(from, tip2, 0.62));   // 二级枝中段也挂叶，避免"长裸枝"
              nodes.push(tip2);
            }
          }
          // 主枝本身每 0.2 一段都挂叶：只挂枝梢会剩下一段段裸枝
          for (const tf of [0.30, 0.50, 0.70]) nodes.push(at(tf));
          p3.lobe = oakLobe; p3.ang = ang;
          nodes.push(p3);   // 主枝梢也挂叶，避免冠顶秃
        }
      }

      // ---- hero：直接从整冠壳采样（不挂叶枕）。
      // 叶枕方案在 0.4 m 尺度上会露出 2–3 m 的节点间空隙，数量再多也补不齐。
      if (Pf.hero) {
        const CY = (1 + Pf.base) * 0.5 * H;
        const RV = (1 - Pf.base) * 0.5 * H;
        const N = L1 ? Math.round((Pf.shellCards || 14000) * 0.20) : (Pf.shellCards || 14000);
        const hs = L1 ? 1.05 : 0.40;   // L1 卡放大，覆盖住 20% 的采样点
        for (let i = 0; i < N; i++) {
          const u = rnd() * 2 - 1;
          const th = rnd() * Math.PI * 2;
          const ring = Math.sqrt(Math.max(0, 1 - u * u));
          const shell = 0.88 + 0.12 * rnd();     // 只铺外壳
          const dx = Math.cos(th) * ring;
          const dz = Math.sin(th) * ring;
          const px = dx * Rmax * shell;
          const pz = dz * Rmax * shell;
          const py = CY + u * RV * shell;
          if (py < Pf.base * H) continue;
          const col = leafColorFor(Math.hypot(px, pz) / Math.max(1e-6, Rmax), u * 0.5 + 0.5, HUE_JIT * hueHash(px, pz), hueCoherence(px, pz));
          const nDir = V.norm({ x: dx, y: u * 0.6, z: dz });
          addStarCard(leafB, { x: px, y: py, z: pz },
            hs * (0.85 + 0.3 * rnd()),
            () => cardColors(Math.hypot(px, pz) / Math.max(1e-6, Rmax), u * 0.5 + 0.5, HUE_JIT * hueHash(px, pz), hueCoherence(px, pz)),
            rnd, 1, nDir, nDir);
        }
      }

      // ---- 叶：只挂二/三级枝梢，卡片缩到 0.66 m（H=19 时 0.035H），靠数量而非尺寸成冠
      // 卡尺寸由**目标屏幕分辨率**反解，不按手感（`tools/card-scale.py`）：
      //   L0 @30 px/m（特写）→ 21.7 px/卡、11.8 texels/px；L1 用于远景，到 4.7 px/m 时
      //   1.04 m 的卡只有 4.9 px、52 texels/px ⇒ 轮廓读不出 + alpha mip 侵蚀。
      //   按"卡 ≥10 px @4.7 px/m"反解 ⇒ L1 卡 ≥2.1 m，同时把每梢卡数减半（面积 4 倍、总数 1/2）。
      const cardSize = (L1 ? 0.105 : (Pf.birch ? 0.030 : 0.038)) * H;   // L0 0.72 m / L1 2.09 m @H=19
      const Rh = Pf.birch ? 0.017 * H : Pf.clusterR * H * 0.74;   // 白桦叶紧贴枝梢，避免悬空离枝
      const Ry = (Pf.birch ? 0.85 : 0.60) * Rh;

      const perTipBase = Math.round(15800 / Math.max(1, nodes.length) / 6.2);
      const perTip = L1 ? (Pf.birch ? 4 : 5) : (Pf.birch ? 3 : Math.max(Pf.oak ? 9 : 10, Math.round(perTipBase * (Pf.cards / 26))));   // L1 卡变大 4 倍 ⇒ 每梢卡数减半，覆盖不炸、tri 下降
      for (const tip of ((Pf.hero || Pf.birch) ? [] : nodes)) {
        const cy = Pf.birch ? tip.y : (tip.y + 0.30 * Ry);
        const taper = cy > 0.60 * H ? Math.max(0.55, 1 - 1.2 * (cy - 0.60 * H) / H) : 1.0;
        const lobeK = Pf.oak ? 0.62 + 0.40 * (0.5 + 0.5 * Math.sin(Math.atan2(tip.z, tip.x) * 3 + 1.3)) : 1;
        const Rhi = Rh * taper * lobeK, RhYi = Ry * taper * lobeK;
        // 橡树 L0 原型：每片叶一个 quad，叶基钉在枝节点；不再用 3 张交叉的叶簇卡。
        if (Pf.oak && !L1 && LEAF_PROTO) {
          const nLeaf = 24;
          for (let i = 0; i < nLeaf; i++) {
            const yaw = rnd() * Math.PI * 2;
            const pitch = -0.18 + rnd() * 0.62;
            const cp = Math.cos(pitch);
            const dir = V.norm({ x: Math.cos(yaw) * cp, y: Math.sin(pitch), z: Math.sin(yaw) * cp });
            const base = {
              x: tip.x + (rnd() - 0.5) * 0.16,
              y: tip.y + (rnd() - 0.5) * 0.16,
              z: tip.z + (rnd() - 0.5) * 0.16,
            };
            const sz = 0.040 * H * (0.75 + 0.45 * rnd());
            const dist = Math.hypot(base.x, base.z) / Math.max(1e-6, Rmax);
            const col = leafColorFor(dist, (base.y / H - Pf.base) / Math.max(1e-6, 1 - Pf.base), HUE_JIT * hueHash(base.x, base.z), hueCoherence(base.x, base.z), false);
            addSingleLeafCard(leafB, base, dir, sz, col, rnd);
          }
          continue;
        }
        for (let i = 0; i < perTip; i++) {
          const u = rnd() * 2 - 1;
          const th = rnd() * Math.PI * 2;
          const ring = Math.sqrt(Math.max(0, 1 - u * u));
          const rad = Pf.birch ? (0.05 + 0.95 * rnd()) : (0.12 + 0.88 * Math.cbrt(rnd()));
          const px = tip.x + Math.cos(th) * ring * Rhi * rad;
          const pz = tip.z + Math.sin(th) * ring * Rhi * rad;
          const py = cy + u * RhYi * rad;
          const vy = py / H;
          // 多层冠：0.45–0.60 密 / 0.60–0.72 疏（透光层）/ 0.72–0.85 密 / 顶部渐稀
          const bandW = vy < 0.40 ? 0.55 : 1.0;   // 冠要连成一片：只有最下层略稀
          if (!Pf.birch && rnd() > bandW) continue;
          const dist = Math.hypot(px, pz) / Math.max(1e-6, Rmax);
          if (Pf.oak && dist < 0.30 && rnd() < 0.55) continue;   // 橡树内膛留空
          const col = leafColorFor(dist, (py / H - Pf.base) / Math.max(1e-6, 1 - Pf.base), HUE_JIT * hueHash(px, pz), hueCoherence(px, pz), Pf.birch);
          const nDir = V.norm({ x: px - tip.x, y: (py - cy) * 1.2, z: pz - tip.z });
          addStarCard(leafB, { x: px, y: py, z: pz },
            cardSize * (0.85 + 0.35 * rnd()),
            () => cardColors(dist, (py / H - Pf.base) / Math.max(1e-6, 1 - Pf.base), HUE_JIT * hueHash(px, pz), hueCoherence(px, pz), Pf.birch),
            rnd, (Pf.hero ? 2 : L1 ? 1 : 3), nDir, Pf.hero ? nDir : null, Pf.birch);   // L0 三面交叉：任意视角都不露空
        }
      }

      // ---- 生成端归一（三步；场景侧不允许压扁）
      let crownRadiusH = 0;
      {
        const lp = leafB.pos;
        const ln = leafB.nrm;

        let hi = 0;
        for (let i = 1; i < lp.length; i += 3) if (lp[i] > hi) hi = lp[i];
        const kyTop = H / Math.max(1e-6, hi);
        for (let i = 1; i < lp.length; i += 3) lp[i] *= kyTop;

        let mxR = 0;
        for (let i = 0; i < lp.length; i += 3) {
          const rr = Math.hypot(lp[i], lp[i + 2]);
          if (rr > mxR) mxR = rr;
        }
        const s = (Pf.ratio * H * 0.5) / Math.max(1e-6, mxR);
        for (let i = 0; i < lp.length; i += 3) { lp[i] *= s; lp[i + 2] *= s; }

        let lo = Infinity;
        for (let i = 1; i < lp.length; i += 3) if (lp[i] < lo) lo = lp[i];
        const ky = (H - Pf.base * H) / Math.max(1e-6, H - lo);
        for (let i = 1; i < lp.length; i += 3) lp[i] = H + (lp[i] - H) * ky;

        const kyAll = kyTop * ky;
        for (let i = 0; i < ln.length; i += 3) {
          ln[i] /= s;
          ln[i + 1] /= kyAll;
          ln[i + 2] /= s;
        }

        // 枝干也要走同一套归一：y<=forkY 线性钉地 (0 -> forkMapped)，y>forkY 走同一冠层映射
        const mapCrownY = (y) => H + (y * kyTop - H) * ky;
        const forkMapped = Math.max(0.08 * H, mapCrownY(forkY));
        const rawForkMapped = mapCrownY(forkY);
        const forkSpan = Math.max(1e-6, H - forkY);
        const bp = barkB.pos;
        for (let i = 0; i < bp.length; i += 3) {
          bp[i] *= s;
          const rawY = bp[i + 1];
          if (rawY <= forkY) {
            bp[i + 1] = Math.max(0, (rawY / Math.max(1e-6, forkY)) * forkMapped);
          } else if (rawForkMapped >= 0.08 * H) {
            bp[i + 1] = mapCrownY(rawY);
          } else {
            bp[i + 1] = forkMapped + ((rawY - forkY) / forkSpan) * (H - forkMapped);
          }
          bp[i + 2] *= s;
        }
        crownRadiusH = Pf.ratio * H * 0.5;
      }

      return {
        leafInnerFrac: 0,
        bark: barkB.geometry(),
        leaf: leafB.geometry(),
        height: H,
        crownRadius: crownRadiusH,
        tris: (barkB.pos.length + leafB.pos.length) / 9,
      };
    }

    return { build, buildLegacyProxy, PROFILES };
  }

  global.DioramaCrown = { create };
})(typeof window !== 'undefined' ? window : globalThis);
