/**
 * 草的模型库（M16）—— 唯一出处。
 *
 * 上一版是一根 4 面锥：8 个三角面、一个色、从任何角度看都是"绿色小锥子"。
 * 现在一丛草 = 5–8 片叶子，每片是一个 3 段的窄条（6 面），
 * **根深、梢浅**（顶点色渐变），每片叶子的朝向、外倾、弯曲都不一样。
 *
 * 归一化约定：一丛草从 y=0 长到 y=1，横向 ±0.35；
 * 实例化时 scale = (s·1.0, s, s·1.0)，s 是米（0.3–0.8）。
 *
 * 顶点属性 `uv.y` = 0（根）…1（梢）—— 风就是按这个权重弯的。
 *
 * 浏览器：window.DioramaGrass.create(THREE).buildTuft(variant)
 * 模型库视图：web/grass.html
 */
(function () {
  const WIND_FIELD_GLSL = [
     'uniform float uTime;',
     'uniform vec2 uWind;',
     'uniform float uGustMix;   // 0 = 老行为（匀速摆），1 = 阵风强弱',
     'float windHash(vec2 p) {',
     '  p = fract(p * vec2(123.34, 456.21));',
     '  p += dot(p, p + 45.32);',
     '  return fract(p.x * p.y);',
     '}',
     'float windNoise(vec2 p) {',
     '  vec2 i = floor(p);',
     '  vec2 f = fract(p);',
     '  f = f * f * (3.0 - 2.0 * f);',
     '  float a = windHash(i);',
     '  float b = windHash(i + vec2(1.0, 0.0));',
     '  float c = windHash(i + vec2(0.0, 1.0));',
     '  float d = windHash(i + vec2(1.0, 1.0));',
     '  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);',
     '}',
     'float windGust(vec2 worldXZ) {',
     '  vec2 q = worldXZ * 0.055 - normalize(uWind) * uTime * 0.30;',
     '  float g = windNoise(q) * 0.7 + windNoise(q * 2.3 + 11.7) * 0.3;',
     '  return g * g;   // 平方一下：弱的更弱、强的更成"一段"，读起来才像阵风',
     '}',
     'float windStrength(vec2 p) {',
     '  return mix(1.0, 0.35 + 0.65 * windGust(p), uGustMix);',
     '}',
     'float windWave(vec2 p) {',
     '  vec2 q = p * 0.20 - normalize(uWind) * uTime * 0.85;',
     '  return (windNoise(q) - 0.5) * 1.7 + (windNoise(q * 2.6 + 5.3) - 0.5) * 0.7;',
     '}',
   ].join('\n');

  function create(THREE) {
    const mat4 = new THREE.Matrix4();
    const quat = new THREE.Quaternion();
    const euler = new THREE.Euler();
    const vec3 = new THREE.Vector3();
    const scl = new THREE.Vector3();

    // 颜色：根部深、梢部浅。写实草地就是这个梯度 —— 光是斜射进来的，越往上越亮。
    const ROOT = new THREE.Color('#2f4420');
    const TIP = new THREE.Color('#a3bd66');
    const DRY = new THREE.Color('#9a9550'); // 苇/枯草

    function rngOf(seed) {
      let s = seed >>> 0;
      return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
      };
    }

    /**
     * 一片叶子：从 (x0,0,z0) 出发，向外倾、向上弯，分 3 段生成 6 个三角面。
     * 不用 PlaneGeometry 再弯 —— 自己拼顶点，才能让宽度从根到梢连续收窄。
     */
    function blade(x0, z0, dir, lean, height, width, bend, colorTip, dryMix) {
      // 2 段就够：草叶的弯是低频的，3 段看不出来，白花一半三角面
      const segs = 2;
      const pos = [];
      const col = [];
      const uv = [];
      const cx = Math.cos(dir);
      const cz = Math.sin(dir);
      // 叶子的"横向"（垂直于生长方向的水平向量）
      const px = -cz;
      const pz = cx;

      const pt = (t) => {
        // 沿高度上升 + 向外倾 + 抛物线弯曲
        const y = height * t;
        const out = lean * height * t * t + bend * Math.sin(t * Math.PI) * 0.5;
        return [x0 + cx * out, y, z0 + cz * out, Math.max(0.012, width * (1 - t * 0.92))];
      };

      const c = new THREE.Color();
      for (let s = 0; s < segs; s++) {
        const t0 = s / segs;
        const t1 = (s + 1) / segs;
        const [ax, ay, az, aw] = pt(t0);
        const [bx, by, bz, bw] = pt(t1);
        const a0 = [ax + px * aw, ay, az + pz * aw];
        const a1 = [ax - px * aw, ay, az - pz * aw];
        const b0 = [bx + px * bw, by, bz + pz * bw];
        const b1 = [bx - px * bw, by, bz - pz * bw];
        pos.push(...a0, ...a1, ...b0, ...a1, ...b1, ...b0);
        for (const t of [t0, t0, t1, t0, t1, t1]) {
          // 根部混到 ROOT，梢部混到 TIP；苇/枯草再叠一点黄
          c.copy(ROOT).lerp(colorTip, Math.min(1, 0.25 + t * 1.1));
          if (dryMix > 0) c.lerp(DRY, dryMix * (0.35 + t * 0.5));
          col.push(c.r, c.g, c.b);
          uv.push(0.5, t);
        }
      }
      return { pos, col, uv };
    }

    /**
     * 一丛草。`variant` 只改叶片数量与姿态 —— 改比例会让同一片草地上
     * 出现"高瘦草"和"矮胖草"，读起来像两种植物。
     */
    function buildTuft(variant = 0) {
      const rnd = rngOf(9187 + variant * 131);
      // 叶片要**多而细**。第一版 5–8 片、每片 3.5–5.5 cm 宽 —— 读起来是小灌木；
      // 真实草叶只有 3–5 mm 宽，所以片数上去、宽度下来。
      const n = 9 + (variant % 3) * 2;
      const parts = [];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + rnd() * 0.9;
        // 外圈叶子更矮更外倾，中间的高而直
        const mid = i === 0;
        // 底盘散开：0.07–0.23 → 0.10–0.36。一丛草的"占地"由外圈叶子的根位置决定，
        // 根挤在 0.2 半径里 → 11 丛/点铺下去地面还是花的。
        const r = mid ? 0 : 0.10 + rnd() * 0.26;
        parts.push(
          blade(
            Math.cos(a) * r,
            Math.sin(a) * r,
            a + (rnd() - 0.5) * 0.5,
            mid ? 0.10 + rnd() * 0.12 : 0.28 + rnd() * 0.42,
            mid ? 0.92 + rnd() * 0.12 : 0.52 + rnd() * 0.34,
            // 叶宽 0.022 → 0.042（按实例高度换算约 2–3 cm）：屏幕像素把可读宽度夹在
            // 这个区间，再细就只剩 1 px 的线，覆盖不住地面。
            0.042 + rnd() * 0.016,
            (rnd() - 0.5) * 0.5,
            TIP,
            0,
          ),
        );
      }
      return merge(parts);
    }

    /** 苇/枯草：更高、更直、偏黄，叶子少但长 */
    function buildReed(variant = 0) {
      const rnd = rngOf(4423 + variant * 97);
      const n = 7 + (variant % 2) * 2;
      const parts = [];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + rnd() * 0.7;
        parts.push(
          blade(
            Math.cos(a) * (0.04 + rnd() * 0.1),
            Math.sin(a) * (0.04 + rnd() * 0.1),
            a + (rnd() - 0.5) * 0.3,
            0.12 + rnd() * 0.16,
            0.9 + rnd() * 0.16,
            0.010 + rnd() * 0.006,
            (rnd() - 0.5) * 0.2,
            DRY,
            0.55 + rnd() * 0.35,
          ),
        );
      }
      return merge(parts);
    }

    function merge(parts) {
      let n = 0;
      for (const p of parts) n += p.pos.length / 3;
      const pos = new Float32Array(n * 3);
      const col = new Float32Array(n * 3);
      const uv = new Float32Array(n * 2);
      let o = 0;
      for (const p of parts) {
        pos.set(p.pos, o * 3);
        col.set(p.col, o * 3);
        uv.set(p.uv, o * 2);
        o += p.pos.length / 3;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      // 法线朝上偏：草叶是双面片，正面法线给"朝天"才不会被侧光打成黑条
      const nor = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        nor[i * 3] = 0;
        nor[i * 3 + 1] = 1;
        nor[i * 3 + 2] = 0;
      }
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      return g;
    }

    // ---- 共享风场（草的摆动 / 树的摆动都采样这一份）----
    //
    // 原来草是两条**固定频率**正弦：周期 3.9 s / 1.7 s，整片草匀速摆，近看会读出节拍。
    // 换成"低频噪声流场 + 相位振荡"：噪声场按风向平流，给出 0..1 的阵风强度，
    // 摆动幅度乘它 —— 于是有"一阵一阵"的强弱，而不是匀速。
    // 场是**世界坐标**的函数，所以相邻的草、树采到的是同一个阵风段（同一阵风扫过全场景）。
    // 频率故意低（0.055/m，约 18 m 一个阵风团）：屏幕上 1 m ≈ 4–26 px，高频只会变成噪点。
    //
    // 所有部件用同一组 uniform（uTime / uWind），不额外加。


    /**
     * 风。挂在 MeshLambertMaterial 的 onBeforeCompile 上，只改 appearance，不碰生成。
     * 弯折权重取 uv.y（根不动、梢最晃），两段频率叠加，避免整片草同步摆动。
     */
    function attachWind(material, uniforms) {
      material.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = uniforms.uTime;
        shader.uniforms.uWind = uniforms.uWind;
        shader.uniforms.uGustMix = uniforms.uGustMix || { value: 1 };
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\n' + WIND_FIELD_GLSL)
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
             {
               float bend = uv.y * uv.y;                 // 根不动，梢最晃
               float ph = instanceMatrix[3][0] * 0.35 + instanceMatrix[3][2] * 0.27;
               // 振幅 = 相位振荡 × 阵风强度（0.35 是底噪，不让草完全僵住）
               float strength = windStrength(instanceMatrix[3].xz);
               float swaySine = sin(uTime * 1.6 + ph) * 0.6 + sin(uTime * 3.7 + ph * 1.7) * 0.25;
               float sway = mix(swaySine, windWave(instanceMatrix[3].xz) * 0.9, uGustMix);
               transformed.xz += uWind * (bend * sway * strength * 0.19);
             }`,
          );
      };
      material.customProgramCacheKey = () => 'grass-wind';
    }

    return { buildTuft, buildReed, attachWind, WIND_FIELD_GLSL, TUFT_VARIANTS: 3 };
  }

  if (typeof window !== 'undefined') window.DioramaGrass = { create, WIND_FIELD_GLSL };
  if (typeof module !== 'undefined' && module.exports) module.exports = { create };
})();
