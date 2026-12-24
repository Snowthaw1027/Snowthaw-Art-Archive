/* Flagship WebGL2 2.5D Engine — st02_v02_a01_elixir (Susanna — Legendary Elixir). */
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
  if (!gl) {
    console.error("WebGL2 not available");
    return;
  }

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
      throw new Error("Shader compile error: " + log);
    }
    return s;
  }

  function createProgram(vs, fs) {
    const p = gl.createProgram();
    gl.attachShader(p, compileShader(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, compileShader(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error("Program link error: " + gl.getProgramInfoLog(p));
    }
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

  function makeTexture(img, wrap = gl.CLAMP_TO_EDGE) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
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
  uniform float uRayStrength;
  uniform float uLighting;
  uniform vec3 uWarmTint;
  uniform float uWindowPulse;

  void main() {
    vec2 sc = (vUV - 0.5) / (uOverscan * uZoom) + 0.5;
    vec2 baseUV = clamp(sc + uCamOffsetUV, 0.001, 0.999);
    float d = texture(uDepth, baseUV).r;
    // Monotonic depth parallax: far (d=0) moves LEFT by -camOffset, near (d=1) moves LEFT less
    vec2 sampleUV = clamp(baseUV - uDepthDispUV * d, 0.001, 0.999);
    vec3 col = texture(uBg, sampleUV).rgb;

    // Subtle sunlit upper-left window warmth bloom (Screen blend)
    vec2 winD = (vUV - vec2(0.14, 0.12)) * vec2(1.15, 0.85);
    float winGlow = exp(-dot(winD, winD) * 4.2) * (0.20 + 0.06 * sin(uTime * 0.72) + uWindowPulse * 0.25);
    vec3 sunCol = vec3(1.0, 0.93, 0.85) * winGlow * uLighting;
    col = 1.0 - (1.0 - col) * (1.0 - sunCol);

    // Gentle greenhouse haze shafts (soft diagonal Tyndall beams in background)
    float diag = dot(vUV - vec2(0.05, 0.0), vec2(0.84, -0.54));
    float shaft = (0.5 + 0.5 * sin(diag * 19.0 + uTime * 0.28)) * (0.5 + 0.5 * sin(diag * 31.0 - uTime * 0.18));
    float shaftMask = smoothstep(0.0, 0.65, 1.0 - length(vUV - vec2(0.12, 0.16))) * smoothstep(0.05, 0.95, 1.0 - vUV.y * 0.85);
    vec3 rayCol = vec3(1.0, 0.94, 0.88) * shaft * shaftMask * uRayStrength * 0.42 * uLighting;
    col = 1.0 - (1.0 - col) * (1.0 - rayCol);

    col *= uWarmTint;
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
  uniform vec2 uCamExtraPx;
  void main() {
    vec2 norm = (aPosPx + uCamExtraPx) / uCanvasSize - 0.5;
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
  uniform float uRim;
  uniform vec3 uRimCol;
  uniform float uOrbGlow;
  uniform float uOrbPulse;
  uniform vec2 uHairpinUV;
  uniform float uHairpinGlint;
  uniform float uHairShadow;
  uniform vec2 uShadowShift;

  void main() {
    vec4 c = texture(uTex, vUV);
    if (c.a < 0.002) discard;

    // Rim sheen along sunlit left/top side for hair/lilies
    if (uRim > 0.001) {
      float lum = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      float rimMask = smoothstep(0.55, 0.92, lum) * smoothstep(0.75, 0.08, vScreenUV.x);
      vec3 glow = uRimCol * rimMask * uRim;
      c.rgb = 1.0 - (1.0 - c.rgb) * (1.0 - glow);
    }

    // Elixir orb internal pink-gold luminescence (15b_fg_elixir_orb_right)
    if (uOrbGlow > 0.001) {
      vec2 od = (vUV - vec2(1585.0 / 1672.0, 238.0 / 941.0)) * vec2(1672.0 / 90.0, 941.0 / 98.0);
      float od2 = dot(od, od);
      float orbM = exp(-od2 * 1.45);
      float pinkness = clamp((c.r - c.g) * 2.2 + 0.28, 0.0, 1.0);
      float p = uOrbGlow * (0.45 + 0.55 * pinkness) * (1.0 + uOrbPulse * 1.15);
      vec3 og = vec3(1.0, 0.62, 0.80) * orbM * p * 0.55;
      c.rgb = 1.0 - (1.0 - c.rgb) * (1.0 - og);
    }

    // Hairpin subtle metallic glint on bangs
    if (uHairpinGlint > 0.001) {
      vec2 hd = (vUV - uHairpinUV) * vec2(1672.0 / 26.0, 941.0 / 30.0);
      float hgl = exp(-dot(hd, hd) * 2.2) * uHairpinGlint;
      c.rgb = 1.0 - (1.0 - c.rgb) * (1.0 - vec3(1.0, 0.96, 0.92) * hgl * 0.62);
    }

    c.a *= uAlpha;
    fragColor = c;
  }`;

  // Specialized FS_HEAD with tilted-axis optical-flow continuous slow blink + gaze + expressions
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
  uniform sampler2D uExprHappy;
  uniform sampler2D uExprWink;
  uniform sampler2D uExprSmirk;
  uniform sampler2D uBangsTex;

  uniform float uBlink;          // 0=open, 0.48=half, 1=closed
  uniform vec2 uGazeUV;          // clamped iris gaze offset in UV space
  uniform vec2 uCanvasSize;
  uniform float uTiltRad;        // -26.68 deg
  uniform vec2 uEyeLCenter;      // UV
  uniform vec2 uEyeLRadius;      // UV
  uniform vec2 uEyeLShift;       // (shift1, shift2) in UV along tilted normal
  uniform vec2 uEyeRCenter;      // UV
  uniform vec2 uEyeRRadius;      // UV
  uniform vec2 uEyeRShift;       // (shift1, shift2) in UV along tilted normal
  uniform float uWHappy;
  uniform float uWWink;
  uniform float uWSmirk;
  uniform vec2 uBangsShadowOffUV;
  uniform float uShadowStrength;

  vec2 rot2(vec2 v, float a) {
    float c = cos(a), s = sin(a);
    return vec2(v.x * c - v.y * s, v.x * s + v.y * c);
  }

  float eyeLidWeight(vec2 uv, vec2 center, vec2 radius, out float s1, out float s2, float sh1, float sh2) {
    vec2 dPx = (uv - center) * uCanvasSize;
    vec2 r = rot2(dPx, -uTiltRad);
    vec2 radPx = radius * uCanvasSize;
    float nx = r.x / radPx.x;
    float ny = r.y / radPx.y;
    float d2 = nx * nx + ny * ny;
    float w = 1.0 - smoothstep(0.45, 1.08, d2);
    // Bound vertically tightly to eyelid zone (leave eyebrows and cheek stationary)
    float band = smoothstep(-0.98, -0.52, ny) * (1.0 - smoothstep(0.46, 0.92, ny));
    s1 = sh1;
    s2 = sh2;
    return w * band;
  }

  void main() {
    float b = clamp(uBlink, 0.0, 1.0);
    // Normal direction pointing DOWN perpendicular to inter-eye tilt
    vec2 downDir = normalize(vec2(-sin(uTiltRad), cos(uTiltRad)) / uCanvasSize);

    float s1L, s2L, s1R, s2R;
    float wL = eyeLidWeight(vUV, uEyeLCenter, uEyeLRadius, s1L, s2L, uEyeLShift.x, uEyeLShift.y);
    float wR = eyeLidWeight(vUV, uEyeRCenter, uEyeRRadius, s1R, s2R, uEyeRShift.x, uEyeRShift.y);
    float lidMask = clamp(wL + wR, 0.0, 1.0);
    float sh1 = (wL * uEyeLShift.x + wR * uEyeRShift.x) / max(wL + wR, 1e-4);
    float sh2 = (wL * uEyeLShift.y + wR * uEyeRShift.y) / max(wL + wR, 1e-4);

    // Base open eye with sclera + shifted iris gaze
    float em = texture(uEyeMask, vUV).r;
    vec2 effGaze = uGazeUV * (1.0 - b * 0.58) + downDir * (0.0022 * b);
    vec4 openBase = texture(uOpen, vUV);
    vec4 scleraCol = texture(uSclera, vUV);
    vec4 irisCol = texture(uIris, clamp(vUV - effGaze, 0.001, 0.999));
    vec3 gazeRGB = mix(scleraCol.rgb, irisCol.rgb, clamp(irisCol.a * 1.05, 0.0, 1.0));
    vec4 cOpenGaze = vec4(mix(openBase.rgb, gazeRGB, em), openBase.a);

    vec4 baseHead;
    // Crisp anime cel-blink: zero 50/50 milky lash crossfade, 100% artist-drawn lash sharpness!
    if (b < 0.22) {
      baseHead = cOpenGaze;
    } else if (b < 0.72) {
      baseHead = mix(cOpenGaze, texture(uHalf, vUV), clamp(lidMask * 1.6, 0.0, 1.0));
    } else {
      baseHead = mix(cOpenGaze, texture(uClosed, vUV), clamp(lidMask * 1.6, 0.0, 1.0));
    }

    // Blend preset/triggered expressions (strictly lore-accurate: happy / playful wink / teasing smirk)
    float exprSum = uWHappy + uWWink + uWSmirk;
    if (exprSum > 0.001) {
      vec4 col = baseHead;
      if (uWHappy > 0.001) col = mix(col, texture(uExprHappy, vUV), clamp(uWHappy, 0.0, 1.0));
      if (uWWink > 0.001) {
        // Keep subtle gaze tracking inside the open eye of playful wink!
        vec4 wk = texture(uExprWink, vUV);
        col = mix(col, wk, clamp(uWWink, 0.0, 1.0));
      }
      if (uWSmirk > 0.001) {
        // Keep subtle iris glint alive during teasing smirk
        vec4 smk = texture(uExprSmirk, vUV);
        col = mix(col, smk, clamp(uWSmirk, 0.0, 1.0));
      }
      baseHead = col;
    }

    if (baseHead.a < 0.002) discard;

    // Soft dynamic cast shadow of bangs on forehead (warm sepia-violet, restrained)
    vec2 shUV = clamp(vUV - uBangsShadowOffUV, 0.001, 0.999);
    float bA = texture(uBangsTex, shUV).a * smoothstep(0.42, 0.08, vUV.y);
    float faceSafe = 1.0 - em * 0.85;
    baseHead.rgb *= mix(1.0, 0.935, bA * uShadowStrength * faceSafe);

    fragColor = baseHead;
  }`;

  const VS_PARTICLE = `#version 300 es
  in vec2 aQuad;      // -0.5..0.5
  in vec4 aInst0;     // x, y (px), size (px), rot (rad)
  in vec4 aInst1;     // cell (0..7), alpha, tint (0=petal,1=gold), depth (0=mid,1=fg)
  out vec2 vAtlasUV;
  out float vAlpha;
  out float vTint;
  out float vScreenAlpha;
  uniform vec2 uCanvasSize;
  uniform vec2 uFaceCenter;
  uniform float uOverscan;
  uniform float uZoom;
  void main() {
    float c = cos(aInst0.w), s = sin(aInst0.w);
    vec2 local = aQuad * aInst0.z;
    vec2 rot = vec2(local.x * c - local.y * s, local.x * s + local.y * c);
    vec2 pPx = aInst0.xy + rot;
    vec2 norm = pPx / uCanvasSize - 0.5;
    norm *= (uOverscan * uZoom);
    vec2 ndc = norm * 2.0;
    ndc.y = -ndc.y;
    gl_Position = vec4(ndc, 0.0, 1.0);

    float cell = floor(aInst1.x + 0.5);
    float colIdx = mod(cell, 4.0);
    float rowIdx = floor(cell / 4.0);
    vec2 cellUV = vec2(aQuad.x + 0.5, 0.5 - aQuad.y);
    vAtlasUV = vec2((colIdx + cellUV.x) / 4.0, (rowIdx + cellUV.y) / 2.0);
    vAlpha = aInst1.y;
    vTint = aInst1.z;

    // Elliptical face-avoidance so foreground bokeh never blocks Susanna's eyes
    vec2 fd = (pPx - uFaceCenter) / vec2(210.0, 175.0);
    float faceClear = smoothstep(0.55, 1.25, length(fd));
    vScreenAlpha = mix(1.0, 0.16 + 0.84 * faceClear, aInst1.w);
  }`;

  const FS_PARTICLE = `#version 300 es
  precision highp float;
  in vec2 vAtlasUV;
  in float vAlpha;
  in float vTint;
  in float vScreenAlpha;
  out vec4 fragColor;
  uniform sampler2D uAtlas;
  void main() {
    vec4 c = texture(uAtlas, vAtlasUV);
    float a = c.a * vAlpha * vScreenAlpha;
    if (a < 0.004) discard;
    vec3 col = mix(c.rgb * vec3(1.03, 0.96, 0.99), c.rgb * vec3(1.06, 0.98, 0.82), vTint);
    fragColor = vec4(col, a);
  }`;

  const FS_LIGHT = `#version 300 es
  precision highp float;
  in vec2 vUV;
  out vec4 fragColor;
  uniform float uTime;
  uniform float uLighting;
  uniform float uRayStrength;
  uniform float uOrbGlow;
  uniform float uOrbPulse;
  uniform float uVignette;
  uniform vec2 uFaceUV;
  uniform vec2 uOrbUV;
  uniform vec2 uMouse;
  void main() {
    // Protect face from harsh white clipping
    vec2 fd = (vUV - uFaceUV) * vec2(1.15, 0.95);
    float faceProtect = smoothstep(0.08, 0.34, length(fd));

    // Soft upper-left volumetric sunlight rays
    vec2 winP = vec2(0.06, 0.08);
    vec2 d = vUV - winP;
    float angle = atan(d.y, d.x);
    float dist = length(d);
    float ray = pow(0.5 + 0.5 * sin(angle * 7.0 + uTime * 0.16 + uMouse.x * 0.15), 2.5);
    ray *= (0.65 + 0.35 * sin(angle * 13.0 - uTime * 0.11));
    float falloff = exp(-dist * 1.38) * smoothstep(0.0, 0.25, dist);
    vec3 sunCol = vec3(1.0, 0.93, 0.86) * ray * falloff * uRayStrength * 0.55 * (0.35 + 0.65 * faceProtect) * uLighting;

    // Elixir orb soft ambient halo spilling into room
    vec2 od = (vUV - uOrbUV) * vec2(1.65, 1.0);
    float orbHalo = exp(-dot(od, od) * 14.0) * (uOrbGlow * 0.26 + uOrbPulse * 0.34) * uLighting;
    vec3 orbCol = vec3(1.0, 0.58, 0.80) * orbHalo;

    // Gentle warm-violet vignette (keeps edges cinematic, center airy)
    vec2 vd = (vUV - 0.5) * vec2(1.1, 1.05);
    float vig = smoothstep(0.45, 1.05, length(vd)) * uVignette;

    // Premultiply additive-like screen tint via SRC_ALPHA (plus ethereal pastel-lavender mist lift matching original CG)
    vec3 mistLift = vec3(0.92, 0.88, 0.99) * (0.068 * uLighting);
    vec3 glow = clamp(sunCol + orbCol + mistLift, 0.0, 0.72);
    float gLum = max(glow.r, max(glow.g, glow.b));
    if (gLum > 0.002) {
      fragColor = vec4(glow / max(gLum, 0.001), clamp(gLum, 0.0, 0.65));
    } else {
      fragColor = vec4(0.14, 0.11, 0.16, vig * 0.35);
    }
  }`;

  const progBg = createProgram(VS_FULL, FS_BG);
  const progMesh = createProgram(VS_MESH, FS_SPRITE);
  const progHead = createProgram(VS_MESH, FS_HEAD);
  const progPart = createProgram(VS_PARTICLE, FS_PARTICLE);
  const progLight = createProgram(VS_FULL, FS_LIGHT);

  // Fullscreen quad VAO
  const fullVao = gl.createVertexArray();
  gl.bindVertexArray(fullVao);
  const fullBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, fullBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  // Mesh builder (pre-allocated Float32Arrays, zero per-frame allocations)
  function createMesh(bbox, nx, ny) {
    const [x0, y0, x1, y1] = bbox;
    const count = (nx + 1) * (ny + 1);
    const basePos = new Float32Array(count * 2);
    const defPos = new Float32Array(count * 2);
    const uvs = new Float32Array(count * 2);
    let k = 0;
    for (let j = 0; j <= ny; j++) {
      const ty = j / ny;
      const py = y0 + (y1 - y0) * ty;
      for (let i = 0; i <= nx; i++) {
        const tx = i / nx;
        const px = x0 + (x1 - x0) * tx;
        basePos[k] = px;
        basePos[k + 1] = py;
        defPos[k] = px;
        defPos[k + 1] = py;
        uvs[k] = px / W;
        uvs[k + 1] = py / H;
        k += 2;
      }
    }
    const indices = new Uint16Array(nx * ny * 6);
    let q = 0;
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const a = j * (nx + 1) + i;
        const b = a + 1;
        const c = a + (nx + 1);
        const d = c + 1;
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
    return { vao, posBuf, basePos, defPos, count, idxCount: indices.length, bbox };
  }

  function uploadMesh(m) {
    gl.bindBuffer(gl.ARRAY_BUFFER, m.posBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, m.defPos);
  }

  const meshes = {};
  for (const [k, spec] of Object.entries(RIG.meshes)) {
    meshes[k] = createMesh(spec.bbox, spec.nx, spec.ny);
  }

  // Instanced particles (mid + fg)
  const MAX_MID = 56;
  const MAX_FG = 34;
  function makeParticleSystem(maxCount) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const qBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, qBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    const instData = new Float32Array(maxCount * 8);
    const iBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, iBuf);
    gl.bufferData(gl.ARRAY_BUFFER, instData, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 16);
    gl.vertexAttribDivisor(2, 1);

    const pool = [];
    for (let i = 0; i < maxCount; i++) {
      const isSpark = i % 2 === 1;
      pool.push({
        x: Math.random() * W,
        y: Math.random() * H,
        vx: (isSpark ? 8 : 26) + Math.random() * 18,
        vy: (isSpark ? -6 : 16) + Math.random() * 14,
        size: isSpark ? (16 + Math.random() * 24) : (26 + Math.random() * 32),
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.9,
        cell: isSpark ? (4 + (i % 4)) : (i % 4),
        phase: Math.random() * Math.PI * 2,
        alphaBase: isSpark ? (0.38 + Math.random() * 0.36) : (0.52 + Math.random() * 0.32),
        isSpark: isSpark ? 1 : 0
      });
    }
    return { vao, iBuf, instData, pool, maxCount };
  }
  const midParts = makeParticleSystem(MAX_MID);
  const fgParts = makeParticleSystem(MAX_FG);
  for (let i = 0; i < fgParts.pool.length; i++) {
    const p = fgParts.pool[i];
    p.size *= p.isSpark ? 1.55 : 1.75;
    p.alphaBase *= p.isSpark ? 0.85 : 0.72;
  }

  // Deterministic PRNG for capture consistency
  let rngState = 13379;
  function detRand() {
    rngState = (rngState * 1664525 + 1013904223) >>> 0;
    return rngState / 4294967296;
  }

  // ==================== State & Properties ====================
  const props = {
    preset: 0,
    parallax: 1.0,
    wind: 1.0,
    lighting: 1.0,
    fxDensity: 1.0,
    autoPerform: true,
    fpsLimit: 60
  };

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

  let simTime = 0;
  let mouseTargetX = 0, mouseTargetY = 0;
  let mouseX = 0, mouseY = 0;
  let prevMouseX = 0;
  let gustVel = 0;
  let gustImpulse = 0;
  let windowPulse = 0;
  let orbPulse = 0;

  // Second-order springs
  function makeSpring(k, d) { return { x: 0, v: 0, k, d }; }
  function stepSpring(s, target, dt) {
    const a = (target - s.x) * s.k - s.v * s.d;
    s.v += a * dt;
    s.x += s.v * dt;
    return s.x;
  }
  const spHair = makeSpring(18.0, 3.4);
  const spBangs = makeSpring(34.0, 5.1);
  const spRibbon = makeSpring(21.0, 3.6);
  const spTilt = makeSpring(26.0, 4.4);

  // Blink state machine
  const blink = {
    active: false,
    phase: 0, // 0=close, 1=hold, 2=open, 3=doubleGap
    t: 0,
    val: 0,
    doublePending: false,
    isSecond: false,
    nextTimer: 2.8,
    dip: 0
  };
  function triggerBlink(doubleB = false) {
    blink.active = true;
    blink.phase = 0;
    blink.t = 0;
    blink.doublePending = doubleB;
    blink.isSecond = false;
  }

  // Expression trigger state (1=happy, 2=wink, 3=smirk)
  const expr = {
    activeType: 0,
    timer: 0,
    duration: 2.6,
    cycleIdx: 0,
    autoTimer: 11.0,
    wHappy: 0,
    wWink: 0,
    wSmirk: 0
  };
  const exprCycle = [3, 2, 1]; // teasing smirk -> playful wink -> happy laugh (NO shy blush!)
  function triggerExpression(type, dur = 2.6) {
    expr.activeType = type;
    expr.timer = dur;
    expr.duration = dur;
  }
  function triggerOrbGlow() {
    orbPulse = 1.0;
    triggerExpression(3, 2.8); // knowing big-sister smirk toward elixir orb
  }
  function triggerWindowGust() {
    windowPulse = 1.0;
    gustImpulse = 1.35;
    triggerBlink(false);
  }

  // Interactive events
  window.addEventListener("pointermove", (e) => {
    mouseTargetX = clamp((e.clientX / window.innerWidth) * 2 - 1, -1, 1);
    mouseTargetY = clamp((e.clientY / window.innerHeight) * 2 - 1, -1, 1);
  });
  window.addEventListener("pointerleave", () => {
    mouseTargetX = 0;
    mouseTargetY = 0;
  });
  window.addEventListener("pointerdown", (e) => {
    const ux = e.clientX / window.innerWidth;
    const uy = e.clientY / window.innerHeight;
    if (ux > 0.80 && uy < 0.65) {
      triggerOrbGlow();
    } else if (ux < 0.30 && uy < 0.68) {
      triggerWindowGust();
    } else if (ux > 0.28 && ux < 0.68 && uy < 0.56) {
      const next = exprCycle[expr.cycleIdx % exprCycle.length];
      expr.cycleIdx++;
      triggerExpression(next, 2.7);
    } else {
      triggerExpression(3, 2.2);
    }
  });
  window.addEventListener("keydown", (e) => {
    if (e.key === "1") props.preset = 0;
    else if (e.key === "2") props.preset = 1;
    else if (e.key === "3") props.preset = 2;
    else if (e.key === " " || e.key.toLowerCase() === "e") {
      const next = exprCycle[expr.cycleIdx % exprCycle.length];
      expr.cycleIdx++;
      triggerExpression(next, 2.7);
    } else if (e.key.toLowerCase() === "q") {
      triggerOrbGlow();
    }
  });

  // Resize handling
  function resizeCanvas() {
    const dpr = isCapture ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(2, Math.floor(window.innerWidth * dpr));
    const h = Math.max(2, Math.floor(window.innerHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
  }
  window.addEventListener("resize", resizeCanvas);
  resizeCanvas();

  // ==================== Mesh Deformation Helpers ====================
  // Edge-cut guard so border-terminating layers never pull inside overscan margin
  function guardBorder(bx, by, dx, dy) {
    const mx = 0.08 * W, my = 0.07 * H;
    let gx = dx, gy = dy;
    if (bx < mx && gx > 0) gx *= smoothstep(0, mx, bx);
    if (bx > W - mx && gx < 0) gx *= smoothstep(0, mx, W - bx);
    if (by < my && gy > 0) gy *= smoothstep(0, my, by);
    if (by > H - my && gy < 0) gy *= smoothstep(0, my, H - by);
    return [gx, gy];
  }

  let curHeadPxX = 0, curHeadPxY = 0, curHeadRoll = 0, curBreath = 0, curBreathLag = 0;

  function evalTorsoDisp(bx, by) {
    const p = RIG.parallax.torso;
    const pX = mouseX * p[0] * props.parallax;
    const pY = mouseY * p[1] * props.parallax;
    const upperW = smoothstep(H, 320, by);
    const bY = -curBreath * 3.8 * upperW;
    const bX = Math.sin(simTime * 0.65) * 1.1 * upperW;
    // Neck vertices smoothly follow head transform to prevent ANY neck seam
    const neckFollow = smoothstep(RIG.pivots.neckBaseY, RIG.pivots.chinY, by) *
      (1.0 - smoothstep(140, 290, Math.abs(bx - RIG.pivots.headNeck[0])));
    let hx = 0, hy = 0;
    if (neckFollow > 0.001) {
      const rx = bx - RIG.pivots.headNeck[0];
      const ry = by - RIG.pivots.headNeck[1];
      const cr = Math.cos(curHeadRoll), sr = Math.sin(curHeadRoll);
      hx = (rx * cr - ry * sr - rx) + curHeadPxX;
      hy = (rx * sr + ry * cr - ry) + curHeadPxY;
    }
    const dx = lerp(pX + bX, hx, neckFollow * 0.92);
    const dy = lerp(pY + bY, hy, neckFollow * 0.92);
    return guardBorder(bx, by, dx, dy);
  }

  function deformAll(t, gustEnv, windScale) {
    const prx = props.parallax;
    const [hnx, hny] = RIG.pivots.headNeck;
    const [fcx, fcy] = RIG.pivots.faceCenter;

    // 1. Head transform (pseudo-3D turn + gentle idle micro-sway + expression tilt)
    const idleSwayX = Math.sin(t * 0.48) * 2.2;
    const idleSwayY = Math.cos(t * 0.37) * 1.5;
    const exprTilt = expr.wSmirk * 0.036 + expr.wWink * 0.044 + expr.wHappy * -0.022;
    const targetRoll = mouseX * RIG.parallax.headRollRad * prx + Math.sin(t * 0.42) * 0.009 + exprTilt;
    curHeadRoll = spTilt.x;
    spTilt.k = 24.0;
    spTilt.d = 4.5;
    curHeadPxX = mouseX * RIG.parallax.head[0] * prx + idleSwayX;
    curHeadPxY = mouseY * RIG.parallax.head[1] * prx + idleSwayY - curBreathLag * 4.2 + blink.dip * 3.0;

    // Head mesh
    {
      const m = meshes.head;
      const bp = m.basePos, dp = m.defPos;
      const cr = Math.cos(curHeadRoll), sr = Math.sin(curHeadRoll);
      for (let i = 0; i < m.count * 2; i += 2) {
        const bx = bp[i], by = bp[i + 1];
        const rx = bx - hnx, ry = by - hny;
        const rotX = rx * cr - ry * sr - rx;
        const rotY = rx * sr + ry * cr - ry;
        const cx = (bx - fcx) / 185.0, cy = (by - fcy) / 185.0;
        const cw = Math.exp(-(cx * cx + cy * cy) * 1.15);
        dp[i] = bx + curHeadPxX + rotX + mouseX * RIG.parallax.headTurnX * prx * cw;
        dp[i + 1] = by + curHeadPxY + rotY + mouseY * RIG.parallax.headTurnY * prx * cw;
      }
      uploadMesh(m);
    }

    // 2. Torso mesh (watertight neck-follow + gentle breathing)
    {
      const m = meshes.torso;
      const bp = m.basePos, dp = m.defPos;
      for (let i = 0; i < m.count * 2; i += 2) {
        const bx = bp[i], by = bp[i + 1];
        const [dx, dy] = evalTorsoDisp(bx, by);
        dp[i] = bx + dx;
        dp[i + 1] = by + dy;
      }
      uploadMesh(m);
    }

    // 3. Collar ribbon (knot locked to torso + hanging spring wave)
    {
      const m = meshes.ribbon;
      const bp = m.basePos, dp = m.defPos;
      const [kx, ky] = RIG.pivots.ribbonKnot;
      const [kdx, kdy] = evalTorsoDisp(kx, ky);
      for (let i = 0; i < m.count * 2; i += 2) {
        const bx = bp[i], by = bp[i + 1];
        const dist = clamp((by - ky) / 205.0, 0, 1);
        const w = dist * dist;
        const wave = Math.sin(t * 2.15 - dist * 3.1) * 5.2 * gustEnv * windScale;
        dp[i] = bx + kdx + (wave + spRibbon.x * 16.0) * w;
        dp[i + 1] = by + kdy + Math.cos(t * 1.6 - dist * 2.0) * 1.6 * w;
      }
      uploadMesh(m);
    }

    // 4. Foreground hand (subtle breathing poise lift + slight raise on teasing smirk/wink)
    {
      const m = meshes.handFg;
      const bp = m.basePos, dp = m.defPos;
      const lift = -curBreath * 4.5 - (expr.wSmirk * 6.5 + expr.wWink * 8.0 + expr.wHappy * 5.5);
      const px = mouseX * RIG.parallax.handFg[0] * prx;
      const py = mouseY * RIG.parallax.handFg[1] * prx;
      for (let i = 0; i < m.count * 2; i += 2) {
        const bx = bp[i], by = bp[i + 1];
        const topW = smoothstep(H, 725, by);
        const [dx, dy] = guardBorder(bx, by, px + Math.sin(t * 0.85) * 1.8 * topW, py + lift * topW);
        dp[i] = bx + dx;
        dp[i + 1] = by + dy;
      }
      uploadMesh(m);
    }

    // 5. Hair back (broad silk waves blowing gently left->right from greenhouse window)
    {
      const m = meshes.hairBack;
      const bp = m.basePos, dp = m.defPos;
      const px = mouseX * RIG.parallax.hairBack[0] * prx;
      const py = mouseY * RIG.parallax.hairBack[1] * prx;
      for (let i = 0; i < m.count * 2; i += 2) {
        const bx = bp[i], by = bp[i + 1];
        const rootDist = clamp(Math.hypot(bx - 790, by - 130) / 720.0, 0, 1);
        const w = Math.pow(rootDist, 1.3);
        const wave = (Math.sin(t * 1.75 - bx * 0.0085 - by * 0.003) * 10.0 +
          Math.sin(t * 3.1 - bx * 0.015) * 3.6) * gustEnv * windScale;
        const [dx, dy] = guardBorder(bx, by,
          px + (wave + spHair.x * 11.0) * w + idleSwayX * 0.4,
          py + Math.cos(t * 1.4 - by * 0.007) * 3.4 * w * gustEnv * windScale - curBreath * 2.2
        );
        dp[i] = bx + dx;
        dp[i + 1] = by + dy;
      }
      uploadMesh(m);
    }

    // 6. Side hair left
    {
      const m = meshes.hairSideLeft;
      const bp = m.basePos, dp = m.defPos;
      const px = mouseX * RIG.parallax.hairSide[0] * prx;
      const py = mouseY * RIG.parallax.hairSide[1] * prx;
      const cr = Math.cos(curHeadRoll), sr = Math.sin(curHeadRoll);
      for (let i = 0; i < m.count * 2; i += 2) {
        const bx = bp[i], by = bp[i + 1];
        const rootFollow = smoothstep(500, 90, by);
        const rx = bx - hnx, ry = by - hny;
        const hdx = (rx * cr - ry * sr - rx) + curHeadPxX;
        const hdy = (rx * sr + ry * cr - ry) + curHeadPxY;
        const tip = clamp((by - 90) / 680.0, 0, 1);
        const tw = tip * tip;
        const wave = (Math.sin(t * 2.05 - tip * 4.2) * 10.5 + Math.sin(t * 3.7 - tip * 6.5) * 3.5) * gustEnv * windScale;
        const dx0 = lerp(px, hdx, rootFollow) + (wave + spHair.x * 18.0) * tw;
        const dy0 = lerp(py, hdy, rootFollow) + Math.cos(t * 1.7 - tip * 3.2) * 2.8 * tw * windScale;
        const [dx, dy] = guardBorder(bx, by, dx0, dy0);
        dp[i] = bx + dx;
        dp[i + 1] = by + dy;
      }
      uploadMesh(m);
    }

    // 7. Side hair right (hero sunlit breezy cascade!)
    {
      const m = meshes.hairSideRight;
      const bp = m.basePos, dp = m.defPos;
      const px = mouseX * RIG.parallax.hairSide[0] * prx;
      const py = mouseY * RIG.parallax.hairSide[1] * prx;
      const cr = Math.cos(curHeadRoll), sr = Math.sin(curHeadRoll);
      for (let i = 0; i < m.count * 2; i += 2) {
        const bx = bp[i], by = bp[i + 1];
        const dist = clamp(Math.hypot(bx - 880, by - 120) / 560.0, 0, 1);
        const rootFollow = smoothstep(0.65, 0.05, dist);
        const rx = bx - hnx, ry = by - hny;
        const hdx = (rx * cr - ry * sr - rx) + curHeadPxX;
        const hdy = (rx * sr + ry * cr - ry) + curHeadPxY;
        const tw = Math.pow(dist, 1.18);
        const waveX = (Math.sin(t * 2.25 - dist * 4.8) * 14.0 + Math.sin(t * 4.1 - dist * 7.6) * 4.2) * gustEnv * windScale;
        const waveY = Math.sin(t * 1.85 - dist * 3.4) * 5.2 * gustEnv * windScale;
        const dx0 = lerp(px, hdx, rootFollow) + (waveX + spHair.x * 22.0 + gustImpulse * 14.0) * tw;
        const dy0 = lerp(py, hdy, rootFollow) + waveY * tw - gustImpulse * 5.0 * tw;
        const [dx, dy] = guardBorder(bx, by, dx0, dy0);
        dp[i] = bx + dx;
        dp[i + 1] = by + dy;
      }
      uploadMesh(m);
    }

    // 8. Bangs (crown pinned to head, gentle tip flutter)
    {
      const m = meshes.hairBangs;
      const bp = m.basePos, dp = m.defPos;
      const cr = Math.cos(curHeadRoll), sr = Math.sin(curHeadRoll);
      for (let i = 0; i < m.count * 2; i += 2) {
        const bx = bp[i], by = bp[i + 1];
        const rx = bx - hnx, ry = by - hny;
        const hdx = (rx * cr - ry * sr - rx) + curHeadPxX + mouseX * (RIG.parallax.hairBangs[0] - RIG.parallax.head[0]) * prx;
        const hdy = (rx * sr + ry * cr - ry) + curHeadPxY + mouseY * (RIG.parallax.hairBangs[1] - RIG.parallax.head[1]) * prx;
        const tip = clamp((by - 70) / 285.0, 0, 1);
        const flutter = (Math.sin(t * 2.8 - bx * 0.015) * 2.8 + spBangs.x * 9.0) * tip * tip * gustEnv * windScale;
        const [dx, dy] = guardBorder(bx, by, hdx + flutter, hdy);
        dp[i] = bx + dx;
        dp[i + 1] = by + dy;
      }
      uploadMesh(m);
    }

    // 9. Three-way foreground depth props (books/hourglass, elixir orb, white lilies)
    {
      const m = meshes.fgBooks;
      const bp = m.basePos, dp = m.defPos;
      const px = mouseX * RIG.parallax.fgBooks[0] * prx;
      const py = mouseY * RIG.parallax.fgBooks[1] * prx;
      for (let i = 0; i < m.count * 2; i += 2) {
        dp[i] = bp[i] + px;
        dp[i + 1] = bp[i + 1] + py;
      }
      uploadMesh(m);
    }
    {
      const m = meshes.fgOrb;
      const bp = m.basePos, dp = m.defPos;
      const px = mouseX * RIG.parallax.fgOrb[0] * prx;
      const py = mouseY * RIG.parallax.fgOrb[1] * prx;
      for (let i = 0; i < m.count * 2; i += 2) {
        dp[i] = bp[i] + px;
        dp[i + 1] = bp[i + 1] + py;
      }
      uploadMesh(m);
    }
    {
      const m = meshes.fgLilies;
      const bp = m.basePos, dp = m.defPos;
      const px = mouseX * RIG.parallax.fgLilies[0] * prx;
      const py = mouseY * RIG.parallax.fgLilies[1] * prx;
      for (let i = 0; i < m.count * 2; i += 2) {
        const bx = bp[i], by = bp[i + 1];
        const topW = smoothstep(H, 575, by);
        const sway = Math.sin(t * 1.15 - bx * 0.004) * 5.2 * topW * gustEnv * windScale;
        const [dx, dy] = guardBorder(bx, by, px + sway, py + Math.cos(t * 0.95) * 2.1 * topW);
        dp[i] = bx + dx;
        dp[i + 1] = by + dy;
      }
      uploadMesh(m);
    }

    return targetRoll;
  }

  function updateParticles(ps, dt, windScale, gustEnv, camShiftX, camShiftY, depthFlag) {
    const activeCount = Math.min(ps.maxCount, Math.round(ps.maxCount * clamp(props.fxDensity * RIG.presets[props.preset].fx, 0, 1.4)));
    const arr = ps.instData;
    const parallaxFactor = depthFlag > 0.5 ? 1.35 : -0.22;
    for (let i = 0; i < ps.maxCount; i++) {
      const p = ps.pool[i];
      if (i >= activeCount) {
        arr[i * 8 + 5] = 0.0;
        continue;
      }
      const speedMul = (p.isSpark ? (0.85 + orbPulse * 1.3) : (0.9 + gustEnv * 0.45 * windScale));
      p.x += (p.vx * speedMul + (p.isSpark ? Math.sin(simTime * 0.8 + p.phase) * 8 : gustImpulse * 55)) * dt;
      p.y += (p.vy * speedMul + (p.isSpark ? -orbPulse * 28 : Math.sin(simTime * 1.2 + p.phase) * 10)) * dt;
      p.rot += p.vrot * dt * (p.isSpark ? 0.5 : 1.0);

      if (p.x > W + 90) { p.x = -70; p.y = (isCapture ? detRand() : Math.random()) * H; }
      if (p.y > H + 90) { p.y = -70; p.x = (isCapture ? detRand() : Math.random()) * W; }
      if (p.y < -90) { p.y = H + 70; p.x = (isCapture ? detRand() : Math.random()) * W; }

      const twinkle = p.isSpark ? (0.45 + 0.55 * Math.sin(simTime * 2.4 + p.phase)) : (0.8 + 0.2 * Math.sin(simTime * 1.4 + p.phase));
      arr[i * 8 + 0] = p.x + camShiftX * parallaxFactor;
      arr[i * 8 + 1] = p.y + camShiftY * parallaxFactor;
      arr[i * 8 + 2] = p.size;
      arr[i * 8 + 3] = p.rot;
      arr[i * 8 + 4] = p.cell;
      arr[i * 8 + 5] = p.alphaBase * twinkle * (p.isSpark ? (0.85 + orbPulse * 0.45) : 1.0);
      arr[i * 8 + 6] = p.isSpark;
      arr[i * 8 + 7] = depthFlag;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, ps.iBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, arr);
  }

  let textures = null;

  function stepSimulation(dt, overrideMX, overrideMY, opts) {
    const safeDt = Math.min(Math.max(dt, 0.0001), 0.05);
    simTime += safeDt;

    if (overrideMX !== undefined && overrideMY !== undefined) {
      mouseTargetX = clamp(overrideMX, -1, 1);
      mouseTargetY = clamp(overrideMY, -1, 1);
    }
    if (opts) {
      if (opts.preset !== undefined) props.preset = clamp(opts.preset, 0, RIG.presets.length - 1);
      if (opts.blink) triggerBlink(Boolean(opts.doubleBlink));
      if (opts.glitchPulse) triggerOrbGlow(); // showcase story micro-performance at t=9.4s
    }

    const follow = 1.0 - Math.exp(-safeDt * 6.5);
    mouseX = lerp(mouseX, mouseTargetX, follow);
    mouseY = lerp(mouseY, mouseTargetY, follow);
    gustVel = clamp((mouseX - prevMouseX) / safeDt, -6, 6);
    prevMouseX = mouseX;

    gustImpulse = Math.max(0, gustImpulse - safeDt * 0.55);
    windowPulse = Math.max(0, windowPulse - safeDt * 0.45);
    orbPulse = Math.max(0, orbPulse - safeDt * 0.48);

    const preset = RIG.presets[props.preset];
    const windScale = props.wind * preset.wind;
    const gustEnv = 0.68 + 0.32 * Math.sin(simTime * 0.55) + 0.16 * Math.sin(simTime * 1.18 + 1.1) + gustImpulse * 0.7;

    // Breathing (gentle chest lift + lagged head follow)
    const omega = (Math.PI * 2) / RIG.motion.breathPeriod;
    const bRaw = Math.sin(simTime * omega);
    curBreath = bRaw * 0.65 + (bRaw * bRaw * bRaw) * 0.35;
    const bLag = Math.sin(simTime * omega - 0.52);
    curBreathLag = bLag * 0.65 + (bLag * bLag * bLag) * 0.35;

    // Springs driven by mouse inertia + gust
    stepSpring(spHair, -mouseX * 0.45 + gustVel * 0.12 + gustImpulse * 0.4, safeDt);
    stepSpring(spBangs, -mouseX * 0.25 + gustVel * 0.06, safeDt);
    stepSpring(spRibbon, -mouseX * 0.38 + gustVel * 0.09, safeDt);

    // Blink state machine
    if (!isCapture && !blink.active) {
      blink.nextTimer -= safeDt;
      if (blink.nextTimer <= 0) {
        triggerBlink(Math.random() < 0.22);
        blink.nextTimer = lerp(RIG.motion.blinkIntervalMin, RIG.motion.blinkIntervalMax, Math.random());
      }
    }
    if (blink.active) {
      blink.t += safeDt;
      const spd = blink.isSecond ? 0.78 : 1.0;
      const dClose = RIG.motion.blinkCloseDur * spd;
      const dHold = RIG.motion.blinkHoldDur * spd;
      const dOpen = RIG.motion.blinkOpenDur * spd;
      if (blink.phase === 0) {
        const u = clamp(blink.t / dClose, 0, 1);
        blink.val = u * u * (3 - 2 * u);
        if (u >= 1) { blink.phase = 1; blink.t = 0; }
      } else if (blink.phase === 1) {
        blink.val = 1;
        if (blink.t >= dHold) { blink.phase = 2; blink.t = 0; }
      } else if (blink.phase === 2) {
        const u = clamp(blink.t / dOpen, 0, 1);
        const eased = 1.0 - Math.pow(1.0 - u, 2.2);
        blink.val = 1.0 - eased;
        if (u >= 1) {
          blink.val = 0;
          if (blink.doublePending && !blink.isSecond) {
            blink.phase = 3;
            blink.t = 0;
          } else {
            blink.active = false;
            blink.doublePending = false;
          }
        }
      } else {
        blink.val = 0;
        if (blink.t >= RIG.motion.doubleBlinkGap) {
          blink.phase = 0;
          blink.t = 0;
          blink.isSecond = true;
          blink.doublePending = false;
        }
      }
    }
    blink.dip = lerp(blink.dip, blink.val * 0.65, 1.0 - Math.exp(-safeDt * 12.0));

    // Expression smooth envelope (strictly lore-accurate: smirk / wink / happy)
    if (!isCapture && props.autoPerform && expr.timer <= 0) {
      expr.autoTimer -= safeDt;
      if (expr.autoTimer <= 0) {
        const autoType = preset.preferredExpr > 0 ? preset.preferredExpr : exprCycle[expr.cycleIdx % exprCycle.length];
        expr.cycleIdx++;
        triggerExpression(autoType, 2.8);
        expr.autoTimer = preset.exprInterval;
      }
    }
    if (expr.timer > 0) expr.timer = Math.max(0, expr.timer - safeDt);
    const eSpeed = 1.0 - Math.exp(-safeDt * 8.0);
    expr.wHappy = lerp(expr.wHappy, expr.timer > 0 && expr.activeType === 1 ? 1.0 : 0.0, eSpeed);
    expr.wWink  = lerp(expr.wWink,  expr.timer > 0 && expr.activeType === 2 ? 1.0 : 0.0, eSpeed);
    expr.wSmirk = lerp(expr.wSmirk, expr.timer > 0 && expr.activeType === 3 ? 1.0 : 0.0, eSpeed);

    // Target head roll spring update
    const targetRoll = deformAll(simTime, gustEnv, windScale);
    stepSpring(spTilt, targetRoll, safeDt);

    const camShiftX = mouseX * RIG.parallax.bgCamX * props.parallax;
    const camShiftY = mouseY * RIG.parallax.bgCamY * props.parallax;
    updateParticles(midParts, safeDt, windScale, gustEnv, camShiftX, camShiftY, 0.0);
    updateParticles(fgParts, safeDt, windScale, gustEnv, camShiftX, camShiftY, 1.0);
  }

  function drawMesh(m, tex, alpha = 1.0, rim = 0.0, rimCol = [1, 0.94, 0.88], orbGlow = 0.0, hairpinGlint = 0.0, zoom = 1.0) {
    gl.useProgram(progMesh);
    gl.bindVertexArray(m.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(gl.getUniformLocation(progMesh, "uTex"), 0);
    gl.uniform2f(gl.getUniformLocation(progMesh, "uCanvasSize"), W, H);
    gl.uniform1f(gl.getUniformLocation(progMesh, "uOverscan"), RIG.overscan);
    gl.uniform1f(gl.getUniformLocation(progMesh, "uZoom"), zoom);
    gl.uniform2f(gl.getUniformLocation(progMesh, "uCamExtraPx"), 0, 0);
    gl.uniform1f(gl.getUniformLocation(progMesh, "uAlpha"), alpha);
    gl.uniform1f(gl.getUniformLocation(progMesh, "uRim"), rim);
    gl.uniform3f(gl.getUniformLocation(progMesh, "uRimCol"), rimCol[0], rimCol[1], rimCol[2]);
    gl.uniform1f(gl.getUniformLocation(progMesh, "uOrbGlow"), orbGlow);
    gl.uniform1f(gl.getUniformLocation(progMesh, "uOrbPulse"), orbPulse);
    gl.uniform2f(gl.getUniformLocation(progMesh, "uHairpinUV"), RIG.pivots.hairpin[0] / W, RIG.pivots.hairpin[1] / H);
    gl.uniform1f(gl.getUniformLocation(progMesh, "uHairpinGlint"), hairpinGlint);
    gl.uniform1f(gl.getUniformLocation(progMesh, "uHairShadow"), 0.0);
    gl.uniform2f(gl.getUniformLocation(progMesh, "uShadowShift"), 0.0, 0.0);
    gl.drawElements(gl.TRIANGLES, m.idxCount, gl.UNSIGNED_SHORT, 0);
  }

  function renderFrame() {
    const preset = RIG.presets[props.preset];
    const zoom = 1.0 + Math.sin(simTime * ((Math.PI * 2) / RIG.motion.breathPeriod)) * 0.0028;
    const camOffUVX = (mouseX * RIG.parallax.bgCamX * props.parallax) / W;
    const camOffUVY = (mouseY * RIG.parallax.bgCamY * props.parallax) / H;
    const depthUVX = (mouseX * RIG.parallax.depthDispX * props.parallax) / W;
    const depthUVY = (mouseY * RIG.parallax.depthDispY * props.parallax) / H;

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0.10, 0.08, 0.11, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    // 1. Background + Depth Parallax + Soft Window Sun Glow
    gl.useProgram(progBg);
    gl.bindVertexArray(fullVao);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, textures.bg);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, textures.depth);
    gl.uniform1i(gl.getUniformLocation(progBg, "uBg"), 0);
    gl.uniform1i(gl.getUniformLocation(progBg, "uDepth"), 1);
    gl.uniform2f(gl.getUniformLocation(progBg, "uCamOffsetUV"), camOffUVX, camOffUVY);
    gl.uniform2f(gl.getUniformLocation(progBg, "uDepthDispUV"), depthUVX, depthUVY);
    gl.uniform1f(gl.getUniformLocation(progBg, "uOverscan"), RIG.overscan);
    gl.uniform1f(gl.getUniformLocation(progBg, "uZoom"), zoom);
    gl.uniform1f(gl.getUniformLocation(progBg, "uTime"), simTime);
    gl.uniform1f(gl.getUniformLocation(progBg, "uRayStrength"), preset.rayStrength);
    gl.uniform1f(gl.getUniformLocation(progBg, "uLighting"), props.lighting * preset.lighting);
    gl.uniform3f(gl.getUniformLocation(progBg, "uWarmTint"), preset.warmTint[0], preset.warmTint[1], preset.warmTint[2]);
    gl.uniform1f(gl.getUniformLocation(progBg, "uWindowPulse"), windowPulse);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // 2. Midground drifting petals & gold motes
    gl.useProgram(progPart);
    gl.bindVertexArray(midParts.vao);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, textures.fxAtlas);
    gl.uniform1i(gl.getUniformLocation(progPart, "uAtlas"), 0);
    gl.uniform2f(gl.getUniformLocation(progPart, "uCanvasSize"), W, H);
    gl.uniform2f(gl.getUniformLocation(progPart, "uFaceCenter"), RIG.pivots.faceCenter[0], RIG.pivots.faceCenter[1]);
    gl.uniform1f(gl.getUniformLocation(progPart, "uOverscan"), RIG.overscan);
    gl.uniform1f(gl.getUniformLocation(progPart, "uZoom"), zoom);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, midParts.maxCount);

    // 3. Character core stack
    drawMesh(meshes.hairBack, textures.hairBack, 1.0, 0.14 * props.lighting, [1.0, 0.93, 0.88], 0, 0, zoom);
    drawMesh(meshes.torso, textures.torso, 1.0, 0.08 * props.lighting, [1.0, 0.94, 0.90], 0, 0, zoom);
    drawMesh(meshes.ribbon, textures.ribbon, 1.0, 0.0, [1, 1, 1], 0, 0, zoom);
    drawMesh(meshes.handFg, textures.handFg, 1.0, 0.06 * props.lighting, [1.0, 0.94, 0.89], 0, 0, zoom);

    // 4. Head + Tilted Optical-Flow Eyes + Lore Expressions
    const idleFactor = 1.0 - smoothstep(0.05, 0.25, Math.hypot(mouseX, mouseY));
    const idleGazeX = Math.sin(simTime * 0.62) * 0.35 * idleFactor;
    const idleGazeY = Math.cos(simTime * 0.44 + 0.7) * 0.28 * idleFactor;
    const gxPx = clamp((mouseX + idleGazeX) * RIG.eyes.gazeMaxPx[0], -RIG.eyes.gazeMaxPx[0], RIG.eyes.gazeMaxPx[0]);
    const gyPx = clamp((mouseY + idleGazeY) * RIG.eyes.gazeMaxPx[1], -RIG.eyes.gazeMaxPx[1], RIG.eyes.gazeMaxPx[1]);

    gl.useProgram(progHead);
    gl.bindVertexArray(meshes.head.vao);
    const bindTex = (unit, name, tex) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(gl.getUniformLocation(progHead, name), unit);
    };
    bindTex(0, "uOpen", textures.headOpen);
    bindTex(1, "uSclera", textures.headSclera);
    bindTex(2, "uIris", textures.eyesIris);
    bindTex(3, "uHalf", textures.headBlinkHalf);
    bindTex(4, "uClosed", textures.headBlinkClosed);
    bindTex(5, "uEyeMask", textures.eyeMask);
    bindTex(6, "uExprHappy", textures.headSmileHappy);
    bindTex(7, "uExprWink", textures.headWink);
    bindTex(8, "uExprSmirk", textures.headSmirk);
    bindTex(9, "uBangsTex", textures.hairBangs);

    gl.uniform2f(gl.getUniformLocation(progHead, "uCanvasSize"), W, H);
    gl.uniform1f(gl.getUniformLocation(progHead, "uOverscan"), RIG.overscan);
    gl.uniform1f(gl.getUniformLocation(progHead, "uZoom"), zoom);
    gl.uniform2f(gl.getUniformLocation(progHead, "uCamExtraPx"), 0, 0);
    gl.uniform1f(gl.getUniformLocation(progHead, "uBlink"), blink.val);
    gl.uniform2f(gl.getUniformLocation(progHead, "uGazeUV"), gxPx / W, gyPx / H);
    gl.uniform1f(gl.getUniformLocation(progHead, "uTiltRad"), RIG.eyes.tiltRad);
    gl.uniform2f(gl.getUniformLocation(progHead, "uEyeLCenter"), RIG.eyes.left.center[0] / W, RIG.eyes.left.center[1] / H);
    gl.uniform2f(gl.getUniformLocation(progHead, "uEyeLRadius"), RIG.eyes.left.radius[0] / W, RIG.eyes.left.radius[1] / H);
    gl.uniform2f(gl.getUniformLocation(progHead, "uEyeLShift"), RIG.eyes.left.shift1Px / H, RIG.eyes.left.shift2Px / H);
    gl.uniform2f(gl.getUniformLocation(progHead, "uEyeRCenter"), RIG.eyes.right.center[0] / W, RIG.eyes.right.center[1] / H);
    gl.uniform2f(gl.getUniformLocation(progHead, "uEyeRRadius"), RIG.eyes.right.radius[0] / W, RIG.eyes.right.radius[1] / H);
    gl.uniform2f(gl.getUniformLocation(progHead, "uEyeRShift"), RIG.eyes.right.shift1Px / H, RIG.eyes.right.shift2Px / H);
    gl.uniform1f(gl.getUniformLocation(progHead, "uWHappy"), expr.wHappy);
    gl.uniform1f(gl.getUniformLocation(progHead, "uWWink"), expr.wWink);
    gl.uniform1f(gl.getUniformLocation(progHead, "uWSmirk"), expr.wSmirk);
    gl.uniform2f(gl.getUniformLocation(progHead, "uBangsShadowOffUV"), (6.0 + spBangs.x * 4.0) / W, 9.0 / H);
    gl.uniform1f(gl.getUniformLocation(progHead, "uShadowStrength"), 0.72);
    gl.drawElements(gl.TRIANGLES, meshes.head.idxCount, gl.UNSIGNED_SHORT, 0);

    // 5. Front hair layers (with subtle metallic hairpin glint)
    const glint = 0.25 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin(simTime * 1.1 + mouseX * 1.4), 5.0);
    drawMesh(meshes.hairSideLeft, textures.hairSideLeft, 1.0, 0.16 * props.lighting, [1.0, 0.94, 0.88], 0, 0, zoom);
    drawMesh(meshes.hairSideRight, textures.hairSideRight, 1.0, 0.20 * props.lighting, [1.0, 0.95, 0.90], 0, 0, zoom);
    drawMesh(meshes.hairBangs, textures.hairBangs, 1.0, 0.11 * props.lighting, [1.0, 0.94, 0.88], 0, glint * props.lighting, zoom);

    // 6. Three-way cinematic foreground frame (books/hourglass, pink elixir orb, white lilies)
    drawMesh(meshes.fgBooks, textures.fgBooks, 1.0, 0.08 * props.lighting, [1.0, 0.94, 0.84], 0, 0, zoom);
    drawMesh(meshes.fgOrb, textures.fgOrb, 1.0, 0.08 * props.lighting, [1.0, 0.85, 0.92], preset.orbGlow * props.lighting, 0, zoom);
    drawMesh(meshes.fgLilies, textures.fgLilies, 1.0, 0.12 * props.lighting, [1.0, 0.96, 0.92], 0, 0, zoom);

    // 7. Foreground shallow-DoF bokeh petals & alchemy sparks (face-avoided)
    gl.useProgram(progPart);
    gl.bindVertexArray(fgParts.vao);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, textures.fxBokehAtlas);
    gl.uniform1i(gl.getUniformLocation(progPart, "uAtlas"), 0);
    gl.uniform2f(gl.getUniformLocation(progPart, "uCanvasSize"), W, H);
    gl.uniform2f(gl.getUniformLocation(progPart, "uFaceCenter"), RIG.pivots.faceCenter[0], RIG.pivots.faceCenter[1]);
    gl.uniform1f(gl.getUniformLocation(progPart, "uOverscan"), RIG.overscan);
    gl.uniform1f(gl.getUniformLocation(progPart, "uZoom"), zoom);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, fgParts.maxCount);

    // 8. Final atmospheric volumetric light rays + orb halo (screen-softened)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.useProgram(progLight);
    gl.bindVertexArray(fullVao);
    gl.uniform1f(gl.getUniformLocation(progLight, "uTime"), simTime);
    gl.uniform1f(gl.getUniformLocation(progLight, "uLighting"), props.lighting * preset.lighting);
    gl.uniform1f(gl.getUniformLocation(progLight, "uRayStrength"), preset.rayStrength);
    gl.uniform1f(gl.getUniformLocation(progLight, "uOrbGlow"), preset.orbGlow);
    gl.uniform1f(gl.getUniformLocation(progLight, "uOrbPulse"), orbPulse);
    gl.uniform1f(gl.getUniformLocation(progLight, "uVignette"), preset.vignette);
    gl.uniform2f(gl.getUniformLocation(progLight, "uFaceUV"), RIG.pivots.faceCenter[0] / W, RIG.pivots.faceCenter[1] / H);
    gl.uniform2f(gl.getUniformLocation(progLight, "uOrbUV"), RIG.pivots.elixirOrb[0] / W, RIG.pivots.elixirOrb[1] / H);
    gl.uniform2f(gl.getUniformLocation(progLight, "uMouse"), mouseX, mouseY);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  // ==================== Capture Hooks & Main Loop ====================
  let readBuf = null;
  let lastTime = 0;
  let hidden = false;
  document.addEventListener("visibilitychange", () => {
    hidden = document.hidden;
    if (!hidden) lastTime = performance.now();
  });

  async function init() {
    const entries = Object.entries(RIG.assets);
    const loaded = await Promise.all(entries.map(([, p]) => loadImage(p)));
    textures = {};
    for (let i = 0; i < entries.length; i++) {
      textures[entries[i][0]] = makeTexture(loaded[i]);
    }
    stepSimulation(0.016, 0, 0, {});
    renderFrame();

    if (isCapture) {
      window.__captureStep = (dt, mx, my, opts) => {
        stepSimulation(dt, mx, my, opts || {});
        renderFrame();
        return true;
      };
      window.__captureStepAndPost = async (dt, mx, my, opts, postUrl) => {
        stepSimulation(dt, mx, my, opts || {});
        renderFrame();
        const byteLen = canvas.width * canvas.height * 4;
        if (!readBuf || readBuf.length !== byteLen) readBuf = new Uint8Array(byteLen);
        gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, readBuf);
        const res = await fetch(postUrl, { method: "POST", body: readBuf });
        if (!res.ok) throw new Error("Frame post failed: " + res.status);
        return true;
      };
    } else {
      lastTime = performance.now();
      const loop = (now) => {
        requestAnimationFrame(loop);
        if (hidden) return;
        const rawDt = (now - lastTime) * 0.001;
        if (props.fpsLimit > 0 && rawDt < 1.0 / (props.fpsLimit + 2)) return;
        lastTime = now;
        stepSimulation(Math.min(rawDt, 0.05));
        renderFrame();
      };
      requestAnimationFrame(loop);
    }
    return true;
  }

  window.__captureReady = init().catch((err) => {
    console.error("Init error:", err);
    return false;
  });
})();
