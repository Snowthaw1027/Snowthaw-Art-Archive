/* Flagship WebGL2 2.5D Engine — st02_v02_b06_bloom_ice (Live FBO Ice-Mirror + Rose Bloom Burst). */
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

  function compileShader(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  function createProgram(vs, fs) {
    const p = gl.createProgram();
    gl.attachShader(p, compileShader(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, compileShader(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  }
  function loadImage(src) {
    return new Promise((res, rej) => {
      const img = new Image();
      if (!isFileProto) img.crossOrigin = "anonymous";
      img.onload = () => res(img);
      img.onerror = () => rej(new Error("Failed " + src));
      img.src = src;
    });
  }
  function makeTexture(img) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  // Offscreen FBO for live ice-mirror character reflection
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
  in vec2 aPos;
  out vec2 vUV;
  void main() { vUV = aPos * 0.5 + 0.5; vUV.y = 1.0 - vUV.y; gl_Position = vec4(aPos, 0.0, 1.0); }`;

  const FS_BG = `#version 300 es
  precision highp float;
  in vec2 vUV;
  out vec4 fragColor;
  uniform sampler2D uBg, uDepth;
  uniform vec2 uCamOffsetUV, uDepthDispUV;
  uniform float uOverscan, uZoom, uTime, uBloom, uLighting, uIceRipple;
  uniform vec3 uTint;

  void main() {
    vec2 sc = (vUV - 0.5) / (uOverscan * uZoom) + 0.5;
    vec2 baseUV = clamp(sc + uCamOffsetUV, 0.001, 0.999);
    float d = texture(uDepth, baseUV).r;
    vec2 sampleUV = clamp(baseUV - uDepthDispUV * d, 0.001, 0.999);

    // Subtle shimmering ripple across lower glacial ice mirror plane
    float iceZone = smoothstep(0.76, 0.98, vUV.y);
    sampleUV.x += sin(vUV.y * 120.0 - uTime * 1.9 + vUV.x * 20.0) * 0.0008 * iceZone * (1.0 + uIceRipple * 2.2);
    vec3 col = texture(uBg, clamp(sampleUV, 0.001, 0.999)).rgb;

    // Soft pastel lavender mist lift on dark cliffs to stay faithful to original illustration
    col = mix(col, vec3(0.84, 0.80, 0.94), 0.14);
    // World Tree warm cherry-pink canopy glow (Screen blend, restrained)
    vec2 td = (vUV - vec2(0.82, 0.30)) * vec2(1.15, 0.9);
    float tGlow = exp(-dot(td, td) * 3.8) * (0.14 + 0.04 * sin(uTime * 1.1) + uBloom * 0.14) * uLighting;
    col = 1.0 - (1.0 - col) * (1.0 - vec3(1.0, 0.80, 0.90) * tGlow);

    // Soft ice mirror Fresnel specular gleam
    float spec = pow(0.5 + 0.5 * sin(vUV.x * 26.0 + uTime * 0.9), 5.0) * iceZone * 0.09 * uLighting;
    col = 1.0 - (1.0 - col) * (1.0 - vec3(0.95, 0.86, 1.0) * spec);

    col *= uTint;
    fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  }`;

  // Live ice-mirror reflection pass sampling charFbo flipped across Rozelica's boots baseline!
  const FS_REFLECT = `#version 300 es
  precision highp float;
  in vec2 vUV;
  out vec4 fragColor;
  uniform sampler2D uCharTex;
  uniform float uFootUVY;
  uniform float uTime;
  uniform float uIceRipple;
  uniform float uBloom;

  void main() {
    // Only render on glacial mirror plane below boots
    if (vUV.y < uFootUVY - 0.008) discard;
    float dist = (vUV.y - uFootUVY);
    float fade = smoothstep(0.0, 0.014, dist) * exp(-dist * 7.8);
    if (fade < 0.005) discard;

    // Mirror vertically around boot baseline; micro-refraction mimics cracked ice
    vec2 rUV = vec2(vUV.x, uFootUVY - dist * 0.92);
    float ripple = sin(dist * 210.0 - uTime * 2.2 + vUV.x * 28.0) * (0.0012 + uIceRipple * 0.0038) * clamp(dist * 10.0, 0.0, 1.0);
    rUV.x += ripple;
    if (rUV.y < 0.002 || rUV.y > 0.998) discard;
    // Remember charTex is rendered inside WebGL FBO (Y-up -> flip sampling V!)
    vec4 c = texture(uCharTex, vec2(clamp(rUV.x, 0.001, 0.999), 1.0 - rUV.y));
    float a = c.a * fade * (0.28 + uBloom * 0.08);
    if (a < 0.004) discard;
    vec3 tint = mix(vec3(0.76, 0.80, 0.98), vec3(1.0, 0.80, 0.88), clamp(uBloom * 0.65, 0.0, 1.0));
    fragColor = vec4(c.rgb * tint, a);
  }`;

  const VS_MESH = `#version 300 es
  in vec2 aPosPx;
  in vec2 aUV;
  out vec2 vUV;
  out vec2 vScreenUV;
  uniform vec2 uCanvasSize;
  uniform float uOverscan, uZoom;
  uniform float uYFlip; // -1 for offscreen FBO? No, standard Y-down NDC -> FBO row 0 = bottom, so flip in FS_REFLECT!
  void main() {
    vec2 norm = aPosPx / uCanvasSize - 0.5;
    norm *= (uOverscan * uZoom);
    vec2 ndc = norm * 2.0; ndc.y = -ndc.y;
    gl_Position = vec4(ndc, 0.0, 1.0);
    vUV = aUV;
    vScreenUV = norm + 0.5;
  }`;

  const FS_SPRITE = `#version 300 es
  precision highp float;
  in vec2 vUV, vScreenUV;
  out vec4 fragColor;
  uniform sampler2D uTex, uMask;
  uniform float uAlpha, uTime, uLighting, uBloom;
  uniform float uRibbonGlow, uMidRoseGlow;
  uniform float uShockWave; // 0..1 expanding wave radius
  uniform vec2 uRoseOriginUV;
  uniform float uRim;
  uniform vec3 uRimCol;

  void main() {
    vec4 c = texture(uTex, vUV);
    if (c.a < 0.002) discard;

    // Sky aurora ice-ribbon shimmering energy wave
    if (uRibbonGlow > 0.001) {
      float w = pow(0.5 + 0.5 * sin(vUV.x * 14.0 - uTime * 2.1 + vUV.y * 6.0), 3.0);
      vec3 g = mix(vec3(0.76, 0.90, 1.0), vec3(1.0, 0.78, 0.90), 0.5 + 0.5 * sin(uTime * 0.7 + vUV.x * 3.0));
      c.rgb = 1.0 - (1.0 - c.rgb) * (1.0 - g * w * (0.20 + uBloom * 0.25) * uRibbonGlow * uLighting);
    }

    // Chain-reaction crimson-gold glow across midground ice-embedded roses!
    if (uMidRoseGlow > 0.001) {
      float rm = texture(uMask, vUV).r;
      if (rm > 0.01) {
        float dist = length((vUV - uRoseOriginUV) * vec2(1.77, 1.0));
        float wave = smoothstep(uShockWave - 0.12, uShockWave, dist) * (1.0 - smoothstep(uShockWave, uShockWave + 0.25, dist));
        float ign = (uBloom * 0.72 + wave * 1.15) * (0.75 + 0.25 * sin(uTime * 2.8 + vUV.x * 15.0));
        vec3 rg = vec3(1.0, 0.42, 0.54) * rm * ign * uLighting;
        c.rgb = 1.0 - (1.0 - c.rgb) * (1.0 - rg);
      }
    }

    if (uRim > 0.001) {
      float lum = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      float rMask = smoothstep(0.56, 0.92, lum) * smoothstep(0.25, 0.85, vScreenUV.x);
      c.rgb = 1.0 - (1.0 - c.rgb) * (1.0 - uRimCol * rMask * uRim * uLighting);
    }

    c.a *= uAlpha;
    fragColor = c;
  }`;

  const FS_HEAD = `#version 300 es
  precision highp float;
  in vec2 vUV;
  out vec4 fragColor;
  uniform sampler2D uOpen, uClosed, uSmile, uFearless;
  uniform float uBlink, uWSmile, uWFearless;
  void main() {
    float bStep = step(0.45, uBlink);
    vec4 col = mix(texture(uOpen, vUV), texture(uClosed, vUV), bStep);
    if (uWSmile > 0.001) col = mix(col, texture(uSmile, vUV), smoothstep(0.32, 0.68, uWSmile));
    if (uWFearless > 0.001) col = mix(col, texture(uFearless, vUV), smoothstep(0.32, 0.68, uWFearless));
    if (col.a < 0.002) discard;
    fragColor = col;
  }`;

  const VS_PART = `#version 300 es
  in vec2 aQuad;
  in vec4 aInst0, aInst1;
  out vec2 vAtlasUV;
  out float vAlpha, vClear;
  uniform vec2 uCanvasSize, uFaceCenter;
  uniform float uOverscan, uZoom;
  void main() {
    float c = cos(aInst0.w), s = sin(aInst0.w);
    vec2 lc = aQuad * aInst0.z;
    vec2 pPx = aInst0.xy + vec2(lc.x * c - lc.y * s, lc.x * s + lc.y * c);
    vec2 norm = pPx / uCanvasSize - 0.5;
    norm *= (uOverscan * uZoom);
    vec2 ndc = norm * 2.0; ndc.y = -ndc.y;
    gl_Position = vec4(ndc, 0.0, 1.0);
    float cell = floor(aInst1.x + 0.5);
    vec2 cUV = vec2(aQuad.x + 0.5, 0.5 - aQuad.y);
    vAtlasUV = vec2((mod(cell, 4.0) + cUV.x) / 4.0, (floor(cell / 4.0) + cUV.y) / 2.0);
    vAlpha = aInst1.y;
    float fc = smoothstep(0.5, 1.2, length((pPx - uFaceCenter) / vec2(95.0, 88.0)));
    vClear = mix(1.0, 0.14 + 0.86 * fc, aInst1.w);
  }`;

  const FS_PART = `#version 300 es
  precision highp float;
  in vec2 vAtlasUV; in float vAlpha, vClear;
  out vec4 fragColor;
  uniform sampler2D uAtlas;
  void main() {
    vec4 c = texture(uAtlas, vAtlasUV);
    float a = c.a * vAlpha * vClear;
    if (a < 0.004) discard;
    fragColor = vec4(c.rgb, a);
  }`;

  const FS_LIGHT = `#version 300 es
  precision highp float;
  in vec2 vUV;
  out vec4 fragColor;
  uniform float uBloom, uBloomBurst, uLighting, uShockWave, uVignette;
  uniform vec2 uRoseUV, uFaceUV;
  void main() {
    vec2 d = (vUV - uRoseUV) * vec2(1.77, 1.0);
    float r = length(d);
    // Staff rose bloom core halo (capped so thorns/blossom stay crisp!)
    float core = exp(-r * r * 42.0) * (0.14 + uBloom * 0.16 + uBloomBurst * 0.16) * uLighting;
    // Expanding spring-bloom shockwave ring breaking the ice!
    float ring = exp(-pow((r - uShockWave) * 18.0, 2.0)) * smoothstep(1.25, 0.05, uShockWave) * uBloomBurst * 0.18 * uLighting;
    float fSafe = smoothstep(0.05, 0.18, length((vUV - uFaceUV) * vec2(1.4, 1.0)));
    vec3 glow = vec3(1.0, 0.68, 0.78) * (core * (0.55 + 0.45 * fSafe) + ring);
    float gLum = max(glow.r, max(glow.g, glow.b));
    if (gLum > 0.002) {
      fragColor = vec4(glow / max(gLum, 0.001), clamp(gLum, 0.0, 0.18));
    } else {
      float vig = smoothstep(0.45, 1.06, length((vUV - 0.5) * vec2(1.1, 1.05))) * uVignette;
      fragColor = vec4(0.09, 0.08, 0.16, vig * 0.45);
    }
  }`;

  const progBg = createProgram(VS_FULL, FS_BG);
  const progRefl = createProgram(VS_FULL, FS_REFLECT);
  const progMesh = createProgram(VS_MESH, FS_SPRITE);
  const progHead = createProgram(VS_MESH, FS_HEAD);
  const progPart = createProgram(VS_PART, FS_PART);
  const progLight = createProgram(VS_FULL, FS_LIGHT);

  const fullVao = gl.createVertexArray();
  gl.bindVertexArray(fullVao);
  const fullBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, fullBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  function createMesh(bbox, nx, ny) {
    const [x0, y0, x1, y1] = bbox;
    const count = (nx + 1) * (ny + 1);
    const basePos = new Float32Array(count * 2), defPos = new Float32Array(count * 2), uvs = new Float32Array(count * 2);
    let k = 0;
    for (let j = 0; j <= ny; j++) {
      const py = y0 + ((y1 - y0) * j) / ny;
      for (let i = 0; i <= nx; i++) {
        const px = x0 + ((x1 - x0) * i) / nx;
        basePos[k] = px; basePos[k + 1] = py;
        defPos[k] = px; defPos[k + 1] = py;
        uvs[k] = px / W; uvs[k + 1] = py / H;
        k += 2;
      }
    }
    const indices = new Uint16Array(nx * ny * 6); let q = 0;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
      indices[q++] = a; indices[q++] = b; indices[q++] = c; indices[q++] = b; indices[q++] = d; indices[q++] = c;
    }
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const posBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, defPos, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const uvBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
    gl.bufferData(gl.ARRAY_BUFFER, uvs, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
    const idxBuf = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    return { vao, posBuf, basePos, defPos, count, idxCount: indices.length };
  }
  const uploadMesh = (m) => { gl.bindBuffer(gl.ARRAY_BUFFER, m.posBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, m.defPos); };
  const meshes = {};
  for (const [k, s] of Object.entries(RIG.meshes)) meshes[k] = createMesh(s.bbox, s.nx, s.ny);

  function makeParts(maxCount, fg) {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const qBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, qBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const instData = new Float32Array(maxCount * 8);
    const iBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, iBuf);
    gl.bufferData(gl.ARRAY_BUFFER, instData, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 0); gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 16); gl.vertexAttribDivisor(2, 1);
    const pool = [];
    for (let i = 0; i < maxCount; i++) {
      const isSpark = i % 2 === 1;
      pool.push({
        x: Math.random() * W, y: Math.random() * H,
        angle: Math.random() * Math.PI * 2, radius: 70 + Math.random() * 240,
        size: (isSpark ? (16 + Math.random() * 22) : (24 + Math.random() * 30)) * (fg ? 1.55 : 1.0),
        rot: Math.random() * Math.PI * 2, vrot: (Math.random() - 0.5) * 1.4,
        cell: isSpark ? (4 + (i % 4)) : (i % 4),
        phase: Math.random() * Math.PI * 2,
        alphaBase: (isSpark ? 0.48 : 0.62) + Math.random() * 0.25,
        isSpark
      });
    }
    return { vao, iBuf, instData, pool, maxCount, fg };
  }
  const midParts = makeParts(46, false);
  const fgParts = makeParts(30, true);
  let rng = 90011;
  const detRand = () => ((rng = (rng * 1664525 + 1013904223) >>> 0) / 4294967296);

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
  let bloomBurst = 0, shockWave = 2.0, iceRipple = 0, gustImpulse = 0;
  let breath = 0, headRoll = 0, headPxX = 0, headPxY = 0;
  const makeSp = (k, d) => ({ x: 0, v: 0, k, d });
  const stepSp = (s, target, dt) => { s.v += ((target - s.x) * s.k - s.v * s.d) * dt; s.x += s.v * dt; return s.x; };
  const spHair = makeSp(18, 3.3), spSkirt = makeSp(16, 3.1), spRoll = makeSp(26, 4.6);

  const blink = { active: false, phase: 0, t: 0, val: 0, dbl: false, is2: false, next: 3.0 };
  const triggerBlink = (dbl = false) => { blink.active = true; blink.phase = 0; blink.t = 0; blink.dbl = dbl; blink.is2 = false; };
  const emo = { timer: 0, autoTimer: 12.0, wSmile: 0, wFearless: 0 };

  function triggerBloomBurst() {
    bloomBurst = 1.0;
    shockWave = 0.0;
    iceRipple = 1.0;
    gustImpulse = 1.15;
    emo.timer = 4.2; // hold fearless resolute smile!
  }
  function triggerIceGust() {
    iceRipple = 0.85;
    gustImpulse = 1.35;
    triggerBlink(false);
  }

  window.addEventListener("pointermove", (e) => { mTX = clamp((e.clientX / window.innerWidth) * 2 - 1, -1, 1); mTY = clamp((e.clientY / window.innerHeight) * 2 - 1, -1, 1); });
  window.addEventListener("pointerleave", () => { mTX = 0; mTY = 0; });
  window.addEventListener("pointerdown", (e) => {
    const ux = e.clientX / window.innerWidth, uy = e.clientY / window.innerHeight;
    if (uy > 0.78) triggerIceGust();
    else if (ux > 0.30 && ux < 0.65 && uy > 0.14 && uy < 0.85) triggerBloomBurst();
    else triggerBloomBurst();
  });
  window.addEventListener("keydown", (e) => {
    if (e.key === "1") props.preset = 0;
    else if (e.key === "2") props.preset = 1;
    else if (e.key === "3") props.preset = 2;
    else if (e.key === " " || e.key.toLowerCase() === "e") triggerBloomBurst();
    else if (e.key.toLowerCase() === "q") triggerIceGust();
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
    const [wx, wy] = RIG.pivots.waist;
    const [gx, gy] = RIG.pivots.leftGrip;
    const footY = RIG.pivots.footY;

    // Sky aurora ice ribbons (far-mid plane)
    {
      const m = meshes.skyRibbons, bp = m.basePos, dp = m.defPos;
      const px = mx * RIG.parallax.skyRibbons[0] * prx, py = my * RIG.parallax.skyRibbons[1] * prx;
      for (let i = 0; i < m.count * 2; i += 2) {
        const bx = bp[i], by = bp[i + 1];
        const wave = Math.sin(t * 1.15 - bx * 0.006 + by * 0.004) * 7.5 * (0.7 + bloomBurst * 0.65);
        const [dx, dy] = guardBorder(bx, by, px, py + wave);
        dp[i] = bx + dx; dp[i + 1] = by + dy;
      }
      uploadMesh(m);
    }

    // Midground ice crystals & roses (zero shear!)
    {
      const m = meshes.midRoses, bp = m.basePos, dp = m.defPos;
      const px = mx * RIG.parallax.midRoses[0] * prx, py = my * RIG.parallax.midRoses[1] * prx;
      for (let i = 0; i < m.count * 2; i += 2) {
        const [dx, dy] = guardBorder(bp[i], bp[i + 1], px, py);
        dp[i] = bp[i] + dx; dp[i + 1] = bp[i + 1] + dy;
      }
      uploadMesh(m);
    }

    // Character body (boots PINNED solid at ice contact y=809!)
    const evalBody = (bx, by) => {
      const pX = mx * RIG.parallax.charBody[0] * prx;
      const pY = my * RIG.parallax.charBody[1] * prx;
      const footPin = smoothstep(footY, 560, by);
      const upper = smoothstep(footY - 40, 290, by);
      const bY = -breath * 3.0 * upper;
      const bX = Math.sin(t * 0.65) * 1.2 * upper;
      // Gentle right sleeve flutter
      const rSleeve = smoothstep(700, 620, bx) * smoothstep(320, 440, by) * smoothstep(555, 470, by);
      const fl = Math.sin(t * 2.1 + by * 0.025) * 4.5 * rSleeve * gustEnv * windScale;
      return [pX + (bX + fl) * footPin, pY + bY * footPin];
    };
    {
      const m = meshes.body, bp = m.basePos, dp = m.defPos;
      for (let i = 0; i < m.count * 2; i += 2) {
        const [dx, dy] = evalBody(bp[i], bp[i + 1]);
        dp[i] = bp[i] + dx; dp[i + 1] = bp[i + 1] + dy;
      }
      uploadMesh(m);
    }

    // Left hand grip tracks exact torso point at grip!
    const [gripDX, gripDY] = evalBody(gx, gy);
    {
      const m = meshes.handGrip, bp = m.basePos, dp = m.defPos;
      for (let i = 0; i < m.count * 2; i += 2) {
        dp[i] = bp[i] + gripDX; dp[i + 1] = bp[i + 1] + gripDY;
      }
      uploadMesh(m);
    }

    // Rose staff pivoted cleanly at her gripping left hand!
    {
      const m = meshes.staff, bp = m.basePos, dp = m.defPos;
      const ang = Math.sin(t * 1.12) * 0.018 + spSkirt.x * 0.015 + bloomBurst * 0.028;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      for (let i = 0; i < m.count * 2; i += 2) {
        const rx = bp[i] - gx, ry = bp[i + 1] - gy;
        dp[i] = gx + (rx * ca - ry * sa) + gripDX;
        dp[i + 1] = gy + (rx * sa + ry * ca) + gripDY;
      }
      uploadMesh(m);
    }

    // Billowing burgundy skirt & white petticoat (anchored at waist -> legs stay rigid!)
    const [wdx, wdy] = evalBody(wx, wy);
    {
      const m = meshes.skirt, bp = m.basePos, dp = m.defPos;
      for (let i = 0; i < m.count * 2; i += 2) {
        const bx = bp[i], by = bp[i + 1];
        const dist = clamp((by - 340) / 300.0, 0, 1);
        const w = dist * dist;
        const wave = (Math.sin(t * 2.25 + bx * 0.015) * 14.8 + Math.sin(t * 4.1 + bx * 0.028) * 4.8) * gustEnv * windScale;
        dp[i] = bx + wdx + (wave + spSkirt.x * 16.0 - gustImpulse * 12.0) * w;
        dp[i + 1] = by + wdy + Math.cos(t * 1.9 + bx * 0.012) * 4.9 * w * gustEnv * windScale;
      }
      uploadMesh(m);
    }

    // Back hair (sweeping rose-pink cascade blowing right->left)
    {
      const m = meshes.hairBack, bp = m.basePos, dp = m.defPos;
      const [hdx, hdy] = evalBody(hnx, hny);
      for (let i = 0; i < m.count * 2; i += 2) {
        const bx = bp[i], by = bp[i + 1];
        const dist = clamp(Math.hypot(bx - hnx, by - 210) / 340.0, 0, 1);
        const w = Math.pow(dist, 1.25);
        const wave = (Math.sin(t * 2.4 + bx * 0.013 - by * 0.006) * 16.8 + Math.sin(t * 4.3 + bx * 0.026) * 5.2) * gustEnv * windScale;
        dp[i] = bx + hdx + (wave + spHair.x * 15.0 - gustImpulse * 11.0) * w;
        dp[i + 1] = by + hdy + Math.cos(t * 2.0 + bx * 0.011) * 5.7 * w * gustEnv * windScale;
      }
      uploadMesh(m);
    }

    // Head (2-state blink + fearless smile)
    const targetRoll = mx * RIG.parallax.headRollRad * prx + Math.sin(t * 0.55) * 0.010 + emo.wFearless * -0.018;
    headRoll = spRoll.x;
    headPxX = mx * RIG.parallax.charHead[0] * prx;
    headPxY = my * RIG.parallax.charHead[1] * prx - breath * 3.1;
    const cr = Math.cos(headRoll), sr = Math.sin(headRoll);
    {
      const m = meshes.head, bp = m.basePos, dp = m.defPos;
      for (let i = 0; i < m.count * 2; i += 2) {
        const rx = bp[i] - hnx, ry = bp[i + 1] - hny;
        dp[i] = hnx + (rx * cr - ry * sr) + headPxX;
        dp[i + 1] = hny + (rx * sr + ry * cr) + headPxY;
      }
      uploadMesh(m);
    }
    {
      const m = meshes.hairFront, bp = m.basePos, dp = m.defPos;
      for (let i = 0; i < m.count * 2; i += 2) {
        const bx = bp[i], by = bp[i + 1];
        const rx = bx - hnx, ry = by - hny;
        const tip = clamp((by - 190) / 180.0, 0, 1);
        const fl = (Math.sin(t * 2.8 - tip * 3.5) * 4.0 + spHair.x * 7.5) * tip * tip * gustEnv * windScale;
        dp[i] = hnx + (rx * cr - ry * sr) + headPxX + fl;
        dp[i + 1] = hny + (rx * sr + ry * cr) + headPxY;
      }
      uploadMesh(m);
    }

    // Extreme foreground blurred thorny rose vines (+28px parallax!)
    {
      const m = meshes.fgVines, bp = m.basePos, dp = m.defPos;
      const px = mx * RIG.parallax.fgVines[0] * prx, py = my * RIG.parallax.fgVines[1] * prx;
      for (let i = 0; i < m.count * 2; i += 2) {
        const bx = bp[i], by = bp[i + 1];
        const topW = smoothstep(H, 420, by);
        const sway = Math.sin(t * 1.1 - bx * 0.004) * 5.0 * topW * gustEnv * windScale;
        const [dx, dy] = guardBorder(bx, by, px + sway, py);
        dp[i] = bx + dx; dp[i + 1] = by + dy;
      }
      uploadMesh(m);
    }
    return targetRoll;
  }

  function updateParticles(ps, dt, windScale, camX, camY) {
    const active = Math.min(ps.maxCount, Math.round(ps.maxCount * clamp(props.fxDensity * RIG.presets[props.preset].fx, 0, 1.45)));
    const arr = ps.instData;
    const pf = ps.fg ? 1.4 : -0.18;
    for (let i = 0; i < ps.maxCount; i++) {
      const p = ps.pool[i];
      if (i >= active) { arr[i * 8 + 5] = 0; continue; }
      if (p.isSpark || bloomBurst > 0.15) {
        // Spiraling upward spring-bloom rose petals & gold motes rising around boots!
        p.angle += dt * (0.45 + bloomBurst * 0.95) * (p.isSpark ? 1.2 : 0.7);
        p.y -= (24 + bloomBurst * 62 + (p.isSpark ? 16 : 0)) * dt;
        p.x = 740 + Math.cos(p.angle) * (p.radius + (H - p.y) * 0.45) - (simTime * 18 * windScale) % 180 + Math.sin(p.phase + simTime) * 40;
        if (p.y < -60) { p.y = H - 20; p.radius = 60 + (isCapture ? detRand() : Math.random()) * 320; }
      } else {
        p.x -= (48 + 30 * windScale + gustImpulse * 55) * dt;
        p.y += (12 + Math.sin(simTime * 1.5 + p.phase) * 18) * dt;
        if (p.x < -80) { p.x = W + 60; p.y = (isCapture ? detRand() : Math.random()) * H; }
        if (p.y > H + 80) { p.y = -60; p.x = (isCapture ? detRand() : Math.random()) * W; }
      }
      p.rot += p.vrot * dt;
      const tw = p.isSpark ? (0.48 + 0.52 * Math.sin(simTime * 3.8 + p.phase)) : 1.0;
      arr[i * 8 + 0] = p.x + camX * pf;
      arr[i * 8 + 1] = p.y + camY * pf;
      arr[i * 8 + 2] = p.size;
      arr[i * 8 + 3] = p.rot;
      arr[i * 8 + 4] = p.cell;
      arr[i * 8 + 5] = p.alphaBase * tw;
      arr[i * 8 + 6] = p.isSpark ? 1.0 : 0.0;
      arr[i * 8 + 7] = ps.fg ? 1.0 : 0.2;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, ps.iBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, arr);
  }

  let textures = null;
  function step(dt, ox, oy, opts) {
    const safeDt = Math.min(Math.max(dt, 0.0001), 0.05);
    simTime += safeDt;
    if (ox !== undefined && oy !== undefined) { mTX = clamp(ox, -1, 1); mTY = clamp(oy, -1, 1); }
    if (opts) {
      if (opts.preset !== undefined) props.preset = clamp(opts.preset, 0, RIG.presets.length - 1);
      if (opts.blink) triggerBlink(Boolean(opts.doubleBlink));
      if (opts.glitchPulse) triggerBloomBurst();
    }
    const f = 1 - Math.exp(-safeDt * 6.0);
    mx = lerp(mx, mTX, f); my = lerp(my, mTY, f);
    const vel = clamp((mx - prevMX) / safeDt, -6, 6); prevMX = mx;

    bloomBurst = Math.max(0, bloomBurst - safeDt * 0.30);
    if (shockWave < 1.6) shockWave += safeDt * 0.92;
    iceRipple = Math.max(0, iceRipple - safeDt * 0.40);
    gustImpulse = Math.max(0, gustImpulse - safeDt * 0.45);

    const preset = RIG.presets[props.preset];
    const windScale = props.wind * preset.wind;
    const gustEnv = 0.72 + 0.28 * Math.sin(simTime * 0.6) + 0.14 * Math.sin(simTime * 1.35 + 1.0) + gustImpulse * 0.65;
    breath = Math.sin(simTime * (Math.PI * 2 / RIG.motion.breathPeriod));
    stepSp(spHair, -mx * 0.42 + vel * 0.10, safeDt);
    stepSp(spSkirt, -mx * 0.38 + vel * 0.09, safeDt);

    if (!isCapture && !blink.active) {
      blink.next -= safeDt;
      if (blink.next <= 0) { triggerBlink(Math.random() < 0.20); blink.next = lerp(RIG.motion.blinkIntervalMin, RIG.motion.blinkIntervalMax, Math.random()); }
    }
    if (blink.active) {
      blink.t += safeDt;
      const spd = blink.is2 ? 0.78 : 1.0;
      const dC = RIG.motion.blinkCloseDur * spd, dH = RIG.motion.blinkHoldDur * spd, dO = RIG.motion.blinkOpenDur * spd;
      if (blink.phase === 0) { const u = clamp(blink.t / dC, 0, 1); blink.val = u * u * (3 - 2 * u); if (u >= 1) { blink.phase = 1; blink.t = 0; } }
      else if (blink.phase === 1) { blink.val = 1; if (blink.t >= dH) { blink.phase = 2; blink.t = 0; } }
      else if (blink.phase === 2) { const u = clamp(blink.t / dO, 0, 1); blink.val = 1 - (1 - Math.pow(1 - u, 2.2)); if (u >= 1) { blink.val = 0; if (blink.dbl && !blink.is2) { blink.phase = 3; blink.t = 0; } else { blink.active = false; blink.dbl = false; } } }
      else { blink.val = 0; if (blink.t >= RIG.motion.doubleBlinkGap) { blink.phase = 0; blink.t = 0; blink.is2 = true; blink.dbl = false; } }
    }

    if (!isCapture && props.autoPerform && emo.timer <= 0) {
      emo.autoTimer -= safeDt;
      if (emo.autoTimer <= 0) { triggerBloomBurst(); emo.autoTimer = 16.0; }
    }
    if (emo.timer > 0) emo.timer = Math.max(0, emo.timer - safeDt);
    emo.wFearless = lerp(emo.wFearless, emo.timer > 0 ? 1.0 : 0.0, 1 - Math.exp(-safeDt * 6.0));
    emo.wSmile = lerp(emo.wSmile, (props.preset === 2 && emo.timer <= 0) ? 0.75 : 0.0, 1 - Math.exp(-safeDt * 4.0));

    const tRoll = deformAll(simTime, gustEnv, windScale);
    stepSp(spRoll, tRoll, safeDt);

    const cx = mx * RIG.parallax.bgCamX * props.parallax, cy = my * RIG.parallax.bgCamY * props.parallax;
    updateParticles(midParts, safeDt, windScale, cx, cy);
    updateParticles(fgParts, safeDt, windScale, cx, cy);
  }

  function drawMesh(m, tex, alpha = 1.0, zoom = 1.0, opts = {}) {
    gl.useProgram(progMesh); gl.bindVertexArray(m.vao);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(gl.getUniformLocation(progMesh, "uTex"), 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, textures.midRosesMask);
    gl.uniform1i(gl.getUniformLocation(progMesh, "uMask"), 1);
    gl.uniform2f(gl.getUniformLocation(progMesh, "uCanvasSize"), W, H);
    gl.uniform1f(gl.getUniformLocation(progMesh, "uOverscan"), RIG.overscan);
    gl.uniform1f(gl.getUniformLocation(progMesh, "uZoom"), zoom);
    gl.uniform1f(gl.getUniformLocation(progMesh, "uAlpha"), alpha);
    gl.uniform1f(gl.getUniformLocation(progMesh, "uTime"), simTime);
    gl.uniform1f(gl.getUniformLocation(progMesh, "uLighting"), props.lighting * RIG.presets[props.preset].lighting);
    gl.uniform1f(gl.getUniformLocation(progMesh, "uBloom"), RIG.presets[props.preset].baseBloom + bloomBurst * 0.85);
    gl.uniform1f(gl.getUniformLocation(progMesh, "uRibbonGlow"), opts.ribbonGlow || 0);
    gl.uniform1f(gl.getUniformLocation(progMesh, "uMidRoseGlow"), opts.midRoseGlow || 0);
    gl.uniform1f(gl.getUniformLocation(progMesh, "uShockWave"), shockWave);
    gl.uniform2f(gl.getUniformLocation(progMesh, "uRoseOriginUV"), RIG.pivots.staffRose[0] / W, RIG.pivots.staffRose[1] / H);
    gl.uniform1f(gl.getUniformLocation(progMesh, "uRim"), opts.rim || 0);
    gl.uniform3f(gl.getUniformLocation(progMesh, "uRimCol"), 1.0, 0.82, 0.90);
    gl.drawElements(gl.TRIANGLES, m.idxCount, gl.UNSIGNED_SHORT, 0);
  }

  function drawCharacter(zoom) {
    const preset = RIG.presets[props.preset];
    const bloomAmt = clamp(preset.baseBloom + bloomBurst * 0.85, 0, 1);
    drawMesh(meshes.hairBack, textures.hairBack, 1.0, zoom, { rim: 0.16 });
    // Staff BEHIND body/skirt + bloom glow crossfade!
    drawMesh(meshes.staff, textures.staff, 1.0, zoom);
    if (bloomAmt > 0.02) drawMesh(meshes.staff, textures.staffGlow, bloomAmt, zoom);
    drawMesh(meshes.body, textures.body, 1.0, zoom, { rim: 0.08 });
    drawMesh(meshes.skirt, textures.skirt, 1.0, zoom, { rim: 0.09 });
    // Left gripping hand cleanly IN FRONT of staff shaft!
    drawMesh(meshes.handGrip, textures.handGrip, 1.0, zoom);
    // Head
    gl.useProgram(progHead); gl.bindVertexArray(meshes.head.vao);
    const bt = (u, n, tex) => { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(gl.getUniformLocation(progHead, n), u); };
    bt(0, "uOpen", textures.headOpen); bt(1, "uClosed", textures.headClosed);
    bt(2, "uSmile", textures.headSmile); bt(3, "uFearless", textures.headFearless);
    gl.uniform2f(gl.getUniformLocation(progHead, "uCanvasSize"), W, H);
    gl.uniform1f(gl.getUniformLocation(progHead, "uOverscan"), RIG.overscan);
    gl.uniform1f(gl.getUniformLocation(progHead, "uZoom"), zoom);
    gl.uniform1f(gl.getUniformLocation(progHead, "uBlink"), blink.val * (1.0 - emo.wFearless * 0.85));
    gl.uniform1f(gl.getUniformLocation(progHead, "uWSmile"), emo.wSmile);
    gl.uniform1f(gl.getUniformLocation(progHead, "uWFearless"), emo.wFearless);
    gl.drawElements(gl.TRIANGLES, meshes.head.idxCount, gl.UNSIGNED_SHORT, 0);
    drawMesh(meshes.hairFront, textures.hairFront, 1.0, zoom, { rim: 0.14 });
  }

  function render() {
    const preset = RIG.presets[props.preset];
    const bloom = clamp(preset.baseBloom + bloomBurst * 0.85, 0, 1);
    const zoom = 1.0 + Math.sin(simTime * (Math.PI * 2 / RIG.motion.breathPeriod)) * 0.0024;

    // Pass A: Render animated character into offscreen FBO for live glacial ice-mirror reflection!
    gl.bindFramebuffer(gl.FRAMEBUFFER, charFbo);
    gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    drawCharacter(zoom);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // Pass B: Main render
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0.08, 0.08, 0.14, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);

    // 1. Far clean BG + depth parallax + ice shimmer
    gl.useProgram(progBg); gl.bindVertexArray(fullVao);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, textures.bg);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, textures.depth);
    gl.uniform1i(gl.getUniformLocation(progBg, "uBg"), 0);
    gl.uniform1i(gl.getUniformLocation(progBg, "uDepth"), 1);
    gl.uniform2f(gl.getUniformLocation(progBg, "uCamOffsetUV"), mx * RIG.parallax.bgCamX * props.parallax / W, my * RIG.parallax.bgCamY * props.parallax / H);
    gl.uniform2f(gl.getUniformLocation(progBg, "uDepthDispUV"), mx * RIG.parallax.depthDispX * props.parallax / W, my * RIG.parallax.depthDispY * props.parallax / H);
    gl.uniform1f(gl.getUniformLocation(progBg, "uOverscan"), RIG.overscan);
    gl.uniform1f(gl.getUniformLocation(progBg, "uZoom"), zoom);
    gl.uniform1f(gl.getUniformLocation(progBg, "uTime"), simTime);
    gl.uniform1f(gl.getUniformLocation(progBg, "uBloom"), bloom);
    gl.uniform1f(gl.getUniformLocation(progBg, "uLighting"), props.lighting * preset.lighting);
    gl.uniform1f(gl.getUniformLocation(progBg, "uIceRipple"), iceRipple);
    gl.uniform3f(gl.getUniformLocation(progBg, "uTint"), preset.tint[0], preset.tint[1], preset.tint[2]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // 2. Sky aurora ice ribbons (soft ethereal translucency matching source!)
    drawMesh(meshes.skyRibbons, textures.skyRibbons, 0.72, zoom, { ribbonGlow: preset.ribbonPulse + 0.35 });

    // 3. Midground ice crystals & roses (with radial chain-bloom ignition!)
    drawMesh(meshes.midRoses, textures.midRoses, 1.0, zoom, { midRoseGlow: 1.0 });

    // 4. Live cracked-ice reflection of animated character!
    const footNormY = (RIG.pivots.footY / H - 0.5) * (RIG.overscan * zoom) + 0.5;
    gl.useProgram(progRefl); gl.bindVertexArray(fullVao);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, charTex);
    gl.uniform1i(gl.getUniformLocation(progRefl, "uCharTex"), 0);
    gl.uniform1f(gl.getUniformLocation(progRefl, "uFootUVY"), footNormY);
    gl.uniform1f(gl.getUniformLocation(progRefl, "uTime"), simTime);
    gl.uniform1f(gl.getUniformLocation(progRefl, "uIceRipple"), iceRipple);
    gl.uniform1f(gl.getUniformLocation(progRefl, "uBloom"), bloom);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // 5. Midground petals/sparks
    gl.useProgram(progPart); gl.bindVertexArray(midParts.vao);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, textures.fxAtlas);
    gl.uniform1i(gl.getUniformLocation(progPart, "uAtlas"), 0);
    gl.uniform2f(gl.getUniformLocation(progPart, "uCanvasSize"), W, H);
    gl.uniform2f(gl.getUniformLocation(progPart, "uFaceCenter"), RIG.pivots.faceCenter[0], RIG.pivots.faceCenter[1]);
    gl.uniform1f(gl.getUniformLocation(progPart, "uOverscan"), RIG.overscan);
    gl.uniform1f(gl.getUniformLocation(progPart, "uZoom"), zoom);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, midParts.maxCount);

    // 6. Character (composite crisp charFbo straight to screen!)
    drawCharacter(zoom);

    // 7. Foreground blurred rose vines + bokeh petals
    drawMesh(meshes.fgVines, textures.fgVines, 1.0, zoom);
    gl.useProgram(progPart); gl.bindVertexArray(fgParts.vao);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, textures.fxBokeh);
    gl.uniform1i(gl.getUniformLocation(progPart, "uAtlas"), 0);
    gl.uniform2f(gl.getUniformLocation(progPart, "uCanvasSize"), W, H);
    gl.uniform2f(gl.getUniformLocation(progPart, "uFaceCenter"), RIG.pivots.faceCenter[0], RIG.pivots.faceCenter[1]);
    gl.uniform1f(gl.getUniformLocation(progPart, "uOverscan"), RIG.overscan);
    gl.uniform1f(gl.getUniformLocation(progPart, "uZoom"), zoom);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, fgParts.maxCount);

    // 8. Rose staff bloom halo & spring shockwave
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.useProgram(progLight); gl.bindVertexArray(fullVao);
    gl.uniform1f(gl.getUniformLocation(progLight, "uBloom"), bloom);
    gl.uniform1f(gl.getUniformLocation(progLight, "uBloomBurst"), bloomBurst);
    gl.uniform1f(gl.getUniformLocation(progLight, "uLighting"), props.lighting * preset.lighting);
    gl.uniform1f(gl.getUniformLocation(progLight, "uShockWave"), shockWave);
    gl.uniform1f(gl.getUniformLocation(progLight, "uVignette"), preset.vignette);
    gl.uniform2f(gl.getUniformLocation(progLight, "uRoseUV"), RIG.pivots.staffRose[0] / W, RIG.pivots.staffRose[1] / H);
    gl.uniform2f(gl.getUniformLocation(progLight, "uFaceUV"), RIG.pivots.faceCenter[0] / W, RIG.pivots.faceCenter[1] / H);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  let readBuf = null, lastTime = 0, hidden = false;
  document.addEventListener("visibilitychange", () => { hidden = document.hidden; if (!hidden) lastTime = performance.now(); });

  async function init() {
    const entries = Object.entries(RIG.assets);
    const loaded = await Promise.all(entries.map(([, p]) => loadImage(p)));
    textures = {};
    for (let i = 0; i < entries.length; i++) textures[entries[i][0]] = makeTexture(loaded[i]);
    step(0.016, 0, 0, {}); render();
    if (isCapture) {
      window.__captureStep = (dt, x, y, opts) => { step(dt, x, y, opts || {}); render(); return true; };
      window.__captureStepAndPost = async (dt, x, y, opts, postUrl) => {
        step(dt, x, y, opts || {}); render();
        const byteLen = canvas.width * canvas.height * 4;
        if (!readBuf || readBuf.length !== byteLen) readBuf = new Uint8Array(byteLen);
        gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, readBuf);
        const r = await fetch(postUrl, { method: "POST", body: readBuf });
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
