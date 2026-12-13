/**
 * 纯计算评分指标：不依赖浏览器/Three.js，便于 vitest 直接测。
 * mask 约定：Uint8Array，长度 width*height，1 = 命中；图像行 0 在底部（与 gl.readPixels 一致）。
 */

/**
 * @typedef {{minX:number,minY:number,maxX:number,maxY:number,width:number,height:number}} BBox
 * @typedef {{count:number,bbox:BBox,fill:number}} MaskStats
 */

/**
 * @param {Uint8Array} mask
 * @param {number} width
 * @param {number} height
 * @returns {MaskStats}
 */
export function maskStats(mask, width, height) {
  let count = 0;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!mask[y * width + x]) continue;
      count++;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (!count) {
    return { count: 0, bbox: { minX: 0, minY: 0, maxX: -1, maxY: -1, width: 0, height: 0 }, fill: 0 };
  }
  const bw = maxX - minX + 1;
  const bh = maxY - minY + 1;
  return {
    count,
    bbox: { minX, minY, maxX, maxY, width: bw, height: bh },
    fill: count / (bw * bh),
  };
}

/**
 * 按三角形质心 y 分桶，按三角形面积加权。positions 为 xyz 顶点流。
 * @param {Float32Array|number[]} positions
 * @param {number} minY
 * @param {number} maxY
 * @param {number} [bands]
 * @returns {number[]}
 */
export function bandAreaFractions(positions, minY, maxY, bands = 5) {
  const out = new Array(bands).fill(0);
  const span = maxY - minY;
  if (!positions || positions.length < 9 || !(span > 0)) return out;
  let total = 0;
  for (let i = 0; i + 8 < positions.length; i += 9) {
    const ax = positions[i], ay = positions[i + 1], az = positions[i + 2];
    const bx = positions[i + 3], by = positions[i + 4], bz = positions[i + 5];
    const cx = positions[i + 6], cy = positions[i + 7], cz = positions[i + 8];
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const area = 0.5 * Math.hypot(nx, ny, nz);
    if (!(area > 0)) continue;
    const centroidY = (ay + by + cy) / 3;
    const t = Math.max(0, Math.min(0.999999, (centroidY - minY) / span));
    const band = Math.min(bands - 1, Math.floor(t * bands));
    out[band] += area;
    total += area;
  }
  if (total > 0) for (let i = 0; i < bands; i++) out[i] /= total;
  return out;
}

/**
 * bbox 内从外周 flood fill；未被访问的背景为内部空洞。返回最大空洞 / bbox 面积。
 * @param {Uint8Array} mask
 * @param {number} width
 * @param {number} height
 * @param {BBox} bbox
 * @returns {number}
 */
export function largestInteriorGap(mask, width, height, bbox) {
  if (!bbox || bbox.width <= 0 || bbox.height <= 0) return 0;
  const bw = bbox.width;
  const bh = bbox.height;
  const bg = new Uint8Array(bw * bh);
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      bg[y * bw + x] = mask[(y + bbox.minY) * width + (x + bbox.minX)] ? 0 : 1;
    }
  }
  const seen = new Uint8Array(bw * bh);
  const queue = new Int32Array(bw * bh);
  let head = 0;
  let tail = 0;
  const seed = (x, y) => {
    const i = y * bw + x;
    if (bg[i] && !seen[i]) { seen[i] = 1; queue[tail++] = i; }
  };
  for (let x = 0; x < bw; x++) { seed(x, 0); seed(x, bh - 1); }
  for (let y = 0; y < bh; y++) { seed(0, y); seed(bw - 1, y); }
  while (head < tail) {
    const i = queue[head++];
    const x = i % bw;
    const y = (i / bw) | 0;
    if (x > 0) seed(x - 1, y);
    if (x + 1 < bw) seed(x + 1, y);
    if (y > 0) seed(x, y - 1);
    if (y + 1 < bh) seed(x, y + 1);
  }
  let largest = 0;
  const visited = new Uint8Array(bw * bh);
  for (let start = 0; start < bg.length; start++) {
    if (!bg[start] || seen[start] || visited[start]) continue;
    let area = 0;
    head = 0;
    tail = 0;
    visited[start] = 1;
    queue[tail++] = start;
    while (head < tail) {
      const i = queue[head++];
      area++;
      const x = i % bw;
      const y = (i / bw) | 0;
      const test = (nx, ny) => {
        if (nx < 0 || ny < 0 || nx >= bw || ny >= bh) return;
        const ni = ny * bw + nx;
        if (!bg[ni] || seen[ni] || visited[ni]) return;
        visited[ni] = 1;
        queue[tail++] = ni;
      };
      test(x - 1, y); test(x + 1, y); test(x, y - 1); test(x, y + 1);
    }
    if (area > largest) largest = area;
  }
  return largest / (bw * bh);
}

/**
 * bbox 内水平镜像后 1 - IoU。
 * @param {Uint8Array} mask
 * @param {number} width
 * @param {number} height
 * @param {BBox} bbox
 * @returns {number}
 */
