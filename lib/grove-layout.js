/**
 * 树丛落位：分层抖动网格 + 物种间距 + 一处林窗。
 *
 * 纯函数式：只依赖传入的 rnd()，不碰 DOM / THREE，便于单测。
 * 间距规则：最小中心距 = 平均冠径 × 系数，且两树取各自 minD 的较大值，
 * 因此小树可以靠近大树，但大树之间必须让开。
 */
(function (global) {
  'use strict';

  function place({ crownDia, factor, count, patch, rnd }) {
    const baseSpacing = crownDia * factor;
    const half = patch / 2;

    // 一处林窗：自然林分不会铺满，留一块空地读起来更真
    const clearR = Math.min(6.5, patch * 0.12, 3 + rnd() * 3.5);
    const clearX = (rnd() * 2 - 1) * half * 0.55;
    const clearZ = (rnd() * 2 - 1) * half * 0.55;

    // 网格略多于目标数，留出被间距规则拒绝的余量
    const cols = Math.max(1, Math.ceil(Math.sqrt(count * 1.15)));
    const cell = patch / cols;
    const cells = [];
    for (let r = 0; r < cols; r++) for (let c = 0; c < cols; c++) cells.push([r, c]);
    for (let i = cells.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [cells[i], cells[j]] = [cells[j], cells[i]];
    }

    const trees = [];
    for (const [r, c] of cells) {
      if (trees.length >= count) break;

      const u = rnd();
      // 大小混生：25% 幼树、55% 中等、20% 近成熟
      const scale = u < 0.25 ? 0.45 + rnd() * 0.22
        : u < 0.80 ? 0.68 + rnd() * 0.24
        : 0.95 + rnd() * 0.18;

      const x = -half + (c + 0.5) * cell + (rnd() - 0.5) * cell * 0.55;
      const z = -half + (r + 0.5) * cell + (rnd() - 0.5) * cell * 0.55;
      if (Math.hypot(x - clearX, z - clearZ) < clearR) continue;
      if (rnd() < 0.03) continue;

      const minD = baseSpacing * scale * (0.92 + rnd() * 0.16);

      const fits = (px, pz) => trees.every((t) =>
        Math.hypot(t.x - px, t.z - pz) >= Math.max(minD, t.minD));

      let tx = x, tz = z;
      if (!fits(tx, tz)) {
        // 同格再试一次，向格子中心收一点
        tx = -half + (c + 0.5) * cell + (rnd() - 0.5) * cell * 0.25;
        tz = -half + (r + 0.5) * cell + (rnd() - 0.5) * cell * 0.25;
        if (Math.hypot(tx - clearX, tz - clearZ) < clearR || !fits(tx, tz)) continue;
      }

      trees.push({
        x: tx, z: tz,
        scale: scale * (0.9 + rnd() * 0.2),
        minD,
        rot: rnd() * Math.PI * 2,
      });
    }

    return { trees, spacing: baseSpacing, clearing: { x: clearX, z: clearZ, r: clearR } };
  }

  global.DioramaGroveLayout = { place };
})(typeof window !== 'undefined' ? window : globalThis);
