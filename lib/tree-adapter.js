/**
 * **树生成适配器** —— 契约见 `docs/tree-render-contract.md`。
 *
 * 唯一职责：把树生成器的**米制原型**变成渲染端可用的**归一化实例**。
 *
 * 不做（契约明令）：选 LOD、决定位置/朝向/缩放抖动、持有 Texture/Material。
 *
 * 用法（浏览器）：
 *   const manifest = await (await fetch('./lib/tree-species.manifest.json')).json();
 *   DioramaTreeAdapter.registerManifest(manifest);
 *   const inst = DioramaTreeAdapter.buildTreeInstance({ speciesId, variant, seed, lod });
 */
(function (global) {
  'use strict';

  let MANIFEST = null;
  let FACTORY = null;

  /** 调用方先把 manifest 交给适配器 —— 不内置第二份物种表。 */
  function registerManifest(manifest) {
    const problems = validateManifest(manifest);
    if (problems.length) {
      throw new Error('tree-adapter: bad manifest\n  ' + problems.join('\n  '));
    }
    MANIFEST = manifest;
  }

  /**
   * **角色带**是旧资产资格检查的兼容元数据，
   * **物种/变体区间**是它自己的实测比例。资格 = 被角色带**包含**，
   * 不是"压多少倍能塞进去" —— 压扁的树不是生成器做的那棵。
   *
   * 粒度：(物种, 变体)。变体之间的实测跨度可能比带宽还大（垂柳 3 变体跨 0.47，
   * 带宽只有 0.20），只按物种整段判会让多变异物种**永远进不了带**。
   */
  function inBand(v, band) {
    return v >= band[0] - 1e-9 && v <= band[1] + 1e-9;
  }

  function eligible(manifest, speciesId, roleId, variant) {
    const s = manifest && manifest.species && manifest.species[speciesId];
    const r = manifest && manifest.roles && manifest.roles[roleId];
    if (!s || !r || !r.crownBand) return false;

    if (variant !== undefined && variant !== null) {
      const ratios = s.variantRatios;
      if (Array.isArray(ratios)) {
        const r0 = ratios[variant];
        if (!Array.isArray(r0) || r0.length !== 2) return false;
        return inBand(r0[0], r.crownBand) && inBand(r0[1], r.crownBand);
      }
      // 没声明按变体的区间 ⇒ 该物种所有变体同一比例，按物种包络继续判
    }

    // 不指定变体 = 保守判定：整段都要进带。
    if (!s.crownRatioRange || s.crownRatioRange.length !== 2) return false;
    return inBand(Math.min(s.crownRatioRange[0], s.crownRatioRange[1]), r.crownBand) &&
      inBand(Math.max(s.crownRatioRange[0], s.crownRatioRange[1]), r.crownBand);
  }

  function validateManifest(manifest) {
    const out = [];
    if (!manifest || !manifest.species) return ['manifest.species is required'];
    if (!manifest.roles) return ['manifest.roles is required'];

    const measured = [];
    for (const id of Object.keys(manifest.roles)) {
      const r = manifest.roles[id];
      if (!r || !r.crownBand || r.crownBand.length !== 2) {
        out.push('role ' + id + ': crownBand must be [min, max]');
        continue;
      }
      if (r.status !== 'measured' && r.status !== 'provisional') {
        out.push('role ' + id + ': status must be measured|provisional');
        continue;
      }
      if (r.status === 'measured' && !r.source) {
        out.push('role ' + id + ': measured roles need a source');
      }
      if (r.status === 'measured') measured.push(id);
    }

    for (const id of Object.keys(manifest.species)) {
      const s = manifest.species[id];
      if (!s || !s.crownRatioRange || s.crownRatioRange.length !== 2) {
        out.push(id + ': crownRatioRange must be [min, max]');
        continue;
      }
      const lo = Math.min(s.crownRatioRange[0], s.crownRatioRange[1]);
      const hi = Math.max(s.crownRatioRange[0], s.crownRatioRange[1]);
      if (s.variantRatios !== undefined) {
        if (!Array.isArray(s.variantRatios)) {
          out.push(id + ': variantRatios must be an array');
        } else {
          if (typeof s.variants === 'number' && s.variantRatios.length !== s.variants) {
            out.push(id + ': variantRatios.length (' + s.variantRatios.length + ') !== variants (' + s.variants + ')');
          }
          s.variantRatios.forEach((r, i) => {
            if (!Array.isArray(r) || r.length !== 2) {
              out.push(id + ': variantRatios[' + i + '] must be [lo, hi]');
              return;
            }
            const rLo = Math.min(r[0], r[1]);
            const rHi = Math.max(r[0], r[1]);
            if (rLo < lo - 1e-9 || rHi > hi + 1e-9) {
              out.push(
                id + ': variantRatios[' + i + '] (' + JSON.stringify(r) + ') outside crownRatioRange ' +
                JSON.stringify(s.crownRatioRange)
              );
            }
          });
        }
      }
      if (s.status === 'default') {
        const accepts = measured.some((roleId) => eligible(manifest, id, roleId));
        if (!accepts) {
          out.push(
            id + ': status "default" but no measured role accepts crownRatioRange ' +
            JSON.stringify(s.crownRatioRange)
          );
        }
      }
    }
    return out;
  }

  function factory() {
    if (!FACTORY) {
      if (!global.DioramaArchetypes) throw new Error('tree-adapter: DioramaArchetypes not loaded');
      FACTORY = global.DioramaArchetypes.create(global.THREE);
    }
    return FACTORY;
  }

  function speciesEntry(speciesId) {
    if (!MANIFEST) throw new Error('tree-adapter: call registerManifest() first');
    const spec = MANIFEST.species[speciesId];
    if (!spec) throw new Error('tree-adapter: unknown species ' + speciesId);
    return spec;
  }

  /**
   * FNV-1a 32 —— 契约 §6 的派生规则：rng = f(seed, speciesId, variant)。
   * 同一个调用方种子下，不同物种/变体拿到不相关的随机流。
   */
  function hash32(str) {
    const P = global.DioramaTreePrng;
    if (P) return P.hash32(str);
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return h >>> 0;
  }

  /** 原型的几何部件：树皮 / 叶 / 柳帘（只收录非空部件，避免同一槽位混入两套纹理）。 */
  function partsOf(raw) {
    const out = [];
    const hasVerts = (g) => g && g.getAttribute('position') && g.getAttribute('position').count > 0;
    if (hasVerts(raw.bark)) out.push({ geometry: raw.bark, materialSlot: 'bark' });
    if (hasVerts(raw.leaf)) out.push({ geometry: raw.leaf, materialSlot: 'leaf' });
    if (hasVerts(raw.willow)) out.push({ geometry: raw.willow, materialSlot: 'leaf' });
    return out;
  }

  /**
   * 归一化除数取**实际最高点**，不是名义高度：
   * 云杉叶顶只到名义高度的 ~96%，按 H 归一化会让渲染树高凭空少 4%（契约 §3）。
   */
  function measure(parts) {
    let maxY = 0;
    let footprint = 0;
    for (const p of parts) {
      const a = p.geometry.getAttribute('position').array;
      for (let i = 0; i < a.length; i += 3) {
        if (a[i + 1] > maxY) maxY = a[i + 1];
        const r = Math.hypot(a[i], a[i + 2]);
        if (r > footprint) footprint = r;
      }
    }
    return { maxY, footprint };
  }

  /**
   * 冠半径只量**叶片**：板根/气根会把全顶点水平半径撑到 1.3–1.4 倍，
   * 用它反解冠幅会让树被缩放成"板根比树冠还宽"。冠层判据看的是叶冠。
   */
  function crownRadiusOf(parts) {
    let r = 0;
    for (const p of parts) {
      if (p.materialSlot !== 'leaf') continue;
      const a = p.geometry.getAttribute('position').array;
      for (let i = 0; i < a.length; i += 3) {
        const d = Math.hypot(a[i], a[i + 2]);
        if (d > r) r = d;
      }
    }
    return r;
  }

  function buildTreeInstance(opts) {
    const o = opts || {};
    const speciesId = o.speciesId;
    const variant = o.variant === undefined ? 0 : o.variant;
    const seed = o.seed === undefined ? 1 : o.seed;
    const lod = o.lod === undefined ? 0 : o.lod;
    if (!Number.isInteger(lod) || lod < 0 || lod > 2) {
      throw new Error('tree-adapter: lod must be 0, 1, or 2');
    }
    const spec = speciesEntry(speciesId);

    const buildOptions = o.buildOptions && typeof o.buildOptions === 'object' ? o.buildOptions : undefined;
    const raw = factory().build(speciesId, variant, hash32(seed + ':' + speciesId + ':' + variant), lod, buildOptions);
    const triCap = spec.triByLod && spec.triByLod[String(lod)];
    if (typeof triCap !== 'number' || raw.tris > triCap) {
      throw new Error(
        'tree-adapter: ' + speciesId + ' L' + lod + ' uses ' + raw.tris +
        ' tris; manifest cap is ' + (triCap ?? 'missing')
      );
    }
    const parts = partsOf(raw);
    if (!parts.length) throw new Error('tree-adapter: species produced no geometry: ' + speciesId);

    const { maxY, footprint } = measure(parts);
    if (!(maxY > 0)) throw new Error('tree-adapter: degenerate height: ' + speciesId);
    const k = 1 / maxY;
    const crownRadius = crownRadiusOf(parts) * k;

    for (const p of parts) {
      const a = p.geometry.getAttribute('position').array;
      for (let i = 0; i < a.length; i++) a[i] *= k;
      p.geometry.computeBoundingBox();
      p.geometry.computeBoundingSphere();
    }

    return {
      speciesId,
      variant,
      seed,
      lod,
      parts,
      normHeight: maxY,                       // 归一化除数（米）——实例尺寸换算用
      sourceHeight: raw.height,               // 原型名义高度（米）——只做记账
      crownRatio: crownRadius * 2,            // 叶冠直径 / 树高（归一化后树高 = 1）
      crownBaseRatio: spec.crownBaseRatio,
      rootDepthRatio: spec.rootDepthRatio,
      bounds: { radius: footprint * k, height: 1 },
      tri: raw.tris,
      materialSlots: parts.map((p) => p.materialSlot),
    };
  }

  global.DioramaTreeAdapter = { buildTreeInstance, registerManifest, validateManifest, eligible };
})(typeof window !== 'undefined' ? window : globalThis);
