#!/usr/bin/env node
/**
 * 四视建模参考板提示词构建器（不调用任何 API）。
 *
 * 用法:
 *   node build-prompt.mjs <species.json> [--out <prompt.txt>] [--stdout]
 *
 * 读取物种 JSON，校验固定栏目/数量/字段完整性，再填充 prompt-template.txt。
 * 默认输出到物种 JSON 同目录下的 <slug>-prompt.txt。
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const TEMPLATE_PATH = resolve(HERE, 'prompt-template.txt');
export const CIRCLED = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩'];

const STRING_FIELDS = [
  'titleZh', 'chineseName', 'shortName', 'latinName', 'titleLatin',
  'familyZh', 'familyLatin', 'genusZh', 'genusLatin', 'plantType',
  'overview', 'forbidden', 'negativeRules',
  'specimen', 'frontFeatures', 'sideFeatures', 'rearFeatures', 'topFeatures', 'canopyRule',
  'mainFootnote',
];

const isText = (v) => typeof v === 'string' && v.trim().length > 0;

/** 返回错误数组；空数组代表通过。 */
export function validateSpecies(data) {
  const errors = [];
  if (!data || typeof data !== 'object' || Array.isArray(data)) return ['根节点必须是 JSON 对象'];

  if (!isText(data.slug) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(data.slug)) {
    errors.push('slug 必填，且只能是小写字母/数字/连字符（如 quercus-robur）');
  }
  for (const key of STRING_FIELDS) {
    if (!isText(data[key])) errors.push(`${key} 必填且不能为空`);
  }

  if (!Array.isArray(data.mainParams) || data.mainParams.length !== 7) {
    errors.push('mainParams 必须是 7 条 {label,value}（版面固定 7 行主要参数）');
  } else {
    const seen = new Set();
    data.mainParams.forEach((row, i) => {
      if (!isText(row?.label) || !isText(row?.value)) errors.push(`mainParams[${i}] 需要非空 label/value`);
      if (isText(row?.label)) {
        if (seen.has(row.label)) errors.push(`mainParams 标签重复: ${row.label}`);
        seen.add(row.label);
      }
    });
  }

  const p = data.presets;
  if (!p || typeof p !== 'object') {
    errors.push('presets 必填');
  } else {
    if (!Array.isArray(p.columns) || p.columns.length !== 6 || !p.columns.every(isText)) {
      errors.push('presets.columns 必须是 6 个非空列名');
    }
    if (!Array.isArray(p.rows) || p.rows.length !== 3) {
      errors.push('presets.rows 必须是 3 行（小型/中型/大型）');
    } else {
      const seen = new Set();
      p.rows.forEach((row, i) => {
        if (!isText(row?.label)) errors.push(`presets.rows[${i}].label 不能为空`);
        if (isText(row?.label)) {
          if (seen.has(row.label)) errors.push(`presets.rows 标签重复: ${row.label}`);
          seen.add(row.label);
        }
        if (!Array.isArray(row?.values) || row.values.length !== 5 || !row.values.every(isText)) {
          errors.push(`presets.rows[${i}].values 必须是 5 个非空值（对应除“类型”外的 5 列）`);
        }
      });
    }
    if (!isText(p.footnote)) errors.push('presets.footnote 不能为空');
  }

  if (!Array.isArray(data.closeups) || data.closeups.length !== 4) {
    errors.push('closeups 必须是 4 组 {title,caption,visual}');
  } else {
    const seen = new Set();
    data.closeups.forEach((c, i) => {
      for (const key of ['title', 'caption', 'visual']) {
        if (!isText(c?.[key])) errors.push(`closeups[${i}].${key} 不能为空`);
      }
      if (isText(c?.title)) {
        if (seen.has(c.title)) errors.push(`closeups 标题重复: ${c.title}`);
        seen.add(c.title);
      }
      if (isText(c?.caption) && c.caption.length > 32) {
        errors.push(`closeups[${i}].caption 过长（${c.caption.length} 字符，上限 32；建议 ≤ 20 以免小卡片换行）`);
      }
    });
  }

  const h = data.hierarchy;
  if (!h || typeof h !== 'object') {
    errors.push('hierarchy 必填');
  } else {
    for (const key of ['example', 'diagram', 'footnote']) {
      if (!isText(h[key])) errors.push(`hierarchy.${key} 不能为空`);
    }
    if (!Array.isArray(h.zones) || h.zones.length !== 4) {
      errors.push('hierarchy.zones 必须是 4 段（自顶向下）');
    } else {
      h.zones.forEach((z, i) => {
        if (!isText(z?.name) || !isText(z?.range)) errors.push(`hierarchy.zones[${i}] 需要非空 name/range`);
      });
    }
    if (!Array.isArray(h.callouts) || h.callouts.length !== 3) {
      errors.push('hierarchy.callouts 必须是 3 条（上/中/下部枝）');
    } else {
      h.callouts.forEach((c, i) => {
        if (!isText(c?.label) || !isText(c?.desc)) errors.push(`hierarchy.callouts[${i}] 需要非空 label/desc`);
      });
    }
  }

  if (!Array.isArray(data.levels) || data.levels.length !== 6) {
    errors.push('levels 必须是 6 级（L1–L6）');
  } else {
    data.levels.forEach((lv, i) => {
      const wantCode = `L${i + 1}`;
      if (lv?.code !== wantCode) errors.push(`levels[${i}].code 必须是 ${wantCode}`);
      for (const key of ['nameZh', 'nameEn', 'tag', 'visual']) {
        if (!isText(lv?.[key])) errors.push(`levels[${i}].${key} 不能为空`);
      }
    });
  }

  if (!Array.isArray(data.tips) || data.tips.length !== 8 || !data.tips.every(isText)) {
    errors.push('tips 必须是 8 条非空文本（不要自带 ①–⑧ 编号，模板会添加）');
  } else {
    data.tips.forEach((t, i) => {
      if (/^[①②③④⑤⑥⑦⑧⑨⑩]/.test(t)) errors.push(`tips[${i}] 不要自带圆圈编号: ${t}`);
    });
  }

  if (!Array.isArray(data.checklist) || data.checklist.length !== 8 || !data.checklist.every(isText)) {
    errors.push('checklist 必须是 8 条非空文本（不要自带 ✓，模板会添加）');
  } else {
    data.checklist.forEach((t, i) => {
      if (/^[✓✔]/.test(t)) errors.push(`checklist[${i}] 不要自带对勾: ${t}`);
    });
  }

  if (data.sources !== undefined) {
    if (!Array.isArray(data.sources) || !data.sources.every(isText)) {
      errors.push('sources 如提供，必须是非空字符串数组（仅记录，不进入提示词）');
    }
  }
  return errors;
}

