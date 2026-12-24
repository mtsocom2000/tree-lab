import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  buildPromptFromSpecies,
  renderTemplate,
  validateSpecies,
} from '../assets/reference/tree-board-template/build-prompt.mjs';
import {
  CONFIG,
  imageDimensions,
} from '../assets/reference/tree-board-template/generate-image.mjs';

const templateUrl = new URL('../assets/reference/tree-board-template/species-template.json', import.meta.url);
const sample = () => JSON.parse(readFileSync(templateUrl, 'utf8'));

describe('四视建模参考板模板（tree-board-template）', () => {
  it('内置物种模板（橡树）可校验并渲染出完整提示词', () => {
    const data = sample();
    expect(validateSpecies(data)).toEqual([]);
    const prompt = buildPromptFromSpecies(data);
    expect(prompt).not.toContain('{{');
    expect(prompt).not.toContain('}}');
    expect(prompt.startsWith('一张横向 16:9 的专业植物学图鉴 × 三维建模参考板信息图')).toBe(true);
    for (const section of [
      '【整体风格与版式】', '【顶部标题栏】', '【上区右侧上方：四视图', '【上区左侧上方：物种信息与主要参数】',
      '【上区左侧下方：推荐尺寸 Presets】', '【上区右侧下方：局部结构特写】', '【中下区左侧：结构层级与比例参考】',
      '【中下区右侧：三维结构拆分】', '【底部区左栏：建模要点】', '【底部区右栏：质量检查清单】', '【底部页脚】',
    ]) {
      expect(prompt, section).toContain(section);
    }
    expect(prompt).toContain('橡树（夏栎） Quercus robur 三维建模参考图');
    expect(prompt).toContain('四视图 · 同一棵成年橡树');
    expect(prompt.match(/^L[1-6] /gm)).toHaveLength(6);
    expect(prompt.match(/^[①②③④⑤⑥⑦⑧] /gm)).toHaveLength(8);
    expect(prompt.match(/^✓ /gm)).toHaveLength(8);
    expect(prompt.match(/^[1-4]\. 标题“/gm)).toHaveLength(4);
    expect(prompt.match(/^(?:小型|中型|大型)[^\n]*｜[^\n]*｜[^\n]*｜[^\n]*｜[^\n]*$/gm)).toHaveLength(3);
    expect(prompt).toContain('“Quercus robur L. · 壳斗科 Fagaceae · 栎属 Quercus”');
  });

  it('固定栏目数量与必填字段校验会拒绝缺项、错级或自带编号', () => {
    const badParams = sample(); badParams.mainParams.pop();
    expect(validateSpecies(badParams).join('\n')).toMatch(/mainParams/);

    const badTip = sample(); badTip.tips[0] = '① 主干太粗';
    expect(validateSpecies(badTip).join('\n')).toMatch(/不要自带圆圈编号/);

    const badCheck = sample(); badCheck.checklist[0] = '✓ 树冠太圆';
    expect(validateSpecies(badCheck).join('\n')).toMatch(/不要自带对勾/);

    const badLevel = sample(); badLevel.levels[2].code = 'L9';
    expect(validateSpecies(badLevel).join('\n')).toMatch(/L3/);

    const longCaption = sample(); longCaption.closeups[0].caption = '很长'.repeat(20);
    expect(validateSpecies(longCaption).join('\n')).toMatch(/caption 过长/);

    const badPreset = sample(); badPreset.presets.rows[1].values.pop();
    expect(validateSpecies(badPreset).join('\n')).toMatch(/presets\.rows\[1\]\.values/);
  });

  it('模板渲染对未知占位符与循环缺字段报错', () => {
    expect(() => renderTemplate('前缀 {{missing}}', {})).toThrow(/missing/);
    expect(() => renderTemplate('{{#each xs}}{{a}}{{/each}}', { xs: [{ b: 1 }] })).toThrow(/缺少字段 a/);
    expect(() => renderTemplate('{{#each xs}}x{{/each}}', { xs: 'no' })).toThrow(/不是数组/);
    expect(() => renderTemplate('{{#each xs}}x{{#each ys}}y{{/each}}{{/each}}', { xs: [], ys: [] })).toThrow(/嵌套/);
  });

  it('生成配置固定为 Google gemini-nano-banana-3 / 16:9 / 2K，并能读取现有成图规格', () => {
    expect(CONFIG.model).toBe('gemini-nano-banana-3');
    expect(CONFIG.request).toMatchObject({ aspectRatio: '16:9', imageSize: '2K' });
    expect(CONFIG.transport).toBe('curl --http1.1');
    const readBytes = (url: URL) => (readFileSync as any)(url) as any;
    const jpg = readBytes(new URL('../assets/reference/trees/quercus-robur/quercus-robur-4view.jpg', import.meta.url));
    expect(imageDimensions(jpg, 'image/jpeg')).toEqual({ width: 2720, height: 1530 });
    const png = readBytes(new URL('../assets/reference/trees/picea-asperata/picea-asperata-4view.png', import.meta.url));
    expect(imageDimensions(png, 'image/png')).toEqual({ width: 2048, height: 1152 });
  });
});
