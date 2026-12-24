(function (global) {
  "use strict";

  var RIG = global.WALLPAPER_RIG;
  var REF_W = RIG.width;
  var REF_H = RIG.height;

  var settings = { parallax: 1.0, particles: 1.0, wind: 1.0, lighting: 1.0, fpsLimit: 60 };
  var isCaptureMode = /[?&]capture=1(?:&|$)/.test(window.location.search);

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function smoothstep(e0, e1, x) { var t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); }
  function mix(a, b, t) { return a + (b - a) * t; }
  function expAlpha(dt, tau) { return tau <= 0.0001 ? 1.0 : 1.0 - Math.exp(-dt / tau); }
  function createSpring(k, d) { return { x: 0, y: 0, vx: 0, vy: 0, k: k, d: d }; }
  function stepSpring(s, tx, ty, dt) {
    var sd = Math.min(dt, 0.033);
    s.vx += ((tx - s.x) * s.k - s.vx * s.d) * sd;
    s.vy += ((ty - s.y) * s.k - s.vy * s.d) * sd;
    s.x += s.vx * sd; s.y += s.vy * sd;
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
    var sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error("Shader error: " + gl.getShaderInfoLog(sh));
    return sh;
  }
  function createProgram(gl, vsSrc, fsSrc) {
    var p = gl.createProgram(), vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc), fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error("Link error: " + gl.getProgramInfoLog(p));
    gl.deleteShader(vs); gl.deleteShader(fs); return p;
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
      img.onerror = function () { reject(new Error("Load fail: " + url)); };
      img.src = url;
    });
  }
  function createArtMesh(gl, cfg) {
    var x0 = cfg.bbox[0], y0 = cfg.bbox[1], x1 = cfg.bbox[2], y1 = cfg.bbox[3];
    var cols = cfg.cols, rows = cfg.rows, vc = (cols + 1) * (rows + 1);
    var bp = new Float32Array(vc * 2), dp = new Float32Array(vc * 2), uvs = new Float32Array(vc * 2);
    var idx = 0;
    for (var r = 0; r <= rows; r++) {
      var py = y0 + (y1 - y0) * (r / rows);
      for (var c = 0; c <= cols; c++) {
        var px = x0 + (x1 - x0) * (c / cols);
        bp[idx*2] = px; bp[idx*2+1] = py; dp[idx*2] = px; dp[idx*2+1] = py;
        uvs[idx*2] = px / REF_W; uvs[idx*2+1] = py / REF_H; idx++;
      }
    }
    var indices = new Uint16Array(cols * rows * 6), ptr = 0;
    for (var r2 = 0; r2 < rows; r2++) for (var c2 = 0; c2 < cols; c2++) {
      var tl = r2 * (cols + 1) + c2, tr = tl + 1, bl = tl + cols + 1, br = bl + 1;
      indices[ptr++]=tl; indices[ptr++]=bl; indices[ptr++]=tr; indices[ptr++]=tr; indices[ptr++]=bl; indices[ptr++]=br;
    }
    var vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    var posBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, dp, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    var uvBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
    gl.bufferData(gl.ARRAY_BUFFER, uvs, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
    var ebo = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao: vao, posBuf: posBuf, basePos: bp, defPos: dp, vCount: vc, indexCount: indices.length };
  }
  function uploadMesh(gl, m) { gl.bindBuffer(gl.ARRAY_BUFFER, m.posBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, m.defPos); }

  var VS_MESH = `#version 300 es
    precision highp float;
    layout(location = 0) in vec2 aPixelPos;
    layout(location = 1) in vec2 aUV;
    uniform vec2 uRefSize, uViewScale;
    out vec2 vUV;
    void main() {
      vec2 ndc = vec2((aPixelPos.x / uRefSize.x) * 2.0 - 1.0, 1.0 - (aPixelPos.y / uRefSize.y) * 2.0);
      gl_Position = vec4(ndc * uViewScale, 0.0, 1.0);
      vUV = aUV;
    }`;

  var VS_FULL = `#version 300 es
    precision highp float;
    layout(location = 0) in vec2 aPos;
    out vec2 vUV;
    void main() { vUV = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;

  var VS_BG = `#version 300 es
    precision highp float;
    layout(location = 0) in vec2 aPos;
    uniform vec2 uViewScale;
    out vec2 vUV;
    void main() {
      vec2 refNdc = aPos / uViewScale;
      vUV = vec2(refNdc.x * 0.5 + 0.5, 0.5 - refNdc.y * 0.5);
      gl_Position = vec4(aPos, 0.0, 1.0);
    }`;

  var FS_BG = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uBgTex, uDepthTex;
    uniform vec2 uCamOffsetUV, uDepthDispUV;
    uniform float uTime, uLightStrength;
    out vec4 fragColor;
    void main() {
      vec2 baseUV = vUV + uCamOffsetUV;
      float d = texture(uDepthTex, clamp(baseUV, 0.001, 0.999)).r;
      vec2 dispUV = baseUV - uDepthDispUV * d;
      vec3 col = texture(uBgTex, clamp(dispUV, 0.001, 0.999)).rgb;

      // Subtle warm morning lamp flicker on nightstand & shelf lantern
      float f1 = 0.86 + 0.14 * sin(uTime * 3.1 + sin(uTime * 5.7) * 0.6);
      float f2 = 0.88 + 0.12 * cos(uTime * 2.7 + sin(uTime * 4.3) * 0.5);
      float lamp1 = exp(-dot((dispUV - vec2(0.517, 0.365)) * vec2(2.2, 2.8), (dispUV - vec2(0.517, 0.365)) * vec2(2.2, 2.8)) * 32.0);
      float lamp2 = exp(-dot((dispUV - vec2(0.847, 0.145)) * vec2(2.4, 3.0), (dispUV - vec2(0.847, 0.145)) * vec2(2.4, 3.0)) * 36.0);
      float lampGlow = (lamp1 * 0.16 * f1 + lamp2 * 0.14 * f2) * uLightStrength;
      col = 1.0 - (1.0 - col) * (1.0 - vec3(1.0, 0.86, 0.56) * lampGlow);

      // Gentle morning window glow breath
      float winDist = length((dispUV - vec2(0.14, 0.24)) * vec2(1.0, 1.15));
      float winGlow = exp(-winDist * 2.0) * (0.045 + 0.015 * sin(uTime * 0.55)) * uLightStrength;
      col = 1.0 - (1.0 - col) * (1.0 - vec3(1.0, 0.95, 0.82) * winGlow);
      fragColor = vec4(col, 1.0);
    }`;

  var FS_LAYER = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uTex;
    uniform float uAlpha;
    out vec4 fragColor;
    void main() {
      vec4 c = texture(uTex, vUV);
      fragColor = vec4(c.rgb, c.a * uAlpha);
    }`;

  var FS_HAIR = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uTex;
    uniform float uTime, uLightStrength;
    out vec4 fragColor;
    void main() {
      vec4 c = texture(uTex, vUV);
      if (c.a < 0.002) { fragColor = vec4(c.rgb, 0.0); return; }
      float luma = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      float leftLit = smoothstep(0.65, 0.16, vUV.x);
      float wave = 0.5 + 0.5 * sin(vUV.x * 7.5 + vUV.y * 5.0 - uTime * 0.72);
      float sheen = pow(wave, 2.8) * smoothstep(0.42, 0.92, luma) * (0.30 + 0.70 * leftLit);
      vec3 col = 1.0 - (1.0 - c.rgb) * (1.0 - vec3(1.0, 0.95, 0.82) * sheen * 0.048 * uLightStrength);
      fragColor = vec4(col, c.a);
    }`;

  var FS_HEAD_2STATE = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uBase, uAlt;
    uniform float uBlend;
    uniform vec4 uRoi; // x0, y0, x1, y1
    out vec4 fragColor;
    void main() {
      vec4 cA = texture(uBase, vUV);
      if (cA.a < 0.002) { fragColor = vec4(cA.rgb, 0.0); return; }
      float rx = smoothstep(uRoi.x, uRoi.x + 0.008, vUV.x) * (1.0 - smoothstep(uRoi.z - 0.008, uRoi.z, vUV.x));
      float ry = smoothstep(uRoi.y, uRoi.y + 0.009, vUV.y) * (1.0 - smoothstep(uRoi.w - 0.009, uRoi.w, vUV.y));
      float w = clamp(uBlend, 0.0, 1.0) * rx * ry;
      vec3 rgb = mix(cA.rgb, texture(uAlt, vUV).rgb, w);
      fragColor = vec4(rgb, cA.a);
    }`;

  var VS_PARTICLE = `#version 300 es
    precision highp float;
    layout(location = 0) in vec2 aCorner;
    layout(location = 1) in vec2 aCenterPx;
    layout(location = 2) in vec4 aParams;
    layout(location = 3) in vec2 aStyle;
    uniform vec2 uRefSize, uViewScale;
    out vec2 vAtlasUV, vLocalUV;
    out float vAlpha;
    void main() {
      float c = cos(aParams.z), s = sin(aParams.z);
      vec2 sc = aCorner * aParams.xy;
      vec2 px = aCenterPx + vec2(sc.x * c - sc.y * s, sc.x * s + sc.y * c);
      gl_Position = vec4(vec2((px.x/uRefSize.x)*2.0-1.0, 1.0-(px.y/uRefSize.y)*2.0) * uViewScale, 0.0, 1.0);
      vec2 lu = vec2(aCorner.x + 0.5, 0.5 - aCorner.y);
      vLocalUV = lu;
      float cell = floor(aParams.w + 0.5);
      vAtlasUV = vec2((mod(cell, 4.0) + lu.x) * 0.25, (floor(cell / 4.0) + lu.y) * 0.5);
      vAlpha = aStyle.x;
    }`;

  var FS_DUST = `#version 300 es
    precision highp float;
    in vec2 vLocalUV; in float vAlpha;
    out vec4 fragColor;
    void main() {
      float d = length(vLocalUV - 0.5) * 2.0;
      float g = exp(-d * d * 4.0) * smoothstep(1.0, 0.18, d);
      fragColor = vec4(1.0, 0.94, 0.78, g * vAlpha);
    }`;

  var FS_PETAL = `#version 300 es
    precision highp float;
    in vec2 vAtlasUV; in float vAlpha;
    uniform sampler2D uAtlas;
    out vec4 fragColor;
    void main() {
      vec4 c = texture(uAtlas, vAtlasUV);
      fragColor = vec4(mix(c.rgb, vec3(1.0, 0.96, 0.90), 0.35), c.a * vAlpha);
    }`;

  var FS_POST = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uScene;
    uniform vec2 uTexel;
    uniform float uTime, uLightStrength, uCamMouseX;
    out vec4 fragColor;
    float hash21(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }
    float vn(vec2 p) {
      vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x), mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y);
    }
    void main() {
      vec2 sp = vec2(vUV.x, 1.0 - vUV.y);
      vec3 col = texture(uScene, vUV).rgb;
      vec2 o = uTexel * 4.0;
      vec3 bl = (texture(uScene, clamp(vUV+o, 0.001, 0.999)).rgb + texture(uScene, clamp(vUV-o, 0.001, 0.999)).rgb +
                 texture(uScene, clamp(vUV+vec2(o.x,-o.y), 0.001, 0.999)).rgb + texture(uScene, clamp(vUV+vec2(-o.x,o.y), 0.001, 0.999)).rgb) * 0.25;
      float blL = dot(bl, vec3(0.299, 0.587, 0.114));
      col = 1.0 - (1.0 - col) * (1.0 - bl * smoothstep(0.72, 1.0, blL) * 0.075 * uLightStrength);

      // Diagonal warm morning sunbeams from left window (attenuated gently over both faces)
      vec2 orig = vec2(0.05 - uCamMouseX * 0.015, -0.05);
      vec2 dir = normalize(vec2(0.72, 0.69));
      vec2 perp = vec2(-dir.y, dir.x);
      vec2 rel = sp - orig;
      float rp = dot(rel, perp), ra = dot(rel, dir);
      float n = vn(vec2(rp * 6.5 + uTime * 0.10, ra * 1.4 - uTime * 0.05));
      float s1 = exp(-pow((rp + 0.06 + 0.02 * sin(uTime * 0.30)) * 5.2, 2.0));
      float s2 = exp(-pow((rp - 0.16 - 0.02 * cos(uTime * 0.25)) * 6.0, 2.0));
      float s3 = exp(-pow((rp - 0.34 + 0.018 * sin(uTime * 0.36)) * 6.8, 2.0));
      float f1 = smoothstep(0.09, 0.22, length((sp - vec2(0.33, 0.20)) * vec2(1.4, 1.2)));
      float f2 = smoothstep(0.09, 0.22, length((sp - vec2(0.70, 0.39)) * vec2(1.4, 1.2)));
      float ray = (s1*0.8 + s2*0.9 + s3*0.5) * (0.65 + 0.35 * n) * exp(-max(ra, 0.0) * 1.45) * smoothstep(-0.08, 0.12, ra);
      ray *= mix(0.42, 1.0, min(f1, f2)) * 0.068 * uLightStrength;
      col = 1.0 - (1.0 - col) * (1.0 - vec3(1.0, 0.94, 0.78) * ray);

      col += (hash21(gl_FragCoord.xy + fract(uTime) * 37.0) - 0.5) / 255.0;
      fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }`;

  // ---------------------------------------------------------------------------
  // Deformers
  // ---------------------------------------------------------------------------
  function guardTop(by, sy) {
    if (by < 55.0 && sy > 0.0) { var tg = smoothstep(0.0, 55.0, by); return Math.min(sy * (0.25 + 0.75 * tg), 9.0 + 16.0 * tg); }
    return sy;
  }

  function deformCurtains(mesh, s, t) {
    var b = mesh.basePos, o = mesh.defPos, n = mesh.vCount, w = settings.wind, gust = 0.68 + 0.45 * s.windGust;
    for (var i = 0; i < n; i++) {
      var bx = b[i*2], by = b[i*2+1];
      var pin = smoothstep(10.0, 520.0, by);
      var waveX = (Math.sin(t * 1.15 - by * 0.008 + bx * 0.010) * 10.5 + Math.cos(t * 1.85 - by * 0.014) * 4.2) * pin * w * gust;
      var waveY = Math.cos(t * 1.05 + bx * 0.012) * 2.4 * pin * w * gust;
      o[i*2] = bx - s.camPxX * 0.35 + waveX;
      o[i*2+1] = by - s.camPxY * 0.35 + guardTop(by, waveY);
    }
  }

  function deformPlants(mesh, s, t) {
    var b = mesh.basePos, o = mesh.defPos, n = mesh.vCount, w = settings.wind, gust = 0.7 + 0.4 * s.windGust;
    for (var i = 0; i < n; i++) {
      var bx = b[i*2], by = b[i*2+1];
      var pin = smoothstep(0.0, 235.0, by);
      var swayX = Math.sin(t * 1.28 + bx * 0.015) * 7.5 * pin * w * gust;
      o[i*2] = bx - s.camPxX * 0.25 + swayX;
      o[i*2+1] = by - s.camPxY * 0.25;
    }
  }

  function c1HeadTransform(bx, by, s) {
    var px = RIG.pivots.c1Neck[0], py = RIG.pivots.c1Neck[1];
    var c = Math.cos(s.c1Roll), sn = Math.sin(s.c1Roll);
    var rx = bx - px, ry = by - py;
    return [rx * c - ry * sn + px + s.c1HeadX, rx * sn + ry * c + py + s.c1HeadY];
  }
  function c2HeadTransform(bx, by, s) {
    var px = RIG.pivots.c2Neck[0], py = RIG.pivots.c2Neck[1];
    var c = Math.cos(s.c2Roll), sn = Math.sin(s.c2Roll);
    var rx = bx - px, ry = by - py;
    return [rx * c - ry * sn + px + s.c2HeadX, rx * sn + ry * c + py + s.c2HeadY];
  }

  function deformC1(meshes, s, t) {
    var wAmt = settings.wind, gust = 0.72 + 0.40 * s.windGust;
    // Back hair
    var m = meshes.c1HairBack, b = m.basePos, o = m.defPos;
    var cx = RIG.pivots.c1Crown[0], cy = RIG.pivots.c1Crown[1];
    for (var i = 0; i < m.vCount; i++) {
      var bx = b[i*2], by = b[i*2+1];
      var dist = Math.hypot(bx - cx, by - cy);
      var w = smoothstep(50.0, 480.0, dist);
      var botGuard = smoothstep(REF_H, 740.0, by);
      var waveX = (Math.sin(t * 1.42 - dist * 0.008) * 10.0 + Math.cos(t * 2.2 - by * 0.01) * 3.8) * w * wAmt * gust;
      var sx = s.c1HeadX * 0.55 + (s.c1HairBackS.x + waveX) * w;
      var sy = (s.c1HeadY * 0.4 + Math.cos(t * 1.3 - dist * 0.008) * 3.2 * w * wAmt * gust) * botGuard;
      o[i*2] = bx + sx; o[i*2+1] = by + sy;
    }
    // Body + book
    m = meshes.c1Body; b = m.basePos; o = m.defPos;
    var pcx = RIG.pivots.c1Chest[0];
    for (i = 0; i < m.vCount; i++) {
      bx = b[i*2]; by = b[i*2+1];
      var pin = smoothstep(REF_H, 680.0, by);
      var nf = smoothstep(295.0, 225.0, by);
      var bX = bx + s.c1TorsoX * pin + (bx - pcx) * 0.013 * s.c1Breath * pin;
      var bY = by + s.c1TorsoY * pin - 7.5 * s.c1Breath * pin * smoothstep(REF_H, 480.0, by);
      var ht = c1HeadTransform(bx, by, s);
      o[i*2] = mix(bX, ht[0], nf); o[i*2+1] = mix(bY, ht[1], nf);
    }
    // Pointing arm (pivoted cleanly at shoulder/elbow)
    m = meshes.c1PointArm; b = m.basePos; o = m.defPos;
    var ax = RIG.pivots.c1ArmShoulder[0], ay = RIG.pivots.c1ArmShoulder[1];
    var armPin = smoothstep(REF_H, 680.0, ay);
    var armOffX = s.c1TorsoX * armPin + (ax - pcx) * 0.013 * s.c1Breath * armPin;
    var armOffY = s.c1TorsoY * armPin - 7.5 * s.c1Breath * armPin * smoothstep(REF_H, 480.0, ay);
    var armAng = Math.sin(t * 1.48 - 0.5) * 0.032 + s.c1Breath * 0.014;
    var ac = Math.cos(armAng), as = Math.sin(armAng);
    for (i = 0; i < m.vCount; i++) {
      bx = b[i*2]; by = b[i*2+1];
      var rx = bx - ax, ry = by - ay;
      var sleeveW = smoothstep(420.0, 620.0, by) * smoothstep(615.0, 695.0, bx);
      var slWave = Math.sin(t * 1.65 - by * 0.016) * 4.2 * sleeveW * wAmt;
      o[i*2] = rx * ac - ry * as + ax + armOffX + slWave;
      o[i*2+1] = rx * as + ry * ac + ay + armOffY;
    }
    // Head
    m = meshes.c1Head; b = m.basePos; o = m.defPos;
    for (i = 0; i < m.vCount; i++) {
      ht = c1HeadTransform(b[i*2], b[i*2+1], s);
      o[i*2] = ht[0]; o[i*2+1] = ht[1];
    }
    // Front hair
    m = meshes.c1HairFront; b = m.basePos; o = m.defPos;
    for (i = 0; i < m.vCount; i++) {
      bx = b[i*2]; by = b[i*2+1];
      ht = c1HeadTransform(bx, by, s);
      var tw = smoothstep(135.0, 340.0, by);
      var wave = Math.sin(t * 1.55 + bx * 0.022) * 3.8 * tw * wAmt * gust;
      o[i*2] = ht[0] + wave;
      o[i*2+1] = by + guardTop(by, ht[1] - by);
    }
  }

  function deformC2(meshes, s, t) {
    var wAmt = settings.wind, gust = 0.72 + 0.42 * s.windGust;
    // Fluffy cat tail (lazy playful wag from root!)
    var m = meshes.c2Tail, b = m.basePos, o = m.defPos;
    var tx = RIG.pivots.c2TailRoot[0], ty = RIG.pivots.c2TailRoot[1];
    var wagBase = Math.sin(t * 1.65) * 0.095 + Math.sin(t * 0.72) * 0.035;
    for (var i = 0; i < m.vCount; i++) {
      var bx = b[i*2], by = b[i*2+1];
      var dist = Math.hypot(bx - tx, by - ty);
      var tipW = smoothstep(20.0, 290.0, dist);
      var ang = (wagBase + Math.sin(t * 1.65 - dist * 0.009) * 0.045) * tipW;
      var c = Math.cos(ang), sn = Math.sin(ang);
      var rx = bx - tx, ry = by - ty;
      o[i*2] = rx * c - ry * sn + tx + s.c2TorsoX * 0.75 + s.c2TailS.x * tipW * 0.6;
      o[i*2+1] = rx * sn + ry * c + ty + s.c2TorsoY * 0.75;
    }
    // Back hair (bed tips restrained gently)
    m = meshes.c2HairBack; b = m.basePos; o = m.defPos;
    var cx = RIG.pivots.c2Crown[0], cy = RIG.pivots.c2Crown[1];
    for (i = 0; i < m.vCount; i++) {
      bx = b[i*2]; by = b[i*2+1];
      var hd = Math.hypot(bx - cx, by - cy);
      var hw = smoothstep(45.0, 400.0, hd) * smoothstep(820.0, 560.0, by);
      var waveX = Math.sin(t * 1.25 - hd * 0.009 + 1.1) * 7.5 * hw * wAmt * gust;
      o[i*2] = bx + s.c2HeadX * 0.45 + (s.c2HairBackS.x + waveX) * hw;
      o[i*2+1] = by + s.c2HeadY * 0.35 + Math.cos(t * 1.15 - hd * 0.008) * 2.4 * hw * wAmt;
    }
    // Body & legs (firmly grounded on bed)
    m = meshes.c2Body; b = m.basePos; o = m.defPos;
    var pcx = RIG.pivots.c2Chest[0];
    for (i = 0; i < m.vCount; i++) {
      bx = b[i*2]; by = b[i*2+1];
      var pin = smoothstep(REF_H, 630.0, by);
      var nf = smoothstep(455.0, 385.0, by);
      var bX = bx + s.c2TorsoX * pin + (bx - pcx) * 0.011 * s.c2Breath * pin;
      var bY = by + s.c2TorsoY * pin - 5.2 * s.c2Breath * pin * smoothstep(REF_H, 480.0, by);
      var ht = c2HeadTransform(bx, by, s);
      o[i*2] = mix(bX, ht[0], nf); o[i*2+1] = mix(bY, ht[1], nf);
    }
    // Ears + ahoge (locked to head + periodic cute cat-ear twitch!)
    m = meshes.c2Ears; b = m.basePos; o = m.defPos;
    var earTwitch = s.c2EarTwitch;
    for (i = 0; i < m.vCount; i++) {
      bx = b[i*2]; by = b[i*2+1];
      ht = c2HeadTransform(bx, by, s);
      var isLeftEar = bx < 1020.0, isRightEar = bx > 1135.0;
      var ex = 0, ey = 0;
      if (isLeftEar) {
        var lw = smoothstep(1020.0, 880.0, bx);
        ey = Math.sin(earTwitch * Math.PI) * 9.0 * lw;
        ex = -Math.sin(earTwitch * Math.PI) * 3.5 * lw;
      } else if (isRightEar) {
        var rw = smoothstep(1135.0, 1240.0, bx);
        ey = Math.sin(earTwitch * Math.PI) * 7.5 * rw;
        ex = Math.sin(earTwitch * Math.PI) * 3.0 * rw;
      } else {
        // Ahoge bounce
        var ahw = smoothstep(235.0, 150.0, by);
        ex = Math.sin(t * 2.2 + 0.5) * 5.2 * ahw * wAmt;
      }
      o[i*2] = ht[0] + ex; o[i*2+1] = ht[1] + ey;
    }
    // Head
    m = meshes.c2Head; b = m.basePos; o = m.defPos;
    for (i = 0; i < m.vCount; i++) {
      ht = c2HeadTransform(b[i*2], b[i*2+1], s);
      o[i*2] = ht[0]; o[i*2+1] = ht[1];
    }
    // Front hair
    m = meshes.c2HairFront; b = m.basePos; o = m.defPos;
    for (i = 0; i < m.vCount; i++) {
      bx = b[i*2]; by = b[i*2+1];
      ht = c2HeadTransform(bx, by, s);
      var tw = smoothstep(320.0, 620.0, by);
      var wave = Math.sin(t * 1.42 + bx * 0.018 + 1.0) * 5.5 * tw * wAmt * gust;
      o[i*2] = ht[0] + wave; o[i*2+1] = ht[1];
    }
    // CRITICAL: Temple arm strictly follows c2 head at hand/temple (y < 400), smoothly blends to torso/elbow below (y > 530)
    m = meshes.c2TempleArm; b = m.basePos; o = m.defPos;
    for (i = 0; i < m.vCount; i++) {
      bx = b[i*2]; by = b[i*2+1];
      var headFollow = 1.0 - smoothstep(395.0, 545.0, by);
      var pin = smoothstep(REF_H, 630.0, by);
      var bX = bx + s.c2TorsoX * pin + (bx - pcx) * 0.011 * s.c2Breath * pin;
      var bY = by + s.c2TorsoY * pin - 5.2 * s.c2Breath * pin * smoothstep(REF_H, 480.0, by);
      ht = c2HeadTransform(bx, by, s);
      var slW = smoothstep(500.0, 660.0, by) * smoothstep(990.0, 905.0, bx);
      var slWave = Math.sin(t * 1.35 + by * 0.015) * 3.0 * slW * wAmt;
      o[i*2] = mix(bX, ht[0], headFollow) + slWave;
      o[i*2+1] = mix(bY, ht[1], headFollow);
    }
  }

  // Particles
  function initParticles() {
    var rand = mulberry32(441122);
    var dust = [];
    for (var i = 0; i < 42; i++) {
      dust.push({
        x: rand() * REF_W, y: rand() * REF_H,
        vx: 7 + rand() * 10, vy: -4 + rand() * 8,
        size: 5 + rand() * 11, phase: rand() * Math.PI * 2,
        alpha: 0.16 + rand() * 0.28, parallax: 0.35 + rand() * 0.55
      });
    }
    var petals = [];
    for (var j = 0; j < 10; j++) {
      petals.push({
        x: rand() * REF_W * 0.9, y: rand() * REF_H * 0.85,
        vx: 10 + rand() * 12, vy: 7 + rand() * 9,
        size: 22 + rand() * 20, angle: rand() * Math.PI * 2,
        vAngle: (rand() - 0.5) * 0.5, cell: (j % 2 === 0 ? 4 : 5),
        alpha: 0.36 + rand() * 0.24, parallax: 0.55 + rand() * 0.45,
        tumblePhase: rand() * Math.PI * 2
      });
    }
    return { dust: dust, petals: petals };
  }

  var canvas = document.getElementById("glcanvas");
  var gl = canvas.getContext("webgl2", {
    alpha: false, antialias: true, depth: false, stencil: false,
    powerPreference: "high-performance", preserveDrawingBuffer: isCaptureMode
  });
  if (!gl) { console.error("WebGL2 unsupported"); return; }

  var quadVBO = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadVBO);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
  var quadVAO = gl.createVertexArray(); gl.bindVertexArray(quadVAO);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);

  var MAX_INST = 96, instData = new Float32Array(MAX_INST * 8);
  var pCVBO = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, pCVBO);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.5,-0.5, 0.5,-0.5, -0.5,0.5, 0.5,-0.5, 0.5,0.5, -0.5,0.5]), gl.STATIC_DRAW);
  var pIVBO = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, pIVBO);
  gl.bufferData(gl.ARRAY_BUFFER, instData, gl.DYNAMIC_DRAW);
  var pVAO = gl.createVertexArray(); gl.bindVertexArray(pVAO);
  gl.bindBuffer(gl.ARRAY_BUFFER, pCVBO); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, pIVBO);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 32, 0); gl.vertexAttribDivisor(1, 1);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 8); gl.vertexAttribDivisor(2, 1);
  gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 32, 24); gl.vertexAttribDivisor(3, 1);
  gl.bindVertexArray(null);

  var progBG = createProgram(gl, VS_BG, FS_BG);
  var progLayer = createProgram(gl, VS_MESH, FS_LAYER);
  var progHair = createProgram(gl, VS_MESH, FS_HAIR);
  var progHead = createProgram(gl, VS_MESH, FS_HEAD_2STATE);
  var progDust = createProgram(gl, VS_PARTICLE, FS_DUST);
  var progPetal = createProgram(gl, VS_PARTICLE, FS_PETAL);
  var progPost = createProgram(gl, VS_FULL, FS_POST);

  var meshes = {};
  Object.keys(RIG.meshes).forEach(function (k) { meshes[k] = createArtMesh(gl, RIG.meshes[k]); });

  var sceneFBO = gl.createFramebuffer(), sceneTex = gl.createTexture(), fboW = 0, fboH = 0;
  function ensureSize() {
    var dpr = isCaptureMode ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    var w = Math.max(2, Math.floor(window.innerWidth * dpr)), h = Math.max(2, Math.floor(window.innerHeight * dpr));
    if (fboW !== w || fboH !== h) {
      canvas.width = w; canvas.height = h; fboW = w; fboH = h;
      gl.bindTexture(gl.TEXTURE_2D, sceneTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFBO);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sceneTex, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
  }

  var rand = mulberry32(991177), particles = initParticles(), M = RIG.motion;
  var sim = {
    time: 0, targetMouseX: 0, targetMouseY: 0, headMouseX: 0, headMouseY: 0, camMouseX: 0, camMouseY: 0,
    camPxX: 0, camPxY: 0, breathZoom: 1.0, windGust: 0.65,
    c1Breath: 0, c1TorsoX: 0, c1TorsoY: 0, c1HeadX: 0, c1HeadY: 0, c1Roll: 0, c1Peek: 0,
    c2Breath: 0, c2TorsoX: 0, c2TorsoY: 0, c2HeadX: 0, c2HeadY: 0, c2Roll: 0, c2Peek: 0,
    c1PeekPhase: -1, c1PeekTimer: 6.5, c2PeekPhase: -1, c2PeekTimer: 8.2,
    c2TwitchPhase: -1, c2TwitchTimer: 2.8, c2EarTwitch: 0,
    c1HairBackS: createSpring(M.springs.c1HairBack.k, M.springs.c1HairBack.d),
    c2HairBackS: createSpring(M.springs.c2HairBack.k, M.springs.c2HairBack.d),
    c2TailS: createSpring(M.springs.c2Tail.k, M.springs.c2Tail.d)
  };

  function triggerPeek(which) {
    if (which === 1 && sim.c1PeekPhase < 0) sim.c1PeekPhase = 0;
    if (which === 2 && sim.c2PeekPhase < 0) sim.c2PeekPhase = 0;
    if (which === 2 && sim.c2TwitchPhase < 0) sim.c2TwitchPhase = 0;
  }

  function stepPeek(phase, dt, holdDur) {
    if (phase < 0) return { phase: -1, val: 0 };
    phase += dt;
    var inD = 0.065, outD = 0.075, tot = inD + holdDur + outD;
    if (phase >= tot) return { phase: -1, val: 0 };
    if (phase < inD) return { phase: phase, val: smoothstep(0, inD, phase) };
    if (phase < inD + holdDur) return { phase: phase, val: 1.0 };
    return { phase: phase, val: 1.0 - smoothstep(inD + holdDur, tot, phase) };
  }

  function stepSimulation(dt) {
    dt = clamp(dt, 0.0001, 0.05);
    sim.time += dt;
    var t = sim.time, pAmt = settings.parallax, wAmt = settings.wind;
    var mx = sim.targetMouseX * pAmt, my = sim.targetMouseY * pAmt;
    sim.headMouseX += (mx - sim.headMouseX) * expAlpha(dt, M.tauHead);
    sim.headMouseY += (my - sim.headMouseY) * expAlpha(dt, M.tauHead);
    sim.camMouseX += (mx - sim.camMouseX) * expAlpha(dt, M.tauCamera);
    sim.camMouseY += (my - sim.camMouseY) * expAlpha(dt, M.tauCamera);

    sim.breathZoom = 1.0 + 0.0025 * Math.sin(t * 0.36);
    var b1 = (t / M.c1BreathPeriod) * Math.PI * 2;
    sim.c1Breath = clamp(0.5 - 0.48 * Math.cos(b1) + 0.06 * Math.sin(b1 * 2 - 0.3), 0, 1);
    var b2 = ((t + 1.4) / M.c2BreathPeriod) * Math.PI * 2;
    sim.c2Breath = clamp(0.5 - 0.48 * Math.cos(b2) + 0.05 * Math.sin(b2 * 2 - 0.5), 0, 1);

    sim.camPxX = sim.camMouseX * M.bgParallaxX + Math.sin(t * 0.30) * 4.8;
    sim.camPxY = sim.camMouseY * M.bgParallaxY + Math.cos(t * 0.25) * 2.4;

    sim.c1TorsoX = sim.headMouseX * M.c1ParallaxX + Math.sin(t * 0.52) * 2.5;
    sim.c1TorsoY = sim.headMouseY * M.c1ParallaxY + Math.cos(t * 0.44) * 1.1;
    sim.c1HeadX = sim.headMouseX * (M.c1ParallaxX + 3.2) + Math.sin(t * 0.58) * 3.8;
    sim.c1HeadY = sim.headMouseY * (M.c1ParallaxY + 1.8) - 4.0 * sim.c1Breath + Math.cos(t * 0.48) * 1.2;
    sim.c1Roll = clamp(-sim.headMouseX * 0.024 + Math.sin(t * 0.52) * 0.020, -0.045, 0.045);

    sim.c2TorsoX = sim.headMouseX * M.c2ParallaxX + Math.sin(t * 0.42 + 1.2) * 1.8;
    sim.c2TorsoY = sim.headMouseY * M.c2ParallaxY + Math.cos(t * 0.38) * 0.8;
    sim.c2HeadX = sim.headMouseX * (M.c2ParallaxX + 2.0) + Math.sin(t * 0.44 + 1.0) * 2.2;
    sim.c2HeadY = sim.headMouseY * (M.c2ParallaxY + 1.1) - 3.2 * sim.c2Breath;
    sim.c2Roll = clamp(-sim.headMouseX * 0.016 + Math.sin(t * 0.40 + 0.8) * 0.015, -0.032, 0.032);

    // Occasional charming open/half peek expressions (resting state stays faithful to source closed eyes!)
    if (sim.c1PeekPhase < 0) { sim.c1PeekTimer -= dt; if (sim.c1PeekTimer <= 0) { triggerPeek(1); sim.c1PeekTimer = 6.5 + rand() * 5.0; } }
    if (sim.c2PeekPhase < 0) { sim.c2PeekTimer -= dt; if (sim.c2PeekTimer <= 0) { triggerPeek(2); sim.c2PeekTimer = 8.0 + rand() * 5.5; } }
    var p1 = stepPeek(sim.c1PeekPhase, dt, 0.90); sim.c1PeekPhase = p1.phase; sim.c1Peek = p1.val;
    var p2 = stepPeek(sim.c2PeekPhase, dt, 0.85); sim.c2PeekPhase = p2.phase; sim.c2Peek = p2.val;

    // Periodic cute cat-ear twitch
    if (sim.c2TwitchPhase < 0) { sim.c2TwitchTimer -= dt; if (sim.c2TwitchTimer <= 0) { sim.c2TwitchPhase = 0; sim.c2TwitchTimer = 3.2 + rand() * 3.8; } }
    if (sim.c2TwitchPhase >= 0) {
      sim.c2TwitchPhase += dt;
      if (sim.c2TwitchPhase >= 0.28) { sim.c2TwitchPhase = -1; sim.c2EarTwitch = 0; }
      else sim.c2EarTwitch = sim.c2TwitchPhase / 0.28;
    }

    sim.windGust = clamp(0.62 + 0.34 * Math.sin(t * 0.44) * Math.cos(t * 0.31 + 0.6), 0.20, 1.18);
    var wx = (Math.sin(t * 0.85) * 7.5 + Math.cos(t * 1.4) * 3.0) * sim.windGust * wAmt;
    stepSpring(sim.c1HairBackS, -sim.headMouseX * 8.0 + wx, -sim.headMouseY * 3.0, dt);
    stepSpring(sim.c2HairBackS, -sim.headMouseX * 6.0 + wx * 0.6, -sim.headMouseY * 2.5, dt);
    stepSpring(sim.c2TailS, -sim.headMouseX * 7.0 + Math.sin(t * 1.8) * 14.0 * wAmt, 0, dt);

    deformCurtains(meshes.curtains, sim, t);
    deformPlants(meshes.plants, sim, t);
    deformC1(meshes, sim, t);
    deformC2(meshes, sim, t);
  }

  var textures = null;
  function computeViewScale() {
    var va = fboW / fboH, ra = REF_W / REF_H, ov = RIG.overscan * sim.breathZoom;
    return va >= ra ? [ov, ov * (va / ra)] : [ov * (ra / va), ov];
  }
  function drawLayer(m, tex, alpha, vs) {
    uploadMesh(gl, m); gl.useProgram(progLayer);
    gl.uniform2f(gl.getUniformLocation(progLayer, "uRefSize"), REF_W, REF_H);
    gl.uniform2f(gl.getUniformLocation(progLayer, "uViewScale"), vs[0], vs[1]);
    gl.uniform1f(gl.getUniformLocation(progLayer, "uAlpha"), alpha);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(gl.getUniformLocation(progLayer, "uTex"), 0);
    gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.indexCount, gl.UNSIGNED_SHORT, 0);
  }
  function drawHair(m, tex, vs) {
    uploadMesh(gl, m); gl.useProgram(progHair);
    gl.uniform2f(gl.getUniformLocation(progHair, "uRefSize"), REF_W, REF_H);
    gl.uniform2f(gl.getUniformLocation(progHair, "uViewScale"), vs[0], vs[1]);
    gl.uniform1f(gl.getUniformLocation(progHair, "uTime"), sim.time);
    gl.uniform1f(gl.getUniformLocation(progHair, "uLightStrength"), settings.lighting);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(gl.getUniformLocation(progHair, "uTex"), 0);
    gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.indexCount, gl.UNSIGNED_SHORT, 0);
  }
  function drawHead(m, baseTex, altTex, blend, roi, vs) {
    uploadMesh(gl, m); gl.useProgram(progHead);
    gl.uniform2f(gl.getUniformLocation(progHead, "uRefSize"), REF_W, REF_H);
    gl.uniform2f(gl.getUniformLocation(progHead, "uViewScale"), vs[0], vs[1]);
    gl.uniform1f(gl.getUniformLocation(progHead, "uBlend"), blend);
    gl.uniform4f(gl.getUniformLocation(progHead, "uRoi"), roi[0]/REF_W, roi[1]/REF_H, roi[2]/REF_W, roi[3]/REF_H);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, baseTex); gl.uniform1i(gl.getUniformLocation(progHead, "uBase"), 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, altTex); gl.uniform1i(gl.getUniformLocation(progHead, "uAlt"), 1);
    gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.indexCount, gl.UNSIGNED_SHORT, 0);
  }
  function drawParticles(prog, tex, count, vs) {
    if (count <= 0) return;
    gl.useProgram(prog);
    gl.uniform2f(gl.getUniformLocation(prog, "uRefSize"), REF_W, REF_H);
    gl.uniform2f(gl.getUniformLocation(prog, "uViewScale"), vs[0], vs[1]);
    if (tex) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(gl.getUniformLocation(prog, "uAtlas"), 0); }
    gl.bindBuffer(gl.ARRAY_BUFFER, pIVBO); gl.bufferSubData(gl.ARRAY_BUFFER, 0, instData.subarray(0, count * 8));
    gl.bindVertexArray(pVAO); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count);
  }

  function renderFrame(dtStep) {
    if (!textures) return;
    ensureSize(); var vs = computeViewScale();
    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFBO); gl.viewport(0, 0, fboW, fboH); gl.disable(gl.BLEND);
    gl.useProgram(progBG);
    gl.uniform2f(gl.getUniformLocation(progBG, "uViewScale"), vs[0], vs[1]);
    gl.uniform2f(gl.getUniformLocation(progBG, "uCamOffsetUV"), sim.camPxX/REF_W, sim.camPxY/REF_H);
    gl.uniform2f(gl.getUniformLocation(progBG, "uDepthDispUV"), (sim.camMouseX*M.bgDepthDispX)/REF_W, (sim.camMouseY*M.bgDepthDispY)/REF_H);
    gl.uniform1f(gl.getUniformLocation(progBG, "uTime"), sim.time);
    gl.uniform1f(gl.getUniformLocation(progBG, "uLightStrength"), settings.lighting);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, textures.bgClean); gl.uniform1i(gl.getUniformLocation(progBG, "uBgTex"), 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, textures.bgDepth); gl.uniform1i(gl.getUniformLocation(progBG, "uDepthTex"), 1);
    gl.bindVertexArray(quadVAO); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    drawLayer(meshes.curtains, textures.curtains, 1.0, vs);
    drawLayer(meshes.plants, textures.plants, 1.0, vs);

    // c2 (purple catgirl on bed, midground)
    drawLayer(meshes.c2Tail, textures.c2Tail, 1.0, vs);
    drawHair(meshes.c2HairBack, textures.c2HairBack, vs);
    drawLayer(meshes.c2Body, textures.c2Body, 1.0, vs);
    drawLayer(meshes.c2Ears, textures.c2Ears, 1.0, vs);
    drawHead(meshes.c2Head, textures.c2HeadBase, textures.c2HeadPeek, sim.c2Peek, [998, 330, 1146, 412], vs);
    drawHair(meshes.c2HairFront, textures.c2HairFront, vs);
    drawLayer(meshes.c2TempleArm, textures.c2TempleArm, 1.0, vs);

    // c1 (blonde lecturing girl, foreground)
    drawHair(meshes.c1HairBack, textures.c1HairBack, vs);
    drawLayer(meshes.c1Body, textures.c1Body, 1.0, vs);
    drawLayer(meshes.c1PointArm, textures.c1PointArm, 1.0, vs);
    drawHead(meshes.c1Head, textures.c1HeadBase, textures.c1HeadPeek, sim.c1Peek, [446, 128, 590, 212], vs);
    drawHair(meshes.c1HairFront, textures.c1HairFront, vs);

    // Warm sunlit morning motes (face-avoided) & soft petals
    var dCount = Math.min(Math.round(particles.dust.length * clamp(settings.particles, 0, 1.5)), MAX_INST);
    var dn = 0;
    for (var i = 0; i < dCount; i++) {
      var d = particles.dust[i];
      d.x += d.vx * dtStep; d.y += (d.vy + Math.sin(sim.time * 0.7 + d.phase) * 3.0) * dtStep;
      if (d.x > REF_W + 20) d.x = -20; if (d.y > REF_H + 20) d.y = -20; if (d.y < -20) d.y = REF_H + 20;
      var pxD = d.x + sim.headMouseX * M.fgDustParallaxX * d.parallax, pyD = d.y + sim.headMouseY * M.fgDustParallaxY * d.parallax;
      var tw = (0.45 + 0.55 * Math.sin(sim.time * 1.4 + d.phase));
      tw *= smoothstep(0.65, 1.25, Math.hypot((pxD - 512) / 140, (pyD - 172) / 120));
      tw *= smoothstep(0.65, 1.25, Math.hypot((pxD - 1072) / 140, (pyD - 345) / 120));
      var off = dn * 8; instData[off]=pxD; instData[off+1]=pyD; instData[off+2]=d.size; instData[off+3]=d.size;
      instData[off+4]=0; instData[off+5]=0; instData[off+6]=d.alpha*tw; instData[off+7]=0; dn++;
    }
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE); drawParticles(progDust, null, dn, vs);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    var pCount = Math.min(Math.round(particles.petals.length * clamp(settings.particles, 0, 1.5)), MAX_INST);
    for (var j = 0; j < pCount; j++) {
      var p = particles.petals[j];
      p.x += (p.vx + Math.sin(sim.time * 0.7 + p.tumblePhase) * 6.0) * dtStep;
      p.y += (p.vy + Math.cos(sim.time * 0.6 + p.tumblePhase) * 4.0) * dtStep;
      p.angle += p.vAngle * dtStep;
      if (p.x > REF_W + 40) p.x = -40; if (p.y > REF_H + 40) { p.y = -40; p.x = (p.x + 260) % REF_W; }
      var pxP = p.x + sim.headMouseX * M.fgDustParallaxX * p.parallax, pyP = p.y + sim.headMouseY * M.fgDustParallaxY * p.parallax;
      var fade = smoothstep(0.65, 1.25, Math.hypot((pxP - 512) / 145, (pyP - 172) / 130))
               * smoothstep(0.65, 1.25, Math.hypot((pxP - 1072) / 145, (pyP - 345) / 130));
      var off2 = j * 8; instData[off2]=pxP; instData[off2+1]=pyP; instData[off2+2]=p.size; instData[off2+3]=p.size;
      instData[off2+4]=p.angle; instData[off2+5]=p.cell; instData[off2+6]=p.alpha*fade; instData[off2+7]=0;
    }
    drawParticles(progPetal, textures.morningAtlas, pCount, vs);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, fboW, fboH); gl.disable(gl.BLEND);
    gl.useProgram(progPost);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sceneTex); gl.uniform1i(gl.getUniformLocation(progPost, "uScene"), 0);
    gl.uniform2f(gl.getUniformLocation(progPost, "uTexel"), 1.0/fboW, 1.0/fboH);
    gl.uniform1f(gl.getUniformLocation(progPost, "uTime"), sim.time);
    gl.uniform1f(gl.getUniformLocation(progPost, "uLightStrength"), settings.lighting);
    gl.uniform1f(gl.getUniformLocation(progPost, "uCamMouseX"), sim.camMouseX);
    gl.bindVertexArray(quadVAO); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  window.addEventListener("mousemove", function (e) {
    if (isCaptureMode) return;
    sim.targetMouseX = clamp((e.clientX / Math.max(window.innerWidth, 1)) * 2.0 - 1.0, -1.0, 1.0);
    sim.targetMouseY = clamp((e.clientY / Math.max(window.innerHeight, 1)) * 2.0 - 1.0, -1.0, 1.0);
  });
  window.addEventListener("mouseleave", function () { if (!isCaptureMode) { sim.targetMouseX = 0; sim.targetMouseY = 0; } });
  window.wallpaperPropertyListener = {
    applyUserProperties: function (props) {
      if (props.parallax) settings.parallax = props.parallax.value / 100.0;
      if (props.particles) settings.particles = props.particles.value / 100.0;
      if (props.wind) settings.wind = props.wind.value / 100.0;
      if (props.lighting) settings.lighting = props.lighting.value / 100.0;
      if (props.fpslimit) settings.fpsLimit = parseInt(props.fpslimit.value, 10) || 60;
    }
  };
  var isPaused = false;
  document.addEventListener("visibilitychange", function () { isPaused = document.hidden; });

  var readyResolve;
  if (isCaptureMode) {
    global.__captureReady = new Promise(function (res) { readyResolve = res; });
    global.__captureStep = function (dt, mx, my, opts) {
      opts = opts || {};
      sim.targetMouseX = clamp(mx, -1, 1); sim.targetMouseY = clamp(my, -1, 1);
      if (opts.blink) { triggerPeek(1); triggerPeek(2); }
      stepSimulation(dt); renderFrame(dt); gl.finish();
    };
  }
  Promise.all(Object.keys(RIG.assets).map(function (k) {
    return loadTexture(gl, RIG.assets[k]).then(function (tex) { return [k, tex]; });
  })).then(function (pairs) {
    textures = {}; pairs.forEach(function (p) { textures[p[0]] = p[1]; });
    ensureSize(); stepSimulation(0.016); renderFrame(0.016); gl.finish();
    if (isCaptureMode) { readyResolve(true); return; }
    var lastTime = performance.now(), accum = 0;
    function loop(now) {
      requestAnimationFrame(loop);
      if (isPaused) { lastTime = now; return; }
      var el = (now - lastTime) / 1000.0; lastTime = now;
      if (el <= 0 || el > 0.25) el = 1/60;
      accum += el; if (accum + 0.001 < 1.0 / Math.max(settings.fpsLimit, 15)) return;
      var sd = Math.min(accum, 0.05); accum = 0;
      stepSimulation(sd); renderFrame(sd);
    }
    requestAnimationFrame(loop);
  }).catch(function (err) { console.error("Init failed:", err); });
})(window);
