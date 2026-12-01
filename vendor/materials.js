/**
 * **材质层：把"顶点色 + 一档明暗贴图"升级成有纹理起伏的 PBR。**
 *
 * 为什么非换不可：参考图的"质感"来自每 0.1 m 的纹理起伏（土粒、草根、石的磨损），
 * 而顶点色只能表达**每格（1 m）一个颜色** —— 在 40 m 机位（1 m ≈ 26 px）上，
 * 1 m 的颜色格子一眼就能看出是"平的"，再怎么调色也补不上 0.1 m 那一档。
 *
 * 三条纪律：
 *
 * 1. **不引入外部资产**：所有贴图在浏览器里用 canvas 程序化生成（可平铺）。
 *    项目定位是"随机生成"，一旦依赖美术资源，任何 seed 都可能缺图。
 * 2. **颜色仍然只由顶点色决定**（材质分类的铁律）：albedo 贴图只存**明暗**（中灰 ±），
 *    乘在顶点色上；它不携带色相。
 * 3. **法线贴图由同一张高度图推出**：明暗和凹凸必须同源，否则光一斜就"贴图在漂"。
 *
 * 用法：window.DioramaMaterials.createGroundMaterial(THREE, { clippingPlanes })
 */

(function () {
  /** 可平铺噪声：每个斑块画 9 次（3×3 偏移），保证上下左右接缝一致。 */
  function tileable(size, draw) {
    const cv = document.createElement('canvas');
    cv.width = size;
    cv.height = size;
    const ctx = cv.getContext('2d');
    // 底色取 200（≈0.78）：贴图是"乘在顶点色上的明暗"，中灰 128 会把整片地压暗一半
    ctx.fillStyle = '#c8c8c8';
    ctx.fillRect(0, 0, size, size);
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        ctx.save();
        ctx.translate(ox * size, oy * size);
        draw(ctx, size);
        ctx.restore();
      }
    }
    return cv;
  }

  function rngFactory(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  /** 可平铺的 value noise（哈希网格 + smoothstep 插值）。返回 0..1 的 Float32Array。 */
  function valueNoise(size, freq, seed) {
    const g = new Float32Array(freq * freq);
    const rnd = rngFactory(seed);
    for (let i = 0; i < g.length; i++) g[i] = rnd();
    const out = new Float32Array(size * size);
    const sm = (t) => t * t * (3 - 2 * t);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * freq;
        const fy = (y / size) * freq;
        const x0 = Math.floor(fx), y0 = Math.floor(fy);
        const tx = sm(fx - x0), ty = sm(fy - y0);
        const x1 = (x0 + 1) % freq, y1 = (y0 + 1) % freq;
        const a = g[(y0 % freq) * freq + (x0 % freq)];
        const b = g[(y0 % freq) * freq + x1];
        const c = g[y1 * freq + (x0 % freq)];
        const d = g[y1 * freq + x1];
        out[y * size + x] = (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
      }
    }
    return out;
  }

  /**
   * 地面高度图（灰度）。
   *
   * 第一版用"径向渐变斑块"，实测 σ 只有 7/255（2.7%），乘上去等于没贴 ——
   * 渐变斑块在 mip 里被平均成平灰。换成**多频 value noise + 石粒点**：
   * 中频（每 8 m 铺 6–16 个格）是屏幕上真正能看见的那一档，高频只负责不"糊"。
   */
  function makeHeightCanvas(size, seed, amp = 1) {
    const n1 = valueNoise(size, 6, seed);
    const n2 = valueNoise(size, 16, seed + 91);
    const n3 = valueNoise(size, 48, seed + 187);
    const cv = document.createElement('canvas');
    cv.width = size;
    cv.height = size;
    const ctx = cv.getContext('2d');
    const img = ctx.createImageData(size, size);
    const rnd = rngFactory(seed + 555);
    for (let i = 0; i < size * size; i++) {
      let h = (n1[i] * 0.55 + n2[i] * 0.3 + n3[i] * 0.15 - 0.5) * 2;   // -1..1
      h = Math.sign(h) * Math.pow(Math.abs(h), 0.85);                  // 稍提对比
      const v = Math.max(0, Math.min(255, 200 + h * 65 * amp));
      img.data[i * 4] = v;
      img.data[i * 4 + 1] = v;
      img.data[i * 4 + 2] = v;
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    // 石粒：硬边小点。它是最容易在缩小时消失的一档，但近距离（40 m 机位）撑住"砂"的质感
    // 石粒点在宽景上会被读成"电视噪点"（σ 够但频率太均匀）：数量减到 1/3、透光降下来，
    // 让中频的土块团负责"质感"，石粒只负责近景的"砂"。
    const specks = Math.round(450 * amp);
    for (let i = 0; i < specks; i++) {
      const x = rnd() * size, y = rnd() * size;
      const r = 0.8 + rnd() * 1.8;
      const dark = rnd() > 0.45;
      ctx.fillStyle = dark ? 'rgba(96,92,86,0.34)' : 'rgba(246,242,234,0.30)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    return cv;
  }

  /**
   * **细节贴图**（0.5 m 那一层专用）。为什么单独做一张：
   * 原来 0.5 m 层复用 4 m 那张高度图，同一张图在 8 倍频率上平铺，
   * 相邻 tile 的斜向结构互相干涉 → 画面读成"人字纹/斜纹布"（§122）。
   * 细节层要的是各向同性、可平铺、无方向性的噪声。
   */
  function makeDetailCanvas(size, seed) {
    const n1 = valueNoise(size, 18, seed);
    const n2 = valueNoise(size, 47, seed + 13);
    const cv = document.createElement('canvas');
    cv.width = size; cv.height = size;
    const ctx = cv.getContext('2d');
    const img = ctx.createImageData(size, size);
    for (let i = 0; i < size * size; i++) {
      const h = n1[i] * 0.62 + n2[i] * 0.38;
      const v = Math.max(0, Math.min(255, Math.round(150 + (h - 0.5) * 190)));
      img.data[i * 4] = v; img.data[i * 4 + 1] = v; img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return cv;
  }

  /**
   * **地被"内容"贴图**（P2-13）。
   * 为什么之前的地面像硬纸板：4 m / 0.5 m / 8 cm 三层全是**噪声**——噪声只有"脏"和"砂"，
   * 没有**东西**。真实林下地面在 1–2 m 尺度上全是可数的物件：落叶、枯枝、小石子、苔藓块。
   * 64.6 px/m 的地面特写页上一片叶子该有 25–60 px，噪声填不出这个尺度。
   *
   * 做法：canvas 上程序化画物件（叶/枝/石/苔），可平铺（越界的物件在对边补画），
   * 平均亮度压到 ~0.52 再在 shader 里按 `f / 0.52` 归一化成**乘性**层，
   * 这样它只改"质感"不改"基色"—— 顶点色（地块名）仍然决定色相。
   *
   * kind: 'litter' 阔叶落叶层 / 'conifer' 针叶枯针 / 'bare' 裸土碎石 / 'gravel' 砾石坡 / 'grass' 草皮
   */
  function makeFloorCanvas(size, seed, kind = 'litter') {
    const rnd = rngFactory(seed + 977);
    const cv = document.createElement('canvas');
    cv.width = size; cv.height = size;
    const ctx = cv.getContext('2d');
    // 底色：中灰（后面 shader 按 1/0.52 归一化）
    // 腐殖土比通用落叶层更暗（湿、压实），基色低一档；均值后面还会归一化，改的是对比不是亮度
    ctx.fillStyle = kind === 'humus' ? 'rgb(114,107,97)' : 'rgb(133,130,124)';
    ctx.fillRect(0, 0, size, size);

    // 腐殖土的大块明暗（6 / 18 两个八度）
    const n1 = valueNoise(size, 6, seed + 5);
    const n2 = valueNoise(size, 22, seed + 61);
    {
      const img = ctx.getImageData(0, 0, size, size);
      const d = img.data;
      for (let i = 0; i < size * size; i++) {
        const h = (n1[i] * 0.6 + n2[i] * 0.4 - 0.5) * 2;   // -1..1
        const k = 1 + h * (kind === 'gravel' || kind === 'bare' ? 0.09 : 0.17);
        d[i * 4] = Math.max(0, Math.min(255, d[i * 4] * k));
        d[i * 4 + 1] = Math.max(0, Math.min(255, d[i * 4 + 1] * k));
        d[i * 4 + 2] = Math.max(0, Math.min(255, d[i * 4 + 2] * k));
      }
      ctx.putImageData(img, 0, 0);
    }

    // 平铺绘制：物件越界时在对边补画（否则贴图接缝一眼可见）
    const MARGIN = 64;
    const wrapDraw = (x, y, fn) => {
      const xs = [0];
      const ys = [0];
      if (x < MARGIN) xs.push(size);
      if (x > size - MARGIN) xs.push(-size);
      if (y < MARGIN) ys.push(size);
      if (y > size - MARGIN) ys.push(-size);
      for (const dx of xs) for (const dy of ys) fn(x + dx, y + dy);
    };

    // ---- 落叶 ----
    const LEAF = { humus: 18000, litter: 16000, conifer: 9000, bare: 1500, gravel: 500, grass: 6000 }[kind] ?? 9000;
    const clumpN = valueNoise(size, 5, seed + 313);   // 低频"落叶堆"场
    // 物件尺度按 kind 分家：砾石/草皮的颗粒本来就比阔叶小一半以上，
    // 之前五种 kind 共用一套尺寸 —— 这是"砾石读成白斑"的一半原因。
    const SCALE = { humus: 1.35, litter: 1.5, conifer: 0.95, bare: 1.2, gravel: 1.15, grass: 0.85 }[kind] ?? 1.2;
    const S = (v) => v * SCALE;
    for (let i = 0; i < LEAF; i++) {
      let cx = rnd() * size, cy = rnd() * size;
      // 成堆：把点往"场值高"的地方偏一半（另一半保持铺底），否则读成均匀噪声
      const qx = Math.floor(cy) * size + Math.floor(cx);
      if (rnd() < 0.55 && clumpN[qx] < 0.62) {
        const ang = rnd() * Math.PI * 2;
        const step = (0.62 - clumpN[qx]) * size * 0.35;
        cx = (cx + Math.cos(ang) * step + size) % size;
        cy = (cy + Math.sin(ang) * step + size) % size;
      }
      // 腐殖土里阔叶为主、混约 1/3 针叶（针叶林下反过来，这里只做「混」这一档）
      const needleish = kind === 'conifer' || (kind === 'humus' && rnd() < 0.34);
      const len = S((needleish ? 4 : 8) + rnd() * (needleish ? 6 : 12));
      // 叶宽：之前 0.32–0.66 太细，读成"稻草/针叶"；阔叶该是 0.5–0.95
      const wid = len * (0.5 + rnd() * 0.45);
      const ang = rnd() * Math.PI * 2;
      // 色相摆动：内容层是**逐通道**乘子（shader 里 _ctri *= clamp(1+(_fl-1)*k)），
      // 所以叶子本身有色差，落在地上就读得出来；只有明暗差的话，乘上褐色基色就只剩"糊泥"。
      // 腐殖土要的是「暖色落叶」⇒ 摆动幅度从 ±17 拉到 ±38。
      const warm = (rnd() - 0.5) * (kind === 'humus' ? 56 : 34);
      // 裸土 / 砾石上的落叶是残留，对比压低，否则整块读成木屑
      const dull = kind === 'bare' || kind === 'gravel';
      // 腐殖土：亮面（新落下的叶）少一些、暗面（腐熟的叶）多一些
      const lum = dull
        ? 120 + rnd() * 70
        : kind === 'humus'
          // 亮面 28% → 16%：实测 28% 时 64.6 px/m 上读成"橙色纸屑"，不是落叶
          ? (rnd() < 0.16 ? 150 + rnd() * 52 : 58 + rnd() * 62)
          : (rnd() < 0.35 ? 176 + rnd() * 46 : 74 + rnd() * 74);
      const col = `rgb(${Math.round(lum + warm)},${Math.round(lum + warm * 0.15)},${Math.round(lum - warm * 0.55)})`;
      const alpha = 0.55 + rnd() * 0.4;
      wrapDraw(cx, cy, (x, y) => {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(ang);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = col;
        ctx.beginPath();
        if (needleish) {
          // 针叶：细长条
          ctx.ellipse(0, 0, len * 0.5, wid * 0.22, 0, 0, Math.PI * 2);
        } else {
          // 阔叶：两头尖的叶形
          ctx.moveTo(-len * 0.5, 0);
          ctx.quadraticCurveTo(0, -wid * 0.5, len * 0.5, 0);
          ctx.quadraticCurveTo(0, wid * 0.5, -len * 0.5, 0);
        }
        ctx.fill();
        ctx.globalAlpha = alpha * 0.16;
        ctx.strokeStyle = 'rgba(46,40,32,0.9)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      });
    }
    ctx.globalAlpha = 1;

    // ---- 枯枝 ----
    const TWIG = kind === 'gravel' ? 60 : 120;
    for (let i = 0; i < TWIG; i++) {
      const x0 = rnd() * size, y0 = rnd() * size;
      const len = S(18 + rnd() * 62);
      const a0 = rnd() * Math.PI * 2;
      wrapDraw(x0, y0, (x, y) => {
        ctx.save();
        ctx.globalAlpha = 0.36 + rnd() * 0.3;
        ctx.strokeStyle = 'rgb(74,64,50)';
        ctx.lineWidth = 1.1 + rnd() * 1.6;
        ctx.beginPath();
        ctx.moveTo(x, y);
        const mx = x + Math.cos(a0) * len * 0.5 + (rnd() - 0.5) * 18;
        const my = y + Math.sin(a0) * len * 0.5 + (rnd() - 0.5) * 18;
        ctx.quadraticCurveTo(mx, my, x + Math.cos(a0) * len, y + Math.sin(a0) * len);
        ctx.stroke();
        ctx.restore();
      });
    }
    ctx.globalAlpha = 1;

    // ---- 小石子 ----
    const STONE = { humus: 900, litter: 1500, conifer: 900, bare: 2400, gravel: 5000, grass: 800 }[kind] ?? 1500;
    for (let i = 0; i < STONE; i++) {
      const x = rnd() * size, y = rnd() * size;
      const r = S((kind === 'gravel' ? 2.4 : 0.8) + rnd() * (kind === 'gravel' ? 4.2 : 1.4));
      const lum = kind === 'gravel' ? 150 + rnd() * 80 : 78 + rnd() * 140;
      wrapDraw(x, y, (px, py) => {
        ctx.globalAlpha = 0.75 + rnd() * 0.25;
        // 亮顶 → 暗缘：有了这对明暗，石子才读成"立着的石头"而不是白色斑点
        const rot = rnd() * 3;
        const ry = r * (0.7 + rnd() * 0.4);
        ctx.fillStyle = `rgb(${Math.round(lum)},${Math.round(lum * 0.98)},${Math.round(lum * 0.93)})`;
        ctx.beginPath();
        ctx.ellipse(px + r * 0.25, py - r * 0.25, r, ry, rot, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 0.30 + rnd() * 0.2;
        ctx.strokeStyle = 'rgb(58,52,44)';
        ctx.lineWidth = Math.max(0.8, r * 0.18);
        ctx.beginPath();
        ctx.ellipse(px + r * 0.25, py - r * 0.25, r, ry, rot, 0, Math.PI * 2);
        ctx.stroke();
        // 石子自己的小接触影（AO 之外的"贴地感"）
        ctx.globalAlpha = kind === 'gravel' ? 0.05 : 0.24;
        ctx.fillStyle = 'rgb(40,36,30)';
        ctx.beginPath();
        ctx.ellipse(px + r * 0.45, py + r * 0.35, r * 0.9, r * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
      });
    }
    ctx.globalAlpha = 1;

    // ---- 苔藓/草点：只在地垄缝隙里，别铺满 ----
    if (kind === 'grass' || kind === 'litter' || kind === 'humus') {
      const MOSS = kind === 'grass' ? 260 : kind === 'humus' ? 60 : 90;
      for (let i = 0; i < MOSS; i++) {
        const x = rnd() * size, y = rnd() * size;
        const r = S(6 + rnd() * 34);
        wrapDraw(x, y, (px, py) => {
          ctx.globalAlpha = 0.10 + rnd() * 0.22;
          ctx.fillStyle = `rgb(${Math.round(96 + rnd() * 40)},${Math.round(120 + rnd() * 46)},${Math.round(58 + rnd() * 30)})`;
          ctx.beginPath();
          ctx.ellipse(px, py, r, r * (0.6 + rnd() * 0.7), rnd() * 3, 0, Math.PI * 2);
          ctx.fill();
        });
      }
      ctx.globalAlpha = 1;
    }
    // **按实际均值归一化**：不同 kind 的物件数量差很多（砾石 700 颗 vs 落叶 520 片），
    // 不归一会让"碎石坡"整块发白、"林下"整块发黑 —— 而 shader 里是按固定 0.52 除的。
    {
      const img = ctx.getImageData(0, 0, size, size);
      const d = img.data;

      // **厚度暗底**（P2-13b）：真落叶堆是"暗底 + 亮面"，只有亮面就永远像贴花。
      // clumpN 就是"落叶堆密度场"：稀疏处 = 露出湿土 = 更暗。
      // 注意**不要用 alpha 通道**：canvas 上传给 GPU 是预乘的，alpha<1 会把 RGB 一起压暗，
      // 乘子读数会跟着骗人。直接烘进 RGB，再走下面的均值归一化。
      for (let i = 0; i < size * size; i++) {
        const kk = 0.74 + 0.32 * Math.min(1, clumpN[i] * 1.15);   // 0.74 .. 1.06
        d[i * 4] *= kk; d[i * 4 + 1] *= kk; d[i * 4 + 2] *= kk;
      }

      let sum = 0;
      for (let i = 0; i < size * size; i++) {
        sum += 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
      }
      const mean = sum / (size * size) / 255;
      const k = mean > 0.001 ? 0.52 / mean : 1;
      for (let i = 0; i < size * size; i++) {
        d[i * 4] = Math.max(0, Math.min(255, d[i * 4] * k));
        d[i * 4 + 1] = Math.max(0, Math.min(255, d[i * 4 + 1] * k));
        d[i * 4 + 2] = Math.max(0, Math.min(255, d[i * 4 + 2] * k));
      }
      ctx.putImageData(img, 0, 0);

      // **亮度补偿**：shader 里乘子 = clamp(1 + (v/0.52 - 1)*2, .45, 1.7)。
      // 放大 + 夹取会让乘子均值偏离 1（远的暗尾被截、亮的被截不同），实测整页被压暗 11.6%。
      // 这里按同样是公式算一遍均值，shader 除掉它 ⇒ 只加质感、不改亮度（"量不出差就别留"的反面用法）。
      let msum = 0;
      for (let i = 0; i < size * size; i++) {
        const v = (0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]) / 255;
        msum += Math.min(1.7, Math.max(0.45, 1 + (v / 0.52 - 1) * 2));
      }
      cv.__multMean = msum / (size * size);

    }
    return cv;
  }

  /** 从高度图算法线贴图（Sobel，可平铺采样）。strength 直接进 RGB。 */
  function makeNormalCanvas(heightCv, strength) {
    const size = heightCv.width;
    const src = heightCv.getContext('2d').getImageData(0, 0, size, size).data;
    const cv = document.createElement('canvas');
    cv.width = size;
    cv.height = size;
    const ctx = cv.getContext('2d');
    const out = ctx.createImageData(size, size);
    const at = (x, y) => {
      const xx = (x + size) % size;
      const yy = (y + size) % size;
      return src[(yy * size + xx) * 4] / 255;
    };
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
        const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
        // 归一化到 (-1,1) 再编码到 0..255
        const len = Math.hypot(dx, dy, 1);
        const o = (y * size + x) * 4;
        out.data[o] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
        out.data[o + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
        out.data[o + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255);
        out.data[o + 3] = 255;
      }
    }
    ctx.putImageData(out, 0, 0);
    return cv;
  }

  /** 粗糙度：干土偏粗糙（0.9），有草根/碎石的地方略低（反光一点）。 */
  function makeRoughCanvas(heightCv) {
    const size = heightCv.width;
    const src = heightCv.getContext('2d').getImageData(0, 0, size, size).data;
    const cv = document.createElement('canvas');
    cv.width = size;
    cv.height = size;
    const ctx = cv.getContext('2d');
    const out = ctx.createImageData(size, size);
    for (let i = 0; i < size * size; i++) {
      const h = src[i * 4] / 255;
      const v = Math.round((0.95 - 0.25 * (h - 0.78)) * 255);
      out.data[i * 4] = v;
      out.data[i * 4 + 1] = v;
      out.data[i * 4 + 2] = v;
      out.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(out, 0, 0);
    return cv;
  }

  /** 草斑：低频（约 6 m 周期）明暗 + 轻微偏绿。地面在 5 px/m 时读不出草叶，
   *  但「一块深一块浅的绿」在 30–40 px 尺度上是读得出来的 —— 草地感靠这一层。 */
  function makeGrassPatchCanvas(size, seed) {
    const n1 = valueNoise(size, 5, seed);
    const n2 = valueNoise(size, 13, seed + 41);
    const cv = document.createElement('canvas');
    cv.width = size;
    cv.height = size;
    const ctx = cv.getContext('2d');
    const img = ctx.createImageData(size, size);
    for (let i = 0; i < size * size; i++) {
      const h = n1[i] * 0.7 + n2[i] * 0.3;          // 0..1
      const v = Math.round((0.90 + (h - 0.5) * 0.26) * 255);
      img.data[i * 4] = v;
      img.data[i * 4 + 1] = v;
      img.data[i * 4 + 2] = v;
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return cv;
  }

  function texOf(THREE, cv, repeat, srgb) {
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat, repeat);
    t.anisotropy = 8;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    return t;
  }

  /**
   * 地面材质。UV 由几何体按**世界米数 / 4** 写好，所以贴图每 4 m 一个周期 ——
   * 1 px ≈ 8 mm，屏幕上 40 m 机位（26 px/m）时一个贴图周期约 104 px，细节刚好在可见档。
   */
  function createGroundMaterial(THREE, opts = {}) {
    const seed = opts.seed ?? 20261105;
    const heightCv = makeHeightCanvas(512, seed, opts.amp ?? 1);
    const normalCv = makeNormalCanvas(heightCv, opts.normalStrength ?? 6);
    const roughCv = makeRoughCanvas(heightCv);
    const detailTex = texOf(THREE, makeDetailCanvas(256, seed + 31), 1, false);
    // P2-13：地被"内容"层（落叶/枯枝/石子/苔藓）。它是**乘性**层：按 1/0.52 归一化后，
    // 只改质感不改基色，所以地块的顶点色仍然是色相的唯一出处。
    const floorKind = opts.floorKind ?? 'litter';
    const floorCv = makeFloorCanvas(1024, seed + 17, floorKind);
    // 必须 NoColorSpace：这一层是乘子、不是颜色。按 sRGB 解码 0.52 会变成线性 0.23，
    // 再除 0.52 只剩 0.44 —— 整页被压暗近一半（实测整帧 −11.6%，地砖 −55%）。
    const floorTex = texOf(THREE, floorCv, 1, false);
    // 关 mipmap：这一层只在地面特写页（64.6 px/m）出现，而 30° 俯视的 mip 会把它糊成泥。
    // 整图 KPI 的 floorK=0（不走这层），所以不用担心远处走样。
    floorTex.generateMipmaps = false;
    floorTex.minFilter = THREE.LinearFilter;
    floorTex.anisotropy = 16;
    const floorNrmTex = texOf(THREE, makeNormalCanvas(floorCv, 2.6), 1, false);
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      side: opts.side ?? THREE.DoubleSide,
      clippingPlanes: opts.clippingPlanes ?? [],
      map: texOf(THREE, heightCv, 1, false),        // 明暗贴图：中灰 ±，乘在顶点色上
      normalMap: texOf(THREE, normalCv, 1, false),
      roughnessMap: texOf(THREE, roughCv, 1, false),
      // 贴图均值 ≈0.795：用 color 补回来，否则整片地被压暗两成
      roughness: 1,
      metalness: 0,
      // 顶点色是 sRGB 的近似值，交给 three 处理
      dithering: true,
    });
    mat.color.setScalar(1 / 0.795);

    // **三平面投影（triplanar）**：贴图原来按几何 UV（就是 XZ 平面）采样，
    // 坡一大就被沿坡拉成横条 —— 近景读成"水洗过的布/层状岩"，是这块地最大的假。
    // 改成按法线分量加权采 XZ / XY / ZY 三次（各向同性），并把法线贴图在陡处淡出
    // （拉丝的法线比拉丝的 albedo 更显眼）。
    // `?tri=0` 关掉做 A/B；关掉时与旧版逐像素一致。
    if (opts.triplanar !== false) {
      mat.onBeforeCompile = (shader) => {
      // `?shdbg=1`：不受光照/雾/色调映射影响的岸距灰度（0 m 黑 → 6 m 白），G3 排查专用
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        ['#include <dithering_fragment>',
         'if (uShoreDbg > 1.5 && uShoreDbg < 2.5) gl_FragColor = vec4(_t1, _t2, _t3, 1.0);',   // 三档权重：R=水线 G=潮土 B=微湿
         'else if (uShoreDbg > 0.5 && uShoreDbg < 1.5) gl_FragColor = vec4(vec3(clamp(_wd / 6.0, 0.0, 1.0)), 1.0);'].join('\n'),
      );
        if (opts.wetUniforms) Object.assign(shader.uniforms, opts.wetUniforms);
        // S3：湿边三档开关（默认开，`?wet3=0` 走旧的单段渐变）
        // **默认开**（2026-11-16 验证通过）：水线/潮土/微湿 三档在沙岸上实测
        // 越靠水越暗 25.3% / 12.1% / 3.4%，三档单调。`?wet3=0` 退回旧的单段 ramp 做 A/B。
        // 注意：G3 的判据基线是 **`?wet=0`（真·无湿痕）**，不是 `?wet3=0`（那也是湿边，只是形状不同）。
        shader.uniforms.uWet3 = { value: opts.wet3 === false ? 0 : 1 };
        // **湿边横向范围**（`?wetr=`）：三档阈值 0.5 / 1.5 / 3.0 m 在 4.70 px/m 上一共只有 14 px，
        // 但消融实测它压掉整图 p95 **11 点**（关掉 wet 后 p95 171.8 进带）—— 权重量级远超像素占比，
        // 因为岸带在整图上是一整条连续的暗边。所以需要一个"只动范围、不动档位权重"的旋钮：
        // 判"收窄范围能不能既救回 p95 又不破 G3 三档单调"。
        // `?wetr=0.5` ⇒ 三档同时收到一半（0.25 / 0.75 / 1.75 m），档间过渡宽度按比例一起缩。
        shader.uniforms.uWetR = { value: Number(opts.wetr) > 0 ? Number(opts.wetr) : 1 };
        // **岸外压暗半径**（`?weth=`，米，默认 2.4）：这条和三档带在同一个 `uWetOn` 门里，
        // 但**不随 `uWetR` 缩放**。消融实测湿边总量压掉 p95 11 点、缩三档只还回 4.2 ⇒
        // 余下的账必须单独量：`weth=0` 给出岸外压暗的全额贡献，`weth=1.2` 是候选半程。
        shader.uniforms.uWetHalo = { value: opts.weth !== undefined && Number(opts.weth) >= 0 ? Number(opts.weth) : 2.4 };
        // **压暗强度**（`?wets=`，默认 0.16）：半径实测是死参数（1.2 与 2.4 逐像素相同），
        // 所以真正的"半程"只能靠强度，不能靠半径。0.16 → 0.08 是候选。
        shader.uniforms.uWetStr = { value: opts.wets !== undefined && Number(opts.wets) >= 0 ? Number(opts.wets) : 0.16 };
        shader.uniforms.uShoreOn = { value: opts.shoreAttr ? 1 : 0 };
        shader.uniforms.uShoreDbg = { value: Number(opts.shdbg) || 0 };   // 别写成 `? 1 : 0`：会把 shdbg=2 也变成 1
        // 没传 wetUniforms 的材质（ground.html / slice.html）也要有默认值，
        // 否则 shader 里声明的 uniform 全是 0 ⇒ 整段湿边被跳过（症状：?wet3=1/0 逐像素相同）
        if (!shader.uniforms.uWetOn) shader.uniforms.uWetOn = { value: opts.wet === false ? 0 : 1 };
        if (!shader.uniforms.uWetSdfReady) shader.uniforms.uWetSdfReady = { value: 0 };
        if (!shader.uniforms.uWetXform) shader.uniforms.uWetXform = { value: new THREE.Vector4(0, 0, 1, 0) };
        shader.uniforms.uDetailK = { value: opts.detailK ?? 1 };
        shader.uniforms.uDetailTex = { value: detailTex };
        shader.uniforms.uGrainK = { value: opts.grainK ?? 1 };
        // P0-6：中频（3–20 m）斑块强度。?lofreq=0 走 greybox 的 lowK=0 即可做 A/B。
        shader.uniforms.uLowK = { value: opts.lowK ?? 1 };
        shader.uniforms.uBareK = { value: opts.bareK ?? 1.6 };
        // P2-13：地被内容层。uFloorScale = 0.62 /m ⇒ 一块贴图铺 1.6 m，
        // 在 64.6 px/m 的地面特写页上一片叶 ≈ 14–40 px（噪声层填不出这个尺度）。
        shader.uniforms.uFloorTex = { value: floorTex };
        shader.uniforms.uFloorNrm = { value: floorNrmTex };
        // 默认 0：内容层在 64.6 px/m 的地面特写页上成立，在 6.7 px/m 的整图上把对比度压掉 1.6 个点（见 §159）
        shader.uniforms.uFloorK = { value: opts.floorK ?? 0 };
        shader.uniforms.uFloorScale = { value: opts.floorScale ?? 0.078 };
        shader.uniforms.uFloorDbg = { value: opts.floorDbg ?? 0 };
        shader.uniforms.uFloorNorm = { value: 1 / (floorCv.__multMean || 1) };
        shader.uniforms.uFloorNrmK = { value: opts.floorNrmK ?? 0 };
        mat.userData.groundShader = shader;
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', ['#include <common>', 'varying vec3 vTriPos;', 'varying vec3 vTriNrm;',
            'attribute float aShore;', 'varying float vShore;'].join('\n'))
          .replace(
            '#include <beginnormal_vertex>',
            ['#include <beginnormal_vertex>', 'vTriNrm = normalize(mat3(modelMatrix) * objectNormal);'].join('\n'),
          )
          .replace(
            '#include <begin_vertex>',
            ['#include <begin_vertex>', 'vTriPos = (modelMatrix * vec4(transformed, 1.0)).xyz;', 'vShore = aShore;'].join('\n'),
          );
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', ['#include <common>', 'varying vec3 vTriPos;', 'varying vec3 vTriNrm;',
            'uniform sampler2D uWetSdf;', 'uniform vec4 uWetXform;', 'uniform float uWetOn;',
            'uniform float uWetSdfReady;',
              'uniform float uWet3;',
              'uniform float uWetR;',
              'uniform float uWetHalo;',
              'uniform float uWetStr;',
            'uniform float uShoreOn;',
            'uniform float uShoreDbg;',
            'varying float vShore;',
            'float _hash21(vec2 q) { return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }',
            'uniform float uDetailK;',
            'uniform sampler2D uDetailTex;',
            'uniform float uGrainK;',
            'uniform float uLowK;',
            'uniform float uBareK;',
            'uniform sampler2D uFloorTex;',
            'uniform sampler2D uFloorNrm;',
            'uniform float uFloorK;',
            'uniform float uFloorScale;',
            'uniform float uFloorDbg;',
            'uniform float uFloorNorm;',
            'uniform float uFloorNrmK;'].join('\n'))
          .replace(
            '#include <map_fragment>',
            [
              // **这句曾经被重复插入两次** → GLSL 报 `redefinition of _w`，整个地面着色器编译失败，
              // 地形一个像素都不画（症状：整屏背景色、隐藏地形 0.0%、改材质 0.0%，§121）。
              'vec3 _w = pow(abs(normalize(vTriNrm)), vec3(4.0));',
              // **受重不足的投影必须丢掉（whiteout）**：平地上 n≈(0,1,0)，pow(|n|,4) 仍给
              // XY/ZY 各留几个百分点，而这两个投影在近平面上沿 Y 几乎不变 → 纹理被压成
              // **斜向长条**。地形能显示之后一眼就能看到：整片"人字纹/斜纹布"（§122）。
              // 减 0.08 再归一化：平地只剩 XZ 一个投影，陡坡上才平滑过渡到另两个。
              '_w = max(_w - vec3(0.08), vec3(0.0));',
              'if (_w.x + _w.y + _w.z < 1e-4) _w = vec3(0.0, 1.0, 0.0);',
              '_w /= (_w.x + _w.y + _w.z);',
              // **贴图频率必须按目标屏幕分辨率定**：_s = 0.25 意味着一块贴图铺 4 m。
              // 12 m 机位是 75 px/m → 一块贴图 300 px，地面成了一张光滑的塑料布
              // （近景实测：谷坡/河岸全是"水泥面 + 几块黑石头"）。
              // 加一层 0.5 m 尺度的细节（_s2 = 2.0），按 0.45 混进去：远景靠 mipmap 不至于摩尔纹。
              'float _s = 0.25;',
              'float _s2 = 2.0;',
              'vec3 _cxz = texture2D(map, vTriPos.xz * _s).rgb;',
              'vec3 _cxy = texture2D(map, vTriPos.xy * _s).rgb;',
              'vec3 _czy = texture2D(map, vTriPos.zy * _s).rgb;',
              'vec3 _ctri = _cxz * _w.y + _cxy * _w.z + _czy * _w.x;',
              // **N12：裸地（岩/崩积/沙/裸土）自己的中频结构。**
              // 4 m 那层被 LOD 压平之后，坡面就成了一块"倒出来的水泥" —— 干净但空。
              // 真实裸地在 2–8 m 尺度上有砾石坝、干湿斑、盐霜，这才是它在画面上的信息量。
              // 用现成的 uDetailTex 取极低频（13 m 与 3.2 m 两个八度），按"去草程度"加进去：
              // 草皮不动（草有自己的斑块层），裸地才叠。
              'if (uBareK > 0.001) {',
              '  float _grn = clamp((diffuseColor.g - max(diffuseColor.r, diffuseColor.b)) * 5.0, 0.0, 1.0);',
              '  float _bare = 1.0 - _grn;',
              '  float _m1 = texture2D(uDetailTex, vTriPos.xz * 0.077).g;',   // 13 m
              '  float _m2 = texture2D(uDetailTex, vTriPos.xz * 0.312).g;',   // 3.2 m
              '  float _mp = (_m1 * 0.62 + _m2 * 0.38) - 0.5;',
              '  _ctri *= 1.0 + 0.85 * _mp * _bare * uBareK;',
              '  _ctri.r *= 1.0 + 0.30 * _mp * _bare * uBareK;',            // 干处偏暖、湿处偏冷
              '  _ctri.b *= 1.0 - 0.16 * _mp * _bare * uBareK;',
              '}',
              // P2-13：地被**内容层**（1.6 m 一块）。这层的存在理由：
              // 前两层（4 m 斑块 / 0.5 m 噪声）只有"脏"和"砂"，没有可数的物件；
              // 地面特写页 64.6 px/m 上一块地 388 px，叶子/石子该占 14–40 px —— 只有画出来的物件才有。
              'if (uFloorK > 0.001) {',
              '  vec3 _fxz = texture2D(uFloorTex, vTriPos.xz * uFloorScale).rgb;',
              '  vec3 _fxy = texture2D(uFloorTex, vTriPos.xy * uFloorScale).rgb;',
              '  vec3 _fzy = texture2D(uFloorTex, vTriPos.zy * uFloorScale).rgb;',
              '  vec3 _fl = _fxz * _w.y + _fxy * _w.z + _fzy * _w.x;',
              // 贴图均值 ≈0.52：除以它变成"围绕 1.0 的乘子"，只改质感不改基色
              '  _fl = clamp(_fl / 0.52, vec3(0.55), vec3(1.60));',
              '  if (uFloorDbg > 0.5) { _ctri = _fl * 0.62; }',   // 只看内容层（别再 return，return 会跳过光照⇒整块天空色）
              '  _ctri *= clamp(1.0 + (_fl - vec3(1.0)) * (uFloorK * 2.0), vec3(0.45), vec3(1.7)) * uFloorNorm;',
              '}',
              '// 第三种尺度：8 cm 颗粒，只在近景出现。前两层是 4 m 斑块与 0.5 m 噪声；',
              '// 12 m 机位 75 px/m 下 8 cm = 6 px，正是沙粒/碎石该有的尺寸。按距离淡出，远景免摩尔纹。',
              '{',
              '  float _dcam = length(cameraPosition - vTriPos);',
              '  float _near = 1.0 - smoothstep(14.0, 48.0, _dcam);',
              '  if (_near > 0.01 && uGrainK > 0.001) {',
              '    vec2 _gp = vTriPos.xz * 12.5;',
              '    vec2 _gi = floor(_gp);',
              '    vec2 _gf = fract(_gp);',
              '    vec2 _wv = _gf * _gf * (3.0 - 2.0 * _gf);',
              '    float _n1 = _hash21(_gi);',
              '    float _n2 = _hash21(_gi + vec2(1.0, 0.0));',
              '    float _n3 = _hash21(_gi + vec2(0.0, 1.0));',
              '    float _n4 = _hash21(_gi + vec2(1.0, 1.0));',
              '    float _g = mix(mix(_n1, _n2, _wv.x), mix(_n3, _n4, _wv.x), _wv.y);',
              '    _ctri *= mix(1.0, 0.78 + 0.46 * _g, _near * uGrainK);',
              '  }',
              '}',
              '{',
              '  vec3 _dxz = texture2D(uDetailTex, vTriPos.xz * _s2).rgb;',
              '  vec3 _dxy = texture2D(uDetailTex, vTriPos.xy * _s2).rgb;',
              '  vec3 _dzy = texture2D(uDetailTex, vTriPos.zy * _s2).rgb;',
              '  vec3 _det = _dxz * _w.y + _dxy * _w.z + _dzy * _w.x;',
              // 细节层以"相对亮度的乘性扰动"进入，避免把整体色调带偏
              '  _ctri = mix(_ctri, _ctri * (_det * 1.6 + 0.2), 0.45 * uDetailK);',
              '}',
              // P0-6：**中频斑块**。高频颗粒再密也读不出"这一片地不一样"，3–20 m 尺度才行。
              // 同一张细节图取极低频，只做 ±12% 明暗 + 轻微暖冷，用来打散"一整片同色绿"。
              '{',
              '  float _lf = texture2D(uDetailTex, vTriPos.xz * 0.055).g;',
              '  float _lfk = _lf * 2.0 - 1.0;',
              '  _ctri *= 1.0 + 0.12 * _lfk * uLowK;',
              '  _ctri.r *= 1.0 + 0.05 * _lfk * uLowK;',
              '}',
              'diffuseColor.rgb *= _ctri;',
              // **湿沙线**（§92）：靠岸那条"亮青色带"其实是地形 —— 没有草覆盖的平整沙面
              // 正对太阳，比被草压暗的外侧沙更亮。真实河边是湿沙更暗。
              // 用水面那条 0.5 m 岸线距离场（.r*5-2.5 = 米，>0 在水里），岸上 1.6 m 内压 38%。
              // 三档的算式放在 if **外面**：`?shdbg=2` 要在最后一步把它们画成 RGB（块内变量取不到）。
              // 代价只是几个 smoothstep，与是否开湿边无关。
              'float _sd = 99.0;',
              'if (uWetOn > 0.5 && uShoreOn < 0.5) {',
              '  vec2 _wuv = clamp(vTriPos.xz * uWetXform.xy + uWetXform.zw, 0.0, 1.0);',
              '  _sd = texture2D(uWetSdf, _wuv).r * 5.0 - 2.5;',
              '}',
              // **S3 湿边三档**：真岸线不是一条线性渐变，而是「水线暗边 → 潮土 → 干土」三段。
              // 每档一个平台强度（1.00 / 0.60 / 0.26），段间 0.3 m 过渡防硬环（4.70 px/m 上 0.5 m 才 2.3 px）。
              // `?wet3=0` 退回旧的单段 smoothstep 做 A/B。
              // 顶点自带岸距（`aShore`）时优先用它 —— 地面特写页/切片页没有 SDF 纹理，
              // 但它们自己知道每个顶点离水多远（真实几何），这条路径让三档能在特写尺度上判。
              'float _wd = uShoreOn > 0.5 ? vShore : -_sd;',
              // 范围缩放：`?wetr=0.5` ⇒ 阈值全部收一半；档位权重与相对过渡宽度不变（只改"多宽"）。
              'float _wq = _wd / max(0.25, uWetR);',
              // `?shdbg=1` 的输出在最后一步覆盖 gl_FragColor（见下方 dithering_fragment 注入）——
              // 早改 diffuseColor 会被光照/阴影污染，读不出「vShore 到底是几」。
              'float _t1 = 1.0 - smoothstep(0.34, 0.62, _wq);',                                   // 0–0.5 m 浸水线
              'float _t2 = smoothstep(0.34, 0.62, _wq) * (1.0 - smoothstep(1.25, 1.65, _wq));',  // 0.5–1.5 m 潮土
              'float _t3 = smoothstep(1.25, 1.65, _wq) * (1.0 - smoothstep(2.70, 3.50, _wq));',  // 1.5–3 m 微湿
              'float _wl = uWet3 > 0.5 ? (_t1 * 1.00 + _t2 * 0.60 + _t3 * 0.26) : (1.0 - smoothstep(0.15, 1.6, _wd));',
              'if (uWetOn > 0.5 && (uWetSdfReady > 0.5 || uShoreOn > 0.5)) {',
              // `?shdbg=3`：进入湿边块的探针（整块变品红 ⇒ 这个 if 真的在执行）
              '  if (uShoreDbg > 2.5) diffuseColor.rgb = vec3(1.0, 0.0, 1.0);',
              '  diffuseColor.rgb *= 1.0 - 0.38 * _wl;',
              '  diffuseColor.rgb.g *= 1.0 - 0.06 * _wl;',   // 略去绿 → 湿处偏暖褐
              // 档1 的水线再压一点、略偏冷：三档里只有这一条是"硬"的，它才是眼睛认的岸
              '  if (uWet3 > 0.5) {',
              '    diffuseColor.rgb *= 1.0 - 0.12 * _t1;',
              '    diffuseColor.rgb.b *= 1.0 + 0.05 * _t1;',
              '  }',
              // P2：**水下河床**。水面要做"透底"，先得让底是暗的 ——
              // 亮沙透上来读成"乳白板"（§126 的结论）。这里按水深处压暗 + 略去饱和。
              '  float _uw = uShoreOn > 0.5 ? 0.0 : smoothstep(0.05, 1.1, _sd);',
              '  diffuseColor.rgb *= mix(1.0, 0.52, _uw);',
              '  float _ul = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));',
              '  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(_ul), 0.22 * _uw);',
              '}',
              // 潮湿的**岸线以外**也压一点：亮沙带是"水发白"的另一半原因
              'if (uWetOn > 0.5 && uWetSdfReady > 0.5) {',
              '  vec2 _buv = clamp(vTriPos.xz * uWetXform.xy + uWetXform.zw, 0.0, 1.0);',
              '  float _bs = texture2D(uWetSdf, _buv).r * 5.0 - 2.5;',
              '  float _near = uWetHalo <= 0.001 ? 0.0 : (1.0 - smoothstep(0.0, uWetHalo, _bs));',   // 半径可调（?weth=，0 = 关）
              '  diffuseColor.rgb *= 1.0 - uWetStr * _near;',   // 强度可调（?wets=，默认 0.16）
              '}',
            ].join('\n'),
          )
          .replace(
            '#include <roughnessmap_fragment>',
            [
              '#include <roughnessmap_fragment>',
              'roughnessFactor *= 1.0;',
            ].join('\n'),
          )
          .replace(
            '#include <normal_fragment_maps>',
            [
              '#include <normal_fragment_maps>',
              // P2-13b：**内容层的法线**。贴图只改 albedo 是"画上去的脏"，改法线才是"有起伏"——
              // 地面在 64.6 px/m 的近距离上最像硬纸板的地方就是"光照对表面零反应"。
              // 平地上用 XZ 投影（nT.z 是高度轴）→ 转回世界再转视图空间，与 three 的 normal 混。
              'if (uFloorK > 0.001 && uFloorNrmK > 0.001) {',
              '  vec3 _nT = texture2D(uFloorNrm, vTriPos.xz * uFloorScale).xyz * 2.0 - 1.0;',
              '  vec3 _nW = normalize(vec3(_nT.x, _nT.z, _nT.y));',
              '  vec3 _nV = normalize((viewMatrix * vec4(_nW, 0.0)).xyz);',
              '  normal = normalize(mix(normal, _nV, clamp(uFloorK * uFloorNrmK, 0.0, 1.0)));',
              '}',
              '{',
              '  float _flat = smoothstep(0.75, 0.35, abs(normalize(vTriNrm).y));',
              '  normal = normalize(mix(normal, normalize(vNormal), _flat));',
              '}',
            ].join('\n'),
          );
      };
      mat.customProgramCacheKey = () => 'ground-triplanar';
    }
    return mat;
  }

  /** 草斑注入：在 map_fragment 之后按「顶点色偏绿」判草，再乘低频斑驳。
   *  顶点色不能改（那会动判据与 golden），这里只做呈现。 */
  function attachGrassPatch(mat, THREE, strength) {
    // 不要借用 aoMap 槽：那是 AO 语义（还要求 uv1），既会改变环境光，也可能根本没被采样。
    // 自己开一个 uniform 纹理，用 vMapUv 采样 —— 与明暗图同一套 UV。
    const patchTex = texOf(THREE, makeGrassPatchCanvas(256, 991), 1, false);
    // **必须链在已有的 onBeforeCompile 之后**：直接赋值会把 createGroundMaterial 里
    // 装的三平面投影整个覆盖掉（症状是三平面"改了等于没改"，A/B 逐像素相同）。
    const prev = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader, renderer) => {
      if (typeof prev === 'function') prev(shader, renderer);
      shader.uniforms.uGrassAmt = { value: strength };
      shader.uniforms.uGrassTex = { value: patchTex };
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
uniform float uGrassAmt;
uniform sampler2D uGrassTex;`)
        .replace('#include <map_fragment>', `#include <map_fragment>
{
  // 顶点色偏绿 = 草材质（与树的叶片判定同一套权重）
  float _grass = clamp((vColor.g - vColor.r) * 9.0, 0.0, 1.0);
  // aoMap 槽里放的是草斑图：低频明暗，周期 8 m
  float _patch = texture2D(uGrassTex, vMapUv).r;
  diffuseColor.rgb *= mix(1.0, mix(1.0, _patch * 2.02, 0.55), _grass * uGrassAmt);
}`);
    };
    mat.customProgramCacheKey = () => `ground-grass-${strength}`;
  }

  /**
   * S2：林下腐殖土的混合权重（**唯一出处**）。
   *
   * 为什么放在这里而不是各页面各写一份：`greybox.js`（整图）与 `ground.html`（地面特写）
   * 都要画这一层，公式一旦分叉，两个页面就永远对不上（本项目已因「判据两个出处」返工过）。
   *
   * @param canopy 0–1，core 的 `materials.canopy`（树冠遮蔽）
   * @param vegW   0–1，这一格「像不像植被」（谷/岩/沙不该跟着变褐）
   * @param strength 满遮蔽时往腐殖土混多少（默认 = `HUMUS_STRENGTH`，`?humusk=` 可调）
   */
  /**
   * 材质调色板（下标与 core/material 的 `MATERIAL_ORDER` 一致：rock / scree / sand / soil / grass）。
   * **唯一出处**：整图（greybox）、地面特写（ground.html）、元素特写（inspect.html）都从这里取。
   * 定色依据见 `doc/architecture.md` §84 / §92 与 `web/greybox.js` 里的历史注释。
   */
  const MATERIAL_COLORS = ['#a2917a', '#bda684', '#e6d7b2', '#a38b66', '#5f7d2c'];

  // S5 实测：`#4a3826` 太冷太灰，按 0.72 权重混在草绿上得到 (80,75,40)=H 64°，
  // 还是黄绿 —— 判据是 H 30–45°。换成更暖的褐（#5a3f24）才能在满冠遮蔽处读成腐殖土。
  // `#5a3f24`（H 27°）在 strength 0.72 时渲染得 H 51°（当时与落叶砖只差 1.5°，是对的）；
  // 强度提到 1.2 后满冠处饱和，颜色直接等于本值 ⇒ 渲染成 H 34°的锈红，与落叶砖差 18.6°。
  // 两档复量（满冠 = 纯本值）：#574a30（H 40°）渲染 H 41.5°，与落叶砖（52.3°）仍差 10.8°；
  // 再往落叶砖拉一档到 `#5c5329`（H 49°）。判据仍是「与落叶砖 H 差 ≤6°」。
  // 经验映射：渲染 H ≈ 本值 H + 3°（两次实测 +6.2 / +1.0，取中），所以目标色相 ≈ 52−3 ≈ 49°。
  const HUMUS_COLOR = '#5c5329';
  // **默认强度的唯一出处**。曾经是 0.72，上游把整图调到 1.2 时只改了 greybox 的页面默认值，
  // 于是出现「同一个公式、四个默认值」（greybox 1.2 / ground 0.72 / slice 0.72 / 函数 0.72），
  // 两张页面的读数直接不可比。现在默认只在这里，页面一律从 `HUMUS_STRENGTH` 取。
  const HUMUS_STRENGTH = 1.2;
  const humusK = (canopy, vegW, strength = HUMUS_STRENGTH) =>
    Math.min(1, Math.max(0, canopy) * strength) * (0.35 + 0.65 * Math.max(0, Math.min(1, vegW)));

  window.DioramaMaterials = {
    createGroundMaterial, attachGrassPatch, makeHeightCanvas, makeNormalCanvas, makeFloorCanvas,
    MATERIAL_COLORS, HUMUS_COLOR, HUMUS_STRENGTH, humusK,
  };
})();