export function assertValidSpecies(data) {
  const errors = validateSpecies(data);
  if (errors.length) throw new Error(`物种数据校验失败（${errors.length} 项）：\n- ${errors.join('\n- ')}`);
}

function flattenSpecies(data) {
  const out = {};
  for (const key of STRING_FIELDS) out[key] = data[key];
  out.presetFootnote = data.presets.footnote;
  out.presetHeader = data.presets.columns.join('｜');
  out.mainParams = data.mainParams.map(({ label, value }) => ({ label, value }));
  out.presetRows = data.presets.rows.map((r) => ({
    type: r.label, v1: r.values[0], v2: r.values[1], v3: r.values[2], v4: r.values[3], v5: r.values[4],
  }));
  out.closeups = data.closeups.map(({ title, caption, visual }) => ({ title, caption, visual }));
  out.hierarchyExample = data.hierarchy.example;
  out.hierarchyDiagram = data.hierarchy.diagram;
  out.hierarchyFootnote = data.hierarchy.footnote;
  out.zones = data.hierarchy.zones.map(({ name, range }) => ({ name, range }));
  out.callouts = data.hierarchy.callouts.map(({ label, desc }) => ({ label, desc }));
  out.levels = data.levels.map(({ code, nameZh, nameEn, tag, visual }) => ({ code, nameZh, nameEn, tag, visual }));
  out.tips = data.tips.map((text) => ({ text }));
  out.checklist = data.checklist.map((text) => ({ text }));
  return out;
}

