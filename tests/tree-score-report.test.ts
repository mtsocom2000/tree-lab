import { describe, expect, it } from 'vitest';
import { verdict, worstVerdict, summarise } from '../lib/tree-score-report.js';

describe('tree-score-report', () => {
  it('maps values to pass/fail/warn/report/n/a', () => {
    expect(verdict(0.95, { pass: [0.9, 1.1] })).toBe('pass');
    expect(verdict(0.87, { pass: [0.9, 1.1] })).toBe('fail');
    expect(verdict(0.88, { pass: [0.9, 1.1], warn: [0.85, 0.9] })).toBe('warn');
    expect(verdict(0.5, { report: true })).toBe('report');
    expect(verdict(NaN, { pass: [0, 1] })).toBe('n/a');
  });

  it('worstVerdict orders fail > warn > pass > report > n/a', () => {
    expect(worstVerdict('pass', 'fail')).toBe('fail');
    expect(worstVerdict('warn', 'pass')).toBe('warn');
    expect(worstVerdict('report', 'pass')).toBe('pass');
    expect(worstVerdict('n/a', 'report')).toBe('report');
  });

  it('summarise reports worst and failing seeds even when median passes', () => {
    const s = summarise([
      { seed: 1, value: 0.95 },
      { seed: 7, value: 0.95 },
      { seed: 99, value: 0.87 },
    ], { pass: [0.9, 1.1] });
    expect(s.median).toBeCloseTo(0.95);
    expect(s.worst).toBe('fail');
    expect(s.failedSeeds).toEqual([99]);
  });

  it('summarise keeps report rules report', () => {
    const s = summarise([
      { seed: 1, value: 0.4 },
      { seed: 7, value: 0.5 },
    ], { report: true });
    expect(s.worst).toBe('report');
    expect(s.failedSeeds).toEqual([]);
  });

  it('summarise collects warn seeds', () => {
    const s = summarise([
      { seed: 1, value: 0.95 },
      { seed: 7, value: 0.88 },
    ], { pass: [0.9, 1.1], warn: [0.85, 0.9] });
    expect(s.worst).toBe('warn');
    expect(s.warnSeeds).toEqual([7]);
  });
});
