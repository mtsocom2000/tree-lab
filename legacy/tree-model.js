/**
 * 树的模型库（M11）—— 唯一出处。
 *
 * 每棵由几十到几百个零件拼成（干 / 枝 / 叶卡），**按物种合并成一份几何**再实例化：
 * 一棵树只花 1 条 draw call，而不是每个零件一条。
 *
 * M30：L0 的冠从"球/锥"换成**折叠叶卡**（每张 4 面，两片四边形折成浅 V），
 * 并给图集的叶那一半打 alpha 孔、用 alphaTest 切成毛边。三角面：
 *   针叶 796–948 · 阔叶 4336–4624 · 桦 2596–2724（原来 152 / 824–904 / 376–456）
 * 只在 L0（屏幕像素高度够大时）使用，L1/L2 仍是锥与球 —— 远处看不出区别，省下来的面留给近景。
 *
 * 归一化约定：整棵树从 y=0 长到 y=1，冠幅在 x/z 上约 ±0.4 ——
 * 实例化时 scale = (h·径向微调, h, h·径向微调)，h 是米。
 *
 * 浏览器：window.DioramaTrees.create(THREE).buildTree(sp, variant)
 * 模型库视图：web/trees.html
 */
(function () {
  // V1 实验开关：`?treecard=1` 把"几百张小叶卡堆成球"换成"少数大剪影卡 + 树干"。
  // 目的不是好看，是**证伪/证实一个假设**：森林读感差到底是"几何形状不对"，
  // 还是"分布/密度/构图不对"。如果换剪影就能涨分，资产库（模型/图集）值得投；
  // 如果换了不动，那就别投两周做模型。
  const CARD_ONLY =
    typeof location !== 'undefined' && /[?&]treecard=[1234]/.test(location.search);
  const CARD_BOOST = CARD_ONLY ? 1.30 : 1;
  // P2-5：叶卡尺寸 / 张数 / 方向抖动三个倍率（URL 开关，默认 1）。
  // 用户 2026-11-12 的批注："叶子的方向随机，大小偏大" —— 用这三个数做 A/B。
  const _q = typeof location !== 'undefined' ? location.search : '';
  const qn = (k, d) => {
    const m = _q.match(new RegExp('[?&]' + k + '=([-\\d.]+)'));
    return m ? Number(m[1]) : d;
  };
  const LFS = qn('leafs', 0.45);   // 尺寸倍率（P2-5 实测默认）
  const LFN = qn('leafn', 3.0);    // 张数倍率（P2-5 实测默认）
  const LFJ = qn('leafj', 0.35);   // 方向抖动倍率（P2-5 实测默认）
  const CONE_S = qn('cones', 0.012); // 针叶单卡尺寸（模型单位）
  const CONE_REG = /[?&]conereg=canopy/.test(_q) ? 'canopy' : 'leaf';
  // 只对阔叶生效：针叶/桦的叶卡本来就不是"球壳放射"，不能一起删。
  let _sp = -1;

  function create(THREE) {
    const mat4 = new THREE.Matrix4();
    const quat = new THREE.Quaternion();
    const euler = new THREE.Euler();
    const vec3 = new THREE.Vector3();

const BARK = '#a3855f';
const BIRCH_BARK = '#d8d3c2';
// 实测（150 m、白背景、只留树）：原叶色的**冠部亮度中位数只有 27**、92% 的冠像素 <70 ——
// 那不是"深绿"，是把树画成了黑团。所以叶色整体提亮两档；后续若仍偏暗，
// 问题在受光（叶卡法线朝向）而不在色值。
const FOLIAGE = ['#a6c48c', '#b0cc74', '#c3d99a']; // conifer / broadleaf / birch

function rngOf(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let x = Math.imul(s ^ (s >>> 15), 1 | s);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

// 把若干零件（几何 + 变换 + 颜色）压成一份带顶点色的几何
function mergeParts(parts) {
  // UV 分区：一张图集分左右两半，左 = 树皮（竖纹），右 = 叶簇（斑驳）。
  // 为什么要图集：如果树皮和叶簇各用一张图，就得拆成两个 mesh 两个材质 ——
  // 每棵树的 draw call 直接翻倍。分区映射让"一个材质 + 一张图"同时有两种表面。
  const REGION = {
    bark: { x: 0.0, w: 1 / 3, tileU: 1, tileV: 3 },
    // 叶那一半**不能平铺**：叶卡的 UV 只有 {0, 0.5, 1} 三个值，乘 2 再取模会全部塌成 0
    // —— 整张卡只采样图集里**一个 texel**。症状是卡片变成纯色矩形、alpha 孔洞完全无效
    // （实测：alphaTest 设 0 / 0.5 渲染结果逐像素相同，冠像素都是 130,239）。
    // **每张卡要取图集里"不同的一小块"**：原来所有叶卡的 UV 都铺满整个叶分区，
    // 于是几十张卡显示的是**同一幅泡泡图**——叠在一起读成"皱锡箔/波点纸"
    // （导出图集后一眼看清：叶段是一片椭圆泡泡 + 黑洞，没有叶形）。
    // 给每张卡一个 55% 大小的随机窗口，卡与卡之间才有变化。
    leaf: { x: 1 / 3, w: 1 / 3, tileU: 1, tileV: 1, win: 0.55 },
    // 远景树冠卡：画布 1.5× 宽，第三块在 2/3..1
    canopy: { x: 2 / 3, w: 1 / 3, tileU: 1, tileV: 1 },
    // 树皮不平铺随机窗口：竖向纹理会跳。
  };
  const ready = parts.map(({ geo, pos, rot, scale, color, region, shadeBottom }) => {
    // 必须 clone：toNonIndexed() 对本来没有索引的几何（IcosahedronGeometry）会返回它自己，
    // 直接 applyMatrix4 就把变换累加到共享零件库上 —— 叶簇会越拼越远、越拼越大（实测叶簇整个消失）。
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    mat4.compose(
      vec3.set(pos[0], pos[1], pos[2]),
      quat.setFromEuler(euler.set(rot[0], rot[1], rot[2])),
      new THREE.Vector3(scale[0], scale[1], scale[2]),
    );
    g.applyMatrix4(mat4);
    // 区域默认按零件几何判：锥 / 球是叶，圆柱是干枝
    const isLeaf = geo === G_CONE || geo === G_BLOB || geo === G_LOWBLOB || geo === G_LEAF;
    // P1-4：逐球下缘压暗。合并后的几何无法再按球区分，所以在每个零件内部
    // 记下它的 y 范围，着色时按相对高度压暗（不是靠灯光，远景也稳定）。
    let minY = Infinity;
    let maxY = -Infinity;
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    return {
      g,
      color: new THREE.Color(color),
      region: REGION[region || (isLeaf ? 'leaf' : 'bark')],
      shadeBottom: shadeBottom || 0,
      minY,
      maxY,
    };
  });
  let count = 0;
  for (const { g } of ready) count += g.attributes.position.count;
  const pos = new Float32Array(count * 3);
  const nor = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  let o = 0;
  ready.forEach(({ g, color, region, shadeBottom, minY, maxY }, pi) => {
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    const n = g.attributes.position.count;
    const src = g.attributes.uv;
    const p = g.attributes.position;
    const span = Math.max(1e-4, maxY - minY);
    for (let i = 0; i < n; i++) {
      // 逐顶点明暗抖动：贴图会被 mipmap 平均掉，也会被深色面吃掉；
      // 顶点噪声不依赖分辨率，远近都在（±16%）。
      const grain = 0.84 + ((Math.sin((o + i) * 12.9898) * 43758.5453) % 1 + 1) % 1 * 0.32;
      // P1-4：球的下缘压暗（相对高度 0 → 暗，1 → 亮）。逐球独立，才有"团与团"的分离。
      const rel = (p.getY(i) - minY) / span;
      const shade = 1 - shadeBottom * (1 - Math.max(0, Math.min(1, rel)));
      col[(o + i) * 3] = color.r * grain * shade;
      col[(o + i) * 3 + 1] = color.g * grain * shade;
      col[(o + i) * 3 + 2] = color.b * grain * shade;
      // 先在零件自己的 UV 上平铺（取小数部分），再落到图集分区里
      // **tile = 1 时不能取模**：四边形的 uv 是 {0,1}，`1 % 1 = 0` 会把整张卡塌成一个 texel
      // （实测冠卡 uv 全部 = (0.667, 0)）。之前一直没发现，是因为塌成单色后看起来像"低模色块"，
      // 换任何贴图都 0.00% 差异。真正需要取模的只有树皮（tileV = 3，要竖着平铺）。
      const u0 = src ? (region.tileU === 1 ? src.getX(i) : (src.getX(i) * region.tileU) % 1) : 0;
      const v0 = src ? (region.tileV === 1 ? src.getY(i) : (src.getY(i) * region.tileV) % 1) : 0;
      // 每个零件一个确定性的随机窗口起点（同一零件的所有顶点用同一个值，
      // 否则卡片会被撕开）
      let wu = 0, wv = 0, ws = 1;
      if (region.win) {
        ws = region.win;
        wu = ((Math.sin((pi + 1) * 12.9898) * 43758.5453) % 1 + 1) % 1 * (1 - ws);
        wv = ((Math.sin((pi + 1) * 78.233) * 43758.5453) % 1 + 1) % 1 * (1 - ws);
      }
      const uu = (u0 < 0 ? u0 + 1 : u0) * ws + wu;
      const vv = (v0 < 0 ? v0 + 1 : v0) * ws + wv;
      uv[(o + i) * 2] = region.x + uu * region.w;
      uv[(o + i) * 2 + 1] = vv;
    }
    o += n;
  });
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return out;
}

// 树干 / 枝 / 叶簇三个零件库（高度归一化到 1.0，整个树从 y=0 长到 y=1）
const G_TRUNK = new THREE.CylinderGeometry(0.5, 1, 1, 6);
const G_BRANCH = new THREE.CylinderGeometry(0.5, 0.8, 1, 4);
// **LOD 的锥/球必须是"破"的**：远景树（LOD1/L2）是 8 段光锥 + 20 面球，
// 全景色 5.4 px/m 下读成"光滑金字塔 / 棒棒糖"——用户圈的就是这个。
// 换成按**角度**扰动的几何（不是按顶点扰动：按顶点会在接缝处裂开，因为接缝顶点重复）。
// 角度扰动对同一位置的重复顶点给出同一个值，接缝无缝。
function makeRaggedCone(seed, segs = 11) {
  const g = new THREE.ConeGeometry(1, 1, segs, 3);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 1e-6) continue;
    const a = Math.atan2(z, x);
    // 两个不同频率的正弦：低频给"哪一侧鼓出来"，高频给针叶边缘的锯齿
    const k = 1 + 0.17 * Math.sin(a * 6.5 + seed) + 0.07 * Math.sin(a * 13.0 + seed * 2.3);
    pos.setX(i, x * k);
    pos.setZ(i, z * k);
    pos.setY(i, y + (0.028 * Math.sin(a * 9.0 + seed * 1.7)) * (1 - Math.abs(y) * 2 * 0.5));
  }
  pos.needsUpdate = true;
  g.computeVertexNormals();
  return g;
}
function makeRaggedBlob(seed, detail = 1) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const len = Math.hypot(x, y, z) || 1;
    const a = Math.atan2(z, x), b = Math.atan2(y, Math.hypot(x, z));
    const k = 1 + 0.20 * Math.sin(a * 3.0 + seed) + 0.11 * Math.sin(b * 4.0 + seed * 1.9);
    pos.setX(i, (x / len) * k);
    pos.setY(i, (y / len) * k * 0.92);
    pos.setZ(i, (z / len) * k);
  }
  pos.needsUpdate = true;
  g.computeVertexNormals();
  return g;
}
const G_CONE = makeRaggedCone(1.7, 11);
const G_BLOB = new THREE.IcosahedronGeometry(1, 1);
// ---- 叶片卡片（M30）----
//
// L0 的冠原来是 Icosahedron 球（阔叶 9 个、针叶 5 个锥）。42 m 近景下那就是
// "一根杆顶着几颗球" —— 球面是连续曲面，没有边界、没有缝隙、没有叶片尺度。
// 真的树冠由几万片叶子组成，但**观感上的关键不是叶，而是"边界很多"**：
// 每片叶子都是一条小轮廓，几百条小轮廓拼起来才读成树冠。
//
// 所以换成折叠卡片：两片四边形折成浅 V（4 个三角面）。
// 折叠不是装饰 —— 平的一张卡在逆光/顺光下都是同一个色，折一下两个半面朝向不同，
// 一片叶子内部就有明暗差，几百片叠起来才有"毛"的质感。
const G_LEAF = (() => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([
    -0.5, -0.5, 0,   0, -0.5, 0.16,   0, 0.5, 0.16,
    -0.5, -0.5, 0,   0, 0.5, 0.16,   -0.5, 0.5, 0,
     0, -0.5, 0.16,  0.5, -0.5, 0,    0.5, 0.5, 0,
     0, -0.5, 0.16,  0.5, 0.5, 0,     0, 0.5, 0.16,
  ], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([
    0, 0,  0.5, 0,  0.5, 1,   0, 0,  0.5, 1,  0, 1,
    0.5, 0,  1, 0,  1, 1,    0.5, 0,  1, 1,  0.5, 1,
  ], 2));
  g.computeVertexNormals();
  return g;
})();

