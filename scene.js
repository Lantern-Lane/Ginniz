import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';

// Pre-allocated scratch helpers (zero GC inside animation loops)
const _targetColor = new THREE.Color();
const _vA = new THREE.Vector3();

/**
 * Detects software WebGL renderers (SwiftShader, llvmpipe, WARP) to tune
 * rendering cost without altering scene content, geometry, or layout.
 */
function detectSoftwareGl() {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl =
      probeCanvas.getContext('webgl2') ||
      probeCanvas.getContext('webgl') ||
      probeCanvas.getContext('experimental-webgl');
    if (!gl) return { supported: false, software: true };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return {
      supported: true,
      software: /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu),
    };
  } catch {
    return { supported: false, software: true };
  }
}

function easeOutCubic(t) {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

function easeOutBack(t) {
  const c = Math.max(0, Math.min(1, t));
  const c1 = 1.4;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(c - 1, 3) + c1 * Math.pow(c - 1, 2);
}

function segmentProgress(p, start, end) {
  return Math.max(0, Math.min(1, (p - start) / (end - start)));
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Deterministic pseudo-random helper so procedural textures look organic
 * and identical across reloads.
 */
function hash2(x, y) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/**
 * Schedules the next draw on software WebGL after GPU commands finish
 * so the main thread and browser UI stay responsive.
 */
function afterDraw(renderer, cb, setTimer) {
  const gl = renderer.getContext();
  if (typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext) {
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        setTimer(window.setTimeout(poll, 8));
      } else {
        if (sync) gl.deleteSync(sync);
        setTimer(window.setTimeout(cb, 80));
      }
    };
    setTimer(window.setTimeout(poll, 8));
  } else {
    setTimer(window.setTimeout(cb, 90));
  }
}

function createRoundedSquareShape(halfW, halfD, radius) {
  const s = new THREE.Shape();
  const x = -halfW;
  const y = -halfD;
  const w = halfW * 2;
  const h = halfD * 2;
  const r = Math.min(radius, halfW * 0.9, halfD * 0.9);
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

function createLabelTexture(maxAnisotropy) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0, '#181214');
  grad.addColorStop(0.5, '#0F0B0C');
  grad.addColorStop(1, '#1C1517');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  const goldGrad = ctx.createLinearGradient(40, 40, 472, 472);
  goldGrad.addColorStop(0, '#F4DFB7');
  goldGrad.addColorStop(0.5, '#CFA668');
  goldGrad.addColorStop(1, '#9A7440');

  ctx.strokeStyle = goldGrad;
  ctx.lineWidth = 4;
  ctx.strokeRect(32, 32, 448, 448);

  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(232, 206, 160, 0.5)';
  ctx.strokeRect(48, 48, 416, 416);

  ctx.beginPath();
  ctx.moveTo(156, 184);
  ctx.lineTo(356, 184);
  ctx.moveTo(156, 336);
  ctx.lineTo(356, 336);
  ctx.strokeStyle = 'rgba(216, 183, 130, 0.65)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#FAE8C4';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '600 108px "Cormorant Garamond", Georgia, serif';
  ctx.fillText('GINNIZ', 256, 246);

  ctx.fillStyle = '#F2D3D0';
  ctx.font = '500 26px "DM Sans", system-ui, sans-serif';
  ctx.fillText('STUDIO & ACADEMY', 256, 310);

  ctx.fillStyle = '#DEC08A';
  ctx.font = '500 20px "DM Sans", system-ui, sans-serif';
  ctx.fillText('MODEL TOWN EXTN', 256, 386);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy || 1);
  return tex;
}