function expandEach(template, data) {
  return template.replace(/\{\{#each\s+([A-Za-z0-9_]+)\}\}([\s\S]*?)\{\{\/each\}\}/g, (_, key, body) => {
    const list = data[key];
    if (!Array.isArray(list)) throw new Error(`模板循环 ${key} 不是数组`);
    return list.map((raw, i) => {
      const item = typeof raw === 'string' ? { text: raw } : raw;
      let chunk = body
        .replace(/\{\{@number\}\}/g, String(i + 1))
        .replace(/\{\{@circle\}\}/g, CIRCLED[i] || String(i + 1));
      chunk = chunk.replace(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g, (m, field) => {
        if (!(field in item)) throw new Error(`模板循环 ${key} 第 ${i + 1} 项缺少字段 ${field}`);
        const v = item[field];
        if (v === null || v === undefined || typeof v === 'object') throw new Error(`循环 ${key}[${i}].${field} 必须是标量`);
        return String(v);
      });
      return chunk;
    }).join('');
  });
}

/** 极简模板渲染：只支持标量 {{key}} 与单层 {{#each key}}...{{/each}}（含 {{@number}} / {{@circle}}）。 */
export function renderTemplate(template, data) {
  let depth = 0;
  for (const m of template.matchAll(/\{\{#each\s+[A-Za-z0-9_]+\}\}|\{\{\/each\}\}/g)) {
    if (m[0].startsWith('{{#')) {
      depth++;
      if (depth > 1) throw new Error('模板不支持嵌套 each');
    } else {
      depth--;
      if (depth < 0) throw new Error('模板 {{/each}} 多于 {{#each}}');
    }
  }
  if (depth !== 0) throw new Error('模板 {{#each}} 未闭合');
  let out = expandEach(template, data);
  out = out.replace(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g, (_, key) => {
    if (!(key in data)) throw new Error(`模板占位符缺少数据: ${key}`);
    const v = data[key];
    if (v === null || v === undefined || typeof v === 'object') throw new Error(`占位符 ${key} 必须是标量`);
    return String(v);
  });
  if (out.includes('{{') || out.includes('}}')) throw new Error('渲染后仍有未解析的模板标记');
  out = out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (!out) throw new Error('渲染结果为空');
  return `${out}\n`;
}

export function buildPromptFromSpecies(data, template = readFileSync(TEMPLATE_PATH, 'utf8')) {
  assertValidSpecies(data);
  return renderTemplate(template, flattenSpecies(data));
}

function main() {
  const argv = process.argv.slice(2);
  const flags = new Set(argv.filter((a) => a.startsWith('--')));
  const positional = argv.filter((a) => !a.startsWith('--'));
  const outIdx = argv.indexOf('--out');
  if (!positional[0] || flags.has('--help') || flags.has('-h')) {
    console.error('用法: node build-prompt.mjs <species.json> [--out <prompt.txt>] [--stdout]');
    process.exit(positional[0] ? 0 : 1);
  }
  const input = resolve(positional[0]);
  let data;
  try {
    data = JSON.parse(readFileSync(input, 'utf8'));
  } catch (err) {
    console.error(`无法读取/解析 ${input}: ${err.message}`);
    process.exit(1);
  }
  let prompt;
  try {
    prompt = buildPromptFromSpecies(data);
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
  if (flags.has('--stdout')) {
    process.stdout.write(prompt);
    return;
  }
  const out = outIdx >= 0 && argv[outIdx + 1]
    ? resolve(argv[outIdx + 1])
    : resolve(dirname(input), `${data.slug}-prompt.txt`);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, prompt, 'utf8');
  console.log(JSON.stringify({
    ok: true,
    slug: data.slug,
    promptFile: out,
    chars: prompt.length,
    apiCalled: false,
    sections: {
      mainParams: data.mainParams.length,
      presetRows: data.presets.rows.length,
      closeups: data.closeups.length,
      hierarchyZones: data.hierarchy.zones.length,
      structureLevels: data.levels.length,
      modelingTips: data.tips.length,
      checklist: data.checklist.length,
    },
  }, null, 2));
}

const invokedPath = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : '';
if (invokedPath === import.meta.url) main();