/**
 * 一团叶：在椭球里撒 count 张卡片，法线大致朝外（带扰动）。
 * 三个决定观感的参数：`count`（边界条数）、`size`（叶尺度）、半径的幂次（0.45 = 偏外，
 * 团的外轮廓因此毛糙而不是一颗光滑的球）。
 */
function leafLobe(parts, rnd, opts) {
  if (CARD_ONLY && _sp === 1) return; // V1：阔叶只留剪影卡，不堆小叶
  const { cx, cy, cz, rx, ry, rz, count0, size0, leaf, shade = 0.10 } = opts;
  const count = Math.round(count0 * LFN);
  const size = size0 * LFS;
  for (let k = 0; k < count; k++) {
    const u = rnd() * Math.PI * 2;
    const w = Math.acos(2 * rnd() - 1);
    // P2-6：**浮空叶片**。原来 rr^0.45 让一半的卡挤在外缘，朝向又是随机抖的，
    // 于是椭球外面挂着一圈"飞散的纸片"（单株页放大一眼可见）。
    // 现在 rr^0.6 且夹在 0.94 以内，卡心不出椭球；再按归一化半径硬夹一次。
    const rr = Math.min(0.94, Math.pow(rnd(), 0.6));
    const x = Math.sin(w) * Math.cos(u) * rr * rx;
    const y = Math.cos(w) * rr * ry;
    const z = Math.sin(w) * Math.sin(u) * rr * rz;
    // 朝外 + 随机：叶面法线 = 椭球径向，再抖 0.5 rad
    // P2-5（用户："叶子的方向随机"）：抖动收一半 —— 卡面大致垂直于冠的径向
    // （就是真树叶层朝外的样子），只留 LFJ 倍的细碎变化，不再像撒了一把纸片。
    const yaw = u + (rnd() - 0.5) * 1.0 * LFJ;
    const pitch = (Math.PI / 2 - w) * 0.6 + (rnd() - 0.5) * 1.1 * LFJ;
    // **冠内的明暗必须是"结构性的"，不能只是随机色差。** 原来每张卡只加 ±shade 的随机亮度，
    // 冠的亮度 σ 只有 33 —— 一团绿色没有体积。真树叶层是"上亮下暗 + 内暗外亮"（受光量差），
    // 所以这里按卡在椭球里的**高度**与**深度**给一个确定的明暗偏移：
    //   t = 0 在团底、1 在团顶 → ±0.17 的亮度
    //   rr = 0 在团心、1 在团缘 → 内圈再压 0.10（自己遮自己）
    const tUp = (y + ry) / (2 * ry);            // 0..1
    const inward = 1 - rr;                      // 0 外缘 .. 1 团心
    const lOff = (tUp - 0.5) * 0.34 - inward * 0.10 + (rnd() - 0.5) * shade;
    parts.push({
      geo: G_LEAF,
      region: 'leaf',
      pos: [cx + x, cy + y, cz + z],
      rot: [pitch, yaw, (rnd() - 0.5) * 1.5 * LFJ],
      scale: [size * (0.9 + rnd() * 0.45), size * (0.9 + rnd() * 0.45), size],
      color: new THREE.Color(leaf).offsetHSL((rnd() - 0.5) * 0.03, (rnd() - 0.5) * 0.10, lOff),
    });
  }
}
    // P2：detail 1 → 2（80 → 320 面/团）。全景里"一坨菜花"的观感有一半来自**大三角面**：
    // 每个面 2–4 m 宽，明暗以面为单位跳变。细分一档后法线插值连续，冠更像"团"而不是"晶体"。
    const G_LOWBLOB = makeRaggedBlob(3.3, 2);
    // 远景树冠卡用的四边形（1×1，中心在原点）
    const G_PLANE = new THREE.PlaneGeometry(1, 1);

