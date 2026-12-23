/** 三视图叶覆盖率工具（纯计算，不依赖浏览器）。 */
export function coverageOfGeos(geos, H, R, S = 72) {
  const arrs = geos
    .filter((g) => g && g.attributes && g.attributes.position && g.attributes.position.count > 0)
    .map((g) => g.attributes.position.array);
  if (!arrs.length) return 0;
  let sum = 0;
  for (const [ui, vi] of [[0, 1], [2, 1], [0, 2]]) {
    const grid = new Uint8Array(S * S);
    for (const a of arrs) {
      for (let i = 0; i < a.length; i += 9) {
        const pts = [0, 1, 2].map((k) => [
          ((a[i + k * 3 + ui] + R) / (2 * R)) * (S - 1),
          (a[i + k * 3 + vi] / H) * (S - 1),
        ]);
        const minx = Math.max(0, Math.floor(Math.min(pts[0][0], pts[1][0], pts[2][0])));
        const maxx = Math.min(S - 1, Math.ceil(Math.max(pts[0][0], pts[1][0], pts[2][0])));
        const miny = Math.max(0, Math.floor(Math.min(pts[0][1], pts[1][1], pts[2][1])));
        const maxy = Math.min(S - 1, Math.ceil(Math.max(pts[0][1], pts[1][1], pts[2][1])));
        const den = (pts[1][1] - pts[2][1]) * (pts[0][0] - pts[2][0]) + (pts[2][0] - pts[1][0]) * (pts[0][1] - pts[2][1]);
        if (Math.abs(den) < 1e-9) continue;
        for (let yy = miny; yy <= maxy; yy++) {
          for (let xx = minx; xx <= maxx; xx++) {
            const x = xx + 0.5, y = yy + 0.5;
            const l0 = ((pts[1][1] - pts[2][1]) * (x - pts[2][0]) + (pts[2][0] - pts[1][0]) * (y - pts[2][1])) / den;
            const l1 = ((pts[2][1] - pts[0][1]) * (x - pts[2][0]) + (pts[0][0] - pts[2][0]) * (y - pts[2][1])) / den;
            if (l0 >= -1e-6 && l1 >= -1e-6 && 1 - l0 - l1 >= -1e-6) grid[yy * S + xx] = 1;
          }
        }
      }
    }
    let n = 0;
    for (const v of grid) n += v;
    sum += n / (S * S);
  }
  return sum / 3;
}

export async function loadArchetypes() {
  const THREE = await import('three');
  globalThis.THREE = THREE;
  await import('../lib/tree-prng.js');
  await import('../lib/tree-primitives.js');
  await import('../lib/tree-skeleton.js');
  await import('../lib/tree-crown.js');
  await import('../lib/tree-archetypes.js');
  return globalThis.DioramaArchetypes.create(THREE);
}
