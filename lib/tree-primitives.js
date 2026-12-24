/**
 * **树的内核原语**（P3-A A2 的第一步抽取）。
 *
 * 只抽球冠引擎现在就要用的三样：`Builder`（顶点缓冲）、`addTube`（扫掠管）、
 * `addBlob`（低模椭球）。
 *
 * 边界（刻意保持小）：
 * - 现有四个 builder（云杉/垂柳/迎客松/榕树）**暂时不动**，仍用各自闭包里的私有实现；
 *   迁移到本文件是另一件事，不要顺手做 —— 那会改它们的面数与剪影，污染 E5 基线。
 * - 本文件只负责几何，不认识树种、不认识材质、不读 URL。
 */
(function (global) {
  'use strict';

  function create(THREE) {
    const V = {
      sub: (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }),
      add: (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }),
      mul: (a, k) => ({ x: a.x * k, y: a.y * k, z: a.z * k }),
      cross: (a, b) => ({
        x: a.y * b.z - a.z * b.y,
        y: a.z * b.x - a.x * b.z,
        z: a.x * b.y - a.y * b.x,
      }),
      len: (a) => Math.hypot(a.x, a.y, a.z),
      norm: (a) => {
        const l = Math.hypot(a.x, a.y, a.z) || 1;
        return { x: a.x / l, y: a.y / l, z: a.z / l };
      },
    };

    function Builder() { this.pos = []; this.nrm = []; this.col = []; this.uv = []; }

    /** uv 可选：[u0,v0,u1,v1,u2,v2]；不给时用占位三角 UV（仅适合不吃贴图的体块）。 */
    Builder.prototype.tri = function (a, b, c, na, nb, nc, ca, cb, cc, uv) {
      this.pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      this.nrm.push(na.x, na.y, na.z, nb.x, nb.y, nb.z, nc.x, nc.y, nc.z);
      this.col.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cc.r, cc.g, cc.b);
      if (uv) this.uv.push(uv[0], uv[1], uv[2], uv[3], uv[4], uv[5]);
      else this.uv.push(0, 0, 1, 0, 0, 1);
    };

    /** uv 顺序约定：a=(0,0) b=(1,0) c=(1,1) d=(0,1)。 */
    Builder.prototype.quad = function (a, b, c, d, na, nb, nc, nd, ca, cb, cc, cd, uv) {
      this.tri(a, b, c, na, nb, nc, ca, cb, cc, uv ? [uv[0], uv[1], uv[2], uv[3], uv[4], uv[5]] : null);
      this.tri(a, c, d, na, nc, nd, ca, cc, cd, uv ? [uv[0], uv[1], uv[4], uv[5], uv[6], uv[7]] : null);
    };

    Builder.prototype.geometry = function () {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
      g.computeBoundingSphere();
      return g;
    };

    /** 扫掠管：沿 pts 的圆截面，radii 与 pts 等长，带柱面 UV（平行输运标架，杜绝竖直主干拧麻花）。 */
    function addTube(b, pts, radii, sides, colorAt) {
      const n = pts.length;
      let prevRing = null;
      let prevColor = null;
      let prevV = 0;
      let prevU = null;
      for (let i = 0; i < n; i++) {
        const p = pts[i];
        const segLen = i === 0 ? 0 : V.len(V.sub(p, pts[i - 1]));
        const curV = prevV + segLen * 0.45;
        const dir = i === 0
          ? V.sub(pts[1], pts[0])
          : i === n - 1
            ? V.sub(pts[n - 1], pts[n - 2])
            : V.sub(pts[i + 1], pts[i - 1]);
        const t = V.norm(dir);
        let u;
        if (!prevU) {
          u = Math.abs(t.y) > 0.9
            ? V.cross(t, { x: 1, y: 0, z: 0 })
            : V.cross(t, { x: 0, y: 1, z: 0 });
        } else {
          const dot = prevU.x * t.x + prevU.y * t.y + prevU.z * t.z;
          u = { x: prevU.x - t.x * dot, y: prevU.y - t.y * dot, z: prevU.z - t.z * dot };
          if (V.len(u) < 1e-4) {
            u = Math.abs(t.y) > 0.9
              ? V.cross(t, { x: 1, y: 0, z: 0 })
              : V.cross(t, { x: 0, y: 1, z: 0 });
          }
        }
        u = V.norm(u);
        prevU = u;
        const v = V.norm(V.cross(t, u));
        const color = colorAt(i / Math.max(1, n - 1), p);
        const ring = [];
        for (let k = 0; k < sides; k++) {
          const a = (k / sides) * Math.PI * 2;
          const nx = Math.cos(a) * u.x + Math.sin(a) * v.x;
          const ny = Math.cos(a) * u.y + Math.sin(a) * v.y;
          const nz = Math.cos(a) * u.z + Math.sin(a) * v.z;
          const r = radii[i];
          ring.push({
            p: { x: p.x + nx * r, y: p.y + ny * r, z: p.z + nz * r },
            n: { x: nx, y: ny, z: nz },
          });
        }
        if (prevRing) {
          for (let k = 0; k < sides; k++) {
            const k2 = (k + 1) % sides;
            const u0 = k / sides;
            const u1 = (k + 1) / sides;
            b.quad(
              prevRing[k].p, prevRing[k2].p, ring[k2].p, ring[k].p,
              prevRing[k].n, prevRing[k2].n, ring[k2].n, ring[k].n,
              prevColor, prevColor, color, color,
              [u0, prevV, u1, prevV, u1, curV, u0, curV],
            );
          }
        }
        prevRing = ring;
        prevColor = color;
        prevV = curV;
      }
    }

    /**
     * 低模椭球：纬线环 + 两极三角扇。
     * squashY < 1 压扁（伞/球冠都用它）；顶点色交给 colorAt(p)。
     * rough > 0 时按角度做确定性径向扰动，用来打碎"完美球面"的边。
     */
    function addBlob(b, cx, cy, cz, r, squashY, colorAt, lon, lat, rough, phase) {
      const LON = lon || 9;
      const LAT = lat || 5;
      const R = rough || 0;
      const PH = phase || 0;
      const bump = (th, phi) => 1 + R * (0.55 * Math.sin(3 * th + PH + 2 * phi) + 0.45 * Math.sin(5 * phi + th + PH * 1.7));
      const rings = [];
      for (let j = 1; j < LAT; j++) {
        const phi = -Math.PI / 2 + (j / LAT) * Math.PI;
        const rr = Math.cos(phi);
        const yy = Math.sin(phi) * squashY;
        const ring = [];
        for (let i = 0; i < LON; i++) {
          const th = (i / LON) * Math.PI * 2;
          const k = bump(th, phi);
          const nx = rr * Math.cos(th) * k;
          const nz = rr * Math.sin(th) * k;
          ring.push({
            p: { x: cx + nx * r, y: cy + yy * r * k, z: cz + nz * r },
            n: V.norm({ x: nx, y: yy, z: nz }),
          });
        }
        rings.push(ring);
      }

      const bottom = { x: cx, y: cy - r * squashY, z: cz };
      const top = { x: cx, y: cy + r * squashY, z: cz };
      const nBot = { x: 0, y: -1, z: 0 };
      const nTop = { x: 0, y: 1, z: 0 };
      const cBot = colorAt(bottom);
      const cTop = colorAt(top);

      for (let i = 0; i < LON; i++) {
        const i2 = (i + 1) % LON;
        b.tri(bottom, rings[0][i2].p, rings[0][i].p, nBot, rings[0][i2].n, rings[0][i].n, cBot, cBot, cBot);
      }
      for (let j = 0; j < rings.length - 1; j++) {
        for (let i = 0; i < LON; i++) {
          const i2 = (i + 1) % LON;
          const a = rings[j][i];
          const bb = rings[j][i2];
          const c = rings[j + 1][i2];
          const d = rings[j + 1][i];
          b.quad(a.p, bb.p, c.p, d.p, a.n, bb.n, c.n, d.n,
            colorAt(a.p), colorAt(bb.p), colorAt(c.p), colorAt(d.p));
        }
      }
      const last = rings[rings.length - 1];
      for (let i = 0; i < LON; i++) {
        const i2 = (i + 1) % LON;
        b.tri(last[i].p, last[i2].p, top, last[i].n, last[i2].n, nTop, colorAt(last[i].p), colorAt(last[i2].p), cTop);
      }
    }

    /**
     * 星形交叉叶卡：n 片绕竖轴均分 + 俯仰抖动，全 UV 0..1。
     * 这是叶簇的正确做法 —— 3D 球体贴 alpha 贴图会从背面穿孔、露出天空白点，
     * 交叉面片则前后互相遮挡，边缘由贴图 alpha 决定，读成碎叶剪影。
     */
    function addStarCard(b, c, size, colorAt, rnd, planes, normalBias, faceDir, freeTilt, tiltLimit) {
      const n = planes || 3;
      // faceDir 给了就朝外（叶面朝外才是叶子的姿态；随机朝向会有一半侧对消失）
      const baseYaw = faceDir
        ? Math.atan2(faceDir.x, faceDir.z) + (rnd() - 0.5) * 0.5
        : rnd() * Math.PI * 2;
      for (let i = 0; i < n; i++) {
        const yaw = baseYaw + (i / n) * Math.PI + (freeTilt ? (rnd() - 0.5) * 0.45 : 0);
        const pitch = (rnd() - 0.5) * (freeTilt ? (tiltLimit || 1.55) : (faceDir ? 0.35 : 1.1));
        const u0 = { x: Math.cos(yaw), y: 0, z: -Math.sin(yaw) };
        const v0 = { x: Math.sin(yaw) * Math.sin(pitch), y: Math.cos(pitch), z: Math.cos(yaw) * Math.sin(pitch) };
        let u = u0, v = v0;
        if (freeTilt) {
          const roll = tiltLimit ? (rnd() * 2 - 1) * tiltLimit : rnd() * Math.PI * 2;
          const cr = Math.cos(roll), sr = Math.sin(roll);
          u = { x: u0.x * cr + v0.x * sr, y: u0.y * cr + v0.y * sr, z: u0.z * cr + v0.z * sr };
          v = { x: v0.x * cr - u0.x * sr, y: v0.y * cr - u0.y * sr, z: v0.z * cr - u0.z * sr };
        }
        const hw = size * 0.5;
        const hh = size * 0.5 * (0.85 + 0.35 * rnd());
        const a = { x: c.x - u.x * hw - v.x * hh, y: c.y - u.y * hw - v.y * hh, z: c.z - u.z * hw - v.z * hh };
        const b2 = { x: c.x + u.x * hw - v.x * hh, y: c.y + u.y * hw - v.y * hh, z: c.z + u.z * hw - v.z * hh };
        const c2 = { x: c.x + u.x * hw + v.x * hh, y: c.y + u.y * hw + v.y * hh, z: c.z + u.z * hw + v.z * hh };
        const d = { x: c.x - u.x * hw + v.x * hh, y: c.y - u.y * hw + v.y * hh, z: c.z - u.z * hw + v.z * hh };
        // 法线：给了 normalBias 就按"所属子冠团的球面朝向"（团与团之间才有体积感），
        // 否则按叶子自身朝向。水平法线抬 0.4 是为了侧光下不读成一排暗片。
        const nrm = normalBias
          ? V.norm({ x: normalBias.x * 0.7, y: normalBias.y * 0.7 + 0.45, z: normalBias.z * 0.7 })
          : V.norm({ x: u.x * 0.6 + v.x * 0.4, y: v.y * 0.6 + 0.4, z: u.z * 0.6 + v.z * 0.4 });
        // colorAt 可以返回**一个颜色**（整卡平涂）或**四个颜色**（a, b2, c2, d 逐角），
        // 逐角用来做卡内渐变：整卡一色在特写下会读成"浅卡/深卡"的平涂块。
        const col = colorAt(c);
        const c4 = Array.isArray(col) ? col : [col, col, col, col];
        b.quad(a, b2, c2, d, nrm, nrm, nrm, nrm, c4[0], c4[1], c4[2], c4[3], [0, 0, 1, 0, 1, 1, 0, 1]);
      }
    }

    return { V, Builder, addTube, addBlob, addStarCard };
  }

  global.DioramaTreePrimitives = { create };
})(typeof window !== 'undefined' ? window : globalThis);
