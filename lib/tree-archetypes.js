/**
 * **原型树生成器（spruce 为基线版，manifest 仍标 experimental）**
 *
 * 这一版按用户 2026-11-13 的五条批注逐条改：
 *
 * 1. 裸露细枝：二级枝缩短、减面，末端强制挂扇形叶簇；每段枝条必有叶片带
 * 2. 卡片 roll：叶片带绕枝条轴线随机滚转，不再是"全世界对齐的两片"
 * 3. 内部空洞：每层靠主干补一圈深色内层叶簇；顶点色按离干距离压暗（假 AO）
 * 4. 重力弧度：先下垂再微翘（catenary），顶部 15% 指数收尖
 * 5. 材质：树皮/针叶基色压暗；内层 0.3、末梢 1.0 的顶点色明暗
 *
 * 仍是按米建、配置驱动、递归骨架。
 */
(function (global) {
  'use strict';

  const UP = { x: 0, y: 1, z: 0 };
  const DOWN = { x: 0, y: -1, z: 0 };

  // 叶片带宽度规则（所有树种共用；物种只覆盖参数）
  const WIDTH_RULE = { scale: 1.45, tipTaper: 0.58, jitter: 0.12 };

  const SPECIES = {
    spruce: {
      id: 'spruce',
      label: '云杉',
      budgetMax: 50000,
      dimensions: {
        heightRange: [18, 28],
        crownDiameterRange: [6.4, 8.0],
        trunkRadiusRange: [0.35, 0.45],
        crownBaseRatio: [0.09, 0.11],
        rootFlareScale: 1.7,
      },
      topology: {
        trunkCount: [1, 1],
        branchLevels: 3,
        whorlCount: [9, 11],
        whorlTiers: 40,
        childBranches: 2,
      },
      growthForces: {
        branchAngleCurve: [[0.0, 1.78], [0.35, 1.62], [0.70, 1.32], [1.0, 0.68]],
        // 下层垂弧、中段平展、末梢微翘；顶冠收成尖锥
        gravitropismCurve: [[0.0, 0.65], [0.5, 0.42], [1.0, 0.08]],
        tipLift: 0.72,           // 末段向光翘梢权重
        // 平滑狭圆锥包络：单峰后近似单调收窄，顶部仍保有短枝体量而不是裸杆。
        crownProfile: [[0.00, 0.85], [0.08, 1.00], [0.22, 1.00], [0.38, 0.90],
                       [0.55, 0.75], [0.72, 0.57], [0.82, 0.46], [0.90, 0.34],
                       [0.96, 0.18], [1.00, 0.05]],
        levelGravity: [1.0, 1.60, 2.05],
        phototropism: 0.18,
        groundClearance: 1.5,
      },
      foliage: {
        clusterShape: 'cone_layer',
        leafCardSize: [0.60, 0.82],
        ribbonWidth: [0.65, 1.25],
        innerCards: 5,           // 每层靠主干的深色内层叶簇
        innerDark: 0.36,         // 内层压暗系数：保留遮干体积与内外明暗层次，不要推成亮面平涂
        color: '#2f4a33',
        // 叶片带宽度规则（所有树种通用）：
        //   w = widthScale × 冠幅剖面(u) × (1 − tipTaper × 枝内进度) × 抖动
        widthRule: { scale: 1.64, tipTaper: 0.50, jitter: 0.18 },
        tipCards: 1600,
        droopSegment: true,
      },
    },

    weeping: {
      id: 'weeping',
      label: '垂柳',
      budgetMax: 14000,
      dimensions: {
        // 垂柳（Salix babylonica）成株通常 8–12 m；原 10–16 m 偏高
        heightRange: [8.5, 12.0],
        crownDiameterRange: [8.0, 12.0],
        trunkRadiusRange: [0.30, 0.45],
        crownBaseRatio: [0.12, 0.20],
        rootFlareScale: 1.4,
      },
      topology: {
        trunkMode: 'sympodial',   // 主干 1/3 高处分叉，不走通天主干
        trunkCount: [1, 1],
        branchLevels: 3,          // 主枝 → 二级 → 三级垂枝
        whorlCount: [4, 6],
        whorlTiers: 40,
        childBranches: 2,
      },
      growthForces: {
        branchAngleCurve: [[0.0, 1.10], [0.5, 0.98], [1.0, 0.72]],
        gravitropismCurve: [[0.0, 0.55], [0.5, 0.45], [1.0, 0.25]],
        // 关键：越到末级重力越强 —— 三级枝几乎是垂直下坠
        levelGravity: [0.55, 1.30, 2.60],
        tipLift: 0,
        crownProfile: [[0.00, 0.00], [0.12, 0.55], [0.30, 0.95], [0.50, 1.00],
                       [0.70, 0.90], [0.85, 0.60], [1.00, 0.12]],
        phototropism: 0.10,
        groundClearance: 0.18,
      },
      foliage: {
        clusterShape: 'weeping_strand',
        leafCardSize: [0.45, 0.60],
        ribbonWidth: [0.22, 0.42],
        widthRule: { scale: 0.85, tipTaper: 0.80, jitter: 0.18 },
        innerCards: 4,
        innerDark: 0.40,
        color: '#3a5a2a',
        tipCards: 0,
        droopSegment: false,      // 垂柳靠 levelGravity，不要云杉那种末端硬折
      },
    },
    twisted_pine: {
      id: 'twisted_pine',
      label: '黄山松',
      budgetMax: 18000,
      variants: 3,
      dimensions: {
        heightRange: [15, 25],
        crownDiameterRange: [15, 20],
        trunkRadiusRange: [0.32, 0.48],
        crownBaseRatio: [0.30, 0.38],
        rootFlareScale: 1.5,
      },
      topology: {
        builder: 'pine',
        pineForm: 'huangshan',
        trunkCount: [1, 1],
        branchLevels: 2,
        whorlCount: [5, 7],
        whorlTiers: 10,
        childBranches: 2,
      },
      growthForces: {
        branchAngleCurve: [[0.0, 1.25], [1.0, 1.38]],
        gravitropismCurve: [[0.0, 0.12], [1.0, 0.04]],
        tipLift: 0.20,
        crownProfile: [[0.00, 0.10], [0.30, 0.85], [0.60, 1.00], [0.85, 0.70], [1.00, 0.30]],
        levelGravity: [1.0, 1.0, 1.0],
        phototropism: 0.30,
        groundClearance: 1.2,
        windBias: 0.8,
      },
      foliage: {
        clusterShape: 'cloud_pad',
        leafCardSize: [0.9, 1.3],
        ribbonWidth: [0.40, 0.70],
        widthRule: { ...WIDTH_RULE },
        innerCards: 0,
        innerDark: 0.38,
        color: '#3b4a2a',
        tipCards: 0,
        droopSegment: false,
      },
    },
    masson_pine: {
      id: 'masson_pine',
      label: '马尾松',
      budgetMax: 16000,
      variants: 3,
      dimensions: {
        heightRange: [24, 32],
        crownDiameterRange: [6.5, 9.5],
        trunkRadiusRange: [0.35, 0.50],
        crownBaseRatio: [0.45, 0.55],
        rootFlareScale: 1.3,
      },
      topology: {
        builder: 'pine',
        pineForm: 'masson',
        trunkCount: [1, 1],
        branchLevels: 2,
        whorlCount: [8, 10],
        whorlTiers: 10,
        childBranches: 2,
      },
      growthForces: {
        branchAngleCurve: [[0.0, 1.32], [1.0, 1.42]],
        gravitropismCurve: [[0.0, 0.10], [1.0, 0.03]],
        tipLift: 0.18,
        crownProfile: [[0.00, 0.05], [0.35, 0.80], [0.65, 1.00], [1.00, 0.35]],
        levelGravity: [1.0, 1.0, 1.0],
        phototropism: 0.28,
        groundClearance: 1.2,
        windBias: 0.2,
      },
      foliage: {
        clusterShape: 'cloud_pad',
        leafCardSize: [1.0, 1.5],
        ribbonWidth: [0.40, 0.70],
        widthRule: { ...WIDTH_RULE },
        innerCards: 0,
        innerDark: 0.36,
        color: '#3f4f2c',
        tipCards: 0,
        droopSegment: false,
      },
    },
    oil_pine: {
      id: 'oil_pine',
      label: '油松',
      budgetMax: 16000,
      variants: 3,
      dimensions: {
        heightRange: [16, 25],
        crownDiameterRange: [11, 17],
        trunkRadiusRange: [0.35, 0.50],
        crownBaseRatio: [0.28, 0.36],
        rootFlareScale: 1.4,
      },
      topology: {
        builder: 'pine',
        pineForm: 'oil',
        trunkCount: [1, 1],
        branchLevels: 2,
        whorlCount: [10, 12],
        whorlTiers: 10,
        childBranches: 2,
      },
      growthForces: {
        branchAngleCurve: [[0.0, 1.28], [1.0, 1.40]],
        gravitropismCurve: [[0.0, 0.10], [1.0, 0.04]],
        tipLift: 0.18,
        crownProfile: [[0.00, 0.05], [0.30, 0.85], [0.65, 1.00], [1.00, 0.32]],
        levelGravity: [1.0, 1.0, 1.0],
        phototropism: 0.24,
        groundClearance: 1.2,
        windBias: 0.2,
      },
      foliage: {
        clusterShape: 'cloud_pad',
        leafCardSize: [1.0, 1.4],
        ribbonWidth: [0.40, 0.70],
        widthRule: { ...WIDTH_RULE },
        innerCards: 0,
        innerDark: 0.36,
        color: '#3a4d2a',
        tipCards: 0,
        droopSegment: false,
      },
    },
    palm: {
      id: 'palm',
      label: '棕榈',
      budgetMax: 12000,
      variants: 3,
      dimensions: {
        heightRange: [7.5, 7.7],
        crownDiameterRange: [2.5, 3.2],
        trunkRadiusRange: [0.10, 0.16],
        crownBaseRatio: [0.88, 0.94],
        rootFlareScale: 1.0,
      },
      topology: {
        builder: 'palm_fan',
        trunkCount: [1, 1],
        branchLevels: 0,
        whorlCount: [0, 0],
        whorlTiers: 0,
        childBranches: 0,
      },
      growthForces: { tipLift: 0, phototropism: 0.2, groundClearance: 0.2 },
      foliage: {
        clusterShape: 'palm_fan',
        leafCardSize: [0.55, 0.75],
        ribbonWidth: [0.5, 0.8],
        widthRule: { ...WIDTH_RULE },
        innerCards: 0,
        innerDark: 0.35,
        color: '#35542a',
        tipCards: 0,
        droopSegment: false,
      },
    },
    areca_palm: {
      id: 'areca_palm',
      label: '槟榔',
      budgetMax: 10000,
      variants: 3,
      dimensions: {
        heightRange: [10, 20],
        crownDiameterRange: [2.5, 3.2],
        trunkRadiusRange: [0.12, 0.20],
        crownBaseRatio: [0.90, 0.95],
        rootFlareScale: 1.0,
      },
      topology: {
        builder: 'areca',
        trunkCount: [1, 1],
        branchLevels: 0,
        whorlCount: [0, 0],
        whorlTiers: 0,
        childBranches: 0,
      },
      growthForces: { tipLift: 0, phototropism: 0.2, groundClearance: 0.2 },
      foliage: {
        clusterShape: 'palm_pinnate',
        leafCardSize: [1.0, 1.5],
        ribbonWidth: [0.5, 0.8],
        widthRule: { ...WIDTH_RULE },
        innerCards: 0,
        innerDark: 0.35,
        color: '#35542a',
        tipCards: 0,
        droopSegment: false,
      },
    },
    crown_birch: {
      id: 'crown_birch',
      label: '垂枝白桦',
      budgetMax: 14000,
      variants: 3,
      dimensions: {
        heightRange: [15, 22],
        crownDiameterRange: [7, 10],
        trunkRadiusRange: [0.16, 0.24],
        crownBaseRatio: [0.32, 0.38],
        rootFlareScale: 1.1,
      },
      topology: {
        builder: 'crown',
        profile: 'birch',
        trunkCount: [1, 1],
        branchLevels: 3,
        whorlCount: [0, 0],
        whorlTiers: 0,
        childBranches: 2,
      },
      growthForces: { tipLift: 0, phototropism: 0.22, groundClearance: 0.30 },
      foliage: {
        clusterShape: 'sphere_cloud',
        innerCards: 1,
        innerDark: 0.32,
        color: '#6f9a4b',
        tipCards: 0,
        droopSegment: false,
      },
    },
    banyan: {
      id: 'banyan',
      label: '榕树',
      budgetMax: 80000,
      budgetPreview: true,
      dimensions: {
        heightRange: [19, 22],
        crownDiameterRange: [20, 24],
        trunkRadiusRange: [0.55, 0.85],
        crownBaseRatio: [0.40, 0.44],
        rootFlareScale: 2.2,
      },
      topology: {
        builder: 'banyan',
        trunkCount: [2, 4],
        branchLevels: 2,
        whorlCount: [3, 4],
        whorlTiers: 8,
        childBranches: 2,
      },
      growthForces: {
        branchAngleCurve: [[0.0, 1.15], [1.0, 1.35]],
        gravitropismCurve: [[0.0, 0.25], [1.0, 0.10]],
        tipLift: 0.15,
        crownProfile: [[0.00, 0.15], [0.35, 0.85], [0.65, 1.00], [1.00, 0.45]],
        levelGravity: [0.6, 0.9, 1.0],
        phototropism: 0.22,
        groundClearance: 0.8,
        windBias: 0.3,
      },
      foliage: {
        clusterShape: 'broad_cloud',
        leafCardSize: [1.6, 2.4],
        ribbonWidth: [0.6, 1.0],
        widthRule: { ...WIDTH_RULE },
        innerCards: 0,
        innerDark: 0.36,
        color: '#2d4a22',
        tipCards: 0,
        droopSegment: false,
      },
    },
    crown_oak: {
      id: 'crown_oak',
      label: '阔叶（球冠）· 橡树',
      budgetMax: 500000,
      variants: 3,
      dimensions: {
        heightRange: [18, 25],
        crownDiameterRange: [18, 24],
        trunkRadiusRange: [0.45, 0.75],
        crownBaseRatio: [0.30, 0.36],
        rootFlareScale: 1.2,
      },
      topology: {
        builder: 'crown',
        profile: 'oak',
        trunkCount: [1, 1],
        branchLevels: 3,
        whorlCount: [0, 0],
        whorlTiers: 0,
        childBranches: 2,
      },
      growthForces: { tipLift: 0, phototropism: 0.2, groundClearance: 0.30 },
      foliage: {
        clusterShape: 'sphere_cloud',
        innerCards: 1,
        innerDark: 0.35,
        color: '#3f5f33',
        tipCards: 0,
        droopSegment: false,
      },
    },
    crown_camphor: {
      id: 'crown_camphor',
      label: '阔叶（球冠）· 香樟',
      budgetMax: 60000,
      budgetPreview: true,          // 先看效果，不把三角面上限当约束
      variants: 3,
      dimensions: {
        heightRange: [16, 20],
        crownDiameterRange: [10, 12.5],
        trunkRadiusRange: [0.225, 0.325],
        crownBaseRatio: [0.24, 0.32],
        rootFlareScale: 1.28,
      },
      topology: {
        builder: 'crown',
        profile: 'camphor',
        trunkCount: [1, 1],
        branchLevels: 3,
        whorlCount: [0, 0],
        whorlTiers: 0,
        childBranches: 2,
      },
      growthForces: { tipLift: 0, phototropism: 0.25, groundClearance: 0.43 },
      foliage: {
        clusterShape: 'sphere_cloud',
        innerCards: 1,
        innerDark: 0.35,
        color: '#4a7638',
        tipCards: 0,
        droopSegment: false,
      },
    },
    bamboo: {
      id: 'bamboo',
      label: '毛竹',
      budgetMax: 16000,
      dimensions: {
        heightRange: [8.5, 10.0],
        crownDiameterRange: [4.4, 5.6],   // 参考页 tree-08：冠幅 ≈ 0.49 × 总高
        trunkRadiusRange: [0.040, 0.058],   // 单根秆的半径（直径 8–11.6 cm，老毛竹量级）
        crownBaseRatio: [0.45, 0.55],       // 下半段光秃，叶从上半个秆开始
        rootFlareScale: 1.0,
      },
      topology: {
        builder: 'bamboo',
        culms: [16, 22],                     // 每丛秆数（前中后三层叠加，正视图可数 ≈10–14）
        nodes: [9, 13],                     // 单根秆的节数
        trunkCount: [12, 22],
        branchLevels: 0,                    // 不分叉
        whorlCount: [0, 0],
        whorlTiers: 0,
        childBranches: 0,
      },
      growthForces: { tipLift: 0, phototropism: 0.0, groundClearance: 0.0 },
      foliage: {
        clusterShape: 'bamboo_blade',
        leafLen: [0.26, 0.38],
        leafWidth: [0.018, 0.028],   // 1:10 左右的长宽比 = 竹叶
        bladesPerNode: [4, 6],
        innerDark: 0.62,
        color: '#6f8f33',
      },
    },
  };

  // ---------------------------------------------------------------- 工具
  function makeRng(seed) {
    const P = global.DioramaTreePrng;
    if (P) return P.makeRng(seed);
    let s = seed >>> 0;
    return function () {
      s ^= s << 13; s >>>= 0;
      s ^= s >> 17;
      s ^= s << 5; s >>>= 0;
      return s / 4294967296;
    };
  }
  const range = (rnd, a, b) => a + (b - a) * rnd();
  const lerp = (a, b, t) => a + (b - a) * t;
  function curveAt(points, t) {
    if (t <= points[0][0]) return points[0][1];
    for (let i = 1; i < points.length; i++) {
      if (t <= points[i][0]) {
        const [t0, v0] = points[i - 1];
        const [t1, v1] = points[i];
        return lerp(v0, v1, (t - t0) / Math.max(1e-6, t1 - t0));
      }
    }
    return points[points.length - 1][1];
  }
  // 云杉叶簇重力权重：下层强、上层弱，树尖保持上举（与 LOD 代理共用）。
  const SPRUCE_DROOP_CURVE = [[0.0, 0.95], [0.35, 0.85], [0.60, 0.55], [0.80, 0.18], [0.90, 0.03], [1.0, 0.0]];
  const spruceDroopAt = (u) => curveAt(SPRUCE_DROOP_CURVE, Math.max(0, Math.min(1, u)));
  // 云杉叶片尺寸沿“主干→枝基→枝梢”进度递减。
  const spruceSizeTaper = (t) => lerp(1.22, 0.68, Math.max(0, Math.min(1, t)));
  // 云杉 sprig 图集每格对应 0.24 m 实体枝簇（与 tree-textures.js SPRUCE_SPRIG_SCALE 同步）。
  // 卡片按尺寸平铺整张 2×2 图集；0.16–0.32 m 小卡只取单格，保证针叶世界长度落 1–2 cm。
  const SPRUCE_SPRIG_CELL_M = 0.24;

  function create(THREE) {
    let CROWN = null;   // 球冠引擎（懒加载，避免非球冠路径多建一份原语）
    // ------------------------------------------------------------ 几何累加
    function Builder() { this.pos = []; this.nrm = []; this.col = []; this.uv = []; }
    Builder.prototype.tri = function (a, b, c, na, nb, nc, color, uv) {
      this.pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      this.nrm.push(na.x, na.y, na.z, nb.x, nb.y, nb.z, nc.x, nc.y, nc.z);
      for (let i = 0; i < 3; i++) this.col.push(color.r, color.g, color.b);
      if (uv) this.uv.push(uv[0], uv[1], uv[2], uv[3], uv[4], uv[5]);
      else this.uv.push(0, 0, 0, 0, 0, 0);
    };
    Builder.prototype.quad = function (a, b, c, d, na, nb, nc, nd, color, uv) {
      if (uv) {
        this.tri(a, b, c, na, nb, nc, color, [uv[0], uv[1], uv[2], uv[3], uv[4], uv[5]]);
        this.tri(a, c, d, na, nc, nd, color, [uv[0], uv[1], uv[4], uv[5], uv[6], uv[7]]);
      } else {
        this.tri(a, b, c, na, nb, nc, color);
        this.tri(a, c, d, na, nc, nd, color);
      }
    };
    Builder.prototype.triC = function (a, b, c, na, nb, nc, ca, cb, cc, uv) {
      this.pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      this.nrm.push(na.x, na.y, na.z, nb.x, nb.y, nb.z, nc.x, nc.y, nc.z);
      this.col.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cc.r, cc.g, cc.b);
      if (uv) this.uv.push(uv[0], uv[1], uv[2], uv[3], uv[4], uv[5]);
      else this.uv.push(0, 0, 0, 0, 0, 0);
    };
    Builder.prototype.quadC = function (a, b, c, d, na, nb, nc, nd, ca, cb, cc, cd, uv) {
      if (uv) {
        this.triC(a, b, c, na, nb, nc, ca, cb, cc, [uv[0], uv[1], uv[2], uv[3], uv[4], uv[5]]);
        this.triC(a, c, d, na, nc, nd, ca, cc, cd, [uv[0], uv[1], uv[4], uv[5], uv[6], uv[7]]);
      } else {
        this.triC(a, b, c, na, nb, nc, ca, cb, cc);
        this.triC(a, c, d, na, nc, nd, ca, cc, cd);
      }
    };
    Builder.prototype.geometry = function () {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
      g.computeBoundingSphere();
      return g;
    };
    function builderGeometrySlice(source, start, end) {
      const part = new Builder();
      part.pos = source.pos.slice(start.pos, end.pos);
      part.nrm = source.nrm.slice(start.nrm, end.nrm);
      part.col = source.col.slice(start.col, end.col);
      part.uv = source.uv.slice(start.uv, end.uv);
      return part.geometry();
    }

    const V = {
      sub: (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }),
      add: (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }),
      mul: (a, k) => ({ x: a.x * k, y: a.y * k, z: a.z * k }),
      len: (a) => Math.hypot(a.x, a.y, a.z),
      norm: (a) => {
        const l = Math.hypot(a.x, a.y, a.z) || 1;
        return { x: a.x / l, y: a.y / l, z: a.z / l };
      },
      cross: (a, b) => ({
        x: a.y * b.z - a.z * b.y,
        y: a.z * b.x - a.x * b.z,
        z: a.x * b.y - a.y * b.x,
      }),
    };

    // ------------------------------------------------------------ 枝干
    function addTaperedSegment(b, p0, p1, r0, r1, sides, color, textured = false, uvRect = null) {
      const axis = V.norm(V.sub(p1, p0));
      const ref = Math.abs(axis.y) > 0.9 ? { x: 1, y: 0, z: 0 } : UP;
      const u = V.norm(V.cross(ref, axis));
      const w = V.cross(axis, u);
      const ring = (p, r) => {
        const out = [];
        for (let i = 0; i < sides; i++) {
          const a = (i / sides) * Math.PI * 2;
          out.push({
            p: {
              x: p.x + u.x * Math.cos(a) * r + w.x * Math.sin(a) * r,
              y: p.y + u.y * Math.cos(a) * r + w.y * Math.sin(a) * r,
              z: p.z + u.z * Math.cos(a) * r + w.z * Math.sin(a) * r,
            },
            n: V.norm({
              x: u.x * Math.cos(a) + w.x * Math.sin(a),
              y: u.y * Math.cos(a) + w.y * Math.sin(a),
              z: u.z * Math.cos(a) + w.z * Math.sin(a),
            }),
          });
        }
        return out;
      };
      const A = ring(p0, r0);
      const B = ring(p1, r1);
      const rect = uvRect || { u0: 0.01, u1: 0.74, v0: 0.01, v1: 0.99 };
      const segLen = V.len(V.sub(p1, p0));
      const vTop = uvRect ? rect.v1
        : rect.v0 + (rect.v1 - rect.v0) * Math.min(1, Math.max(0.2, segLen * 0.45));
      for (let i = 0; i < sides; i++) {
        const j = (i + 1) % sides;
        let uv;
        if (textured) {
          const uA = rect.u0 + (i / sides) * (rect.u1 - rect.u0);
          const uB = rect.u0 + ((i + 1) / sides) * (rect.u1 - rect.u0);
          uv = [uA, rect.v0, uB, rect.v0, uB, vTop, uA, vTop];
        }
        b.quad(A[i].p, A[j].p, B[j].p, B[i].p, A[i].n, A[j].n, B[j].n, B[i].n, color, uv);
      }
    }

    // ------------------------------------------------------------ 叶片带（带 roll 与连续 UV）
    // roll：绕枝条轴线的滚转角；v0..v1 让整根大枝共用同一张连续枝蓬贴图，finScale 压扁竖向侧片做成平展枝层。
    function addRibbon(b, p0, p1, width, color, crownCenter, roll, v0 = 0, v1 = 1, finScale = 0.55, planeCount = 2) {
      const axis = V.norm(V.sub(p1, p0));
      if (!Number.isFinite(axis.x)) return;
      const radial = V.norm(V.sub(p0, crownCenter));
      let side = V.cross(axis, radial);
      if (V.len(side) < 1e-4) side = V.cross(axis, UP);
      side = V.norm(side);
      let up = V.norm(V.cross(axis, side));

      // 使 sideR 尽量贴近水平展布，upR 作为较窄的纵深辅片
      if (Math.abs(up.y) < Math.abs(side.y)) { const tmp = side; side = up; up = tmp; }
      const c = Math.cos(roll), s = Math.sin(roll);
      const sideR = { x: side.x * c + up.x * s, y: side.y * c + up.y * s, z: side.z * c + up.z * s };
      const upR = { x: -side.x * s + up.x * c, y: -side.y * s + up.y * c, z: -side.z * s + up.z * c };

      const w = width * 0.5;
      const planes = [];
      for (let i = 0; i < planeCount; i++) {
        const a = (i / planeCount) * Math.PI;
        const ca = Math.cos(a), sa = Math.sin(a);
        planes.push({
          dir: {
            x: sideR.x * ca + upR.x * sa,
            y: sideR.y * ca + upR.y * sa,
            z: sideR.z * ca + upR.z * sa,
          },
          hw: i === 0 ? w : w * finScale,
        });
      }
      for (const pl of planes) {
        const a = V.add(p0, V.mul(pl.dir, -pl.hw));
        const bb = V.add(p0, V.mul(pl.dir, pl.hw));
        const cc = V.add(p1, V.mul(pl.dir, pl.hw));
        const d = V.add(p1, V.mul(pl.dir, -pl.hw));
        const n = V.norm(V.cross(V.sub(bb, a), V.sub(cc, a)));
        b.quad(a, bb, cc, d, n, n, n, n, color, [0, v0, 1, v0, 1, v1, 0, v1]);
      }
    }

    // 云杉针叶小枝卡：2×2 图集单格 + 两张绕生长轴成 55–75° 交叉的卡片，形成可读体积。
    function addSpruceSprigCard(b, base, growDir, size, color, rnd, forcedCell = -1, floorY = -Infinity) {
      const g = V.norm(growDir);
      const ref = Math.abs(g.y) > 0.95 ? { x: 1, y: 0, z: 0 } : UP;
      let side = V.cross(g, ref);
      if (V.len(side) < 1e-4) side = V.cross(g, { x: 1, y: 0, z: 0 });
      side = V.norm(side);
      const roll = (rnd() - 0.5) * Math.PI * 0.9;
      const n0 = V.norm(V.cross(side, g));
      const n = V.norm(V.add(V.mul(n0, Math.cos(roll)), V.mul(side, Math.sin(roll))));
      const s = V.norm(V.cross(g, n));
      const w = size * 0.5;
      const tip = V.add(base, V.mul(g, size));
      const cell = forcedCell >= 0 ? (forcedCell | 0) % 4 : Math.floor(rnd() * 4) % 4;
      const col = cell % 2, row = Math.floor(cell / 2);
      let cellsAcross = 1;
      while (cellsAcross < 8 && size >= cellsAcross * (4 / 3) * SPRUCE_SPRIG_CELL_M) cellsAcross *= 2;
      let u0, u1, vBot, vTop;
      if (cellsAcross === 1) {
        u0 = col * 0.5; u1 = (col + 1) * 0.5;
        vBot = 1 - (row + 1) * 0.5; vTop = 1 - row * 0.5;
      } else {
        const repeats = cellsAcross / 2;
        const offU = rnd(), offV = rnd();
        u0 = offU; u1 = offU + repeats;
        vBot = offV; vTop = offV + repeats;
      }
      const pairAngle = Math.PI * (0.30 + 0.12 * rnd());   // 54–75.6°
      const quads = [];
      for (let p = 0; p < 2; p++) {
        const a = p === 0 ? 0 : pairAngle;
        const sp = V.norm({
          x: s.x * Math.cos(a) + n.x * Math.sin(a),
          y: s.y * Math.cos(a) + n.y * Math.sin(a),
          z: s.z * Math.cos(a) + n.z * Math.sin(a),
        });
        const np = V.norm(V.cross(g, sp));
        const a0 = V.add(base, V.mul(sp, -w));
        const b0 = V.add(base, V.mul(sp, w));
        const c0 = V.add(tip, V.mul(sp, w));
        const d0 = V.add(tip, V.mul(sp, -w));
        if (Math.min(a0.y, b0.y, c0.y, d0.y) < floorY) return;
        quads.push([a0, b0, c0, d0, np]);
      }
      for (const [a0, b0, c0, d0, np] of quads) {
        b.quad(a0, b0, c0, d0, np, np, np, np, color,
          [u0, vBot, u1, vBot, u1, vTop, u0, vTop]);
      }
      if (b.spruceStats) {
        b.spruceStats.cells.add(cell);
        b.spruceStats.cards += 2;
      }
    }

    function addSpruceCone(b, anchor, branchDir, length, radius, maturity = 1) {
      const down = V.norm(V.add(V.mul(DOWN, 0.94), V.mul(branchDir, 0.10)));
      const coneColor = { r: 1, g: 1, b: 1 };
      const uvRect = maturity < 0.5
        ? { u0: 0.762, u1: 0.988, v0: 0.522, v1: 0.978 }
        : { u0: 0.762, u1: 0.988, v0: 0.022, v1: 0.478 };
      for (let i = 0; i < 4; i++) {
        const t0 = i / 4, t1 = (i + 1) / 4;
        const profile = (t) => (0.36 + 0.64 * Math.sin(Math.PI * t)) * (1 - 0.88 * t);
        const p0 = V.add(anchor, V.mul(down, length * t0));
        const p1 = V.add(anchor, V.mul(down, length * t1));
        addTaperedSegment(b, p0, p1, Math.max(0.001, radius * profile(t0)),
          Math.max(0.0005, radius * profile(t1)), 5, coneColor, true, uvRect);
      }
    }

    // ------------------------------------------------------------ 单张叶卡
    function addLeafCard(b, center, dir, size, color, crownCenter, thickness) {
      let n = V.norm(V.sub(center, crownCenter));
      if (V.len(n) < 1e-4) n = { x: 0, y: 1, z: 0 };
      let side = V.cross(dir, n);
      if (V.len(side) < 1e-4) side = V.cross(Math.abs(n.y) > 0.9 ? { x: 1, y: 0, z: 0 } : UP, n);
      side = V.norm(side);
      const up2 = V.norm(V.cross(n, side));
      const hw = size * 0.5;
      const hh = size * 0.5 * thickness;
      const a = V.add(center, V.add(V.mul(side, hw), V.mul(up2, -hh)));
      const bb = V.add(center, V.add(V.mul(side, hw), V.mul(up2, hh)));
      const cc = V.add(center, V.add(V.mul(side, -hw), V.mul(up2, hh)));
      const d = V.add(center, V.add(V.mul(side, -hw), V.mul(up2, -hh)));
      b.quad(a, bb, cc, d, n, n, n, n, color, [0, 0, 1, 0, 1, 1, 0, 1]);
    }




    // Catmull-Rom 采样
    function catmull(p0, p1, p2, p3, t) {
      const t2 = t * t, t3 = t2 * t;
      return {
        x: 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y: 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
        z: 0.5 * ((2 * p1.z) + (-p0.z + p2.z) * t + (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 + (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3),
      };
    }

    // 连续扫掠管：平行传输标架，拐角不会断裂
    function addSweptTube(b, ctrl, r0, r1, sides, color, samples, colorFn) {
      const pts = [];
      const n = ctrl.length;
      for (let i = 0; i < samples; i++) {
        const u = i / (samples - 1) * (n - 1);
        const k = Math.min(n - 2, Math.floor(u));
        const t = u - k;
        pts.push(catmull(ctrl[Math.max(0, k - 1)], ctrl[k], ctrl[k + 1], ctrl[Math.min(n - 1, k + 2)], t));
      }
      let N = null;
      let prev = null;
      for (let i = 0; i < pts.length; i++) {
        const T = V.norm(V.sub(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)]));
        if (!N) {
          const ref = Math.abs(T.y) > 0.9 ? { x: 1, y: 0, z: 0 } : UP;
          N = V.norm(V.cross(ref, T));
        } else {
          N = V.norm(V.sub(N, V.mul(T, (N.x * T.x + N.y * T.y + N.z * T.z))));
        }
        const B = V.cross(T, N);
        const r = r0 + (r1 - r0) * (i / (pts.length - 1));
        const ring = [];
        for (let k = 0; k < sides; k++) {
          const a = (k / sides) * Math.PI * 2;
          const ca = Math.cos(a), sa = Math.sin(a);
          ring.push({
            p: {
              x: pts[i].x + (N.x * ca + B.x * sa) * r,
              y: pts[i].y + (N.y * ca + B.y * sa) * r,
              z: pts[i].z + (N.z * ca + B.z * sa) * r,
            },
            n: V.norm({ x: N.x * ca + B.x * sa, y: N.y * ca + B.y * sa, z: N.z * ca + B.z * sa }),
          });
        }
        if (prev) {
          const v0 = (i - 1) / (pts.length - 1) * 6;
          const v1 = i / (pts.length - 1) * 6;
          for (let k = 0; k < sides; k++) {
            const j = (k + 1) % sides;
            const u0 = k / sides, u1 = (k + 1) / sides;
            const c0 = colorFn ? colorFn(prev[k].p.y) : color;
            const c1 = colorFn ? colorFn(prev[j].p.y) : color;
            const c2 = colorFn ? colorFn(ring[j].p.y) : color;
            const c3 = colorFn ? colorFn(ring[k].p.y) : color;
            b.quadC(prev[k].p, prev[j].p, ring[j].p, ring[k].p,
              prev[k].n, prev[j].n, ring[j].n, ring[k].n,
              c0, c1, c2, c3, [u0, v0, u1, v0, u1, v1, u0, v1]);
          }
        }
        prev = ring;
      }
    }

    // 圆顶云片：中心朝上、边缘外倾，顶部亮/底部暗
    function addPadDome(b, center, size, baseColor, tint, wide, squash) {
      const hw = size * 0.5 * wide;
      const hh = size * 0.5 * squash;
      const up = { x: 0, y: 1, z: 0 };
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2;
        const side = { x: Math.cos(a), y: 0, z: Math.sin(a) };
        const fwd = { x: -Math.sin(a), y: 0, z: Math.cos(a) };
        const corners = [
          { o: { x: -hw, y: 0, z: -hh } }, { o: { x: hw, y: 0, z: -hh } },
          { o: { x: hw, y: 0, z: hh } }, { o: { x: -hw, y: 0, z: hh } },
        ];
        const verts = corners.map((c) => {
          const px = center.x + side.x * c.o.x + fwd.x * c.o.z;
          const pz = center.z + side.z * c.o.x + fwd.z * c.o.z;
          const py = center.y + (c.o.z / Math.max(0.01, hh)) * size * 0.06;  // 中间略高
          const radial = V.norm({ x: px - center.x, y: 0, z: pz - center.z });
          const n = V.norm(V.add(up, V.mul(radial, 0.75)));   // 边缘外倾 ~37°
          const edge = Math.min(1, Math.hypot(c.o.x / hw, c.o.z / hh));
          return { p: { x: px, y: py, z: pz }, n, c: tint(baseColor, 1.0 - 0.35 * edge) };
        });
        b.quadC(verts[0].p, verts[1].p, verts[2].p, verts[3].p,
          verts[0].n, verts[1].n, verts[2].n, verts[3].n,
          verts[0].c, verts[1].c, verts[2].c, verts[3].c,
          [0.07, 0.07, 0.93, 0.07, 0.93, 0.93, 0.07, 0.93]);
      }
    }

    // ------------------------------------------------------------ 迎客松：之字骨架 + 云片
    function buildTwistedPine(cfg, rnd, H, crownR, trunkR, bark, leafBase, tint, lod) {
      const barkB = new Builder();
      const padB = new Builder();
      // 松树专用 L1：曲干 + 5 片云片，保留迎客松轮廓
      if (lod >= 1) {
        const wind0 = rnd() * Math.PI * 2;
        const wx0 = Math.cos(wind0), wz0 = Math.sin(wind0);
        let pv = { x: 0, y: 0, z: 0 };
        for (let i = 0; i < 4; i++) {
          const t1 = (i + 1) / 4;
          const p1 = { x: Math.sin(t1 * 2.5 + 0.6) * H * 0.04 + wx0 * H * 0.06 * t1, y: H * 0.58 * t1, z: wz0 * H * 0.06 * t1 };
          addTaperedSegment(barkB, pv, p1, trunkR * (i === 0 ? 1.5 : 1 - 0.32 * t1), trunkR * (1 - 0.34 * t1), 5, bark);
          pv = p1;
        }
        for (let i = 0; i < 12; i++) {
          const u = 0.42 + 0.44 * (i / 11);
          const az = wind0 + (i - 5.5) * 0.52;
          const isMasson = cfg.topology.pineForm === 'masson';
          const size = Math.max(1.8, crownR * (isMasson ? (0.74 + 0.30 * (1 - u)) : (0.56 + 0.30 * (1 - u))));
          const tip = { x: Math.cos(az) * crownR * 0.52, y: H * u, z: Math.sin(az) * crownR * 0.52 };
          addTaperedSegment(barkB, { x: 0, y: H * 0.28, z: 0 }, tip, trunkR * 0.30, trunkR * 0.06, 4, bark);
          addPadDome(padB, tip, size, leafBase, tint, isMasson ? 1.45 : 1.55, 0.30);
          for (let k = 0; k < 6; k++) {
            const a = (k / 6) * Math.PI * 2 + 0.4;
            addStarCard(padB, { x: tip.x + Math.cos(a) * size * 0.32, y: tip.y + 0.2, z: tip.z + Math.sin(a) * size * 0.32 },
              size * 0.42, tint(leafBase, 0.62 + 0.18 * rnd()), { x: tip.x, y: tip.y, z: tip.z }, 1.2, 0.55);
          }
        }
        addPadDome(padB, { x: 0, y: H * 0.92, z: 0 }, Math.max(1.4, crownR * 0.42), leafBase, tint, 1.4, 0.3);
        return {
          leafInnerFrac: 0, bark: barkB.geometry(), leaf: padB.geometry(),
          height: H, crownRadius: crownR,
          tris: (barkB.pos.length + padB.pos.length) / 9,
        };
      }

      const wind = rnd() * Math.PI * 2;
      const wx = Math.cos(wind), wz = Math.sin(wind);
      const isMasson = cfg.topology.pineForm === 'masson';
      const isOil = cfg.topology.pineForm === 'oil';

      // 云片：圆顶 + 边缘绒簇
      const pad = (cx, cy, cz, size) => {
        addPadDome(padB, { x: cx, y: cy, z: cz }, size, leafBase, tint, 1.65, 0.30);
        addPadDome(padB, { x: cx, y: cy - size * 0.06, z: cz }, size * 0.86,
          tint(leafBase, 0.72), tint, 1.6, 0.34);
        const tufts = Math.max(7, Math.round(7 + size * 1.1));
        for (let k = 0; k < tufts; k++) {
          if (rnd() < 0.14) continue;              // 边缘缺口
          const a = (k / tufts) * Math.PI * 2 + rnd() * 0.6;
          const rr = size * 0.42 * (0.8 + 0.4 * rnd());
          const tp = { x: cx + Math.cos(a) * rr, y: cy + (rnd() - 0.5) * 0.18, z: cz + Math.sin(a) * rr };
          addStarCard(padB, tp, size * (0.42 + 0.18 * rnd()),
            tint(leafBase, 0.62 + 0.20 * rnd()), { x: tp.x, y: tp.y, z: tp.z + 0.001 }, 1.2, 0.55);
        }
      };

      // 主干：Catmull-Rom 扫掠，28 环
      const ctrl = [];
      for (let i = 0; i <= 6; i++) {
        const t = i / 6;
        ctrl.push({
          x: Math.sin(t * Math.PI * 2.5 + 0.6) * H * (isOil ? 0.014 : isMasson ? 0.020 : 0.048) + wx * H * (isOil ? 0.018 : isMasson ? 0.030 : 0.075) * t,
          y: H * 0.58 * t,
          z: wz * H * (isOil ? 0.018 : isMasson ? 0.030 : 0.075) * t + Math.cos(t * 4.4) * H * (isOil ? 0.005 : isMasson ? 0.007 : 0.014),
        });
      }
      addSweptTube(barkB, ctrl, trunkR * 1.5, trunkR * 0.32, 10, bark, 26);
      const top = ctrl[ctrl.length - 1];

      // 根盘：5 条外扩根爪，给老松抓地感
      for (let r = 0; r < 5; r++) {
        const ra = (r / 5) * Math.PI * 2 + 0.3;
        const rr = trunkR * (2.2 + 0.5 * rnd());
        addTaperedSegment(barkB,
          { x: Math.cos(ra) * rr, y: 0.03, z: Math.sin(ra) * rr },
          { x: Math.cos(ra) * trunkR * 0.45, y: H * 0.055, z: Math.sin(ra) * trunkR * 0.45 },
          trunkR * 0.30, trunkR * 0.62, 5, bark);
      }

      // 侧枝：6 根，扫掠 + 之字
      const nL = isOil ? 11 : isMasson ? 11 : 6;
      for (let i = 0; i < nL; i++) {
        const u = isOil ? 0.30 + 0.62 * (i / (nL - 1)) : isMasson ? 0.48 + 0.44 * (i / (nL - 1)) : 0.22 + 0.74 * (i / (nL - 1));
        const y = H * u;
        const az = (isMasson || isOil) ? wind + (i / nL) * Math.PI * 2 + (rnd() - 0.5) * 0.28
          : wind + (i - (nL - 1) / 2) * 0.62 + (rnd() - 0.5) * 0.35;
        const L = crownR * (isOil ? 0.70 + 0.24 * rnd() : isMasson ? 0.72 + 0.26 * rnd() : 0.62 + 0.42 * rnd()) * (1 - (isOil ? 0.24 : isMasson ? 0.20 : 0.40) * u);
        const cps = [{ x: top.x * 0.12, y, z: top.z * 0.12 }];
        let dir = V.norm({ x: Math.cos(az), y: 0.10 + 0.10 * rnd(), z: Math.sin(az) });
        let q = cps[0];
        const S = 5;
        for (let s2 = 0; s2 < S; s2++) {
          const wob = Math.sin(s2 * 1.9 + i * 1.7) * 0.55;
          dir = V.norm({
            x: dir.x + Math.cos(az + 1.57) * wob * 0.26,
            y: dir.y - 0.09,
            z: dir.z + Math.sin(az + 1.57) * wob * 0.26,
          });
          q = V.add(q, V.mul(dir, L / S));
          cps.push(q);
        }
        addSweptTube(barkB, cps, trunkR * 0.40, trunkR * 0.06, 8, bark, 14);

        // 云片托在枝梢上方 0.15 m
        for (let s2 = 1; s2 < S; s2++) {
          const pt = cps[s2 + 1];
          const cnt = (isMasson || isOil) ? 2 : (s2 >= S - 2 ? 2 : 1);
          const rad = Math.hypot(pt.x, pt.z) || 1;
          const push = 0.40 + 0.20 * rnd();
          const ox = (pt.x / rad) * push, oz = (pt.z / rad) * push;
          // 下大上小：主次从体量上分开
          const szBase = isOil ? 2.4 + 1.2 * (1 - u) : isMasson ? 2.3 + 1.1 * (1 - u) : 2.8 + 1.5 * (1 - u);
          for (let k = 0; k < cnt; k++) {
            pad(pt.x + ox + (rnd() - 0.5) * 1.3, pt.y + 0.15 + (rnd() - 0.5) * 0.2,
                pt.z + oz + (rnd() - 0.5) * 1.3, range(rnd, szBase - 0.4, szBase + 0.7));
          }
        }
      }

      // 迎客长枝（黄山松的个体姿态，物种级马尾松不做）
      if (!isMasson && !isOil) {
        const y = H * 0.55;
        const cps = [{ x: top.x * 0.08, y, z: top.z * 0.08 }];
        let q = cps[0];
        for (let s2 = 0; s2 < 6; s2++) {
          q = { x: q.x + wx * crownR * 1.05 / 6, y: q.y - 0.18, z: q.z + wz * crownR * 1.05 / 6 };
          cps.push(q);
        }
        addSweptTube(barkB, cps, trunkR * 0.55, trunkR * 0.08, 8, bark, 16);
        for (let s2 = 2; s2 < 6; s2++) {
          const pt = cps[s2];
          for (let k = 0; k < 2; k++) {
            pad(pt.x + (rnd() - 0.5) * 1.6, pt.y + 0.15, pt.z + (rnd() - 0.5) * 1.6,
              range(rnd, 3.5, 4.7));
          }
        }
      }

      // 顶冠
      for (let k = 0; k < 3; k++) {
        pad(top.x + (rnd() - 0.5) * 2.0, H * (0.90 + 0.05 * rnd()), top.z + (rnd() - 0.5) * 2.0,
          range(rnd, isOil ? 2.0 : isMasson ? 1.8 : 2.1, isOil ? 2.6 : isMasson ? 2.3 : 2.8));
      }

      return {
        leafInnerFrac: 0,
        bark: barkB.geometry(),
        leaf: padB.geometry(),
        height: H,
        crownRadius: crownR,
        tris: (barkB.pos.length + padB.pos.length) / 9,
      };
    }


    // ------------------------------------------------------------ 榕树：多干 + 板根 + 气生根

    // 随机姿态的小卡（不切球面），法线指向局部叶簇中心 + 30% 向上
    function addRandomCard(b, center, size, color, clusterCenter, rnd, wide, squash) {
      const yaw = rnd() * Math.PI * 2;
      const pitch = (rnd() - 0.5) * 1.2;
      const roll = rnd() * Math.PI * 2;
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      const cr = Math.cos(roll), sr = Math.sin(roll);
      // 基础基向量经 yaw → pitch → roll
      let u = { x: cy, y: 0, z: -sy };
      let v = { x: sy * sp, y: cp, z: cy * sp };
      const u2 = V.add(V.mul(u, cr), V.mul(v, sr));
      const v2 = V.add(V.mul(u, -sr), V.mul(v, cr));
      const hw = size * 0.5 * (wide === undefined ? 1 : wide);
      const hh = size * 0.5 * (squash === undefined ? 1 : squash);
      const a = V.add(center, V.add(V.mul(u2, -hw), V.mul(v2, -hh)));
      const bb = V.add(center, V.add(V.mul(u2, hw), V.mul(v2, -hh)));
      const c = V.add(center, V.add(V.mul(u2, hw), V.mul(v2, hh)));
      const d = V.add(center, V.add(V.mul(u2, -hw), V.mul(v2, hh)));
      const nAt = (q) => V.norm(V.add(V.mul(V.norm(V.sub(q, clusterCenter)), 0.7), V.mul(UP, 0.3)));
      b.quadC(a, bb, c, d, nAt(a), nAt(bb), nAt(c), nAt(d), color, color, color, color,
        [0, 0, 1, 0, 1, 1, 0, 1]);
    }

    // 枝梢叶簇：一簇 = 若干随机姿态小卡 + 局部法线
    function addTipCluster(b, center, radius, cards, color, tint, rnd, baseCol) {
      for (let i = 0; i < cards; i++) {
        const a = rnd() * Math.PI * 2;
        const rr = radius * Math.pow(rnd(), 0.65);
        const dy = (rnd() - 0.45) * radius * 1.15;
        const p = { x: center.x + Math.cos(a) * rr, y: center.y + dy, z: center.z + Math.sin(a) * rr };
        const k = 0.32 + 0.68 * Math.min(1, Math.hypot(p.x, p.z) / Math.max(1, baseCol));
        const sz = radius * (0.85 + 0.70 * rnd());
        // 低枝上的叶簇不许探到地面以下
        p.y = Math.max(p.y, sz * 0.56 + 0.05);
        addRandomCard(b, p, sz, tint(color, k), center, rnd, 1.15, 0.80);
      }
    }

    // 副干：粗气根从横枝一路垂到地面，长成第二根主干
    function addPropTrunk(b, top, radius, color, rnd, colorFn) {
      const lean = (rnd() - 0.5) * 1.6;
      const pts = [
        top,
        { x: top.x + lean * 0.25, y: top.y * 0.70, z: top.z + lean * 0.18 },
        { x: top.x + lean * 0.55, y: top.y * 0.40, z: top.z + lean * 0.42 },
        { x: top.x + lean * 0.85, y: 0.9, z: top.z + lean * 0.66 },
        { x: top.x + lean, y: 0.25, z: top.z + lean * 0.8 },
      ];
      addSweptTube(b, pts, radius * 0.55, radius, 6, color, 14, colorFn);
      // 入土根基外扩
      const base = pts[4];
      addSweptTube(b, [base, { x: base.x, y: 0.20, z: base.z }], radius, radius * 1.25, 6, color, 3, colorFn);
    }

    // 厚板根：扁平截面、顶部凹弧下落、底部压入地下
    function addButtress(b, base, dir, out, height, thick, color, phase) {
      const tx = -dir.z, tz = dir.x;
      const STEPS = 6;
      const rows = [];
      for (let i = 0; i <= STEPS; i++) {
        const t = i / STEPS;
        const d = out * t;
        const y = -0.15 + (height + 0.15) * Math.pow(1 - t, 2.4);
        const w = thick * (1 - 0.78 * t);            // 顶端收到 ~0.15 m
        const wob = Math.sin(t * 7 + phase) * 0.18 * t;
        const cx = base.x + dir.x * d - dir.z * wob;
        const cz = base.z + dir.z * d + dir.x * wob;
        rows.push({
          gl: { x: cx + tx * w * 0.5, y: -0.15, z: cz + tz * w * 0.5 },
          gr: { x: cx - tx * w * 0.5, y: -0.15, z: cz - tz * w * 0.5 },
          tl: { x: cx + tx * w * 0.5, y, z: cz + tz * w * 0.5 },
          tr: { x: cx - tx * w * 0.5, y, z: cz - tz * w * 0.5 },
        });
      }
      const nF = V.norm({ x: tx, y: 0.12, z: tz });
      const nB = V.mul(nF, -1);
      const nT = V.norm({ x: -dir.x * 0.35, y: 1, z: -dir.z * 0.35 });
      for (let i = 0; i < STEPS; i++) {
        const a = rows[i], c = rows[i + 1];
        const v0 = i / STEPS * 2.2, v1 = (i + 1) / STEPS * 2.2;
        b.quad(a.gl, a.tl, c.tl, c.gl, nF, nF, nF, nF, color, [0, v1, 1, v1, 1, v0, 0, v0]);
        b.quad(a.tr, c.tr, c.gr, a.gr, nB, nB, nB, nB, color, [1, v0, 1, v1, 0, v1, 0, v0]);
        b.quad(a.tl, a.tr, c.tr, c.tl, nT, nT, nT, nT, color, [0, v0, 1, v0, 1, v1, 0, v1]);
      }
    }

    // 气生根：顶部喇叭口 + S 形 + 近地分叉入土
    function addAerialRoot(b, top, thick, color, rnd, colorFn) {
      const heavy = thick >= 0.10;
      const sides = heavy ? 6 : 4;
      const samples = heavy ? 14 : 9;
      // 70% 入土成支柱根，30% 悬在半空自然收尖
      const grounded = rnd() < 0.70;
      const endY = grounded ? 0.10 : 2.4 + rnd() * 4.2;
      const len = Math.max(0.8, top.y - endY);
      const a0 = rnd() * Math.PI * 2;
      const sway = 0.30 + rnd() * 0.55;
      const pts = [];
      for (let k = 0; k <= 6; k++) {
        const t = k / 6;
        const wob = Math.sin(t * 3.1 + a0) * sway * (0.25 + 0.75 * t);
        pts.push({
          x: top.x + Math.cos(a0 + t * 1.2) * wob,
          y: top.y - len * t,
          z: top.z + Math.sin(a0 + t * 1.2) * wob,
        });
      }
      // 上端接枝、下端入土略外扩；悬空根收到近乎零
      const rTop = thick * (heavy ? 1.45 : 1.15);
      const rEnd = grounded ? thick * 1.20 : thick * 0.10;
      addSweptTube(b, pts, rTop, rEnd, sides, color, samples, colorFn);

      // 粗根偶尔分叉
      if (heavy && rnd() < 0.35) {
        const at = pts[3];
        const a2 = a0 + (rnd() < 0.5 ? 1 : -1) * (0.6 + rnd() * 0.7);
        const len2 = len * (0.30 + 0.25 * rnd());
        const q1 = { x: at.x + Math.cos(a2) * len2 * 0.4, y: at.y - len2 * 0.5, z: at.z + Math.sin(a2) * len2 * 0.4 };
        const q2 = { x: q1.x + Math.cos(a2) * len2 * 0.3, y: Math.max(endY, q1.y - len2 * 0.6), z: q1.z + Math.sin(a2) * len2 * 0.3 };
        addSweptTube(b, [at, q1, q2], thick * 0.45, thick * 0.12, 4, color, 7, colorFn);
      }
    }

    function buildBanyan(cfg, rnd, H, crownR, trunkR, bark, leafBase, tint, lod) {
      const barkB = new Builder();
      const leafB = new Builder();
      // 一个真正空掉的扇区：不是"圆弧上压一点"，而是让俯视读成 C 形/偏冠
      const gapA = rnd() * Math.PI * 2;
      const gapW = 1.0 + rnd() * 0.5;
      const gap2A = gapA + Math.PI * (0.75 + 0.9 * rnd());
      const gap2W = 0.55 + 0.45 * rnd();
      const gapDist = (a) => Math.abs(Math.atan2(Math.sin(a - gapA), Math.cos(a - gapA)));
      const gap2Dist = (a) => Math.abs(Math.atan2(Math.sin(a - gap2A), Math.cos(a - gap2A)));
      const inAnyGap = (a) => gapDist(a) < gapW * 0.5 || gap2Dist(a) < gap2W * 0.5;

      // 榕树专用 L1：主干 + 4 根低主枝 + 5 个外层叶团
      if (lod >= 1) {
        const tH = H * 0.30;
        addTaperedSegment(barkB, { x: 0, y: 0, z: 0 }, { x: 0, y: tH * 0.5, z: 0 }, trunkR * 1.7, trunkR * 1.2, 5, bark);
        addTaperedSegment(barkB, { x: 0, y: tH * 0.5, z: 0 }, { x: 0, y: tH, z: 0 }, trunkR * 1.2, trunkR, 5, bark);
        for (let i = 0; i < 4; i++) {
          const az = (i / 4) * Math.PI * 2 + 0.4;
          const tip = { x: Math.cos(az) * crownR * 0.58, y: H * (0.60 + 0.08 * rnd()), z: Math.sin(az) * crownR * 0.58 };
          addTaperedSegment(barkB, { x: 0, y: tH, z: 0 }, tip, trunkR * 0.85, trunkR * 0.30, 4, bark);
          addStarCard(leafB, tip, range(rnd, 4.2, 5.4), tint(leafBase, 0.65 + 0.12 * rnd()), { x: 0, y: 0.6, z: 0 });
        }
        addStarCard(leafB, { x: 0, y: H * 0.78, z: 0 }, 6.0, tint(leafBase, 0.62), { x: 0, y: 1, z: 0 });
        // 外圈不能直接撒叶卡：每团叶必须有一根可见枝托住它。
        // 10 根二级主枝，每根末端 12 张卡；卡围绕枝端而不是悬在空冠里。
        const nSec = 10;
        for (let s = 0; s < nSec; s++) {
          const az = (s / nSec) * Math.PI * 2 + 0.2 + (rnd() - 0.5) * 0.10;
          const tip = {
            x: Math.cos(az) * crownR * (0.62 + 0.20 * rnd()),
            y: H * (0.52 + 0.22 * rnd()),
            z: Math.sin(az) * crownR * (0.62 + 0.20 * rnd()),
          };
          const mid = {
            x: tip.x * 0.55,
            y: H * (0.48 + 0.16 * rnd()),
            z: tip.z * 0.55,
          };
          addSweptTube(barkB, [{ x: 0, y: tH, z: 0 }, mid, tip],
            trunkR * 0.34, trunkR * 0.045, 4, bark, 5);
          const nCards = 12;
          for (let j = 0; j < nCards; j++) {
            const ca = (j / nCards) * Math.PI * 2 + rnd() * 0.7;
            const cr = 0.9 + rnd() * 1.1;
            addStarCard(leafB, {
              x: tip.x + Math.cos(ca) * cr,
              y: tip.y + (rnd() - 0.45) * 0.9,
              z: tip.z + Math.sin(ca) * cr,
            }, range(rnd, 4.0, 6.2), tint(leafBase, 0.55 + 0.22 * rnd()), { x: 0, y: 0.7, z: 0 });
          }
        }
        return {
          bark: barkB.geometry(), leaf: leafB.geometry(), height: H, crownRadius: crownR,
          tris: (barkB.pos.length + leafB.pos.length) / 9,
        };
      }

      // 近地 2.5 m 混青苔色
      const moss = { r: 0.15, g: 0.27, b: 0.11 };
      const barkFn = (y) => {
        const k = Math.max(0, 1 - y / 2.6) * 0.78;
        return {
          r: bark.r * (1 - k) + moss.r * k,
          g: bark.g * (1 - k) + moss.g * k,
          b: bark.b * (1 - k) + moss.b * k,
        };
      };

      // 1) 板根：7 条带厚度的翼板，底部压到 -0.15 m
      const nRoots = 7;
      for (let i = 0; i < nRoots; i++) {
        const a = (i / nRoots) * Math.PI * 2 + (rnd() - 0.5) * 0.35;
        const dir = { x: Math.cos(a), y: 0, z: Math.sin(a) };
        const baseR = trunkR * 1.15;
        addButtress(barkB,
          { x: dir.x * (baseR - trunkR * 0.5), z: dir.z * (baseR - trunkR * 0.5) },
          dir,
          3.0 + rnd() * 1.5,
          3.5 + rnd() * 2.0,
          0.45 + rnd() * 0.32,
          tint(bark, 0.94), (i / nRoots) * 6.28);
      }

      // 2) 多主干
      const nT = cfg.topology.trunkCount[0] + Math.round(rnd() * (cfg.topology.trunkCount[1] - cfg.topology.trunkCount[0]));
      const branchAnchors = [];
      const clusterSeeds = [];
      for (let i = 0; i < nT; i++) {
        const a = (i / nT) * Math.PI * 2 + rnd() * 0.5;
        const baseR = trunkR * (1.0 + 0.9 * rnd());
        const leanOut = crownR * (0.24 + 0.16 * rnd());
        const topY = H * (0.60 + 0.18 * rnd());
        const ctrl = [
          { x: Math.cos(a) * baseR, y: 0, z: Math.sin(a) * baseR },
          { x: Math.cos(a) * baseR * 1.15, y: topY * 0.30, z: Math.sin(a) * baseR * 1.15 },
          { x: Math.cos(a) * (baseR + leanOut * 0.5), y: topY * 0.66, z: Math.sin(a) * (baseR + leanOut * 0.5) },
          { x: Math.cos(a) * (baseR + leanOut * 0.9), y: topY * 0.92, z: Math.sin(a) * (baseR + leanOut * 0.9) },
          { x: Math.cos(a) * (baseR + leanOut), y: topY, z: Math.sin(a) * (baseR + leanOut) },
        ];
        addSweptTube(barkB, ctrl, trunkR * (0.8 + 0.25 * rnd()), trunkR * 0.24, 9, bark, 20, barkFn);
        branchAnchors.push({ ctrl, a, topY, baseR, leanOut });

        // 内拱冠顶枝：向 (0, 0.88H, 0) 收拢，封住中央天窗
        const nCrown = 2 + (rnd() < 0.5 ? 1 : 0);
        for (let c = 0; c < nCrown; c++) {
          const src = {
            x: Math.cos(a) * (baseR + leanOut * 0.55),
            y: topY * 0.78,
            z: Math.sin(a) * (baseR + leanOut * 0.55),
          };
          const tgt = { x: (rnd() - 0.5) * 2.2, y: H * (0.86 + 0.06 * rnd()), z: (rnd() - 0.5) * 2.2 };
          const cps2 = [src];
          for (let s2 = 1; s2 <= 4; s2++) {
            const t = s2 / 4;
            cps2.push({
              x: lerp(src.x, tgt.x, t) + (rnd() - 0.5) * 0.5,
              y: lerp(src.y, tgt.y, Math.pow(t, 0.82)),
              z: lerp(src.z, tgt.z, t) + (rnd() - 0.5) * 0.5,
            });
          }
          addSweptTube(barkB, cps2, trunkR * 0.30, trunkR * 0.05, 6, bark, 9, barkFn);
          for (let t = 1; t < cps2.length; t++) clusterSeeds.push(cps2[t]);
        }

        // 横枝：波浪 + 末端上翘 + 强力渐细
        const nB = 4 + Math.round(rnd() * 1.6);
        for (let k = 0; k < nB; k++) {
          const u = 0.34 + 0.58 * (k / Math.max(1, nB - 1));
          const src = {
            x: Math.cos(a) * (baseR + leanOut * u),
            y: topY * u,
            z: Math.sin(a) * (baseR + leanOut * u),
          };
          const az = a + (rnd() - 0.5) * 1.4;
          const len = crownR * (0.42 + 0.24 * rnd()) * (0.92 + 0.16 * rnd());
          const cps = [src];
          let q = src;
          let dir = V.norm({ x: Math.cos(az), y: 0.14 - 0.10 * u, z: Math.sin(az) });
          for (let s2 = 0; s2 < 7; s2++) {
            const wob = Math.sin(s2 * 1.35 + k * 2.1 + i) * 0.55;
            dir = V.norm({
              x: dir.x + Math.cos(az + 1.57) * wob * 0.45,
              y: dir.y - 0.075 - (s2 >= 4 ? 0.075 : 0) + Math.sin(s2 * 2.2 + i) * 0.035,
              z: dir.z + Math.sin(az + 1.57) * wob * 0.45,
            });
            q = V.add(q, V.mul(dir, len / 7));
            cps.push(q);
          }
          addSweptTube(barkB, cps, trunkR * 0.34, trunkR * 0.05, 6, bark, 13, barkFn);

          // 侧小枝：从横枝中段抽出，末端挂叶，遮住"横梁"
          const nTwig = 2;
          for (let tw = 0; tw < nTwig; tw++) {
            const from = cps[2 + tw * 2] || cps[2];
            const az2 = az + (tw ? 1 : -1) * (0.8 + rnd() * 0.8);
            const L2 = 2.2 + rnd() * 2.4;
            const tdir = V.norm({ x: Math.cos(az2), y: 0.12 + rnd() * 0.18, z: Math.sin(az2) });
            const t1 = V.add(from, V.mul(tdir, L2 * 0.55));
            const t2 = V.add(t1, V.mul(V.norm({ x: tdir.x, y: tdir.y - 0.18, z: tdir.z }), L2 * 0.45));
            addSweptTube(barkB, [from, t1, t2], trunkR * 0.10, trunkR * 0.03, 4, bark, 6, barkFn);
            clusterSeeds.push(t1, t2);
          }

          // 收集枝梢（稍后成簇）
          for (let t = 1; t < cps.length; t++) clusterSeeds.push(cps[t]);

          // 副干：从这条横枝拉下 1-2 根
          const nProp = rnd() < 0.40 ? 1 : 0;
          for (let p2 = 0; p2 < nProp; p2++) {
            const pt = cps[2 + Math.floor(rnd() * 2)];
            if (!pt || pt.y < 5) continue;
            clusterSeeds.push({ x: pt.x, y: pt.y - 0.4, z: pt.z });
            addPropTrunk(barkB, pt, 0.22 + rnd() * 0.12, tint(bark, 0.95), rnd, barkFn);
          }

          // 气生根
          const nAerial = rnd() < 0.45 ? 1 : 0;   // 城市榕树只留少量气根
          for (let r2 = 0; r2 < nAerial; r2++) {
            const cl = Math.floor(rnd() * 2);            // 聚成 1-2 处
            const t = Math.min(cps.length - 1, 2 + cl + (rnd() < 0.3 ? 1 : 0));
            const basePt = cps[Math.min(cps.length - 1, t)];
            if (basePt.y < 4) continue;
            const thick = rnd() < 0.34 ? 0.115 + rnd() * 0.06 : 0.045 + rnd() * 0.035;
            addAerialRoot(barkB, basePt, thick, tint(bark, 0.92), rnd, barkFn);
          }
        }
      }

      // 3) 子伞盖：枝梢各成一簇，簇间留凹陷
      for (const tp of clusterSeeds) {
        const ta = Math.atan2(tp.z, tp.x);
        if (inAnyGap(ta) && Math.hypot(tp.x, tp.z) > crownR * 0.22 && rnd() < 0.75) continue;
        const rad = 1.35 + rnd() * 0.55;
        addTipCluster(leafB, tp, rad, 46 + Math.round(rnd() * 18),
          leafBase, tint, rnd, crownR);
      }
      // 冠心封顶大簇
      addTipCluster(leafB, { x: 0, y: H * 0.86, z: 0 }, 2.4, 34, leafBase, tint, rnd, crownR);

      // 冠层：偏心叶团 + 角度相关的非圆包络；俯视不再是正圆
      const LOBES = 8;
      const lobePhase = rnd() * Math.PI * 2;
      const phase2Angle = rnd() * Math.PI * 2;
      // 多频噪声边界：不是解析花瓣，也不是圆；每个方位半径都不同
      const nP1 = rnd() * Math.PI * 2, nP2 = rnd() * Math.PI * 2;
      const nP3 = rnd() * Math.PI * 2, nP4 = rnd() * Math.PI * 2;
      const crownEdge = (a) => Math.max(0.46, Math.min(1.06,
        0.64 + 0.17 * Math.sin(3 * a + nP1) + 0.12 * Math.sin(7 * a + nP2)
        + 0.08 * Math.sin(11 * a + nP3) + 0.05 * Math.sin(17 * a + nP4)));
      const angDist = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
      const lobes = [];
      for (let i = 0; i < LOBES; i++) {
        const az = (i / LOBES) * Math.PI * 2 + lobePhase + (rnd() - 0.5) * 0.55;
        lobes.push({
          az,
          rr: crownR * (0.50 + 0.45 * rnd()),
          y: H * (0.48 + 0.32 * rnd()),
          spread: crownR * (0.18 + 0.14 * rnd()),
        });
      }
      // 偏心 + 单个缺口：避免解析波瓣又读成规则花瓣
      const eccA = rnd() * Math.PI * 2;
      const eccMag = crownR * (0.16 + 0.12 * rnd());
      const notchA = eccA + Math.PI * (0.7 + 0.6 * rnd());
      const notchW = 0.22 + 0.20 * rnd();
      // 冠缘外伸：成簇地伸出，而不是沿包络均匀撒一圈
      // 每组有自己的方位、宽度、外伸距离；组间留空，才不会读成一条弧
      const nClumpEdge = 12 + Math.round(rnd() * 6);
      for (let c = 0; c < nClumpEdge; c++) {
        const a0 = rnd() * Math.PI * 2;
        if (inAnyGap(a0)) continue;
        const spread = 0.035 + 0.11 * rnd();
        const baseR = crownR * crownEdge(a0) * (0.92 + 0.24 * rnd());
        // 冠缘每一簇先抽一根可见侧枝，叶卡围绕枝端，不是直接撒在包络上
        const edgeTip = {
          x: Math.cos(a0) * baseR * 0.94,
          y: H * (0.54 + 0.30 * rnd()),
          z: Math.sin(a0) * baseR * 0.94,
        };
        const edgeRoot = {
          x: Math.cos(a0) * crownR * 0.36,
          y: H * (0.48 + 0.16 * rnd()),
          z: Math.sin(a0) * crownR * 0.36,
        };
        addTaperedSegment(barkB, edgeRoot, edgeTip, trunkR * 0.24, trunkR * 0.035, 4, bark);
        const n = 4 + Math.round(rnd() * 5);
        for (let j = 0; j < n; j++) {
          const a = a0 + (rnd() - 0.5) * spread;
          const off = 0.7 + 1.5 * rnd();
          const p = {
            x: edgeTip.x + Math.cos(a) * off,
            y: edgeTip.y + (rnd() - 0.45) * 1.4,
            z: edgeTip.z + Math.sin(a) * off,
          };
          addRandomCard(leafB, p, 1.8 + 1.8 * rnd(),
            tint(leafBase, 0.34 + 0.30 * rnd()), edgeTip, rnd, 1.2, 0.8);
        }
      }

      let inner = 0, outer = 0;
      const rCut = crownR * 0.5;
      for (let i = 0; i < leafB.pos.length; i += 9) {
        const cx = (leafB.pos[i] + leafB.pos[i + 3] + leafB.pos[i + 6]) / 3;
        const cz = (leafB.pos[i + 2] + leafB.pos[i + 5] + leafB.pos[i + 8]) / 3;
        if (Math.hypot(cx, cz) < rCut) inner++; else outer++;
      }

      return {
        leafInnerFrac: inner / Math.max(1, inner + outer),
        bark: barkB.geometry(),
        leaf: leafB.geometry(),
        height: H,
        crownRadius: crownR,
        tris: (barkB.pos.length + leafB.pos.length) / 9,
      };
    }

    function addCurtain(b, top, len, width, yaw, leafBase, tint, dir, archOut = 0, shadeMul = 1, slicesOverride = 0) {
      // 每根柳丝从附着枝干坐标 top 出发，顺着枝干切向 dir 自然弯出后受重力垂落
      const tiltX = (rndGlobal() - 0.5) * 0.12;
      const tiltZ = (rndGlobal() - 0.5) * 0.12;
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      const sides = [{ x: cy, y: 0, z: sy }, { x: -sy, y: 0, z: cy }];
      const swayDir = { x: -sy, z: cy };
      const rad = { x: top.x, z: top.z };
      const rl = Math.hypot(rad.x, rad.z) || 1;
      const outDir = dir ? V.norm({ x: dir.x, y: 0, z: dir.z }) : { x: rad.x / rl, z: rad.z / rl };
      const SLICES = slicesOverride > 0 ? slicesOverride : (len > 5.2 ? 4 : 3);
      const swing = rndGlobal() * Math.PI * 2;
      const freq = 1.4 + rndGlobal() * 1.9;
      const amp = 0.04 + rndGlobal() * 0.11;
      const phase2 = rndGlobal() * Math.PI * 2;
      const outwardSpan = archOut > 0 ? archOut : (0.28 + rndGlobal() * 0.42);
      const lane = Math.floor(rndGlobal() * 4);
      const u0 = lane * 0.25 + 0.012;
      const u1 = (lane + 1) * 0.25 - 0.012;
      const vSpan = Math.min(1.0, Math.max(0.32, len / 5.5));
      const wStart = 0.90 + rndGlobal() * 0.18;
      const wEnd = 0.74 + rndGlobal() * 0.22;
      const wobble = 0.06 + rndGlobal() * 0.08;
      const carryY = dir ? Math.max(0.04, Math.min(0.11, (dir.y + 0.25) * 0.20)) : 0.04;
      const pos = (t) => {
        const sway = Math.sin(t * freq + swing) * amp * len * t
          + Math.sin(t * 4.3 + phase2) * 0.02 * len * t;
        const arch = Math.sin(Math.min(1, t * 1.35) * Math.PI * 0.5);
        return {
          x: top.x + outDir.x * outwardSpan * arch + tiltX * len * t + swayDir.x * sway,
          y: top.y + carryY * arch * (1 - t) - len * t,
          z: top.z + outDir.z * outwardSpan * arch + tiltZ * len * t + swayDir.z * sway,
        };
      };
      const widthAt = (t) => width * 0.5 * (wStart + (wEnd - wStart) * t)
        * (1 + wobble * Math.sin(t * 5.7 + swing));
      for (const side of sides) {
        const n = V.norm({ x: side.z, y: 0, z: -side.x });
        for (let i = 0; i < SLICES; i++) {
          const t0 = i / SLICES, t1 = (i + 1) / SLICES;
          const p0 = pos(t0), p1 = pos(t1);
          const w0 = widthAt(t0);
          const w1 = widthAt(t1);
          const a = { x: p0.x - side.x * w0, y: p0.y, z: p0.z - side.z * w0 };
          const bb = { x: p0.x + side.x * w0, y: p0.y, z: p0.z + side.z * w0 };
          const cc = { x: p1.x + side.x * w1, y: p1.y, z: p1.z + side.z * w1 };
          const d = { x: p1.x - side.x * w1, y: p1.y, z: p1.z - side.z * w1 };
          const k = (0.58 + 0.42 * ((t0 + t1) / 2)) * shadeMul;
          // CanvasTexture flipY=true：v=1 对应画布顶部（枝条起端），v=0 对应画布底部（收尖末梢）
          const v0 = vSpan * (1 - t0), v1 = vSpan * (1 - t1);
          b.quad(a, bb, cc, d, n, n, n, n, tint(leafBase, k), [u0, v0, u1, v0, u1, v1, u0, v1]);
        }
      }
    }


    // 三片星形团簇（切于球面，倾角有限）——避免侧看成竖条
    function addStarCard(b, center, size, color, crownCenter, wide, squash) {
      let n = V.norm(V.sub(center, crownCenter));
      if (V.len(n) < 1e-4) n = { x: 0, y: 1, z: 0 };
      const ref = Math.abs(n.y) > 0.92 ? { x: 1, y: 0, z: 0 } : UP;
      const s0 = V.norm(V.cross(ref, n));
      const up = V.norm(V.cross(n, s0));
      const hw = size * 0.5 * (wide === undefined ? 1 : wide);
      const hh = size * 0.5 * (squash === undefined ? 1 : squash);
      const sn = V.norm(V.sub(center, crownCenter));   // 球面法线
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2;
        const side = V.norm(V.add(V.mul(s0, Math.cos(a)), V.mul(up, Math.sin(a))));
        const up2 = V.norm(V.cross(n, side));
        const tilt = (k - 1) * 0.18;                    // ±10° 左右
        const u2 = V.norm(V.add(V.mul(up2, Math.cos(tilt)), V.mul(n, Math.sin(tilt))));
        const a0 = V.add(center, V.add(V.mul(side, -hw), V.mul(u2, -hh)));
        const b0 = V.add(center, V.add(V.mul(side, hw), V.mul(u2, -hh)));
        const c0 = V.add(center, V.add(V.mul(side, hw), V.mul(u2, hh)));
        const d0 = V.add(center, V.add(V.mul(side, -hw), V.mul(u2, hh)));
        b.quad(a0, b0, c0, d0, sn, sn, sn, sn, color, [0, 0, 1, 0, 1, 1, 0, 1]);
      }
    }

    let rndGlobal = Math.random;
    let crownCenterGlobal = { x: 0, y: 10, z: 0 };

    function buildWeeping(cfg, rnd, H, crownR, trunkR, bark, leafBase, tint, lod) {
      rndGlobal = rnd;
      crownCenterGlobal = { x: 0, y: H * 0.65, z: 0 };
      const barkB = new Builder();
      const willowB = new Builder();   // 单枝垂柳丝（长条图集）
      const blobB = new Builder();     // L0 保持空（统一走 willow）；L1 留少量内胆代理

      const lean = (rnd() - 0.5) * 0.20;
      const trunkH = H * range(rnd, 0.25, 0.32);

      // 垂柳 L1 代理：主干 + 5 根大枝 + ~50 根低面数垂丝（~550 tri，保留垂柳轮廓与质感）
      if (lod === 1) {
        let p = { x: 0, y: 0, z: 0 };
        const pMid = { x: lean * 0.5, y: trunkH * 0.5, z: lean * 0.2 };
        const pTop = { x: lean * 1.1, y: trunkH, z: lean * 0.4 };
        addTaperedSegment(barkB, p, pMid, trunkR * 1.4, trunkR * 0.9, 5, bark);
        addTaperedSegment(barkB, pMid, pTop, trunkR * 0.9, trunkR * 0.65, 5, bark);
        for (let i = 0; i < 7; i++) {
          const az = (i / 7) * Math.PI * 2 + 0.3 * rnd();
          const mid = {
            x: pTop.x + Math.cos(az) * crownR * 0.38,
            y: H * range(rnd, 0.60, 0.72),
            z: pTop.z + Math.sin(az) * crownR * 0.38,
          };
          const tip = {
            x: pTop.x + Math.cos(az) * crownR * 0.74,
            y: H * range(rnd, 0.64, 0.80),
            z: pTop.z + Math.sin(az) * crownR * 0.74,
          };
          addTaperedSegment(barkB, pTop, mid, trunkR * 0.36, trunkR * 0.18, 4, bark);
          addTaperedSegment(barkB, mid, tip, trunkR * 0.18, 0.04, 4, bark);
          for (const anc of [mid, tip]) {
            const nC = anc === tip ? 7 : 5;
            for (let k = 0; k < nC; k++) {
              const fan = (k - (nC - 1) * 0.5) * 0.48;
              const ang = az + fan;
              const top = { x: anc.x, y: anc.y, z: anc.z };
              const len = Math.min(range(rnd, 2.8, 6.4), top.y - 0.4);
              if (len < 1.2) continue;
              addCurtain(willowB, top, len, range(rnd, 0.32, 0.46), rnd() * Math.PI, leafBase, tint,
                { x: Math.cos(ang), y: 0.05, z: Math.sin(ang) }, range(rnd, 0.30, 0.85), 0.85, 2);
            }
          }
        }
        // 顶冠补少量垂丝 + 2 个小内衬簇（满足 LOD leaf 部件非空契约）
        for (let i = 0; i < 8; i++) {
          const az = (i / 8) * Math.PI * 2;
          const top = { x: Math.cos(az) * crownR * 0.25, y: H * 0.86, z: Math.sin(az) * crownR * 0.25 };
          addCurtain(willowB, top, H * 0.45, 0.32, rnd() * Math.PI, leafBase, tint,
            { x: Math.cos(az), y: 0.10, z: Math.sin(az) }, 0.55, 0.80, 2);
        }
        addStarCard(blobB, { x: 0, y: H * 0.72, z: 0 }, 1.6, tint(leafBase, 0.55), { x: 0, y: H * 0.64, z: 0 });
        addStarCard(blobB, { x: 0, y: H * 0.80, z: 0 }, 1.4, tint(leafBase, 0.60), { x: 0, y: H * 0.64, z: 0 });
        return {
          leafInnerFrac: 0.3,
          bark: barkB.geometry(),
          leaf: blobB.geometry(),
          willow: willowB.geometry(),
          height: H,
          crownRadius: crownR,
          tris: (barkB.pos.length + blobB.pos.length + willowB.pos.length) / 9,
        };
      }

      // 1) 主干：只到 ~1/3 高，错开附着分叉点
      let prev = { x: 0, y: 0, z: 0 };
      const trunkPts = [];
      for (let i = 0; i < 4; i++) {
        const t0 = i / 4, t1 = (i + 1) / 4;
        const p1 = { x: lean * t1 * 1.2, y: trunkH * t1, z: lean * 0.4 * t1 };
        addTaperedSegment(barkB, prev, p1,
          trunkR * (1 - 0.30 * t0) * (i === 0 ? 1.45 : 1),
          trunkR * (1 - 0.30 * t1), 8, bark);
        trunkPts.push(p1);
        prev = p1;
      }

      // 2) 一级主枝 → 二级枝 → 三级纤细垂弧枝：
      //    中央枝向上拱到 0.86–0.93 H 再外展，外围枝伸展到 ~0.80×crownR；
      //    三级枝用 3 段平滑下弧至 6 mm，所有垂柳丝 100% 直接长在这些实体枝段上（绝不悬空）。
      const nPrim = Math.round(range(rnd, 5, 6.2));
      const nCentral = 3;
      const domeTop = H * 0.94;
      const clampSkel = (p) => {
        const u = Math.min(1, Math.max(0, p.y / H));
        const maxR = crownR * (0.24 + 0.56 * Math.sin(u * Math.PI));
        const rad = Math.hypot(p.x, p.z);
        if (rad > maxR && rad > 1e-6) { const k = maxR / rad; p.x *= k; p.z *= k; }
        p.y = Math.min(p.y, domeTop);
        return p;
      };
      const attachPts = [];

      const limbs = [];
      for (let i = 0; i < nCentral; i++) {
        const origin = trunkPts[3];
        limbs.push({
          origin,
          az: (i / nCentral) * Math.PI * 2 + rnd() * 0.7,
          elev: range(rnd, 1.18, 1.36),
          top: H * range(rnd, 0.86, 0.93),
          flat: 0.055,
          central: true,
        });
      }
      for (let i = 0; i < nPrim; i++) {
        const tFrac = 0.72 + 0.28 * (i / Math.max(1, nPrim - 1));
        const origin = {
          x: trunkPts[3].x * tFrac,
          y: Math.max(1.2, trunkPts[3].y * tFrac),
          z: trunkPts[3].z * tFrac,
        };
        limbs.push({
          origin,
          az: (i / nPrim) * Math.PI * 2 + 0.3 + rnd() * 0.35,
          elev: range(rnd, 0.66, 0.92),
          top: H * range(rnd, 0.56, 0.74),
          flat: 0.12,
          central: false,
        });
      }

      const addFineTwig = (start, baseDir, rStart) => {
        let q = start;
        let d = V.norm(baseDir);
        let r = rStart;
        const L3 = range(rnd, 1.05, 1.75);
        const SEGS3 = 3;
        let prevOk = null;
        for (let u = 0; u < SEGS3; u++) {
          d = V.norm({ x: d.x, y: d.y - 0.14, z: d.z });
          const q2 = clampSkel(V.add(q, V.mul(d, L3 / SEGS3)));
          if (V.len(V.sub(q2, q)) < 0.10) {
            if (prevOk) prevOk.isTip = true;
            break;
          }
          const rNext = u === SEGS3 - 1 ? 0.006 : Math.max(0.009, r * 0.62);
          addTaperedSegment(barkB, q, q2, r, rNext, 3, bark);
          if (u === 0) {
            const mid = { x: (q.x + q2.x) * 0.5, y: (q.y + q2.y) * 0.5, z: (q.z + q2.z) * 0.5 };
            attachPts.push({ p: mid, dir: d, level: 3, isTip: false });
          }
          prevOk = { p: q2, dir: d, level: 3, isTip: u === SEGS3 - 1 };
          attachPts.push(prevOk);
          q = q2; r = rNext;
        }
      };

      for (const lm of limbs) {
        const az = lm.az, elev = lm.elev;
        let p = { ...lm.origin };
        let dir = V.norm({ x: Math.cos(az) * Math.cos(elev), y: Math.sin(elev), z: Math.sin(az) * Math.cos(elev) });
        const L = (lm.top - p.y) / Math.max(0.32, Math.sin(elev)) * range(rnd, 0.86, 1.04);
        const SEGS = 5;
        let r = trunkR * (lm.central ? 0.35 : 0.38);
        let lastNode = null;
        for (let s = 0; s < SEGS; s++) {
          dir = V.norm({ x: dir.x * 1.01, y: dir.y - lm.flat, z: dir.z * 1.01 });
          const rawNext = V.add(p, V.mul(dir, L / SEGS));
          const tipT = s === SEGS - 1 ? 0.88 : 1;
          const p2b = clampSkel(s === SEGS - 1 ? V.add(p, V.mul(dir, (L / SEGS) * tipT)) : rawNext);
          if (V.len(V.sub(p2b, p)) < 0.15) {
            if (lastNode) lastNode.isTip = true;
            break;
          }
          const rNext = s === SEGS - 1 ? Math.max(0.014, r * 0.45) : Math.max(0.022, r * 0.70);
          addTaperedSegment(barkB, p, p2b, r, rNext, 5, bark);
          // 靠近主干的内/中段一级枝（s = 1..3）同样生出内层垂帘，避免树心空洞
          if (s >= 1 && s <= 3) {
            const mid1 = { x: (p.x + p2b.x) * 0.5, y: (p.y + p2b.y) * 0.5, z: (p.z + p2b.z) * 0.5 };
            attachPts.push({ p: mid1, dir, level: 1, isTip: false });
            attachPts.push({ p: p2b, dir, level: 1, isTip: false });
          } else if (s === 0) {
            const mid0 = { x: (p.x + p2b.x) * 0.5, y: (p.y + p2b.y) * 0.5, z: (p.z + p2b.z) * 0.5 };
            attachPts.push({ p: mid0, dir, level: 1, isTip: false });
          }
          lastNode = { p: p2b, dir, level: 1, isTip: s === SEGS - 1 };
          if (s === SEGS - 1) addFineTwig(p2b, { x: dir.x, y: dir.y - 0.06, z: dir.z }, rNext);
          p = p2b; r = rNext;

          // 二级枝左右扇形分叉（内中段挂垂帘，末梢只接 1 根细弧枝收细收疏）
          if (s >= 1 && s <= 3) {
            const sideSign = (s % 2 === 1 ? 1 : -1);
            const nSec = 2;
            for (let b = 0; b < nSec; b++) {
              const sgn = b === 0 ? sideSign : -sideSign;
              const az2 = az + sgn * range(rnd, 0.45, 0.95);
              let d2 = V.norm({
                x: dir.x * 0.62 + Math.cos(az2) * 0.74,
                y: dir.y + (lm.central ? 0.06 : -0.02),
                z: dir.z * 0.62 + Math.sin(az2) * 0.74,
              });
              let q = p, r2 = Math.max(0.018, r * 0.56);
              const L2 = range(rnd, 1.35, 2.35);
              let lastSec = null;
              for (let t = 0; t < 3; t++) {
                d2 = V.norm({ x: d2.x, y: d2.y - 0.11, z: d2.z });
                const q2 = clampSkel(V.add(q, V.mul(d2, L2 / 3)));
                if (V.len(V.sub(q2, q)) < 0.12) {
                  if (lastSec) lastSec.isTip = true;
                  break;
                }
                const r2Next = t === 2 ? Math.max(0.009, r2 * 0.48) : Math.max(0.014, r2 * 0.66);
                addTaperedSegment(barkB, q, q2, r2, r2Next, 4, bark);
                lastSec = { p: q2, dir: d2, level: 2, isTip: false };
                if (t <= 1) {
                  const mid2 = { x: (q.x + q2.x) * 0.5, y: (q.y + q2.y) * 0.5, z: (q.z + q2.z) * 0.5 };
                  attachPts.push({ p: mid2, dir: d2, level: 2, isTip: false });
                  attachPts.push(lastSec);
                } else {
                  attachPts.push(lastSec);
                }
                if (t === 2) {
                  const twigAz = Math.atan2(d2.z, d2.x) + (rnd() - 0.5) * 0.45;
                  addFineTwig(q2, {
                    x: Math.cos(twigAz) * 0.85,
                    y: d2.y - 0.04,
                    z: Math.sin(twigAz) * 0.85,
                  }, r2Next);
                }
                q = q2; r2 = r2Next;
              }
            }
          }
        }
      }

      // 3) 单枝柳丝：内中层枝干垂帘更饱满（贴近主干也有分层垂丝），枝条末梢逐级变细变疏
      for (const ap of attachPts) {
        let cnt = ap.isTip ? 1 : (ap.level === 3 ? 1 : 2);
        if (ap.level === 2 && !ap.isTip && rnd() < 0.14) cnt = 1;
        const clusterEndFrac = 0.12 + 0.50 * Math.pow(rnd(), 1.15);
        for (let k = 0; k < cnt; k++) {
          const top = { x: ap.p.x, y: ap.p.y + 0.02, z: ap.p.z };
          if (top.y < 1.2) continue;
          const endY = rnd() < 0.16
            ? range(rnd, 0.30, 1.0)
            : top.y * Math.min(0.86, Math.max(0.08, clusterEndFrac + (rnd() - 0.5) * 0.16));
          const maxLen = top.y - endY;
          const short = rnd() < (ap.level === 1 ? 0.35 : 0.25);
          const raw = short ? range(rnd, 1.4, 3.6) : range(rnd, 3.8, 9.2) * (0.82 + 0.36 * rnd());
          const len = Math.min(raw, maxLen);
          if (len < 1.2) continue;
          const rCur = Math.hypot(top.x, top.z);
          const rFrac = rCur / Math.max(1, crownR);
          const fan = cnt === 1 ? (rnd() - 0.5) * 0.35 : (k - (cnt - 1) * 0.5) * 0.55 + (rnd() - 0.5) * 0.35;
          const baseAng = Math.atan2(ap.dir.z, ap.dir.x) + fan;
          const twigDir = { x: Math.cos(baseAng), y: ap.dir.y, z: Math.sin(baseAng) };
          // 内层柳丝（level 1 / 靠主干）少外拱，顺枝垂下填满内部；末梢（isTip）细窄收尖
          const archOut = ap.level === 1
            ? range(rnd, 0.12, 0.34)
            : range(rnd, 0.24, 0.62) * (ap.isTip ? 0.75 : 0.90);
          const width = ap.isTip
            ? range(rnd, 0.12, 0.17)
            : ap.level === 3
              ? range(rnd, 0.15, 0.21)
              : range(rnd, 0.20, 0.28);
          const shade = Math.min(1.0, 0.50 + 0.50 * rFrac);
          addCurtain(willowB, top, len, width, rnd() * Math.PI, leafBase, tint,
            twigDir, archOut, shade);
        }
      }

      let willowMinY = Infinity, willowMaxY = -Infinity;
      for (let i = 1; i < willowB.pos.length; i += 3) {
        willowMinY = Math.min(willowMinY, willowB.pos[i]);
        willowMaxY = Math.max(willowMaxY, willowB.pos[i]);
      }
      let blobMinY = Infinity, blobMaxY = -Infinity;
      for (let i = 1; i < blobB.pos.length; i += 3) {
        blobMinY = Math.min(blobMinY, blobB.pos[i]);
        blobMaxY = Math.max(blobMaxY, blobB.pos[i]);
      }

      let inner = 0, outer = 0;
      const rCut = crownR * 0.5;
      for (const g of [willowB, blobB]) {
        for (let i = 0; i < g.pos.length; i += 9) {
          const cx = (g.pos[i] + g.pos[i + 3] + g.pos[i + 6]) / 3;
          const cz = (g.pos[i + 2] + g.pos[i + 5] + g.pos[i + 8]) / 3;
          if (Math.hypot(cx, cz) < rCut) inner++; else outer++;
        }
      }

      return {
        leafInnerFrac: inner / Math.max(1, inner + outer),
        blobFrac: blobB.pos.length / Math.max(1, blobB.pos.length + willowB.pos.length),
        willowMinY: Number.isFinite(willowMinY) ? willowMinY : 0,
        willowMaxY: Number.isFinite(willowMaxY) ? willowMaxY : 0,
        blobMaxY: Number.isFinite(blobMaxY) ? blobMaxY : 0,
        domeTop,
        bark: barkB.geometry(),
        leaf: blobB.geometry(),
        willow: willowB.geometry(),
        height: H,
        crownRadius: crownR,
        tris: (barkB.pos.length + blobB.pos.length + willowB.pos.length) / 9,
      };
    }

    // ------------------------------------------------------------ 主生成

    /**
     * 毛竹：多根等粗、笔直、不分叉的秆从地面丛生（`docs/tree-topology-coverage.md` §2）。
     *
     * 与其它 builder 的根本差异：**没有"根粗梢细"的分枝层级**。
     * 竹的读感来自三件事：等粗的秆、明显的节环、上半段的竖向窄叶帘。
     * 所以这里不调用通用的 growBranch 递归，而是逐秆扫掠 + 逐节挂叶。
     */
    // ------------------------------------------------------------ 棕榈：单干 + 顶生掌状深裂叶（常见棕树）
    // 棕榈（Trachycarpus fortunei）：单干顶生掌状深裂叶；L0 以 24 片活叶作为成株建模目标，
    // 实际树冠叶数随个体与养护变化。每片叶深裂成 40 条左右的窄裂片；裂片做成真实几何：
    // 底端窄而平 → 中段最宽 → 尖端收尖，沿长度按重力下垂成弧；叶片按老嫩由绿转黄。
    function buildPalmFan(cfg, rnd, H, crownR, trunkR, bark, leafBase, tint, lod) {
      lod = lod || 0;                       // 页面默认不传 lod ⇒ 按 L0 处理
      const barkB = new Builder();
      const leafB = new Builder();
      const lean = (rnd() - 0.5) * H * 0.035;
      // 冠先按"冠顶在 y=0"建好，量出冠高后再定树干顶端高度 —— 这样几何总高正好等于标称树高 H。
      const top = { x: lean, y: 0, z: 0 };

      const mix = (a, b, t) => ({ r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t });
      const smooth = (e0, e1, x) => {
        const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
        return t * t * (3 - 2 * t);
      };

      // 一片掌状深裂叶：dir 是扇面的"前向"轴（= 叶柄来向），270° 扇面朝前展开，
      // 剩下 90° 缺口朝 -dir。叶柄接入基部，并以短 costa 延伸进叶片，不形成羽状长叶轴。
      // colorAt(s)：沿裂片长度 s∈[0,1] 的颜色；droop：裂片下垂系数（重力）；widthK：中段宽度倍数。
      const addFan = (center, dir, radius, segs, widthK, droop, colorAt, phase) => {
        let side = V.cross(UP, dir);
        if (V.len(side) < 1e-4) side = { x: 1, y: 0, z: 0 };
        side = V.norm(side);
        const n = V.norm(V.cross(side, dir));
        const span = Math.PI * 1.5;
        const step = span / segs;
        const fine = lod < 1;                       // L0 三段弧（5 三角），L1 两段（3 三角）
        // 扇心：裂片在内侧连成一片，所以先把内环以内的小圆盘补上（否则扇心是个洞）
        // 加宽扇心内环，让裂片根部在冠顶读成一片结实的叶基，而不是细线聚到一点。
        const rb = radius * 0.24;
        const ring = (th) => V.add(center, V.add(V.mul(side, Math.sin(th) * rb), V.mul(dir, Math.cos(th) * rb)));
        const ringPts = [];
        for (let i = 0; i <= segs; i++) ringPts.push(ring(-span / 2 + i * step));
        const c0 = colorAt(0);
        // 圆盘绕序与 n 一致，否则会被当作背面、法线被翻转成背光面（叶基读成黑半圆）。
        for (let i = 0; i < segs; i++) leafB.triC(center, ringPts[i + 1], ringPts[i], n, n, n, c0, c0, c0);
        for (let i = 0; i < segs; i++) {
          const phi = -span / 2 + (i + 0.5) * step;
          const u = V.add(V.mul(side, Math.sin(phi)), V.mul(dir, Math.cos(phi)));
          const p = V.add(V.mul(side, Math.cos(phi)), V.mul(dir, -Math.sin(phi)));
          // 中央裂片较长、两侧收短；低频起伏 + 每片随机长短
          const shape = 0.78 + 0.22 * Math.pow(Math.max(0, Math.cos(phi)), 0.7);
          const wave = 1 + 0.055 * Math.sin(phi * 2.1 + phase) + 0.025 * Math.sin(phi * 4.3 - phase * 1.8);
          const len = radius * shape * wave * (0.72 + 0.40 * rnd());
          const d = droop * (0.60 + 0.90 * rnd());
          // 中段宽度按该处弧间距取比例，而不是让相邻裂片重叠成一整片；留出可见裂缝。
          const widthFrac = Math.min(0.85, 0.45 + widthK * 0.05);
          const wMid = Math.max(0.006, len * step * widthFrac * 0.5);
          const at = (s, w, sgn) => {
            const q = V.add(center, V.add(V.mul(u, len * s), V.mul(p, w * sgn)));
            q.y -= len * d * s * s;                          // 重力：越靠外越垂，整片成弧
            return q;
          };
          const cB = colorAt(0), cM = colorAt(0.45), cT = colorAt(1);
          const bL = ringPts[i], bR = ringPts[i + 1];   // 基部共用扇心圆盘，裂缝从圆盘外缘开始
          if (fine) {
            const cN = colorAt(0.8);
            const mL = at(0.45, wMid, -1), mR = at(0.45, wMid, 1);
            const wTip = Math.max(0.010, wMid * 0.60);
            const nL = at(0.8, wTip, -1), nR = at(0.8, wTip, 1);
            leafB.quadC(bL, bR, mR, mL, n, n, n, n, cB, cB, cM, cM);
            leafB.quadC(mL, mR, nR, nL, n, n, n, n, cM, cM, cN, cN);
            leafB.triC(nL, nR, at(1, 0, 0), n, n, n, cN, cN, cT);
          } else {
            const mL = at(0.5, wMid, -1), mR = at(0.5, wMid, 1);
            leafB.quadC(bL, bR, mR, mL, n, n, n, n, cB, cB, cM, cM);
            leafB.triC(mL, mR, at(1, 0, 0), n, n, n, cM, cM, cT);
          }
        }
      };

      // 冠顶叶片：最年轻的顶生上举、叶片大而舒展；越老越平展下垂、叶片变小变稀。
      // age 0→1：绿 → 只叶尖变黄 → 整片变黄，同时裂片越来越垂。
      // age 取 1.25 次幂：年轻叶片多一些（参考图冠顶是密的一团），老叶少一些。
      const nLeaf = lod >= 1 ? 8 : 24;
      for (let i = 0; i < nLeaf; i++) {
        const phase = rnd() * Math.PI * 2;
        const age = Math.pow(i / (nLeaf - 1), 1.25);
        const a = i * 2.399963 + (rnd() - 0.5) * 0.76;
        const ageJitter = (rnd() - 0.5) * 0.16;
        const frondAge = Math.max(0, Math.min(1, age + ageJitter));
        const elev = (52 - 96 * frondAge + (rnd() - 0.5) * 22) * Math.PI / 180;
        const dir = { x: Math.cos(a) * Math.cos(elev), y: Math.sin(elev), z: Math.sin(a) * Math.cos(elev) };
        const petioleBase = {
          x: top.x + dir.x * trunkR * 1.25,
          y: top.y + 0.02 - 0.25 * age,
          z: top.z + dir.z * trunkR * 1.25,
        };
        const petioleLength = range(rnd, 0.84, 1.08);                           // 参考树冠包围盒：叶柄加长到 0.78–1.02 m
        const petioleDrop = petioleLength * (0.05 + 0.24 * age);              // 叶片增重后叶柄也逐渐弯垂
        const petioleMid = V.add(petioleBase, V.mul(dir, petioleLength * 0.42));
        const petioleOuter = V.add(petioleBase, V.mul(dir, petioleLength * 0.78));
        const center = V.add(petioleBase, V.mul(dir, petioleLength));
        petioleMid.y -= petioleDrop * 0.22;
        petioleOuter.y -= petioleDrop * 0.72;
        center.y -= petioleDrop;
        // 叶基宽厚、向外迅速收尖；用弯曲扫掠段承重，避免放大的扇叶像插在细针上。
        addSweptTube(leafB, [petioleBase, petioleMid, petioleOuter, center],
          trunkR * 0.46, trunkR * 0.10, 4, tint(leafBase, 0.96), 6);
        const green = tint(leafBase, 0.78 + 0.20 * rnd());
        const yellow = { r: 0.86, g: 0.66, b: 0.16 };
        // 变黄起点（沿裂片长度）：<0.4 全绿；0.4–0.7 只叶尖黄；≥0.7 黄区逐渐吞掉整片
        const yStart = age < 0.70 ? 1.5 : (age < 0.88 ? 0.70 : 0.55 - (age - 0.88) / 0.12 * 0.75);
        // 顶部叶片舒展、叶基更宽；随叶龄增大，叶柄与裂片一起加重下垂。
        addFan(center, dir, 0.94 - 0.24 * age + (rnd() - 0.5) * 0.06, lod >= 1 ? 12 : 40,
          6.0 - 1.8 * age, 0.26 + 0.90 * age,
          (s) => mix(green, yellow, smooth(yStart, yStart + 0.3, s)), phase);
      }

      // 老叶裙：枯黄宿存，贴着树干向下垂成纤维裙（参考图 ①）。L1 也保留 —— 它是剪影的一部分
      {
        const nOld = 8;
        const dead = { r: 0.38, g: 0.27, b: 0.12 };
        for (let i = 0; i < nOld; i++) {
          const phase = rnd() * Math.PI * 2;
          const a = (i / nOld) * Math.PI * 2 + 0.3 + (rnd() - 0.5) * 0.55;
          const down = range(rnd, -85, -72) * Math.PI / 180;
          const dir = { x: Math.cos(a) * Math.cos(down), y: Math.sin(down), z: Math.sin(a) * Math.cos(down) };
          const off = trunkR * range(rnd, 1.2, 1.8);
          const center = {
            x: top.x + Math.cos(a) * off,
            y: top.y - range(rnd, 0.55, 2.20),   // 宿存老叶覆盖树干不同高度
            z: top.z + Math.sin(a) * off,
          };
          // 老叶不是悬空装饰：短叶柄从同高度的树干接到叶片基部（L0 细节）。
          if (lod < 1) {
            const petioleBaseOld = {
              x: top.x + Math.cos(a) * trunkR * 1.05,
              y: center.y + 0.25,
              z: top.z + Math.sin(a) * trunkR * 1.05,
            };
            addSweptTube(leafB, [petioleBaseOld, center], trunkR * 0.20, trunkR * 0.06, 3, dead, 2);
          }
          addFan(center, dir, range(rnd, 0.32, 0.50), lod >= 1 ? 6 : 28, 3.0, 0.55, () => dead, phase);
        }
      }

      // 量冠高 → 定树干顶端 → 把冠整体抬到位
      let crownH = 0;
      let leafR = 0;
      for (let i = 0; i < leafB.pos.length; i += 3) {
        if (leafB.pos[i + 1] > crownH) crownH = leafB.pos[i + 1];
        const r = Math.hypot(leafB.pos[i] - lean, leafB.pos[i + 2]);
        if (r > leafR) leafR = r;
      }
      const topY = Math.max(H * 0.25, H - crownH);
      for (let i = 1; i < leafB.pos.length; i += 3) leafB.pos[i] += topY;

      const ctrl = [
        { x: 0, y: 0, z: 0 },
        { x: lean * 0.16, y: topY * 0.32, z: 0 },
        { x: lean * 0.55, y: topY * 0.67, z: lean * 0.03 },
        { x: lean, y: topY, z: 0 },
      ];
      addSweptTube(barkB, ctrl, trunkR * 1.18, trunkR * 0.72, 8, bark, 16);
      // 顶端叶柄基/冠茎：略加粗，遮住多片叶柄的集中插入点
      addTaperedSegment(barkB, { x: lean * 0.96, y: topY * 0.94, z: 0 }, { x: lean, y: topY, z: 0 },
        trunkR * 1.68, trunkR * 1.42, 8, bark);
      // 树干细节（L0）：断续叶痕环 + 叶基残桩 + 棕衣纤维。肤色顶点色要明显亮于
      // 树干底色（0.92/0.82/0.70），因为 bark 材质会把顶点色乘以深褐 palmBarkTex。
      if (lod < 1) {
        const scar = { r: 1.35, g: 1.15, b: 0.85 };
        const stub = { r: 1.95, g: 1.62, b: 1.02 };
        const fiber = { r: 1.60, g: 1.35, b: 0.95 };
        // 不等距、带缺口的旧叶痕环（不是整圈浅色箍带）
        for (let i = 0; i < 16; i++) {
          const u = 0.10 + (i / 15) * 0.84 + (rnd() - 0.5) * 0.035;
          const y = topY * u;
          const rr = trunkR * (1.18 - 0.46 * u) * 1.06;
          const half = range(rnd, 0.018, 0.038);
          const arcs = 5 + Math.floor(rnd() * 3);
          const offset = rnd() * Math.PI * 2;
          const at = (a, yy) => ({ x: lean * u + Math.cos(a) * rr, y: yy, z: Math.sin(a) * rr });
          for (let k = 0; k < arcs; k++) {
            const a0 = offset + (k / arcs) * Math.PI * 2;
            const a1 = a0 + (Math.PI * 2 / arcs) * range(rnd, 0.55, 0.85);
            const n0 = { x: Math.cos(a0), y: 0, z: Math.sin(a0) };
            const n1 = { x: Math.cos(a1), y: 0, z: Math.sin(a1) };
            barkB.quadC(at(a0, y - half), at(a1, y - half), at(a1, y + half), at(a0, y + half),
              n0, n1, n1, n0, scar, scar, scar, scar);
          }
          if (i % 2 === 0) {
            const a = offset + rnd() * Math.PI * 2;
            const base = at(a, y + half);
            const tip = {
              x: base.x + Math.cos(a) * trunkR * 0.35,
              y: y - range(rnd, 0.09, 0.22),
              z: base.z + Math.sin(a) * trunkR * 0.35,
            };
            addTaperedSegment(barkB, base, tip, trunkR * 0.13, trunkR * 0.055, 4, stub);
          }
        }
        // 棕衣纤维：长短、疏密、色调不等，沿上段披挂
        for (let i = 0; i < 96; i++) {
          const a = rnd() * Math.PI * 2;
          const u = range(rnd, 0.08, 0.99);
          const y = topY * u;
          const rr = trunkR * (1.18 - 0.46 * u) * range(rnd, 1.04, 1.16);
          const cx = lean * u + Math.cos(a) * rr, cz = Math.sin(a) * rr;
          const w = trunkR * range(rnd, 0.07, 0.16);
          const len = range(rnd, 0.30, 1.25);
          const nx = Math.cos(a), nz = Math.sin(a), tx = -nz, tz = nx;
          const n = { x: nx, y: 0, z: nz };
          const fiberCol = i % 4 === 0 ? { r: 1.30, g: 1.06, b: 0.72 } : { r: 1.82, g: 1.52, b: 1.02 };
          barkB.quadC(
            { x: cx - tx * w, y, z: cz - tz * w },
            { x: cx + tx * w, y, z: cz + tz * w },
            { x: cx + tx * w * 0.4 + nx * 0.06, y: y - len, z: cz + tz * w * 0.4 + nz * 0.06 },
            { x: cx - tx * w * 0.4 + nx * 0.06, y: y - len, z: cz - tz * w * 0.4 + nz * 0.06 },
            n, n, n, n, fiberCol, fiberCol, fiberCol, fiberCol
          );
          // 每两根纤维加一片径向交叉片：侧看时纤维团不会退化成一条线
          if (i % 2 === 0) {
            const w2 = w * 0.72;
            barkB.quadC(
              { x: cx - nx * w2, y, z: cz - nz * w2 },
              { x: cx + nx * w2, y, z: cz + nz * w2 },
              { x: cx + nx * w2 * 0.45, y: y - len * 0.78, z: cz + nz * w2 * 0.45 },
              { x: cx - nx * w2 * 0.45, y: y - len * 0.78, z: cz - nz * w2 * 0.45 },
              { x: tx, y: 0, z: tz }, { x: tx, y: 0, z: tz },
              { x: tx, y: 0, z: tz }, { x: tx, y: 0, z: tz },
              fiberCol, fiberCol, fiberCol, fiberCol
            );
          }
        }
        // 树干中段宿存的小片黄褐叶基：贴干向下垂，像参考图里包着干的干燥小叶。
        const dryLeaf = { r: 2.20, g: 1.90, b: 1.20 };
        for (let i = 0; i < 42; i++) {
          const u = range(rnd, 0.12, 0.90);
          const y = topY * u;
          const a = rnd() * Math.PI * 2;
          const nx = Math.cos(a), nz = Math.sin(a), tx = -nz, tz = nx;
          const rr = trunkR * (1.18 - 0.46 * u) * 1.08;
          const len = range(rnd, 0.16, 0.36);
          const w = range(rnd, 0.03, 0.065);
          const at = (s, side, drop) => ({
            x: lean * u + nx * (rr + s * 0.10) + tx * side,
            y: y - s * len * drop,
            z: nz * (rr + s * 0.10) + tz * side,
          });
          const n = { x: nx, y: 0, z: nz };
          barkB.quadC(at(0, -w * 0.4, 0), at(0, w * 0.4, 0),
            at(0.55, w, 0.55), at(0.55, -w, 0.55), n, n, n, n, dryLeaf, dryLeaf, dryLeaf, dryLeaf);
          barkB.triC(at(0.55, -w, 0.55), at(0.55, w, 0.55), at(1, 0, 1),
            n, n, n, dryLeaf, dryLeaf, dryLeaf);
        }
      }

      return {
        // crownRadius 返回实测叶冠半径：叶片尺寸不再由入参 crownR 决定，返回它会让预览与覆盖率闸门按旧尺寸取景
        bark: barkB.geometry(), leaf: leafB.geometry(), height: H, crownRadius: leafR,
        tris: (barkB.pos.length + leafB.pos.length) / 9,
      };
    }

    // ------------------------------------------------------------ 槟榔：单干 + 绿色冠轴 + 顶生羽状复叶
    // 参考图 reference/Areca_catechu-palm-reference.png 的结构分层：
    // 树干（直立细长、灰褐、环状叶痕）+ 绿色冠轴（叶鞘）+ 羽状复叶（中央叶轴 + 成对小叶）+ 冠轴下方果序。
    function buildArecaPalm(cfg, rnd, H, crownR, trunkR, bark, leafBase, tint, lod) {
      const barkB = new Builder();
      const leafB = new Builder();
      const lean = (rnd() - 0.5) * H * 0.05;
      const ctrl = [
        { x: 0, y: 0, z: 0 },
        { x: lean * 0.15, y: H * 0.30, z: 0 },
        { x: lean * 0.55, y: H * 0.62, z: lean * 0.04 },
        { x: lean, y: H * 0.88, z: 0 },
      ];
      addSweptTube(barkB, ctrl, trunkR * 1.15, trunkR * 0.78, 8, bark, 16);
      const trunkTop = ctrl[ctrl.length - 1];

      // 环状叶痕：灰褐干上的浅色环带，间距约 0.35 m（参考图 ①）
      if (lod < 1) {
        const nRing = Math.max(6, Math.round((H * 0.88) / 0.35));
        for (let i = 0; i < nRing; i++) {
          const u = 0.04 + (i / Math.max(1, nRing - 1)) * 0.80;
          const y = H * u;
          const rr = trunkR * (1.15 - 0.37 * (u / 0.88)) * 1.06;
          addTaperedSegment(barkB,
            { x: lean * u, y: y - 0.02, z: 0 }, { x: lean * u, y: y + 0.02, z: 0 },
            rr, rr, 8, { r: 0.78, g: 0.75, b: 0.70 });
        }
      }

      // 绿色冠轴（叶鞘）：平滑圆柱，略膨大；叶柄从它上半段抽出
      const shaftLen = range(rnd, 0.9, 1.2);
      const shaftGreen = { r: 0.34, g: 0.52, b: 0.20 };
      addSweptTube(leafB,
        [trunkTop, { x: lean, y: trunkTop.y + shaftLen * 0.5, z: 0 }, { x: lean, y: trunkTop.y + shaftLen, z: 0 }],
        trunkR * 1.16, trunkR * 1.02, 8, shaftGreen, 4);

      // 羽状复叶：拱形叶轴（先上扬后下垂）+ 两侧成对窄小叶；叶轴与小叶都进 leaf 槽（绿色顶点色）
      const addFrond = (base, a, size, droop, col, pairs) => {
        const out = { x: Math.cos(a), z: Math.sin(a) };
        const side = { x: -Math.sin(a), z: Math.cos(a) };
        const p0 = base;
        const p1 = { x: base.x + out.x * size * 0.34, y: base.y + size * 0.22, z: base.z + out.z * size * 0.34 };
        const p2 = { x: base.x + out.x * size * 0.68, y: base.y + size * (0.16 - droop * 0.14), z: base.z + out.z * size * 0.68 };
        const p3 = { x: base.x + out.x * size * 0.97, y: base.y - size * (0.06 + droop * 0.34), z: base.z + out.z * size * 0.97 };
        const bez = (t) => {
          const u = 1 - t;
          return {
            x: u*u*u*p0.x + 3*u*u*t*p1.x + 3*u*t*t*p2.x + t*t*t*p3.x,
            y: u*u*u*p0.y + 3*u*u*t*p1.y + 3*u*t*t*p2.y + t*t*t*p3.y,
            z: u*u*u*p0.z + 3*u*u*t*p1.z + 3*u*t*t*p2.z + t*t*t*p3.z,
          };
        };
        const rachisCol = { r: col.r * 1.05, g: col.g * 1.08, b: col.b * 0.9 };
        const rachis = [p0, bez(0.33), bez(0.66), p3];
        for (let k = 0; k < 3; k++) {
          addTaperedSegment(leafB, rachis[k], rachis[k + 1],
            size * (0.017 - 0.004 * k), size * (0.010 - 0.002 * k), 3, rachisCol);
        }
        for (let i = 0; i < pairs; i++) {
          const t = 0.06 + 0.90 * (i / Math.max(1, pairs - 1));
          const q = bez(t);
          const len = size * (0.16 + 0.12 * Math.sin(Math.PI * Math.min(1, t * 1.15))) * (0.80 + 0.20 * rnd());
          for (const sgn of [-1, 1]) {
            // 小叶狭长披针形、质地薄而柔韧：整体下垂，越靠叶梢越垂
            const dir = V.norm({
              x: side.x * sgn * 0.88 + out.x * 0.18,
              y: -0.45 - 0.25 * t,
              z: side.z * sgn * 0.88 + out.z * 0.18,
            });
            const tip = V.add(q, V.mul(dir, len));
            const wAxis = V.norm(V.cross(dir, { x: 0, y: 1, z: 0 }));
            const w = len * 0.14;
            const b1 = V.add(q, V.mul(wAxis, -w));
            const b2 = V.add(q, V.mul(wAxis, w));
            const t1 = V.add(tip, V.mul(wAxis, -w * 0.35));
            const t2 = V.add(tip, V.mul(wAxis, w * 0.35));
            const n = V.norm(V.add(V.cross(wAxis, dir), { x: 0, y: 1, z: 0 }));
            leafB.quadC(b1, b2, t2, t1, n, n, n, n, col, col, col, col,
              [0, 0, 1, 0, 1, 1, 0, 1]);
          }
        }
      };

      // 冠顶 8–12 片：最年轻的上扬，越老越下垂；方位按黄金角错开
      const N = lod >= 1 ? 8 : 10;
      for (let i = 0; i < N; i++) {
        const a = i * 2.399963 + (rnd() - 0.5) * 0.4;
        const f = i / (N - 1);
        const droop = 0.10 + 0.75 * f + rnd() * 0.12;
        const base = {
          x: trunkTop.x + Math.cos(a) * trunkR,
          y: trunkTop.y + shaftLen * (0.95 - 0.55 * f),
          z: trunkTop.z + Math.sin(a) * trunkR,
        };
        const size = range(rnd, cfg.foliage.leafCardSize[0], cfg.foliage.leafCardSize[1]) * (lod >= 1 ? 1.25 : 1);
        addFrond(base, a, size, droop, tint(leafBase, 0.72 + 0.24 * rnd()), lod >= 1 ? 18 : 40);
      }

      // 果序：从冠轴下方抽出，下垂，橙红色小果（参考图 ②）
      if (lod < 1) {
        const orange = { r: 0.85, g: 0.36, b: 0.12 };
        const stalkCol = { r: 0.45, g: 0.42, b: 0.18 };
        const up = { x: 0, y: 1, z: 0 };
        const fa = rnd() * Math.PI * 2;
        for (let s = 0; s < 3; s++) {
          const a = fa + (s - 1) * 0.5 + (rnd() - 0.5) * 0.2;
          const len = range(rnd, 0.45, 0.65);
          const p0 = { x: trunkTop.x + Math.cos(a) * trunkR, y: trunkTop.y + 0.05, z: trunkTop.z + Math.sin(a) * trunkR };
          const p1 = { x: p0.x + Math.cos(a) * len * 0.55, y: p0.y + len * 0.12, z: p0.z + Math.sin(a) * len * 0.55 };
          const p2 = { x: p0.x + Math.cos(a) * len * 0.80, y: p0.y - len * 0.75, z: p0.z + Math.sin(a) * len * 0.80 };
          addTaperedSegment(leafB, p0, p1, 0.012, 0.010, 3, stalkCol);
          addTaperedSegment(leafB, p1, p2, 0.010, 0.006, 3, stalkCol);
          for (let k = 0; k < 8; k++) {
            const u = 0.30 + 0.70 * (k / 7);
            const c = {
              x: p1.x + (p2.x - p1.x) * u + (rnd() - 0.5) * 0.08,
              y: p1.y + (p2.y - p1.y) * u + (rnd() - 0.5) * 0.08,
              z: p1.z + (p2.z - p1.z) * u + (rnd() - 0.5) * 0.08,
            };
            const r = range(rnd, 0.035, 0.050);
            for (const ax of [{ x: 1, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }]) {   // 两片交叉的小菱形
              const n = V.norm(V.cross(ax, up));
              leafB.quadC(
                V.add(c, V.mul(ax, -r)),
                V.add(c, V.mul(up, -r)),
                V.add(c, V.mul(ax, r)),
                V.add(c, V.mul(up, r)),
                n, n, n, n, orange, orange, orange, orange);
            }
          }
        }
      }

      return {
        bark: barkB.geometry(), leaf: leafB.geometry(), height: H, crownRadius: crownR,
        tris: (barkB.pos.length + leafB.pos.length) / 9,
      };
    }

    function buildBamboo(cfg, rnd, H, crownR, trunkR, bark, leafBase, tint, lod) {
      lod = lod || 0;                       // 页面默认不传 lod ⇒ 按 L0 处理（否则叶簇会被当成 L2）
      if (!global.DioramaTreePrimitives) throw new Error('tree-archetypes: load tree-primitives.js first');
      const P = global.DioramaTreePrimitives.create(THREE);
      const barkB = new P.Builder();
      const leafB = new P.Builder();
      const nCulm = Math.max(4, Math.round(range(rnd, cfg.topology.culms[0], cfg.topology.culms[1]) * (lod >= 2 ? 0.5 : 1)));
      const footR = Math.max(0.42, crownR * 0.34);   // 参考 tree-08：3%H 处仅 0.14H 宽 ⇒ 基部必须收紧
      const sides = lod === 0 ? 5 : 4;

      for (let i = 0; i < nCulm; i++) {
        // 黄金角 + sqrt 半径：在圆盘上均匀铺开 —— 既不挤在圆心，也不留空洞
        const a = i * 2.399963 + range(rnd, -0.22, 0.22);
        const r0 = footR * Math.sqrt((i + 0.5) / nCulm) * range(rnd, 0.85, 1.0);
        const bx = Math.cos(a) * r0, bz = Math.sin(a) * r0;
        const age = Math.pow(rnd(), 0.75);                  // 0=新竹(细/青绿) 1=老竹(粗/黄绿)
        const h = H * range(rnd, 0.62, 1.02);
        // 单根秆是**笔直**的：沿高度线性外倾（无弓形、无 S 弯）。整丛的"散"靠落地位置与倾角。
        // 倾斜方向偏离径向 ±0.5 rad：正面投影才不会排成平行捆
        const aOut = a + range(rnd, -0.5, 0.5);
        // 毛竹秆近乎直立：只保留 1–3° 的外倾，整丛的"散"仍靠落点与朝向
        const leanOut = range(rnd, 0.04, 0.16) * (crownR - footR) * (0.70 + 0.30 * (r0 / Math.max(0.001, footR)));
        const tx = bx + Math.cos(aOut) * leanOut;
        const tz = bz + Math.sin(aOut) * leanOut;
        const yaw = range(rnd, 0, Math.PI * 2);

        const cPhase = Math.floor(rnd() * 6);              // 每根秆的分枝层错开，避免整丛成环带
        const nNode = Math.round(range(rnd, cfg.topology.nodes[0], cfg.topology.nodes[1]) * (lod >= 1 ? 0.65 : 1));
        const pts = [], radii = [];
        for (let k = 0; k <= nNode; k++) {
          const t = k / nNode;
          const yy = h * Math.pow(t, 0.94);              // 底部节间略长、顶部略短
          const rr = trunkR * (0.98 - 0.22 * t) * (0.80 + 0.34 * age);   // 等粗但分老嫩：直径差 ±17%
          const xx = bx + (tx - bx) * t, zz = bz + (tz - bz) * t;
          if (k === 0 || lod >= 1) { pts.push({ x: xx, y: yy, z: zz }); radii.push(rr); continue; }
          // 每个节：下沿 / 节环（半径 1.30）/ 上沿 —— 三点才能在着色上形成硬环（仅 L0 保留，L1 远景省面数）
          const dy = (h / nNode) * 0.14;
          pts.push({ x: xx, y: yy - dy, z: zz }); radii.push(rr);
          pts.push({ x: xx, y: yy, z: zz });      radii.push(rr * (1.30 - 0.10 * t));
          pts.push({ x: xx, y: yy + dy, z: zz }); radii.push(rr);
        }
        const colorAt = (t) => {
          // 新竹青绿、老竹黄化（age 驱动）
          // 毛竹秆本身偏浅：新竹灰绿、老竹黄绿，且带一层白粉感（整体提亮约 30%）
          // 新竹青绿 → 老竹黄褐；上段受光提亮，但保留老秆的黄
          // 新竹青绿、老竹黄褐：绿→黄棕的差别要能一眼看出来
          const c = { r: 0.26 + 0.34 * age, g: 0.50 - 0.03 * age, b: 0.24 + 0.02 * age };
          const m = { r: 0.50 + 0.24 * age, g: 0.66 - 0.10 * age, b: 0.34 + 0.05 * age };
          const u = { r: 0.62 + 0.18 * age, g: 0.74 - 0.20 * age, b: 0.40 + 0.08 * age };
          const k1 = Math.min(1, t / 0.55), k2 = Math.max(0, (t - 0.55) / 0.45);
          return {
            r: lerp(lerp(c.r, m.r, k1), u.r, k2),
            g: lerp(lerp(c.g, m.g, k1), u.g, k2),
            b: lerp(lerp(c.b, m.b, k1), u.b, k2),
          };
        };
        P.addTube(barkB, pts, radii, sides, (t, q) => {
          const yy = Math.max(0, Math.min(1, q.y / h));
          const tn = Math.pow(yy, 1 / 0.94) * nNode;
          const d = Math.abs(tn - Math.round(tn));
          const c = colorAt(yy);
          // 节环压暗 50%，节下 0.2 节距处给一圈更亮的"白粉环"
          if (d < 0.14) return { r: c.r * 0.50, g: c.g * 0.50, b: c.b * 0.50 };
          // 节下白粉环：新竹更明显，老竹减弱
          if (d > 0.12 && d < 0.34) {
            const k = 1.55 - 0.25 * age;
            return { r: Math.min(1, c.r * k), g: Math.min(1, c.g * (k - 0.05)), b: Math.min(1, c.b * (k - 0.10)) };
          }
          return c;
        });

        // 竹叶的真实结构：节上抽出**斜向上的细杆**（枝），细杆有长度，每根只挂几片细长叶。
        // 关键：**垂直梯度** —— 梢头 8% 不出枝（新梢、叶少而小），0.55–0.65H 最旺（枝最长、叶最多），
        // 基部 0.2H 以下几乎光秆。权重 w = sin(π(t-0.18)/0.80)，两端为 0、中部为 1。
        if (lod <= 1) {
          const tiers = lod === 0 ? 11 : 3;
          for (let c = 0; c < tiers; c++) {
            const t = 0.18 + 0.80 * (((c + cPhase) % tiers) / Math.max(1, tiers - 1));
            const w = Math.max(0, Math.sin(Math.PI * (t - 0.18) / 0.80));
            if (w < 0.12) continue;                      // 梢头与基部不出枝
            const nb = lod === 0 ? (w > 0.86 ? 3 : w > 0.45 ? 2 : 1) : 1;
            const k = Math.min(nNode, Math.max(1, Math.round(t * nNode)));
            const base = pts[Math.min(pts.length - 1, lod === 0 ? k * 3 : k)];
            for (let b2 = 0; b2 < nb; b2++) {
              const inward = rnd() < 0.28;               // 28% 细枝朝内，填冠心
              const ya = yaw + c * 1.7 + b2 * Math.PI + range(rnd, -0.45, 0.45) + (inward ? Math.PI : 0);
              const up = range(rnd, 0.42, 0.78);         // 斜向上 24°–45°
              const bl = range(rnd, 0.40, 0.95) * (0.45 + 0.85 * w);   // 中段最长，上梢最短
              const dir = { x: Math.cos(ya) * Math.cos(up), y: Math.sin(up), z: Math.sin(ya) * Math.cos(up) };
              const tip = {
                x: base.x + dir.x * bl,
                y: base.y + dir.y * bl - 0.05 * bl,
                z: base.z + dir.z * bl,
              };
              const rb = trunkR * 0.16 * (0.55 + 0.60 * w);           // 梢头细枝更细
              P.addTube(barkB, [base, tip], [rb, rb * 0.45], 3,
                () => { const cc = colorAt(t); return { r: cc.r * 0.95, g: cc.g * 0.95, b: cc.b * 0.9 }; });

              // 叶：每根细杆 1–5 片（随 w），梢头少而小
              const nl = lod === 0 ? Math.min(5, Math.max(1, Math.round(1 + 4.5 * w))) : 2;
              const leafScale = 0.55 + 0.55 * w;
              for (let j = 0; j < nl; j++) {
                const f = 0.55 + 0.45 * (j / Math.max(1, nl - 1));
                const px = base.x + dir.x * bl * f;
                const py = base.y + dir.y * bl * f - 0.03 * bl * f;
                const pz = base.z + dir.z * bl * f;
                const a2 = ya + range(rnd, -0.9, 0.9);
                const pitch = range(rnd, -0.30, 0.30);
                const ld = { x: Math.cos(a2) * Math.cos(pitch), y: Math.sin(pitch), z: Math.sin(a2) * Math.cos(pitch) };
                addBlade(leafB, { x: px, y: py, z: pz }, ld,
                  range(rnd, cfg.foliage.leafLen[0], cfg.foliage.leafLen[1]) * leafScale,
                  range(rnd, cfg.foliage.leafWidth[0], cfg.foliage.leafWidth[1]) * leafScale * (lod === 1 ? 4.0 : 1),
                  tint(leafBase, Math.min(1.15, cfg.foliage.innerDark + 0.45 + 0.45 * w)));
              }
            }
          }
          // 梢头：2 片"幼叶"，小而上举 —— 不堆叶团
          const tipP = pts[pts.length - 1];
          for (let j = 0; j < (lod === 0 ? 2 : 1); j++) {
            const ya = (j / 2) * Math.PI * 2 + range(rnd, -0.3, 0.3);
            const pitch = range(rnd, 0.30, 0.60);
            addBlade(leafB, tipP,
              { x: Math.cos(ya) * Math.cos(pitch), y: Math.sin(pitch), z: Math.sin(ya) * Math.cos(pitch) },
              0.16, 0.013, tint(leafBase, 1.05));
          }
        } else {
          const p2 = pts[pts.length - 1];
          for (let j = 0; j < 4; j++) {
            const ya = yaw + (j / 4) * Math.PI * 2;
            addBlade(leafB, p2, { x: Math.cos(ya) * 0.6, y: -0.6, z: Math.sin(ya) * 0.6 },
              0.45, 0.06, tint(leafBase, 0.95));
          }
        }
      }
      return {
        leafInnerFrac: 0,
        bark: barkB.geometry(),
        leaf: leafB.geometry(),
        height: H,
        crownRadius: crownR,
        tris: (barkB.pos.length + leafB.pos.length) / 9,
      };
    }

    /** 竹叶：两段窄四边形 + 下垂；法线朝上偏，侧光下不读成黑片。 */
    function addBlade(b, base, dir, len, wid, col) {
      const nrml = (v) => { const l = Math.hypot(v.x, v.y, v.z) || 1; return { x: v.x / l, y: v.y / l, z: v.z / l }; };
      const d = nrml(dir);
      let s = { x: -d.z, y: 0, z: d.x };
      if (Math.hypot(s.x, s.z) < 1e-4) s = { x: 1, y: 0, z: 0 };
      s = nrml(s);
      const mid = { x: base.x + d.x * len * 0.55, y: base.y + d.y * len * 0.55, z: base.z + d.z * len * 0.55 };
      const d2 = nrml({ x: d.x, y: d.y - 0.55, z: d.z });
      const tip = { x: mid.x + d2.x * len * 0.5, y: mid.y + d2.y * len * 0.5, z: mid.z + d2.z * len * 0.5 };
      const n = { x: 0, y: 1, z: 0 };
      const w0 = wid, w1 = wid * 0.7;
      b.quad(
        { x: base.x - s.x * w0, y: base.y, z: base.z - s.z * w0 },
        { x: base.x + s.x * w0, y: base.y, z: base.z + s.z * w0 },
        { x: mid.x + s.x * w1, y: mid.y, z: mid.z + s.z * w1 },
        { x: mid.x - s.x * w1, y: mid.y, z: mid.z - s.z * w1 },
        n, n, n, n, col, col, col, col, [0, 0, 1, 0, 1, 1, 0, 1]);
      b.tri(
        { x: mid.x - s.x * w1, y: mid.y, z: mid.z - s.z * w1 },
        { x: mid.x + s.x * w1, y: mid.y, z: mid.z + s.z * w1 },
        tip, n, n, n, col, col, col, [0, 0, 1, 0, 1, 0.2]);
    }

    // ------------------------------------------------------------ 云杉共享轮生布局
    // 独立 RNG：L0/L1/L2 同 seed 必须拿到同一层高、枝数、方位、枝长与俯仰角。
    function buildSpruceLayout(cfg, H, crownR, trunkR, variant, seed) {
      const rnd = makeRng((seed ^ 0x85ebca6b) >>> 0);
      const baseY = Math.max(H * 0.145, cfg.dimensions.crownBaseRatio[0] * H) + 0.25;
      const topY = H * 0.975;
      const total = 22 + Math.floor(rnd() * 5);
      const zLo = [baseY, H * 0.265, H * 0.555, H * 0.825];
      const zHi = [H * 0.265, H * 0.555, H * 0.825, topY];
      const zoneNames = ['base', 'lowerMid', 'upperMid', 'top'];
      const pitches = [[-8, 2], [2, 14], [5, 17], [12, 30]];
      const zoneLenMul = [1.20, 1.0, 0.96, 0.92];
      const spans = zLo.map((lo, i) => Math.max(0.1, zHi[i] - lo));
      const totalSpan = spans.reduce((a, b) => a + b, 0);
      const targets = spans.map((s) => total * s / totalSpan);
      const counts = targets.map((t) => Math.max(2, Math.floor(t)));
      let sum = counts.reduce((a, b) => a + b, 0);
      const pick = () => {
        let best = 0;
        for (let i = 1; i < 4; i++) {
          const di = targets[i] - counts[i];
          const db = targets[best] - counts[best];
          if (di > db) best = i;
        }
        return best;
      };
      let guard = 64;
      while (sum < total && guard-- > 0) { counts[pick()]++; sum++; }
      guard = 64;
      while (sum > total && guard-- > 0) {
        let best = -1;
        for (let i = 0; i < 4; i++) {
          if (counts[i] <= 3) continue;
          if (best < 0 || counts[i] > counts[best]) best = i;
        }
        if (best < 0) break;
        counts[best]--; sum--;
      }
      const biasA = rnd() * Math.PI * 2;
      const tiers = [];
      let tierIndex = 0;
      const taperAt = (u) => curveAt(cfg.growthForces.crownProfile, Math.max(0, Math.min(1, u)));
      for (let z = 0; z < 4; z++) {
        const nTiers = counts[z];
        const span = spans[z];
        for (let i = 0; i < nTiers; i++) {
          const t = Math.max(0, Math.min(1, (i + 0.5 + (rnd() - 0.5) * 0.35) / nTiers));
          const inset = z === 0 ? 0.08 : 0.05;
          const y = Math.max(zLo[z] + inset, Math.min(zHi[z] - inset, zLo[z] + t * span));
          const u = y / H;
          const nBase = 8 + Math.floor(rnd() * 3);            // 8–10
          const n = Math.max(6, Math.min(12, nBase + Math.floor(rnd() * 5) - 2));
          const phase = (tierIndex * 2.399963 + rnd() * Math.PI * 2) % (Math.PI * 2);
          const maxSkip = Math.min(2, n - 6);
          let skipped = 0;
          const branches = [];
          for (let k = 0; k < n; k++) {
            const az = phase + (k / n) * Math.PI * 2 + (rnd() - 0.5) * 0.349;
            const skip = skipped < maxSkip && rnd() < 0.15;
            if (skip) skipped++;
            const pr = pitches[z];
            const pitchDeg = pr[0] + (pr[1] - pr[0]) * rnd();
            const env = taperAt(u);
            const lenBase = Math.max(0.35, crownR * env * (0.85 + 0.30 * rnd())) * zoneLenMul[z];
            const len = lenBase * (1 + 0.08 * Math.cos(az - biasA));
            branches.push({ azimuth: az, length: len, pitchDeg, skipped: skip });
          }
          tiers.push({ index: tierIndex, u, y, zone: zoneNames[z], branches });
          tierIndex++;
        }
      }
      const coneCandidates = [];
      for (const t of tiers) {
        if (t.u < 0.42 || t.u > 0.80) continue;
        t.branches.forEach((b, k) => {
          if (!b.skipped) coneCandidates.push({ tier: t.index, branch: k, u: t.u });
        });
      }
      const coneAnchors = [];
      if (coneCandidates.length) {
        const targetCones = Math.min(coneCandidates.length, 2 + Math.floor(rnd() * 5));
        const stride = coneCandidates.length / targetCones;
        for (let i = 0; i < targetCones; i++) {
          const lo = Math.floor(i * stride);
          const hi = Math.max(lo + 1, Math.floor((i + 1) * stride));
          const idx = Math.min(coneCandidates.length - 1, lo + Math.floor(rnd() * Math.max(1, hi - lo)));
          coneAnchors.push(coneCandidates[idx]);
        }
      }
      const spacingMean = tiers.length > 1 ? (tiers[tiers.length - 1].y - tiers[0].y) / (tiers.length - 1) : 0;
      const sigParts = tiers.map((t) => `${t.y.toFixed(3)}:${t.branches.map((b) =>
        `${b.azimuth.toFixed(3)},${b.length.toFixed(3)},${b.pitchDeg.toFixed(2)},${b.skipped ? 1 : 0}`).join(';')}`);
      const sigStr = sigParts.join('|');
      let hash = 2166136261;
      for (let i = 0; i < sigStr.length; i++) {
        hash ^= sigStr.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
      }
      // 冠底目标由布局签名派生（0.09–0.11H）：让不同树的叶基边界自然略变，
      // 作为生成/跳过叶卡的下限，而不是事后把顶点压到同一水平面。
      const crownFloorRatio = 0.09 + 0.02 * ((hash >>> 0) / 4294967296);
      return {
        H, crownR, trunkR, baseY, topY,
        tiers,
        coneAnchors,
        apex: { startY: H * 0.93, endY: topY, cardCount: cfg.foliage.tipCards },
        tierSpacingMean: spacingMean,
        layoutSignature: (hash >>> 0).toString(16),
        crownFloorRatio,
        crownFloorY: H * crownFloorRatio,
      };
    }

    // LOD 专用：按统一布局抽稀层/枝，绝不重新随机轮廓。
    function pickEven(arr, count) {
      const n = Math.min(count, arr.length);
      if (n <= 0) return [];
      if (n === 1) return [arr[Math.floor(arr.length / 2)]];
      const out = [];
      for (let i = 0; i < n; i++) out.push(arr[Math.round(i * (arr.length - 1) / (n - 1))]);
      return out;
    }

    function buildSpruceLod(layout, cfg, H, crownR, trunkR, variant, lod) {
      const barkB = new Builder();
      const leafB = new Builder();
      const topY = H * 0.975;
      const barkColor = { r: 0.40, g: 0.35, b: 0.30 };
      const leafColor = { r: 0.38, g: 0.64, b: 0.40 };
      const centerAt = (y) => {
        const t = Math.max(0, Math.min(1, y / topY));
        return {
          x: 0.015 * H * Math.sin(t * 6 + variant) * 0.20,
          z: 0.01 * H * Math.sin(t * 4) * 0.20,
          r: trunkR * (1 - 0.84 * t),
        };
      };
      const trunkSegs = lod === 1 ? 4 : 3;
      const trunkSides = lod === 1 ? 6 : 3;
      for (let i = 0; i < trunkSegs; i++) {
        const y0 = topY * (i / trunkSegs), y1 = topY * ((i + 1) / trunkSegs);
        const c0 = centerAt(y0), c1 = centerAt(y1);
        const p0 = { x: c0.x, y: y0, z: c0.z };
        const p1 = { x: c1.x, y: y1, z: c1.z };
        const r0 = c0.r * (i === 0 ? 1.28 : 1);
        const r1 = c1.r;
        addTaperedSegment(barkB, p0, p1, r0, r1, trunkSides, barkColor, true);
      }
      const tierTarget = lod === 1 ? 18 : 10;
      const branchTarget = lod === 1 ? 8 : 4;
      const tiersUsed = pickEven(layout.tiers, tierTarget);
      const branchesPerTier = [];
      const tierYs = [];
      const maxLeafR = crownR * 1.32;   // LOD bough lateral/radial extent kept inside the cone envelope
      const minLeafY = layout.crownFloorY;
      const clampRadius = (pt) => {
        const r = Math.hypot(pt.x, pt.z);
        if (r > maxLeafR && r > 1e-6) {
          const k = maxLeafR / r;
          return { x: pt.x * k, y: pt.y, z: pt.z * k };
        }
        return pt;
      };
      // 整张quad低于冠底时整体上移，保持卡片形状而不压平单个顶点。
      const fitAboveFloor = (pts) => {
        const minYNow = Math.min(...pts.map((p) => p.y));
        if (minYNow >= minLeafY) return pts;
        const dy = minLeafY - minYNow;
        return pts.map((p) => ({ x: p.x, y: p.y + dy, z: p.z }));
      };
      let boughCount = 0;
      for (const lt of tiersUsed) {
        const avail = lt.branches.filter((b) => !b.skipped);
        const picked = pickEven(avail, branchTarget);
        branchesPerTier.push(picked.length);
        tierYs.push(lt.y);
        const c = centerAt(lt.y);
        const u = lt.u;
        for (const lb of picked) {
          const az = lb.azimuth;
          // 枝蓬根部微穿主干中轴，让左右交叉枝蓬包住干身，消除“光杆插横梯”感
          const base = { x: c.x, y: lt.y, z: c.z };
          const targetPitch = u < 0.28 ? -20 + (u / 0.28) * 10
            : u < 0.72 ? -10 + ((u - 0.28) / 0.44) * 24
            : 14 + ((u - 0.72) / 0.28) * 20;
          const pitchDeg = Math.max(-24, Math.min(36, lb.pitchDeg * 0.45 + targetPitch * 0.55));
          const pitch = pitchDeg * Math.PI / 180;
          const cp = Math.cos(pitch), sp = Math.sin(pitch);
          const dir = { x: Math.cos(az) * cp, y: sp, z: Math.sin(az) * cp };
          const lat = { x: -Math.sin(az), y: 0, z: Math.cos(az) };
          const n0 = V.norm(V.cross(dir, lat));
          const len = Math.max(0.58, lb.length * (lod === 1 ? 1.02 : 1.15));
          const hh = len * (lod === 1 ? 0.23 : 0.35);
          const tierDroop = spruceDroopAt(u) * (lod === 1 ? 0.55 : 0.45);
          const p1 = V.add(V.add(base, V.mul(dir, len)), V.mul(DOWN, len * tierDroop));
          const rolls = lod === 1 ? [0, Math.PI * 0.40] : [0, Math.PI * 0.5];
          for (const roll of rolls) {
            const v = V.norm(V.add(V.mul(lat, Math.cos(roll)), V.mul(n0, Math.sin(roll))));
            const n = V.norm(V.cross(dir, v));
            const [a, bb, cc, d] = fitAboveFloor([
              clampRadius(V.add(base, V.mul(v, -hh))),
              clampRadius(V.add(base, V.mul(v, hh))),
              clampRadius(V.add(p1, V.mul(v, hh))),
              clampRadius(V.add(p1, V.mul(v, -hh))),
            ]);
            leafB.quad(a, bb, cc, d, n, n, n, n, leafColor,
              [0, 0, 0, 1, 1, 1, 1, 0]);
            boughCount++;
          }
        }
      }
      // 顶冠收尖蓬：包住 LOD1/L2 最顶一段细杆，消除裸杆尖顶
      const spireCount = lod === 1 ? 4 : 2;
      const spireBaseY = H * 0.88;
      const spireTopY = H * 0.995;
      const spireHW = Math.max(0.45, crownR * (lod === 1 ? 0.28 : 0.34));
      for (let i = 0; i < spireCount; i++) {
        const a = (i / spireCount) * Math.PI;
        const v = { x: Math.cos(a), y: 0, z: Math.sin(a) };
        const n = { x: -Math.sin(a), y: 0.25, z: Math.cos(a) };
        const cBot = centerAt(spireBaseY);
        const cTop = centerAt(spireTopY);
        const pBot = { x: cBot.x, y: spireBaseY, z: cBot.z };
        const pTop = { x: cTop.x, y: spireTopY, z: cTop.z };
        const [sa, sb, sc, sd] = fitAboveFloor([
          clampRadius(V.add(pBot, V.mul(v, -spireHW))),
          clampRadius(V.add(pBot, V.mul(v, spireHW))),
          clampRadius(V.add(pTop, V.mul(v, spireHW * 0.45))),
          clampRadius(V.add(pTop, V.mul(v, -spireHW * 0.45))),
        ]);
        leafB.quad(
          sa, sb, sc, sd,
          V.norm(n), V.norm(n), V.norm(n), V.norm(n),
          leafColor, [0, 0, 0, 1, 1, 1, 1, 0],
        );
        boughCount++;
      }
      const dbh = 2 * trunkR * (1 - 0.84 * Math.min(1, 1.3 / H));
      return {
        leafInnerFrac: 0.45,
        leafMaterial: 'spruceBough',
        bark: barkB.geometry(),
        leaf: leafB.geometry(),
        height: H,
        crownRadius: crownR,
        spruceTopology: {
          tierCount: tiersUsed.length,
          tiers: tiersUsed.length,
          branchesPerTier,
          tierYs,
          boughCount,
          layoutSignature: layout.layoutSignature,
          trunkRadius: trunkR,
          dbh,
          dbhOverH: dbh / H,
        },
        tris: (barkB.pos.length + leafB.pos.length) / 9,
      };
    }

    function build(speciesId, variant, seed, lod, opts) {
      const cfg = SPECIES[speciesId];
      if (!cfg) throw new Error('unknown species: ' + speciesId);
      // seed 由调用方注入（适配器按 hash32(seed,species,variant) 派生）；
      // 不传时退回旧公式，保证默认渲染零变化。
      const derived = seed === undefined
        ? (7919 * (variant + 3) + 104729 * speciesId.length)
        : (seed >>> 0);
      const rnd = makeRng(derived);
      const leafRnd = makeRng((derived ^ 0x9e3779b9) >>> 0);   // 叶卡独立 RNG：增删叶片不改变枝形

      const H = range(rnd, cfg.dimensions.heightRange[0], cfg.dimensions.heightRange[1]);

      // 老树种的 L1/L2：按物种比例给代理，不改原 builder（零回归）
      // L1 仍走各物种专用骨架；L2 统一用 3 片交叉卡代理（远景只保轮廓）。
      if (lod >= 2 && speciesId !== 'spruce' && cfg.topology.builder !== 'crown' && global.DioramaCrown) {
        const proxy = global.DioramaCrown.create(THREE).buildLegacyProxy(speciesId, H, lod);
        if (proxy) return proxy;
      }
      let crownR = range(rnd, cfg.dimensions.crownDiameterRange[0], cfg.dimensions.crownDiameterRange[1]) / 2;
      let trunkR = range(rnd, cfg.dimensions.trunkRadiusRange[0], cfg.dimensions.trunkRadiusRange[1]);
      let crownBase = range(rnd, cfg.dimensions.crownBaseRatio[0], cfg.dimensions.crownBaseRatio[1]) * H;
      if (cfg.topology.builder === 'palm_fan') {
        return buildPalmFan(cfg, rnd, H, crownR, trunkR,
          { r: 1.20, g: 1.10, b: 0.95 }, { r: 0.14, g: 0.48, b: 0.09 },
          (base, k) => ({ r: base.r * k, g: base.g * k, b: base.b * k }), lod);
      }
      if (cfg.topology.builder === 'areca') {
        // 灰褐干由 arecaBarkTex 提供；顶点色保持中性偏冷，叶色单独提绿
        return buildArecaPalm(cfg, rnd, H, crownR, trunkR,
          { r: 0.95, g: 0.98, b: 1.05 }, { r: 0.16, g: 0.46, b: 0.10 },
          (base, k) => ({ r: base.r * k, g: base.g * k, b: base.b * k }), lod);
      }
      if (cfg.topology.builder === 'bamboo') {
        return buildBamboo(cfg, rnd, H, crownR, trunkR,
          { r: 0.34, g: 0.40, b: 0.16 }, { r: 0.42, g: 0.62, b: 0.20 },
          (base, k) => ({ r: base.r * k, g: base.g * k, b: base.b * k }), lod);
      }
      if (cfg.topology.builder === 'banyan') {
        crownR = H * (0.86 + 0.08 * rnd());      // 冠径 1.72–1.88 H
        crownBase = H * (0.30 + 0.04 * rnd());   // 榕树低分枝
      }
      if (cfg.topology.trunkMode === 'sympodial') {
        crownR = H * (0.55 + 0.11 * rnd());      // 冠径 ~1.10–1.32 H，稳定落在 manifest [1.03, 1.42]
      }
      if (speciesId === 'spruce') {
        crownR = H * (0.155 + 0.018 * rnd());    // Picea asperata 参考验收冠比 [0.30, 0.50]
        trunkR = Math.min(trunkR, H * 0.021);    // DBH/H 不因矮株超出 0.04
      }
      const spruceLayout = speciesId === 'spruce'
        ? buildSpruceLayout(cfg, H, crownR, trunkR, variant, derived)
        : null;
      if (speciesId === 'spruce' && lod > 0) {
        return buildSpruceLod(spruceLayout, cfg, H, crownR, trunkR, variant, lod);
      }

      const bark = speciesId === 'spruce'
        ? { r: 0.40, g: 0.35, b: 0.30 }      // 灰褐鳞片：配合 spruceBarkTex
        : { r: 0.24, g: 0.18, b: 0.14 };     // 压暗，避免灰白高光
      // 云杉亮底 spruceSprigTex + 适中青松绿顶点色：保证增密后仍保留内层深绿层次
      const leafBase = speciesId === 'spruce'
        ? { r: 0.38, g: 0.64, b: 0.40 }
        : { r: 0.13, g: 0.21, b: 0.14 };
      const crownCenter = { x: 0, y: H * 0.62, z: 0 };
      const treeBias = rnd() * Math.PI * 2;

      // 假 AO：离主干越近越暗（0.32 → 1.0）
      const shadeAt = (p) => {
        const d = Math.hypot(p.x, p.z) / Math.max(0.6, crownR);
        return cfg.foliage.innerDark + (1 - cfg.foliage.innerDark) * Math.min(1, d);
      };
      const tint = (base, k) => ({ r: base.r * k, g: base.g * k, b: base.b * k });

      if (cfg.topology.builder === 'banyan') {
        return buildBanyan(cfg, rnd, H, crownR, trunkR,
          { r: 0.27, g: 0.21, b: 0.15 }, { r: 0.15, g: 0.28, b: 0.12 },
          (base, k) => ({ r: base.r * k, g: base.g * k, b: base.b * k }), lod);
      }
      if (cfg.topology.builder === 'crown') {
        if (!global.DioramaCrown) throw new Error('tree-archetypes: load tree-crown.js first');
        if (!CROWN) CROWN = global.DioramaCrown.create(THREE);
        return CROWN.build(cfg, rnd, H, variant, lod, Object.assign({}, opts, { seed: derived }));
      }
      if (cfg.topology.builder === 'pine') {
        return buildTwistedPine(cfg, rnd, H, crownR, trunkR,
          { r: 0.26, g: 0.20, b: 0.15 }, { r: 0.24, g: 0.42, b: 0.13 },
          (base, k) => ({ r: base.r * k, g: base.g * k, b: base.b * k }), lod);
      }
      if (cfg.topology.trunkMode === 'sympodial') {
        return buildWeeping(cfg, rnd, H, crownR, trunkR,
          { r: 0.26, g: 0.20, b: 0.15 }, { r: 0.46, g: 0.60, b: 0.19 },
          (base, k) => ({ r: base.r * k, g: base.g * k, b: base.b * k }), lod);
      }

      const barkB = new Builder();
      const leafB = new Builder();
      leafB.spruceStats = { cells: new Set(), cards: 0 };
      let branchPart = null;

      // ---- 主干
      const SEG = 9;
      const trunkTopRatio = speciesId === 'spruce' ? 0.995 : 0.955;
      const trunkSections = [];
      let prev = { x: 0, y: 0, z: 0 };
      for (let i = 0; i < SEG; i++) {
        const t0 = i / SEG;
        const t1 = (i + 1) / SEG;
        const p1 = { x: 0.015 * H * Math.sin(t1 * 6 + variant), y: t1 * H * trunkTopRatio, z: 0.01 * H * Math.sin(t1 * 4) };
        const r0 = trunkR * (1 - 0.84 * t0) * (i === 0 ? cfg.dimensions.rootFlareScale : 1);
        const r1 = trunkR * (1 - 0.84 * t1);
        addTaperedSegment(barkB, prev, p1, r0, r1, speciesId === 'spruce' ? 12 : 7, bark, speciesId === 'spruce');
        trunkSections.push({ y0: prev.y, y1: p1.y, p0: { ...prev }, p1: { ...p1 }, r0, r1 });
        prev = p1;
      }
      const trunkAt = (atY) => {
        const section = trunkSections.find((s) => atY >= s.y0 && atY <= s.y1)
          || trunkSections[trunkSections.length - 1];
        const t = Math.max(0, Math.min(1, (atY - section.y0) / Math.max(1e-6, section.y1 - section.y0)));
        return {
          x: section.p0.x + (section.p1.x - section.p0.x) * t,
          y: atY,
          z: section.p0.z + (section.p1.z - section.p0.z) * t,
          radius: section.r0 + (section.r1 - section.r0) * t,
        };
      };

      // ---- 轮生层：消费共享布局（sprig/inner 仍使用叶 RNG，不反推布局）
      const tierStats = [];
      const tierDetails = [];
      const coneByKey = new Map(spruceLayout.coneAnchors.map((c) => [`${c.tier}:${c.branch}`, c]));
      let coneCount = 0;
      let tier = 0;
      for (const lt of spruceLayout.tiers) {
        const u = lt.u;
        const y = lt.y;
        const topTaper = u > 0.92 ? Math.pow((1 - u) / 0.08, 0.72) : 1;
        const taper = curveAt(cfg.growthForces.crownProfile, u) * topTaper;
        const grav = curveAt(cfg.growthForces.gravitropismCurve, u);
        const realizedLens = [];
        const realizedPitches = [];

        // 内层：叶基贴在树干表面，放大内层叶簇包裹主干中上段
        const trunkPoint = trunkAt(y);
        const minInnerR = trunkPoint.radius * 0.96;
        for (let k = 0; k < cfg.foliage.innerCards; k++) {
          const ia = leafRnd() * Math.PI * 2;
          const out = { x: Math.cos(ia), y: 0, z: Math.sin(ia) };
          const base = { x: trunkPoint.x + out.x * minInnerR, y: y + (leafRnd() - 0.5) * 0.7,
            z: trunkPoint.z + out.z * minInnerR };
          const grow = V.norm(V.add(
            V.add(V.mul(out, 0.85), { x: 0, y: 0.2 + 0.4 * leafRnd(), z: 0 }),
            { x: (leafRnd() - 0.5) * 0.35, y: 0, z: (leafRnd() - 0.5) * 0.35 },
          ));
          addSpruceSprigCard(leafB, base, grow, 0.60 + 0.34 * leafRnd(),
            tint(leafBase, cfg.foliage.innerDark + 0.10 * leafRnd()), leafRnd, -1, spruceLayout.crownFloorY);
        }

        let spawned = 0;
        for (let k = 0; k < lt.branches.length; k++) {
          const lb = lt.branches[k];
          if (lb.skipped) continue;
          spawned++;
          const a = lb.azimuth;
          const len = lb.length;
          const pitch = lb.pitchDeg * Math.PI / 180;
          const dir = V.norm({
            x: Math.cos(a) * Math.cos(pitch),
            y: Math.sin(pitch),
            z: Math.sin(a) * Math.cos(pitch),
          });
          const capturePart = speciesId === 'spruce' && opts?.branchPart && !branchPart
            && u >= 0.42 && u <= 0.60;
          const detailB = capturePart ? {} : null;
          const barkStart = { pos: barkB.pos.length, nrm: barkB.nrm.length, col: barkB.col.length, uv: barkB.uv.length };
          const leafStart = { pos: leafB.pos.length, nrm: leafB.nrm.length, col: leafB.col.length, uv: leafB.uv.length };
          const center = trunkAt(y);
          const surfaceR = center.radius * 0.88;
          const branchStart = { x: center.x + Math.cos(a) * surfaceR, y, z: center.z + Math.sin(a) * surfaceR };
          const measure = { root: branchStart, bestDist2: -1, tip: branchStart, arcLength: 0 };
          const grown = growBranch({
            barkB, leafB, rnd, leafRnd, cfg, H, crownR,
            start: branchStart,
            dir, len,
            level: 1, grav, ang: Math.acos(Math.max(-1, Math.min(1, dir.y))),
            radius: Math.max(0.04, trunkR * 0.19 * (0.35 + 0.65 * taper)),
            leafBase, crownCenter, shadeAt, tint, detailB, measure, arcPos: 0,
            floorY: spruceLayout.crownFloorY,
          });
          const tip = grown.tip;
          realizedLens.push(grown.arcLength);
          realizedPitches.push(Math.atan2(tip.y - branchStart.y,
            Math.hypot(tip.x - branchStart.x, tip.z - branchStart.z)) * 180 / Math.PI);
          if (coneByKey.has(`${lt.index}:${k}`)) {
            const coneAnchor = V.add(branchStart, V.mul(dir, len * 0.78));
            addSpruceCone(barkB, coneAnchor, dir, 0.06 + 0.10 * rnd(), 0.02 + 0.015 * rnd(), rnd() < 0.45 ? 0 : 1);
            coneCount++;
          }
          if (capturePart) {
            const barkEnd = { pos: barkB.pos.length, nrm: barkB.nrm.length, col: barkB.col.length, uv: barkB.uv.length };
            const leafEnd = { pos: leafB.pos.length, nrm: leafB.nrm.length, col: leafB.col.length, uv: leafB.uv.length };
            const partBark = builderGeometrySlice(barkB, barkStart, barkEnd);
            const partLeaf = builderGeometrySlice(leafB, leafStart, leafEnd);
            const partBox = new THREE.Box3().setFromBufferAttribute(partBark.getAttribute('position'))
              .union(new THREE.Box3().setFromBufferAttribute(partLeaf.getAttribute('position')));
            const focus = partBox.getCenter(new THREE.Vector3());
            branchPart = {
              axisId: `spruce-tier-${lt.index}-branch-${k}`,
              bark: partBark,
              leaf: partLeaf,
              sampleLeaf: detailB.sampleLeaf,
              focus: { x: focus.x, y: focus.y, z: focus.z },
              axis: { x: dir.x, y: dir.y, z: dir.z },
              root: { x: branchStart.x, y: branchStart.y, z: branchStart.z },
              attachments: [],
            };
          }
        }

        tierStats.push({ u, y, branches: spawned });
        const mean = (arr) => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;
        tierDetails.push({
          y, u, zone: lt.zone, branches: spawned,
          meanLength: mean(realizedLens), meanPitchDeg: mean(realizedPitches),
        });
        tier++;
      }

      // ---- 树尖：短而上举的顶梢枝 + 沿枝展开的针叶簇（不贴主干包成圆柱套筒）
      const apexBranchlets = [];
      const apexLayers = 12;
      for (let layer = 0; layer < apexLayers; layer++) {
        const t = layer / (apexLayers - 1);
        const yy = H * (0.79 + t * 0.175);
        const u = yy / H;
        const env = crownR * curveAt(cfg.growthForces.crownProfile, u);
        const trunkPoint = trunkAt(yy);
        const n = Math.max(5, 8 - Math.round(3 * t));
        const phase = layer * 2.399963;
        for (let k = 0; k < n; k++) {
          const a = phase + (k / n) * Math.PI * 2 + (leafRnd() - 0.5) * 0.30;
          const radial = { x: Math.cos(a), y: 0, z: Math.sin(a) };
          const twigLen = Math.max(0.24, env * (0.46 + 0.26 * leafRnd()) * (1 - 0.15 * t));
          const upK = 0.35 + 0.60 * t;
          const dir = V.norm({
            x: radial.x + (leafRnd() - 0.5) * 0.18,
            y: upK,
            z: radial.z + (leafRnd() - 0.5) * 0.18,
          });
          const baseR = trunkPoint.radius * 0.85;
          const base = { x: trunkPoint.x + radial.x * baseR, y: yy, z: trunkPoint.z + radial.z * baseR };
          const tip = V.add(base, V.mul(dir, twigLen));
          addTaperedSegment(barkB, base, tip, Math.max(0.006, trunkPoint.radius * 0.16), 0.003, 2, bark, true);
          apexBranchlets.push({ base, dir, twigLen, radial, t, baseSize: 0.62 - 0.18 * t });
        }
      }
      const apexWeight = apexBranchlets.reduce((sum, b) => sum + b.twigLen, 0);
      const totalClusters = Math.max(apexBranchlets.length, cfg.foliage.tipCards);
      let apexRemaining = totalClusters;
      for (let bi = 0; bi < apexBranchlets.length; bi++) {
        const b = apexBranchlets[bi];
        const share = bi === apexBranchlets.length - 1
          ? apexRemaining
          : Math.max(3, Math.min(24, Math.round(totalClusters * b.twigLen / Math.max(1e-6, apexWeight))));
        apexRemaining -= share;
        const nC = Math.max(2, share);
        for (let c = 0; c < nC; c++) {
          const frac = 0.28 + (0.76 * (c + 0.5)) / nC + (leafRnd() - 0.5) * 0.03;
          const p = V.add(b.base, V.mul(b.dir, b.twigLen * frac));
          const outDir = V.norm(V.add(
            V.mul(b.radial, 0.55 + 0.25 * leafRnd()),
            { x: 0, y: 0.55 + 0.50 * leafRnd(), z: 0 },
          ));
          const grow = V.norm(V.add(
            V.add(outDir, V.mul(b.dir, 0.35)),
            { x: (leafRnd() - 0.5) * 0.22, y: (leafRnd() - 0.5) * 0.16, z: (leafRnd() - 0.5) * 0.22 },
          ));
          const size = Math.max(0.20, Math.min(0.64,
            b.baseSize * (0.72 + 0.38 * leafRnd()) * (1.14 - 0.34 * frac)));
          addSpruceSprigCard(leafB, p, grow, size,
            tint(leafBase, (0.86 + 0.16 * leafRnd()) * (0.86 + 0.10 * b.t)), leafRnd, -1, spruceLayout.crownFloorY);
        }
      }
      // 顶芽小簇：覆盖主干最顶端，避免长裸杆
      for (let i = 0; i < 16; i++) {
        const yy = H * (0.955 + (i / 16) * 0.037);
        const trunkPoint = trunkAt(yy);
        const a = i * 2.399963 + leafRnd() * 0.5;
        const out = { x: Math.cos(a), y: 0, z: Math.sin(a) };
        const rr = trunkPoint.radius * 1.02;
        const base = { x: trunkPoint.x + out.x * rr, y: yy, z: trunkPoint.z + out.z * rr };
        const grow = V.norm(V.add(
          V.add(V.mul(out, 0.36), { x: 0, y: 0.86, z: 0 }),
          { x: (leafRnd() - 0.5) * 0.12, y: 0, z: (leafRnd() - 0.5) * 0.12 },
        ));
        const size = Math.max(0.18, 0.36 * (1 - 0.32 * (i / 16)));
        addSpruceSprigCard(leafB, base, grow, size,
          tint(leafBase, 0.90 + 0.10 * leafRnd()), leafRnd, -1, spruceLayout.crownFloorY);
      }

      // 叶片特写样本优先取一张 0.18–0.30 m 的小卡（单格 sprig，针叶 1–2 cm 清晰可读）。
      if (branchPart && speciesId === 'spruce') {
        let picked = -1;
        for (let i = 0; i + 35 < leafB.pos.length; i += 36) {
          const bx = (leafB.pos[i] + leafB.pos[i + 3]) / 2;
          const by = (leafB.pos[i + 1] + leafB.pos[i + 4]) / 2;
          const bz = (leafB.pos[i + 2] + leafB.pos[i + 5]) / 2;
          const tx = (leafB.pos[i + 6] + leafB.pos[i + 15]) / 2;
          const ty = (leafB.pos[i + 7] + leafB.pos[i + 16]) / 2;
          const tz = (leafB.pos[i + 8] + leafB.pos[i + 17]) / 2;
          const size = Math.hypot(tx - bx, ty - by, tz - bz);
          if (size >= 0.18 && size <= 0.30) { picked = i; break; }
        }
        if (picked >= 0) {
          const v0 = picked / 3;
          branchPart.sampleLeaf = builderGeometrySlice(leafB,
            { pos: picked, nrm: picked, col: picked, uv: v0 * 2 },
            { pos: picked + 36, nrm: picked + 36, col: picked + 36, uv: (v0 + 12) * 2 });
        }
      }

      let inner = 0, outer = 0;
      const rCut = crownR * 0.5;
      for (let i = 0; i < leafB.pos.length; i += 9) {
        const cx = (leafB.pos[i] + leafB.pos[i + 3] + leafB.pos[i + 6]) / 3;
        const cz = (leafB.pos[i + 2] + leafB.pos[i + 5] + leafB.pos[i + 8]) / 3;
        if (Math.hypot(cx, cz) < rCut) inner++; else outer++;
      }

      const zoneNames = ['base', 'lowerMid', 'upperMid', 'top'];
      const branchLengthByZone = {};
      const branchPitchByZone = {};
      for (const z of zoneNames) {
        const items = tierDetails.filter((d) => d.zone === z);
        const w = items.reduce((s, d) => s + d.branches, 0);
        branchLengthByZone[z] = w ? items.reduce((s, d) => s + d.meanLength * d.branches, 0) / w : 0;
        branchPitchByZone[z] = w ? items.reduce((s, d) => s + d.meanPitchDeg * d.branches, 0) / w : 0;
      }

      return {
        leafInnerFrac: inner / Math.max(1, inner + outer),
        bark: barkB.geometry(),
        leaf: leafB.geometry(),
        height: H,
        crownRadius: crownR,
        spruceTopology: speciesId === 'spruce' ? {
          tierCount: tier,
          tiers: tierStats.length,
          branchesPerTier: tierStats.map((t) => t.branches),
          tierYs: tierStats.map((t) => t.y),
          tierDetails,
          branchLengthByZone,
          branchPitchByZone,
          coneCount,
          coneAnchors: spruceLayout.coneAnchors,
          sprigAtlasCellsUsed: Array.from(leafB.spruceStats.cells).sort((a, b) => a - b),
          sprigCardCount: leafB.spruceStats.cards,
          tierSpacingMean: spruceLayout.tierSpacingMean,
          layoutSignature: spruceLayout.layoutSignature,
          trunkRadius: trunkR,
          dbh: 2 * trunkR * (1 - 0.84 * Math.min(1, 1.3 / H)),
          dbhOverH: (2 * trunkR * (1 - 0.84 * Math.min(1, 1.3 / H))) / H,
        } : undefined,
        branchPart,
        tris: (barkB.pos.length + leafB.pos.length) / 9,
      };
    }

    // ------------------------------------------------------------ 枝条
    function growBranch(ctx) {
      let { barkB, leafB, rnd, cfg, crownR, start, radius, level, grav, ang, leafBase, crownCenter, shadeAt, tint } = ctx;
      const lr = ctx.leafRnd || rnd;
      const levelG = cfg.growthForces.levelGravity[level - 1] ?? 1;
      const floorY = cfg.id === 'spruce'
        ? (ctx.floorY ?? ctx.H * ((cfg.dimensions.crownBaseRatio[0] + cfg.dimensions.crownBaseRatio[1]) * 0.5))
        : cfg.growthForces.groundClearance;
      const spruceEnvelopeRadius = (y) => {
        const u = Math.max(0, Math.min(1, y / ctx.H));
        const topTaper = u > 0.92 ? Math.pow((1 - u) / 0.08, 0.72) : 1;
        return ctx.crownR * curveAt(cfg.growthForces.crownProfile, u) * topTaper;
      };
      // 垂柳的末级枝：一出生就几乎垂直向下，不靠重力慢慢掰
      if (level >= 3 && cfg.foliage.clusterShape === 'weeping_strand') {
        ctx = { ...ctx, dir: V.norm(V.add(V.mul(ctx.dir, 0.35), V.mul(DOWN, 1.0))) };
      }
      const segs = level === 2 ? 1 : 3;
      const inheritedT = ctx.inheritedT ?? 0;
      const segWeights = [];
      let segWeightSum = 0;
      for (let i = 0; i < segs; i++) {
        const w = Math.pow(0.84, i);
        segWeights.push(w);
        segWeightSum += w;
      }
      let segProgress = 0;
      const branchBark = cfg.id === 'spruce'
        ? { r: 0.40, g: 0.35, b: 0.30 }
        : { r: 0.30, g: 0.23, b: 0.18 };
      let p = start;
      let d = ctx.dir;
      let r = radius;
      let len = ctx.len;
      const branchLevelK = level >= 2 ? 0.96 : 1;
      const measure = ctx.measure || { root: start, bestDist2: -1, tip: start, arcLength: 0 };
      let arcPos = ctx.arcPos || 0;
      const recordTip = (pt, arc) => {
        const dx = pt.x - measure.root.x, dy = pt.y - measure.root.y, dz = pt.z - measure.root.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > measure.bestDist2) {
          measure.bestDist2 = d2;
          measure.tip = { x: pt.x, y: pt.y, z: pt.z };
          measure.arcLength = arc;
        }
      };
      // 云杉：叶基落在枝表面，叶尖向外并略微朝枝梢，卡片绕生长轴随机滚转。
      const cardsAlong = (a, b, dir, width, n, surfR, t0 = 0, t1 = 1) => {
        const ax = V.norm(V.sub(b, a));
        let side = V.cross(ax, UP);
        if (V.len(side) < 1e-4) side = V.cross(ax, { x: 1, y: 0, z: 0 });
        side = V.norm(side);
        const up2 = V.norm(V.cross(side, ax));
        const cardDroop = cfg.id === 'spruce'
          ? spruceDroopAt(((a.y + b.y) / 2) / ctx.H) * (level === 1 ? 1 : level === 2 ? 1.15 : 1.25)
          : 0;
        for (let c = 0; c < n; c++) {
          const tt = Math.min(1, Math.max(0, (c + 0.5) / n + (lr() - 0.5) * 0.12 / n));
          const ang = lr() * Math.PI * 2;
          const radial = {
            x: side.x * Math.cos(ang) + up2.x * Math.sin(ang),
            y: side.y * Math.cos(ang) + up2.y * Math.sin(ang),
            z: side.z * Math.cos(ang) + up2.z * Math.sin(ang),
          };
          const center = {
            x: a.x + (b.x - a.x) * tt,
            y: a.y + (b.y - a.y) * tt,
            z: a.z + (b.z - a.z) * tt,
          };
          const base = {
            x: center.x + radial.x * surfR,
            y: center.y + radial.y * surfR,
            z: center.z + radial.z * surfR,
          };
          const jitter = { x: (lr() - 0.5) * 0.55, y: (lr() - 0.35) * 0.30, z: (lr() - 0.5) * 0.55 };
          const droopK = Math.min(1, cardDroop);
          const lift = 0.16 * (1 - droopK);
          const downK = cardDroop * (level === 1 ? 1.0 : 0.85);
          const grow = V.norm(V.add(
            V.add(V.mul(radial, 0.70 * (1 - 0.45 * droopK)), V.mul(dir, 0.55)),
            V.add(V.add(V.mul(DOWN, downK * 1.05), { x: 0, y: lift, z: 0 }), jitter),
          ));
          const sizeTaper = cfg.id === 'spruce'
            ? spruceSizeTaper(lerp(t0, t1, tt))
            : 1;
          const size = Math.max(0.16, width * (0.58 + 0.22 * lr()) * sizeTaper);
          const sampleDist = ctx.detailB ? Math.abs(size - 0.42) : Infinity;
          const wantSample = ctx.detailB && sampleDist < (ctx.detailB.sampleDist ?? Infinity);
          const leafStart = wantSample
            ? { pos: leafB.pos.length, nrm: leafB.nrm.length, col: leafB.col.length, uv: leafB.uv.length }
            : null;
          addSpruceSprigCard(leafB, base, grow, size,
            tint(leafBase, shadeAt(base) * (0.88 + 0.18 * lr())), lr, -1, floorY);
          if (leafStart) {
            const leafEnd = { pos: leafB.pos.length, nrm: leafB.nrm.length,
              col: leafB.col.length, uv: leafB.uv.length };
            ctx.detailB.sampleLeaf = builderGeometrySlice(leafB, leafStart, leafEnd);
            ctx.detailB.sampleDist = sampleDist;
          }
        }
      };
      // 整根枝条共享一个连续平展的 roll（不再每段随机扭成散片）
      const boughRoll = (rnd() - 0.5) * 0.34;
      const midNodes = [];

      for (let s = 0; s < segs; s++) {
        const isLast = s === segs - 1;
        const g = grav * levelG * (0.65 + 0.45 * (s / segs));
        // 末段向光微翘：先微沉再抬头的自然云杉枝弧
        const lift = isLast ? cfg.growthForces.tipLift * 0.42 : 0;
        d = V.norm(V.add(d, V.add(V.mul(DOWN, g * 0.48), V.mul(UP, cfg.growthForces.phototropism * 0.08 + lift))));

        const step = len / segs;
        const proposed = V.add(p, V.mul(d, step));
        let p2 = proposed;
        if (cfg.id === 'spruce' && Math.hypot(proposed.x, proposed.z) > spruceEnvelopeRadius(proposed.y)) {
          let lo = 0, hi = 1;
          for (let i = 0; i < 12; i++) {
            const mid = (lo + hi) * 0.5;
            const candidate = V.add(p, V.mul(V.sub(proposed, p), mid));
            if (Math.hypot(candidate.x, candidate.z) <= spruceEnvelopeRadius(candidate.y)) lo = mid;
            else hi = mid;
          }
          p2 = V.add(p, V.mul(V.sub(proposed, p), lo));
        }
        if (p2.y < floorY) break;

        arcPos += V.len(V.sub(p2, p));
        recordTip(p2, arcPos);
        if (cfg.id === 'spruce') {
          const sides = level === 1 ? (s === 0 ? 5 : 4) : level === 2 ? 3 : 2;
          addTaperedSegment(barkB, p, p2, Math.max(0.010, r * 0.88), Math.max(0.005, r * 0.55), sides,
            tint(branchBark, 1), true);
        } else {
          addTaperedSegment(barkB, p, p2, Math.max(0.012, r), Math.max(0.007, r * 0.65),
            s === 0 ? 4 : 3, tint(branchBark, 1), true);
        }

        // 连续 UV 映射：整根枝条共展一张羽状枝蓬贴图，再叠加微弱滚转保持自然弧面
        const uHere = p.y / ctx.H;
        const crownW = curveAt(cfg.growthForces.crownProfile, uHere);
        const jitter = 1 + (rnd() - 0.5) * 2 * cfg.foliage.widthRule.jitter;
        let w = Math.max(0.24,
          cfg.foliage.widthRule.scale * crownW * (1 - cfg.foliage.widthRule.tipTaper * (s / segs)) * branchLevelK * jitter);
        if (cfg.id === 'spruce') {
          const mid = V.mul(V.add(p, p2), 0.5);
          const radial = Math.hypot(mid.x, mid.z);
          const allowance = Math.max(0.12, spruceEnvelopeRadius(mid.y) - radial + r);
          w = Math.min(w, allowance * 1.75);
        }
        const localStart = segProgress / segWeightSum;
        segProgress += segWeights[s];
        const localEnd = segProgress / segWeightSum;
        const tSeg0 = inheritedT + (1 - inheritedT) * localStart;
        const tSeg1 = inheritedT + (1 - inheritedT) * localEnd;
        cardsAlong(p, p2, d, w, level === 1 ? (cfg.id === 'spruce' ? 7 : 12) : level === 2 ? 2 : 1,
          Math.max(0.02, r * 0.9), tSeg0, tSeg1);

        p = p2;
        if (level === 1 && s < segs - 1) midNodes.push({ p: { ...p }, d: { ...d }, r, arc: arcPos, t: tSeg1 });
        r *= 0.76;
        len *= 0.84;
      }

      // 二级枝：末端叶簇的叶基直接落在枝梢
      if (level >= 2) {
        const fan = Math.max(0.18, (0.72 + 0.30 * rnd()) * (cfg.id === 'spruce' ? spruceSizeTaper(1) : 1));
        addSpruceSprigCard(leafB, p, V.norm(V.add(d, { x: 0, y: 0.2, z: 0 })), fan,
          tint(leafBase, shadeAt(p) * 0.96), lr, -1, floorY);
      }

      // 一级枝：末端垂弧微翘，并沿着枝条中后段向左右水平扇形分出二级云杉侧枝
      const startU = start.y / ctx.H;
      const allowDroop = cfg.id !== 'spruce' || startU <= 0.80;
      if (cfg.foliage.droopSegment && level === 1 && allowDroop && p.y > floorY + 0.8) {
        const droopLen = Math.min(0.95, ctx.len * 0.28);
        const dd = V.norm({ x: d.x * 0.65, y: -0.65, z: d.z * 0.65 });
        const p3 = V.add(p, V.mul(dd, droopLen));
        if (p3.y > floorY) {
          addTaperedSegment(barkB, p, p3, Math.max(0.015, r * 0.8), Math.max(0.008, r * 0.45), 3, tint(branchBark, 1));
          const arc3 = arcPos + V.len(V.sub(p3, p));
          recordTip(p3, arc3);
          const wDrop = Math.max(0.38, cfg.foliage.widthRule.scale * curveAt(cfg.growthForces.crownProfile, p3.y / ctx.H) * 0.64);
          cardsAlong(p, p3, dd, wDrop, 3, Math.max(0.02, r * 0.9), 1, 1);

          // 末梢微翘（+12° 左右），形成云杉标志性翘梢
          const upDir = V.norm({ x: dd.x * 0.85, y: 0.22, z: dd.z * 0.85 });
          const p4 = V.add(p3, V.mul(upDir, droopLen * 0.45));
          cardsAlong(p3, p4, upDir, Math.max(0.34, wDrop * 0.78), 1, 0.02, 1, 1);
          arcPos = arc3 + V.len(V.sub(p4, p3));
          recordTip(p4, arcPos);
          p = p4;
        }
      }

      // 分叉：沿一级枝中段左右对称展开羽状二级枝（控制枝数兼顾面数预算与饱满层片感）
      if (level < cfg.topology.branchLevels && ctx.len > 0.78) {
        const anchors = level === 1 ? midNodes : [{ p, d, r, arc: arcPos }];
        for (const [anchorIndex, anc] of anchors.entries()) {
          if (level === 1 && anchorIndex > 0 && rnd() < 0.18) continue;
          if (level === 2 && rnd() < 0.55) continue;
          const baseAz = Math.atan2(anc.d.z, anc.d.x);
          const horiz = Math.hypot(anc.d.x, anc.d.z) || 0.5;
          const sides = level === 1
            ? [anchorIndex === 0 ? -1 : 1]
            : [rnd() < 0.5 ? -1 : 1];
          for (const sgn of sides) {
            if (anc.p.y / ctx.H > 0.74 && rnd() < 0.4) continue;
            if (level === 1 && anc.p.y / ctx.H > 0.82 && rnd() < 0.75) continue;
            const azChild = baseAz + sgn * range(rnd, 0.52, 0.96);
            const childDroop = cfg.id === 'spruce' ? spruceDroopAt(anc.p.y / ctx.H) : 0;
            const childDir = V.norm({
              x: Math.cos(azChild) * horiz,
              y: anc.d.y - 0.06 - 0.45 * childDroop - (level === 2 ? 0.25 * childDroop : 0),
              z: Math.sin(azChild) * horiz,
            });
            growBranch({
              ...ctx,
              start: anc.p,
              dir: childDir,
              len: ctx.len * (level === 1 ? 0.46 : 0.54),
              radius: Math.max(0.009, anc.r * (level === 1 ? 0.58 : 0.50)),
              level: level + 1,
              inheritedT: anc.t !== undefined ? anc.t : 1,
              measure,
              arcPos: anc.arc !== undefined ? anc.arc : arcPos,
            });
          }
        }
      }
      return { tip: { ...measure.tip }, arcLength: measure.arcLength };
    }

    return { build, SPECIES: Object.keys(SPECIES), config: SPECIES };
  }

  global.DioramaArchetypes = { create, SPECIES };
})(typeof window !== 'undefined' ? window : globalThis);
