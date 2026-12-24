/* ============================================================================
 * 《冬至双卷 · 卷一》2.5D Dual-Form Interactive Engine (V2 Flagship)
 *   A1: 16:30 茜雪终电 (Golden-hour snow country train)
 *   A2: 23:59 沉渊无站 (Total eclipse mirror shallow sea & fumikiri crossing)
 *
 * V2 Highlights:
 * - Top-anchored framing with seamless top UV extension (full unclipped ahoge headroom)
 * - Trimmed slender front side locks + unified A1/A2 hair phase (zero ghosting)
 * - Monotonic handstrap phase integrator + mid-transition Zero-G float field
 * - Unified dusk cooling & early crossing-lamp crimson bounce across ALL A1 layers
 * - 4-corner projective homography ticket ink (left/right ortho split, zero 2D text)
 * - Screen-blended cold-window mist calligraphy ("いかないで / don't get off")
 * - Persistent left-window frost wipe buffer (wet rim highlight + 14s slow re-condense)
 * - Continuous ear-petting gentle smile (a1_head_gentle_smile) + A2 vulnerable tear egg
 * - Reimagined Wet-Glass Meniscus Portal Lens with face-aware velvet feathering
 * - Offline Web Audio soundscape + WE audio-light react + taskbar-safe top-right capsule
 * ============================================================================ */
