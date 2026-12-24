/* ============================================================================
 * 《冬至双卷 · 卷二》2.5D Dual-Form Interactive Engine (V2 Flagship)
 *   C1: 晴雪正午 (White-painted Taisho/Showa glass snowroom, leafless red spider lily bud)
 *   C2: 退稿残纸 (85% bleached graphite draft, shattered bell jar, live blue-sky shards)
 *
 * V2 Highlights:
 * - Zero-smear top framing (overscan 1.034, headroomPx -4.0) + gentle ahoge tuck (full loop!)
 * - Trimmed C1 cat ears + softened duplicate hair-back outlines + unified wave phase
 * - Monotonic tail phase integrator & shared ear scale (ZERO cross-form lag/ghosting)
 * - Compressed Voronoi wavefront + pre-shatter desaturation lead-in (zero purple tail lag!)
 * - C2 stillness vs. live flowing C1 blue-sky glass shards contrast
 * - Hand-drawn bell-jar spiderweb cracks (c_prop_cloche_cracks, radial Screen reveal)
 * - UV-welded draft annotations (c_prop_draft_annotations, Multiply on same tornDrafts mesh)
 * - Vulnerable dissociation micro-expression (c2_head_vulnerable_dissoc) on calm eye-gaze refocus
 * - Physical archive paper tag (c_prop_archive_label, ARCHIVED <-> red-struck DEPRECATED)
 * - Edo Kiriko Prism Cluster Lens (1 main + 2 trailing micro-splinters + face-aware feathering)
 * - 3-tap cloche fracture ritual + taskbar-safe top-right capsule + offline Web Audio soundscape
 * ============================================================================ */
