/**
 * 报告判定纯函数：pass/fail/warn/report/n/a 与多 seed 聚合。
 * 聚合判定取 worst，避免“中位数通过”掩盖单个失败 seed。
 */

export const VERDICT_ORDER = { 'n/a': 0, report: 1, pass: 2, warn: 3, fail: 4 };

/**
 * @param {number} value
 * @param {{pass?:number[],warn?:number[],report?:boolean}|undefined} rule
 * @returns {'pass'|'fail'|'warn'|'report'|'n/a'}
 */
export function verdict(value, rule) {
  if (!rule || rule.report || !rule.pass) return 'report';
  if (!Number.isFinite(value)) return 'n/a';
  const [lo, hi] = rule.pass;
  if (value >= lo && value <= hi) return 'pass';
  if (rule.warn) {
    const [wlo, whi] = rule.warn;
    if (value >= wlo && value <= whi) return 'warn';
  }
  return 'fail';
}

/**
 * @param {'pass'|'fail'|'warn'|'report'|'n/a'} a
 * @param {'pass'|'fail'|'warn'|'report'|'n/a'} b
 */
export function worstVerdict(a, b) {
  return (VERDICT_ORDER[a] ?? 0) >= (VERDICT_ORDER[b] ?? 0) ? a : b;
}

/**
 * @param {{seed:number,value:number}[]} pairs
 * @param {{pass?:number[],warn?:number[],report?:boolean}|undefined} rule
 */
export function summarise(pairs, rule) {
  const values = pairs.map((p) => p.value).filter(Number.isFinite).sort((a, b) => a - b);
  const median = values.length
    ? (values.length % 2
      ? values[(values.length - 1) / 2]
      : (values[values.length / 2 - 1] + values[values.length / 2]) / 2)
    : null;
  const verdicts = pairs.map((p) => ({ seed: p.seed, value: p.value, verdict: verdict(p.value, rule) }));
  let worst = 'n/a';
  for (const v of verdicts) worst = worstVerdict(worst, v.verdict);
  return {
    median,
    min: values.length ? values[0] : null,
    max: values.length ? values[values.length - 1] : null,
    worst,
    verdicts,
    failedSeeds: verdicts.filter((v) => v.verdict === 'fail').map((v) => v.seed),
    warnSeeds: verdicts.filter((v) => v.verdict === 'warn').map((v) => v.seed),
  };
}
