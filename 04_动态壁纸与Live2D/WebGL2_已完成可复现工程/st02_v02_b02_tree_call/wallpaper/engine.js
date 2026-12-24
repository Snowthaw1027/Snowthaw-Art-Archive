/* Flagship WebGL2 2.5D Engine — st02_v02_b02_tree_call (Rozelica — World Tree's Call). */
(() => {
  "use strict";

  const RIG = window.RIG;
  const W = RIG.width;
  const H = RIG.height;
  const isCapture = new URLSearchParams(window.location.search).has("capture");
  const isFileProto = window.location.protocol === "file:";

  const canvas = document.getElementById("glcanvas");
  const gl = canvas.getContext("webgl2", {
    alpha: false,
    antialias: true,
    depth: false,
    stencil: false,
    premultipliedAlpha: false,
    preserveDrawingBuffer: isCapture
  });
  if (!gl) { console.error("WebGL2 not available"); return; }

  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.enable(gl.BLEND);
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (e0, e1, x) => {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  };

  function compileShader(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(s);
      gl.deleteShader(s);
      throw new Error("Shader error: " + log);
    }
    return s;
  }
  function createProgram(vs, fs) {
    const p = gl.createProgram();
    gl.attachShader(p, compileShader(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, compileShader(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error("Link error: " + gl.getProgramInfoLog(p));
    return p;
  }
  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      if (!isFileProto) img.crossOrigin = "anonymous";
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Failed to load " + src));
      img.src = src;
    });
  }
  function makeTexture(img) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  // ==================== Shaders ====================
  const VS_FULL = `#version 300 es
  in vec2 aPos;
  out vec2 vUV;
  void main() {
    vUV = aPos * 0.5 + 0.5;
    vUV.y = 1.0 - vUV.y;
    gl_Position = vec4(aPos, 0.0, 1.0);
  }`;

  const FS_BG = `#version 300 es
  precision highp float;
  in vec2 vUV;
  out vec4 fragColor;
  uniform sampler2D uBg;
  uniform sampler2D uDepth;
  uniform vec2 uCamOffsetUV;
  uniform vec2 uDepthDispUV;
  uniform float uOverscan;
  uniform float uZoom;
  uniform float uTime;
  uniform float uTreeGlow;
  uniform float uSiphonPulse;
  uniform float uLighting;
  uniform vec3 uTint;

  void main() {
    vec2 sc = (vUV - 0.5) / (uOverscan * uZoom) + 0.5;
    vec2 baseUV = clamp(sc + uCamOffsetUV, 0.001, 0.999);
    float d = texture(uDepth, baseUV).r;
    vec2 sampleUV = clamp(baseUV - uDepthDispUV * d, 0.001, 0.999);
    vec3 col = texture(uBg, sampleUV).rgb;

    // World Tree gentle siphoning core pulse (strictly restrained — never blows out!)
    vec2 td = (vUV - vec2(0.81, 0.42)) * vec2(1.4, 0.95);
    float pulse = 0.88 + 0.12 * sin(uTime * 1.45) + uSiphonPulse * 0.08;
    float glow = exp(-dot(td, td) * 5.2) * uTreeGlow * pulse * uLighting * 0.42;
    vec3 treeCol = vec3(1.0, 0.82, 0.90) * glow;
    col = 1.0 - (1.0 - col) * (1.0 - treeCol);

    // Subtle swirling mist across lower mountain ridges
    float mist = smoothstep(0.45, 0.95, vUV.y) * (0.5 + 0.5 * sin(vUV.x * 8.0 - uTime * 0.35 + sin(vUV.y * 5.0)));
    vec3 mCol = vec3(0.95, 0.82, 0.92) * mist * 0.09 * uLighting;
    col = 1.0 - (1.0 - col) * (1.0 - mCol);

    col *= uTint;
    fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  }`;

  const VS_MESH = `#version 300 es
  in vec2 aPosPx;
  in vec2 aUV;
  out vec2 vUV;
  out vec2 vScreenUV;
  uniform vec2 uCanvasSize;
  uniform float uOverscan;
  uniform float uZoom;
  void main() {
    vec2 norm = aPosPx / uCanvasSize - 0.5;
    norm *= (uOverscan * uZoom);
    vec2 ndc = norm * 2.0;
    ndc.y = -ndc.y;
    gl_Position = vec4(ndc, 0.0, 1.0);
    vUV = aUV;
    vScreenUV = norm + 0.5;
  }`;

  const FS_SPRITE = `#version 300 es
  precision highp float;
  in vec2 vUV;
  in vec2 vScreenUV;
  out vec4 fragColor;
  uniform sampler2D uTex;
  uniform float uAlpha;
  uniform float uRibbonFlow;
  uniform float uTime;
  uniform float uSiphonPulse;
  uniform float uRim;
  uniform vec3 uRimCol;
  uniform float uLighting;

  void main() {
    vec4 c = texture(uTex, vUV);
    if (c.a < 0.002) discard;

    // Pearlescent ethereal backlit ribbon glow (soft luminous lift matching source!)
    if (uRibbonFlow > 0.001) {
      float wave = pow(0.5 + 0.5 * sin(vUV.x * 16.0 - uTime * (2.2 + uSiphonPulse * 1.8) + vUV.y * 4.5), 3.0);
      float w2 = pow(0.5 + 0.5 * sin(vUV.x * 29.0 - uTime * 3.8 - vUV.y * 3.0), 4.0);
      float e = (0.18 + wave * 0.20 + w2 * 0.14) * (1.0 + uSiphonPulse * 0.45) * uRibbonFlow * uLighting;
      vec3 gCol = mix(vec3(0.98, 0.90, 1.0), vec3(1.0, 0.86, 0.94), wave) * e;
      c.rgb = 1.0 - (1.0 - c.rgb) * (1.0 - gCol);
    }

    if (uRim > 0.001) {
      float lum = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      float rMask = smoothstep(0.58, 0.94, lum) * smoothstep(0.2, 0.85, vScreenUV.x);
      c.rgb = 1.0 - (1.0 - c.rgb) * (1.0 - uRimCol * rMask * uRim * uLighting);
    }

    c.a *= uAlpha;
    fragColor = c;
  }`;

  const FS_HEAD = `#version 300 es
  precision highp float;
  in vec2 vUV;
  out vec4 fragColor;
  uniform sampler2D uOpen;
  uniform sampler2D uSclera;
  uniform sampler2D uIris;
  uniform sampler2D uHalf;
  uniform sampler2D uClosed;
  uniform sampler2D uEyeMask;
  uniform sampler2D uExprYearn;
  uniform sampler2D uExprResolve;
  uniform float uBlink;
  uniform vec2 uGazeUV;
  uniform vec2 uCanvasSize;
  uniform float uTiltRad;
  uniform vec2 uEyeLCenter, uEyeLRadius, uEyeLShift;
  uniform vec2 uEyeRCenter, uEyeRRadius, uEyeRShift;
  uniform float uWYearn, uWResolve;

  vec2 rot2(vec2 v, float a) {
    float c = cos(a), s = sin(a);
    return vec2(v.x * c - v.y * s, v.x * s + v.y * c);
  }
  float lidW(vec2 uv, vec2 center, vec2 radius) {
    vec2 r = rot2((uv - center) * uCanvasSize, -uTiltRad);
    vec2 rad = radius * uCanvasSize;
    float d2 = (r.x / rad.x) * (r.x / rad.x) + (r.y / rad.y) * (r.y / rad.y);
    float ny = r.y / rad.y;
    return (1.0 - smoothstep(0.42, 1.05, d2)) * smoothstep(-1.05, -0.5, ny) * (1.0 - smoothstep(0.48, 0.96, ny));
  }

  void main() {
    float b = clamp(uBlink, 0.0, 1.0);
    vec2 downDir = normalize(vec2(-sin(uTiltRad), cos(uTiltRad)) / uCanvasSize);
    float wL = lidW(vUV, uEyeLCenter, uEyeLRadius);
    float wR = lidW(vUV, uEyeRCenter, uEyeRRadius);
    float lm = clamp(wL + wR, 0.0, 1.0);
    float sh1 = (wL * uEyeLShift.x + wR * uEyeRShift.x) / max(wL + wR, 1e-4);
    float sh2 = (wL * uEyeLShift.y + wR * uEyeRShift.y) / max(wL + wR, 1e-4);

    float em = texture(uEyeMask, vUV).r;
    vec2 effGaze = uGazeUV * (1.0 - b * 0.55) + downDir * (0.0014 * b);
    vec4 openBase = texture(uOpen, vUV);
    vec4 scleraCol = texture(uSclera, vUV);
    vec4 irisCol = texture(uIris, clamp(vUV - effGaze, 0.001, 0.999));
    vec4 cOpenGaze = vec4(mix(openBase.rgb, mix(scleraCol.rgb, irisCol.rgb, clamp(irisCol.a * 1.05, 0.0, 1.0)), em), openBase.a);

    // Crisp anime cel-blink locked strictly to eyelids (zero mouth twitch, zero double-lash ghosting!)
    vec4 col;
    if (b < 0.22) {
      col = cOpenGaze;
    } else if (b < 0.72) {
      col = mix(cOpenGaze, texture(uHalf, vUV), clamp(lm * 1.6, 0.0, 1.0));
    } else {
      col = mix(cOpenGaze, texture(uClosed, vUV), clamp(lm * 1.6, 0.0, 1.0));
    }

    if (uWYearn > 0.001) col = mix(col, texture(uExprYearn, vUV), clamp(uWYearn, 0.0, 1.0));
    if (uWResolve > 0.001) col = mix(col, texture(uExprResolve, vUV), clamp(uWResolve, 0.0, 1.0));
    if (col.a < 0.002) discard;
    fragColor = col;
  }`;

  const VS_PART = `#version 300 es
  in vec2 aQuad;
  in vec4 aInst0;
  in vec4 aInst1;
  out vec2 vAtlasUV;
  out float vAlpha;
  out float vClear;
  uniform vec2 uCanvasSize;
  uniform vec2 uFaceCenter;
  uniform float uOverscan;
  uniform float uZoom;
  void main() {
    float c = cos(aInst0.w), s = sin(aInst0.w);
    vec2 local = aQuad * aInst0.z;
    vec2 pPx = aInst0.xy + vec2(local.x * c - local.y * s, local.x * s + local.y * c);
    vec2 norm = pPx / uCanvasSize - 0.5;
    norm *= (uOverscan * uZoom);
    vec2 ndc = norm * 2.0; ndc.y = -ndc.y;
    gl_Position = vec4(ndc, 0.0, 1.0);
    float cell = floor(aInst1.x + 0.5);
    vec2 cellUV = vec2(aQuad.x + 0.5, 0.5 - aQuad.y);
    vAtlasUV = vec2((mod(cell, 4.0) + cellUV.x) / 4.0, (floor(cell / 4.0) + cellUV.y) / 2.0);
    vAlpha = aInst1.y;
    float fc = smoothstep(0.55, 1.25, length((pPx - uFaceCenter) / vec2(120.0, 105.0)));
    vClear = mix(1.0, 0.14 + 0.86 * fc, aInst1.w);
  }`;

  const FS_PART = `#version 300 es
  precision highp float;
  in vec2 vAtlasUV;
  in float vAlpha;
  in float vClear;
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
  uniform float uTime;
  uniform float uLighting;
  uniform float uTreeGlow;
  uniform float uSiphonPulse;
  uniform float uVignette;
  uniform vec2 uFaceUV;
  void main() {
    float faceSafe = smoothstep(0.06, 0.24, length((vUV - uFaceUV) * vec2(1.2, 1.0)));
    vec2 td = vUV - vec2(0.81, 0.42);
    float dist = length(td);
    float ang = atan(td.y, td.x);
    // Faint rays radiating leftward FROM the World Tree trunk, pulling visually across sky
    float ray = pow(0.5 + 0.5 * sin(ang * 9.0 - uTime * 0.32), 3.0);
    float fall = exp(-dist * 1.65) * smoothstep(0.02, 0.2, dist);
    vec3 glow = vec3(1.0, 0.82, 0.90) * ray * fall * (uTreeGlow * 0.48 + uSiphonPulse * 0.55) * (0.28 + 0.72 * faceSafe) * uLighting;
    float gLum = max(glow.r, max(glow.g, glow.b));
    if (gLum > 0.002) {
      fragColor = vec4(glow / max(gLum, 0.001), clamp(gLum * 0.30, 0.0, 0.10));
    } else {
      float vig = smoothstep(0.42, 1.06, length((vUV - 0.5) * vec2(1.1, 1.05))) * uVignette;
      fragColor = vec4(0.16, 0.09, 0.16, vig * 0.42);
    }
  }`;

  const progBg = createProgram(VS_FULL, FS_BG);
  const progMesh = createProgram(VS_MESH, FS_SPRITE);
  const progHead = createProgram(VS_MESH, FS_HEAD);
  const progPart = createProgram(VS_PART, FS_PART);
  const progLight = createProgram(VS_FULL, FS_LIGHT);

  const fullVao = gl.createVertexArray();
  gl.bindVertexArray(fullVao);
  const fullBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, fullBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  function createMesh(bbox, nx, ny) {
    const [x0, y0, x1, y1] = bbox;
    const count = (nx + 1) * (ny + 1);
    const basePos = new Float32Array(count * 2);
    const defPos = new Float32Array(count * 2);
    const uvs = new Float32Array(count * 2);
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
    const indices = new Uint16Array(nx * ny * 6);
    let q = 0;
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
        indices[q++] = a; indices[q++] = b; indices[q++] = c;
        indices[q++] = b; indices[q++] = d; indices[q++] = c;
      }
    }
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, defPos, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const uvBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
    gl.bufferData(gl.ARRAY_BUFFER, uvs, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
    const idxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    return { vao, posBuf, basePos, defPos, count, idxCount: indices.length };
  }
  const uploadMesh = (m) => { gl.bindBuffer(gl.ARRAY_BUFFER, m.posBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, m.defPos); };
  const meshes = {};
  for (const [k, s] of Object.entries(RIG.meshes)) meshes[k] = createMesh(s.bbox, s.nx, s.ny);

  function makeParticles(maxCount, kind) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const qBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, qBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const instData = new Float32Array(maxCount * 8);
    const iBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, iBuf);
    gl.bufferData(gl.ARRAY_BUFFER, instData, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 0); gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 16); gl.vertexAttribDivisor(2, 1);
    const pool = [];
    for (let i = 0; i < maxCount; i++) {
      pool.push({
        x: Math.random() * W,
        y: Math.random() * H,
        t: Math.random(),
        speed: 0.12 + Math.random() * 0.22,
        lane: (Math.random() - 0.5) * 280,
        size: kind === "spark" ? (14 + Math.random() * 24) : (kind === "fgPetal" ? (34 + Math.random() * 34) : (18 + Math.random() * 22)),
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 1.1,
        cell: i % 8,
        phase: Math.random() * Math.PI * 2,
        alphaBase: kind === "spark" ? (0.45 + Math.random() * 0.35) : (0.55 + Math.random() * 0.30)
      });
    }
    return { vao, iBuf, instData, pool, maxCount, kind };
  }
  const manaSparks = makeParticles(54, "spark");   // Mana siphoned FROM Rozelica -> INTO World Tree!
  const midPetals = makeParticles(36, "midPetal");
  const fgPetals = makeParticles(24, "fgPetal");

  let rng = 20261;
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

  let simTime = 0, mouseTargetX = 0, mouseTargetY = 0, mouseX = 0, mouseY = 0, prevMX = 0;
  let siphonPulse = 0, gustImpulse = 0, armReachBoost = 0;
  let breath = 0, headPxX = 0, headPxY = 0, headRoll = 0, floatX = 0, floatY = 0;

  const makeSp = (k, d) => ({ x: 0, v: 0, k, d });
  const stepSp = (s, target, dt) => { s.v += ((target - s.x) * s.k - s.v * s.d) * dt; s.x += s.v * dt; return s.x; };
  const spHair = makeSp(17.5, 3.3);
  const spSkirt = makeSp(15.0, 3.0);
  const spArm = makeSp(22.0, 3.9);
  const spRoll = makeSp(24.0, 4.4);

  const blink = { active: false, phase: 0, t: 0, val: 0, doublePending: false, isSecond: false, nextTimer: 3.1, dip: 0 };
  const triggerBlink = (dbl = false) => { blink.active = true; blink.phase = 0; blink.t = 0; blink.doublePending = dbl; blink.isSecond = false; };

  // Emotional arc: 0=open, 1=yearning call (silent cry), 2=fading resolve (bittersweet vow)
  const emo = { stage: 0, timer: 0, autoTimer: 12.0, wYearn: 0, wResolve: 0 };
  function triggerCallArc() {
    emo.stage = 1;
    emo.timer = 4.6; // first ~2.1s yearning call, then ~2.5s fading resolve
    siphonPulse = 0.85;
    armReachBoost = 1.0;
  }
  function triggerTreeSiphon() {
    siphonPulse = 1.15;
    gustImpulse = 1.25;
    emo.stage = 2;
    emo.timer = 3.2;
    triggerBlink(false);
  }

  window.addEventListener("pointermove", (e) => {
    mouseTargetX = clamp((e.clientX / window.innerWidth) * 2 - 1, -1, 1);
    mouseTargetY = clamp((e.clientY / window.innerHeight) * 2 - 1, -1, 1);
  });
  window.addEventListener("pointerleave", () => { mouseTargetX = 0; mouseTargetY = 0; });
  window.addEventListener("pointerdown", (e) => {
    const ux = e.clientX / window.innerWidth, uy = e.clientY / window.innerHeight;
    if (ux > 0.64) triggerTreeSiphon();
    else if (ux > 0.25 && ux < 0.56 && uy > 0.25 && uy < 0.60) triggerCallArc();
    else triggerCallArc();
  });
  window.addEventListener("keydown", (e) => {
    if (e.key === "1") props.preset = 0;
    else if (e.key === "2") props.preset = 1;
    else if (e.key === "3") props.preset = 2;
    else if (e.key === " " || e.key.toLowerCase() === "e") triggerCallArc();
    else if (e.key.toLowerCase() === "q") triggerTreeSiphon();
  });

  function resize() {
    const dpr = isCapture ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(2, Math.floor(window.innerWidth * dpr));
    const h = Math.max(2, Math.floor(window.innerHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w; canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
  }
  window.addEventListener("resize", resize);
  resize();

  function guardBorder(bx, by, dx, dy) {
    const mx = 0.08 * W, my = 0.08 * H;
    let gx = dx, gy = dy;
    if (bx < mx && gx > 0) gx *= smoothstep(0, mx, bx);
    if (bx > W - mx && gx < 0) gx *= smoothstep(0, mx, W - bx);
    if (by < my && gy > 0) gy *= smoothstep(0, my, by);
    if (by > H - my && gy < 0) gy *= smoothstep(0, my, H - by);
    return [gx, gy];
  }

  function deformAll(t, gustEnv, windScale) {
    const prx = props.parallax;
    const [hnx, hny] = RIG.pivots.headNeck;
    const [fcx, fcy] = RIG.pivots.faceCenter;

    // Weightless tug toward the World Tree (gentle Lissajous suspension)
    const pull = siphonPulse * 6.5;
    floatX = Math.sin(t * 0.85) * 3.0 + pull * 0.7;
    floatY = Math.sin(t * 1.08) * 5.2 - pull * 0.45;

    const targetRoll = mouseX * RIG.parallax.headRollRad * prx + Math.sin(t * 0.52) * 0.012 + emo.wResolve * 0.032 - emo.wYearn * 0.022;
    headRoll = spRoll.x;
    headPxX = mouseX * RIG.parallax.head[0] * prx + floatX;
    headPxY = mouseY * RIG.parallax.head[1] * prx + floatY - breath * 2.5 + blink.dip * 2.2;

    // 1. Head
    {
      const m = meshes.head, bp = m.basePos, dp = m.defPos;
      const cr = Math.cos(headRoll), sr = Math.sin(headRoll);
      for (let i = 0; i < m.count * 2; i += 2) {
        const bx = bp[i], by = bp[i + 1];
        const rx = bx - hnx, ry = by - hny;
        const dx = (rx * cr - ry * sr - rx) + headPxX;
        const dy = (rx * sr + ry * cr - ry) + headPxY;
        const cw = Math.exp(-(((bx - fcx) / 90) ** 2 + ((by - fcy) / 90) ** 2));
        dp[i] = bx + dx + mouseX * RIG.parallax.headTurnX * prx * cw;
        dp[i + 1] = by + dy + mouseY * RIG.parallax.headTurnY * prx * cw;
      }
      uploadMesh(m);
    }

    // 2. Torso (neck follows head tightly)
    const evalTorso = (bx, by) => {
      const pX = mouseX * RIG.parallax.torso[0] * prx + floatX * 0.85;
      const pY = mouseY * RIG.parallax.torso[1] * prx + floatY * 0.85 - breath * 2.2 * smoothstep(H, 240, by);
      const nf = smoothstep(RIG.pivots.neckBaseY, RIG.pivots.chinY, by) * (1 - smoothstep(70, 145, Math.abs(bx - hnx)));
      let hx = pX, hy = pY;
      if (nf > 0.001) {
        const rx = bx - hnx, ry = by - hny;
        const cr = Math.cos(headRoll), sr = Math.sin(headRoll);
        hx = (rx * cr - ry * sr - rx) + headPxX;
        hy = (rx * sr + ry * cr - ry) + headPxY;
      }
      return guardBorder(bx, by, lerp(pX, hx, nf * 0.94), lerp(pY, hy, nf * 0.94));
    };
    {
      const m = meshes.torso, bp = m.basePos, dp = m.defPos;
      for (let i = 0; i < m.count * 2; i += 2) {
        const [dx, dy] = evalTorso(bp[i], bp[i + 1]);
        dp[i] = bp[i] + dx; dp[i + 1] = bp[i + 1] + dy;
      }
      uploadMesh(m);
    }

    // 3. Skirt (billowing burgundy silk anchored at waist)
    {
      const m = meshes.skirt, bp = m.basePos, dp = m.defPos;
      const [wx, wy] = RIG.pivots.waist;
      const [wdx, wdy] = evalTorso(wx, wy);
      for (let i = 0; i < m.count * 2; i += 2) {
        const bx = bp[i], by = bp[i + 1];
        const dist = clamp(Math.hypot(bx - wx, by - wy) / 480.0, 0, 1);
        const w = Math.pow(dist, 1.2);
        const wave = (Math.sin(t * 2.35 + bx * 0.011 - by * 0.005) * 12.0 + Math.sin(t * 4.2 + bx * 0.022) * 3.8) * gustEnv * windScale;
        const [dx, dy] = guardBorder(bx, by,
          wdx + (wave + spSkirt.x * 16.0 - gustImpulse * 10.0) * w,
          wdy + Math.cos(t * 1.9 + bx * 0.009) * 5.0 * w * gustEnv * windScale
        );
        dp[i] = bx + dx; dp[i + 1] = by + dy;
      }
      uploadMesh(m);
    }

    // 4. Hair back (high-altitude pink cascade whipped leftward)
    {
      const m = meshes.hairBack, bp = m.basePos, dp = m.defPos;
      const px = mouseX * RIG.parallax.hairBack[0] * prx + floatX * 0.88;
      const py = mouseY * RIG.parallax.hairBack[1] * prx + floatY * 0.88;
      for (let i = 0; i < m.count * 2; i += 2) {
        const bx = bp[i], by = bp[i + 1];
        const dist = clamp((690 - bx) / 620.0, 0, 1);
        const w = Math.pow(dist, 1.15);
        const waveX = (Math.sin(t * 2.55 + bx * 0.012) * 10.5 + Math.sin(t * 4.6 + bx * 0.024) * 3.5) * gustEnv * windScale;
        const waveY = (Math.cos(t * 2.15 + bx * 0.010) * 9.5 + Math.sin(t * 3.9 + bx * 0.019) * 3.0) * gustEnv * windScale;
        dp[i] = bx + px + (waveX + spHair.x * 14.0 - gustImpulse * 10.0) * w;
        dp[i + 1] = by + py + waveY * w;
      }
      uploadMesh(m);
    }

    // 5. Hair front
    {
      const m = meshes.hairFront, bp = m.basePos, dp = m.defPos;
      const cr = Math.cos(headRoll), sr = Math.sin(headRoll);
      for (let i = 0; i < m.count * 2; i += 2) {
        const bx = bp[i], by = bp[i + 1];
        const rx = bx - hnx, ry = by - hny;
        const dx = (rx * cr - ry * sr - rx) + headPxX + mouseX * (RIG.parallax.hairFront[0] - RIG.parallax.head[0]) * prx;
        const dy = (rx * sr + ry * cr - ry) + headPxY + mouseY * (RIG.parallax.hairFront[1] - RIG.parallax.head[1]) * prx;
        const tip = clamp((by - 120) / 280.0, 0, 1);
        const fl = (Math.sin(t * 2.9 - tip * 3.8) * 4.8 + spHair.x * 9.0) * tip * tip * gustEnv * windScale;
        dp[i] = bx + dx + fl;
        dp[i + 1] = by + dy;
      }
      uploadMesh(m);
    }

    // 6. Reaching arm (outstretched toward viewer with yearning micro-tremble!)
    {
      const m = meshes.armReach, bp = m.basePos, dp = m.defPos;
      const [sx, sy] = RIG.pivots.shoulderReach;
      const px = mouseX * RIG.parallax.armReach[0] * prx + floatX;
      const py = mouseY * RIG.parallax.armReach[1] * prx + floatY;
      const reachAngle = Math.sin(t * 1.15) * 0.022 + spArm.x * 0.045;
      const ca = Math.cos(reachAngle), sa = Math.sin(reachAngle);
      const scaleReach = 1.0 + armReachBoost * 0.036;
      for (let i = 0; i < m.count * 2; i += 2) {
        const bx = bp[i], by = bp[i + 1];
        const dist = clamp(Math.hypot(bx - sx, by - sy) / 240.0, 0, 1);
        const rx = (bx - sx) * lerp(1.0, scaleReach, dist);
        const ry = (by - sy) * lerp(1.0, scaleReach, dist);
        const rdx = (rx * ca - ry * sa) - (bx - sx);
        const rdy = (rx * sa + ry * ca) - (by - sy);
        const tremor = Math.sin(t * 9.0 + bx * 0.04) * 0.9 * armReachBoost * dist;
        dp[i] = bx + lerp(px * 0.65, px, dist) + rdx + tremor;
        dp[i + 1] = by + lerp(py * 0.65, py, dist) + rdy - Math.sin(t * 1.4) * 2.5 * dist;
      }
      uploadMesh(m);
    }

    // 7. Back & Front spiraling ribbons (counter-phase undulating energy tendrils pulling toward tree)
    {
      const m = meshes.ribbonsBack, bp = m.basePos, dp = m.defPos;
      const px = mouseX * RIG.parallax.ribbonsBack[0] * prx;
      const py = mouseY * RIG.parallax.ribbonsBack[1] * prx;
      for (let i = 0; i < m.count * 2; i += 2) {
        const bx = bp[i], by = bp[i + 1];
        const wy = Math.sin(t * 1.65 - bx * 0.008) * 9.5 * gustEnv * windScale;
        const wx = Math.cos(t * 1.25 - by * 0.009) * 5.2 * gustEnv * windScale;
        const [dx, dy] = guardBorder(bx, by, px + wx, py + wy);
        dp[i] = bx + dx; dp[i + 1] = by + dy;
      }
      uploadMesh(m);
    }
    {
      const m = meshes.ribbonsFront, bp = m.basePos, dp = m.defPos;
      const px = mouseX * RIG.parallax.ribbonsFront[0] * prx;
      const py = mouseY * RIG.parallax.ribbonsFront[1] * prx;
      for (let i = 0; i < m.count * 2; i += 2) {
        const bx = bp[i], by = bp[i + 1];
        const wy = Math.sin(t * 1.95 - bx * 0.009 + 2.2) * 11.5 * gustEnv * windScale;
        const wx = Math.cos(t * 1.45 - by * 0.010 + 1.8) * 6.5 * gustEnv * windScale;
        const [dx, dy] = guardBorder(bx, by, px + wx, py + wy);
        dp[i] = bx + dx; dp[i + 1] = by + dy;
      }
      uploadMesh(m);
    }
    return targetRoll;
  }

  function updateSparks(dt, siphonMul, camX, camY) {
    const active = Math.min(manaSparks.maxCount, Math.round(manaSparks.maxCount * clamp(props.fxDensity * RIG.presets[props.preset].fx, 0, 1.4)));
    const arr = manaSparks.instData;
    const [sx0, sy0] = [560, 290]; // Rozelica center
    const [tx1, ty1] = RIG.pivots.treeCore; // World Tree trunk (mana sucked IN)
    for (let i = 0; i < manaSparks.maxCount; i++) {
      const p = manaSparks.pool[i];
      if (i >= active) { arr[i * 8 + 5] = 0; continue; }
      p.t += p.speed * dt * (siphonMul + siphonPulse * 0.85);
      if (p.t >= 1.0) { p.t -= 1.0; p.lane = ((isCapture ? detRand() : Math.random()) - 0.5) * 320; }
      const u = p.t;
      const curve = Math.sin(u * Math.PI) * p.lane * (1.0 - u * 0.45);
      const px = lerp(sx0 - 120, tx1 + 60, u) + camX * (0.25 - u * 0.85);
      const py = lerp(sy0 + 70, ty1, u) + curve + Math.sin(simTime * 2.0 + p.phase) * 14.0 + camY * -0.15;
      const fade = Math.sin(u * Math.PI);
      const twinkle = 0.55 + 0.45 * Math.sin(simTime * 4.2 + p.phase);
      arr[i * 8 + 0] = px; arr[i * 8 + 1] = py;
      arr[i * 8 + 2] = p.size * (0.55 + 0.65 * fade);
      arr[i * 8 + 3] = p.rot + simTime * 0.5;
      arr[i * 8 + 4] = p.cell;
      arr[i * 8 + 5] = p.alphaBase * fade * twinkle;
      arr[i * 8 + 6] = 1.0;
      arr[i * 8 + 7] = 0.45;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, manaSparks.iBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, arr);
  }

  function updatePetals(ps, dt, windScale, camX, camY, depthFlag) {
    const active = Math.min(ps.maxCount, Math.round(ps.maxCount * clamp(props.fxDensity * RIG.presets[props.preset].fx, 0, 1.4)));
    const arr = ps.instData;
    const pf = depthFlag > 0.5 ? 1.4 : -0.2;
    for (let i = 0; i < ps.maxCount; i++) {
      const p = ps.pool[i];
      if (i >= active) { arr[i * 8 + 5] = 0; continue; }
      const spd = (depthFlag > 0.5 ? 72 : 42) * (0.85 + 0.45 * windScale + gustImpulse * 0.6);
      p.x -= spd * dt;
      p.y += (18 + Math.sin(simTime * 1.6 + p.phase) * 16) * dt;
      p.rot += p.vrot * dt;
      if (p.x < -80) { p.x = W + 60; p.y = (isCapture ? detRand() : Math.random()) * H; }
      if (p.y > H + 80) { p.y = -60; p.x = (isCapture ? detRand() : Math.random()) * W; }
      arr[i * 8 + 0] = p.x + camX * pf;
      arr[i * 8 + 1] = p.y + camY * pf;
      arr[i * 8 + 2] = p.size;
      arr[i * 8 + 3] = p.rot;
      arr[i * 8 + 4] = p.cell;
      arr[i * 8 + 5] = p.alphaBase * (0.8 + 0.2 * Math.sin(simTime * 1.8 + p.phase));
      arr[i * 8 + 6] = 0.0;
      arr[i * 8 + 7] = depthFlag;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, ps.iBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, arr);
  }

  let textures = null;
  function step(dt, ox, oy, opts) {
    const safeDt = Math.min(Math.max(dt, 0.0001), 0.05);
    simTime += safeDt;
    if (ox !== undefined && oy !== undefined) { mouseTargetX = clamp(ox, -1, 1); mouseTargetY = clamp(oy, -1, 1); }
    if (opts) {
      if (opts.preset !== undefined) props.preset = clamp(opts.preset, 0, RIG.presets.length - 1);
      if (opts.blink) triggerBlink(Boolean(opts.doubleBlink));
      if (opts.glitchPulse) triggerCallArc();
    }
    const f = 1 - Math.exp(-safeDt * 6.0);
    mouseX = lerp(mouseX, mouseTargetX, f);
    mouseY = lerp(mouseY, mouseTargetY, f);
    const vel = clamp((mouseX - prevMX) / safeDt, -6, 6);
    prevMX = mouseX;

    siphonPulse = Math.max(0, siphonPulse - safeDt * 0.36);
    gustImpulse = Math.max(0, gustImpulse - safeDt * 0.45);
    armReachBoost = Math.max(0, armReachBoost - safeDt * 0.42);

    const preset = RIG.presets[props.preset];
    const windScale = props.wind * preset.wind;
    const gustEnv = 0.72 + 0.28 * Math.sin(simTime * 0.65) + 0.16 * Math.sin(simTime * 1.3 + 0.8) + gustImpulse * 0.65;

    breath = Math.sin(simTime * (Math.PI * 2 / RIG.motion.breathPeriod));
    stepSp(spHair, -mouseX * 0.45 + vel * 0.11, safeDt);
    stepSp(spSkirt, -mouseX * 0.40 + vel * 0.10, safeDt);
    stepSp(spArm, -mouseX * 0.32 + vel * 0.08, safeDt);

    if (!isCapture && !blink.active) {
      blink.nextTimer -= safeDt;
      if (blink.nextTimer <= 0) {
        triggerBlink(Math.random() < 0.18);
        blink.nextTimer = lerp(RIG.motion.blinkIntervalMin, RIG.motion.blinkIntervalMax, Math.random());
      }
    }
    if (blink.active) {
      blink.t += safeDt;
      const spd = blink.isSecond ? 0.8 : 1.0;
      const dC = RIG.motion.blinkCloseDur * spd, dH = RIG.motion.blinkHoldDur * spd, dO = RIG.motion.blinkOpenDur * spd;
      if (blink.phase === 0) { const u = clamp(blink.t / dC, 0, 1); blink.val = u * u * (3 - 2 * u); if (u >= 1) { blink.phase = 1; blink.t = 0; } }
      else if (blink.phase === 1) { blink.val = 1; if (blink.t >= dH) { blink.phase = 2; blink.t = 0; } }
      else if (blink.phase === 2) { const u = clamp(blink.t / dO, 0, 1); blink.val = 1 - (1 - Math.pow(1 - u, 2.2)); if (u >= 1) { blink.val = 0; if (blink.doublePending && !blink.isSecond) { blink.phase = 3; blink.t = 0; } else { blink.active = false; blink.doublePending = false; } } }
      else { blink.val = 0; if (blink.t >= RIG.motion.doubleBlinkGap) { blink.phase = 0; blink.t = 0; blink.isSecond = true; blink.doublePending = false; } }
    }
    blink.dip = lerp(blink.dip, blink.val * 0.5, 1 - Math.exp(-safeDt * 12));

    if (!isCapture && props.autoPerform && emo.timer <= 0) {
      emo.autoTimer -= safeDt;
      if (emo.autoTimer <= 0) { triggerCallArc(); emo.autoTimer = 15.0; }
    }
    if (emo.timer > 0) emo.timer = Math.max(0, emo.timer - safeDt);
    const ty = (emo.timer > 2.5) ? 1.0 : 0.0;
    const tr = (emo.timer > 0 && emo.timer <= 2.5) ? 1.0 : 0.0;
    const ef = 1 - Math.exp(-safeDt * 5.0);
    emo.wYearn = lerp(emo.wYearn, ty, ef);
    emo.wResolve = lerp(emo.wResolve, tr, ef);

    const tgtRoll = deformAll(simTime, gustEnv, windScale);
    stepSp(spRoll, tgtRoll, safeDt);

    const cx = mouseX * RIG.parallax.bgCamX * props.parallax;
    const cy = mouseY * RIG.parallax.bgCamY * props.parallax;
    updateSparks(safeDt, preset.siphonSpeed, cx, cy);
    updatePetals(midPetals, safeDt, windScale, cx, cy, 0.0);
    updatePetals(fgPetals, safeDt, windScale, cx, cy, 1.0);
  }

  function drawMesh(m, tex, alpha = 1.0, ribbonFlow = 0.0, rim = 0.0, zoom = 1.0) {
    gl.useProgram(progMesh);
    gl.bindVertexArray(m.vao);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(gl.getUniformLocation(progMesh, "uTex"), 0);
    gl.uniform2f(gl.getUniformLocation(progMesh, "uCanvasSize"), W, H);
    gl.uniform1f(gl.getUniformLocation(progMesh, "uOverscan"), RIG.overscan);
    gl.uniform1f(gl.getUniformLocation(progMesh, "uZoom"), zoom);
    gl.uniform1f(gl.getUniformLocation(progMesh, "uAlpha"), alpha);
    gl.uniform1f(gl.getUniformLocation(progMesh, "uRibbonFlow"), ribbonFlow);
    gl.uniform1f(gl.getUniformLocation(progMesh, "uTime"), simTime);
    gl.uniform1f(gl.getUniformLocation(progMesh, "uSiphonPulse"), siphonPulse);
    gl.uniform1f(gl.getUniformLocation(progMesh, "uRim"), rim);
    gl.uniform3f(gl.getUniformLocation(progMesh, "uRimCol"), 1.0, 0.86, 0.92);
    gl.uniform1f(gl.getUniformLocation(progMesh, "uLighting"), props.lighting * RIG.presets[props.preset].lighting);
    gl.drawElements(gl.TRIANGLES, m.idxCount, gl.UNSIGNED_SHORT, 0);
  }

  function render() {
    const preset = RIG.presets[props.preset];
    const zoom = 1.0 + Math.sin(simTime * (Math.PI * 2 / RIG.motion.breathPeriod)) * 0.0026;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0.12, 0.08, 0.14, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);

    // 1. BG + Depth
    gl.useProgram(progBg); gl.bindVertexArray(fullVao);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, textures.bg);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, textures.depth);
    gl.uniform1i(gl.getUniformLocation(progBg, "uBg"), 0);
    gl.uniform1i(gl.getUniformLocation(progBg, "uDepth"), 1);
    gl.uniform2f(gl.getUniformLocation(progBg, "uCamOffsetUV"), mouseX * RIG.parallax.bgCamX * props.parallax / W, mouseY * RIG.parallax.bgCamY * props.parallax / H);
    gl.uniform2f(gl.getUniformLocation(progBg, "uDepthDispUV"), mouseX * RIG.parallax.depthDispX * props.parallax / W, mouseY * RIG.parallax.depthDispY * props.parallax / H);
    gl.uniform1f(gl.getUniformLocation(progBg, "uOverscan"), RIG.overscan);
    gl.uniform1f(gl.getUniformLocation(progBg, "uZoom"), zoom);
    gl.uniform1f(gl.getUniformLocation(progBg, "uTime"), simTime);
    gl.uniform1f(gl.getUniformLocation(progBg, "uTreeGlow"), preset.treeGlow);
    gl.uniform1f(gl.getUniformLocation(progBg, "uSiphonPulse"), siphonPulse);
    gl.uniform1f(gl.getUniformLocation(progBg, "uLighting"), props.lighting * preset.lighting);
    gl.uniform3f(gl.getUniformLocation(progBg, "uTint"), preset.tint[0], preset.tint[1], preset.tint[2]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // 2. Back ribbons + mana-drain spark streams flowing INTO the tree (translucent gossamer alpha)
    drawMesh(meshes.ribbonsBack, textures.ribbonsBack, 0.76 + 0.06 * Math.sin(simTime * 1.4), 1.0, 0.08, zoom);
    gl.useProgram(progPart);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, textures.sparkAtlas);
    gl.uniform1i(gl.getUniformLocation(progPart, "uAtlas"), 0);
    gl.uniform2f(gl.getUniformLocation(progPart, "uCanvasSize"), W, H);
    gl.uniform2f(gl.getUniformLocation(progPart, "uFaceCenter"), RIG.pivots.faceCenter[0], RIG.pivots.faceCenter[1]);
    gl.uniform1f(gl.getUniformLocation(progPart, "uOverscan"), RIG.overscan);
    gl.uniform1f(gl.getUniformLocation(progPart, "uZoom"), zoom);
    gl.bindVertexArray(manaSparks.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, manaSparks.maxCount);

    gl.bindVertexArray(midPetals.vao);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, textures.petalAtlas);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, midPetals.maxCount);

    // 3. Character core
    drawMesh(meshes.hairBack, textures.hairBack, 1.0, 0, 0.16, zoom);
    drawMesh(meshes.torso, textures.torso, 1.0, 0, 0.06, zoom);
    drawMesh(meshes.skirt, textures.skirt, 1.0, 0, 0.08, zoom);

    // 4. Head + 5-layer eyes + yearning/resolve expressions
    const idleF = 1 - smoothstep(0.05, 0.25, Math.hypot(mouseX, mouseY));
    const gx = clamp((mouseX + Math.sin(simTime * 0.55) * 0.3 * idleF) * RIG.eyes.gazeMaxPx[0], -RIG.eyes.gazeMaxPx[0], RIG.eyes.gazeMaxPx[0]);
    const gy = clamp((mouseY + Math.cos(simTime * 0.42) * 0.25 * idleF) * RIG.eyes.gazeMaxPx[1], -RIG.eyes.gazeMaxPx[1], RIG.eyes.gazeMaxPx[1]);

    gl.useProgram(progHead);
    gl.bindVertexArray(meshes.head.vao);
    const bt = (u, n, tex) => { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(gl.getUniformLocation(progHead, n), u); };
    bt(0, "uOpen", textures.headOpen); bt(1, "uSclera", textures.headSclera); bt(2, "uIris", textures.eyesIris);
    bt(3, "uHalf", textures.headBlinkHalf); bt(4, "uClosed", textures.headBlinkClosed); bt(5, "uEyeMask", textures.eyeMask);
    bt(6, "uExprYearn", textures.headYearning); bt(7, "uExprResolve", textures.headResolve);
    gl.uniform2f(gl.getUniformLocation(progHead, "uCanvasSize"), W, H);
    gl.uniform1f(gl.getUniformLocation(progHead, "uOverscan"), RIG.overscan);
    gl.uniform1f(gl.getUniformLocation(progHead, "uZoom"), zoom);
    gl.uniform1f(gl.getUniformLocation(progHead, "uBlink"), blink.val);
    gl.uniform2f(gl.getUniformLocation(progHead, "uGazeUV"), gx / W, gy / H);
    gl.uniform1f(gl.getUniformLocation(progHead, "uTiltRad"), RIG.eyes.tiltRad);
    gl.uniform2f(gl.getUniformLocation(progHead, "uEyeLCenter"), RIG.eyes.left.center[0] / W, RIG.eyes.left.center[1] / H);
    gl.uniform2f(gl.getUniformLocation(progHead, "uEyeLRadius"), RIG.eyes.left.radius[0] / W, RIG.eyes.left.radius[1] / H);
    gl.uniform2f(gl.getUniformLocation(progHead, "uEyeLShift"), RIG.eyes.left.shift1Px / H, RIG.eyes.left.shift2Px / H);
    gl.uniform2f(gl.getUniformLocation(progHead, "uEyeRCenter"), RIG.eyes.right.center[0] / W, RIG.eyes.right.center[1] / H);
    gl.uniform2f(gl.getUniformLocation(progHead, "uEyeRRadius"), RIG.eyes.right.radius[0] / W, RIG.eyes.right.radius[1] / H);
    gl.uniform2f(gl.getUniformLocation(progHead, "uEyeRShift"), RIG.eyes.right.shift1Px / H, RIG.eyes.right.shift2Px / H);
    gl.uniform1f(gl.getUniformLocation(progHead, "uWYearn"), emo.wYearn);
    gl.uniform1f(gl.getUniformLocation(progHead, "uWResolve"), emo.wResolve);
    gl.drawElements(gl.TRIANGLES, meshes.head.idxCount, gl.UNSIGNED_SHORT, 0);

    // 5. Front hair, reaching arm & foreground spiraling ribbons
    drawMesh(meshes.hairFront, textures.hairFront, 1.0, 0, 0.14, zoom);
    drawMesh(meshes.armReach, textures.armReach, 1.0, 0, 0.12, zoom);
    drawMesh(meshes.ribbonsFront, textures.ribbonsFront, 0.78 + 0.06 * Math.sin(simTime * 1.4 + 2.4), 1.15, 0.14, zoom);

    // 6. Foreground bokeh cherry petals
    gl.useProgram(progPart);
    gl.bindVertexArray(fgPetals.vao);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, textures.petalBokeh);
    gl.uniform1i(gl.getUniformLocation(progPart, "uAtlas"), 0);
    gl.uniform2f(gl.getUniformLocation(progPart, "uCanvasSize"), W, H);
    gl.uniform2f(gl.getUniformLocation(progPart, "uFaceCenter"), RIG.pivots.faceCenter[0], RIG.pivots.faceCenter[1]);
    gl.uniform1f(gl.getUniformLocation(progPart, "uOverscan"), RIG.overscan);
    gl.uniform1f(gl.getUniformLocation(progPart, "uZoom"), zoom);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, fgPetals.maxCount);

    // 7. World Tree volumetric glow rays
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.useProgram(progLight); gl.bindVertexArray(fullVao);
    gl.uniform1f(gl.getUniformLocation(progLight, "uTime"), simTime);
    gl.uniform1f(gl.getUniformLocation(progLight, "uLighting"), props.lighting * preset.lighting);
    gl.uniform1f(gl.getUniformLocation(progLight, "uTreeGlow"), preset.treeGlow);
    gl.uniform1f(gl.getUniformLocation(progLight, "uSiphonPulse"), siphonPulse);
    gl.uniform1f(gl.getUniformLocation(progLight, "uVignette"), preset.vignette);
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
    step(0.016, 0, 0, {});
    render();
    if (isCapture) {
      window.__captureStep = (dt, mx, my, opts) => { step(dt, mx, my, opts || {}); render(); return true; };
      window.__captureStepAndPost = async (dt, mx, my, opts, postUrl) => {
        step(dt, mx, my, opts || {}); render();
        const byteLen = canvas.width * canvas.height * 4;
        if (!readBuf || readBuf.length !== byteLen) readBuf = new Uint8Array(byteLen);
        gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, readBuf);
        const res = await fetch(postUrl, { method: "POST", body: readBuf });
        if (!res.ok) throw new Error("POST failed: " + res.status);
        return true;
      };
    } else {
      lastTime = performance.now();
      const loop = (now) => {
        requestAnimationFrame(loop);
        if (hidden) return;
        const rdt = (now - lastTime) * 0.001;
        if (props.fpsLimit > 0 && rdt < 1 / (props.fpsLimit + 2)) return;
        lastTime = now;
        step(Math.min(rdt, 0.05));
        render();
      };
      requestAnimationFrame(loop);
    }
    return true;
  }
  window.__captureReady = init().catch((e) => { console.error(e); return false; });
})();