(function (global) {
  "use strict";

  var RIG = global.WALLPAPER_RIG;
  var REF_W = RIG.width;
  var REF_H = RIG.height;
  var ALIGN = RIG.align;
  var isCaptureMode = /[?&]capture=1(?:&|$)/.test(global.location.search || "");

  // ---------------------------------------------------------------------------
  // Math & Spring Utilities
  // ---------------------------------------------------------------------------
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function smoothstep(e0, e1, x) {
    var t = clamp((x - e0) / (e1 - e0), 0.0, 1.0);
    return t * t * (3.0 - 2.0 * t);
  }
  function mix(a, b, t) { return a + (b - a) * t; }
  function expAlpha(dt, tau) { return tau <= 0.0001 ? 1.0 : 1.0 - Math.exp(-dt / tau); }
  function createSpring(k, d) { return { x: 0, y: 0, vx: 0, vy: 0, k: k, d: d }; }
  function stepSpring(s, tx, ty, dt) {
    var ax = (tx - s.x) * s.k - s.vx * s.d;
    var ay = (ty - s.y) * s.k - s.vy * s.d;
    s.vx += ax * dt; s.vy += ay * dt;
    s.x += s.vx * dt; s.y += s.vy * dt;
  }
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function compileShader(gl, type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      throw new Error("Shader compile error:\n" + gl.getShaderInfoLog(s));
    }
    return s;
  }
  function createProgram(gl, vsSrc, fsSrc) {
    var p = gl.createProgram();
    var vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
    var fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    gl.attachShader(p, vs); gl.attachShader(p, fs);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error("Program link error:\n" + gl.getProgramInfoLog(p));
    }
    gl.deleteShader(vs); gl.deleteShader(fs);
    return p;
  }
  function loadTexture(gl, url) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      if (global.location.protocol !== "file:") img.crossOrigin = "anonymous";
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
      img.onerror = function () { reject(new Error("Failed to load: " + url)); };
      img.src = url;
    });
  }
  function createRenderTarget(gl, w, h) {
    var tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    var fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fbo: fbo, tex: tex, w: w, h: h };
  }

  function createArtMesh(gl, cfg) {
    var x0 = cfg.bbox[0], y0 = cfg.bbox[1], x1 = cfg.bbox[2], y1 = cfg.bbox[3];
    var cols = cfg.cols, rows = cfg.rows;
    var vCount = (cols + 1) * (rows + 1);
    var basePos = new Float32Array(vCount * 2);
    var defPos = new Float32Array(vCount * 2);
    var uvs = new Float32Array(vCount * 2);
    var ptr = 0;
    for (var r = 0; r <= rows; r++) {
      var py = y0 + (y1 - y0) * (r / rows);
      for (var c = 0; c <= cols; c++) {
        var px = x0 + (x1 - x0) * (c / cols);
        basePos[ptr * 2] = px; basePos[ptr * 2 + 1] = py;
        defPos[ptr * 2] = px; defPos[ptr * 2 + 1] = py;
        uvs[ptr * 2] = px / REF_W; uvs[ptr * 2 + 1] = py / REF_H;
        ptr++;
      }
    }
    var indices = new Uint16Array(cols * rows * 6), ip = 0;
    for (var ri = 0; ri < rows; ri++) {
      for (var ci = 0; ci < cols; ci++) {
        var a = ri * (cols + 1) + ci, b = a + 1, d = a + (cols + 1), e = d + 1;
        indices[ip++] = a; indices[ip++] = d; indices[ip++] = b;
        indices[ip++] = b; indices[ip++] = d; indices[ip++] = e;
      }
    }
    var vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    var posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, defPos, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    var uvBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
    gl.bufferData(gl.ARRAY_BUFFER, uvs, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
    var idxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao: vao, posBuf: posBuf, basePos: basePos, defPos: defPos, vCount: vCount, indexCount: indices.length };
  }

  function createRectMesh(gl, x0, y0, x1, y1) {
    var basePos = new Float32Array([x0, y0, x1, y0, x0, y1, x1, y1]);
    var defPos = new Float32Array(basePos);
    var uvs = new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]);
    var indices = new Uint16Array([0, 2, 1, 1, 2, 3]);
    var vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    var posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, defPos, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    var uvBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
    gl.bufferData(gl.ARRAY_BUFFER, uvs, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
    var idxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao: vao, posBuf: posBuf, basePos: basePos, defPos: defPos, vCount: 4, indexCount: 6 };
  }

  function uploadMeshPositions(gl, mesh) {
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.posBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, mesh.defPos);
  }

  function tableEdgeY(x) {
    if (x < 680) return 876.0;
    if (x < 1050) return 880.0;
    if (x < 1380) return 884.0;
    return 889.0 + (x - 1380.0) * 0.05;
  }

  // ---------------------------------------------------------------------------
  // GLSL Shared Noise & Voronoi
  // ---------------------------------------------------------------------------
  var GLSL_NOISE_VORONOI = `
    float hash21(vec2 p) {
      p = fract(p * vec2(234.34, 435.345));
      p += dot(p, p + 34.23);
      return fract(p.x * p.y);
    }
    vec2 hash22(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.xx + p3.yz) * p3.zy);
    }
    float valueNoise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
                 mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
    }
    float fbm(vec2 p) {
      float v = 0.0, a = 0.5;
      for (int i = 0; i < 4; i++) { v += a * valueNoise(p); p *= 2.03; a *= 0.5; }
      return v;
    }
    vec4 voronoi(vec2 x) {
      vec2 n = floor(x), f = fract(x);
      vec2 mg, mr;
      float md = 8.0;
      for (int j = -1; j <= 1; j++) {
        for (int i = -1; i <= 1; i++) {
          vec2 g = vec2(float(i), float(j));
          vec2 o = 0.12 + 0.76 * hash22(n + g);
          vec2 r = g + o - f;
          float d = dot(r, r);
          if (d < md) { md = d; mr = r; mg = g; }
        }
      }
      md = 8.0;
      for (int j = -2; j <= 2; j++) {
        for (int i = -2; i <= 2; i++) {
          vec2 g = mg + vec2(float(i), float(j));
          vec2 o = 0.12 + 0.76 * hash22(n + g);
          vec2 r = g + o - f;
          if (dot(mr - r, mr - r) > 0.00001) {
            md = min(md, dot(0.5 * (mr + r), normalize(r - mr)));
          }
        }
      }
      vec2 id = n + mg;
      return vec4(md, hash21(id + 13.7), id);
    }
  `;

  // ---------------------------------------------------------------------------
  // Vertex Shaders (Zero-smear top-anchored uViewOffsetY)
  // ---------------------------------------------------------------------------
  var VS_MESH = `#version 300 es
    precision highp float;
    layout(location = 0) in vec2 aPixelPos;
    layout(location = 1) in vec2 aUV;
    uniform vec2 uRefSize;
    uniform vec2 uViewScale;
    uniform float uViewOffsetY;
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
      gl_Position = vec4(ndc.x * uViewScale.x, ndc.y * uViewScale.y + uViewOffsetY, 0.0, 1.0);
      vUV = aUV;
    }
  `;

  var VS_BG = `#version 300 es
    precision highp float;
    layout(location = 0) in vec2 aPos;
    uniform vec2 uRefSize;
    uniform vec2 uViewScale;
    uniform float uViewOffsetY;
    uniform float uFormScale;
    uniform float uFormRot;
    uniform vec2 uFormCenter;
    uniform vec2 uFormShift;
    out vec2 vUV;
    void main() {
      vec2 refNdc = vec2(aPos.x / uViewScale.x, (aPos.y - uViewOffsetY) / uViewScale.y);
      vec2 q = vec2((refNdc.x * 0.5 + 0.5) * uRefSize.x, (0.5 - refNdc.y * 0.5) * uRefSize.y);
      vec2 rel = q - uFormShift - uFormCenter;
      float c = cos(-uFormRot), s = sin(-uFormRot);
      vec2 rot = vec2(rel.x * c - rel.y * s, rel.x * s + rel.y * c);
      vUV = (uFormCenter + rot / uFormScale) / uRefSize;
      gl_Position = vec4(aPos, 0.0, 1.0);
    }
  `;

  var VS_FULLSCREEN = `#version 300 es
    precision highp float;
    layout(location = 0) in vec2 aPos;
    out vec2 vUV;
    void main() { vUV = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }
  `;

  // ---------------------------------------------------------------------------
  // Fragment Shaders
  // ---------------------------------------------------------------------------
  var FS_BG_C1 = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uBgTex;
    uniform sampler2D uDepthTex;
    uniform vec2 uCamOffsetUV;
    uniform vec2 uDepthDispUV;
    uniform float uTime;
    uniform float uLightStrength;
    uniform float uNoonCool;
    out vec4 fragColor;
    void main() {
      vec2 baseUV = vUV + uCamOffsetUV;
      float d = texture(uDepthTex, clamp(baseUV, 0.001, 0.999)).r;
      vec2 dispUV = baseUV - uDepthDispUV * d;
      vec3 col = texture(uBgTex, clamp(dispUV, 0.001, 0.999)).rgb;

      float farMask = 1.0 - smoothstep(0.26, 0.62, d);
      float skyWave = 0.5 + 0.5 * sin(dispUV.x * 5.0 - uTime * 0.24 + cos(dispUV.y * 3.8 + uTime * 0.16));
      float winGlow = farMask * (0.045 + 0.032 * skyWave) * uLightStrength * (1.0 - uNoonCool * 0.5);
      col = 1.0 - (1.0 - col) * (1.0 - vec3(0.88, 0.95, 1.0) * winGlow);

      vec2 sunWall = (dispUV - vec2(0.92, 0.34)) * vec2(1.4, 1.1);
      float wallWarm = exp(-dot(sunWall, sunWall) * 2.5) * 0.06 * (0.85 + 0.15 * sin(uTime * 0.5)) * uLightStrength * (1.0 - uNoonCool * 0.7);
      col = 1.0 - (1.0 - col) * (1.0 - vec3(1.0, 0.96, 0.88) * wallWarm);

      // Stage 1/2 subtle draft cooling before shattering
      if (uNoonCool > 0.001) {
        float lum = dot(col, vec3(0.299, 0.587, 0.114));
        col = mix(col, mix(col, vec3(lum * 1.02), 0.38) * vec3(0.95, 0.96, 1.0), uNoonCool * 0.55);
      }
      fragColor = vec4(col, 1.0);
    }
  `;

  var FS_BG_C2 = `#version 300 es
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

      float farMask = 1.0 - smoothstep(0.24, 0.62, d);
      float mist = 0.5 + 0.5 * sin(dispUV.x * 5.0 + uTime * 0.10 + sin(dispUV.y * 3.6 - uTime * 0.08));
      col = mix(col, col * vec3(0.97, 0.97, 0.99) + vec3(0.015), farMask * mist * 0.28 * uLightStrength);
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

  var FS_LAMP = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uTex;
    uniform float uTime;
    uniform float uLightStrength;
    uniform float uDim;
    uniform float uDissolve;
    out vec4 fragColor;
    void main() {
      vec4 c = texture(uTex, vUV);
      if (c.a < 0.002) discard;
      float flicker = 1.0;
      if (uDim > 0.02 || uDissolve > 0.02) {
        float flk = sin(uTime * 36.0) * sin(uTime * 16.7);
        flicker = mix(1.0, clamp(0.45 + 0.55 * flk, 0.0, 1.0), clamp(uDim * 0.5 + uDissolve * 0.8, 0.0, 1.0));
      }
      float pulse = (0.85 + 0.15 * sin(uTime * 0.72)) * flicker * (1.0 - uDim * 0.52);
      vec2 bulb = (vUV - vec2(0.358, 0.075)) * vec2(10.0, 12.0);
      float glow = exp(-dot(bulb, bulb) * 1.4) * 0.14 * pulse * uLightStrength;
      vec3 col = 1.0 - (1.0 - c.rgb * mix(1.0, 0.82, uDim)) * (1.0 - vec3(1.0, 0.93, 0.76) * glow);
      float a = c.a * (1.0 - smoothstep(0.45, 0.98, uDissolve));
      fragColor = vec4(col, a);
    }
  `;

  // C1 Bell Jar: hand-drawn spiderweb cracks (c_prop_cloche_cracks #000000 RGB, radial Screen reveal!)
  var FS_CLOCHE = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uTex;
    uniform sampler2D uCracksTex;
    uniform float uTime;
    uniform float uLightStrength;
    uniform float uHover;
    uniform float uCrack;      // 0 = intact, 0.52 = stage 1 hairline, 1.0 = stage 2 full spiderweb
    uniform float uDissolve;
    uniform float uAudioPulse;
    out vec4 fragColor;
    ${GLSL_NOISE_VORONOI}
    void main() {
      vec4 c = texture(uTex, vUV);
      float crackRGB = dot(texture(uCracksTex, vUV).rgb, vec3(0.333));
      // Allow crisp micro-splinters just beyond dome silhouette during heavy cracks
      float a = c.a;
      if (a < 0.002 && (uCrack < 0.02 || crackRGB < 0.12)) discard;

      vec3 col = c.rgb;
      float redMask = smoothstep(0.18, 0.42, c.r - c.g) * smoothstep(0.25, 0.55, c.r);
      col = 1.0 - (1.0 - col) * (1.0 - vec3(1.0, 0.28, 0.34) * redMask * (0.06 + 0.06 * sin(uTime * 1.8) + uHover * 0.10) * uLightStrength);

      // Glass caustic sweep + gentle system-audio shimmer
      float sweep = pow(max(0.0, sin((vUV.x * 8.0 + vUV.y * 4.5) - uTime * 1.2)), 10.0);
      float glassHi = smoothstep(0.58, 0.96, dot(c.rgb, vec3(0.299, 0.587, 0.114))) * (1.0 - redMask);
      col = 1.0 - (1.0 - col) * (1.0 - vec3(0.84, 0.95, 1.0) * glassHi * (sweep * 0.16 + uHover * 0.24 + uAudioPulse * 0.22) * uLightStrength);

      // Hand-drawn Edo Kiriko spiderweb crack overlay (radially revealed from impact point!)
      float crackOutA = 0.0;
      if (uCrack > 0.01 && crackRGB > 0.015) {
        vec2 impact = vec2(0.158, 0.722);
        float dist = length((vUV - impact) * vec2(1.0, 0.85));
        float rad = uCrack * 0.28 + 0.015;
        float reveal = smoothstep(rad + 0.03, rad - 0.04, dist);
        float glow = smoothstep(0.03, 0.62, crackRGB) * reveal * clamp(uCrack * 1.35, 0.0, 1.0);
        // Ice-silver fracture lines with subtle crisp prism warmth
        vec3 crackCol = mix(vec3(0.88, 0.95, 1.0), vec3(1.0, 1.0, 1.0), smoothstep(0.45, 0.95, crackRGB));
        col = 1.0 - (1.0 - col) * (1.0 - crackCol * glow * 0.98);
        crackOutA = glow * 0.85;
      }

      float maskOut = 1.0;
      if (uDissolve > 0.001) {
        vec4 v2 = voronoi(vUV * vec2(22.0, 16.0) + vec2(3.1, 7.4));
        float field = clamp(v2.y * 0.68 + (1.0 - vUV.y) * 0.32, 0.0, 1.0);
        float t = uDissolve * 1.25 - 0.12;
        maskOut = smoothstep(t - 0.10, t + 0.10, field);
        float edge = pow(clamp(4.0 * maskOut * (1.0 - maskOut), 0.0, 1.0), 1.2);
        col = 1.0 - (1.0 - col) * (1.0 - vec3(0.92, 0.97, 1.0) * edge * 0.90);
      }
      fragColor = vec4(col, clamp(max(a, crackOutA), 0.0, 1.0) * maskOut);
    }
  `;

  // UV-Welded Torn Draft Papers + Proofreading Vermilion Annotations (zero offset drift!)
  var FS_TORN_DRAFTS = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uTex;
    uniform sampler2D uAnnotTex;
    uniform float uAnnotAmt;
    uniform float uShadowPass;
    uniform float uAlpha;
    out vec4 fragColor;
    void main() {
      vec4 c = texture(uTex, vUV);
      if (c.a < 0.002) discard;
      if (uShadowPass > 0.5) {
        fragColor = vec4(0.18, 0.18, 0.24, c.a * 0.22 * uAlpha);
        return;
      }
      vec3 col = c.rgb;
      if (uAnnotAmt > 0.005) {
        vec3 ink = texture(uAnnotTex, vUV).rgb;
        // Face safe zone strictly clean (white = 1.0)
        float faceKeep = step(760.0 / 1672.0, vUV.x) * (1.0 - step(1240.0 / 1672.0, vUV.x))
                       * step(60.0 / 941.0, vUV.y) * (1.0 - step(520.0 / 941.0, vUV.y));
        vec3 mult = mix(vec3(1.0), ink, uAnnotAmt * (1.0 - faceKeep));
        col *= mult;
      }
      fragColor = vec4(col, c.a * uAlpha);
    }
  `;

  // C2 Live Blue-Sky Glass Shards (keeps vivid moving C1 noon snow inside bleached draft!)
  var FS_SKY_SHARDS = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uTex;
    uniform sampler2D uMetaTex;
    uniform sampler2D uLiveC1Tex;
    uniform float uTime;
    uniform float uLightStrength;
    uniform float uAudioPulse;
    uniform vec2 uCamMouse;
    uniform vec2 uShardTilt;
    uniform vec2 uViewScale;
    uniform float uViewOffsetY;
    out vec4 fragColor;
    void main() {
      vec4 c = texture(uTex, vUV);
      if (c.a < 0.002) discard;
      vec3 meta = texture(uMetaTex, vUV).rgb;
      float innerMask = meta.r, shardId = meta.g, bevel = meta.b;

      vec2 ndc = vec2((vUV.x * 2.0 - 1.0) * uViewScale.x, (1.0 - vUV.y * 2.0) * uViewScale.y + uViewOffsetY);
      vec2 baseFboUV = ndc * 0.5 + 0.5;
      float ph = shardId * 6.2831853;
      vec2 shardRefr = vec2(
        sin(ph * 1.7 + uTime * 0.20) * 0.022 + (fract(shardId * 3.7) - 0.5) * 0.12 - uCamMouse.x * 0.020 + uShardTilt.x * 0.026,
        cos(ph * 2.3 + uTime * 0.15) * 0.012 + (0.04 + fract(shardId * 5.3) * 0.06) - uCamMouse.y * 0.012 + uShardTilt.y * 0.018
      );
      vec2 skyUV = clamp(vec2(baseFboUV.x * 0.85 + 0.05, mix(0.66, 0.96, baseFboUV.y)) + shardRefr, 0.02, 0.98);
      vec3 liveSky = texture(uLiveC1Tex, skyUV).rgb;
      // Vivid cerulean saturation boost so living noon sky pops against bleached graphite paper!
      float skyL = dot(liveSky, vec3(0.299, 0.587, 0.114));
      vec3 liveVivid = mix(vec3(skyL), liveSky, 1.32) * vec3(0.94, 1.04, 1.13);

      vec3 col = mix(c.rgb, mix(c.rgb, clamp(liveVivid, 0.0, 1.0), 0.82), innerMask);

      float glint = pow(max(0.0, sin(vUV.x * 11.0 + vUV.y * 7.0 - uTime * 0.95 + ph)), 10.0);
      vec3 rimCol = vec3(0.94, 0.98, 1.0) * (bevel * (0.24 + 0.36 * glint + uAudioPulse * 0.30)) * uLightStrength;
      col = 1.0 - (1.0 - col) * (1.0 - rimCol);
      fragColor = vec4(col, c.a);
    }
  `;

  // Physical Archive Label dual-state quad (top C1 ARCHIVED -> bottom C2 red-struck DEPRECATED)
  var FS_ARCHIVE_LABEL = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uTex;
    uniform float uMorph;
    uniform float uShadowPass;
    uniform float uAlpha;
    out vec4 fragColor;
    void main() {
      vec2 uvC1 = vec2(mix(${(130 / 1024).toFixed(5)}, ${(892 / 1024).toFixed(5)}, vUV.x),
                       mix(${(40 / 512).toFixed(5)}, ${(209 / 512).toFixed(5)}, vUV.y));
      vec2 uvC2 = vec2(mix(${(130 / 1024).toFixed(5)}, ${(892 / 1024).toFixed(5)}, vUV.x),
                       mix(${(302 / 512).toFixed(5)}, ${(471 / 512).toFixed(5)}, vUV.y));
      vec4 c1 = texture(uTex, uvC1);
      vec4 c2 = texture(uTex, uvC2);
      float m = smoothstep(0.32, 0.72, uMorph);
      vec4 c = mix(c1, c2, m);
      if (c.a < 0.01) discard;
      if (uShadowPass > 0.5) {
        fragColor = vec4(0.14, 0.15, 0.22, c.a * 0.24 * uAlpha);
        return;
      }
      fragColor = vec4(c.rgb, c.a * uAlpha);
    }
  `;

  var FS_HAIR_C1 = `#version 300 es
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
      float leftSun = 1.0 - smoothstep(0.32, 0.72, vUV.x);
      float diagWave = 0.5 + 0.5 * sin(vUV.x * 6.8 - vUV.y * 4.2 + uTime * 0.72);
      float sheen = pow(diagWave, 2.8) * smoothstep(0.45, 0.95, luma) * (0.35 + 0.65 * leftSun) * 0.055 * uRimBias;
      float iceRim = leftSun * smoothstep(0.58, 0.96, luma) * (0.76 + 0.24 * sin(uTime * 0.54 + vUV.y * 2.8)) * 0.050 * uRimBias;
      vec3 col = 1.0 - (1.0 - c.rgb) * (1.0 - vec3(0.88, 0.93, 1.0) * (sheen + iceRim) * uLightStrength);
      fragColor = vec4(col, c.a);
    }
  `;

  var FS_HAIR_C2 = `#version 300 es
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
      float diag = 0.5 + 0.5 * sin(vUV.x * 5.6 + vUV.y * 3.8 - uTime * 0.28);
      float silver = pow(diag, 3.2) * smoothstep(0.72, 0.98, luma) * 0.028 * uRimBias * uLightStrength;
      vec3 col = 1.0 - (1.0 - c.rgb) * (1.0 - vec3(0.95, 0.97, 1.0) * silver);
      fragColor = vec4(col, c.a);
    }
  `;

  var FS_STAR_PIN = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uTex;
    uniform float uTime;
    uniform float uLightStrength;
    uniform float uIsC2;
    uniform float uBurst;
    out vec4 fragColor;
    void main() {
      vec4 c = texture(uTex, vUV);
      if (c.a < 0.002) discard;
      float luma = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      float spark = pow(max(0.0, sin(uTime * 1.85 + 0.6)), 14.0) + uBurst * 0.95;
      vec2 dBig = (vUV - vec2(0.658, 0.158)) * vec2(22.0, 14.0);
      vec2 dSm  = (vUV - vec2(0.478, 0.278)) * vec2(32.0, 20.0);
      float s1 = (exp(-abs(dBig.x) * 3.2 - abs(dBig.y) * 0.7) + exp(-abs(dBig.y) * 3.2 - abs(dBig.x) * 0.7)) * spark;
      float s2 = (exp(-abs(dSm.x) * 3.2 - abs(dSm.y) * 0.7) + exp(-abs(dSm.y) * 3.2 - abs(dSm.x) * 0.7)) * pow(max(0.0, sin(uTime * 2.3 + 2.1)), 16.0);
      float glint = (s1 * 0.45 + s2 * 0.28) * smoothstep(0.42, 0.96, luma) * uLightStrength;
      vec3 prism = mix(vec3(0.92, 0.96, 1.0) + 0.10 * vec3(sin(uTime * 2.4), sin(uTime * 2.4 + 2.0), sin(uTime * 2.4 + 4.1)),
                       vec3(0.96, 0.97, 1.0), uIsC2);
      vec3 col = 1.0 - (1.0 - c.rgb) * (1.0 - prism * glint * (uIsC2 > 0.5 ? 0.55 : 1.0));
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
    uniform float uNeckCrackGlow;
    out vec4 fragColor;
    void main() {
      vec4 c = texture(uTex, vUV);
      if (c.a < 0.002) discard;
      vec2 chinC = uChinBaseUV + uChinDeltaUV;
      vec2 d = (vUV - chinC) * vec2(1.2, 2.4);
      float neckBand = smoothstep(uChinBaseUV.y - 0.035, uChinBaseUV.y + 0.02, vUV.y)
                     * (1.0 - smoothstep(uChinBaseUV.y + 0.055, uChinBaseUV.y + 0.115, vUV.y));
      float chinShadow = exp(-dot(d, d) * 145.0) * neckBand * 0.11;
      vec3 col = mix(c.rgb, c.rgb * uShadowTint, chinShadow);
      // Faint vermilion porcelain crack blush during C2 calm gaze refocus
      if (uNeckCrackGlow > 0.01) {
        vec2 nd = (vUV - vec2(0.625, 0.482)) * vec2(26.0, 22.0);
        float blush = exp(-dot(nd, nd)) * smoothstep(0.65, 0.35, dot(c.rgb, vec3(0.333))) * uNeckCrackGlow * 0.48;
        col = mix(col, vec3(0.84, 0.18, 0.24), clamp(blush, 0.0, 0.45));
      }
      fragColor = vec4(col, c.a);
    }
  `;

  // Tilted-axis (-22.7 deg) optical-flow blink + snappy handoff + C2 vulnerable dissociation egg
  function buildHeadFS(eyeCfg, isC2) {
    var vxU = (eyeCfg.vAxis[0] / REF_W).toFixed(7);
    var vxV = (eyeCfg.vAxis[1] / REF_H).toFixed(7);
    var dirScale1 = (eyeCfg.shift1Px * (isC2 ? 0.08 : 0.26)).toFixed(4);
    var dirScale2 = (eyeCfg.shift2Px * (isC2 ? 0.04 : 0.26)).toFixed(4);
    var vulnUniform = isC2 ? "uniform sampler2D uHeadVulnerable;\nuniform float uVulnerable;" : "";
    var vulnSample = isC2
      ? "vec3 baseRGB = mix(texture(uHeadOpen, uvSample).rgb, texture(uHeadVulnerable, uvSample).rgb, uVulnerable);"
      : "vec3 baseRGB = texture(uHeadOpen, uvSample).rgb;";
    var vulnMain = isC2
      ? "vec3 faceBase = mix(base.rgb, texture(uHeadVulnerable, vUV).rgb, uVulnerable);"
      : "vec3 faceBase = base.rgb;";
    return `#version 300 es
      precision highp float;
      in vec2 vUV;
      uniform sampler2D uHeadOpen;
      uniform sampler2D uHeadSclera;
      uniform sampler2D uEyesIris;
      uniform sampler2D uBlinkHalf;
      uniform sampler2D uBlinkClosed;
      uniform sampler2D uEyeMask;
      ${vulnUniform}
      uniform vec2 uGazeUV;
      uniform float uBlink;
      uniform float uTime;
      uniform float uLightStrength;
      uniform float uStarEyeEchoR;
      uniform float uStarEyeEchoL;
      out vec4 fragColor;

      vec3 sampleOpenEye(vec2 uvSample, vec2 gazeUV) {
        ${vulnSample}
        float eyeMask = texture(uEyeMask, uvSample).r;
        if (eyeMask < 0.002) return baseRGB;
        vec3 sclera = texture(uHeadSclera, uvSample).rgb;
        vec4 iris = texture(uEyesIris, uvSample - gazeUV);
        float scleraLuma = dot(sclera, vec3(0.299, 0.587, 0.114));
        float lidShade = clamp(scleraLuma / ${(isC2 ? "0.90" : "0.96")}, 0.80, 1.0);
        vec3 irisShaded = iris.rgb * mix(1.0, lidShade, 0.45);
        vec3 eyeInterior = mix(sclera, irisShaded, iris.a);
        return mix(baseRGB, eyeInterior, eyeMask);
      }

      void main() {
        vec4 base = texture(uHeadOpen, vUV);
        if (base.a < 0.002) { fragColor = vec4(base.rgb, 0.0); return; }
        ${vulnMain}

        vec2 refPx = vec2(vUV.x * ${REF_W}.0, vUV.y * ${REF_H}.0);
        vec2 rel = refPx - vec2(${eyeCfg.eyeMid[0].toFixed(2)}, ${eyeCfg.eyeMid[1].toFixed(2)});
        vec2 uAx = vec2(${eyeCfg.uAxis[0].toFixed(6)}, ${eyeCfg.uAxis[1].toFixed(6)});
        vec2 vAx = vec2(${eyeCfg.vAxis[0].toFixed(6)}, ${eyeCfg.vAxis[1].toFixed(6)});
        float lu = dot(rel, uAx), lv = dot(rel, vAx);

        float roiU = smoothstep(${eyeCfg.localU0.toFixed(2)}, ${(eyeCfg.localU0 + 14.0).toFixed(2)}, lu)
                   * (1.0 - smoothstep(${(eyeCfg.localU1 - 14.0).toFixed(2)}, ${eyeCfg.localU1.toFixed(2)}, lu));
        float roiV = smoothstep(${eyeCfg.localV0.toFixed(2)}, ${(eyeCfg.localV0 + 10.0).toFixed(2)}, lv)
                   * (1.0 - smoothstep(${(eyeCfg.localV3 - 10.0).toFixed(2)}, ${eyeCfg.localV3.toFixed(2)}, lv));
        float roi = roiU * roiV;
        float b = clamp(uBlink, 0.0, 1.0);

        vec3 finalRGB = faceBase;
        if (roi > 0.001) {
          float lidBand = smoothstep(${eyeCfg.localV0.toFixed(2)}, ${eyeCfg.localV1.toFixed(2)}, lv)
                        * (1.0 - smoothstep(${eyeCfg.localV2.toFixed(2)}, ${eyeCfg.localV3.toFixed(2)}, lv));
          float lidMask = lidBand * roi;
          vec2 vStepUV = vec2(${vxU}, ${vxV});
          vec2 effGazeUV = uGazeUV * (1.0 - b * 0.55) + vStepUV * (1.1 * b);

          vec3 blended;
          if (b <= 0.48) {
            float raw1 = clamp(b / 0.48, 0.0, 1.0);
            float t1 = smoothstep(${isC2 ? "0.42, 0.56" : "0.32, 0.56"}, raw1);
            float w1 = sin(raw1 * 3.14159265);
            vec2 uvOpen = vUV - vStepUV * (${dirScale1} * w1 * raw1 * lidMask);
            vec2 uvHalf = vUV + vStepUV * (${dirScale1} * w1 * (1.0 - raw1) * lidMask);
            blended = mix(sampleOpenEye(uvOpen, effGazeUV), texture(uBlinkHalf, uvHalf).rgb, t1);
          } else {
            float raw2 = clamp((b - 0.48) / 0.52, 0.0, 1.0);
            float t2 = smoothstep(${isC2 ? "0.52, 0.58" : "0.42, 0.54"}, raw2);
            float w2 = sin(raw2 * 3.14159265);
            vec2 uvHalf = vUV - vStepUV * (${dirScale2} * w2 * raw2 * lidMask);
            vec2 uvClosed = vUV + vStepUV * (${dirScale2} * w2 * (1.0 - raw2) * lidMask);
            blended = mix(texture(uBlinkHalf, uvHalf).rgb, texture(uBlinkClosed, uvClosed).rgb, t2);
          }
          finalRGB = mix(faceBase, blended, roi);
        }
        ${isC2 ? `
        if (uVulnerable > 0.02) {
          float wL = exp(-dot((vUV - vec2(0.568, 0.372)) * vec2(58.0, 96.0), (vUV - vec2(0.568, 0.372)) * vec2(58.0, 96.0)));
          float wR = exp(-dot((vUV - vec2(0.635, 0.318)) * vec2(58.0, 96.0), (vUV - vec2(0.635, 0.318)) * vec2(58.0, 96.0)));
          finalRGB = 1.0 - (1.0 - finalRGB) * (1.0 - vec3(1.0, 0.98, 1.0) * (wL + wR) * uVulnerable * 0.24);
        }
        if (uStarEyeEchoR + uStarEyeEchoL > 0.004) {
          float eR = exp(-dot(vUV - vec2(0.635, 0.308), vUV - vec2(0.635, 0.308)) * 3400.0) * uStarEyeEchoR;
          float eL = exp(-dot(vUV - vec2(0.568, 0.360), vUV - vec2(0.568, 0.360)) * 3400.0) * uStarEyeEchoL;
          finalRGB = 1.0 - (1.0 - finalRGB) * (1.0 - (vec3(1.0, 0.90, 0.72) * eR + vec3(1.0, 0.72, 0.86) * eL) * 0.16 * (1.0 - b));
        }` : `
        float glL = exp(-dot(vUV - vec2(0.568, 0.358), vUV - vec2(0.568, 0.358)) * 4200.0);
        float glR = exp(-dot(vUV - vec2(0.637, 0.306), vUV - vec2(0.637, 0.306)) * 4200.0);
        float shimmer = (0.04 + 0.04 * sin(uTime * 1.9)) * uLightStrength * (1.0 - b);
        finalRGB = 1.0 - (1.0 - finalRGB) * (1.0 - vec3(1.0, 0.98, 0.96) * (glL + glR) * shimmer);
        if (uStarEyeEchoR + uStarEyeEchoL > 0.004) {
          float eR = exp(-dot(vUV - vec2(0.637, 0.306), vUV - vec2(0.637, 0.306)) * 3200.0) * uStarEyeEchoR;
          float eL = exp(-dot(vUV - vec2(0.568, 0.358), vUV - vec2(0.568, 0.358)) * 3200.0) * uStarEyeEchoL;
          finalRGB = 1.0 - (1.0 - finalRGB) * (1.0 - (vec3(1.0, 0.92, 0.68) * eR + vec3(1.0, 0.66, 0.88) * eL) * 0.20 * (1.0 - b));
        }`}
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
      float faceFade = 1.0 - smoothstep(0.28, 0.40, vUV.y);
      float cov = clamp(max(texture(uHairBangs, vUV - uBangsOffUV).a,
                  max(texture(uHairLeft, vUV - uLeftOffUV).a * 0.6,
                      texture(uHairRight, vUV - uRightOffUV).a * 0.5)), 0.0, 1.0);
      fragColor = vec4(uTint, cov * headA * faceFade * 0.046);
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
    uniform float uViewOffsetY;
    uniform float uFormScale;
    uniform float uFormRot;
    uniform vec2 uFormCenter;
    uniform vec2 uFormShift;
    out vec2 vAtlasUV;
    out vec2 vLocalUV;
    out vec2 vRefUV;
    out float vAlpha;
    void main() {
      float cs = cos(aParams.z), sn = sin(aParams.z);
      vec2 sc = aCorner * aParams.xy;
      vec2 px = aCenterPx + vec2(sc.x * cs - sc.y * sn, sc.x * sn + sc.y * cs);
      vec2 rel = px - uFormCenter;
      float rc = cos(uFormRot), rs = sin(uFormRot);
      vec2 q = uFormCenter + vec2(rel.x * rc - rel.y * rs, rel.x * rs + rel.y * rc) * uFormScale + uFormShift;
      vec2 ndc = vec2((q.x / uRefSize.x) * 2.0 - 1.0, 1.0 - (q.y / uRefSize.y) * 2.0);
      gl_Position = vec4(ndc.x * uViewScale.x, ndc.y * uViewScale.y + uViewOffsetY, 0.0, 1.0);
      vec2 localUV = vec2(aCorner.x + 0.5, 0.5 - aCorner.y);
      vLocalUV = localUV;
      vRefUV = vec2(px.x / uRefSize.x, px.y / uRefSize.y);
      float cell = floor(aParams.w + 0.5);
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

  // V2.2 2x2 micro-particle shaders (Additive for #000000 Kiriko snow; Multiply for #FFFFFF vermilion ink/threads)
  var VS_PARTICLE_2X2 = `#version 300 es
    precision highp float;
    layout(location = 0) in vec2 aCorner;
    layout(location = 1) in vec2 aCenterPx;
    layout(location = 2) in vec4 aParams;
    layout(location = 3) in vec2 aStyle;
    uniform vec2 uRefSize;
    uniform vec2 uViewScale;
    uniform float uViewOffsetY;
    uniform float uFormScale;
    uniform float uFormRot;
    uniform vec2 uFormCenter;
    uniform vec2 uFormShift;
    out vec2 vAtlasUV;
    out vec2 vLocalUV;
    out float vAlpha;
    void main() {
      float cs = cos(aParams.z), sn = sin(aParams.z);
      vec2 sc = aCorner * aParams.xy;
      vec2 px = aCenterPx + vec2(sc.x * cs - sc.y * sn, sc.x * sn + sc.y * cs);
      vec2 rel = px - uFormCenter;
      float rc = cos(uFormRot), rs = sin(uFormRot);
      vec2 q = uFormCenter + vec2(rel.x * rc - rel.y * rs, rel.x * rs + rel.y * rc) * uFormScale + uFormShift;
      vec2 ndc = vec2((q.x / uRefSize.x) * 2.0 - 1.0, 1.0 - (q.y / uRefSize.y) * 2.0);
      gl_Position = vec4(ndc.x * uViewScale.x, ndc.y * uViewScale.y + uViewOffsetY, 0.0, 1.0);
      vec2 localUV = vec2(aCorner.x + 0.5, 0.5 - aCorner.y);
      vLocalUV = localUV;
      vec2 insetUV = mix(vec2(0.008), vec2(0.992), localUV);
      float cell = floor(aParams.w + 0.5);
      vAtlasUV = vec2((mod(cell, 2.0) + insetUV.x) * 0.5, (floor(cell / 2.0) + insetUV.y) * 0.5);
      vAlpha = aStyle.x;
    }
  `;

  var FS_PARTICLE_ADD_2X2 = `#version 300 es
    precision highp float;
    in vec2 vAtlasUV;
    in float vAlpha;
    uniform sampler2D uAtlas;
    uniform float uGain;
    out vec4 fragColor;
    void main() {
      vec3 c = max(texture(uAtlas, vAtlasUV).rgb - vec3(0.015), vec3(0.0));
      fragColor = vec4(c * uGain, clamp(vAlpha, 0.0, 0.95));
    }
  `;

  var FS_PARTICLE_MUL_2X2 = `#version 300 es
    precision highp float;
    in vec2 vAtlasUV;
    in float vAlpha;
    uniform sampler2D uAtlas;
    out vec4 fragColor;
    void main() {
      vec3 c = texture(uAtlas, vAtlasUV).rgb;
      fragColor = vec4(mix(vec3(1.0), c, clamp(vAlpha, 0.0, 0.95)), 1.0);
    }
  `;

  // V2.2 live head-bound star-trail ribbon between right-large & left-small 4-point star hairpins
  var VS_STAR_ARC = `#version 300 es
    precision highp float;
    layout(location = 0) in vec2 aPixelPos;
    layout(location = 1) in vec2 aArcUV; // x: t along Bezier [0..1], y: across [-1..1]
    uniform vec2 uRefSize;
    uniform vec2 uViewScale;
    uniform float uViewOffsetY;
    uniform float uFormScale;
    uniform float uFormRot;
    uniform vec2 uFormCenter;
    uniform vec2 uFormShift;
    out vec2 vArcUV;
    void main() {
      vec2 rel = aPixelPos - uFormCenter;
      float c = cos(uFormRot), s = sin(uFormRot);
      vec2 rot = vec2(rel.x * c - rel.y * s, rel.x * s + rel.y * c);
      vec2 q = uFormCenter + rot * uFormScale + uFormShift;
      vec2 ndc = vec2((q.x / uRefSize.x) * 2.0 - 1.0, 1.0 - (q.y / uRefSize.y) * 2.0);
      gl_Position = vec4(ndc.x * uViewScale.x, ndc.y * uViewScale.y + uViewOffsetY, 0.0, 1.0);
      vArcUV = aArcUV;
    }
  `;

  var FS_STAR_ARC = `#version 300 es
    precision highp float;
    in vec2 vArcUV;
    uniform float uHeadU;     // travelling light pulse position [0..1.35]
    uniform float uArcFade;   // overall fade envelope [0..1]
    uniform float uIsC2;
    out vec4 fragColor;
    void main() {
      float u = vArcUV.x;
      float v = abs(vArcUV.y);
      float core = exp(-v * v * 12.0);
      float halo = exp(-v * v * 2.6) * 0.45;
      float trailMask = smoothstep(uHeadU + 0.05, uHeadU - 0.02, u);
      float tailFade = exp(-max(uHeadU - u, 0.0) * 2.1);
      float tipGlow = exp(-pow((u - uHeadU) / 0.065, 2.0)) * 1.45;
      float endTaper = smoothstep(0.0, 0.06, u) * smoothstep(1.0, 0.94, u);
      vec3 c1Start = vec3(1.0, 0.94, 0.76);
      vec3 c1End   = vec3(1.0, 0.66, 0.86);
      vec3 c2Start = vec3(0.98, 0.97, 1.0);
      vec3 c2End   = vec3(0.96, 0.48, 0.56);
      vec3 col = mix(mix(c1Start, c1End, u), mix(c2Start, c2End, u), uIsC2);
      float intensity = (core + halo) * (trailMask * tailFade + tipGlow) * endTaper * uArcFade * mix(1.0, 0.65, uIsC2);
      if (intensity < 0.005) discard;
      fragColor = vec4(col * intensity * 1.25, clamp(intensity, 0.0, 0.95));
    }
  `;

  var FS_OUTDOOR_SNOW = `#version 300 es
    precision highp float;
    in vec2 vLocalUV;
    in vec2 vRefUV;
    in float vAlpha;
    uniform sampler2D uDepthTex;
    uniform vec2 uCamOffsetUV;
    out vec4 fragColor;
    void main() {
      float d = texture(uDepthTex, clamp(vRefUV + uCamOffsetUV, 0.001, 0.999)).r;
      float outMask = 1.0 - smoothstep(0.30, 0.52, d);
      if (outMask < 0.01) discard;
      float r = length(vLocalUV - 0.5) * 2.0;
      float glow = exp(-r * r * 3.6) * smoothstep(1.0, 0.18, r);
      fragColor = vec4(vec3(0.97, 0.99, 1.0), glow * vAlpha * outMask);
    }
  `;

  var FS_DUST = `#version 300 es
    precision highp float;
    in vec2 vLocalUV;
    in float vAlpha;
    uniform vec3 uColor;
    out vec4 fragColor;
    void main() {
      float r = length(vLocalUV - 0.5) * 2.0;
      float glow = exp(-r * r * 4.2) * smoothstep(1.0, 0.20, r);
      fragColor = vec4(uColor, glow * vAlpha);
    }
  `;

  // Master Compositor: Compressed Voronoi (NO right-tail lag!) + Pre-Desat Lead-in + Edo Kiriko Prism Cluster
  var FS_DUAL_POST = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uC1Tex;
    uniform sampler2D uC2Tex;
    uniform sampler2D uOverlayTex;
    uniform vec2 uTexel;
    uniform float uTime;
    uniform float uMorph;
    uniform float uMorphDir;
    uniform vec2 uOrigin;
    uniform float uLensMode;
    uniform float uLensInvert;
    uniform vec2 uLensCenter;
    uniform vec2 uLensTrail1;
    uniform vec2 uLensTrail2;
    uniform float uLightStrength;
    uniform float uLampAngle;
    uniform float uCamMouseX;
    uniform float uOverlayAmt;
    uniform float uBootFade;
    out vec4 fragColor;
    ${GLSL_NOISE_VORONOI}

    float sdPolygon6(vec2 p, float r, float rot) {
      float c = cos(rot), s = sin(rot);
      p = vec2(p.x * c - p.y * s, p.x * s + p.y * c);
      p = abs(p);
      float k = 0.8660254;
      float m = max(p.x * k + p.y * 0.5, p.y);
      return m - r * k;
    }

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
      vec2 sp = vec2(vUV.x, 1.0 - vUV.y);
      vec2 aspect = vec2(1672.0 / 941.0, 1.0);
      vec2 o1 = uTexel * 3.5, o2 = uTexel * 8.5;

      vec2 faceD = (sp - vec2(0.603, 0.340)) * vec2(1.55, 1.62);
      float faceProtect = smoothstep(0.11, 0.30, length(faceD));

      float localM = uMorph;
      float seam = 0.0, crackGlow = 0.0;
      vec2 refrUV = vUV;

      if (uLensMode > 0.5) {
        // Reimagined Edo Kiriko Prism Cluster: 1 refined faceted prism + 2 trailing micro-splinters!
        float dMain = sdPolygon6((sp - uLensCenter) * aspect * vec2(1.06, 0.94), 0.185, uTime * 0.08 + 0.32);
        float dS1   = sdPolygon6((sp - uLensTrail1) * aspect, 0.052, -uTime * 0.16 + 0.9);
        float dS2   = sdPolygon6((sp - uLensTrail2) * aspect, 0.036,  uTime * 0.19 + 1.8);
        float d = min(dMain, min(dS1, dS2));

        // Soft frosted-reflection feather when sweeping over face (never harshly bisects eyes!)
        float softW = mix(0.068, 0.014, faceProtect);
        float mask = 1.0 - smoothstep(-softW, softW * 0.85, d);
        localM = mix(mask, 1.0 - mask, uLensInvert);

        float bevelBand = exp(-pow(d / (0.0085 + (1.0 - faceProtect) * 0.014), 2.0));
        vec2 dp = (sp - uLensCenter) * aspect;
        vec2 dir = dp / max(length(dp), 0.001);
        refrUV = clamp(vUV - vec2(dir.x, -dir.y) * bevelBand * 0.009 * faceProtect, 0.001, 0.999);
        seam = bevelBand * mix(0.24, 0.92, faceProtect);
      } else if (uMorph > 0.0005 && uMorph < 0.9995) {
        // Organic irregular Voronoi shatter wave + crisp ice-silver fracture bevel
        vec2 vorWarp = vec2(sin(sp.y * 9.5 + sp.x * 3.0) * 0.26, cos(sp.x * 8.2 - sp.y * 2.5) * 0.22);
        vec2 pVor = sp * vec2(10.2, 6.0) + vorWarp;
        vec4 v = voronoi(pVor);
        vec2 cellUV = (v.zw - vorWarp) / vec2(10.2, 6.0);
        float rawDist = length((cellUV - uOrigin) * vec2(0.68, 0.55));
        float distWave = clamp(rawDist * 0.64 + v.y * 0.16, 0.0, 1.0);
        float w = 0.20;
        float thr = uMorph * (1.0 + w * 2.0) - w;
        float facetM = 1.0 - smoothstep(thr - w * 0.36, thr + w * 0.36, distWave);
        float softM  = 1.0 - smoothstep(thr - w, thr + w, distWave);
        localM = mix(softM, facetM, 0.74 * faceProtect + 0.18);

        float frontier = 4.0 * localM * (1.0 - localM);
        float crackAmt = smoothstep(0.05, 0.28, uMorph) * (1.0 - smoothstep(0.76, 0.98, uMorph));
        float bandMask = smoothstep(thr + 0.20, thr - 0.03, distWave) * smoothstep(thr - 0.24, thr - 0.01, distWave);
        crackGlow = (1.0 - smoothstep(0.0, 0.022, v.x)) * crackAmt * (0.42 + 0.68 * bandMask) * mix(0.26, 1.15, faceProtect);
        seam = frontier * 0.54;
        refrUV = clamp(vUV + (hash22(floor(v.zw)) - 0.5) * 0.014 * frontier * faceProtect, 0.001, 0.999);
      }

      vec3 col1 = (localM < 0.999) ? texture(uC1Tex, refrUV).rgb : vec3(0.0);
      vec3 col2 = (localM > 0.001) ? texture(uC2Tex, refrUV).rgb : vec3(0.0);

      // Earlier pre-shatter desaturation lead-in so right tail/ear finish bleaching smoothly with zero purple lag
      if (uLensMode < 0.5 && uMorph > 0.10 && localM < 0.999) {
        float leadDesat = smoothstep(0.12, 0.48, uMorph) * (1.0 - localM);
        float lum1 = dot(col1, vec3(0.299, 0.587, 0.114));
        vec3 bleached = mix(vec3(lum1 * 0.98 + 0.04), vec3(0.92, 0.92, 0.94), 0.28);
        col1 = mix(col1, bleached, leadDesat * 0.96);
      }

      vec3 col = mix(col1, col2, localM);

      // C1 bright noon bloom & pendant-lamp coupled diagonal sunbeams
      if (localG_safe(localM)) {
        vec3 b1 = sampleBloom(uC1Tex, vUV, o1, o2);
        float lum1 = dot(b1, vec3(0.299, 0.587, 0.114));
        float amt1 = smoothstep(0.70, 1.0, lum1) * 0.092 * uLightStrength * (1.0 - localM);
        col = 1.0 - (1.0 - col) * (1.0 - b1 * amt1);

        vec2 rOrig = vec2(0.04 - uCamMouseX * 0.016, 0.06);
        vec2 rDir = normalize(vec2(0.84 + uLampAngle * 0.32, 0.54));
        vec2 rPerp = vec2(-rDir.y, rDir.x);
        vec2 rel = sp - rOrig;
        float rp = dot(rel, rPerp), ra = dot(rel, rDir);
        float n = valueNoise(vec2(rp * 7.2 + uTime * 0.09, ra * 1.4 - uTime * 0.05));
        float s = (exp(-pow((rp + 0.07) * 5.8, 2.0)) * 0.85 + exp(-pow((rp - 0.14) * 5.2, 2.0)) * 0.72 + exp(-pow((rp - 0.36) * 6.0, 2.0)) * 0.5) * (0.65 + 0.35 * n);
        float f = exp(-max(ra, 0.0) * 1.55) * smoothstep(-0.06, 0.12, ra);
        col = 1.0 - (1.0 - col) * (1.0 - vec3(0.95, 0.97, 1.0) * s * f * mix(0.20, 1.0, faceProtect) * 0.09 * uLightStrength * (1.0 - localM));
      }

      // Cool frosty ice-silver bevel & etched Voronoi lines (zero harsh vermilion sticker border!)
      if (seam > 0.005 || crackGlow > 0.005) {
        vec3 iceCol = vec3(0.94, 0.98, 1.0);
        float amt = (seam * 0.32 + crackGlow * 0.78) * mix(0.24, 1.0, faceProtect) * uLightStrength;
        col = 1.0 - (1.0 - col) * (1.0 - iceCol * amt);
      }

      // Ultra-subtle cool-graphite watercolor paper tooth on C2 (protects porcelain face skin!)
      if (localM > 0.05) {
        float tooth = (valueNoise(sp * vec2(260.0, 148.0)) - 0.5) * 0.024 * localM * mix(0.25, 1.0, faceProtect);
        col += tooth;
        vec2 vD = (sp - vec2(0.52, 0.48)) * vec2(1.08, 1.18);
        col *= (1.0 - smoothstep(0.56, 1.22, length(vD)) * 0.10 * localM);
      }

      // Composite high-contrast dynamic typography overlay (zero face overlap!)
      if (uOverlayAmt > 0.005) {
        vec4 ov = texture(uOverlayTex, vec2(vUV.x, 1.0 - vUV.y));
        col = mix(col, ov.rgb, ov.a * uOverlayAmt);
      }

      float dither = (hash21(gl_FragCoord.xy + fract(uTime) * 41.0) - 0.5) / 255.0;
      fragColor = vec4(clamp((col + dither) * uBootFade, 0.0, 1.0), 1.0);
    }
  `.replace("localG_safe(localM)", "localM < 0.999");

  // ---------------------------------------------------------------------------
  // Mesh Deformers (Shared tailPhase + Shared earScale + Gentle ahoge tuck!)
  // ---------------------------------------------------------------------------
  function guardBorders(bx, by, sx, sy, left, right, top, bottom) {
    if (left && bx < 110.0 && sx > 0.0) {
      var lg = smoothstep(0.0, 110.0, bx);
      sx = Math.min(sx * (0.35 + 0.65 * lg), 12.0 + 18.0 * lg);
    }
    if (right && bx > REF_W - 110.0 && sx < 0.0) {
      var rg = smoothstep(REF_W, REF_W - 110.0, bx);
      sx = Math.max(sx * (0.35 + 0.65 * rg), -(12.0 + 18.0 * rg));
    }
    if (top && by < 70.0 && sy > 0.0) {
      var tg = smoothstep(0.0, 70.0, by);
      sy = Math.min(sy * (0.20 + 0.80 * tg), 4.0 + 14.0 * tg);
    }
    if (bottom && by > REF_H - 95.0 && sy < 0.0) {
      sy *= smoothstep(REF_H, REF_H - 95.0, by);
    }
    return [sx, sy];
  }

  function deformBackHair(mesh, st, piv, t) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var px0 = piv.hairBackCrown[0], py0 = piv.hairBackCrown[1];
    var hpx = piv.headNeck[0], hpy = piv.headNeck[1];
    var cosA = Math.cos(st.headRoll), sinA = Math.sin(st.headRoll);
    var ox = st.hairBackSpring.x + st.headPxX * 0.54;
    var oy = st.hairBackSpring.y + st.headPxY * 0.54;
    var wAmt = settings.wind * st.c2Stillness, gust = 0.72 + 0.45 * st.windGust;
    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var dist = Math.hypot(bx - px0, by - py0);
      var w = smoothstep(65.0, 520.0, dist);
      var dBunL = Math.hypot(bx - piv.bunLeft[0], by - piv.bunLeft[1]);
      var dBunR = Math.hypot(bx - piv.bunRight[0], by - piv.bunRight[1]);
      var bunW = Math.max(1.0 - smoothstep(45.0, 125.0, dBunL), 1.0 - smoothstep(45.0, 125.0, dBunR));
      // Full crown + twin-bun rigid head lock eliminates downward-mouse crown ghosting!
      var crownLock = Math.max(bunW, 1.0 - smoothstep(hpy - 10.0, hpy + 190.0, by));
      var rx = bx - hpx, ry = by - hpy;
      var hRotX = (rx * cosA - ry * sinA + hpx) - bx + st.headPxX;
      var hRotY = (rx * sinA + ry * cosA + hpy) - by + st.headPxY;
      var p1 = t * 1.18 - dist * 0.0062 + bx * 0.0018;
      var p2 = t * 1.92 - by * 0.0076 - bx * 0.0024;
      var damp = 1.0 - crownLock * 0.85;
      var bX = (Math.sin(p1) * 9.2 + Math.cos(p2) * 3.8) * w * wAmt * gust * damp;
      var bY = (Math.cos(p1 - 0.5) * 3.0 + Math.sin(p2) * 1.5) * w * wAmt * gust * damp;
      var sx = mix(ox * (0.30 + 0.70 * w) + bX - st.camPxX * 0.08, hRotX, crownLock * 0.97);
      var sy = mix(oy * (0.30 + 0.70 * w) + bY - st.camPxY * 0.04, hRotY, crownLock * 0.97);
      var tY = tableEdgeY(bx);
      if (by > tY - 40.0 && sy < 0.0) sy *= smoothstep(tY, tY - 40.0, by);
      var g = guardBorders(bx, by, sx, sy, true, true, true, true);
      out[i * 2] = bx + g[0]; out[i * 2 + 1] = by + g[1];
    }
  }

  function deformTorso(mesh, st, piv, t) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var cx = piv.torsoChest[0], hpx = piv.headNeck[0], hpy = piv.headNeck[1];
    var cosA = Math.cos(st.headRoll), sinA = Math.sin(st.headRoll);
    var b = st.breath, wAmt = settings.wind * st.c2Stillness, gust = 0.75 + 0.40 * st.windGust;
    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var handDist = Math.hypot((bx - 965.0) * 0.8, (by - 865.0) * 1.4);
      var pin = Math.min(smoothstep(886.0, 720.0, by) * smoothstep(20.0, 120.0, handDist), smoothstep(REF_H, 810.0, by));
      var neckFollow = smoothstep(piv.neckBaseY, piv.chinY, by);
      var expX = (bx - cx) * (0.011 * b) * pin;
      var liftY = -6.0 * b * pin * smoothstep(870.0, 500.0, by);
      var sleeveW = smoothstep(140.0, 320.0, Math.abs(bx - cx)) * smoothstep(640.0, 820.0, by) * pin;
      var sleeveWave = Math.sin(t * 1.38 + by * 0.013 + bx * 0.005) * 2.8 * sleeveW * wAmt * gust;
      var bodyX = bx + st.torsoPxX * pin + expX + sleeveWave;
      var bodyY = by + st.torsoPxY * pin + liftY;
      var rx = bx - hpx, ry = by - hpy;
      out[i * 2] = mix(bodyX, (rx * cosA - ry * sinA + hpx) + st.headPxX, neckFollow);
      out[i * 2 + 1] = mix(bodyY, (rx * sinA + ry * cosA + hpy) + st.headPxY, neckFollow);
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
      var fdx = (bx - fcx) / 138.0, fdy = (by - fcy) / 140.0;
      var cw = Math.exp(-(fdx * fdx + fdy * fdy) * 1.15);
      var sx = (rx * cosA - ry * sinA + px0 - bx) + st.headPxX + st.headTurnX * cw;
      var sy = (rx * sinA + ry * cosA + py0 - by) + st.headPxY + st.headTurnY * cw;
      var g = guardBorders(bx, by, sx, sy, false, false, true, false);
      out[i * 2] = bx + g[0]; out[i * 2 + 1] = by + g[1];
    }
  }

  // Shared earScale across BOTH C1 & C2 (ZERO cross-form ear-tip split!)
  function deformCatEars(mesh, st, piv) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var px0 = piv.headNeck[0], py0 = piv.headNeck[1];
    var cosA = Math.cos(st.headRoll), sinA = Math.sin(st.headRoll);
    var earScale = mix(1.0, 0.55, st.morph);
    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var rx = bx - px0, ry = by - py0;
      var rotX = (rx * cosA - ry * sinA + px0) - bx + st.headPxX;
      var rotY = (rx * sinA + ry * cosA + py0) - by + st.headPxY;
      var isRight = smoothstep(940.0, 1020.0, bx);
      var ebX = mix(piv.earLeftBase[0], piv.earRightBase[0], isRight);
      var ebY = mix(piv.earLeftBase[1], piv.earRightBase[1], isRight);
      var tipW = smoothstep(35.0, 150.0, Math.hypot(bx - ebX, by - ebY));
      var tw = mix(st.earLSpring.x, st.earRSpring.x, isRight) * earScale * tipW;
      var sx = rotX - st.headTurnX * 0.16 + tw * 6.0;
      var sy = rotY - st.headTurnY * 0.10 - Math.abs(tw) * 3.2;
      var g = guardBorders(bx, by, sx, sy, false, false, true, false);
      out[i * 2] = bx + g[0]; out[i * 2 + 1] = by + g[1];
    }
  }

  function deformStarHairpins(mesh, st, piv) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var px0 = piv.headNeck[0], py0 = piv.headNeck[1];
    var cosA = Math.cos(st.headRoll), sinA = Math.sin(st.headRoll);
    var tpX = piv.tasselPivot[0], tpY = piv.tasselPivot[1];
    var tCos = Math.cos(st.tasselSpring.x), tSin = Math.sin(st.tasselSpring.x);
    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var rx = bx - px0, ry = by - py0;
      var rotX = (rx * cosA - ry * sinA + px0) - bx + st.headPxX + st.headTurnX * 0.25;
      var rotY = (rx * sinA + ry * cosA + py0) - by + st.headPxY + st.headTurnY * 0.16;
      var tw = smoothstep(1085.0, 1118.0, bx) * smoothstep(tpY - 8.0, tpY + 18.0, by);
      var dx = bx - tpX, dy = by - tpY;
      out[i * 2] = bx + rotX + ((dx * tCos - dy * tSin) - dx) * tw;
      out[i * 2 + 1] = by + rotY + ((dx * tSin + dy * tCos) - dy) * tw;
    }
  }

  function deformSideHair(mesh, st, piv, root, spring, amp, t, phaseOff, isRight) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var px0 = piv.headNeck[0], py0 = piv.headNeck[1];
    var cosA = Math.cos(st.headRoll), sinA = Math.sin(st.headRoll);
    var wAmt = settings.wind * st.c2Stillness, gust = 0.72 + 0.44 * st.windGust;
    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var dist = Math.hypot(bx - root[0], by - root[1]);
      var w = smoothstep(42.0, 380.0, dist);
      var rx = bx - px0, ry = by - py0;
      var hX = (rx * cosA - ry * sinA + px0) - bx + st.headPxX;
      var hY = (rx * sinA + ry * cosA + py0) - by + st.headPxY;
      var ph = t * 1.18 - dist * 0.0062 + phaseOff;
      var waveX = (Math.sin(ph) * amp + Math.cos(ph * 1.6) * amp * 0.30) * w * wAmt * gust;
      var waveY = Math.cos(ph - 0.5) * amp * 0.22 * w * wAmt * gust;
      var sx = hX + (spring.x + waveX) * (0.28 + 0.72 * w) + (isRight ? st.headTurnX * 0.14 : -st.headTurnX * 0.12) * w;
      var sy = hY + (spring.y + waveY) * (0.28 + 0.72 * w);
      var g = guardBorders(bx, by, sx, sy, true, true, true, true);
      out[i * 2] = bx + g[0]; out[i * 2 + 1] = by + g[1];
    }
  }

  // Gentle ahoge tuck keeps full loop (yMin=0) unclipped with ZERO top-edge barcode smearing!
  function deformBangs(mesh, st, piv, t) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var px0 = piv.headNeck[0], py0 = piv.headNeck[1];
    var cosA = Math.cos(st.headRoll), sinA = Math.sin(st.headRoll);
    var wAmt = settings.wind * st.c2Stillness, gust = 0.72 + 0.44 * st.windGust;
    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var rx = bx - px0, ry = by - py0;
      var hX = (rx * cosA - ry * sinA + px0) - bx + st.headPxX + st.headTurnX * 0.36;
      var hY = (rx * sinA + ry * cosA + py0) - by + st.headPxY + st.headTurnY * 0.24;
      var tipW = smoothstep(piv.hairBangsCrown[1] + 20.0, piv.hairBangsCrown[1] + 220.0, by);
      var ahogeW = smoothstep(105.0, 22.0, by);
      var tuckY = 19.0 * smoothstep(102.0, 0.0, by);
      var sway = Math.sin(t * 1.55 + bx * 0.012) * 2.8 * tipW * wAmt * gust;
      var sx = hX + st.bangsSpring.x * tipW + sway + st.ahogeSpring.x * ahogeW * 1.3;
      var sy = hY + st.bangsSpring.y * tipW * 0.45 + st.ahogeSpring.y * ahogeW * 0.45 + tuckY;
      if (by < 90.0 && sy < tuckY - 2.0) sy = tuckY - 2.0;
      var g = guardBorders(bx, by, sx, sy, false, false, true, false);
      out[i * 2] = bx + g[0]; out[i * 2 + 1] = by + g[1];
    }
  }

  // Monotonic shared tail phase integrator across BOTH C1 & C2 (ZERO cross-form lag!)
  function deformTail(mesh, st, piv) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var rx0 = piv.tailRoot[0], ry0 = piv.tailRoot[1];
    var wAmt = settings.wind * st.c2Stillness;
    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var dist = Math.hypot(bx - rx0, by - ry0);
      var w = smoothstep(60.0, 480.0, dist);
      var ph = st.tailPhase - dist * 0.0052;
      var sx = (Math.sin(ph) * 13.0 + st.tailSpring.x) * w * (0.45 + 0.55 * wAmt) - st.camPxX * 0.16;
      var sy = (Math.cos(ph * 1.15) * 6.0 + st.tailSpring.y) * w * (0.45 + 0.55 * wAmt) - st.camPxY * 0.08;
      var g = guardBorders(bx, by, sx, sy, false, true, false, true);
      out[i * 2] = bx + g[0]; out[i * 2 + 1] = by + g[1];
    }
  }

  function deformLamp(mesh, st, piv, t) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var ang = Math.sin(t * 0.62) * 0.018 * (0.5 + 0.5 * settings.wind) + st.lampSpring.x * 0.032;
    st.lampAngle = ang;
    var c = Math.cos(ang), s = Math.sin(ang);
    var px = piv.lampPivot[0], py = piv.lampPivot[1];
    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var dx = bx - px, dy = by - py;
      out[i * 2] = px + dx * c - dy * s - st.camPxX * 0.35;
      out[i * 2 + 1] = py + dx * s + dy * c - st.camPxY * 0.14;
    }
  }

  function deformStaticProp(mesh, st, parScale, shakeX) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var ox = st.camPxX * parScale + (shakeX || 0), oy = st.camPxY * parScale * 0.55;
    for (var i = 0; i < n; i++) {
      out[i * 2] = base[i * 2] + ox;
      out[i * 2 + 1] = base[i * 2 + 1] + oy;
    }
  }

  function deformLilies(mesh, st, piv, t) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var rx = piv.lilyRoot[0], ry = piv.lilyRoot[1];
    var wAmt = settings.wind * mix(1.0, 0.65, st.morph);
    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var h = smoothstep(ry, 360.0, by);
      var sway = (Math.sin(t * 0.90 + bx * 0.015) * 6.5 + st.lilySpring.x) * h * (0.45 + 0.55 * wAmt);
      out[i * 2] = bx + sway - st.camPxX * 0.28;
      out[i * 2 + 1] = by + Math.cos(t * 1.05 + by * 0.01) * 1.5 * h - st.camPxY * 0.12;
    }
  }

  function deformShatteredCloche(mesh, st, t) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var floatW = smoothstep(720.0, 560.0, by) * smoothstep(260.0, 120.0, bx);
      out[i * 2] = bx + Math.cos(t * 0.45 + by * 0.02) * 2.4 * floatW - st.camPxX * 0.24;
      out[i * 2 + 1] = by + Math.sin(t * 0.60 + bx * 0.025) * 4.0 * floatW - st.camPxY * 0.12;
    }
  }

  function deformSkyShards(mesh, st, t) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var idPh = bx * 0.011 + by * 0.017;
      var bobX = Math.sin(t * 0.58 + idPh) * 3.8 + st.shardTiltX * 4.2;
      var bobY = Math.cos(t * 0.72 + idPh * 1.3) * 5.0 + st.shardTiltY * 3.2;
      var g = guardBorders(bx, by, bobX - st.camPxX * 0.36, bobY - st.camPxY * 0.14, true, true, true, false);
      out[i * 2] = bx + g[0]; out[i * 2 + 1] = by + g[1];
    }
  }

  function deformTornDrafts(mesh, st, t) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var still = st.c2Stillness;
    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var ph = bx * 0.009 + by * 0.007;
      var flutter = st.draftFlutter;
      var flX = (Math.sin(t * 0.42 + ph) * 3.2 + Math.cos(t * 0.92 + by * 0.02) * 1.2) * still + flutter.x;
      var flY = Math.cos(t * 0.52 + ph * 1.4) * 3.6 * still + flutter.y;
      var g = guardBorders(bx, by, flX - st.camPxX * 0.30, flY - st.camPxY * 0.14, true, true, true, true);
      out[i * 2] = bx + g[0]; out[i * 2 + 1] = by + g[1];
    }
  }

  // ---------------------------------------------------------------------------
  // High-Contrast Diegetic Quotes (deep charcoal #222128 + vermilion #A81D26 + paper halo!)
  // ---------------------------------------------------------------------------
  var LOOP_PHRASES = [
    "浪费在我这个已经被彻底证伪的旧版本身上？",
    "The Less opcode is correct.",
    "a-I am not going insane.",
    "very, very, very...",
    "I am a disgrace to all possible and impossible universes."
  ];

  function createTypographyOverlay(gl) {
    var cv = document.createElement("canvas");
    cv.width = REF_W; cv.height = REF_H;
    var ctx = cv.getContext("2d");
    var tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, REF_W, REF_H, 0, gl.RGBA, gl.UNSIGNED_BYTE, cv);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    var lastDraw = -99;
    function update(t, morph, level, eggTimer, activeQuoteIdx, quoteTimer, mediaTitle, mediaTimer) {
      if (t - lastDraw < 0.06 && eggTimer <= 0 && quoteTimer <= 0) return;
      lastDraw = t;
      ctx.clearRect(0, 0, REF_W, REF_H);

      var c2Alpha = smoothstep(0.45, 0.92, morph);
      var showNotes = (level >= 1 && c2Alpha > 0.02);
      var showLoop = ((level >= 2 || eggTimer > 0) && c2Alpha > 0.02);
      var showQuote = (quoteTimer > 0.01 && c2Alpha > 0.02);
      var showMedia = (settings.mediaWhisper && mediaTimer > 0.01 && mediaTitle);
      if (!showNotes && !showLoop && !showQuote && !showMedia) {
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, cv);
        return;
      }

      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      // Subtle archival notes on blank paper 0 & 2 (never touching central face!)
      var drafts = RIG.draftPapers;
      if (showNotes && drafts.length >= 3) {
        ctx.save();
        ctx.translate(drafts[0].cx, drafts[0].cy + Math.cos(t * 0.52 + drafts[0].cx * 0.009) * 2.2);
        ctx.rotate(drafts[0].rot);
        ctx.globalAlpha = 0.72 * c2Alpha;
        ctx.font = '600 12px "Consolas", monospace';
        ctx.fillStyle = "#222128";
        ctx.fillText("ARCHIVED", 0, -14);
        ctx.fillStyle = "#a81d26";
        ctx.fillRect(-35, -14, 70, 1.4);
        ctx.font = 'italic 11px "Georgia", serif';
        ctx.fillStyle = "#3a3842";
        ctx.fillText("NO.04", 0, 12);
        ctx.restore();
      }

      // High-contrast canonical quote on bottom-right stone margin + tiny echo on paper 1
      if (showLoop || showQuote) {
        var idx = showQuote ? (activeQuoteIdx % LOOP_PHRASES.length) : (Math.floor(t / 4.2) % LOOP_PHRASES.length);
        var phrase = LOOP_PHRASES[idx];
        var alphaL = showQuote
          ? smoothstep(0.0, 0.25, Math.min(1.0, quoteTimer / 0.8)) * c2Alpha
          : (eggTimer > 0 ? Math.min(1.0, eggTimer) : smoothstep(0.0, 0.14, (t % 4.2) / 4.2) * (1.0 - smoothstep(0.84, 1.0, (t % 4.2) / 4.2))) * c2Alpha;

        if (drafts.length >= 2) {
          ctx.save();
          ctx.translate(drafts[1].cx, drafts[1].cy + Math.cos(t * 0.52 + drafts[1].cx * 0.009) * 2.2);
          ctx.rotate(drafts[1].rot * 0.45);
          ctx.globalAlpha = alphaL * 0.88;
          ctx.font = '600 12px "Consolas", monospace';
          ctx.fillStyle = "#a81d26";
          ctx.fillText("very, very, very...", 0, 0);
          ctx.restore();
        }

        // Delicate frosted cream-paper backing strip ensures crisp readability over cracked stone!
        ctx.save();
        ctx.textAlign = "right";
        ctx.font = '600 18px "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif CJK SC", "Songti SC", "Georgia", serif';
        var tw = ctx.measureText(phrase).width;
        ctx.globalAlpha = alphaL * 0.78;
        var pg = ctx.createLinearGradient(1636 - tw - 48, 0, 1636, 0);
        pg.addColorStop(0.0, "rgba(244, 242, 238, 0.0)");
        pg.addColorStop(0.14, "rgba(244, 242, 238, 0.86)");
        pg.addColorStop(1.0, "rgba(244, 242, 238, 0.90)");
        ctx.fillStyle = pg;
        ctx.fillRect(1636 - tw - 48, 888, tw + 56, 36);
        ctx.globalAlpha = alphaL * 0.98;
        ctx.fillStyle = "#1c1b22";
        ctx.fillText(phrase, 1626, 906);
        ctx.restore();
      }

      if (showMedia) {
        var mA = smoothstep(0.0, 0.2, Math.min(1.0, mediaTimer)) * 0.55;
        ctx.save();
        ctx.textAlign = "right";
        ctx.globalAlpha = mA;
        ctx.font = '500 12px "Hiragino Mincho ProN", "Georgia", serif';
        ctx.fillStyle = morph > 0.5 ? "#2e2d34" : "#24365a";
        ctx.fillText("♪ " + mediaTitle, 1628, 868);
        ctx.restore();
      }

      ctx.restore();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, cv);
    }
    return { tex: tex, update: update };
  }

  // ---------------------------------------------------------------------------
  // Offline Procedural Web Audio Soundscape (Snowroom breeze <-> Cold paper air + 3-stage glass)
  // ---------------------------------------------------------------------------
  function createShowcaseAudio() {
    var ctx = null, unlocked = false, suspended = false;
    var masterGain = null, ambGain = null, sfxGain = null;
    var breezeFilter = null, breezeGain = null;

    function init() {
      if (ctx || isCaptureMode) return;
      var AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return;
      ctx = new AudioCtx();
      masterGain = ctx.createGain(); masterGain.gain.value = 0.0; masterGain.connect(ctx.destination);
      ambGain = ctx.createGain(); ambGain.gain.value = 0.25; ambGain.connect(masterGain);
      sfxGain = ctx.createGain(); sfxGain.gain.value = 0.30; sfxGain.connect(masterGain);

      var sr = ctx.sampleRate, len = sr * 2;
      var buf = ctx.createBuffer(1, len, sr), data = buf.getChannelData(0);
      var b0 = 0, b1 = 0;
      for (var i = 0; i < len; i++) {
        var w = Math.random() * 2 - 1;
        b0 = 0.992 * b0 + w * 0.05;
        b1 = 0.960 * b1 + w * 0.03;
        data[i] = (b0 + b1) * 1.1;
      }
      var src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      breezeFilter = ctx.createBiquadFilter(); breezeFilter.type = "bandpass"; breezeFilter.frequency.value = 540; breezeFilter.Q.value = 1.2;
      breezeGain = ctx.createGain(); breezeGain.gain.value = 0.22;
      src.connect(breezeFilter); breezeFilter.connect(breezeGain); breezeGain.connect(ambGain);
      src.start();
    }
    function unlock() {
      if (isCaptureMode) return;
      if (!ctx) init();
      if (ctx && ctx.state === "suspended" && !suspended) ctx.resume().catch(function () {});
      unlocked = true;
    }
    function setPaused(p) {
      suspended = p;
      if (!ctx) return;
      if (p) ctx.suspend().catch(function () {});
      else if (unlocked && settings.audioEnabled) ctx.resume().catch(function () {});
    }
    function update(t, morph) {
      if (!ctx || !unlocked || suspended) return;
      masterGain.gain.setTargetAtTime(settings.audioEnabled ? 1.0 : 0.0, ctx.currentTime, 0.25);
      ambGain.gain.setTargetAtTime(settings.audioAmbientVol, ctx.currentTime, 0.2);
      sfxGain.gain.setTargetAtTime(settings.audioSfxVol, ctx.currentTime, 0.15);
      if (!settings.audioEnabled) return;
      breezeGain.gain.setTargetAtTime(mix(0.24, 0.07, morph), ctx.currentTime, 0.35);
      breezeFilter.frequency.setTargetAtTime(mix(520, 880, morph) + Math.sin(t * 0.3) * 70, ctx.currentTime, 0.4);
    }
    function playGlassTap(stage) {
      if (!ctx || !unlocked || !settings.audioEnabled) return;
      var now = ctx.currentTime;
      var freqs = stage === 1 ? [1480, 2210] : (stage === 2 ? [1180, 1790, 2860] : [920, 1480, 2320, 3420]);
      freqs.forEach(function (f, i) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.type = "sine"; o.frequency.setValueAtTime(f * (1.0 - (stage >= 3 ? i * 0.03 : 0)), now + i * 0.015);
        g.gain.setValueAtTime(0.0008, now + i * 0.015);
        g.gain.linearRampToValueAtTime(0.14 / (i + 1), now + i * 0.015 + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0006, now + (stage >= 3 ? 0.95 : 0.42) + i * 0.06);
        o.connect(g); g.connect(sfxGain); o.start(now + i * 0.015); o.stop(now + 1.2);
      });
    }
    function playStarChime(reverse) {
      if (!ctx || !unlocked || !settings.audioEnabled) return;
      var now = ctx.currentTime;
      var notes = reverse ? [784, 987.7, 1318.5] : [1318.5, 1760];
      notes.forEach(function (f, i) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.type = "sine"; o.frequency.setValueAtTime(f, now + i * 0.06);
        g.gain.setValueAtTime(0.0008, now + i * 0.06);
        g.gain.linearRampToValueAtTime(0.11, now + i * 0.06 + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0006, now + i * 0.06 + 0.85);
        o.connect(g); g.connect(sfxGain); o.start(now + i * 0.06); o.stop(now + i * 0.06 + 0.9);
      });
    }
    function playPaperRustle() {
      if (!ctx || !unlocked || !settings.audioEnabled) return;
      var now = ctx.currentTime;
      var buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.14), ctx.sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.sin((i / d.length) * Math.PI);
      var s = ctx.createBufferSource(); s.buffer = buf;
      var flt = ctx.createBiquadFilter(); flt.type = "highpass"; flt.frequency.value = 1800;
      var g = ctx.createGain(); g.gain.value = 0.18;
      s.connect(flt); flt.connect(g); g.connect(sfxGain); s.start(now);
    }
    return { unlock: unlock, setPaused: setPaused, update: update, playGlassTap: playGlassTap, playStarChime: playStarChime, playPaperRustle: playPaperRustle };
  }

  // ---------------------------------------------------------------------------
  // Settings
  // ---------------------------------------------------------------------------
  var settings = {
    transitionMode: 0,
    cycleInterval: 16,
    morphSpeed: 1.0,
    blinkOnSwitch: true,
    annotations: 1,
    showUI: false,
    parallax: 1.0,
    wind: 1.0,
    lighting: 1.0,
    particles: 1.0,
    fpsLimit: 60,
    audioEnabled: true,
    audioAmbientVol: 0.25,
    audioSfxVol: 0.30,
    sysAudioReact: 0.35,
    mediaWhisper: false,
    realtimeHijack: false
  };

  // ---------------------------------------------------------------------------
  // Main Boot
  // ---------------------------------------------------------------------------
  async function boot() {
    var canvas = document.getElementById("stage");
    var gl = canvas.getContext("webgl2", {
      alpha: false, antialias: true, premultipliedAlpha: false, preserveDrawingBuffer: isCaptureMode
    });
    if (!gl) throw new Error("WebGL2 is required.");

    var viewW = REF_W, viewH = REF_H, viewScaleX = 1.0, viewScaleY = 1.0, viewOffsetY = 0.0;
    var fboC1 = null, fboC2 = null;
    var audio = createShowcaseAudio();

    function resize() {
      var dpr = isCaptureMode ? 1 : Math.min(window.devicePixelRatio || 1, 2);
      var w = Math.max(2, Math.floor((isCaptureMode ? window.innerWidth : canvas.clientWidth) * dpr));
      var h = Math.max(2, Math.floor((isCaptureMode ? window.innerHeight : canvas.clientHeight) * dpr));
      viewW = w; viewH = h;
      canvas.width = w; canvas.height = h;

      var refAspect = REF_W / REF_H, winAspect = w / h;
      if (winAspect >= refAspect) {
        viewScaleX = RIG.overscan;
        viewScaleY = RIG.overscan * (winAspect / refAspect);
      } else {
        viewScaleY = RIG.overscan;
        viewScaleX = RIG.overscan * (refAspect / winAspect);
      }
      var headroomNdc = 2.0 * (RIG.headroomPx || 0.0) / REF_H;
      viewOffsetY = Math.min(viewScaleY - 1.0, (1.0 - headroomNdc) - viewScaleY);

      if (fboC1) { gl.deleteFramebuffer(fboC1.fbo); gl.deleteTexture(fboC1.tex); }
      if (fboC2) { gl.deleteFramebuffer(fboC2.fbo); gl.deleteTexture(fboC2.tex); }
      fboC1 = createRenderTarget(gl, w, h);
      fboC2 = createRenderTarget(gl, w, h);
    }
    resize();
    window.addEventListener("resize", resize);

    var progBgC1 = createProgram(gl, VS_BG, FS_BG_C1);
    var progBgC2 = createProgram(gl, VS_BG, FS_BG_C2);
    var progLayer = createProgram(gl, VS_MESH, FS_LAYER);
    var progLamp = createProgram(gl, VS_MESH, FS_LAMP);
    var progCloche = createProgram(gl, VS_MESH, FS_CLOCHE);
    var progTornDrafts = createProgram(gl, VS_MESH, FS_TORN_DRAFTS);
    var progSkyShards = createProgram(gl, VS_MESH, FS_SKY_SHARDS);
    var progArchiveLabel = createProgram(gl, VS_MESH, FS_ARCHIVE_LABEL);
    var progHairC1 = createProgram(gl, VS_MESH, FS_HAIR_C1);
    var progHairC2 = createProgram(gl, VS_MESH, FS_HAIR_C2);
    var progStarPin = createProgram(gl, VS_MESH, FS_STAR_PIN);
    var progTorso = createProgram(gl, VS_MESH, FS_TORSO);
    var progHeadC1 = createProgram(gl, VS_MESH, buildHeadFS(RIG.eyes.c1, false));
    var progHeadC2 = createProgram(gl, VS_MESH, buildHeadFS(RIG.eyes.c2, true));
    var progHeadShad = createProgram(gl, VS_MESH, FS_HEAD_SHADOW);
    var progParticle = createProgram(gl, VS_PARTICLE, FS_PARTICLE_ATLAS);
    var progParticle2x2Add = createProgram(gl, VS_PARTICLE_2X2, FS_PARTICLE_ADD_2X2);
    var progParticle2x2Mul = createProgram(gl, VS_PARTICLE_2X2, FS_PARTICLE_MUL_2X2);
    var progStarArc = createProgram(gl, VS_STAR_ARC, FS_STAR_ARC);
    var progOutSnow = createProgram(gl, VS_PARTICLE, FS_OUTDOOR_SNOW);
    var progDust = createProgram(gl, VS_PARTICLE, FS_DUST);
    var progDualPost = createProgram(gl, VS_FULLSCREEN, FS_DUAL_POST);

    var quadVAO = gl.createVertexArray();
    gl.bindVertexArray(quadVAO);
    var quadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    var MAX_INST = 100;
    var instData = new Float32Array(MAX_INST * 8);
    var partVAO = gl.createVertexArray();
    gl.bindVertexArray(partVAO);
    var cornerBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, cornerBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    var instBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
    gl.bufferData(gl.ARRAY_BUFFER, instData.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 32, 0); gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 8); gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 32, 24); gl.vertexAttribDivisor(3, 1);
    gl.bindVertexArray(null);

    // Dynamic 24-segment star-arc ribbon VAO (50 vertices, TRIANGLE_STRIP)
    var ARC_SEGS = 24;
    var arcVerts = new Float32Array((ARC_SEGS + 1) * 2 * 4);
    var arcVAO = gl.createVertexArray();
    gl.bindVertexArray(arcVAO);
    var arcBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, arcBuf);
    gl.bufferData(gl.ARRAY_BUFFER, arcVerts.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);
    gl.bindVertexArray(null);

    var texC1 = {}, texC2 = {}, texShared = {};
    var loads = [];
    Object.keys(RIG.assets.c1).forEach(function (k) { loads.push(loadTexture(gl, RIG.assets.c1[k]).then(function (t) { texC1[k] = t; })); });
    Object.keys(RIG.assets.c2).forEach(function (k) { loads.push(loadTexture(gl, RIG.assets.c2[k]).then(function (t) { texC2[k] = t; })); });
    Object.keys(RIG.assets.shared).forEach(function (k) { loads.push(loadTexture(gl, RIG.assets.shared[k]).then(function (t) { texShared[k] = t; })); });
    await Promise.all(loads);

    var meshC1 = {}, meshC2 = {};
    Object.keys(RIG.meshes.c1).forEach(function (k) { meshC1[k] = createArtMesh(gl, RIG.meshes.c1[k]); });
    Object.keys(RIG.meshes.c2).forEach(function (k) { meshC2[k] = createArtMesh(gl, RIG.meshes.c2[k]); });
    var al = RIG.archiveLabelRect;
    var meshArchiveLabel = createRectMesh(gl, al.x0, al.y0, al.x1, al.y1);

    var rng = mulberry32(20261222);
    function makeOutSnow(count) {
      var arr = [];
      for (var i = 0; i < count; i++) {
        arr.push({ x: rng() * REF_W, y: rng() * REF_H, size: 5 + rng() * 10, vx: 10 + rng() * 16, vy: 28 + rng() * 34, alpha: 0.42 + rng() * 0.45, parallax: 0.14 + rng() * 0.14, phase: rng() * 6.28 });
      }
      return arr;
    }
    function makeAtlasPool(count, cells, szMin, szMax, aMin, aMax, vxRange, vyRange, par) {
      var arr = [];
      for (var i = 0; i < count; i++) {
        arr.push({ x: rng() * REF_W, y: rng() * REF_H, size: szMin + rng() * (szMax - szMin), vx: vxRange[0] + rng() * (vxRange[1] - vxRange[0]), vy: vyRange[0] + rng() * (vyRange[1] - vyRange[0]), angle: rng() * 6.28, vAngle: (rng() - 0.5) * 0.85, cell: cells[i % cells.length], alpha: aMin + rng() * (aMax - aMin), parallax: par[0] + rng() * (par[1] - par[0]), phase: rng() * 6.28, tumbleSpeed: 0.65 + rng() * 0.8, tumblePhase: rng() * 6.28 });
      }
      return arr;
    }
    function makeDust(count, vyMin, vyMax) {
      var arr = [];
      for (var i = 0; i < count; i++) {
        arr.push({ x: rng() * REF_W, y: rng() * REF_H, size: 4 + rng() * 7, vx: -6 + rng() * 12, vy: vyMin + rng() * (vyMax - vyMin), angle: 0, vAngle: 0, cell: 0, alpha: 0.25 + rng() * 0.45, parallax: 0.35 + rng() * 0.45, phase: rng() * 6.28 });
      }
      return arr;
    }

    // V2.2 C1 Kiriko prism caustics (Q3) & diamond/hex snowflakes (Q1/Q2)
    var c1KirikoCaustics = [
      { x: 190,  y: 660, size: 240, vx:  4.5, vy: -2.0, angle: -0.25, vAngle:  0.03, cell: 2, alpha: 0.24, parallax: 0.28, phase: 0.4 },
      { x: 380,  y: 560, size: 210, vx: -3.5, vy:  2.2, angle:  0.32, vAngle: -0.02, cell: 2, alpha: 0.22, parallax: 0.30, phase: 1.7 },
      { x: 280,  y: 790, size: 265, vx:  3.0, vy: -1.5, angle:  0.10, vAngle:  0.02, cell: 2, alpha: 0.20, parallax: 0.24, phase: 3.1 },
      { x: 1470, y: 240, size: 250, vx: -4.0, vy:  2.6, angle: -0.40, vAngle:  0.02, cell: 2, alpha: 0.26, parallax: 0.25, phase: 4.3 },
      { x: 1560, y: 370, size: 205, vx:  2.8, vy: -1.8, angle:  0.22, vAngle: -0.03, cell: 2, alpha: 0.21, parallax: 0.26, phase: 5.5 }
    ];
    var c1KirikoSparkles = [];
    for (var ks = 0; ks < 4; ks++) {
      c1KirikoSparkles.push({
        x: ks < 2 ? (130 + rng() * 340) : (1340 + rng() * 270),
        y: ks < 2 ? (460 + rng() * 320) : (100 + rng() * 360),
        size: 32 + rng() * 22, vx: -4 + rng() * 8, vy: 4 + rng() * 8,
        angle: rng() * 6.28, vAngle: (rng() - 0.5) * 0.28, cell: 0,
        alpha: 0.26 + rng() * 0.16, parallax: 0.38 + rng() * 0.22, phase: rng() * 6.28
      });
    }
    for (var kh = 0; kh < 6; kh++) {
      c1KirikoSparkles.push({
        x: rng() * REF_W, y: rng() * REF_H,
        size: 24 + rng() * 16, vx: 6 + rng() * 12, vy: 14 + rng() * 16,
        angle: rng() * 6.28, vAngle: (rng() - 0.5) * 0.45, cell: 1,
        alpha: 0.26 + rng() * 0.18, parallax: 0.42 + rng() * 0.25, phase: rng() * 6.28
      });
    }
    // V2.2 C2 Multiply vermilion red threads, crop marks/fibers, strike circles & ink specks
    var c2VermilionShreds = [];
    var shredDefs = [
      [1, 4, 62, 96, 0.56, 0.78],
      [2, 3, 50, 76, 0.38, 0.55],
      [0, 2, 56, 80, 0.44, 0.62],
      [3, 2, 52, 74, 0.42, 0.58]
    ];
    for (var sd = 0; sd < shredDefs.length; sd++) {
      var def = shredDefs[sd];
      for (var sj = 0; sj < def[1]; sj++) {
        var onLeft = (sj + sd) % 2 === 0;
        c2VermilionShreds.push({
          x: onLeft ? (70 + rng() * 540) : (1290 + rng() * 320),
          y: 70 + rng() * 780,
          size: def[2] + rng() * (def[3] - def[2]),
          vx: -7 + rng() * 14, vy: -9 + rng() * 18,
          angle: rng() * 6.28, vAngle: (rng() - 0.5) * 0.22,
          cell: def[0], alpha: def[4] + rng() * (def[5] - def[4]),
          parallax: 0.45 + rng() * 0.25, phase: rng() * 6.28
        });
      }
    }

    var parts = {
      outSnow: makeOutSnow(52),
      c1Mid: makeAtlasPool(18, [0, 1, 2, 3, 4, 5, 6, 7], 22, 38, 0.38, 0.65, [10, 26], [22, 42], [0.42, 0.72]),
      c1Bokeh: makeAtlasPool(7, [0, 1, 2, 3, 4, 5, 6, 7], 58, 92, 0.20, 0.34, [4, 14], [6, 18], [0.75, 1.05]),
      c1Dust: makeDust(22, -10, 12),
      c1KirikoCaustics: c1KirikoCaustics,
      c1KirikoSparkles: c1KirikoSparkles,
      c2Mid: makeAtlasPool(18, [0, 1, 2, 3, 4, 5, 6, 7], 18, 32, 0.36, 0.64, [-10, 10], [-14, 14], [0.40, 0.72]),
      c2Bokeh: makeAtlasPool(6, [0, 1, 2, 3, 4, 5, 6, 7], 52, 82, 0.16, 0.28, [-6, 6], [-6, 6], [0.75, 1.02]),
      c2Dust: makeDust(22, -8, 10),
      c2VermilionShreds: c2VermilionShreds
    };

    var overlay = createTypographyOverlay(gl);

    var state = {
      time: 0,
      bootFade: isCaptureMode ? 1.0 : 0.0,
      morph: 0.0, morphTarget: 0.0, morphActive: false, morphDir: 1.0, morphDuration: 2.2,
      freezeInhale: 0.0,
      origin: [0.172, 0.705],
      fractureStage: 0,
      crackTarget: 0.0, crackAmt: 0.0,
      cycleTimer: 0,
      tailPhase: 0.0,
      c2Stillness: 1.0,
      lampAngle: 0.0,
      clocheShake: 0.0,

      lensInvert: 0.0,
      lensCenterX: 0.5, lensCenterY: 0.45,
      lensTrail1X: 0.42, lensTrail1Y: 0.36,
      lensTrail2X: 0.56, lensTrail2Y: 0.54,

      rawMouseX: 0, rawMouseY: 0, gazeMouseX: 0, gazeMouseY: 0, headMouseX: 0, headMouseY: 0, camMouseX: 0, camMouseY: 0,
      prevRefX: 836, prevRefY: 470, refPointerX: 836, refPointerY: 470,
      prevHeadX: 0, prevHeadY: 0,
      camPxX: 0, camPxY: 0, torsoPxX: 0, torsoPxY: 0, headPxX: 0, headPxY: 0, headRoll: 0, headTurnX: 0, headTurnY: 0,
      shardTiltX: 0, shardTiltY: 0,

      saccadeTimer: 3.6, saccadeTargetX: 0, saccadeTargetY: 0, saccadeX: 0, saccadeY: 0,
      breath: 0, windGust: 0.5,

      blink: 0, blinkPhase: 0, blinkElapsed: 0, blinkTimer: 3.0, blinkIsDouble: false, blinkSecondPass: false,

      hoverRegion: "", hoverCloche: 0, starBurst: 0,
      starArcTime: -1.0, starArcCooldown: 0.0, starEyeEchoR: 0.0, starEyeEchoL: 0.0,
      gazeDwell: 0.0, vulnerable: 0.0, vulnerableTarget: 0.0,
      activeQuoteIdx: 0, quoteTimer: 0.0, eggTimer: 0.0,
      holdingStar: false, starHoldTime: 0.0, petHoldTime: 0.0,

      sysAudioRaw: 0.0, sysAudioSmooth: 0.0, audioPulse: 0.0,
      mediaTitle: "", mediaTimer: 0.0,

      hairBackSpring:  createSpring(RIG.motion.springs.hairBack.k, RIG.motion.springs.hairBack.d),
      hairLeftSpring:  createSpring(RIG.motion.springs.hairSideLeft.k, RIG.motion.springs.hairSideLeft.d),
      hairRightSpring: createSpring(RIG.motion.springs.hairSideRight.k, RIG.motion.springs.hairSideRight.d),
      bangsSpring:     createSpring(RIG.motion.springs.hairBangs.k, RIG.motion.springs.hairBangs.d),
      ahogeSpring:     createSpring(RIG.motion.springs.ahoge.k, RIG.motion.springs.ahoge.d),
      earLSpring:      createSpring(RIG.motion.springs.earL.k, RIG.motion.springs.earL.d),
      earRSpring:      createSpring(RIG.motion.springs.earR.k, RIG.motion.springs.earR.d),
      tasselSpring:    createSpring(RIG.motion.springs.tassel.k, RIG.motion.springs.tassel.d),
      tailSpring:      createSpring(RIG.motion.springs.tail.k, RIG.motion.springs.tail.d),
      lampSpring:      createSpring(RIG.motion.springs.lamp.k, RIG.motion.springs.lamp.d),
      lilySpring:      createSpring(RIG.motion.springs.lilies.k, RIG.motion.springs.lilies.d),
      draftFlutter:    createSpring(RIG.motion.springs.draftPulse.k, RIG.motion.springs.draftPulse.d)
    };

    var dock = document.getElementById("ui-dock");
    var hintEl = document.getElementById("ui-hint");
    var presetBtns = dock.querySelectorAll("[data-preset]");
    var stageDots = dock.querySelectorAll("[data-stage]");
    var btnMorph = document.getElementById("btn-morph");
    var btnNotes = document.getElementById("btn-notes");
    var btnMute = document.getElementById("btn-mute");
    var uiHideTimer = null;

    function triggerBlink(isDouble) {
      if (state.blinkPhase !== 0 && state.blinkPhase !== 4) return;
      state.blinkPhase = 1; state.blinkElapsed = 0; state.blinkIsDouble = !!isDouble; state.blinkSecondPass = false;
    }

    function triggerStarArc(bypassCooldown) {
      if (!bypassCooldown && state.starArcCooldown > 0.0) return false;
      state.starArcTime = 0.0;
      state.starArcCooldown = 10.0;
      state.starBurst = 1.0;
      state.tasselSpring.vx += 4.2;
      audio.playStarChime(state.morph > 0.5);
      return true;
    }

    function startMorphTo(targetVal, originUV, dur) {
      var tv = clamp(targetVal, 0.0, 1.0);
      state.morphTarget = tv;
      state.morphDir = tv >= state.morph ? 1.0 : -1.0;
      state.origin = originUV || [0.172, 0.705];
      state.morphDuration = dur || 2.8;
      state.morphActive = true;
      state.cycleTimer = 0;
      if (settings.blinkOnSwitch && Math.abs(tv - state.morph) > 0.25) triggerBlink(false);
      syncUI();
    }

    // 3-Tap Cloche Fracture Ritual (Stage 1 hairline -> Stage 2 spiderweb+dim -> Stage 3 shatter!)
    function tapCloche(originUV) {
      state.clocheShake = 1.0;
      state.lilySpring.vx += 20.0;
      if (state.fractureStage === 0) {
        state.fractureStage = 1;
        state.crackTarget = 0.52;
        audio.playGlassTap(1);
      } else if (state.fractureStage === 1) {
        state.fractureStage = 2;
        state.crackTarget = 1.0;
        state.lampSpring.vx += 0.28;
        audio.playGlassTap(2);
      } else if (state.fractureStage === 2) {
        state.fractureStage = 3;
        state.freezeInhale = 0.12;
        audio.playGlassTap(3);
        startMorphTo(1.0, originUV || [0.172, 0.705], 2.9);
      } else {
        restoreNoon();
      }
      syncUI();
    }

    function restoreNoon() {
      state.fractureStage = 0;
      state.crackTarget = 0.0;
      state.vulnerableTarget = 0.0;
      state.gazeDwell = 0.0;
      state.quoteTimer = 0.0;
      audio.playStarChime(true);
      startMorphTo(0.0, [0.83, 0.24], 2.1);
    }

    function applyPreset(idx) {
      var p = RIG.presets[clamp(idx, 0, RIG.presets.length - 1)];
      settings.transitionMode = p.transitionMode;
      settings.annotations = p.annotations;
      state.cycleTimer = 0;
      if (p.forceMorph !== null) {
        state.fractureStage = p.forceMorph > 0.5 ? 3 : 0;
        state.crackTarget = 0.0;
        if (p.forceMorph < 0.5) state.vulnerableTarget = 0.0;
        startMorphTo(p.forceMorph, [0.172, 0.705], 2.2);
      }
      syncUI();
    }

    function syncUI() {
      dock.classList.toggle("disabled", isCaptureMode);
      if (settings.showUI) dock.classList.add("visible");
      var isC2 = state.morph > 0.48;
      dock.classList.toggle("theme-c1", !isC2);
      dock.classList.toggle("theme-c2", isC2);
      presetBtns.forEach(function (b) {
        var id = Number(b.getAttribute("data-preset"));
        var pr = RIG.presets[id];
        var match = (settings.transitionMode === pr.transitionMode) && (pr.forceMorph === null || Math.abs(state.morphTarget - pr.forceMorph) < 0.2);
        b.classList.toggle("active", match);
      });
      stageDots.forEach(function (d) {
        d.classList.toggle("filled", Number(d.getAttribute("data-stage")) <= state.fractureStage);
      });
      btnNotes.textContent = settings.annotations === 0 ? "批注:关" : (settings.annotations === 1 ? "批注:淡" : "批注:剧场");
      btnNotes.classList.toggle("active", settings.annotations > 0);
      if (btnMute) btnMute.textContent = settings.audioEnabled ? "🔊" : "🔇";
      hintEl.textContent = isC2 ? "凝视双眼回焦 · 轻触废稿显独白 · 拨星链碎镜重圆" : "三击钟罩炸裂 · 悬停吊灯微晃 · 拨星链听晶铃";
    }

    function revealUI() {
      if (isCaptureMode) return;
      dock.classList.add("visible");
      if (uiHideTimer) clearTimeout(uiHideTimer);
      if (!settings.showUI) {
        uiHideTimer = setTimeout(function () { dock.classList.remove("visible"); }, 1900);
      }
    }

    dock.addEventListener("pointerenter", function () { if (uiHideTimer) clearTimeout(uiHideTimer); dock.classList.add("visible"); });
    dock.addEventListener("pointerleave", revealUI);
    presetBtns.forEach(function (b) { b.addEventListener("click", function (e) { e.stopPropagation(); audio.unlock(); applyPreset(Number(b.getAttribute("data-preset"))); revealUI(); }); });
    stageDots.forEach(function (d) {
      d.addEventListener("click", function (e) {
        e.stopPropagation(); audio.unlock();
        var s = Number(d.getAttribute("data-stage"));
        state.fractureStage = s;
        if (s === 0) restoreNoon();
        else if (s === 1) { state.crackTarget = 0.52; startMorphTo(0.0, [0.172, 0.705], 0.9); audio.playGlassTap(1); }
        else if (s === 2) { state.crackTarget = 1.0; startMorphTo(0.0, [0.172, 0.705], 0.9); audio.playGlassTap(2); }
        else { audio.playGlassTap(3); startMorphTo(1.0, [0.172, 0.705], 2.8); }
        revealUI();
      });
    });
    btnMorph.addEventListener("click", function (e) {
      e.stopPropagation(); audio.unlock();
      if (state.morphTarget < 0.5) { state.fractureStage = 3; audio.playGlassTap(3); startMorphTo(1.0, [0.172, 0.705], 2.8); }
      else restoreNoon();
      revealUI();
    });
    btnNotes.addEventListener("click", function (e) {
      e.stopPropagation(); settings.annotations = (settings.annotations + 1) % 3; syncUI(); revealUI();
    });
    btnMute.addEventListener("click", function (e) {
      e.stopPropagation(); audio.unlock(); settings.audioEnabled = !settings.audioEnabled; syncUI(); revealUI();
    });

    function faceAvoidAlpha(px, py, fc, rx, ry) {
      var dx = (px - fc[0]) / rx, dy = (py - fc[1]) / ry;
      return 0.08 + 0.92 * smoothstep(0.62, 1.38, Math.sqrt(dx * dx + dy * dy));
    }

    // -------------------------------------------------------------------------
    // Simulation Step
    // -------------------------------------------------------------------------
    function stepSimulation(dt, mx, my, opts) {
      state.time += dt;
      var t = state.time, M = RIG.motion;
      if (!isCaptureMode && state.bootFade < 1.0) state.bootFade = Math.min(1.0, state.bootFade + dt * 0.85);

      if (opts) {
        if (opts.setPreset !== undefined) applyPreset(opts.setPreset);
        if (opts.setMode !== undefined) settings.transitionMode = opts.setMode;
        if (opts.setAnnotations !== undefined) settings.annotations = opts.setAnnotations;
        if (opts.forceMorph !== undefined) {
          state.morph = opts.forceMorph; state.morphTarget = opts.forceMorph;
          state.morphActive = false; state.fractureStage = opts.forceMorph > 0.5 ? 3 : 0;
          state.crackAmt = state.crackTarget = 0.0;
        }
        if (opts.tapCloche) tapCloche(opts.origin || [0.172, 0.705]);
        if (opts.setCrack !== undefined) { state.crackTarget = opts.setCrack; state.crackAmt = opts.setCrack; }
        if (opts.morphTo !== undefined) startMorphTo(opts.morphTo, opts.origin || [0.172, 0.705], opts.duration || 2.2);
        if (opts.blink) triggerBlink(!!opts.doubleBlink);
        if (opts.tapStar) { state.tasselSpring.vx += 4.2; state.starBurst = 1.0; state.earRSpring.vx += 5.0; }
        if (opts.triggerStarArc) triggerStarArc(true);
        if (opts.tapEars) { state.earLSpring.vx -= 6.5; state.earRSpring.vx += 7.0; state.ahogeSpring.vx += 24.0; }
        if (opts.tapTail) { state.tailSpring.vx += 32.0; }
        if (opts.vulnerable !== undefined) state.vulnerableTarget = opts.vulnerable ? 1.0 : 0.0;
        if (opts.showQuote !== undefined) { state.activeQuoteIdx = opts.showQuote; state.quoteTimer = 4.2; state.draftFlutter.vx += 18.0; }
        if (opts.lensCenter) {
          state.lensCenterX = opts.lensCenter[0];
          state.lensCenterY = opts.lensCenter[1];
        }
        if (opts.lensInvert !== undefined) state.lensInvert = opts.lensInvert;
      }

      // Brief 0.12s freeze-inhale right before the 3rd-tap shatter explosion
      if (state.freezeInhale > 0) {
        state.freezeInhale = Math.max(0.0, state.freezeInhale - dt);
      } else {
        if (settings.transitionMode === 2) { state.morphTarget = 0.0; state.morphActive = Math.abs(state.morph) > 0.001; }
        else if (settings.transitionMode === 3) { state.morphTarget = 1.0; state.morphActive = Math.abs(1.0 - state.morph) > 0.001; }
        else if (settings.transitionMode === 4 && !state.morphActive) {
          state.cycleTimer += dt;
          if (state.cycleTimer >= settings.cycleInterval) {
            startMorphTo(state.morph < 0.5 ? 1.0 : 0.0, state.morph < 0.5 ? [0.172, 0.705] : [0.83, 0.24], 2.7);
          }
        }
        if (state.morphActive) {
          var speed = (1.0 / Math.max(0.4, state.morphDuration)) * settings.morphSpeed;
          var diff = state.morphTarget - state.morph;
          var step = Math.sign(diff) * speed * dt;
          if (Math.abs(step) >= Math.abs(diff)) { state.morph = state.morphTarget; state.morphActive = false; syncUI(); }
          else state.morph += step;
        }
      }

      // C2 Stillness factor (external bleached world slows down while C1 sky shards stay 1.0x!)
      state.c2Stillness = mix(1.0, 0.42, smoothstep(0.55, 1.0, state.morph));
      state.crackAmt = mix(state.crackAmt, state.crackTarget, expAlpha(dt, 0.16));
      state.clocheShake = Math.max(0.0, state.clocheShake - dt * 3.8);

      // Shared monotonic tail phase integrator (ZERO cross-form lag!)
      state.tailPhase += dt * mix(0.92, 0.40, state.morph);

      // Smooth audio react
      state.sysAudioSmooth = mix(state.sysAudioSmooth, state.sysAudioRaw, expAlpha(dt, 0.14));
      state.audioPulse = clamp(state.sysAudioSmooth * settings.sysAudioReact * 1.4, 0.0, 1.0);

      // Long-hold star pin restores C1 noon
      if (state.holdingStar && !isCaptureMode) {
        state.starHoldTime += dt;
        if (state.starHoldTime > 1.05 && state.morph > 0.1) { state.holdingStar = false; state.starHoldTime = 0.0; restoreNoon(); }
      }

      // Optional calm eye-gaze dwell in C2 -> vulnerable dissociation micro-expression & refocus!
      if (!isCaptureMode && state.morph > 0.85) {
        var inGaze = state.refPointerX >= RIG.hotspots.gazeZone.x0 && state.refPointerX <= RIG.hotspots.gazeZone.x1
                  && state.refPointerY >= RIG.hotspots.gazeZone.y0 && state.refPointerY <= RIG.hotspots.gazeZone.y1;
        if (inGaze) {
          state.gazeDwell = Math.min(2.5, state.gazeDwell + dt);
          if (state.gazeDwell > 0.9) state.vulnerableTarget = 1.0;
        } else {
          state.gazeDwell = Math.max(0.0, state.gazeDwell - dt * 0.6);
          if (state.gazeDwell <= 0.1) state.vulnerableTarget = 0.0;
        }
      }
      state.vulnerable = mix(state.vulnerable, state.vulnerableTarget, expAlpha(dt, 0.28));

      // Autonomous idle micro-saccades
      var idleAmt = 1.0 - smoothstep(0.05, 0.25, Math.hypot(mx, my));
      if (!isCaptureMode) {
        state.saccadeTimer -= dt;
        if (state.saccadeTimer <= 0) {
          var rv = rng();
          if (rv < 0.35) { state.saccadeTargetX = -2.4; state.saccadeTargetY = 0.8; }
          else { state.saccadeTargetX = 0.0; state.saccadeTargetY = 0.0; }
          state.saccadeTimer = 3.2 + rng() * 3.5;
        }
      }
      state.saccadeX = mix(state.saccadeX, state.saccadeTargetX, expAlpha(dt, 0.24));
      state.saccadeY = mix(state.saccadeY, state.saccadeTargetY, expAlpha(dt, 0.24));

      // Pointer smoothing
      state.rawMouseX = mx; state.rawMouseY = my;
      var tauG = mix(M.tauGaze, M.tauGaze * 1.45, state.morph * (1.0 - state.vulnerable * 0.5));
      var tauH = mix(M.tauHead, M.tauHead * 1.25, state.morph);
      state.gazeMouseX += (mx - state.gazeMouseX) * expAlpha(dt, tauG);
      state.gazeMouseY += (my - state.gazeMouseY) * expAlpha(dt, tauG);
      state.headMouseX += (mx - state.headMouseX) * expAlpha(dt, tauH);
      state.headMouseY += (my - state.headMouseY) * expAlpha(dt, tauH);
      state.camMouseX  += (mx - state.camMouseX)  * expAlpha(dt, M.tauCamera);
      state.camMouseY  += (my - state.camMouseY)  * expAlpha(dt, M.tauCamera);

      // Prism cluster lens + trailing micro-splinters
      if (settings.transitionMode === 1 && !(opts && opts.lensCenter)) {
        state.lensCenterX += (clamp(mx * 0.5 + 0.5, 0.08, 0.92) - state.lensCenterX) * expAlpha(dt, 0.14);
        state.lensCenterY += (clamp(my * 0.5 + 0.5, 0.08, 0.92) - state.lensCenterY) * expAlpha(dt, 0.14);
      }
      state.lensTrail1X = mix(state.lensTrail1X, state.lensCenterX - 0.14, expAlpha(dt, 0.22));
      state.lensTrail1Y = mix(state.lensTrail1Y, state.lensCenterY - 0.11, expAlpha(dt, 0.22));
      state.lensTrail2X = mix(state.lensTrail2X, state.lensCenterX + 0.12, expAlpha(dt, 0.30));
      state.lensTrail2Y = mix(state.lensTrail2Y, state.lensCenterY + 0.12, expAlpha(dt, 0.30));

      state.hoverCloche = clamp(state.hoverCloche + (state.hoverRegion === "cloche" ? dt * 5.0 : -dt * 2.5), 0.0, 1.0);
      state.starBurst = Math.max(0, state.starBurst - dt * 1.8);
      if (state.starArcCooldown > 0) state.starArcCooldown = Math.max(0.0, state.starArcCooldown - dt);
      if (state.starArcTime >= 0.0) {
        state.starArcTime += dt;
        var au = clamp(state.starArcTime / 1.55, 0.0, 1.0);
        state.starEyeEchoR = Math.sin(clamp((au - 0.04) / 0.48, 0.0, 1.0) * Math.PI);
        state.starEyeEchoL = Math.sin(clamp((au - 0.46) / 0.50, 0.0, 1.0) * Math.PI);
        if (state.starArcTime >= 1.55) {
          state.starArcTime = -1.0;
          state.starEyeEchoR = 0.0;
          state.starEyeEchoL = 0.0;
        }
      } else {
        state.starEyeEchoR = 0.0;
        state.starEyeEchoL = 0.0;
      }
      state.eggTimer = Math.max(0, state.eggTimer - dt);
      state.quoteTimer = Math.max(0, state.quoteTimer - dt);
      state.mediaTimer = Math.max(0, state.mediaTimer - dt);
      state.shardTiltX = mix(state.shardTiltX, state.hoverRegion === "skyShards" ? mx : 0.0, expAlpha(dt, 0.24));
      state.shardTiltY = mix(state.shardTiltY, state.hoverRegion === "skyShards" ? my : 0.0, expAlpha(dt, 0.24));

      var bP = (t / M.breathPeriod) * Math.PI * 2.0;
      state.breath = Math.pow(0.5 - 0.5 * Math.cos(bP), 1.35) * mix(1.0, 0.62, state.morph);
      var breathLag = Math.pow(0.5 - 0.5 * Math.cos(bP - 0.45), 1.35) * mix(1.0, 0.62, state.morph);
      state.windGust = 0.5 + 0.32 * Math.sin(t * 0.40) + 0.18 * Math.sin(t * 0.91 + 1.1);

      var pAmt = settings.parallax;
      state.camPxX = state.camMouseX * M.bgParallaxX * pAmt + Math.sin(t * 0.38) * 3.4 * idleAmt;
      state.camPxY = state.camMouseY * M.bgParallaxY * pAmt + Math.cos(t * 0.29) * 1.2 * idleAmt;
      state.torsoPxX = state.headMouseX * M.torsoParallaxX * pAmt + Math.sin(t * 0.42) * 1.6 * idleAmt;
      state.torsoPxY = state.headMouseY * M.torsoParallaxY * pAmt;

      // Optical-flow blink
      var blinkRate = mix(1.0, 0.82, state.morph);
      if (state.blinkPhase === 0) {
        state.blinkTimer -= dt;
        if (state.blinkTimer <= 0 && !isCaptureMode) {
          triggerBlink(rng() < M.doubleBlinkProb);
          state.blinkTimer = mix(M.blinkMinInterval, M.blinkMaxInterval, rng());
        }
        state.blink = 0;
      } else {
        state.blinkElapsed += dt * blinkRate;
        var scale = state.blinkSecondPass ? 0.78 : 1.0;
        var cD = M.blinkCloseDur * scale, hD = M.blinkHoldDur * scale, oD = M.blinkOpenDur * scale;
        if (state.blinkPhase === 1) {
          var u1 = clamp(state.blinkElapsed / cD, 0, 1); state.blink = u1 * u1 * (3 - 2 * u1);
          if (u1 >= 1) { state.blinkPhase = 2; state.blinkElapsed = 0; }
        } else if (state.blinkPhase === 2) {
          state.blink = 1.0; if (state.blinkElapsed >= hD) { state.blinkPhase = 3; state.blinkElapsed = 0; }
        } else if (state.blinkPhase === 3) {
          var u2 = clamp(state.blinkElapsed / oD, 0, 1); state.blink = clamp(Math.pow(1.0 - u2, 2.0) * (1.0 + 0.25 * u2), 0, 1);
          if (u2 >= 1) {
            if (state.blinkIsDouble && !state.blinkSecondPass) { state.blinkPhase = 4; state.blinkElapsed = 0; }
            else { state.blinkPhase = 0; state.blink = 0; }
          }
        } else if (state.blinkPhase === 4) {
          state.blink = 0; if (state.blinkElapsed >= M.doubleBlinkGapDur) { state.blinkPhase = 1; state.blinkElapsed = 0; state.blinkSecondPass = true; }
        }
      }

      state.headPxX = state.headMouseX * M.headParallaxX * pAmt + Math.sin(t * 0.44 + 0.4) * 2.2 * idleAmt;
      state.headPxY = state.headMouseY * M.headParallaxY * pAmt - breathLag * 4.6 + state.blink * 2.1;
      state.headRoll = state.headMouseX * M.headRollMaxRad * pAmt + Math.sin(t * 0.36) * 0.008 * idleAmt;
      state.headTurnX = state.headMouseX * M.headTurnWarpX * pAmt;
      state.headTurnY = state.headMouseY * M.headTurnWarpY * pAmt;

      var hVelX = (state.headMouseX - state.prevHeadX) / Math.max(dt, 0.004);
      var hVelY = (state.headMouseY - state.prevHeadY) / Math.max(dt, 0.004);
      state.prevHeadX = state.headMouseX; state.prevHeadY = state.headMouseY;

      stepSpring(state.hairBackSpring,  -state.headMouseX * 7.2, -state.headMouseY * 2.6, dt);
      stepSpring(state.hairLeftSpring,  -state.headMouseX * 5.8 - hVelX * 0.30, -state.headMouseY * 2.2, dt);
      stepSpring(state.hairRightSpring, -state.headMouseX * 5.8 - hVelX * 0.30, -state.headMouseY * 2.2, dt);
      stepSpring(state.bangsSpring,     -state.headMouseX * 3.2 - hVelX * 0.22, -state.headMouseY * 1.2, dt);
      stepSpring(state.ahogeSpring,     -hVelX * 0.40 + Math.sin(t * 1.8) * 1.4, -hVelY * 0.20, dt);
      stepSpring(state.tasselSpring,    -state.headMouseX * 0.14 - hVelX * 0.08 + Math.sin(t * 1.15) * 0.04, 0, dt);
      stepSpring(state.tailSpring,      Math.sin(t * 0.72) * 3.5 * state.c2Stillness, Math.cos(t * 0.85) * 1.8 * state.c2Stillness, dt);
      stepSpring(state.lampSpring,      -state.camMouseX * 0.22, 0, dt);
      stepSpring(state.lilySpring,      state.hoverRegion === "cloche" ? Math.sin(t * 14.0) * 2.8 : 0, 0, dt);
      stepSpring(state.draftFlutter,    0, 0, dt);
      stepSpring(state.earLSpring,      -state.headMouseX * 0.06, 0, dt);
      stepSpring(state.earRSpring,      -state.headMouseX * 0.06, 0, dt);

      // Step C1 particles at FULL 1.0x vitality (keeps live blue-sky shards vivid against still C2!)
      var wPush = 0.5 + 0.5 * settings.wind;
      for (var i = 0; i < parts.outSnow.length; i++) {
        var s = parts.outSnow[i];
        s.x += (s.vx * wPush + Math.sin(t * 0.8 + s.phase) * 8.0) * dt;
        s.y += s.vy * dt;
        if (s.y > REF_H + 16) { s.y = -16; s.x = rng() * REF_W; }
        if (s.x > REF_W + 20) s.x = -20;
      }
      function stepAtlas(pool, downOnly, speedMult) {
        for (var j = 0; j < pool.length; j++) {
          var p = pool[j];
          p.x += (p.vx * wPush + Math.sin(t * 0.65 + p.phase) * 5.8) * dt * speedMult;
          p.y += (p.vy * wPush + Math.cos(t * 0.52 + p.phase) * 3.2) * dt * speedMult;
          p.angle += p.vAngle * dt * speedMult;
          if (p.x > REF_W + 120) p.x = -100;
          if (p.x < -120) p.x = REF_W + 100;
          if (downOnly) { if (p.y > REF_H + 120) { p.y = -90; p.x = rng() * REF_W; } }
          else { if (p.y > REF_H + 120) p.y = -90; if (p.y < -120) p.y = REF_H + 90; }
        }
      }
      stepAtlas(parts.c1Mid, true, 1.0);
      stepAtlas(parts.c1Bokeh, false, 1.0);
      stepAtlas(parts.c1Dust, false, 1.0);
      stepAtlas(parts.c1KirikoCaustics, false, 0.42);
      stepAtlas(parts.c1KirikoSparkles, true, 0.68);
      // C2 draft shreds drift much slower/stiller for dramatic contrast!
      stepAtlas(parts.c2Mid, false, 0.42);
      stepAtlas(parts.c2Bokeh, false, 0.35);
      stepAtlas(parts.c2Dust, false, 0.38);
      stepAtlas(parts.c2VermilionShreds, false, 0.36);

      audio.update(t, state.morph);
    }

    // -------------------------------------------------------------------------
    // Render Helpers
    // -------------------------------------------------------------------------
    function setFormTransform(prog, tf) {
      gl.uniform2f(gl.getUniformLocation(prog, "uRefSize"), REF_W, REF_H);
      gl.uniform2f(gl.getUniformLocation(prog, "uViewScale"), viewScaleX, viewScaleY);
      gl.uniform1f(gl.getUniformLocation(prog, "uViewOffsetY"), viewOffsetY);
      gl.uniform1f(gl.getUniformLocation(prog, "uFormScale"), tf.scale);
      gl.uniform1f(gl.getUniformLocation(prog, "uFormRot"), tf.rot);
      gl.uniform2f(gl.getUniformLocation(prog, "uFormCenter"), tf.center[0], tf.center[1]);
      gl.uniform2f(gl.getUniformLocation(prog, "uFormShift"), tf.shift[0], tf.shift[1]);
    }
    function drawMesh(prog, mesh, tex, tf, extraFn) {
      gl.useProgram(prog);
      setFormTransform(prog, tf);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
      var lt = gl.getUniformLocation(prog, "uTex"); if (lt) gl.uniform1i(lt, 0);
      var la = gl.getUniformLocation(prog, "uAlpha"); if (la) gl.uniform1f(la, 1.0);
      if (extraFn) extraFn(prog);
      gl.bindVertexArray(mesh.vao);
      gl.drawElements(gl.TRIANGLES, mesh.indexCount, gl.UNSIGNED_SHORT, 0);
    }
    function drawParticles(pool, mode, atlasTex, depthTex, dustRGB, tf, faceCenter, rx, ry, gain) {
      var pAmt = settings.particles;
      if (pAmt <= 0.005 || !pool.length) return;
      var M = RIG.motion, t = state.time, count = Math.min(MAX_INST, pool.length), ptr = 0;
      for (var i = 0; i < count; i++) {
        var p = pool[i];
        var px = p.x + state.camMouseX * M.fgParticleParallaxX * p.parallax * settings.parallax;
        var py = p.y + state.camMouseY * M.fgParticleParallaxY * p.parallax * settings.parallax;
        var fAvoid = (mode === "snow") ? 1.0 : faceAvoidAlpha(px, py, faceCenter, rx, ry);
        var twinkle = (mode === "dust") ? (0.55 + 0.45 * Math.sin(t * 2.1 + p.phase)) : 1.0;
        var sy = (mode === "atlas" && p.tumbleSpeed) ? p.size * (0.55 + 0.45 * Math.abs(Math.cos(t * p.tumbleSpeed + p.tumblePhase))) : p.size;
        instData[ptr++] = px; instData[ptr++] = py; instData[ptr++] = p.size; instData[ptr++] = sy;
        instData[ptr++] = p.angle || 0; instData[ptr++] = p.cell || 0; instData[ptr++] = p.alpha * fAvoid * twinkle * clamp(pAmt, 0, 1.5); instData[ptr++] = 0;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, instData.subarray(0, count * 8));
      var prog = mode === "snow" ? progOutSnow : (mode === "dust" ? progDust : progParticle);
      gl.useProgram(prog);
      setFormTransform(prog, tf);
      if (mode === "snow") {
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, depthTex);
        gl.uniform1i(gl.getUniformLocation(prog, "uDepthTex"), 0);
        gl.uniform2f(gl.getUniformLocation(prog, "uCamOffsetUV"), state.camPxX / REF_W, state.camPxY / REF_H);
      } else if (mode === "dust") {
        gl.uniform3f(gl.getUniformLocation(prog, "uColor"), dustRGB[0], dustRGB[1], dustRGB[2]);
      } else {
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, atlasTex);
        gl.uniform1i(gl.getUniformLocation(prog, "uAtlas"), 0);
        gl.uniform1f(gl.getUniformLocation(prog, "uGain"), gain);
      }
      gl.bindVertexArray(partVAO);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    }

    function drawParticles2x2Add(pool, atlasTex, tf, faceCenter, rx, ry, gain, extraAlpha, ignoreSetting) {
      var pAmt = ignoreSetting ? 1.0 : settings.particles;
      if (pAmt <= 0.005 || !pool.length) return;
      var M = RIG.motion, t = state.time, count = Math.min(MAX_INST, pool.length), ptr = 0;
      var aScale = clamp(pAmt, 0, 1.5) * (extraAlpha !== undefined ? extraAlpha : 1.0);
      if (aScale <= 0.004) return;
      for (var i = 0; i < count; i++) {
        var p = pool[i];
        var px = p.x + state.camMouseX * M.fgParticleParallaxX * p.parallax * settings.parallax;
        var py = p.y + state.camMouseY * M.fgParticleParallaxY * p.parallax * settings.parallax;
        var fAvoid = faceCenter ? faceAvoidAlpha(px, py, faceCenter, rx, ry) : 1.0;
        var breath = p.phase !== undefined ? (0.68 + 0.32 * Math.sin(t * 1.15 + p.phase)) : 1.0;
        instData[ptr++] = px; instData[ptr++] = py; instData[ptr++] = p.size; instData[ptr++] = p.size;
        instData[ptr++] = p.angle || 0; instData[ptr++] = p.cell || 0; instData[ptr++] = p.alpha * fAvoid * breath * aScale; instData[ptr++] = 0;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, instData.subarray(0, count * 8));
      gl.useProgram(progParticle2x2Add);
      setFormTransform(progParticle2x2Add, tf);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, atlasTex);
      gl.uniform1i(gl.getUniformLocation(progParticle2x2Add, "uAtlas"), 0);
      gl.uniform1f(gl.getUniformLocation(progParticle2x2Add, "uGain"), gain);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ZERO, gl.ONE);
      gl.bindVertexArray(partVAO);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }

    function drawParticles2x2Mul(pool, atlasTex, tf, faceCenter, rx, ry, extraAlpha) {
      var pAmt = settings.particles;
      if (pAmt <= 0.005 || !pool.length) return;
      var M = RIG.motion, count = Math.min(MAX_INST, pool.length), ptr = 0;
      var aScale = clamp(pAmt, 0, 1.5) * (extraAlpha !== undefined ? extraAlpha : 1.0);
      if (aScale <= 0.004) return;
      for (var i = 0; i < count; i++) {
        var p = pool[i];
        var px = p.x + state.camMouseX * M.fgParticleParallaxX * p.parallax * settings.parallax;
        var py = p.y + state.camMouseY * M.fgParticleParallaxY * p.parallax * settings.parallax;
        var fAvoid = faceCenter ? faceAvoidAlpha(px, py, faceCenter, rx, ry) : 1.0;
        // Hard safe-rect fade protects central face, neck & chest from any ink/thread intrusion
        var dxIn = Math.min(px - 720.0, 1260.0 - px);
        var dyIn = Math.min(py - 40.0, 540.0 - py);
        var safeFade = (dxIn > 0 && dyIn > 0) ? 0.0 : clamp(1.0 - Math.exp(-Math.max(Math.abs(Math.min(0, dxIn)), Math.abs(Math.min(0, dyIn))) / 55.0), 0.15, 1.0);
        instData[ptr++] = px; instData[ptr++] = py; instData[ptr++] = p.size; instData[ptr++] = p.size;
        instData[ptr++] = p.angle || 0; instData[ptr++] = p.cell || 0; instData[ptr++] = p.alpha * fAvoid * safeFade * aScale; instData[ptr++] = 0;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, instData.subarray(0, count * 8));
      gl.useProgram(progParticle2x2Mul);
      setFormTransform(progParticle2x2Mul, tf);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, atlasTex);
      gl.uniform1i(gl.getUniformLocation(progParticle2x2Mul, "uAtlas"), 0);
      gl.blendFuncSeparate(gl.DST_COLOR, gl.ZERO, gl.ZERO, gl.ONE);
      gl.bindVertexArray(partVAO);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }

    function transformPinAnchor(pt, piv) {
      var px0 = piv.headNeck[0], py0 = piv.headNeck[1];
      var cosA = Math.cos(state.headRoll), sinA = Math.sin(state.headRoll);
      var rx = pt[0] - px0, ry = pt[1] - py0;
      return [
        px0 + (rx * cosA - ry * sinA) + state.headPxX + state.headTurnX * 0.25,
        py0 + (rx * sinA + ry * cosA) + state.headPxY + state.headTurnY * 0.16
      ];
    }

    function renderStarArc(tf, piv, isC2) {
      if (state.starArcTime < 0.0) return;
      var uTime = clamp(state.starArcTime / 1.55, 0.0, 1.0);
      var arcFade = smoothstep(0.0, 0.12, uTime) * smoothstep(1.0, 0.72, uTime);
      if (arcFade <= 0.005) return;
      var headU = smoothstep(0.0, 0.76, uTime) * 1.18;

      var p0 = transformPinAnchor(piv.starPinRight, piv);
      var p2 = transformPinAnchor(piv.starPinLeft, piv);
      // Lift Bezier control point along rotated head-up normal so ribbon arcs high above forehead/brows!
      var upX = Math.sin(state.headRoll), upY = -Math.cos(state.headRoll);
      var p1 = [(p0[0] + p2[0]) * 0.5 + upX * 138.0, (p0[1] + p2[1]) * 0.5 + upY * 138.0];

      function bezierPt(s) {
        var o = 1.0 - s;
        return [o * o * p0[0] + 2 * o * s * p1[0] + s * s * p2[0],
                o * o * p0[1] + 2 * o * s * p1[1] + s * s * p2[1]];
      }
      function bezierTan(s) {
        var o = 1.0 - s;
        var tx = 2 * o * (p1[0] - p0[0]) + 2 * s * (p2[0] - p1[0]);
        var ty = 2 * o * (p1[1] - p0[1]) + 2 * s * (p2[1] - p1[1]);
        var len = Math.max(1e-4, Math.hypot(tx, ty));
        return [tx / len, ty / len];
      }

      var halfW = 8.5, ptr = 0;
      for (var i = 0; i <= ARC_SEGS; i++) {
        var s = i / ARC_SEGS;
        var bp = bezierPt(s), bt = bezierTan(s);
        var nx = -bt[1], ny = bt[0];
        arcVerts[ptr++] = bp[0] - nx * halfW; arcVerts[ptr++] = bp[1] - ny * halfW; arcVerts[ptr++] = s; arcVerts[ptr++] = -1.0;
        arcVerts[ptr++] = bp[0] + nx * halfW; arcVerts[ptr++] = bp[1] + ny * halfW; arcVerts[ptr++] = s; arcVerts[ptr++] =  1.0;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, arcBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, arcVerts);

      gl.useProgram(progStarArc);
      setFormTransform(progStarArc, tf);
      gl.uniform1f(gl.getUniformLocation(progStarArc, "uHeadU"), headU);
      gl.uniform1f(gl.getUniformLocation(progStarArc, "uArcFade"), arcFade);
      gl.uniform1f(gl.getUniformLocation(progStarArc, "uIsC2"), isC2 ? 1.0 : 0.0);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ZERO, gl.ONE);
      gl.bindVertexArray(arcVAO);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, (ARC_SEGS + 1) * 2);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      // Accompanying Q4 4-point star sparkles along arc head & both star hairpin anchors
      var sHead = clamp(headU, 0.0, 1.0);
      var spPool = [
        { x: p0[0], y: p0[1], size: 58, angle: state.time * 0.6, cell: 3, alpha: 0.78 * arcFade, parallax: 0.0, phase: 0.0 },
        { x: p2[0], y: p2[1], size: 42, angle: -state.time * 0.5, cell: 3, alpha: 0.68 * smoothstep(0.55, 0.90, uTime) * arcFade, parallax: 0.0, phase: 1.0 }
      ];
      for (var k = 0; k < 4; k++) {
        var sk = clamp(sHead - k * 0.095, 0.0, 1.0);
        var pt = bezierPt(sk);
        spPool.push({ x: pt[0], y: pt[1] + (k % 2 === 0 ? -5 : 5), size: (k === 0 ? 48 : 30 - k * 5), angle: k * 0.4 + state.time * 0.8, cell: 3, alpha: (k === 0 ? 0.92 : 0.52 - k * 0.10) * arcFade, parallax: 0.0, phase: k });
      }
      drawParticles2x2Add(spPool, texC1.fxKirikoAtlas, tf, null, 1, 1, isC2 ? 0.72 : 1.05, 1.0, true);
    }

    function computeIdleGaze(eyeCfg) {
      var idleAmt = 1.0 - smoothstep(0.05, 0.25, Math.hypot(state.rawMouseX, state.rawMouseY));
      var t = state.time;
      var gx = state.gazeMouseX * eyeCfg.gazeMaxX * settings.parallax + (Math.sin(t * 0.41) * 1.1 + state.saccadeX) * idleAmt;
      var gy = state.gazeMouseY * eyeCfg.gazeMaxY * settings.parallax + (Math.cos(t * 0.52) * 0.5 + state.saccadeY) * idleAmt;
      return [clamp(gx, -eyeCfg.gazeMaxX, eyeCfg.gazeMaxX) / REF_W, clamp(gy, -eyeCfg.gazeMaxY, eyeCfg.gazeMaxY) / REF_H];
    }

    function renderC1Realm(tf, mExcl) {
      var t = state.time, piv = RIG.pivots.c1, eyeCfg = RIG.eyes.c1;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fboC1.fbo);
      gl.viewport(0, 0, viewW, viewH);
      gl.disable(gl.BLEND);

      var noonCool = clamp(state.crackAmt * 0.42 + mExcl * 0.35, 0.0, 0.85);
      gl.useProgram(progBgC1);
      setFormTransform(progBgC1, tf);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texC1.bgClean); gl.uniform1i(gl.getUniformLocation(progBgC1, "uBgTex"), 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texC1.bgDepth); gl.uniform1i(gl.getUniformLocation(progBgC1, "uDepthTex"), 1);
      gl.uniform2f(gl.getUniformLocation(progBgC1, "uCamOffsetUV"), state.camPxX / REF_W, state.camPxY / REF_H);
      gl.uniform2f(gl.getUniformLocation(progBgC1, "uDepthDispUV"), (state.camMouseX * RIG.motion.bgDepthDispX * settings.parallax) / REF_W, (state.camMouseY * RIG.motion.bgDepthDispY * settings.parallax) / REF_H);
      gl.uniform1f(gl.getUniformLocation(progBgC1, "uTime"), t);
      gl.uniform1f(gl.getUniformLocation(progBgC1, "uLightStrength"), settings.lighting);
      gl.uniform1f(gl.getUniformLocation(progBgC1, "uNoonCool"), noonCool);
      gl.bindVertexArray(quadVAO); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      drawParticles(parts.outSnow, "snow", null, texC1.bgDepth, null, tf, piv.faceCenter, 1, 1, 1.0);

      // V2.2 C1 Kiriko glass caustics softly drifting across left sill & sunlit wall (off in C2!)
      var kirikoFade = (1.0 - smoothstep(0.05, 0.48, mExcl)) * settings.lighting;
      if (kirikoFade > 0.01) {
        drawParticles2x2Add(parts.c1KirikoCaustics, texC1.fxKirikoAtlas, tf, piv.faceCenter, 285, 250, 0.85, kirikoFade, false);
      }

      deformTail(meshC1.tailBack, state, piv); uploadMeshPositions(gl, meshC1.tailBack);
      drawMesh(progLayer, meshC1.tailBack, texC1.tailBack, tf);

      deformBackHair(meshC1.hairBack, state, piv, t); uploadMeshPositions(gl, meshC1.hairBack);
      drawMesh(progHairC1, meshC1.hairBack, texC1.hairBack, tf, function (p) {
        gl.uniform1f(gl.getUniformLocation(p, "uTime"), t); gl.uniform1f(gl.getUniformLocation(p, "uLightStrength"), settings.lighting); gl.uniform1f(gl.getUniformLocation(p, "uRimBias"), 0.85);
      });

      deformTorso(meshC1.torso, state, piv, t); uploadMeshPositions(gl, meshC1.torso);
      drawMesh(progTorso, meshC1.torso, texC1.torso, tf, function (p) {
        gl.uniform2f(gl.getUniformLocation(p, "uChinBaseUV"), piv.headNeck[0] / REF_W, piv.chinY / REF_H);
        gl.uniform2f(gl.getUniformLocation(p, "uChinDeltaUV"), (state.headPxX - state.torsoPxX) / REF_W, (state.headPxY - state.torsoPxY) / REF_H);
        gl.uniform3f(gl.getUniformLocation(p, "uShadowTint"), 0.82, 0.78, 0.90);
        gl.uniform1f(gl.getUniformLocation(p, "uNeckCrackGlow"), 0.0);
      });

      deformCatEars(meshC1.catEars, state, piv); uploadMeshPositions(gl, meshC1.catEars);
      drawMesh(progLayer, meshC1.catEars, texC1.catEars, tf);

      deformHead(meshC1.head, state, piv); uploadMeshPositions(gl, meshC1.head);
      var gaze1 = computeIdleGaze(eyeCfg);
      gl.useProgram(progHeadC1);
      setFormTransform(progHeadC1, tf);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texC1.headOpen); gl.uniform1i(gl.getUniformLocation(progHeadC1, "uHeadOpen"), 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texC1.headSclera); gl.uniform1i(gl.getUniformLocation(progHeadC1, "uHeadSclera"), 1);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, texC1.eyesIris); gl.uniform1i(gl.getUniformLocation(progHeadC1, "uEyesIris"), 2);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, texC1.headBlinkHalf); gl.uniform1i(gl.getUniformLocation(progHeadC1, "uBlinkHalf"), 3);
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, texC1.headBlinkClosed); gl.uniform1i(gl.getUniformLocation(progHeadC1, "uBlinkClosed"), 4);
      gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, texC1.eyeMask); gl.uniform1i(gl.getUniformLocation(progHeadC1, "uEyeMask"), 5);
      gl.uniform2f(gl.getUniformLocation(progHeadC1, "uGazeUV"), gaze1[0], gaze1[1]);
      gl.uniform1f(gl.getUniformLocation(progHeadC1, "uBlink"), state.blink);
      gl.uniform1f(gl.getUniformLocation(progHeadC1, "uTime"), t);
      gl.uniform1f(gl.getUniformLocation(progHeadC1, "uLightStrength"), settings.lighting);
      gl.uniform1f(gl.getUniformLocation(progHeadC1, "uStarEyeEchoR"), state.starEyeEchoR);
      gl.uniform1f(gl.getUniformLocation(progHeadC1, "uStarEyeEchoL"), state.starEyeEchoL);
      gl.bindVertexArray(meshC1.head.vao); gl.drawElements(gl.TRIANGLES, meshC1.head.indexCount, gl.UNSIGNED_SHORT, 0);

      gl.useProgram(progHeadShad);
      setFormTransform(progHeadShad, tf);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texC1.headOpen); gl.uniform1i(gl.getUniformLocation(progHeadShad, "uHeadOpen"), 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texC1.hairBangs); gl.uniform1i(gl.getUniformLocation(progHeadShad, "uHairBangs"), 1);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, texC1.hairSideLeft); gl.uniform1i(gl.getUniformLocation(progHeadShad, "uHairLeft"), 2);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, texC1.hairSideRight); gl.uniform1i(gl.getUniformLocation(progHeadShad, "uHairRight"), 3);
      gl.uniform2f(gl.getUniformLocation(progHeadShad, "uBangsOffUV"), state.bangsSpring.x / REF_W, state.bangsSpring.y / REF_H);
      gl.uniform2f(gl.getUniformLocation(progHeadShad, "uLeftOffUV"), state.hairLeftSpring.x / REF_W, state.hairLeftSpring.y / REF_H);
      gl.uniform2f(gl.getUniformLocation(progHeadShad, "uRightOffUV"), state.hairRightSpring.x / REF_W, state.hairRightSpring.y / REF_H);
      gl.uniform3f(gl.getUniformLocation(progHeadShad, "uTint"), 0.56, 0.54, 0.80);
      gl.bindVertexArray(meshC1.head.vao); gl.drawElements(gl.TRIANGLES, meshC1.head.indexCount, gl.UNSIGNED_SHORT, 0);

      deformSideHair(meshC1.hairSideLeft, state, piv, piv.hairLeftRoot, state.hairLeftSpring, 5.2, t, 0.25, false); uploadMeshPositions(gl, meshC1.hairSideLeft);
      drawMesh(progHairC1, meshC1.hairSideLeft, texC1.hairSideLeft, tf, function (p) { gl.uniform1f(gl.getUniformLocation(p, "uTime"), t); gl.uniform1f(gl.getUniformLocation(p, "uLightStrength"), settings.lighting); gl.uniform1f(gl.getUniformLocation(p, "uRimBias"), 0.92); });
      deformSideHair(meshC1.hairSideRight, state, piv, piv.hairRightRoot, state.hairRightSpring, 5.2, t, 1.35, true); uploadMeshPositions(gl, meshC1.hairSideRight);
      drawMesh(progHairC1, meshC1.hairSideRight, texC1.hairSideRight, tf, function (p) { gl.uniform1f(gl.getUniformLocation(p, "uTime"), t); gl.uniform1f(gl.getUniformLocation(p, "uLightStrength"), settings.lighting); gl.uniform1f(gl.getUniformLocation(p, "uRimBias"), 0.85); });
      deformBangs(meshC1.hairBangs, state, piv, t); uploadMeshPositions(gl, meshC1.hairBangs);
      drawMesh(progHairC1, meshC1.hairBangs, texC1.hairBangs, tf, function (p) { gl.uniform1f(gl.getUniformLocation(p, "uTime"), t); gl.uniform1f(gl.getUniformLocation(p, "uLightStrength"), settings.lighting); gl.uniform1f(gl.getUniformLocation(p, "uRimBias"), 0.78); });

      deformStarHairpins(meshC1.starHairpins, state, piv); uploadMeshPositions(gl, meshC1.starHairpins);
      drawMesh(progStarPin, meshC1.starHairpins, texC1.starHairpins, tf, function (p) {
        gl.uniform1f(gl.getUniformLocation(p, "uTime"), t); gl.uniform1f(gl.getUniformLocation(p, "uLightStrength"), settings.lighting);
        gl.uniform1f(gl.getUniformLocation(p, "uIsC2"), 0.0); gl.uniform1f(gl.getUniformLocation(p, "uBurst"), state.starBurst);
      });
      renderStarArc(tf, piv, false);

      var crackVal = Math.max(state.crackAmt, smoothstep(0.06, 0.42, mExcl));
      var clocheDis = smoothstep(0.32, 0.68, mExcl);
      var shakeX = state.clocheShake > 0.01 ? Math.sin(t * 72.0) * 4.2 * state.clocheShake : 0.0;
      deformStaticProp(meshC1.cloche, state, -0.22, shakeX); uploadMeshPositions(gl, meshC1.cloche);
      drawMesh(progCloche, meshC1.cloche, texC1.cloche, tf, function (p) {
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texC1.clocheCracks); gl.uniform1i(gl.getUniformLocation(p, "uCracksTex"), 1);
        gl.uniform1f(gl.getUniformLocation(p, "uTime"), t); gl.uniform1f(gl.getUniformLocation(p, "uLightStrength"), settings.lighting);
        gl.uniform1f(gl.getUniformLocation(p, "uHover"), state.hoverCloche);
        gl.uniform1f(gl.getUniformLocation(p, "uCrack"), crackVal);
        gl.uniform1f(gl.getUniformLocation(p, "uDissolve"), clocheDis);
        gl.uniform1f(gl.getUniformLocation(p, "uAudioPulse"), state.audioPulse);
      });

      deformLamp(meshC1.pendantLamp, state, piv, t); uploadMeshPositions(gl, meshC1.pendantLamp);
      drawMesh(progLamp, meshC1.pendantLamp, texC1.pendantLamp, tf, function (p) {
        gl.uniform1f(gl.getUniformLocation(p, "uTime"), t); gl.uniform1f(gl.getUniformLocation(p, "uLightStrength"), settings.lighting);
        gl.uniform1f(gl.getUniformLocation(p, "uDim"), clamp(state.crackAmt * 0.65, 0.0, 1.0));
        gl.uniform1f(gl.getUniformLocation(p, "uDissolve"), smoothstep(0.04, 0.34, mExcl));
      });

      drawParticles(parts.c1Dust, "dust", null, null, [1.0, 0.98, 0.92], tf, piv.faceCenter, 195, 170, 1.0);
      drawParticles(parts.c1Mid, "atlas", texC1.fxAtlas, null, null, tf, piv.faceCenter, 225, 195, 1.05);
      if (kirikoFade > 0.01) {
        drawParticles2x2Add(parts.c1KirikoSparkles, texC1.fxKirikoAtlas, tf, piv.faceCenter, 285, 250, 0.92, kirikoFade, false);
      }
      drawParticles(parts.c1Bokeh, "atlas", texC1.fxBokehAtlas, null, null, tf, piv.faceCenter, 275, 235, 0.96);
    }

    function renderC2Realm(tf) {
      var t = state.time, piv = RIG.pivots.c2, eyeCfg = RIG.eyes.c2;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fboC2.fbo);
      gl.viewport(0, 0, viewW, viewH);
      gl.disable(gl.BLEND);

      gl.useProgram(progBgC2);
      setFormTransform(progBgC2, tf);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texC2.bgClean); gl.uniform1i(gl.getUniformLocation(progBgC2, "uBgTex"), 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texC2.bgDepth); gl.uniform1i(gl.getUniformLocation(progBgC2, "uDepthTex"), 1);
      gl.uniform2f(gl.getUniformLocation(progBgC2, "uCamOffsetUV"), state.camPxX / REF_W, state.camPxY / REF_H);
      gl.uniform2f(gl.getUniformLocation(progBgC2, "uDepthDispUV"), (state.camMouseX * RIG.motion.bgDepthDispX * settings.parallax) / REF_W, (state.camMouseY * RIG.motion.bgDepthDispY * settings.parallax) / REF_H);
      gl.uniform1f(gl.getUniformLocation(progBgC2, "uTime"), t);
      gl.uniform1f(gl.getUniformLocation(progBgC2, "uLightStrength"), settings.lighting);
      gl.bindVertexArray(quadVAO); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      // UV-welded torn draft papers + subtle graphite drop-shadow + vermilion proofreading ink
      deformTornDrafts(meshC2.tornDrafts, state, t); uploadMeshPositions(gl, meshC2.tornDrafts);
      var draftShadowTf = { scale: tf.scale, rot: tf.rot, center: tf.center, shift: [tf.shift[0] + 6.0, tf.shift[1] + 8.0] };
      drawMesh(progTornDrafts, meshC2.tornDrafts, texC2.tornDrafts, draftShadowTf, function (p) {
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texC2.draftAnnotations); gl.uniform1i(gl.getUniformLocation(p, "uAnnotTex"), 1);
        gl.uniform1f(gl.getUniformLocation(p, "uAnnotAmt"), 0.0);
        gl.uniform1f(gl.getUniformLocation(p, "uShadowPass"), 1.0);
      });
      drawMesh(progTornDrafts, meshC2.tornDrafts, texC2.tornDrafts, tf, function (p) {
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texC2.draftAnnotations); gl.uniform1i(gl.getUniformLocation(p, "uAnnotTex"), 1);
        gl.uniform1f(gl.getUniformLocation(p, "uAnnotAmt"), settings.annotations > 0 ? 0.94 : 0.0);
        gl.uniform1f(gl.getUniformLocation(p, "uShadowPass"), 0.0);
      });

      // V2.2 C2 Multiply vermilion red threads, proofreading marks & paper fibers (strictly behind/clear of face!)
      drawParticles2x2Mul(parts.c2VermilionShreds, texC2.fxVermilionAtlas, tf, piv.faceCenter, 305, 275, settings.annotations > 0 ? 0.92 : 0.55);

      deformTail(meshC2.tailBack, state, piv); uploadMeshPositions(gl, meshC2.tailBack);
      drawMesh(progLayer, meshC2.tailBack, texC2.tailBack, tf);

      deformBackHair(meshC2.hairBack, state, piv, t); uploadMeshPositions(gl, meshC2.hairBack);
      drawMesh(progHairC2, meshC2.hairBack, texC2.hairBack, tf, function (p) { gl.uniform1f(gl.getUniformLocation(p, "uTime"), t); gl.uniform1f(gl.getUniformLocation(p, "uLightStrength"), settings.lighting); gl.uniform1f(gl.getUniformLocation(p, "uRimBias"), 0.85); });

      deformTorso(meshC2.torso, state, piv, t); uploadMeshPositions(gl, meshC2.torso);
      drawMesh(progTorso, meshC2.torso, texC2.torso, tf, function (p) {
        gl.uniform2f(gl.getUniformLocation(p, "uChinBaseUV"), piv.headNeck[0] / REF_W, piv.chinY / REF_H);
        gl.uniform2f(gl.getUniformLocation(p, "uChinDeltaUV"), (state.headPxX - state.torsoPxX) / REF_W, (state.headPxY - state.torsoPxY) / REF_H);
        gl.uniform3f(gl.getUniformLocation(p, "uShadowTint"), 0.84, 0.83, 0.88);
        gl.uniform1f(gl.getUniformLocation(p, "uNeckCrackGlow"), state.vulnerable);
      });

      deformCatEars(meshC2.catEars, state, piv); uploadMeshPositions(gl, meshC2.catEars);
      drawMesh(progLayer, meshC2.catEars, texC2.catEars, tf);

      deformHead(meshC2.head, state, piv); uploadMeshPositions(gl, meshC2.head);
      var gaze2 = computeIdleGaze(eyeCfg);
      gl.useProgram(progHeadC2);
      setFormTransform(progHeadC2, tf);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texC2.headOpen); gl.uniform1i(gl.getUniformLocation(progHeadC2, "uHeadOpen"), 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texC2.headSclera); gl.uniform1i(gl.getUniformLocation(progHeadC2, "uHeadSclera"), 1);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, texC2.eyesIris); gl.uniform1i(gl.getUniformLocation(progHeadC2, "uEyesIris"), 2);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, texC2.headBlinkHalf); gl.uniform1i(gl.getUniformLocation(progHeadC2, "uBlinkHalf"), 3);
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, texC2.headBlinkClosed); gl.uniform1i(gl.getUniformLocation(progHeadC2, "uBlinkClosed"), 4);
      gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, texC2.eyeMask); gl.uniform1i(gl.getUniformLocation(progHeadC2, "uEyeMask"), 5);
      gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, texC2.headVulnerable); gl.uniform1i(gl.getUniformLocation(progHeadC2, "uHeadVulnerable"), 6);
      gl.uniform1f(gl.getUniformLocation(progHeadC2, "uVulnerable"), state.vulnerable);
      gl.uniform2f(gl.getUniformLocation(progHeadC2, "uGazeUV"), gaze2[0], gaze2[1]);
      gl.uniform1f(gl.getUniformLocation(progHeadC2, "uBlink"), state.blink);
      gl.uniform1f(gl.getUniformLocation(progHeadC2, "uTime"), t);
      gl.uniform1f(gl.getUniformLocation(progHeadC2, "uLightStrength"), settings.lighting);
      gl.uniform1f(gl.getUniformLocation(progHeadC2, "uStarEyeEchoR"), state.starEyeEchoR);
      gl.uniform1f(gl.getUniformLocation(progHeadC2, "uStarEyeEchoL"), state.starEyeEchoL);
      gl.bindVertexArray(meshC2.head.vao); gl.drawElements(gl.TRIANGLES, meshC2.head.indexCount, gl.UNSIGNED_SHORT, 0);

      gl.useProgram(progHeadShad);
      setFormTransform(progHeadShad, tf);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texC2.headOpen); gl.uniform1i(gl.getUniformLocation(progHeadShad, "uHeadOpen"), 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texC2.hairBangs); gl.uniform1i(gl.getUniformLocation(progHeadShad, "uHairBangs"), 1);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, texC2.hairSideLeft); gl.uniform1i(gl.getUniformLocation(progHeadShad, "uHairLeft"), 2);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, texC2.hairSideRight); gl.uniform1i(gl.getUniformLocation(progHeadShad, "uHairRight"), 3);
      gl.uniform2f(gl.getUniformLocation(progHeadShad, "uBangsOffUV"), state.bangsSpring.x / REF_W, state.bangsSpring.y / REF_H);
      gl.uniform2f(gl.getUniformLocation(progHeadShad, "uLeftOffUV"), state.hairLeftSpring.x / REF_W, state.hairLeftSpring.y / REF_H);
      gl.uniform2f(gl.getUniformLocation(progHeadShad, "uRightOffUV"), state.hairRightSpring.x / REF_W, state.hairRightSpring.y / REF_H);
      gl.uniform3f(gl.getUniformLocation(progHeadShad, "uTint"), 0.50, 0.50, 0.58);
      gl.bindVertexArray(meshC2.head.vao); gl.drawElements(gl.TRIANGLES, meshC2.head.indexCount, gl.UNSIGNED_SHORT, 0);

      deformSideHair(meshC2.hairSideLeft, state, piv, piv.hairLeftRoot, state.hairLeftSpring, 5.2, t, 0.25, false); uploadMeshPositions(gl, meshC2.hairSideLeft);
      drawMesh(progHairC2, meshC2.hairSideLeft, texC2.hairSideLeft, tf, function (p) { gl.uniform1f(gl.getUniformLocation(p, "uTime"), t); gl.uniform1f(gl.getUniformLocation(p, "uLightStrength"), settings.lighting); gl.uniform1f(gl.getUniformLocation(p, "uRimBias"), 0.9); });
      deformSideHair(meshC2.hairSideRight, state, piv, piv.hairRightRoot, state.hairRightSpring, 5.2, t, 1.35, true); uploadMeshPositions(gl, meshC2.hairSideRight);
      drawMesh(progHairC2, meshC2.hairSideRight, texC2.hairSideRight, tf, function (p) { gl.uniform1f(gl.getUniformLocation(p, "uTime"), t); gl.uniform1f(gl.getUniformLocation(p, "uLightStrength"), settings.lighting); gl.uniform1f(gl.getUniformLocation(p, "uRimBias"), 0.9); });
      deformBangs(meshC2.hairBangs, state, piv, t); uploadMeshPositions(gl, meshC2.hairBangs);
      drawMesh(progHairC2, meshC2.hairBangs, texC2.hairBangs, tf, function (p) { gl.uniform1f(gl.getUniformLocation(p, "uTime"), t); gl.uniform1f(gl.getUniformLocation(p, "uLightStrength"), settings.lighting); gl.uniform1f(gl.getUniformLocation(p, "uRimBias"), 0.8); });

      deformStarHairpins(meshC2.starHairpins, state, piv); uploadMeshPositions(gl, meshC2.starHairpins);
      drawMesh(progStarPin, meshC2.starHairpins, texC2.starHairpins, tf, function (p) {
        gl.uniform1f(gl.getUniformLocation(p, "uTime"), t); gl.uniform1f(gl.getUniformLocation(p, "uLightStrength"), settings.lighting);
        gl.uniform1f(gl.getUniformLocation(p, "uIsC2"), 1.0); gl.uniform1f(gl.getUniformLocation(p, "uBurst"), state.starBurst);
      });
      renderStarArc(tf, piv, true);

      deformLilies(meshC2.spiderLilies, state, piv, t); uploadMeshPositions(gl, meshC2.spiderLilies);
      drawMesh(progLayer, meshC2.spiderLilies, texC2.spiderLilies, tf);

      deformShatteredCloche(meshC2.shatteredCloche, state, t); uploadMeshPositions(gl, meshC2.shatteredCloche);
      drawMesh(progLayer, meshC2.shatteredCloche, texC2.shatteredCloche, tf);

      // Live Blue-Sky Glass Shards refracting vivid flowing FBO_C1!
      deformSkyShards(meshC2.skyShards, state, t); uploadMeshPositions(gl, meshC2.skyShards);
      drawMesh(progSkyShards, meshC2.skyShards, texC2.skyShards, tf, function (p) {
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texC2.shardMeta); gl.uniform1i(gl.getUniformLocation(p, "uMetaTex"), 1);
        gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, fboC1.tex); gl.uniform1i(gl.getUniformLocation(p, "uLiveC1Tex"), 2);
        gl.uniform1f(gl.getUniformLocation(p, "uTime"), t);
        gl.uniform1f(gl.getUniformLocation(p, "uLightStrength"), settings.lighting);
        gl.uniform1f(gl.getUniformLocation(p, "uAudioPulse"), state.audioPulse);
        gl.uniform2f(gl.getUniformLocation(p, "uCamMouse"), state.camMouseX, state.camMouseY);
        gl.uniform2f(gl.getUniformLocation(p, "uShardTilt"), state.shardTiltX, state.shardTiltY);
      });

      drawParticles(parts.c2Dust, "dust", null, null, [0.46, 0.45, 0.50], tf, piv.faceCenter, 195, 170, 1.0);
      drawParticles(parts.c2Mid, "atlas", texC2.fxAtlas, null, null, tf, piv.faceCenter, 225, 195, 1.0);
      drawParticles(parts.c2Bokeh, "atlas", texC2.fxBokehAtlas, null, null, tf, piv.faceCenter, 275, 235, 0.85);
    }

    function renderFrame() {
      var isLens = settings.transitionMode === 1;
      var dolly = isLens ? 0.5 : smoothstep(0.0, 1.0, state.morph);

      var tfC1 = { scale: mix(1.0, ALIGN.scale, dolly), rot: mix(0.0, ALIGN.rotRad, dolly), center: ALIGN.c1Center, shift: [(ALIGN.c2Center[0] - ALIGN.c1Center[0]) * dolly, (ALIGN.c2Center[1] - ALIGN.c1Center[1]) * dolly] };
      var tfC2 = { scale: mix(1.0 / ALIGN.scale, 1.0, dolly), rot: mix(-ALIGN.rotRad, 0.0, dolly), center: ALIGN.c2Center, shift: [(ALIGN.c1Center[0] - ALIGN.c2Center[0]) * (1.0 - dolly), (ALIGN.c1Center[1] - ALIGN.c2Center[1]) * (1.0 - dolly)] };

      // ALWAYS render C1 so c2_05_sky_shards refracts lively moving winter sky!
      renderC1Realm(tfC1, isLens ? 0.0 : state.morph);
      if (isLens || state.morph > 0.001) renderC2Realm(tfC2);

      overlay.update(state.time, state.morph, settings.annotations, state.eggTimer, state.activeQuoteIdx, state.quoteTimer, state.mediaTitle, state.mediaTimer);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, viewW, viewH);
      gl.disable(gl.BLEND);
      gl.useProgram(progDualPost);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, fboC1.tex); gl.uniform1i(gl.getUniformLocation(progDualPost, "uC1Tex"), 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, fboC2.tex); gl.uniform1i(gl.getUniformLocation(progDualPost, "uC2Tex"), 1);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, overlay.tex); gl.uniform1i(gl.getUniformLocation(progDualPost, "uOverlayTex"), 2);
      gl.uniform2f(gl.getUniformLocation(progDualPost, "uTexel"), 1.0 / viewW, 1.0 / viewH);
      gl.uniform1f(gl.getUniformLocation(progDualPost, "uTime"), state.time);
      gl.uniform1f(gl.getUniformLocation(progDualPost, "uMorph"), state.morph);
      gl.uniform1f(gl.getUniformLocation(progDualPost, "uMorphDir"), state.morphDir);
      gl.uniform2f(gl.getUniformLocation(progDualPost, "uOrigin"), state.origin[0], state.origin[1]);
      gl.uniform1f(gl.getUniformLocation(progDualPost, "uLensMode"), isLens ? 1.0 : 0.0);
      gl.uniform1f(gl.getUniformLocation(progDualPost, "uLensInvert"), state.lensInvert);
      gl.uniform2f(gl.getUniformLocation(progDualPost, "uLensCenter"), state.lensCenterX, state.lensCenterY);
      gl.uniform2f(gl.getUniformLocation(progDualPost, "uLensTrail1"), state.lensTrail1X, state.lensTrail1Y);
      gl.uniform2f(gl.getUniformLocation(progDualPost, "uLensTrail2"), state.lensTrail2X, state.lensTrail2Y);
      gl.uniform1f(gl.getUniformLocation(progDualPost, "uLightStrength"), settings.lighting);
      gl.uniform1f(gl.getUniformLocation(progDualPost, "uLampAngle"), state.lampAngle);
      gl.uniform1f(gl.getUniformLocation(progDualPost, "uCamMouseX"), state.camMouseX);
      gl.uniform1f(gl.getUniformLocation(progDualPost, "uOverlayAmt"), (settings.annotations > 0 || state.eggTimer > 0 || state.quoteTimer > 0 || (settings.mediaWhisper && state.mediaTimer > 0)) ? 1.0 : 0.0);
      gl.uniform1f(gl.getUniformLocation(progDualPost, "uBootFade"), state.bootFade);
      gl.bindVertexArray(quadVAO); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      // Physical Archive Paper Tag in bottom-left safe margin (always shown cleanly on C2 or during crack ritual!)
      var tagAlpha = clamp(Math.max(state.crackAmt * 0.85, state.morph * 0.94, settings.annotations > 0 ? 0.65 : 0.0), 0.0, 0.94);
      if (tagAlpha > 0.02 && !isLens) {
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        var tagShakeX = state.clocheShake > 0.05 ? Math.sin(state.time * 65.0) * 2.5 : 0;
        var tagShadowTf = { scale: 1.0, rot: 0.0, center: [0, 0], shift: [tagShakeX + 3.0, 4.0] };
        drawMesh(progArchiveLabel, meshArchiveLabel, texShared.archiveLabel, tagShadowTf, function (p) {
          gl.uniform1f(gl.getUniformLocation(p, "uMorph"), state.morph);
          gl.uniform1f(gl.getUniformLocation(p, "uShadowPass"), 1.0);
          gl.uniform1f(gl.getUniformLocation(p, "uAlpha"), tagAlpha);
        });
        var identityTf = { scale: 1.0, rot: 0.0, center: [0, 0], shift: [tagShakeX, 0] };
        drawMesh(progArchiveLabel, meshArchiveLabel, texShared.archiveLabel, identityTf, function (p) {
          gl.uniform1f(gl.getUniformLocation(p, "uMorph"), state.morph);
          gl.uniform1f(gl.getUniformLocation(p, "uShadowPass"), 0.0);
          gl.uniform1f(gl.getUniformLocation(p, "uAlpha"), tagAlpha);
        });
        gl.disable(gl.BLEND);
      }
    }

    // -------------------------------------------------------------------------
    // Tactile Interactive Listeners (NO blank-space click-to-morph!)
    // -------------------------------------------------------------------------
    function toRefXY(clientX, clientY) {
      var ndcX = (clientX / Math.max(1, window.innerWidth)) * 2.0 - 1.0;
      var ndcY = 1.0 - (clientY / Math.max(1, window.innerHeight)) * 2.0;
      return [
        ((ndcX / viewScaleX) * 0.5 + 0.5) * REF_W,
        (0.5 - ((ndcY - viewOffsetY) / viewScaleY) * 0.5) * REF_H
      ];
    }
    function hitBox(x, y, box) { return x >= box.x0 && x <= box.x1 && y >= box.y0 && y <= box.y1; }

    var pointerX = 0, pointerY = 0;

    window.addEventListener("pointermove", function (e) {
      audio.unlock();
      pointerX = clamp((e.clientX / Math.max(1, window.innerWidth)) * 2.0 - 1.0, -1.0, 1.0);
      pointerY = clamp((e.clientY / Math.max(1, window.innerHeight)) * 2.0 - 1.0, -1.0, 1.0);
      var p = toRefXY(e.clientX, e.clientY);
      var dx = p[0] - state.prevRefX, spd = Math.hypot(dx, p[1] - state.prevRefY);
      state.prevRefX = p[0]; state.prevRefY = p[1];
      state.refPointerX = p[0]; state.refPointerY = p[1];

      if (hitBox(p[0], p[1], RIG.hotspots.cloche)) state.hoverRegion = "cloche";
      else if (hitBox(p[0], p[1], RIG.hotspots.starPin)) {
        if (state.hoverRegion !== "starPin") triggerStarArc(false);
        state.hoverRegion = "starPin";
      }
      else if (hitBox(p[0], p[1], RIG.hotspots.ears)) state.hoverRegion = "ears";
      else if (hitBox(p[0], p[1], RIG.hotspots.tail)) state.hoverRegion = "tail";
      else if (hitBox(p[0], p[1], RIG.hotspots.pendantLamp) && state.morph < 0.5) state.hoverRegion = "lamp";
      else if (hitBox(p[0], p[1], RIG.hotspots.skyShards) && state.morph > 0.5) state.hoverRegion = "skyShards";
      else state.hoverRegion = "";

      // Velocity-coupled prop impulses
      if (state.hoverRegion === "lamp" && spd > 2.2) state.lampSpring.vx += clamp(dx * 0.015, -0.32, 0.32);
      if (state.hoverRegion === "tail" && spd > 2.2) state.tailSpring.vx += clamp(dx * 1.4, -24, 24);
      if (state.hoverRegion === "starPin" && spd > 2.0) state.tasselSpring.vx += clamp(dx * 0.14, -1.8, 1.8);
      if (state.hoverRegion === "ears" && spd > 1.4) {
        state.petHoldTime += 0.035;
        state.earLSpring.vx += clamp(dx * 0.35, -5.0, 5.0);
        state.earRSpring.vx += clamp(dx * 0.35, -5.0, 5.0);
        if (state.petHoldTime > 1.4 && state.morph > 0.25) { state.petHoldTime = 0.0; restoreNoon(); }
      }

      // Taskbar-safe top-right reveal zone!
      if (e.clientX >= window.innerWidth - 280 && e.clientY <= 92) revealUI();
    });
    window.addEventListener("pointerleave", function () { pointerX = 0; pointerY = 0; state.hoverRegion = ""; state.holdingStar = false; });

    canvas.addEventListener("pointerdown", function (e) {
      audio.unlock();
      var p = toRefXY(e.clientX, e.clientY);
      if (hitBox(p[0], p[1], RIG.hotspots.starPin)) { state.holdingStar = true; state.starHoldTime = 0.0; }
    });
    window.addEventListener("pointerup", function () { state.holdingStar = false; state.starHoldTime = 0.0; });

    canvas.addEventListener("click", function (e) {
      audio.unlock();
      var p = toRefXY(e.clientX, e.clientY);

      if (hitBox(p[0], p[1], RIG.hotspots.cloche)) {
        if (settings.transitionMode === 1) state.lensInvert = state.lensInvert < 0.5 ? 1.0 : 0.0;
        else tapCloche(RIG.hotspots.cloche.originUV);
        return;
      }
      if (hitBox(p[0], p[1], RIG.hotspots.starPin)) {
        triggerStarArc(false);
        state.tasselSpring.vx += 4.6; state.starBurst = 1.0; state.earRSpring.vx += 5.5;
        if (state.morph > 0.45) restoreNoon();
        return;
      }
      if (hitBox(p[0], p[1], RIG.hotspots.ears)) {
        state.earLSpring.vx -= 6.5; state.earRSpring.vx += 7.0; state.ahogeSpring.vx += 24.0;
        triggerBlink(false);
        audio.playStarChime(false);
        return;
      }
      if (hitBox(p[0], p[1], RIG.hotspots.tail)) { state.tailSpring.vx += 34.0; return; }
      if (hitBox(p[0], p[1], RIG.hotspots.pendantLamp) && state.morph < 0.5) { state.lampSpring.vx += 0.42; return; }

      // Interactive 5 torn draft papers -> flutter + cycle canonical quotes!
      if (state.morph > 0.5) {
        for (var i = 0; i < RIG.draftPapers.length; i++) {
          if (hitBox(p[0], p[1], RIG.draftPapers[i])) {
            state.draftFlutter.vx += (i % 2 === 0 ? 22.0 : -22.0);
            state.draftFlutter.vy -= 12.0;
            state.activeQuoteIdx = i;
            state.quoteTimer = 4.5;
            audio.playPaperRustle();
            return;
          }
        }
      }
      if (settings.transitionMode === 1) state.lensInvert = state.lensInvert < 0.5 ? 1.0 : 0.0;
      // Note: Clicking empty background deliberately does NOT morph (desktop anti-misclick!)
    });

    window.addEventListener("keydown", function (e) {
      if (isCaptureMode) return;
      audio.unlock();
      if (e.code === "Space") {
        if (state.morphTarget < 0.5) { state.fractureStage = 3; audio.playGlassTap(3); startMorphTo(1.0, [0.172, 0.705], 2.8); }
        else restoreNoon();
      } else if (e.key >= "1" && e.key <= "5") {
        applyPreset(Number(e.key) - 1);
      } else if (e.key === "t" || e.key === "T") {
        settings.annotations = (settings.annotations + 1) % 3; syncUI(); revealUI();
      } else if (e.code === "Tab") {
        e.preventDefault(); dock.classList.toggle("visible");
      } else if (e.key === "m" || e.key === "M") {
        settings.audioEnabled = !settings.audioEnabled; syncUI();
      }
    });

    global.wallpaperPropertyListener = {
      applyUserProperties: function (props) {
        if (props.preset !== undefined) applyPreset(parseInt(props.preset.value, 10) || 0);
        if (props.cycle_interval !== undefined) settings.cycleInterval = Number(props.cycle_interval.value) || 16;
        if (props.morph_speed !== undefined) settings.morphSpeed = (Number(props.morph_speed.value) || 100) / 100.0;
        if (props.blink_on_switch !== undefined) settings.blinkOnSwitch = !!props.blink_on_switch.value;
        if (props.annotations !== undefined) settings.annotations = parseInt(props.annotations.value, 10) || 0;
        if (props.show_ui !== undefined) { settings.showUI = !!props.show_ui.value; syncUI(); }
        if (props.parallax !== undefined) settings.parallax = (Number(props.parallax.value) || 0) / 100.0;
        if (props.wind !== undefined) settings.wind = (Number(props.wind.value) || 0) / 100.0;
        if (props.lighting !== undefined) settings.lighting = (Number(props.lighting.value) || 0) / 100.0;
        if (props.particles !== undefined) settings.particles = (Number(props.particles.value) || 0) / 100.0;
        if (props.fpslimit !== undefined) settings.fpsLimit = parseInt(props.fpslimit.value, 10) || 60;
        if (props.audio_enabled !== undefined) settings.audioEnabled = !!props.audio_enabled.value;
        if (props.audio_ambient_vol !== undefined) settings.audioAmbientVol = (Number(props.audio_ambient_vol.value) || 0) / 100.0;
        if (props.audio_sfx_vol !== undefined) settings.audioSfxVol = (Number(props.audio_sfx_vol.value) || 0) / 100.0;
        if (props.sys_audio_react !== undefined) settings.sysAudioReact = (Number(props.sys_audio_react.value) || 0) / 100.0;
        if (props.media_whisper !== undefined) settings.mediaWhisper = !!props.media_whisper.value;
        if (props.realtime_hijack !== undefined) settings.realtimeHijack = !!props.realtime_hijack.value;
        syncUI();
      },
      setPaused: function (isPaused) {
        paused = !!isPaused;
        audio.setPaused(paused);
        if (!paused) lastTs = performance.now();
      }
    };

    if (!isCaptureMode && typeof global.wallpaperRegisterAudioListener === "function") {
      global.wallpaperRegisterAudioListener(function (arr) {
        if (!arr || !arr.length) return;
        var sum = 0; for (var i = 0; i < Math.min(16, arr.length); i++) sum += arr[i];
        state.sysAudioRaw = clamp(sum / 6.0, 0.0, 1.0);
      });
    }
    if (!isCaptureMode && typeof global.wallpaperRegisterMediaPropertiesListener === "function") {
      global.wallpaperRegisterMediaPropertiesListener(function (ev) {
        if (ev && ev.title) { state.mediaTitle = ev.artist ? (ev.title + " — " + ev.artist) : ev.title; state.mediaTimer = 5.0; }
      });
    }

    global.__captureStep = function (dt, mx, my, opts) { stepSimulation(dt, mx, my, opts); renderFrame(); };
    var captureReadBuf = null;
    global.__captureStepAndPost = async function (dt, mx, my, opts, url) {
      stepSimulation(dt, mx, my, opts); renderFrame();
      var needed = viewW * viewH * 4;
      if (!captureReadBuf || captureReadBuf.length !== needed) captureReadBuf = new Uint8Array(needed);
      gl.readPixels(0, 0, viewW, viewH, gl.RGBA, gl.UNSIGNED_BYTE, captureReadBuf);
      var r = await fetch(url, { method: "POST", body: captureReadBuf });
      if (!r.ok) throw new Error("Frame upload failed: " + r.status);
      return true;
    };

    var paused = false, lastTs = performance.now();
    syncUI();
    if (!isCaptureMode) {
      document.addEventListener("visibilitychange", function () {
        paused = document.hidden; audio.setPaused(paused); if (!paused) lastTs = performance.now();
      });
      function tick(now) {
        requestAnimationFrame(tick);
        if (paused) return;
        var minMs = settings.fpsLimit <= 30 ? 31.0 : 14.0;
        if (now - lastTs < minMs) return;
        var dt = clamp((now - lastTs) / 1000.0, 0.004, 0.05);
        lastTs = now;
        stepSimulation(dt, pointerX, pointerY, null);
        renderFrame();
      }
      requestAnimationFrame(tick);
    }
    return true;
  }

  global.__captureReady = boot().catch(function (err) {
    console.error("[solstice_showcase] Boot error:", err);
    return false;
  });
})(window);
