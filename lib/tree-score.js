/**
 * 页内评分模块：由 runner 以 module 注入。只用 __treeLab 暴露的对象，
 * 自建离屏 renderer，渲染 color/card/leaf/bark/class 五个 pass 并算指标。
 *
 * 生命周期：所有对场景的改动都在 try 内；finally 无条件恢复 scale/可见性/
 * 材质/背景/override，并 null-safe 释放离屏资源。setup 抛错也不会把页面留在
 * 缩放或隐藏状态。
 */
import {
  maskStats, bandAreaFractions, largestInteriorGap, mirrorAsymmetry,
  darkFraction, exposedBarkOuter, colorClassMasks,
} from '/lib/tree-score-metrics.js';

const V = (T, x, y, z) => new T.Vector3(x, y, z);

function unionBBox(a, b) {
  if (!a || !a.width) return b && b.width ? b : { minX: 0, minY: 0, maxX: -1, maxY: -1, width: 0, height: 0 };
  if (!b || !b.width) return a;
  const minX = Math.min(a.minX, b.minX);
  const minY = Math.min(a.minY, b.minY);
  const maxX = Math.max(a.maxX, b.maxX);
  const maxY = Math.max(a.maxY, b.maxY);
  return { minX, minY, maxX, maxY, width: maxX - minX + 1, height: maxY - minY + 1 };
}

