(function (global) {
  'use strict';

  function triangleCenters(geometry, stride = 1) {
    const position = geometry?.getAttribute?.('position');
    if (!position || position.count < 3) return [];
    const index = geometry.index;
    const point = (i) => ({ x: position.getX(i), y: position.getY(i), z: position.getZ(i) });
    const result = [];
    const triangleCount = index ? Math.floor(index.count / 3) : Math.floor(position.count / 3);
    for (let tri = 0; tri < triangleCount; tri += stride) {
      const i0 = index ? index.getX(tri * 3) : tri * 3;
      const i1 = index ? index.getX(tri * 3 + 1) : tri * 3 + 1;
      const i2 = index ? index.getX(tri * 3 + 2) : tri * 3 + 2;
      const a = point(i0), b = point(i1), c = point(i2);
      result.push({
        x: (a.x + b.x + c.x) / 3,
        y: (a.y + b.y + c.y) / 3,
        z: (a.z + b.z + c.z) / 3,
      });
    }
    return result;
  }

  function finitePoint(point) {
    return point && Number.isFinite(point.x) && Number.isFinite(point.y) && Number.isFinite(point.z);
  }

  function extractPatch(THREE, geometry, focus, radius) {
    const position = geometry?.getAttribute?.('position');
    if (!position || position.count < 3 || !finitePoint(focus)) return null;
    const sourceAttributes = geometry.attributes;
    const names = Object.keys(sourceAttributes);
    const index = geometry.index;
    const triangleCount = index ? Math.floor(index.count / 3) : Math.floor(position.count / 3);
    const radius2 = radius * radius;
    const selected = [];
    for (let tri = 0; tri < triangleCount; tri++) {
      const ids = index
        ? [index.getX(tri * 3), index.getX(tri * 3 + 1), index.getX(tri * 3 + 2)]
        : [tri * 3, tri * 3 + 1, tri * 3 + 2];
      const center = { x: 0, y: 0, z: 0 };
      for (const id of ids) {
        center.x += position.getX(id) / 3;
        center.y += position.getY(id) / 3;
        center.z += position.getZ(id) / 3;
      }
      const dx = center.x - focus.x, dy = center.y - focus.y, dz = center.z - focus.z;
      if (dx * dx + dy * dy + dz * dz <= radius2) selected.push(ids);
    }
    if (!selected.length) return null;

    const patch = new THREE.BufferGeometry();
    for (const name of names) {
      const source = sourceAttributes[name];
      if (!source || source.itemSize < 1) continue;
      const values = [];
      for (const triangle of selected) {
        for (const vertex of triangle) {
          for (let component = 0; component < source.itemSize; component++) {
            values.push(source.array[vertex * source.itemSize + component]);
          }
        }
      }
      patch.setAttribute(name, new THREE.Float32BufferAttribute(values, source.itemSize, source.normalized));
    }
    patch.computeBoundingBox();
    patch.computeBoundingSphere();
    return patch;
  }

  function extract(THREE, out, focus, radius) {
    if (!THREE?.BufferGeometry) return null;
    // branchPart 是语义子树；存在时必须从子树几何裁，而不是从整树几何裁，
    // 否则会把邻枝/背景叶重新带进特写。
    const source = out?.branchPart && out.branchPart.bark
      ? { ...out, bark: out.branchPart.bark, leaf: out.branchPart.leaf, willow: null, willowLeaf: null }
      : out;
    const patch = {};
    for (const key of ['bark', 'leaf', 'willow', 'willowLeaf']) {
      const geometry = extractPatch(THREE, source?.[key], focus, radius);
      if (geometry) patch[key] = geometry;
    }
    return patch;
  }

  function find(out) {
    if (finitePoint(out?.branchPart?.focus)) return { ...out.branchPart.focus, source: 'branch-part' };

    const height = Math.max(1, Number(out?.height) || 1);
    const radius = Math.max(0.25, Number(out?.crownRadius) || height * 0.25);
    const bark = triangleCenters(out?.bark);
    const foliageGeometries = [out?.leaf, out?.willow, out?.willowLeaf].filter((geometry) =>
      geometry?.getAttribute?.('position')?.count >= 3);
    const foliage = foliageGeometries.flatMap((geometry) => triangleCenters(geometry, 2));
    if (!foliage.length) return null;

    // Spatial bins keep the attachment search linear in geometry size rather than
    // comparing every foliage triangle with every bark triangle.
    const cellSize = Math.max(0.12, Math.min(0.36, height * 0.012));
    const key = (p) => `${Math.floor(p.x / cellSize)},${Math.floor(p.y / cellSize)},${Math.floor(p.z / cellSize)}`;
    const bins = new Map();
    for (const point of bark) {
      const k = key(point);
      const bin = bins.get(k);
      if (bin) bin.push(point);
      else bins.set(k, [point]);
    }

    const minRadius = Math.max(0.2, radius * 0.22);
    const maxDistance = Math.max(0.42, height * 0.035);
    let best = null;
    for (const leaf of foliage) {
      const radial = Math.hypot(leaf.x, leaf.z);
      if (radial < minRadius || leaf.y < height * 0.06 || leaf.y > height * 0.99) continue;
      const cx = Math.floor(leaf.x / cellSize);
      const cy = Math.floor(leaf.y / cellSize);
      const cz = Math.floor(leaf.z / cellSize);
      let nearest = null;
      let nearestD2 = Infinity;
      for (let dx = -2; dx <= 2; dx++) {
        for (let dy = -2; dy <= 2; dy++) {
          for (let dz = -2; dz <= 2; dz++) {
            const bin = bins.get(`${cx + dx},${cy + dy},${cz + dz}`);
            if (!bin) continue;
            for (const wood of bin) {
              const x = leaf.x - wood.x, y = leaf.y - wood.y, z = leaf.z - wood.z;
              const d2 = x * x + y * y + z * z;
              if (d2 < nearestD2) { nearestD2 = d2; nearest = wood; }
            }
          }
        }
      }
      if (!nearest) continue;
      const distance = Math.sqrt(nearestD2);
      if (distance > maxDistance) continue;
      const radialRatio = radial / radius;
      const score = distance + height * 0.012 * Math.abs(radialRatio - 0.66)
        + height * 0.006 * Math.abs(leaf.y / height - 0.58);
      if (!best || score < best.score) {
        best = {
          x: leaf.x, y: leaf.y, z: leaf.z,
          source: 'attached-geometry', distance, score,
        };
      }
    }
    if (best) return best;

    if (finitePoint(out?.branchFocus)) return { ...out.branchFocus, source: 'branch-focus' };

    // A few species (notably palm fronds) keep their leaf axes in the foliage
    // mesh instead of the bark mesh. Fall back to a real foliage point.
    const candidates = foliage.filter((p) => p.y >= height * 0.2 && p.y <= height * 0.98);
    const point = candidates[Math.floor(candidates.length * 0.55)] || foliage[Math.floor(foliage.length * 0.5)];
    return point ? { ...point, source: 'foliage-geometry' } : null;
  }

  global.DioramaTreeBranchFocus = { find, triangleCenters, extract };
})(typeof window !== 'undefined' ? window : globalThis);
