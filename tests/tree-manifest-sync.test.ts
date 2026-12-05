import { beforeAll, describe, expect, it } from 'vitest';
import JSON_MANIFEST from '../lib/tree-species.manifest.json';

// JSON 是唯一真相源，JS 镜像必须与它逐字段一致 —— 否则页面读到的清单
// 和适配器校验的清单会分叉（同一事实两个来源，正是 INDEX 明令禁止的）。
let MIRROR: any;

beforeAll(async () => {
  const spec = '../lib/tree-species.manifest.js';
  await import(/* @vite-ignore */ spec);
  MIRROR = (globalThis as any).DioramaTreeManifest;
});

const strip = (o: any) => {
  const c = { ...o };
  delete c.note;
  return c;
};

describe('manifest：JSON 与同步镜像一致', () => {
  it('roles 与 species 集合一致', () => {
    expect(MIRROR).toBeTruthy();
    expect(MIRROR.roles).toEqual((JSON_MANIFEST as any).roles);
    expect(Object.keys(MIRROR.species).sort()).toEqual(Object.keys((JSON_MANIFEST as any).species).sort());
  });

  it('每个物种逐字段相等（note 只在 JSON 里）', () => {
    for (const id of Object.keys((JSON_MANIFEST as any).species)) {
      expect(strip(MIRROR.species[id]), id).toEqual(strip((JSON_MANIFEST as any).species[id]));
    }
  });

  it('镜像里没有遗留的已删除字段', () => {
    const src = JSON.stringify(MIRROR);
    expect(src).not.toContain('maxCrownSquash');
    expect(src).not.toContain('crown_broadleaf');
  });
});
