(function (global) {
  "use strict";

  var RIG = global.WALLPAPER_RIG;
  var REF_W = RIG.width;
  var REF_H = RIG.height;
  var ALIGN = RIG.align;

  var settings = {
    transitionMode: 0, // 0: Auto+Click, 1: Cursor Lens, 2: Lock Demon, 3: Lock Dream
    cycleInterval: 14.0,
    morphSpeed: 1.0,
    blinkOnSwitch: true,
    parallax: 1.0,
    wind: 1.0,
    lighting: 1.0,
    particles: 1.0,
    fpsLimit: 60
  };

  var isCaptureMode = /[?&]capture=1(?:&|$)/.test(window.location.search);

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function smoothstep(e0, e1, x) {
    var t = clamp((x - e0) / (e1 - e0), 0.0, 1.0);
    return t * t * (3.0 - 2.0 * t);
  }
  function mix(a, b, t) { return a + (b - a) * t; }
  function expAlpha(dt, tau) { return tau <= 0.0001 ? 1.0 : 1.0 - Math.exp(-dt / tau); }

  function createSpring(k, d) { return { x: 0, y: 0, vx: 0, vy: 0, k: k, d: d }; }
  function stepSpring(s, tx, ty, dt) {
    var subDt = Math.min(dt, 0.033);
    var ax = (tx - s.x) * s.k - s.vx * s.d;
    var ay = (ty - s.y) * s.k - s.vy * s.d;
    s.vx += ax * subDt; s.vy += ay * subDt;
    s.x += s.vx * subDt; s.y += s.vy * subDt;
  }

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function compileShader(gl, type, src) {
    var sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      throw new Error("Shader compile error: " + gl.getShaderInfoLog(sh) + "\n" + src.slice(0, 400));
    }
    return sh;
  }

  function createProgram(gl, vsSrc, fsSrc) {
    var prog = gl.createProgram();
    var vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
    var fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error("Program link error: " + gl.getProgramInfoLog(prog));
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return prog;
  }

  function loadTexture(gl, url) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      if (window.location.protocol !== "file:") img.crossOrigin = "anonymous";
      img.onload = function () {
        var tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        resolve(tex);
      };
      img.onerror = function () { reject(new Error("Failed to load texture: " + url)); };
      img.src = url;
    });
  }

  function createRenderTarget(gl, w, h) {
    var tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    var fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fbo: fbo, tex: tex, width: w, height: h };
  }

  function createArtMesh(gl, cfg) {
    var x0 = cfg.bbox[0], y0 = cfg.bbox[1], x1 = cfg.bbox[2], y1 = cfg.bbox[3];
    var cols = cfg.cols, rows = cfg.rows;
    var vCount = (cols + 1) * (rows + 1);
    var basePos = new Float32Array(vCount * 2);
    var defPos = new Float32Array(vCount * 2);
    var uvs = new Float32Array(vCount * 2);
    var idx = 0;
    for (var r = 0; r <= rows; r++) {
      var py = y0 + (y1 - y0) * (r / rows);
      var v = py / REF_H;
      for (var c = 0; c <= cols; c++) {
        var px = x0 + (x1 - x0) * (c / cols);
        var u = px / REF_W;
        basePos[idx * 2] = px; basePos[idx * 2 + 1] = py;
        defPos[idx * 2] = px; defPos[idx * 2 + 1] = py;
        uvs[idx * 2] = u; uvs[idx * 2 + 1] = v;
        idx++;
      }
    }
    var indices = new Uint16Array(cols * rows * 6);
    var ptr = 0;
    for (var r2 = 0; r2 < rows; r2++) {
      for (var c2 = 0; c2 < cols; c2++) {
        var tl = r2 * (cols + 1) + c2, tr = tl + 1, bl = tl + (cols + 1), br = bl + 1;
        indices[ptr++] = tl; indices[ptr++] = bl; indices[ptr++] = tr;
        indices[ptr++] = tr; indices[ptr++] = bl; indices[ptr++] = br;
      }
    }
    var vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    var posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, defPos, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    var uvBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
    gl.bufferData(gl.ARRAY_BUFFER, uvs, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
    var ebo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao: vao, posBuf: posBuf, basePos: basePos, defPos: defPos, vCount: vCount, indexCount: indices.length };
  }

  function uploadMeshPositions(gl, mesh) {
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.posBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, mesh.defPos);
  }

  // ---------------------------------------------------------------------------
  // Shared GLSL Noise Helpers
  // ---------------------------------------------------------------------------
  var GLSL_NOISE = `
    float hash21(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }
    float valueNoise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
                 mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
    }
    float fbm(vec2 p) {
      float v = 0.0, a = 0.5;
      mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
      for (int i = 0; i < 4; i++) {
        v += a * valueNoise(p);
        p = rot * p * 2.03 + vec2(13.7, 7.1);
        a *= 0.5;
      }
      return v;
    }
  `;

  // ---------------------------------------------------------------------------
  // Shaders
  // ---------------------------------------------------------------------------
  var VS_MESH = `#version 300 es
    precision highp float;
    layout(location = 0) in vec2 aPixelPos;
    layout(location = 1) in vec2 aUV;
    uniform vec2 uRefSize;
    uniform vec2 uViewScale;
    uniform float uFormScale;
    uniform float uFormRot;
    uniform vec2 uFormCenter;
    uniform vec2 uFormShift;
    out vec2 vUV;
    void main() {
      vec2 rel = aPixelPos - uFormCenter;
      float c = cos(uFormRot), s = sin(uFormRot);
      vec2 rot = vec2(rel.x * c - rel.y * s, rel.x * s + rel.y * c);
      vec2 q = uFormCenter + rot * uFormScale + uFormShift;
      vec2 ndc = vec2((q.x / uRefSize.x) * 2.0 - 1.0, 1.0 - (q.y / uRefSize.y) * 2.0);
      gl_Position = vec4(ndc * uViewScale, 0.0, 1.0);
      vUV = aUV;
    }
  `;

  var VS_FULLSCREEN = `#version 300 es
    precision highp float;
    layout(location = 0) in vec2 aPos;
    out vec2 vUV;
    void main() { vUV = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }
  `;

  var VS_BG = `#version 300 es
    precision highp float;
    layout(location = 0) in vec2 aPos;
    uniform vec2 uRefSize;
    uniform vec2 uViewScale;
    uniform float uFormScale;
    uniform float uFormRot;
    uniform vec2 uFormCenter;
    uniform vec2 uFormShift;
    out vec2 vUV;
    void main() {
      vec2 refNdc = aPos / uViewScale;
      vec2 q = vec2((refNdc.x * 0.5 + 0.5) * uRefSize.x, (0.5 - refNdc.y * 0.5) * uRefSize.y);
      vec2 rel = q - uFormShift - uFormCenter;
      float c = cos(-uFormRot), s = sin(-uFormRot);
      vec2 rot = vec2(rel.x * c - rel.y * s, rel.x * s + rel.y * c);
      vec2 p = uFormCenter + rot / uFormScale;
      vUV = p / uRefSize;
      gl_Position = vec4(aPos, 0.0, 1.0);
    }
  `;

  var FS_BG_DEMON = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uBgTex;
    uniform sampler2D uDepthTex;
    uniform vec2 uCamOffsetUV;
    uniform vec2 uDepthDispUV;
    uniform float uTime;
    uniform float uLightStrength;
    uniform float uCandleFlicker;
    out vec4 fragColor;
    void main() {
      vec2 baseUV = vUV + uCamOffsetUV;
      float d = texture(uDepthTex, clamp(baseUV, 0.001, 0.999)).r;
      vec2 dispUV = baseUV - uDepthDispUV * d;
      vec3 col = texture(uBgTex, clamp(dispUV, 0.001, 0.999)).rgb;

      // Cross-window pulsing cool violet-silver sanctuary aura (upper-right)
      float winDist = length((dispUV - vec2(0.80, 0.44)) * vec2(1.25, 0.95));
      float winPulse = 0.78 + 0.22 * sin(uTime * 0.62);
      float winGlow = exp(-winDist * 2.4) * 0.14 * winPulse * uLightStrength;
      col = 1.0 - (1.0 - col) * (1.0 - vec3(0.76, 0.70, 1.0) * winGlow);

      // Cathedral rising dark-violet mist in deep hall
      float farMask = 1.0 - smoothstep(0.18, 0.58, d);
      float mistWave = 0.5 + 0.5 * sin(dispUV.x * 8.5 + uTime * 0.28 + sin(dispUV.y * 5.2 - uTime * 0.21));
      float mistBand = exp(-pow((dispUV.y - 0.58) * 2.6, 2.0));
      col = 1.0 - (1.0 - col) * (1.0 - vec3(0.58, 0.46, 0.74) * (farMask * mistWave * mistBand * 0.08 * uLightStrength));

      // Warm left-side flickering candle bounce light across dark carved pillar
      vec2 candleDist = (dispUV - vec2(0.06, 0.62)) * vec2(1.4, 1.1);
      float cBounce = exp(-dot(candleDist, candleDist) * 2.8) * (0.14 + 0.06 * uCandleFlicker) * uLightStrength;
      col = 1.0 - (1.0 - col) * (1.0 - vec3(1.0, 0.56, 0.26) * cBounce);

      fragColor = vec4(col, 1.0);
    }
  `;

  var FS_BG_HUMAN = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uBgTex;
    uniform sampler2D uDepthTex;
    uniform vec2 uCamOffsetUV;
    uniform vec2 uDepthDispUV;
    uniform float uTime;
    uniform float uLightStrength;
    out vec4 fragColor;
    void main() {
      vec2 baseUV = vUV + uCamOffsetUV;
      float d = texture(uDepthTex, clamp(baseUV, 0.001, 0.999)).r;
      vec2 dispUV = baseUV - uDepthDispUV * d;
      vec3 col = texture(uBgTex, clamp(dispUV, 0.001, 0.999)).rgb;

      // Upper-left golden-hour sunset breath
      vec2 sunDist = (dispUV - vec2(0.14, 0.14)) * vec2(1.0, 1.25);
      float sunBreath = 0.80 + 0.20 * sin(uTime * 0.46);
      float sunGlow = exp(-dot(sunDist, sunDist) * 1.9) * 0.14 * sunBreath * uLightStrength;
      col = 1.0 - (1.0 - col) * (1.0 - vec3(1.0, 0.84, 0.64) * sunGlow);

      // Soft warm horizon haze across distant villa trees
      float farMask = 1.0 - smoothstep(0.22, 0.62, d);
      float hazeWave = 0.5 + 0.5 * sin(dispUV.x * 7.2 - uTime * 0.24 + cos(dispUV.y * 4.5 + uTime * 0.18));
      float hazeBand = exp(-pow((dispUV.y - 0.36) * 2.4, 2.0));
      col = 1.0 - (1.0 - col) * (1.0 - vec3(1.0, 0.88, 0.72) * (farMask * hazeWave * hazeBand * 0.08 * uLightStrength));

      fragColor = vec4(col, 1.0);
    }
  `;

  var FS_LAYER = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uTex;
    uniform float uAlpha;
    out vec4 fragColor;
    void main() {
      vec4 c = texture(uTex, vUV);
      fragColor = vec4(c.rgb, c.a * uAlpha);
    }
  `;

  // fBM crimson-ember dissolve (horns, tail, candles) or golden-petal bloom (roses/ivy)
  var FS_DISSOLVE = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uTex;
    uniform float uDissolve;   // 0 = solid, 1 = completely dissolved
    uniform float uTime;
    uniform float uStyle;      // 0 = Demon crimson ember burn, 1 = Dream golden shimmer
    uniform float uScale;
    out vec4 fragColor;
    ${GLSL_NOISE}
    void main() {
      vec4 c = texture(uTex, vUV);
      if (c.a < 0.002) discard;
      if (uDissolve <= 0.001) { fragColor = c; return; }
      if (uDissolve >= 0.999) discard;

      float n = fbm(vUV * uScale + vec2(uTime * 0.16, -uTime * 0.24));
      float field = clamp(n * 0.72 + (1.0 - vUV.y) * 0.28, 0.0, 1.0);
      float edgeWidth = 0.22;
      float t = uDissolve * (1.0 + edgeWidth * 2.0) - edgeWidth;
      float mask = smoothstep(t - edgeWidth * 0.55, t + edgeWidth * 0.55, field);
      float edgeBand = pow(clamp(4.0 * mask * (1.0 - mask), 0.0, 1.0), 1.35);
      // Vivid rose-crimson -> warm peach-amber ember glow (zero muddy yellow-green on dark tail/horns)
      vec3 emberCol = mix(vec3(0.98, 0.18, 0.38), vec3(1.0, 0.64, 0.46), edgeBand);
      vec3 dreamCol = mix(vec3(1.0, 0.80, 0.66), vec3(1.0, 0.96, 0.92), edgeBand);
      vec3 glowCol = mix(emberCol, dreamCol, uStyle);
      vec3 rgb = 1.0 - (1.0 - c.rgb) * (1.0 - glowCol * edgeBand * 0.82);
      fragColor = vec4(rgb, c.a * mask);
    }
  `;

  var FS_CANDLES = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uTex;
    uniform float uTime;
    uniform float uCandleFlicker;
    uniform float uLightStrength;
    uniform float uDissolve;
    out vec4 fragColor;
    ${GLSL_NOISE}
    void main() {
      vec4 c = texture(uTex, vUV);
      if (c.a < 0.002) discard;

      // Live amber flicker centered on the two candle flames
      vec2 f1 = (vUV - vec2(0.025, 0.46)) * vec2(12.0, 9.0);
      vec2 f2 = (vUV - vec2(0.022, 0.74)) * vec2(11.0, 8.0);
      float fGlow = (exp(-dot(f1, f1) * 1.4) + exp(-dot(f2, f2) * 1.4)) * (0.14 + 0.16 * uCandleFlicker) * uLightStrength;
      vec3 col = 1.0 - (1.0 - c.rgb) * (1.0 - vec3(1.0, 0.66, 0.28) * fGlow);

      float a = c.a;
      if (uDissolve > 0.001) {
        float n = fbm(vUV * 12.0 + vec2(0.0, -uTime * 0.35));
        float field = clamp(n * 0.75 + vUV.y * 0.25, 0.0, 1.0);
        float t = uDissolve * 1.28 - 0.14;
        float mask = smoothstep(t - 0.08, t + 0.08, field);
        float edge = pow(clamp(4.0 * mask * (1.0 - mask), 0.0, 1.0), 1.3);
        col = 1.0 - (1.0 - col) * (1.0 - vec3(1.0, 0.42, 0.44) * edge * 0.72);
        a *= mask;
      }
      fragColor = vec4(col, a);
    }
  `;

  var FS_HAIR_DEMON = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uTex;
    uniform float uTime;
    uniform float uLightStrength;
    uniform float uCandleFlicker;
    uniform float uRimBias;
    out vec4 fragColor;
    void main() {
      vec4 c = texture(uTex, vUV);
      if (c.a < 0.002) { fragColor = vec4(c.rgb, 0.0); return; }
      float luma = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      float rightLit = smoothstep(0.48, 0.85, vUV.x);
      float leftLit = 1.0 - smoothstep(0.10, 0.46, vUV.x);
      float diagWave = 0.5 + 0.5 * sin(vUV.x * 7.0 + vUV.y * 4.5 - uTime * 0.74);
      float coolSheen = pow(diagWave, 2.8) * smoothstep(0.32, 0.90, luma) * rightLit * 0.055 * uRimBias;
      float violetRim = rightLit * smoothstep(0.56, 0.96, luma) * (0.72 + 0.28 * sin(uTime * 0.55 + vUV.y * 3.0)) * 0.048 * uRimBias;
      float warmBounce = leftLit * smoothstep(0.30, 0.88, luma) * (0.042 + 0.032 * uCandleFlicker) * uRimBias;
      vec3 col = 1.0 - (1.0 - c.rgb) * (1.0 - vec3(0.86, 0.78, 1.0) * (coolSheen + violetRim) * uLightStrength);
      col = 1.0 - (1.0 - col) * (1.0 - vec3(1.0, 0.62, 0.34) * warmBounce * uLightStrength);
      fragColor = vec4(col, c.a);
    }
  `;

  var FS_HAIR_HUMAN = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uTex;
    uniform float uTime;
    uniform float uLightStrength;
    uniform float uRimBias;
    out vec4 fragColor;
    void main() {
      vec4 c = texture(uTex, vUV);
      if (c.a < 0.002) { fragColor = vec4(c.rgb, 0.0); return; }
      float luma = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      float leftSun = 1.0 - smoothstep(0.18, 0.62, vUV.x);
      float diagWave = 0.5 + 0.5 * sin(vUV.x * 6.5 - vUV.y * 4.8 + uTime * 0.68);
      float sheen = pow(diagWave, 2.6) * smoothstep(0.42, 0.94, luma) * (0.30 + 0.70 * leftSun) * 0.052;
      float goldRim = leftSun * smoothstep(0.58, 0.96, luma) * (0.74 + 0.26 * sin(uTime * 0.50 + vUV.y * 2.5)) * 0.052 * uRimBias;
      vec3 col = 1.0 - (1.0 - c.rgb) * (1.0 - vec3(1.0, 0.88, 0.68) * (sheen + goldRim) * uLightStrength);
      fragColor = vec4(col, c.a);
    }
  `;

  var FS_TORSO = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uTex;
    uniform vec2 uChinDeltaUV;
    uniform vec2 uChinBaseUV;
    uniform vec3 uShadowTint;
    uniform float uCandleBounce;
    uniform float uLightStrength;
    out vec4 fragColor;
    void main() {
      vec4 c = texture(uTex, vUV);
      if (c.a < 0.002) discard;
      vec2 chinC = uChinBaseUV + uChinDeltaUV;
      vec2 d = (vUV - chinC) * vec2(1.15, 2.3);
      float neckBand = smoothstep(uChinBaseUV.y - 0.04, uChinBaseUV.y + 0.02, vUV.y)
                     * (1.0 - smoothstep(uChinBaseUV.y + 0.06, uChinBaseUV.y + 0.13, vUV.y));
      float chinShadow = exp(-dot(d, d) * 120.0) * neckBand * 0.12;
      vec3 col = mix(c.rgb, c.rgb * uShadowTint, chinShadow);
      if (uCandleBounce > 0.001) {
        float luma = dot(col, vec3(0.299, 0.587, 0.114));
        float leftEdge = 1.0 - smoothstep(0.25, 0.52, vUV.x);
        col = 1.0 - (1.0 - col) * (1.0 - vec3(1.0, 0.56, 0.28) * leftEdge * smoothstep(0.08, 0.55, luma) * uCandleBounce * uLightStrength);
      }
      fragColor = vec4(col, c.a);
    }
  `;

  var FS_JEWELRY = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uTex;
    uniform float uTime;
    uniform float uLightStrength;
    out vec4 fragColor;
    void main() {
      vec4 c = texture(uTex, vUV);
      if (c.a < 0.002) discard;
      // Subtle prismatic diamond glint on brooch & choker teardrop
      float luma = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      float spark1 = pow(max(0.0, sin(uTime * 1.9 + 0.4)), 14.0);
      float spark2 = pow(max(0.0, sin(uTime * 2.4 + 2.7)), 16.0);
      vec2 dBrooch = (vUV - vec2(0.598, 0.858)) * vec2(18.0, 12.0);
      vec2 dChoker = (vUV - vec2(0.568, 0.715)) * vec2(24.0, 16.0);
      float star1 = (exp(-abs(dBrooch.x) * 3.5 - abs(dBrooch.y) * 0.8) + exp(-abs(dBrooch.y) * 3.5 - abs(dBrooch.x) * 0.8)) * spark1;
      float star2 = (exp(-abs(dChoker.x) * 3.5 - abs(dChoker.y) * 0.8) + exp(-abs(dChoker.y) * 3.5 - abs(dChoker.x) * 0.8)) * spark2;
      float glint = (star1 * 0.45 + star2 * 0.38) * smoothstep(0.55, 0.95, luma) * uLightStrength;
      vec3 prism = vec3(1.0, 0.94, 0.88) + 0.08 * vec3(sin(uTime * 3.0), sin(uTime * 3.0 + 2.1), sin(uTime * 3.0 + 4.2));
      vec3 col = 1.0 - (1.0 - c.rgb) * (1.0 - prism * glint);
      fragColor = vec4(col, c.a);
    }
  `;

  function buildHeadFS(eyeCfg, isDemon) {
    // Gentle scaled optical-flow shifts avoid stretched-iris ghosting while keeping crisp lash glide
    var shift1 = ((eyeCfg.shift1Px * 0.42) / REF_H).toFixed(6);
    var shift2 = ((eyeCfg.shift2Px * 0.42) / REF_H).toFixed(6);
    var crossSheen = isDemon ? `
      // Subtle living gleam on Demon's luminous white '+' cross-eye
      float crossDist = length((vUV - vec2(0.448, 0.371)) * vec2(1.0, 1.35));
      float crossGlow = exp(-crossDist * 26.0) * (0.045 + 0.035 * sin(uTime * 1.45)) * uLightStrength * (1.0 - b);
      finalRGB = 1.0 - (1.0 - finalRGB) * (1.0 - vec3(0.88, 0.86, 1.0) * crossGlow);
      // Warm candle flicker kiss on left cheek
      float cheekL = exp(-dot((vUV - vec2(0.41, 0.43)) * vec2(5.5, 4.5), (vUV - vec2(0.41, 0.43)) * vec2(5.5, 4.5)));
      finalRGB = 1.0 - (1.0 - finalRGB) * (1.0 - vec3(1.0, 0.58, 0.32) * cheekL * (0.018 + 0.018 * uCandleFlicker) * uLightStrength);
    ` : `
      // Gentle golden-hour warmth kiss along left brow/cheek
      float cheekSun = exp(-dot((vUV - vec2(0.40, 0.36)) * vec2(4.8, 3.8), (vUV - vec2(0.40, 0.36)) * vec2(4.8, 3.8)));
      finalRGB = 1.0 - (1.0 - finalRGB) * (1.0 - vec3(1.0, 0.86, 0.66) * cheekSun * 0.025 * uLightStrength);
    `;
    return `#version 300 es
      precision highp float;
      in vec2 vUV;
      uniform sampler2D uHeadOpen;
      uniform sampler2D uHeadSclera;
      uniform sampler2D uEyesIris;
      uniform sampler2D uBlinkHalf;
      uniform sampler2D uBlinkClosed;
      uniform sampler2D uEyeMask;
      uniform vec2 uGazeUV;
      uniform float uBlink;
      uniform float uTime;
      uniform float uLightStrength;
      uniform float uCandleFlicker;
      out vec4 fragColor;

      vec3 sampleOpenEye(vec2 uvSample, vec2 gazeUV) {
        vec3 baseRGB = texture(uHeadOpen, uvSample).rgb;
        float eyeMask = texture(uEyeMask, uvSample).r;
        if (eyeMask < 0.002) return baseRGB;
        vec3 sclera = texture(uHeadSclera, uvSample).rgb;
        vec4 iris = texture(uEyesIris, uvSample - gazeUV);
        float scleraLuma = dot(sclera, vec3(0.299, 0.587, 0.114));
        float lidShade = clamp(scleraLuma / ${(isDemon ? "0.68" : "0.92")}, 0.78, 1.0);
        vec3 irisShaded = iris.rgb * mix(1.0, lidShade, 0.50);
        vec3 eyeInterior = mix(sclera, irisShaded, iris.a);
        return mix(baseRGB, eyeInterior, eyeMask);
      }

      void main() {
        vec4 base = texture(uHeadOpen, vUV);
        if (base.a < 0.002) { fragColor = vec4(base.rgb, 0.0); return; }

        float roiX = smoothstep(${eyeCfg.roiX0.toFixed(5)}, ${(eyeCfg.roiX0 + 0.009).toFixed(5)}, vUV.x)
                   * (1.0 - smoothstep(${(eyeCfg.roiX1 - 0.009).toFixed(5)}, ${eyeCfg.roiX1.toFixed(5)}, vUV.x));
        float roiY = smoothstep(${eyeCfg.roiY0.toFixed(5)}, ${(eyeCfg.roiY0 + 0.012).toFixed(5)}, vUV.y)
                   * (1.0 - smoothstep(${(eyeCfg.roiY1 - 0.012).toFixed(5)}, ${eyeCfg.roiY1.toFixed(5)}, vUV.y));
        float roi = roiX * roiY;
        float b = clamp(uBlink, 0.0, 1.0);

        vec3 finalRGB = base.rgb;
        if (roi > 0.001) {
          // Strict vertical lid band keeps eyebrows and lower cheeks rock-solid
          float lidBand = smoothstep(${eyeCfg.lidY0.toFixed(5)}, ${eyeCfg.lidY1.toFixed(5)}, vUV.y)
                        * (1.0 - smoothstep(${eyeCfg.lidY2.toFixed(5)}, ${eyeCfg.lidY3.toFixed(5)}, vUV.y));
          float lidMask = lidBand * roi;
          vec2 effGazeUV = uGazeUV * (1.0 - b * 0.55) + vec2(0.0, (1.2 / 941.0) * b);

          vec3 blended;
          if (b <= 0.48) {
            float raw1 = clamp(b / 0.48, 0.0, 1.0);
            float t1 = smoothstep(0.10, 0.90, raw1);
            float w1 = sin(raw1 * 3.14159265);
            vec2 uvOpen = vUV - vec2(0.0, ${shift1} * w1 * raw1 * lidMask);
            vec2 uvHalf = vUV + vec2(0.0, ${shift1} * w1 * (1.0 - raw1) * lidMask);
            vec3 cOpen = sampleOpenEye(uvOpen, effGazeUV);
            vec3 cHalf = texture(uBlinkHalf, uvHalf).rgb;
            blended = mix(cOpen, cHalf, t1);
          } else {
            float raw2 = clamp((b - 0.48) / 0.52, 0.0, 1.0);
            float t2 = smoothstep(0.10, 0.90, raw2);
            float w2 = sin(raw2 * 3.14159265);
            vec2 uvHalf = vUV - vec2(0.0, ${shift2} * w2 * raw2 * lidMask);
            vec2 uvClosed = vUV + vec2(0.0, ${shift2} * w2 * (1.0 - raw2) * lidMask);
            vec3 cHalf = texture(uBlinkHalf, uvHalf).rgb;
            vec3 cClosed = texture(uBlinkClosed, uvClosed).rgb;
            blended = mix(cHalf, cClosed, t2);
          }
          finalRGB = mix(base.rgb, blended, roi);
        }
        ${crossSheen}
        fragColor = vec4(finalRGB, base.a);
      }
    `;
  }

  var FS_HEAD_SHADOW = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uHeadOpen;
    uniform sampler2D uHairBangs;
    uniform sampler2D uHairLeft;
    uniform sampler2D uHairRight;
    uniform vec2 uBangsOffUV;
    uniform vec2 uLeftOffUV;
    uniform vec2 uRightOffUV;
    uniform vec3 uTint;
    out vec4 fragColor;
    void main() {
      float headA = texture(uHeadOpen, vUV).a;
      if (headA < 0.01) discard;
      float faceFade = 1.0 - smoothstep(0.32, 0.44, vUV.y);
      float aB = texture(uHairBangs, vUV - uBangsOffUV).a;
      float aL = texture(uHairLeft, vUV - uLeftOffUV).a * 0.65;
      float aR = texture(uHairRight, vUV - uRightOffUV).a * 0.55;
      float cov = clamp(max(aB, max(aL, aR)), 0.0, 1.0);
      fragColor = vec4(uTint, cov * headA * faceFade * 0.058);
    }
  `;

  var VS_PARTICLE = `#version 300 es
    precision highp float;
    layout(location = 0) in vec2 aCorner;
    layout(location = 1) in vec2 aCenterPx;
    layout(location = 2) in vec4 aParams;
    layout(location = 3) in vec2 aStyle;
    uniform vec2 uRefSize;
    uniform vec2 uViewScale;
    uniform float uFormScale;
    uniform float uFormRot;
    uniform vec2 uFormCenter;
    uniform vec2 uFormShift;
    out vec2 vAtlasUV;
    out vec2 vLocalUV;
    out float vAlpha;
    out float vCell;
    void main() {
      float cs = cos(aParams.z), sn = sin(aParams.z);
      vec2 sc = aCorner * aParams.xy;
      vec2 px = aCenterPx + vec2(sc.x * cs - sc.y * sn, sc.x * sn + sc.y * cs);
      vec2 rel = px - uFormCenter;
      float rc = cos(uFormRot), rs = sin(uFormRot);
      vec2 q = uFormCenter + vec2(rel.x * rc - rel.y * rs, rel.x * rs + rel.y * rc) * uFormScale + uFormShift;
      vec2 ndc = vec2((q.x / uRefSize.x) * 2.0 - 1.0, 1.0 - (q.y / uRefSize.y) * 2.0);
      gl_Position = vec4(ndc * uViewScale, 0.0, 1.0);
      vec2 localUV = vec2(aCorner.x + 0.5, 0.5 - aCorner.y);
      vLocalUV = localUV;
      float cell = floor(aParams.w + 0.5);
      vCell = cell;
      vAtlasUV = vec2((mod(cell, 4.0) + localUV.x) * 0.25, (floor(cell / 4.0) + localUV.y) * 0.5);
      vAlpha = aStyle.x;
    }
  `;

  var FS_PARTICLE_ATLAS = `#version 300 es
    precision highp float;
    in vec2 vAtlasUV;
    in float vAlpha;
    uniform sampler2D uAtlas;
    uniform float uGain;
    out vec4 fragColor;
    void main() {
      vec4 c = texture(uAtlas, vAtlasUV);
      fragColor = vec4(c.rgb * uGain, clamp(c.a * vAlpha, 0.0, 0.92));
    }
  `;

  var FS_DUST = `#version 300 es
    precision highp float;
    in vec2 vLocalUV;
    in float vAlpha;
    uniform vec3 uColor;
    out vec4 fragColor;
    void main() {
      float d = length(vLocalUV - 0.5) * 2.0;
      float glow = exp(-d * d * 4.2) * smoothstep(1.0, 0.22, d);
      fragColor = vec4(uColor, glow * vAlpha);
    }
  `;

  // Master Dual-Form Compositor: fBM veil sweep, Cursor Dimensional Lens, Dual-Realm God-Rays & Dither
  var FS_DUAL_POST = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uDemonTex;
    uniform sampler2D uHumanTex;
    uniform vec2 uTexel;
    uniform float uTime;
    uniform float uMorph;          // 0 = pure Demon, 1 = pure Human
    uniform float uMorphDir;       // +1 = Demon->Human, -1 = Human->Demon
    uniform float uLensMode;       // 0 = morph sweep, 1 = cursor portal lens
    uniform float uLensInvert;     // 0 = Dream inside Reality, 1 = Reality inside Dream
    uniform vec2 uLensCenter;      // screen top-down UV (0..1, 0..1)
    uniform float uLensRadius;
    uniform float uLightStrength;
    uniform float uCandleFlicker;
    uniform float uCamMouseX;
    out vec4 fragColor;
    ${GLSL_NOISE}

    vec3 sampleBloom(sampler2D tex, vec2 uv, vec2 o1, vec2 o2) {
      return (
        texture(tex, clamp(uv + vec2( o1.x,  o1.y), 0.001, 0.999)).rgb +
        texture(tex, clamp(uv + vec2(-o1.x,  o1.y), 0.001, 0.999)).rgb +
        texture(tex, clamp(uv + vec2( o1.x, -o1.y), 0.001, 0.999)).rgb +
        texture(tex, clamp(uv + vec2(-o1.x, -o1.y), 0.001, 0.999)).rgb +
        texture(tex, clamp(uv + vec2( o2.x,  0.0 ), 0.001, 0.999)).rgb +
        texture(tex, clamp(uv + vec2(-o2.x,  0.0 ), 0.001, 0.999)).rgb +
        texture(tex, clamp(uv + vec2( 0.0,   o2.y), 0.001, 0.999)).rgb +
        texture(tex, clamp(uv + vec2( 0.0,  -o2.y), 0.001, 0.999)).rgb
      ) * 0.125;
    }

    void main() {
      vec2 sp = vec2(vUV.x, 1.0 - vUV.y); // top-down UV
      vec2 o1 = uTexel * 3.5, o2 = uTexel * 8.5;

      // Face protection keeps eyes crystal clear against volumetric rays & morph seam glow
      vec2 faceD = (sp - vec2(0.505, 0.345)) * vec2(1.45, 1.55);
      float faceProtect = smoothstep(0.14, 0.34, length(faceD));

      float localM = uMorph;
      float seam = 0.0;

      if (uLensMode > 0.5) {
        // Cursor Dimensional Portal Lens (aspect-corrected fBM-rippled rift)
        vec2 aspect = vec2(1672.0 / 941.0, 1.0);
        float d = length((sp - uLensCenter) * aspect);
        float ripple = (fbm(sp * 6.5 + vec2(uTime * 0.28, -uTime * 0.20)) - 0.5) * 0.068;
        float r = uLensRadius + ripple;
        float mask = 1.0 - smoothstep(r - 0.085, r + 0.085, d);
        localM = mix(mask, 1.0 - mask, uLensInvert);
        seam = exp(-pow((d - r) / 0.048, 2.0)) * 0.72;
      } else if (uMorph > 0.0005 && uMorph < 0.9995) {
        // Organic fBM-warped spatial veil sweep:
        // Demon->Dream originates from upper-left sunset; Dream->Demon originates from right cross-window
        vec2 origin = (uMorphDir >= 0.0) ? vec2(0.18, 0.20) : vec2(0.84, 0.36);
        float rawDist = length((sp - origin) * vec2(0.85, 0.72));
        float n = fbm(sp * 4.2 + vec2(uTime * 0.12 * uMorphDir, -uTime * 0.08));
        float field = clamp(rawDist * 0.78 + n * 0.30, 0.0, 1.0);
        float w = 0.24;
        float threshold = uMorph * (1.0 + w * 2.0) - w;
        localM = 1.0 - smoothstep(threshold - w, threshold + w, field);
        seam = 4.0 * localM * (1.0 - localM);
      }

      // Smart sample blend (avoid wasted fetches when pure single form)
      vec3 colD = (localM < 0.999) ? texture(uDemonTex, vUV).rgb : vec3(0.0);
      vec3 colH = (localM > 0.001) ? texture(uHumanTex, vUV).rgb : vec3(0.0);
      vec3 col = mix(colD, colH, localM);

      // Gentle highlight bloom tailored to active realm
      if (localM < 0.999) {
        vec3 bD = sampleBloom(uDemonTex, vUV, o1, o2);
        float lumD = dot(bD, vec3(0.299, 0.587, 0.114));
        float amtD = smoothstep(0.62, 1.0, lumD) * 0.11 * uLightStrength * (1.0 - localM);
        col = 1.0 - (1.0 - col) * (1.0 - bD * amtD);

        // Cool violet volumetric shafts from cathedral cross-window
        vec2 rOrigD = vec2(0.81 - uCamMouseX * 0.015, 0.32);
        vec2 rDirD = normalize(vec2(-0.78, 0.62));
        vec2 rPerpD = vec2(-rDirD.y, rDirD.x);
        vec2 relD = sp - rOrigD;
        float rpD = dot(relD, rPerpD), raD = dot(relD, rDirD);
        float nD = valueNoise(vec2(rpD * 7.5 - uTime * 0.12, raD * 1.4 - uTime * 0.06));
        float sD = (exp(-pow((rpD + 0.06) * 6.0, 2.0)) * 0.8 + exp(-pow((rpD - 0.14) * 5.2, 2.0)) * 0.7) * (0.65 + 0.35 * nD);
        float fD = exp(-max(raD, 0.0) * 1.85) * smoothstep(-0.08, 0.14, raD);
        col = 1.0 - (1.0 - col) * (1.0 - vec3(0.78, 0.72, 1.0) * sD * fD * mix(0.25, 1.0, faceProtect) * 0.085 * uLightStrength * (1.0 - localM));

        // Left-edge candle warm bloom halo
        vec2 cFlare = (sp - vec2(0.025 - uCamMouseX * 0.022, 0.62)) * vec2(2.0, 1.25);
        float cGlow = exp(-dot(cFlare, cFlare) * 4.5) * (0.12 + 0.06 * uCandleFlicker) * uLightStrength * (1.0 - localM);
        col = 1.0 - (1.0 - col) * (1.0 - vec3(1.0, 0.62, 0.28) * cGlow);
      }

      if (localM > 0.001) {
        vec3 bH = sampleBloom(uHumanTex, vUV, o1, o2);
        float lumH = dot(bH, vec3(0.299, 0.587, 0.114));
        float amtH = smoothstep(0.68, 1.0, lumH) * 0.105 * uLightStrength * localM;
        col = 1.0 - (1.0 - col) * (1.0 - bH * amtH);

        // Warm golden-hour diagonal sunbeams from upper-left balcony sky
        vec2 rOrigH = vec2(-0.04 - uCamMouseX * 0.015, -0.05);
        vec2 rDirH = normalize(vec2(0.74, 0.67));
        vec2 rPerpH = vec2(-rDirH.y, rDirH.x);
        vec2 relH = sp - rOrigH;
        float rpH = dot(relH, rPerpH), raH = dot(relH, rDirH);
        float nH = valueNoise(vec2(rpH * 6.8 + uTime * 0.12, raH * 1.4 - uTime * 0.07));
        float sH = (exp(-pow((rpH + 0.08) * 5.2, 2.0)) * 0.85 + exp(-pow((rpH - 0.14) * 5.8, 2.0)) * 0.80 + exp(-pow((rpH - 0.34) * 6.2, 2.0)) * 0.55) * (0.62 + 0.38 * nH);
        float fH = exp(-max(raH, 0.0) * 1.50) * smoothstep(-0.06, 0.14, raH);
        col = 1.0 - (1.0 - col) * (1.0 - vec3(1.0, 0.90, 0.72) * sH * fH * mix(0.32, 1.0, faceProtect) * 0.095 * uLightStrength * localM);
      }

      // Luminous rose-gold / violet-crimson dimensional seam glow along morph wave or portal rim
      if (seam > 0.005) {
        vec3 seamTint = (uLensMode > 0.5)
          ? mix(vec3(1.0, 0.76, 0.58), vec3(0.95, 0.46, 0.72), 0.5 + 0.5 * sin(uTime * 1.4 + sp.x * 7.0))
          : mix(vec3(0.96, 0.36, 0.58), vec3(1.0, 0.84, 0.64), localM);
        float seamAmt = seam * mix(0.24, 1.0, faceProtect) * (uLensMode > 0.5 ? 0.25 : 0.22) * uLightStrength;
        col = 1.0 - (1.0 - col) * (1.0 - seamTint * seamAmt);
      }

      // Subtle atmospheric gothic vignette on Demon realm only
      vec2 vD = (sp - vec2(0.50, 0.48)) * vec2(1.15, 1.25);
      float vig = smoothstep(0.52, 1.18, length(vD)) * 0.22 * (1.0 - localM);
      col *= (1.0 - vig);

      // Subtle temporal dithering eliminates banding in dark gothic shadows
      float dither = (hash21(gl_FragCoord.xy + fract(uTime) * 41.0) - 0.5) / 255.0;
      fragColor = vec4(clamp(col + dither, 0.0, 1.0), 1.0);
    }
  `;

  // ---------------------------------------------------------------------------
  // Mesh Deformers (strictly bounded by overscan margins)
  // ---------------------------------------------------------------------------
  function guardBorders(bx, by, sx, sy, left, right, top, bottom) {
    if (left && bx < 120.0 && sx > 0.0) {
      var lg = smoothstep(0.0, 120.0, bx);
      sx = Math.min(sx * (0.35 + 0.65 * lg), 20.0 + 28.0 * lg);
    }
    if (right && bx > REF_W - 120.0 && sx < 0.0) {
      var rg = smoothstep(REF_W, REF_W - 120.0, bx);
      sx = Math.max(sx * (0.35 + 0.65 * rg), -(20.0 + 28.0 * rg));
    }
    if (top && by < 65.0 && sy > 0.0) {
      var tg = smoothstep(0.0, 65.0, by);
      sy = Math.min(sy * (0.30 + 0.70 * tg), 12.0 + 18.0 * tg);
    }
    if (bottom && by > REF_H - 110.0 && sy < 0.0) {
      sy *= smoothstep(REF_H, REF_H - 110.0, by);
    }
    return [sx, sy];
  }

  function deformBackHair(mesh, st, piv, t, phaseOff) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var px0 = piv.hairBackCrown[0], py0 = piv.hairBackCrown[1];
    var ox = st.hairBackSpring.x + st.headPxX * 0.52;
    var oy = st.hairBackSpring.y + st.headPxY * 0.52;
    var wAmt = settings.wind, gust = 0.72 + 0.48 * st.windGust;
    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var dist = Math.hypot(bx - px0, by - py0);
      var w = smoothstep(55.0, 520.0, dist);
      var p1 = t * 1.32 - dist * 0.0068 + bx * 0.002 + phaseOff;
      var p2 = t * 2.18 - by * 0.0085 - bx * 0.003 + phaseOff * 0.6;
      var bX = (Math.sin(p1) * 19.0 + Math.cos(p2) * 7.8) * w * wAmt * gust;
      var bY = (Math.cos(p1 - 0.5) * 6.5 + Math.sin(p2) * 3.0) * w * wAmt * gust;
      var sx = ox * (0.30 + 0.70 * w) + bX - st.camPxX * 0.10;
      var sy = oy * (0.30 + 0.70 * w) + bY - st.camPxY * 0.05;
      var g = guardBorders(bx, by, sx, sy, true, true, true, true);
      out[i * 2] = bx + g[0]; out[i * 2 + 1] = by + g[1];
    }
  }

  function deformTorso(mesh, st, piv, t, isHuman) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var cx = piv.torsoChest[0], hpx = piv.headNeck[0], hpy = piv.headNeck[1];
    var cosA = Math.cos(st.headRoll), sinA = Math.sin(st.headRoll);
    var b = st.breath, wAmt = settings.wind, gust = 0.75 + 0.42 * st.windGust;
    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var pinBot = smoothstep(REF_H, 740.0, by);
      var neckFollow = smoothstep(piv.neckBaseY, piv.chinY, by);
      var expX = (bx - cx) * (0.014 * b) * pinBot;
      var liftY = -8.2 * b * pinBot * smoothstep(REF_H - 6.0, 520.0, by);
      // Localized breeze flutter strictly on lower sleeves / ruffles (bare shoulders stay steady)
      var sleeveW = smoothstep(140.0, 320.0, Math.abs(bx - cx)) * smoothstep(isHuman ? 680.0 : 620.0, 880.0, by) * pinBot;
      var sleeveWave = Math.sin(t * 1.48 + by * 0.014 + bx * 0.006) * (isHuman ? 4.2 : 3.0) * sleeveW * wAmt * gust;
      var bodyX = bx + st.torsoPxX * pinBot + expX + sleeveWave;
      var bodyY = by + st.torsoPxY * pinBot + liftY;
      var rx = bx - hpx, ry = by - hpy;
      var headX = (rx * cosA - ry * sinA + hpx) + st.headPxX;
      var headY = (rx * sinA + ry * cosA + hpy) + st.headPxY;
      out[i * 2] = mix(bodyX, headX, neckFollow);
      out[i * 2 + 1] = mix(bodyY, headY, neckFollow);
    }
  }

  function deformHead(mesh, st, piv) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var px0 = piv.headNeck[0], py0 = piv.headNeck[1];
    var fcx = piv.faceCenter[0], fcy = piv.faceCenter[1];
    var cosA = Math.cos(st.headRoll), sinA = Math.sin(st.headRoll);
    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var rx = bx - px0, ry = by - py0;
      var rotX = rx * cosA - ry * sinA + px0;
      var rotY = rx * sinA + ry * cosA + py0;
      var fdx = (bx - fcx) / 145.0, fdy = (by - fcy) / 150.0;
      var cw = Math.exp(-(fdx * fdx + fdy * fdy) * 1.10);
      var sx = (rotX - bx) + st.headPxX + st.headTurnX * cw;
      var sy = (rotY - by) + st.headPxY + st.headTurnY * cw;
      var g = guardBorders(bx, by, sx, sy, false, false, true, false);
      out[i * 2] = bx + g[0]; out[i * 2 + 1] = by + g[1];
    }
  }

  function deformHorns(mesh, st, piv) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var px0 = piv.headNeck[0], py0 = piv.headNeck[1];
    var cosA = Math.cos(st.headRoll), sinA = Math.sin(st.headRoll);
    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var rx = bx - px0, ry = by - py0;
      var rotX = rx * cosA - ry * sinA + px0;
      var rotY = rx * sinA + ry * cosA + py0;
      // Rigid 3D head-locked horns with subtle counter-parallax depth separation
      var sx = (rotX - bx) + st.headPxX - st.headTurnX * 0.22;
      var sy = (rotY - by) + st.headPxY - st.headTurnY * 0.14;
      var g = guardBorders(bx, by, sx, sy, false, false, true, false);
      out[i * 2] = bx + g[0]; out[i * 2 + 1] = by + g[1];
    }
  }

  function deformSideHair(mesh, st, piv, root, spring, pMult, t, phaseOff, guardRight, guardBottom) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var rx0 = root[0], ry0 = root[1];
    var px0 = piv.headNeck[0], py0 = piv.headNeck[1];
    var cosA = Math.cos(st.headRoll), sinA = Math.sin(st.headRoll);
    var wAmt = settings.wind, gust = 0.72 + 0.44 * st.windGust;
    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var dist = Math.hypot(bx - rx0, by - ry0);
      var tipW = smoothstep(55.0, 480.0, dist);
      var rf = 1.0 - smoothstep(115.0, 460.0, dist);
      var rx = bx - px0, ry = by - py0;
      var rotX = rx * cosA - ry * sinA + px0;
      var rotY = rx * sinA + ry * cosA + py0;
      var sx = (rotX - bx) * (0.35 + 0.65 * rf) + st.headPxX * (0.48 + 0.52 * rf)
             + (spring.x + (Math.sin(t * 1.58 - dist * 0.0085 + phaseOff) * 16.5 + Math.cos(t * 2.45 - dist * 0.013 + phaseOff) * 6.0) * wAmt * gust) * tipW
             + st.mouseX * pMult * tipW;
      var sy = (rotY - by) * (0.35 + 0.65 * rf) + st.headPxY * (0.48 + 0.52 * rf)
             + (spring.y * 0.35 + Math.cos(t * 1.44 - dist * 0.0085 + phaseOff) * 3.0 * wAmt * gust) * tipW;
      var g = guardBorders(bx, by, sx, sy, false, guardRight, true, guardBottom);
      out[i * 2] = bx + g[0]; out[i * 2 + 1] = by + g[1];
    }
  }

  function deformBangs(mesh, st, piv, t, phaseOff) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var px0 = piv.headNeck[0], py0 = piv.headNeck[1];
    var fcx = piv.faceCenter[0], fcy = piv.faceCenter[1];
    var cosA = Math.cos(st.headRoll), sinA = Math.sin(st.headRoll);
    var wAmt = settings.wind, gust = 0.78 + 0.36 * st.windGust;
    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var rx = bx - px0, ry = by - py0;
      var rotX = rx * cosA - ry * sinA + px0;
      var rotY = rx * sinA + ry * cosA + py0;
      var fdx = (bx - fcx) / 185.0, fdy = (by - fcy) / 195.0;
      var cw = Math.exp(-(fdx * fdx + fdy * fdy) * 0.9);
      var tipW = smoothstep(95.0, 340.0, by);
      var wave = (Math.sin(t * 1.52 + bx * 0.018 + phaseOff) * 4.5 + Math.cos(t * 2.38 - bx * 0.026) * 1.8) * tipW * wAmt * gust;
      var sx = (rotX - bx) + st.headPxX + st.headTurnX * (cw * 1.08 + 0.14) + st.bangsSpring.x * tipW + wave;
      var sy = (rotY - by) + st.headPxY + st.headTurnY * (cw * 1.06 + 0.12) + st.bangsSpring.y * tipW * 0.35;
      var g = guardBorders(bx, by, sx, sy, false, false, true, false);
      out[i * 2] = bx + g[0]; out[i * 2 + 1] = by + g[1];
    }
  }

  function deformBellRibbon(mesh, st, piv, t) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var kx = piv.ribbonKnot[0], ky = piv.ribbonKnot[1];
    var bpx = piv.bellPivot[0], bpy = piv.bellPivot[1];
    var cx = piv.torsoChest[0];
    var b = st.breath, wAmt = settings.wind, gust = 0.78 + 0.42 * st.windGust;
    var kPin = smoothstep(REF_H, 740.0, ky);
    var kOffX = st.torsoPxX * kPin + (kx - cx) * (0.014 * b) * kPin;
    var kOffY = st.torsoPxY * kPin - 8.2 * b * kPin * smoothstep(REF_H - 6.0, 520.0, ky);
    var bellAngle = clamp(st.bellSpring.x * 0.0045 + Math.sin(t * 1.15) * 0.028 * wAmt, -0.14, 0.14);
    var ca = Math.cos(bellAngle), sa = Math.sin(bellAngle);

    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      // Weighted rigid pendulum inside the central bell region, silky flutter on ribbon tails
      var inBell = (1.0 - smoothstep(48.0, 72.0, Math.abs(bx - bpx))) * smoothstep(bpy - 6.0, bpy + 12.0, by) * (1.0 - smoothstep(795.0, 825.0, by));
      var rdx = bx - bpx, rdy = by - bpy;
      var bellX = (rdx * ca - rdy * sa + bpx) - bx;
      var bellY = (rdx * sa + rdy * ca + bpy) - by;

      var tailW = smoothstep(ky + 12.0, 845.0, by);
      var td = Math.max(0.0, by - ky);
      var flX = (Math.sin(t * 1.72 - td * 0.020) * 7.8 + Math.cos(t * 2.6 - td * 0.028) * 3.0) * wAmt * gust * tailW;
      out[i * 2] = bx + kOffX + mix(flX + st.bellSpring.x * 0.45 * tailW, bellX, inBell);
      out[i * 2 + 1] = by + kOffY + mix(st.bellSpring.y * 0.18 * tailW, bellY, inBell);
    }
  }

  function deformJewelryBow(mesh, st, piv, t) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var cx = piv.torsoChest[0], ky = piv.jewelryAnchor[1];
    var b = st.breath, wAmt = settings.wind;
    var kPin = smoothstep(REF_H, 740.0, ky);
    var kOffX = st.torsoPxX * kPin + (piv.jewelryAnchor[0] - cx) * (0.014 * b) * kPin;
    var kOffY = st.torsoPxY * kPin - 8.2 * b * kPin * smoothstep(REF_H - 6.0, 520.0, ky);
    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var dropW = smoothstep(790.0, 915.0, by);
      var sway = (Math.sin(t * 1.55) * 2.8 + st.jewelrySpring.x * 0.35) * dropW * wAmt;
      out[i * 2] = bx + kOffX + sway;
      out[i * 2 + 1] = by + kOffY;
    }
  }

  function deformTail(mesh, st, piv, t) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var rx0 = piv.tailRoot[0], ry0 = piv.tailRoot[1];
    var wAmt = settings.wind, gust = 0.78 + 0.42 * st.windGust;
    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var dist = Math.hypot(bx - rx0, by - ry0);
      var w = smoothstep(80.0, 620.0, dist);
      var swayX = (Math.sin(t * 0.92 - dist * 0.0045) * 24.0 + Math.cos(t * 1.52) * 6.5) * w * (0.55 + 0.45 * wAmt) * gust;
      var swayY = Math.cos(t * 0.85 - dist * 0.004) * 14.0 * w * (0.55 + 0.45 * wAmt);
      var sx = swayX + st.tailSpring.x * w - st.camPxX * 0.32;
      var sy = swayY + st.tailSpring.y * w * 0.5 - st.camPxY * 0.20;
      var g = guardBorders(bx, by, sx, sy, false, true, false, true);
      out[i * 2] = bx + g[0]; out[i * 2 + 1] = by + g[1];
    }
  }

  function deformFgCandles(mesh, st, t) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var flameZone = Math.exp(-Math.pow((by - 425.0) / 55.0, 2.0)) + Math.exp(-Math.pow((by - 700.0) / 55.0, 2.0));
      var flickerX = (Math.sin(t * 7.8 + by * 0.03) * 3.2 + Math.cos(t * 13.4) * 1.4) * flameZone;
      var flickerY = Math.sin(t * 9.5 + by * 0.02) * 2.0 * flameZone;
      // Keep both glowing foreground candles visible while clamping strictly inside the 60px left overscan margin
      var sx = Math.min(st.fgCandlePxX + 32.0, 56.0) + flickerX;
      var sy = st.fgCandlePxY + flickerY;
      var g = guardBorders(bx, by, sx, sy, false, false, false, true);
      out[i * 2] = bx + g[0]; out[i * 2 + 1] = by + g[1];
    }
  }

  function deformRosesIvy(mesh, st, t) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var wAmt = settings.wind, gust = 0.72 + 0.45 * st.windGust;
    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      // Upper hanging ivy sways freely from top edge; lower roses sway gently from bottom-right anchor
      var ivyW = (1.0 - smoothstep(140.0, 400.0, by)) * smoothstep(20.0, 260.0, by);
      var roseW = smoothstep(500.0, 820.0, by) * smoothstep(REF_H - 12.0, 620.0, by);
      var swayX = (Math.sin(t * 1.18 + by * 0.012) * 11.0 * ivyW + Math.sin(t * 0.94 + bx * 0.01) * 7.5 * roseW) * wAmt * gust;
      var swayY = Math.cos(t * 1.05 + bx * 0.008) * 3.5 * (ivyW + roseW) * wAmt;
      var sx = swayX - st.camPxX * 0.35;
      var sy = swayY - st.camPxY * 0.22;
      var g = guardBorders(bx, by, sx, sy, false, true, true, true);
      out[i * 2] = bx + g[0]; out[i * 2 + 1] = by + g[1];
    }
  }

  // ---------------------------------------------------------------------------
  // Particle Systems (Demon Embers/Ash vs Dream Rose Petals/Golden Bokeh)
  // ---------------------------------------------------------------------------
  function initParticles() {
    var rand = mulberry32(20261219);
    var demonMid = [], demonBokeh = [], demonDust = [];
    for (var i = 0; i < 24; i++) {
      var isEmber = i < 12;
      demonMid.push({
        x: isEmber ? rand() * REF_W * 0.52 : rand() * REF_W,
        y: rand() * REF_H,
        vx: isEmber ? 14 + rand() * 24 : -10 - rand() * 16,
        vy: isEmber ? -24 - rand() * 34 : 10 + rand() * 16,
        size: isEmber ? 22 + rand() * 30 : 30 + rand() * 34,
        angle: rand() * Math.PI * 2, vAngle: (rand() - 0.5) * 0.8,
        tumblePhase: rand() * Math.PI * 2, tumbleSpeed: 0.7 + rand() * 0.8,
        cell: isEmber ? (i % 4) : (4 + (i % 4)),
        alpha: isEmber ? 0.65 + rand() * 0.28 : 0.45 + rand() * 0.30,
        parallax: 0.35 + rand() * 0.35, isEmber: isEmber
      });
    }
    for (var db = 0; db < 10; db++) {
      demonBokeh.push({
        x: rand() * REF_W, y: rand() * REF_H,
        vx: (db % 2 === 0 ? 10 : -8) + (rand() - 0.5) * 8, vy: -12 - rand() * 14,
        size: 72 + rand() * 88, angle: rand() * Math.PI * 2, vAngle: (rand() - 0.5) * 0.25,
        cell: (db % 3), alpha: 0.24 + rand() * 0.22, parallax: 0.72 + rand() * 0.35
      });
    }
    for (var dd = 0; dd < 46; dd++) {
      demonDust.push({
        x: rand() * REF_W, y: rand() * REF_H,
        vx: 4 + rand() * 10, vy: -10 - rand() * 14,
        size: 4.5 + rand() * 10.5, phase: rand() * Math.PI * 2,
        alpha: 0.20 + rand() * 0.32, parallax: 0.25 + rand() * 0.45
      });
    }

    var humanMid = [], humanBokeh = [], humanDust = [];
    for (var j = 0; j < 26; j++) {
      var isPetal = j < 18;
      humanMid.push({
        x: rand() * REF_W, y: rand() * REF_H,
        vx: isPetal ? -16 - rand() * 20 : -8 - rand() * 10,
        vy: isPetal ? 12 + rand() * 18 : -6 - rand() * 8,
        size: isPetal ? 28 + rand() * 32 : 24 + rand() * 28,
        angle: rand() * Math.PI * 2, vAngle: (rand() - 0.5) * 0.75,
        tumblePhase: rand() * Math.PI * 2, tumbleSpeed: 0.65 + rand() * 0.75,
        cell: isPetal ? (j % 4) : (4 + (j % 4)),
        alpha: isPetal ? 0.58 + rand() * 0.30 : 0.48 + rand() * 0.28,
        parallax: 0.35 + rand() * 0.35
      });
    }
    for (var hb = 0; hb < 12; hb++) {
      humanBokeh.push({
        x: rand() * REF_W, y: rand() * REF_H,
        vx: -10 - rand() * 10, vy: 6 + rand() * 10,
        size: 85 + rand() * 110, angle: rand() * Math.PI * 2, vAngle: (rand() - 0.5) * 0.22,
        cell: (hb < 6 ? 4 : hb % 4), alpha: 0.24 + rand() * 0.22, parallax: 0.75 + rand() * 0.35
      });
    }
    for (var hd = 0; hd < 52; hd++) {
      humanDust.push({
        x: rand() * REF_W, y: rand() * REF_H,
        vx: -6 - rand() * 8, vy: -5 + rand() * 10,
        size: 5.0 + rand() * 11.5, phase: rand() * Math.PI * 2,
        alpha: 0.22 + rand() * 0.34, parallax: 0.28 + rand() * 0.45
      });
    }
    return {
      demonMid: demonMid, demonBokeh: demonBokeh, demonDust: demonDust,
      humanMid: humanMid, humanBokeh: humanBokeh, humanDust: humanDust
    };
  }

  function faceAvoidAlpha(x, y, faceCenter, rx, ry) {
    var dx = (x - faceCenter[0]) / rx;
    var dy = (y - faceCenter[1]) / ry;
    return 0.14 + 0.86 * smoothstep(0.65, 1.38, Math.hypot(dx, dy));
  }

  // ---------------------------------------------------------------------------
  // Main WebGL2 Dual-Form Engine
  // ---------------------------------------------------------------------------
  async function boot() {
    var canvas = document.getElementById("glcanvas");
    var gl = canvas.getContext("webgl2", {
      alpha: false, antialias: true, depth: false, stencil: false,
      premultipliedAlpha: false, preserveDrawingBuffer: isCaptureMode
    });
    if (!gl) throw new Error("WebGL2 is required but unavailable.");

    var viewW = REF_W, viewH = REF_H;
    var viewScaleX = RIG.overscan, viewScaleY = RIG.overscan;
    var fboDemon = null, fboHuman = null;

    function resize() {
      var dpr = isCaptureMode ? 1.0 : Math.min(window.devicePixelRatio || 1.0, 1.5);
      var w = Math.max(2, Math.round(window.innerWidth * dpr));
      var h = Math.max(2, Math.round(window.innerHeight * dpr));
      if (canvas.width !== w || canvas.height !== h || !fboDemon) {
        canvas.width = w; canvas.height = h;
        viewW = w; viewH = h;
        if (fboDemon) { gl.deleteFramebuffer(fboDemon.fbo); gl.deleteTexture(fboDemon.tex); }
        if (fboHuman) { gl.deleteFramebuffer(fboHuman.fbo); gl.deleteTexture(fboHuman.tex); }
        fboDemon = createRenderTarget(gl, w, h);
        fboHuman = createRenderTarget(gl, w, h);
      }
      var refAspect = REF_W / REF_H;
      var vpAspect = viewW / viewH;
      if (vpAspect >= refAspect) {
        viewScaleX = RIG.overscan;
        viewScaleY = RIG.overscan * (vpAspect / refAspect);
      } else {
        viewScaleX = RIG.overscan * (refAspect / vpAspect);
        viewScaleY = RIG.overscan;
      }
      gl.viewport(0, 0, viewW, viewH);
    }
    resize();
    window.addEventListener("resize", resize);

    // Compile all shaders
    var progBgDemon = createProgram(gl, VS_BG, FS_BG_DEMON);
    var progBgHuman = createProgram(gl, VS_BG, FS_BG_HUMAN);
    var progLayer = createProgram(gl, VS_MESH, FS_LAYER);
    var progDissolve = createProgram(gl, VS_MESH, FS_DISSOLVE);
    var progCandles = createProgram(gl, VS_MESH, FS_CANDLES);
    var progHairDemon = createProgram(gl, VS_MESH, FS_HAIR_DEMON);
    var progHairHuman = createProgram(gl, VS_MESH, FS_HAIR_HUMAN);
    var progTorso = createProgram(gl, VS_MESH, FS_TORSO);
    var progJewelry = createProgram(gl, VS_MESH, FS_JEWELRY);
    var progHeadDemon = createProgram(gl, VS_MESH, buildHeadFS(RIG.eyes.demon, true));
    var progHeadHuman = createProgram(gl, VS_MESH, buildHeadFS(RIG.eyes.human, false));
    var progHeadShadow = createProgram(gl, VS_MESH, FS_HEAD_SHADOW);
    var progParticle = createProgram(gl, VS_PARTICLE, FS_PARTICLE_ATLAS);
    var progDust = createProgram(gl, VS_PARTICLE, FS_DUST);
    var progDualPost = createProgram(gl, VS_FULLSCREEN, FS_DUAL_POST);

    // Fullscreen quad VAO
    var quadVAO = gl.createVertexArray();
    gl.bindVertexArray(quadVAO);
    var quadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    // Instanced particle VAO (zero per-frame allocation)
    var MAX_INST = 64;
    var instData = new Float32Array(MAX_INST * 8);
    var partVAO = gl.createVertexArray();
    gl.bindVertexArray(partVAO);
    var cornerBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, cornerBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    var instBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
    gl.bufferData(gl.ARRAY_BUFFER, instData.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 32, 0); gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 8); gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 32, 24); gl.vertexAttribDivisor(3, 1);
    gl.bindVertexArray(null);

    // Load all textures in parallel
    var texD = {}, texH = {};
    var loads = [];
    Object.keys(RIG.assets.demon).forEach(function (k) {
      loads.push(loadTexture(gl, RIG.assets.demon[k]).then(function (t) { texD[k] = t; }));
    });
    Object.keys(RIG.assets.human).forEach(function (k) {
      loads.push(loadTexture(gl, RIG.assets.human[k]).then(function (t) { texH[k] = t; }));
    });
    await Promise.all(loads);

    // Build meshes
    var meshD = {}, meshH = {};
    Object.keys(RIG.meshes.demon).forEach(function (k) { meshD[k] = createArtMesh(gl, RIG.meshes.demon[k]); });
    Object.keys(RIG.meshes.human).forEach(function (k) { meshH[k] = createArtMesh(gl, RIG.meshes.human[k]); });

    var parts = initParticles();

    // Shared animation & dual-form state
    var state = {
      time: 0,
      morph: 0.0,           // 0 = pure Demon, 1 = pure Human
      morphTarget: 0.0,
      morphDir: 1.0,
      morphActive: false,
      morphProgress: 0.0,
      cycleTimer: 0.0,
      lensInvert: 0.0,
      lensCenterX: 0.5,
      lensCenterY: 0.42,
      lensTargetX: 0.5,
      lensTargetY: 0.42,

      mouseX: 0, mouseY: 0,
      rawMouseX: 0, rawMouseY: 0,
      gazeMouseX: 0, gazeMouseY: 0,
      headMouseX: 0, headMouseY: 0,
      camMouseX: 0, camMouseY: 0,

      breath: 0, breathLag: 0, windGust: 0.5, candleFlicker: 0.5,
      camPxX: 0, camPxY: 0,
      torsoPxX: 0, torsoPxY: 0,
      headPxX: 0, headPxY: 0,
      headRoll: 0, headTurnX: 0, headTurnY: 0,
      fgCandlePxX: 0, fgCandlePxY: 0,

      blink: 0, blinkPhase: "idle", blinkTimer: 0, blinkCooldown: 3.4, blinkIsSecond: false, blinkQueueDouble: false, blinkDip: 0,

      hairBackSpring:  createSpring(RIG.motion.springs.hairBack.k, RIG.motion.springs.hairBack.d),
      hairLeftSpring:  createSpring(RIG.motion.springs.hairSideLeft.k, RIG.motion.springs.hairSideLeft.d),
      hairRightSpring: createSpring(RIG.motion.springs.hairSideRight.k, RIG.motion.springs.hairSideRight.d),
      bangsSpring:     createSpring(RIG.motion.springs.hairBangs.k, RIG.motion.springs.hairBangs.d),
      bellSpring:      createSpring(RIG.motion.springs.bell.k, RIG.motion.springs.bell.d),
      jewelrySpring:   createSpring(RIG.motion.springs.jewelry.k, RIG.motion.springs.jewelry.d),
      tailSpring:      createSpring(RIG.motion.springs.tail.k, RIG.motion.springs.tail.d)
    };

    function triggerBlink(queueDouble) {
      if (state.blinkPhase !== "idle" && state.blinkPhase !== "gap") return;
      state.blinkPhase = "closing";
      state.blinkTimer = 0;
      state.blinkIsSecond = false;
      state.blinkQueueDouble = !!queueDouble;
    }

    function triggerMorph(targetVal) {
      var nextTarget = (targetVal !== undefined) ? targetVal : (state.morphTarget < 0.5 ? 1.0 : 0.0);
      if (Math.abs(nextTarget - state.morph) < 0.02 && !state.morphActive) return;
      state.morphDir = nextTarget >= state.morph ? 1.0 : -1.0;
      state.morphTarget = nextTarget;
      state.morphActive = true;
      state.cycleTimer = 0;
      if (settings.blinkOnSwitch && !state.blinkQueueDouble) {
        triggerBlink(false);
      }
    }

    function updateBlink(dt, opts) {
      var M = RIG.motion;
      if (opts && opts.blink) triggerBlink(!!opts.doubleBlink);
      var durScale = state.blinkIsSecond ? 0.78 : 1.0;
      if (state.blinkPhase === "idle") {
        state.blink = 0;
        if (!isCaptureMode) {
          state.blinkCooldown -= dt;
          if (state.blinkCooldown <= 0) {
            state.blinkPhase = "closing";
            state.blinkTimer = 0;
            state.blinkIsSecond = false;
            state.blinkQueueDouble = Math.random() < M.doubleBlinkProb;
            state.blinkCooldown = mix(M.blinkMinInterval, M.blinkMaxInterval, Math.random());
          }
        }
      } else if (state.blinkPhase === "closing") {
        state.blinkTimer += dt;
        var u1 = clamp(state.blinkTimer / (M.blinkCloseDur * durScale), 0, 1);
        state.blink = u1 * u1 * (3.0 - 2.0 * u1);
        if (u1 >= 1) { state.blinkPhase = "holding"; state.blinkTimer = 0; state.blink = 1.0; }
      } else if (state.blinkPhase === "holding") {
        state.blinkTimer += dt;
        state.blink = 1.0;
        if (state.blinkTimer >= M.blinkHoldDur * durScale) { state.blinkPhase = "opening"; state.blinkTimer = 0; }
      } else if (state.blinkPhase === "opening") {
        state.blinkTimer += dt;
        var u2 = clamp(state.blinkTimer / (M.blinkOpenDur * durScale), 0, 1);
        state.blink = Math.pow(1.0 - u2, 2.2);
        if (u2 >= 1) {
          state.blink = 0;
          if (state.blinkQueueDouble && !state.blinkIsSecond) {
            state.blinkPhase = "gap"; state.blinkTimer = 0; state.blinkQueueDouble = false;
          } else {
            state.blinkPhase = "idle";
          }
        }
      } else if (state.blinkPhase === "gap") {
        state.blinkTimer += dt;
        state.blink = 0;
        if (state.blinkTimer >= M.doubleBlinkGapDur) {
          state.blinkPhase = "closing"; state.blinkTimer = 0; state.blinkIsSecond = true;
        }
      }
      state.blinkDip = mix(state.blinkDip, state.blink * 3.8, expAlpha(dt, 0.08));
    }

    function stepSimulation(dt, mx, my, opts) {
      state.time += dt;
      var t = state.time;
      var M = RIG.motion;

      if (opts && opts.setMode !== undefined) settings.transitionMode = opts.setMode;
      if (opts && opts.lensCenter) {
        state.lensTargetX = clamp(opts.lensCenter[0], 0.0, 1.0);
        state.lensTargetY = clamp(opts.lensCenter[1], 0.0, 1.0);
      } else {
        state.lensTargetX = clamp(mx * 0.5 + 0.5, 0.0, 1.0);
        state.lensTargetY = clamp(my * 0.5 + 0.5, 0.0, 1.0);
      }
      if (opts && opts.triggerMorph) triggerMorph(opts.morphTarget);
      if (opts && typeof opts.forceMorph === "number") {
        state.morph = clamp(opts.forceMorph, 0.0, 1.0);
        state.morphTarget = state.morph;
        state.morphActive = false;
      }

      // Transition mode state machine
      if (settings.transitionMode === 2) {
        state.morphTarget = 0.0;
        state.morphDir = -1.0;
        state.morph += (0.0 - state.morph) * expAlpha(dt, 0.65);
        if (Math.abs(state.morph) < 0.001) state.morph = 0.0;
      } else if (settings.transitionMode === 3) {
        state.morphTarget = 1.0;
        state.morphDir = 1.0;
        state.morph += (1.0 - state.morph) * expAlpha(dt, 0.65);
        if (Math.abs(1.0 - state.morph) < 0.001) state.morph = 1.0;
      } else if (settings.transitionMode === 0) {
        if (!isCaptureMode && !state.morphActive) {
          state.cycleTimer += dt;
          if (state.cycleTimer >= settings.cycleInterval) {
            triggerMorph();
          }
        }
        if (state.morphActive) {
          var step = dt * 0.34 * settings.morphSpeed;
          if (state.morphDir > 0) {
            state.morph = Math.min(1.0, state.morph + step);
            if (state.morph >= 1.0) state.morphActive = false;
          } else {
            state.morph = Math.max(0.0, state.morph - step);
            if (state.morph <= 0.0) state.morphActive = false;
          }
        }
      }

      // Smooth cursor portal lens tracking
      var lA = expAlpha(dt, isCaptureMode ? 0.08 : 0.16);
      state.lensCenterX = mix(state.lensCenterX, state.lensTargetX, lA);
      state.lensCenterY = mix(state.lensCenterY, state.lensTargetY, lA);

      state.rawMouseX = mx; state.rawMouseY = my;
      state.mouseX = mx; state.mouseY = my;
      state.gazeMouseX = mix(state.gazeMouseX, mx, expAlpha(dt, M.tauGaze));
      state.gazeMouseY = mix(state.gazeMouseY, my, expAlpha(dt, M.tauGaze));
      state.headMouseX = mix(state.headMouseX, mx, expAlpha(dt, M.tauHead));
      state.headMouseY = mix(state.headMouseY, my, expAlpha(dt, M.tauHead));
      state.camMouseX  = mix(state.camMouseX,  mx, expAlpha(dt, M.tauCamera));
      state.camMouseY  = mix(state.camMouseY,  my, expAlpha(dt, M.tauCamera));

      var pAmt = settings.parallax;
      var wAmt = settings.wind;
      var breathW = (2.0 * Math.PI) / M.breathPeriod;
      state.breath = Math.pow(0.5 + 0.5 * Math.sin(t * breathW), 1.35) - 0.35;
      state.breathLag = Math.pow(0.5 + 0.5 * Math.sin(t * breathW - 0.55), 1.35) - 0.35;
      state.windGust = 0.5 + 0.30 * Math.sin(t * 0.42) + 0.20 * Math.cos(t * 0.87);
      // Organic multi-frequency candle flicker
      state.candleFlicker = clamp(0.5 + 0.28 * Math.sin(t * 7.1) + 0.16 * Math.sin(t * 12.7 + 1.1) + 0.12 * Math.cos(t * 19.3), 0.0, 1.0);

      var idleAmt = 1.0 - smoothstep(0.06, 0.28, Math.hypot(mx, my));
      var swayX = Math.sin(t * 0.48) * 5.2 * idleAmt;
      var swayY = Math.cos(t * 0.62) * 3.0 * idleAmt;

      state.camPxX = state.camMouseX * M.bgParallaxX * pAmt + swayX * 0.45;
      state.camPxY = state.camMouseY * M.bgParallaxY * pAmt + swayY * 0.45;
      state.torsoPxX = state.headMouseX * M.torsoParallaxX * pAmt + swayX * 0.55;
      state.torsoPxY = state.headMouseY * M.torsoParallaxY * pAmt + swayY * 0.40;
      state.headPxX = state.headMouseX * M.headParallaxX * pAmt + swayX * 0.72;
      state.headPxY = state.headMouseY * M.headParallaxY * pAmt - state.breathLag * 4.5 + state.blinkDip + swayY * 0.62;
      state.headRoll = clamp(state.headMouseX * M.headRollMaxRad * pAmt + Math.sin(t * 0.44) * 0.011 * idleAmt, -0.058, 0.058);
      state.headTurnX = state.headMouseX * M.headTurnWarpX * pAmt + Math.sin(t * 0.52) * 2.2 * idleAmt;
      state.headTurnY = state.headMouseY * M.headTurnWarpY * pAmt + Math.cos(t * 0.66) * 1.1 * idleAmt;
      state.fgCandlePxX = state.camMouseX * M.fgCandleParallaxX * pAmt;
      state.fgCandlePxY = state.camMouseY * M.fgCandleParallaxY * pAmt;

      updateBlink(dt, opts);

      var gustForce = (Math.sin(t * 0.88) * 10.5 + Math.cos(t * 1.54) * 4.5) * wAmt * (0.65 + 0.55 * state.windGust);
      var inertiaX = -state.headMouseX * 13.0 * pAmt;
      var inertiaY = -state.headMouseY * 5.0 * pAmt;
      stepSpring(state.hairBackSpring,  inertiaX * 0.85 + gustForce * 0.90, inertiaY * 0.4, dt);
      stepSpring(state.hairLeftSpring,  inertiaX * 1.05 + gustForce * 0.85, inertiaY * 0.5, dt);
      stepSpring(state.hairRightSpring, inertiaX * 1.05 + gustForce * 0.82, inertiaY * 0.5, dt);
      stepSpring(state.bangsSpring,     inertiaX * 0.42 + gustForce * 0.25, inertiaY * 0.25, dt);
      stepSpring(state.bellSpring,      inertiaX * 1.15 + gustForce * 0.55, inertiaY * 0.25, dt);
      stepSpring(state.jewelrySpring,   inertiaX * 0.65 + gustForce * 0.30, inertiaY * 0.2, dt);
      stepSpring(state.tailSpring,      -state.camMouseX * 14.0 * pAmt + gustForce * 0.65, -state.camMouseY * 6.0 * pAmt, dt);

      // Update particle pools
      function stepPool(arr, isRise) {
        for (var i = 0; i < arr.length; i++) {
          var p = arr[i];
          var wx = (Math.sin(t * 0.8 + i) * 10.0) * wAmt;
          p.x += (p.vx * (0.6 + 0.4 * wAmt) + wx) * dt;
          p.y += p.vy * dt;
          if (p.vAngle !== undefined) p.angle += p.vAngle * dt;
          if (p.x < -120) p.x = REF_W + 100;
          if (p.x > REF_W + 120) p.x = -100;
          if (isRise) {
            if (p.y < -120) { p.y = REF_H + 80; }
          } else {
            if (p.y > REF_H + 120) { p.y = -80; }
            if (p.y < -120) { p.y = REF_H + 80; }
          }
        }
      }
      stepPool(parts.demonMid, true);
      stepPool(parts.demonBokeh, true);
      stepPool(parts.demonDust, true);
      stepPool(parts.humanMid, false);
      stepPool(parts.humanBokeh, false);
      stepPool(parts.humanDust, false);
    }

    function setFormTransform(prog, tf) {
      gl.uniform2f(gl.getUniformLocation(prog, "uRefSize"), REF_W, REF_H);
      gl.uniform2f(gl.getUniformLocation(prog, "uViewScale"), viewScaleX, viewScaleY);
      gl.uniform1f(gl.getUniformLocation(prog, "uFormScale"), tf.scale);
      gl.uniform1f(gl.getUniformLocation(prog, "uFormRot"), tf.rot);
      gl.uniform2f(gl.getUniformLocation(prog, "uFormCenter"), tf.center[0], tf.center[1]);
      gl.uniform2f(gl.getUniformLocation(prog, "uFormShift"), tf.shift[0], tf.shift[1]);
    }

    function drawMesh(prog, mesh, tex, tf, extraFn) {
      gl.useProgram(prog);
      setFormTransform(prog, tf);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      var locTex = gl.getUniformLocation(prog, "uTex");
      if (locTex) gl.uniform1i(locTex, 0);
      var locA = gl.getUniformLocation(prog, "uAlpha");
      if (locA) gl.uniform1f(locA, 1.0);
      if (extraFn) extraFn(prog);
      gl.bindVertexArray(mesh.vao);
      gl.drawElements(gl.TRIANGLES, mesh.indexCount, gl.UNSIGNED_SHORT, 0);
    }

    function drawParticles(pool, isDust, atlasTex, dustRGB, tf, faceCenter, avoidRX, avoidRY, gain) {
      var pAmt = settings.particles;
      if (pAmt <= 0.005 || pool.length === 0) return;
      var M = RIG.motion, t = state.time;
      var count = Math.min(MAX_INST, pool.length);
      var ptr = 0;
      for (var i = 0; i < count; i++) {
        var p = pool[i];
        var px = p.x + state.camMouseX * M.fgParticleParallaxX * p.parallax * settings.parallax;
        var py = p.y + state.camMouseY * M.fgParticleParallaxY * p.parallax * settings.parallax;
        var fAvoid = faceAvoidAlpha(px, py, faceCenter, avoidRX, avoidRY);
        var twinkle = isDust ? (0.55 + 0.45 * Math.sin(t * 2.1 + p.phase)) : 1.0;
        var a = p.alpha * fAvoid * twinkle * clamp(pAmt, 0.0, 1.5);
        var sx = p.size;
        var sy = isDust ? p.size : p.size * (p.tumbleSpeed ? (0.55 + 0.45 * Math.abs(Math.cos(t * p.tumbleSpeed + p.tumblePhase))) : 1.0);
        instData[ptr++] = px; instData[ptr++] = py;
        instData[ptr++] = sx; instData[ptr++] = sy;
        instData[ptr++] = p.angle || 0; instData[ptr++] = p.cell || 0;
        instData[ptr++] = a; instData[ptr++] = 0;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, instData.subarray(0, count * 8));

      var prog = isDust ? progDust : progParticle;
      gl.useProgram(prog);
      setFormTransform(prog, tf);
      if (isDust) {
        gl.uniform3f(gl.getUniformLocation(prog, "uColor"), dustRGB[0], dustRGB[1], dustRGB[2]);
      } else {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, atlasTex);
        gl.uniform1i(gl.getUniformLocation(prog, "uAtlas"), 0);
        gl.uniform1f(gl.getUniformLocation(prog, "uGain"), gain);
      }
      gl.bindVertexArray(partVAO);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    }

    function computeIdleGaze(eyeCfg) {
      var idleAmt = 1.0 - smoothstep(0.05, 0.25, Math.hypot(state.rawMouseX, state.rawMouseY));
      var t = state.time;
      var gx = state.gazeMouseX * eyeCfg.gazeMaxX * settings.parallax + Math.sin(t * 0.41) * 1.45 * idleAmt;
      var gy = state.gazeMouseY * eyeCfg.gazeMaxY * settings.parallax + Math.cos(t * 0.53) * 0.65 * idleAmt;
      return [clamp(gx, -eyeCfg.gazeMaxX, eyeCfg.gazeMaxX) / REF_W, clamp(gy, -eyeCfg.gazeMaxY, eyeCfg.gazeMaxY) / REF_H];
    }

    function renderDemonRealm(tf, mExcl) {
      var t = state.time, piv = RIG.pivots.demon, eyeCfg = RIG.eyes.demon;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fboDemon.fbo);
      gl.viewport(0, 0, viewW, viewH);
      gl.disable(gl.BLEND);

      // 1. Background
      gl.useProgram(progBgDemon);
      setFormTransform(progBgDemon, tf);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texD.bgClean);
      gl.uniform1i(gl.getUniformLocation(progBgDemon, "uBgTex"), 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texD.bgDepth);
      gl.uniform1i(gl.getUniformLocation(progBgDemon, "uDepthTex"), 1);
      gl.uniform2f(gl.getUniformLocation(progBgDemon, "uCamOffsetUV"), state.camPxX / REF_W, state.camPxY / REF_H);
      gl.uniform2f(gl.getUniformLocation(progBgDemon, "uDepthDispUV"), (state.camMouseX * RIG.motion.bgDepthDispX * settings.parallax) / REF_W, (state.camMouseY * RIG.motion.bgDepthDispY * settings.parallax) / REF_H);
      gl.uniform1f(gl.getUniformLocation(progBgDemon, "uTime"), t);
      gl.uniform1f(gl.getUniformLocation(progBgDemon, "uLightStrength"), settings.lighting);
      gl.uniform1f(gl.getUniformLocation(progBgDemon, "uCandleFlicker"), state.candleFlicker);
      gl.bindVertexArray(quadVAO);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      // 2. Demon tail (ember dissolve on morph)
      deformTail(meshD.tailBack, state, piv, t); uploadMeshPositions(gl, meshD.tailBack);
      drawMesh(progDissolve, meshD.tailBack, texD.tailBack, tf, function (p) {
        gl.uniform1f(gl.getUniformLocation(p, "uDissolve"), mExcl);
        gl.uniform1f(gl.getUniformLocation(p, "uTime"), t);
        gl.uniform1f(gl.getUniformLocation(p, "uStyle"), 0.0);
        gl.uniform1f(gl.getUniformLocation(p, "uScale"), 10.5);
      });

      // 3. Back hair
      deformBackHair(meshD.hairBack, state, piv, t, 0.0); uploadMeshPositions(gl, meshD.hairBack);
      drawMesh(progHairDemon, meshD.hairBack, texD.hairBack, tf, function (p) {
        gl.uniform1f(gl.getUniformLocation(p, "uTime"), t);
        gl.uniform1f(gl.getUniformLocation(p, "uLightStrength"), settings.lighting);
        gl.uniform1f(gl.getUniformLocation(p, "uCandleFlicker"), state.candleFlicker);
        gl.uniform1f(gl.getUniformLocation(p, "uRimBias"), 0.85);
      });

      // 4. Torso
      deformTorso(meshD.torso, state, piv, t, false); uploadMeshPositions(gl, meshD.torso);
      drawMesh(progTorso, meshD.torso, texD.torso, tf, function (p) {
        gl.uniform2f(gl.getUniformLocation(p, "uChinBaseUV"), piv.headNeck[0] / REF_W, piv.chinY / REF_H);
        gl.uniform2f(gl.getUniformLocation(p, "uChinDeltaUV"), (state.headPxX - state.torsoPxX) / REF_W, (state.headPxY - state.torsoPxY) / REF_H);
        gl.uniform3f(gl.getUniformLocation(p, "uShadowTint"), 0.72, 0.62, 0.78);
        gl.uniform1f(gl.getUniformLocation(p, "uCandleBounce"), 0.055 + 0.032 * state.candleFlicker);
        gl.uniform1f(gl.getUniformLocation(p, "uLightStrength"), settings.lighting);
      });

      // 5. Ribbon & sculpted silver bell (weighted pendulum)
      deformBellRibbon(meshD.ribbonBell, state, piv, t); uploadMeshPositions(gl, meshD.ribbonBell);
      drawMesh(progLayer, meshD.ribbonBell, texD.ribbonBell, tf);

      // 6. Rigid ember-dissolving horns (seated naturally BEHIND hair bangs & side locks)
      deformHorns(meshD.horns, state, piv); uploadMeshPositions(gl, meshD.horns);
      drawMesh(progDissolve, meshD.horns, texD.horns, tf, function (p) {
        gl.uniform1f(gl.getUniformLocation(p, "uDissolve"), mExcl);
        gl.uniform1f(gl.getUniformLocation(p, "uTime"), t);
        gl.uniform1f(gl.getUniformLocation(p, "uStyle"), 0.0);
        gl.uniform1f(gl.getUniformLocation(p, "uScale"), 12.0);
      });

      // 7. Head + 5-layer optical-flow blink
      deformHead(meshD.head, state, piv); uploadMeshPositions(gl, meshD.head);
      var gazeD = computeIdleGaze(eyeCfg);
      gl.useProgram(progHeadDemon);
      setFormTransform(progHeadDemon, tf);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texD.headOpen); gl.uniform1i(gl.getUniformLocation(progHeadDemon, "uHeadOpen"), 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texD.headSclera); gl.uniform1i(gl.getUniformLocation(progHeadDemon, "uHeadSclera"), 1);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, texD.eyesIris); gl.uniform1i(gl.getUniformLocation(progHeadDemon, "uEyesIris"), 2);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, texD.headBlinkHalf); gl.uniform1i(gl.getUniformLocation(progHeadDemon, "uBlinkHalf"), 3);
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, texD.headBlinkClosed); gl.uniform1i(gl.getUniformLocation(progHeadDemon, "uBlinkClosed"), 4);
      gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, texD.eyeMask); gl.uniform1i(gl.getUniformLocation(progHeadDemon, "uEyeMask"), 5);
      gl.uniform2f(gl.getUniformLocation(progHeadDemon, "uGazeUV"), gazeD[0], gazeD[1]);
      gl.uniform1f(gl.getUniformLocation(progHeadDemon, "uBlink"), state.blink);
      gl.uniform1f(gl.getUniformLocation(progHeadDemon, "uTime"), t);
      gl.uniform1f(gl.getUniformLocation(progHeadDemon, "uLightStrength"), settings.lighting);
      gl.uniform1f(gl.getUniformLocation(progHeadDemon, "uCandleFlicker"), state.candleFlicker);
      gl.bindVertexArray(meshD.head.vao);
      gl.drawElements(gl.TRIANGLES, meshD.head.indexCount, gl.UNSIGNED_SHORT, 0);

      // 7. Dynamic hair-on-face cast shadow
      gl.useProgram(progHeadShadow);
      setFormTransform(progHeadShadow, tf);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texD.headOpen); gl.uniform1i(gl.getUniformLocation(progHeadShadow, "uHeadOpen"), 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texD.hairBangs); gl.uniform1i(gl.getUniformLocation(progHeadShadow, "uHairBangs"), 1);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, texD.hairSideLeft); gl.uniform1i(gl.getUniformLocation(progHeadShadow, "uHairLeft"), 2);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, texD.hairSideRight); gl.uniform1i(gl.getUniformLocation(progHeadShadow, "uHairRight"), 3);
      gl.uniform2f(gl.getUniformLocation(progHeadShadow, "uBangsOffUV"), state.bangsSpring.x / REF_W, state.bangsSpring.y / REF_H);
      gl.uniform2f(gl.getUniformLocation(progHeadShadow, "uLeftOffUV"), state.hairLeftSpring.x / REF_W, state.hairLeftSpring.y / REF_H);
      gl.uniform2f(gl.getUniformLocation(progHeadShadow, "uRightOffUV"), state.hairRightSpring.x / REF_W, state.hairRightSpring.y / REF_H);
      gl.uniform3f(gl.getUniformLocation(progHeadShadow, "uTint"), 0.36, 0.22, 0.36);
      gl.bindVertexArray(meshD.head.vao);
      gl.drawElements(gl.TRIANGLES, meshD.head.indexCount, gl.UNSIGNED_SHORT, 0);

      // 9. Front hair
      deformSideHair(meshD.hairSideLeft, state, piv, piv.hairLeftRoot, state.hairLeftSpring, 8.0, t, 0.2, false, true);
      uploadMeshPositions(gl, meshD.hairSideLeft);
      drawMesh(progHairDemon, meshD.hairSideLeft, texD.hairSideLeft, tf, function (p) {
        gl.uniform1f(gl.getUniformLocation(p, "uTime"), t);
        gl.uniform1f(gl.getUniformLocation(p, "uLightStrength"), settings.lighting);
        gl.uniform1f(gl.getUniformLocation(p, "uCandleFlicker"), state.candleFlicker);
        gl.uniform1f(gl.getUniformLocation(p, "uRimBias"), 0.95);
      });

      deformSideHair(meshD.hairSideRight, state, piv, piv.hairRightRoot, state.hairRightSpring, 8.0, t, 1.4, false, false);
      uploadMeshPositions(gl, meshD.hairSideRight);
      drawMesh(progHairDemon, meshD.hairSideRight, texD.hairSideRight, tf, function (p) {
        gl.uniform1f(gl.getUniformLocation(p, "uTime"), t);
        gl.uniform1f(gl.getUniformLocation(p, "uLightStrength"), settings.lighting);
        gl.uniform1f(gl.getUniformLocation(p, "uCandleFlicker"), state.candleFlicker);
        gl.uniform1f(gl.getUniformLocation(p, "uRimBias"), 1.0);
      });

      deformBangs(meshD.hairBangs, state, piv, t, 0.0); uploadMeshPositions(gl, meshD.hairBangs);
      drawMesh(progHairDemon, meshD.hairBangs, texD.hairBangs, tf, function (p) {
        gl.uniform1f(gl.getUniformLocation(p, "uTime"), t);
        gl.uniform1f(gl.getUniformLocation(p, "uLightStrength"), settings.lighting);
        gl.uniform1f(gl.getUniformLocation(p, "uCandleFlicker"), state.candleFlicker);
        gl.uniform1f(gl.getUniformLocation(p, "uRimBias"), 0.72);
      });

      // 10. Foreground flickering candles (strong near-camera parallax + ember dissolve)
      deformFgCandles(meshD.fgCandles, state, t); uploadMeshPositions(gl, meshD.fgCandles);
      drawMesh(progCandles, meshD.fgCandles, texD.fgCandles, tf, function (p) {
        gl.uniform1f(gl.getUniformLocation(p, "uTime"), t);
        gl.uniform1f(gl.getUniformLocation(p, "uCandleFlicker"), state.candleFlicker);
        gl.uniform1f(gl.getUniformLocation(p, "uLightStrength"), settings.lighting);
        gl.uniform1f(gl.getUniformLocation(p, "uDissolve"), mExcl);
      });

      // 10. Demon Particles (amber sparks + dark crimson ash + foreground bokeh)
      drawParticles(parts.demonDust, true, null, [1.0, 0.74, 0.44], tf, piv.faceCenter, 195, 175, 1.0);
      drawParticles(parts.demonMid, false, texD.fxAtlas, null, tf, piv.faceCenter, 220, 195, 1.08);
      drawParticles(parts.demonBokeh, false, texD.fxBokehAtlas, null, tf, piv.faceCenter, 270, 235, 1.05);
    }

    function renderHumanRealm(tf, mRoses) {
      var t = state.time, piv = RIG.pivots.human, eyeCfg = RIG.eyes.human;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fboHuman.fbo);
      gl.viewport(0, 0, viewW, viewH);
      gl.disable(gl.BLEND);

      // 1. Background
      gl.useProgram(progBgHuman);
      setFormTransform(progBgHuman, tf);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texH.bgClean);
      gl.uniform1i(gl.getUniformLocation(progBgHuman, "uBgTex"), 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texH.bgDepth);
      gl.uniform1i(gl.getUniformLocation(progBgHuman, "uDepthTex"), 1);
      gl.uniform2f(gl.getUniformLocation(progBgHuman, "uCamOffsetUV"), state.camPxX / REF_W, state.camPxY / REF_H);
      gl.uniform2f(gl.getUniformLocation(progBgHuman, "uDepthDispUV"), (state.camMouseX * RIG.motion.bgDepthDispX * settings.parallax) / REF_W, (state.camMouseY * RIG.motion.bgDepthDispY * settings.parallax) / REF_H);
      gl.uniform1f(gl.getUniformLocation(progBgHuman, "uTime"), t);
      gl.uniform1f(gl.getUniformLocation(progBgHuman, "uLightStrength"), settings.lighting);
      gl.bindVertexArray(quadVAO);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      // 2. Decoupled swaying white roses & sunlit ivy
      deformRosesIvy(meshH.bgRosesIvy, state, t); uploadMeshPositions(gl, meshH.bgRosesIvy);
      drawMesh(progDissolve, meshH.bgRosesIvy, texH.bgRosesIvy, tf, function (p) {
        gl.uniform1f(gl.getUniformLocation(p, "uDissolve"), mRoses);
        gl.uniform1f(gl.getUniformLocation(p, "uTime"), t);
        gl.uniform1f(gl.getUniformLocation(p, "uStyle"), 1.0);
        gl.uniform1f(gl.getUniformLocation(p, "uScale"), 9.5);
      });

      // 3. Back hair
      deformBackHair(meshH.hairBack, state, piv, t, 0.45); uploadMeshPositions(gl, meshH.hairBack);
      drawMesh(progHairHuman, meshH.hairBack, texH.hairBack, tf, function (p) {
        gl.uniform1f(gl.getUniformLocation(p, "uTime"), t);
        gl.uniform1f(gl.getUniformLocation(p, "uLightStrength"), settings.lighting);
        gl.uniform1f(gl.getUniformLocation(p, "uRimBias"), 0.85);
      });

      // 4. Torso
      deformTorso(meshH.torso, state, piv, t, true); uploadMeshPositions(gl, meshH.torso);
      drawMesh(progTorso, meshH.torso, texH.torso, tf, function (p) {
        gl.uniform2f(gl.getUniformLocation(p, "uChinBaseUV"), piv.headNeck[0] / REF_W, piv.chinY / REF_H);
        gl.uniform2f(gl.getUniformLocation(p, "uChinDeltaUV"), (state.headPxX - state.torsoPxX) / REF_W, (state.headPxY - state.torsoPxY) / REF_H);
        gl.uniform3f(gl.getUniformLocation(p, "uShadowTint"), 0.90, 0.78, 0.76);
        gl.uniform1f(gl.getUniformLocation(p, "uCandleBounce"), 0.0);
        gl.uniform1f(gl.getUniformLocation(p, "uLightStrength"), settings.lighting);
      });

      // 5. Diamond brooch bow & teardrop choker pendant (prismatic glint)
      deformJewelryBow(meshH.jewelryBow, state, piv, t); uploadMeshPositions(gl, meshH.jewelryBow);
      drawMesh(progJewelry, meshH.jewelryBow, texH.jewelryBow, tf, function (p) {
        gl.uniform1f(gl.getUniformLocation(p, "uTime"), t);
        gl.uniform1f(gl.getUniformLocation(p, "uLightStrength"), settings.lighting);
      });

      // 6. Head + 5-layer optical-flow blink
      deformHead(meshH.head, state, piv); uploadMeshPositions(gl, meshH.head);
      var gazeH = computeIdleGaze(eyeCfg);
      gl.useProgram(progHeadHuman);
      setFormTransform(progHeadHuman, tf);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texH.headOpen); gl.uniform1i(gl.getUniformLocation(progHeadHuman, "uHeadOpen"), 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texH.headSclera); gl.uniform1i(gl.getUniformLocation(progHeadHuman, "uHeadSclera"), 1);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, texH.eyesIris); gl.uniform1i(gl.getUniformLocation(progHeadHuman, "uEyesIris"), 2);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, texH.headBlinkHalf); gl.uniform1i(gl.getUniformLocation(progHeadHuman, "uBlinkHalf"), 3);
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, texH.headBlinkClosed); gl.uniform1i(gl.getUniformLocation(progHeadHuman, "uBlinkClosed"), 4);
      gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, texH.eyeMask); gl.uniform1i(gl.getUniformLocation(progHeadHuman, "uEyeMask"), 5);
      gl.uniform2f(gl.getUniformLocation(progHeadHuman, "uGazeUV"), gazeH[0], gazeH[1]);
      gl.uniform1f(gl.getUniformLocation(progHeadHuman, "uBlink"), state.blink);
      gl.uniform1f(gl.getUniformLocation(progHeadHuman, "uTime"), t);
      gl.uniform1f(gl.getUniformLocation(progHeadHuman, "uLightStrength"), settings.lighting);
      gl.uniform1f(gl.getUniformLocation(progHeadHuman, "uCandleFlicker"), 0.0);
      gl.bindVertexArray(meshH.head.vao);
      gl.drawElements(gl.TRIANGLES, meshH.head.indexCount, gl.UNSIGNED_SHORT, 0);

      // 7. Dynamic hair-on-face cast shadow
      gl.useProgram(progHeadShadow);
      setFormTransform(progHeadShadow, tf);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texH.headOpen); gl.uniform1i(gl.getUniformLocation(progHeadShadow, "uHeadOpen"), 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texH.hairBangs); gl.uniform1i(gl.getUniformLocation(progHeadShadow, "uHairBangs"), 1);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, texH.hairSideLeft); gl.uniform1i(gl.getUniformLocation(progHeadShadow, "uHairLeft"), 2);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, texH.hairSideRight); gl.uniform1i(gl.getUniformLocation(progHeadShadow, "uHairRight"), 3);
      gl.uniform2f(gl.getUniformLocation(progHeadShadow, "uBangsOffUV"), state.bangsSpring.x / REF_W, state.bangsSpring.y / REF_H);
      gl.uniform2f(gl.getUniformLocation(progHeadShadow, "uLeftOffUV"), state.hairLeftSpring.x / REF_W, state.hairLeftSpring.y / REF_H);
      gl.uniform2f(gl.getUniformLocation(progHeadShadow, "uRightOffUV"), state.hairRightSpring.x / REF_W, state.hairRightSpring.y / REF_H);
      gl.uniform3f(gl.getUniformLocation(progHeadShadow, "uTint"), 0.68, 0.44, 0.46);
      gl.bindVertexArray(meshH.head.vao);
      gl.drawElements(gl.TRIANGLES, meshH.head.indexCount, gl.UNSIGNED_SHORT, 0);

      // 8. Front hair
      deformSideHair(meshH.hairSideLeft, state, piv, piv.hairLeftRoot, state.hairLeftSpring, 8.0, t, 0.5, false, false);
      uploadMeshPositions(gl, meshH.hairSideLeft);
      drawMesh(progHairHuman, meshH.hairSideLeft, texH.hairSideLeft, tf, function (p) {
        gl.uniform1f(gl.getUniformLocation(p, "uTime"), t);
        gl.uniform1f(gl.getUniformLocation(p, "uLightStrength"), settings.lighting);
        gl.uniform1f(gl.getUniformLocation(p, "uRimBias"), 1.0);
      });

      deformSideHair(meshH.hairSideRight, state, piv, piv.hairRightRoot, state.hairRightSpring, 8.5, t, 1.8, true, true);
      uploadMeshPositions(gl, meshH.hairSideRight);
      drawMesh(progHairHuman, meshH.hairSideRight, texH.hairSideRight, tf, function (p) {
        gl.uniform1f(gl.getUniformLocation(p, "uTime"), t);
        gl.uniform1f(gl.getUniformLocation(p, "uLightStrength"), settings.lighting);
        gl.uniform1f(gl.getUniformLocation(p, "uRimBias"), 0.80);
      });

      deformBangs(meshH.hairBangs, state, piv, t, 0.35); uploadMeshPositions(gl, meshH.hairBangs);
      drawMesh(progHairHuman, meshH.hairBangs, texH.hairBangs, tf, function (p) {
        gl.uniform1f(gl.getUniformLocation(p, "uTime"), t);
        gl.uniform1f(gl.getUniformLocation(p, "uLightStrength"), settings.lighting);
        gl.uniform1f(gl.getUniformLocation(p, "uRimBias"), 0.85);
      });

      // 9. Dream Particles (golden pollen + ivory/blush rose petals + creamy bokeh)
      drawParticles(parts.humanDust, true, null, [1.0, 0.94, 0.78], tf, piv.faceCenter, 195, 175, 1.0);
      drawParticles(parts.humanMid, false, texH.fxAtlas, null, tf, piv.faceCenter, 225, 200, 1.02);
      drawParticles(parts.humanBokeh, false, texH.fxBokehAtlas, null, tf, piv.faceCenter, 280, 240, 1.0);
    }

    function renderFrame() {
      var isLens = settings.transitionMode === 1;
      var dolly = isLens ? 0.5 : smoothstep(0.0, 1.0, state.morph);

      var tfDemon = {
        scale: mix(1.0, ALIGN.scale, dolly),
        rot: mix(0.0, ALIGN.rotRad, dolly),
        center: ALIGN.dCenter,
        shift: [(ALIGN.hCenter[0] - ALIGN.dCenter[0]) * dolly, (ALIGN.hCenter[1] - ALIGN.dCenter[1]) * dolly]
      };
      var tfHuman = {
        scale: mix(1.0 / ALIGN.scale, 1.0, dolly),
        rot: mix(-ALIGN.rotRad, 0.0, dolly),
        center: ALIGN.hCenter,
        shift: [(ALIGN.dCenter[0] - ALIGN.hCenter[0]) * (1.0 - dolly), (ALIGN.dCenter[1] - ALIGN.hCenter[1]) * (1.0 - dolly)]
      };

      // Staggered dissolve for Demon exclusives (horns, tail, candles) and Dream roses/ivy
      var mExcl = isLens ? 0.0 : smoothstep(0.05, 0.58, state.morph);
      var mRoses = isLens ? 0.0 : (1.0 - smoothstep(0.28, 0.86, state.morph));

      // Smart skip: only render active FBOs!
      if (isLens || state.morph < 0.999) {
        renderDemonRealm(tfDemon, mExcl);
      }
      if (isLens || state.morph > 0.001) {
        renderHumanRealm(tfHuman, mRoses);
      }

      // Master composite to screen
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, viewW, viewH);
      gl.disable(gl.BLEND);
      gl.useProgram(progDualPost);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, fboDemon.tex); gl.uniform1i(gl.getUniformLocation(progDualPost, "uDemonTex"), 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, fboHuman.tex); gl.uniform1i(gl.getUniformLocation(progDualPost, "uHumanTex"), 1);
      gl.uniform2f(gl.getUniformLocation(progDualPost, "uTexel"), 1.0 / viewW, 1.0 / viewH);
      gl.uniform1f(gl.getUniformLocation(progDualPost, "uTime"), state.time);
      gl.uniform1f(gl.getUniformLocation(progDualPost, "uMorph"), state.morph);
      gl.uniform1f(gl.getUniformLocation(progDualPost, "uMorphDir"), state.morphDir);
      gl.uniform1f(gl.getUniformLocation(progDualPost, "uLensMode"), isLens ? 1.0 : 0.0);
      gl.uniform1f(gl.getUniformLocation(progDualPost, "uLensInvert"), state.lensInvert);
      gl.uniform2f(gl.getUniformLocation(progDualPost, "uLensCenter"), state.lensCenterX, state.lensCenterY);
      gl.uniform1f(gl.getUniformLocation(progDualPost, "uLensRadius"), 0.285);
      gl.uniform1f(gl.getUniformLocation(progDualPost, "uLightStrength"), settings.lighting);
      gl.uniform1f(gl.getUniformLocation(progDualPost, "uCandleFlicker"), state.candleFlicker);
      gl.uniform1f(gl.getUniformLocation(progDualPost, "uCamMouseX"), state.camMouseX);
      gl.bindVertexArray(quadVAO);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    // Live interactive listeners
    var pointerX = 0, pointerY = 0;
    window.addEventListener("pointermove", function (e) {
      pointerX = clamp((e.clientX / Math.max(1, window.innerWidth)) * 2.0 - 1.0, -1.0, 1.0);
      pointerY = clamp((e.clientY / Math.max(1, window.innerHeight)) * 2.0 - 1.0, -1.0, 1.0);
    });
    window.addEventListener("pointerleave", function () { pointerX = 0; pointerY = 0; });
    canvas.addEventListener("click", function () {
      if (settings.transitionMode === 0) triggerMorph();
      else if (settings.transitionMode === 1) state.lensInvert = state.lensInvert < 0.5 ? 1.0 : 0.0;
    });
    window.addEventListener("keydown", function (e) {
      if (e.code === "Space" && !isCaptureMode) {
        if (settings.transitionMode === 0) triggerMorph();
        else if (settings.transitionMode === 1) state.lensInvert = state.lensInvert < 0.5 ? 1.0 : 0.0;
      }
    });

    // Steam Wallpaper Engine property listener
    global.wallpaperPropertyListener = {
      applyUserProperties: function (props) {
        if (props.transition_mode !== undefined) {
          settings.transitionMode = parseInt(props.transition_mode.value, 10) || 0;
        }
        if (props.cycle_interval !== undefined) settings.cycleInterval = Number(props.cycle_interval.value) || 14;
        if (props.morph_speed !== undefined) settings.morphSpeed = (Number(props.morph_speed.value) || 100) / 100.0;
        if (props.blink_on_switch !== undefined) settings.blinkOnSwitch = !!props.blink_on_switch.value;
        if (props.parallax !== undefined) settings.parallax = (Number(props.parallax.value) || 0) / 100.0;
        if (props.wind !== undefined) settings.wind = (Number(props.wind.value) || 0) / 100.0;
        if (props.lighting !== undefined) settings.lighting = (Number(props.lighting.value) || 0) / 100.0;
        if (props.particles !== undefined) settings.particles = (Number(props.particles.value) || 0) / 100.0;
        if (props.fpslimit !== undefined) settings.fpsLimit = parseInt(props.fpslimit.value, 10) || 60;
      }
    };

    // Deterministic capture hooks for capture_demo.mjs
    global.__captureStep = function (dt, mx, my, opts) {
      stepSimulation(dt, mx, my, opts);
      renderFrame();
    };
    var captureReadBuf = null;
    global.__captureStepAndPost = async function (dt, mx, my, opts, url) {
      stepSimulation(dt, mx, my, opts);
      renderFrame();
      var needed = viewW * viewH * 4;
      if (!captureReadBuf || captureReadBuf.length !== needed) {
        captureReadBuf = new Uint8Array(needed);
      }
      gl.readPixels(0, 0, viewW, viewH, gl.RGBA, gl.UNSIGNED_BYTE, captureReadBuf);
      var r = await fetch(url, { method: "POST", body: captureReadBuf });
      if (!r.ok) throw new Error("Frame upload failed: " + r.status);
      return true;
    };

    if (!isCaptureMode) {
      var lastTs = performance.now();
      var paused = false;
      document.addEventListener("visibilitychange", function () {
        paused = document.hidden;
        if (!paused) lastTs = performance.now();
      });
      function tick(now) {
        requestAnimationFrame(tick);
        if (paused) return;
        var minInterval = 1000.0 / settings.fpsLimit;
        var elapsed = now - lastTs;
        if (elapsed < minInterval - 1.5) return;
        var dt = Math.min(elapsed / 1000.0, 0.05);
        lastTs = now;
        stepSimulation(dt, pointerX, pointerY, null);
        renderFrame();
      }
      stepSimulation(0.016, 0, 0, null);
      renderFrame();
      requestAnimationFrame(tick);
    } else {
      stepSimulation(0.016, 0, 0, null);
      renderFrame();
    }

    return true;
  }

  global.__captureReady = boot().catch(function (err) {
    console.error("Boot failed:", err);
    return false;
  });
})(window);
