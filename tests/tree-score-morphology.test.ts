import { beforeAll, describe, expect, it } from 'vitest';
import { morphologyFromIR } from '../lib/tree-score-morphology.js';

let S: any;

beforeAll(async () => {
  const p = '../lib/tree-skeleton.js';
  await import(/* @vite-ignore */ p);
  S = (globalThis as any).DioramaTreeSkeleton;
});

describe('tree-score-morphology', () => {
  it('open seed 7 uses the gate thresholds', () => {
    const ir = S.buildOakSkeleton({ height: 18, variant: 0, seed: 7, form: 'open' });
    const m = morphologyFromIR(ir, 'open');
    expect(m.primaryCount).toBeGreaterThanOrEqual(3);
    expect(m.primaryCount).toBeLessThanOrEqual(4);
    expect(m.leaderCount).toBeGreaterThanOrEqual(3);
    expect(m.leaderCount).toBeLessThanOrEqual(5);
    expect(m.trunkTermination).toBeGreaterThanOrEqual(0.30);
    expect(m.trunkTermination).toBeLessThanOrEqual(0.45);
    expect(m.primaryLayerCounts.low + m.primaryLayerCounts.mid + m.primaryLayerCounts.high).toBe(m.primaryCount);
    expect(m.checks.find((c: any) => c.name === '一级主枝数')?.ok).toBe(true);
    expect(m.checks.find((c: any) => c.name === 'trunk 终止')?.ok).toBe(true);
  });

  it('angle and layers are reported, not gated', () => {
    const ir = S.buildOakSkeleton({ height: 18, variant: 0, seed: 7, form: 'open' });
    const m = morphologyFromIR(ir, 'open');
    expect(m.primaryElevationByLayer.low.count).toBeGreaterThanOrEqual(0);
    expect(Number.isFinite(m.primaryElevationByLayer.low.mean)).toBe(true);
    expect(m.checks.some((c: any) => c.name.includes('仰角'))).toBe(false);
  });

  it('is deterministic for the same TreeIR', () => {
    const a = morphologyFromIR(S.buildOakSkeleton({ height: 18, variant: 0, seed: 7, form: 'open' }), 'open');
    const b = morphologyFromIR(S.buildOakSkeleton({ height: 18, variant: 0, seed: 7, form: 'open' }), 'open');
    expect(a).toEqual(b);
  });
});
