/** 树木程序化贴图（树皮 / 阔叶 / 柳丝 / 松针）—— 供 tree-views 等页面共用 */
(function (global) {
  'use strict';
  // 云杉 sprig 图集：2×2 四格，每格为一簇完整带自然透明边缘的云杉针叶小枝（基部居中、梢端收尖）；
  // 第 0 格为结构最清晰的典型单主梢小枝，同时供叶片特写（sampleLeaf）使用。
  const SPRUCE_SPRIG_SCALE = {
    cellRefM: 0.24,
    needleNominalCm: 1.5,
    cellNeedleFrac: [46 / 512, 21 / 512, 21 / 512, 11.5 / 512],
    sampleUv: { u0: 0, u1: 0.5, v0: 0.5, v1: 1 },
  };
  function create(THREE, seed) {
    // 纹理也必须由同一颗种子驱动（契约 §6：元素不得调用 Math.random）
    const P = global.DioramaTreePrng;
    const R = P ? P.makeRng((seed >>> 0) || 0x5EED) : (() => {
      let s = ((seed >>> 0) || 0x5EED);
      return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
    })();
    const rnd = () => R();
    function makeLeafAlpha() {

      // 干净的阔叶簇：三档叶径 + 一根细茎，边缘清晰、少噪点。
      // 旧版是 46 个随机椭圆（128²），渲染出来是"白麻点"质感。
      const S = 256;

      const c = document.createElement('canvas');

      c.width = c.height = S;

      const g = c.getContext('2d');

      g.clearRect(0, 0, S, S);

      g.fillStyle = '#fff';

      let seed = 7;

      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

      // 细茎
      g.save();
      g.translate(S / 2, S * 0.92);
      g.rotate(-0.06);
      g.fillRect(-1.5, -S * 0.78, 3, S * 0.78);
      g.restore();

      // 三档叶片：大 / 中 / 小，按角度均分后加抖动
      const groups = [
        { n: 9, r: [19, 27], spread: 0.50 },
        { n: 13, r: [12, 18], spread: 0.68 },
        { n: 17, r: [7, 11], spread: 0.80 },
      ];
      for (const gr of groups) {
        for (let i = 0; i < gr.n; i++) {
          const ang = (i / gr.n) * Math.PI * 2 + rnd() * 0.45;
          const dist = S * 0.5 * gr.spread * (0.30 + 0.70 * rnd());
          const x = S / 2 + Math.cos(ang) * dist;
          const y = S * 0.50 + Math.sin(ang) * dist * 0.86;
          const rx = gr.r[0] + rnd() * (gr.r[1] - gr.r[0]);
          const ry = rx * (0.55 + 0.15 * rnd());
          g.save();
          g.translate(x, y);
          g.rotate(ang + (rnd() - 0.5) * 0.5);
          g.beginPath();
          g.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
          g.fill();
          g.restore();
        }
      }

      const tex = new THREE.CanvasTexture(c);

      tex.anisotropy = 8;

      return tex;

    }



    function makeSprigAlpha() {

      // 0.4 m 单卡用的"五片叶小枝"：叶柄 + 5–7 片椭圆叶，边缘锐利。
      // 大卡（1.4 m）用 makeLeafAlpha 的密簇；hero 档用小卡时，密度来自卡数而不是画满点。
      const S = 256;

      const c = document.createElement('canvas');

      c.width = c.height = S;

      const g = c.getContext('2d');

      g.clearRect(0, 0, S, S);

      g.fillStyle = '#fff';

      let seed = 11;

      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

      // 主叶柄
      g.save();
      g.translate(S * 0.5, S * 0.96);
      g.rotate(-0.05);
      g.fillRect(-2, -S * 0.62, 4, S * 0.62);
      g.restore();

      // 5–7 片叶沿叶柄两侧交错
      const n = 6;
      for (let i = 0; i < n; i++) {
        const t = 0.12 + (i / (n - 1)) * 0.66;
        const side = i % 2 === 0 ? 1 : -1;
        const bx = S * 0.5 + side * (26 + rnd() * 10);
        const by = S * (0.92 - t * 0.72);
        const rx = 34 + rnd() * 10;
        const ry = 17 + rnd() * 6;
        g.save();
        g.translate(bx, by);
        g.rotate(side * (0.55 + rnd() * 0.25));
        g.beginPath();
        g.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        g.fill();
        g.restore();
        // 叶脉的细缝（做出层次，不靠噪点）
        g.save();
        g.globalCompositeOperation = 'destination-out';
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(bx - side * 8, by + 2);
        g.lineTo(bx + side * 18, by - 4);
        g.stroke();
        g.restore();
      }

      const tex = new THREE.CanvasTexture(c);

      tex.anisotropy = 8;

      return tex;

    }

    /** 绘制单枚披针形柳叶（基部尖、中下部略宽、先端渐尖），供垂帘图集与特写共用 */
    function drawWillowLeaf(g, x, y, len, halfW, ang, curve, fillStyle, veinStyle) {
      g.save();
      g.translate(x, y);
      g.rotate(ang);
      g.fillStyle = fillStyle;
      g.beginPath();
      g.moveTo(0, 0);
      g.bezierCurveTo(len * 0.14, -halfW * 0.85, len * 0.40, -halfW + curve * 0.4, len, curve);
      g.bezierCurveTo(len * 0.40, halfW + curve * 0.4, len * 0.14, halfW * 0.85, 0, 0);
      g.closePath();
      g.fill();
      if (veinStyle) {
        g.strokeStyle = veinStyle;
        g.lineWidth = Math.max(0.8, halfW * 0.14);
        g.beginPath();
        g.moveTo(len * 0.04, 0);
        g.quadraticCurveTo(len * 0.48, curve * 0.36, len * 0.94, curve * 0.94);
        g.stroke();
      }
      g.restore();
    }

    /** 透明区预填同色 RGB 并关闭 premultiplyAlpha，避免 mipmap 缩小时黑底渗入叶缘导致发暗 */
    function toMipmapAlphaTexture(g, W, H, bgR, bgG, bgB) {
      const img = g.getImageData(0, 0, W, H);
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 12) {
          d[i] = bgR;
          d[i + 1] = bgG;
          d[i + 2] = bgB;
        }
      }
      const t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat);
      t.flipY = true;
      t.premultiplyAlpha = false;
      t.colorSpace = THREE.SRGBColorSpace;
      t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.wrapS = THREE.ClampToEdgeWrapping;
      t.wrapT = THREE.ClampToEdgeWrapping;
      t.anisotropy = 8;
      t.needsUpdate = true;
      return t;
    }

    function makeWillowAlpha() {
      // 4 列单枝图集（每列 128×2048，每列严格只有 1 根垂柳细枝 + 互生披针叶，末端自然收尖）
      const LANES = 4;
      const LW = 128;
      const W = LANES * LW;
      const H = 2048;
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      const g = c.getContext('2d');
      g.clearRect(0, 0, W, H);

      for (let col = 0; col < LANES; col++) {
        const cx = col * LW + LW * 0.5;
        const phase = rnd() * Math.PI * 2;
        const phase2 = rnd() * Math.PI * 2;
        const stemX = (y) => cx + Math.sin(y * 0.0042 + phase) * 5.2 + Math.sin(y * 0.011 + phase2) * 2.0;

        // 细长垂枝主茎：从上到下缓慢收细，保留顶部与底端留白防跨列渗色
        const endY = H - 72;
        g.strokeStyle = '#e7ecc8';
        g.lineCap = 'round';
        for (let y = 0; y < endY; y += 32) {
          const y2 = Math.min(endY, y + 32);
          const u = y / endY;
          g.lineWidth = 5.2 - 2.6 * u;
          g.beginPath();
          g.moveTo(stemX(y), y);
          g.lineTo(stemX(y2), y2);
          g.stroke();
        }

        // 沿垂枝两侧互生披针形柳叶，从起端即有叶片覆盖，靠近末梢自然收小收拢
        let y = 4 + Math.floor(rnd() * 6);
        let side = col % 2 === 0 ? 1 : -1;
        while (y < endY - 12) {
          const tipT = Math.max(0, (y - (endY - 260)) / 260);
          const scale = 1 - 0.42 * tipT;
          const sx = stemX(y);
          const ang = Math.PI / 2 - side * (0.38 + rnd() * 0.28) * (1 - 0.55 * tipT);
          const len = (42 + rnd() * 14) * scale;
          const halfW = (6.0 + rnd() * 2.0) * (1 - 0.25 * tipT);
          const curve = side * (2.2 + rnd() * 2.5);
          const fill = rnd() < 0.5 ? '#ffffff' : '#f4f9ea';
          drawWillowLeaf(g, sx, y, len, halfW, ang, curve, fill, 'rgba(255,255,255,0.65)');
          side = -side;
          y += 18 + rnd() * 8;
        }
        // 末梢顶叶顺着枝尖垂下
        drawWillowLeaf(g, stemX(endY), endY - 4, 44, 5.2, Math.PI / 2 + (rnd() - 0.5) * 0.08, 1.2, '#ffffff', null);
      }

      return toMipmapAlphaTexture(g, W, H, 246, 250, 236);
    }

    /** 柳叶特写：单根垂柳嫩枝 + 互生狭长披针形柳叶、叶柄与主脉（仅用于 inset） */
    function makeWillowLeaf() {
      const S = 512;
      const c = document.createElement('canvas');
      c.width = c.height = S;
      const g = c.getContext('2d');
      g.clearRect(0, 0, S, S);

      const stemX = (y) => S * 0.5 + Math.sin(y * 0.011 + 0.4) * 14;
      const topY = 18;
      const endY = 408;

      // 垂柳嫩黄绿细枝
      g.strokeStyle = '#8b9b4e';
      g.lineCap = 'round';
      for (let y = topY; y < endY; y += 16) {
        const y2 = Math.min(endY, y + 16);
        const u = (y - topY) / (endY - topY);
        g.lineWidth = 4.5 - 2.4 * u;
        g.beginPath();
        g.moveTo(stemX(y), y);
        g.lineTo(stemX(y2), y2);
        g.stroke();
      }

      // 沿垂枝互生的狭长披针形柳叶（长宽比约 1:7.5 ~ 1:9）
      const leaves = [
        { y: 54, side: -1, len: 148, hw: 10.5, spread: 0.56, curve: -10 },
        { y: 84, side: 1, len: 162, hw: 11.5, spread: 0.52, curve: 12 },
        { y: 120, side: -1, len: 170, hw: 11.8, spread: 0.48, curve: -11 },
        { y: 156, side: 1, len: 166, hw: 11.4, spread: 0.45, curve: 10 },
        { y: 194, side: -1, len: 164, hw: 11.0, spread: 0.43, curve: -9 },
        { y: 232, side: 1, len: 158, hw: 10.6, spread: 0.40, curve: 9 },
        { y: 270, side: -1, len: 148, hw: 10.0, spread: 0.36, curve: -8 },
        { y: 308, side: 1, len: 138, hw: 9.4, spread: 0.33, curve: 7 },
        { y: 344, side: -1, len: 126, hw: 8.6, spread: 0.28, curve: -6 },
        { y: 376, side: 1, len: 112, hw: 7.8, spread: 0.22, curve: 5 },
      ];
      for (const lf of leaves) {
        const sx = stemX(lf.y);
        const ang = Math.PI / 2 - lf.side * lf.spread;
        const petiole = 11;
        const px = sx + Math.cos(ang) * petiole;
        const py = lf.y + Math.sin(ang) * petiole;

        g.strokeStyle = '#7c8e45';
        g.lineWidth = 1.8;
        g.beginPath();
        g.moveTo(sx, lf.y);
        g.lineTo(px, py);
        g.stroke();

        const grad = g.createLinearGradient(px, py, px + Math.cos(ang) * lf.len, py + Math.sin(ang) * lf.len);
        grad.addColorStop(0, '#5a8838');
        grad.addColorStop(0.45, '#72a346');
        grad.addColorStop(1, '#4c792e');
        drawWillowLeaf(g, px, py, lf.len, lf.hw, ang, lf.curve, grad, 'rgba(225,244,196,0.68)');
      }

      // 顶芽垂叶
      const tipGrad = g.createLinearGradient(stemX(endY), endY, stemX(endY), endY + 92);
      tipGrad.addColorStop(0, '#62903c');
      tipGrad.addColorStop(1, '#4d7a2e');
      drawWillowLeaf(g, stemX(endY), endY - 2, 94, 7.2, Math.PI / 2 - 0.04, 3, tipGrad, 'rgba(225,244,196,0.65)');

      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.anisotropy = 8;
      return t;
    }



    function makeBlobAlpha() {
      // 垂柳内胆叶簇：细长下垂嫩枝 + 与垂丝一致的狭长披针形柳叶，避免出现阔叶椭圆杂叶
      const S = 512;
      const c = document.createElement('canvas');
      c.width = S; c.height = S;
      const g = c.getContext('2d');
      g.clearRect(0, 0, S, S);

      const sprays = 28;
      for (let i = 0; i < sprays; i++) {
        const a = rnd() * Math.PI * 2;
        const rad = Math.pow(rnd(), 0.6) * 185;
        const x0 = S * 0.5 + Math.cos(a) * rad;
        const y0 = S * 0.38 + Math.sin(a) * rad * 0.65;
        // 枝梢整体朝下垂弧（带轻微左右展开），贴合垂柳自然走势
        const ang0 = Math.PI / 2 + (rnd() - 0.5) * 1.15;
        const bend = (rnd() - 0.5) * 0.55;
        const len = 120 + rnd() * 90;

        g.strokeStyle = '#e5ebc6';
        g.lineCap = 'round';
        g.lineWidth = 2.0;
        g.beginPath();
        g.moveTo(x0, y0);
        const STEPS = 6;
        for (let s = 1; s <= STEPS; s++) {
          const u = s / STEPS;
          const aa = ang0 + bend * u * 0.6;
          g.lineTo(x0 + Math.cos(aa) * len * u, y0 + Math.sin(aa) * len * u);
        }
        g.stroke();

        const nLeaves = 9 + Math.floor(rnd() * 4);
        for (let k = 1; k <= nLeaves; k++) {
          const u = k / (nLeaves + 0.5);
          const aa = ang0 + bend * u * 0.6;
          const px = x0 + Math.cos(aa) * len * u;
          const py = y0 + Math.sin(aa) * len * u;
          const side = k % 2 ? 1 : -1;
          const lAng = aa - side * (0.28 + rnd() * 0.28);
          const lLen = (26 + rnd() * 14) * (1 - 0.25 * Math.max(0, u - 0.65));
          const lHalfW = 3.4 + rnd() * 1.2;
          const fill = rnd() < 0.5 ? '#ffffff' : '#f1f7e7';
          drawWillowLeaf(g, px, py, lLen, lHalfW, lAng, side * 1.8, fill, null);
        }
      }

      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.anisotropy = 8;
      return tex;
    }



    function makePineAlpha() {

      const c = document.createElement('canvas');

      c.width = 256; c.height = 256;

      const g = c.getContext('2d');

      g.clearRect(0, 0, 256, 256);

      g.strokeStyle = '#fff';

      g.lineCap = 'round';

      const needles = 240;

      for (let i = 0; i < needles; i++) {

        const a = rnd() * Math.PI * 2;

        const r0 = rnd() * 26;

        const r1 = 60 + rnd() * 66;

        g.lineWidth = 1.2 + rnd() * 1.1;

        g.beginPath();

        g.moveTo(128 + Math.cos(a) * r0, 128 + Math.sin(a) * r0);

        g.lineTo(128 + Math.cos(a) * r1, 128 + Math.sin(a) * r1);

        g.stroke();

      }

      const tex = new THREE.CanvasTexture(c);

      tex.colorSpace = THREE.SRGBColorSpace;

      tex.generateMipmaps = false;

      tex.minFilter = THREE.LinearFilter;

      return tex;

    }



    /** 香樟叶特写：卵状椭圆形、渐尖、离基三出脉、革质亮面（彩色贴图，仅用于 inset） */
    function makeCamphorLeaf() {
      const S = 512;
      const c = document.createElement('canvas');
      c.width = c.height = S;
      const g = c.getContext('2d');
      g.clearRect(0, 0, S, S);

      const leaf = (cx, cy, len, wid, ang, tintA, tintB) => {
        g.save();
        g.translate(cx, cy);
        g.rotate(ang);
        const grad = g.createLinearGradient(0, -wid, 0, wid);
        grad.addColorStop(0, tintA);
        grad.addColorStop(0.5, tintB);
        grad.addColorStop(1, tintA);
        g.fillStyle = grad;
        g.beginPath();
        g.moveTo(0, 0);
        g.bezierCurveTo(len * 0.18, -wid, len * 0.62, -wid * 0.92, len, 0);
        g.bezierCurveTo(len * 0.62, wid * 0.92, len * 0.18, wid, 0, 0);
        g.closePath();
        g.fill();

        // 离基三出脉：主脉 + 两条侧脉从基部 12% 处分出
        g.strokeStyle = 'rgba(225,240,205,.55)';
        g.lineWidth = 2.4;
        g.beginPath(); g.moveTo(0, 0); g.lineTo(len * 0.96, 0); g.stroke();
        g.lineWidth = 1.8;
        for (const sgn of [-1, 1]) {
          g.beginPath();
          g.moveTo(len * 0.12, 0);
          g.quadraticCurveTo(len * 0.45, sgn * wid * 0.55, len * 0.82, sgn * wid * 0.62);
          g.stroke();
        }
        g.fillStyle = 'rgba(255,255,255,.13)';
        g.beginPath();
        g.ellipse(len * 0.52, -wid * 0.25, len * 0.26, wid * 0.26, -0.06, 0, Math.PI * 2);
        g.fill();
        g.restore();
      };

      g.strokeStyle = '#4c6b34';
      g.lineWidth = 3;
      g.beginPath(); g.moveTo(S * 0.5, S * 0.95); g.lineTo(S * 0.5, S * 0.12); g.stroke();

      leaf(S * 0.5, S * 0.80, 190, 62, -0.95, '#3f6a2e', '#5e8f42');
      leaf(S * 0.5, S * 0.64, 205, 66, 0.90, '#3d672c', '#5a8a3f');
      leaf(S * 0.5, S * 0.48, 185, 60, -0.80, '#456f31', '#649346');
      leaf(S * 0.5, S * 0.32, 175, 57, 0.75, '#3f6a2e', '#5e8f42');
      leaf(S * 0.5, S * 0.18, 150, 50, -0.15, '#446f31', '#639145');

      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.anisotropy = 8;
      return t;
    }

    /** 榕树叶：倒卵状椭圆形、先端钝尖、革质亮面，成簇（彩色贴图，树体与 inset 共用） */
    function makeBanyanLeaf() {
      const S = 512;
      const c = document.createElement('canvas');
      c.width = c.height = S;
      const g = c.getContext('2d');
      g.clearRect(0, 0, S, S);

      const leaf = (x, y, len, wid, ang) => {
        g.save();
        g.translate(x, y);
        g.rotate(ang);
        const grad = g.createLinearGradient(0, -wid, 0, wid);
        grad.addColorStop(0, '#2f5526');
        grad.addColorStop(0.45, '#4a7a37');
        grad.addColorStop(1, '#2a4a22');
        g.fillStyle = grad;
        // 倒卵形：近端窄、远端宽，先端钝尖
        g.beginPath();
        g.moveTo(0, 0);
        g.bezierCurveTo(len * 0.30, -wid * 0.55, len * 0.72, -wid, len * 0.95, -wid * 0.28);
        g.quadraticCurveTo(len, 0, len * 0.95, wid * 0.28);
        g.bezierCurveTo(len * 0.72, wid, len * 0.30, wid * 0.55, 0, 0);
        g.closePath();
        g.fill();
        // 主脉 + 4 对侧脉
        g.strokeStyle = 'rgba(215,235,190,.45)';
        g.lineWidth = 1.8;
        g.beginPath(); g.moveTo(0, 0); g.lineTo(len * 0.94, 0); g.stroke();
        g.lineWidth = 1.1;
        for (let k = 1; k <= 4; k++) {
          const t = 0.12 + k * 0.17;
          for (const sgn of [-1, 1]) {
            g.beginPath();
            g.moveTo(len * t, 0);
            g.quadraticCurveTo(len * (t + 0.12), sgn * wid * 0.55, len * (t + 0.22), sgn * wid * 0.72);
            g.stroke();
          }
        }
        g.fillStyle = 'rgba(255,255,255,.12)';
        g.beginPath();
        g.ellipse(len * 0.55, -wid * 0.28, len * 0.24, wid * 0.22, -0.08, 0, Math.PI * 2);
        g.fill();
        g.restore();
      };

      // 6 根小枝，每根 8–11 片叶
      for (let b = 0; b < 6; b++) {
        const ang = (b / 6) * Math.PI * 2 + rnd() * 0.4;
        const bx = S * 0.5, by = S * 0.5;
        const len = S * (0.30 + rnd() * 0.08);
        const tx = bx + Math.cos(ang) * len, ty = by + Math.sin(ang) * len;
        g.strokeStyle = '#4a5f30';
        g.lineWidth = 2.2;
        g.beginPath(); g.moveTo(bx, by); g.lineTo(tx, ty); g.stroke();
        for (let i = 0; i < 9; i++) {
          const t = 0.18 + (i / 9) * 0.78;
          const px = bx + Math.cos(ang) * len * t;
          const py = by + Math.sin(ang) * len * t;
          const side = i % 2 ? 1 : -1;
          leaf(px, py, 34 + rnd() * 12, 15 + rnd() * 4, ang + side * (0.9 + rnd() * 0.5));
        }
      }

      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.anisotropy = 8;
      return t;
    }

    // 云杉针叶小枝：中性亮灰绿底色，细节颜色由顶点色乘出；针叶沿枝轴两侧/四周密排。
    function drawSpruceShoot(g, rnd, x0, y0, ang, shootLen, bend, needleLen, stemW, count) {
      const nx = -Math.sin(ang), ny = Math.cos(ang);
      const x1 = x0 + Math.cos(ang) * shootLen;
      const y1 = y0 + Math.sin(ang) * shootLen;
      const cx = (x0 + x1) * 0.5 + nx * bend;
      const cy = (y0 + y1) * 0.5 + ny * bend;
      const point = (t) => {
        const u = 1 - t;
        return {
          x: u * u * x0 + 2 * u * t * cx + t * t * x1,
          y: u * u * y0 + 2 * u * t * cy + t * t * y1,
        };
      };
      const tangent = (t) => Math.atan2(
        2 * (1 - t) * (cy - y0) + 2 * t * (y1 - cy),
        2 * (1 - t) * (cx - x0) + 2 * t * (x1 - cx),
      );
      for (let i = 0; i < count; i++) {
        const t = (i + 0.35) / count;
        const p = point(t);
        const ta = tangent(t);
        const taper = 1 - 0.62 * Math.pow(t, 1.2);
        for (const sgn of [-1, 1]) {
          const long = rnd() < 0.68;
          const spread = long ? 0.48 + 0.34 * rnd() : 0.78 + 0.30 * rnd();
          const a = ta + sgn * spread;
          const l = needleLen * taper * (long ? 0.86 + 0.26 * rnd() : 0.46 + 0.16 * rnd());
          const tx = p.x + Math.cos(a) * l;
          const ty = p.y + Math.sin(a) * l;
          const qx = p.x + Math.cos(ta) * l * 0.34 + Math.cos(a) * l * 0.34;
          const qy = p.y + Math.sin(ta) * l * 0.34 + Math.sin(a) * l * 0.34;
          const v = Math.round(226 + 28 * rnd());
          g.strokeStyle = `rgb(${v - 12},${v},${v - 14})`;
          g.lineWidth = 4.0 + 2.4 * rnd();
          g.beginPath();
          g.moveTo(p.x, p.y);
          g.quadraticCurveTo(qx, qy, tx, ty);
          g.stroke();
        }
      }
      // 木质叶枕 + 枝轴（略收细并柔化，减少远观露褐干感）
      g.strokeStyle = '#9c8f78';
      g.lineWidth = stemW * 0.72;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(x0, y0);
      g.quadraticCurveTo(cx, cy, x1, y1);
      g.stroke();
      g.fillStyle = 'rgba(78,68,54,0.42)';
      const dots = Math.max(8, Math.round(count * 0.30));
      for (let i = 0; i < dots; i++) {
        const p = point((i + 0.5) / dots);
        g.beginPath();
        g.arc(p.x, p.y, Math.max(1.1, stemW * 0.28), 0, Math.PI * 2);
        g.fill();
      }
      // 顶芽：几根短针顺梢
      for (let k = -2; k <= 2; k++) {
        const a = tangent(1) + k * 0.15;
        const l = needleLen * (0.42 - Math.abs(k) * 0.04);
        g.strokeStyle = '#eef6e8';
        g.lineWidth = 2.2;
        g.beginPath();
        g.moveTo(x1, y1);
        g.lineTo(x1 + Math.cos(a) * l, y1 + Math.sin(a) * l);
        g.stroke();
      }
    }

    // 云杉末级小枝针叶：只在最后一级细枝上单生、直线刚性、两片棱面（近四棱形）。
    // 针叶沿枝节稀疏排列（节距约 1.6 cm），主枝与侧枝保持无叶木质枝。
    function spruceBranchCurve(x0, y0, ang, len, bend) {
      const nx = -Math.sin(ang), ny = Math.cos(ang);
      const x1 = x0 + Math.cos(ang) * len;
      const y1 = y0 + Math.sin(ang) * len;
      const cx = (x0 + x1) / 2 + nx * bend;
      const cy = (y0 + y1) / 2 + ny * bend;
      return {
        x0, y0, x1, y1, cx, cy, ang, len,
        point(t) {
          const u = 1 - t;
          return {
            x: u * u * x0 + 2 * u * t * cx + t * t * x1,
            y: u * u * y0 + 2 * u * t * cy + t * t * y1,
          };
        },
        tangent(t) {
          return Math.atan2(
            2 * (1 - t) * (cy - y0) + 2 * t * (y1 - cy),
            2 * (1 - t) * (cx - x0) + 2 * t * (x1 - cx),
          );
        },
      };
    }

    function drawSpruceWood(g, curve, w0, w1, color, samples = 7, ox = 0, oy = 0) {
      g.strokeStyle = color;
      g.lineCap = 'round';
      for (let i = 1; i <= samples; i++) {
        const a = curve.point((i - 1) / samples);
        const b = curve.point(i / samples);
        const t = (i - 0.5) / samples;
        g.lineWidth = w0 + (w1 - w0) * t;
        g.beginPath();
        g.moveTo(a.x + ox, a.y + oy);
        g.lineTo(b.x + ox, b.y + oy);
        g.stroke();
      }
    }

    // 添加单根细直四棱针叶（基部→82% 等宽细直，末段 18% 骤然收尖），分明暗两片棱面写入批处理（每片 4 顶点 = 8 浮点）。
    function pushSpruceNeedle(light, dark, tone, x0, y0, dx, dy, len, hw) {
      const px = -dy, py = dx;
      const b0x = x0 + dx * len * 0.08, b0y = y0 + dy * len * 0.08;
      const sx = x0 + dx * len * 0.82, sy = y0 + dy * len * 0.82;
      const tx = x0 + dx * len, ty = y0 + dy * len;
      const bw = hw * 0.85;
      light[tone].push(x0, y0, b0x - px * bw, b0y - py * bw, sx - px * hw, sy - py * hw, tx, ty);
      dark[tone].push(x0, y0, tx, ty, sx + px * hw, sy + py * hw, b0x + px * bw, b0y + py * bw);
    }

    // 在小枝上按螺旋/放射排列添加单生、细直刚性、两片棱面（近四棱形）针叶，写入 light/dark 批处理。
    function addSpruceNeedles(light, dark, rnd, curve, needleLen, hwBase, spacing, frontOnly = false) {
      const steps = Math.max(4, Math.floor(curve.len / spacing));
      for (let i = 0; i < steps; i++) {
        if (!frontOnly) {
          // 两侧交错外展单生针叶：细直刚性、针间留清晰透空、先端锐尖
          for (const sgn of [-1, 1]) {
            const stagger = sgn > 0 ? 0.5 : 0;
            const t = Math.min(0.97, (i + 0.30 + stagger) / (steps + 0.35));
            const p = curve.point(t);
            const ta = curve.tangent(t);
            const baseTaper = t < 0.08 ? (0.76 + 0.24 * (t / 0.08)) : 1.0;
            const tipTaper = 1 - 0.48 * Math.pow(t, 1.5);
            const env = baseTaper * tipTaper;
            const forwardBias = 1 - 0.26 * t;
            const spread = (0.48 + 0.34 * rnd()) * forwardBias;
            const a = ta + sgn * spread;
            const l = needleLen * env * (0.88 + 0.22 * rnd());
            const hw = hwBase * (0.86 + 0.22 * rnd()) * (0.78 + 0.22 * env);
            const tone = t > 0.78 ? 2 : Math.min(2, Math.floor(rnd() * 3));
            pushSpruceNeedle(light, dark, tone, p.x, p.y, Math.cos(a), Math.sin(a), l, hw);
          }
        } else {
          // 朝前/朝上的螺旋针叶：适度稀疏，保留木质枝轴与叶枕清晰可读
          if (rnd() > 0.40) continue;
          const t = Math.min(0.96, (i + 0.45) / (steps + 0.20));
          const p = curve.point(t);
          const ta = curve.tangent(t);
          const env = 1 - 0.48 * Math.pow(t, 1.5);
          const sgn = (i % 2 ? 1 : -1);
          const spread = 0.14 + 0.24 * rnd();
          const a = ta + sgn * spread;
          const l = needleLen * env * (0.50 + 0.20 * rnd());
          const hw = hwBase * (0.82 + 0.20 * rnd());
          const tone = Math.min(2, 1 + Math.floor(rnd() * 2));
          pushSpruceNeedle(light, dark, tone, p.x, p.y, Math.cos(a), Math.sin(a), l, hw);
        }
      }
    }

    // 绘制单根云杉带叶小枝：背/侧针叶 → 木质枝轴与叶枕 → 朝前螺旋针叶 → 顶芽与梢针。
    function drawSpruceBranchlet(g, rnd, curve, needleLen, hwBase, stemW0, stemW1, spacing, wood, tones) {
      const backL = [[], [], []], backD = [[], [], []];
      const frontL = [[], [], []], frontD = [[], [], []];
      addSpruceNeedles(backL, backD, rnd, curve, needleLen, hwBase, spacing, false);
      fillSpruceNeedles(g, backL, backD, tones);
      // 木质枝轴 + 叶枕（pulvini）：随小枝粗细等比缩放，避免细小枝上出现粗糙褐斑
      drawSpruceWood(g, curve, stemW0, stemW1, wood, 8);
      if (needleLen >= 24) {
        const pulvinusCount = Math.max(6, Math.floor(curve.len / (spacing * 1.15)));
        g.fillStyle = 'rgba(84, 67, 48, 0.70)';
        for (let i = 0; i < pulvinusCount; i++) {
          const t = (i + 0.4) / pulvinusCount;
          const p = curve.point(t);
          const ta = curve.tangent(t);
          const nx = -Math.sin(ta), ny = Math.cos(ta);
          const w = (stemW0 + (stemW1 - stemW0) * t) * 0.42;
          const sgn = i % 2 ? 1 : -1;
          g.beginPath();
          g.arc(p.x + nx * sgn * w, p.y + ny * sgn * w, Math.max(0.5, w * 0.65), 0, Math.PI * 2);
          g.fill();
        }
      }
      // 朝前螺旋针叶（适度稀疏，让木质枝轴与叶枕清晰可读）
      addSpruceNeedles(frontL, frontD, rnd, curve, needleLen, hwBase, spacing * 1.35, true);
      fillSpruceNeedles(g, frontL, frontD, tones);
      // 顶芽 + 顺梢短针
      const tip = curve.point(1);
      const ta = curve.tangent(1);
      const budL = [[], [], []], budD = [[], [], []];
      for (let k = -2; k <= 2; k++) {
        const a = ta + k * 0.22;
        const l = needleLen * (0.42 - Math.abs(k) * 0.045);
        pushSpruceNeedle(budL, budD, 2, tip.x, tip.y, Math.cos(a), Math.sin(a), l, hwBase * 0.85);
      }
      fillSpruceNeedles(g, budL, budD, tones);
      g.fillStyle = '#a86e3e';
      const budRx = Math.max(1.2, stemW1 * 1.15);
      const budRy = Math.max(0.8, stemW1 * 0.72);
      g.beginPath();
      g.ellipse(tip.x + Math.cos(ta) * budRx * 0.65, tip.y + Math.sin(ta) * budRx * 0.65, budRx, budRy, ta, 0, Math.PI * 2);
      g.fill();
    }

    function fillSpruceNeedles(g, light, dark, tones) {
      for (let k = 0; k < tones.length; k++) {
        const v = tones[k];
        g.fillStyle = `rgb(${v - 14},${v},${v - 10})`;
        g.beginPath();
        const lm = light[k];
        for (let i = 0; i < lm.length; i += 8) {
          g.moveTo(lm[i], lm[i + 1]);
          g.lineTo(lm[i + 2], lm[i + 3]);
          g.lineTo(lm[i + 4], lm[i + 5]);
          g.lineTo(lm[i + 6], lm[i + 7]);
          g.closePath();
        }
        g.fill();
        const d = Math.round(v * 0.82);
        g.fillStyle = `rgb(${d - 10},${d},${d - 8})`;
        g.beginPath();
        const dm = dark[k];
        for (let i = 0; i < dm.length; i += 8) {
          g.moveTo(dm[i], dm[i + 1]);
          g.lineTo(dm[i + 2], dm[i + 3]);
          g.lineTo(dm[i + 4], dm[i + 5]);
          g.lineTo(dm[i + 6], dm[i + 7]);
          g.closePath();
        }
        g.fill();
      }
    }

    // 截取曲线末段 [tStart, 1] 作为末级带叶顶梢，确保分叉区以下保持光秃木质枝。
    function spruceCurveTail(curve, tStart) {
      const p0 = curve.point(tStart);
      const p1 = curve.point(1);
      const mid = curve.point((tStart + 1) * 0.5);
      const cx = 2 * mid.x - 0.5 * (p0.x + p1.x);
      const cy = 2 * mid.y - 0.5 * (p0.y + p1.y);
      const len = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      const ang = Math.atan2(p1.y - p0.y, p1.x - p0.x);
      return {
        x0: p0.x, y0: p0.y, x1: p1.x, y1: p1.y, cx, cy, ang, len,
        point(t) {
          const u = 1 - t;
          return {
            x: u * u * p0.x + 2 * u * t * cx + t * t * p1.x,
            y: u * u * p0.y + 2 * u * t * cy + t * t * p1.y,
          };
        },
        tangent(t) {
          return Math.atan2(
            2 * (1 - t) * (cy - p0.y) + 2 * t * (p1.y - cy),
            2 * (1 - t) * (cx - p0.x) + 2 * t * (p1.x - cx),
          );
        },
      };
    }

    // 绘制严格分层的云杉枝簇：主轴与有子分叉的二级枝均为光秃木质枝，针叶只着生在最末级小枝（绝不“叶上长叶”）。
    function drawSpruceMultiSprig(g, rnd, mainCurve, sideSpecs, needleLen, hwBase, spacing, w0, w1, wood, tones) {
      const barkWood = '#7d6146';
      // 1. 先画光秃木质主轴（整根主轴仅最顶梢未分叉段着叶）
      drawSpruceWood(g, mainCurve, w0, w1, barkWood, 10);
      let maxSideT = 0.72;
      for (const sd of sideSpecs) {
        if (sd.t > maxSideT) maxSideT = sd.t;
        const base = mainCurve.point(sd.t);
        const ta = mainCurve.tangent(sd.t);
        const sideCurve = spruceBranchCurve(base.x, base.y, ta + sd.sgn * sd.spread, sd.len, sd.bend);
        if (sd.sub && sd.sub.length > 0) {
          // 有子分叉的二级枝：保持光秃木质枝，仅子枝（末级）与二级枝最末梢段着叶
          drawSpruceWood(g, sideCurve, w0 * 0.58, w1 * 0.78, barkWood, 6);
          let maxSubT = 0.65;
          for (const sub of sd.sub) {
            if (sub.t > maxSubT) maxSubT = sub.t;
            const sb = sideCurve.point(sub.t);
            const sta = sideCurve.tangent(sub.t);
            const subCurve = spruceBranchCurve(sb.x, sb.y, sta + sub.sgn * sub.spread, sub.len, sub.bend);
            drawSpruceBranchlet(g, rnd, subCurve, needleLen, hwBase, w0 * 0.36, w1 * 0.56, spacing, wood, tones);
          }
          const sideTail = spruceCurveTail(sideCurve, Math.min(0.86, maxSubT));
          if (sideTail.len > 14) {
            drawSpruceBranchlet(g, rnd, sideTail, needleLen, hwBase, w0 * 0.38, w1 * 0.56, spacing, wood, tones);
          }
        } else {
          // 无子分叉：本身就是末级小枝，直接着生针叶
          drawSpruceBranchlet(g, rnd, sideCurve, needleLen, hwBase, w0 * 0.48, w1 * 0.68, spacing, wood, tones);
        }
      }
      // 主轴最顶梢（最后一个侧枝分叉点之后）作为末级顶梢着叶
      const mainTail = spruceCurveTail(mainCurve, Math.min(0.86, maxSideT));
      if (mainTail.len > 14) {
        drawSpruceBranchlet(g, rnd, mainTail, needleLen * 1.04, hwBase * 1.04, w0 * 0.48, w1 * 0.68, spacing, wood, tones);
      }
    }

    /** 云杉多尺度 sprig 图集：2048² 2×2 四格（每格严格 1:1 单格映射、透明自然外缘，按卡片尺寸分档保证世界针长 1–2 cm）：
     *  - 格 0（小卡 ≤0.235 m / 特写）：单轴瓶刷小枝，needleLen = 46/512 → 0.14–0.235 m 卡对应 1.26–2.11 cm 针叶
     *  - 格 1/2（中卡 0.235–0.50 m）：光秃木质主轴 + 两侧末级带叶小枝，needleLen = 21/512 → 0.96–2.05 cm 针叶
     *  - 格 3（大卡 0.50–0.92 m）：光秃木质一/二级枝 + 末级带叶小枝，needleLen = 11.5/512 → 1.12–2.07 cm 针叶
     */
    function makeSpruceSprig() {
      const W = 2048, H = 2048, CELL = 1024, SCALE = 2;
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      const g = c.getContext('2d');
      g.clearRect(0, 0, W, H);
      const wood = '#a87d4f';
      const tones = [232, 244, 254];
      for (let cell = 0; cell < 4; cell++) {
        const ox = (cell % 2) * CELL, oy = Math.floor(cell / 2) * CELL;
        let rs = (0x51ed270b ^ Math.imul(cell + 1, 0x9e3779b1)) >>> 0;
        const rnd = () => {
          rs = (rs + 0x6d2b79f5) | 0;
          let t = rs; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
          return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
        g.save();
        g.translate(ox, oy);
        g.scale(SCALE, SCALE);
        g.beginPath();
        g.rect(4, 4, 504, 504);
        g.clip();
        if (cell === 0) {
          // 格 0：小卡与特写档（单轴瓶刷小枝，needleLen = 46 px / 512）
          const mainCurve = spruceBranchCurve(256, 494, -Math.PI / 2, 444, 4);
          drawSpruceBranchlet(g, rnd, mainCurve, 46, 2.3, 8.6, 3.2, 9.6, wood, tones);
        } else if (cell === 1 || cell === 2) {
          // 格 1/2：中卡档（光秃木质主轴 + 两侧密排纯末级带叶小枝，不再二次分叉）
          const flip = cell === 1 ? 1 : -1;
          const mainCurve = spruceBranchCurve(256, 496, -Math.PI / 2 + flip * 0.025, 442, -flip * 10);
          const sideSpecs = [];
          const pairs = 9;
          for (let k = 0; k < pairs; k++) {
            const f = k / (pairs - 1);
            const lenBase = 158 * (1 - 0.56 * Math.pow(f, 1.15));
            const spreadBase = 0.68 - 0.24 * f;
            sideSpecs.push({ t: 0.08 + f * 0.76, sgn: -flip, spread: spreadBase, len: lenBase * (0.94 + 0.12 * rnd()), bend: -flip * (7 - 4 * f) });
            sideSpecs.push({ t: 0.12 + f * 0.74, sgn: flip, spread: spreadBase - 0.03, len: lenBase * (0.94 + 0.12 * rnd()), bend: flip * (7 - 4 * f) });
          }
          drawSpruceMultiSprig(g, rnd, mainCurve, sideSpecs, 21, 1.15, 4.4, 4.6, 1.6, wood, tones);
        } else {
          // 格 3：大卡档（光秃木质主轴与二级侧枝 + 密排末级带叶小枝，严格不“叶上长叶”）
          const mainCurve = spruceBranchCurve(256, 496, -Math.PI / 2, 452, -6);
          const sideSpecs = [];
          const pairs = 8;
          for (let k = 0; k < pairs; k++) {
            const f = k / (pairs - 1);
            const lenBase = 186 * (1 - 0.64 * Math.pow(f, 1.1));
            const spreadBase = 0.72 - 0.28 * f;
            const makeSubs = (sgn) => {
              if (f > 0.76) return undefined;
              const nSub = f < 0.35 ? 5 : f < 0.60 ? 4 : 2;
              const subs = [];
              for (let j = 0; j < nSub; j++) {
                const sf = j / Math.max(1, nSub - 1);
                const subSgn = j % 2 === 0 ? -sgn : sgn;
                subs.push({
                  t: 0.16 + sf * 0.64,
                  sgn: subSgn,
                  spread: 0.52 - 0.10 * sf,
                  len: (78 - 28 * f) * (1 - 0.42 * sf),
                  bend: subSgn * 3,
                });
              }
              return subs;
            };
            sideSpecs.push({ t: 0.07 + f * 0.78, sgn: -1, spread: spreadBase, len: lenBase, bend: -(9 - 6 * f), sub: makeSubs(-1) });
            sideSpecs.push({ t: 0.11 + f * 0.76, sgn: 1, spread: spreadBase - 0.02, len: lenBase * 1.02, bend: (9 - 6 * f), sub: makeSubs(1) });
          }
          drawSpruceMultiSprig(g, rnd, mainCurve, sideSpecs, 11.5, 0.78, 3.0, 4.0, 1.4, wood, tones);
        }
        g.restore();
      }
      const tex = toMipmapAlphaTexture(g, W, H, 236, 246, 236);
      tex.anisotropy = 16;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      return tex;
    }

    function makeSpruceBarkAtlas() {
      const W = 1024, H = 1024;
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      const g = c.getContext('2d');
      g.clearRect(0, 0, W, H);
      let rs = 0x71c0ffee;
      const rnd = () => {
        rs = (rs + 0x6d2b79f5) | 0;
        let t = rs; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      const BW = 768;
      g.save();
      g.beginPath();
      g.rect(0, 0, BW, H);
      g.clip();
      g.fillStyle = '#cdbba5';
      g.fillRect(0, 0, BW, H);
      // 大鳞片块：明暗叠瓦，横向 wrap 保持左右接缝连续
      for (let i = 0; i < 560; i++) {
        const cx = rnd() * BW, cy = rnd() * H;
        const rx = 8 + rnd() * 17, ry = 10 + rnd() * 26;
        const dark = rnd() < 0.52;
        const base = dark ? [92 + rnd() * 26, 77 + rnd() * 22, 62 + rnd() * 18, 0.25 + rnd() * 0.25]
          : [224 + rnd() * 20, 208 + rnd() * 18, 186 + rnd() * 16, 0.18 + rnd() * 0.18];
        const pts = [];
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2 + (rnd() - 0.5) * 0.22;
          const rr = 0.72 + rnd() * 0.34;
          pts.push([cx + Math.cos(a) * rx * rr, cy + Math.sin(a) * ry * rr]);
        }
        for (const dx of [-BW, 0, BW]) {
          g.fillStyle = `rgba(${base[0] | 0},${base[1] | 0},${base[2] | 0},${base[3]})`;
          g.beginPath();
          pts.forEach(([x, y], j) => (j ? g.lineTo(x + dx, y) : g.moveTo(x + dx, y)));
          g.closePath();
          g.fill();
          g.strokeStyle = 'rgba(72,58,46,0.32)';
          g.lineWidth = 1.4;
          g.stroke();
          g.strokeStyle = 'rgba(245,232,211,0.22)';
          g.lineWidth = 1.1;
          g.beginPath();
          g.moveTo(pts[0][0] + dx, pts[0][1] - 4);
          g.lineTo(pts[7][0] + dx, pts[7][1] - 4);
          g.stroke();
        }
      }
      // 纵向浅裂与横向断口
      for (let i = 0; i < 190; i++) {
        const x0 = rnd() * BW, y0 = rnd() * H, len = 28 + rnd() * 110;
        g.strokeStyle = `rgba(65,52,42,${0.26 + rnd() * 0.3})`;
        g.lineWidth = 0.9 + rnd() * 2.0;
        for (const dx of [-BW, 0, BW]) {
          g.beginPath();
          let x = x0 + dx, y = y0;
          g.moveTo(x, y);
          const steps = 5 + (rnd() * 4 | 0);
          for (let k = 0; k < steps; k++) {
            x += (rnd() - 0.5) * 12;
            y += len / steps;
            g.lineTo(x, y);
          }
          g.stroke();
        }
      }
      for (let i = 0; i < 420; i++) {
        const x = rnd() * BW, y = rnd() * H, len = 4 + rnd() * 14;
        g.strokeStyle = `rgba(75,62,50,${0.16 + rnd() * 0.22})`;
        g.lineWidth = 0.8 + rnd() * 1.0;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + len, y + (rnd() - 0.5) * 5);
        g.stroke();
      }
      g.restore();
      // 右侧球果种鳞：上绿下红褐，外圈留安全边
      const drawConeCell = (y0, base, dark, light) => {
        g.fillStyle = base;
        g.fillRect(772, y0 + 4, 248, 504);
        const rows = 15, cols = 8;
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const x = 772 + (c + (r % 2 ? 0.5 : 0)) * (248 / cols);
            const y = y0 + 10 + r * (492 / rows);
            const rx = 19 + (r % 3), ry = 24;
            g.fillStyle = dark;
            g.beginPath();
            g.ellipse(x, y + 4, rx, ry, 0, 0, Math.PI * 2);
            g.fill();
            g.fillStyle = light;
            g.beginPath();
            g.ellipse(x - 2, y - 2, rx * 0.78, ry * 0.78, 0, 0, Math.PI * 2);
            g.fill();
            g.strokeStyle = 'rgba(60,48,34,0.36)';
            g.lineWidth = 1.1;
            g.beginPath();
            g.arc(x, y + 2, rx * 0.9, 0.15 * Math.PI, 0.85 * Math.PI);
            g.stroke();
          }
        }
        g.strokeStyle = 'rgba(38,30,22,0.35)';
        g.lineWidth = 5;
        g.strokeRect(774, y0 + 6, 244, 500);
      };
      drawConeCell(0, '#9fa978', 'rgba(98,112,74,0.72)', 'rgba(196,204,148,0.82)');
      drawConeCell(512, '#b08258', 'rgba(104,70,44,0.72)', 'rgba(212,164,112,0.85)');
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.anisotropy = 8;
      return tex;
    }

    /** 云杉 L1/L2 水平枝蓬图：基部宽厚遮干、两侧密布多束短枝与自然边缘锯齿，alpha 饱满。 */
    function makeSpruceBough() {
      const W = 512, H = 256;
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      const g = c.getContext('2d');
      g.clearRect(0, 0, W, H);
      let rs = 0x0b0b5e11;
      const rnd = () => {
        rs = (rs + 0x6d2b79f5) | 0;
        let t = rs; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      const x0 = 6, y0 = 128, len = 492;
      // 12 对饱满侧枝，基部加宽覆盖主干，向梢自然收尖成羽状云杉枝蓬
      for (let k = 0; k < 12; k++) {
        const t = 0.04 + (k / 11) * 0.84;
        const px = x0 + len * t;
        const py = y0 + Math.sin(t * 5.2) * 6;
        const env = t < 0.22 ? (0.82 + 0.18 * (t / 0.22)) : (1 - 0.56 * Math.pow((t - 0.22) / 0.78, 1.15));
        for (const sgn of [-1, 1]) {
          const a = sgn * (0.56 + 0.24 * rnd()) + (rnd() - 0.5) * 0.10;
          const sl = (94 + rnd() * 34) * env;
          drawSpruceShoot(g, rnd, px, py, a, sl, sgn * (3 + rnd() * 9), 30 + rnd() * 8, 2.4, 28 + (rnd() * 10 | 0));
        }
      }
      // 基部补充厚实短枝垫，避免主干两侧出现透缝
      for (let k = 0; k < 3; k++) {
        const px = 14 + k * 24;
        for (const sgn of [-1, 1]) {
          drawSpruceShoot(g, rnd, px, y0, sgn * (1.12 + 0.16 * rnd()), 78 + rnd() * 20, sgn * 4, 28, 2.2, 24);
        }
      }
      drawSpruceShoot(g, rnd, x0, y0, -0.02, len, 8, 40, 3.6, 110);
      const tex = toMipmapAlphaTexture(g, W, H, 232, 246, 232);
      tex.anisotropy = 8;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      return tex;
    }

    /** 桦树皮：银白纸状树皮 + 标志性深黑菱形裂斑 + 细密横纹皮孔，首尾无缝平铺 */
    function makeBirchBark() {
      const W = 512, H = 1024;
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      const g = c.getContext('2d');
      g.fillStyle = '#edeae0'; g.fillRect(0, 0, W, H);
      let rs = 0x1f2e3d4c;
      const rnd = () => { rs = (rs * 1664525 + 1013904223) >>> 0; return rs / 4294967296; };
      const wrapDraw = (fn) => {
        for (const dx of [-W, 0, W]) {
          for (const dy of [-H, 0, H]) {
            fn(dx, dy);
          }
        }
      };
      // 淡米灰/浅灰纸状剥落带
      for (let i = 0; i < 36; i++) {
        const x = rnd() * W, y = rnd() * H, r = 24 + rnd() * 64;
        const ry = r * (0.20 + rnd() * 0.25), rot = (rnd() - 0.5) * 0.22;
        g.fillStyle = `rgba(${200 + (rnd() * 24 | 0)},${195 + (rnd() * 24 | 0)},${183 + (rnd() * 22 | 0)},${0.14 + rnd() * 0.16})`;
        wrapDraw((dx, dy) => {
          g.beginPath(); g.ellipse(x + dx, y + dy, r, ry, rot, 0, Math.PI * 2); g.fill();
        });
      }
      // 标志性深黑粗糙菱形/眼状裂斑（白皮带黑斑：白桦主干特写与远观辨识核心）
      for (let i = 0; i < 14; i++) {
        const cx = rnd() * W, cy = rnd() * H;
        const rx = 18 + rnd() * 34;
        const ry = 14 + rnd() * 26;
        const pts = [];
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2;
          const pinch = 0.68 + 0.38 * Math.abs(Math.cos(a)) + (rnd() - 0.5) * 0.28;
          pts.push([Math.cos(a) * rx * pinch, Math.sin(a) * ry * pinch]);
        }
        wrapDraw((dx, dy) => {
          g.save();
          g.translate(cx + dx, cy + dy);
          // 粗糙浅黑外缘
          g.fillStyle = 'rgba(58,52,46,0.88)';
          g.beginPath();
          g.moveTo(pts[0][0] * 1.15, pts[0][1] * 1.15);
          for (let k = 1; k < pts.length; k++) g.lineTo(pts[k][0] * 1.15, pts[k][1] * 1.15);
          g.closePath();
          g.fill();
          // 深炭黑裂芯
          g.fillStyle = 'rgba(24,21,18,0.92)';
          g.beginPath();
          g.moveTo(pts[0][0] * 0.72, pts[0][1] * 0.72);
          for (let k = 1; k < pts.length; k++) g.lineTo(pts[k][0] * 0.72, pts[k][1] * 0.72);
          g.closePath();
          g.fill();
          // 裂斑内横向脆纹亮边
          g.strokeStyle = 'rgba(218,210,196,0.35)';
          g.lineWidth = 1.4;
          g.beginPath();
          g.moveTo(-rx * 0.55, -ry * 0.15); g.lineTo(rx * 0.45, -ry * 0.10);
          g.moveTo(-rx * 0.35, ry * 0.22); g.lineTo(rx * 0.55, ry * 0.18);
          g.stroke();
          g.restore();
        });
      }
      // 深色横向长皮孔
      for (let i = 0; i < 95; i++) {
        const y = rnd() * H, x = rnd() * W, w = 16 + rnd() * 54, h = 2.0 + rnd() * 2.8;
        g.fillStyle = `rgba(34,30,25,${0.62 + rnd() * 0.30})`;
        wrapDraw((dx, dy) => {
          g.beginPath(); g.ellipse(x + dx, y + dy, w * 0.5, h * 0.5, 0, 0, Math.PI * 2); g.fill();
        });
      }
      // 细横向剥皮卷纹
      for (let i = 0; i < 42; i++) {
        const y = rnd() * H, x = rnd() * W, w = 28 + rnd() * 68;
        g.strokeStyle = `rgba(92,84,74,${0.22 + rnd() * 0.22})`;
        g.lineWidth = 1.1 + rnd() * 1.1;
        wrapDraw((dx, dy) => {
          g.beginPath();
          g.moveTo(x + dx - w * 0.5, y + dy);
          g.quadraticCurveTo(x + dx, y + dy + (rnd() - 0.5) * 4, x + dx + w * 0.5, y + dy);
          g.stroke();
        });
      }
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(1, 1);
      t.anisotropy = 8;
      return t;
    }

    /** 垂枝白桦 4 列垂梢叶图集：细弱垂枝 + 稀疏互生三角状锯齿白桦小叶（大块留白透光，浅中性高亮底） */
    function makeBirchLeaf() {
      const LANES = 4;
      const LW = 256;
      const W = LANES * LW;
      const H = 1024;
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      const g = c.getContext('2d');
      g.clearRect(0, 0, W, H);
      g.lineCap = 'round';
      g.lineJoin = 'round';

      let rs = 0x3b72f4a9;
      const lrnd = () => { rs = (rs * 1664525 + 1013904223) >>> 0; return rs / 4294967296; };

      // 单片白桦三角状卵形锯齿叶（从叶柄起端 bx,by 沿 ang 伸出，含叶柄、锐尖与双锯齿）
      function drawTwigLeaf(bx, by, ang, len, wid, bright = 1) {
        g.save();
        g.translate(bx, by);
        g.rotate(ang);
        const pet = len * 0.22;
        g.strokeStyle = '#9aa07d';
        g.lineWidth = Math.max(1.4, len * 0.028);
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(pet, 0);
        g.stroke();

        // 叶片沿着局部 +X 展开（x = pet 到 x = pet + bladeLen）
        const bLen = len * 0.78;
        const steps = 16;
        g.beginPath();
        g.moveTo(pet + bLen, 0);
        for (let i = steps; i >= 0; i--) {
          const t = i / steps; // 0=叶基(宽), 1=叶尖(锐)
          const x = pet + bLen * t;
          // 白桦叶基阔楔/平截，1/3处最宽，渐窄至尾状锐尖
          const env = t < 0.22 ? Math.pow(t / 0.22, 0.55) : Math.pow(Math.max(0, 1 - (t - 0.22) / 0.78), 1.15);
          const saw = 1 + 0.13 * Math.sin(t * Math.PI * 10);
          g.lineTo(x, -wid * 0.5 * env * saw);
        }
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const x = pet + bLen * t;
          const env = t < 0.22 ? Math.pow(t / 0.22, 0.55) : Math.pow(Math.max(0, 1 - (t - 0.22) / 0.78), 1.15);
          const saw = 1 + 0.13 * Math.sin(t * Math.PI * 10 + 0.8);
          g.lineTo(x, wid * 0.5 * env * saw);
        }
        g.closePath();

        const r1 = Math.min(255, Math.round(252 * bright));
        const g1 = Math.min(255, Math.round(255 * bright));
        const b1 = Math.min(255, Math.round(238 * bright));
        const r0 = Math.min(255, Math.round(228 * bright));
        const g0 = Math.min(255, Math.round(240 * bright));
        const b0 = Math.min(255, Math.round(206 * bright));
        const grad = g.createLinearGradient(pet, -wid * 0.4, pet + bLen, wid * 0.4);
        grad.addColorStop(0, `rgb(${r0},${g0},${b0})`);
        grad.addColorStop(0.55, `rgb(${r1},${g1},${b1})`);
        grad.addColorStop(1, '#ffffff');
        g.fillStyle = grad;
        g.fill();

        // 主脉与斜出侧脉
        g.strokeStyle = 'rgba(255,255,245,0.72)';
        g.lineWidth = Math.max(0.9, len * 0.018);
        g.beginPath();
        g.moveTo(pet + 1, 0);
        g.lineTo(pet + bLen * 0.90, 0);
        g.stroke();
        g.lineWidth = Math.max(0.7, len * 0.011);
        for (let k = 1; k <= 4; k++) {
          const t = 0.16 + k * 0.17;
          const vx = pet + bLen * t;
          const vy = wid * 0.36 * (t < 0.22 ? 0.9 : Math.pow(1 - (t - 0.22) / 0.78, 1.15));
          g.beginPath(); g.moveTo(vx, 0); g.lineTo(vx + bLen * 0.10, -vy); g.stroke();
          g.beginPath(); g.moveTo(vx, 0); g.lineTo(vx + bLen * 0.10, vy); g.stroke();
        }
        g.restore();
      }

      for (let col = 0; col < LANES; col++) {
        const cx = col * LW + LW * 0.5;
        const phase = lrnd() * Math.PI * 2;
        const phase2 = lrnd() * Math.PI * 2;
        const clampX = (x) => Math.max(col * LW + 46, Math.min((col + 1) * LW - 46, x));
        const stemX = (y) => clampX(cx + Math.sin(y * 0.0052 + phase) * 14 + Math.sin(y * 0.013 + phase2) * 5);

        // 主垂枝：从顶部 y=0 起平滑垂落到 endY=955，保持顶端连接木质枝不悬空
        const endY = H - 68;
        g.strokeStyle = '#bcb492';
        for (let y = 0; y < endY; y += 20) {
          const y2 = Math.min(endY, y + 20);
          const u = y / endY;
          g.lineWidth = 4.2 - 2.6 * u;
          g.beginPath();
          g.moveTo(stemX(y), y);
          g.lineTo(stemX(y2), y2);
          g.stroke();
        }

        // 2 根从主垂枝斜分出的纤细副垂枝
        const forks = [
          { y0: 145 + lrnd() * 60, side: col % 2 === 0 ? -1 : 1, dy: 300 + lrnd() * 70, dx: 44 + lrnd() * 14 },
          { y0: 410 + lrnd() * 80, side: col % 2 === 0 ? 1 : -1, dy: 280 + lrnd() * 70, dx: 40 + lrnd() * 14 },
        ];
        for (const fk of forks) {
          const pts = [];
          const steps = 10;
          const sx0 = stemX(fk.y0);
          for (let i = 0; i <= steps; i++) {
            const t = i / steps;
            const px = clampX(sx0 + fk.side * fk.dx * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.52));
            const py = fk.y0 + fk.dy * t;
            pts.push([px, py]);
          }
          g.strokeStyle = '#c4bc9a';
          g.lineWidth = 2.0;
          g.beginPath();
          g.moveTo(pts[0][0], pts[0][1]);
          for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
          g.stroke();

          // 副垂枝沿线稀疏互生小叶
          let fs = fk.side;
          for (let i = 1; i < pts.length; i += 1) {
            if (i % 2 === 0 && lrnd() < 0.35) continue;
            const [px, py] = pts[i];
            const tipS = 1 - 0.36 * (i / steps);
            const ang = Math.PI * 0.5 - fs * (0.45 + lrnd() * 0.42);
            const len = (48 + lrnd() * 18) * tipS;
            drawTwigLeaf(px, py, ang, len, len * (0.68 + lrnd() * 0.10), 0.90 + lrnd() * 0.10);
            fs = -fs;
          }
        }

        // 主垂枝两侧稀疏互生白桦三角小叶（间距拉大到 42..64 px，留足透光空隙）
        let y = 26 + lrnd() * 24;
        let side = col % 2 === 0 ? 1 : -1;
        while (y < endY - 18) {
          const tipT = Math.max(0, (y - (endY - 220)) / 220);
          const scale = 1 - 0.38 * tipT;
          const sx = stemX(y);
          const ang = Math.PI * 0.5 - side * (0.48 + lrnd() * 0.44) * (1 - 0.45 * tipT);
          const len = (54 + lrnd() * 20) * scale;
          const wid = len * (0.70 + lrnd() * 0.12);
          drawTwigLeaf(sx, y, ang, len, wid, 0.92 + lrnd() * 0.08);
          side = -side;
          y += 42 + lrnd() * 22;
        }
        // 末梢顶叶与一对细花序/嫩尖
        drawTwigLeaf(stemX(endY), endY - 4, Math.PI * 0.5 + (lrnd() - 0.5) * 0.16, 44, 29, 0.98);
      }

      return toMipmapAlphaTexture(g, W, H, 238, 250, 218);
    }

    /** 棕榈干：深色叶鞘纤维 + 断续、不等距的旧叶基痕迹 */
    function makePalmBark() {
      const W = 256, H = 512;
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      const g = c.getContext('2d');
      g.fillStyle = '#6b4a30'; g.fillRect(0, 0, W, H);
      let rs = 0x2f6e4a11;
      const rnd = () => { rs = (rs * 1664525 + 1013904223) >>> 0; return rs / 4294967296; };
      // 纵向纤维
      for (let i = 0; i < 280; i++) {
        const x = rnd() * W, w = 1 + rnd() * 4;
        g.strokeStyle = `rgba(${58 + rnd() * 62 | 0},${38 + rnd() * 47 | 0},${20 + rnd() * 35 | 0},${0.32 + rnd() * 0.56})`;
        g.lineWidth = w;
        g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 6, H * 0.3, x - 5, H * 0.7, x + 2, H); g.stroke();
      }
      // 断续、疏密不均的旧叶基痕迹：保留干的节段信息，但不形成等距浅色环带。
      for (let y = 18; y < H; y += 30 + rnd() * 34) {
        g.strokeStyle = 'rgba(48,30,18,.55)'; g.lineWidth = 2 + rnd() * 3;
        g.beginPath();
        let x = 0;
        g.moveTo(0, y + rnd() * 5);
        while (x < W) {
          x += 9 + rnd() * 17;
          g.lineTo(x, y + (rnd() - 0.5) * 9);
        }
        g.stroke();
      }
      // 交错纤维束与叶基残片，颜色和长度有变化。
      for (let i = 0; i < 100; i++) {
        const x = rnd() * W, y = rnd() * H;
        g.strokeStyle = `rgba(${110 + rnd() * 80 | 0},${78 + rnd() * 62 | 0},${45 + rnd() * 50 | 0},${0.3 + rnd() * 0.48})`;
        g.lineWidth = 1 + rnd() * 2;
        for (let k = 0; k < 4; k++) {
          g.beginPath(); g.moveTo(x + k * 2, y); g.lineTo(x + k * 2 + (rnd() - 0.5) * 12, y + 28 + rnd() * 30); g.stroke();
        }
      }
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(1, 1);
      t.anisotropy = 8;
      return t;
    }

    /** 槟榔干：灰褐平滑树皮 + 等距环状叶痕（参考图 ①） */
    function makeArecaBark() {
      const W = 256, H = 512;
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      const g = c.getContext('2d');
      g.fillStyle = '#8a7863'; g.fillRect(0, 0, W, H);
      let rs = 0x51c3a711;
      const rnd = () => { rs = (rs * 1664525 + 1013904223) >>> 0; return rs / 4294967296; };
      // 细纵纹：灰褐、平滑，不做棕榈式的粗纤维
      for (let i = 0; i < 120; i++) {
        const x = rnd() * W;
        g.strokeStyle = `rgba(${70 + rnd() * 45 | 0},${58 + rnd() * 40 | 0},${46 + rnd() * 35 | 0},${0.18 + rnd() * 0.28})`;
        g.lineWidth = 0.6 + rnd() * 1.4;
        g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 3, H * 0.4, x - 3, H * 0.7, x + 1, H); g.stroke();
      }
      // 环状叶痕：暗线 + 浅色边，近似等距
      for (let y = 20; y < H; y += 40 + rnd() * 6) {
        g.strokeStyle = 'rgba(60,45,32,.55)'; g.lineWidth = 5;
        g.beginPath(); g.moveTo(0, y); g.lineTo(W, y + (rnd() - 0.5) * 3); g.stroke();
        g.strokeStyle = 'rgba(196,178,150,.32)'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(0, y + 4); g.lineTo(W, y + 4 + (rnd() - 0.5) * 3); g.stroke();
      }
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(1, 1);
      t.anisotropy = 8;
      return t;
    }

    /** 棕榈叶：羽状复叶（pinnate frond），一根弯曲叶轴 + 两侧窄裂片。
     *  参考棕榈树的常见形态：长 2–6 m、裂片狭长、整叶拱形下垂。 */
    function makePalmLeaf() {
      const W = 512, H = 512;
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      const g = c.getContext('2d');
      g.clearRect(0, 0, W, H);
      g.lineCap = 'round';
      g.lineJoin = 'round';

      // 叶轴：底部叶柄 → 顶部，带轻微 S 弯
      const cx = W * 0.5;
      const baseY = H * 0.96;
      const topY = H * 0.06;
      const rachisX = (t) => cx + Math.sin(t * Math.PI * 1.15 + 0.25) * W * 0.045;
      g.strokeStyle = '#6d5a34';
      g.lineWidth = 8;
      g.beginPath();
      g.moveTo(cx, baseY);
      for (let i = 1; i <= 20; i++) {
        const t = i / 20;
        g.lineTo(rachisX(t), baseY + (topY - baseY) * t);
      }
      g.stroke();

      // 两侧裂片：中段最长，基部和梢部收短；交替略错位，避免规则梯子
      const pairs = 30;
      for (let i = 0; i < pairs; i++) {
        const t = 0.06 + (i / (pairs - 1)) * 0.88;
        const y = baseY + (topY - baseY) * t;
        const x = rachisX(t);
        const env = Math.sin(Math.PI * Math.min(1, Math.max(0, (t - 0.02) / 0.96)));
        const len = W * (0.16 + 0.16 * env) * (0.88 + 0.12 * Math.sin(i * 1.7));
        for (const side of [-1, 1]) {
          const lift = 0.38 + 0.18 * env;     // 裂片向上斜伸
          const tipX = x + side * len * Math.cos(lift);
          const tipY = y - len * Math.sin(lift) - len * 0.08;
          const midX = x + side * len * 0.52 * Math.cos(lift);
          const midY = y - len * 0.52 * Math.sin(lift) + len * 0.04;
          const wid = W * (0.010 + 0.004 * env);
          const grad = g.createLinearGradient(x, y, tipX, tipY);
          grad.addColorStop(0, '#2f5123');
          grad.addColorStop(0.55, '#4e7d32');
          grad.addColorStop(1, '#6d9a43');
          g.fillStyle = grad;
          g.beginPath();
          g.moveTo(x - side * wid * 0.3, y);
          g.quadraticCurveTo(midX, midY - wid, tipX, tipY);
          g.quadraticCurveTo(midX, midY + wid, x + side * wid * 0.3, y);
          g.closePath();
          g.fill();
        }
      }

      // 叶柄（叶基加粗，向下延伸）
      g.strokeStyle = '#6a5a34';
      g.lineWidth = 12;
      g.beginPath();
      g.moveTo(cx, baseY - 2);
      g.lineTo(cx, H * 0.995);
      g.stroke();
      g.strokeStyle = 'rgba(225,210,165,.35)';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(cx - 2, baseY);
      g.lineTo(cx - 2, H * 0.99);
      g.stroke();

      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.anisotropy = 8;
      return tex;
    }

    /** 橡树叶：羽状裂叶，7–9 个圆裂片，供树体叶卡与 inset 共用 */
    /** 常见棕榈叶（扇形）：近圆形/3/4 圆形，深裂成 30–50 片剑形裂片；叶柄端在扇心下方 */
    function makePalmFanLeaf() {
      const size = 512, cv = document.createElement('canvas');
      cv.width = cv.height = size;
      const g = cv.getContext('2d');
      g.clearRect(0, 0, size, size);
      const cx = size * 0.50, cy = size * 0.92;
      const R = size * 0.82;
      const span = Math.PI * 1.68;                 // ~302°
      const n = 44;
      const step = span / n;
      const start = -Math.PI / 2 - span / 2;
      for (let i = 0; i < n; i++) {
        const a0 = start + i * step + step * 0.10;
        const a1 = start + (i + 1) * step - step * 0.10;
        const grad = g.createLinearGradient(cx, cy - R, cx, cy);
        grad.addColorStop(0, i % 3 === 0 ? '#789b45' : '#6b8e3d');
        grad.addColorStop(0.55, '#4f7a30');
        grad.addColorStop(1, '#2f5422');
        g.fillStyle = grad;
        g.beginPath();
        g.moveTo(cx + Math.cos((a0 + a1) / 2) * R * 0.08, cy + Math.sin((a0 + a1) / 2) * R * 0.08);
        g.lineTo(cx + Math.cos(a0) * R, cy + Math.sin(a0) * R);
        g.quadraticCurveTo(
          cx + Math.cos((a0 + a1) / 2) * R * 1.02,
          cy + Math.sin((a0 + a1) / 2) * R * 1.02,
          cx + Math.cos(a1) * R, cy + Math.sin(a1) * R);
        g.closePath();
        g.fill();
        // 裂片中间的浅色叶脉
        g.strokeStyle = 'rgba(150,180,100,0.35)';
        g.lineWidth = 1.2;
        g.beginPath();
        g.moveTo(cx + Math.cos((a0 + a1) / 2) * R * 0.10, cy + Math.sin((a0 + a1) / 2) * R * 0.10);
        g.lineTo(cx + Math.cos((a0 + a1) / 2) * R * 0.96, cy + Math.sin((a0 + a1) / 2) * R * 0.96);
        g.stroke();
      }
      // 叶柄：从扇心向下，棕褐色
      g.strokeStyle = '#6b4d2e';
      g.lineWidth = 10;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(cx, cy - 4);
      g.lineTo(cx, size - 8);
      g.stroke();
      g.strokeStyle = 'rgba(210,180,120,0.35)';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(cx - 2, cy + 4);
      g.lineTo(cx - 2, size - 14);
      g.stroke();
      // 扇心/叶柄连接处
      g.fillStyle = '#4b6b2b';
      g.beginPath();
      g.arc(cx, cy - 2, 16, 0, Math.PI * 2);
      g.fill();
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      return tex;
    }

    function makeOakLeaf(bright = false) {
      const W = 256, H = 384;
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      const g = c.getContext('2d');
      g.clearRect(0, 0, W, H);
      const cx = W * 0.5, top = H * 0.06, bot = H * 0.92;

      const halfW = (t) => {
        const env = Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, t))), 0.62);
        const lobes = 0.62 + 0.38 * Math.abs(Math.sin(t * Math.PI * 5.2 + 0.35));
        // 叶卡几何只有约 6 cm 宽；让 alpha 轮廓占据画布大部分宽度，避免透明边距把可见叶宽再缩一截。
        return 8 + 104 * env * lobes;
      };
      const N = 90;
      g.beginPath();
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const y = bot + (top - bot) * t;
        const x = cx - halfW(t);
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      for (let i = N; i >= 0; i--) {
        const t = i / N;
        const y = bot + (top - bot) * t;
        g.lineTo(cx + halfW(t), y);
      }
      g.closePath();
      const grad = g.createLinearGradient(cx - 70, 0, cx + 70, H);
      if (bright) {
        grad.addColorStop(0, '#6d9c42');
        grad.addColorStop(0.5, '#93ba5c');
        grad.addColorStop(1, '#5a8737');
      } else {
        grad.addColorStop(0, '#4d7a32');
        grad.addColorStop(0.5, '#6d9a47');
        grad.addColorStop(1, '#3d6529');
      }
      g.fillStyle = grad; g.fill();
      g.strokeStyle = 'rgba(210,230,170,.55)'; g.lineWidth = 1.4; g.stroke();

      // 主脉 + 侧脉
      g.strokeStyle = 'rgba(228,240,196,.6)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(cx, bot - 6); g.lineTo(cx, top + 16); g.stroke();
      g.lineWidth = 1.2;
      for (let k = 1; k <= 5; k++) {
        const t = 0.16 + k * 0.135;
        const y = bot + (top - bot) * t;
        g.beginPath(); g.moveTo(cx, y); g.lineTo(cx - halfW(t) * 0.82, y - 18); g.stroke();
        g.beginPath(); g.moveTo(cx, y); g.lineTo(cx + halfW(t) * 0.82, y - 18); g.stroke();
      }
      // 叶柄
      g.strokeStyle = '#6b5a3a'; g.lineWidth = 4;
      g.beginPath(); g.moveTo(cx, bot); g.lineTo(cx, H * 0.98); g.stroke();

      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.anisotropy = 8;
      return t;
    }

    /** 橡树小枝卡：6 片紧凑交叠的夏栎宽叶 + 短枝，替代细碎叶排以填满冠层投影。
     *  仍是平面卡（远景代理），但每张卡只代表一个小枝，不再把所有叶画成一张大团。 */
    function makeOakSprig() {
      const W = 256, H = 384;
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      const g = c.getContext('2d');
      g.clearRect(0, 0, W, H);
      const leaf = makeOakLeaf(true);
      const img = leaf.image;
      const cx = W * 0.5;

      // 主小枝
      g.strokeStyle = '#6b5a3a';
      g.lineCap = 'round';
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(cx, H * 0.96);
      g.quadraticCurveTo(cx + 8, H * 0.52, cx - 4, H * 0.06);
      g.stroke();
      g.lineWidth = 2.2;
      g.strokeStyle = '#7b6843';

      // 6 叶紧凑交叠：单叶视觉约 0.14×0.085 m，去掉长叶柄，alpha 覆盖率抬到约 45–55%。
      const slots = [
        { y: 0.80, side: -1, ang: -0.55, h: 0.29 },
        { y: 0.75, side:  1, ang:  0.52, h: 0.30 },
        { y: 0.59, side: -1, ang: -0.45, h: 0.31 },
        { y: 0.54, side:  1, ang:  0.43, h: 0.31 },
        { y: 0.36, side: -1, ang: -0.38, h: 0.29 },
        { y: 0.31, side:  1, ang:  0.36, h: 0.29 },
      ];
      for (const s of slots) {
        const bx = cx + s.side * 16;
        const by = H * s.y;
        g.beginPath();
        g.moveTo(cx + s.side * 3, by + 5);
        g.lineTo(bx, by);
        g.stroke();
        const h = H * s.h;
        const w = h * (img.width / img.height) * 0.8;   // 叶宽收窄到约 0.5×叶长（0.12×0.06 m）
        g.save();
        g.translate(bx, by);
        g.rotate(s.ang);
        g.drawImage(img, -w * 0.5, -h, w, h);
        g.restore();
      }

      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.anisotropy = 8;
      return t;
    }

    function makeBarkTex() {

      const c = document.createElement('canvas');

      c.width = 512; c.height = 512;

      const g = c.getContext('2d');

      g.fillStyle = '#f2eee6';

      g.fillRect(0, 0, 512, 512);

      // 树皮不要画成贯穿整张贴图的连续纵线：连续线在管状 UV 上会被读成
      // “纵向拉丝”。改成短段纤维 + 横向裂纹，分叉/圆柱放样处不再出现长条拉伸。
      for (let i = 0; i < 420; i++) {
        const x = rnd() * 512;
        const y0 = rnd() * 512;
        const h = 12 + rnd() * 54;
        const w = 1 + rnd() * 4;
        const a = 0.05 + rnd() * 0.22;
        g.strokeStyle = rnd() < 0.5
          ? `rgba(90,78,66,${a})` : `rgba(225,220,208,${a})`;
        g.lineWidth = w;
        g.beginPath();
        let xx = x, y = y0;
        g.moveTo(xx, y);
        while (y < y0 + h) {
          y += 5 + rnd() * 10;
          xx += (rnd() - 0.5) * 5;
          g.lineTo(xx, y);
        }
        g.stroke();
      }
      // 横向裂纹打断纵向纤维，近景才有树皮的块状层次。
      for (let i = 0; i < 180; i++) {
        const y = rnd() * 512;
        const x = rnd() * 512;
        const len = 8 + rnd() * 42;
        const a = 0.08 + rnd() * 0.22;
        g.strokeStyle = `rgba(74,64,54,${a})`;
        g.lineWidth = 1 + rnd() * 2.4;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + len, y + (rnd() - 0.5) * 7);
        g.stroke();
      }

      const tex = new THREE.CanvasTexture(c);

      tex.colorSpace = THREE.SRGBColorSpace;

      tex.wrapS = THREE.RepeatWrapping;

      tex.wrapT = THREE.RepeatWrapping;

      return tex;

    }

    // 冠层专用密叶簇：与 leafTex（阔叶稀疏簇，填充 ~25%）不同，
    // 这张把叶片铺满画布（填充 ~55%）并留细碎孔洞 —— 同样 tri 数下覆盖面积约 2 倍。
    /** 香樟单片叶：树体 L0 逐叶卡使用；branch inset 仍用 makeCamphorLeaf 的小枝图。 */
    function makeCamphorSingleLeaf() {
      const S = 256;
      const c = document.createElement('canvas');
      c.width = c.height = S;
      const g = c.getContext('2d');
      g.clearRect(0, 0, S, S);
      g.save();
      g.translate(S * 0.5, S * 0.52);
      g.rotate(-0.08);
      const len = S * 0.74;
      const wid = S * 0.22;
      const grad = g.createLinearGradient(0, -wid, 0, wid);
      grad.addColorStop(0, '#3d672c');
      grad.addColorStop(0.5, '#5e8f42');
      grad.addColorStop(1, '#3f6a2e');
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(0, 0);
      g.bezierCurveTo(len * 0.18, -wid, len * 0.62, -wid * 0.92, len, 0);
      g.bezierCurveTo(len * 0.62, wid * 0.92, len * 0.18, wid, 0, 0);
      g.closePath();
      g.fill();
      g.strokeStyle = 'rgba(225,240,205,.55)';
      g.lineWidth = 2.2;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(len * 0.96, 0); g.stroke();
      g.lineWidth = 1.6;
      for (const sgn of [-1, 1]) {
        g.beginPath();
        g.moveTo(len * 0.12, 0);
        g.quadraticCurveTo(len * 0.45, sgn * wid * 0.55, len * 0.82, sgn * wid * 0.62);
        g.stroke();
      }
      g.restore();
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.anisotropy = 8;
      return t;
    }

    function makeCrownLeafAlpha() {
      const S = 256;
      const c = document.createElement('canvas');
      c.width = c.height = S;
      const g = c.getContext('2d');
      g.clearRect(0, 0, S, S);
      g.fillStyle = '#fff';
      let seed = 91;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

      // 三层：大叶打底 → 中叶补缝 → 小叶破边
      const layers = [
        { n: 34, r: [22, 34], spread: 0.86, hole: 0.0 },
        { n: 46, r: [14, 22], spread: 0.92, hole: 0.0 },
        { n: 54, r: [7, 12], spread: 0.96, hole: 0.0 },
      ];
      for (const L of layers) {
        for (let i = 0; i < L.n; i++) {
          const ang = rnd() * Math.PI * 2;
          const dist = S * 0.5 * L.spread * Math.sqrt(rnd());
          const x = S / 2 + Math.cos(ang) * dist;
          const y = S / 2 + Math.sin(ang) * dist;
          const rx = L.r[0] + rnd() * (L.r[1] - L.r[0]);
          const ry = rx * (0.55 + 0.20 * rnd());
          g.save();
          g.translate(x, y);
          g.rotate(ang);
          g.beginPath();
          g.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
          g.fill();
          g.restore();
        }
      }
      // 打孔：让冠层透光、避免成实心团（画布内随机小圆，destination-out）
      g.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < 26; i++) {
        const x = S * (0.10 + 0.80 * rnd());
        const y = S * (0.10 + 0.80 * rnd());
        const r = 3 + rnd() * 7;
        g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      }
      g.globalCompositeOperation = 'source-over';

      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      return tex;
    }

    return {
      leafTex: makeLeafAlpha(),
      sprigTex: makeSprigAlpha(),
      willowTex: makeWillowAlpha(),
      willowLeafTex: makeWillowLeaf(),
      blobTex: makeBlobAlpha(),
      pineTex: makePineAlpha(),
      spruceSprigTex: makeSpruceSprig(),
      spruceBarkTex: makeSpruceBarkAtlas(),
      spruceBoughTex: makeSpruceBough(),
      crownLeafTex: makeCrownLeafAlpha(),
      camphorLeafTex: makeCamphorLeaf(),
      camphorSingleLeafTex: makeCamphorSingleLeaf(),
      banyanLeafTex: makeBanyanLeaf(),
      willowLeafTex: makeWillowLeaf(),
      oakLeafTex: makeOakLeaf(),
      oakLeafBrightTex: makeOakLeaf(true),
      oakSprigTex: makeOakSprig(),
      palmLeafTex: makePalmLeaf(),
      palmFanTex: makePalmFanLeaf(),
      palmBarkTex: makePalmBark(),
      arecaBarkTex: makeArecaBark(),
      birchBarkTex: makeBirchBark(),
      birchLeafTex: makeBirchLeaf(),
      barkTex: makeBarkTex(),
    };
  }
  global.DioramaTreeTextures = { create, SPRUCE_SPRIG_SCALE };
})(typeof window !== 'undefined' ? window : globalThis);