/**
 * 一棵树 = 干 + 枝 + 叶簇。
 * `variant` 只影响摆放细节（枝的角度、叶簇数量与位置），不改变物种比例 ——
 * 否则同一批树里会出现"高瘦针叶"和"矮胖针叶"，读起来像两个物种。
 */

/**
 * 把一根枝"从底部端点"接到树干上（M32）。
 *
 * `G_BRANCH` 是**以自身中心为原点**的圆柱（y 从 -0.5 到 +0.5）。原来直接把它摆到
 * `pos=[x, 0.50, z]`，于是 0.50 是枝的**中点**：半根枝垂到中点以下插进树干、
 * 露出来的那半根从树干顶上"悬空"开始。正确做法：给方向 `dir` 与长度 `L`，
 * 位置取 `from + dir * L/2`，让**底部端点**落在 `from`。
 */
const UP_AXIS = new THREE.Vector3(0, 1, 0);
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _mid = new THREE.Vector3();
const _d = new THREE.Vector3();
function pushBranch(parts, from, dir, length, radius, color) {
  _d.set(dir[0], dir[1], dir[2]).normalize();
  _q.setFromUnitVectors(UP_AXIS, _d);
  _e.setFromQuaternion(_q);
  _mid.set(from[0], from[1], from[2]).addScaledVector(_d, length / 2);
  parts.push({
    geo: G_BRANCH,
    region: 'bark',
    pos: [_mid.x, _mid.y, _mid.z],
    rot: [_e.x, _e.y, _e.z],
    scale: [radius, length, radius],
    color,
  });
}

