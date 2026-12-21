import { describe, expect, it } from 'vitest';
import spec from '../reference/specs/picea-asperata.json';
import config from '../spruce.config.json';
import manifest from '../lib/tree-species.manifest.json';

describe('Picea asperata 参考规格与云杉配置', () => {
  it('规格使用 Picea asperata 数据', () => {
    expect((spec as any).scientificName).toBe('Picea asperata');
    expect((spec as any).needleLength).toEqual([1, 2]);
    expect((spec as any).coneLength).toEqual([5, 16]);
    expect((spec as any).branchTiers).toEqual([15, 30]);
    expect((spec as any).branchesPerTier).toEqual([6, 12]);
    expect((spec as any).tierSpacing).toEqual([0.5, 1.5]);
    expect((spec as any).crownRatioRange).toEqual([0.30, 0.50]);
    expect((spec as any).verticalBandRatios).toEqual({
      top: [0.15, 0.20], upperMid: [0.30, 0.30], lowerMid: [0.30, 0.30], base: [0.20, 0.25],
    });
  });

  it('manifest、评分配置与 LOD 门禁指向新规格', () => {
    expect((manifest as any).species.spruce.crownRatioRange).toEqual([0.30, 0.50]);
    expect((config as any).referenceSpec).toBe('reference/specs/picea-asperata.json');
    expect((config as any).variants[0].label).toContain('Picea asperata');
    expect((manifest as any).species.spruce.materialSlots).toEqual(['bark', 'leaf']);
    expect((config as any).thresholds.spruceTierCount.pass).toEqual([15, 30]);
    expect((config as any).thresholds.spruceTopPitch.pass).toEqual([5, 90]);
    expect((config as any).thresholds.darkLeaf.pass).toEqual([0.03, 0.20]);
    expect((config as any).lodChecks.frontIouMin['1']).toBe(0.505);
    expect((config as any).lodChecks.frontIouMin['2']).toBe(0.38);
    expect((config as any).lodFloors.frontIouMin['1']).toBe(0.50);
  });
});
