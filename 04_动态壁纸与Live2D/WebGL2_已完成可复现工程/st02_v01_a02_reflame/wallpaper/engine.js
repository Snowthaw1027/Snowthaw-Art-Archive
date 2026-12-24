/* Flagship WebGL2 2.5D Engine — st02_v01_a02_reflame (4-Plane Winter Ruins + Re:Flame Memory Shards). */
(() => {
  "use strict";
  const RIG = window.RIG, W = RIG.width, H = RIG.height;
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

  const VS_FULL = `#version 300 es
  in vec2 aPos; out vec2 vUV;
  void main() { vUV = aPos * 0.5 + 0.5; vUV.y = 1.0 - vUV.y; gl_Position = vec4(aPos, 0.0, 1.0); }`;

  const FS_BG = `#version 300 es
  precision highp float;
  in vec2 vUV; out vec4 fragColor;
  uniform sampler2D uBg, uDepth;
  uniform vec2 uCamOffsetUV, uDepthDispUV;
  uniform float uOverscan, uZoom, uTime, uDawnGlow, uFlash, uLighting;
  uniform vec3 uTint;

  void main() {
    vec2 sc = (vUV - 0.5) / (uOverscan * uZoom) + 0.5;
    vec2 baseUV = clamp(sc + uCamOffsetUV, 0.001, 0.999);
    float d = texture(uDepth, baseUV).r;
    vec2 sUV = clamp(baseUV - uDepthDispUV * d, 0.001, 0.999);
    vec3 col = texture(uBg, sUV).rgb;

    // Subtle distant crystal spire pale-gold memory dawn (strictly capped — NEVER blows out!)
    vec2 cd = (vUV - vec2(0.79, 0.24)) * vec2(1.2, 1.15);
    float spireGlow = exp(-dot(cd, cd) * 4.5) * (uDawnGlow * 0.65 + uFlash * 0.11) * (0.88 + 0.12 * sin(uTime * 0.8)) * uLighting;
    vec3 dCol = mix(vec3(0.86, 0.92, 1.0), vec3(1.0, 0.88, 0.72), clamp(uDawnGlow * 1.4 + uFlash * 0.65, 0.0, 1.0)) * spireGlow;
    col = 1.0 - (1.0 - col) * (1.0 - dCol);
    col *= uTint;
    fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  }`;

  // Cold drifting valley snow-mist sandwiched BEHIND midground ruins!
  const FS_MIST = `#version 300 es
  precision highp float;
  in vec2 vUV; out vec4 fragColor;
  uniform float uTime, uWind, uLighting, uFlash;
  void main() {
    float band = smoothstep(0.28, 0.62, vUV.y) * smoothstep(0.95, 0.68, vUV.y);
    float n1 = 0.5 + 0.5 * sin(vUV.x * 7.5 + uTime * (0.28 + 0.14 * uWind) + sin(vUV.y * 9.0) * 1.4);
    float n2 = 0.5 + 0.5 * sin(vUV.x * 15.0 + uTime * (0.48 + 0.22 * uWind) - vUV.y * 12.0);
    float mist = band * n1 * (0.45 + 0.55 * n2);
    vec3 col = mix(vec3(0.82, 0.88, 0.98), vec3(1.0, 0.93, 0.84), uFlash * 0.45);
    fragColor = vec4(col, mist * 0.17 * uLighting);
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
  uniform sampler2D uTex, uCrestMask;
  uniform float uAlpha, uRim, uLighting, uCrestPulse, uCrestMode, uTime, uFlash;
  uniform vec3 uRimCol;
  void main() {
    vec4 c = texture(uTex, vUV);
    if (c.a < 0.002) discard;
    if (uRim > 0.001) {
      float lum = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      float rm = smoothstep(0.58, 0.94, lum) * smoothstep(0.18, 0.85, vScreenUV.x);
      c.rgb = 1.0 - (1.0 - c.rgb) * (1.0 - uRimCol * rm * uRim * uLighting);
    }
    // Star-crest luminescence on Grace's cloak (cool ice-blue <-> silver-gold Re:Flame memory glow!)
    if (uCrestPulse > 0.001) {
      float cm = texture(uCrestMask, vUV).r;
      if (cm > 0.01) {
        float beat = 0.45 + 0.55 * sin(uTime * 1.9);
        float p = (0.28 * beat + uCrestPulse * 0.95) * uLighting;
        vec3 gCol = mix(vec3(0.56, 0.82, 1.0), vec3(1.0, 0.84, 0.58), clamp(uCrestMode * 0.85 + uFlash * 0.55, 0.0, 1.0));
        c.rgb = 1.0 - (1.0 - c.rgb) * (1.0 - gCol * cm * p * 0.72);
      }
    }
    c.a *= uAlpha; fragColor = c;
  }`;

  const VS_PART = `#version 300 es
  in vec2 aQuad; in vec4 aInst0, aInst1;
  out vec2 vAtlasUV; out float vAlpha;
  uniform vec2 uCanvasSize; uniform float uOverscan, uZoom;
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
  }`;

  const FS_PART = `#version 300 es
  precision highp float;
  in vec2 vAtlasUV; in float vAlpha; out vec4 fragColor;
  uniform sampler2D uAtlas;
  void main() { vec4 c = texture(uAtlas, vAtlasUV); float a = c.a * vAlpha; if (a < 0.004) discard; fragColor = vec4(c.rgb, a); }`;

  const FS_LIGHT = `#version 300 es
  precision highp float;
  in vec2 vUV; out vec4 fragColor;
  uniform float uFlash, uDawnGlow, uLighting, uVignette;
  void main() {
    vec2 d = vUV - vec2(0.79, 0.22);
    float fall = exp(-length(d) * 1.85);
    vec3 g = vec3(1.0, 0.90, 0.76) * fall * (uDawnGlow * 0.12 + uFlash * 0.12) * uLighting;
    float l = max(g.r, max(g.g, g.b));
    if (l > 0.002) fragColor = vec4(g / max(l, 0.001), clamp(l, 0.0, 0.14));
    else fragColor = vec4(0.08, 0.11, 0.20, smoothstep(0.46, 1.06, length((vUV - 0.5) * vec2(1.1, 1.05))) * uVignette * 0.38);
  }`;

  const pBg = prog(VS_FULL, FS_BG);
  const pMist = prog(VS_FULL, FS_MIST);
  const pMesh = prog(VS_MESH, FS_SPRITE);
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

  function makeParts(maxCount, kind, fg) {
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
      pool.push({
        x: Math.random() * W, y: Math.random() * H,
        vx: kind === "snow" ? (-58 - Math.random() * 44) : (-16 + Math.random() * 18),
        vy: kind === "snow" ? (38 + Math.random() * 34) : (-22 - Math.random() * 20),
        size: (kind === "snow" ? (20 + Math.random() * 30) : (20 + Math.random() * 26)) * (fg ? 1.85 : 1.05),
        rot: Math.random() * Math.PI * 2, vrot: (Math.random() - 0.5) * 1.1,
        cell: fg ? (4 + (i % 4)) : (i % 4),
        phase: Math.random() * Math.PI * 2,
        alphaBase: (kind === "snow" ? 0.78 : 0.65) + Math.random() * 0.20
      });
    }
    return { vao, ib, data, pool, maxCount, kind, fg };
  }
  const midSnow = makeParts(56, "snow", false), fgSnow = makeParts(28, "snow", true);
  const midEmber = makeParts(26, "ember", false), fgEmber = makeParts(14, "ember", true);
  let rng = 77321; const detRand = () => ((rng = (rng * 1664525 + 1013904223) >>> 0) / 4294967296);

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
  let flash = 0, crestPulse = 0, gustImpulse = 0, autoTimer = 14.0, breath = 0, headTurn = 0;
  const makeSp = (k, d) => ({ x: 0, v: 0, k, d });
  const stepSp = (s, t, dt) => { s.v += ((t - s.x) * s.k - s.v * s.d) * dt; s.x += s.v * dt; return s.x; };
  const spHair = makeSp(17, 3.2), spRibbon = makeSp(14, 2.7), spTurn = makeSp(18, 3.8);

  const triggerMemoryFlash = () => { flash = 1.0; gustImpulse = 1.15; crestPulse = Math.max(crestPulse, 0.7); };
  const triggerCrestResonance = () => { crestPulse = 1.15; headTurn = 0.085; };

  window.addEventListener("pointermove", (e) => { mTX = clamp((e.clientX / window.innerWidth) * 2 - 1, -1, 1); mTY = clamp((e.clientY / window.innerHeight) * 2 - 1, -1, 1); });
  window.addEventListener("pointerleave", () => { mTX = 0; mTY = 0; });
  window.addEventListener("pointerdown", (e) => {
    const ux = e.clientX / window.innerWidth, uy = e.clientY / window.innerHeight;
    if (ux > 0.65 && uy < 0.48) triggerMemoryFlash();
    else if (ux > 0.42 && ux < 0.70 && uy > 0.50) triggerCrestResonance();
    else triggerMemoryFlash();
  });
  window.addEventListener("keydown", (e) => {
    if (e.key === "1") props.preset = 0;
    else if (e.key === "2") props.preset = 1;
    else if (e.key === "3") props.preset = 2;
    else if (e.key === " " || e.key.toLowerCase() === "e") triggerMemoryFlash();
    else if (e.key.toLowerCase() === "q") triggerCrestResonance();
  });

  function resize() {
    const dpr = isCapture ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(2, Math.floor(window.innerWidth * dpr));
    const h = Math.max(2, Math.floor(window.innerHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }
  window.addEventListener("resize", resize); resize();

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
    const [hnx, hny] = RIG.pivots.headNeck;
    const turnAngle = spTurn.x;
    const ct = Math.cos(turnAngle), st = Math.sin(turnAngle);

    // Midground ruins & blue ice crystals
    {
      const m = meshes.midRuins, bp = m.bp, dp = m.dp;
      const px = mx * RIG.parallax.midRuins[0] * prx, py = my * RIG.parallax.midRuins[1] * prx;
      for (let i = 0; i < m.count * 2; i += 2) {
        const [dx, dy] = guardBorder(bp[i], bp[i + 1], px, py);
        dp[i] = bp[i] + dx; dp[i + 1] = bp[i + 1] + dy;
      }
      upload(m);
    }

    // Cloak & torso (slow deep breathing + subtle hem ripple)
    {
      const m = meshes.cloak, bp = m.bp, dp = m.dp;
      const px = mx * RIG.parallax.cloak[0] * prx, py = my * RIG.parallax.cloak[1] * prx;
      for (let i = 0; i < m.count * 2; i += 2) {
        const bx = bp[i], by = bp[i + 1];
        const up = smoothstep(H, 420, by);
        const hem = smoothstep(520, H - 10, by);
        const [dx, dy] = guardBorder(bx, by, px + Math.sin(t * 1.4 - by * 0.008) * 3.8 * hem * gustEnv * windScale, py - breath * 3.4 * up);
        dp[i] = bx + dx; dp[i + 1] = by + dy;
      }
      upload(m);
    }

    // Dark translucent ribbon left (phase-lagged silk wave)
    {
      const m = meshes.ribbonLeft, bp = m.bp, dp = m.dp;
      const px = mx * RIG.parallax.ribbon[0] * prx, py = my * RIG.parallax.ribbon[1] * prx;
      for (let i = 0; i < m.count * 2; i += 2) {
        const bx = bp[i], by = bp[i + 1];
        const d = clamp((760 - bx) / 760.0, 0, 1);
        const w = Math.pow(d, 1.15);
        const wy = Math.sin(t * 1.95 + bx * 0.009 - 0.6) * 14.0 * gustEnv * windScale;
        const wx = Math.cos(t * 1.45 + bx * 0.007) * 8.0 * gustEnv * windScale;
        const [dx, dy] = guardBorder(bx, by, px + (wx + spRibbon.x * 18.0 - gustImpulse * 14.0) * w, py + wy * w);
        dp[i] = bx + dx; dp[i + 1] = by + dy;
      }
      upload(m);
    }

    // Hair base (smooth shared crown/torso motion)
    const sharedWave = (bx, by) => {
      const rd = smoothstep(180, 780, by);
      return [
        Math.sin(t * 1.95 - by * 0.007) * 7.5 * rd * gustEnv * windScale + spHair.x * 8.0 * rd,
        Math.cos(t * 1.55 - by * 0.005) * 2.2 * rd * gustEnv * windScale
      ];
    };
    {
      const m = meshes.hairBase, bp = m.bp, dp = m.dp;
      const px = mx * RIG.parallax.hairBase[0] * prx, py = my * RIG.parallax.hairBase[1] * prx;
      for (let i = 0; i < m.count * 2; i += 2) {
        const bx = bp[i], by = bp[i + 1];
        const rx = bx - hnx, ry = by - hny;
        const [swx, swy] = sharedWave(bx, by);
        dp[i] = hnx + (rx * ct - ry * st) + px + swx;
        dp[i + 1] = hny + (rx * st + ry * ct) + py - breath * 2.8 + swy;
      }
      upload(m);
    }

    // Hair right stream (100% locked to sharedWave above shoulder — zero X-seam! Flows gracefully on lower tips)
    {
      const m = meshes.hairRight, bp = m.bp, dp = m.dp;
      const px = mx * RIG.parallax.hairBase[0] * prx, py = my * RIG.parallax.hairBase[1] * prx;
      for (let i = 0; i < m.count * 2; i += 2) {
        const bx = bp[i], by = bp[i + 1];
        const rx = bx - hnx, ry = by - hny;
        const [swx, swy] = sharedWave(bx, by);
        const tip = smoothstep(560, 880, by);
        const wave = Math.sin(t * 2.05 - by * 0.009) * 10.5 * tip * gustEnv * windScale;
        dp[i] = hnx + (rx * ct - ry * st) + px + swx + wave;
        dp[i + 1] = hny + (rx * st + ry * ct) + py - breath * 2.8 + swy;
      }
      upload(m);
    }

    // HERO Hair left cascade (100% locked to sharedWave across crown/back — dramatic wind ONLY left of x=740!)
    {
      const m = meshes.hairLeft, bp = m.bp, dp = m.dp;
      const px = mx * RIG.parallax.hairBase[0] * prx, py = my * RIG.parallax.hairBase[1] * prx;
      for (let i = 0; i < m.count * 2; i += 2) {
        const bx = bp[i], by = bp[i + 1];
        const rx = bx - hnx, ry = by - hny;
        const [swx, swy] = sharedWave(bx, by);
        const d = smoothstep(740, 120, bx);
        const w = Math.pow(d, 1.15);
        const wx = (Math.sin(t * 2.0 + bx * 0.0085) * 18.0 + Math.sin(t * 3.9 + bx * 0.017) * 6.0) * gustEnv * windScale;
        const wy = (Math.cos(t * 1.85 + bx * 0.0075 - by * 0.004) * 15.5 + Math.sin(t * 3.6 + bx * 0.015) * 4.5) * gustEnv * windScale;
        const [dx, dy] = guardBorder(bx, by, (hnx + rx * ct - ry * st - bx) + px + swx + (wx + spHair.x * 16.0 - gustImpulse * 16.0) * w, (hny + rx * st + ry * ct - by) + py + swy + wy * w - breath * 2.8);
        dp[i] = bx + dx; dp[i + 1] = by + dy;
      }
      upload(m);
    }

    // High-frequency backlit crown flyaways
    {
      const m = meshes.flyaways, bp = m.bp, dp = m.dp;
      const px = mx * RIG.parallax.flyaways[0] * prx, py = my * RIG.parallax.flyaways[1] * prx;
      for (let i = 0; i < m.count * 2; i += 2) {
        const bx = bp[i], by = bp[i + 1];
        const rx = bx - hnx, ry = by - hny;
        const d = clamp(Math.hypot(bx - 880, by - 165) / 280.0, 0, 1);
        const flutter = Math.sin(t * 4.6 + bx * 0.03) * 5.5 * d * gustEnv * windScale;
        dp[i] = hnx + (rx * ct - ry * st) + px + flutter;
        dp[i + 1] = hny + (rx * st + ry * ct) + py - breath * 2.9 + Math.cos(t * 3.8 + bx * 0.02) * 2.8 * d;
      }
      upload(m);
    }

    // Extreme foreground bokeh snow branches (+28px parallax)
    {
      const m = meshes.fgBranches, bp = m.bp, dp = m.dp;
      const px = mx * RIG.parallax.fgBranches[0] * prx, py = my * RIG.parallax.fgBranches[1] * prx;
      for (let i = 0; i < m.count * 2; i += 2) {
        const bx = bp[i], by = bp[i + 1];
        const sway = Math.sin(t * 1.25 - by * 0.005) * 3.2 * gustEnv * windScale;
        const [dx, dy] = guardBorder(bx, by, px + sway, py);
        dp[i] = bx + dx; dp[i + 1] = by + dy;
      }
      upload(m);
    }
  }

  function updateParts(ps, dt, windScale, fxMul, camX, camY) {
    const active = Math.min(ps.maxCount, Math.round(ps.maxCount * clamp(props.fxDensity * fxMul, 0, 1.5)));
    const arr = ps.data, pf = ps.fg ? 1.38 : -0.22;
    for (let i = 0; i < ps.maxCount; i++) {
      const p = ps.pool[i];
      if (i >= active) { arr[i * 8 + 5] = 0; continue; }
      const boost = ps.kind === "snow" ? (0.85 + 0.55 * windScale + gustImpulse * 0.7) : (0.75 + flash * 0.9);
      p.x += (p.vx * boost + Math.sin(simTime * 1.2 + p.phase) * (ps.kind === "ember" ? 14 : 8)) * dt;
      p.y += p.vy * boost * dt;
      p.rot += p.vrot * dt;
      if (p.x < -80) { p.x = W + 60; p.y = (isCapture ? detRand() : Math.random()) * H; }
      if (p.x > W + 80) { p.x = -60; p.y = (isCapture ? detRand() : Math.random()) * H; }
      if (p.y > H + 80) { p.y = -60; p.x = (isCapture ? detRand() : Math.random()) * W; }
      if (p.y < -80) { p.y = H + 60; p.x = (isCapture ? detRand() : Math.random()) * W; }
      const tw = ps.kind === "ember" ? (0.40 + 0.60 * Math.sin(simTime * 2.8 + p.phase)) : (0.82 + 0.18 * Math.sin(simTime * 1.6 + p.phase));
      arr[i * 8 + 0] = p.x + camX * pf; arr[i * 8 + 1] = p.y + camY * pf;
      arr[i * 8 + 2] = p.size; arr[i * 8 + 3] = p.rot;
      arr[i * 8 + 4] = p.cell; arr[i * 8 + 5] = p.alphaBase * tw * (ps.kind === "ember" ? (0.75 + flash * 0.55) : 1.0);
      arr[i * 8 + 6] = 0; arr[i * 8 + 7] = 0;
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
      if (opts.glitchPulse) triggerMemoryFlash();
    }
    const f = 1 - Math.exp(-safeDt * 5.8);
    mx = lerp(mx, mTX, f); my = lerp(my, mTY, f);
    const vel = clamp((mx - prevMX) / safeDt, -6, 6); prevMX = mx;

    flash = Math.max(0, flash - safeDt * 0.28);
    crestPulse = Math.max(0, crestPulse - safeDt * 0.34);
    gustImpulse = Math.max(0, gustImpulse - safeDt * 0.40);
    headTurn = lerp(headTurn, 0, 1 - Math.exp(-safeDt * 2.2));
    if (!isCapture && props.autoPerform && flash <= 0.01) {
      autoTimer -= safeDt;
      if (autoTimer <= 0) { triggerMemoryFlash(); autoTimer = 18.0; }
    }

    const preset = RIG.presets[props.preset];
    const windScale = props.wind * preset.wind;
    const gustEnv = 0.72 + 0.28 * Math.sin(simTime * 0.52) + 0.16 * Math.sin(simTime * 1.15 + 0.9) + gustImpulse * 0.72;
    breath = Math.sin(simTime * (Math.PI * 2 / RIG.motion.breathPeriod));
    stepSp(spHair, -mx * 0.45 + vel * 0.11, safeDt);
    stepSp(spRibbon, -mx * 0.40 + vel * 0.10, safeDt);
    stepSp(spTurn, mx * 0.024 + headTurn, safeDt);

    deformAll(simTime, gustEnv, windScale);
    const cx = mx * RIG.parallax.bgCamX * props.parallax, cy = my * RIG.parallax.bgCamY * props.parallax;
    updateParts(midSnow, safeDt, windScale, preset.snowFx, cx, cy);
    updateParts(fgSnow, safeDt, windScale, preset.snowFx, cx, cy);
    updateParts(midEmber, safeDt, windScale, preset.emberFx + flash * 0.55, cx, cy);
    updateParts(fgEmber, safeDt, windScale, preset.emberFx + flash * 0.45, cx, cy);
  }

  function drawMesh(m, tex, rim = 0, zoom = 1.0, crest = 0) {
    gl.useProgram(pMesh); gl.bindVertexArray(m.vao);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(gl.getUniformLocation(pMesh, "uTex"), 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, textures.crestMask);
    gl.uniform1i(gl.getUniformLocation(pMesh, "uCrestMask"), 1);
    gl.uniform2f(gl.getUniformLocation(pMesh, "uCanvasSize"), W, H);
    gl.uniform1f(gl.getUniformLocation(pMesh, "uOverscan"), RIG.overscan);
    gl.uniform1f(gl.getUniformLocation(pMesh, "uZoom"), zoom);
    gl.uniform1f(gl.getUniformLocation(pMesh, "uAlpha"), 1.0);
    gl.uniform1f(gl.getUniformLocation(pMesh, "uRim"), rim);
    gl.uniform3f(gl.getUniformLocation(pMesh, "uRimCol"), 0.90, 0.95, 1.0);
    gl.uniform1f(gl.getUniformLocation(pMesh, "uLighting"), props.lighting * RIG.presets[props.preset].lighting);
    gl.uniform1f(gl.getUniformLocation(pMesh, "uCrestPulse"), crest);
    gl.uniform1f(gl.getUniformLocation(pMesh, "uCrestMode"), RIG.presets[props.preset].crestMode);
    gl.uniform1f(gl.getUniformLocation(pMesh, "uTime"), simTime);
    gl.uniform1f(gl.getUniformLocation(pMesh, "uFlash"), flash);
    gl.drawElements(gl.TRIANGLES, m.idxCount, gl.UNSIGNED_SHORT, 0);
  }

  function drawPart(ps, tex, zoom) {
    gl.useProgram(pPart); gl.bindVertexArray(ps.vao);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(gl.getUniformLocation(pPart, "uAtlas"), 0);
    gl.uniform2f(gl.getUniformLocation(pPart, "uCanvasSize"), W, H);
    gl.uniform1f(gl.getUniformLocation(pPart, "uOverscan"), RIG.overscan);
    gl.uniform1f(gl.getUniformLocation(pPart, "uZoom"), zoom);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, ps.maxCount);
  }

  function render() {
    const preset = RIG.presets[props.preset];
    const zoom = 1.0; // steady cinematic frame (no distracting idle crop breathing)
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0.08, 0.10, 0.16, 1); gl.clear(gl.COLOR_BUFFER_BIT);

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
    gl.uniform1f(gl.getUniformLocation(pBg, "uDawnGlow"), preset.dawnGlow);
    gl.uniform1f(gl.getUniformLocation(pBg, "uFlash"), flash);
    gl.uniform1f(gl.getUniformLocation(pBg, "uLighting"), props.lighting * preset.lighting);
    gl.uniform3f(gl.getUniformLocation(pBg, "uTint"), preset.tint[0], preset.tint[1], preset.tint[2]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // Valley cold snow-mist sandwiched BEHIND midground ruins
    gl.useProgram(pMist); gl.bindVertexArray(fullVao);
    gl.uniform1f(gl.getUniformLocation(pMist, "uTime"), simTime);
    gl.uniform1f(gl.getUniformLocation(pMist, "uWind"), props.wind * preset.wind);
    gl.uniform1f(gl.getUniformLocation(pMist, "uLighting"), props.lighting * preset.lighting);
    gl.uniform1f(gl.getUniformLocation(pMist, "uFlash"), flash);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    drawMesh(meshes.midRuins, textures.midRuins, 0.0, zoom);
    drawPart(midSnow, textures.snowAtlas, zoom);
    drawPart(midEmber, textures.emberAtlas, zoom);

    // Grace 6-layer back-view wind rig + star crest pulse
    drawMesh(meshes.ribbonLeft, textures.ribbonLeft, 0.08, zoom);
    drawMesh(meshes.cloak, textures.cloak, 0.08, zoom, 0.35 + crestPulse + flash * 0.45);
    drawMesh(meshes.hairBase, textures.hairBase, 0.14, zoom);
    drawMesh(meshes.hairRight, textures.hairRight, 0.16, zoom);
    drawMesh(meshes.hairLeft, textures.hairLeft, 0.22, zoom);
    drawMesh(meshes.flyaways, textures.flyaways, 0.25, zoom);

    drawMesh(meshes.fgBranches, textures.fgBranches, 0.0, zoom);
    drawPart(fgSnow, textures.snowBokeh, zoom);
    drawPart(fgEmber, textures.emberBokeh, zoom);

    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.useProgram(pLight); gl.bindVertexArray(fullVao);
    gl.uniform1f(gl.getUniformLocation(pLight, "uFlash"), flash);
    gl.uniform1f(gl.getUniformLocation(pLight, "uDawnGlow"), preset.dawnGlow);
    gl.uniform1f(gl.getUniformLocation(pLight, "uLighting"), props.lighting * preset.lighting);
    gl.uniform1f(gl.getUniformLocation(pLight, "uVignette"), preset.vignette);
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
