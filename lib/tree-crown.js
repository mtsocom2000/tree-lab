/**
 * **合轴球冠引擎**（阔叶族基底）。
 *
 * 形态角色：`docs/tree-topology-coverage.md` §2；树冠建模原则：`docs/asset-tree.md`；运行时接口：`docs/tree-render-contract.md`。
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
     * 冠内色相分层（2026-11-20，沿用参考照片观察得到的阔叶色相范围）。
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
        // 夏栎参考图：冠径≈1.1–1.15 倍树高、主干胸径约 1.15 m。
        // fork 是生成空间值：经 kyTop*ky 归一后落在可见的 0.325H 分枝高。
        id: 'oak', ratio: 1.20, base: 0.325, fork: 0.42,
        tiers: [0.20, 0.46, 0.68], topY: 0.90,
        clusterR: 0.095, cards: 18, crook: 1.0, trunk: 1.0, oak: true,
        leaders: 4,   // 3–4 根，防止 6.5 m 分叉处多管穿模鼓包
      },
      // 香樟（tree-02B）：枝下高更低（参考实测 ~0.34）、分叉对称、叶更密
      {
        id: 'camphor', ratio: 0.74, base: 0.30, fork: 0.34,
        tiers: [0.20, 0.46, 0.70], topY: 0.90,
        clusterR: 0.165, cards: 46, crook: 0.28, trunk: 0.95, street: true,
      },
      // 桦树：细直贯顶白干、高分枝陡上举主枝、下垂细梢飘叶疏冠
      {
        id: 'birch', ratio: 0.50, base: 0.35, fork: 0.38,
        tiers: [0.22, 0.48, 0.74], topY: 0.96,
        clusterR: 0.095, cards: 14, crook: 0.25, trunk: 0.46, birch: true,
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

    // 橡树 L0 单叶卡：叶基固定在枝上，dir 是叶脉方向，side 控制叶片平面；一个 quad = 一片叶。
    // 显式传入叶片平面方向，避免用 cross(dir, UP) 把水平枝上的叶片都压成水平薄片。
    function addSingleLeafCard(b, base, dir, side, size, color, rnd, aspect = 0.48, flipU = false) {
      const D = V.norm(dir);
      const sideDot = side.x * D.x + side.y * D.y + side.z * D.z;
      let S = V.sub(side, V.mul(D, sideDot));
      if (V.len(S) < 1e-4) S = V.cross(D, { x: 0, y: 1, z: 0 });
      if (V.len(S) < 1e-4) S = V.cross(D, { x: 1, y: 0, z: 0 });
      S = V.norm(S);
      const w = size * (aspect + 0.04 * rnd());
      const tip = V.add(base, V.mul(D, size));
      const a = V.add(base, V.mul(S, -w * 0.5));
      const b0 = V.add(base, V.mul(S, w * 0.5));
      const c0 = V.add(tip, V.mul(S, w * 0.5));
      const d0 = V.add(tip, V.mul(S, -w * 0.5));
      const n = V.norm(V.cross(S, D));
      const uv = flipU ? [1, 0, 0, 0, 0, 1, 1, 1] : [0, 0, 1, 0, 1, 1, 0, 1];
      b.quad(a, b0, c0, d0, n, n, n, n, color, color, color, color, uv);
    }

    /** 夏栎单叶：倒卵形、每侧 5 对圆钝裂片、短叶柄。一片叶 = 一个三角扇。 */
    function addOakLeaf(b, base, dir, size, color, rnd) {
      const D = V.norm(dir);
      let S = V.cross(D, { x: 0, y: 1, z: 0 });
      if (V.len(S) < 1e-4) S = V.cross(D, { x: 1, y: 0, z: 0 });
      S = V.norm(S);
      const n = V.norm(V.cross(S, D));
      const root = V.add(base, V.mul(D, size * 0.04));   // 叶柄约 0.5 cm @12 cm 叶
      const W = size * 0.5;
      const pts = [root];
      const N = 10;   // 每侧 5 对裂片
      const edge = (t, sgn) => {
        const lobe = Math.sin(t * Math.PI * 5);
        const w = W * (0.15 + 0.85 * Math.pow(Math.sin(Math.PI * t), 0.7)) * (0.78 + 0.22 * lobe);
        return V.add(root, V.add(V.mul(D, size * t), V.mul(S, w * sgn)));
      };
      for (let k = 0; k <= N; k++) pts.push(edge(0.04 + 0.96 * (k / N), 1));
      for (let k = N - 1; k >= 0; k--) pts.push(edge(0.04 + 0.96 * (k / N), -1));
      for (let k = 1; k < pts.length - 1; k++) {
        b.tri(pts[0], pts[k], pts[k + 1], n, n, n, color, color, color);
      }
    }

    function build(cfg, rnd, H, variant, lod, opts) {
      const LOD = lod | 0;
      if (LOD >= 2) return buildProxy(profileOf(cfg, variant === undefined ? 0 : variant), H);
      const barkB = new Builder();
      const leafB = new Builder();
      const jit = (k) => 1 + (rnd() - 0.5) * 2 * k;
      const Pf = profileOf(cfg, variant === undefined ? 0 : variant);

      const barkBase = Pf.birch ? { r: 0.96, g: 0.95, b: 0.92 }
        : Pf.oak ? { r: 0.78, g: 0.72, b: 0.64 }      // 夏栎：粗糙灰褐
        : Pf.street ? { r: 0.92, g: 0.80, b: 0.62 }   // 香樟：黄褐至灰褐
        : { r: 0.40, g: 0.31, b: 0.24 };
      const leafBase = { r: 0.227, g: 0.388, b: 0.141 };   // #3a6324
      let leaderDiameter = 0;
      let leaderWeightSum = 0;
      let oakClusterAuthored = 0;
      const oakTop = {
        leaderAngles: [], archCount: 0,
        coarseLeafCards: 0, clusterRadius: 0, cardSize: [0, 0],
        leafNormalOutward: 0, leafDroopDeg: 0, leafBaseMinY: Infinity, leafBaseMaxTwig: 0,
        forkY: 0, H: 0, leaderStartSpread: 0, lowLeafCards: 0,
        leaderAzimuths: [], leaderReaches: [], leafJitterDeg: 0, leafClampEnabled: false,
        leaderTopRatio: 0, archTipYRatio: 0,
        uvMirrorShare: 0, leafScaleJitter: 0,
        tips: [], tipCount: 0, tipClusterRadius: 0, growth: null,
        scaffold: null,
      };
      const leaderStartYs = [];
      let normalOutwardSum = 0, droopSum = 0, cardCount = 0, jitterSum = 0;
      let mirrorCount = 0, scaleSum = 0, scaleSqSum = 0;

      const forkY = Pf.oak && LOD !== 1
        ? H * 0.22
        : H * (Pf.fork + 0.02 * (rnd() - 0.5));
      oakTop.forkY = forkY;
      oakTop.H = H;
      const leanDir = rnd() * Math.PI * 2;
      const leanAmt = Pf.street ? H * 0.006 * (0.6 + 0.8 * rnd())
        : Pf.oak ? H * 0.012 * (0.5 + 0.5 * rnd())   // 基准橡树近直立，避免整树右倾
          : H * 0.05 * (0.6 + 0.8 * rnd());
      const lx = Math.cos(leanDir) * leanAmt;
      const lz = Math.sin(leanDir) * leanAmt;
      const trunkS = 0.012 * H;
      const sX = -Math.sin(leanDir) * trunkS;
      const sZ = Math.cos(leanDir) * trunkS;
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
        let trunkAt = null;
        if (Pf.oak && !L1) {
          const tYs = [0, 0.03, 0.08, 0.18, 0.26, 0.34, 0.42, 0.50, 0.58, 0.64, 0.68];
          const tRs = [0.050, 0.038, 0.026, 0.022, 0.020, 0.019, 0.016, 0.013, 0.010, 0.007, 0.0045];
          const trunkPts = tYs.map((f) => ({
            x: lx * (f / 0.34) + Math.sin(f * Math.PI * 1.7) * 0.012 * H,
            y: f * H,
            z: lz * (f / 0.34) + Math.cos(f * Math.PI * 1.9) * 0.010 * H,
          }));
          addTube(barkB, trunkPts, tRs.map((k) => k * H), 8, (t) => shade(barkBase, 0.78 + 0.22 * t));
          // 地面封底盘：根爪抬离地面时，树干基部仍必须压到 y=0。
          addTube(barkB, [
            { x: 0, y: 0, z: 0 },
            { x: 0, y: 0.006 * H, z: 0 },
          ], [0.050 * H, 0.048 * H], 8, (t) => shade(barkBase, 0.76 + 0.22 * t));
          for (let r = 0; r < 4; r++) {
            const a = leanDir + r * Math.PI / 2 + 0.35;
            addTube(barkB, [
              { x: Math.cos(a) * 0.020 * H, y: 0.020 * H, z: Math.sin(a) * 0.020 * H },
              { x: Math.cos(a) * 0.055 * H, y: 0.006 * H, z: Math.sin(a) * 0.055 * H },
            ], [0.014 * H, 0.004 * H], 5, (t) => shade(barkBase, 0.72 + 0.22 * t));
          }
          trunkAt = (y) => {
            const yy = Math.max(0, Math.min(0.68 * H, y));
            let k = 0;
            while (k < tYs.length - 2 && tYs[k + 1] * H < yy) k++;
            const t = (yy - tYs[k] * H) / Math.max(1e-6, (tYs[k + 1] - tYs[k]) * H);
            const a = trunkPts[k], b = trunkPts[k + 1];
            return {
              x: a.x + (b.x - a.x) * t, y: yy, z: a.z + (b.z - a.z) * t,
              r: (tRs[k] + (tRs[k + 1] - tRs[k]) * t) * H,
            };
          };
          const rAt = (y) => trunkAt(y).r;
          oakTop.scaffold = {
            trunk: {
              baseRadius: tRs[0] * H, dbhRadius: rAt(0.065 * H),
              topRadius: tRs[tRs.length - 1] * H, topY: 0.68 * H,
              rootCount: 4, dbhY: 0.065 * H,
            },
            limbs: [], central: [], counts: {},
          };
        } else {
          addTube(barkB, [
            { x: 0, y: 0, z: 0 },
            { x: 0, y: H * 0.03, z: 0 },
            { x: lx * 0.16 + sX, y: H * 0.08, z: lz * 0.16 + sZ },
            { x: lx * 0.45 + sX * 0.6, y: H * 0.18, z: lz * 0.45 + sZ * 0.6 },
            { x: lx, y: forkY, z: lz },
          ], (Pf.oak
            ? [0.0978, 0.0730, 0.0552, 0.0421, 0.0244]
            : [0.086, 0.074, 0.058, 0.043, 0.032].map((k) => k * tk)
          ).map((k) => k * H), SIDES_TRUNK,
          (t) => shade(barkBase, 0.78 + 0.22 * t));
        }

        // ---- 主枝 → 二级枝 → 三级枝：每根枝独立采样方位/仰角/长度，不再投影到同一个包络面。
        // 参考 tree-02A 的三条要求（大枝屈曲、冠缘参差、枝干可见）都指向同一件事：
        // 枝梢不能都落在同一个椭球壳上，否则无论怎么调参都只是"球的变化"。
        const leaders = Pf.oak ? (Pf.leaders || 5) : (Pf.street ? 5 : 7);

        if (Pf.oak && !L1) {
          const CAP_H = [0, 0.070, 0.060, 0.024, 0.030, 0];
          const ARC_H = [0, 0.50, 0.34, 0.17, 0.09, 0];
          const MIN_LEN = [0, 0.18, 0.18, 0.18, 0.18, 0.12];
          const rLeaf = (y) => {
            const t = Math.max(-1, Math.min(1, (y / H - 0.60) / 0.38));
            return Rmax * Math.sqrt(Math.max(0, 1 - t * t));
          };
          const rLimit = (y, level) => Math.max(0, rLeaf(y) - (level === 5 ? 0.45 : 0.95));
          const clip = (a, dir, len, level) => {
            const at = (t) => ({ x: a.x + dir.x * len * t, y: a.y + dir.y * len * t, z: a.z + dir.z * len * t });
            const b = at(1);
            if (b.y < 0.19 * H) return { len: 0, clipped: false };
            const inside = (p) => p.y >= 0.19 * H && Math.hypot(p.x, p.z) <= rLimit(p.y, level) + 1e-9;
            if (inside(b)) return { len, clipped: false };
            if (!inside(a)) return { len: 0, clipped: true };
            let lo = 0, hi = 1;
            for (let i = 0; i < 24; i++) {
              const m = (lo + hi) * 0.5;
              if (inside(at(m))) lo = m; else hi = m;
            }
            return { len: len * lo, clipped: true };
          };
          const envForce = (p, level) => {
            const rad = Math.hypot(p.x, p.z);
            const lim = Math.max(0.25, rLimit(p.y, level));
            const k = Math.max(0, Math.min(1, (rad / lim - 0.82) / 0.18));
            return { x: rad > 1e-4 ? p.x / rad : 0, z: rad > 1e-4 ? p.z / rad : 0, k };
          };
          const bend = (dir, p, level) => {
            const rad = Math.hypot(p.x, p.z);
            const out = rad > 1e-4 ? { x: p.x / rad, y: 0, z: p.z / rad } : { x: 0, y: 0, z: 0 };
            let side = V.cross(dir, { x: 0, y: 1, z: 0 });
            if (V.len(side) < 1e-4) side = V.cross(dir, { x: 1, y: 0, z: 0 });
            side = V.norm(side);
            const crook = (rnd() - 0.5) * 0.26;
            const h = p.y / H;
            const env = envForce(p, level);
            let up, outK;
            if (level === 1) { up = p.y / H < 0.36 ? 0.035 : 0.0; outK = 0.12; }
            else if (h < 0.52) { up = -0.02; outK = 0.10; }
            else if (h < 0.68) { up = 0.04; outK = 0.06; }
            else if (h < 0.84) { up = 0.12; outK = 0.02; }
            else { up = 0.18; outK = -0.05; }
            // 软包络：进入边界 18% 内向内/向上偏转，避免硬裁成平头。
            up += 0.9 * env.k;
            outK -= 1.4 * env.k;
            return V.norm(V.add(dir, V.add(V.add(V.mul(out, outK), { x: 0, y: up, z: 0 }), V.mul(side, crook * (1 - 0.7 * env.k)))));
          };
          const forkDir = (dir, p, phase, sideSign, level) => {
            const rad = Math.hypot(p.x, p.z);
            const out = rad > 1e-4 ? { x: p.x / rad, y: 0, z: p.z / rad }
              : { x: Math.cos(leanDir), y: 0, z: Math.sin(leanDir) };
            // 侧向分叉用水平切线，才能把子枝甩到相邻主枝的方位扇区里。
            let side = { x: -dir.z, y: 0, z: dir.x };
            if (V.len(side) < 1e-3) side = { x: Math.cos(leanDir + Math.PI / 2), y: 0, z: Math.sin(leanDir + Math.PI / 2) };
            side = V.norm(side);
            const ang = (45 + 20 * rnd()) * Math.PI / 180;
            const roll = (rnd() - 0.5) * 0.35;
            const child = V.norm(V.add(
              V.mul(dir, Math.cos(ang)),
              V.add(V.mul(side, Math.sin(ang) * sideSign), { x: 0, y: Math.abs(Math.sin(ang)) * roll, z: 0 }),
            ));
            let up, outK;
            const h = p.y / H;
            if (h < 0.52) { up = -0.01; outK = 0.08; }
            else if (h < 0.68) { up = 0.04; outK = 0.06; }
            else if (h < 0.84) { up = 0.12; outK = 0.0; }
            else { up = 0.18; outK = -0.05; }
            const env = envForce(p, level + 1);
            const ek = outK - 1.2 * env.k;
            return V.norm(V.add(child, { x: out.x * ek, y: up + 0.7 * env.k, z: out.z * ek }));
          };
          const segments = [], branches = [], terminals = [];
          const stats = {
            forkY, primaryCount: 5, terminalCount: 0, twigCount: 0, maxDepth: 5,
            attemptedSegments: 0, clippedSegments: 0, orphanSegments: 0, clippedShare: 0,
            maxSegLenByLevel: [0, 0, 0, 0, 0, 0], angles: [], lenRatios: [], radiusRatios: [],
            primaryPitches: [], twigLens: [], tips: [], maxTipOutside: 0, centralCount: 0,
          };
          const addBranch = (a, dir, arcLen, radius, level, parentId) => {
            const firstLen = level === 1 ? 0.05 * H : 0;
            const nSeg = Math.max(2, Math.ceil((arcLen - firstLen) / (CAP_H[level] * H)) + 1);
            const segLen = (arcLen - firstLen) / (nSeg - 1);
            const pts = [{ ...a }], rads = [radius];
            let p = { ...a }, d = { ...dir }, r = radius;
            const forks = level === 1 ? [2, 4, 6]
              : level === 2 ? [2, 3, 4]
              : level === 3 ? [1, 2, 3, 4, 5, 6] : [1];
            let lastId = parentId;
            for (let i = 1; i <= nSeg; i++) {
              stats.attemptedSegments++;
              const L = (level === 1 && i === 1) ? firstLen : segLen;
              const c = clip(p, d, L, level);
              if (c.len < MIN_LEN[level]) break;
              const b = { x: p.x + d.x * c.len, y: p.y + d.y * c.len, z: p.z + d.z * c.len };
              let r1 = r * (level === 1 ? 0.92 : 0.90);
              const envSeg = envForce(b, level);
              if (envSeg.k > 0) r1 *= Math.max(0.30, 1 - 0.8 * envSeg.k);   // 近边界加速收细
              const id = segments.length;
              segments.push({ a: { ...p }, b: { ...b }, r0: r, r1, level, parentId: lastId, clipped: c.clipped });
              stats.maxSegLenByLevel[level] = Math.max(stats.maxSegLenByLevel[level], c.len);
              if (c.clipped) stats.clippedSegments++;
              pts.push({ ...b }); rads.push(r1);
              lastId = id;
              if (level < 4 && forks.includes(i)) {
                const nKids = 1;
                const phase = rnd() * Math.PI * 2;
                for (let k = 0; k < nKids; k++) {
                  const sideSign = nKids === 1 ? (rnd() < 0.5 ? 1 : -1) : (k === 0 ? 1 : -1);
                  const cd = forkDir(d, b, phase, sideSign, level);
                  const angle = Math.acos(Math.max(-1, Math.min(1,
                    cd.x * d.x + cd.y * d.y + cd.z * d.z))) * 180 / Math.PI;
                  stats.angles.push(angle);
                  const childArc = Math.min(ARC_H[level + 1] * H,
                    arcLen * (0.60 + 0.10 * rnd()));
                  stats.lenRatios.push(childArc / arcLen);
                  const childR = r * (0.68 + 0.07 * rnd());
                  stats.radiusRatios.push(childR / r);
                  addBranch(b, cd, childArc, childR, level + 1, id);
                }
              }
              p = b; r = r1;
              if (i < nSeg) d = bend(d, p, level);
            }
            if (pts.length > 1) {
              // 每个枝端补一个半径→0 的细梢，杜绝包络裁出的平头木棍。
              const last = pts[pts.length - 1];
              const tipLen = H * (0.008 + 0.006 * rnd());
              pts.push({ x: last.x + d.x * tipLen, y: last.y + d.y * tipLen, z: last.z + d.z * tipLen });
              rads.push(0);
              branches.push({ points: pts, radii: rads, level });
            }
            if (level === 4 && pts.length > 1) {
              const twigs = [];
              const nT = 3;
              const phase = rnd() * Math.PI * 2;
              for (let k = 0; k < nT; k++) {
                const td = forkDir(d, p, phase, k % 2 === 0 ? 1 : -1);
                const c = clip(p, td, 0.25 + 0.15 * rnd(), 5);
                if (c.len < MIN_LEN[5]) continue;
                const b = { x: p.x + td.x * c.len, y: p.y + td.y * c.len, z: p.z + td.z * c.len };
                const id = segments.length;
                segments.push({ a: { ...p }, b: { ...b }, r0: 0.0012 * H, r1: 0.0004 * H, level: 5, parentId: lastId, clipped: c.clipped });
                branches.push({ points: [{ ...p }, { ...b }], radii: [0.0012 * H, 0.0004 * H], level: 5 });
                stats.twigLens.push(c.len);
                if (c.clipped) stats.clippedSegments++;
                twigs.push([{ ...p }, { ...b }]);
              }
              terminals.push({ p: { ...p }, dir: { ...d }, id: lastId, twigs });
            }
            return lastId;
          };
          const LIMB_Y = [0.22, 0.255, 0.29, 0.325, 0.36];
          for (let i = 0; i < 5; i++) {
            const az = leanDir + i * (Math.PI * 2 / 5) + (rnd() - 0.5) * 0.35;
            const pitch = (38 + 4 * (rnd() - 0.5)) * Math.PI / 180;
            const base = trunkAt(LIMB_Y[i] * H);
            const start = {
              x: base.x + Math.cos(az) * base.r * 0.55,
              y: base.y + (rnd() - 0.5) * 0.006 * H,
              z: base.z + Math.sin(az) * base.r * 0.55,
            };
            const dir = { x: Math.cos(az) * Math.cos(pitch), y: Math.sin(pitch), z: Math.sin(az) * Math.cos(pitch) };
            stats.primaryPitches.push(pitch * 180 / Math.PI);
            oakTop.leaderAzimuths.push(((az * 180 / Math.PI) % 360 + 360) % 360);
            oakTop.leaderAngles.push(pitch * 180 / Math.PI);
            leaderStartYs.push(start.y);
            // 低位主枝收短，避免"光腿长臂"横挑出冠；中高位保持宽阔。
            const limbArc = [0.36, 0.40, 0.44, 0.48, 0.50][i] * H * (0.95 + 0.10 * rnd());
            addBranch(start, dir, limbArc, 0.0125 * H, 1, -1);
          }
          // 主干延续：0.55–0.68H 四条中央上拱枝，四向错开并升到冠顶，封住冠心。
          for (let c = 0; c < 4; c++) {
            const sy = (0.55 + c * 0.043) * H;
            const base = trunkAt(sy);
            const az = leanDir + Math.PI / 4 + c * (Math.PI / 2) + (rnd() - 0.5) * 0.4;
            const pitch = (52 + 8 * rnd()) * Math.PI / 180;
            const start = { x: base.x, y: sy, z: base.z };
            const dir = { x: Math.cos(az) * Math.cos(pitch), y: Math.sin(pitch), z: Math.sin(az) * Math.cos(pitch) };
            const arc = 0.42 * H * (0.95 + 0.10 * rnd());
            oakTop.scaffold.central.push({ startY: sy, pitch: pitch * 180 / Math.PI, length: arc, radius: 0.009 * H });
            addBranch(start, dir, arc, 0.009 * H, 1, -1);
            stats.centralCount++;
          }
          // 内段叶枝：沿 L1–L3 每隔一段生一根短细枝，把叶团铺进冠心，避免只在外缘成"花椰菜"。
          const pointOn = (br, tf) => {
            let total = 0;
            const lens = [];
            for (let i = 1; i < br.points.length; i++) {
              const l = Math.hypot(br.points[i].x - br.points[i - 1].x,
                br.points[i].y - br.points[i - 1].y, br.points[i].z - br.points[i - 1].z);
              lens.push(l); total += l;
            }
            let want = tf * total;
            for (let i = 0; i < lens.length; i++) {
              if (want <= lens[i] || i === lens.length - 1) {
                const t = lens[i] > 0 ? Math.min(1, want / lens[i]) : 0;
                return {
                  p: lerp(br.points[i], br.points[i + 1], t),
                  r: br.radii[i] + (br.radii[i + 1] - br.radii[i]) * t,
                };
              }
              want -= lens[i];
            }
            return { p: br.points[br.points.length - 1], r: br.radii[br.radii.length - 1] };
          };
          const LEAF_TWIG_T = { 1: [0.26, 0.52, 0.80, 0.96], 2: [0.45, 0.80, 0.96], 3: [0.55] };
          for (const br of branches) {
            const ts = LEAF_TWIG_T[br.level];
            if (!ts) continue;
            for (const tf of ts) {
              const at = pointOn(br, tf);
              if (at.p.y < 0.33 * H) continue;   // 低位主枝内段不挂叶，冠底保持在 0.30H 以上
              const rad = Math.hypot(at.p.x, at.p.z);
              const out = rad > 1e-4
                ? { x: at.p.x / rad, y: 0, z: at.p.z / rad }
                : { x: Math.cos(leanDir), y: 0, z: Math.sin(leanDir) };
              const a = (rnd() - 0.5) * 1.4;
              const ca = Math.cos(a), sa = Math.sin(a);
              const twigDir = V.norm({
                x: (out.x * ca - out.z * sa) * 0.75,
                y: 0.30 + 0.45 * rnd(),
                z: (out.x * sa + out.z * ca) * 0.75,
              });
              const len = H * (0.013 + 0.006 * rnd());
              const start = { x: at.p.x + out.x * at.r * 0.9, y: at.p.y, z: at.p.z + out.z * at.r * 0.9 };
              const tip = { x: start.x + twigDir.x * len, y: start.y + twigDir.y * len, z: start.z + twigDir.z * len };
              addTube(barkB, [start, tip], [0.0009 * H, 0.0003 * H], 4,
                (t) => shade(barkBase, 0.80 + 0.15 * t));
              nodes.push({ x: start.x, y: start.y, z: start.z, fine: true, twigs: [[start, tip]] });
              stats.twigLens.push(len);
              stats.twigCount++;
            }
          }
          for (const br of branches) {
            const sides = [0, 7, 6, 3, 3, 3][br.level];
            addTube(barkB, br.points, br.radii, sides,
              (t) => shade(barkBase, 0.78 + 0.18 * t + (br.level <= 2 ? 0.04 : 0)));
          }
          for (const t of terminals) {
            t.p.fine = true;
            t.p.twigs = t.twigs;
            nodes.push(t.p);
            oakTop.tips.push({
              y: t.p.y, r: Math.hypot(t.p.x, t.p.z), az: Math.atan2(t.p.z, t.p.x),
              twigs: t.twigs, tipPos: { x: t.p.x, y: t.p.y, z: t.p.z },
            });
            stats.tips.push({
              x: t.p.x, y: t.p.y, z: t.p.z, r: Math.hypot(t.p.x, t.p.z),
              yRatio: t.p.y / H, rRatio: Math.hypot(t.p.x, t.p.z) / Rmax,
            });
          }
          stats.terminalCount = terminals.length;
          stats.twigCount = stats.twigLens.length;
          stats.clippedShare = stats.clippedSegments / Math.max(1, stats.attemptedSegments);
          stats.maxTipOutside = Math.max(0, ...stats.tips.map((t) => t.r - (rLeaf(t.y) - 0.95)));
          oakTop.growth = stats;
          oakTop.tipCount = terminals.length;
          const l1ends = branches.filter((b) => b.level === 1).slice(0, 5).map((b) => b.points[b.points.length - 1]);
          oakTop.leaderReaches = l1ends.map((e) => Math.hypot(e.x, e.z));
          oakTop.leaderTopRatio = Math.max(...l1ends.map((e) => e.y)) / H;
          oakTop.leaderStartSpread = Math.max(...leaderStartYs) - Math.min(...leaderStartYs);
          const l1Branches = branches.filter((b) => b.level === 1).slice(0, 5);
          oakTop.scaffold.limbs = l1Branches.map((b, idx) => {
            const pts = b.points, rads = b.radii;
            let length = 0;
            const pitches = [];
            for (let i = 1; i < pts.length; i++) {
              const dx = pts[i].x - pts[i - 1].x, dy = pts[i].y - pts[i - 1].y, dz = pts[i].z - pts[i - 1].z;
              const l = Math.hypot(dx, dy, dz);
              length += l;
              pitches.push(Math.asin(Math.max(-1, Math.min(1, dy / Math.max(1e-6, l)))) * 180 / Math.PI);
            }
            const rest = pitches.slice(1);
            return {
              startY: pts[0].y, az: oakTop.leaderAzimuths[idx],
              baseRadius: rads[0], tipRadius: rads[Math.max(0, rads.length - 2)], length,
              firstPitch: pitches[0], firstLen: Math.hypot(
                pts[1].x - pts[0].x, pts[1].y - pts[0].y, pts[1].z - pts[0].z),
              pitch: rest.reduce((a, v) => a + v, 0) / Math.max(1, rest.length),
            };
          });
          oakTop.scaffold.counts = {
            l1: 5,
            l2: segments.filter((s) => s.level === 2).length,
            l3: segments.filter((s) => s.level === 3).length,
            l4: terminals.length,
            l5: stats.twigLens.length,
            woodTris: barkB.pos.length / 9,
          };
          leaderWeightSum = 5;
        } else for (let i = 0; i < leaders; i++) {
          // 橡树 L1 / 香樟 / 默认：黄金角 + 抖动
          const ang = Pf.oak
            ? leanDir + i * 2.399963 + (rnd() - 0.5) * 0.5
            : leanDir + (i / leaders) * Math.PI * 2 + (rnd() - 0.5) * (Pf.street ? 0.55 : 0.22);
          const isTop = !Pf.oak && i === leaders - 1;
          const startY = Pf.oak
            ? forkY + (rnd() - 0.5) * 0.02 * H
            : forkY;
          const baseX = lx * (startY / Math.max(1e-6, forkY));
          const baseZ = lz * (startY / Math.max(1e-6, forkY));
          const topY = Pf.oak
            ? H * (0.64 + 0.28 * ((i * 0.3819660113) % 1) + (rnd() - 0.5) * 0.04)
            : H * (isTop
              ? 0.93 + (Pf.street ? 0.005 : 0.02) * (rnd() - 0.5)
              : 0.56 + 0.30 * (i / (leaders - 2)) + (Pf.street ? 0.01 * (rnd() - 0.5) : 0));
          const u = topY / H;
          const env = Math.sqrt(Math.max(0.16, 1 - Math.pow((u - 0.62) / 0.36, 2)));
          const oakLobe = 0.62 + 0.40 * (0.5 + 0.5 * Math.sin(ang * 3 + 1.3));
          // 香樟也要冠瓣错位：主枝长度按方位起伏，顶视不再是等长放射。
          const streetLobe = 0.66 + 0.34 * (0.5 + 0.5 * Math.sin(ang * 2 + 0.9));
          const reach = Rmax * env * (Pf.street ? streetLobe * (0.92 + 0.10 * rnd())
            : Pf.oak ? oakLobe * (0.92 + 0.12 * rnd())
            : 0.96 + 0.08 * rnd());
          const p0 = { x: baseX, y: startY, z: baseZ };
          const p1 = Pf.oak ? {
            x: baseX + Math.cos(ang) * reach * 0.30,
            y: startY + (topY - startY) * 0.06,
            z: baseZ + Math.sin(ang) * reach * 0.30,
          } : {
            x: lx + Math.cos(ang) * reach * 0.26,
            y: forkY + (isTop ? (topY - forkY) * 0.30 : 0.02 * H),
            z: lz + Math.sin(ang) * reach * 0.26,
          };
          const p2 = Pf.oak ? {
            x: baseX + Math.cos(ang) * reach * 0.68 + (rnd() - 0.5) * 0.10 * Pf.crook * H,
            y: startY + (topY - startY) * 0.42,
            z: baseZ + Math.sin(ang) * reach * 0.68 + (rnd() - 0.5) * 0.10 * Pf.crook * H,
          } : {
            x: lx + Math.cos(ang) * reach * (isTop ? 0.55 : 0.70) + (rnd() - 0.5) * 0.10 * Pf.crook * H,
            y: forkY + (topY - forkY) * (isTop ? 0.70 : 0.42),
            z: lz + Math.sin(ang) * reach * (isTop ? 0.55 : 0.70) + (rnd() - 0.5) * 0.10 * Pf.crook * H,
          };
          const p3 = {
            x: (Pf.oak ? baseX : lx) + Math.cos(ang) * reach + (rnd() - 0.5) * 0.05 * Pf.crook * H,
            y: topY,
            z: (Pf.oak ? baseZ : lz) + Math.sin(ang) * reach + (rnd() - 0.5) * 0.05 * Pf.crook * H,
          };
          const leaderWeight = Pf.oak ? 0.75 + 0.55 * rnd() : 1;
          if (Pf.oak) leaderWeightSum += leaderWeight;
          addTube(barkB, [p0, p1, p2, p3],
            (Pf.oak ? [0.0214, 0.0210, 0.0098, 0.0038]   // 一级枝成品径≈0.40 m（3–4 根截面守恒）
              : Pf.street ? [0.036, 0.028, 0.020, 0.013]
                : [0.030, 0.023, 0.016, 0.010].map((k) => k * tk)
            ).map((k) => k * H * leaderWeight), SIDES_LEADER,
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

          // 二级枝：每根主枝的档位单独抖动，避免所有枝在同一高度"长梯子"。
          const tiersHere = Pf.oak ? TIERS.map((t) => t + (rnd() - 0.5) * 0.10) : TIERS;
          for (const tf of tiersHere) {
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
                (Pf.oak ? [0.0098, 0.0062, 0.0038]   // 二级枝成品径≈0.16 m
                  : [0.0105, 0.0072, 0.0042]).map((k) => k * H * leaderWeight), SIDES_TIER,
                (t) => shade(barkBase, 0.74 + 0.24 * t));

              // 三级枝：橡树每处 1–3 根不等，叶只挂末级枝梢。
              const n3 = Pf.oak ? (rnd() < 0.5 ? 1 : 2) + (rnd() < 0.3 ? 1 : 0) : 2;
              for (let w = 0; w < n3; w++) {
                const a3 = a2 + (w - (n3 - 1) / 2) * (0.60 + 0.50 * rnd()) + (rnd() - 0.5) * 0.15;
                const len3 = len2 * (0.32 + 0.25 * rnd());
                const tip3 = {
                  x: tip2.x + Math.cos(a3) * len3,
                  y: Math.min(H * 0.99, tip2.y + H * (0.01 + 0.05 * rnd())),
                  z: tip2.z + Math.sin(a3) * len3,
                };
                addTube(barkB, [tip2, tip3],
                  (Pf.oak ? [0.0038, 0.0023] : [0.0042, 0.0022]).map((k) => k * H * leaderWeight), 4,
                  (t) => shade(barkBase, 0.74 + 0.22 * t));
                if (Pf.oak) tip3.from = tip2;
                nodes.push(tip3);
                if (Pf.oak) {
                  const mid = lerp(tip2, tip3, 0.45);
                  mid.from = tip2;
                  nodes.push(mid);   // 沿末级枝再取一个挂点，叶沿枝展开而不是绕节点成球
                  // 末级细枝：从三级枝梢继续分级生长，把挂点铺到冠体里，而不是只剩几十个端点。
                  if (!L1) {
                    for (let k = 0; k < 8; k++) {
                      const ta = rnd() * Math.PI * 2;
                      const tp = -0.6 + 1.2 * rnd();
                      const cp = Math.cos(tp);
                      const dir4 = V.norm({ x: Math.cos(ta) * cp, y: Math.sin(tp), z: Math.sin(ta) * cp });
                      const len4 = H * (0.035 + 0.035 * rnd());
                      const tip4 = V.add(tip3, V.mul(dir4, len4));
                      addTube(barkB, [tip3, lerp(tip3, tip4, 0.5), tip4],
                        [0.00140, 0.00078, 0.00033].map((k) => k * H), 3,   // 四级枝成品径≈0.025 m + 末端细枝
                        (t) => shade(barkBase, 0.78 + 0.22 * t));
                      const mid4 = lerp(tip3, tip4, 0.5);
                      mid4.from = tip3;
                      nodes.push(mid4);
                      tip4.from = tip3;
                      nodes.push(tip4);
                    }
                  }
                }
              }
              const mid2 = lerp(from, tip2, 0.62);   // 二级枝中段也挂叶，避免"长裸枝"
              if (Pf.oak) mid2.from = from;
              nodes.push(mid2);
              if (Pf.oak) tip2.from = from;
              nodes.push(tip2);
            }
          }
          // 主枝本身每 0.2 一段都挂叶：只挂枝梢会剩下一段段裸枝
          for (const tf of [0.16, 0.30, 0.44, 0.58, 0.72, 0.86]) {
            const m = at(tf);
            if (Pf.oak) m.from = at(Math.max(0, tf - 0.12));
            nodes.push(m);
          }
          p3.lobe = oakLobe; p3.ang = ang;
          if (Pf.oak) p3.from = p2;
          nodes.push(p3);   // 主枝梢也挂叶，避免冠顶秃
        }
      }

      // ---- 叶：只挂二/三级枝梢，卡片缩到 0.66 m（H=19 时 0.035H），靠数量而非尺寸成冠
      // L0/L1 卡尺寸按预览中的目标投影像素估算，避免高密纹理缩到很少像素时轮廓消失，
      // 同时控制 L1 每个枝梢的卡数和总面数。最终效果需结合当前视口和 mip/alpha 表现检查。
      const cardSize = (L1 ? (Pf.oak ? 0.097 : Pf.street ? 0.110 : 0.105)
        : (Pf.birch ? 0.030 : 0.038)) * H;   // L0 卡尺寸保持投影像素下限；团块感靠缩小挂点范围和减少交叉面解决
      const Rh = Pf.birch ? 0.017 * H : Pf.clusterR * H * 0.74;   // 白桦叶紧贴枝梢，避免悬空离枝
      const Ry = (Pf.birch ? 0.85 : 0.60) * Rh;

      const perTipBase = Math.round(15800 / Math.max(1, nodes.length) / 6.2);
      const perTip = L1 ? (Pf.birch ? 4 : 5) : (Pf.birch ? 3 : Math.max(Pf.oak ? 9 : 10, Math.round(perTipBase * (Pf.cards / 26))));   // L1 卡变大 4 倍 ⇒ 每梢卡数减半，覆盖不炸、tri 下降
      // 橡树 L0 的叶只挂四级末梢，粗枝上的零星卡全部删除。
      const fineNodes = Pf.oak && !L1 ? nodes.filter((n) => n.fine) : nodes;
      const oakTwigCount = Pf.oak && !L1
        ? fineNodes.reduce((a, n) => a + ((n.twigs && n.twigs.length) || 1), 0) : 0;
      const perTwig = Math.max(3, Math.round(24000 / Math.max(1, oakTwigCount)));
      for (const tip of (Pf.birch ? [] : fineNodes)) {
        const cy = Pf.birch ? tip.y : (tip.y + 0.30 * Ry);
        const taper = cy > 0.60 * H ? Math.max(0.55, 1 - 1.2 * (cy - 0.60 * H) / H) : 1.0;
        const az = Math.atan2(tip.z, tip.x);
        const lobeK = Pf.oak ? 0.62 + 0.40 * (0.5 + 0.5 * Math.sin(az * 3 + 1.3))
          : Pf.street ? 0.66 + 0.34 * (0.5 + 0.5 * Math.sin(az * 2 + 0.9)) : 1;
        const Rhi = Rh * taper * lobeK, RhYi = Ry * taper * lobeK;
        // 夏栎 L0：叶沿 L5 小枝段分布，叶基紧贴小枝，冠层由 24k 小枝卡而非大球拼成。
        if (Pf.oak && !L1) {
          oakTop.cardSize = [0.02337 * H, 0.02337 * H * 0.78];
          const twigsHere = tip.twigs && tip.twigs.length
            ? tip.twigs
            : [[{ x: tip.x, y: tip.y, z: tip.z }, { x: tip.x, y: tip.y, z: tip.z }]];
          for (const [ta, tb] of twigsHere) {
            const n = Math.max(2, Math.round(perTwig * (0.85 + 0.30 * rnd())));
            for (let i = 0; i < n; i++) {
              const anchor = lerp(ta, tb, 0.12 + 0.88 * rnd());
              if (anchor.y < 0.34 * H) continue;   // 叶不压到 0.30H 以下，冠底保持清晰
              const off = H * (0.002 + 0.019 * Math.cbrt(rnd()));   // 叶基离小枝 ≤0.021H（20 m 树 0.42 m）
              const u = rnd() * 2 - 1;
              const th = rnd() * Math.PI * 2;
              const ring = Math.sqrt(Math.max(0, 1 - u * u));
              const base = {
                x: anchor.x + Math.cos(th) * ring * off,
                y: anchor.y + u * off * 0.7,
                z: anchor.z + Math.sin(th) * ring * off,
              };
              oakTop.leafBaseMaxTwig = Math.max(oakTop.leafBaseMaxTwig, off);
              oakTop.tipClusterRadius = Math.max(oakTop.tipClusterRadius,
                Math.hypot(base.x - tip.x, base.y - tip.y, base.z - tip.z));
              // 叶面朝外上：长轴为径向向下垂，切线取负号使 cross(S,D) 指向外上方。
              let radial = V.norm({ x: base.x, y: 0, z: base.z });
              if (V.len(radial) < 1e-4) radial = { x: Math.cos(th), y: 0, z: Math.sin(th) };
              let tangent = V.cross({ x: 0, y: 1, z: 0 }, radial);
              if (V.len(tangent) < 1e-4) tangent = V.cross(radial, { x: 1, y: 0, z: 0 });
              tangent = V.norm(tangent);
              const dist = Math.hypot(base.x, base.z) / Math.max(1e-6, Rmax);
              const droopDeg = 10 + 25 * Math.min(1, dist);
              const droop = droopDeg * Math.PI / 180;
              const dir0 = V.norm(V.add(V.mul(radial, Math.cos(droop)), { x: 0, y: -Math.sin(droop), z: 0 }));
              const side0 = V.norm(V.mul(tangent, -1));
              // 每卡 pitch / yaw / roll 各 ±28° 抖动，打散表面平行刷痕。
              const jit = () => (rnd() - 0.5) * 2 * 28 * Math.PI / 180;
              const jp = jit(), jy = jit(), jr = jit();
              const rollAxis = V.cross(side0, dir0);
              const dir = V.norm(V.add(dir0, V.add(V.mul(side0, jy), V.mul(rollAxis, jp))));
              let side = V.add(side0, V.mul(V.cross(dir, side0), jr));
              const sd = side.x * dir.x + side.y * dir.y + side.z * dir.z;
              side = V.norm(V.sub(side, V.mul(dir, sd)));
              const nn = V.norm(V.cross(side, dir));
              const light = V.norm({ x: 0.45, y: 0.8, z: 0.35 });
              const lit = Math.max(0, nn.x * light.x + nn.y * light.y + nn.z * light.z);
              // 受光面只提明度、不改色相，保住冠内 28–60° 的冷暖跨度。
              const baseCol = leafColorFor(dist, (base.y / H - Pf.base) / Math.max(1e-6, 1 - Pf.base), HUE_JIT * hueHash(base.x, base.z), hueCoherence(base.x, base.z), true);
              const col = shade(baseCol, 1.05 + 0.18 * lit + 0.06 * (1 - dist));
              normalOutwardSum += nn.x * radial.x + nn.z * radial.z;
              droopSum += droopDeg;
              jitterSum += Math.acos(Math.max(-1, Math.min(1, dir.x * dir0.x + dir.y * dir0.y + dir.z * dir0.z))) * 180 / Math.PI;
              cardCount++;
              oakTop.leafBaseMinY = Math.min(oakTop.leafBaseMinY, base.y);
              const scaleJ = 0.80 + 0.45 * rnd();
              const flipU = rnd() < 0.5;
              const sz = 0.02337 * H * (0.90 + 0.20 * rnd()) * scaleJ;
              if (flipU) mirrorCount++;
              scaleSum += scaleJ;
              scaleSqSum += scaleJ * scaleJ;
              addSingleLeafCard(leafB, base, dir, side, sz, col, rnd, 0.78, flipU);
            }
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
          const bandW = vy < 0.40 ? 0.55 : (Pf.street ? 0.68 : 1.0);   // 香樟留出枝间空隙，不成实心球壳
          if (!Pf.birch && rnd() > bandW) continue;
          const dist = Math.hypot(px, pz) / Math.max(1e-6, Rmax);
          if (Pf.oak && dist < 0.30 && rnd() < 0.55) continue;   // 橡树内膛留空
          if (Pf.street && dist < 0.42 && rnd() < 0.45) continue;   // 香樟冠内透出主枝
          // 香樟冠顶少量铜红嫩叶：参考图的点缀，不参与整体色相分层。
          const tender = Pf.street && !L1 && vy > 0.86 && rnd() < 0.015;
          const col = tender ? { r: 0.55, g: 0.26, b: 0.11 }
            : leafColorFor(dist, (py / H - Pf.base) / Math.max(1e-6, 1 - Pf.base), HUE_JIT * hueHash(px, pz), hueCoherence(px, pz), Pf.birch);
          const nDir = V.norm({ x: px - tip.x, y: (py - cy) * 1.2, z: pz - tip.z });
          addStarCard(leafB, { x: px, y: py, z: pz },
            cardSize * (0.85 + 0.35 * rnd()),
            tender ? () => [col, col, col, col]
              : () => cardColors(dist, (py / H - Pf.base) / Math.max(1e-6, 1 - Pf.base), HUE_JIT * hueHash(px, pz), hueCoherence(px, pz), Pf.birch),
            rnd, (L1 ? 1 : Pf.oak ? 2 : 3), nDir, null, Pf.birch);   // 橡树 2 面交叉，减少同一张卡复制出的团块感
        }
      }

      if (Pf.oak && !L1) {
        oakTop.leafNormalOutward = cardCount ? normalOutwardSum / cardCount : 0;
        oakTop.leafDroopDeg = cardCount ? droopSum / cardCount : 0;
        oakTop.leafJitterDeg = cardCount ? jitterSum / cardCount : 0;
        oakTop.uvMirrorShare = cardCount ? mirrorCount / cardCount : 0;
        const meanScale = cardCount ? scaleSum / cardCount : 0;
        oakTop.leafScaleJitter = Math.sqrt(Math.max(0, (cardCount ? scaleSqSum / cardCount : 0) - meanScale * meanScale));
        oakTop.lowLeafCards = 0;
      }

      // ---- 生成端归一（三步；保持模型比例，不通过非等比拉伸修形）
      // 橡树 L0 已在最终冠坐标里生成，跳过叶片极值归一；其它树种/橡树 L1 保持原逻辑。
      let crownRadiusH = 0;
      if (Pf.oak && !L1) {
        crownRadiusH = Rmax;
        leaderDiameter = 0.025 * H;
        oakTop.clusterRadius = oakClusterAuthored;
      } else {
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
        if (Pf.oak) {
          leaderDiameter = 2 * 0.0112 * H * (leaderWeightSum / (Pf.leaders || 5)) * s;
          oakTop.clusterRadius = oakClusterAuthored * s;
        }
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

        // 橡树 L0 的整冠归一会把已写好的叶片尺寸一起压小；叶基不动，只把叶片局部偏移按逆缩放还原。
        if (Pf.oak && !L1) {
          const invS = 1 / s;
          const invK = 1 / kyAll;
          for (let i = 0; i < lp.length; i += 18) {
            const bx = (lp[i] + lp[i + 3]) * 0.5;
            const by = (lp[i + 1] + lp[i + 4]) * 0.5;
            const bz = (lp[i + 2] + lp[i + 5]) * 0.5;
            for (let j = 0; j < 18; j += 3) {
              lp[i + j] = bx + (lp[i + j] - bx) * invS;
              lp[i + j + 1] = by + (lp[i + j + 1] - by) * invK;
              lp[i + j + 2] = bz + (lp[i + j + 2] - bz) * invS;
            }
            const e1 = { x: lp[i + 3] - lp[i], y: lp[i + 4] - lp[i + 1], z: lp[i + 5] - lp[i + 2] };
            const e2 = { x: lp[i + 15] - lp[i], y: lp[i + 16] - lp[i + 1], z: lp[i + 17] - lp[i + 2] };
            const nn = V.norm(V.cross(e1, e2));
            for (let j = 0; j < 18; j += 3) {
              ln[i + j] = nn.x;
              ln[i + j + 1] = nn.y;
              ln[i + j + 2] = nn.z;
            }
          }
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
        leaderDiameter,
        oakTopology: Pf.oak && !L1 ? oakTop : undefined,
        tris: (barkB.pos.length + leafB.pos.length) / 9,
      };
    }

    return { build, buildLegacyProxy, PROFILES };
  }

  global.DioramaCrown = { create };
})(typeof window !== 'undefined' ? window : globalThis);
