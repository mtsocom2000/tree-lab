import { loadArchetypes } from './coverage-util.mjs';
await import('../lib/tree-skeleton.js');
await import('../lib/tree-camphor-skeleton.js');

// 诊断：branchPart 的叶基 / 叶柄 / 小枝着生关系（纯 Node）。
const A = await loadArchetypes();
const species = process.argv.includes('--species')
  ? process.argv[process.argv.indexOf('--species') + 1]
  : 'crown_oak';
const seeds = [1, 7, 13, 99];

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

const rows = seeds.map((seed) => {
  const out = species === 'crown_camphor'
    ? A.build(species, 0, seed, 0, { camphorSkeleton: true, camphorLeaf: true, branchPart: true })
    : A.build(species, 0, seed, 0, { oakSkeleton: true, oakForm: 'open', oakLeaf: true, branchPart: true });
  const part = out.branchPart;
  const att = part && Array.isArray(part.attachments) ? part.attachments : [];
  const axisIds = new Set(part && Array.isArray(part.axisIds) ? part.axisIds : []);
  const leafTri = part && part.leaf ? part.leaf.attributes.position.count / 3 : 0;
  const failures = [];
  let maxBaseGap = 0;
  let maxStartGap = 0;
  let maxPetiole = 0;
  let maxSurfaceRadiusGap = 0;

  for (let i = 0; i < att.length; i++) {
    const a = att[i];
    const baseGap = dist(a.petioleEnd, a.leafBase);
    const startGap = dist(a.petioleStart, a.surface);
    const petiole = dist(a.petioleStart, a.petioleEnd);
    const surfR = dist(a.surface, a.axisPoint);
    const radiusGap = Math.abs(surfR - a.surfaceRadius);
    maxSurfaceRadiusGap = Math.max(maxSurfaceRadiusGap, radiusGap);
    maxBaseGap = Math.max(maxBaseGap, baseGap);
    maxStartGap = Math.max(maxStartGap, startGap);
    maxPetiole = Math.max(maxPetiole, petiole);
    if (!axisIds.has(a.axisId)) failures.push({ i, type: 'axis-not-in-part', axisId: a.axisId });
    if (baseGap > 1e-6) failures.push({ i, type: 'petiole-end-gap', gap: baseGap });
    if (radiusGap > 1e-6) failures.push({ i, type: 'surface-radius-gap', gap: radiusGap });
    if (startGap > 1e-6) failures.push({ i, type: 'petiole-start-gap', gap: startGap });
    if (!(petiole > 0) || petiole > 1.0) failures.push({ i, type: 'petiole-length', value: petiole });
  }

  if (leafTri !== att.length * 2) {
    failures.push({ type: 'leaf-tri-count', expected: att.length * 2, actual: leafTri });
  }

  return {
    species,
    seed,
    attachments: att.length,
    leafTri,
    barkTri: part ? part.bark.attributes.position.count / 3 : 0,
    maxBaseGap: +maxBaseGap.toFixed(9),
    maxStartGap: +maxStartGap.toFixed(9),
    maxSurfaceRadiusGap: +maxSurfaceRadiusGap.toFixed(9),
    maxPetiole: +maxPetiole.toFixed(4),
    failures,
    pass: failures.length === 0,
  };
});

console.log(JSON.stringify(rows, null, 2));
process.exitCode = rows.some((r) => !r.pass) ? 1 : 0;