function buildTree(species, variant) {
  _sp = species;
  const rnd = rngOf(7919 * (species + 1) + 104729 * (variant + 1));
  const parts = [];
  const bark = species === 2 ? BIRCH_BARK : BARK;
  const leaf = FOLIAGE[species] || FOLIAGE[1];

  if (species === 0) {
    // ---- 针叶：干 + 6 层枝盘 + 顶梢 ----
    // 原来是 5 个实心锥（152 面）。锥在 42 m 近景下是"绸缎"：表面连续、边界光顺，
    // 眼睛找不到任何叶片尺度。改成每层一圈向下的叶卡 —— 层与层之间露枝、层内露缝。
    parts.push({ geo: G_TRUNK, pos: [0, 0.30, 0], rot: [0, 0, 0], scale: [0.026, 0.62, 0.026], color: bark, region: 'bark' });
    // 3 根斜枝：层与层之间要能看见枝，否则整棵是"绿色的锥形烟囱"
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + rnd() * 0.5;
      const y0 = 0.26 + k * 0.11;
      const tilt = 1.12 - k * 0.10;
      pushBranch(parts,
        [Math.cos(a) * 0.012, y0, Math.sin(a) * 0.012],
        [Math.cos(a) * Math.sin(tilt), Math.cos(tilt), Math.sin(a) * Math.sin(tilt)],
        0.17, 0.009, bark);
    }
    // P2-6：**针叶改成"锥体积里撒小叶"**，不再用径向长条卡。
    // 三版实测（单株页放大 2×）：
    //   A 20 张/层 · 0.052 长条卡 · 叶贴图  → 一把竹签
    //   B 40 张/层 · 0.012 小方卡 · 叶贴图  → 还是签子（叶贴图本身是横向椭圆，卡再小也是条）
    //   C 40 张/层 · 冠贴图            → 一排大瓦片（更糟）
    // 结论：**贴在锥面上的卡**这个结构本身不对。改成和阔叶同构：在锥形体积里撒小卡，
    // 朝向只做小幅抖动（LFJ），靠密度和明暗读成"毛茸茸的锥"。
    const yBot = 0.20, yTop = 0.97;
    const nCone = Math.round(1900 * LFN);
    // P2-8（用户：顶部还是"一根柱子"、下部像被"人工修剪"过）：
    // 上一版只调了半径剖面，得到的是**光滑的蛋形**——顶被削平、底向内收，读成修剪过的黄杨。
    // 云杉的剪影靠两件事：**分层**（枝盘一层层凸出来，层间有缝）+ **尖顶**（顶梢一直收到一个点）。
    // 所以这里不再用连续的 rAt，而是：7 个枝盘层，层内 y 随机、层间留缝；半径按层收缩；
    // 卡尺寸随该层的局部半径一起变小（否则顶部的小半径会被大卡糊成等宽柱子）。
    const TIERS = 7;
    for (let i = 0; i < nCone; i++) {
      const tier = Math.floor(rnd() * TIERS);
      // 层内 0.12–0.92 随机 => 层与层之间自然留出缝，剪影有"台阶"
      const f = (tier + 0.12 + rnd() * 0.80) / TIERS;   // 0 底 1 顶
      const y = yBot + f * (yTop - yBot);
      const R = 0.36 * Math.pow(1 - f, 1.15) * (0.92 + rnd() * 0.16);
      // 偏外撒：卡集中在层的外缘，层才读得出"枝盘"
      const rr = R * (0.62 + 0.38 * Math.sqrt(rnd()));
      const CONE_CW = 0.055 * LFS * (0.55 + 0.45 * Math.min(1, R / 0.30)) * (0.85 + rnd() * 0.4);
      const a = rnd() * Math.PI * 2;
      const shade = new THREE.Color(leaf).offsetHSL(0, 0, 0.06 * f);
      parts.push({
        geo: G_LEAF,
        region: 'leaf',
        pos: [Math.cos(a) * rr, y + (rnd() - 0.5) * 0.030, Math.sin(a) * rr],
        rot: [(rnd() - 0.5) * 2.2 * LFJ + 0.25, a + (rnd() - 0.5) * 2.4 * LFJ, (rnd() - 0.5) * 1.8 * LFJ],
        // 第三个分量是 z 轴缩放 = 折叶褶深（G_LEAF 的 0.16）。写死 1 会把卡拉成长签子。
        scale: [CONE_CW, CONE_CW * 0.87, CONE_CW],
        color: new THREE.Color(shade).offsetHSL((rnd() - 0.5) * 0.02, (rnd() - 0.5) * 0.08, (rnd() - 0.5) * 0.10),
      });
    }
    // 尖顶：主梢从 0.90 一路收到 1.0，卡越来越小 —— 顶点必须是**一个点**，不是一段等宽的柱
    for (let k = 0; k < 22; k++) {
      const t = k / 22;
      const y = 0.90 + t * 0.10;
      const R = 0.055 * Math.pow(1 - t, 1.3);
      const a = rnd() * Math.PI * 2;
      const rr = R * Math.sqrt(rnd());
      const CW = 0.020 * LFS * (1 - t * 0.75);
      parts.push({
        geo: G_LEAF,
        region: 'leaf',
        pos: [Math.cos(a) * rr, y, Math.sin(a) * rr],
        rot: [(rnd() - 0.5) * 1.4 * LFJ, a + (rnd() - 0.5) * 1.6 * LFJ, (rnd() - 0.5) * 1.2 * LFJ],
        scale: [CW, CW * 0.87, CW],
        color: new THREE.Color(leaf).offsetHSL(0, 0, 0.08 + t * 0.05),
      });
    }
    // 顶梢：原来这里还有 3 张 0.075×0.13 的大卡压在 0.955 —— 正是"平顶柱子"的来源，
    // P2-8 已由上面的尖顶卡接管，这里删掉（大卡在尖端必然把点糊成一段等宽的柱）。
  } else if (species === 1) {
    // ---- 阔叶：短干 + 5 根主枝 + 6 团叶（312 张卡）----
    // 主枝要能被看见：树冠里必须有几根明显的深色斜线，否则"一团绿"没有结构。
    parts.push({ geo: G_TRUNK, pos: [0, 0.24, 0], rot: [0, 0, 0], scale: [0.036, 0.48, 0.036], color: bark, region: 'bark' });
    // **枝要能被看见，而且要"托住"叶团。** 原来枝半径 0.009、长 0.40，叶团另摆在
    // 0.50–0.68 的高度上 —— 枝全埋在叶里，冠读成一团飘着的绿球（216 m 取景一棵树 66 px，
    // 能读出来的只有"有没有枝"和"冠的轮廓"）。现在枝加粗到 0.016、伸到 0.50–0.62，
    // 并把叶团**挂在枝梢**：冠的形状由枝骨架撑开。
    const nBr = 5;
    const tips = [];
    for (let k = 0; k < nBr; k++) {
      const a = (k / nBr) * Math.PI * 2 + rnd() * 0.45;
      // 从树干不同高度伸出；越高的枝越竖直（真树的分枝角随高度减小）
      const y0 = 0.34 + (k / nBr) * 0.16 + rnd() * 0.03;
      const tilt = 1.02 - (y0 - 0.34) * 1.6 + (rnd() - 0.5) * 0.12;
      const len = 0.30 + rnd() * 0.06;
      const dir = [Math.cos(a) * Math.sin(tilt), Math.cos(tilt), Math.sin(a) * Math.sin(tilt)];
      pushBranch(parts,
        [Math.cos(a) * 0.018, y0, Math.sin(a) * 0.018],
        dir, len, 0.016, bark);
      const tx = Math.cos(a) * 0.018 + dir[0] * len;
      const ty = y0 + dir[1] * len;
      const tz = Math.sin(a) * 0.018 + dir[2] * len;
      tips.push({ x: tx, y: ty, z: tz, mx: tx * 0.55, my: y0 + dir[1] * len * 0.55, mz: tz * 0.55 });
    }
    // 6 团：中心一团收口，外圈五团错落
    // **冠的竖向占比是"树"和"棒棒糖"的分界线。** 原来这 6 团落在 0.74–0.88，
    // 于是 12 m 的树只在顶部 40% 有一团叶、下面 60% 是一根裸杆（216 m 取景实测：
    // 整棵树读成"杆上一坨西兰花"）。参考图的阔叶：冠占 60–70% 的高度、下缘低到 0.35。
    // 中心一团压在树干顶 + 每个枝梢一团：冠的轮廓由枝骨架撑开，团与团之间留出可见的枝。
    leafLobe(parts, rnd, {
      cx: 0, cy: 0.76 + (rnd() - 0.5) * 0.03, cz: 0,
      rx: 0.19, ry: 0.28, rz: 0.19,
      count0: 190 + (variant ? 12 : 0), size0: 0.034 + rnd() * 0.010, leaf,
    });
    for (const T of tips) {
      const rx = 0.115 + rnd() * 0.025;
      leafLobe(parts, rnd, {
        cx: T.x * 1.02, cy: T.y + 0.04 + (rnd() - 0.5) * 0.04, cz: T.z * 1.02,
        rx, ry: rx * 1.18, rz: rx,
        count0: 120 + (variant ? 10 : 0), size0: 0.033 + rnd() * 0.010, leaf,
      });
      // 枝中段也挂一小团：不然枝的外露段是从叶团里"伸出来的一根光棍"
      // （模型库页面一眼可见 —— 枝梢团罩不住枝根那一截）。
      leafLobe(parts, rnd, {
        cx: T.mx, cy: T.my + 0.02, cz: T.mz,
        rx: rx * 0.62, ry: rx * 0.80, rz: rx * 0.62,
        count0: 70, size0: 0.032 + rnd() * 0.009, leaf,
      });
    }
    // 两根探出冠外的枝梢：剪影打歪，是"树"和"球"的分界线
    // P2-7（用户："向右伸展的一小截树干，什么树枝和树叶也没有"）：这两根枝原来**光秃秃**地
    // 戳出冠外 0.26 单位（≈4 m），是全图上最突兀的一根杆。枝梢挂一小团叶、
    // 枝中段再挂一团更小的 —— 真树伸出来的枝也带叶，只是稀一点。
    for (let k = 0; k < 2; k++) {
      const a = rnd() * Math.PI * 2;
      const len = 0.26;
      const from = [Math.cos(a) * 0.10, 0.74, Math.sin(a) * 0.10];
      const dir = [Math.cos(a) * 0.75, 0.55, Math.sin(a) * 0.75];
      const dl = Math.hypot(dir[0], dir[1], dir[2]);
      const u = [dir[0] / dl, dir[1] / dl, dir[2] / dl];
      pushBranch(parts, from, dir, len, 0.007, bark);
      const tip = [from[0] + u[0] * len, from[1] + u[1] * len, from[2] + u[2] * len];
      const mid = [from[0] + u[0] * len * 0.62, from[1] + u[1] * len * 0.62, from[2] + u[2] * len * 0.62];
      leafLobe(parts, rnd, {
        cx: tip[0], cy: tip[1] + 0.02, cz: tip[2], rx: 0.070, ry: 0.062, rz: 0.070,
        count0: 80, size0: 0.031, leaf, shade: 0.10,
      });
      leafLobe(parts, rnd, {
        cx: mid[0], cy: mid[1], cz: mid[2], rx: 0.045, ry: 0.040, rz: 0.045,
        count0: 40, size0: 0.029, leaf, shade: 0.10,
      });
    }
  } else {
    // ---- 桦：细白干 + 3 根短枝 + 4 团小叶（160 张卡）----
    // P2-7（用户："小树冠与树干脱节"、"向右伸的树枝上没叶子"）：
    //   ① 树干原来只到 0.56，冠的最低团在 0.58 ⇒ 中间那截是空的，冠像悬在杆上的帽子。
    //      干伸到 0.72，直接插进冠里；
    //   ② 每根斜枝的**枝梢都挂一小团叶**，枝不再是一根光棍；
    //   ③ 冠底加一团过渡叶，把杆和冠连起来。
    parts.push({ geo: G_TRUNK, pos: [0, 0.36, 0], rot: [0, 0, 0], scale: [0.017, 0.72, 0.017], color: bark, region: 'bark' });
    const birchTips = [];
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + rnd() * 0.6;
      const y0 = 0.46 + k * 0.07;
      const tilt = 0.78 - k * 0.08 + (rnd() - 0.5) * 0.1;
      const len = 0.145 + rnd() * 0.03;
      const dir = [Math.cos(a) * Math.sin(tilt), Math.cos(tilt), Math.sin(a) * Math.sin(tilt)];
      pushBranch(parts,
        [Math.cos(a) * 0.012, y0, Math.sin(a) * 0.012], dir, len, 0.008, bark);
      birchTips.push({
        x: Math.cos(a) * 0.012 + dir[0] * len,
        y: y0 + dir[1] * len,
        z: Math.sin(a) * 0.012 + dir[2] * len,
        mx: Math.cos(a) * 0.012 + dir[0] * len * 0.6,
        my: y0 + dir[1] * len * 0.6,
        mz: Math.sin(a) * 0.012 + dir[2] * len * 0.6,
      });
    }
    // 冠底过渡团：压在干顶，把"杆"和"冠"焊在一起
    leafLobe(parts, rnd, {
      cx: 0, cy: 0.63, cz: 0, rx: 0.085, ry: 0.075, rz: 0.085,
      count0: 90, size0: 0.032, leaf, shade: 0.08,
    });
    // 枝梢 / 枝中段各挂一小团
    for (const T of birchTips) {
      leafLobe(parts, rnd, {
        cx: T.x, cy: T.y + 0.02, cz: T.z, rx: 0.100, ry: 0.088, rz: 0.100,
        count0: 110, size0: 0.031, leaf, shade: 0.09,
      });
      leafLobe(parts, rnd, {
        cx: T.mx, cy: T.my, cz: T.mz, rx: 0.058, ry: 0.052, rz: 0.058,
        count0: 55, size0: 0.029, leaf, shade: 0.09,
      });
    }
    const lobes = [
      { a: 0.2, r: 0.06, y: 0.75, s: 0.115, n: 182 },
      { a: 2.3, r: 0.13, y: 0.68, s: 0.100, n: 160 },
      { a: 4.1, r: 0.14, y: 0.78, s: 0.095, n: 155 },
      { a: 5.5, r: 0.10, y: 0.84, s: 0.085, n: 134 },
    ];
    for (const L of lobes) {
      leafLobe(parts, rnd, {
        cx: Math.cos(L.a) * L.r, cy: L.y, cz: Math.sin(L.a) * L.r,
        rx: L.s, ry: L.s * 0.85, rz: L.s,
        count0: L.n + (variant ? 8 : 0),
        size0: 0.034 + rnd() * 0.010,
        leaf,
      });
    }
  }
  return mergeParts(parts);
}


/**
 * 叶片的透光（M31）—— 所有物种共用的一条材质项。
 *
 * 实心 Lambert 的叶簇只有"被照亮的面"：太阳在树后面时，冠是一块**更暗**的剪影，
 * 而真叶是薄的 —— 逆光时叶肉把光透过来，整片冠会**发亮**并偏黄绿。这是"塑料片"与
 * "叶子"最明显的分界，比加面数便宜得多（零额外几何、零额外 draw call）。
 *
 * 两个设计上的坑：
 *   1. **不要用法线**：叶卡是双面的（DoubleSide），背面的法线由 three 翻转，用 `dot(N, L)`
 *      会在正反两面给出相反的结果，卡片之间的接缝立刻可见。这里用**视线方向**：
 *      只有在"相机 → 阳光"这条线上才发亮 —— 这也是真实叶片的定性行为。
 *   2. **只有叶才透光**：树干、树枝是不透光的。用顶点色里的偏绿程度当权重
 *      （树皮是棕色，r > g；叶是绿色，g > r），零额外属性。
 */
