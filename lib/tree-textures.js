/**
 * 夏栎程序化贴图：细密低摆幅纵裂灰褐树皮 + 单叶 / 8 叶末梢小枝卡。
 * 所有随机都来自 seed（不调用 Math.random）。
 */
(function (global) {
  'use strict';

  // 末梢小枝卡：302×384 与 22×28 cm 卡片等比；8 片叶不增加几何三角面。
  const OAK_SPRIG = {
    width: 302,
    height: 384,
    slots: [
      { y: 0.88, side: -1, ang: -0.72, h: 0.55 },
      { y: 0.81, side: 1, ang: -0.06, h: 0.55 },
      { y: 0.77, side: 1, ang: 0.70, h: 0.56 },
      { y: 0.67, side: -1, ang: -0.58, h: 0.57 },
      { y: 0.59, side: 1, ang: 0.12, h: 0.54 },
      { y: 0.57, side: 1, ang: 0.56, h: 0.57 },
      { y: 0.48, side: -1, ang: -0.28, h: 0.54 },
      { y: 0.44, side: 1, ang: 0.24, h: 0.54 },
    ],
  };

  // 第一步树皮参数：灰褐底色 #968c7e、细密低摆幅纵裂 + 粗糙脊板。
  const OAK_BARK = {
    base: '#968c7e',
    fissureWidth: [0.55, 1.9],
    wobble: [0.35, 2.0],
    fissureCount: 300,
    plateCount: 96,
    hairlineCount: 260,
    checkCount: 210,
    grainCount: 700,
    // 旧 makeOakBark 消耗共享 rnd 的次数；保留它，确保后续 sprig 贴图逐像素不变。
    legacyRngAdvance: 12070,
  };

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

    /** 夏栎树皮：灰褐底色 + 细密低摆幅纵裂 + 粗糙脊板（消除粗斑马纹）。 */
    function makeOakBark() {
      const S = 512;
      const c = document.createElement('canvas');
      c.width = c.height = S;
      const g = c.getContext('2d');
      const B = OAK_BARK;
      const barkSeed = (((seed >>> 0) ^ 0x0b4a17c3) >>> 0) || 1;
      const brnd = P && P.makeRng
        ? P.makeRng(barkSeed)
        : (() => {
          let s = barkSeed;
          return () => {
            s ^= s << 13; s >>>= 0;
            s ^= s >>> 17;
            s ^= s << 5; s >>>= 0;
            return s / 4294967296;
          };
        })();
      const lerp = (a, b, t) => a + (b - a) * t;
      const TAU = Math.PI * 2;

      const wrap = (draw) => {
        for (let dx = -S; dx <= S; dx += S) {
          for (let dy = -S; dy <= S; dy += S) {
            g.save();
            g.translate(dx, dy);
            draw();
            g.restore();
          }
        }
      };
      const strokePoly = (pts, style, width) => {
        wrap(() => {
          g.strokeStyle = style;
          g.lineWidth = width;
          g.lineCap = 'round';
          g.lineJoin = 'round';
          g.beginPath();
          g.moveTo(pts[0][0], pts[0][1]);
          for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
          g.stroke();
        });
      };

      g.fillStyle = B.base;
      g.fillRect(0, 0, S, S);
      // 在 #968c7e 底色上做一层低对比灰褐罩色，补偿顶点色与 ACES 压暗，避免树干远看发黑。
      g.fillStyle = 'rgba(224,214,200,0.16)';
      g.fillRect(0, 0, S, S);

      // 1) 低对比纵向色带：打破平涂，不形成粗条纹
      for (let i = 0; i < 36; i++) {
        const x = brnd() * S;
        const w = 10 + brnd() * 26;
        const y0 = brnd() * S;
        const len = 90 + brnd() * 210;
        const sway = (brnd() - 0.5) * 3;
        const light = brnd() < 0.62;
        const a = 0.035 + brnd() * 0.055;
        const fill = light ? `rgba(202,189,170,${a})` : `rgba(78,68,56,${a})`;
        wrap(() => {
          g.fillStyle = fill;
          g.beginPath();
          g.moveTo(x, y0);
          g.lineTo(x + w, y0);
          g.lineTo(x + w + sway, y0 + len);
          g.lineTo(x + sway, y0 + len);
          g.closePath();
          g.fill();
        });
      }

      // 2) 粗糙脊板：细长、略弯的木板状凸起 + 亮边/暗边，近看有层次、远看不糊成黑条
      for (let i = 0; i < B.plateCount; i++) {
        const cx = brnd() * S;
        const y0 = brnd() * S;
        const len = 52 + brnd() * 108;
        const halfW = 3.4 + brnd() * 7.6;
        const wob = 0.6 + brnd() * 1.6;
        const phase = brnd() * TAU;
        const sway = (brnd() - 0.5) * 3;
        const isLight = brnd() < 0.76;
        const alpha = isLight ? 0.16 + brnd() * 0.14 : 0.09 + brnd() * 0.08;
        const fill = isLight ? `rgba(204,189,167,${alpha})` : `rgba(76,65,53,${alpha})`;
        const steps = 7;
        const left = [], right = [];
        for (let k = 0; k <= steps; k++) {
          const f = k / steps;
          const x = cx + sway * (f - 0.5) + Math.sin(f * Math.PI * 2 + phase) * wob;
          const y = y0 + f * len;
          const hw = halfW * (0.58 + 0.42 * Math.sin(Math.PI * (0.10 + 0.80 * f)));
          left.push([x - hw, y]);
          right.push([x + hw, y]);
        }
        wrap(() => {
          g.fillStyle = fill;
          g.beginPath();
          g.moveTo(left[0][0], left[0][1]);
          for (let k = 1; k <= steps; k++) g.lineTo(left[k][0], left[k][1]);
          for (let k = steps; k >= 0; k--) g.lineTo(right[k][0], right[k][1]);
          g.closePath();
          g.fill();
        });
        const highlightSide = brnd() < 0.5 ? left : right;
        const shadowSide = highlightSide === left ? right : left;
        if (isLight || brnd() < 0.55) {
          const edgeAlpha = 0.16 + brnd() * 0.13;
          const edgeW = 0.80 + brnd() * 0.70;
          strokePoly(highlightSide, `rgba(232,218,196,${edgeAlpha})`, edgeW);
        }
        if (brnd() < 0.68) {
          const edgeAlpha = 0.14 + brnd() * 0.13;
          const edgeW = 0.70 + brnd() * 0.60;
          strokePoly(shadowSide, `rgba(48,40,32,${edgeAlpha})`, edgeW);
        }
      }

      // 3) 细密低摆幅纵裂：主体裂隙保持细线，不画粗斑马带
      for (let i = 0; i < B.fissureCount; i++) {
        const x0 = brnd() * S;
        const y0 = brnd() * S;
        const len = 42 + brnd() * 112;
        const width = lerp(B.fissureWidth[0], B.fissureWidth[1], Math.pow(brnd(), 2.0));
        const alpha = 0.26 + brnd() * 0.26;
        const wob = lerp(B.wobble[0], B.wobble[1], brnd());
        const phase = brnd() * TAU;
        const sway = (brnd() - 0.5) * 3.4;
        const steps = 7;
        const pts = [];
        for (let k = 0; k <= steps; k++) {
          const f = k / steps;
          const x = x0 + sway * (f - 0.5) + Math.sin(f * Math.PI * 2 + phase) * wob
            + Math.sin(f * Math.PI * 5 + phase * 1.7) * wob * 0.22;
          pts.push([x, y0 + f * len]);
        }
        strokePoly(pts, `rgba(50,42,34,${alpha})`, width);
        if (brnd() < 0.52) {
          const side = brnd() < 0.5 ? -1 : 1;
          const lip = pts.map((p) => [p[0] + side * (width * 0.85 + 0.35), p[1]]);
          strokePoly(lip, `rgba(232,218,196,${0.13 + brnd() * 0.12})`, 0.65 + brnd() * 0.55);
        }
      }

      // 4) 发丝裂纹与横向断口：把纵裂切成不规则脊板
      for (let i = 0; i < B.hairlineCount; i++) {
        const x0 = brnd() * S;
        const y0 = brnd() * S;
        const len = 10 + brnd() * 34;
        const wob = 0.15 + brnd() * 0.55;
        const phase = brnd() * TAU;
        const pts = [];
        for (let k = 0; k <= 4; k++) {
          const f = k / 4;
          pts.push([x0 + Math.sin(f * Math.PI * 2 + phase) * wob, y0 + f * len]);
        }
        strokePoly(pts, `rgba(58,49,40,${0.16 + brnd() * 0.18})`, 0.40 + brnd() * 0.45);
      }
      for (let i = 0; i < B.checkCount; i++) {
        const x0 = brnd() * S;
        const y0 = brnd() * S;
        const len = 3 + brnd() * 8;
        const ang = (brnd() - 0.5) * 0.8;
        const bend = (brnd() - 0.5) * 2;
        const dx = Math.cos(ang) * len;
        const dy = Math.sin(ang) * len;
        const pts = [[x0, y0], [x0 + dx * 0.55, y0 + dy * 0.55 + bend], [x0 + dx, y0 + dy]];
        strokePoly(pts, `rgba(58,49,40,${0.14 + brnd() * 0.16})`, 0.50 + brnd() * 0.55);
      }

      // 5) 细颗粒：近看有木质粗糙感，远看不糊成黑块
      for (let i = 0; i < B.grainCount; i++) {
        const x = brnd() * S;
        const y = brnd() * S;
        const light = brnd() < 0.58;
        const a = 0.04 + brnd() * 0.08;
        const w = 0.6 + brnd() * 1.1;
        const h = 0.8 + brnd() * 2.2;
        const fill = light ? `rgba(222,209,188,${a})` : `rgba(62,52,42,${a})`;
        wrap(() => {
          g.fillStyle = fill;
          g.fillRect(x, y, w, h);
        });
      }

      // 旧版树皮消耗的共享 rnd 步数保持不变，避免影响后面生成的 sprig 贴图。
      for (let i = 0; i < B.legacyRngAdvance; i++) rnd();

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
        // 第三步：盛夏小枝叶偏暖黄绿、略降饱和（单叶特写仍用非 bright 档）。
        grad.addColorStop(0, '#7fa64d');
        grad.addColorStop(0.5, '#a3c678');
        grad.addColorStop(1, '#6a9443');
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

    /** 末梢小枝卡：一根短枝 + 8 片交叠夏栎叶（画布 302×384 与 22×28 cm 卡片严格等比，消除横向 UV 拉伸）。 */
    function makeOakSprig() {
      const W = OAK_SPRIG.width, H = OAK_SPRIG.height;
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

      // 8 片真实 13–15 cm × 7.8–8.8 cm 夏栎叶（宽长比 ~0.58）：5 片互生侧叶 + 3 片梢端簇生顶叶
      for (const s of OAK_SPRIG.slots) {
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

  global.DioramaTreeTextures = { create, OAK_BARK, OAK_SPRIG };
})(typeof window !== 'undefined' ? window : globalThis);