function createBrushedMetalMap() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y++) {
    const shade = 104 + Math.floor((Math.sin(y * 1.9) * 0.5 + 0.5) * 34 + ((y * 37) % 19));
    ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    ctx.fillRect(0, y, 256, 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * Procedural PBR skin texture set (albedo with warm blush undertones, subtle
 * micro-grain pore relief bump map, and calibrated roughness map).
 */
function createSkinPbrTextures(maxAnisotropy) {
  const size = 512;

  // Albedo canvas (SRGB)
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const actx = albedoCanvas.getContext('2d');

  // Base warm satin peach-ivory gradient along finger length (V = 0 base -> V = 1 tip)
  const baseGrad = actx.createLinearGradient(0, size, 0, 0);
  baseGrad.addColorStop(0.0, '#D8B09E');
  baseGrad.addColorStop(0.26, '#E2BCAB');
  baseGrad.addColorStop(0.45, '#DFB2A2'); // subtle rosy warmth at DIP knuckle
  baseGrad.addColorStop(0.66, '#E4BFB0');
  baseGrad.addColorStop(0.84, '#E2AC9E'); // warm rosy blush around cuticle/fingertip
  baseGrad.addColorStop(1.0, '#DC9F93');
  actx.fillStyle = baseGrad;
  actx.fillRect(0, 0, size, size);

  // Subtle dorsal/palmar undertone mottling
  for (let i = 0; i < 420; i++) {
    const x = hash2(i, 1.3) * size;
    const y = hash2(i, 7.9) * size;
    const r = 10 + hash2(i, 4.1) * 32;
    const warm = hash2(i, 9.2) > 0.45;
    const g = actx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, warm ? 'rgba(208, 134, 122, 0.065)' : 'rgba(248, 224, 210, 0.06)');
    g.addColorStop(1, 'rgba(220, 170, 155, 0)');
    actx.fillStyle = g;
    actx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Soft natural blush glow concentrated near the proximal cuticle & fingertip sides
  const cuticleBlush = actx.createRadialGradient(size * 0.5, size * 0.24, 10, size * 0.5, size * 0.24, 140);
  cuticleBlush.addColorStop(0, 'rgba(204, 120, 112, 0.22)');
  cuticleBlush.addColorStop(1, 'rgba(204, 120, 112, 0)');
  actx.fillStyle = cuticleBlush;
  actx.fillRect(0, 0, size, size);

  // Bump & Roughness canvases (linear)
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d');
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d');
  // Base mid-soft satin skin roughness (~0.62 -> 158)
  rctx.fillStyle = '#A0A0A0';
  rctx.fillRect(0, 0, size, size);

  // Fine organic skin grain & soft pore dimples
  for (let i = 0; i < 6500; i++) {
    const x = hash2(i, 2.1) * size;
    const y = hash2(i, 5.7) * size;
    const rad = 0.8 + hash2(i, 3.4) * 1.4;
    const bright = hash2(i, 8.8) > 0.5;
    bctx.fillStyle = bright ? 'rgba(155,155,155,0.22)' : 'rgba(98,98,98,0.22)';
    bctx.fillRect(x, y, rad, rad);

    rctx.fillStyle = bright ? 'rgba(176,176,176,0.18)' : 'rgba(132,132,132,0.18)';
    rctx.fillRect(x, y, rad * 1.2, rad * 1.2);
  }

  // Subtle horizontal knuckle skin crease lines near V = 0.56 (DIP joint)
  for (let c = 0; c < 6; c++) {
    const yLine = size * (0.50 + c * 0.022);
    bctx.beginPath();
    rctx.beginPath();
    bctx.moveTo(size * 0.12, yLine);
    rctx.moveTo(size * 0.12, yLine);
    for (let x = 0.12; x <= 0.88; x += 0.04) {
      const wave = Math.sin(x * Math.PI) * 5 + (hash2(c, x * 10) - 0.5) * 2.2;
      bctx.lineTo(size * x, yLine + wave);
      rctx.lineTo(size * x, yLine + wave);
    }
    bctx.strokeStyle = c % 2 === 0 ? 'rgba(66, 66, 66, 0.34)' : 'rgba(100, 100, 100, 0.22)';
    bctx.lineWidth = c % 2 === 0 ? 1.8 : 1.1;
    bctx.stroke();

    // Slightly warmer/darker crease shading in albedo
    actx.beginPath();
    actx.moveTo(size * 0.16, yLine);
    for (let x = 0.16; x <= 0.84; x += 0.04) {
      const wave = Math.sin(x * Math.PI) * 5 + (hash2(c, x * 10) - 0.5) * 2.2;
      actx.lineTo(size * x, yLine + wave);
    }
    actx.strokeStyle = 'rgba(166, 114, 104, 0.16)';
    actx.lineWidth = 1.4;
    actx.stroke();

    rctx.strokeStyle = 'rgba(195, 195, 195, 0.25)';
    rctx.lineWidth = 2.0;
    rctx.stroke();
  }

  // Slight natural sheen near the cuticle edge (hydrating cuticle oil feel)
  const oilGlow = rctx.createRadialGradient(size * 0.5, size * 0.24, 10, size * 0.5, size * 0.24, 110);
  oilGlow.addColorStop(0, 'rgba(68, 68, 68, 0.55)');
  oilGlow.addColorStop(1, 'rgba(160, 160, 160, 0)');
  rctx.fillStyle = oilGlow;
  rctx.fillRect(0, 0, size, size);

  const albedoMap = new THREE.CanvasTexture(albedoCanvas);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.anisotropy = Math.min(8, maxAnisotropy || 1);

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.anisotropy = Math.min(4, maxAnisotropy || 1);

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.anisotropy = Math.min(4, maxAnisotropy || 1);

  return { albedoMap, bumpMap, roughnessMap };
}

function createContactShadowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 6, 128, 128, 124);
  g.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  g.addColorStop(0.45, 'rgba(0, 0, 0, 0.34)');
  g.addColorStop(0.75, 'rgba(0, 0, 0, 0.12)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(canvas);
}

function createBokehTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  // Soft optical aperture disc with delicate bright rim ring (real lens bokeh!)
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 60);
  g.addColorStop(0.0, 'rgba(255, 240, 224, 0.22)');
  g.addColorStop(0.68, 'rgba(240, 206, 178, 0.26)');
  g.addColorStop(0.84, 'rgba(255, 232, 202, 0.42)');
  g.addColorStop(1.0, 'rgba(240, 206, 178, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createDustTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
  g.addColorStop(0, 'rgba(255, 244, 226, 0.95)');
  g.addColorStop(0.35, 'rgba(232, 194, 150, 0.4)');
  g.addColorStop(1, 'rgba(232, 194, 150, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds a smooth wide silk ribbon strip along a 3D CatmullRomCurve3, storing
 * rest vertex positions so the ribbon can breathe softly without allocations.
 */
function buildRibbonGeometry(curve, segments, widthFn) {
  const frames = curve.computeFrenetFrames(segments, false);
  const vertexCount = (segments + 1) * 2;
  const positions = new Float32Array(vertexCount * 3);
  const restPositions = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const indices = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const p = curve.getPointAt(t);
    const n = frames.normals[i];
    const b = frames.binormals[i];
    const halfW = widthFn(t) * 0.5;
    const twist = t * Math.PI * 1.45;
    const ct = Math.cos(twist);
    const st = Math.sin(twist);

    const wx = (n.x * ct + b.x * st) * halfW;
    const wy = (n.y * ct + b.y * st) * halfW;
    const wz = (n.z * ct + b.z * st) * halfW;

    const i0 = i * 2;
    const i1 = i0 + 1;

    positions[i0 * 3] = p.x - wx;
    positions[i0 * 3 + 1] = p.y - wy;
    positions[i0 * 3 + 2] = p.z - wz;

    positions[i1 * 3] = p.x + wx;
    positions[i1 * 3 + 1] = p.y + wy;
    positions[i1 * 3 + 2] = p.z + wz;

    uvs[i0 * 2] = t;
    uvs[i0 * 2 + 1] = 0;
    uvs[i1 * 2] = t;
    uvs[i1 * 2 + 1] = 1;

    if (i < segments) {
      const a = i0;
      const c = i1;
      const d = i0 + 2;
      const e = i0 + 3;
      indices.push(a, c, d, c, e, d);
    }
  }

  restPositions.set(positions);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.userData.restPositions = restPositions;
  geo.userData.segments = segments;
  return geo;
}

/**
 * High-subdivision procedural anatomical distal finger geometry with:
 * - Natural oval dorsal/palmar cross-section
 * - Subtle DIP joint knuckle swell & gentle transverse crease folds
 * - Recessed nail bed socket + raised soft lateral nail folds (paronychia)
 * - Soft proximal cuticle fold (eponychium lip) overlapping the nail base
 * - Gently rounded fleshy fingertip pad beneath the nail extension
 */
function buildAnatomicalFingerGeometry() {
  const segRadial = 56;
  const segLength = 72;
  const yMin = -1.42;
  const yMax = 1.32;
  const height = yMax - yMin;

  const verts = [];
  const uvs = [];
  const indices = [];

  for (let j = 0; j <= segLength; j++) {
    const v = j / segLength; // 0 = base at cuff, 1 = fleshy fingertip dome
    const y = yMin + v * height;

    // Anatomical width/depth profile along length
    let rx = 0.56 - v * 0.08;
    let rz = 0.43 - v * 0.06;

    // Subtle DIP joint swell around v = 0.42
    const jointSwell = Math.exp(-Math.pow((v - 0.41) / 0.12, 2));
    rx += jointSwell * 0.036;
    rz += jointSwell * 0.028;

    // Subtle gentle waist just distal to the joint
    const waist = Math.exp(-Math.pow((v - 0.54) / 0.08, 2));
    rx -= waist * 0.015;
    rz -= waist * 0.012;

    // Smooth dome cap at fingertip (v > 0.78)
    let tipFactor = 1.0;
    if (v > 0.78) {
      const tt = (v - 0.78) / 0.22;
      tipFactor = Math.sqrt(Math.max(0.0, 1 - Math.pow(tt, 2.05)));
    }
    rx *= tipFactor;
    rz *= tipFactor;

    for (let i = 0; i <= segRadial; i++) {
      const u = i / segRadial;
      // theta = 0 is +Z (dorsal front face where the nail sits)
      const theta = u * Math.PI * 2;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      // Gentle anatomical flattening: palmar side (-Z) slightly flatter pad,
      // dorsal side (+Z) softly rounded ridge
      const dorsalMask = Math.max(0, cosT);
      const palmarMask = Math.max(0, -cosT);
      let rMod = 1.0;
      if (palmarMask > 0) {
        rMod -= palmarMask * 0.055 * smoothstep(0.55, 0.9, v);
      }

      let x = sinT * rx * rMod;
      let z = cosT * rz * rMod;

      // Subtle fleshy fingertip pad bulge pushing gently forward on palmar side
      if (palmarMask > 0 && v > 0.62 && v < 0.96) {
        const pad = Math.sin(smoothstep(0.62, 0.96, v) * Math.PI) * palmarMask;
        z -= pad * 0.048;
      }

      // Gentle knuckle horizontal creases on dorsal surface (around v = 0.34..0.48)
      if (dorsalMask > 0.2 && v > 0.31 && v < 0.49) {
        const creaseBand = Math.exp(-Math.pow((v - 0.40) / 0.075, 2));
        const fold = Math.sin((v - 0.31) * 145) * 0.0085 * creaseBand * Math.pow(dorsalMask, 1.8);
        z -= Math.max(0, fold);
      }

      // Sculpted nail bed socket + raised soft lateral nail folds + proximal cuticle lip
      if (v > 0.56 && v < 0.98 && cosT > 0.15) {
        const absAngle = Math.abs(Math.atan2(sinT, cosT));
        // Nail bed width fades softly near base & tip
        const bedV = smoothstep(0.59, 0.64, v) * (1 - smoothstep(0.92, 0.98, v));
        const insideBed = 1 - smoothstep(0.58, 0.72, absAngle);
        const lateralFold =
          Math.exp(-Math.pow((absAngle - 0.76) / 0.16, 2)) *
          smoothstep(0.58, 0.66, v) *
          (1 - smoothstep(0.90, 0.97, v));

        // Recessed nail bed so the beveled nail nests organically inside skin
        z -= insideBed * bedV * 0.032;

        // Soft raised paronychia sidewalls cradling the nail edges
        z += lateralFold * 0.026;
        x += Math.sign(sinT) * lateralFold * 0.014;

        // Soft rounded proximal cuticle fold (eponychium) right at the nail base
        const cuticleLip =
          Math.exp(-Math.pow((v - 0.605) / 0.028, 2)) *
          (1 - smoothstep(0.45, 0.78, absAngle));
        z += cuticleLip * 0.028;
      }

      // Subtle organic bend back slightly at base for poised studio silhouette
      const postureZ = -Math.pow(1 - v, 2) * 0.045;

      verts.push(x, y, z + postureZ);
      // Map UV center (u=0.5) to the front dorsal face (+Z)
      const uvU = ((u + 0.5) % 1);
      uvs.push(uvU, 1 - v);
    }
  }

  for (let j = 0; j < segLength; j++) {
    for (let i = 0; i < segRadial; i++) {
      const a = j * (segRadial + 1) + i;
      const b = a + 1;
      const c = a + (segRadial + 1);
      const d = c + 1;
      // Outward CCW winding: (+X) x (+Y) = +Z
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // Weld seam normals between i=0 and i=segRadial so dorsal shaft has zero lighting line
  const norm = geo.attributes.normal;
  for (let j = 0; j <= segLength; j++) {
    const i0 = j * (segRadial + 1);
    const iLast = i0 + segRadial;
    const nx = norm.getX(i0) + norm.getX(iLast);
    const ny = norm.getY(i0) + norm.getY(iLast);
    const nz = norm.getZ(i0) + norm.getZ(iLast);
    const len = Math.hypot(nx, ny, nz) || 1;
    norm.setXYZ(i0, nx / len, ny / len, nz / len);
    norm.setXYZ(iLast, nx / len, ny / len, nz / len);
  }
  norm.needsUpdate = true;
  return geo;
}

/**
 * High-subdivision beveled salon almond nail plate wrapped snugly along the
 * finger's anatomical C-curve. Smooth rolled edges catch glossy studio specular
 * highlights like real salon gel builder extensions.
 */
function buildSculptedNailGeometry() {
  const segU = 40; // across width (C-curve)
  const segV = 48; // from cuticle (0) to rounded almond tip (1)
  const maxThickness = 0.056;
  const wrapRadius = 0.42;

  function halfWidthAt(v) {
    if (v <= 0.16) {
      const t = v / 0.16;
      return 0.315 * Math.sqrt(Math.max(0.02, 1 - Math.pow(1 - t, 2.1)));
    }
    if (v <= 0.52) {
      const t = (v - 0.16) / 0.36;
      return 0.315 + 0.022 * Math.sin(t * Math.PI);
    }
    const t = (v - 0.52) / 0.48;
    return 0.315 * Math.pow(Math.max(0.015, 1 - Math.pow(t, 1.9)), 0.62);
  }

  function samplePoint(u, v) {
    const hw = halfWidthAt(v);
    const xRaw = u * hw;
    const theta = xRaw / wrapRadius;
    const x = Math.sin(theta) * wrapRadius;

    // Gentle natural U-cuticle curve at v = 0, graceful apex arch
    const yBase = v * 1.22 - 0.36;
    const apex = Math.sin(Math.pow(v, 0.68) * Math.PI) * 0.068;
    const zArch = Math.cos(theta) * wrapRadius - wrapRadius;
    const z = zArch + apex;
    return [x, yBase, z];
  }

  const gridCount = (segU + 1) * (segV + 1);
  const positions = new Float32Array(gridCount * 2 * 3);
  const colors = new Float32Array(gridCount * 2 * 3);
  const indices = [];

  for (let j = 0; j <= segV; j++) {
    const v = j / segV;
    // Soft lunula subtle pearly lift right near the cuticle base
    const lunula = Math.exp(-Math.pow(v / 0.16, 2)) * 0.14;
    for (let i = 0; i <= segU; i++) {
      const u = (i / segU) * 2 - 1;
      const [x, y, z] = samplePoint(u, v);

      // Smooth rounded bevel roll-off along ALL perimeter edges
      const sideBevel = Math.pow(Math.max(0.02, 1 - Math.pow(Math.abs(u), 3.4)), 0.42);
      const endBevel =
        Math.pow(Math.max(0.02, smoothstep(0.0, 0.09, v)), 0.5) *
        Math.pow(Math.max(0.02, smoothstep(1.0, 0.90, v)), 0.5);
      const t = maxThickness * (0.28 + 0.72 * sideBevel * endBevel);

      const idxTop = j * (segU + 1) + i;
      const idxBot = gridCount + idxTop;

      positions[idxTop * 3] = x;
      positions[idxTop * 3 + 1] = y;
      positions[idxTop * 3 + 2] = z + t * 0.62;

      positions[idxBot * 3] = x * 0.985;
      positions[idxBot * 3 + 1] = y;
      positions[idxBot * 3 + 2] = z - t * 0.38;

      // Subtle brightening at lunula + soft depth shadow at lateral edges
      const shade = 1.0 - Math.pow(Math.abs(u), 2.8) * 0.08 + lunula * (1 - Math.abs(u) * 0.5);
      const r = Math.min(1.0, shade);
      const g = Math.min(1.0, shade * (1 + lunula * 0.15));
      const b = Math.min(1.0, shade * (1 + lunula * 0.18));
      colors[idxTop * 3] = r;
      colors[idxTop * 3 + 1] = g;
      colors[idxTop * 3 + 2] = b;
      colors[idxBot * 3] = 0.85;
      colors[idxBot * 3 + 1] = 0.82;
      colors[idxBot * 3 + 2] = 0.82;
    }
  }

  for (let j = 0; j < segV; j++) {
    for (let i = 0; i < segU; i++) {
      const a = j * (segU + 1) + i;
      const b = a + 1;
      const c = a + (segU + 1);
      const d = c + 1;
      indices.push(a, b, c, b, d, c);

      const ba = gridCount + a;
      const bb = gridCount + b;
      const bc = gridCount + c;
      const bd = gridCount + d;
      indices.push(ba, bc, bb, bb, bc, bd);
    }
  }

  // Smooth stitched beveled rim around entire perimeter
  for (let i = 0; i < segU; i++) {
    const t0 = i;
    const t1 = i + 1;
    indices.push(t0, gridCount + t0, t1, t1, gridCount + t0, gridCount + t1);

    const ft0 = segV * (segU + 1) + i;
    const ft1 = ft0 + 1;
    indices.push(ft0, ft1, gridCount + ft0, ft1, gridCount + ft1, gridCount + ft0);
  }
  for (let j = 0; j < segV; j++) {
    const l0 = j * (segU + 1);
    const l1 = (j + 1) * (segU + 1);
    indices.push(l0, l1, gridCount + l0, l1, gridCount + l1, gridCount + l0);

    const r0 = j * (segU + 1) + segU;
    const r1 = (j + 1) * (segU + 1) + segU;
    indices.push(r0, gridCount + r0, r1, r1, gridCount + r0, gridCount + r1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Procedural luxury beauty-studio reflection room (elongated softboxes
 * calibrated for optical glass transmission, brushed gold, and wet lacquer).
 */
function createBeautyStudioEnvScene() {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x1b1416);

  const shell = new THREE.Mesh(
    new THREE.BoxGeometry(18, 12, 18),
    new THREE.MeshBasicMaterial({ color: 0x261c1f, side: THREE.BackSide })
  );
  envScene.add(shell);

  const panelGeo = new THREE.PlaneGeometry(1, 1);
  const addSoftbox = (w, h, x, y, z, rx, ry, rz, colorHex) => {
    const mesh = new THREE.Mesh(
      panelGeo,
      new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide })
    );
    mesh.scale.set(w, h, 1);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    envScene.add(mesh);
  };

  // Overhead warm beauty dish
  addSoftbox(9, 6.5, 0, 5.7, 0.5, Math.PI / 2, 0, 0, 0xfff6ec);
  // Crisp vertical left/right specular strip softboxes
  addSoftbox(1.5, 8.0, 5.6, 0.8, 3.0, 0, -Math.PI * 0.34, 0, 0xfff1de);
  addSoftbox(1.2, 7.2, -5.4, 0.4, 3.2, 0, Math.PI * 0.35, 0, 0xfadbd8);
  // Warm champagne lower bounce card
  addSoftbox(10, 4.5, 0, -5.4, 1.5, -Math.PI / 2, 0, 0, 0x5c4239);
  // Dual rear rim strips for crisp translucent edges
  addSoftbox(5.8, 3.8, -1.8, 2.2, -6.5, 0, 0, 0, 0xf8dcc0);
  addSoftbox(3.2, 5.2, 4.2, 1.0, -5.8, 0, -0.5, 0, 0xf8cbcc);

  return envScene;
}

/**
 * Shared studio lighting + PMREM environment + soft shadows
 */
function setupStudioEnvironment(renderer, scene, isSoftwareGl) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = createBeautyStudioEnvScene();
  const envTex = pmrem.fromScene(envScene, 0.04).texture;
  pmrem.dispose();
  scene.environment = envTex;

  const hemi = new THREE.HemisphereLight(0xfef1ec, 0x261a1e, 1.05);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.4);
  keyLight.position.set(3.8, 5.4, 4.6);
  if (!isSoftwareGl) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.radius = 5;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    const d = 4.2;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 16;
  }
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0xf2c5c6, 1.6);
  rimLight.position.set(-4.2, 3.0, -3.0);
  scene.add(rimLight);

  const accentLight = new THREE.PointLight(0xe5c38b, 6.2, 11, 2);
  accentLight.position.set(-2.4, -0.6, 3.2);
  scene.add(accentLight);

  return envTex;
}

