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
        // 夏栎参考图：冠径≈树高（ratio 1.00）、主干胸径 1.0 m。
        // fork 是生成空间值：经 kyTop*ky 归一后落在可见的 0.325H 分枝高。
        id: 'oak', ratio: 1.00, base: 0.325, fork: 0.42,
        tiers: [0.20, 0.46, 0.68], topY: 0.90,
        clusterR: 0.095, cards: 18, crook: 1.0, trunk: 1.0, oak: true,
        leaders: 4,   // 3–4 根，防止 6.5 m 分叉处多管穿模鼓包
      },
      // 香樟（tree-02B）：枝下高更低（参考实测 ~0.34）、分叉对称、叶更密
      {
        id: 'camphor', ratio: 0.62, base: 0.28, fork: 0.34,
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

    // 夏栎主枝方位：参考图要求“数条粗大主枝、略不对称”，不能四向 90° 等分。
    // 每个 variant 用不等距方位表；角度再叠加很小的抖动，避免完全复制同一骨架。
    const OAK_AZIMUTH_OFFSETS = [
      [0, 72, 167, 251],
      [0, 95, 205, 289],
      [0, 63, 148, 268],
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
      // 叶片独立随机流：增删叶卡/叶序时不再改变枝干几何。
      const leafSeed = ((opts && opts.seed != null ? Number(opts.seed) : 1) ^ 0x9e3779b9) >>> 0;
      const leafRnd = global.DioramaTreePrng
        ? global.DioramaTreePrng.makeRng(leafSeed)
        : rnd;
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
        leaderAngles: [], childAngles: [], archCount: 0,
        coarseLeafCards: 0, clusterRadius: 0, cardSize: [0, 0],
        leafNormalOutward: 0, leafDroopDeg: 0, leafBaseMinY: Infinity,
        forkY: 0, H: 0, leaderStartSpread: 0, lowLeafCards: 0,
        leaderAzimuths: [], leaderReaches: [], leafJitterDeg: 0, leafClampEnabled: false,
        leaderTopRatio: 0, archTipYRatio: 0, clusterScatterShare: 0.20,
        uvMirrorShare: 0, leafScaleJitter: 0,
        topClusterPatchRemoved: true,
        archTertiaryTips: 0, archTipCards: 0, archTertiaryTipYRatio: 0, archTipClusterRadius: 0,
      };
      const leaderStartYs = [];
      let normalOutwardSum = 0, droopSum = 0, cardCount = 0, jitterSum = 0;
      let mirrorCount = 0, scaleSum = 0, scaleSqSum = 0;

      const forkY = H * (Pf.fork + 0.02 * (rnd() - 0.5));
      oakTop.forkY = forkY;
      oakTop.H = H;
      const leanDir = rnd() * Math.PI * 2;
      const leanAmt = Pf.street ? H * 0.006 * (0.6 + 0.8 * rnd()) : H * 0.05 * (0.6 + 0.8 * rnd());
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

      // ---- 香樟 A 方案骨架：单独入口，不复用橡树的 monopodial/open 拓扑。
      // 只出树干/枝条；叶卡等结构门通过后再挂。
      if (Pf.street && opts && opts.camphorSkeleton) {
        if (!global.DioramaCamphorSkeleton) throw new Error('tree-crown: load tree-camphor-skeleton.js first');
        const ir = global.DioramaCamphorSkeleton.build({
          height: H,
          variant: variant === undefined ? 0 : variant,
          seed: opts.seed == null ? 7 : opts.seed,
        });
        global.DioramaTreeSkeleton.validateTreeIR(ir);
        const wantPart = !!(opts && opts.branchPart);
        const partRoot = wantPart
          ? (ir.axes.find((a) => a.isPrimary) || ir.axes.find((a) => a.order === 1))
          : null;
        const partIds = new Set();
        if (partRoot) {
          partIds.add(partRoot.id);
          let grew = true;
          while (grew) {
            grew = false;
            for (const a of ir.axes) {
              if (a.parentId && partIds.has(a.parentId) && !partIds.has(a.id)) {
                partIds.add(a.id);
                grew = true;
              }
            }
          }
        }
        const partBarkB = partRoot ? new Builder() : null;
        const partLeafB = partRoot ? new Builder() : null;
        const partPetioleB = partRoot ? new Builder() : null;
        let leafCardCount = 0;
        const partLeafAnchors = [];
        const partAttachments = [];
        // 近景子树的根轴从父轴节点发出；补一小段父轴，避免特写里
        // 第一段枝干看起来悬空。
        if (partRoot && partRoot.parentId) {
          const parent = ir.axes.find((a) => a.id === partRoot.parentId);
          if (parent) {
            const pn = parent.nodes.reduce((best, n) =>
              Math.abs(n.t - partRoot.originNodeT) < Math.abs(best.t - partRoot.originNodeT) ? n : best
            );
            const r0 = partRoot.nodes[0] ? partRoot.nodes[0].pos : pn.pos;
            const gap = Math.hypot(r0.x - pn.pos.x, r0.y - pn.pos.y, r0.z - pn.pos.z);
            if (gap > 1e-4) {
              addTube(partBarkB, [pn.pos, r0], [pn.radius * 0.98, partRoot.r0], SIDES_TRUNK,
                (t) => shade(barkBase, 0.72 + 0.20 * t));
            }
          }
        }
        let maxR = 0;
        for (const axis of ir.axes) {
          // L1 只保留主干/一级/二级，细枝交给叶团代理。
          if (L1 && axis.order > 2) continue;
          const pts = axis.nodes.map((n) => n.pos);
          const radii = axis.nodes.map((n) => n.radius);
          const axisSides = axis.order === 0 ? SIDES_TRUNK
            : axis.order === 1 ? SIDES_LEADER
              : axis.order === 2 ? 5 : 3;
          addTube(barkB, pts, radii, axisSides,
            (t) => shade(barkBase, 0.74 + 0.22 * t));
          if (partIds.has(axis.id)) {
            addTube(partBarkB, pts, radii, axisSides,
              (t) => shade(barkBase, 0.74 + 0.22 * t));
          }
          if (axis.order === 0) {
            const b = axis.nodes[0].pos;
            addTube(barkB, [
              { x: b.x, y: 0, z: b.z },
              { x: b.x, y: H * 0.045, z: b.z },
            ], [axis.r0 * 1.28, axis.r0 * 1.04], SIDES_TRUNK,
              (t) => shade(barkBase, 0.70 + 0.16 * t));
          }
          if (axis.order === 1) {
            const o = axis.origin;
            const d = axis.dir;
            const collarLen = Math.min(0.55, axis.length * 0.07);
            addTube(barkB, [
              { x: o.x, y: o.y, z: o.z },
              { x: o.x + d.x * collarLen, y: o.y + d.y * collarLen, z: o.z + d.z * collarLen },
            ], [axis.r0 * 1.22, axis.r0 * 1.02], SIDES_LEADER,
              (t) => shade(barkBase, 0.76 + 0.14 * t));
          }
          for (const n of axis.nodes) maxR = Math.max(maxR, Math.hypot(n.pos.x, n.pos.z));
        }
        // L1 香樟代理：保留半合轴主骨架 + 枝端叶团，不跑全量单片叶。
        if (L1) {
          for (const axis of ir.axes) {
            if (axis.order < 1 || axis.order > 2 || !axis.nodes.length) continue;
            const tip = axis.nodes[axis.nodes.length - 1];
            const nOut = V.norm({ x: tip.pos.x, y: 0.55, z: tip.pos.z });
            addStarCard(
              leafB, tip.pos, H * (0.08 + 0.025 * rnd()),
              () => shade(leafBase, 1.02 + 0.20 * rnd()),
              rnd, 3, nOut, axis.dir, true, 20 * Math.PI / 180,
            );
          }
          return {
            leafInnerFrac: 0,
            leafMaterial: 'crownleaf',
            bark: barkB.geometry(),
            leaf: leafB.geometry(),
            height: H,
            crownRadius: maxR,
            leaderDiameter: 0,
            oakTopology: undefined,
            tris: (barkB.pos.length + leafB.pos.length) / 9,
          };
        }

        // 香樟 L0 叶：沿真实主枝/侧枝表面按 2/5 叶序挂单片叶。
        // 近景 branchPart 后续复用同一套着生规则；这里先完成整树冠层。
        if (opts && opts.camphorLeaf) {
          for (const axis of ir.axes) {
            if (axis.order === 0 || !axis.nodes || axis.nodes.length < 2) continue;
            const phase = rnd() * Math.PI * 2;
            let serial = 0;
            for (let i = 0; i < axis.nodes.length - 1; i++) {
              const n0 = axis.nodes[i], n1 = axis.nodes[i + 1];
              const p0 = n0.pos, p1 = n1.pos;
              let tx = p1.x - p0.x, ty = p1.y - p0.y, tz = p1.z - p0.z;
              const segLen = Math.hypot(tx, ty, tz);
              if (segLen < 1e-4) continue;
              tx /= segLen; ty /= segLen; tz /= segLen;
              const step = axis.order === 1 ? H * 0.0014 : axis.order === 2 ? H * 0.0008 : H * 0.0005;
              const nLeaf = Math.max(1, Math.min(axis.order <= 1 ? 24 : 20, Math.round(segLen / step)));
              for (let k = 0; k < nLeaf; k++) {
                const f = (k + 0.5) / nLeaf;
                const px = p0.x + (p1.x - p0.x) * f;
                const py = p0.y + (p1.y - p0.y) * f;
                const pz = p0.z + (p1.z - p0.z) * f;
                const rr = Math.max(0.004, n0.radius + (n1.radius - n0.radius) * f);
                let ux = -tz, uy = 0, uz = tx;
                let ul = Math.hypot(ux, uy, uz);
                if (ul < 1e-4) { ux = 1; uy = 0; uz = 0; ul = 1; }
                ux /= ul; uz /= ul;
                const vx = ty * uz - tz * uy;
                const vy = tz * ux - tx * uz;
                const vz = tx * uy - ty * ux;
                const theta = phase + serial * (2 / 5) * Math.PI * 2;
                const ct = Math.cos(theta), st = Math.sin(theta);
                const rx = ux * ct + vx * st;
                const ry = uy * ct + vy * st;
                const rz = uz * ct + vz * st;
                const surface = { x: px + rx * rr, y: py + ry * rr, z: pz + rz * rr };
                const petLen = H * (0.0030 + 0.0012 * rnd());
                let dx = rx * 0.86;
                let dy = ry * 0.86 + 0.28;
                let dz = rz * 0.86;
                const dl = Math.hypot(dx, dy, dz) || 1;
                dx /= dl; dy /= dl; dz /= dl;
                const base = { x: surface.x + dx * petLen, y: surface.y + dy * petLen, z: surface.z + dz * petLen };
                let nx = rx * 0.72, ny = ry * 0.72 + 0.48, nz = rz * 0.72;
                const nd = nx * dx + ny * dy + nz * dz;
                nx -= dx * nd; ny -= dy * nd; nz -= dz * nd;
                let nl = Math.hypot(nx, ny, nz);
                if (nl < 1e-4) { nx = -dz; ny = 0.35; nz = dx; nl = Math.hypot(nx, ny, nz) || 1; }
                nx /= nl; ny /= nl; nz /= nl;
                let sx = dy * nz - dz * ny;
                let sy = dz * nx - dx * nz;
                let sz = dx * ny - dy * nx;
                const sl = Math.hypot(sx, sy, sz) || 1;
                sx /= sl; sy /= sl; sz /= sl;
                const lw = H * 0.0045, lh = H * 0.0035;
                const a = { x: base.x - sx * lw * 0.5, y: base.y - sy * lw * 0.5, z: base.z - sz * lw * 0.5 };
                const b2 = { x: base.x + sx * lw * 0.5, y: base.y + sy * lw * 0.5, z: base.z + sz * lw * 0.5 };
                const c2 = { x: base.x + sx * lw * 0.5 + dx * lh, y: base.y + sy * lw * 0.5 + dy * lh, z: base.z + sz * lw * 0.5 + dz * lh };
                const d = { x: base.x - sx * lw * 0.5 + dx * lh, y: base.y - sy * lw * 0.5 + dy * lh, z: base.z - sz * lw * 0.5 + dz * lh };
                // 整树 L0 用叶团卡，保证冠层覆盖；近景 branchPart 仍用单片叶 + 叶柄。
                const col = shade(leafBase, 1.05 + 0.25 * rnd());
                const cardN = V.norm({ x: surface.x, y: 0.55, z: surface.z });
                // 叶团卡不要贴着枝线排；绕枝做小幅偏心，形成有厚度的冠层。
                const ca = rnd() * Math.PI * 2;
                const off = H * (0.012 + 0.012 * rnd());
                const cardC = {
                  x: base.x + Math.cos(ca) * off,
                  y: base.y + (rnd() - 0.5) * off * 0.8,
                  z: base.z + Math.sin(ca) * off,
                };
                leafCardCount++;
                addStarCard(
                  leafB, cardC, H * (0.055 + 0.025 * rnd()),
                  () => shade(leafBase, 1.02 + 0.22 * rnd()),
                  rnd, 3, cardN, axis.dir, true, 20 * Math.PI / 180,
                );
                if (partIds.has(axis.id)) {
                  partLeafB.quad(a, b2, c2, d, { x: nx, y: ny, z: nz }, { x: nx, y: ny, z: nz }, { x: nx, y: ny, z: nz }, { x: nx, y: ny, z: nz }, col, col, col, col, [0, 0, 1, 0, 1, 1, 0, 1]);
                  const pcol = shade({ r: 0.52, g: 0.42, b: 0.28 }, 0.90 + 0.10 * rnd());
                  addTube(partPetioleB, [surface, base], [H * 0.00065, H * 0.00040], 3, () => pcol);
                  partLeafAnchors.push(base);
                  partAttachments.push({
                    axisId: axis.id,
                    axisOrder: axis.order,
                    axisPoint: { x: px, y: py, z: pz },
                    surfaceRadius: rr,
                    surface: { x: surface.x, y: surface.y, z: surface.z },
                    leafBase: { x: base.x, y: base.y, z: base.z },
                    petioleStart: { x: surface.x, y: surface.y, z: surface.z },
                    petioleEnd: { x: base.x, y: base.y, z: base.z },
                  });
                }
                serial++;
              }
            }
          }
        }
        // 让近景 branch inset 与整树共用同一批叶序着生点。
        // 香樟取子树中段叶片，避免镜头落到最外围孤叶上。
        // 特写焦点放在叶基—叶柄—枝面的连接处，而不是叶片中段。
        const focusAttachment = partAttachments.length
          ? partAttachments[Math.floor(partAttachments.length * 0.5)]
          : null;
        const partFocusPoint = focusAttachment
          ? {
            x: (focusAttachment.surface.x + focusAttachment.leafBase.x) * 0.5,
            y: (focusAttachment.surface.y + focusAttachment.leafBase.y) * 0.5,
            z: (focusAttachment.surface.z + focusAttachment.leafBase.z) * 0.5,
          }
          : (partLeafAnchors.length ? partLeafAnchors[Math.floor(partLeafAnchors.length * 0.5)] : null);
        return {
          leafInnerFrac: 0,
          leafMaterial: 'crownleaf',
          branchPart: partRoot ? {
            axisId: partRoot.id,
            focus: partFocusPoint ? { x: partFocusPoint.x, y: partFocusPoint.y, z: partFocusPoint.z } : undefined,
            axisIds: [...partIds],
            attachments: partAttachments,
            bark: partBarkB.geometry(),
            petiole: partPetioleB?.geometry(),
            leaf: partLeafB.geometry(),
          } : undefined,
          bark: barkB.geometry(),
          leaf: leafB.geometry(),
          height: H,
          crownRadius: maxR,
          leaderDiameter: 0,
          oakTopology: undefined,
          stats: {
            axes: ir.axes.length,
            primaryAxes: ir.axes.filter((a) => a.isPrimary || a.order === 1).length,
            leafCards: leafCardCount,
            leafAttachments: partAttachments.length,
          },
          tris: (barkB.pos.length + leafB.pos.length) / 9,
        };
      }

      // ---- 新橡树骨架（Task 3B）：只走显式 opt-in，避免默认路径回归。
      // 输出仍然是 {bark, leaf, height, crownRadius, tris}，叶卡故意为空；
      // 这套骨架只用于骨架验收，不参与正式叶冠。
      if (Pf.oak && !L1 && opts && opts.oakSkeleton) {
        if (!global.DioramaTreeSkeleton) throw new Error('tree-crown: load tree-skeleton.js first');
        const ir = global.DioramaTreeSkeleton.buildOakSkeleton({
          height: H,
          variant: variant === undefined ? 0 : variant,
          seed: opts.seed == null ? 7 : opts.seed,
          form: opts.oakForm || 'monopodial',
        });
        global.DioramaTreeSkeleton.validateTreeIR(ir);
        const wantPart = !!(opts && opts.branchPart);
        const partRoot = wantPart
          ? (ir.axes.find((a) => a.order === 1 && !a.isLeader) || ir.axes.find((a) => a.order === 1))
          : null;
        const partIds = new Set();
        if (partRoot) {
          partIds.add(partRoot.id);
          let grew = true;
          while (grew) {
            grew = false;
            for (const a of ir.axes) {
              if (a.parentId && partIds.has(a.parentId) && !partIds.has(a.id)) {
                partIds.add(a.id);
                grew = true;
              }
            }
          }
        }
        const partBarkB = partRoot ? new Builder() : null;
        const partLeafB = partRoot ? new Builder() : null;
        let leafCardCount = 0;
        const partLeafAnchors = [];
        const partAttachments = [];
        let maxR = 0;
        for (const axis of ir.axes) {
          const pts = axis.nodes.map((n) => n.pos);
          const radii = axis.nodes.map((n) => n.radius);
          // 枝级越低，截面边数越少：细枝用 3 边，把 tri 留给枝网密度而不是圆柱精度。
          // oakSides 仅供预算探测脚本覆盖，默认仍用下面的分级值。
          const os = (opts && opts.oakSides) || {};
          const axisSides = os[axis.order]
            || (axis.order === 0
              ? SIDES_TRUNK
              : axis.order === 1
                ? SIDES_LEADER
                : axis.order === 2
                  ? 5
                  : 3);
          addTube(barkB, pts, radii, axisSides,
            (t) => shade(barkBase, 0.72 + 0.24 * t));
          if (partIds.has(axis.id)) {
            addTube(partBarkB, pts, radii, axisSides,
              (t) => shade(barkBase, 0.72 + 0.24 * t));
          }
          // 基部膨大：短锥叠在主干根部，避免笔直圆柱直接插地。
          if (axis.order === 0) {
            const b = axis.nodes[0].pos;
            addTube(barkB, [
              { x: b.x, y: 0, z: b.z },
              { x: b.x, y: H * 0.055, z: b.z },
            ], [axis.r0 * 1.55, axis.r0 * 1.04], SIDES_TRUNK,
              (t) => shade(barkBase, 0.68 + 0.18 * t));
            if (partIds.has(axis.id)) {
              addTube(partBarkB, [
                { x: b.x, y: 0, z: b.z },
                { x: b.x, y: H * 0.055, z: b.z },
              ], [axis.r0 * 1.55, axis.r0 * 1.04], SIDES_TRUNK,
                (t) => shade(barkBase, 0.68 + 0.18 * t));
            }
          }
          // 枝领：一级枝基部一小段加粗，模拟树干与主枝的膨大过渡。
          if (axis.order === 1) {
            const o = axis.origin;
            const d = axis.dir;
            const collarLen = Math.min(1.1, axis.length * 0.11);
            addTube(barkB, [
              { x: o.x, y: o.y, z: o.z },
              { x: o.x + d.x * collarLen, y: o.y + d.y * collarLen, z: o.z + d.z * collarLen },
            ], [axis.r0 * 1.65, axis.r0 * 1.05], SIDES_LEADER,
              (t) => shade(barkBase, 0.74 + 0.16 * t));
            if (partIds.has(axis.id)) {
              addTube(partBarkB, [
                { x: o.x, y: o.y, z: o.z },
                { x: o.x + d.x * collarLen, y: o.y + d.y * collarLen, z: o.z + d.z * collarLen },
              ], [axis.r0 * 1.65, axis.r0 * 1.05], SIDES_LEADER,
                (t) => shade(barkBase, 0.74 + 0.16 * t));
            }
          }
          for (const n of axis.nodes) maxR = Math.max(maxR, Math.hypot(n.pos.x, n.pos.z));
        }
        // V34 叶簇：一主一次两个大团；大团内部镂空，大开口保留透枝和后置层。
        if (opts && opts.oakLeaf) {
          const rnd = leafRnd;
          const lowerPrimary = ir.axes
            .filter((a) => a.order === 1 && a.originNodeT < 0.55)
            .sort((a, b) => b.r0 * b.length - a.r0 * a.length);
          const mainId = lowerPrimary[0] ? lowerPrimary[0].id : null;
          const secondId = lowerPrimary[1] ? lowerPrimary[1].id : null;
          const isOpen = ir.form === 'open';
          const isHybrid = !!(opts && opts.oakHybrid);
          const copyRange = (src, dst, from) => {
            const fromVertex = from / 3;
            for (const key of ['pos', 'nrm', 'col', 'uv']) {
              const start = key === 'uv' ? fromVertex * 2 : from;
              for (let i = start; i < src[key].length; i++) dst[key].push(src[key][i]);
            }
          };
          if (partRoot && partRoot.parentId) {
            const parent = ir.axes.find((a) => a.id === partRoot.parentId);
            if (parent) {
              const pn = parent.nodes.reduce((best, n) =>
                Math.abs(n.t - partRoot.originNodeT) < Math.abs(best.t - partRoot.originNodeT) ? n : best
              );
              const stub = parent.nodes.filter((n) => Math.abs(n.t - pn.t) <= 0.045);
              if (stub.length >= 2) {
                addTube(partBarkB, stub.map((n) => n.pos), stub.map((n) => n.radius), SIDES_TRUNK,
                  (t) => shade(barkBase, 0.72 + 0.20 * t));
              }
            }
          }
          const SECTORS = 8;
          const bucketCards = new Map();
          const bucketKey = (pos) => {
            const yy = pos.y / H;
            if (yy < 0.40 || yy > 0.95) return null;
            const band = yy < 0.68 ? 'mid' : 'upper';
            const az = Math.atan2(pos.z, pos.x);
            const sector = Math.floor((az + Math.PI) / (Math.PI * 2) * SECTORS) % SECTORS;
            return `${sector}:${band}`;
          };

          // 近景：沿真实小枝表面按 2/5 叶序生成单片叶 + 叶柄。
          // 不再从枝节点周围随机采样叶基，也不共享全局 outward 朝向。
          const addPhyllotaxisLeaves = (axis) => {
            const nodes = axis.nodes;
            if (!nodes || nodes.length < 2) return;
            let serial = 0;
            const phase = rnd() * Math.PI * 2;
            for (let i = 0; i < nodes.length - 1; i++) {
              const n0 = nodes[i], n1 = nodes[i + 1];
              const p0 = n0.pos, p1 = n1.pos;
              let tx = p1.x - p0.x, ty = p1.y - p0.y, tz = p1.z - p0.z;
              const segLen = Math.hypot(tx, ty, tz);
              if (segLen < 1e-4) continue;
              tx /= segLen; ty /= segLen; tz /= segLen;
              // 小枝越细，叶片越密；主枝只在中远段挂叶。
              const step = axis.order <= 1 ? H * 0.018 : axis.order === 2 ? H * 0.007 : H * 0.0045;
              const nLeaf = Math.max(1, Math.min(axis.order <= 1 ? 26 : 16, Math.round(segLen / step)));
              for (let k = 0; k < nLeaf; k++) {
                const f = (k + 0.5) / nLeaf;
                const px = p0.x + (p1.x - p0.x) * f;
                const py = p0.y + (p1.y - p0.y) * f;
                const pz = p0.z + (p1.z - p0.z) * f;
                const rr = Math.max(0.004, n0.radius + (n1.radius - n0.radius) * f);
                // 以切向为轴构建局部正交基。
                let ux = -tz, uy = 0, uz = tx;
                let ul = Math.hypot(ux, uy, uz);
                if (ul < 1e-4) { ux = 1; uy = 0; uz = 0; ul = 1; }
                ux /= ul; uz /= ul;
                const vx = ty * uz - tz * uy;
                const vy = tz * ux - tx * uz;
                const vz = tx * uy - ty * ux;
                const theta = phase + serial * (2 / 5) * Math.PI * 2;
                const ct = Math.cos(theta), st = Math.sin(theta);
                const rx = ux * ct + vx * st;
                const ry = uy * ct + vy * st;
                const rz = uz * ct + vz * st;
                const surface = { x: px + rx * rr, y: py + ry * rr, z: pz + rz * rr };
                const petLen = H * (0.0030 + 0.0012 * rnd());
                let dx = rx * 0.86;
                let dy = ry * 0.86 + 0.30;
                let dz = rz * 0.86;
                let dl = Math.hypot(dx, dy, dz) || 1;
                dx /= dl; dy /= dl; dz /= dl;
                const base = { x: surface.x + dx * petLen, y: surface.y + dy * petLen, z: surface.z + dz * petLen };
                // 叶面法线：外扩 + 轻微上扬，再对小枝叶柄方向正交化。
                let nx = rx * 0.72;
                let ny = ry * 0.72 + 0.48;
                let nz = rz * 0.72;
                const nd = nx * dx + ny * dy + nz * dz;
                nx -= dx * nd; ny -= dy * nd; nz -= dz * nd;
                let nl = Math.hypot(nx, ny, nz);
                if (nl < 1e-4) { nx = -dz; ny = 0.35; nz = dx; nl = Math.hypot(nx, ny, nz) || 1; }
                nx /= nl; ny /= nl; nz /= nl;
                let sx = dy * nz - dz * ny;
                let sy = dz * nx - dx * nz;
                let sz = dx * ny - dy * nx;
                const sl = Math.hypot(sx, sy, sz) || 1;
                sx /= sl; sy /= sl; sz /= sl;
                const lw = H * 0.006, lh = H * 0.006;
                const a = { x: base.x - sx * lw * 0.5, y: base.y - sy * lw * 0.5, z: base.z - sz * lw * 0.5 };
                const b2 = { x: base.x + sx * lw * 0.5, y: base.y + sy * lw * 0.5, z: base.z + sz * lw * 0.5 };
                const c2 = { x: base.x + sx * lw * 0.5 + dx * lh, y: base.y + sy * lw * 0.5 + dy * lh, z: base.z + sz * lw * 0.5 + dz * lh };
                const d = { x: base.x - sx * lw * 0.5 + dx * lh, y: base.y - sy * lw * 0.5 + dy * lh, z: base.z - sz * lw * 0.5 + dz * lh };
                const col = shade(leafBase, 1.10 + 0.30 * rnd());
                partLeafB.quad(a, b2, c2, d, { x: nx, y: ny, z: nz }, { x: nx, y: ny, z: nz }, { x: nx, y: ny, z: nz }, { x: nx, y: ny, z: nz }, col, col, col, col, [0, 0, 1, 0, 1, 1, 0, 1]);
                const pcol = shade({ r: 0.40, g: 0.31, b: 0.24 }, 0.86 + 0.14 * rnd());
                addTube(partBarkB, [surface, base], [H * 0.00028, H * 0.00020], 3, () => pcol);
                partLeafAnchors.push(base);
                partAttachments.push({
                  axisId: axis.id,
                  axisOrder: axis.order,
                  axisPoint: { x: px, y: py, z: pz },
                  surfaceRadius: rr,
                  surface: { x: surface.x, y: surface.y, z: surface.z },
                  leafBase: { x: base.x, y: base.y, z: base.z },
                  petioleStart: { x: surface.x, y: surface.y, z: surface.z },
                  petioleEnd: { x: base.x, y: base.y, z: base.z },
                });
                serial++;
              }
            }
          };

          const addCluster = (anchorNode, axis, radius, count, kind, holeRate) => {
            const face = V.norm({ x: anchorNode.pos.x, y: 0, z: anchorNode.pos.z });
            const outward = V.len(face) > 1e-5 ? face : axis.dir;
            const zSign = rnd() < 0.5 ? -1 : 1;

            for (let k = 0; k < count; k++) {
              // 大团内部 10–18% 采样点跳过，透出枝干，不做实心黑块。
              if (holeRate && rnd() < holeRate) continue;
              const a = rnd() * Math.PI * 2;
              const rad = radius * Math.sqrt(rnd());
              const zPush = kind === 'main' || kind === 'large'
                ? zSign * (0.25 + 0.20 * rnd())
                : kind === 'back'
                  ? 0.8 + 0.7 * rnd()
                  : kind === 'small'
                    ? (rnd() - 0.5) * 0.15
                    : (rnd() - 0.5) * 0.25;
              const c = {
                x: anchorNode.pos.x + Math.cos(a) * rad + (rnd() - 0.5) * 0.24,
                y: anchorNode.pos.y + (rnd() - 0.5) * radius * 0.60,
                z: anchorNode.pos.z + Math.sin(a) * rad + zPush,
              };
              // 主 L0 保持 sprig 小枝卡；近景 branchPart 单独生成单片叶。
              const ny = 0.22 + 0.78 * Math.max(0, (c.y - H * 0.35) / (H * 0.50));
              const nOut = V.norm({ x: c.x, y: ny, z: c.z });
              leafCardCount++;
              addStarCard(
                leafB, c, H * (0.014 + 0.006 * rnd()) * (0.78 + 0.32 * radius),
                () => shade(leafBase, (isHybrid ? 1.30 : 1.10) + 0.30 * rnd()),
                rnd, 2, nOut, outward, true, 30 * Math.PI / 180,
              );

            }
            const bk = bucketKey(anchorNode.pos);
            if (bk) bucketCards.set(bk, (bucketCards.get(bk) || 0) + count);
          };

          const addLoose = (anchorNode, axis, radius) => {
            const face = V.norm({ x: anchorNode.pos.x, y: 0, z: anchorNode.pos.z });
            const outward = V.len(face) > 1e-5 ? face : axis.dir;
            const groups = 5 + Math.round(7 * rnd());
            for (let g = 0; g < groups; g++) {
              const a = rnd() * Math.PI * 2;
              const rad = radius * (1.00 + 0.20 * rnd());
              const n = 1 + Math.round(2 * rnd());
              for (let k = 0; k < n; k++) {
                const aa = a + (rnd() - 0.5) * 0.4;
                const lp = {
                  x: anchorNode.pos.x + Math.cos(aa) * rad,
                  y: anchorNode.pos.y + (rnd() - 0.5) * 0.55,
                  z: anchorNode.pos.z + Math.sin(aa) * rad,
                };
                const ly = 0.22 + 0.78 * Math.max(0, (lp.y - H * 0.35) / (H * 0.50));
                const ln = V.norm({ x: lp.x, y: ly, z: lp.z });
                leafCardCount++;
                addStarCard(
                  leafB, lp,
                  H * (0.007 + 0.005 * rnd()), () => shade(leafBase, 0.95 + 0.25 * rnd()),
                  rnd, 1, ln, outward, true, 30 * Math.PI / 180,
                );

              }
            }
          };

          for (const axis of ir.axes) {
            const isMain = axis.id === mainId;
            const isSecond = axis.id === secondId;
            let p = 0;
            if (isMain) p = 0.70;
            else if (isSecond) p = 0.55;
            else if (isOpen && (axis.isLeader || axis.isCentralArch || axis.isCentralUpper || axis.isUpperSupport || axis.isCrossLink)) p = 0.90;
            else if (axis.order === 1) p = isOpen ? 0.90 : 0.45;
            else if (axis.order === 2) p = isOpen ? 0.55 : 0.30;
            else if (axis.order === 3) p = isOpen ? 0.34 : 0.15;
            else if (axis.order === 4) p = isOpen ? 0.14 : 0.07;
            if (!p || rnd() > p) continue;

            // 主干旁二级枝留出 15% 空隙，避免叶子把主干中段裹死。
            const nearTrunk = axis.order === 2 && Math.hypot(axis.origin.x, axis.origin.z) < H * 0.12;
            if (nearTrunk && rnd() < 0.15) continue;

            const nodes = axis.nodes;
            const nearest = (t) => nodes.reduce((best, nd) =>
              Math.abs(nd.t - t) < Math.abs(best.t - t) ? nd : best
            );

            // 主/次大团各保留一处 15–35% 的连续开口。
            let gap = null;
            if (isMain || isSecond) {
              const g0 = 0.25 + 0.28 * rnd();
              gap = [g0, g0 + 0.15 + 0.20 * rnd()];
            }
            const inGap = (t) => gap && t > gap[0] && t < gap[1];

            const mediumTs = isMain
              ? [0.55, 0.66, 0.77, 0.88, 0.96].filter((t) => !inGap(t))
              : isSecond
                ? [0.55, 0.70, 0.85, 0.95].filter((t) => !inGap(t))
                 : isOpen && (axis.isLeader || axis.isCentralArch || axis.isCentralUpper || axis.isUpperSupport || axis.isCrossLink)
                  ? [0.30, 0.48, 0.64, 0.80, 0.94].filter((t) => !inGap(t))
                  : isOpen && axis.order === 1
                  ? [0.45, 0.65, 0.85].filter((t) => !inGap(t))
                  : axis.order === 2
                  // V36：二级枝沿枝段连续包叶，不再只在枝尖挂一团。
                  ? (isOpen ? [0.42, 0.56, 0.70, 0.84, 0.95] : [0.55, 0.65, 0.75, 0.85, 0.95]).filter((t) => !inGap(t))
                  : axis.order === 3 && isOpen
                    ? [0.48, 0.64, 0.80, 0.93].filter((t) => !inGap(t))
                    : [0.55 + 0.40 * rnd()];
            for (const t of mediumTs) {
              addCluster(nearest(t), axis, 0.50 + 0.50 * rnd(), 14 + Math.round(8 * rnd()), 'medium', 0);
            }
            if (isOpen && (axis.isLeader || axis.isCentralArch || axis.isCentralUpper || axis.isUpperSupport || axis.isCrossLink || axis.order === 1)) {
              // 顶梢/内拱枝末端强制一簇，避免出现完全光秃的“天线枝”。
              addCluster(nodes[nodes.length - 1], axis, 0.55 + 0.15 * rnd(), 8 + Math.round(5 * rnd()), 'medium', 0);
            }

            if (gap) {
              for (const t of [Math.max(0.22, gap[0] - 0.04), Math.min(0.98, gap[1] + 0.04)]) {
                addCluster(nearest(t), axis, 0.20 + 0.20 * rnd(), 4 + Math.round(3 * rnd()), 'small', 0);
              }
              // 开口内部不是黑洞：20% 概率留一小簇，另加后置层。
              const midT = (gap[0] + gap[1]) / 2;
              if (rnd() < 0.20) addCluster(nearest(midT), axis, 0.20 + 0.20 * rnd(), 3 + Math.round(2 * rnd()), 'small', 0);
              addCluster(nearest(Math.min(0.94, gap[1] + 0.06)), axis, 0.50 + 0.30 * rnd(), 6 + Math.round(4 * rnd()), 'back', 0);
              for (let q = 0; q < 2; q++) addCluster(nearest(Math.min(0.94, gap[1] + 0.06 + 0.03 * q)), axis, 0.20 + 0.18 * rnd(), 2 + Math.round(2 * rnd()), 'back', 0);
            }

            if (isMain || isSecond) {
              const t = gap && gap[1] > 0.75 ? 0.70 : 0.84 + 0.10 * rnd();
              const radius = isMain ? 1.30 + 0.30 * rnd() : 0.90 + 0.20 * rnd();
              const count = isMain ? 30 + Math.round(10 * rnd()) : 20 + Math.round(8 * rnd());
              addCluster(nearest(t), axis, radius, count, isMain ? 'main' : 'large', isMain ? 0.18 + 0.07 * rnd() : 0.10 + 0.05 * rnd());
              addLoose(nearest(t), axis, radius);
            }
          }

          // V48：所有高出冠层的高枝末端强制补一小簇，收掉“枯枝天线”。
          if (isOpen) {
            for (const axis of ir.axes) {
              if (axis.order < 2 || !axis.nodes.length) continue;
              const tip = axis.nodes[axis.nodes.length - 1];
              if (tip.pos.y > H * 0.66 && rnd() < 0.88) {
                addCluster(tip, axis, 0.22 + 0.14 * rnd(), 6 + Math.round(4 * rnd()), 'medium', 0);
              }
            }

            // V49：角向扇区 × 高度带的防碎底线。只从桶内已有枝的节点补簇，
            // 不向空气里种叶子；达到下限立即停止，保留原有的呼吸缝隙。
            const MIN_BUCKET_CARDS = 260;
            for (let sector = 0; sector < SECTORS; sector++) {
              for (const band of ['mid', 'upper']) {
                const key = `${sector}:${band}`;
                const have = bucketCards.get(key) || 0;
                if (have >= MIN_BUCKET_CARDS) continue;
                const y0 = band === 'mid' ? H * 0.40 : H * 0.68;
                const y1 = band === 'mid' ? H * 0.68 : H * 0.95;
                const candidates = [];
                for (const axis of ir.axes) {
                  if (axis.order < 2) continue;
                  for (let i = 0; i < axis.nodes.length; i++) {
                    const nd = axis.nodes[i];
                    if (nd.pos.y < y0 || nd.pos.y >= y1) continue;
                    const az = Math.atan2(nd.pos.z, nd.pos.x);
                    const sec = Math.floor((az + Math.PI) / (Math.PI * 2) * SECTORS) % SECTORS;
                    if (sec !== sector) continue;
                    candidates.push({ axis, node: nd, tip: i === axis.nodes.length - 1 });
                  }
                }
                if (!candidates.length) continue;
                // 优先末梢，其次较高节点；只用现有枝锚点。
                candidates.sort((a, b) => (b.tip ? 1 : 0) - (a.tip ? 1 : 0) || b.node.pos.y - a.node.pos.y);
                const pick = candidates[Math.floor(rnd() * Math.min(3, candidates.length))];
                const need = Math.min(22, MIN_BUCKET_CARDS - have);
                addCluster(pick.node, pick.axis, 0.28 + 0.14 * rnd(), Math.max(7, need), 'medium', 0);
              }
            }
          }

          // 混合冠：保留 open 的真实骨架，再按旧球冠的密度补一层
          // 沿枝锚定的叶团，重点补中上部和顶段，避免变成裸骨架。
          if (isHybrid && ir.form === 'open') {
            for (const axis of ir.axes) {
              if (axis.order < 2 || !axis.nodes.length) continue;
              for (const nd of axis.nodes) {
                const yy = nd.pos.y / H;
                if (yy < 0.28 || yy > 0.965) continue;
                const p = yy > 0.66 ? 0.62 : 0.30;
                if (rnd() > p) continue;
                const rad = yy > 0.66 ? 0.42 + 0.18 * rnd() : 0.30 + 0.16 * rnd();
                const count = yy > 0.66 ? 9 + Math.round(6 * rnd()) : 5 + Math.round(4 * rnd());
                addCluster(nd, axis, rad, count, 'medium', 0);
              }
            }
            // 顶段再补一圈短簇，专门拉高顶段叶片占比。
            for (const axis of ir.axes) {
              if (axis.order < 2 || !axis.nodes.length) continue;
              const tip = axis.nodes[axis.nodes.length - 1];
              if (tip.pos.y > H * 0.72 && rnd() < 0.85) {
                addCluster(tip, axis, 0.34 + 0.16 * rnd(), 8 + Math.round(5 * rnd()), 'medium', 0);
              }
            }
          }

          // 近景子树：在所有主轴/细枝生成后，沿真实小枝表面逐叶挂接。
          if (partRoot) {
            for (const axis of ir.axes) {
              if (partIds.has(axis.id)) addPhyllotaxisLeaves(axis);
            }
          }
        }

        const focusAxis = ir.axes.find((a) => a.order === 1 && !a.isLeader)
          || ir.axes.find((a) => a.order === 1);
        const focusNode = focusAxis
          ? focusAxis.nodes[Math.min(focusAxis.nodes.length - 1, Math.max(0, Math.floor(focusAxis.nodes.length * 0.55)))]
          : null;
        // 分枝特写需要一个“叶片—细枝”局部焦点，而不是整根主枝的
        // 包围盒中心；取子树里离主枝基部最远的叶片锚点，避免镜头
        // 又落回分叉中心的叶团上。
        const partRootPos = partRoot ? partRoot.nodes[0].pos : null;
        const partFocusPoint = partRootPos && partLeafAnchors.length
          ? partLeafAnchors.reduce((best, p) => {
              const bd = (best.x - partRootPos.x) ** 2 + (best.y - partRootPos.y) ** 2 + (best.z - partRootPos.z) ** 2;
              const pd = (p.x - partRootPos.x) ** 2 + (p.y - partRootPos.y) ** 2 + (p.z - partRootPos.z) ** 2;
              return pd > bd ? p : best;
            }, partLeafAnchors[0])
          : null;
        return {
          leafInnerFrac: 0,
          bark: barkB.geometry(),
          leaf: leafB.geometry(),
          height: H,
          crownRadius: maxR,
          leaderDiameter: 0,
          oakTopology: { skeleton: true, branchCount: ir.axes.length - 1, axes: ir.axes.length },
          stats: {
            axes: ir.axes.length,
            primaryAxes: ir.axes.filter((a) => a.isPrimary || a.order === 1).length,
            leafCards: leafCardCount,
            leafAttachments: partAttachments.length,
          },
          leafMaterial: 'oaksprig',
          branchFocus: focusNode ? { x: focusNode.pos.x, y: focusNode.pos.y, z: focusNode.pos.z } : undefined,
          branchPart: partRoot ? {
            axisId: partRoot.id,
            focus: partFocusPoint ? { x: partFocusPoint.x, y: partFocusPoint.y, z: partFocusPoint.z } : undefined,
            axisIds: [...partIds],
            attachments: partAttachments,
            bark: partBarkB.geometry(),
            leaf: partLeafB.geometry(),
          } : undefined,
          tris: (barkB.pos.length + leafB.pos.length) / 9,
        };
      }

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
          { x: lx * 0.16 + sX, y: H * 0.08, z: lz * 0.16 + sZ },
          { x: lx * 0.45 + sX * 0.6, y: H * 0.18, z: lz * 0.45 + sZ * 0.6 },
          { x: lx, y: forkY, z: lz },
        ], (Pf.oak
          ? [0.0978, 0.0730, 0.0552, 0.0421, 0.0244]   // 夏栎：归一后基部径≈1.7 m / 胸径≈1.15 m / 顶径≈0.5 m
          : [0.086, 0.074, 0.058, 0.043, 0.032].map((k) => k * tk)
        ).map((k) => k * H), SIDES_TRUNK,
        (t) => shade(barkBase, 0.78 + 0.22 * t));
        if (Pf.oak && !L1) {
          // 分叉节点包络：四根主枝起点统一锚定在主干顶端，消除台阶缺口。
          addTube(barkB, [
            { x: lx * 0.75, y: forkY - 0.012 * H, z: lz * 0.75 },
            { x: lx, y: forkY + 0.012 * H, z: lz },
          ], [0.0276 * H, 0.0244 * H], SIDES_TRUNK,
          (t) => shade(barkBase, 0.78 + 0.22 * t));
        }

        // ---- 主枝 → 二级枝 → 三级枝：每根枝独立采样方位/仰角/长度，不再投影到同一个包络面。
        // 参考 tree-02A 的三条要求（大枝屈曲、冠缘参差、枝干可见）都指向同一件事：
        // 枝梢不能都落在同一个椭球壳上，否则无论怎么调参都只是"球的变化"。
        const leaders = Pf.oak ? (Pf.leaders || 5) : (Pf.street ? 5 : 7);

        for (let i = 0; i < leaders; i++) {
          if (Pf.oak && !L1) {
            // 合轴骨架：4 主枝四向均匀放射，25–40° 斜向外上撑开横冠，0.45L/0.75L 处 Y 形二分。
            const azTable = OAK_AZIMUTH_OFFSETS[((variant | 0) % OAK_AZIMUTH_OFFSETS.length + OAK_AZIMUTH_OFFSETS.length) % OAK_AZIMUTH_OFFSETS.length];
            const ang = leanDir + (azTable[i % azTable.length] * Math.PI / 180) + (rnd() - 0.5) * 0.06;
            const startY = forkY + (rnd() - 0.5) * 0.006 * H;
            leaderStartYs.push(startY);
            const topY = H * (0.60 + 0.04 * rnd());
            oakTop.leaderTopRatio = topY / H;
            const reach = Rmax * (0.92 + 0.10 * rnd());
            oakTop.leaderAzimuths.push(((ang * 180 / Math.PI) % 360 + 360) % 360);
            oakTop.leaderReaches.push(reach);
            const baseX = lx * (startY / Math.max(1e-6, forkY));
            const baseZ = lz * (startY / Math.max(1e-6, forkY));
            const hx = Math.cos(ang), hz = Math.sin(ang);
            const rise = topY - startY;
            const crook = () => (rnd() - 0.5) * 0.10 * Pf.crook * H;
            const p0 = { x: baseX, y: startY, z: baseZ };
            const p1 = { x: baseX + hx * reach * 0.20 + crook(), y: startY + rise * 0.38, z: baseZ + hz * reach * 0.20 + crook() };
            const p2 = { x: baseX + hx * reach * 0.60 + crook(), y: startY + rise * 0.70, z: baseZ + hz * reach * 0.60 + crook() };
            const p3 = { x: baseX + hx * reach + crook() * 0.5, y: topY, z: baseZ + hz * reach + crook() * 0.5 };
            const leaderWeight = 0.75 + 0.52 * rnd();
            leaderWeightSum += leaderWeight;
            addTube(barkB, [p0, p1, p2, p3],
              [0.0214, 0.0210, 0.0098, 0.0038].map((k) => k * H * leaderWeight), SIDES_LEADER,
              (t) => shade(barkBase, 0.80 + 0.20 * t));
            oakTop.leaderAngles.push(Math.atan2(rise, reach) * 180 / Math.PI);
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
            for (const tf of [0.55, 0.80]) {
              const from = at(tf);
              const ahead = at(Math.min(1, tf + 0.02));
              const parent = V.norm(V.sub(ahead, from));
              let side = V.cross(parent, { x: 0, y: 1, z: 0 });
              if (V.len(side) < 1e-4) side = V.cross(parent, { x: 1, y: 0, z: 0 });
              side = V.norm(side);
              const up = { x: 0, y: 1, z: 0 };
              const c1 = V.norm(V.add(V.add(V.mul(parent, 0.82), V.mul(up, 0.35)), V.mul(side, 1.5)));
              // 向内下方的一支填补主枝中段，把“长柄举球”包成一体。
              const c2 = V.norm(V.add(V.add(V.mul(parent, 0.82), V.mul(up, -0.10)), V.mul(side, -1.5)));
              oakTop.childAngles.push(Math.acos(Math.max(-1, Math.min(1, V.dot ? V.dot(c1, c2) : c1.x * c2.x + c1.y * c2.y + c1.z * c2.z))) * 180 / Math.PI);
              for (const cd of [c1, c2]) {
                const len2 = reach * (0.30 + 0.12 * rnd());
                const tip2 = V.add(from, V.mul(cd, len2));
                addTube(barkB, [from, lerp(from, tip2, 0.5), tip2],
                  [0.0098, 0.0062, 0.0038].map((k) => k * H * leaderWeight), SIDES_TIER,
                  (t) => shade(barkBase, 0.74 + 0.24 * t));
                const mid2 = lerp(from, tip2, 0.62);
                mid2.fine = true; nodes.push(mid2);
                tip2.fine = true; nodes.push(tip2);
                for (const s of [-1, 1]) {
                  const d3 = V.norm(V.add(V.add(V.mul(cd, 0.85), V.mul(up, 0.18)), V.mul(side, s * 0.34)));
                  const len3 = len2 * (0.50 + 0.18 * rnd());
                  const tip3 = V.add(tip2, V.mul(d3, len3));
                  addTube(barkB, [tip2, tip3],
                    [0.0038, 0.0023].map((k) => k * H * leaderWeight), 4,
                    (t) => shade(barkBase, 0.74 + 0.22 * t));
                  tip3.fine = true; nodes.push(tip3);
                  for (let k = 0; k < 4; k++) {
                    const ta = rnd() * Math.PI * 2;
                    const tp = -0.5 + rnd();
                    const cp = Math.cos(tp);
                    const d4 = V.norm({ x: Math.cos(ta) * cp, y: Math.sin(tp) + 0.15, z: Math.sin(ta) * cp });
                    const len4 = H * (0.035 + 0.03 * rnd());
                    const tip4 = V.add(tip3, V.mul(d4, len4));
                    addTube(barkB, [tip3, lerp(tip3, tip4, 0.5), tip4],
                      [0.00140, 0.00078, 0.00033].map((k) => k * H), 3,
                      (t) => shade(barkBase, 0.78 + 0.22 * t));
                    const m4 = lerp(tip3, tip4, 0.5);
                    m4.fine = true; nodes.push(m4);
                    tip4.fine = true; nodes.push(tip4);
                  }
                }
              }
            }
            if (i < 3) {
              const from = at(0.55);
              const archTip = {
                x: (rnd() - 0.5) * 0.24 * Rmax,
                y: H * (0.78 + 0.07 * rnd()),
                z: (rnd() - 0.5) * 0.24 * Rmax,
              };
              oakTop.archTipYRatio = archTip.y / H;
              const mid = lerp(from, archTip, 0.5); mid.y += H * 0.05;
              addTube(barkB, [from, mid, archTip],
                [0.0098, 0.0062, 0.0038].map((k) => k * H * leaderWeight), SIDES_TIER,
                (t) => shade(barkBase, 0.76 + 0.22 * t));
              // 三级短枝托住穹顶：真实枝梢承载顶部叶簇，不再用悬空补丁团。
              for (let k = 0; k < 3; k++) {
                const ta = (k / 3) * Math.PI * 2 + rnd() * 0.4;
                const spread = Rmax * (0.28 + 0.10 * rnd());
                const tipY = H * (0.86 + 0.04 * rnd());
                const tip3 = {
                  x: archTip.x + Math.cos(ta) * spread,
                  y: tipY,
                  z: archTip.z + Math.sin(ta) * spread,
                };
                addTube(barkB, [archTip, lerp(archTip, tip3, 0.5), tip3],
                  [0.0038, 0.0023, 0.0014].map((k) => k * H * leaderWeight), 4,
                  (t) => shade(barkBase, 0.78 + 0.22 * t));
                tip3.fine = true; tip3.archTipNode = true; nodes.push(tip3);
                oakTop.archTertiaryTips++;
                const n = oakTop.archTertiaryTips;
                oakTop.archTertiaryTipYRatio = (oakTop.archTertiaryTipYRatio * (n - 1) + tipY / H) / n;
              }
              oakTop.archCount++;
            }
            continue;
          }
          // 橡树：黄金角 + 抖动，避免等距辐条；起枝高度和粗细按枝分散，不再共用一个分叉环。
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
        if (Pf.oak && !L1) {
          oakTop.leaderStartSpread = leaderStartYs.length
            ? Math.max(...leaderStartYs) - Math.min(...leaderStartYs) : 0;
          // 中央内膛支撑：主枝向外展开后，冠顶中央不能只靠散射叶卡。
          // 从分叉中心立一根短内拱，再向 3 个方向托住中央叶团；叶团仍有真实枝梢可挂。
          const hubY = H * 0.70;
          const hub = { x: lx * 0.28, y: hubY, z: lz * 0.28 };
          addTube(barkB, [
            { x: lx * 0.55, y: forkY, z: lz * 0.55 },
            { x: lx * 0.40, y: (forkY + hubY) * 0.5, z: lz * 0.40 },
            hub,
          ], [0.013 * H, 0.009 * H, 0.006 * H], SIDES_TIER,
          (t) => shade(barkBase, 0.76 + 0.20 * t));
          for (let k = 0; k < 3; k++) {
            const ca = leanDir + (k / 3) * Math.PI * 2 + (rnd() - 0.5) * 0.35;
            const centralTip = {
              x: Math.cos(ca) * Rmax * (0.13 + 0.05 * rnd()),
              y: H * (0.84 + 0.035 * rnd()),
              z: Math.sin(ca) * Rmax * (0.13 + 0.05 * rnd()),
            };
            addTube(barkB, [hub, lerp(hub, centralTip, 0.52), centralTip],
              [0.0065 * H, 0.0042 * H, 0.0024 * H], SIDES_TIER,
              (t) => shade(barkBase, 0.78 + 0.20 * t));
            centralTip.fine = true;
            centralTip.archTipNode = true;
            nodes.push(centralTip);
          }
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
      // 橡树 L0 的叶只挂三级/四级细枝，粗枝上的零星卡全部删除。
      const fineNodes = Pf.oak && !L1 ? nodes.filter((n) => n.fine) : nodes;
      for (const tip of (Pf.birch ? [] : fineNodes)) {
        const cy = Pf.birch ? tip.y : (tip.y + 0.30 * Ry);
        const taper = cy > 0.60 * H ? Math.max(0.55, 1 - 1.2 * (cy - 0.60 * H) / H) : 1.0;
        const az = Math.atan2(tip.z, tip.x);
        const lobeK = Pf.oak ? 0.62 + 0.40 * (0.5 + 0.5 * Math.sin(az * 3 + 1.3))
          : Pf.street ? 0.66 + 0.34 * (0.5 + 0.5 * Math.sin(az * 2 + 0.9)) : 1;
        const Rhi = Rh * taper * lobeK, RhYi = Ry * taper * lobeK;
        // 夏栎 L0：一张 quad = 一张 6 叶紧凑复合小枝卡（约 0.45×0.35 m），叶团为扁椭球并互相交融。
        if (Pf.oak && !L1) {
          const archNodes = fineNodes.filter((n) => n.archTipNode);
          const nOther = Math.max(1, fineNodes.length - archNodes.length);
          const archPer = archNodes.length ? Math.round(540 / archNodes.length) : 0;
          const isArchTip = !!tip.archTipNode;
          const nSprig = isArchTip ? archPer
            : Math.max(1, Math.round((24000 - archPer * archNodes.length) / nOther));
          if (isArchTip) oakTop.archTipCards += nSprig;
          const Rcluster = 0.2902 * H * 0.74;
          const vertFactor = 0.55;
          oakClusterAuthored = Rcluster;
          oakTop.cardSize = [0.0235 * H, 0.0235 * H * 0.78];
          const tipYOffset = isArchTip ? 0 : (rnd() - 0.5) * 1.2;
          for (let i = 0; i < nSprig; i++) {
            const u = rnd() * 2 - 1;
            const th = rnd() * Math.PI * 2;
            const ring = Math.sqrt(Math.max(0, 1 - u * u));
            const scatter = !isArchTip && rnd() < oakTop.clusterScatterShare;
            const rad = scatter ? 0.95 + 0.40 * rnd() : 0.45 + 0.55 * Math.cbrt(rnd());
            const base = {
              x: tip.x + Math.cos(th) * ring * Rcluster * rad,
              y: tip.y + u * Rcluster * vertFactor * rad + tipYOffset,
              z: tip.z + Math.sin(th) * ring * Rcluster * rad,
            };
            // 0.75H 以上外围按椭圆规律内收；0.94H 以上轻微压回，避免顶部漂浮碎点。
            const upper = (base.y / H - 0.75) / 0.25;
            if (upper > 0 && !isArchTip) {
              const k = 1 - 0.30 * Math.min(1, upper);
              base.x = tip.x + (base.x - tip.x) * k;
              base.z = tip.z + (base.z - tip.z) * k;
            }
            if (base.y > 0.94 * H) base.y = 0.94 * H + (base.y - 0.94 * H) * 0.2;
            // 叶面朝外上：长轴为径向向下垂，切线取负号使 cross(S,D) 指向外上方。
            let radial = V.norm({ x: base.x - tip.x, y: 0, z: base.z - tip.z });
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
            const col = shade(baseCol, 1.45 + 0.25 * lit + 0.10 * (1 - dist));
            normalOutwardSum += nn.x * radial.x + nn.z * radial.z;
            droopSum += droopDeg;
            jitterSum += Math.acos(Math.max(-1, Math.min(1, dir.x * dir0.x + dir.y * dir0.y + dir.z * dir0.z))) * 180 / Math.PI;
            cardCount++;
            oakTop.leafBaseMinY = Math.min(oakTop.leafBaseMinY, base.y);
            const scaleJ = 0.80 + 0.45 * rnd();
            const flipU = rnd() < 0.5;
            const sz = 0.0235 * H * (0.90 + 0.20 * rnd()) * (scatter ? 0.75 : 1) * scaleJ;
            if (flipU) mirrorCount++;
            scaleSum += scaleJ;
            scaleSqSum += scaleJ * scaleJ;
            addSingleLeafCard(leafB, base, dir, side, sz, col, rnd, 0.78, flipU);
            // 老树冠层的叶片原本悬在枝梢周围；抽样补叶柄，建立可见的
            // 叶基—枝梢连接，同时避免给全部 2 万张卡都加管状几何。
            if (rnd() < 0.22) {
              const pcol = shade({ r: 0.40, g: 0.31, b: 0.23 }, 0.90 + 0.12 * rnd());
              addTube(barkB, [tip, base], [H * 0.00042, H * 0.00022], 3, () => pcol);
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
        if (Pf.oak) {
          leaderDiameter = 2 * 0.0214 * H * (leaderWeightSum / (Pf.leaders || 5)) * s;
          oakTop.clusterRadius = oakClusterAuthored * s;
          oakTop.archTipClusterRadius = oakClusterAuthored * s;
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
        // 老橡树的叶子是单叶 quad；必须用单叶纹理，不能再用多叶 sprig 卡贴图。
        leafMaterial: Pf.oak && !L1 ? 'oakleaf' : undefined,
        tris: (barkB.pos.length + leafB.pos.length) / 9,
      };
    }

    return { build, buildLegacyProxy, PROFILES };
  }

  global.DioramaCrown = { create };
})(typeof window !== 'undefined' ? window : globalThis);