function patchLeafTranslucency(material, THREE, opts = {}) {
  const sunDir = (opts.sunDir || new THREE.Vector3(0.45, 0.75, 0.35)).clone().normalize();
  const color = new THREE.Color(opts.color || '#a6cc52');   // 透过叶肉的光偏黄绿
  const base = opts.base !== undefined ? opts.base : 0.004;  // 各向同性的薄叶透光（线性空间，别给大）
  const amount = opts.amount !== undefined ? opts.amount : 0.16; // 逆光增益
  // P2-15：**强度必须跟太阳走**。旧版把 0.16 直接加到 directDiffuse 上，
  // 而太阳强度从 2.9 提到 6.0 之后，0.16 相当于 2.7% —— 等于没实现（"实现了≠起作用了"）。
  // 现在乘 sunIntensity，并且把"逆光"换成"背面受光 × 视线对齐"，用世界法线而不是只看视线。
  const sunI = opts.sunIntensity !== undefined ? opts.sunIntensity : 1;
  const falloff = opts.falloff !== undefined ? opts.falloff : 1.6;
  // P2-15：叶片反照率倍率（实验开关）。参考图 p90 172 vs 我们 152 —— 先确认"叶子更亮"能不能补上。
  const leafBright = opts.leafBright !== undefined ? opts.leafBright : 1;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSunDir = { value: sunDir };
    shader.uniforms.uTransColor = { value: color };
    shader.uniforms.uTransBase = { value: base };
    shader.uniforms.uTransAmt = { value: amount * sunI * 0.55 };
    shader.uniforms.uTransPow = { value: falloff };
    shader.uniforms.uLeafB = { value: leafBright };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n      varying vec3 vWPos;\n      varying vec3 vWNrm;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n      vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;')
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      {
        vec3 _n = objectNormal;
        #ifdef USE_INSTANCING
          _n = mat3(instanceMatrix) * _n;
        #endif
        vWNrm = normalize(mat3(modelMatrix) * _n);
      }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
        // 只提亮叶片（g > r），树皮不动
        float _leaf = clamp((vColor.g - vColor.r) * 9.0, 0.0, 1.0);
        diffuseColor.rgb *= mix(1.0, uLeafB, _leaf);
      }`)
      .replace('#include <common>', '#include <common>\n      varying vec3 vWPos;\n      varying vec3 vWNrm;\n      uniform float uLeafB;\n      uniform vec3 uSunDir;\n      uniform vec3 uTransColor;\n      uniform float uTransBase;\n      uniform float uTransAmt;\n      uniform float uTransPow;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      {
        // 叶肉透光 = 背面受光（法线背离太阳）× 视线与光线同向（逆光看）
        float backLit = clamp(-dot(normalize(vWNrm), uSunDir), 0.0, 1.0);
        vec3 Vw = normalize(cameraPosition - vWPos);
        float fwd = clamp(dot(-Vw, uSunDir), 0.0, 1.0);
        // **不要留常数底**（原来 0.30）：常数项等于给所有叶片加了一层光，
        // 阴影里的叶子也一起亮 ⇒ 实测 p10 42.7→51.2、sd 40.6→38.3，整体被压平。
        // 只有"逆光"才该透光：pow(fwd, 3)。
        float tr = backLit * pow(fwd, max(uTransPow, 2.0));
        // 只有叶透光：树皮的顶点色 r > g，叶是 g > r
        float leafness = clamp((vColor.g - vColor.r) * 9.0, 0.0, 1.0);
        // 叶簇贴图的孔洞/斑驳顺便调制一下，避免整片冠同亮度
        float mottle = 0.75 + 0.25 * diffuseColor.a;
        reflectedLight.directDiffuse += uTransColor * (uTransBase + uTransAmt * tr) * leafness * mottle;
      }`);
    material.userData.transUniforms = shader.uniforms;
  };
  material.customProgramCacheKey = () => 'leaf-translucency-v2';
  return material;
}
    /**
     * 简化版（LOD1 / LOD2）。三角面随距离掉档，剪影保持不变：
     *   L0 全模（针叶 152 / 阔叶 824–904 / 桦 376–456）
     *   L1 干 + 3 层锥 / 干 + 2 团（约 60–150 面）
     *   L2 干桩 + 一个锥/八面体（约 20 面），远处只保证"那里有棵树"
     */
    function buildTreeLod(species, level) {
      const rnd = rngOf(7919 * (species + 1) + 31 * level);
      const parts = [];
      const bark = species === 2 ? BIRCH_BARK : BARK;
      const leaf = FOLIAGE[species] || FOLIAGE[1];

      if (level >= 2) {
        // **LOD2 的杆必须够到冠**：原来杆只到 0.36（归一化树高），而冠底在 0.60 ——
        // 中间空了 0.24 个树高，远景山脊上就是一排"浮在天空里的软椭圆"（§100）。
        // P1-2：杆从 0.58 缩到 0.46、冠从 0.64 下移到 0.54 —— 原来冠只占顶部 40%，
        // 下面 58% 是裸杆，这就是"棒棒糖"的几何来源（真实阔叶冠占 55–65%）。
        parts.push({ geo: G_TRUNK, pos: [0, 0.23, 0], rot: [0, 0, 0], scale: [0.032, 0.46, 0.032], color: bark });
        if (species === 0) {
          parts.push({ geo: G_CONE, pos: [0, 0.66, 0], rot: [0, rnd() * 6.28, 0], scale: [0.24, 0.66, 0.24], color: leaf });
        } else {
          // P1-3：3 团 → 4 团，且**分两层**（下层 0.50–0.62、上层 0.72–0.80）：
          // 只有一层时冠是一个压扁的椭圆，"伞"的轮廓就是这么来的；两层才有起伏。
          // B1：阔叶的团收 18%，冠卡负责轮廓（和 L1 同样的理由）。
          for (let k = 0; k < 4; k++) {
            const top = k === 0;
            const a = k * 1.7 + rnd() * 0.7;
            const grow = species === 1 ? 0.82 : 1;
            const r = (top ? 0.185 : 0.135 + rnd() * 0.04) * grow;
            const spread = (top ? 0 : 0.105 + rnd() * 0.05) * grow;
            parts.push({
              geo: G_LOWBLOB,
              pos: [
                Math.cos(a) * spread,
                top ? 0.76 : 0.50 + (k % 3) * 0.07 + rnd() * 0.03,
                Math.sin(a) * spread,
              ],
              rot: [rnd() * 3, rnd() * 3, rnd() * 3],
              scale: [r, r * 0.86, r],
              color: leaf,
            });
          }
        }
        return mergeParts(parts);
      }

      // L1
      // P1-2：杆 0.56 → 0.46、冠团从 0.68–0.90 下移到 0.56–0.84，冠底从 0.57 降到 0.41。
      parts.push({ geo: G_TRUNK, pos: [0, 0.23, 0], rot: [0, 0, 0], scale: [0.034, 0.46, 0.034], color: bark });
      if (species === 0) {
        for (let k = 0; k < 3; k++) {
          const f = k / 2;
          const r = 0.30 * (1 - f * 0.7);
          parts.push({ geo: G_CONE, pos: [0, 0.40 + f * 0.46, 0], rot: [0, rnd() * 6.28, 0], scale: [r, 0.24, r], color: leaf });
        }
      } else if (species === 1) {
        // L1 的阔叶保留几何冠团：试过"只留树干、冠全交给冠卡"，全景里会变成
        // 一片"光杆 + 薄纸片"（卡在侧视角只剩一条线）。团提供体积、卡提供纹理，两者都要。
        // B1：团半径/展开收 18% —— 让外置图集的冠卡露出边缘、定义轮廓（否则卡片被团包住，
        // 换贴图的像素差是 0.00%）。
        for (let k = 0; k < 6; k++) {
          const top = k === 0;
          const a = k * 1.05 + rnd() * 0.5;
          const r = (top ? 0.22 : 0.17 + rnd() * 0.05) * 0.82;
          const spread = (top ? 0 : 0.11 + rnd() * 0.06) * 0.82;
          parts.push({
            geo: G_LOWBLOB,
            pos: [
              Math.cos(a) * spread,
              (top ? 0.84 : 0.56 + (k % 3) * 0.10 + rnd() * 0.03),
              Math.sin(a) * spread,
            ],
            rot: [rnd() * 3, rnd() * 3, rnd() * 3],
            scale: [r, r * 0.80, r],
            color: leaf,
          });
        }
      } else {
        // L1 = 6 团：一个顶团 + 五个围着它错开。
        // 三团在树高 70–110 px 时会被读成"三块分开的东西"（用户圈过这个）；
        // 团数翻倍、半径压扁、位置互相咬合之后，剪影是连续的一坨，只有轮廓起伏。
        for (let k = 0; k < 6; k++) {
          const top = k === 0;
          const a = k * 1.05 + rnd() * 0.5;
          const r = top ? 0.22 : 0.17 + rnd() * 0.05;
          const spread = top ? 0 : 0.11 + rnd() * 0.06;
          parts.push({
            geo: G_LOWBLOB,
            pos: [
              Math.cos(a) * spread,
              (top ? 0.84 : 0.56 + (k % 3) * 0.10 + rnd() * 0.03),
              Math.sin(a) * spread,
            ],
            rot: [rnd() * 3, rnd() * 3, rnd() * 3],
            scale: [r, r * 0.80, r],
            color: leaf,
          });
        }
      }
      return mergeParts(parts);
    }

    /**
     * 树的细节贴图（M13）：一张 512×512 的图集，左半树皮、右半叶簇。
     * 全部是程序化画出来的 —— 没有外部贴图资源，仓库里也不会多出几个 png。
     * 只调制亮度（0.6–1.0），颜色仍由顶点色给，所以同一张图能用在三种树上。
     */
    function makeDetailTexture(THREE, size = 512, variant = 0) {
      const cv = document.createElement('canvas');
      // 画布加宽到 1.5×：树皮仍在 [0, half]、叶仍在 [half, size]（像素坐标一动没动），
      // 第三块 [size, 1.5·size) 是**远景树冠**（billboard 用）。横向三分区是因为
      // 合并几何的 UV 只能按 x/w 偏移，没有 v 方向的分区。
      cv.width = Math.round(size * 1.5);
      cv.height = size;
      const ctx = cv.getContext('2d');
      const half = size / 2;

      // --- 左半：树皮 ---
      //
      // ⚠️ 第一版画的是 1–3 px 的细条纹：贴到 12 m 高的树干上，mipmap 一平均就变成纯色
      // （实测：无光照、只有贴图的版本里树干仍是平的一片）。
      // 贴图频率必须按**屏幕上的尺寸**定：树干在画面里只有 40 px 宽，
      // 所以图集里的特征至少要占 20–60 px，缩下去才还看得见。
      ctx.fillStyle = '#cdc6b6';
      ctx.fillRect(0, 0, half, size);
      let seed = 1337;
      const rnd = () => {
        seed = (seed * 1103515245 + 12345) & 0x7fffffff;
        return seed / 0x7fffffff;
      };
      // 大块树皮板：**特征宽度按屏幕像素定**。近景树干在画面上只有 40–50 px 宽，
      // 18–54 px 的纹理特征落到屏幕上只剩 10–30 px 且被 mipmap 抹平 —— 实测局部 σ 只有 3.5。
      // 改成 4 块 70–150 px 的大板 + 少量中板，缩下去还剩 25–60 px 的层次。
      for (let i = 0; i < 4; i++) {
        const x = rnd() * half - 20;
        const w = 70 + rnd() * 80;
        ctx.fillStyle = rnd() > 0.5 ? 'rgba(96,78,58,0.34)' : 'rgba(246,240,226,0.30)';
        ctx.fillRect(x, 0, w, size);
      }
      // 宽的明暗带（主要层次）
      for (let i = 0; i < 14; i++) {
        const x = rnd() * half;
        const w = 30 + rnd() * 60;
        const dark = rnd() > 0.45;
        ctx.fillStyle = dark ? `rgba(52,40,30,${0.30 + rnd() * 0.28})` : `rgba(240,234,218,${0.22 + rnd() * 0.28})`;
        ctx.beginPath();
        ctx.moveTo(x, -10);
        ctx.bezierCurveTo(x + (rnd() - 0.5) * 30, size * 0.35, x + (rnd() - 0.5) * 30, size * 0.7, x + (rnd() - 0.5) * 24, size + 10);
        ctx.lineTo(x + w + (rnd() - 0.5) * 24, size + 10);
        ctx.bezierCurveTo(x + w + (rnd() - 0.5) * 30, size * 0.7, x + w + (rnd() - 0.5) * 30, size * 0.35, x + w, -10);
        ctx.closePath();
        ctx.fill();
      }
      // 细裂纹（只在近景有用，远景会被 mipmap 吃掉，这是对的）
      for (let i = 0; i < 26; i++) {
        const x = rnd() * half;
        ctx.strokeStyle = `rgba(42,34,26,${0.25 + rnd() * 0.3})`;
        ctx.lineWidth = 2 + rnd() * 4;
        ctx.beginPath();
        const y0 = rnd() * size;
        ctx.moveTo(x, y0);
        ctx.bezierCurveTo(x + (rnd() - 0.5) * 12, y0 + size * 0.2, x + (rnd() - 0.5) * 12, y0 + size * 0.4, x + (rnd() - 0.5) * 8, y0 + size * 0.6);
        ctx.stroke();
      }

      // --- 右半：叶簇，斑驳的块 ---
      ctx.fillStyle = '#c4ccb8';
      ctx.fillRect(half, 0, half, size);
      // P2-6：**叶片的颜色层也要"小叶簇"**。原来 180 个 r=12–34 的大椭圆，
      // 一张卡只采样到其中 1–2 个 ⇒ 卡面是一条**横向streak**（放大 4× 一眼可见：
      // 每根"竹签"内部还有平行的明暗条）。改成 900 个 r=4–12 的近圆小块，
      // 卡面变成细碎的叶簇明暗，而不是一条涂色。
      for (let i = 0; i < 900; i++) {
        const x = half + rnd() * half;
        const y = rnd() * size;
        const r = 4 + rnd() * 8;
        const tone = 0.55 + rnd() * 0.5;
        // 对比要加强：这张图会被乘到深绿的顶点色上，0.1 的透明度等于没画
        ctx.fillStyle = `rgba(${Math.round(70 * tone)},${Math.round(96 * tone)},${Math.round(58 * tone)},${0.34 + rnd() * 0.4})`;
        ctx.beginPath();
        ctx.ellipse(x, y, r, r * (0.95 + rnd() * 0.35), rnd() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
      // 叶簇上的亮斑（受光的小面）
      for (let i = 0; i < 300; i++) {
        const x = half + rnd() * half;
        const y = rnd() * size;
        const r = 3 + rnd() * 7;
        ctx.fillStyle = `rgba(238,244,220,${0.28 + rnd() * 0.34})`;
        ctx.beginPath();
        ctx.ellipse(x, y, r, r * 0.7, rnd() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }

      // --- 叶簇的 alpha：卡片必须"漏空" ---
      //
      // 没有这一步，每张叶卡就是一个**实心矩形**：几十个矩形叠起来还是矩形群，
      // 剪影边缘是直的、卡与卡之间没有背景透过来 —— 近景读作"绿色几何块"（实测：
      // 与旧球冠相比剪影像素只有 47%、内部边缘反而更少）。真正的叶簇卡片靠 **alpha 测试**
      // 把矩形切成毛边，孔洞同时提供背景与控制点。
      // 只打叶那一半；树皮必须保持不透明，否则树干会变成蕾丝。
      // **alpha 要"叶片的并集"，不是"矩形减去随机洞"**：随机洞得到的是海绵 ——
      // 近景读作"泡沫塑料"。真实叶卡的透空是**叶与叶之间的缝**：形状跟叶子一样，
      // 方向跟叶脉一样。做法：先在离屏画布上画 150 片叶（叶尖沿叶脉方向拉长），
      // 再用 destination-in 把这张遮罩套到颜色层上。
      {
        const mk = document.createElement('canvas');
        mk.width = half; mk.height = size;
        const mc = mk.getContext('2d');
        // P2-6：**叶卡为什么一直像竹签**——遮罩是 150 片 r=7–19 的椭圆，长宽比 1.45–2.3。
        // 卡在屏幕上只有 20–60 px，取到的窗口里正好是 2–7 根**长条**，于是每张卡都是一根签子
        // （改尺寸、改朝向、改张数都没用，因为问题在遮罩的形状）。
        // 改成：**460 片 r=3–7 的近圆小叶**，长宽比 1.0–1.3 —— 卡的不透明区变成
        // 一片绒状叶簇，而不是几根条。叶与叶之间仍是缝（透空），但缝是圆的。
        mc.fillStyle = '#fff';
        const maskN = /[?&]leafmask=1/.test(_q) ? 150 : 1200;
        const maskRound = !/[?&]leafmask=1/.test(_q);
        for (let i = 0; i < maskN; i++) {
          const x = rnd() * half;
          const y = rnd() * size;
          const a = rnd() * Math.PI * 2;
          const r = maskRound ? 4 + rnd() * 5 : 7 + rnd() * 12;
          mc.save();
          mc.translate(x, y);
          mc.rotate(a);
          mc.beginPath();
          mc.ellipse(0, 0, r, r * (maskRound ? 1.0 + rnd() * 0.3 : 1.45 + rnd() * 0.85), 0, 0, Math.PI * 2);
          mc.fill();
          mc.restore();
        }
        ctx.save();
        ctx.beginPath();
        ctx.rect(half, 0, half, size);
        ctx.clip();
        ctx.globalCompositeOperation = 'destination-in';
        ctx.drawImage(mk, half, 0);
        ctx.restore();
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.globalCompositeOperation = 'source-over';

      // --- 第三块：远景树冠（L1 billboard）---
      // 这是"堆球"读成绿石头的解：远景树用一张**剪影 + 内部明暗**的贴图卡，
      // 而不是几何团。冠形由 26 个椭圆叠出的不规则轮廓给，明暗用竖向渐变
      // （上亮下暗），再打几十个小孔让边缘透空。
      {
        const cx0 = size, cw = half;
        ctx.save();
        ctx.beginPath();
        ctx.rect(cx0, 0, cw, size);
        ctx.clip();
        // N9：变体只改树冠块（不改树皮/叶片），给 canvas 回退也留下三种冠形。
        seed = (seed + variant * 104729) & 0x7fffffff;
        const cv = Math.max(0, Math.min(2, variant | 0));
        const cxc = cx0 + cw / 2, cyc = size * (0.50 + cv * 0.03);
        const crownCount = 26 + cv * 5;
        const crownSpread = [0.30, 0.34, 0.26][cv];
        const crownRad = [0.15, 0.18, 0.12][cv];
        ctx.fillStyle = '#5f7d46';
        for (let i = 0; i < crownCount; i++) {
          const a = rnd() * Math.PI * 2;
          const rr = rnd() * cw * crownSpread;
          const rad = cw * (crownRad + rnd() * 0.16);
          ctx.beginPath();
          ctx.ellipse(cxc + Math.cos(a) * rr, cyc + Math.sin(a) * rr * 0.85, rad, rad * 0.82, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        // 只作用在剪影上（source-atop）
        ctx.globalCompositeOperation = 'source-atop';
        const grd = ctx.createLinearGradient(0, size * 0.12, 0, size * 0.95);
        // P2：拉开明暗范围（原来是 206→26 的线性，但中段太亮、下半不够黑），
        // 并把受光面调暖 —— 概念图的树冠上半是黄绿、下半是墨绿。
        grd.addColorStop(0.0, 'rgba(216,232,168,0.95)');
        grd.addColorStop(0.42, 'rgba(118,162,90,0.60)');
        grd.addColorStop(0.74, 'rgba(48,80,44,0.76)');
        grd.addColorStop(1.0, 'rgba(16,30,20,0.90)');
        ctx.fillStyle = grd;
        ctx.fillRect(cx0, 0, cw, size);
        // 冠缘再压一圈：让冠"有体积"，不是一张均匀色卡
        {
          const rad = ctx.createRadialGradient(cxc, cyc, cw * 0.08, cxc, cyc, cw * 0.54);
          rad.addColorStop(0.0, 'rgba(0,0,0,0)');
          rad.addColorStop(0.68, 'rgba(0,0,0,0.10)');
          rad.addColorStop(1.0, 'rgba(0,0,0,0.36)');
          ctx.fillStyle = rad;
          ctx.fillRect(cx0, 0, cw, size);
        }
        // 冠内的叶团（亮块偏上、暗块偏下）
        for (let i = 0; i < 90; i++) {
          const x = cxc + (rnd() - 0.5) * cw * 0.92;
          const y = cyc + (rnd() - 0.5) * size * 0.78;
          const r = cw * (0.03 + rnd() * 0.075);
          const up = 1 - (y - size * 0.15) / (size * 0.8);
          const lit = ctx.createRadialGradient(x, y, 0, x, y, r);
          const tone = 0.35 + 0.65 * Math.max(0, Math.min(1, up));
          lit.addColorStop(0, `rgba(${Math.round(80 + 150 * tone)},${Math.round(110 + 130 * tone)},${Math.round(60 + 90 * tone)},0.55)`);
          lit.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = lit;
          ctx.beginPath();
          ctx.ellipse(x, y, r, r * 0.85, rnd() * Math.PI, 0, Math.PI * 2);
          ctx.fill();
        }
        // **边缘必须是"叶尺度"，不是椭圆尺度**：26 个椭圆叠出来的是光滑轮廓，
        // 远景读成一块绿纸片。沿轮廓外沿再撒 180 片小叶（叶尖朝外），
        // 剪影边界就变成锯齿状的叶缘 —— 这是"像树"和"像贴纸"的分界。
        ctx.globalCompositeOperation = 'source-over';
        for (let i = 0; i < 180; i++) {
          const a = rnd() * Math.PI * 2;
          const rr = cw * (0.30 + rnd() * 0.17);
          const x = cxc + Math.cos(a) * rr;
          const y = cyc + Math.sin(a) * rr * 0.85;
          const r = cw * (0.014 + rnd() * 0.026);
          const tone = 0.42 + rnd() * 0.52;
          ctx.fillStyle = `rgba(${Math.round(64 + 96 * tone)},${Math.round(100 + 100 * tone)},${Math.round(52 + 64 * tone)},0.95)`;
          ctx.beginPath();
          ctx.ellipse(x, y, r, r * 1.45, a, 0, Math.PI * 2);
          ctx.fill();
        }
        // 边缘打孔：透空让剪影不是一片实心
        ctx.globalCompositeOperation = 'destination-out';
        for (let i = 0; i < 70; i++) {
          const a = rnd() * Math.PI * 2;
          const rr = cw * (0.26 + rnd() * 0.20);
          const x = cxc + Math.cos(a) * rr;
          const y = cyc + Math.sin(a) * rr * 0.85;
          const r = cw * (0.012 + rnd() * 0.045);
          ctx.fillStyle = `rgba(0,0,0,${0.5 + rnd() * 0.5})`;
          ctx.beginPath();
          ctx.ellipse(x, y, r, r * (0.6 + rnd() * 0.7), rnd() * Math.PI, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
        ctx.globalCompositeOperation = 'source-over';
      }

      const tex = new THREE.CanvasTexture(cv);
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      return tex;
    }

    /**
     * 远景树冠卡（与 L1 树用同一个实例矩阵：单位高 = 1，冠在 y≈0.74）。
     * 四张 45° 交叉的四边形 + 图集第三块（剪影 + 上亮下暗 + 透空）。
     * **为什么不是几何团**：堆球每多一团就多一圈轮廓缝，缝正是"绿色石头堆"的读法来源（§69）。
     */
    /**
     * P1-4 第五轮：**多球扁冠 + 逐球明暗 + 可平铺叶簇**（`?treecard=5`）。
     *
     * V1 的结论：
     * - 交叉卡在 32° 俯视下退化成竖线（棕榈/羽状）；
     * - 单个正球轮廓对了，但贴图被球面 UV 拉成漩涡，且三个球共用一个亮度 ⇒ "一个球被切三块"；
     * - 可平铺叶簇能消掉漩涡，但仍读成"灌木球"。
     *
     * 这里补上 V1 缺的三件：
     * 1. **7 个扁球**（不是 3 个正球）：冠是伞状宽冠，不是球；
     * 2. **逐球下缘压暗**（`shadeBottom`）：每个团有自己的明暗，才读得成"几团叶"；
     * 3. **轮廓扰动**：复用 `G_LOWBLOB`（ragged icosahedron），不是光滑球。
     *
     * 贴图：仍用 crown-a 的叶簇段（中段）。实测过三种：
     * - 镜像四拼的 leaf-tile（0..1 UV）：球极收敛成"卷心菜"；
     * - 程序化 canvas 叶段：alpha 孔洞在实心球上变成黑洞；
     * - 无贴图只留顶点色：黑孔 + 过亮。
     * 目前的结论是"几何对了、贴图还没对"——真正的可平铺叶簇需要 box/triplanar UV（D18）。
     */
    function buildCanopyBlob5(tileable = true) {
      const base = new THREE.Color(FOLIAGE[1]);
      const lobes = [
        [0, 0.84, 0, 0.255],
        [0.22, 0.62, 0.02, 0.185],
        [-0.20, 0.60, 0.10, 0.175],
        [0.06, 0.58, -0.22, 0.180],
        [-0.08, 0.70, 0.20, 0.165],
        [0.16, 0.72, -0.14, 0.150],
        [-0.18, 0.74, -0.12, 0.145],
      ];
      const parts = [];
      for (let k = 0; k < lobes.length; k++) {
        const [x, y, z, r] = lobes[k];
        const lift = (y - 0.58) * 0.55 - 0.06;
        parts.push({
          geo: G_LOWBLOB,
          region: tileable ? 'leaf' : 'canopy',
          pos: [x, y, z],
          rot: [k * 0.73, k * 1.37, k * 0.41],
          scale: [r * 1.18, r * 0.68, r * 1.18],
          color: base.clone().offsetHSL(0, -0.04, lift),
          shadeBottom: 0.38,
        });
      }
      return mergeParts(parts);
    }

    /**
     * P1-7 / `?treecard=6`：**5 个圆球 + 逐球明暗 + 不透明可平铺叶簇**。
     *
     * 和 treecard=5 的差别只有两处，都是冲着"卷心菜 + 黑洞"去的：
     * 1. 5 号用的是图集 `crown-a` 中段的叶簇段 —— 那一段带**黑色孔洞**（alpha），
     *    球面 alphaTest 打孔之后冠上全是黑洞，读成"被虫吃过的菜"；
     *    这里换成 `atlas/leaf-tile.png`（512²、不透明、可平铺的致密叶簇）。
     * 2. 5 个球（不是 7 个）：7 个扁球叠起来轮廓上凸起太多，读成"菜花"；
     *    5 个圆一点、上下错开的球更像"几团叶"。
     */
    function buildCanopyBlob6() {
      const base = new THREE.Color(FOLIAGE[1]);
      const lobes = [
        [0, 0.80, 0, 0.265, 0.0],
        [0.20, 0.62, 0.04, 0.195, -0.05],
        [-0.19, 0.60, 0.09, 0.190, 0.05],
        [0.04, 0.56, -0.20, 0.180, -0.03],
        [-0.06, 0.86, 0.16, 0.170, 0.04],
      ];
      const parts = [];
      for (let k = 0; k < lobes.length; k++) {
        const [x, y, z, r, dh] = lobes[k];
        parts.push({
          geo: G_LOWBLOB,
          region: 'leaf',
          pos: [x, y, z],
          rot: [k * 0.83, k * 1.29, k * 0.37],
          // 比 5 号圆（y 0.86 而不是 0.68）：扁球读成"伞/蘑菇"，圆球读成"团"
          scale: [r, r * 0.86, r],
          color: base.clone().offsetHSL(dh * 0.5, -0.03, dh),
          shadeBottom: 0.42,
        });
      }
      return mergeParts(parts);
    }

    /**
     * V1 第三轮：**低模冠球 + 树冠贴图**（不是几百张小卡，也不是平面卡）。
     *
     * 这是"预制资产"的**最低成本形态**：一个带 UV 的二十面体球 + 一张阔叶冠贴图。
     * 如果它比"几百张小卡"更像阔叶树，那么结论是：问题不在"是否手工建模"，
     * 而在"冠必须是一个连续曲面、贴图沿着曲面走"，资产库（20–40 套高模）就不必上。
     */
    function buildCanopyBlob(tileable = false) {
      const blobs = [
        [0, 0.74, 0, 0.30, 0],
        [0.15, 0.64, 0.05, 0.215, 1],
        [-0.13, 0.80, -0.07, 0.185, 2],
      ];
      const parts = [];
      for (const [x, y, z, r, v] of blobs) {
        parts.push({
          geo: G_BLOB,
          // tileable=true 时用图集里**可平铺的叶簇**那一半，而不是"整张冠剪影"那一半：
          // 球面 UV 会把有构图（上亮下暗、边缘轮廓）的贴图拉成漩涡，可平铺噪声则看不出形变。
          region: tileable ? 'leaf' : 'canopy',
          pos: [x, y, z],
          rot: [0, v * 1.7, v * 0.6],
          scale: [r * 1.18, r * 0.95, r * 1.18],
          color: 0xffffff,
        });
      }
      return mergeParts(parts);
    }

    /**
     * V1 第二轮：**面向相机的 billboard**，不是交叉平面。
     *
     * 交叉卡在掠射角会退化成一条竖线 —— 四条竖线并排，眼睛读成"棕榈/羽状"。
     * 这是 KPI 机位（32° 俯视、全景）里"树像棕榈"的真正来源，不是贴图。
     * 贴图（crown-a）本身是正经阔叶冠，替换贴图指标一个点都不动就是证据。
     *
     * 这里只留：1 张竖卡（每帧按相机方位角旋转，永远正对镜头）
     *          + 2 张水平卡（顶视覆盖与阴影需要"实心冠"，水平卡不存在掠射退化）
     */
    function buildCanopyBillboard() {
      const parts = [
        {
          geo: G_PLANE,
          region: 'canopy',
          pos: [0, 0.70, 0],
          rot: [0, 0, 0],
          scale: [1.06, 0.86, 1],
          color: 0xffffff,
        },
        {
          geo: G_PLANE,
          region: 'canopy',
          pos: [0, 0.70, 0],
          rot: [-Math.PI / 2, 0, 0],
          scale: [0.94, 0.94, 1],
          color: 0xffffff,
        },
        {
          geo: G_PLANE,
          region: 'canopy',
          pos: [0, 0.62, 0],
          rot: [-Math.PI / 2, Math.PI / 4, 0],
          scale: [0.88, 0.88, 1],
          color: 0xffffff,
        },
      ];
      return mergeParts(parts);
    }

    function buildCanopyCards() {
      const parts = [];
      // P1-1：2 张改 3 张（0/60/120°）—— 两张正交卡在斜 45° 看是一条线。
      // N9：3 张改 4 张（0/45/90/135°），把掠射角再补一档；+2 三角/棵。
      for (const ry of [0, Math.PI / 4, Math.PI / 2, (Math.PI * 3) / 4]) {
        parts.push({
          geo: G_PLANE,
          region: 'canopy',
          // P1-1：原来是 0.80×0.54 @0.74h —— 横向拉宽之后成了"伞"。
          // B1：再放大到 0.92×0.68 —— 外置图集（手绘叶簇）必须**大于冠团**才能定义轮廓，
          // 否则卡片整片被 L1 的团包住，换贴图等于没换（实测差 0.00%）。
          pos: [0, 0.70, 0],
          rot: [0, ry, 0],
          scale: [0.92 * CARD_BOOST, 0.68 * (CARD_ONLY ? 1.42 : 1), 1],
          color: 0xffffff,
        });
      }
      // N9b：顶视覆盖。四张竖卡在俯视里是四条线，顶视渲染只有 7.5%；
      // 加一张**水平冠卡**，让顶视/阴影拿到"实心冠"，侧视仍由竖卡+冠团负责。
      parts.push({
        geo: G_PLANE,
        region: 'canopy',
        pos: [0, 0.70, 0],
        rot: [-Math.PI / 2, 0, 0],
        scale: [0.92 * CARD_BOOST, 0.92 * CARD_BOOST, 1],
        color: 0xffffff,
      });
      // 第二张水平卡：45° 旋转、略低，填第一张的 alpha 孔，并把正方形轮廓打散。
      parts.push({
        geo: G_PLANE,
        region: 'canopy',
        pos: [0, 0.62, 0],
        rot: [-Math.PI / 2, Math.PI / 4, 0],
        scale: [0.92 * CARD_BOOST, 0.92 * CARD_BOOST, 1],
        color: 0xffffff,
      });
      return mergeParts(parts);
    }

    return { buildTree, buildTreeLod, buildCanopyBlob6, buildCanopyCards, buildCanopyBillboard, buildCanopyBlob, buildCanopyBlob5, makeDetailTexture, patchLeafTranslucency, SPECIES: ['conifer', 'broadleaf', 'birch'], VARIANTS: 2 };
  }

  if (typeof window !== 'undefined') window.DioramaTrees = { create };
  if (typeof module !== 'undefined' && module.exports) module.exports = { create };
})();