export function mirrorAsymmetry(mask, width, height, bbox) {
  if (!bbox || bbox.width <= 0 || bbox.height <= 0) return 0;
  let inter = 0;
  let union = 0;
  for (let y = bbox.minY; y <= bbox.maxY; y++) {
    for (let x = bbox.minX; x <= bbox.maxX; x++) {
      const a = mask[y * width + x] ? 1 : 0;
      const mx = bbox.minX + bbox.maxX - x;
      const b = mask[y * width + mx] ? 1 : 0;
      if (a && b) inter++;
      if (a || b) union++;
    }
  }
  return union ? 1 - inter / union : 0;
}

/**
 * color pass 的 8-bit sRGB RGBA 与 alpha mask 对齐（同分辨率/同相机）。
 * @param {Uint8Array} rgba
 * @param {Uint8Array} mask
 * @param {number} width
 * @param {number} height
 * @param {number} [threshold]
 * @returns {number}
 */
export function darkFraction(rgba, mask, width, height, threshold = 25) {
  let total = 0;
  let dark = 0;
  const n = width * height;
  for (let i = 0; i < n; i++) {
    if (!mask[i]) continue;
    total++;
    const p = i * 4;
    const lum = 0.2126 * rgba[p] + 0.7152 * rgba[p + 1] + 0.0722 * rgba[p + 2];
    if (lum < threshold) dark++;
  }
  return total ? dark / total : 0;
}

/**
 * 多源 BFS（4 邻域）到最近 mask 像素的像素距离。
 * @param {Uint8Array} mask
 * @param {number} width
 * @param {number} height
 * @returns {Uint16Array}
 */
export function distanceTransform(mask, width, height) {
  const n = width * height;
  const dist = new Uint16Array(n).fill(65535);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;
  for (let i = 0; i < n; i++) {
    if (mask[i]) { dist[i] = 0; queue[tail++] = i; }
  }
  while (head < tail) {
    const i = queue[head++];
    const x = i % width;
    const y = (i / width) | 0;
    const d = dist[i] + 1;
    if (x > 0 && d < dist[i - 1]) { dist[i - 1] = d; queue[tail++] = i - 1; }
    if (x + 1 < width && d < dist[i + 1]) { dist[i + 1] = d; queue[tail++] = i + 1; }
    if (y > 0 && d < dist[i - width]) { dist[i - width] = d; queue[tail++] = i - width; }
    if (y + 1 < height && d < dist[i + width]) { dist[i + width] = d; queue[tail++] = i + width; }
  }
  return dist;
}

/**
 * 外环可见枝干中，离最近可见叶片超过 radiusPx 的比例。
 * @param {Uint8Array} redMask
 * @param {Uint8Array} greenMask
 * @param {number} width
 * @param {number} height
 * @param {BBox} bbox
 * @param {number} radiusPx
 * @returns {number}
 */
export function exposedBarkOuter(redMask, greenMask, width, height, bbox, radiusPx) {
  if (!bbox || bbox.width <= 0 || bbox.height <= 0) return 0;
  const cx = (bbox.minX + bbox.maxX) / 2;
  const cy = (bbox.minY + bbox.maxY) / 2;
  const R = Math.max(bbox.width, bbox.height) / 2;
  const dist = distanceTransform(greenMask, width, height);
  let total = 0;
  let exposed = 0;
  for (let y = bbox.minY; y <= bbox.maxY; y++) {
    for (let x = bbox.minX; x <= bbox.maxX; x++) {
      if (!redMask[y * width + x]) continue;
      if (Math.hypot(x - cx, y - cy) <= 0.75 * R) continue;
      total++;
      if (dist[y * width + x] > radiusPx) exposed++;
    }
  }
  return total ? exposed / total : 0;
}

/**
 * 叶片高度分层门禁：五段都 >0、顶段 ≥10%、任一段 ≤50%。
 * @param {number[]} bands
 * @returns {{ok:boolean,detail:string}}
 */
export function leafBandStatus(bands) {
  if (!Array.isArray(bands) || bands.length !== 5) return { ok: false, detail: 'invalid' };
  const finite = bands.every((b) => Number.isFinite(b));
  const top = bands[4];
  const maxBand = Math.max(...bands);
  const ok = finite && bands.every((b) => b > 0) && top >= 0.10 && maxBand <= 0.50;
  return { ok, detail: `top ${(top * 100).toFixed(1)}%, max ${(maxBand * 100).toFixed(1)}%` };
}

/**
 * class pass 的纯红/纯绿像素分类。抗锯齿边缘用 +16 余量排除。
 * @param {Uint8Array} rgba
 * @param {number} width
 * @param {number} height
 * @returns {{redMask:Uint8Array,greenMask:Uint8Array}}
 */
export function colorClassMasks(rgba, width, height) {
  const n = width * height;
  const redMask = new Uint8Array(n);
  const greenMask = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const p = i * 4;
    const r = rgba[p];
    const g = rgba[p + 1];
    if (r > 32 && r > g + 16) redMask[i] = 1;
    else if (g > 32 && g > r + 16) greenMask[i] = 1;
  }
  return { redMask, greenMask };
}