(function (global) {
  "use strict";

  var RIG = global.WALLPAPER_RIG;
  var REF_W = RIG.width;
  var REF_H = RIG.height;
  var ALIGN = RIG.align;
  var ANCHORS = RIG.anchors;
  var HOTSPOTS = RIG.hotspots;

  var isCaptureMode = /[?&]capture=1(?:&|$)/.test(global.location.search || "");

  var STORY_FRAGMENTS = [
    "你为什么还在跟我说话？",
    "The bug is in my brain.",
    "I am a disgrace to all possible and impossible universes."
  ];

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
  function inBox(px, py, box) { return px >= box.x0 && px <= box.x1 && py >= box.y0 && py <= box.y1; }

  function createSpring(k, d) { return { x: 0, y: 0, vx: 0, vy: 0, k: k, d: d }; }
  function stepSpring(s, tx, ty, dt, stiffScale) {
    var sc = stiffScale || 1.0;
    var ax = (tx - s.x) * (s.k * sc) - s.vx * (s.d * Math.sqrt(sc));
    var ay = (ty - s.y) * (s.k * sc) - s.vy * (s.d * Math.sqrt(sc));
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

  // Solve 3x3 homography mapping unit square (0,0)-(1,0)-(1,1)-(0,1) -> convex quad [TL, TR, BR, BL]
  function computeQuadHomography(quad) {
    var x0 = quad[0][0], y0 = quad[0][1];
    var x1 = quad[1][0], y1 = quad[1][1];
    var x2 = quad[2][0], y2 = quad[2][1];
    var x3 = quad[3][0], y3 = quad[3][1];
    var dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3;
    var dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3;
    var g = 0, h = 0;
    var denom = dx1 * dy2 - dx2 * dy1;
    if (Math.abs(denom) > 1e-6) {
      g = (sx * dy2 - dx2 * sy) / denom;
      h = (dx1 * sy - sx * dy1) / denom;
    }
    var a = x1 - x0 + g * x1;
    var b = x3 - x0 + h * x3;
    var c = x0;
    var d = y1 - y0 + g * y1;
    var e = y3 - y0 + h * y3;
    var f = y0;
    return function (u, v) {
      var w = g * u + h * v + 1.0;
      return [(a * u + b * v + c) / w, (d * u + e * v + f) / w];
    };
  }

  // ---------------------------------------------------------------------------
  // WebGL2 Helpers
  // ---------------------------------------------------------------------------
  function compileShader(gl, type, src) {
    var sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      var log = gl.getShaderInfoLog(sh);
      gl.deleteShader(sh);
      throw new Error("Shader compile error:\n" + log);
    }
    return sh;
  }

  function createProgram(gl, vsSrc, fsSrc) {
    var vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
    var fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    var p = gl.createProgram();
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      var log = gl.getProgramInfoLog(p);
      gl.deleteProgram(p);
      throw new Error("Program link error:\n" + log);
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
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
      img.onerror = function () { reject(new Error("Failed to load texture: " + url)); };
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

  // Create regular ArtMesh with optional seamless top-edge strip (y = -36..0) for headroom coverage
  function createArtMesh(gl, cfg) {
    var x0 = cfg.bbox[0], y0 = cfg.bbox[1], x1 = cfg.bbox[2], y1 = cfg.bbox[3];
    var cols = cfg.cols, rows = cfg.rows;
    var extMode = (cfg.topExtendMode && y0 <= 2) ? cfg.topExtendMode : null;
    var extraRow = extMode ? 1 : 0;
    var totalRows = rows + extraRow;
    var vCount = (cols + 1) * (totalRows + 1);
    var basePos = new Float32Array(vCount * 2);
    var defPos = new Float32Array(vCount * 2);
    var uvs = new Float32Array(vCount * 2);
    var EXT_Y = -36.0;

    var ptr = 0;
    for (var r = 0; r <= totalRows; r++) {
      var py, v;
      if (extMode && r === 0) {
        py = EXT_Y;
        v = (extMode === "mirror") ? (Math.abs(EXT_Y) / REF_H) : 0.0;
      } else {
        var rr = r - extraRow;
        var rv = rr / rows;
        py = y0 + (y1 - y0) * rv;
        v = py / REF_H;
      }
      for (var c = 0; c <= cols; c++) {
        var cu = c / cols;
        var px = x0 + (x1 - x0) * cu;
        basePos[ptr * 2] = px; basePos[ptr * 2 + 1] = py;
        defPos[ptr * 2] = px; defPos[ptr * 2 + 1] = py;
        uvs[ptr * 2] = px / REF_W; uvs[ptr * 2 + 1] = v;
        ptr++;
      }
    }

    var indices = new Uint16Array(cols * totalRows * 6);
    var ip = 0;
    for (var ri = 0; ri < totalRows; ri++) {
      for (var ci = 0; ci < cols; ci++) {
        var a = ri * (cols + 1) + ci;
        var b = a + 1;
        var d = a + (cols + 1);
        var e = d + 1;
        indices[ip++] = a; indices[ip++] = d; indices[ip++] = b;
        indices[ip++] = b; indices[ip++] = d; indices[ip++] = e;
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

    var idxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);

    return { vao: vao, posBuf: posBuf, basePos: basePos, defPos: defPos, vCount: vCount, indexCount: indices.length };
  }

  // Create perspective-locked subdivided quad using exact 4-corner homography
  function createPerspectiveQuadMesh(gl, quad, uvBox, cols, rows) {
    var mapH = computeQuadHomography(quad);
    var u0 = uvBox[0], v0 = uvBox[1], u1 = uvBox[2], v1 = uvBox[3];
    var vCount = (cols + 1) * (rows + 1);
    var basePos = new Float32Array(vCount * 2);
    var defPos = new Float32Array(vCount * 2);
    var uvs = new Float32Array(vCount * 2);
    var ptr = 0;
    for (var r = 0; r <= rows; r++) {
      var fv = r / rows;
      for (var c = 0; c <= cols; c++) {
        var fu = c / cols;
        var p = mapH(fu, fv);
        basePos[ptr * 2] = p[0]; basePos[ptr * 2 + 1] = p[1];
        defPos[ptr * 2] = p[0]; defPos[ptr * 2 + 1] = p[1];
        uvs[ptr * 2] = mix(u0, u1, fu); uvs[ptr * 2 + 1] = mix(v0, v1, fv);
        ptr++;
      }
    }
    var indices = new Uint16Array(cols * rows * 6);
    var ip = 0;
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
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    var uvBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
    gl.bufferData(gl.ARRAY_BUFFER, uvs, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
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

  // ---------------------------------------------------------------------------
  // GLSL Shared Noise
  // ---------------------------------------------------------------------------
  var GLSL_NOISE = `
    float hash21(vec2 p) {
      p = fract(p * vec2(234.34, 435.345));
      p += dot(p, p + 34.23);
      return fract(p.x * p.y);
    }
    float valueNoise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      float a = hash21(i), b = hash21(i + vec2(1.0, 0.0));
      float c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
      return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
    }
    float fbm(vec2 p) {
      float v = 0.0, a = 0.5;
      for (int i = 0; i < 4; i++) {
        v += a * valueNoise(p);
        p *= 2.03; a *= 0.5;
      }
      return v;
    }
  `;

  // ---------------------------------------------------------------------------
  // Vertex Shaders (Top-Anchored Framing via uViewOffsetY)
  // ---------------------------------------------------------------------------
  var VS_MESH = `#version 300 es
    precision highp float;
    layout(location = 0) in vec2 aPixelPos;
    layout(location = 1) in vec2 aUV;
    uniform vec2 uRefSize;
    uniform vec2 uViewScale;
    uniform float uViewOffsetY;
    uniform vec2 uFormShift;
    out vec2 vUV;
    void main() {
      vec2 q = aPixelPos + uFormShift;
      vec2 ndc = vec2((q.x / uRefSize.x) * 2.0 - 1.0, 1.0 - (q.y / uRefSize.y) * 2.0);
      gl_Position = vec4(ndc.x * uViewScale.x, ndc.y * uViewScale.y + uViewOffsetY, 0.0, 1.0);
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
    uniform float uViewOffsetY;
    uniform vec2 uFormShift;
    out vec2 vUV;
    void main() {
      vec2 refNdc = vec2(aPos.x / uViewScale.x, (aPos.y - uViewOffsetY) / uViewScale.y);
      vec2 q = vec2((refNdc.x * 0.5 + 0.5) * uRefSize.x, (0.5 - refNdc.y * 0.5) * uRefSize.y);
      vUV = (q - uFormShift) / uRefSize;
      gl_Position = vec4(aPos, 0.0, 1.0);
    }
  `;

  // ---------------------------------------------------------------------------
  // Background Exterior Shaders (seamless top mirror UV for headroom!)
  // ---------------------------------------------------------------------------
  var FS_BG_A1 = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uBgTex;
    uniform sampler2D uDepthTex;
    uniform vec2 uCamOffsetUV;
    uniform vec2 uDepthDispUV;
    uniform float uTime;
    uniform float uLightStrength;
    uniform float uCooling;
    uniform float uEarlyCrimson;
    uniform float uAudioPulse;
    out vec4 fragColor;
    vec2 mirrorTopUV(vec2 uv) {
      float y = uv.y < 0.0 ? -uv.y : uv.y;
      return vec2(clamp(uv.x, 0.001, 0.999), clamp(y, 0.001, 0.999));
    }
    void main() {
      vec2 baseUV = vUV + uCamOffsetUV;
      float d = texture(uDepthTex, mirrorTopUV(baseUV)).r;
      vec2 dispUV = baseUV - uDepthDispUV * d;
      vec3 col = texture(uBgTex, mirrorTopUV(dispUV)).rgb;

      vec2 sunPos = vec2(${ANCHORS.a1SunsetUV[0].toFixed(4)}, ${ANCHORS.a1SunsetUV[1].toFixed(4)});
      vec2 sunDist = (dispUV - sunPos) * vec2(1.15, 1.35);
      float sunBreath = 0.80 + 0.20 * sin(uTime * 0.45) + uAudioPulse * 0.35;
      float sunGlow = exp(-dot(sunDist, sunDist) * 2.2) * 0.14 * sunBreath * uLightStrength * (1.0 - uCooling * 0.72);
      col = 1.0 - (1.0 - col) * (1.0 - vec3(1.0, 0.78, 0.52) * sunGlow);

      float farMask = 1.0 - smoothstep(0.22, 0.64, d);
      float hazeWave = 0.5 + 0.5 * sin(dispUV.x * 7.5 - uTime * 0.22 + cos(dispUV.y * 4.2 + uTime * 0.16));
      float hazeBand = exp(-pow((dispUV.y - 0.44) * 2.8, 2.0));
      vec3 hazeCol = mix(vec3(1.0, 0.86, 0.74), vec3(0.46, 0.48, 0.72), uCooling);
      col = 1.0 - (1.0 - col) * (1.0 - hazeCol * (farMask * hazeWave * hazeBand * 0.095 * uLightStrength));

      if (uCooling > 0.001) {
        vec3 dusk = mix(col, col * vec3(0.54, 0.56, 0.80), uCooling * 0.68);
        col = mix(dusk, dusk + vec3(0.06, 0.01, 0.03), uEarlyCrimson * 0.35);
      }
      fragColor = vec4(col, 1.0);
    }
  `;

  var FS_BG_A2 = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uBgTex;
    uniform sampler2D uDepthTex;
    uniform vec2 uCamOffsetUV;
    uniform vec2 uDepthDispUV;
    uniform float uTime;
    uniform float uLightStrength;
    uniform float uCrossingGlow;
    uniform float uEclipsePulse;
    uniform float uAudioPulse;
    out vec4 fragColor;
    vec2 mirrorTopUV(vec2 uv) {
      float y = uv.y < 0.0 ? -uv.y : uv.y;
      return vec2(clamp(uv.x, 0.001, 0.999), clamp(y, 0.001, 0.999));
    }
    void main() {
      vec2 baseUV = vUV + uCamOffsetUV;
      float d = texture(uDepthTex, mirrorTopUV(baseUV)).r;
      vec2 dispUV = baseUV - uDepthDispUV * d;

      float shore = ${ANCHORS.a2ShorelineV.toFixed(4)};
      float waterMask = smoothstep(shore, shore + 0.045, dispUV.y);
      vec2 sampleUV = dispUV;
      float rippleHighlight = 0.0;
      if (waterMask > 0.001) {
        float wDist = clamp((dispUV.y - shore) / (1.0 - shore), 0.0, 1.0);
        float amp = (0.0012 + 0.0038 * wDist) * waterMask;
        float w1 = sin(dispUV.y * 165.0 - uTime * 1.45 + dispUV.x * 12.0);
        float w2 = cos(dispUV.y * 280.0 + uTime * 2.10 - dispUV.x * 19.0);
        float w3 = sin(dispUV.y * 62.0 - uTime * 0.78 + sin(dispUV.x * 8.0));
        sampleUV.x += (w1 * 0.55 + w2 * 0.25 + w3 * 0.35) * amp;
        sampleUV.y += w3 * amp * 0.18;
        rippleHighlight = smoothstep(0.65, 1.0, (w1 * 0.6 + w2 * 0.4)) * wDist * waterMask;
      }

      vec3 col = texture(uBgTex, mirrorTopUV(sampleUV)).rgb;

      vec2 ecPos = vec2(${ANCHORS.a2EclipseUV[0].toFixed(4)}, ${ANCHORS.a2EclipseUV[1].toFixed(4)});
      vec2 ecD = (dispUV - ecPos) * vec2(1.77, 1.0);
      float ecR = length(ecD);
      float ecBreath = 0.78 + 0.22 * sin(uTime * 0.58) + uEclipsePulse * 0.75 + uAudioPulse * 0.42;
      float corona = exp(-pow((ecR - 0.046) / 0.026, 2.0)) * 0.22 * ecBreath * uLightStrength;
      col = 1.0 - (1.0 - col) * (1.0 - vec3(1.0, 0.28, 0.42) * corona);

      vec2 lampPos = vec2(${ANCHORS.a2CrossingUV[0].toFixed(4)}, ${ANCHORS.a2CrossingUV[1].toFixed(4)});
      vec2 lD = (dispUV - lampPos) * vec2(1.77, 1.0);
      float lampCore = exp(-dot(lD, lD) * 520.0) * (0.28 + 0.65 * uCrossingGlow) * uLightStrength;
      float lampHalo = exp(-dot(lD, lD) * 32.0) * (0.09 + 0.22 * uCrossingGlow) * uLightStrength;
      col = 1.0 - (1.0 - col) * (1.0 - vec3(1.0, 0.18, 0.26) * (lampCore + lampHalo));

      if (waterMask > 0.001) {
        float colX = abs(sampleUV.x - lampPos.x) * (1.0 + (dispUV.y - shore) * 0.3);
        float reflBeam = exp(-colX * colX * 1900.0) * waterMask * (0.14 + 0.34 * uCrossingGlow) * (0.65 + 0.35 * sin(dispUV.y * 190.0 - uTime * 2.1));
        float fresnel = smoothstep(shore, 1.0, dispUV.y) * 0.055;
        vec3 reflCol = vec3(1.0, 0.20, 0.34) * reflBeam * uLightStrength;
        vec3 skySheen = vec3(0.55, 0.22, 0.40) * (fresnel * 0.35 + rippleHighlight * 0.08) * uLightStrength;
        col = 1.0 - (1.0 - col) * (1.0 - (reflCol + skySheen));
      }

      float fogBand = exp(-pow((dispUV.y - shore) * 8.5, 2.0));
      float fogWave = 0.5 + 0.5 * sin(dispUV.x * 6.0 - uTime * 0.26 + sin(dispUV.y * 12.0));
      col = 1.0 - (1.0 - col) * (1.0 - vec3(0.46, 0.28, 0.52) * fogBand * fogWave * 0.09 * uLightStrength);

      fragColor = vec4(col, 1.0);
    }
  `;

  // ---------------------------------------------------------------------------
  // Layer & Unified Mid-Transition Lighting Shaders
  // ---------------------------------------------------------------------------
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

  // Unified dusk cooling + early crossing crimson bounce for A1 interior & character layers
  var FS_LAYER_A1 = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uTex;
    uniform float uAlpha;
    uniform float uCooling;
    uniform float uEarlyCrimson;
    uniform float uLightStrength;
    out vec4 fragColor;
    void main() {
      vec4 c = texture(uTex, vUV);
      if (c.a < 0.002) discard;
      vec3 col = mix(c.rgb, c.rgb * vec3(0.62, 0.60, 0.80), uCooling * 0.62);
      if (uEarlyCrimson > 0.001) {
        float luma = dot(col, vec3(0.299, 0.587, 0.114));
        float leftEdge = 1.0 - smoothstep(0.22, 0.66, vUV.x);
        float bounce = leftEdge * smoothstep(0.14, 0.78, luma) * uEarlyCrimson * 0.20 * uLightStrength;
        col = 1.0 - (1.0 - col) * (1.0 - vec3(1.0, 0.22, 0.36) * bounce);
      }
      fragColor = vec4(col, c.a * uAlpha);
    }
  `;

  var FS_CABIN_A1 = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uTex;
    uniform float uCooling;
    uniform float uEarlyCrimson;
    uniform float uLightStrength;
    uniform float uPolePhase;
    uniform float uPoleAmt;
    out vec4 fragColor;
    void main() {
      vec4 c = texture(uTex, vUV);
      if (c.a < 0.002) discard;
      // Cool sunlit metallic window frames & interior wall synchronously with exterior dusk
      vec3 col = mix(c.rgb, c.rgb * vec3(0.42, 0.41, 0.64), uCooling * 0.80);
      if (uPoleAmt > 0.002) {
        float poleCoord = fract(vUV.x * 0.62 - vUV.y * 0.28 - uPolePhase);
        float poleBand = clamp(exp(-pow((poleCoord - 0.22) / 0.048, 2.0)) + exp(-pow((poleCoord - 0.30) / 0.018, 2.0)) * 0.45, 0.0, 1.0) * uPoleAmt;
        float cabMask = smoothstep(0.18, 0.92, vUV.y);
        col = mix(col, col * vec3(0.74, 0.72, 0.86), 0.17 * poleBand * cabMask);
      }
      if (uEarlyCrimson > 0.001) {
        float luma = dot(col, vec3(0.299, 0.587, 0.114));
        float sillZone = (1.0 - smoothstep(0.20, 0.52, vUV.x)) * smoothstep(0.30, 0.90, vUV.y);
        float bounce = sillZone * smoothstep(0.10, 0.72, luma) * uEarlyCrimson * 0.24 * uLightStrength;
        col = 1.0 - (1.0 - col) * (1.0 - vec3(1.0, 0.20, 0.34) * bounce);
      }
      fragColor = vec4(col, c.a);
    }
  `;

  var FS_CABIN_A2 = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uTex;
    uniform float uCrossingGlow;
    uniform float uRimSweep;
    uniform float uLightStrength;
    out vec4 fragColor;
    void main() {
      vec4 c = texture(uTex, vUV);
      if (c.a < 0.002) discard;
      float luma = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      float sillZone = (1.0 - smoothstep(0.20, 0.52, vUV.x)) * smoothstep(0.36, 0.88, vUV.y);
      float sweepBand = exp(-pow((vUV.x - uRimSweep) * 4.0, 2.0)) * 0.065;
      float bounce = (sillZone * (0.05 + 0.18 * uCrossingGlow) + sweepBand * (0.35 + 0.65 * uCrossingGlow)) * smoothstep(0.08, 0.65, luma) * uLightStrength;
      vec3 col = 1.0 - (1.0 - c.rgb) * (1.0 - vec3(1.0, 0.18, 0.30) * bounce);
      fragColor = vec4(col, c.a);
    }
  `;

  var FS_UMBRELLA = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uTex;
    uniform float uTime;
    uniform float uDissolve;
    uniform float uCooling;
    uniform float uDropPulse;
    uniform float uLightStrength;
    out vec4 fragColor;
    ${GLSL_NOISE}
    void main() {
      vec4 c = texture(uTex, vUV);
      if (c.a < 0.002) discard;
      vec3 base = mix(c.rgb, c.rgb * vec3(0.62, 0.62, 0.82), uCooling * 0.60);
      float spkSpeed = 1.1 + uDropPulse * 3.8;
      float spk = pow(max(0.0, sin(vUV.y * 120.0 + uTime * spkSpeed) * cos(vUV.x * 160.0 - uTime * 0.8)), 10.0);
      float luma = dot(base, vec3(0.299, 0.587, 0.114));
      vec3 col = 1.0 - (1.0 - base) * (1.0 - vec3(1.0, 0.92, 0.86) * spk * smoothstep(0.40, 0.92, luma) * (0.22 + uDropPulse * 0.48) * uLightStrength);
      float a = c.a;
      if (uDissolve > 0.001) {
        float n = fbm(vUV * 11.0 + vec2(0.0, -uTime * 0.22));
        float field = clamp(n * 0.72 + (1.0 - vUV.y) * 0.28, 0.0, 1.0);
        float t = uDissolve * 1.32 - 0.16;
        float mask = smoothstep(t - 0.10, t + 0.10, field);
        float edge = pow(clamp(4.0 * mask * (1.0 - mask), 0.0, 1.0), 1.3);
        col = 1.0 - (1.0 - col) * (1.0 - vec3(0.95, 0.30, 0.44) * edge * 0.65);
        a *= mask;
      }
      fragColor = vec4(col, a);
    }
  `;

  var FS_DISSOLVE = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uTex;
    uniform float uDissolve;
    uniform float uTime;
    uniform float uTopDown;
    uniform float uScale;
    uniform float uGlowBoost;
    uniform float uCooling;
    out vec4 fragColor;
    ${GLSL_NOISE}
    void main() {
      vec4 c = texture(uTex, vUV);
      if (c.a < 0.002) discard;
      vec3 rgb = mix(c.rgb, c.rgb * vec3(0.76, 0.70, 0.82), uCooling * 0.38);
      float outA = c.a;
      if (uGlowBoost < -0.001) {
        // Dark ink-indigo contrast backplate behind crimson halo so it separates cleanly from red spider lilies
        rgb = vec3(0.04, 0.02, 0.10);
        outA = c.a * min(1.0, -uGlowBoost);
      } else if (uGlowBoost > 0.001) {
        float travel = 0.5 + 0.5 * sin(vUV.x * 18.0 - uTime * 2.2);
        vec3 rimCol = mix(vec3(1.0, 0.28, 0.44), vec3(1.0, 0.84, 0.88), clamp(uGlowBoost * 0.48 + travel * 0.24, 0.0, 1.0));
        rgb = 1.0 - (1.0 - rgb) * (1.0 - rimCol * uGlowBoost);
      }
      if (uDissolve <= 0.001) { fragColor = vec4(rgb, outA); return; }
      if (uDissolve >= 0.999) discard;

      float n = fbm(vUV * uScale + vec2(uTime * 0.10, -uTime * 0.14));
      float dirCoord = mix(1.0 - vUV.y, vUV.y, uTopDown);
      float field = clamp(n * 0.64 + dirCoord * 0.36, 0.0, 1.0);
      float edgeW = 0.18;
      float t = uDissolve * (1.0 + edgeW * 2.0) - edgeW;
      float mask = smoothstep(t - edgeW * 0.55, t + edgeW * 0.55, field);
      float edgeBand = pow(clamp(4.0 * mask * (1.0 - mask), 0.0, 1.0), 1.35);
      vec3 emberCol = mix(vec3(0.92, 0.14, 0.30), vec3(1.0, 0.56, 0.44), edgeBand);
      if (uGlowBoost >= -0.001) {
        rgb = 1.0 - (1.0 - rgb) * (1.0 - emberCol * edgeBand * 0.78);
      }
      fragColor = vec4(rgb, outA * mask);
    }
  `;

  // Perspective-locked white-bg ticket ink shader (extracts ink, multiplies/glows cleanly onto blank sill tickets!)
  var FS_TICKET_INK = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uTex;
    uniform float uOpacity;
    uniform float uIsNight;
    uniform float uThreadPulse;
    out vec4 fragColor;
    void main() {
      vec3 c = texture(uTex, vUV).rgb;
      float lum = dot(c, vec3(0.299, 0.587, 0.114));
      float ink = smoothstep(0.93, 0.28, lum);
      if (ink < 0.01) discard;
      // Preserve warm sepia/crimson hues baked in the orthographic ink plate; lift ember luminance in A2 night
      vec3 dayInk = c * vec3(0.92, 0.85, 0.82);
      vec3 nightInk = mix(vec3(0.96, 0.46, 0.56), vec3(1.0, 0.82, 0.78), 0.32 + uThreadPulse * 0.58);
      float redHint = clamp((c.r - c.b) * 2.4, 0.0, 1.0);
      vec3 finalCol = mix(dayInk, mix(nightInk, vec3(1.0, 0.52, 0.60), redHint), uIsNight * 0.85);
      fragColor = vec4(finalCol, clamp(ink * (1.0 + uIsNight * 0.24), 0.0, 1.0) * uOpacity);
    }
  `;

  // Black-bg cold window mist calligraphy ("いかないで / don't get off") with left-to-right writing reveal
  var FS_MIST_CALLIGRAPHY = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uTex;
    uniform float uOpacity;
    uniform float uReveal;
    uniform float uIsNight;
    out vec4 fragColor;
    void main() {
      vec3 c = texture(uTex, vUV).rgb;
      float lum = max(c.r, max(c.g, c.b));
      if (lum < 0.008) discard;
      float writeMask = 1.0 - smoothstep(uReveal - 0.12, uReveal + 0.06, vUV.x);
      float edgeFade = smoothstep(0.0, 0.12, vUV.x) * (1.0 - smoothstep(0.88, 1.0, vUV.x))
                     * smoothstep(0.0, 0.12, vUV.y) * (1.0 - smoothstep(0.88, 1.0, vUV.y));
      float mistBase = smoothstep(0.025, 0.52, lum) * 0.62;
      float strokeMask = smoothstep(0.42, 0.86, lum);
      float shaped = mix(mistBase, 1.0, strokeMask);
      float a = shaped * writeMask * edgeFade * uOpacity * mix(1.0, 0.82, uIsNight * (1.0 - strokeMask));
      if (a < 0.004) discard;
      // Warm dusk slate contrast on bright A1 sunset, crisp moonlight ivory on dark A2 eclipse
      vec3 dayCol = mix(vec3(0.46, 0.44, 0.56), vec3(0.98, 0.94, 0.96), smoothstep(0.55, 0.92, lum));
      vec3 nightCol = mix(vec3(0.78, 0.84, 0.96), vec3(1.0, 0.97, 0.99), smoothstep(0.38, 0.88, lum));
      vec3 col = mix(dayCol, nightCol, uIsNight);
      fragColor = vec4(col, a);
    }
  `;

  // Persistent frost layer over left window glass (R = wiped clear amount 0..1)
  var FS_FROST_GLASS = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uFrostTex;
    uniform vec2 uTexel;
    uniform float uTime;
    uniform float uAmbientFrost;
    out vec4 fragColor;
    ${GLSL_NOISE}
    void main() {
      float wiped = texture(uFrostTex, vUV).r;
      // Natural vignette frost condensing around cold edges of left window pane
      vec2 edgeD = abs(vUV - 0.5) * 2.0;
      float borderFrost = smoothstep(0.45, 1.02, max(edgeD.x, edgeD.y * 0.94));
      float texN = fbm(vUV * 16.0 + vec2(1.7, -2.3));
      // Delicate ambient cold-glass condensation + clear glistening wipe trail
      float frostBase = clamp((borderFrost * 0.72 + uAmbientFrost * 0.56) * (0.60 + 0.40 * texN), 0.0, 1.0);
      float frostA = frostBase * (1.0 - wiped * 0.95);

      // Subtle wet meniscus highlight around freshly wiped finger edge
      float wx = texture(uFrostTex, clamp(vUV + vec2(uTexel.x * 2.5, 0.0), 0.0, 1.0)).r
               - texture(uFrostTex, clamp(vUV - vec2(uTexel.x * 2.5, 0.0), 0.0, 1.0)).r;
      float wy = texture(uFrostTex, clamp(vUV + vec2(0.0, uTexel.y * 2.5), 0.0, 1.0)).r
               - texture(uFrostTex, clamp(vUV - vec2(0.0, uTexel.y * 2.5), 0.0, 1.0)).r;
      float wetRim = clamp(length(vec2(wx, wy)) * 2.4, 0.0, 1.0) * smoothstep(0.05, 0.45, wiped);

      vec3 col = mix(vec3(0.92, 0.95, 1.0), vec3(1.0, 0.98, 1.0), wetRim * 0.80);
      float alpha = clamp(frostA * 0.24 + wetRim * 0.34, 0.0, 0.52);
      if (alpha < 0.004) discard;
      fragColor = vec4(col, alpha);
    }
  `;

  var FS_HAIR_A1 = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uTex;
    uniform float uTime;
    uniform float uLightStrength;
    uniform float uRimBias;
    uniform float uCooling;
    uniform float uEarlyCrimson;
    uniform float uPolePhase;
    uniform float uPoleAmt;
    out vec4 fragColor;
    void main() {
      vec4 c = texture(uTex, vUV);
      if (c.a < 0.002) { fragColor = vec4(c.rgb, 0.0); return; }
      vec3 base = mix(c.rgb, c.rgb * vec3(0.52, 0.48, 0.72), uCooling * 0.74);
      if (uPoleAmt > 0.002) {
        float poleCoord = fract(vUV.x * 0.62 - vUV.y * 0.28 - uPolePhase);
        float poleBand = clamp(exp(-pow((poleCoord - 0.22) / 0.048, 2.0)) + exp(-pow((poleCoord - 0.30) / 0.018, 2.0)) * 0.45, 0.0, 1.0) * uPoleAmt;
        float hairMask = smoothstep(0.52, 0.80, vUV.y);
        base = mix(base, base * vec3(0.74, 0.72, 0.86), 0.11 * poleBand * hairMask);
      }
      float luma = dot(base, vec3(0.299, 0.587, 0.114));
      float leftSun = 1.0 - smoothstep(0.28, 0.70, vUV.x);
      float diagWave = 0.5 + 0.5 * sin(vUV.x * 6.8 - vUV.y * 4.4 + uTime * 0.66);
      float sheen = pow(diagWave, 2.7) * smoothstep(0.38, 0.94, luma) * (0.28 + 0.72 * leftSun) * 0.052 * uRimBias;
      float goldRim = leftSun * smoothstep(0.56, 0.96, luma) * (0.76 + 0.24 * sin(uTime * 0.52 + vUV.y * 2.8)) * 0.055 * uRimBias;
      vec3 rimCol = mix(vec3(1.0, 0.84, 0.62), vec3(0.76, 0.68, 0.96), uCooling);
      vec3 col = 1.0 - (1.0 - base) * (1.0 - rimCol * (sheen + goldRim) * uLightStrength);
      if (uEarlyCrimson > 0.001) {
        float redRim = leftSun * smoothstep(0.36, 0.92, luma) * uEarlyCrimson * 0.18 * uRimBias * uLightStrength;
        col = 1.0 - (1.0 - col) * (1.0 - vec3(1.0, 0.24, 0.42) * redRim);
      }
      fragColor = vec4(col, c.a);
    }
  `;

  var FS_HAIR_A2 = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uTex;
    uniform float uTime;
    uniform float uLightStrength;
    uniform float uCrossingGlow;
    uniform float uRimSweep;
    uniform float uRimBias;
    out vec4 fragColor;
    void main() {
      vec4 c = texture(uTex, vUV);
      if (c.a < 0.002) { fragColor = vec4(c.rgb, 0.0); return; }
      float luma = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      float leftEdge = 1.0 - smoothstep(0.28, 0.68, vUV.x);
      float diagWave = 0.5 + 0.5 * sin(vUV.x * 6.5 + vUV.y * 4.2 - uTime * 0.62);
      float coolSheen = pow(diagWave, 2.8) * smoothstep(0.30, 0.90, luma) * 0.048 * uRimBias;
      float sweepBand = exp(-pow((vUV.x - uRimSweep) * 5.2, 2.0)) * 0.065 * uCrossingGlow;
      float redRim = (leftEdge * (0.045 + 0.065 * uCrossingGlow) + sweepBand) * smoothstep(0.38, 0.92, luma) * uRimBias;
      vec3 col = 1.0 - (1.0 - c.rgb) * (1.0 - vec3(0.84, 0.62, 0.98) * coolSheen * uLightStrength);
      col = 1.0 - (1.0 - col) * (1.0 - vec3(1.0, 0.24, 0.42) * redRim * uLightStrength);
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
    uniform float uRedBounce;
    uniform float uCooling;
    uniform float uLightStrength;
    uniform float uPolePhase;
    uniform float uPoleAmt;
    out vec4 fragColor;
    void main() {
      vec4 c = texture(uTex, vUV);
      if (c.a < 0.002) discard;
      vec3 base = mix(c.rgb, c.rgb * vec3(0.62, 0.60, 0.80), uCooling * 0.60);
      vec2 chinC = uChinBaseUV + uChinDeltaUV;
      vec2 d = (vUV - chinC) * vec2(1.2, 2.5);
      float neckBand = smoothstep(uChinBaseUV.y - 0.035, uChinBaseUV.y + 0.015, vUV.y)
                     * (1.0 - smoothstep(uChinBaseUV.y + 0.055, uChinBaseUV.y + 0.125, vUV.y));
      float chinShadow = exp(-dot(d, d) * 115.0) * neckBand * 0.12;
      vec3 col = mix(base, base * uShadowTint, chinShadow);
      if (uPoleAmt > 0.002) {
        float poleCoord = fract(vUV.x * 0.62 - vUV.y * 0.28 - uPolePhase);
        float poleBand = clamp(exp(-pow((poleCoord - 0.22) / 0.048, 2.0)) + exp(-pow((poleCoord - 0.30) / 0.018, 2.0)) * 0.45, 0.0, 1.0) * uPoleAmt;
        float skirtMask = smoothstep(0.50, 0.78, vUV.y);
        col = mix(col, col * vec3(0.74, 0.72, 0.86), 0.13 * poleBand * skirtMask);
      }
      if (uRedBounce > 0.001) {
        float luma = dot(col, vec3(0.299, 0.587, 0.114));
        float leftEdge = 1.0 - smoothstep(0.32, 0.64, vUV.x);
        col = 1.0 - (1.0 - col) * (1.0 - vec3(1.0, 0.20, 0.34) * leftEdge * smoothstep(0.08, 0.62, luma) * uRedBounce * uLightStrength);
      }
      fragColor = vec4(col, c.a);
    }
  `;

  var FS_HAIRPIN = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uTex;
    uniform float uTime;
    uniform float uLightStrength;
    uniform float uSparkleBurst;
    uniform float uCooling;
    uniform vec3 uTint;
    out vec4 fragColor;
    void main() {
      vec4 c = texture(uTex, vUV);
      if (c.a < 0.002) discard;
      vec3 base = mix(c.rgb, c.rgb * vec3(0.84, 0.72, 0.90), uCooling * 0.45);
      float luma = dot(base, vec3(0.299, 0.587, 0.114));
      float idleSpk = pow(max(0.0, sin(uTime * 1.65 + 0.6)), 14.0) * 0.45;
      vec2 d = (vUV - vec2(0.628, 0.175)) * vec2(26.0, 14.5);
      float star = exp(-abs(d.x) * 3.0 - abs(d.y) * 0.75) + exp(-abs(d.y) * 3.0 - abs(d.x) * 0.75);
      float glint = star * (idleSpk + uSparkleBurst * 0.95) * smoothstep(0.38, 0.95, luma) * uLightStrength;
      vec3 col = 1.0 - (1.0 - base) * (1.0 - uTint * clamp(glint, 0.0, 0.88));
      fragColor = vec4(col, c.a);
    }
  `;

  function buildHeadFS(eyeCfg, isA2) {
    var shift1Px = (eyeCfg.shift1Px * 0.08).toFixed(4);
    var shift2Px = (eyeCfg.shift2Px * 0.08).toFixed(4);
    var exprUniform = isA2
      ? "uniform sampler2D uHeadVulnerable;\nuniform float uVulnerable;"
      : "uniform sampler2D uHeadGentleSmile;\nuniform float uGentleSmile;\nuniform float uCooling;\nuniform float uEarlyCrimson;";
    var exprSample = isA2
      ? "vec3 baseOpen = mix(texture(uHeadOpen, uvSample).rgb, texture(uHeadVulnerable, uvSample).rgb, uVulnerable);"
      : "vec3 baseOpen = mix(texture(uHeadOpen, uvSample).rgb, texture(uHeadGentleSmile, uvSample).rgb, uGentleSmile);";
    var exprMain = isA2
      ? "vec3 baseRGB = mix(base.rgb, texture(uHeadVulnerable, vUV).rgb, uVulnerable);"
      : "vec3 baseRGB = mix(base.rgb, texture(uHeadGentleSmile, vUV).rgb, uGentleSmile);";
    var ambientFinish = isA2
      ? `float cheekL = exp(-dot((vUV - vec2(0.54, 0.35)) * vec2(6.5, 5.2), (vUV - vec2(0.54, 0.35)) * vec2(6.5, 5.2)));
         finalRGB = 1.0 - (1.0 - finalRGB) * (1.0 - vec3(1.0, 0.24, 0.40) * cheekL * (0.018 + 0.042 * uCrossingGlow) * uLightStrength);
         // Restrained wet tear sheen glints when vulnerable expression is active
         if (uVulnerable > 0.02) {
           float tL = exp(-dot((vUV - vec2(0.538, 0.355)) * vec2(58.0, 96.0), (vUV - vec2(0.538, 0.355)) * vec2(58.0, 96.0)));
           float tR = exp(-dot((vUV - vec2(0.606, 0.312)) * vec2(58.0, 96.0), (vUV - vec2(0.606, 0.312)) * vec2(58.0, 96.0)));
           float shimmer = 0.65 + 0.35 * sin(uTime * 2.8);
           finalRGB = 1.0 - (1.0 - finalRGB) * (1.0 - vec3(1.0, 0.92, 0.95) * (tL + tR) * uVulnerable * shimmer * 0.26);
         }`
      : `finalRGB = mix(finalRGB, finalRGB * vec3(0.76, 0.72, 0.88), uCooling * 0.56);
         float cheekSun = exp(-dot((vUV - vec2(0.53, 0.34)) * vec2(6.2, 5.0), (vUV - vec2(0.53, 0.34)) * vec2(6.2, 5.0)));
         vec3 cheekCol = mix(vec3(1.0, 0.84, 0.62), vec3(1.0, 0.26, 0.42), uEarlyCrimson);
         finalRGB = 1.0 - (1.0 - finalRGB) * (1.0 - cheekCol * cheekSun * (0.022 + 0.04 * uEarlyCrimson) * uLightStrength);
         if (uGentleSmile > 0.01) {
           vec2 petD = (vUV - vec2(0.536, 0.352)) * vec2(12.5, 16.0);
           float petBlush = exp(-dot(petD, petD));
           finalRGB = 1.0 - (1.0 - finalRGB) * (1.0 - vec3(1.0, 0.64, 0.72) * petBlush * 0.028 * uGentleSmile);
         }`;

    return `#version 300 es
      precision highp float;
      in vec2 vUV;
      uniform sampler2D uHeadOpen;
      uniform sampler2D uHeadSclera;
      uniform sampler2D uEyesIris;
      uniform sampler2D uBlinkHalf;
      uniform sampler2D uBlinkClosed;
      uniform sampler2D uEyeMask;
      ${exprUniform}
      uniform vec2 uRefSize;
      uniform vec2 uEyeMidUV;
      uniform vec2 uEyeTangent;
      uniform vec2 uEyeNormal;
      uniform vec2 uGazeUV;
      uniform float uBlink;
      uniform float uTime;
      uniform float uLightStrength;
      uniform float uCrossingGlow;
      out vec4 fragColor;

      vec3 sampleOpenEye(vec2 uvSample, vec2 gazeUV) {
        ${exprSample}
        float eyeMask = texture(uEyeMask, uvSample).r;
        if (eyeMask < 0.002) return baseOpen;
        vec3 sclera = texture(uHeadSclera, uvSample).rgb;
        vec4 iris = texture(uEyesIris, uvSample - gazeUV);
        float scleraLuma = dot(sclera, vec3(0.299, 0.587, 0.114));
        float lidShade = clamp(scleraLuma / ${(isA2 ? "0.74" : "0.92")}, 0.80, 1.0);
        vec3 irisShaded = iris.rgb * mix(1.0, lidShade, 0.42);
        vec3 eyeInterior = mix(sclera, irisShaded, iris.a);
        return mix(baseOpen, eyeInterior, eyeMask);
      }

      void main() {
        vec4 base = texture(uHeadOpen, vUV);
        if (base.a < 0.002) { fragColor = vec4(base.rgb, 0.0); return; }
        ${exprMain}

        vec2 relPx = (vUV - uEyeMidUV) * uRefSize;
        float tc = dot(relPx, uEyeTangent);
        float nc = dot(relPx, uEyeNormal);

        float roiT = 1.0 - smoothstep(${(eyeCfg.roiHalfW - 14.0).toFixed(2)}, ${eyeCfg.roiHalfW.toFixed(2)}, abs(tc));
        float roiN = 1.0 - smoothstep(${(eyeCfg.roiHalfH - 12.0).toFixed(2)}, ${eyeCfg.roiHalfH.toFixed(2)}, abs(nc));
        float roi = roiT * roiN;
        float b = clamp(uBlink, 0.0, 1.0);

        vec3 finalRGB = baseRGB;
        if (roi > 0.001) {
          float lidBand = smoothstep(${eyeCfg.lidN0.toFixed(2)}, ${eyeCfg.lidN1.toFixed(2)}, nc)
                        * (1.0 - smoothstep(${eyeCfg.lidN2.toFixed(2)}, ${eyeCfg.lidN3.toFixed(2)}, nc));
          float lidMask = lidBand * roi;
          vec2 normalUV = uEyeNormal / uRefSize;
          vec2 effGazeUV = uGazeUV * (1.0 - b * 0.55) + normalUV * (1.1 * b);

          vec3 blended;
          if (b <= 0.48) {
            float raw1 = clamp(b / 0.48, 0.0, 1.0);
            float t1 = ${isA2 ? "smoothstep(0.46, 0.54, raw1)" : "smoothstep(0.22, 0.28, b)"};
            float w1 = sin(raw1 * 3.14159265);
            vec2 uvOpen = vUV - normalUV * (${shift1Px} * w1 * raw1 * lidMask);
            vec2 uvHalf = vUV + normalUV * (${shift1Px} * w1 * (1.0 - raw1) * lidMask);
            vec3 cOpen = sampleOpenEye(uvOpen, effGazeUV);
            vec3 cHalf = texture(uBlinkHalf, uvHalf).rgb;
            blended = mix(cOpen, cHalf, t1);
          } else {
            float raw2 = clamp((b - 0.48) / 0.52, 0.0, 1.0);
            float t2 = ${isA2 ? "smoothstep(0.46, 0.54, raw2)" : "smoothstep(0.78, 0.84, b)"};
            float w2 = sin(raw2 * 3.14159265);
            vec2 uvHalf = vUV - normalUV * (${shift2Px} * w2 * raw2 * lidMask);
            vec2 uvClosed = vUV + normalUV * (${shift2Px} * w2 * (1.0 - raw2) * lidMask);
            vec3 cHalf = texture(uBlinkHalf, uvHalf).rgb;
            vec3 cClosed = texture(uBlinkClosed, uvClosed).rgb;
            blended = mix(cHalf, cClosed, t2);
          }
          finalRGB = mix(baseRGB, blended, roi);
        }
        ${ambientFinish}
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
      float faceFade = 1.0 - smoothstep(0.30, 0.41, vUV.y);
      float aB = texture(uHairBangs, vUV - uBangsOffUV).a;
      float aL = texture(uHairLeft, vUV - uLeftOffUV).a * 0.55;
      float aR = texture(uHairRight, vUV - uRightOffUV).a * 0.50;
      float cov = clamp(max(aB, max(aL, aR)), 0.0, 1.0);
      fragColor = vec4(uTint, cov * headA * faceFade * 0.052);
    }
  `;

  // ---------------------------------------------------------------------------
  // Instanced Particle Shaders (Top-Anchored!)
  // ---------------------------------------------------------------------------
  var VS_PARTICLE = `#version 300 es
    precision highp float;
    layout(location = 0) in vec2 aCorner;
    layout(location = 1) in vec2 aCenterPx;
    layout(location = 2) in vec4 aParams;
    layout(location = 3) in vec2 aStyle;
    uniform vec2 uRefSize;
    uniform vec2 uViewScale;
    uniform float uViewOffsetY;
    uniform vec2 uFormShift;
    out vec2 vAtlasUV;
    out vec2 vLocalUV;
    out float vAlpha;
    void main() {
      float cs = cos(aParams.z), sn = sin(aParams.z);
      vec2 sc = aCorner * aParams.xy;
      vec2 q = aCenterPx + vec2(sc.x * cs - sc.y * sn, sc.x * sn + sc.y * cs) + uFormShift;
      vec2 ndc = vec2((q.x / uRefSize.x) * 2.0 - 1.0, 1.0 - (q.y / uRefSize.y) * 2.0);
      gl_Position = vec4(ndc.x * uViewScale.x, ndc.y * uViewScale.y + uViewOffsetY, 0.0, 1.0);
      vec2 localUV = vec2(aCorner.x + 0.5, 0.5 - aCorner.y);
      vLocalUV = localUV;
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
      fragColor = vec4(c.rgb * uGain, clamp(c.a * vAlpha, 0.0, 0.90));
    }
  `;

  // Dedicated 2x2 black-bg Additive atlas shaders (V2.2 eclipse thorn/ember dust & Baily's beads)
  var VS_PARTICLE_2X2 = `#version 300 es
    precision highp float;
    layout(location = 0) in vec2 aCorner;
    layout(location = 1) in vec2 aCenterPx;
    layout(location = 2) in vec4 aParams;
    layout(location = 3) in vec2 aStyle;
    uniform vec2 uRefSize;
    uniform vec2 uViewScale;
    uniform float uViewOffsetY;
    uniform vec2 uFormShift;
    out vec2 vAtlasUV;
    out vec2 vLocalUV;
    out float vAlpha;
    void main() {
      float cs = cos(aParams.z), sn = sin(aParams.z);
      vec2 sc = aCorner * aParams.xy;
      vec2 q = aCenterPx + vec2(sc.x * cs - sc.y * sn, sc.x * sn + sc.y * cs) + uFormShift;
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

  var FS_DUST = `#version 300 es
    precision highp float;
    in vec2 vLocalUV;
    in float vAlpha;
    uniform vec3 uColor;
    out vec4 fragColor;
    void main() {
      float d = length(vLocalUV - 0.5) * 2.0;
      float glow = exp(-d * d * 4.4) * smoothstep(1.0, 0.20, d);
      fragColor = vec4(uColor, glow * vAlpha);
    }
  `;

  // ---------------------------------------------------------------------------
  // Master Compositor: Unified Collapse + Wet-Glass Meniscus Portal + Film Grain
  // ---------------------------------------------------------------------------
  var FS_SOLSTICE_POST = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uA1Tex;
    uniform sampler2D uA2Tex;
    uniform sampler2D uFrostTex;
    uniform vec2 uTexel;
    uniform float uTime;
    uniform float uGravity;
    uniform float uMorphDir;
    uniform float uLensMode;
    uniform float uLensInvert;
    uniform vec2 uLensCenter;
    uniform float uLensRadius;
    uniform float uLightStrength;
    uniform float uCooling;
    uniform float uCrossingGlow;
    uniform float uCamMouseX;
    uniform float uAudioPulse;
    uniform float uBootFade;
    uniform float uPolePhase;
    uniform float uPoleAmt;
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
      vec2 sp = vec2(vUV.x, 1.0 - vUV.y); // top-down screen UV
      vec2 o1 = uTexel * 3.5, o2 = uTexel * 8.5;

      // Face protection ellipse centered on tilted eyes/face (moves with top-anchored headroom)
      vec2 faceD = (sp - vec2(0.573, 0.340)) * vec2(1.55, 1.55);
      float faceProtect = smoothstep(0.11, 0.31, length(faceD));

      float localG = uGravity;
      float seam = 0.0;
      float meniscusSpec = 0.0;
      vec2 sampleUV = vUV;

      if (uLensMode > 0.5) {
        // Refined Wet-Glass Mirror Portal Lens: crisp translucent silver-rose meniscus rim, zero muddy dark halo!
        vec2 aspect = vec2(1672.0 / 941.0, 1.0);
        vec2 dp = (sp - uLensCenter) * aspect;
        float d = length(dp);
        float ripple = (fbm(sp * 6.5 + vec2(uTime * 0.18, -uTime * 0.14)) - 0.5) * 0.018;
        float r = uLensRadius + ripple;

        // Crisp translucent glass edge over scenery; softer optical fade when sweeping past face
        float feather = mix(0.068, 0.022, faceProtect);
        float mask = 1.0 - smoothstep(r - feather, r + feather * 0.65, d);
        localG = mix(mask, 1.0 - mask, uLensInvert);

        // Clean bright glass meniscus refraction (zero black smudge)
        float band = exp(-pow((d - r) / (0.010 + (1.0 - faceProtect) * 0.014), 2.0));
        vec2 dir = dp / max(d, 0.001);
        sampleUV = clamp(vUV - vec2(dir.x, -dir.y) * band * 0.0065 * faceProtect, 0.001, 0.999);
        meniscusSpec = band * (0.62 + 0.18 * sin(atan(dp.y, dp.x) * 3.0 + uTime * 0.7)) * mix(0.22, 1.0, faceProtect);
        seam = band * 0.16 * mix(0.18, 1.0, faceProtect);
      } else if (uGravity > 0.0005 && uGravity < 0.9995) {
        // Tightly coupled window-to-cabin eclipse transition (eliminates daylight-cabin vs midnight-window split!)
        float winL = (1.0 - smoothstep(0.28, 0.35, sp.x)) * (1.0 - smoothstep(0.67, 0.76, sp.y));
        float winR = smoothstep(0.76, 0.82, sp.x) * smoothstep(0.28, 0.33, sp.y) * (1.0 - smoothstep(0.46, 0.51, sp.y)) * smoothstep(0.24, 0.58, uGravity);
        float isWindow = clamp(winL + winR, 0.0, 1.0);

        float n = fbm(sp * 4.4 + vec2(uTime * 0.09 * uMorphDir, -uTime * 0.07));
        float waveDist = length((sp - vec2(0.24, 0.36)) * vec2(0.86, 0.78));
        float baseField = clamp(waveDist * 0.62 + n * 0.38, 0.0, 1.0);
        float winThr = uGravity * 1.38 - 0.16;
        float winG = 1.0 - smoothstep(winThr - 0.18, winThr + 0.18, baseField);
        float cabThr = uGravity * 1.30 - 0.20;
        float cabG = 1.0 - smoothstep(cabThr - 0.22, cabThr + 0.22, baseField);
        // Window leads cabin gently by ~14%, never leaping to pitch black while cabin is bright afternoon!
        localG = mix(cabG, max(cabG, mix(cabG, winG, 0.55)), isWindow);
        seam = 4.0 * localG * (1.0 - localG);
      }

      // Clean glistening frost-clear trail without smearing dark night sky into bright A1 sunset!
      vec3 col1 = (localG < 0.999) ? texture(uA1Tex, sampleUV).rgb : vec3(0.0);
      vec3 col2 = (localG > 0.001) ? texture(uA2Tex, sampleUV).rgb : vec3(0.0);

      // Zero muddy dark rim inside Wet-Glass Meniscus Portal Lens
      float midDip = (uLensMode > 0.5) ? 0.0 : (4.0 * localG * (1.0 - localG));
      vec3 col = mix(col1, col2, localG);
      col = mix(col, col * vec3(1.01, 0.86, 0.95), midDip * 0.28);
      col *= (1.0 - midDip * 0.05);

      // A1 golden-hour bloom & diagonal volumetric Tyndall shafts (cool smoothly with uCooling!)
      if (localG < 0.999) {
        vec3 b1 = sampleBloom(uA1Tex, sampleUV, o1, o2);
        float lum1 = dot(b1, vec3(0.299, 0.587, 0.114));
        float amt1 = smoothstep(0.70, 1.0, lum1) * 0.105 * (uLightStrength + uAudioPulse * 0.18) * (1.0 - localG) * (1.0 - uCooling * 0.55);
        col = 1.0 - (1.0 - col) * (1.0 - b1 * amt1);

        vec2 rOrig = vec2(0.18 - uCamMouseX * 0.014, 0.25);
        vec2 rDir = normalize(vec2(0.84, 0.54));
        vec2 rPerp = vec2(-rDir.y, rDir.x);
        vec2 rel = sp - rOrig;
        float rp = dot(rel, rPerp), ra = dot(rel, rDir);
        float nR = valueNoise(vec2(rp * 6.5 + uTime * 0.10, ra * 1.4 - uTime * 0.05));
        float s1 = (exp(-pow((rp + 0.06) * 5.2, 2.0)) * 0.85 + exp(-pow((rp - 0.14) * 5.8, 2.0)) * 0.72 + exp(-pow((rp - 0.30) * 6.5, 2.0)) * 0.45) * (0.65 + 0.35 * nR);
        float f1 = exp(-max(ra, 0.0) * 1.65) * smoothstep(-0.08, 0.14, ra);
        float poleShaft = 1.0 - 0.26 * exp(-pow((fract(ra * 0.35 - uPolePhase) - 0.25) / 0.08, 2.0)) * uPoleAmt * (1.0 - uCooling);
        vec3 shaftCol = mix(vec3(1.0, 0.80, 0.54), vec3(0.68, 0.62, 0.88), uCooling);
        col = 1.0 - (1.0 - col) * (1.0 - shaftCol * s1 * f1 * poleShaft * mix(0.26, 1.0, faceProtect) * 0.095 * uLightStrength * (1.0 - localG));
      }

      // A2 crimson-eclipse highlight bloom & subtle deep-sea vignette
      if (localG > 0.001) {
        vec3 b2 = sampleBloom(uA2Tex, sampleUV, o1, o2);
        float lum2 = dot(b2, vec3(0.299, 0.587, 0.114));
        float amt2 = smoothstep(0.42, 0.96, lum2) * (0.12 + uAudioPulse * 0.22) * uLightStrength * localG;
        col = 1.0 - (1.0 - col) * (1.0 - b2 * amt2);

        vec2 vD = (sp - vec2(0.50, 0.46)) * vec2(1.12, 1.24);
        float vig = smoothstep(0.50, 1.18, length(vD)) * 0.23 * localG;
        col *= (1.0 - vig);
      }

      // Wet-glass specular sheen & delicate crimson tide edge glow (zero cyber RGB)
      if (meniscusSpec > 0.003) {
        col = 1.0 - (1.0 - col) * (1.0 - vec3(0.94, 0.96, 1.0) * meniscusSpec * 0.48);
      }
      if (seam > 0.005) {
        vec3 seamCol = mix(vec3(0.90, 0.20, 0.36), vec3(1.0, 0.66, 0.54), smoothstep(0.2, 0.8, localG));
        float seamAmt = seam * mix(0.16, 1.0, faceProtect) * (uLensMode > 0.5 ? 0.20 : 0.15) * uLightStrength;
        col = 1.0 - (1.0 - col) * (1.0 - seamCol * seamAmt);
      }

      // Subtle luminance-weighted anime film grain (~1.3%, keeps face porcelain smooth)
      float grain = (hash21(gl_FragCoord.xy + fract(uTime * 1.37) * 57.0) - 0.5);
      float gAmt = (0.013 * mix(0.45, 1.0, faceProtect)) + (1.0 / 255.0);
      col += grain * gAmt;

      // Soft breathing entrance fade-in on boot
      col *= uBootFade;
      fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `;

  // ---------------------------------------------------------------------------
  // Mesh Deformers (Unified A1/A2 phases + Zero-G mid-transition float field!)
  // ---------------------------------------------------------------------------
  function guardBorders(bx, by, sx, sy, left, right, top, bottom) {
    if (left && bx < 80.0 && sx > 0.0) {
      var lg = smoothstep(0.0, 80.0, bx);
      sx = Math.min(sx * (0.15 + 0.85 * lg), 3.0 + 10.0 * lg);
    }
    if (right && bx > REF_W - 80.0 && sx < 0.0) {
      var rg = smoothstep(REF_W, REF_W - 80.0, bx);
      sx = Math.max(sx * (0.15 + 0.85 * rg), -(3.0 + 10.0 * rg));
    }
    if (top && by < 60.0 && sy > 0.0) {
      var tg = smoothstep(0.0, 60.0, by);
      sy = Math.min(sy * (0.10 + 0.90 * tg), 0.7 + 5.5 * tg);
    }
    if (bottom && by > REF_H - 95.0 && sy < 0.0) {
      sy *= smoothstep(REF_H, REF_H - 95.0, by);
    }
    return [sx, sy];
  }

  function deformCabin(mesh, st) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var sx = clamp(-st.camPxX * 0.20 + st.railSwayX * 0.55, -5.5, 5.5);
    var sy = clamp(-st.camPxY * 0.14 + st.railSwayY * 0.45, -2.5, 1.5);
    for (var i = 0; i < n; i++) {
      out[i * 2] = base[i * 2] + sx;
      out[i * 2 + 1] = base[i * 2 + 1] + sy;
    }
  }

  function deformTicketQuad(mesh, st) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var sx = clamp(-st.camPxX * 0.20 + st.railSwayX * 0.55, -5.5, 5.5);
    var sy = clamp(-st.camPxY * 0.14 + st.railSwayY * 0.45, -2.5, 1.5);
    for (var i = 0; i < n; i++) {
      out[i * 2] = base[i * 2] + sx;
      out[i * 2 + 1] = base[i * 2 + 1] + sy;
    }
  }

  function deformMistRect(mesh, st, t) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var sx = clamp(-st.camPxX * 0.20 + st.railSwayX * 0.55, -5.5, 5.5);
    var sy = clamp(-st.camPxY * 0.14 + st.railSwayY * 0.45, -2.5, 1.5) + Math.sin(t * 0.65) * 1.2;
    for (var i = 0; i < n; i++) {
      out[i * 2] = base[i * 2] + sx;
      out[i * 2 + 1] = base[i * 2 + 1] + sy;
    }
  }

  // Monotonic phase integrator shared identically across A1 & A2 (ZERO cross-form drift!)
  function deformHandstraps(mesh, st) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var wAmt = settings.wind;
    var cabX = clamp(-st.camPxX * 0.20 + st.railSwayX * 0.55, -6.0, 6.0);
    var cabY = clamp(-st.camPxY * 0.16 + st.railSwayY * 0.55, -2.8, 1.4);
    var amp = mix(6.2, 3.8, st.gravity) * (1.0 - st.zeroG * 0.35);
    var swing = (Math.sin(st.strapPhase) * amp + st.strapSpring.x * 0.72) * (0.5 + 0.5 * wAmt);
    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var w = smoothstep(4.0, 210.0, by);
      var phase = (bx - 1320.0) * 0.004;
      var localSwing = swing * Math.cos(phase * 0.2) + Math.sin(st.strapPhase * 1.1 - phase) * mix(2.6, 1.8, st.gravity) * wAmt;
      var zeroGLift = -st.zeroG * 9.5 * w;
      out[i * 2] = bx + cabX + localSwing * w;
      out[i * 2 + 1] = by + cabY + Math.abs(localSwing) * 0.04 * w + zeroGLift;
    }
  }

  // Unified A1/A2 hair phases + gentle shear + Zero-G buoyant lift!
  function deformBackHair(mesh, st, piv, t) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var px0 = piv.hairBackCrown[0], py0 = piv.hairBackCrown[1];
    var hpx = piv.headNeck[0], hpy = piv.headNeck[1];
    var cosA = Math.cos(st.headRoll), sinA = Math.sin(st.headRoll);
    var ox = st.hairBackSpring.x + st.headPxX * 0.58;
    var oy = st.hairBackSpring.y + st.headPxY * 0.58;
    var wAmt = settings.wind, gust = 0.72 + 0.44 * st.windGust;
    var drag = mix(1.0, 0.72, st.zeroG);
    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var dist = Math.hypot(bx - px0, by - py0);
      var w = smoothstep(56.0, 500.0, dist);
      // Rigid head crown lock prevents back-hair crown peeking/ghosting on downward mouse parallax!
      var crownLock = 1.0 - smoothstep(hpy - 15.0, hpy + 195.0, by);
      var rx = bx - hpx, ry = by - hpy;
      var hRotX = (rx * cosA - ry * sinA + hpx) - bx + st.headPxX;
      var hRotY = (rx * sinA + ry * cosA + hpy) - by + st.headPxY;
      var p1 = t * 1.16 - dist * 0.0062 + bx * 0.0016;
      var p2 = t * 1.88 - by * 0.0078 - bx * 0.0022;
      var damp = 1.0 - crownLock * 0.86;
      var bX = (Math.sin(p1) * 10.5 + Math.cos(p2) * 4.2) * w * wAmt * gust * drag * damp;
      var bY = (Math.cos(p1 - 0.5) * 3.6 + Math.sin(p2) * 1.8) * w * wAmt * gust * drag * damp - st.zeroG * 14.0 * w * damp;
      var flowX = ox * (0.30 + 0.70 * w) + bX - st.camPxX * 0.08;
      var flowY = oy * (0.30 + 0.70 * w) + bY - st.camPxY * 0.04;
      var sx = mix(flowX, hRotX, crownLock * 0.96) + st.railSwayX * 0.55;
      var sy = mix(flowY, hRotY, crownLock * 0.96) + st.railSwayY * 0.55;
      var g = guardBorders(bx, by, sx, sy, true, true, true, true);
      out[i * 2] = bx + g[0]; out[i * 2 + 1] = by + g[1];
    }
  }

  function deformTorso(mesh, st, piv, t, isA2) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var cx = piv.torsoChest[0], hpx = piv.headNeck[0], hpy = piv.headNeck[1];
    var cosA = Math.cos(st.headRoll), sinA = Math.sin(st.headRoll);
    var b = st.breath, wAmt = settings.wind, gust = 0.75 + 0.40 * st.windGust;
    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var pinBot = smoothstep(REF_H, 745.0, by);
      var neckFollow = smoothstep(piv.neckBaseY, piv.chinY, by);
      var expX = (bx - cx) * (0.012 * b) * pinBot;
      var liftY = -6.4 * b * pinBot * smoothstep(REF_H - 6.0, 500.0, by);
      var sleeveW = smoothstep(130.0, 310.0, Math.abs(bx - cx)) * smoothstep(580.0, 860.0, by) * pinBot;
      var sleeveWave = Math.sin(t * 1.25 + by * 0.014 + bx * 0.006) * mix(2.6, 3.1, st.gravity) * sleeveW * wAmt * gust;
      var bodyX = bx + st.torsoPxX * pinBot + expX + sleeveWave + st.railSwayX * 0.55;
      var bodyY = by + st.torsoPxY * pinBot + liftY + st.railSwayY * 0.55;
      var rx = bx - hpx, ry = by - hpy;
      var headX = (rx * cosA - ry * sinA + hpx) + st.headPxX + st.railSwayX * 0.55;
      var headY = (rx * sinA + ry * cosA + hpy) + st.headPxY + st.railSwayY * 0.55;
      out[i * 2] = mix(bodyX, headX, neckFollow);
      out[i * 2 + 1] = mix(bodyY, headY, neckFollow);
    }
  }

  function deformArmHandChin(mesh, st, piv, t) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var hpx = piv.headNeck[0], hpy = piv.headNeck[1];
    var fcx = piv.faceCenter[0], fcy = piv.faceCenter[1];
    var cx = piv.torsoChest[0];
    var cosA = Math.cos(st.headRoll), sinA = Math.sin(st.headRoll);
    var b = st.breath, wAmt = settings.wind, gust = 0.75 + 0.40 * st.windGust;
    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var pinBot = smoothstep(REF_H, 745.0, by);
      var expX = (bx - cx) * (0.012 * b) * pinBot;
      var liftY = -6.4 * b * pinBot * smoothstep(REF_H - 6.0, 500.0, by);
      var sleeveW = smoothstep(610.0, 860.0, by) * pinBot;
      var sleeveWave = Math.sin(t * 1.20 + by * 0.015) * mix(2.2, 2.8, st.gravity) * sleeveW * wAmt * gust;
      var bodyX = bx + st.torsoPxX * pinBot + expX + sleeveWave + st.railSwayX * 0.55;
      var bodyY = by + st.torsoPxY * pinBot + liftY + st.railSwayY * 0.55;

      var rx = bx - hpx, ry = by - hpy;
      var rotX = rx * cosA - ry * sinA + hpx;
      var rotY = rx * sinA + ry * cosA + hpy;
      var fdx = (bx - fcx) / 145.0, fdy = (by - fcy) / 150.0;
      var cw = Math.exp(-(fdx * fdx + fdy * fdy) * 1.05);
      var headX = rotX + st.headPxX + st.headTurnX * cw + st.railSwayX * 0.55;
      var headY = rotY + st.headPxY + st.headTurnY * cw + st.railSwayY * 0.55;

      var chinW = smoothstep(715.0, 430.0, by);
      out[i * 2] = mix(bodyX, headX, chinW);
      out[i * 2 + 1] = mix(bodyY, headY, chinW);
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
      var cw = Math.exp(-(fdx * fdx + fdy * fdy) * 1.05);
      var sx = (rotX - bx) + st.headPxX + st.headTurnX * cw + st.railSwayX * 0.55;
      var sy = (rotY - by) + st.headPxY + st.headTurnY * cw + st.railSwayY * 0.55;
      var g = guardBorders(bx, by, sx, sy, false, false, true, false);
      out[i * 2] = bx + g[0]; out[i * 2 + 1] = by + g[1];
    }
  }

  function deformCatEarsAhoge(mesh, st, piv, t) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var px0 = piv.headNeck[0], py0 = piv.headNeck[1];
    var cosH = Math.cos(st.headRoll), sinH = Math.sin(st.headRoll);
    // Continuous petting gently folds ears outward comfortably
    var petFold = st.petWarmth * 0.085;
    var lAng = -(st.earDroop * 0.14 + petFold + st.earSpring.x * 0.012 + Math.sin(t * 1.35) * 0.011);
    var rAng =  (st.earDroop * 0.14 + petFold + st.earSpring.x * 0.010 + Math.cos(t * 1.25 + 0.5) * 0.011);
    var cL = Math.cos(lAng), sL = Math.sin(lAng);
    var cR = Math.cos(rAng), sR = Math.sin(rAng);
    var lp = piv.earLeftPivot, rp = piv.earRightPivot, ap = piv.ahogeRoot;

    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var lx = bx, ly = by;
      if (bx < 842.0) {
        var wL = smoothstep(20.0, 125.0, Math.hypot(bx - lp[0], by - lp[1]));
        var ex = bx - lp[0], ey = by - lp[1];
        lx = lp[0] + mix(ex, ex * cL - ey * sL, wL);
        ly = lp[1] + mix(ey, ex * sL + ey * cL, wL);
      } else if (bx > 940.0) {
        var wR = smoothstep(20.0, 125.0, Math.hypot(bx - rp[0], by - rp[1]));
        var rx2 = bx - rp[0], ry2 = by - rp[1];
        lx = rp[0] + mix(rx2, rx2 * cR - ry2 * sR, wR);
        ly = rp[1] + mix(ry2, rx2 * sR + ry2 * cR, wR);
      } else {
        var wA = smoothstep(14.0, 95.0, Math.hypot(bx - ap[0], by - ap[1]));
        lx += (st.ahogeSpring.x + Math.sin(t * 1.9) * 2.5) * wA;
        ly += (st.ahogeSpring.y * 0.5) * wA;
      }

      var rx = lx - px0, ry = ly - py0;
      var sx = (rx * cosH - ry * sinH + px0 - bx) + st.headPxX - st.headTurnX * 0.12 + st.railSwayX * 0.45;
      var sy = (rx * sinH + ry * cosH + py0 - by) + st.headPxY - st.headTurnY * 0.08 + st.railSwayY * 0.45;
      if (by < 55.0 && sy < 0.0) sy *= 0.28;
      out[i * 2] = bx + sx; out[i * 2 + 1] = by + sy;
    }
  }

  function deformHairpinStar(mesh, st, piv, t) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var px0 = piv.headNeck[0], py0 = piv.headNeck[1];
    var fcx = piv.faceCenter[0], fcy = piv.faceCenter[1];
    var hp = piv.hairpinPivot;
    var cosA = Math.cos(st.headRoll), sinA = Math.sin(st.headRoll);
    var chainSway = (st.hairpinSpring.x + Math.sin(t * 1.42) * 3.0) * (0.55 + 0.45 * settings.wind);
    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var rx = bx - px0, ry = by - py0;
      var fdx = (bx - fcx) / 170.0, fdy = (by - fcy) / 180.0;
      var cw = Math.exp(-(fdx * fdx + fdy * fdy) * 0.85);
      var dropW = (bx > 990.0) ? smoothstep(hp[1] + 55.0, 355.0, by) : 0.0;
      var sx = (rx * cosA - ry * sinA + px0 - bx) + st.headPxX + st.headTurnX * (cw * 1.05 + 0.14) + chainSway * dropW + st.railSwayX * 0.55;
      var sy = (rx * sinA + ry * cosA + py0 - by) + st.headPxY + st.headTurnY * (cw * 1.04 + 0.12) + st.railSwayY * 0.55;
      out[i * 2] = bx + sx; out[i * 2 + 1] = by + sy;
    }
  }

  // Unified front side hair matching back-hair wave phase to prevent double-edge ghosting
  function deformSideHair(mesh, st, piv, root, spring, pMult, t, phaseOff) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var rx0 = root[0], ry0 = root[1];
    var px0 = piv.headNeck[0], py0 = piv.headNeck[1];
    var cosA = Math.cos(st.headRoll), sinA = Math.sin(st.headRoll);
    var wAmt = settings.wind, gust = 0.72 + 0.42 * st.windGust;
    var drag = mix(1.0, 0.72, st.zeroG);
    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var dist = Math.hypot(bx - rx0, by - ry0);
      var tipW = smoothstep(48.0, 420.0, dist);
      var rf = 1.0 - smoothstep(110.0, 400.0, dist);
      var rx = bx - px0, ry = by - py0;
      var rotX = rx * cosA - ry * sinA + px0;
      var rotY = rx * sinA + ry * cosA + py0;
      var sx = (rotX - bx) * (0.40 + 0.60 * rf) + st.headPxX * (0.50 + 0.50 * rf)
             + (spring.x + (Math.sin(t * 1.16 - dist * 0.0062 + phaseOff) * 7.6 + Math.cos(t * 1.88 - dist * 0.009 + phaseOff) * 2.8) * wAmt * gust * drag) * tipW
             + st.mouseX * pMult * tipW + st.railSwayX * 0.55;
      var sy = (rotY - by) * (0.40 + 0.60 * rf) + st.headPxY * (0.50 + 0.50 * rf)
             + (spring.y * 0.28 + Math.cos(t * 1.16 - dist * 0.0062 + phaseOff) * 2.0 * wAmt * gust * drag - st.zeroG * 10.5) * tipW + st.railSwayY * 0.55;
      var g = guardBorders(bx, by, sx, sy, false, false, true, false);
      out[i * 2] = bx + g[0]; out[i * 2 + 1] = by + g[1];
    }
  }

  function deformBangs(mesh, st, piv, t) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var px0 = piv.headNeck[0], py0 = piv.headNeck[1];
    var fcx = piv.faceCenter[0], fcy = piv.faceCenter[1];
    var cosA = Math.cos(st.headRoll), sinA = Math.sin(st.headRoll);
    var wAmt = settings.wind, gust = 0.78 + 0.35 * st.windGust;
    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var rx = bx - px0, ry = by - py0;
      var rotX = rx * cosA - ry * sinA + px0;
      var rotY = rx * sinA + ry * cosA + py0;
      var fdx = (bx - fcx) / 170.0, fdy = (by - fcy) / 180.0;
      var cw = Math.exp(-(fdx * fdx + fdy * fdy) * 0.9);
      var tipW = smoothstep(115.0, 340.0, by);
      var wave = (Math.sin(t * 1.24 + bx * 0.016) * 3.2 + Math.cos(t * 1.92 - bx * 0.022) * 1.2) * tipW * wAmt * gust;
      var sx = (rotX - bx) + st.headPxX + st.headTurnX * (cw * 1.06 + 0.14) + st.bangsSpring.x * tipW + wave + st.railSwayX * 0.55;
      var sy = (rotY - by) + st.headPxY + st.headTurnY * (cw * 1.05 + 0.12) + st.bangsSpring.y * tipW * 0.3 + st.railSwayY * 0.55;
      var g = guardBorders(bx, by, sx, sy, false, false, true, false);
      out[i * 2] = bx + g[0]; out[i * 2 + 1] = by + g[1];
    }
  }

  function deformTail(mesh, st, piv, t) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var rx0 = piv.tailRoot[0], ry0 = piv.tailRoot[1];
    var wAmt = settings.wind, gust = 0.78 + 0.40 * st.windGust;
    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var dist = Math.hypot(bx - rx0, by - ry0);
      var w = smoothstep(45.0, 360.0, dist);
      var swayX = (Math.sin(t * 0.88 - dist * 0.0055) * 13.0 + Math.cos(t * 1.45) * 4.2) * w * (0.55 + 0.45 * wAmt) * gust;
      var swayY = Math.cos(t * 0.82 - dist * 0.005) * 7.8 * w * (0.55 + 0.45 * wAmt);
      var sx = swayX + st.tailSpring.x * w * 0.72 - st.camPxX * 0.24 + st.railSwayX * 0.55;
      var sy = swayY + st.tailSpring.y * w * 0.42 - st.camPxY * 0.18 + st.railSwayY * 0.55;
      var g = guardBorders(bx, by, sx, sy, false, true, false, true);
      out[i * 2] = bx + g[0]; out[i * 2 + 1] = by + g[1];
    }
  }

  function deformSillLily(mesh, st, piv, t) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var bx0 = piv.sillLilyBase[0], by0 = piv.sillLilyBase[1];
    var cabX = clamp(-st.camPxX * 0.20 + st.railSwayX * 0.55, -6.0, 6.0);
    var cabY = clamp(-st.camPxY * 0.16 + st.railSwayY * 0.55, -2.8, 1.4);
    var wAmt = settings.wind;
    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var topW = smoothstep(by0, 470.0, by);
      var threadW = smoothstep(by0 + 8.0, 795.0, by);
      var swayX = (Math.sin(t * 1.12 + by * 0.015) * 4.8 * topW + Math.cos(t * 1.35 + bx * 0.02) * 3.2 * threadW) * (0.55 + 0.45 * wAmt) + st.lilySpring.x * (topW + threadW * 0.9);
      var swayY = Math.cos(t * 0.96) * 1.5 * topW - st.zeroG * 7.5 * (topW + threadW * 0.5);
      out[i * 2] = bx + cabX + swayX;
      out[i * 2 + 1] = by + cabY + swayY;
    }
  }

  function deformUmbrella(mesh, st, piv, t) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var cabX = clamp(-st.camPxX * 0.20 + st.railSwayX * 0.55, -6.0, 6.0);
    var cabY = clamp(-st.camPxY * 0.16 + st.railSwayY * 0.55, -2.8, 1.4);
    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var w = smoothstep(piv.umbrellaBase[1], 470.0, by);
      var tremor = (Math.sin(t * 1.85 + by * 0.01) * 1.2 + st.umbSpring.x * 0.85) * w;
      out[i * 2] = bx + cabX + tremor;
      out[i * 2 + 1] = by + cabY;
    }
  }

  function deformLycorisCanopy(mesh, st, t) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var cabX = clamp(-st.camPxX * 0.20 + st.railSwayX * 0.55, -6.0, 6.0);
    var cabY = clamp(-st.camPxY * 0.16 + st.railSwayY * 0.55, -2.8, 1.4);
    var wAmt = settings.wind, gust = 0.72 + 0.45 * st.windGust;
    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var topHang = (1.0 - smoothstep(220.0, 440.0, by)) * smoothstep(6.0, 200.0, by);
      var botBloom = smoothstep(490.0, 740.0, by) * smoothstep(REF_H - 8.0, 560.0, by);
      var w1 = Math.sin(t * 0.86 + bx * 0.0085 + by * 0.006) * 8.0 * topHang;
      var w2 = Math.cos(t * 0.72 - bx * 0.010 + by * 0.008) * 6.0 * botBloom;
      var sy = Math.sin(t * 0.64 + bx * 0.007) * 2.8 * (topHang + botBloom);
      var sx = (w1 + w2) * (0.55 + 0.45 * wAmt) * gust + cabX;
      var g = guardBorders(bx, by, sx, sy * wAmt + cabY, true, true, true, true);
      out[i * 2] = bx + g[0]; out[i * 2 + 1] = by + g[1];
    }
  }

  function deformHaloCrimson(mesh, st, piv, t) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var px0 = piv.headNeck[0], py0 = piv.headNeck[1];
    var hc = piv.haloCenter;
    var cosA = Math.cos(st.headRoll * 0.65), sinA = Math.sin(st.headRoll * 0.65);
    var hoverY = Math.sin(t * 0.72) * 5.0;
    var pulse = 1.0 + 0.014 * Math.sin(t * 0.95) + st.eclipsePulse * 0.035;
    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var hx = hc[0] + (bx - hc[0]) * pulse;
      var hy = hc[1] + (by - hc[1]) * pulse;
      var rx = hx - px0, ry = hy - py0;
      var sx = (rx * cosA - ry * sinA + px0 - bx) + st.headPxX * 0.78 - st.camPxX * 0.14 + st.railSwayX * 0.45;
      var sy = (rx * sinA + ry * cosA + py0 - by) + st.headPxY * 0.78 + hoverY + st.railSwayY * 0.45;
      var g = guardBorders(bx, by, sx, sy, false, false, true, false);
      out[i * 2] = bx + g[0]; out[i * 2 + 1] = by + g[1];
    }
  }

  // ---------------------------------------------------------------------------
  // Offline Procedural Web Audio Soundscape (Zero External Dependencies)
  // ---------------------------------------------------------------------------
  function createTrainAudio() {
    var ctx = null, unlocked = false, suspended = false;
    var masterGain = null, ambGain = null, sfxGain = null;
    var windFilter = null, windGain = null, seaFilter = null, seaGain = null, railTimer = 0;
    var lastChimeAt = -10;

    function init() {
      if (ctx || isCaptureMode) return;
      var AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return;
      ctx = new AudioCtx();
      masterGain = ctx.createGain(); masterGain.gain.value = 0.0; masterGain.connect(ctx.destination);
      ambGain = ctx.createGain(); ambGain.gain.value = 0.25; ambGain.connect(masterGain);
      sfxGain = ctx.createGain(); sfxGain.gain.value = 0.30; sfxGain.connect(masterGain);

      // Shared soft pink-ish noise buffer
      var sr = ctx.sampleRate, len = sr * 2;
      var buf = ctx.createBuffer(1, len, sr), data = buf.getChannelData(0);
      var b0 = 0, b1 = 0, b2 = 0;
      for (var i = 0; i < len; i++) {
        var white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.950 * b2 + white * 0.048;
        data[i] = (b0 + b1 + b2 + white * 0.015) * 1.4;
      }

      // Layer 1: A1 Winter wind outside commuter window
      var windSrc = ctx.createBufferSource(); windSrc.buffer = buf; windSrc.loop = true;
      windFilter = ctx.createBiquadFilter(); windFilter.type = "bandpass"; windFilter.frequency.value = 420; windFilter.Q.value = 0.85;
      windGain = ctx.createGain(); windGain.gain.value = 0.35;
      windSrc.connect(windFilter); windFilter.connect(windGain); windGain.connect(ambGain);
      windSrc.start();

      // Layer 2: A2 Deep-sea low swell
      var seaSrc = ctx.createBufferSource(); seaSrc.buffer = buf; seaSrc.loop = true;
      seaFilter = ctx.createBiquadFilter(); seaFilter.type = "lowpass"; seaFilter.frequency.value = 175; seaFilter.Q.value = 0.9;
      seaGain = ctx.createGain(); seaGain.gain.value = 0.02;
      seaSrc.connect(seaFilter); seaFilter.connect(seaGain); seaGain.connect(ambGain);
      seaSrc.start();
    }

    function unlock() {
      if (isCaptureMode) return;
      if (!ctx) init();
      if (!ctx) return;
      if (ctx.state === "suspended" && !suspended) ctx.resume().catch(function () {});
      unlocked = true;
    }

    function setPaused(p) {
      suspended = p;
      if (!ctx) return;
      if (p) ctx.suspend().catch(function () {});
      else if (unlocked && settings.audioEnabled) ctx.resume().catch(function () {});
    }

    function update(dt, t, gravity, crossingGlow) {
      if (!ctx || !unlocked || suspended) return;
      var active = settings.audioEnabled ? 1.0 : 0.0;
      masterGain.gain.setTargetAtTime(active, ctx.currentTime, 0.25);
      ambGain.gain.setTargetAtTime(settings.audioAmbientVol, ctx.currentTime, 0.2);
      sfxGain.gain.setTargetAtTime(settings.audioSfxVol, ctx.currentTime, 0.15);
      if (!active) return;

      windGain.gain.setTargetAtTime(mix(0.32, 0.08, gravity), ctx.currentTime, 0.35);
      windFilter.frequency.setTargetAtTime(360 + Math.sin(t * 0.28) * 90, ctx.currentTime, 0.4);
      seaGain.gain.setTargetAtTime(mix(0.02, 0.45, gravity), ctx.currentTime, 0.4);
      seaFilter.frequency.setTargetAtTime(140 + Math.sin(t * 0.22) * 45 + crossingGlow * 25, ctx.currentTime, 0.3);

      // Gentle distant commuter rail "ka-thump" cadence in A1
      if (gravity < 0.72) {
        railTimer -= dt;
        if (railTimer <= 0) {
          railTimer = 1.65 + (Math.random() - 0.5) * 0.12;
          playRailThump(mix(0.18, 0.03, gravity));
        }
      }
    }

    function playRailThump(vol) {
      if (!ctx || !unlocked || !settings.audioEnabled) return;
      var now = ctx.currentTime;
      [0.0, 0.16].forEach(function (off, idx) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.type = "triangle"; o.frequency.setValueAtTime(idx === 0 ? 58 : 50, now + off);
        o.frequency.exponentialRampToValueAtTime(28, now + off + 0.09);
        g.gain.setValueAtTime(0.0001, now + off);
        g.gain.linearRampToValueAtTime(vol * (idx === 0 ? 1.0 : 0.7), now + off + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, now + off + 0.11);
        o.connect(g); g.connect(ambGain);
        o.start(now + off); o.stop(now + off + 0.12);
      });
    }

    function playTicketTap(stage) {
      if (!ctx || !unlocked || !settings.audioEnabled) return;
      var now = ctx.currentTime;
      // Crisp cardboard punch + warm melancholy minor chord bell
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = "sine"; o.frequency.setValueAtTime(260 - stage * 28, now);
      o.frequency.exponentialRampToValueAtTime(95, now + 0.08);
      g.gain.setValueAtTime(0.28, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      o.connect(g); g.connect(sfxGain); o.start(now); o.stop(now + 0.10);
      var bellFreq = stage >= 2 ? 440 : 523.25;
      var b = ctx.createOscillator(), bg = ctx.createGain();
      b.type = "sine"; b.frequency.setValueAtTime(bellFreq, now + 0.02);
      bg.gain.setValueAtTime(0.001, now + 0.02);
      bg.gain.linearRampToValueAtTime(0.16, now + 0.05);
      bg.gain.exponentialRampToValueAtTime(0.0008, now + 1.15);
      b.connect(bg); bg.connect(sfxGain); b.start(now + 0.02); b.stop(now + 1.2);
    }

    function playChimeSoft(freq) {
      if (!ctx || !unlocked || !settings.audioEnabled) return;
      var now = ctx.currentTime;
      if (now - lastChimeAt < 0.25) return;
      lastChimeAt = now;
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = "sine"; o.frequency.setValueAtTime(freq || 880, now);
      g.gain.setValueAtTime(0.0008, now);
      g.gain.linearRampToValueAtTime(0.11, now + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.72);
      o.connect(g); g.connect(sfxGain); o.start(now); o.stop(now + 0.75);
    }

    function playFumikiriEcho() {
      if (!ctx || !unlocked || !settings.audioEnabled) return;
      var now = ctx.currentTime;
      [698.5, 739.9].forEach(function (f) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.type = "sine"; o.frequency.setValueAtTime(f, now);
        g.gain.setValueAtTime(0.0008, now);
        g.gain.linearRampToValueAtTime(0.075, now + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0008, now + 0.42);
        o.connect(g); g.connect(sfxGain); o.start(now); o.stop(now + 0.45);
      });
    }

    return { unlock: unlock, setPaused: setPaused, update: update, playTicketTap: playTicketTap, playChimeSoft: playChimeSoft, playFumikiriEcho: playFumikiriEcho };
  }

  // ---------------------------------------------------------------------------
  // Dual-Depth Particle Pools
  // ---------------------------------------------------------------------------
  function initParticles() {
    var rand = mulberry32(20261222);
    var extSnow = [], a1Mid = [], a1Bokeh = [], a1Dust = [];
    for (var s = 0; s < 38; s++) {
      extSnow.push({
        x: rand() * 620, y: rand() * 720, size: 7 + rand() * 14,
        vx: 14 + rand() * 20, vy: 28 + rand() * 34, angle: rand() * Math.PI * 2,
        vRot: (rand() - 0.5) * 0.8, alpha: 0.42 + rand() * 0.40, cell: 4 + (s % 4), parallax: 0.14 + rand() * 0.14
      });
    }
    for (var i = 0; i < 18; i++) {
      a1Mid.push({
        x: rand() * REF_W, y: rand() * REF_H, size: 22 + rand() * 26,
        vx: 12 + rand() * 18, vy: 22 + rand() * 24, angle: rand() * Math.PI * 2,
        vRot: (rand() - 0.5) * 1.1, alpha: 0.40 + rand() * 0.36, cell: i < 12 ? (4 + (i % 4)) : (i % 4), parallax: 0.45 + rand() * 0.30
      });
    }
    for (var b = 0; b < 8; b++) {
      a1Bokeh.push({
        x: rand() * REF_W, y: rand() * REF_H, size: 58 + rand() * 68,
        vx: 8 + rand() * 12, vy: 12 + rand() * 14, angle: rand() * Math.PI * 2,
        vRot: (rand() - 0.5) * 0.35, alpha: 0.24 + rand() * 0.20, cell: b % 8, parallax: 0.85 + rand() * 0.30
      });
    }
    for (var d = 0; d < 24; d++) {
      a1Dust.push({
        x: rand() * REF_W, y: rand() * REF_H, size: 6 + rand() * 8,
        vx: 6 + rand() * 10, vy: 4 + rand() * 8, angle: 0, vRot: 0,
        alpha: 0.28 + rand() * 0.42, cell: 0, parallax: 0.5 + rand() * 0.35, twinklePhase: rand() * Math.PI * 2
      });
    }

    var a2Mid = [], a2Bokeh = [], a2Dust = [];
    for (var m2 = 0; m2 < 24; m2++) {
      a2Mid.push({
        x: rand() * REF_W, y: rand() * REF_H, size: 24 + rand() * 30,
        vx: (rand() - 0.35) * 16, vy: -(22 + rand() * 28), angle: rand() * Math.PI * 2,
        vRot: (rand() - 0.5) * 1.4, alpha: 0.48 + rand() * 0.36, cell: m2 % 8, parallax: 0.48 + rand() * 0.35
      });
    }
    for (var bk2 = 0; bk2 < 8; bk2++) {
      a2Bokeh.push({
        x: rand() * REF_W, y: rand() * REF_H, size: 62 + rand() * 72,
        vx: (rand() - 0.4) * 10, vy: -(12 + rand() * 16), angle: rand() * Math.PI * 2,
        vRot: (rand() - 0.5) * 0.38, alpha: 0.24 + rand() * 0.18, cell: bk2 % 8, parallax: 0.85 + rand() * 0.35
      });
    }
    for (var d2 = 0; d2 < 26; d2++) {
      a2Dust.push({
        x: rand() * REF_W, y: rand() * REF_H, size: 6 + rand() * 9,
        vx: (rand() - 0.5) * 12, vy: -(10 + rand() * 18), angle: 0, vRot: 0,
        alpha: 0.30 + rand() * 0.44, cell: 0, parallax: 0.55 + rand() * 0.38, twinklePhase: rand() * Math.PI * 2
      });
    }
    // V2.2 A2 inverse-gravity crimson thorn/ember/bokeh micro-particles (vol1_eclipse_thorn_dust_atlas.png)
    var a2ThornDust = [];
    for (var te = 0; te < 6; te++) {
      a2ThornDust.push({
        x: rand() * REF_W, y: rand() * REF_H, size: 44 + rand() * 28,
        vx: -8 + rand() * 18, vy: -(14 + rand() * 10), angle: rand() * Math.PI * 2,
        vRot: (rand() - 0.5) * 0.42, alpha: 0.36 + rand() * 0.20, cell: 0, parallax: 0.50 + rand() * 0.28, twinklePhase: rand() * Math.PI * 2
      });
    }
    for (var tr = 0; tr < 3; tr++) {
      a2ThornDust.push({
        x: rand() * REF_W, y: rand() * REF_H, size: 56 + rand() * 28,
        vx: -5 + rand() * 10, vy: -(9 + rand() * 6), angle: rand() * Math.PI * 2,
        vRot: (rand() - 0.5) * 0.24, alpha: 0.24 + rand() * 0.14, cell: 2, parallax: 0.62 + rand() * 0.22, twinklePhase: rand() * Math.PI * 2
      });
    }
    for (var tb = 0; tb < 5; tb++) {
      a2ThornDust.push({
        x: rand() * REF_W, y: rand() * REF_H, size: 46 + rand() * 32,
        vx: -6 + rand() * 12, vy: -(10 + rand() * 8), angle: rand() * Math.PI * 2,
        vRot: (rand() - 0.5) * 0.20, alpha: 0.26 + rand() * 0.18, cell: 3, parallax: 0.72 + rand() * 0.26, twinklePhase: rand() * Math.PI * 2
      });
    }
    return { extSnow: extSnow, a1Mid: a1Mid, a1Bokeh: a1Bokeh, a1Dust: a1Dust, a2Mid: a2Mid, a2Bokeh: a2Bokeh, a2Dust: a2Dust, a2ThornDust: a2ThornDust };
  }

  function faceAvoidAlpha(x, y, faceCenter, rx, ry) {
    var dx = (x - faceCenter[0]) / rx, dy = (y - faceCenter[1]) / ry;
    return 0.10 + 0.90 * smoothstep(0.55, 1.35, Math.sqrt(dx * dx + dy * dy));
  }

  // ---------------------------------------------------------------------------
  // Runtime Settings
  // ---------------------------------------------------------------------------
  var settings = {
    preset: 0,
    cycleInterval: 18,
    morphSpeed: 1.0,
    blinkOnSwitch: true,
    showHud: false,
    easterEggs: true,
    idleDrift: true,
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
  // Main Bootstrap
  // ---------------------------------------------------------------------------
  async function boot() {
    var canvas = document.getElementById("glcanvas");
    var uiCanvas = document.getElementById("uicanvas");
    var uiCtx = uiCanvas.getContext("2d");
    var hudEl = document.getElementById("trainHud");
    var hudPlaque = document.getElementById("hudPlaque");
    var plaqueA1 = document.getElementById("plaqueA1");
    var plaqueA2 = document.getElementById("plaqueA2");
    var gravSlider = document.getElementById("gravitySlider");
    var btnMute = document.getElementById("btnMute");
    var presetBtns = document.querySelectorAll(".hud-btn[data-preset]");

    var gl = canvas.getContext("webgl2", {
      alpha: false, antialias: true, premultipliedAlpha: false, preserveDrawingBuffer: isCaptureMode
    });
    if (!gl) throw new Error("WebGL2 is required.");

    var viewW = REF_W, viewH = REF_H;
    var viewScaleX = 1.0, viewScaleY = 1.0, viewOffsetY = 0.0;
    var fboA1 = null, fboA2 = null;
    var audio = createTrainAudio();

    function resize() {
      var dpr = isCaptureMode ? 1 : Math.min(window.devicePixelRatio || 1, 2);
      var w = isCaptureMode ? window.innerWidth : canvas.clientWidth;
      var h = isCaptureMode ? window.innerHeight : canvas.clientHeight;
      viewW = Math.max(2, Math.floor(w * dpr));
      viewH = Math.max(2, Math.floor(h * dpr));
      canvas.width = viewW; canvas.height = viewH;
      uiCanvas.width = viewW; uiCanvas.height = viewH;

      var refAspect = REF_W / REF_H;
      var winAspect = viewW / viewH;
      if (winAspect >= refAspect) {
        viewScaleX = RIG.overscan;
        viewScaleY = RIG.overscan * (winAspect / refAspect);
      } else {
        viewScaleY = RIG.overscan;
        viewScaleX = RIG.overscan * (refAspect / winAspect);
      }
      // Top-anchored offset leaves RIG.headroomPx above y=0 cleanly visible
      var headroomNdc = 2.0 * (RIG.headroomPx || 0.0) / REF_H;
      viewOffsetY = Math.min(viewScaleY - 1.0, (1.0 - headroomNdc) - viewScaleY);

      if (fboA1) { gl.deleteFramebuffer(fboA1.fbo); gl.deleteTexture(fboA1.tex); }
      if (fboA2) { gl.deleteFramebuffer(fboA2.fbo); gl.deleteTexture(fboA2.tex); }
      fboA1 = createRenderTarget(gl, viewW, viewH);
      fboA2 = createRenderTarget(gl, viewW, viewH);
    }

    function screenToRefPx(clientX, clientY) {
      var ndcX = (clientX / Math.max(1, window.innerWidth)) * 2.0 - 1.0;
      var ndcY = 1.0 - (clientY / Math.max(1, window.innerHeight)) * 2.0;
      return [
        ((ndcX / viewScaleX) * 0.5 + 0.5) * REF_W,
        (0.5 - ((ndcY - viewOffsetY) / viewScaleY) * 0.5) * REF_H
      ];
    }

    function refPxToCanvas(px, py) {
      var ndcX = ((px / REF_W) * 2.0 - 1.0) * viewScaleX;
      var ndcY = (1.0 - (py / REF_H) * 2.0) * viewScaleY + viewOffsetY;
      return [(ndcX * 0.5 + 0.5) * viewW, (0.5 - ndcY * 0.5) * viewH];
    }

    resize();
    window.addEventListener("resize", resize);

    // Compile all programs
    var progBgA1 = createProgram(gl, VS_BG, FS_BG_A1);
    var progBgA2 = createProgram(gl, VS_BG, FS_BG_A2);
    var progLayer = createProgram(gl, VS_MESH, FS_LAYER);
    var progLayerA1 = createProgram(gl, VS_MESH, FS_LAYER_A1);
    var progCabinA1 = createProgram(gl, VS_MESH, FS_CABIN_A1);
    var progCabinA2 = createProgram(gl, VS_MESH, FS_CABIN_A2);
    var progUmbrella = createProgram(gl, VS_MESH, FS_UMBRELLA);
    var progDissolve = createProgram(gl, VS_MESH, FS_DISSOLVE);
    var progTicketInk = createProgram(gl, VS_MESH, FS_TICKET_INK);
    var progMistCalli = createProgram(gl, VS_MESH, FS_MIST_CALLIGRAPHY);
    var progFrostGlass = createProgram(gl, VS_MESH, FS_FROST_GLASS);
    var progHairA1 = createProgram(gl, VS_MESH, FS_HAIR_A1);
    var progHairA2 = createProgram(gl, VS_MESH, FS_HAIR_A2);
    var progTorso = createProgram(gl, VS_MESH, FS_TORSO);
    var progHairpin = createProgram(gl, VS_MESH, FS_HAIRPIN);
    var progHeadA1 = createProgram(gl, VS_MESH, buildHeadFS(RIG.eyes.a1, false));
    var progHeadA2 = createProgram(gl, VS_MESH, buildHeadFS(RIG.eyes.a2, true));
    var progHeadShadow = createProgram(gl, VS_MESH, FS_HEAD_SHADOW);
    var progParticle = createProgram(gl, VS_PARTICLE, FS_PARTICLE_ATLAS);
    var progParticle2x2Add = createProgram(gl, VS_PARTICLE_2X2, FS_PARTICLE_ADD_2X2);
    var progDust = createProgram(gl, VS_PARTICLE, FS_DUST);
    var progPost = createProgram(gl, VS_FULLSCREEN, FS_SOLSTICE_POST);

    // Fullscreen quad VAO
    var quadVAO = gl.createVertexArray();
    gl.bindVertexArray(quadVAO);
    var quadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    // Instanced particle VAO
    var MAX_INST = 64;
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

    // Persistent Left-Window Frost Wipe Offscreen Buffer (256x256, R=cleared trail)
    var FROST_SZ = 256;
    var frostCanvas = document.createElement("canvas");
    frostCanvas.width = FROST_SZ; frostCanvas.height = FROST_SZ;
    var frostCtx = frostCanvas.getContext("2d");
    frostCtx.fillStyle = "#000000";
    frostCtx.fillRect(0, 0, FROST_SZ, FROST_SZ);
    var frostTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, frostTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, frostCanvas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    var frostDirty = false;
    var frostFadeAcc = 0.0;

    function stampFrostWipe(refX, refY, radiusPx) {
      var u = refX / (ANCHORS.leftWindowBox[2] * REF_W);
      var v = refY / (ANCHORS.leftWindowBox[3] * REF_H);
      if (u < -0.05 || u > 1.05 || v < -0.05 || v > 1.05) return;
      var cx = u * FROST_SZ, cy = v * FROST_SZ;
      var rr = (radiusPx / 550.0) * FROST_SZ;
      var g = frostCtx.createRadialGradient(cx, cy, rr * 0.12, cx, cy, rr);
      g.addColorStop(0.0, "rgba(255, 255, 255, 0.92)");
      g.addColorStop(0.55, "rgba(255, 255, 255, 0.55)");
      g.addColorStop(1.0, "rgba(255, 255, 255, 0.0)");
      frostCtx.fillStyle = g;
      frostCtx.beginPath();
      frostCtx.arc(cx, cy, rr, 0, Math.PI * 2);
      frostCtx.fill();
      frostDirty = true;
    }

    // Load all textures in parallel
    var texA1 = {}, texA2 = {}, texShared = {};
    var loads = [];
    Object.keys(RIG.assets.a1).forEach(function (k) {
      loads.push(loadTexture(gl, RIG.assets.a1[k]).then(function (t) { texA1[k] = t; }));
    });
    Object.keys(RIG.assets.a2).forEach(function (k) {
      loads.push(loadTexture(gl, RIG.assets.a2[k]).then(function (t) { texA2[k] = t; }));
    });
    Object.keys(RIG.assets.shared).forEach(function (k) {
      loads.push(loadTexture(gl, RIG.assets.shared[k]).then(function (t) { texShared[k] = t; }));
    });
    await Promise.all(loads);

    // Build ArtMeshes
    var meshA1 = {}, meshA2 = {};
    Object.keys(RIG.meshes.a1).forEach(function (k) { meshA1[k] = createArtMesh(gl, RIG.meshes.a1[k]); });
    Object.keys(RIG.meshes.a2).forEach(function (k) { meshA2[k] = createArtMesh(gl, RIG.meshes.a2[k]); });
    var meshTicket1 = createPerspectiveQuadMesh(gl, RIG.ticketQuads.ticket1.quad, RIG.ticketQuads.ticket1.uvBox, 6, 4);
    var meshTicket2 = createPerspectiveQuadMesh(gl, RIG.ticketQuads.ticket2.quad, RIG.ticketQuads.ticket2.uvBox, 6, 4);
    var mr = RIG.mistRect;
    var meshMist = createRectMesh(gl, mr.x0, mr.y0, mr.x1, mr.y1);
    var meshFrost = createRectMesh(gl, 0, 0, ANCHORS.leftWindowBox[2] * REF_W, ANCHORS.leftWindowBox[3] * REF_H);

    var parts = initParticles();

    var state = {
      time: 0,
      bootFade: isCaptureMode ? 1.0 : 0.0,
      gravity: 0.0,
      gravityTarget: 0.0,
      morphDir: 1.0,
      morphActive: false,
      cycleTimer: 0.0,
      strapPhase: 0.0,
      polePhase: 0.0,
      poleAmt: 1.0,
      zeroG: 0.0,
      cooling: 0.0,
      earlyCrimson: 0.0,
      rimSweep: 0.15,

      lensInvert: 0.0,
      lensCenterX: 0.5, lensCenterY: 0.42,
      lensTargetX: 0.5, lensTargetY: 0.42,

      mouseX: 0, mouseY: 0, rawMouseX: 0, rawMouseY: 0,
      gazeMouseX: 0, gazeMouseY: 0, headMouseX: 0, headMouseY: 0,
      camMouseX: 0, camMouseY: 0,
      refPointerX: 836, refPointerY: 470, prevRefX: 836, prevRefY: 470,

      breath: 0, breathLag: 0, windGust: 0.5,
      railSwayX: 0, railSwayY: 0,
      crossingGlow: 0.0, eclipsePulse: 0.0,
      camPxX: 0, camPxY: 0, torsoPxX: 0, torsoPxY: 0,
      headPxX: 0, headPxY: 0, headRoll: 0, headTurnX: 0, headTurnY: 0,

      // Autonomous idle micro-saccade
      saccadeTimer: 3.4, saccadeTargetX: 0, saccadeTargetY: 0, saccadeX: 0, saccadeY: 0,

      blink: 0, blinkPhase: "idle", blinkTimer: 0, blinkCooldown: 3.4,
      blinkIsSecond: false, blinkQueueDouble: false, blinkDip: 0,

      // Interactive narrative states
      earDroop: 0.0, earDroopTarget: 0.0,
      petWarmth: 0.0, petWarmthTarget: 0.0, petHoldTime: 0.0,
      hairpinSparkle: 0.0, hairpinHoldTime: 0.0, holdingHairpin: false,
      umbDropPulse: 0.0,
      threadPulse: 0.0,
      ticketHover: 0.0,
      ticketStage: 0,
      mistTimer: 0.0, mistDuration: 4.2, mistReveal: 0.0,
      vulnerable: 0.0, vulnerableTarget: 0.0,
      storyTimer: 0.0, storyIdx: 0,
      neglectTimer: 0.0,
      hudHover: false, hudHideTimer: 0.0,
      holdingDrag: false, dragTimer: 0.0,

      // Audio react & media whisper
      sysAudioRaw: 0.0, sysAudioSmooth: 0.0,
      mediaTitle: "", mediaTimer: 0.0,

      hairBackSpring:  createSpring(RIG.motion.springs.hairBack.k, RIG.motion.springs.hairBack.d),
      hairLeftSpring:  createSpring(RIG.motion.springs.hairSideLeft.k, RIG.motion.springs.hairSideLeft.d),
      hairRightSpring: createSpring(RIG.motion.springs.hairSideRight.k, RIG.motion.springs.hairSideRight.d),
      bangsSpring:     createSpring(RIG.motion.springs.hairBangs.k, RIG.motion.springs.hairBangs.d),
      hairpinSpring:   createSpring(RIG.motion.springs.hairpin.k, RIG.motion.springs.hairpin.d),
      strapSpring:     createSpring(RIG.motion.springs.handstraps.k, RIG.motion.springs.handstraps.d),
      tailSpring:      createSpring(RIG.motion.springs.tail.k, RIG.motion.springs.tail.d),
      earSpring:       createSpring(RIG.motion.springs.ear.k, RIG.motion.springs.ear.d),
      ahogeSpring:     createSpring(RIG.motion.springs.ahoge.k, RIG.motion.springs.ahoge.d),
      lilySpring:      createSpring(RIG.motion.springs.sillLily.k, RIG.motion.springs.sillLily.d),
      umbSpring:       createSpring(RIG.motion.springs.umbrella.k, RIG.motion.springs.umbrella.d)
    };

    var overlayHasContent = false;

    function triggerBlink(queueDouble) {
      if (state.blinkPhase !== "idle" && state.blinkPhase !== "gap") return;
      state.blinkPhase = "closing";
      state.blinkTimer = 0;
      state.blinkIsSecond = false;
      state.blinkQueueDouble = !!queueDouble;
    }

    function triggerMorph(targetVal, slow) {
      var nextTarget = (targetVal !== undefined) ? clamp(targetVal, 0.0, 1.0) : (state.gravityTarget < 0.5 ? 1.0 : 0.0);
      if (Math.abs(nextTarget - state.gravity) < 0.012 && !state.morphActive) return;
      state.morphDir = nextTarget >= state.gravity ? 1.0 : -1.0;
      state.gravityTarget = nextTarget;
      state.morphActive = true;
      state.cycleTimer = 0;
      state.morphRate = slow ? 0.24 : 0.30;
      if (settings.blinkOnSwitch && Math.abs(nextTarget - state.gravity) > 0.28 && !state.blinkQueueDouble) {
        triggerBlink(false);
      }
    }

    function triggerEarTwitch(vx) {
      state.earSpring.vx += (vx !== undefined ? vx : 42.0);
      state.ahogeSpring.vx += 26.0;
      state.ahogeSpring.vy -= 14.0;
    }

    function triggerHairpinBurst() {
      state.hairpinSparkle = 1.0;
      state.hairpinSpring.vx += 36.0;
      audio.playChimeSoft(987.7);
    }

    // 3-Stage Ticket Retention Ritual (0 -> 0.36 -> 0.72 -> 1.0 -> deep vulnerable tear whisper)
    function triggerTicketRetention() {
      state.ticketStage++;
      state.earDroopTarget = 1.0;
      state.threadPulse = 1.0;
      state.neglectTimer = 0.0;
      state.saccadeTargetX = -2.8; state.saccadeTargetY = 1.2; state.saccadeTimer = 1.6;
      audio.playTicketTap(Math.min(state.ticketStage, 3));

      if (settings.easterEggs) {
        state.mistTimer = state.mistDuration;
        state.mistReveal = 0.0;
      }

      if (state.ticketStage === 1 || (state.gravity < 0.25 && state.ticketStage <= 1)) {
        triggerMorph(0.36, true);
      } else if (state.ticketStage === 2 || (state.gravity < 0.62)) {
        triggerMorph(0.72, true);
      } else if (state.ticketStage === 3 || state.gravity < 0.94) {
        triggerMorph(1.0, false);
      } else {
        // Deep 23:59 rejection attempt -> teary vulnerable expression & legible dark-scrimmed quote
        state.gravityTarget = 1.0;
        if (settings.easterEggs) {
          state.vulnerableTarget = 1.0;
          state.storyTimer = 4.6;
          state.storyIdx = (state.ticketStage - 4) % STORY_FRAGMENTS.length;
        }
      }
    }

    function restoreWarmth() {
      state.ticketStage = 0;
      state.vulnerableTarget = 0.0;
      state.earDroopTarget = 0.0;
      state.petWarmthTarget = 1.0;
      state.neglectTimer = 0.0;
      audio.playChimeSoft(784.0);
      triggerMorph(0.0, false);
    }

    function revealHud() {
      state.hudHover = true;
      state.hudHideTimer = 1.9;
      syncHudUi();
    }

    function syncHudUi() {
      var show = settings.showHud || state.hudHover;
      if (isCaptureMode) show = false;
      hudEl.classList.toggle("visible", show);
      if (plaqueA1 && plaqueA2) {
        plaqueA1.style.opacity = (1.0 - smoothstep(0.25, 0.75, state.gravity)).toFixed(3);
        plaqueA2.style.opacity = smoothstep(0.25, 0.75, state.gravity).toFixed(3);
      }
      if (gravSlider && document.activeElement !== gravSlider) {
        gravSlider.value = String(Math.round(state.gravity * 100));
      }
      if (btnMute) btnMute.textContent = settings.audioEnabled ? "🔊" : "🔇";
      for (var i = 0; i < presetBtns.length; i++) {
        var idx = parseInt(presetBtns[i].getAttribute("data-preset"), 10);
        presetBtns[i].classList.toggle("active", idx === settings.preset);
      }
    }

    function setPreset(p) {
      settings.preset = clamp(parseInt(p, 10) || 0, 0, 4);
      state.cycleTimer = 0;
      if (settings.preset === 1) { state.ticketStage = 0; state.vulnerableTarget = 0.0; triggerMorph(0.0, false); }
      else if (settings.preset === 2) { state.ticketStage = 3; triggerMorph(1.0, false); }
      else if (settings.preset === 0) { state.vulnerableTarget = 0.0; }
      syncHudUi();
    }

    function updateBlink(dt, opts) {
      var M = RIG.motion;
      if (opts && opts.blink) triggerBlink(!!opts.doubleBlink);
      var durScale = (state.blinkIsSecond ? 0.78 : 1.0) * mix(1.0, 1.18, state.gravity);
      if (state.blinkPhase === "idle") {
        state.blink = 0;
        if (!isCaptureMode) {
          state.blinkCooldown -= dt;
          if (state.blinkCooldown <= 0) {
            state.blinkPhase = "closing"; state.blinkTimer = 0;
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
        state.blinkTimer += dt; state.blink = 1.0;
        if (state.blinkTimer >= M.blinkHoldDur * durScale) { state.blinkPhase = "opening"; state.blinkTimer = 0; }
      } else if (state.blinkPhase === "opening") {
        state.blinkTimer += dt;
        var u2 = clamp(state.blinkTimer / (M.blinkOpenDur * durScale), 0, 1);
        state.blink = Math.pow(1.0 - u2, 2.2);
        if (u2 >= 1) {
          state.blink = 0;
          if (state.blinkQueueDouble && !state.blinkIsSecond) {
            state.blinkPhase = "gap"; state.blinkTimer = 0; state.blinkQueueDouble = false;
          } else { state.blinkPhase = "idle"; }
        }
      } else if (state.blinkPhase === "gap") {
        state.blinkTimer += dt; state.blink = 0;
        if (state.blinkTimer >= M.doubleBlinkGapDur) {
          state.blinkPhase = "closing"; state.blinkTimer = 0; state.blinkIsSecond = true;
        }
      }
      state.blinkDip = mix(state.blinkDip, state.blink * 3.4, expAlpha(dt, 0.08));
    }

    function stepSimulation(dt, mx, my, opts) {
      state.time += dt;
      var t = state.time;
      var M = RIG.motion;

      // Soft breathing entrance fade-in on live boot
      if (!isCaptureMode && state.bootFade < 1.0) {
        state.bootFade = Math.min(1.0, state.bootFade + dt * 0.85);
      }

      if (opts) {
        if (opts.setPreset !== undefined) settings.preset = opts.setPreset;
        if (opts.lensCenter) {
          state.lensTargetX = clamp(opts.lensCenter[0], 0.0, 1.0);
          state.lensTargetY = clamp(opts.lensCenter[1], 0.0, 1.0);
        } else {
          state.lensTargetX = clamp(mx * 0.5 + 0.5, 0.0, 1.0);
          state.lensTargetY = clamp(my * 0.5 + 0.5, 0.0, 1.0);
        }
        if (opts.triggerMorph) triggerMorph(opts.gravityTarget, !!opts.slowMorph);
        if (typeof opts.forceGravity === "number") {
          state.gravity = clamp(opts.forceGravity, 0.0, 1.0);
          state.gravityTarget = state.gravity;
          state.morphActive = false;
        }
        if (opts.earTwitch) triggerEarTwitch();
        if (opts.hairpinBurst) triggerHairpinBurst();
        if (opts.umbPulse) { state.umbDropPulse = 1.0; state.umbSpring.vx += 18.0; }
        if (opts.ticketHover !== undefined) state.ticketHover = opts.ticketHover;
        if (opts.ticketClick) triggerTicketRetention();
        if (opts.gentleSmile !== undefined) state.petWarmthTarget = opts.gentleSmile;
        if (opts.frostWipe && opts.frostWipe.length === 3) {
          stampFrostWipe(opts.frostWipe[0], opts.frostWipe[1], opts.frostWipe[2]);
        }
        if (opts.mistReveal) {
          state.mistTimer = state.mistDuration;
          state.mistReveal = 0.0;
        }
        if (opts.vulnerable !== undefined) {
          state.vulnerableTarget = opts.vulnerable ? 1.0 : 0.0;
          if (opts.vulnerable && opts.storyIdx !== undefined) {
            state.storyIdx = opts.storyIdx;
            state.storyTimer = 4.6;
          } else if (!opts.vulnerable) {
            state.storyTimer = Math.min(state.storyTimer, 0.45);
          }
        }
        if (opts.crossingPulse) state.eclipsePulse = 0.85;
      } else {
        state.lensTargetX = clamp(mx * 0.5 + 0.5, 0.0, 1.0);
        state.lensTargetY = clamp(my * 0.5 + 0.5, 0.0, 1.0);
      }

      // Smooth audio-react envelope
      state.sysAudioSmooth = mix(state.sysAudioSmooth, state.sysAudioRaw, expAlpha(dt, 0.14));
      var audioPulse = clamp(state.sysAudioSmooth * settings.sysAudioReact * 1.4, 0.0, 1.0);
      state.audioPulse = audioPulse;

      // Press-and-hold gentle gravity drag (sill lily / wrist thread)
      if (state.holdingDrag && !isCaptureMode) {
        state.dragTimer += dt;
        if (state.dragTimer > 0.16) {
          state.gravityTarget = clamp(state.gravityTarget + dt * 0.34, 0.0, 1.0);
          state.morphActive = true;
          state.morphDir = 1.0;
          state.threadPulse = Math.max(state.threadPulse, 0.55);
        }
      }

      // Long-hold star hairpin to restore warm 16:30 dusk
      if (state.holdingHairpin && !isCaptureMode) {
        state.hairpinHoldTime += dt;
        if (state.hairpinHoldTime > 1.05 && state.gravity > 0.1) {
          state.holdingHairpin = false;
          state.hairpinHoldTime = 0.0;
          restoreWarmth();
        }
      }

      // Gentle optional neglect / left-window-edge drift (default on, very slow, user-toggleable)
      if (!isCaptureMode && settings.idleDrift && settings.preset === 0 && !state.morphActive) {
        var nearLeftEdge = state.refPointerX < 65 && state.refPointerY > 80 && state.refPointerY < 820;
        if (nearLeftEdge || state.neglectTimer > 42.0) {
          state.gravityTarget = Math.min(0.68, state.gravityTarget + dt * (nearLeftEdge ? 0.022 : 0.008));
          state.gravity = Math.min(0.68, state.gravity + dt * (nearLeftEdge ? 0.022 : 0.008));
        }
        state.neglectTimer += dt;
      }

      // Optional realtime solstice / 23:59 hijack egg (default OFF)
      if (!isCaptureMode && settings.realtimeHijack && settings.preset === 0 && !state.morphActive) {
        var nowD = new Date();
        var hr = nowD.getHours(), mn = nowD.getMinutes();
        var rtTarget = 0.0;
        if (hr === 23 && mn === 59) { rtTarget = 1.0; state.vulnerableTarget = Math.max(state.vulnerableTarget, 0.65); }
        else if (hr >= 20 || hr < 5) rtTarget = 0.85;
        else if (hr >= 17) rtTarget = 0.45;
        state.gravity = mix(state.gravity, rtTarget, expAlpha(dt, 4.0));
      }

      // Preset state machine
      if (settings.preset === 1) {
        state.gravityTarget = 0.0; state.morphDir = -1.0;
        state.gravity += (0.0 - state.gravity) * expAlpha(dt, 0.65);
        if (state.gravity < 0.001) state.gravity = 0.0;
      } else if (settings.preset === 2) {
        state.gravityTarget = 1.0; state.morphDir = 1.0;
        state.gravity += (1.0 - state.gravity) * expAlpha(dt, 0.65);
        if (state.gravity > 0.999) state.gravity = 1.0;
      } else if (settings.preset === 0 || settings.preset === 3) {
        if (settings.preset === 3 && !isCaptureMode && !state.morphActive) {
          state.cycleTimer += dt;
          if (state.cycleTimer >= settings.cycleInterval) triggerMorph(undefined, false);
        }
        if (state.morphActive) {
          var step = dt * (state.morphRate || 0.28) * settings.morphSpeed;
          if (state.morphDir >= 0) {
            state.gravity = Math.min(state.gravityTarget, state.gravity + step);
            if (state.gravity >= state.gravityTarget - 0.001) { state.gravity = state.gravityTarget; state.morphActive = false; }
          } else {
            state.gravity = Math.max(state.gravityTarget, state.gravity - step);
            if (state.gravity <= state.gravityTarget + 0.001) { state.gravity = state.gravityTarget; state.morphActive = false; }
          }
        }
      }

      // Unified lighting & Zero-G float field curves (deeper dusk cooling matches eclipse window!)
      state.cooling = (settings.preset === 4) ? 0.0 : smoothstep(0.02, 0.42, state.gravity);
      state.earlyCrimson = (settings.preset === 4) ? 0.0 : (smoothstep(0.14, 0.62, state.gravity) * (0.30 + 0.70 * state.crossingGlow));
      state.zeroG = (settings.preset === 4) ? 0.0 : (smoothstep(0.20, 0.44, state.gravity) * (1.0 - smoothstep(0.56, 0.82, state.gravity)));

      // Slow monotonic phase integrator for handstraps (zero cross-form drift!)
      state.strapPhase += dt * mix(1.15, 0.58, state.gravity) * (1.0 - state.zeroG * 0.42);
      // A1 16:30 passing utility-pole light shadow (freezes smoothly as train halts in A2)
      var trainSpeed = mix(1.0, 0.0, smoothstep(0.18, 0.72, state.gravity));
      state.polePhase += dt * 0.46 * trainSpeed;
      state.poleAmt = (settings.preset === 4 ? 0.55 : (1.0 - smoothstep(0.08, 0.55, state.gravity))) * settings.lighting;
      // Periodic crossing-lamp crimson rim-sweep wave
      state.rimSweep = 0.04 + 0.58 * (0.5 + 0.5 * Math.sin(t * 0.55));

      // Lens tracking
      var lA = expAlpha(dt, isCaptureMode ? 0.08 : 0.16);
      state.lensCenterX = mix(state.lensCenterX, state.lensTargetX, lA);
      state.lensCenterY = mix(state.lensCenterY, state.lensTargetY, lA);

      // Autonomous idle micro-saccades (glance toward window/tickets/crossing lamp, then back to viewer)
      var idleAmt = 1.0 - smoothstep(0.06, 0.28, Math.hypot(mx, my));
      if (!isCaptureMode) {
        state.saccadeTimer -= dt;
        if (state.saccadeTimer <= 0) {
          var r = Math.random();
          if (r < 0.38) { state.saccadeTargetX = -2.2; state.saccadeTargetY = 0.7; }
          else if (r < 0.62) { state.saccadeTargetX = -1.6; state.saccadeTargetY = -0.6; }
          else { state.saccadeTargetX = 0.0; state.saccadeTargetY = 0.0; }
          state.saccadeTimer = 3.0 + Math.random() * 3.2;
        }
      }
      state.saccadeX = mix(state.saccadeX, state.saccadeTargetX, expAlpha(dt, 0.22));
      state.saccadeY = mix(state.saccadeY, state.saccadeTargetY, expAlpha(dt, 0.22));

      // Mouse smoothing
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
      var bAmp = mix(1.0, 0.78, state.gravity);
      state.breath = (Math.pow(0.5 + 0.5 * Math.sin(t * breathW), 1.35) - 0.35) * bAmp;
      state.breathLag = (Math.pow(0.5 + 0.5 * Math.sin(t * breathW - 0.55), 1.35) - 0.35) * bAmp;
      state.windGust = 0.5 + 0.28 * Math.sin(t * 0.40) + 0.22 * Math.cos(t * 0.84);

      var trainAmp = mix(1.0, 0.22, smoothstep(0.15, 0.85, state.gravity));
      state.railSwayX = (Math.sin(t * 1.12) * 1.4 + Math.sin(t * 2.42) * 0.42) * trainAmp;
      state.railSwayY = (Math.cos(t * 2.24) * 0.82 + Math.sin(t * 3.70) * 0.26) * trainAmp;

      var cyc = Math.sin(t * 2.65);
      state.crossingGlow = clamp(0.5 + 0.5 * Math.sign(cyc) * Math.pow(Math.abs(cyc), 0.55), 0.0, 1.0);
      state.crossingGlow = Math.max(state.crossingGlow, state.eclipsePulse);
      state.eclipsePulse = Math.max(0.0, state.eclipsePulse - dt * 0.85);

      var swayX = Math.sin(t * 0.44) * 4.0 * idleAmt;
      var swayY = Math.cos(t * 0.58) * 2.2 * idleAmt;

      state.camPxX = state.camMouseX * M.bgParallaxX * pAmt + swayX * 0.45;
      state.camPxY = state.camMouseY * M.bgParallaxY * pAmt + swayY * 0.45;
      state.torsoPxX = state.headMouseX * M.torsoParallaxX * pAmt + swayX * 0.55;
      state.torsoPxY = state.headMouseY * M.torsoParallaxY * pAmt + swayY * 0.40;
      state.headPxX = state.headMouseX * M.headParallaxX * pAmt + swayX * 0.72;
      state.headPxY = state.headMouseY * M.headParallaxY * pAmt - state.breathLag * 3.6 + state.blinkDip + swayY * 0.58;
      state.headRoll = clamp(state.headMouseX * M.headRollMaxRad * pAmt + Math.sin(t * 0.42) * 0.010 * idleAmt + state.petWarmth * 0.014, -0.052, 0.052);
      state.headTurnX = state.headMouseX * M.headTurnWarpX * pAmt + Math.sin(t * 0.50) * 1.6 * idleAmt;
      state.headTurnY = state.headMouseY * M.headTurnWarpY * pAmt + Math.cos(t * 0.64) * 0.9 * idleAmt;

      updateBlink(dt, opts);

      // Interactive decays
      state.earDroop = mix(state.earDroop, state.earDroopTarget, expAlpha(dt, 0.26));
      if (!isCaptureMode && state.mistTimer <= 0.6) state.earDroopTarget = Math.max(0.0, state.earDroopTarget - dt * 0.32);
      state.petWarmth = mix(state.petWarmth, state.petWarmthTarget, expAlpha(dt, 0.24));
      if (!isCaptureMode) state.petWarmthTarget = Math.max(0.0, state.petWarmthTarget - dt * 0.22);

      state.hairpinSparkle = Math.max(0.0, state.hairpinSparkle - dt * 1.45);
      state.umbDropPulse = Math.max(0.0, state.umbDropPulse - dt * 0.95);
      state.threadPulse = Math.max(0.0, state.threadPulse - dt * 0.62);
      state.mediaTimer = Math.max(0.0, state.mediaTimer - dt);

      if (state.mistTimer > 0) {
        state.mistTimer = Math.max(0.0, state.mistTimer - dt);
        state.mistReveal = Math.min(1.25, state.mistReveal + dt * 0.92);
      }
      if (state.storyTimer > 0) {
        state.storyTimer = Math.max(0.0, state.storyTimer - dt);
        if (state.storyTimer <= 0 && !isCaptureMode) state.vulnerableTarget = 0.0;
      }
      state.vulnerable = mix(state.vulnerable, state.vulnerableTarget, expAlpha(dt, 0.22));

      if (!isCaptureMode) {
        var hv = inBox(state.refPointerX, state.refPointerY, HOTSPOTS.ticket1) || inBox(state.refPointerX, state.refPointerY, HOTSPOTS.ticket2);
        var hoverTarget = Math.max(hv ? 1.0 : 0.0, state.ticketStage > 0 ? 0.78 : 0.0);
        state.ticketHover = mix(state.ticketHover, hoverTarget, expAlpha(dt, 0.16));
        if (state.hudHideTimer > 0) {
          state.hudHideTimer = Math.max(0.0, state.hudHideTimer - dt);
          if (state.hudHideTimer <= 0 && state.refPointerX < 1380) { state.hudHover = false; syncHudUi(); }
        }
      }

      // Slowly re-condense left-window frost over ~14 seconds
      frostFadeAcc += dt;
      if (frostFadeAcc >= 0.08) {
        frostCtx.fillStyle = "rgba(0, 0, 0, " + clamp(frostFadeAcc / 14.0, 0.004, 0.05).toFixed(4) + ")";
        frostCtx.fillRect(0, 0, FROST_SZ, FROST_SZ);
        frostFadeAcc = 0.0;
        frostDirty = true;
      }
      if (frostDirty) {
        gl.bindTexture(gl.TEXTURE_2D, frostTex);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, frostCanvas);
        frostDirty = false;
      }

      // Second-order springs (slightly softened during Zero-G mid-transition!)
      var stiff = mix(1.0, 0.58, state.zeroG);
      var gustForce = (Math.sin(t * 0.84) * 8.2 + Math.cos(t * 1.48) * 3.4) * wAmt * (0.62 + 0.50 * state.windGust);
      var inertiaX = -state.headMouseX * 10.5 * pAmt;
      var inertiaY = -state.headMouseY * 4.0 * pAmt;
      stepSpring(state.hairBackSpring,  inertiaX * 0.78 + gustForce * 0.75, inertiaY * 0.35, dt, stiff);
      stepSpring(state.hairLeftSpring,  inertiaX * 0.96 + gustForce * 0.68, inertiaY * 0.42, dt, stiff);
      stepSpring(state.hairRightSpring, inertiaX * 0.96 + gustForce * 0.68, inertiaY * 0.42, dt, stiff);
      stepSpring(state.bangsSpring,     inertiaX * 0.40 + gustForce * 0.20, inertiaY * 0.20, dt, stiff);
      stepSpring(state.hairpinSpring,   inertiaX * 1.25 + gustForce * 0.42, inertiaY * 0.18, dt, stiff);
      stepSpring(state.strapSpring,     -state.railSwayX * 2.2 - state.camMouseX * 4.2 * pAmt, 0, dt, stiff);
      stepSpring(state.tailSpring,      -state.camMouseX * 10.0 * pAmt + gustForce * 0.50, -state.camMouseY * 4.2 * pAmt, dt, stiff);
      stepSpring(state.earSpring,       inertiaX * 0.15, 0, dt, 1.0);
      stepSpring(state.ahogeSpring,     inertiaX * 0.32 + gustForce * 0.28, inertiaY * 0.18, dt, 1.0);
      stepSpring(state.lilySpring,      gustForce * 0.22, 0, dt, stiff);
      stepSpring(state.umbSpring,       0, 0, dt, 1.0);

      // Step particles (Zero-G slows & briefly buoys particles upward!)
      function stepPool(arr, maxX, maxY, isRise) {
        var speedMult = (0.55 + 0.45 * wAmt) * (1.0 - state.zeroG * 0.45 + audioPulse * 0.18);
        for (var i = 0; i < arr.length; i++) {
          var p = arr[i];
          var vyEff = p.vy - (state.zeroG * 22.0);
          p.x += (p.vx * speedMult + Math.sin(t * 0.72 + i) * 7.5 * wAmt) * dt;
          p.y += vyEff * (0.65 + 0.35 * wAmt) * dt;
          p.angle += p.vRot * dt;
          if (p.x > maxX + 60) p.x = -50;
          if (p.x < -60) p.x = maxX + 50;
          if (isRise) {
            if (p.y < -70) p.y = maxY + 60;
            if (p.y > maxY + 70) p.y = -60;
          } else {
            if (p.y > maxY + 65) p.y = -55;
            if (p.y < -65) p.y = maxY + 55;
          }
        }
      }
      stepPool(parts.extSnow, 620, 720, false);
      stepPool(parts.a1Mid, REF_W, REF_H, false);
      stepPool(parts.a1Bokeh, REF_W, REF_H, false);
      stepPool(parts.a1Dust, REF_W, REF_H, false);
      stepPool(parts.a2Mid, REF_W, REF_H, true);
      stepPool(parts.a2Bokeh, REF_W, REF_H, true);
      stepPool(parts.a2Dust, REF_W, REF_H, true);
      stepPool(parts.a2ThornDust, REF_W, REF_H, true);

      audio.update(dt, t, state.gravity, state.crossingGlow);
    }

    // -------------------------------------------------------------------------
    // Render Helpers
    // -------------------------------------------------------------------------
    function setFrameUniforms(prog, shift) {
      gl.uniform2f(gl.getUniformLocation(prog, "uRefSize"), REF_W, REF_H);
      gl.uniform2f(gl.getUniformLocation(prog, "uViewScale"), viewScaleX, viewScaleY);
      gl.uniform1f(gl.getUniformLocation(prog, "uViewOffsetY"), viewOffsetY);
      gl.uniform2f(gl.getUniformLocation(prog, "uFormShift"), shift[0], shift[1]);
    }
    function drawMesh(prog, mesh, tex, shift, extraFn) {
      gl.useProgram(prog);
      setFrameUniforms(prog, shift);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      var lt = gl.getUniformLocation(prog, "uTex");
      if (lt) gl.uniform1i(lt, 0);
      var la = gl.getUniformLocation(prog, "uAlpha");
      if (la) gl.uniform1f(la, 1.0);
      if (extraFn) extraFn(prog);
      gl.bindVertexArray(mesh.vao);
      gl.drawElements(gl.TRIANGLES, mesh.indexCount, gl.UNSIGNED_SHORT, 0);
    }
    function drawParticles(pool, isDust, atlasTex, dustRGB, shift, faceCenter, avoidRX, avoidRY, gain, extraAlpha) {
      var pAmt = settings.particles;
      if (pAmt <= 0.005) return;
      var count = Math.min(MAX_INST, pool.length), ptr = 0, t = state.time;
      var M = RIG.motion, pScale = settings.parallax;
      var alphaBoost = clamp(pAmt, 0.0, 1.5) * (extraAlpha || 1.0);
      for (var i = 0; i < count; i++) {
        var p = pool[i];
        var px = p.x + state.camMouseX * M.fgParticleParallaxX * p.parallax * pScale;
        var py = p.y + state.camMouseY * M.fgParticleParallaxY * p.parallax * pScale;
        var avoid = faceCenter ? faceAvoidAlpha(px, py, faceCenter, avoidRX, avoidRY) : 1.0;
        var tw = isDust ? (0.55 + 0.45 * Math.sin(t * 2.2 + p.twinklePhase)) : 1.0;
        instData[ptr++] = px; instData[ptr++] = py;
        instData[ptr++] = p.size; instData[ptr++] = p.size;
        instData[ptr++] = p.angle; instData[ptr++] = p.cell;
        instData[ptr++] = p.alpha * avoid * tw * alphaBoost; instData[ptr++] = 0;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, instData.subarray(0, count * 8));
      var prog = isDust ? progDust : progParticle;
      gl.useProgram(prog);
      setFrameUniforms(prog, shift);
      if (isDust) gl.uniform3f(gl.getUniformLocation(prog, "uColor"), dustRGB[0], dustRGB[1], dustRGB[2]);
      else {
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, atlasTex);
        gl.uniform1i(gl.getUniformLocation(prog, "uAtlas"), 0);
        gl.uniform1f(gl.getUniformLocation(prog, "uGain"), gain);
      }
      gl.bindVertexArray(partVAO);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    }

    function drawParticles2x2Add(pool, atlasTex, shift, faceCenter, avoidRX, avoidRY, gain, extraAlpha, ignoreParticleSetting) {
      var pAmt = ignoreParticleSetting ? 1.0 : settings.particles;
      if (pAmt <= 0.005 || !pool.length) return;
      var count = Math.min(MAX_INST, pool.length), ptr = 0, t = state.time;
      var M = RIG.motion, pScale = settings.parallax;
      var alphaBoost = clamp(pAmt, 0.0, 1.5) * (extraAlpha !== undefined ? extraAlpha : 1.0);
      for (var i = 0; i < count; i++) {
        var p = pool[i];
        var px = p.x + state.camMouseX * M.fgParticleParallaxX * p.parallax * pScale;
        var py = p.y + state.camMouseY * M.fgParticleParallaxY * p.parallax * pScale;
        var avoid = faceCenter ? faceAvoidAlpha(px, py, faceCenter, avoidRX, avoidRY) : 1.0;
        var tw = p.twinklePhase !== undefined ? (0.65 + 0.35 * Math.sin(t * 1.9 + p.twinklePhase)) : 1.0;
        instData[ptr++] = px; instData[ptr++] = py;
        instData[ptr++] = p.size; instData[ptr++] = p.size;
        instData[ptr++] = p.angle || 0; instData[ptr++] = p.cell || 0;
        instData[ptr++] = p.alpha * avoid * tw * alphaBoost; instData[ptr++] = 0;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, instData.subarray(0, count * 8));
      gl.useProgram(progParticle2x2Add);
      setFrameUniforms(progParticle2x2Add, shift);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, atlasTex);
      gl.uniform1i(gl.getUniformLocation(progParticle2x2Add, "uAtlas"), 0);
      gl.uniform1f(gl.getUniformLocation(progParticle2x2Add, "uGain"), gain);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ZERO, gl.ONE);
      gl.bindVertexArray(partVAO);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }

    function computeIdleGaze(eyeCfg) {
      var idleAmt = 1.0 - smoothstep(0.05, 0.25, Math.hypot(state.rawMouseX, state.rawMouseY));
      var t = state.time;
      var gx = state.gazeMouseX * eyeCfg.gazeMaxX * settings.parallax + (Math.sin(t * 0.39) * 0.95 + state.saccadeX) * idleAmt;
      var gy = state.gazeMouseY * eyeCfg.gazeMaxY * settings.parallax + (Math.cos(t * 0.51) * 0.45 + state.saccadeY) * idleAmt;
      return [clamp(gx, -eyeCfg.gazeMaxX, eyeCfg.gazeMaxX) / REF_W, clamp(gy, -eyeCfg.gazeMaxY, eyeCfg.gazeMaxY) / REF_H];
    }

    function renderTickets(shift, isNight) {
      var op = clamp(state.ticketHover * (isNight ? 0.92 : 0.84) + state.threadPulse * 0.25, 0.0, 1.0);
      if (op < 0.01) return;
      deformTicketQuad(meshTicket1, state); uploadMeshPositions(gl, meshTicket1);
      deformTicketQuad(meshTicket2, state); uploadMeshPositions(gl, meshTicket2);
      var fn = function (p) {
        gl.uniform1f(gl.getUniformLocation(p, "uOpacity"), op);
        gl.uniform1f(gl.getUniformLocation(p, "uIsNight"), isNight ? 1.0 : 0.0);
        gl.uniform1f(gl.getUniformLocation(p, "uThreadPulse"), state.threadPulse);
      };
      drawMesh(progTicketInk, meshTicket1, texShared.ticketsInk, shift, fn);
      drawMesh(progTicketInk, meshTicket2, texShared.ticketsInk, shift, fn);
    }

    function renderMistCalligraphy(shift, isNight) {
      if (state.mistTimer <= 0.01 || !settings.easterEggs) return;
      var mu = state.mistTimer / state.mistDuration;
      var mAlpha = smoothstep(0.0, 0.20, mu) * smoothstep(1.0, 0.84, mu) * (isNight ? 0.92 : 0.76);
      deformMistRect(meshMist, state, state.time); uploadMeshPositions(gl, meshMist);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      drawMesh(progMistCalli, meshMist, texShared.mistCalligraphy, shift, function (p) {
        gl.uniform1f(gl.getUniformLocation(p, "uOpacity"), mAlpha);
        gl.uniform1f(gl.getUniformLocation(p, "uReveal"), state.mistReveal);
        gl.uniform1f(gl.getUniformLocation(p, "uIsNight"), isNight ? 1.0 : 0.0);
      });
    }

    function renderFrostOverlay(shift) {
      var ambient = clamp(0.28 + state.cooling * 0.42, 0.0, 0.85);
      drawMesh(progFrostGlass, meshFrost, frostTex, shift, function (p) {
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, frostTex);
        gl.uniform1i(gl.getUniformLocation(p, "uFrostTex"), 0);
        gl.uniform2f(gl.getUniformLocation(p, "uTexel"), 1.0 / FROST_SZ, 1.0 / FROST_SZ);
        gl.uniform1f(gl.getUniformLocation(p, "uTime"), state.time);
        gl.uniform1f(gl.getUniformLocation(p, "uAmbientFrost"), ambient);
      });
    }

    function renderA1(shift, cooling, earlyCrimson, umbDissolve) {
      var t = state.time, piv = RIG.pivots.a1, eyeCfg = RIG.eyes.a1;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fboA1.fbo);
      gl.viewport(0, 0, viewW, viewH);
      gl.disable(gl.BLEND);

      // 1. Exterior Snow Country Sunset
      gl.useProgram(progBgA1);
      setFrameUniforms(progBgA1, shift);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texA1.bgOutside); gl.uniform1i(gl.getUniformLocation(progBgA1, "uBgTex"), 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texA1.bgDepth); gl.uniform1i(gl.getUniformLocation(progBgA1, "uDepthTex"), 1);
      gl.uniform2f(gl.getUniformLocation(progBgA1, "uCamOffsetUV"), state.camPxX / REF_W, state.camPxY / REF_H);
      gl.uniform2f(gl.getUniformLocation(progBgA1, "uDepthDispUV"), (state.camMouseX * RIG.motion.bgDepthDispX * settings.parallax) / REF_W, (state.camMouseY * RIG.motion.bgDepthDispY * settings.parallax) / REF_H);
      gl.uniform1f(gl.getUniformLocation(progBgA1, "uTime"), t);
      gl.uniform1f(gl.getUniformLocation(progBgA1, "uLightStrength"), settings.lighting);
      gl.uniform1f(gl.getUniformLocation(progBgA1, "uCooling"), cooling);
      gl.uniform1f(gl.getUniformLocation(progBgA1, "uEarlyCrimson"), earlyCrimson);
      gl.uniform1f(gl.getUniformLocation(progBgA1, "uAudioPulse"), state.audioPulse);
      gl.bindVertexArray(quadVAO);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      // 2. Exterior Falling Snow BEHIND cabin mullions
      drawParticles(parts.extSnow, false, texA1.fxAtlas, null, shift, null, 0, 0, 1.05, 0.90);

      // 3. Cold-window frost layer (inside glass before cabin frame)
      renderFrostOverlay(shift);

      // 4. True-Window Train Cabin (cools synchronously with exterior!)
      deformCabin(meshA1.cabin, state); uploadMeshPositions(gl, meshA1.cabin);
      drawMesh(progCabinA1, meshA1.cabin, texA1.cabin, shift, function (p) {
        gl.uniform1f(gl.getUniformLocation(p, "uCooling"), cooling);
        gl.uniform1f(gl.getUniformLocation(p, "uEarlyCrimson"), earlyCrimson);
        gl.uniform1f(gl.getUniformLocation(p, "uLightStrength"), settings.lighting);
        gl.uniform1f(gl.getUniformLocation(p, "uPolePhase"), state.polePhase);
        gl.uniform1f(gl.getUniformLocation(p, "uPoleAmt"), state.poleAmt);
      });

      // 4b. Orthographic perspective-locked Ticket Ink on left sill
      renderTickets(shift, false);

      // 4c. Mist Calligraphy on left window ("いかないで")
      renderMistCalligraphy(shift, false);

      // 5. Synchronized Commuter Handstraps
      var a1LayerUniforms = function (p) {
        gl.uniform1f(gl.getUniformLocation(p, "uCooling"), cooling);
        gl.uniform1f(gl.getUniformLocation(p, "uEarlyCrimson"), earlyCrimson);
        gl.uniform1f(gl.getUniformLocation(p, "uLightStrength"), settings.lighting);
      };
      deformHandstraps(meshA1.handstraps, state); uploadMeshPositions(gl, meshA1.handstraps);
      drawMesh(progLayerA1, meshA1.handstraps, texA1.handstraps, shift, a1LayerUniforms);

      // 6. Disjoint Sill Spider Lily & Clear Vinyl Umbrella
      deformSillLily(meshA1.sillLily, state, piv, t); uploadMeshPositions(gl, meshA1.sillLily);
      drawMesh(progDissolve, meshA1.sillLily, texA1.sillLilyUmb, shift, function (p) {
        gl.uniform1f(gl.getUniformLocation(p, "uDissolve"), 0.0);
        gl.uniform1f(gl.getUniformLocation(p, "uTime"), t);
        gl.uniform1f(gl.getUniformLocation(p, "uTopDown"), 0.0);
        gl.uniform1f(gl.getUniformLocation(p, "uScale"), 10.0);
        gl.uniform1f(gl.getUniformLocation(p, "uGlowBoost"), state.threadPulse * 0.35);
        gl.uniform1f(gl.getUniformLocation(p, "uCooling"), cooling);
      });

      deformUmbrella(meshA1.umbrella, state, piv, t); uploadMeshPositions(gl, meshA1.umbrella);
      drawMesh(progUmbrella, meshA1.umbrella, texA1.sillLilyUmb, shift, function (p) {
        gl.uniform1f(gl.getUniformLocation(p, "uTime"), t);
        gl.uniform1f(gl.getUniformLocation(p, "uDissolve"), umbDissolve);
        gl.uniform1f(gl.getUniformLocation(p, "uCooling"), cooling);
        gl.uniform1f(gl.getUniformLocation(p, "uDropPulse"), state.umbDropPulse);
        gl.uniform1f(gl.getUniformLocation(p, "uLightStrength"), settings.lighting);
      });

      // 7. Low Fluffy Tail (uncovers clear umbrella!)
      deformTail(meshA1.tailBack, state, piv, t); uploadMeshPositions(gl, meshA1.tailBack);
      drawMesh(progLayerA1, meshA1.tailBack, texA1.tailBack, shift, a1LayerUniforms);

      // 8. Back Hair
      deformBackHair(meshA1.hairBack, state, piv, t); uploadMeshPositions(gl, meshA1.hairBack);
      drawMesh(progHairA1, meshA1.hairBack, texA1.hairBack, shift, function (p) {
        gl.uniform1f(gl.getUniformLocation(p, "uTime"), t);
        gl.uniform1f(gl.getUniformLocation(p, "uLightStrength"), settings.lighting);
        gl.uniform1f(gl.getUniformLocation(p, "uRimBias"), 0.90);
        gl.uniform1f(gl.getUniformLocation(p, "uCooling"), cooling);
        gl.uniform1f(gl.getUniformLocation(p, "uEarlyCrimson"), earlyCrimson);
        gl.uniform1f(gl.getUniformLocation(p, "uPolePhase"), state.polePhase);
        gl.uniform1f(gl.getUniformLocation(p, "uPoleAmt"), state.poleAmt);
      });

      // 9. Torso
      deformTorso(meshA1.torso, state, piv, t, false); uploadMeshPositions(gl, meshA1.torso);
      drawMesh(progTorso, meshA1.torso, texA1.torso, shift, function (p) {
        gl.uniform2f(gl.getUniformLocation(p, "uChinBaseUV"), piv.headNeck[0] / REF_W, piv.chinY / REF_H);
        gl.uniform2f(gl.getUniformLocation(p, "uChinDeltaUV"), (state.headPxX - state.torsoPxX) / REF_W, (state.headPxY - state.torsoPxY) / REF_H);
        gl.uniform3f(gl.getUniformLocation(p, "uShadowTint"), 0.88, 0.76, 0.78);
        gl.uniform1f(gl.getUniformLocation(p, "uRedBounce"), earlyCrimson * 0.16);
        gl.uniform1f(gl.getUniformLocation(p, "uCooling"), cooling);
        gl.uniform1f(gl.getUniformLocation(p, "uLightStrength"), settings.lighting);
        gl.uniform1f(gl.getUniformLocation(p, "uPolePhase"), state.polePhase);
        gl.uniform1f(gl.getUniformLocation(p, "uPoleAmt"), state.poleAmt);
      });

      // 10. Cat Ears & Ahoge
      deformCatEarsAhoge(meshA1.catEars, state, piv, t); uploadMeshPositions(gl, meshA1.catEars);
      drawMesh(progLayerA1, meshA1.catEars, texA1.catEars, shift, a1LayerUniforms);

      // 11. Tilted-Axis Head + 5-Layer Optical-Flow Blink + Gentle Petting Smile
      deformHead(meshA1.head, state, piv); uploadMeshPositions(gl, meshA1.head);
      var gaze1 = computeIdleGaze(eyeCfg);
      gl.useProgram(progHeadA1);
      setFrameUniforms(progHeadA1, shift);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texA1.headOpen); gl.uniform1i(gl.getUniformLocation(progHeadA1, "uHeadOpen"), 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texA1.headSclera); gl.uniform1i(gl.getUniformLocation(progHeadA1, "uHeadSclera"), 1);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, texA1.eyesIris); gl.uniform1i(gl.getUniformLocation(progHeadA1, "uEyesIris"), 2);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, texA1.headBlinkHalf); gl.uniform1i(gl.getUniformLocation(progHeadA1, "uBlinkHalf"), 3);
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, texA1.headBlinkClosed); gl.uniform1i(gl.getUniformLocation(progHeadA1, "uBlinkClosed"), 4);
      gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, texA1.eyeMask); gl.uniform1i(gl.getUniformLocation(progHeadA1, "uEyeMask"), 5);
      gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, texA1.headGentleSmile); gl.uniform1i(gl.getUniformLocation(progHeadA1, "uHeadGentleSmile"), 6);
      gl.uniform1f(gl.getUniformLocation(progHeadA1, "uGentleSmile"), state.petWarmth);
      gl.uniform1f(gl.getUniformLocation(progHeadA1, "uCooling"), cooling);
      gl.uniform1f(gl.getUniformLocation(progHeadA1, "uEarlyCrimson"), earlyCrimson);
      gl.uniform2f(gl.getUniformLocation(progHeadA1, "uEyeMidUV"), eyeCfg.eyeMid[0] / REF_W, eyeCfg.eyeMid[1] / REF_H);
      gl.uniform2f(gl.getUniformLocation(progHeadA1, "uEyeTangent"), eyeCfg.eyeTangent[0], eyeCfg.eyeTangent[1]);
      gl.uniform2f(gl.getUniformLocation(progHeadA1, "uEyeNormal"), eyeCfg.eyeNormal[0], eyeCfg.eyeNormal[1]);
      gl.uniform2f(gl.getUniformLocation(progHeadA1, "uGazeUV"), gaze1[0], gaze1[1]);
      gl.uniform1f(gl.getUniformLocation(progHeadA1, "uBlink"), state.blink);
      gl.uniform1f(gl.getUniformLocation(progHeadA1, "uTime"), t);
      gl.uniform1f(gl.getUniformLocation(progHeadA1, "uLightStrength"), settings.lighting);
      gl.uniform1f(gl.getUniformLocation(progHeadA1, "uCrossingGlow"), 0.0);
      gl.bindVertexArray(meshA1.head.vao);
      gl.drawElements(gl.TRIANGLES, meshA1.head.indexCount, gl.UNSIGNED_SHORT, 0);

      // 12. Subtle Hair-on-Face Cast Shadow
      gl.useProgram(progHeadShadow);
      setFrameUniforms(progHeadShadow, shift);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texA1.headOpen); gl.uniform1i(gl.getUniformLocation(progHeadShadow, "uHeadOpen"), 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texA1.hairBangs); gl.uniform1i(gl.getUniformLocation(progHeadShadow, "uHairBangs"), 1);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, texA1.hairSideLeft); gl.uniform1i(gl.getUniformLocation(progHeadShadow, "uHairLeft"), 2);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, texA1.hairSideRight); gl.uniform1i(gl.getUniformLocation(progHeadShadow, "uHairRight"), 3);
      gl.uniform2f(gl.getUniformLocation(progHeadShadow, "uBangsOffUV"), state.bangsSpring.x / REF_W, state.bangsSpring.y / REF_H);
      gl.uniform2f(gl.getUniformLocation(progHeadShadow, "uLeftOffUV"), state.hairLeftSpring.x / REF_W, state.hairLeftSpring.y / REF_H);
      gl.uniform2f(gl.getUniformLocation(progHeadShadow, "uRightOffUV"), state.hairRightSpring.x / REF_W, state.hairRightSpring.y / REF_H);
      gl.uniform3f(gl.getUniformLocation(progHeadShadow, "uTint"), 0.56, 0.42, 0.62);
      gl.bindVertexArray(meshA1.head.vao);
      gl.drawElements(gl.TRIANGLES, meshA1.head.indexCount, gl.UNSIGNED_SHORT, 0);

      // 13. 2-Pivot Elbow-to-Chin Resting Right Arm
      deformArmHandChin(meshA1.armHand, state, piv, t); uploadMeshPositions(gl, meshA1.armHand);
      drawMesh(progLayerA1, meshA1.armHand, texA1.armHand, shift, a1LayerUniforms);

      // 14. Trimmed Slender Front Hair (unified wave phase!)
      var hairU = function (bias) {
        return function (p) {
          gl.uniform1f(gl.getUniformLocation(p, "uTime"), t);
          gl.uniform1f(gl.getUniformLocation(p, "uLightStrength"), settings.lighting);
          gl.uniform1f(gl.getUniformLocation(p, "uRimBias"), bias);
          gl.uniform1f(gl.getUniformLocation(p, "uCooling"), cooling);
          gl.uniform1f(gl.getUniformLocation(p, "uEarlyCrimson"), earlyCrimson);
          gl.uniform1f(gl.getUniformLocation(p, "uPolePhase"), state.polePhase);
          gl.uniform1f(gl.getUniformLocation(p, "uPoleAmt"), state.poleAmt);
        };
      };
      deformSideHair(meshA1.hairSideLeft, state, piv, piv.hairLeftRoot, state.hairLeftSpring, 5.2, t, 0.25);
      uploadMeshPositions(gl, meshA1.hairSideLeft);
      drawMesh(progHairA1, meshA1.hairSideLeft, texA1.hairSideLeft, shift, hairU(1.0));

      deformSideHair(meshA1.hairSideRight, state, piv, piv.hairRightRoot, state.hairRightSpring, 5.4, t, 1.35);
      uploadMeshPositions(gl, meshA1.hairSideRight);
      drawMesh(progHairA1, meshA1.hairSideRight, texA1.hairSideRight, shift, hairU(0.78));

      deformBangs(meshA1.hairBangs, state, piv, t); uploadMeshPositions(gl, meshA1.hairBangs);
      drawMesh(progHairA1, meshA1.hairBangs, texA1.hairBangs, shift, hairU(0.75));

      // 15. Prismatic 4-Point Star Hairpin + Chain
      deformHairpinStar(meshA1.hairpinStar, state, piv, t); uploadMeshPositions(gl, meshA1.hairpinStar);
      drawMesh(progHairpin, meshA1.hairpinStar, texA1.hairpinStar, shift, function (p) {
        gl.uniform1f(gl.getUniformLocation(p, "uTime"), t);
        gl.uniform1f(gl.getUniformLocation(p, "uLightStrength"), settings.lighting);
        gl.uniform1f(gl.getUniformLocation(p, "uSparkleBurst"), state.hairpinSparkle + state.audioPulse * 0.25);
        gl.uniform1f(gl.getUniformLocation(p, "uCooling"), cooling);
        gl.uniform3f(gl.getUniformLocation(p, "uTint"), 1.0, 0.94, 0.84);
      });

      // 16. Interior Dust, Petals & Soft Warm Bokeh
      drawParticles(parts.a1Dust, true, null, [1.0, 0.88, 0.66], shift, piv.faceCenter, 195, 175, 1.0);
      drawParticles(parts.a1Mid, false, texA1.fxAtlas, null, shift, piv.faceCenter, 210, 185, 1.02);
      drawParticles(parts.a1Bokeh, false, texA1.fxBokehAtlas, null, shift, piv.faceCenter, 260, 225, 1.0, 1.0 + state.audioPulse * 0.22);
    }

    function renderA2(shift, lilyDissolve, haloDissolve) {
      var t = state.time, piv = RIG.pivots.a2, eyeCfg = RIG.eyes.a2;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fboA2.fbo);
      gl.viewport(0, 0, viewW, viewH);
      gl.disable(gl.BLEND);

      // 1. Exterior Total Eclipse, Mirror Shallow Sea & Fumikiri Crossing Signal
      gl.useProgram(progBgA2);
      setFrameUniforms(progBgA2, shift);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texA2.bgOutside); gl.uniform1i(gl.getUniformLocation(progBgA2, "uBgTex"), 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texA2.bgDepth); gl.uniform1i(gl.getUniformLocation(progBgA2, "uDepthTex"), 1);
      gl.uniform2f(gl.getUniformLocation(progBgA2, "uCamOffsetUV"), state.camPxX / REF_W, state.camPxY / REF_H);
      gl.uniform2f(gl.getUniformLocation(progBgA2, "uDepthDispUV"), (state.camMouseX * RIG.motion.bgDepthDispX * settings.parallax) / REF_W, (state.camMouseY * RIG.motion.bgDepthDispY * settings.parallax) / REF_H);
      gl.uniform1f(gl.getUniformLocation(progBgA2, "uTime"), t);
      gl.uniform1f(gl.getUniformLocation(progBgA2, "uLightStrength"), settings.lighting);
      gl.uniform1f(gl.getUniformLocation(progBgA2, "uCrossingGlow"), state.crossingGlow);
      gl.uniform1f(gl.getUniformLocation(progBgA2, "uEclipsePulse"), state.eclipsePulse);
      gl.uniform1f(gl.getUniformLocation(progBgA2, "uAudioPulse"), state.audioPulse);
      gl.bindVertexArray(quadVAO);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      // 1b. Eclipse Baily's beads crescent breathing behind cabin mullions & inverted lilies
      var bailyAlpha = (0.18 + 0.26 * (0.5 + 0.5 * Math.sin(t * 0.58 - 0.6)) + state.eclipsePulse * 0.42 + state.audioPulse * 0.18) * settings.lighting;
      if (bailyAlpha > 0.005) {
        drawParticles2x2Add([{
          x: ANCHORS.a2EclipseUV[0] * REF_W - state.camPxX,
          y: ANCHORS.a2EclipseUV[1] * REF_H - state.camPxY,
          size: 144,
          angle: Math.sin(t * 0.22) * 0.24 - 0.12,
          cell: 1,
          alpha: clamp(bailyAlpha, 0.0, 0.92),
          parallax: 0.0
        }], texA2.fxThornDustAtlas, shift, null, 0, 0, 1.05, 1.0, true);
      }

      // 2. Wet Darkened Cabin with synchronized crimson crossing sweep
      deformCabin(meshA2.cabin, state); uploadMeshPositions(gl, meshA2.cabin);
      drawMesh(progCabinA2, meshA2.cabin, texA2.cabin, shift, function (p) {
        gl.uniform1f(gl.getUniformLocation(p, "uCrossingGlow"), state.crossingGlow);
        gl.uniform1f(gl.getUniformLocation(p, "uRimSweep"), state.rimSweep);
        gl.uniform1f(gl.getUniformLocation(p, "uLightStrength"), settings.lighting);
      });

      renderTickets(shift, true);
      renderMistCalligraphy(shift, true);

      // 3. Inverted & Foreground Bare-Stem Red Spider Lilies
      deformLycorisCanopy(meshA2.lycorisCanopy, state, t); uploadMeshPositions(gl, meshA2.lycorisCanopy);
      drawMesh(progDissolve, meshA2.lycorisCanopy, texA2.lycorisCanopy, shift, function (p) {
        gl.uniform1f(gl.getUniformLocation(p, "uDissolve"), lilyDissolve);
        gl.uniform1f(gl.getUniformLocation(p, "uTime"), t);
        gl.uniform1f(gl.getUniformLocation(p, "uTopDown"), 1.0);
        gl.uniform1f(gl.getUniformLocation(p, "uScale"), 8.2);
        gl.uniform1f(gl.getUniformLocation(p, "uGlowBoost"), state.threadPulse * 0.28);
        gl.uniform1f(gl.getUniformLocation(p, "uCooling"), 0.0);
      });

      // 4. Silver Handstraps (same monotonic phase as A1!)
      deformHandstraps(meshA2.handstraps, state); uploadMeshPositions(gl, meshA2.handstraps);
      drawMesh(progLayer, meshA2.handstraps, texA2.handstraps, shift);

      // 5. Night-Lit Fluffy Tail
      deformTail(meshA2.tailBack, state, piv, t); uploadMeshPositions(gl, meshA2.tailBack);
      drawMesh(progLayer, meshA2.tailBack, texA2.tailBack, shift);

      // 6. Floating Crimson Thorny Halo (dark ink-indigo contrast backing + luminous core + Additive eclipse-synced bloom)
      deformHaloCrimson(meshA2.haloCrimson, state, piv, t); uploadMeshPositions(gl, meshA2.haloCrimson);
      var haloPulse = 0.5 + 0.5 * Math.sin(t * 1.25);
      var haloBackShift = [shift[0], shift[1] + 3.0];
      drawMesh(progDissolve, meshA2.haloCrimson, texA2.haloCrimson, haloBackShift, function (p) {
        gl.uniform1f(gl.getUniformLocation(p, "uDissolve"), haloDissolve);
        gl.uniform1f(gl.getUniformLocation(p, "uTime"), t);
        gl.uniform1f(gl.getUniformLocation(p, "uTopDown"), 0.0);
        gl.uniform1f(gl.getUniformLocation(p, "uScale"), 12.0);
        gl.uniform1f(gl.getUniformLocation(p, "uGlowBoost"), -0.72);
        gl.uniform1f(gl.getUniformLocation(p, "uCooling"), 0.0);
      });
      drawMesh(progDissolve, meshA2.haloCrimson, texA2.haloCrimson, shift, function (p) {
        gl.uniform1f(gl.getUniformLocation(p, "uDissolve"), haloDissolve);
        gl.uniform1f(gl.getUniformLocation(p, "uTime"), t);
        gl.uniform1f(gl.getUniformLocation(p, "uTopDown"), 0.0);
        gl.uniform1f(gl.getUniformLocation(p, "uScale"), 12.0);
        gl.uniform1f(gl.getUniformLocation(p, "uGlowBoost"), 0.42 + 0.28 * haloPulse + state.crossingGlow * 0.22 + state.audioPulse * 0.24);
        gl.uniform1f(gl.getUniformLocation(p, "uCooling"), 0.0);
      });
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      drawMesh(progDissolve, meshA2.haloCrimson, texA2.haloCrimson, [shift[0], shift[1] - 1.2], function (p) {
        gl.uniform1f(gl.getUniformLocation(p, "uDissolve"), haloDissolve);
        gl.uniform1f(gl.getUniformLocation(p, "uTime"), t);
        gl.uniform1f(gl.getUniformLocation(p, "uTopDown"), 0.0);
        gl.uniform1f(gl.getUniformLocation(p, "uScale"), 12.0);
        gl.uniform1f(gl.getUniformLocation(p, "uGlowBoost"), (0.38 + 0.24 * haloPulse + state.audioPulse * 0.24) * settings.lighting);
        gl.uniform1f(gl.getUniformLocation(p, "uCooling"), 0.0);
      });
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      // 7. Back Hair (unified wave phase!)
      var hairU2 = function (bias) {
        return function (p) {
          gl.uniform1f(gl.getUniformLocation(p, "uTime"), t);
          gl.uniform1f(gl.getUniformLocation(p, "uLightStrength"), settings.lighting);
          gl.uniform1f(gl.getUniformLocation(p, "uCrossingGlow"), state.crossingGlow);
          gl.uniform1f(gl.getUniformLocation(p, "uRimSweep"), state.rimSweep);
          gl.uniform1f(gl.getUniformLocation(p, "uRimBias"), bias);
        };
      };
      deformBackHair(meshA2.hairBack, state, piv, t); uploadMeshPositions(gl, meshA2.hairBack);
      drawMesh(progHairA2, meshA2.hairBack, texA2.hairBack, shift, hairU2(0.85));

      // 8. Black-Crimson Wafuku Torso
      deformTorso(meshA2.torso, state, piv, t, true); uploadMeshPositions(gl, meshA2.torso);
      drawMesh(progTorso, meshA2.torso, texA2.torso, shift, function (p) {
        gl.uniform2f(gl.getUniformLocation(p, "uChinBaseUV"), piv.headNeck[0] / REF_W, piv.chinY / REF_H);
        gl.uniform2f(gl.getUniformLocation(p, "uChinDeltaUV"), (state.headPxX - state.torsoPxX) / REF_W, (state.headPxY - state.torsoPxY) / REF_H);
        gl.uniform3f(gl.getUniformLocation(p, "uShadowTint"), 0.68, 0.56, 0.72);
        gl.uniform1f(gl.getUniformLocation(p, "uRedBounce"), 0.035 + 0.08 * state.crossingGlow);
        gl.uniform1f(gl.getUniformLocation(p, "uCooling"), 0.0);
        gl.uniform1f(gl.getUniformLocation(p, "uLightStrength"), settings.lighting);
        gl.uniform1f(gl.getUniformLocation(p, "uPolePhase"), 0.0);
        gl.uniform1f(gl.getUniformLocation(p, "uPoleAmt"), 0.0);
      });

      // 9. Cat Ears & Ahoge
      deformCatEarsAhoge(meshA2.catEars, state, piv, t); uploadMeshPositions(gl, meshA2.catEars);
      drawMesh(progLayer, meshA2.catEars, texA2.catEars, shift);

      // 10. Tilted-Axis Head + 5-Layer Blink + Vulnerable Tear Micro-Expression
      deformHead(meshA2.head, state, piv); uploadMeshPositions(gl, meshA2.head);
      var gaze2 = computeIdleGaze(eyeCfg);
      gl.useProgram(progHeadA2);
      setFrameUniforms(progHeadA2, shift);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texA2.headOpen); gl.uniform1i(gl.getUniformLocation(progHeadA2, "uHeadOpen"), 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texA2.headSclera); gl.uniform1i(gl.getUniformLocation(progHeadA2, "uHeadSclera"), 1);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, texA2.eyesIris); gl.uniform1i(gl.getUniformLocation(progHeadA2, "uEyesIris"), 2);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, texA2.headBlinkHalf); gl.uniform1i(gl.getUniformLocation(progHeadA2, "uBlinkHalf"), 3);
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, texA2.headBlinkClosed); gl.uniform1i(gl.getUniformLocation(progHeadA2, "uBlinkClosed"), 4);
      gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, texA2.eyeMask); gl.uniform1i(gl.getUniformLocation(progHeadA2, "uEyeMask"), 5);
      gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, texA2.headVulnerable); gl.uniform1i(gl.getUniformLocation(progHeadA2, "uHeadVulnerable"), 6);
      gl.uniform1f(gl.getUniformLocation(progHeadA2, "uVulnerable"), state.vulnerable);
      gl.uniform2f(gl.getUniformLocation(progHeadA2, "uEyeMidUV"), eyeCfg.eyeMid[0] / REF_W, eyeCfg.eyeMid[1] / REF_H);
      gl.uniform2f(gl.getUniformLocation(progHeadA2, "uEyeTangent"), eyeCfg.eyeTangent[0], eyeCfg.eyeTangent[1]);
      gl.uniform2f(gl.getUniformLocation(progHeadA2, "uEyeNormal"), eyeCfg.eyeNormal[0], eyeCfg.eyeNormal[1]);
      gl.uniform2f(gl.getUniformLocation(progHeadA2, "uGazeUV"), gaze2[0], gaze2[1]);
      gl.uniform1f(gl.getUniformLocation(progHeadA2, "uBlink"), state.blink);
      gl.uniform1f(gl.getUniformLocation(progHeadA2, "uTime"), t);
      gl.uniform1f(gl.getUniformLocation(progHeadA2, "uLightStrength"), settings.lighting);
      gl.uniform1f(gl.getUniformLocation(progHeadA2, "uCrossingGlow"), state.crossingGlow);
      gl.bindVertexArray(meshA2.head.vao);
      gl.drawElements(gl.TRIANGLES, meshA2.head.indexCount, gl.UNSIGNED_SHORT, 0);

      // 11. Subtle Hair-on-Face Cast Shadow
      gl.useProgram(progHeadShadow);
      setFrameUniforms(progHeadShadow, shift);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texA2.headOpen); gl.uniform1i(gl.getUniformLocation(progHeadShadow, "uHeadOpen"), 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texA2.hairBangs); gl.uniform1i(gl.getUniformLocation(progHeadShadow, "uHairBangs"), 1);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, texA2.hairSideLeft); gl.uniform1i(gl.getUniformLocation(progHeadShadow, "uHairLeft"), 2);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, texA2.hairSideRight); gl.uniform1i(gl.getUniformLocation(progHeadShadow, "uHairRight"), 3);
      gl.uniform2f(gl.getUniformLocation(progHeadShadow, "uBangsOffUV"), state.bangsSpring.x / REF_W, state.bangsSpring.y / REF_H);
      gl.uniform2f(gl.getUniformLocation(progHeadShadow, "uLeftOffUV"), state.hairLeftSpring.x / REF_W, state.hairLeftSpring.y / REF_H);
      gl.uniform2f(gl.getUniformLocation(progHeadShadow, "uRightOffUV"), state.hairRightSpring.x / REF_W, state.hairRightSpring.y / REF_H);
      gl.uniform3f(gl.getUniformLocation(progHeadShadow, "uTint"), 0.24, 0.14, 0.28);
      gl.bindVertexArray(meshA2.head.vao);
      gl.drawElements(gl.TRIANGLES, meshA2.head.indexCount, gl.UNSIGNED_SHORT, 0);

      // 12. 2-Pivot Bandaged & Red-Thread Resting Right Arm
      deformArmHandChin(meshA2.armHand, state, piv, t); uploadMeshPositions(gl, meshA2.armHand);
      drawMesh(progLayer, meshA2.armHand, texA2.armHand, shift);

      // 13. Front Hair (unified wave phase!)
      deformSideHair(meshA2.hairSideLeft, state, piv, piv.hairLeftRoot, state.hairLeftSpring, 5.2, t, 0.25);
      uploadMeshPositions(gl, meshA2.hairSideLeft);
      drawMesh(progHairA2, meshA2.hairSideLeft, texA2.hairSideLeft, shift, hairU2(1.0));

      deformSideHair(meshA2.hairSideRight, state, piv, piv.hairRightRoot, state.hairRightSpring, 5.4, t, 1.35);
      uploadMeshPositions(gl, meshA2.hairSideRight);
      drawMesh(progHairA2, meshA2.hairSideRight, texA2.hairSideRight, shift, hairU2(0.80));

      deformBangs(meshA2.hairBangs, state, piv, t); uploadMeshPositions(gl, meshA2.hairBangs);
      drawMesh(progHairA2, meshA2.hairBangs, texA2.hairBangs, shift, hairU2(0.82));

      // 14. Blood-Crimson 4-Point Star Hairpin
      deformHairpinStar(meshA2.hairpinStar, state, piv, t); uploadMeshPositions(gl, meshA2.hairpinStar);
      drawMesh(progHairpin, meshA2.hairpinStar, texA2.hairpinStar, shift, function (p) {
        gl.uniform1f(gl.getUniformLocation(p, "uTime"), t);
        gl.uniform1f(gl.getUniformLocation(p, "uLightStrength"), settings.lighting);
        gl.uniform1f(gl.getUniformLocation(p, "uSparkleBurst"), state.hairpinSparkle + state.audioPulse * 0.28);
        gl.uniform1f(gl.getUniformLocation(p, "uCooling"), 0.0);
        gl.uniform3f(gl.getUniformLocation(p, "uTint"), 1.0, 0.36, 0.48);
      });

      // 15. Crimson Spores, Inverse-Gravity Petals, V2.2 Thorn/Ember Dust & Deep-Sea Bokeh
      drawParticles(parts.a2Dust, true, null, [1.0, 0.36, 0.48], shift, piv.faceCenter, 195, 175, 1.0);
      drawParticles(parts.a2Mid, false, texA2.fxAtlas, null, shift, piv.faceCenter, 210, 185, 1.06);
      drawParticles2x2Add(
        parts.a2ThornDust, texA2.fxThornDustAtlas, shift, piv.faceCenter, 240, 215,
        0.88 + state.eclipsePulse * 0.25 + state.threadPulse * 0.32 + state.audioPulse * 0.16,
        1.0, false
      );
      drawParticles(parts.a2Bokeh, false, texA2.fxBokehAtlas, null, shift, piv.faceCenter, 260, 225, 1.02, 1.0 + state.audioPulse * 0.25);
    }

    // -------------------------------------------------------------------------
    // High-Legibility Diegetic Story Whisper & Optional Media Whisper (No Ticket/Mist 2D text!)
    // -------------------------------------------------------------------------
    function renderOverlay() {
      var hasStory = state.storyTimer > 0.01 && settings.easterEggs;
      var hasMedia = settings.mediaWhisper && state.mediaTimer > 0.01 && state.mediaTitle;
      if (!hasStory && !hasMedia) {
        if (overlayHasContent) {
          uiCtx.clearRect(0, 0, viewW, viewH);
          overlayHasContent = false;
        }
        return;
      }
      overlayHasContent = true;
      uiCtx.clearRect(0, 0, viewW, viewH);
      var scaleU = viewW / REF_W;

      if (hasStory) {
        var su = clamp(state.storyTimer / 4.6, 0.0, 1.0);
        var sAlpha = smoothstep(0.0, 0.24, su) * smoothstep(1.0, 0.80, su) * 0.90;
        // Anchored cleanly in left dark-indigo window corner well clear of pink lamp reflection (x~380)
        var sp = refPxToCanvas(192, 578);
        var line = STORY_FRAGMENTS[state.storyIdx % STORY_FRAGMENTS.length];
        var isEn = line.charCodeAt(0) < 128;

        uiCtx.save();
        uiCtx.translate(sp[0], sp[1]);
        var scG = uiCtx.createRadialGradient(0, 0, 14 * scaleU, 0, 0, 210 * scaleU);
        scG.addColorStop(0.0, "rgba(8, 6, 18, " + (sAlpha * 0.74).toFixed(3) + ")");
        scG.addColorStop(0.55, "rgba(10, 7, 22, " + (sAlpha * 0.46).toFixed(3) + ")");
        scG.addColorStop(1.0, "rgba(10, 7, 22, 0.0)");
        uiCtx.fillStyle = scG;
        uiCtx.beginPath();
        uiCtx.ellipse(0, 0, 212 * scaleU, 44 * scaleU, 0, 0, Math.PI * 2);
        uiCtx.fill();

        uiCtx.textAlign = "center";
        uiCtx.textBaseline = "middle";
        uiCtx.shadowColor = "rgba(8, 4, 16, " + (sAlpha * 0.94).toFixed(3) + ")";
        uiCtx.shadowBlur = 10 * scaleU;
        uiCtx.fillStyle = "rgba(252, 240, 236, " + sAlpha.toFixed(3) + ")";
        uiCtx.font = isEn
          ? "italic 400 " + (16.0 * scaleU).toFixed(1) + "px 'Yu Mincho', Georgia, serif"
          : "400 " + (18.5 * scaleU).toFixed(1) + "px 'Yu Mincho', 'Hiragino Mincho ProN', 'Noto Serif JP', 'Songti SC', serif";
        if (line.length > 36) {
          uiCtx.fillText("I am a disgrace to all possible", 0, -12 * scaleU);
          uiCtx.fillText("and impossible universes.", 0, 12 * scaleU);
        } else {
          uiCtx.fillText(line, 0, 0);
        }
        uiCtx.restore();
      }

      if (hasMedia) {
        var mu = clamp(state.mediaTimer / 5.0, 0.0, 1.0);
        var mA = smoothstep(0.0, 0.2, mu) * smoothstep(1.0, 0.8, mu) * 0.42;
        var mp = refPxToCanvas(1620, 888);
        uiCtx.save();
        uiCtx.textAlign = "right";
        uiCtx.textBaseline = "middle";
        uiCtx.font = "300 " + (12 * scaleU).toFixed(1) + "px 'Yu Mincho', Georgia, serif";
        uiCtx.fillStyle = "rgba(244, 234, 232, " + mA.toFixed(3) + ")";
        uiCtx.fillText("♪ " + state.mediaTitle, mp[0], mp[1]);
        uiCtx.restore();
      }
    }

    function renderFrame() {
      var isLens = settings.preset === 4;
      var dolly = isLens ? 0.5 : smoothstep(0.0, 1.0, state.gravity);
      var shiftA1 = [ALIGN.dxA1ToA2 * dolly, ALIGN.dyA1ToA2 * dolly];
      var shiftA2 = [-ALIGN.dxA1ToA2 * (1.0 - dolly), -ALIGN.dyA1ToA2 * (1.0 - dolly)];

      var umbDissolve = isLens ? 0.0 : smoothstep(0.18, 0.62, state.gravity);
      var lilyDissolve = isLens ? 0.0 : (1.0 - smoothstep(0.28, 0.70, state.gravity));
      var haloDissolve = isLens ? 0.0 : (1.0 - smoothstep(0.58, 0.92, state.gravity));

      if (isLens || state.gravity < 0.999) {
        renderA1(shiftA1, state.cooling, state.earlyCrimson, umbDissolve);
      }
      if (isLens || state.gravity > 0.001) {
        renderA2(shiftA2, lilyDissolve, haloDissolve);
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, viewW, viewH);
      gl.disable(gl.BLEND);
      gl.useProgram(progPost);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, fboA1.tex); gl.uniform1i(gl.getUniformLocation(progPost, "uA1Tex"), 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, fboA2.tex); gl.uniform1i(gl.getUniformLocation(progPost, "uA2Tex"), 1);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, frostTex); gl.uniform1i(gl.getUniformLocation(progPost, "uFrostTex"), 2);
      gl.uniform2f(gl.getUniformLocation(progPost, "uTexel"), 1.0 / viewW, 1.0 / viewH);
      gl.uniform1f(gl.getUniformLocation(progPost, "uTime"), state.time);
      gl.uniform1f(gl.getUniformLocation(progPost, "uGravity"), state.gravity);
      gl.uniform1f(gl.getUniformLocation(progPost, "uMorphDir"), state.morphDir);
      gl.uniform1f(gl.getUniformLocation(progPost, "uLensMode"), isLens ? 1.0 : 0.0);
      gl.uniform1f(gl.getUniformLocation(progPost, "uLensInvert"), state.lensInvert);
      gl.uniform2f(gl.getUniformLocation(progPost, "uLensCenter"), state.lensCenterX, state.lensCenterY);
      gl.uniform1f(gl.getUniformLocation(progPost, "uLensRadius"), 0.215);
      gl.uniform1f(gl.getUniformLocation(progPost, "uLightStrength"), settings.lighting);
      gl.uniform1f(gl.getUniformLocation(progPost, "uCooling"), state.cooling);
      gl.uniform1f(gl.getUniformLocation(progPost, "uCrossingGlow"), state.crossingGlow);
      gl.uniform1f(gl.getUniformLocation(progPost, "uCamMouseX"), state.camMouseX);
      gl.uniform1f(gl.getUniformLocation(progPost, "uAudioPulse"), state.audioPulse);
      gl.uniform1f(gl.getUniformLocation(progPost, "uBootFade"), state.bootFade);
      gl.uniform1f(gl.getUniformLocation(progPost, "uPolePhase"), state.polePhase);
      gl.uniform1f(gl.getUniformLocation(progPost, "uPoleAmt"), state.poleAmt);
      gl.bindVertexArray(quadVAO);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      renderOverlay();
    }

    // -------------------------------------------------------------------------
    // Tactile Interactions (NO blank-space click-to-morph! Taskbar-safe Top-Right HUD!)
    // -------------------------------------------------------------------------
    var pointerX = 0, pointerY = 0, moveDistAcc = 0;

    window.addEventListener("pointermove", function (e) {
      audio.unlock();
      pointerX = clamp((e.clientX / Math.max(1, window.innerWidth)) * 2.0 - 1.0, -1.0, 1.0);
      pointerY = clamp((e.clientY / Math.max(1, window.innerHeight)) * 2.0 - 1.0, -1.0, 1.0);
      var rp = screenToRefPx(e.clientX, e.clientY);
      var dx = rp[0] - state.prevRefX, dy = rp[1] - state.prevRefY;
      var spd = Math.hypot(dx, dy);
      state.prevRefX = rp[0]; state.prevRefY = rp[1];
      state.refPointerX = rp[0]; state.refPointerY = rp[1];
      state.neglectTimer = 0.0;

      // Windows taskbar-safe top-right reveal zone
      if (e.clientX >= window.innerWidth - 260 && e.clientY <= 92) {
        revealHud();
      }

      // Live finger frost wiping across left cold window glass
      if (rp[0] > 8 && rp[0] < ANCHORS.leftWindowBox[2] * REF_W && rp[1] > 8 && rp[1] < ANCHORS.leftWindowBox[3] * REF_H && spd > 1.5) {
        stampFrostWipe(rp[0], rp[1], clamp(22 + spd * 0.45, 22, 44));
      }

      // Continuous tactile ear petting -> gentle smile & calm down!
      if (inBox(rp[0], rp[1], HOTSPOTS.catEars) && spd > 1.2) {
        state.petHoldTime += 0.04;
        state.earSpring.vx += clamp(dx * 1.4, -22, 22);
        state.ahogeSpring.vx += clamp(dx * 0.9, -14, 14);
        state.petWarmthTarget = clamp(state.petWarmthTarget + 0.085, 0.0, 1.0);
        if (state.vulnerableTarget > 0.1) state.vulnerableTarget = Math.max(0.0, state.vulnerableTarget - 0.12);
        if (state.petHoldTime > 1.35 && state.gravity > 0.15) {
          state.petHoldTime = 0.0;
          restoreWarmth();
        }
        moveDistAcc += spd;
        if (moveDistAcc > 95) { moveDistAcc = 0; audio.playChimeSoft(1046.5); }
      }

      // Velocity-coupled prop swiping
      if (inBox(rp[0], rp[1], HOTSPOTS.handstraps) && spd > 2.5) state.strapSpring.vx += clamp(dx * 1.8, -32, 32);
      if (inBox(rp[0], rp[1], HOTSPOTS.sillLily) && spd > 2.0) state.lilySpring.vx += clamp(dx * 1.2, -22, 22);
      if (inBox(rp[0], rp[1], HOTSPOTS.umbrella) && state.gravity < 0.5 && spd > 2.0) {
        state.umbSpring.vx += clamp(dx * 1.1, -18, 18);
        state.umbDropPulse = Math.max(state.umbDropPulse, 0.55);
      }
      if (inBox(rp[0], rp[1], HOTSPOTS.tail) && spd > 2.2) state.tailSpring.vx += clamp(dx * 1.6, -28, 28);

      var isHot = inBox(rp[0], rp[1], HOTSPOTS.ticket1) || inBox(rp[0], rp[1], HOTSPOTS.ticket2)
               || inBox(rp[0], rp[1], HOTSPOTS.catEars) || inBox(rp[0], rp[1], HOTSPOTS.starHairpin)
               || inBox(rp[0], rp[1], HOTSPOTS.sillLily) || inBox(rp[0], rp[1], HOTSPOTS.wristThread)
               || inBox(rp[0], rp[1], HOTSPOTS.handstraps)
               || (state.gravity < 0.5 && inBox(rp[0], rp[1], HOTSPOTS.umbrella))
               || (state.gravity > 0.45 && (inBox(rp[0], rp[1], HOTSPOTS.crossingLamp) || inBox(rp[0], rp[1], HOTSPOTS.eclipse)));
      canvas.style.cursor = isHot ? "pointer" : "default";
    });
    window.addEventListener("pointerleave", function () {
      pointerX = 0; pointerY = 0; state.holdingDrag = false; state.holdingHairpin = false;
    });

    hudEl.addEventListener("pointerenter", function () { state.hudHover = true; state.hudHideTimer = 99; });
    hudEl.addEventListener("pointerleave", function () { state.hudHideTimer = 1.6; });

    canvas.addEventListener("pointerdown", function (e) {
      audio.unlock();
      var rp = screenToRefPx(e.clientX, e.clientY);
      if (inBox(rp[0], rp[1], HOTSPOTS.sillLily) || inBox(rp[0], rp[1], HOTSPOTS.wristThread)) {
        state.holdingDrag = true; state.dragTimer = 0.0;
      } else if (inBox(rp[0], rp[1], HOTSPOTS.starHairpin)) {
        state.holdingHairpin = true; state.hairpinHoldTime = 0.0;
      }
    });
    window.addEventListener("pointerup", function () {
      state.holdingDrag = false; state.holdingHairpin = false; state.hairpinHoldTime = 0.0;
    });

    canvas.addEventListener("click", function (e) {
      audio.unlock();
      if (state.dragTimer > 0.35) { state.dragTimer = 0; return; }
      var rp = screenToRefPx(e.clientX, e.clientY);

      if (inBox(rp[0], rp[1], HOTSPOTS.ticket1) || inBox(rp[0], rp[1], HOTSPOTS.ticket2)) {
        triggerTicketRetention();
      } else if (inBox(rp[0], rp[1], HOTSPOTS.catEars)) {
        triggerEarTwitch();
        state.petWarmthTarget = Math.min(1.0, state.petWarmthTarget + 0.55);
        audio.playChimeSoft(987.7);
      } else if (inBox(rp[0], rp[1], HOTSPOTS.starHairpin)) {
        triggerHairpinBurst();
        if (settings.preset === 4) state.lensInvert = state.lensInvert < 0.5 ? 1.0 : 0.0;
        else if (state.gravity > 0.25) restoreWarmth();
      } else if (inBox(rp[0], rp[1], HOTSPOTS.umbrella) && state.gravity < 0.5) {
        state.umbDropPulse = 1.0; state.umbSpring.vx += 24.0;
        audio.playChimeSoft(1318.5);
      } else if (inBox(rp[0], rp[1], HOTSPOTS.handstraps)) {
        state.strapSpring.vx += 34.0;
      } else if (state.gravity > 0.45 && inBox(rp[0], rp[1], HOTSPOTS.crossingLamp)) {
        state.eclipsePulse = 1.0; audio.playFumikiriEcho();
      } else if (state.gravity > 0.45 && inBox(rp[0], rp[1], HOTSPOTS.eclipse)) {
        state.eclipsePulse = 1.0; audio.playChimeSoft(220.0);
      } else if (inBox(rp[0], rp[1], HOTSPOTS.sillLily) || inBox(rp[0], rp[1], HOTSPOTS.wristThread)) {
        state.threadPulse = 1.0; state.lilySpring.vx += 24.0;
        triggerTicketRetention();
      } else if (settings.preset === 4) {
        state.lensInvert = state.lensInvert < 0.5 ? 1.0 : 0.0;
      }
      // Note: Clicking empty background deliberately does NOT switch forms (desktop anti-misclick!)
    });

    window.addEventListener("keydown", function (e) {
      if (isCaptureMode) return;
      audio.unlock();
      if (e.code === "Space") {
        if (settings.preset === 4) state.lensInvert = state.lensInvert < 0.5 ? 1.0 : 0.0;
        else if (state.gravityTarget < 0.5) triggerMorph(1.0, false);
        else restoreWarmth();
      } else if (e.key >= "1" && e.key <= "5") {
        setPreset(parseInt(e.key, 10) - 1);
      } else if (e.code === "Tab") {
        e.preventDefault();
        state.hudHover = !state.hudHover;
        state.hudHideTimer = state.hudHover ? 4.5 : 0;
        syncHudUi();
      } else if (e.key === "m" || e.key === "M") {
        settings.audioEnabled = !settings.audioEnabled;
        syncHudUi();
      }
    });

    if (hudPlaque) {
      hudPlaque.addEventListener("click", function () {
        audio.unlock();
        if (state.gravityTarget < 0.5) triggerMorph(1.0, false);
        else restoreWarmth();
        syncHudUi();
      });
    }
    if (gravSlider) {
      gravSlider.addEventListener("input", function () {
        var v = parseFloat(gravSlider.value) / 100.0;
        state.gravity = v; state.gravityTarget = v; state.morphActive = false;
        if (settings.preset === 1 || settings.preset === 2) settings.preset = 0;
        syncHudUi();
      });
    }
    if (btnMute) {
      btnMute.addEventListener("click", function () {
        audio.unlock();
        settings.audioEnabled = !settings.audioEnabled;
        syncHudUi();
      });
    }
    presetBtns.forEach(function (btn) {
      btn.addEventListener("click", function () { audio.unlock(); setPreset(btn.getAttribute("data-preset")); });
    });

    // Wallpaper Engine Listeners
    global.wallpaperPropertyListener = {
      applyUserProperties: function (props) {
        if (props.preset !== undefined) setPreset(props.preset.value);
        if (props.cycle_interval !== undefined) settings.cycleInterval = Number(props.cycle_interval.value) || 18;
        if (props.morph_speed !== undefined) settings.morphSpeed = (Number(props.morph_speed.value) || 100) / 100.0;
        if (props.blink_on_switch !== undefined) settings.blinkOnSwitch = !!props.blink_on_switch.value;
        if (props.show_hud !== undefined) settings.showHud = !!props.show_hud.value;
        if (props.easter_eggs !== undefined) settings.easterEggs = !!props.easter_eggs.value;
        if (props.idle_drift !== undefined) settings.idleDrift = !!props.idle_drift.value;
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
        syncHudUi();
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
        var sum = 0;
        for (var i = 0; i < Math.min(16, arr.length); i++) sum += arr[i];
        state.sysAudioRaw = clamp(sum / 6.0, 0.0, 1.0);
      });
    }
    if (!isCaptureMode && typeof global.wallpaperRegisterMediaPropertiesListener === "function") {
      global.wallpaperRegisterMediaPropertiesListener(function (ev) {
        if (ev && ev.title) {
          state.mediaTitle = ev.artist ? (ev.title + " — " + ev.artist) : ev.title;
          state.mediaTimer = 5.0;
        }
      });
    }

    // Deterministic capture hooks
    global.__captureStep = function (dt, mx, my, opts) {
      stepSimulation(dt, mx, my, opts);
      renderFrame();
    };
    var captureReadBuf = null;
    global.__captureStepAndPost = async function (dt, mx, my, opts, url) {
      stepSimulation(dt, mx, my, opts);
      renderFrame();
      var needed = viewW * viewH * 4;
      if (!captureReadBuf || captureReadBuf.length !== needed) captureReadBuf = new Uint8Array(needed);
      gl.readPixels(0, 0, viewW, viewH, gl.RGBA, gl.UNSIGNED_BYTE, captureReadBuf);
      if (overlayHasContent) {
        var ov = uiCtx.getImageData(0, 0, viewW, viewH).data;
        var rowBytes = viewW * 4;
        for (var y = 0; y < viewH; y++) {
          var ovOff = y * rowBytes;
          var glOff = (viewH - 1 - y) * rowBytes;
          for (var x = 0; x < rowBytes; x += 4) {
            var a = ov[ovOff + x + 3];
            if (a === 0) continue;
            var sa = a / 255.0, inv = 1.0 - sa;
            captureReadBuf[glOff + x]     = (captureReadBuf[glOff + x] * inv + ov[ovOff + x] * sa) | 0;
            captureReadBuf[glOff + x + 1] = (captureReadBuf[glOff + x + 1] * inv + ov[ovOff + x + 1] * sa) | 0;
            captureReadBuf[glOff + x + 2] = (captureReadBuf[glOff + x + 2] * inv + ov[ovOff + x + 2] * sa) | 0;
          }
        }
      }
      var r = await fetch(url, { method: "POST", body: captureReadBuf });
      if (!r.ok) throw new Error("Frame upload failed: " + r.status);
      return true;
    };

    var paused = false;
    var lastTs = performance.now();
    if (!isCaptureMode) {
      document.addEventListener("visibilitychange", function () {
        paused = document.hidden;
        audio.setPaused(paused);
        if (!paused) lastTs = performance.now();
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
        if (hudEl.classList.contains("visible")) syncHudUi();
      }
      requestAnimationFrame(tick);
    } else {
      syncHudUi();
    }
    return true;
  }

  global.__captureReady = boot().catch(function (err) {
    console.error("[solstice_train] Boot error:", err);
    return false;
  });
})(window);
