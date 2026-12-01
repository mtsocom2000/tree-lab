/** 树木程序化贴图（树皮 / 阔叶 / 柳丝 / 松针）—— 供 tree-views 等页面共用 */
(function (global) {
  'use strict';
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
          g.lineWidth = 4.6 - 2.6 * u;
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
          const len = (40 + rnd() * 14) * scale;
          const halfW = (5.4 + rnd() * 1.8) * (1 - 0.25 * tipT);
          const curve = side * (2.2 + rnd() * 2.5);
          const fill = rnd() < 0.5 ? '#ffffff' : '#f2f7e8';
          drawWillowLeaf(g, sx, y, len, halfW, ang, curve, fill, 'rgba(255,255,255,0.65)');
          side = -side;
          y += 18 + rnd() * 8;
        }
        // 末梢顶叶顺着枝尖垂下
        drawWillowLeaf(g, stemX(endY), endY - 4, 42, 4.6, Math.PI / 2 + (rnd() - 0.5) * 0.08, 1.2, '#ffffff', null);
      }

      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.wrapS = THREE.ClampToEdgeWrapping;
      t.wrapT = THREE.ClampToEdgeWrapping;
      t.anisotropy = 8;
      return t;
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

    function makeBarkTex() {

      const c = document.createElement('canvas');

      c.width = 512; c.height = 512;

      const g = c.getContext('2d');

      g.fillStyle = '#f2eee6';

      g.fillRect(0, 0, 512, 512);

      for (let i = 0; i < 700; i++) {

        const x = rnd() * 512;

        const w = 1 + rnd() * 5;

        const a = 0.05 + rnd() * 0.25;

        g.strokeStyle = rnd() < 0.5

          ? `rgba(90,78,66,${a})` : `rgba(225,220,208,${a})`;

        g.lineWidth = w;

        g.beginPath();

        let y = 0, xx = x;

        g.moveTo(xx, y);

        while (y < 512) {

          y += 18 + rnd() * 26;

          xx += (rnd() - 0.5) * 6;

          g.lineTo(xx, y);

        }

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
      crownLeafTex: makeCrownLeafAlpha(),
      camphorLeafTex: makeCamphorLeaf(),
      banyanLeafTex: makeBanyanLeaf(),
      barkTex: makeBarkTex(),
    };
  }
  global.DioramaTreeTextures = { create };
})(typeof window !== 'undefined' ? window : globalThis);
