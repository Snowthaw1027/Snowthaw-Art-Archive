/* Flagship WebGL2 2.5D Engine — st02_title_bg (Dual Heroines + Coupled Hands + Live Water FBO). */
(() => {
  "use strict";

  const RIG = window.RIG;
  const W = RIG.width, H = RIG.height;
  const isCapture = new URLSearchParams(window.location.search).has("capture");
  const isFileProto = window.location.protocol === "file:";

  const canvas = document.getElementById("glcanvas");
  const gl = canvas.getContext("webgl2", {
    alpha: false, antialias: true, depth: false, stencil: false,
    premultipliedAlpha: false, preserveDrawingBuffer: isCapture
  });
  if (!gl) { console.error("WebGL2 unavailable"); return; }
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.enable(gl.BLEND);
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
  const compile = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const prog = (vs, fs) => { const p = gl.createProgram(); gl.attachShader(p, compile(gl.VERTEX_SHADER, vs)); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); return p; };
  const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); if (!isFileProto) i.crossOrigin = "anonymous"; i.onload = () => res(i); i.onerror = () => rej(new Error(src)); i.src = src; });
  const makeTex = (img) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; };

  // Offscreen FBO for live mirror-water reflections of BOTH heroines
  const charFbo = gl.createFramebuffer();
  const charTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, charTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, charFbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, charTex, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  // ==================== Shaders ====================
  const VS_FULL = `#version 300 es
  in vec2 aPos; out vec2 vUV;
  void main() { vUV = aPos * 0.5 + 0.5; vUV.y = 1.0 - vUV.y; gl_Position = vec4(aPos, 0.0, 1.0); }`;

  const FS_BG = `#version 300 es
  precision highp float;
  in vec2 vUV; out vec4 fragColor;
  uniform sampler2D uBg, uDepth;
  uniform vec2 uCamOffsetUV, uDepthDispUV;
  uniform float uOverscan, uZoom, uTime, uTreeGlow, uResonance, uRippleAmp, uLighting;
  uniform vec3 uTint;
  uniform vec2 uRippleCenter;
  uniform float uRippleWave;

  void main() {
    vec2 sc = (vUV - 0.5) / (uOverscan * uZoom) + 0.5;
    vec2 baseUV = clamp(sc + uCamOffsetUV, 0.001, 0.999);
    float d = texture(uDepth, baseUV).r;
    vec2 sUV = clamp(baseUV - uDepthDispUV * d, 0.001, 0.999);

    // Dual-octave starlight water-mirror ripple below horizon
    float water = smoothstep(0.55, 0.62, vUV.y);
    float wDist = clamp((vUV.y - 0.56) * 2.2, 0.0, 1.0);
    float rip = (sin(vUV.y * 145.0 - uTime * 2.1 + vUV.x * 16.0) * 0.65 +
                 sin(vUV.y * 230.0 + uTime * 1.6 - vUV.x * 28.0) * 0.35) * 0.0016 * wDist * uRippleAmp;
    // Interactive expanding ring ripple from beneath joined hands
    float ringD = length((vUV - uRippleCenter) * vec2(1.77, 2.8));
    float ring = sin((ringD - uRippleWave) * 48.0) * exp(-pow((ringD - uRippleWave) * 6.0, 2.0)) * smoothstep(1.3, 0.0, uRippleWave) * 0.004 * water;
    sUV.x = clamp(sUV.x + rip + ring, 0.001, 0.999);

    vec3 col = texture(uBg, sUV).rgb;

    // World Tree warm cherry-pink resonance bloom (gentle, never blows out Grace's face!)
    vec2 td = (vUV - vec2(0.77, 0.31)) * vec2(1.18, 0.92);
    float tg = exp(-dot(td, td) * 3.8) * (uTreeGlow * (0.85 + 0.15 * sin(uTime * 1.05)) + uResonance * 0.14) * uLighting * 0.68;
    col = 1.0 - (1.0 - col) * (1.0 - vec3(1.0, 0.78, 0.94) * tg);

    // Sparkling Fresnel water glints
    float glint = pow(0.5 + 0.5 * sin(vUV.x * 42.0 + uTime * 1.4 + sin(vUV.y * 90.0)), 9.0) * water * (0.14 + uResonance * 0.12) * uLighting;
    col = 1.0 - (1.0 - col) * (1.0 - vec3(0.92, 0.85, 1.0) * glint);

    col *= uTint;
    fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  }`;

  const FS_REFLECT = `#version 300 es
  precision highp float;
  in vec2 vUV; out vec4 fragColor;
  uniform sampler2D uCharTex;
  uniform float uTime, uRippleAmp, uHorizonUVY;
  uniform vec2 uRippleCenter;
  uniform float uRippleWave;
  void main() {
    float footY = 0.90;
    if (vUV.y < footY - 0.025) discard;
    float dist = vUV.y - (footY - 0.015);
    float fade = smoothstep(0.0, 0.025, dist) * exp(-dist * 10.5);
    if (fade < 0.004) discard;
    vec2 rUV = vec2(vUV.x, (footY - 0.015) - dist * 0.95);
    float rip = sin(dist * 240.0 - uTime * 2.5 + vUV.x * 24.0) * 0.0022 * uRippleAmp;
    rUV.x += rip;
    if (rUV.y < 0.01 || rUV.y > 0.99) discard;
    vec4 c = texture(uCharTex, vec2(clamp(rUV.x, 0.001, 0.999), 1.0 - rUV.y));
    fragColor = vec4(c.rgb * vec3(0.76, 0.82, 1.0), c.a * fade * 0.34);
  }`;

  const VS_MESH = `#version 300 es
  in vec2 aPosPx; in vec2 aUV; out vec2 vUV, vScreenUV;
  uniform vec2 uCanvasSize; uniform float uOverscan, uZoom;
  void main() {
    vec2 norm = (aPosPx / uCanvasSize - 0.5) * (uOverscan * uZoom);
    vec2 ndc = norm * 2.0; ndc.y = -ndc.y;
    gl_Position = vec4(ndc, 0.0, 1.0);
    vUV = aUV; vScreenUV = norm + 0.5;
  }`;

  const FS_SPRITE = `#version 300 es
  precision highp float;
  in vec2 vUV, vScreenUV; out vec4 fragColor;
  uniform sampler2D uTex; uniform float uAlpha, uRim, uLighting; uniform vec3 uRimCol;
  void main() {
    vec4 c = texture(uTex, vUV);
    if (c.a < 0.002) discard;
    if (uRim > 0.001) {
      float lum = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      float rm = smoothstep(0.56, 0.92, lum) * smoothstep(0.20, 0.88, vScreenUV.x);
      c.rgb = 1.0 - (1.0 - c.rgb) * (1.0 - uRimCol * rm * uRim * uLighting);
    }
    c.a *= uAlpha; fragColor = c;
  }`;

  const FS_HEAD = `#version 300 es
  precision highp float;
  in vec2 vUV; out vec4 fragColor;
  uniform sampler2D uOpen, uClosed, uSmile;
  uniform float uBlink, uWSmile;
  void main() {
    float bStep = step(0.45, uBlink);
    float sStep = smoothstep(0.32, 0.68, uWSmile);
    vec4 c = mix(texture(uOpen, vUV), texture(uClosed, vUV), bStep);
    if (sStep > 0.001) c = mix(c, texture(uSmile, vUV), sStep);
    if (c.a < 0.002) discard;
    fragColor = c;
  }`;

  const VS_PART = `#version 300 es
  in vec2 aQuad; in vec4 aInst0, aInst1;
  out vec2 vAtlasUV; out float vAlpha, vClear;
  uniform vec2 uCanvasSize, uFace1, uFace2;
  uniform float uOverscan, uZoom;
  void main() {
    float c = cos(aInst0.w), s = sin(aInst0.w);
    vec2 lc = aQuad * aInst0.z;
    vec2 pPx = aInst0.xy + vec2(lc.x * c - lc.y * s, lc.x * s + lc.y * c);
    vec2 norm = (pPx / uCanvasSize - 0.5) * (uOverscan * uZoom);
    vec2 ndc = norm * 2.0; ndc.y = -ndc.y;
    gl_Position = vec4(ndc, 0.0, 1.0);
    float cell = floor(aInst1.x + 0.5);
    vec2 cUV = vec2(aQuad.x + 0.5, 0.5 - aQuad.y);
    vAtlasUV = vec2((mod(cell, 4.0) + cUV.x) / 4.0, (floor(cell / 4.0) + cUV.y) / 2.0);
    vAlpha = aInst1.y;
    // Keep foreground bokeh clear of BOTH heroines' faces!
    float f1 = smoothstep(0.55, 1.25, length((pPx - uFace1) / vec2(98.0, 88.0)));
    float f2 = smoothstep(0.55, 1.25, length((pPx - uFace2) / vec2(98.0, 88.0)));
    vClear = mix(1.0, 0.14 + 0.86 * min(f1, f2), aInst1.w);
  }`;

  const FS_PART = `#version 300 es
  precision highp float;
  in vec2 vAtlasUV; in float vAlpha, vClear; out vec4 fragColor;
  uniform sampler2D uAtlas;
  void main() { vec4 c = texture(uAtlas, vAtlasUV); float a = c.a * vAlpha * vClear; if (a < 0.004) discard; fragColor = vec4(c.rgb, a); }`;

  const FS_LIGHT = `#version 300 es
  precision highp float;
  in vec2 vUV; out vec4 fragColor;
  uniform float uResonance, uTreeGlow, uLighting, uVignette;
  uniform vec2 uRippleCenter; uniform float uRippleWave;
  void main() {
    vec2 td = (vUV - vec2(0.77, 0.30)) * vec2(1.2, 0.9);
    float tg = exp(-dot(td, td) * 4.5) * (uTreeGlow * 0.14 + uResonance * 0.16) * uLighting;
    float rd = length((vUV - uRippleCenter) * vec2(1.77, 2.6));
    float ring = exp(-pow((rd - uRippleWave) * 18.0, 2.0)) * smoothstep(1.25, 0.05, uRippleWave) * 0.36 * uLighting * step(0.55, vUV.y);
    vec3 g = vec3(1.0, 0.82, 0.96) * tg + vec3(0.84, 0.90, 1.0) * ring;
    float l = max(g.r, max(g.g, g.b));
    if (l > 0.002) fragColor = vec4(g / max(l, 0.001), clamp(l, 0.0, 0.24));
    else fragColor = vec4(0.08, 0.09, 0.20, smoothstep(0.45, 1.06, length((vUV - 0.5) * vec2(1.1, 1.05))) * uVignette * 0.36);
  }`;

  const pBg = prog(VS_FULL, FS_BG);
  const pRefl = prog(VS_FULL, FS_REFLECT);
  const pMesh = prog(VS_MESH, FS_SPRITE);
  const pHead = prog(VS_MESH, FS_HEAD);
  const pPart = prog(VS_PART, FS_PART);
  const pLight = prog(VS_FULL, FS_LIGHT);

  const fullVao = gl.createVertexArray(); gl.bindVertexArray(fullVao);
  const fullBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, fullBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  function createMesh(bbox, nx, ny) {
    const [x0, y0, x1, y1] = bbox, count = (nx + 1) * (ny + 1);
    const bp = new Float32Array(count * 2), dp = new Float32Array(count * 2), uvs = new Float32Array(count * 2);
    let k = 0;
    for (let j = 0; j <= ny; j++) {
      const py = y0 + ((y1 - y0) * j) / ny;
      for (let i = 0; i <= nx; i++) {
        const px = x0 + ((x1 - x0) * i) / nx;
        bp[k] = px; bp[k + 1] = py; dp[k] = px; dp[k + 1] = py; uvs[k] = px / W; uvs[k + 1] = py / H; k += 2;
      }
    }
    const idx = new Uint16Array(nx * ny * 6); let q = 0;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
      idx[q++] = a; idx[q++] = b; idx[q++] = c; idx[q++] = b; idx[q++] = d; idx[q++] = c;
    }
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const pb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, pb); gl.bufferData(gl.ARRAY_BUFFER, dp, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const ub = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ub); gl.bufferData(gl.ARRAY_BUFFER, uvs, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    return { vao, pb, bp, dp, count, idxCount: idx.length };
  }
  const upload = (m) => { gl.bindBuffer(gl.ARRAY_BUFFER, m.pb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, m.dp); };
  const meshes = {}; for (const [k, s] of Object.entries(RIG.meshes)) meshes[k] = createMesh(s.bbox, s.nx, s.ny);

  function makeParts(maxCount, fg) {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const qb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, qb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const data = new Float32Array(maxCount * 8);
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ib); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 0); gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 16); gl.vertexAttribDivisor(2, 1);
    const pool = [];
    for (let i = 0; i < maxCount; i++) {
      const isStar = i % 2 === 1;
      pool.push({
        x: Math.random() * W, y: Math.random() * H,
        vx: (isStar ? -10 : -34) - Math.random() * 18,
        vy: (isStar ? -22 : -14) - Math.random() * 14,
        size: (isStar ? (16 + Math.random() * 24) : (26 + Math.random() * 32)) * (fg ? 1.55 : 1.0),
        rot: Math.random() * Math.PI * 2, vrot: (Math.random() - 0.5) * 1.1,
        cell: isStar ? (4 + (i % 4)) : (i % 4),
        phase: Math.random() * Math.PI * 2, alphaBase: (isStar ? 0.52 : 0.60) + Math.random() * 0.25, isStar
      });
    }
    return { vao, ib, data, pool, maxCount, fg };
  }
  const midParts = makeParts(50, false), fgParts = makeParts(30, true);
  let rng = 55109; const detRand = () => ((rng = (rng * 1664525 + 1013904223) >>> 0) / 4294967296);

  // ==================== State ====================
  const props = { preset: 0, parallax: 1.0, wind: 1.0, lighting: 1.0, fxDensity: 1.0, autoPerform: true, fpsLimit: 60 };
  window.wallpaperPropertyListener = {
    applyUserProperties(p) {
      if (p.preset) props.preset = clamp(parseInt(p.preset.value, 10) || 0, 0, RIG.presets.length - 1);
      if (p.parallax) props.parallax = p.parallax.value / 100;
      if (p.wind) props.wind = p.wind.value / 100;
      if (p.lighting) props.lighting = p.lighting.value / 100;
      if (p.fx_density) props.fxDensity = p.fx_density.value / 100;
      if (p.auto_perform) props.autoPerform = Boolean(p.auto_perform.value);
      if (p.fpslimit) props.fpsLimit = parseInt(p.fpslimit.value, 10) || 0;
    }
  };

  let simTime = 0, mTX = 0, mTY = 0, mx = 0, my = 0, prevMX = 0;
  let resonance = 0, rippleWave = 2.0, smileTimer = 0, autoTimer = 13.0, wSmile = 0;
  let b1 = { active: false, phase: 0, t: 0, val: 0, next: 1.6, dbl: false, is2: false };
  let b2 = { active: false, phase: 0, t: 0, val: 0, next: 2.9, dbl: false, is2: false };
  const trigBlink = (b, dbl = false) => { b.active = true; b.phase = 0; b.t = 0; b.dbl = dbl; b.is2 = false; };
  const makeSp = (k, d) => ({ x: 0, v: 0, k, d });
  const stepSp = (s, t, dt) => { s.v += ((t - s.x) * s.k - s.v * s.d) * dt; s.x += s.v * dt; return s.x; };
  const spHair = makeSp(17, 3.2), spCape = makeSp(14, 2.8), spSkirt = makeSp(16, 3.1);

  function triggerHandsSmile() {
    smileTimer = 1.9;
    rippleWave = 0.0;
    resonance = Math.max(resonance, 0.38);
  }
  function triggerTreeResonance() {
    resonance = 1.15;
    rippleWave = 0.0;
  }

  window.addEventListener("pointermove", (e) => { mTX = clamp((e.clientX / window.innerWidth) * 2 - 1, -1, 1); mTY = clamp((e.clientY / window.innerHeight) * 2 - 1, -1, 1); });
  window.addEventListener("pointerleave", () => { mTX = 0; mTY = 0; });
  window.addEventListener("pointerdown", (e) => {
    const ux = e.clientX / window.innerWidth;
    if (ux > 0.62) triggerTreeResonance();
    else triggerHandsSmile();
  });
  window.addEventListener("keydown", (e) => {
    if (e.key === "1") props.preset = 0;
    else if (e.key === "2") props.preset = 1;
    else if (e.key === "3") props.preset = 2;
    else if (e.key === " " || e.key.toLowerCase() === "e") triggerHandsSmile();
    else if (e.key.toLowerCase() === "q") triggerTreeResonance();
  });

  function resize() {
    const dpr = isCapture ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(2, Math.floor(window.innerWidth * dpr));
    const h = Math.max(2, Math.floor(window.innerHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }
  window.addEventListener("resize", resize); resize();

  function stepBlink(b, dt, minI, maxI) {
    if (!isCapture && !b.active) {
      b.next -= dt;
      if (b.next <= 0) { trigBlink(b, Math.random() < 0.18); b.next = lerp(minI, maxI, Math.random()); }
    }
    if (!b.active) return;
    b.t += dt;
    const spd = b.is2 ? 0.78 : 1.0;
    const dC = RIG.motion.blinkCloseDur * spd, dH = RIG.motion.blinkHoldDur * spd, dO = RIG.motion.blinkOpenDur * spd;
    if (b.phase === 0) { const u = clamp(b.t / dC, 0, 1); b.val = u * u * (3 - 2 * u); if (u >= 1) { b.phase = 1; b.t = 0; } }
    else if (b.phase === 1) { b.val = 1; if (b.t >= dH) { b.phase = 2; b.t = 0; } }
    else if (b.phase === 2) { const u = clamp(b.t / dO, 0, 1); b.val = 1 - (1 - Math.pow(1 - u, 2.2)); if (u >= 1) { b.val = 0; if (b.dbl && !b.is2) { b.phase = 3; b.t = 0; } else { b.active = false; b.dbl = false; } } }
    else { b.val = 0; if (b.t >= 0.13) { b.phase = 0; b.t = 0; b.is2 = true; b.dbl = false; } }
  }

  function guardBorder(bx, by, dx, dy) {
    const gx0 = 0.08 * W, gy0 = 0.07 * H;
    let gx = dx, gy = dy;
    if (bx < gx0 && gx > 0) gx *= smoothstep(0, gx0, bx);
    if (bx > W - gx0 && gx < 0) gx *= smoothstep(0, gx0, W - bx);
    if (by < gy0 && gy > 0) gy *= smoothstep(0, gy0, by);
    if (by > H - gy0 && gy < 0) gy *= smoothstep(0, gy0, H - by);
    return [gx, gy];
  }

  function deformAll(t, gustEnv, windScale) {
    const prx = props.parallax;
    const pX = mx * RIG.parallax.chars[0] * prx, pY = my * RIG.parallax.chars[1] * prx;
    const hPX = mx * RIG.parallax.heads[0] * prx, hPY = my * RIG.parallax.heads[1] * prx;
    // Coupled subtle float so joined hands ALWAYS stay locked together!
    const br1 = Math.sin(t * (Math.PI * 2 / RIG.motion.c1BreathPeriod));
    const br2 = Math.sin(t * (Math.PI * 2 / RIG.motion.c2BreathPeriod) + RIG.motion.c2PhaseOffset);
    const sharedHandY = -(br1 + br2) * 1.6;
    const sharedHandX = Math.sin(t * 0.7) * 1.4;
    const lean = wSmile * 0.026; // gentle mutual lean toward each other on smile!

    // c1 (Grace, right)
    const [c1hx, c1hy] = RIG.pivots.c1HeadNeck;
    {
      const m = meshes.c1Body, bp = m.bp, dp = m.dp;
      for (let i = 0; i < m.count * 2; i += 2) {
        const bx = bp[i], by = bp[i + 1];
        const fPin = smoothstep(RIG.pivots.c1FootY, 640, by);
        const upper = smoothstep(RIG.pivots.c1FootY, 320, by);
        const [dx, dy] = guardBorder(bx, by, pX + sharedHandX * upper, pY + (sharedHandY - br1 * 2.2) * fPin * upper);
        dp[i] = bx + dx; dp[i + 1] = by + dy;
      }
      upload(m);
    }
    {
      const m = meshes.c1Cape, bp = m.bp, dp = m.dp;
      for (let i = 0; i < m.count * 2; i += 2) {
        const bx = bp[i], by = bp[i + 1];
        const d = clamp((by - 340) / 480.0, 0, 1);
        const w = Math.pow(d, 1.2);
        const wave = (Math.sin(t * 1.95 - bx * 0.009) * 12.5 + Math.sin(t * 3.4 - bx * 0.018) * 3.8) * gustEnv * windScale;
        dp[i] = bx + pX + (wave + spCape.x * 18.0) * w;
        dp[i + 1] = by + pY + Math.cos(t * 1.6 - bx * 0.007) * 5.0 * w * gustEnv * windScale + sharedHandY * (1 - d * 0.5);
      }
      upload(m);
    }
    {
      const m = meshes.c1HairBack, bp = m.bp, dp = m.dp;
      for (let i = 0; i < m.count * 2; i += 2) {
        const bx = bp[i], by = bp[i + 1];
        const d = clamp(Math.hypot(bx - c1hx, by - 220) / 520.0, 0, 1);
        const w = Math.pow(d, 1.15);
        const wave = (Math.sin(t * 2.25 - bx * 0.011 - by * 0.004) * 14.0 + Math.sin(t * 4.0 - bx * 0.022) * 4.2) * gustEnv * windScale;
        dp[i] = bx + pX + (wave + spHair.x * 16.0) * w;
        dp[i + 1] = by + pY + Math.cos(t * 1.9 - bx * 0.009) * 5.2 * w * gustEnv * windScale + sharedHandY * (1 - d * 0.5);
      }
      upload(m);
    }
    {
      const m = meshes.c1HairFront, bp = m.bp, dp = m.dp;
      for (let i = 0; i < m.count * 2; i += 2) {
        const bx = bp[i], by = bp[i + 1];
        const d = clamp(Math.hypot(bx - c1hx, by - 245) / 480.0, 0, 1);
        const wave = Math.sin(t * 2.35 - bx * 0.012) * 11.0 * d * gustEnv * windScale;
        dp[i] = bx + hPX * 0.85 + (wave + spHair.x * 12.0) * d;
        dp[i + 1] = by + hPY * 0.85 + Math.cos(t * 2.0 - by * 0.008) * 3.8 * d + sharedHandY * 0.8;
      }
      upload(m);
    }
    {
      const m = meshes.c1Head, bp = m.bp, dp = m.dp;
      const roll = mx * RIG.parallax.headRollRad * prx + Math.sin(t * 0.48) * 0.010 - lean;
      const cr = Math.cos(roll), sr = Math.sin(roll);
      for (let i = 0; i < m.count * 2; i += 2) {
        const rx = bp[i] - c1hx, ry = bp[i + 1] - c1hy;
        dp[i] = c1hx + (rx * cr - ry * sr) + hPX + sharedHandX;
        dp[i + 1] = c1hy + (rx * sr + ry * cr) + hPY + sharedHandY - br1 * 2.4;
      }
      upload(m);
    }

    // c2 (Rozelica, left) — independent skirt & hairback!
    const [c2hx, c2hy] = RIG.pivots.c2HeadNeck;
    {
      const m = meshes.c2Body, bp = m.bp, dp = m.dp;
      for (let i = 0; i < m.count * 2; i += 2) {
        const bx = bp[i], by = bp[i + 1];
        const fPin = smoothstep(RIG.pivots.c2FootY, 560, by);
        const upper = smoothstep(RIG.pivots.c2FootY, 260, by);
        dp[i] = bx + pX + sharedHandX * upper;
        dp[i + 1] = by + pY + (sharedHandY - br2 * 2.2) * fPin * upper;
      }
      upload(m);
    }
    {
      const m = meshes.c2Skirt, bp = m.bp, dp = m.dp;
      for (let i = 0; i < m.count * 2; i += 2) {
        const bx = bp[i], by = bp[i + 1];
        const d = clamp(Math.hypot(bx - RIG.pivots.c2Waist[0], by - RIG.pivots.c2Waist[1]) / 320.0, 0, 1);
        const w = Math.pow(d, 1.2);
        const wave = (Math.sin(t * 2.15 + bx * 0.015) * 11.5 + Math.sin(t * 3.9 + bx * 0.025) * 3.4) * gustEnv * windScale;
        dp[i] = bx + pX + sharedHandX + (wave + spSkirt.x * 16.0) * w;
        dp[i + 1] = by + pY + sharedHandY + Math.cos(t * 1.8 + bx * 0.011) * 4.0 * w * gustEnv * windScale;
      }
      upload(m);
    }
    {
      const m = meshes.c2HairBack, bp = m.bp, dp = m.dp;
      for (let i = 0; i < m.count * 2; i += 2) {
        const bx = bp[i], by = bp[i + 1];
        const d = clamp((c2hx - bx) / 380.0, 0, 1);
        const w = Math.pow(d, 1.15);
        const wave = (Math.sin(t * 2.4 + bx * 0.013) * 12.0 + Math.sin(t * 4.2 + bx * 0.024) * 3.5) * gustEnv * windScale;
        const [dx, dy] = guardBorder(bx, by, pX + sharedHandX + (wave + spHair.x * 14.0) * w, pY + sharedHandY + Math.cos(t * 2.0 + bx * 0.01) * 5.0 * w * gustEnv * windScale);
        dp[i] = bx + dx; dp[i + 1] = by + dy;
      }
      upload(m);
    }
    {
      const m = meshes.c2Head, bp = m.bp, dp = m.dp;
      const roll = mx * RIG.parallax.headRollRad * prx + Math.cos(t * 0.52) * 0.010 + lean;
      const cr = Math.cos(roll), sr = Math.sin(roll);
      for (let i = 0; i < m.count * 2; i += 2) {
        const rx = bp[i] - c2hx, ry = bp[i + 1] - c2hy;
        dp[i] = c2hx + (rx * cr - ry * sr) + hPX + sharedHandX;
        dp[i + 1] = c2hy + (rx * sr + ry * cr) + hPY + sharedHandY - br2 * 2.4;
      }
      upload(m);
    }
  }

  function updateParticles(ps, dt, windScale, camX, camY) {
    const active = Math.min(ps.maxCount, Math.round(ps.maxCount * clamp(props.fxDensity * RIG.presets[props.preset].fx, 0, 1.48)));
    const arr = ps.data, pf = ps.fg ? 1.4 : -0.2;
    for (let i = 0; i < ps.maxCount; i++) {
      const p = ps.pool[i];
      if (i >= active) { arr[i * 8 + 5] = 0; continue; }
      const rBoost = 1.0 + resonance * 0.85;
      p.x += p.vx * (0.85 + 0.3 * windScale) * dt;
      p.y += p.vy * rBoost * dt + Math.sin(simTime * 1.4 + p.phase) * 10 * dt;
      p.rot += p.vrot * dt;
      if (p.x < -80) { p.x = W + 60; p.y = (isCapture ? detRand() : Math.random()) * H; }
      if (p.y < -80) { p.y = H + 60; p.x = (isCapture ? detRand() : Math.random()) * W; }
      const tw = p.isStar ? (0.45 + 0.55 * Math.sin(simTime * 3.5 + p.phase)) : 1.0;
      arr[i * 8 + 0] = p.x + camX * pf; arr[i * 8 + 1] = p.y + camY * pf;
      arr[i * 8 + 2] = p.size; arr[i * 8 + 3] = p.rot;
      arr[i * 8 + 4] = p.cell; arr[i * 8 + 5] = p.alphaBase * tw;
      arr[i * 8 + 6] = p.isStar ? 1 : 0; arr[i * 8 + 7] = ps.fg ? 1 : 0.15;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, ps.ib); gl.bufferSubData(gl.ARRAY_BUFFER, 0, arr);
  }

  let textures = null;
  function step(dt, ox, oy, opts) {
    const safeDt = Math.min(Math.max(dt, 0.0001), 0.05);
    simTime += safeDt;
    if (ox !== undefined && oy !== undefined) { mTX = clamp(ox, -1, 1); mTY = clamp(oy, -1, 1); }
    if (opts) {
      if (opts.preset !== undefined) props.preset = clamp(opts.preset, 0, RIG.presets.length - 1);
      if (opts.blink) { trigBlink(b1, Boolean(opts.doubleBlink)); if (!opts.doubleBlink) b2.next = 0.25; else trigBlink(b2, false); }
      if (opts.glitchPulse) triggerHandsSmile();
    }
    const f = 1 - Math.exp(-safeDt * 6.0);
    mx = lerp(mx, mTX, f); my = lerp(my, mTY, f);
    const vel = clamp((mx - prevMX) / safeDt, -6, 6); prevMX = mx;

    resonance = Math.max(0, resonance - safeDt * 0.34);
    if (rippleWave < 1.6) rippleWave += safeDt * 0.65;
    if (smileTimer > 0) smileTimer = Math.max(0, smileTimer - safeDt);
    if (!isCapture && props.autoPerform && smileTimer <= 0) {
      autoTimer -= safeDt;
      if (autoTimer <= 0) { triggerHandsSmile(); autoTimer = 16.0; }
    }
    wSmile = lerp(wSmile, smileTimer > 0 ? 1.0 : 0.0, 1 - Math.exp(-safeDt * 5.0));

    const preset = RIG.presets[props.preset];
    const windScale = props.wind * preset.wind;
    const gustEnv = 0.72 + 0.28 * Math.sin(simTime * 0.58) + 0.14 * Math.sin(simTime * 1.25 + 0.7) + resonance * 0.45;
    stepSp(spHair, -mx * 0.42 + vel * 0.10, safeDt);
    stepSp(spCape, -mx * 0.38 + vel * 0.09, safeDt);
    stepSp(spSkirt, -mx * 0.36 + vel * 0.09, safeDt);

    stepBlink(b1, safeDt, 4.4, 6.2);
    stepBlink(b2, safeDt, 4.9, 6.9);
    if (isCapture && b2.next > 0 && b2.next < 10) {
      b2.next -= safeDt;
      if (b2.next <= 0) { trigBlink(b2, false); b2.next = 99; }
    }

    deformAll(simTime, gustEnv, windScale);
    const cx = mx * RIG.parallax.bgCamX * props.parallax, cy = my * RIG.parallax.bgCamY * props.parallax;
    updateParticles(midParts, safeDt, windScale, cx, cy);
    updateParticles(fgParts, safeDt, windScale, cx, cy);
  }

  function drawMesh(m, tex, rim = 0, zoom = 1.0, rimCol = [0.95, 0.88, 1.0]) {
    gl.useProgram(pMesh); gl.bindVertexArray(m.vao);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(gl.getUniformLocation(pMesh, "uTex"), 0);
    gl.uniform2f(gl.getUniformLocation(pMesh, "uCanvasSize"), W, H);
    gl.uniform1f(gl.getUniformLocation(pMesh, "uOverscan"), RIG.overscan);
    gl.uniform1f(gl.getUniformLocation(pMesh, "uZoom"), zoom);
    gl.uniform1f(gl.getUniformLocation(pMesh, "uAlpha"), 1.0);
    gl.uniform1f(gl.getUniformLocation(pMesh, "uRim"), rim);
    gl.uniform3f(gl.getUniformLocation(pMesh, "uRimCol"), rimCol[0], rimCol[1], rimCol[2]);
    gl.uniform1f(gl.getUniformLocation(pMesh, "uLighting"), props.lighting * RIG.presets[props.preset].lighting);
    gl.drawElements(gl.TRIANGLES, m.idxCount, gl.UNSIGNED_SHORT, 0);
  }

  function drawHead(m, tOpen, tClosed, tSmile, bVal, smileAmt, zoom) {
    gl.useProgram(pHead); gl.bindVertexArray(m.vao);
    const bt = (u, n, tex) => { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(gl.getUniformLocation(pHead, n), u); };
    bt(0, "uOpen", tOpen); bt(1, "uClosed", tClosed); bt(2, "uSmile", tSmile);
    gl.uniform2f(gl.getUniformLocation(pHead, "uCanvasSize"), W, H);
    gl.uniform1f(gl.getUniformLocation(pHead, "uOverscan"), RIG.overscan);
    gl.uniform1f(gl.getUniformLocation(pHead, "uZoom"), zoom);
    gl.uniform1f(gl.getUniformLocation(pHead, "uBlink"), bVal);
    gl.uniform1f(gl.getUniformLocation(pHead, "uWSmile"), smileAmt);
    gl.drawElements(gl.TRIANGLES, m.idxCount, gl.UNSIGNED_SHORT, 0);
  }

  function drawChars(zoom) {
    drawMesh(meshes.c1HairBack, textures.c1HairBack, 0.16, zoom, [0.90, 0.94, 1.0]);
    drawMesh(meshes.c1Cape, textures.c1Cape, 0.10, zoom, [0.90, 0.92, 1.0]);
    drawMesh(meshes.c1Body, textures.c1Body, 0.08, zoom, [0.94, 0.94, 1.0]);
    drawHead(meshes.c1Head, textures.c1HeadOpen, textures.c1HeadClosed, textures.c1HeadSmile, b1.val, wSmile, zoom);
    drawMesh(meshes.c1HairFront, textures.c1HairFront, 0.16, zoom, [0.92, 0.95, 1.0]);
    drawMesh(meshes.c2HairBack, textures.c2HairBack, 0.16, zoom, [1.0, 0.88, 0.94]);
    drawMesh(meshes.c2Body, textures.c2Body, 0.08, zoom, [1.0, 0.92, 0.95]);
    drawMesh(meshes.c2Skirt, textures.c2Skirt, 0.06, zoom, [1.0, 0.88, 0.94]);
    drawHead(meshes.c2Head, textures.c2HeadOpen, textures.c2HeadClosed, textures.c2HeadSmile, b2.val, wSmile, zoom);
  }

  function render() {
    const preset = RIG.presets[props.preset];
    const zoom = 1.0 + Math.sin(simTime * (Math.PI * 2 / 4.8)) * 0.0022;

    // Pass A: Render both heroines into offscreen FBO for live starlight water reflection
    gl.bindFramebuffer(gl.FRAMEBUFFER, charFbo);
    gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    drawChars(zoom);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // Pass B: Main frame
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0.08, 0.09, 0.19, 1); gl.clear(gl.COLOR_BUFFER_BIT);

    gl.useProgram(pBg); gl.bindVertexArray(fullVao);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, textures.bg);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, textures.depth);
    gl.uniform1i(gl.getUniformLocation(pBg, "uBg"), 0);
    gl.uniform1i(gl.getUniformLocation(pBg, "uDepth"), 1);
    gl.uniform2f(gl.getUniformLocation(pBg, "uCamOffsetUV"), mx * RIG.parallax.bgCamX * props.parallax / W, my * RIG.parallax.bgCamY * props.parallax / H);
    gl.uniform2f(gl.getUniformLocation(pBg, "uDepthDispUV"), mx * RIG.parallax.depthDispX * props.parallax / W, my * RIG.parallax.depthDispY * props.parallax / H);
    gl.uniform1f(gl.getUniformLocation(pBg, "uOverscan"), RIG.overscan);
    gl.uniform1f(gl.getUniformLocation(pBg, "uZoom"), zoom);
    gl.uniform1f(gl.getUniformLocation(pBg, "uTime"), simTime);
    gl.uniform1f(gl.getUniformLocation(pBg, "uTreeGlow"), preset.treeGlow);
    gl.uniform1f(gl.getUniformLocation(pBg, "uResonance"), resonance);
    gl.uniform1f(gl.getUniformLocation(pBg, "uRippleAmp"), preset.rippleAmp);
    gl.uniform1f(gl.getUniformLocation(pBg, "uLighting"), props.lighting * preset.lighting);
    gl.uniform3f(gl.getUniformLocation(pBg, "uTint"), preset.tint[0], preset.tint[1], preset.tint[2]);
    gl.uniform2f(gl.getUniformLocation(pBg, "uRippleCenter"), 0.34, 0.88);
    gl.uniform1f(gl.getUniformLocation(pBg, "uRippleWave"), rippleWave);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // Live water-mirror reflections
    gl.useProgram(pRefl); gl.bindVertexArray(fullVao);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, charTex);
    gl.uniform1i(gl.getUniformLocation(pRefl, "uCharTex"), 0);
    gl.uniform1f(gl.getUniformLocation(pRefl, "uTime"), simTime);
    gl.uniform1f(gl.getUniformLocation(pRefl, "uRippleAmp"), preset.rippleAmp);
    gl.uniform1f(gl.getUniformLocation(pRefl, "uHorizonUVY"), RIG.pivots.horizonY / H);
    gl.uniform2f(gl.getUniformLocation(pRefl, "uRippleCenter"), 0.34, 0.88);
    gl.uniform1f(gl.getUniformLocation(pRefl, "uRippleWave"), rippleWave);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // Midground petals/stars
    gl.useProgram(pPart); gl.bindVertexArray(midParts.vao);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, textures.fxAtlas);
    gl.uniform1i(gl.getUniformLocation(pPart, "uAtlas"), 0);
    gl.uniform2f(gl.getUniformLocation(pPart, "uCanvasSize"), W, H);
    gl.uniform2f(gl.getUniformLocation(pPart, "uFace1"), RIG.pivots.c1Face[0], RIG.pivots.c1Face[1]);
    gl.uniform2f(gl.getUniformLocation(pPart, "uFace2"), RIG.pivots.c2Face[0], RIG.pivots.c2Face[1]);
    gl.uniform1f(gl.getUniformLocation(pPart, "uOverscan"), RIG.overscan);
    gl.uniform1f(gl.getUniformLocation(pPart, "uZoom"), zoom);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, midParts.maxCount);

    drawChars(zoom);

    // Foreground bokeh petals/stars
    gl.useProgram(pPart); gl.bindVertexArray(fgParts.vao);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, textures.fxBokeh);
    gl.uniform1i(gl.getUniformLocation(pPart, "uAtlas"), 0);
    gl.uniform2f(gl.getUniformLocation(pPart, "uCanvasSize"), W, H);
    gl.uniform2f(gl.getUniformLocation(pPart, "uFace1"), RIG.pivots.c1Face[0], RIG.pivots.c1Face[1]);
    gl.uniform2f(gl.getUniformLocation(pPart, "uFace2"), RIG.pivots.c2Face[0], RIG.pivots.c2Face[1]);
    gl.uniform1f(gl.getUniformLocation(pPart, "uOverscan"), RIG.overscan);
    gl.uniform1f(gl.getUniformLocation(pPart, "uZoom"), zoom);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, fgParts.maxCount);

    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.useProgram(pLight); gl.bindVertexArray(fullVao);
    gl.uniform1f(gl.getUniformLocation(pLight, "uResonance"), resonance);
    gl.uniform1f(gl.getUniformLocation(pLight, "uTreeGlow"), preset.treeGlow);
    gl.uniform1f(gl.getUniformLocation(pLight, "uLighting"), props.lighting * preset.lighting);
    gl.uniform1f(gl.getUniformLocation(pLight, "uVignette"), preset.vignette);
    gl.uniform2f(gl.getUniformLocation(pLight, "uRippleCenter"), 0.34, 0.88);
    gl.uniform1f(gl.getUniformLocation(pLight, "uRippleWave"), rippleWave);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  let readBuf = null, lastTime = 0, hidden = false;
  document.addEventListener("visibilitychange", () => { hidden = document.hidden; if (!hidden) lastTime = performance.now(); });

  async function init() {
    const entries = Object.entries(RIG.assets);
    const loaded = await Promise.all(entries.map(([, p]) => loadImg(p)));
    textures = {}; for (let i = 0; i < entries.length; i++) textures[entries[i][0]] = makeTex(loaded[i]);
    step(0.016, 0, 0, {}); render();
    if (isCapture) {
      window.__captureStep = (dt, x, y, opts) => { step(dt, x, y, opts || {}); render(); return true; };
      window.__captureStepAndPost = async (dt, x, y, opts, url) => {
        step(dt, x, y, opts || {}); render();
        const bytes = canvas.width * canvas.height * 4;
        if (!readBuf || readBuf.length !== bytes) readBuf = new Uint8Array(bytes);
        gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, readBuf);
        const r = await fetch(url, { method: "POST", body: readBuf });
        if (!r.ok) throw new Error("POST failed");
        return true;
      };
    } else {
      lastTime = performance.now();
      const loop = (now) => {
        requestAnimationFrame(loop); if (hidden) return;
        const rdt = (now - lastTime) * 0.001;
        if (props.fpsLimit > 0 && rdt < 1 / (props.fpsLimit + 2)) return;
        lastTime = now; step(Math.min(rdt, 0.05)); render();
      };
      requestAnimationFrame(loop);
    }
    return true;
  }
  window.__captureReady = init().catch((e) => { console.error(e); return false; });
})();