window.__treeScore = async function treeScore(opts = {}) {
  const T = window.__treeLab && window.__treeLab.THREE;
  const tg = window.__treeLab && window.__treeLab.treeGroup;
  const scene = window.__treeLab && window.__treeLab.scene;
  const pageRenderer = window.__treeLab && window.__treeLab.quadRenderer;
  const build = window.__treeLab && window.__treeLab.lastBuild;
  if (!T || !tg || !scene || !pageRenderer || !build) {
    throw new Error('tree-score: __treeLab.THREE/scene/quadRenderer/lastBuild not ready');
  }

  const targetHeight = Number(opts.targetHeight) || 18;
  const res = Math.max(256, Math.round(Number(opts.res) || 2048));
  const previewRes = Math.max(128, Math.round(Number(opts.previewRes) || 512));
  const root = tg.parent;

  // Read-only capture before any mutation.
  const originalScale = tg.scale.clone();
  const originalBackground = scene.background;
  const originalOverride = scene.overrideMaterial;
  const meshes = tg.children.filter((c) => c.isMesh && c.geometry && c.geometry.attributes && c.geometry.attributes.position && c.geometry.attributes.position.count > 0);
  const leaf = meshes.find((c) => ((c.material && c.material.alphaTest) || 0) > 0) || null;
  const bark = meshes.find((c) => c !== leaf) || null;
  const originalBarkMat = bark ? bark.material : null;
  const originalLeafMat = leaf ? leaf.material : null;
  const originalBarkVisible = bark ? bark.visible : false;
  const originalLeafVisible = leaf ? leaf.visible : false;
  const rawBox = new T.Box3().setFromObject(tg);
  const rawH = Math.max(1e-6, rawBox.max.y - rawBox.min.y);
  const k = targetHeight / rawH;

  let leafMinY = Infinity;
  let leafMaxY = -Infinity;
  const leafPos = leaf && leaf.geometry && leaf.geometry.attributes && leaf.geometry.attributes.position
    ? leaf.geometry.attributes.position.array
    : null;
  if (leafPos) {
    for (let i = 1; i < leafPos.length; i += 3) {
      if (leafPos[i] < leafMinY) leafMinY = leafPos[i];
      if (leafPos[i] > leafMaxY) leafMaxY = leafPos[i];
    }
  }
  if (!Number.isFinite(leafMinY)) { leafMinY = 0; leafMaxY = 1; }
  const leafBands = bandAreaFractions(leafPos, leafMinY, leafMaxY, 5);
  let tris = 0;
  for (const m of meshes) {
    const g = m.geometry;
    tris += Math.round((g.index ? g.index.count : g.attributes.position.count) / 3);
  }

  const hidden = [];
  let renderer = null;
  let leafTex = null;
  let whiteMat = null;
  let leafMaskMat = null;
  let classBarkMat = null;
  let classLeafMat = null;
  let result = null;

  try {
    for (const c of root.children) {
      if (c !== tg && c.visible) { c.visible = false; hidden.push(c); }
    }

    tg.scale.copy(originalScale).multiplyScalar(k);
    tg.updateMatrixWorld(true);

    const box = new T.Box3().setFromObject(tg);
    const center = box.getCenter(new T.Vector3());
    const size = box.getSize(new T.Vector3());
    const actualH = Math.max(1e-6, size.y);
    const D = Math.max(size.x, size.z);
    const half = Math.max(actualH, D) * 0.56;

    const canvas = document.createElement('canvas');
    canvas.width = res;
    canvas.height = res;
    renderer = new T.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true, alpha: false });
    renderer.setPixelRatio(1);
    renderer.setSize(res, res, false);
    renderer.setClearColor(0x000000, 1);
    renderer.shadowMap.enabled = !!(pageRenderer.shadowMap && pageRenderer.shadowMap.enabled);
    renderer.shadowMap.type = (pageRenderer.shadowMap && pageRenderer.shadowMap.type) || T.PCFSoftShadowMap;
    renderer.outputColorSpace = pageRenderer.outputColorSpace || T.SRGBColorSpace;
    renderer.toneMapping = pageRenderer.toneMapping == null ? T.ACESFilmicToneMapping : pageRenderer.toneMapping;
    renderer.toneMappingExposure = pageRenderer.toneMappingExposure == null ? 1 : pageRenderer.toneMappingExposure;

    const front = new T.OrthographicCamera(-half, half, half, -half, 0.5, 4000);
    front.position.copy(center).add(V(T, 0, 0, 1000));
    front.up.set(0, 1, 0);
    front.lookAt(center);
    front.updateProjectionMatrix();
    const side = new T.OrthographicCamera(-half, half, half, -half, 0.5, 4000);
    side.position.copy(center).add(V(T, 1000, 0, 0));
    side.up.set(0, 1, 0);
    side.lookAt(center);
    side.updateProjectionMatrix();
    const back = new T.OrthographicCamera(-half, half, half, -half, 0.5, 4000);
    back.position.copy(center).add(V(T, 0, 0, -1000));
    back.up.set(0, 1, 0);
    back.lookAt(center);
    back.updateProjectionMatrix();
    const top = new T.OrthographicCamera(-half, half, half, -half, 0.5, 4000);
    top.position.copy(center).add(V(T, 0, 1000, 0.001));
    top.up.set(0, 0, -1);
    top.lookAt(center);
    top.updateProjectionMatrix();

    const az = (45 * Math.PI) / 180;
    const el = (28 * Math.PI) / 180;
    const fov = 32;
    const qDist = half / Math.sin((fov * Math.PI) / 360) * 1.10;
    const quarter = new T.PerspectiveCamera(fov, 1, 0.5, 4000);
    quarter.position.copy(center).add(V(T, Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(qDist));
    quarter.up.set(0, 1, 0);
    quarter.lookAt(center);
    quarter.updateProjectionMatrix();

    const views = [
      { name: 'front', cam: front, worldPerPixel: (2 * half) / res },
      { name: 'side', cam: side, worldPerPixel: (2 * half) / res },
      { name: 'back', cam: back, worldPerPixel: (2 * half) / res },
      { name: 'top', cam: top, worldPerPixel: (2 * half) / res },
      { name: 'quarter', cam: quarter, worldPerPixel: (2 * qDist * Math.tan((fov * Math.PI) / 360)) / res },
    ];

    if (leaf && leaf.material && leaf.material.map) {
      leafTex = leaf.material.map.clone();
      leafTex.generateMipmaps = false;
      leafTex.minFilter = T.LinearFilter;
      leafTex.magFilter = T.LinearFilter;
      leafTex.needsUpdate = true;
    }
    whiteMat = new T.MeshBasicMaterial({ color: 0xffffff, side: T.DoubleSide, toneMapped: false });
    const leafAlphaTest = (leaf && leaf.material && leaf.material.alphaTest) || 0;
    // 只取贴图 alpha、输出纯白，避免叶片 RGB 把 mask 染色后影响二值判定。
    leafMaskMat = leafTex ? new T.ShaderMaterial({
      uniforms: { uMap: { value: leafTex }, uAlphaTest: { value: leafAlphaTest } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform sampler2D uMap; uniform float uAlphaTest; varying vec2 vUv; void main() { vec4 t = texture2D(uMap, vUv); if (t.a < uAlphaTest) discard; gl_FragColor = vec4(1.0); }',
      side: T.DoubleSide,
    }) : whiteMat;
    classBarkMat = new T.MeshBasicMaterial({ color: 0xff0000, side: T.DoubleSide, toneMapped: false });
    classLeafMat = new T.MeshBasicMaterial({
      color: 0x00ff00, map: leafTex, alphaTest: leafAlphaTest,
      side: T.DoubleSide, toneMapped: false, depthWrite: true,
    });

    const gl = renderer.getContext();
    const pixels = new Uint8Array(res * res * 4);
    let currentCam = front;
    const read = () => {
      renderer.render(scene, currentCam);
      gl.readPixels(0, 0, res, res, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      return pixels.slice();
    };
    const preview = () => {
      const c = document.createElement('canvas');
      c.width = previewRes;
      c.height = previewRes;
      c.getContext('2d').drawImage(renderer.domElement, 0, 0, previewRes, previewRes);
      return c.toDataURL('image/png');
    };
    const binary = (buf) => {
      const m = new Uint8Array(res * res);
      for (let i = 0; i < m.length; i++) {
        const p = i * 4;
        m[i] = buf[p] + buf[p + 1] + buf[p + 2] > 60 ? 1 : 0;
      }
      return m;
    };

    let drawCalls = 0;
    const black = new T.Color(0x000000);
    const results = {};

    for (const view of views) {
      currentCam = view.cam;

      // color: real materials + scene lights + shadows
      scene.background = originalBackground;
      scene.overrideMaterial = null;
      if (bark) { bark.visible = true; bark.material = originalBarkMat; }
      if (leaf) { leaf.visible = true; leaf.material = originalLeafMat; }
      renderer.toneMapping = pageRenderer.toneMapping == null ? T.ACESFilmicToneMapping : pageRenderer.toneMapping;
      renderer.toneMappingExposure = pageRenderer.toneMappingExposure == null ? 1 : pageRenderer.toneMappingExposure;
      const color = read();
      if (view.name === 'front') drawCalls = renderer.info.render.calls;
      const colorPng = preview();

      // card envelope: leaf only, no map
      scene.background = black;
      scene.overrideMaterial = whiteMat;
      renderer.toneMapping = T.NoToneMapping;
      if (bark) bark.visible = false;
      if (leaf) leaf.visible = true;
      const card = binary(read());
      const cardPng = preview();

      // visible leaf alpha
      scene.overrideMaterial = leafMaskMat;
      const leafBuf = read();
      const leafMask = binary(leafBuf);
      const leafPng = preview();

      // bark only
      scene.overrideMaterial = whiteMat;
      if (leaf) leaf.visible = false;
      if (bark) bark.visible = true;
      const barkMask = binary(read());
      const barkPng = preview();

      // class: bark red / leaf green, both visible with depth + leaf alpha
      scene.overrideMaterial = null;
      if (bark) { bark.visible = true; bark.material = classBarkMat; }
      if (leaf) { leaf.visible = true; leaf.material = classLeafMat; }
      const classBuf = read();
      const classPng = preview();
      const { redMask, greenMask } = colorClassMasks(classBuf, res, res);

      const cs = maskStats(card, res, res);
      const ls = maskStats(leafMask, res, res);
      const bs = maskStats(barkMask, res, res);
      const rs = maskStats(redMask, res, res);
      const gs = maskStats(greenMask, res, res);
      const crownBox = cs.bbox.width ? cs.bbox : ls.bbox;
      const denom = crownBox.width * crownBox.height;
      const classBox = unionBBox(rs.bbox, gs.bbox);
      const radiusPx = 0.15 / Math.max(1e-9, view.worldPerPixel);
      const visibleWidthPx = view.name === 'front' || view.name === 'side' || view.name === 'back'
        ? ls.bbox.width
        : Math.max(ls.bbox.width, ls.bbox.height);

      results[view.name] = {
        color: colorPng,
        card: cardPng,
        leaf: leafPng,
        bark: barkPng,
        class: classPng,
        metrics: {
          visibleLeafCoverage: denom ? ls.count / denom : 0,
          cardEnvelopeCoverage: cs.fill,
          maxInteriorGap: largestInteriorGap(leafMask, res, res, crownBox),
          // 不对称度读叶卡包络：alpha 点彩的镜像 IoU 主要反映纹理噪声，不反映冠形。
          asymmetry: mirrorAsymmetry(card, res, res, crownBox),
          visibleBarkOuter: exposedBarkOuter(redMask, greenMask, res, res, classBox, radiusPx),
          darkLeaf: darkFraction(color, leafMask, res, res, 25),
          crownAspect: ls.bbox.height ? ls.bbox.width / ls.bbox.height : 0,
          crownDiameterVisible: actualH ? (visibleWidthPx * view.worldPerPixel) / actualH : 0,
          crownBaseVisible: (view.name === 'front' || view.name === 'side' || view.name === 'back') && ls.count
            ? (center.y - half + ((ls.bbox.minY + 0.5) / res) * (2 * half)) / actualH
            : null,
          leafMaskBBox: { ...ls.bbox },
          barkMaskCount: bs.count,
          meshMasks: { red: rs.count, green: gs.count },
        },
      };
    }

    const speciesId = build.speciesId || 'crown_oak';
    const speciesCfg = window.__treeLab.Arche && window.__treeLab.Arche.config && window.__treeLab.Arche.config[speciesId];
    const budgetMax = (speciesCfg && speciesCfg.budgetMax) || 500000;
    const crownDiameterGeom = Math.max(size.x, size.z);
    const crownBaseGeom = ((leafMinY * k + tg.position.y) - box.min.y) / actualH;

    result = {
      build: {
        speciesId,
        buildSeed: build.buildSeed,
        form: build.oakForm,
        nominalHeight: build.height,
        oakSkeleton: !!(build.oakTopology && build.oakTopology.skeleton),
        spruceTopology: build.spruceTopology || null,
      },
      geometry: {
        originalH: rawH,
        actualH,
        crownDiameterGeom,
        crownBaseGeom,
        treeAspect: actualH ? crownDiameterGeom / actualH : 0,
        leafBands,
        tris,
        visibleMeshCount: meshes.length,
        drawCalls,
        budgetMax,
        leafMinY,
        leafMaxY,
      },
      views: results,
    };
  } finally {
    scene.background = originalBackground;
    scene.overrideMaterial = originalOverride;
    if (bark) { bark.material = originalBarkMat; bark.visible = originalBarkVisible; }
    if (leaf) { leaf.material = originalLeafMat; leaf.visible = originalLeafVisible; }
    for (const c of hidden) c.visible = true;
    tg.scale.copy(originalScale);
    tg.updateMatrixWorld(true);
    if (whiteMat) whiteMat.dispose();
    if (leafMaskMat && leafMaskMat !== whiteMat) leafMaskMat.dispose();
    if (classBarkMat) classBarkMat.dispose();
    if (classLeafMat) classLeafMat.dispose();
    if (leafTex) leafTex.dispose();
    if (renderer) renderer.dispose();
  }

  return result;
};