/**
 * Layered optical bokeh depth-of-field points (deep background & slight
 * foreground orbs give macro 85mm f/1.8 lens feel at minimal GPU cost).
 */
function createDepthBokehLayer(bokehTex, count, zMin, zMax, spreadX, spreadY, size) {
  const positions = new Float32Array(count * 3);
  const basePos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const x = (hash2(i, 3.1) - 0.5) * spreadX * 2;
    const y = (hash2(i, 7.4) - 0.5) * spreadY * 2;
    const z = zMin + hash2(i, 11.2) * (zMax - zMin);
    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;
  }
  basePos.set(positions);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.userData.basePos = basePos;

  const mat = new THREE.PointsMaterial({
    map: bokehTex,
    color: 0xf4d2c4,
    size,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  return new THREE.Points(geo, mat);
}

/* ==========================================================================
   1. HERO SCENE — Beveled Optical Glass Nail Bottle, Brush & Silk Ribbon
   ========================================================================== */
export function initHeroScene(containerEl, fallbackEl, initialColorHex = '#E5B5B8') {
  if (!containerEl) return null;

  const { supported, software: isSoftwareGl } = detectSoftwareGl();
  if (!supported) {
    if (fallbackEl) fallbackEl.hidden = false;
    return null;
  }

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
  } catch {
    if (fallbackEl) fallbackEl.hidden = false;
    return null;
  }

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x000000, 0);

  const canvas = renderer.domElement;
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.display = 'block';
  containerEl.innerHTML = '';
  containerEl.appendChild(canvas);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x0d0a0b, 0.048);

  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 40);
  camera.position.set(0, 0.55, 8.85);

  const envTex = setupStudioEnvironment(renderer, scene, isSoftwareGl);
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const labelTex = createLabelTexture(maxAniso);
  const brushedMap = createBrushedMetalMap();
  const shadowTex = createContactShadowTexture();
  const dustTex = createDustTexture();
  const bokehTex = createBokehTexture();

  const lacquerMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(initialColorHex),
    roughness: 0.06,
    metalness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    envMapIntensity: 1.35,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xfff8f6,
    metalness: 0.0,
    roughness: 0.035,
    transmission: isSoftwareGl ? 0 : 0.94,
    transparent: true,
    opacity: isSoftwareGl ? 0.22 : 1.0,
    ior: 1.54,
    thickness: 0.85,
    attenuationColor: new THREE.Color(0xf6dfde),
    attenuationDistance: 2.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.025,
    depthWrite: false,
    envMapIntensity: 1.65,
  });

  const goldMat = new THREE.MeshPhysicalMaterial({
    color: 0xdcb982,
    metalness: 0.95,
    roughness: 0.18,
    bumpMap: brushedMap,
    bumpScale: 0.004,
    clearcoat: 0.35,
    envMapIntensity: 1.4,
  });

  const obsidianCapMat = new THREE.MeshPhysicalMaterial({
    color: 0x100c0e,
    metalness: 0.2,
    roughness: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.3,
  });

  const bristleMat = new THREE.MeshStandardMaterial({
    color: 0x1e1719,
    roughness: 0.72,
    metalness: 0.05,
  });

  const ribbonMat = new THREE.MeshPhysicalMaterial({
    color: 0xe6b6b5,
    roughness: 0.42,
    metalness: 0.06,
    sheen: 1.0,
    sheenColor: new THREE.Color(0xfbe8e5),
    sheenRoughness: 0.32,
    side: THREE.DoubleSide,
    envMapIntensity: 0.95,
  });

  const goldThreadMat = new THREE.MeshPhysicalMaterial({
    color: 0xe6cb98,
    metalness: 0.92,
    roughness: 0.24,
    envMapIntensity: 1.25,
  });

  const root = new THREE.Group();
  scene.add(root);

  // ---- Pedestal base (beveled obsidian + crystal glass ring) ----
  const pedestalGroup = new THREE.Group();
  const plinthPts = [
    new THREE.Vector2(0.0, -0.06),
    new THREE.Vector2(1.62, -0.06),
    new THREE.Vector2(1.66, -0.01),
    new THREE.Vector2(1.60, 0.06),
    new THREE.Vector2(1.52, 0.08),
    new THREE.Vector2(0.0, 0.08),
  ];
  const plinthGeo = new THREE.LatheGeometry(plinthPts, 64);
  const plinthMat = new THREE.MeshPhysicalMaterial({
    color: 0x130e10,
    roughness: 0.22,
    metalness: 0.18,
    clearcoat: 0.92,
    clearcoatRoughness: 0.08,
  });
  const plinth = new THREE.Mesh(plinthGeo, plinthMat);
  plinth.position.y = -1.5;
  plinth.receiveShadow = !isSoftwareGl;
  pedestalGroup.add(plinth);

  const plinthRing = new THREE.Mesh(new THREE.TorusGeometry(1.53, 0.018, 20, 72), goldMat);
  plinthRing.rotation.x = Math.PI / 2;
  plinthRing.position.y = -1.42;
  pedestalGroup.add(plinthRing);

  const shadowPlane = new THREE.Mesh(
    new THREE.CircleGeometry(1.95, 48),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.72, depthWrite: false })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = -1.57;
  pedestalGroup.add(shadowPlane);
  root.add(pedestalGroup);

  // ---- Bottle Body (high-subdivision beveled optical glass + inner lacquer) ----
  const bottleBodyGroup = new THREE.Group();

  const outerShape = createRoundedSquareShape(0.76, 0.52, 0.22);
  const glassGeo = new THREE.ExtrudeGeometry(outerShape, {
    depth: 1.48,
    bevelEnabled: true,
    bevelThickness: 0.14,
    bevelSize: 0.12,
    bevelSegments: 10,
    curveSegments: 28,
  });
  glassGeo.rotateX(-Math.PI / 2);
  glassGeo.translate(0, -1.29, 0);

  const glassMesh = new THREE.Mesh(glassGeo, glassMat);
  glassMesh.renderOrder = 3;
  glassMesh.castShadow = !isSoftwareGl;
  bottleBodyGroup.add(glassMesh);

  const innerShape = createRoundedSquareShape(0.62, 0.39, 0.16);
  const liquidGeo = new THREE.ExtrudeGeometry(innerShape, {
    depth: 1.16,
    bevelEnabled: true,
    bevelThickness: 0.09,
    bevelSize: 0.07,
    bevelSegments: 8,
    curveSegments: 22,
  });
  liquidGeo.rotateX(-Math.PI / 2);
  liquidGeo.translate(0, -1.04, 0);

  const liquidMesh = new THREE.Mesh(liquidGeo, lacquerMat);
  liquidMesh.renderOrder = 1;
  liquidMesh.castShadow = !isSoftwareGl;
  bottleBodyGroup.add(liquidMesh);

  // Thick optical glass bottom base puck
  const glassBaseShape = createRoundedSquareShape(0.66, 0.42, 0.17);
  const glassBaseGeo = new THREE.ExtrudeGeometry(glassBaseShape, {
    depth: 0.12,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 4,
    curveSegments: 16,
  });
  glassBaseGeo.rotateX(-Math.PI / 2);
  glassBaseGeo.translate(0, -1.28, 0);
  const glassFloor = new THREE.Mesh(
    glassBaseGeo,
    new THREE.MeshPhysicalMaterial({
      color: 0xf4dcda,
      metalness: 0.06,
      roughness: 0.05,
      transparent: true,
      opacity: 0.46,
      clearcoat: 1.0,
    })
  );
  glassFloor.renderOrder = 2;
  bottleBodyGroup.add(glassFloor);

  // Front luxury label plate
  const labelMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.98, 0.98),
    new THREE.MeshStandardMaterial({
      map: labelTex,
      roughness: 0.42,
      metalness: 0.18,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  labelMesh.position.set(0, -0.52, 0.652);
  labelMesh.renderOrder = 4;
  bottleBodyGroup.add(labelMesh);

  const labelBorder = new THREE.Mesh(new THREE.BoxGeometry(1.01, 1.01, 0.016), goldMat);
  labelBorder.position.set(0, -0.52, 0.64);
  labelBorder.renderOrder = 3;
  bottleBodyGroup.add(labelBorder);

  const neckPoints = [
    new THREE.Vector2(0.01, 0.0),
    new THREE.Vector2(0.46, 0.0),
    new THREE.Vector2(0.42, 0.09),
    new THREE.Vector2(0.28, 0.18),
    new THREE.Vector2(0.28, 0.56),
    new THREE.Vector2(0.315, 0.60),
    new THREE.Vector2(0.28, 0.65),
    new THREE.Vector2(0.315, 0.70),
    new THREE.Vector2(0.27, 0.75),
    new THREE.Vector2(0.24, 0.76),
    new THREE.Vector2(0.22, 0.15),
  ];
  const neckMesh = new THREE.Mesh(new THREE.LatheGeometry(neckPoints, 48), glassMat);
  neckMesh.position.y = 0.30;
  neckMesh.renderOrder = 3;
  bottleBodyGroup.add(neckMesh);
  root.add(bottleBodyGroup);

  // ---- Champagne Gold Collar Ring ----
  const collarGroup = new THREE.Group();
  const collarPts = [
    new THREE.Vector2(0.31, 0.0),
    new THREE.Vector2(0.45, 0.02),
    new THREE.Vector2(0.46, 0.10),
    new THREE.Vector2(0.40, 0.19),
    new THREE.Vector2(0.39, 0.27),
    new THREE.Vector2(0.34, 0.30),
    new THREE.Vector2(0.31, 0.28),
  ];
  const collarMesh = new THREE.Mesh(new THREE.LatheGeometry(collarPts, 56), goldMat);
  collarMesh.position.y = 0.36;
  collarMesh.castShadow = !isSoftwareGl;
  collarGroup.add(collarMesh);

  const collarAccent = new THREE.Mesh(new THREE.TorusGeometry(0.425, 0.015, 16, 64), goldMat);
  collarAccent.rotation.x = Math.PI / 2;
  collarAccent.position.y = 0.51;
  collarGroup.add(collarAccent);
  root.add(collarGroup);

  // ---- Brush Wand & Glossy Lacquer Drop ----
  const brushGroup = new THREE.Group();
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.032, 1.38, 24), obsidianCapMat);
  stem.position.y = 0.44;
  brushGroup.add(stem);

  const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.044, 0.22, 24), goldMat);
  ferrule.position.y = -0.32;
  brushGroup.add(ferrule);

  const bristlePts = [
    new THREE.Vector2(0.0, -0.40),
    new THREE.Vector2(0.042, -0.40),
    new THREE.Vector2(0.072, -0.58),
    new THREE.Vector2(0.088, -0.78),
    new THREE.Vector2(0.074, -0.90),
    new THREE.Vector2(0.015, -0.95),
    new THREE.Vector2(0.0, -0.955),
  ];
  const bristleGeo = new THREE.LatheGeometry(bristlePts, 28);
  bristleGeo.scale(1.22, 1, 0.56);
  brushGroup.add(new THREE.Mesh(bristleGeo, bristleMat));

  const dipGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, -0.62),
      new THREE.Vector2(0.078, -0.64),
      new THREE.Vector2(0.094, -0.79),
      new THREE.Vector2(0.078, -0.91),
      new THREE.Vector2(0.025, -0.96),
      new THREE.Vector2(0.0, -0.97),
    ],
    28
  );
  dipGeo.scale(1.24, 1, 0.6);
  brushGroup.add(new THREE.Mesh(dipGeo, lacquerMat));

  const dropGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.056, 0.04),
      new THREE.Vector2(0.068, 0.095),
      new THREE.Vector2(0.048, 0.165),
      new THREE.Vector2(0.018, 0.23),
      new THREE.Vector2(0.0, 0.25),
    ],
    24
  );
  const dropMesh = new THREE.Mesh(dropGeo, lacquerMat);
  dropMesh.position.y = -1.24;
  brushGroup.add(dropMesh);

  brushGroup.position.y = 0.22;
  root.add(brushGroup);

  // ---- Couture Sculpted Obsidian Cap (64 segments for silky fluting) ----
  const capGroup = new THREE.Group();
  const capPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.39, 0.0),
    new THREE.Vector2(0.39, 0.08),
    new THREE.Vector2(0.365, 0.22),
    new THREE.Vector2(0.325, 0.96),
    new THREE.Vector2(0.305, 1.38),
    new THREE.Vector2(0.28, 1.44),
    new THREE.Vector2(0.24, 1.46),
    new THREE.Vector2(0.0, 1.46),
  ];
  const capGeo = new THREE.LatheGeometry(capPts, 64);
  const capPos = capGeo.attributes.position;
  for (let i = 0; i < capPos.count; i++) {
    const px = capPos.getX(i);
    const py = capPos.getY(i);
    const pz = capPos.getZ(i);
    const r = Math.hypot(px, pz);
    if (r > 0.22 && py > 0.14 && py < 1.36) {
      const ang = Math.atan2(pz, px);
      const flute = 1 + Math.sin(ang * 16) * 0.022;
      capPos.setX(i, px * flute);
      capPos.setZ(i, pz * flute);
    }
  }
  capGeo.computeVertexNormals();
  const capMesh = new THREE.Mesh(capGeo, obsidianCapMat);
  capMesh.castShadow = !isSoftwareGl;
  capGroup.add(capMesh);

  const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.225, 0.265, 0.07, 44), goldMat);
  finial.position.y = 1.48;
  capGroup.add(finial);

  const finialBand = new THREE.Mesh(new THREE.TorusGeometry(0.382, 0.015, 16, 64), goldMat);
  finialBand.rotation.x = Math.PI / 2;
  finialBand.position.y = 0.04;
  capGroup.add(finialBand);

  capGroup.position.y = 0.62;
  root.add(capGroup);

  const labelLight = new THREE.PointLight(0xfff2e4, 4.4, 7.5, 2);
  labelLight.position.set(0.4, 0.2, 3.6);
  scene.add(labelLight);

  // ---- Flowing Silk Ribbon ----
  const ribbonGroup = new THREE.Group();
  const ribbonCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-2.35, -0.95, 0.25),
    new THREE.Vector3(-1.52, -1.18, -0.35),
    new THREE.Vector3(-0.25, -1.05, -1.28),
    new THREE.Vector3(1.42, -0.45, -0.82),
    new THREE.Vector3(1.88, 0.38, 0.18),
    new THREE.Vector3(1.18, 1.15, -0.92),
    new THREE.Vector3(-0.32, 1.52, -1.18),
    new THREE.Vector3(-1.72, 1.62, -0.22),
    new THREE.Vector3(-1.26, 2.24, 0.35),
  ]);
  const ribbonGeo = buildRibbonGeometry(ribbonCurve, 80, (t) => {
    const endTaper = Math.sin(t * Math.PI);
    return 0.15 + 0.38 * Math.pow(endTaper, 0.68);
  });
  const ribbonMesh = new THREE.Mesh(ribbonGeo, ribbonMat);
  ribbonGroup.add(ribbonMesh);

  const threadCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(2.22, -1.15, -0.35),
    new THREE.Vector3(1.68, -0.58, 0.48),
    new THREE.Vector3(1.18, 0.35, -0.95),
    new THREE.Vector3(-0.15, 0.92, -1.28),
    new THREE.Vector3(-1.42, 0.42, -0.48),
    new THREE.Vector3(-1.62, -0.48, 0.48),
    new THREE.Vector3(-0.98, 1.38, -0.68),
    new THREE.Vector3(0.45, 2.12, -0.38),
  ]);
  ribbonGroup.add(new THREE.Mesh(new THREE.TubeGeometry(threadCurve, 76, 0.02, 10, false), goldThreadMat));
  root.add(ribbonGroup);

  // ---- Depth-of-Field Bokeh Orbs & Ambient Champagne Dust ----
  const farBokeh = createDepthBokehLayer(bokehTex, 18, -6.5, -2.8, 5.8, 3.4, 1.25);
  scene.add(farBokeh);

  const moteCount = 38;
  const motePositions = new Float32Array(moteCount * 3);
  const moteBaseY = new Float32Array(moteCount);
  for (let i = 0; i < moteCount; i++) {
    const angle = (i / moteCount) * Math.PI * 2 + i * 1.13;
    const rad = 1.6 + ((i * 37) % 100) / 48;
    motePositions[i * 3] = Math.cos(angle) * rad;
    const y = -1.35 + ((i * 53) % 100) / 24;
    motePositions[i * 3 + 1] = y;
    moteBaseY[i] = y;
    motePositions[i * 3 + 2] = Math.sin(angle) * rad * 0.7;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
  const motes = new THREE.Points(
    moteGeo,
    new THREE.PointsMaterial({
      map: dustTex,
      color: 0xf4dcbe,
      size: 0.13,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  scene.add(motes);

  // ---- State & Animation ----
  const reduced = prefersReducedMotion();
  const assemblyStart = performance.now();
  const ASSEMBLY_MS = 1450;
  let loadProgress = reduced ? 1 : 0;
  let scrollProgress = 0;
  let targetScrollProgress = 0;
  let targetRotY = -0.18;
  let currentRotY = -0.18;
  let targetRotX = 0.06;
  let currentRotX = 0.06;
  let desiredColorHex = initialColorHex;
  let isDragging = false;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let pointerIdleAt = 0;
  let inView = true;
  let pageVisible = !document.hidden;
  let disposed = false;
  let timerId = 0;
  let lastTime = performance.now();
  let elapsed = 0;
  let needsBurstRender = true;

  function applyLayoutForViewport() {
    const w = containerEl.clientWidth || window.innerWidth;
    const h = containerEl.clientHeight || window.innerHeight;
    camera.aspect = w / h;
    const isNarrow = w < 768;
    root.position.set(isNarrow ? 0 : 1.15, isNarrow ? 0.96 : -0.12, 0);
    root.scale.setScalar(isNarrow ? 0.62 : 0.88);
    camera.position.set(0, 0.55, isNarrow ? 10.6 : 8.85);
    camera.lookAt(0, isNarrow ? 0.28 : 0.1, 0);
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }
  applyLayoutForViewport();

  function updateRibbonWave(time) {
    if (reduced) return;
    const posAttr = ribbonGeo.attributes.position;
    const rest = ribbonGeo.userData.restPositions;
    const segs = ribbonGeo.userData.segments;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const wave = Math.sin(t * 7.2 - time * 1.45) * 0.065 * Math.sin(t * Math.PI);
      const lift = Math.cos(t * 5.4 - time * 1.1) * 0.045 * Math.sin(t * Math.PI);
      const i0 = i * 2;
      const i1 = i0 + 1;
      posAttr.setXYZ(i0, rest[i0 * 3] + wave * 0.5, rest[i0 * 3 + 1] + lift, rest[i0 * 3 + 2] + wave);
      posAttr.setXYZ(i1, rest[i1 * 3] + wave * 0.5, rest[i1 * 3 + 1] + lift, rest[i1 * 3 + 2] + wave);
    }
    posAttr.needsUpdate = true;
  }

  function applyScenePose(dt) {
    if (loadProgress < 1) {
      loadProgress = Math.min(1, (performance.now() - assemblyStart) / ASSEMBLY_MS);
    }

    const pPedestal = easeOutCubic(segmentProgress(loadProgress, 0.0, 0.36));
    const pBottle = easeOutCubic(segmentProgress(loadProgress, 0.08, 0.5));
    const pCollar = easeOutBack(segmentProgress(loadProgress, 0.22, 0.6));
    const pBrush = easeOutCubic(segmentProgress(loadProgress, 0.32, 0.74));
    const pCap = easeOutBack(segmentProgress(loadProgress, 0.44, 0.86));
    const pRibbon = easeOutCubic(segmentProgress(loadProgress, 0.26, 1.0));

    const dampK = reduced ? 1 : 1 - Math.exp(-7.5 * dt);
    scrollProgress += (targetScrollProgress - scrollProgress) * dampK;
    const s = scrollProgress;

    if (!isDragging && !reduced && elapsed - pointerIdleAt > 1.2) {
      targetRotY += dt * 0.22;
    }

    currentRotY += (targetRotY - currentRotY) * (reduced ? 1 : 1 - Math.exp(-6 * dt));
    currentRotX += (targetRotX - currentRotX) * (reduced ? 1 : 1 - Math.exp(-6 * dt));

    const floatY = reduced ? 0 : Math.sin(elapsed * 1.15) * 0.04;
    root.rotation.y = currentRotY + s * 0.58;
    root.rotation.x = currentRotX + s * 0.14;

    pedestalGroup.scale.setScalar(0.78 + 0.22 * pPedestal);
    pedestalGroup.position.y = (1 - pPedestal) * -0.9;

    bottleBodyGroup.position.y = (1 - pBottle) * -1.2 + floatY - s * 0.16;
    bottleBodyGroup.scale.setScalar(0.86 + 0.14 * pBottle);

    collarGroup.position.y = (1 - pCollar) * 1.1 + floatY + s * 0.34;
    collarGroup.rotation.y = (1 - pCollar) * 1.1;

    brushGroup.position.y = 0.22 + (1 - pBrush) * 1.1 + floatY + s * 1.05;
    brushGroup.rotation.z = s * -0.18;
    brushGroup.position.x = s * 0.16;

    capGroup.position.y = 0.62 + (1 - pCap) * 1.25 + floatY + s * 1.65;
    capGroup.rotation.z = s * 0.22;
    capGroup.rotation.x = s * -0.1;

    const ribbonScale = (0.35 + 0.65 * pRibbon) * (1 + s * 0.18);
    ribbonGroup.scale.setScalar(ribbonScale);
    ribbonGroup.rotation.y = (1 - pRibbon) * -1.35 + s * -0.5;
    ribbonGroup.position.y = floatY * 0.6 + s * 0.25;

    _targetColor.set(desiredColorHex);
    lacquerMat.color.lerp(_targetColor, reduced ? 1 : 1 - Math.exp(-8 * dt));

    if (!reduced) {
      const mp = moteGeo.attributes.position;
      for (let i = 0; i < moteCount; i++) {
        mp.setY(i, moteBaseY[i] + Math.sin(elapsed * 0.7 + i * 0.9) * 0.12);
      }
      mp.needsUpdate = true;
      farBokeh.rotation.y = Math.sin(elapsed * 0.18) * 0.08 + currentRotY * -0.06;
      updateRibbonWave(elapsed);
    }
  }

  function renderFrame() {
    renderer.render(scene, camera);
  }

  function scheduleNext() {
    if (disposed || !inView || !pageVisible) return;
    if (reduced && !needsBurstRender && !isDragging && Math.abs(targetScrollProgress - scrollProgress) < 0.002) {
      return;
    }
    needsBurstRender = false;
    if (isSoftwareGl) {
      afterDraw(renderer, tick, (id) => {
        timerId = id;
      });
    } else {
      timerId = requestAnimationFrame(tick);
    }
  }

  function tick() {
    if (disposed || !inView || !pageVisible) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    elapsed += dt;
    applyScenePose(dt);
    renderFrame();
    scheduleNext();
  }

  function kickLoop() {
    if (disposed || !inView || !pageVisible) return;
    needsBurstRender = true;
    clearTimeout(timerId);
    cancelAnimationFrame(timerId);
    lastTime = performance.now();
    if (isSoftwareGl) timerId = window.setTimeout(tick, 16);
    else timerId = requestAnimationFrame(tick);
  }

  applyScenePose(0.016);
  renderFrame();
  if (!reduced) kickLoop();

  const onPointerDown = (e) => {
    isDragging = true;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    pointerIdleAt = elapsed;
    kickLoop();
  };
  const onPointerMove = (e) => {
    if (!isDragging) return;
    const dx = e.clientX - lastPointerX;
    const dy = e.clientY - lastPointerY;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    targetRotY += dx * 0.0095;
    targetRotX = Math.max(-0.32, Math.min(0.38, targetRotX + dy * 0.004));
    pointerIdleAt = elapsed;
    kickLoop();
  };
  const onPointerUp = () => {
    if (!isDragging) return;
    isDragging = false;
    pointerIdleAt = elapsed;
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('pointerup', onPointerUp, { passive: true });
  window.addEventListener('pointercancel', onPointerUp, { passive: true });

  const onResize = () => {
    applyLayoutForViewport();
    renderFrame();
  };
  window.addEventListener('resize', onResize, { passive: true });

  const heroSection = containerEl.closest('section') || containerEl;
  const io = new IntersectionObserver(
    (entries) => {
      const visible = entries.some((entry) => entry.isIntersecting);
      inView = visible;
      if (visible) kickLoop();
      else {
        clearTimeout(timerId);
        cancelAnimationFrame(timerId);
      }
    },
    { threshold: 0.02 }
  );
  io.observe(heroSection);

  const onVisibility = () => {
    pageVisible = !document.hidden;
    if (pageVisible && inView) kickLoop();
    else {
      clearTimeout(timerId);
      cancelAnimationFrame(timerId);
    }
  };
  document.addEventListener('visibilitychange', onVisibility);

  const onContextLost = (e) => {
    e.preventDefault();
    if (fallbackEl) fallbackEl.hidden = false;
  };
  canvas.addEventListener('webglcontextlost', onContextLost);

  return {
    setScrollProgress(p) {
      targetScrollProgress = Math.max(0, Math.min(1, p));
      if (inView) kickLoop();
    },
    setColor(hex) {
      desiredColorHex = hex;
      if (inView) kickLoop();
    },
    dispose() {
      disposed = true;
      clearTimeout(timerId);
      cancelAnimationFrame(timerId);
      io.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('resize', onResize);
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      envTex.dispose();
      labelTex.dispose();
      brushedMap.dispose();
      shadowTex.dispose();
      dustTex.dispose();
      bokehTex.dispose();
      renderer.dispose();
    },
  };
}

/* ==========================================================================
   2. 3D ANATOMICAL FINGER & BEVELED ALMOND NAIL TRY-ON
   ========================================================================== */
export function initNailScene(containerEl, fallbackEl, initialColorHex = '#E5B5B8', initialFinish = 'glossy') {
  if (!containerEl) return null;

  const { supported, software: isSoftwareGl } = detectSoftwareGl();
  if (!supported) {
    if (fallbackEl) fallbackEl.hidden = false;
    return null;
  }

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
  } catch {
    if (fallbackEl) fallbackEl.hidden = false;
    return null;
  }

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x000000, 0);

  const canvas = renderer.domElement;
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.display = 'block';
  containerEl.innerHTML = '';
  containerEl.appendChild(canvas);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x130e10, 0.055);

  const camera = new THREE.PerspectiveCamera(31, 1, 0.1, 30);
  camera.position.set(0.24, 0.56, 7.25);

  const envTex = setupStudioEnvironment(renderer, scene, isSoftwareGl);
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const shadowTex = createContactShadowTexture();
  const bokehTex = createBokehTexture();
  const brushedMap = createBrushedMetalMap();
  const skinTextures = createSkinPbrTextures(maxAniso);

  const nailGroup = new THREE.Group();
  scene.add(nailGroup);

  // ---- Beveled Obsidian & Transmissive Crystal Glass Pedestal ----
  const standMat = new THREE.MeshPhysicalMaterial({
    color: 0x130e10,
    roughness: 0.22,
    metalness: 0.18,
    clearcoat: 0.92,
  });
  const crystalMat = new THREE.MeshPhysicalMaterial({
    color: 0xfff8f6,
    metalness: 0.0,
    roughness: 0.035,
    transmission: isSoftwareGl ? 0 : 0.93,
    transparent: true,
    opacity: isSoftwareGl ? 0.22 : 1.0,
    ior: 1.54,
    thickness: 0.85,
    attenuationColor: new THREE.Color(0xf6d8d4),
    attenuationDistance: 2.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.025,
    depthWrite: false,
    envMapIntensity: 1.65,
  });
  const goldMat = new THREE.MeshPhysicalMaterial({
    color: 0xdcb982,
    metalness: 0.95,
    roughness: 0.18,
    bumpMap: brushedMap,
    bumpScale: 0.004,
    envMapIntensity: 1.4,
  });

  // Lower dark obsidian slab
  const basePts = [
    new THREE.Vector2(0.0, -1.68),
    new THREE.Vector2(1.24, -1.68),
    new THREE.Vector2(1.28, -1.63),
    new THREE.Vector2(1.22, -1.55),
    new THREE.Vector2(0.0, -1.55),
  ];
  const baseDisc = new THREE.Mesh(new THREE.LatheGeometry(basePts, 64), standMat);
  baseDisc.receiveShadow = !isSoftwareGl;
  nailGroup.add(baseDisc);

  // Upper beveled optical glass transmission riser disc
  const glassRiserPts = [
    new THREE.Vector2(0.0, -1.54),
    new THREE.Vector2(1.06, -1.54),
    new THREE.Vector2(1.12, -1.50),
    new THREE.Vector2(1.12, -1.43),
    new THREE.Vector2(1.04, -1.40),
    new THREE.Vector2(0.0, -1.40),
  ];
  const glassRiser = new THREE.Mesh(new THREE.LatheGeometry(glassRiserPts, 64), crystalMat);
  glassRiser.renderOrder = 2;
  nailGroup.add(glassRiser);

  const baseRing = new THREE.Mesh(new THREE.TorusGeometry(1.13, 0.017, 16, 72), goldMat);
  baseRing.rotation.x = Math.PI / 2;
  baseRing.position.y = -1.47;
  nailGroup.add(baseRing);

  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(1.52, 48),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.72, depthWrite: false })
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = -1.685;
  nailGroup.add(shadowDisc);

  // Soft shadow cast directly on top of the plinth under the finger
  const fingerContactShadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.72, 32),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.42, depthWrite: false })
  );
  fingerContactShadow.rotation.x = -Math.PI / 2;
  fingerContactShadow.position.y = -1.395;
  nailGroup.add(fingerContactShadow);

  // ---- Anatomical High-Subdivision Finger with PBR Skin Textures ----
  const fingerGeo = buildAnatomicalFingerGeometry();
  const skinMat = new THREE.MeshPhysicalMaterial({
    map: skinTextures.albedoMap,
    bumpMap: skinTextures.bumpMap,
    bumpScale: 0.016,
    roughnessMap: skinTextures.roughnessMap,
    roughness: 0.72,
    metalness: 0.0,
    sheen: 0.46,
    sheenColor: new THREE.Color(0xf4b2a4),
    sheenRoughness: 0.65,
    clearcoat: 0.08,
    clearcoatRoughness: 0.56,
    envMapIntensity: 0.9,
  });
  const fingerMesh = new THREE.Mesh(fingerGeo, skinMat);
  fingerMesh.castShadow = !isSoftwareGl;
  fingerMesh.receiveShadow = !isSoftwareGl;
  fingerMesh.renderOrder = 1;
  nailGroup.add(fingerMesh);

  // Refined champagne gold cuff collar grounding the finger cleanly onto glass plinth
  const cuffRing = new THREE.Mesh(new THREE.TorusGeometry(0.575, 0.032, 22, 64), goldMat);
  cuffRing.rotation.x = Math.PI / 2;
  cuffRing.scale.set(1.01, 0.81, 1);
  cuffRing.position.set(0, -1.39, -0.045);
  nailGroup.add(cuffRing);

  const cuffSleeve = new THREE.Mesh(
    new THREE.CylinderGeometry(0.565, 0.61, 0.09, 56, 1, false),
    standMat
  );
  cuffSleeve.scale.set(1.02, 1, 0.82);
  cuffSleeve.position.set(0, -1.435, -0.045);
  nailGroup.add(cuffSleeve);

  // ---- Beveled & Subdivided Salon Almond Nail Plate ----
  const nailGeo = buildSculptedNailGeometry();
  const nailMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(initialColorHex),
    vertexColors: true,
    roughness: 0.05,
    metalness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    iridescence: 0.0,
    iridescenceIOR: 1.38,
    envMapIntensity: 1.55,
  });
  const nailMesh = new THREE.Mesh(nailGeo, nailMat);
  // Seated nested snugly inside the anatomical nail bed & soft cuticle lip
  nailMesh.position.set(0, 0.625, 0.342);
  nailMesh.rotation.x = -0.072;
  nailMesh.castShadow = !isSoftwareGl;
  nailMesh.receiveShadow = !isSoftwareGl;
  nailMesh.renderOrder = 3;
  nailGroup.add(nailMesh);

  // ---- Companion Beveled Glass & Lacquer Swatch Drop ----
  const swatchStandGroup = new THREE.Group();
  const swatchOuterPts = [
    new THREE.Vector2(0.0, -0.28),
    new THREE.Vector2(0.18, -0.24),
    new THREE.Vector2(0.24, -0.08),
    new THREE.Vector2(0.22, 0.14),
    new THREE.Vector2(0.10, 0.30),
    new THREE.Vector2(0.0, 0.35),
  ];
  const swatchGlassShell = new THREE.Mesh(
    new THREE.LatheGeometry(swatchOuterPts, 40),
    crystalMat
  );
  swatchGlassShell.renderOrder = 4;
  swatchStandGroup.add(swatchGlassShell);

  const swatchMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(initialColorHex),
    roughness: 0.05,
    metalness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    iridescence: 0.0,
    iridescenceIOR: 1.38,
    envMapIntensity: 1.6,
  });
  const swatchInner = new THREE.Mesh(new THREE.LatheGeometry(swatchOuterPts, 36), swatchMat);
  swatchInner.scale.setScalar(0.84);
  swatchInner.renderOrder = 2;
  swatchStandGroup.add(swatchInner);

  swatchStandGroup.position.set(1.06, -0.44, 0.28);
  nailGroup.add(swatchStandGroup);

  const dropStem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.86, 12), goldMat);
  dropStem.position.set(1.06, -1.04, 0.28);
  nailGroup.add(dropStem);

  const dropCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.055, 0.06, 20), goldMat);
  dropCollar.position.set(1.06, -1.41, 0.28);
  nailGroup.add(dropCollar);

  // Soft macro Depth-of-Field bokeh orbs drifting behind the finger
  const tryonBokeh = createDepthBokehLayer(bokehTex, 14, -5.2, -2.2, 4.4, 2.8, 1.35);
  scene.add(tryonBokeh);

  // Soft front beauty bounce light so skin sheen & nail curves glow gently
  const skinKey = new THREE.PointLight(0xfff0e6, 3.6, 7.0, 2);
  skinKey.position.set(-1.3, 1.4, 3.6);
  scene.add(skinKey);

  function applyFinish(finish) {
    const mats = [nailMat, swatchMat];
    for (const m of mats) {
      if (finish === 'pearl') {
        m.roughness = 0.14;
        m.metalness = 0.34;
        m.clearcoat = 1.0;
        m.clearcoatRoughness = 0.05;
        m.iridescence = 0.78;
      } else if (finish === 'matte') {
        m.roughness = 0.62;
        m.metalness = 0.02;
        m.clearcoat = 0.0;
        m.clearcoatRoughness = 0.8;
        m.iridescence = 0.0;
      } else {
        m.roughness = 0.05;
        m.metalness = 0.05;
        m.clearcoat = 1.0;
        m.clearcoatRoughness = 0.03;
        m.iridescence = 0.0;
      }
      m.needsUpdate = true;
    }
  }
  applyFinish(initialFinish);

  const reduced = prefersReducedMotion();
  let desiredColorHex = initialColorHex;
  let targetRotY = -0.22;
  let currentRotY = -0.22;
  let pulseTilt = 0;
  let isDragging = false;
  let lastX = 0;
  let inView = false;
  let pageVisible = !document.hidden;
  let disposed = false;
  let timerId = 0;
  let lastTime = performance.now();
  let elapsed = 0;

  function resize() {
    const w = containerEl.clientWidth || 340;
    const h = containerEl.clientHeight || 360;
    camera.aspect = w / h;
    camera.position.set(0.24, 0.56, w < 420 ? 8.1 : 7.25);
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }
  resize();

  function renderFrame() {
    renderer.render(scene, camera);
  }

  function step(dt) {
    _targetColor.set(desiredColorHex);
    const lerpT = reduced ? 1 : 1 - Math.exp(-10 * dt);
    nailMat.color.lerp(_targetColor, lerpT);
    swatchMat.color.lerp(_targetColor, lerpT);

    if (!isDragging && !reduced) {
      targetRotY += Math.sin(elapsed * 0.52) * 0.0014;
    }

    currentRotY += (targetRotY - currentRotY) * (reduced ? 1 : 1 - Math.exp(-7 * dt));
    pulseTilt *= reduced ? 0 : Math.exp(-6.5 * dt);

    nailGroup.rotation.y = currentRotY;
    nailGroup.rotation.x = 0.08 + pulseTilt * 0.14;
    swatchStandGroup.position.y = -0.44 + (reduced ? 0 : Math.sin(elapsed * 1.35) * 0.04);
    swatchStandGroup.rotation.y = reduced ? 0 : elapsed * 0.45;
    swatchStandGroup.scale.setScalar(1 + pulseTilt * 0.1);
    if (!reduced) {
      tryonBokeh.rotation.y = Math.sin(elapsed * 0.2) * 0.08;
    }
    _vA.set(0.16, -0.02, 0);
    camera.lookAt(_vA);
  }

  function scheduleNext() {
    if (disposed || !inView || !pageVisible) return;
    if (reduced && !isDragging && Math.abs(targetRotY - currentRotY) < 0.002) return;
    if (isSoftwareGl) {
      afterDraw(renderer, tick, (id) => {
        timerId = id;
      });
    } else {
      timerId = requestAnimationFrame(tick);
    }
  }

  function tick() {
    if (disposed || !inView || !pageVisible) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    elapsed += dt;
    step(dt);
    renderFrame();
    scheduleNext();
  }

  function kickLoop() {
    if (disposed) return;
    clearTimeout(timerId);
    cancelAnimationFrame(timerId);
    lastTime = performance.now();
    if (!inView || !pageVisible) {
      step(0.05);
      renderFrame();
      return;
    }
    if (isSoftwareGl) timerId = window.setTimeout(tick, 16);
    else timerId = requestAnimationFrame(tick);
  }

  step(0.016);
  renderFrame();

  const onDown = (e) => {
    isDragging = true;
    lastX = e.clientX;
    kickLoop();
  };
  const onMove = (e) => {
    if (!isDragging) return;
    const dx = e.clientX - lastX;
    lastX = e.clientX;
    targetRotY += dx * 0.014;
    kickLoop();
  };
  const onUp = () => {
    isDragging = false;
  };

  canvas.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('pointerup', onUp, { passive: true });
  window.addEventListener('pointercancel', onUp, { passive: true });

  const onResize = () => {
    resize();
    renderFrame();
  };
  window.addEventListener('resize', onResize, { passive: true });

  const io = new IntersectionObserver(
    (entries) => {
      inView = entries.some((entry) => entry.isIntersecting);
      if (inView) kickLoop();
      else {
        clearTimeout(timerId);
        cancelAnimationFrame(timerId);
      }
    },
    { threshold: 0.05 }
  );
  io.observe(containerEl);

  const onVisibility = () => {
    pageVisible = !document.hidden;
    if (pageVisible && inView) kickLoop();
    else {
      clearTimeout(timerId);
      cancelAnimationFrame(timerId);
    }
  };
  document.addEventListener('visibilitychange', onVisibility);

  const onContextLost = (e) => {
    e.preventDefault();
    if (fallbackEl) fallbackEl.hidden = false;
  };
  canvas.addEventListener('webglcontextlost', onContextLost);

  return {
    setColor(hex) {
      desiredColorHex = hex;
      pulseTilt = 1;
      targetRotY = -0.22 + (Math.random() - 0.5) * 0.14;
      if (reduced) {
        nailMat.color.set(hex);
        swatchMat.color.set(hex);
        renderFrame();
      } else {
        kickLoop();
      }
    },
    setFinish(finish) {
      applyFinish(finish);
      pulseTilt = 0.85;
      if (reduced) renderFrame();
      else kickLoop();
    },
    dispose() {
      disposed = true;
      clearTimeout(timerId);
      cancelAnimationFrame(timerId);
      io.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('resize', onResize);
      canvas.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      envTex.dispose();
      shadowTex.dispose();
      bokehTex.dispose();
      brushedMap.dispose();
      skinTextures.albedoMap.dispose();
      skinTextures.bumpMap.dispose();
      skinTextures.roughnessMap.dispose();
      renderer.dispose();
    },
  };
}
