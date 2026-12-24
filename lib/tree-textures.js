/**
 * 夏栎程序化贴图：粗糙灰褐纵裂树皮 + 单叶 / 6 叶末梢小枝卡。
 * 所有随机都来自 seed（不调用 Math.random）。
 */
(function (global) {
  'use strict';

  function create(THREE, seed) {
    const P = global.DioramaTreePrng;
    const rnd = P && P.makeRng
      ? P.makeRng((seed >>> 0) || 0x5EED)
      : (() => {
        let s = (seed >>> 0) || 0x5EED;
        return () => {
          s ^= s << 13; s >>>= 0;
          s ^= s >>> 17;
          s ^= s << 5; s >>>= 0;
          return s / 4294967296;
        };
      })();

    function finishTexture(canvas, repeat) {
      const t = new THREE.CanvasTexture(canvas);
      t.colorSpace = THREE.SRGBColorSpace;
      t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.anisotropy = 8;
      if (repeat) {
        t.wrapS = THREE.RepeatWrapping;
        t.wrapT = THREE.RepeatWrapping;
      }
      return t;
    }

    /** 夏栎树皮：灰褐底色 + 深纵裂 + 块状鳞片高光。 */
    function makeOakBark() {
      const S = 512;
      const c = document.createElement('canvas');
      c.width = c.height = S;
      const g = c.getContext('2d');
      const bg = g.createLinearGradient(0, 0, S, 0);
      bg.addColorStop(0, '#b5ab9c');
      bg.addColorStop(0.5, '#c8bfb0');
      bg.addColorStop(1, '#b0a696');
      g.fillStyle = bg;
      g.fillRect(0, 0, S, S);

      // 纵向裂沟：长而曲折的深沟（三份平铺避免上下接缝断线）
      for (let i = 0; i < 110; i++) {
        const x0 = rnd() * S;
        const y0 = rnd() * S;
        const len = 120 + rnd() * 260;
        const w = 1.4 + rnd() * 4.2;
        const a = 0.22 + rnd() * 0.38;
        const phase = rnd() * Math.PI * 2;
        const wobble = 2 + rnd() * 5;
        for (const shift of [-S, 0, S]) {
          g.strokeStyle = `rgba(54,44,36,${a})`;
          g.lineWidth = w;
          g.lineCap = 'round';
          g.beginPath();
          for (let k = 0; k <= 24; k++) {
            const f = k / 24;
            const y = y0 + shift + f * len;
            const x = x0 + Math.sin(f * 9 + phase) * wobble + (rnd() - 0.5) * 2;
            if (k === 0) g.moveTo(x, y); else g.lineTo(x, y);
          }
          g.stroke();
        }
      }

      // 裂沟之间的隆起脊（较亮的灰褐条带）
      for (let i = 0; i < 150; i++) {
        const x0 = rnd() * S;
        const y0 = rnd() * S;
        const len = 50 + rnd() * 150;
        const w = 1.5 + rnd() * 5;
        const a = 0.10 + rnd() * 0.20;
        for (const shift of [-S, 0, S]) {
          g.strokeStyle = `rgba(230,222,210,${a})`;
          g.lineWidth = w;
          g.lineCap = 'round';
          g.beginPath();
          g.moveTo(x0 + shift * 0, y0 + shift);
          g.quadraticCurveTo(x0 + (rnd() - 0.5) * 14, y0 + shift + len * 0.5, x0 + (rnd() - 0.5) * 10, y0 + shift + len);
          g.stroke();
        }
      }

      // 细碎鳞片与横向短裂，打散重复感
      for (let i = 0; i < 200; i++) {
        const x = rnd() * S;
        const y = rnd() * S;
        const len = 4 + rnd() * 20;
        g.strokeStyle = rnd() < 0.55
          ? `rgba(58,48,40,${0.12 + rnd() * 0.22})`
          : `rgba(224,216,202,${0.08 + rnd() * 0.14})`;
        g.lineWidth = 0.8 + rnd() * 1.8;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + (rnd() - 0.5) * 10, y + len);
        g.stroke();
      }
      return finishTexture(c, true);
    }

    /** 夏栎单叶：倒卵形、圆钝波状裂片、短叶柄（亮/暗两档）。 */
    function makeOakLeaf(bright = false) {
      const W = 256, H = 384;
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      const g = c.getContext('2d');
      g.clearRect(0, 0, W, H);
      const cx = W * 0.5, top = H * 0.06, bot = H * 0.92;

      const halfW = (t, side) => {
        // 倒卵形包络（上部更宽）+ 5–6 对圆钝波状裂片 + 基部耳状小裂片；宽长比收窄至 ~0.58（植物学 0.55–0.65）
        const obovate = Math.pow(Math.sin(Math.PI * Math.pow(Math.min(1, Math.max(0, t)), 0.78)), 0.66);
        const auricle = t < 0.14 ? 18 * Math.sin((t / 0.14) * Math.PI) : 0;
        const phase = side < 0 ? 0.35 : 0.65;
        const lobes = 0.64 + 0.36 * Math.abs(Math.sin(t * Math.PI * 5.2 + phase));
        return 5 + auricle + 91 * obovate * lobes;
      };
      const N = 90;
      g.beginPath();
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const y = bot + (top - bot) * t;
        const x = cx - halfW(t, -1);
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      for (let i = N; i >= 0; i--) {
        const t = i / N;
        const y = bot + (top - bot) * t;
        g.lineTo(cx + halfW(t, 1), y);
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
      g.strokeStyle = 'rgba(210,230,170,.55)';
      g.lineWidth = 1.4; g.stroke();

      // 主脉 + 侧脉
      g.strokeStyle = 'rgba(228,240,196,.6)';
      g.lineWidth = 2;
      g.beginPath(); g.moveTo(cx, bot - 6); g.lineTo(cx, top + 16); g.stroke();
      g.lineWidth = 1.2;
      for (let k = 1; k <= 5; k++) {
        const t = 0.16 + k * 0.135;
        const y = bot + (top - bot) * t;
        g.beginPath(); g.moveTo(cx, y); g.lineTo(cx - halfW(t, -1) * 0.80, y - 18); g.stroke();
        g.beginPath(); g.moveTo(cx, y); g.lineTo(cx + halfW(t, 1) * 0.80, y - 18); g.stroke();
      }
      // 短叶柄
      g.strokeStyle = '#6b5a3a';
      g.lineWidth = 4;
      g.beginPath(); g.moveTo(cx, bot); g.lineTo(cx, H * 0.98); g.stroke();
      return finishTexture(c, false);
    }

    /** 末梢小枝卡：一根短枝 + 6 片交叠夏栎叶（画布 302×384 与 22×28 cm 卡片严格等比，消除横向 UV 拉伸）。 */
    function makeOakSprig() {
      const W = 302, H = 384;
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      const g = c.getContext('2d');
      g.clearRect(0, 0, W, H);
      const leaf = makeOakLeaf(true);
      const img = leaf.image;
      const cx = W * 0.5;

      g.strokeStyle = '#6b5a3a';
      g.lineCap = 'round';
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(cx, H * 0.96);
      g.quadraticCurveTo(cx + 8, H * 0.52, cx - 4, H * 0.06);
      g.stroke();
      g.lineWidth = 2.2;
      g.strokeStyle = '#7b6843';

      // 6 片真实 13–15 cm × 7.8–8.8 cm 夏栎叶（宽长比 ~0.58）：4 片互生侧叶 + 2 片梢端簇生顶叶
      const slots = [
        { y: 0.88, side: -1, ang: -0.72, h: 0.55 },
        { y: 0.77, side: 1, ang: 0.70, h: 0.56 },
        { y: 0.67, side: -1, ang: -0.58, h: 0.57 },
        { y: 0.57, side: 1, ang: 0.56, h: 0.57 },
        { y: 0.48, side: -1, ang: -0.28, h: 0.54 },
        { y: 0.45, side: 1, ang: 0.24, h: 0.54 },
      ];
      for (const s of slots) {
        const bx = cx + s.side * 12;
        const by = H * s.y;
        g.beginPath();
        g.moveTo(cx + s.side * 2, by + 5);
        g.lineTo(bx, by);
        g.stroke();
        const h = H * s.h;
        const w = h * (img.width / img.height);
        g.save();
        g.translate(bx, by);
        g.rotate(s.ang);
        g.drawImage(img, -w * 0.5, -h, w, h);
        g.restore();
      }
      const tex = finishTexture(c, false);
      leaf.dispose();
      return tex;
    }

    const oakLeafTex = makeOakLeaf(false);
    const oakLeafBrightTex = makeOakLeaf(true);
    return {
      barkTex: makeOakBark(),
      oakLeafTex,
      oakLeafBrightTex,
      oakSprigTex: makeOakSprig(),
      // 兼容场景 hook 的通用槽位命名
      leafTex: oakLeafTex,
    };
  }

  global.DioramaTreeTextures = { create };
})(typeof window !== 'undefined' ? window : globalThis);
