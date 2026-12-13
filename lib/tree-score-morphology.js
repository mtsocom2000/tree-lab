/**
 * TreeIR 形态指标。只复用 `scripts/oak-gate.mjs` 实际存在的检查；
 * 仰角/层数/长度比/方位间隔只报告，不硬判。
 */

function atHeight(axis, y, H) {
  const t = Math.max(0, Math.min(1, y / H));
  for (let i = 1; i < axis.nodes.length; i++) {
    const a = axis.nodes[i - 1];
    const b = axis.nodes[i];
    if (t <= b.t) {
      const k = (t - a.t) / Math.max(1e-9, b.t - a.t);
      return a.radius + (b.radius - a.radius) * k;
    }
  }
  return axis.nodes[axis.nodes.length - 1].radius;
}

function diameterRatio(b) {
  return b.pipeParentR ? b.r0 / b.pipeParentR : null;
}

function taper(b) {
  return b.r0 ? b.r1 / b.r0 : null;
}

function layerOf(t) {
  return t < 0.45 ? 'low' : t < 0.64 ? 'mid' : 'high';
}

function summarise(values) {
  const v = values.filter((x) => Number.isFinite(x));
  if (!v.length) return { count: 0, min: null, mean: 0, max: null };
  return {
    count: v.length,
    min: Math.min(...v),
    mean: v.reduce((a, b) => a + b, 0) / v.length,
    max: Math.max(...v),
  };
}

/**
 * @param {any} ir
 * @param {'open'|'monopodial'|'forked'|string} [form]
 */
export function morphologyFromIR(ir, form = 'open') {
  const trunk = ir.axes[0];
  const primary = ir.axes.filter((a) => a.order === 1);
  const leaders = ir.axes.filter((a) => a.isLeader);
  const H = ir.height;

  const origins = primary.map((b) => b.originNodeT).sort((a, b) => a - b);
  const gaps = origins.slice(1).map((t, i) => t - origins[i]);
  const maxH = Math.max(...ir.axes.flatMap((a) => a.nodes.map((n) => n.pos.y)));
  const crownRadius = Math.max(...ir.axes.flatMap((a) => a.nodes.map((n) => Math.hypot(n.pos.x, n.pos.z))));
  const dbh = 2 * atHeight(trunk, 1.3, H);

  const orderCounts = {};
  for (const a of ir.axes) orderCounts[a.order] = (orderCounts[a.order] || 0) + 1;

  const primaryLayerCounts = { low: 0, mid: 0, high: 0 };
  const elevation = { low: [], mid: [], high: [] };
  for (const b of primary) {
    const layer = layerOf(b.originNodeT);
    primaryLayerCounts[layer]++;
    elevation[layer].push(b.angleDeg);
  }
  const primaryElevationByLayer = {
    low: summarise(elevation.low),
    mid: summarise(elevation.mid),
    high: summarise(elevation.high),
  };

  const azimuths = primary
    .filter((b) => b.dir)
    .map((b) => ((Math.atan2(b.dir.z, b.dir.x) * 180) / Math.PI + 360) % 360)
    .sort((a, b) => a - b);
  const azimuthGaps = [];
  for (let i = 1; i < azimuths.length; i++) azimuthGaps.push(azimuths[i] - azimuths[i - 1]);
  if (azimuths.length > 1) azimuthGaps.push(360 - azimuths[azimuths.length - 1] + azimuths[0]);

  const lengths = primary.map((b) => b.length).filter((x) => Number.isFinite(x) && x > 0);
  const primaryLengthRatio = lengths.length > 1
    ? Math.max(...lengths) / Math.min(...lengths)
    : null;

  const diameterRatios = primary.map(diameterRatio).filter((x) => x != null);
  const tapers = primary.map(taper).filter((x) => x != null);
  const trunkTermination = trunk.nodes[trunk.nodes.length - 1].t;

  const checks = [];
  const check = (name, ok, detail) => checks.push({ name, ok: !!ok, detail: String(detail) });

  if (form === 'monopodial') {
    check('trunk 终止', trunkTermination >= 0.90, `${trunkTermination.toFixed(3)}H`);
    check('leader', leaders.length === 0, `${leaders.length} leaders`);
    check('一级主枝数', primary.length >= 6 && primary.length <= 7, primary.length);
  } else {
    check('trunk 终止', trunkTermination >= 0.30 && trunkTermination <= 0.45, `${trunkTermination.toFixed(3)}H`);
    check('leader', leaders.length >= 3 && leaders.length <= 5, `${leaders.length} leaders`);
    check('一级主枝数', primary.length >= 3 && primary.length <= 4, primary.length);
    check('leader 不挂 trunk', leaders.every((l) => l.parentId !== 'trunk'), leaders.map((l) => l.parentId).join(', '));
  }
  check('DBH/H', dbh / H >= 0.045 && dbh / H <= 0.065, (dbh / H).toFixed(4));
  check('冠径/H', (crownRadius * 2) / H >= 0.90 && (crownRadius * 2) / H <= 1.10, ((crownRadius * 2) / H).toFixed(4));
  check('一级枝直径比', diameterRatios.every((x) => x <= 0.58), diameterRatios.map((x) => x.toFixed(3)).join(' / '));
  check('一级枝锥度', tapers.every((x) => x >= 0.25 && x <= 0.38), tapers.map((x) => x.toFixed(3)).join(' / '));
  check('一级枝最大间距', (gaps.length ? Math.max(...gaps) : 0) <= 0.20, `${(gaps.length ? Math.max(...gaps) : 0).toFixed(3)}H`);
  check('枝级', [0, 1, 2, 3, 4].every((o) => orderCounts[o] > 0), JSON.stringify(orderCounts));
  if (Array.isArray(ir.leafAttachPoints)) {
    check('骨架阶段无叶', ir.leafAttachPoints.length === 0, ir.leafAttachPoints.length);
  }

  return {
    form,
    height: H,
    trunkTermination,
    dbh,
    dbhOverH: dbh / H,
    maxHeight: maxH,
    crownDiameter: crownRadius * 2,
    crownOverH: (crownRadius * 2) / H,
    primaryCount: primary.length,
    leaderCount: leaders.length,
    primaryOrigins: origins,
    primaryLayerCounts,
    primaryElevationByLayer,
    primaryAzimuthGaps: {
      azimuths,
      gaps: azimuthGaps,
      max: azimuthGaps.length ? Math.max(...azimuthGaps) : 0,
    },
    primaryLengthRatio,
    primaryDiameterRatio: diameterRatios,
    primaryTaper: tapers,
    primaryGapMax: gaps.length ? Math.max(...gaps) : 0,
    orderCounts,
    checks,
  };
}
