import { describe, expect, it } from 'vitest';
import {
  maskStats, bandAreaFractions, largestInteriorGap, mirrorAsymmetry,
  darkFraction, distanceTransform, exposedBarkOuter, colorClassMasks,
  leafBandStatus, bboxNormalizedMaskIoU, branchZoneStats,
} from '../lib/tree-score-metrics.js';

const mask = (w: number, h: number, fn: (x: number, y: number) => boolean) => {
  const m = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) m[y * w + x] = fn(x, y) ? 1 : 0;
  return m;
};

describe('tree-score-metrics', () => {
  it('maskStats counts, bbox and fill', () => {
    const m = mask(4, 4, (x, y) => x >= 1 && x <= 2 && y >= 1 && y <= 2);
    const s = maskStats(m, 4, 4);
    expect(s.count).toBe(4);
    expect(s.bbox).toEqual({ minX: 1, minY: 1, maxX: 2, maxY: 2, width: 2, height: 2 });
    expect(s.fill).toBe(1);
  });

  it('empty mask returns zero, not NaN', () => {
    const s = maskStats(new Uint8Array(16), 4, 4);
    expect(s.count).toBe(0);
    expect(s.fill).toBe(0);
    expect(largestInteriorGap(new Uint8Array(16), 4, 4, s.bbox)).toBe(0);
    expect(mirrorAsymmetry(new Uint8Array(16), 4, 4, s.bbox)).toBe(0);
  });

  it('largestInteriorGap finds a ring hole', () => {
    const m = mask(5, 5, (x, y) => x === 0 || x === 4 || y === 0 || y === 4);
    expect(largestInteriorGap(m, 5, 5, maskStats(m, 5, 5).bbox)).toBeCloseTo(9 / 25);
  });

  it('largestInteriorGap ignores edge-connected background', () => {
    const m = mask(5, 5, (x) => x < 3);
    expect(largestInteriorGap(m, 5, 5, maskStats(m, 5, 5).bbox)).toBe(0);
  });

  it('mirrorAsymmetry 0 for symmetric, >0.5 for diagonal', () => {
    const sym = mask(4, 4, (x) => x === 1 || x === 2);
    expect(mirrorAsymmetry(sym, 4, 4, maskStats(sym, 4, 4).bbox)).toBeCloseTo(0);
    const diag = mask(4, 4, (x, y) => x === y);
    expect(mirrorAsymmetry(diag, 4, 4, maskStats(diag, 4, 4).bbox)).toBeGreaterThan(0.5);
  });

  it('bandAreaFractions splits equal triangles by centroid y', () => {
    const pos = new Float32Array([
      0, 0, 0, 1, 0, 0, 0, 1, 0,
      0, 3, 0, 1, 3, 0, 0, 4, 0,
    ]);
    const f = bandAreaFractions(pos, 0, 4, 2);
    expect(f[0]).toBeCloseTo(0.5);
    expect(f[1]).toBeCloseTo(0.5);
  });

  it('darkFraction uses mask and Rec.709 luminance', () => {
    const rgba = new Uint8Array([0, 0, 0, 255, 255, 255, 255, 255, 0, 0, 0, 255, 0, 0, 0, 255]);
    const m = new Uint8Array([1, 1, 0, 0]);
    expect(darkFraction(rgba, m, 2, 2, 25)).toBeCloseTo(0.5);
  });

  it('distanceTransform and exposedBarkOuter use pixels', () => {
    const green = mask(5, 5, (x, y) => x === 2 && y === 2);
    const red = mask(5, 5, (x, y) => x === 0 && y === 0);
    expect(distanceTransform(green, 5, 5)[0]).toBe(4);
    expect(exposedBarkOuter(
      red, green, 5, 5,
      { minX: 0, minY: 0, maxX: 4, maxY: 4, width: 5, height: 5 }, 1,
    )).toBeCloseTo(1);
  });

  it('leafBandStatus enforces all >0, top >=10%, max <=50%', () => {
    expect(leafBandStatus([0.1, 0.2, 0.3, 0.3, 0.1]).ok).toBe(true);
    expect(leafBandStatus([0.1, 0.2, 0.3, 0.35, 0.05]).ok).toBe(false);
    expect(leafBandStatus([0.1, 0.2, 0.3, 0.4, 0]).ok).toBe(false);
    expect(leafBandStatus([0.1, 0.2, 0.2, 0.2, 0.3]).ok).toBe(true);
  });

  it('colorClassMasks separates pure red and green', () => {
    const rgba = new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 0, 0, 0, 255]);
    const { redMask, greenMask } = colorClassMasks(rgba, 2, 2);
    expect(Array.from(redMask)).toEqual([1, 0, 0, 0]);
    expect(Array.from(greenMask)).toEqual([0, 1, 0, 0]);
  });

  it('bboxNormalizedMaskIoU aligns masks by their own bbox and handles empty', () => {
    const w = 8, a = new Uint8Array(w * w), shifted = new Uint8Array(w * w), diag = new Uint8Array(w * w);
    for (const [x, y] of [[1, 1], [2, 1], [1, 2], [2, 2]]) a[y * w + x] = 1;
    for (const [x, y] of [[5, 5], [6, 5], [5, 6], [6, 6]]) shifted[y * w + x] = 1;
    for (let k = 0; k < 4; k++) diag[(1 + k) * w + (1 + k)] = 1;
    const box = (mask: Uint8Array) => maskStats(mask, w, w).bbox;
    expect(bboxNormalizedMaskIoU(a, w, w, box(a), a, box(a))).toBe(1);
    expect(bboxNormalizedMaskIoU(a, w, w, box(a), shifted, box(shifted))).toBe(1);
    expect(bboxNormalizedMaskIoU(a, w, w, box(a), diag, box(diag))).toBeLessThan(0.5);
    expect(bboxNormalizedMaskIoU(new Uint8Array(w * w), w, w, { minX: 0, minY: 0, maxX: -1, maxY: -1, width: 0, height: 0 }, a, box(a))).toBe(0);
  });

  it('branchZoneStats aggregates length, pitch and mean spacing by zone', () => {
    const d = [
      { y: 2, u: 0.1, zone: 'base', branches: 8, meanLength: 4, meanPitchDeg: -15 },
      { y: 4, u: 0.3, zone: 'lowerMid', branches: 9, meanLength: 5, meanPitchDeg: -5 },
      { y: 6, u: 0.6, zone: 'upperMid', branches: 10, meanLength: 3, meanPitchDeg: 8 },
      { y: 8, u: 0.9, zone: 'top', branches: 7, meanLength: 1.5, meanPitchDeg: 20 },
    ];
    const s: any = branchZoneStats(d as any);
    expect(s.countsByZone).toEqual({ base: 8, lowerMid: 9, upperMid: 10, top: 7 });
    expect(s.lengthByZone.top).toBeCloseTo(1.5);
    expect(s.lengthByZone.base).toBeCloseTo(4);
    expect(s.pitchByZone.base).toBeCloseTo(-15);
    expect(s.pitchByZone.top).toBeCloseTo(20);
    expect(s.spacingMean).toBeCloseTo((8 - 2) / 3);
  });
});
