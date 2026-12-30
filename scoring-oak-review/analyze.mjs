await import('../lib/tree-prng.js');
await import('../lib/tree-skeleton.js');
const S = globalThis.DioramaTreeSkeleton;
const seeds = [1, 7, 42, 111, 20261105, 99];
for (const seed of seeds) {
  const ir = S.buildOakSkeleton({ height: 20, variant: 0, seed });
  const H = ir.height;
  const byOrder = {};
  for (const a of ir.axes) {
    const o = byOrder[a.order] ||= { n: 0, topY: 0, topR: 0, maxRadial: 0 };
    o.n++;
    for (const nd of a.nodes) {
      const y = nd.pos.y / H, r = Math.hypot(nd.pos.x, nd.pos.z) / H;
      if (y > o.topY) { o.topY = y; o.topR = r; }
      if (r > o.maxRadial) o.maxRadial = r;
    }
  }
  const prim = ir.axes.filter(a => a.order === 1);
  let profile = [];
  for (let b = 0; b < 10; b++) {
    const lo = b * 0.1, hi = lo + 0.1;
    let maxR = 0, cnt = 0;
    for (const a of ir.axes) for (const nd of a.nodes) {
      const y = nd.pos.y / H;
      if (y >= lo && y < hi) { cnt++; maxR = Math.max(maxR, Math.hypot(nd.pos.x, nd.pos.z) / H); }
    }
    profile.push(`${(lo).toFixed(1)}:${maxR.toFixed(2)}/${cnt}`);
  }
  // top 10 nodes
  const tops = [];
  for (const a of ir.axes) for (const nd of a.nodes) {
    tops.push({ y: nd.pos.y / H, r: Math.hypot(nd.pos.x, nd.pos.z) / H, o: a.order, id: a.id });
  }
  tops.sort((x, y) => y.y - x.y);
  const topAxes = new Set(tops.slice(0, 30).map(t => t.id));
  console.log(`seed=${seed} kY=${ir.normalization.kY.toFixed(3)} kXZ=${ir.normalization.kXZ.toFixed(3)}`);
  console.log('  byOrder', Object.fromEntries(Object.entries(byOrder).map(([o, v]) => [o, `${v.n} topY=${v.topY.toFixed(2)}@r${v.topR.toFixed(2)} maxR=${v.maxRadial.toFixed(2)}`])));
  console.log('  primaries', prim.map(a => `el=${a.angleDeg.toFixed(0)} L=${(a.length / H).toFixed(2)} top=${(Math.max(...a.nodes.map(n => n.pos.y)) / H).toFixed(2)} topR=${(Math.hypot(...Object.values(a.nodes.at(-1).pos).slice(0, 1), a.nodes.at(-1).pos.z) / H).toFixed(2)}`).join(' | '));
  console.log('  topAxes', [...topAxes].map(id => { const a = ir.axes.find(x => x.id === id); return `${id}(o${a.order},y${(Math.max(...a.nodes.map(n => n.pos.y)) / H).toFixed(2)})`; }).slice(0, 8).join(' '), `unique=${topAxes.size}`);
  console.log('  profile', profile.join(' '));
}
