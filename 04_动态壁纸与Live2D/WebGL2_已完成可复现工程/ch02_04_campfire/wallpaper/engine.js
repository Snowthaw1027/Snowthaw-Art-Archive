(function (global) {
  "use strict";

  var RIG = global.WALLPAPER_RIG;
  var REF_W = RIG.width, REF_H = RIG.height;
  var settings = { parallax: 1.0, particles: 1.0, wind: 1.0, lighting: 1.0, fpsLimit: 60 };
  var isCaptureMode = /[?&]capture=1(?:&|$)/.test(window.location.search);

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function smoothstep(e0, e1, x) { var t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); }
  function mix(a, b, t) { return a + (b - a) * t; }
  function expAlpha(dt, tau) { return tau <= 0.0001 ? 1.0 : 1.0 - Math.exp(-dt / tau); }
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
    var bp = new Float32Array(vc * 2), dp = new Float32Array(vc * 2), uvs = new Float32Array(vc * 2), idx = 0;
    for (var r = 0; r <= rows; r++) {
      var py = y0 + (y1 - y0) * (r / rows);
      for (var c = 0; c <= cols; c++) {
        var px = x0 + (x1 - x0) * (c / cols);
        bp[idx*2]=px; bp[idx*2+1]=py; dp[idx*2]=px; dp[idx*2+1]=py;
        uvs[idx*2]=px/REF_W; uvs[idx*2+1]=py/REF_H; idx++;
      }
    }
    var indices = new Uint16Array(cols * rows * 6), ptr = 0;
    for (var r2 = 0; r2 < rows; r2++) for (var c2 = 0; c2 < cols; c2++) {
      var tl = r2*(cols+1)+c2, tr = tl+1, bl = tl+cols+1, br = bl+1;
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
      gl_Position = vec4(vec2((aPixelPos.x/uRefSize.x)*2.0-1.0, 1.0-(aPixelPos.y/uRefSize.y)*2.0) * uViewScale, 0.0, 1.0);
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
    uniform float uTime, uLightStrength, uFireFlicker;
    out vec4 fragColor;
    void main() {
      vec2 baseUV = vUV + uCamOffsetUV;
      float d = texture(uDepthTex, clamp(baseUV, 0.001, 0.999)).r;
      vec2 dispUV = baseUV - uDepthDispUV * d;
      vec3 col = texture(uBgTex, clamp(dispUV, 0.001, 0.999)).rgb;

      // Livelier campfire warm ground bounce near bottom-left
      vec2 fireD = (dispUV - vec2(0.09, 0.88)) * vec2(0.95, 1.3);
      float fGlow = exp(-dot(fireD, fireD) * 3.4) * (0.18 + 0.16 * uFireFlicker) * uLightStrength;
      col = 1.0 - (1.0 - col) * (1.0 - vec3(1.0, 0.54, 0.18) * fGlow);

      // Subtle glowing chalk monster chart shimmer on dirt ground
      float chartZone = smoothstep(0.26, 0.34, dispUV.x) * (1.0 - smoothstep(0.66, 0.75, dispUV.x))
                      * smoothstep(0.70, 0.78, dispUV.y) * (1.0 - smoothstep(0.95, 0.99, dispUV.y));
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      float chalkLine = smoothstep(0.62, 0.88, luma) * chartZone * (0.04 + 0.07 * uFireFlicker) * uLightStrength;
      col = 1.0 - (1.0 - col) * (1.0 - vec3(1.0, 0.86, 0.62) * chalkLine);

      // Moon soft cool halo top-right
      float moonDist = length((dispUV - vec2(0.886, 0.085)) * vec2(1.77, 1.0));
      float mGlow = exp(-moonDist * 4.5) * (0.12 + 0.025 * sin(uTime * 0.5)) * uLightStrength;
      col = 1.0 - (1.0 - col) * (1.0 - vec3(0.74, 0.85, 1.0) * mGlow);
      fragColor = vec4(col, 1.0);
    }`;

  var FS_LAYER = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uTex;
    uniform float uAlpha;
    out vec4 fragColor;
    void main() { vec4 c = texture(uTex, vUV); fragColor = vec4(c.rgb, c.a * uAlpha); }`;

  var FS_DUALLIT = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uTex;
    uniform float uFireFlicker, uLightStrength, uFireBias;
    out vec4 fragColor;
    void main() {
      vec4 c = texture(uTex, vUV);
      if (c.a < 0.002) { fragColor = vec4(c.rgb, 0.0); return; }
      float leftWarm = smoothstep(0.78, 0.14, vUV.x) * smoothstep(0.05, 0.88, vUV.y);
      float warmAmt = leftWarm * (0.135 * uFireFlicker) * uFireBias * uLightStrength;
      vec3 col = 1.0 - (1.0 - c.rgb) * (1.0 - vec3(1.0, 0.58, 0.22) * warmAmt);
      fragColor = vec4(col, c.a);
    }`;

  var FS_HEAD_2STATE = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uOpen, uClosed;
    uniform float uBlink;
    uniform vec4 uRoi;
    out vec4 fragColor;
    void main() {
      vec4 cO = texture(uOpen, vUV);
      if (cO.a < 0.002) { fragColor = vec4(cO.rgb, 0.0); return; }
      float rx = smoothstep(uRoi.x, uRoi.x + 0.008, vUV.x) * (1.0 - smoothstep(uRoi.z - 0.008, uRoi.z, vUV.x));
      float ry = smoothstep(uRoi.y, uRoi.y + 0.009, vUV.y) * (1.0 - smoothstep(uRoi.w - 0.009, uRoi.w, vUV.y));
      float w = step(0.5, uBlink) * rx * ry;
      fragColor = vec4(mix(cO.rgb, texture(uClosed, vUV).rgb, w), cO.a);
    }`;

  var VS_PARTICLE = `#version 300 es
    precision highp float;
    layout(location = 0) in vec2 aCorner;
    layout(location = 1) in vec2 aCenterPx;
    layout(location = 2) in vec4 aParams;
    layout(location = 3) in vec2 aStyle;
    uniform vec2 uRefSize, uViewScale;
    out vec2 vAtlasUV, vLocalUV;
    out float vAlpha, vKind;
    void main() {
      float c = cos(aParams.z), s = sin(aParams.z);
      vec2 sc = aCorner * aParams.xy;
      vec2 px = aCenterPx + vec2(sc.x*c - sc.y*s, sc.x*s + sc.y*c);
      gl_Position = vec4(vec2((px.x/uRefSize.x)*2.0-1.0, 1.0-(px.y/uRefSize.y)*2.0)*uViewScale, 0.0, 1.0);
      vec2 lu = vec2(aCorner.x+0.5, 0.5-aCorner.y);
      vLocalUV = lu;
      float cell = floor(aParams.w + 0.5);
      vAtlasUV = vec2((mod(cell, 4.0) + lu.x) * 0.25, (floor(cell / 4.0) + lu.y) * 0.5);
      vAlpha = aStyle.x; vKind = aStyle.y;
    }`;

  var FS_EMBER = `#version 300 es
    precision highp float;
    in vec2 vLocalUV; in float vAlpha, vKind;
    out vec4 fragColor;
    void main() {
      float d = length(vLocalUV - 0.5) * 2.0;
      float g = exp(-d * d * 4.5) * smoothstep(1.0, 0.15, d);
      vec3 col = vKind < 0.5 ? vec3(1.0, 0.62, 0.22) : (vKind < 1.5 ? vec3(0.55, 1.0, 0.68) : vec3(0.78, 0.88, 1.0));
      fragColor = vec4(col, g * vAlpha);
    }`;

  var FS_FLAME_WISP = `#version 300 es
    precision highp float;
    in vec2 vAtlasUV; in float vAlpha;
    uniform sampler2D uAtlas;
    out vec4 fragColor;
    void main() {
      vec4 c = texture(uAtlas, vAtlasUV);
      float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      float glow = smoothstep(0.18, 0.85, l) * c.a;
      fragColor = vec4(c.rgb * vec3(1.18, 0.92, 0.72), glow * vAlpha);
    }`;

  var FS_POST = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uScene;
    uniform vec2 uTexel;
    uniform float uTime, uLightStrength, uFireFlicker;
    out vec4 fragColor;
    float hash21(vec2 p) { vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
    void main() {
      vec2 sp = vec2(vUV.x, 1.0 - vUV.y);
      vec3 col = texture(uScene, vUV).rgb;
      vec2 o = uTexel * 4.5;
      vec3 bl = (texture(uScene, clamp(vUV+o, 0.001, 0.999)).rgb + texture(uScene, clamp(vUV-o, 0.001, 0.999)).rgb +
                 texture(uScene, clamp(vUV+vec2(o.x,-o.y), 0.001, 0.999)).rgb + texture(uScene, clamp(vUV+vec2(-o.x,o.y), 0.001, 0.999)).rgb)*0.25;
      float blL = dot(bl, vec3(0.299, 0.587, 0.114));
      col = 1.0 - (1.0 - col) * (1.0 - bl * smoothstep(0.68, 1.0, blL) * 0.11 * uLightStrength);

      // Soft warm campfire volumetric glow bottom-left
      vec2 fD = (sp - vec2(0.06, 0.90)) * vec2(1.0, 1.15);
      float fG = exp(-dot(fD, fD) * 2.1) * (0.12 + 0.13 * uFireFlicker) * uLightStrength;
      col = 1.0 - (1.0 - col) * (1.0 - vec3(1.0, 0.56, 0.20) * fG);

      // Tent lantern gentle warm aura top-left
      vec2 lD = (sp - vec2(0.11, 0.18)) * vec2(1.6, 1.5);
      float lG = exp(-dot(lD, lD) * 5.0) * (0.08 + 0.03 * sin(uTime * 3.1)) * uLightStrength;
      col = 1.0 - (1.0 - col) * (1.0 - vec3(1.0, 0.80, 0.42) * lG);

      // Emerald staff crystal soft pulse
      vec2 stD = (sp - vec2(0.745, 0.165)) * vec2(2.2, 2.0);
      float stG = exp(-dot(stD, stD) * 18.0) * (0.08 + 0.06 * sin(uTime * 1.9)) * uLightStrength;
      col = 1.0 - (1.0 - col) * (1.0 - vec3(0.45, 1.0, 0.65) * stG);

      col += (hash21(gl_FragCoord.xy + fract(uTime) * 37.0) - 0.5) / 255.0;
      fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }`;

  function guardEdges(bx, by, sx, sy, left, right, top, bottom) {
    if (left && bx < 100 && sx > 0) { var lg = smoothstep(0, 100, bx); sx = Math.min(sx * (0.3 + 0.7*lg), 14 + 22*lg); }
    if (right && bx > REF_W - 100 && sx < 0) { var rg = smoothstep(REF_W, REF_W - 100, bx); sx = Math.max(sx * (0.3 + 0.7*rg), -(14 + 22*rg)); }
    if (top && by < 55 && sy > 0) { var tg = smoothstep(0, 55, by); sy = Math.min(sy * (0.3 + 0.7*tg), 10 + 16*tg); }
    if (bottom && by > REF_H - 95 && sy < 0) { sy *= smoothstep(REF_H, REF_H - 95, by); }
    return [sx, sy];
  }

  function c1HeadT(bx, by, s) {
    var px = RIG.pivots.c1Neck[0], py = RIG.pivots.c1Neck[1];
    var c = Math.cos(s.c1Roll), sn = Math.sin(s.c1Roll), rx = bx - px, ry = by - py;
    return [rx*c - ry*sn + px + s.c1HeadX, rx*sn + ry*c + py + s.c1HeadY];
  }
  function c2HeadT(bx, by, s) {
    var px = RIG.pivots.c2Neck[0], py = RIG.pivots.c2Neck[1];
    var c = Math.cos(s.c2Roll), sn = Math.sin(s.c2Roll), rx = bx - px, ry = by - py;
    return [rx*c - ry*sn + px + s.c2HeadX, rx*sn + ry*c + py + s.c2HeadY];
  }

  function deformAll(meshes, s, t) {
    var wAmt = settings.wind;
    // Hanging lantern pendulum swing
    var m = meshes.lantern, b = m.basePos, o = m.defPos;
    var lx = RIG.pivots.lanternHook[0], ly = RIG.pivots.lanternHook[1];
    var lang = (Math.sin(t * 1.25) * 0.082 + Math.sin(t * 2.15) * 0.018) * (0.45 + 0.55 * wAmt);
    var lc = Math.cos(lang), ls = Math.sin(lang);
    for (var i = 0; i < m.vCount; i++) {
      var bx = b[i*2], by = b[i*2+1], rx = bx - lx, ry = by - ly;
      var sx = rx*lc - ry*ls + lx - bx - s.camPxX * 0.25;
      var sy = rx*ls + ry*lc + ly - by - s.camPxY * 0.25;
      var g = guardEdges(bx, by, sx, sy, false, false, true, false);
      o[i*2] = bx + g[0]; o[i*2+1] = by + g[1];
    }

    // c1 (blonde mage kneeling, firmly grounded)
    m = meshes.c1HairBack; b = m.basePos; o = m.defPos;
    for (i = 0; i < m.vCount; i++) {
      bx = b[i*2]; by = b[i*2+1];
      var d1 = Math.hypot(bx - RIG.pivots.c1Crown[0], by - RIG.pivots.c1Crown[1]);
      var hw = smoothstep(45, 420, d1) * smoothstep(665, 470, by);
      var waveX = Math.sin(t * 1.38 - d1 * 0.008) * 8.0 * hw * wAmt;
      o[i*2] = bx + s.c1TorsoX + waveX;
      o[i*2+1] = by + s.c1TorsoY + Math.cos(t * 1.25 - d1 * 0.008) * 2.2 * hw * wAmt;
    }
    m = meshes.c1Body; b = m.basePos; o = m.defPos;
    for (i = 0; i < m.vCount; i++) {
      bx = b[i*2]; by = b[i*2+1];
      var pin1 = smoothstep(690, 480, by);
      var nf1 = smoothstep(285, 225, by);
      var tipLock = (1.0 - smoothstep(45, 130, Math.hypot(bx - 758, by - 706)));
      var groundX = bx - s.camPxX * 0.92;
      var groundY = by - s.camPxY * 0.92;
      var bX = mix(bx + s.c1TorsoX * pin1 + (bx - 1080) * 0.008 * s.c1Breath * pin1, groundX, tipLock);
      var bY = mix(by + s.c1TorsoY * pin1 - 4.5 * s.c1Breath * pin1, groundY, tipLock);
      var ht1 = c1HeadT(bx, by, s);
      o[i*2] = mix(bX, ht1[0], nf1); o[i*2+1] = mix(bY, ht1[1], nf1);
    }
    m = meshes.c1Head; b = m.basePos; o = m.defPos;
    for (i = 0; i < m.vCount; i++) { ht1 = c1HeadT(b[i*2], b[i*2+1], s); o[i*2] = ht1[0]; o[i*2+1] = ht1[1]; }
    m = meshes.c1HairFront; b = m.basePos; o = m.defPos;
    for (i = 0; i < m.vCount; i++) {
      bx = b[i*2]; by = b[i*2+1]; ht1 = c1HeadT(bx, by, s);
      var tw1 = smoothstep(190, 430, by);
      o[i*2] = ht1[0] + Math.sin(t * 1.48 + bx * 0.02) * 3.8 * tw1 * wAmt; o[i*2+1] = ht1[1];
    }

    // c2 tail (fluffy purple tail behind slime)
    m = meshes.c2Tail; b = m.basePos; o = m.defPos;
    var tx = RIG.pivots.c2TailRoot[0], ty = RIG.pivots.c2TailRoot[1];
    var wag = Math.sin(t * 1.75 + 0.6) * 0.145;
    for (i = 0; i < m.vCount; i++) {
      bx = b[i*2]; by = b[i*2+1];
      var td = Math.hypot(bx - tx, by - ty), tw = smoothstep(25, 220, td);
      var ang = (wag + Math.sin(t * 1.75 - td * 0.012) * 0.055) * tw;
      var tc = Math.cos(ang), ts = Math.sin(ang), rtx = bx - tx, rty = by - ty;
      o[i*2] = rtx*tc - rty*ts + tx + s.c2TorsoX * 0.7;
      o[i*2+1] = rtx*ts + rty*tc + ty + s.c2TorsoY * 0.7;
    }

    // c2 (purple catgirl — RESTRAINED chin-hand coupling so palms stay glued to chin!)
    m = meshes.c2HairBack; b = m.basePos; o = m.defPos;
    for (i = 0; i < m.vCount; i++) {
      bx = b[i*2]; by = b[i*2+1];
      var d2 = Math.hypot(bx - RIG.pivots.c2Crown[0], by - RIG.pivots.c2Crown[1]);
      var hw2 = smoothstep(45, 360, d2) * smoothstep(570, 390, by);
      o[i*2] = bx + s.c2TorsoX + Math.sin(t * 1.32 - d2 * 0.009 + 1.0) * 7.2 * hw2 * wAmt;
      o[i*2+1] = by + s.c2TorsoY + Math.cos(t * 1.2 - d2 * 0.008) * 2.0 * hw2 * wAmt;
    }
    m = meshes.c2Body; b = m.basePos; o = m.defPos;
    for (i = 0; i < m.vCount; i++) {
      bx = b[i*2]; by = b[i*2+1];
      var pin2 = smoothstep(635, 445, by);
      // Hands sit around y=280..355: rigidly match head translation near top of hands!
      var handLock = smoothstep(375, 295, by);
      var bX2 = bx + s.c2TorsoX * pin2;
      var bY2 = by + s.c2TorsoY * pin2 - 3.6 * s.c2Breath * pin2;
      var ht2 = c2HeadT(bx, by, s);
      o[i*2] = mix(bX2, ht2[0], handLock); o[i*2+1] = mix(bY2, ht2[1], handLock);
    }
    m = meshes.c2Ears; b = m.basePos; o = m.defPos;
    var et = Math.sin(s.c2EarTwitch * Math.PI);
    for (i = 0; i < m.vCount; i++) {
      bx = b[i*2]; by = b[i*2+1]; ht2 = c2HeadT(bx, by, s);
      var lw = bx < 525 ? smoothstep(525, 435, bx) : 0;
      var rw = bx > 585 ? smoothstep(585, 640, bx) : 0;
      o[i*2] = ht2[0] + (rw - lw) * et * 2.8;
      o[i*2+1] = ht2[1] + (lw + rw) * et * 6.5;
    }
    m = meshes.c2Head; b = m.basePos; o = m.defPos;
    for (i = 0; i < m.vCount; i++) { ht2 = c2HeadT(b[i*2], b[i*2+1], s); o[i*2] = ht2[0]; o[i*2+1] = ht2[1]; }
    m = meshes.c2HairFront; b = m.basePos; o = m.defPos;
    for (i = 0; i < m.vCount; i++) {
      bx = b[i*2]; by = b[i*2+1]; ht2 = c2HeadT(bx, by, s);
      var tw2 = smoothstep(245, 435, by);
      o[i*2] = ht2[0] + Math.sin(t * 1.44 + bx * 0.02 + 0.8) * 3.8 * tw2 * wAmt; o[i*2+1] = ht2[1];
    }

    // c3 foreground blue slime (adorable gelatinous breathing squash & stretch!)
    m = meshes.slime; b = m.basePos; o = m.defPos;
    var sx0 = RIG.pivots.slimeBase[0], sy0 = RIG.pivots.slimeBase[1];
    var sq = Math.sin(t * 2.35) * 0.032 + Math.sin(t * 1.15) * 0.012;
    var scX = 1.0 + sq, scY = 1.0 - sq * 0.92;
    var tipWob = Math.sin(t * 2.35 - 0.8) * 4.5;
    for (i = 0; i < m.vCount; i++) {
      bx = b[i*2]; by = b[i*2+1];
      var hFrac = smoothstep(sy0, 465, by);
      var pxS = sx0 + (bx - sx0) * scX + tipWob * hFrac * hFrac + s.slimePxX;
      var pyS = sy0 + (by - sy0) * scY + s.slimePxY;
      o[i*2] = pxS; o[i*2+1] = pyS;
    }

    // Foreground campfire (logs/stones solid, flame tips lick & dance organically!)
    m = meshes.campfire; b = m.basePos; o = m.defPos;
    for (i = 0; i < m.vCount; i++) {
      bx = b[i*2]; by = b[i*2+1];
      var flameW = smoothstep(760, 548, by) * smoothstep(285, 65, Math.abs(bx - 130));
      var flX = (Math.sin(t * 8.4 + by * 0.065) * 11.5 + Math.cos(t * 12.6 + bx * 0.055) * 5.2) * flameW;
      var flY = (Math.sin(t * 9.8 + bx * 0.085) * 8.5) * flameW;
      var gF = guardEdges(bx, by, s.fgPxX + flX, s.fgPxY + flY, true, false, false, true);
      o[i*2] = bx + gF[0]; o[i*2+1] = by + gF[1];
    }

    // Foreground right props (book, moss rocks, flowers)
    m = meshes.rightProps; b = m.basePos; o = m.defPos;
    for (i = 0; i < m.vCount; i++) {
      bx = b[i*2]; by = b[i*2+1];
      var gR = guardEdges(bx, by, s.fgPxX, s.fgPxY, false, true, false, true);
      o[i*2] = bx + gR[0]; o[i*2+1] = by + gR[1];
    }
  }

  function initParticles() {
    var rand = mulberry32(773311);
    var embers = [];
    for (var i = 0; i < 72; i++) {
      embers.push({
        x: 18 + rand() * 290, y: 380 + rand() * 440,
        vx: 16 + rand() * 34, vy: -46 - rand() * 62,
        size: 6.0 + rand() * 11.5, phase: rand() * Math.PI * 2,
        alpha: 0.65 + rand() * 0.35, kind: 0, parallax: 0.75 + rand() * 0.35
      });
    }
    var magic = [];
    for (var j = 0; j < 18; j++) {
      magic.push({
        x: 1050 + rand() * 200, y: 80 + rand() * 210,
        vx: -6 + rand() * 12, vy: -12 - rand() * 18,
        size: 5 + rand() * 8, phase: rand() * Math.PI * 2,
        alpha: 0.36 + rand() * 0.42, kind: 1, parallax: 0.25 + rand() * 0.25
      });
    }
    var moonDust = [];
    for (var k = 0; k < 28; k++) {
      moonDust.push({
        x: rand() * REF_W, y: rand() * REF_H * 0.55,
        vx: 3 + rand() * 5, vy: -1 + rand() * 3,
        size: 3.5 + rand() * 5.5, phase: rand() * Math.PI * 2,
        alpha: 0.24 + rand() * 0.36, kind: 2, parallax: 0.12 + rand() * 0.18
      });
    }
    var wisps = [];
    for (var w = 0; w < 9; w++) {
      wisps.push({
        x: 45 + rand() * 165, y: 610 + rand() * 115,
        vy: -42 - rand() * 32, size: 52 + rand() * 44,
        phase: rand() * Math.PI * 2, cell: w % 4, alpha: 0.45 + rand() * 0.32
      });
    }
    return { embers: embers, magic: magic, moonDust: moonDust, wisps: wisps };
  }

  var canvas = document.getElementById("glcanvas");
  var gl = canvas.getContext("webgl2", {
    alpha: false, antialias: true, depth: false, stencil: false,
    powerPreference: "high-performance", preserveDrawingBuffer: isCaptureMode
  });
  if (!gl) { console.error("WebGL2 unsupported"); return; }

  var quadVBO = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quadVBO);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
  var quadVAO = gl.createVertexArray(); gl.bindVertexArray(quadVAO);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);

  var MAX_INST = 128, instData = new Float32Array(MAX_INST * 8);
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
  var progDual = createProgram(gl, VS_MESH, FS_DUALLIT);
  var progHead = createProgram(gl, VS_MESH, FS_HEAD_2STATE);
  var progEmber = createProgram(gl, VS_PARTICLE, FS_EMBER);
  var progWisp = createProgram(gl, VS_PARTICLE, FS_FLAME_WISP);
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

  var rand = mulberry32(335577), particles = initParticles(), M = RIG.motion;
  var sim = {
    time: 0, targetMouseX: 0, targetMouseY: 0, headMouseX: 0, headMouseY: 0, camMouseX: 0, camMouseY: 0,
    camPxX: 0, camPxY: 0, breathZoom: 1.0, fireFlicker: 0.5,
    c1Breath: 0, c1TorsoX: 0, c1TorsoY: 0, c1HeadX: 0, c1HeadY: 0, c1Roll: 0, c1Blink: 0,
    c2Breath: 0, c2TorsoX: 0, c2TorsoY: 0, c2HeadX: 0, c2HeadY: 0, c2Roll: 0, c2Blink: 0,
    slimePxX: 0, slimePxY: 0, slimeBlink: 0, fgPxX: 0, fgPxY: 0,
    c1BP: -1, c1BT: 4.6, c2BP: -1, c2BT: 2.8, sBP: -1, sBT: 3.4,
    c2TP: -1, c2TT: 3.1, c2EarTwitch: 0
  };

  function stepBlink(phase, dt) {
    if (phase < 0) return { p: -1, v: 0 };
    phase += dt;
    var c = 0.055, h = 0.15, o = 0.065, tot = c + h + o;
    if (phase >= tot) return { p: -1, v: 0 };
    if (phase < c) return { p: phase, v: smoothstep(0, c, phase) };
    if (phase < c + h) return { p: phase, v: 1 };
    return { p: phase, v: 1 - smoothstep(c + h, tot, phase) };
  }

  function stepSimulation(dt) {
    dt = clamp(dt, 0.0001, 0.05); sim.time += dt;
    var t = sim.time, pAmt = settings.parallax;
    var mx = sim.targetMouseX * pAmt, my = sim.targetMouseY * pAmt;
    sim.headMouseX += (mx - sim.headMouseX) * expAlpha(dt, M.tauHead);
    sim.headMouseY += (my - sim.headMouseY) * expAlpha(dt, M.tauHead);
    sim.camMouseX += (mx - sim.camMouseX) * expAlpha(dt, M.tauCamera);
    sim.camMouseY += (my - sim.camMouseY) * expAlpha(dt, M.tauCamera);

    sim.breathZoom = 1.0 + 0.0022 * Math.sin(t * 0.34);
    sim.fireFlicker = clamp(0.5 + 0.25*Math.sin(t*7.3) + 0.16*Math.sin(t*13.1) + 0.12*Math.cos(t*4.7), 0, 1);

    sim.c1Breath = 0.5 - 0.5 * Math.cos(t * 1.32);
    sim.c2Breath = 0.5 - 0.5 * Math.cos(t * 1.46 + 1.1);

    sim.camPxX = sim.camMouseX * M.bgParallaxX + Math.sin(t * 0.28) * 4.5;
    sim.camPxY = sim.camMouseY * M.bgParallaxY + Math.cos(t * 0.24) * 2.2;
    sim.c1TorsoX = sim.headMouseX * M.c1ParallaxX + Math.sin(t * 0.48) * 1.5;
    sim.c1TorsoY = sim.headMouseY * M.c1ParallaxY;
    sim.c1HeadX = sim.c1TorsoX + sim.headMouseX * 2.2;
    sim.c1HeadY = sim.c1TorsoY - 3.6 * sim.c1Breath;
    sim.c1Roll = clamp(-sim.headMouseX * 0.018 + Math.sin(t * 0.45) * 0.014, -0.032, 0.032);

    sim.c2TorsoX = sim.headMouseX * M.c2ParallaxX + Math.sin(t * 0.44 + 0.9) * 1.4;
    sim.c2TorsoY = sim.headMouseY * M.c2ParallaxY;
    // Tightly coupled chin-hand listening bob so palms stay glued to cheeks!
    sim.c2HeadX = sim.c2TorsoX + sim.headMouseX * 0.8;
    sim.c2HeadY = sim.c2TorsoY - 3.2 * sim.c2Breath;
    sim.c2Roll = clamp(-sim.headMouseX * 0.008 + Math.sin(t * 0.50 + 0.5) * 0.009, -0.016, 0.016);

    sim.slimePxX = sim.headMouseX * M.slimeParallaxX;
    sim.slimePxY = sim.headMouseY * M.slimeParallaxY;
    sim.fgPxX = sim.headMouseX * M.fgParallaxX;
    sim.fgPxY = sim.headMouseY * M.fgParallaxY;

    if (sim.c1BP < 0) { sim.c1BT -= dt; if (sim.c1BT <= 0) { sim.c1BP = 0; sim.c1BT = 4.2 + rand()*3.0; } }
    if (sim.c2BP < 0) { sim.c2BT -= dt; if (sim.c2BT <= 0) { sim.c2BP = 0; sim.c2BT = 4.8 + rand()*3.2; } }
    if (sim.sBP < 0)  { sim.sBT  -= dt; if (sim.sBT  <= 0) { sim.sBP  = 0; sim.sBT  = 3.4 + rand()*2.8; } }
    var b1 = stepBlink(sim.c1BP, dt); sim.c1BP = b1.p; sim.c1Blink = b1.v;
    var b2 = stepBlink(sim.c2BP, dt); sim.c2BP = b2.p; sim.c2Blink = b2.v;
    var bs = stepBlink(sim.sBP, dt);  sim.sBP  = bs.p; sim.slimeBlink = bs.v;

    if (sim.c2TP < 0) { sim.c2TT -= dt; if (sim.c2TT <= 0) { sim.c2TP = 0; sim.c2TT = 3.5 + rand()*3.5; } }
    if (sim.c2TP >= 0) { sim.c2TP += dt; if (sim.c2TP >= 0.28) { sim.c2TP = -1; sim.c2EarTwitch = 0; } else sim.c2EarTwitch = sim.c2TP / 0.28; }

    deformAll(meshes, sim, t);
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
  function drawDual(m, tex, fireBias, vs) {
    uploadMesh(gl, m); gl.useProgram(progDual);
    gl.uniform2f(gl.getUniformLocation(progDual, "uRefSize"), REF_W, REF_H);
    gl.uniform2f(gl.getUniformLocation(progDual, "uViewScale"), vs[0], vs[1]);
    gl.uniform1f(gl.getUniformLocation(progDual, "uFireFlicker"), sim.fireFlicker);
    gl.uniform1f(gl.getUniformLocation(progDual, "uLightStrength"), settings.lighting);
    gl.uniform1f(gl.getUniformLocation(progDual, "uFireBias"), fireBias);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(gl.getUniformLocation(progDual, "uTex"), 0);
    gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.indexCount, gl.UNSIGNED_SHORT, 0);
  }
  function drawHead(m, oTex, cTex, blink, roi, vs) {
    uploadMesh(gl, m); gl.useProgram(progHead);
    gl.uniform2f(gl.getUniformLocation(progHead, "uRefSize"), REF_W, REF_H);
    gl.uniform2f(gl.getUniformLocation(progHead, "uViewScale"), vs[0], vs[1]);
    gl.uniform1f(gl.getUniformLocation(progHead, "uBlink"), blink);
    gl.uniform4f(gl.getUniformLocation(progHead, "uRoi"), roi[0]/REF_W, roi[1]/REF_H, roi[2]/REF_W, roi[3]/REF_H);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, oTex); gl.uniform1i(gl.getUniformLocation(progHead, "uOpen"), 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, cTex); gl.uniform1i(gl.getUniformLocation(progHead, "uClosed"), 1);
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
    gl.uniform1f(gl.getUniformLocation(progBG, "uFireFlicker"), sim.fireFlicker);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, textures.bgClean); gl.uniform1i(gl.getUniformLocation(progBG, "uBgTex"), 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, textures.bgDepth); gl.uniform1i(gl.getUniformLocation(progBG, "uDepthTex"), 1);
    gl.bindVertexArray(quadVAO); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    drawLayer(meshes.lantern, textures.lantern, 1.0, vs);

    // c1 (blonde mage)
    drawDual(meshes.c1HairBack, textures.c1HairBack, 0.9, vs);
    drawDual(meshes.c1Body, textures.c1Body, 0.85, vs);
    drawHead(meshes.c1Head, textures.c1HeadOpen, textures.c1HeadClosed, sim.c1Blink, [890, 156, 1045, 236], vs);
    drawDual(meshes.c1HairFront, textures.c1HairFront, 0.8, vs);

    // c2 (purple catgirl + tail behind slime)
    drawDual(meshes.c2Tail, textures.c2Tail, 1.15, vs);
    drawDual(meshes.c2HairBack, textures.c2HairBack, 1.05, vs);
    drawDual(meshes.c2Body, textures.c2Body, 1.1, vs);
    drawDual(meshes.c2Ears, textures.c2Ears, 0.8, vs);
    drawHead(meshes.c2Head, textures.c2HeadOpen, textures.c2HeadClosed, sim.c2Blink, [510, 210, 642, 295], vs);
    drawDual(meshes.c2HairFront, textures.c2HairFront, 0.9, vs);

    // c3 (blue slime mascot with blink + firelight rim)
    drawHead(meshes.slime, textures.slimeOpen, textures.slimeBlink, sim.slimeBlink, [275, 565, 435, 665], vs);

    // Foreground campfire & props
    drawLayer(meshes.campfire, textures.campfire, 1.0, vs);
    drawLayer(meshes.rightProps, textures.rightProps, 1.0, vs);

    // Additive flame wisps & embers + emerald staff crystal motes + moon dust
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    var pScale = clamp(settings.particles, 0, 1.5);
    var wn = Math.min(particles.wisps.length, Math.round(particles.wisps.length * pScale));
    for (var w = 0; w < wn; w++) {
      var wp = particles.wisps[w];
      wp.y += wp.vy * dtStep;
      if (wp.y < 515) { wp.y = 710; wp.x = 65 + ((w * 37) % 120); }
      var life = smoothstep(715, 670, wp.y) * smoothstep(515, 585, wp.y);
      var off = w * 8;
      instData[off]=wp.x + Math.sin(sim.time*4.5 + wp.phase)*8 + sim.fgPxX; instData[off+1]=wp.y + sim.fgPxY;
      instData[off+2]=wp.size * (0.75 + 0.25*life); instData[off+3]=wp.size * 1.15;
      instData[off+4]=Math.sin(sim.time*3.2+wp.phase)*0.22; instData[off+5]=wp.cell;
      instData[off+6]=wp.alpha * life * (0.7 + 0.3*sim.fireFlicker); instData[off+7]=0;
    }
    drawParticles(progWisp, textures.fireAtlas, wn, vs);

    var nOut = 0;
    function pushList(list, mult, faceAvoid) {
      var lim = Math.round(list.length * mult);
      for (var i = 0; i < lim && nOut < MAX_INST; i++) {
        var p = list[i];
        p.x += (p.vx + Math.sin(sim.time * 2.1 + p.phase) * (p.kind === 0 ? 18 : 6)) * dtStep;
        p.y += (p.vy + Math.cos(sim.time * 1.4 + p.phase) * (p.kind === 0 ? 6 : 3)) * dtStep;
        if (p.kind === 0) { if (p.y < 180 || p.x > 520) { p.x = 25 + ((i * 29) % 210); p.y = 720 + ((i * 19) % 110); } }
        else if (p.kind === 1) { if (p.y < 40) { p.y = 240; p.x = 1070 + ((i * 31) % 140); } }
        else { if (p.x > REF_W + 20) p.x = -20; }
        var pxD = p.x + sim.headMouseX * 14 * p.parallax, pyD = p.y + sim.headMouseY * 8 * p.parallax;
        var a = p.alpha * (0.45 + 0.55 * Math.sin(sim.time * (p.kind === 0 ? 5.2 : 1.8) + p.phase));
        if (p.kind === 0) a *= smoothstep(180, 320, p.y);
        if (faceAvoid) {
          a *= smoothstep(0.65, 1.25, Math.hypot((pxD - 980) / 115, (pyD - 185) / 110));
          a *= smoothstep(0.65, 1.25, Math.hypot((pxD - 575) / 100, (pyD - 255) / 95));
        }
        var o2 = nOut * 8;
        instData[o2]=pxD; instData[o2+1]=pyD; instData[o2+2]=p.size; instData[o2+3]=p.size;
        instData[o2+4]=0; instData[o2+5]=0; instData[o2+6]=a; instData[o2+7]=p.kind;
        nOut++;
      }
    }
    pushList(particles.embers, pScale, true);
    pushList(particles.magic, pScale, true);
    pushList(particles.moonDust, pScale, false);
    drawParticles(progEmber, null, nOut, vs);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, fboW, fboH); gl.disable(gl.BLEND);
    gl.useProgram(progPost);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sceneTex); gl.uniform1i(gl.getUniformLocation(progPost, "uScene"), 0);
    gl.uniform2f(gl.getUniformLocation(progPost, "uTexel"), 1.0/fboW, 1.0/fboH);
    gl.uniform1f(gl.getUniformLocation(progPost, "uTime"), sim.time);
    gl.uniform1f(gl.getUniformLocation(progPost, "uLightStrength"), settings.lighting);
    gl.uniform1f(gl.getUniformLocation(progPost, "uFireFlicker"), sim.fireFlicker);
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
      if (opts.blink) { sim.c1BP = 0; }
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
