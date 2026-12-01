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

    function makeWillowAlpha() {
      // 柳丝：5 根主条 + 披针形叶（长 26–44 px、宽 4–6 px），叶尖用二次曲线收尖
      const W = 512, H = 2048;
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      const g = c.getContext('2d');
      g.clearRect(0, 0, W, H);
      g.fillStyle = '#fff';
      g.strokeStyle = '#fff';

      const strands = 10;
      for (let i = 0; i < strands; i++) {
        const base = 22 + (i / (strands - 1)) * (W - 44);
        const phase = rnd() * 6.28;
        g.lineWidth = 2.4;
        g.beginPath();
        for (let y = 0; y <= H; y += 24) {
          const x = base + Math.sin(y * 0.004 + phase) * 10;
          if (y === 0) g.moveTo(x, y); else g.lineTo(x, y);
        }
        g.stroke();

        for (let y = 22; y < H - 20; y += 26) {
          const node = (y / 26) | 0;
          if ((node + i) % 6 === 0) continue;          // 空节
          const side = node % 2 ? -1 : 1;
          const x = base + Math.sin(y * 0.004 + phase) * 10 + side * 4;
          const len = 9 + rnd() * 8;
          const wid = 1.6 + rnd() * 1.2;
          const ang = (side > 0 ? 1.02 : -1.02) + (rnd() - 0.5) * 0.22;
          g.save();
          g.translate(x, y);
          g.rotate(ang);
          g.beginPath();
          g.moveTo(0, 0);
          g.quadraticCurveTo(len * 0.45, -wid, len, 0);
          g.quadraticCurveTo(len * 0.45, wid, 0, 0);
          g.fill();
          g.restore();
        }
      }

      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.anisotropy = 8;
      return t;
    }

    function makeBlobAlpha() {

      const c = document.createElement('canvas');

      c.width = 512; c.height = 512;

      const g = c.getContext('2d');

      g.clearRect(0, 0, 512, 512);

      g.strokeStyle = '#fff';

      g.fillStyle = '#fff';

      const strands = 42;

      for (let i = 0; i < strands; i++) {

        const a = rnd() * Math.PI * 2;

        const rad = Math.pow(rnd(), 0.55) * 230;

        const x0 = 256 + Math.cos(a) * rad;

        const y0 = 256 + Math.sin(a) * rad * 0.88;

        const ang = rnd() * Math.PI * 2;

        const len = 22 + rnd() * 40;

        const bend = (rnd() - 0.5) * 0.9;

        g.lineWidth = 1.4;

        g.beginPath();

        g.moveTo(x0, y0);

        for (let t = 1; t <= 6; t++) {

          const u = t / 6;

          const aa = ang + bend * u;

          g.lineTo(x0 + Math.cos(aa) * len * u, y0 + Math.sin(aa) * len * u);

        }

        g.stroke();

        // 细长柳叶

        for (let t = 1; t <= 7; t++) {

          const u = t / 7;

          const aa = ang + bend * u;

          const px2 = x0 + Math.cos(aa) * len * u;

          const py2 = y0 + Math.sin(aa) * len * u;

          const side = t % 2 ? 1 : -1;

          g.beginPath();

          g.ellipse(px2 + Math.cos(aa + Math.PI / 2) * side * 3.4, py2 + Math.sin(aa + Math.PI / 2) * side * 3.4,

            7.0, 3.2, aa + side * 0.5, 0, Math.PI * 2);

          g.fill();

        }

      }

      const tex = new THREE.CanvasTexture(c);

      tex.colorSpace = THREE.SRGBColorSpace;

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



    /** 柳叶簇：3–4 片披针叶，贴在小枝上，用于柳帘上的实体叶簇卡 */
    function makeWillowCluster() {
      const S = 256;
      const c = document.createElement('canvas');
      c.width = c.height = S;
      const g = c.getContext('2d');
      g.clearRect(0, 0, S, S);
      g.fillStyle = '#fff';
      const leaf = (x, y, len, wid, ang) => {
        g.save(); g.translate(x, y); g.rotate(ang);
        g.beginPath(); g.moveTo(0, 0);
        g.quadraticCurveTo(len * 0.42, -wid, len, 0);
        g.quadraticCurveTo(len * 0.42, wid, 0, 0);
        g.fill(); g.restore();
      };
      g.strokeStyle = '#fff'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(S * 0.5, S * 0.92); g.lineTo(S * 0.5, S * 0.20); g.stroke();
      leaf(S * 0.5, S * 0.78, 86, 11, -0.55);
      leaf(S * 0.5, S * 0.62, 92, 12, 0.55);
      leaf(S * 0.5, S * 0.46, 84, 11, -0.50);
      leaf(S * 0.5, S * 0.30, 88, 12, 0.50);
      leaf(S * 0.5, S * 0.20, 74, 10, -0.10);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.anisotropy = 8;
      return t;
    }

    /** 叶片特写专用：3 根枝、大披针叶，单独一张 256×512，映射到 0.45×0.95 m */
    function makeWillowSprig() {
      const W = 256, H = 512;
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      const g = c.getContext('2d');
      g.clearRect(0, 0, W, H);
      g.fillStyle = '#fff';
      g.strokeStyle = '#fff';
      for (let i = 0; i < 3; i++) {
        const base = 44 + i * 84;
        const phase = rnd() * 6.28;
        g.lineWidth = 2;
        g.beginPath();
        for (let y = 0; y <= H; y += 12) {
          const x = base + Math.sin(y * 0.012 + phase) * 6;
          if (y === 0) g.moveTo(x, y); else g.lineTo(x, y);
        }
        g.stroke();
        for (let y = 18; y < H - 18; y += 34) {
          const side = ((y / 34) | 0) % 2 ? -1 : 1;
          const x = base + Math.sin(y * 0.012 + phase) * 6 + side * 3;
          const len = 54 + rnd() * 26;
          const wid = 8 + rnd() * 3;
          const ang = (side > 0 ? 0.95 : -0.95) + (rnd() - 0.5) * 0.18;
          g.save();
          g.translate(x, y);
          g.rotate(ang);
          g.beginPath();
          g.moveTo(0, 0);
          g.quadraticCurveTo(len * 0.42, -wid, len, 0);
          g.quadraticCurveTo(len * 0.42, wid, 0, 0);
          g.fill();
          g.restore();
        }
      }
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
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
      willowSprigTex: makeWillowSprig(),
      willowClusterTex: makeWillowCluster(),
      blobTex: makeBlobAlpha(),
      pineTex: makePineAlpha(),
      crownLeafTex: makeCrownLeafAlpha(),
      barkTex: makeBarkTex(),
    };
  }
  global.DioramaTreeTextures = { create };
})(typeof window !== 'undefined' ? window : globalThis);
