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
  function createBackgroundSource(gl, cfg, staticBgTex) {
    cfg = cfg || {};
    var videoEl = null, videoTex = null, videoReady = false, lastVT = -1;
    function detachVideo() {
      if (videoEl) { try { videoEl.pause(); videoEl.removeAttribute("src"); videoEl.load(); } catch (e) {} videoEl = null; }
      videoReady = false; lastVT = -1;
    }
    function attachVideo(src, opts) {
      opts = opts || {}; detachVideo(); if (!src) return;
      if (!videoTex) {
        videoTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, videoTex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      }
      var v = document.createElement("video");
      v.muted = true; v.loop = true; v.playsInline = true; v.playbackRate = opts.playbackRate || 1.0;
      if (window.location.protocol !== "file:") v.crossOrigin = "anonymous";
      v.addEventListener("canplay", function () { videoReady = true; var p = v.play(); if (p && p.catch) p.catch(function () {}); });
      v.addEventListener("error", function () { videoReady = false; });
      v.src = src; videoEl = v;
    }
    if (cfg.enabled && cfg.src) attachVideo(cfg.src, cfg);
    return {
      update: function () {
        if (!videoEl || !videoReady || videoEl.readyState < 2) return;
        if (videoEl.currentTime !== lastVT) {
          lastVT = videoEl.currentTime; gl.bindTexture(gl.TEXTURE_2D, videoTex);
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, videoEl);
        }
      },
      getTexture: function () { return (videoEl && videoReady && videoTex && lastVT >= 0) ? videoTex : staticBgTex; },
      attachVideo: attachVideo, detachVideo: detachVideo,
      isVideoActive: function () { return !!(videoEl && videoReady && lastVT >= 0); }
    };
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
      gl_Position = vec4(vec2((aPixelPos.x/uRefSize.x)*2.0-1.0, 1.0-(aPixelPos.y/uRefSize.y)*2.0)*uViewScale, 0.0, 1.0);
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

  // Custom sunset background shader with masked dual-octave river water ripples + golden sun sparkle!
  var FS_BG_WATER = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uBgTex, uDepthTex, uWaterMask;
    uniform vec2 uCamOffsetUV, uDepthDispUV;
    uniform float uTime, uWindStrength, uLightStrength, uUseDepth;
    out vec4 fragColor;
    void main() {
      vec2 baseUV = vUV + uCamOffsetUV;
      float d = texture(uDepthTex, clamp(baseUV, 0.001, 0.999)).r;
      vec2 dispUV = baseUV - uDepthDispUV * (d * uUseDepth);

      float wMask = texture(uWaterMask, clamp(dispUV, 0.001, 0.999)).r;
      float wInner = pow(smoothstep(0.18, 0.88, wMask), 1.6);
      vec2 waterUV = dispUV;
      float shimmer = 0.0;
      if (wInner > 0.01) {
        float wf = 0.65 + 0.45 * uWindStrength;
        float distShore = smoothstep(0.70, 0.92, dispUV.y);
        float w1 = sin(dispUV.y * 145.0 - uTime * 3.0 + dispUV.x * 24.0) * 0.0040;
        float w2 = cos(dispUV.y * 235.0 - uTime * 4.2 - dispUV.x * 38.0) * 0.0022;
        waterUV += vec2((w1 + w2) * (0.45 + 0.90 * distShore) * wf, 0.0) * wInner;
        // Rich honey-gold sunset shimmer strictly inside inner water
        float sunAlign = exp(-pow((dispUV.x - 0.825) * 9.0, 2.0));
        float sparkWave = pow(max(0.0, sin(dispUV.y * 180.0 - uTime * 3.4 + sin(dispUV.x * 60.0) * 1.5)), 4.0);
        float spark2 = pow(max(0.0, cos(dispUV.y * 265.0 + uTime * 3.0 - dispUV.x * 48.0)), 6.0);
        shimmer = wInner * (sunAlign * (0.16 + 0.30 * sparkWave) + 0.08 * spark2) * uLightStrength;
      }

      vec3 col = texture(uBgTex, clamp(waterUV, 0.001, 0.999)).rgb;
      // Rich warm golden reflection without milky white blowout
      col = mix(col, vec3(1.0, 0.80, 0.32), clamp(shimmer * 0.72, 0.0, 0.65));

      // Gentle setting sun warmth (amber-gold, zero pale wash)
      vec2 sD = (dispUV - vec2(0.825, 0.455)) * vec2(1.5, 1.25);
      float sunBreath = exp(-dot(sD, sD) * 5.8) * (0.08 + 0.04 * sin(uTime * 0.75)) * uLightStrength;
      col = mix(col, vec3(1.0, 0.76, 0.28), clamp(sunBreath, 0.0, 0.22));
      fragColor = vec4(col, 1.0);
    }`;

  var FS_LAYER = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uTex;
    uniform float uAlpha;
    out vec4 fragColor;
    void main() { vec4 c = texture(uTex, vUV); fragColor = vec4(c.rgb, c.a * uAlpha); }`;

  // Spirit girl ethereal golden rim dissolution shader (faithful to original sunset CG!)
  var FS_SPIRIT = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uTex;
    uniform float uTime, uLightStrength, uAlpha;
    out vec4 fragColor;
    void main() {
      vec4 c = texture(uTex, vUV);
      if (c.a < 0.002) { fragColor = vec4(c.rgb, 0.0); return; }
      float rightEdge = smoothstep(0.55, 0.69, vUV.x);
      float footFade = smoothstep(0.72, 0.98, vUV.y);
      float pulse = 0.72 + 0.28 * sin(uTime * 1.85 - vUV.y * 5.8);
      // Rich warm honey-gold rim matching original CG (not pale white)
      float rim = (rightEdge * 0.34 + footFade * 0.14) * pulse * uLightStrength;
      vec3 col = mix(c.rgb, vec3(1.0, 0.76, 0.24), clamp(rim * 0.68, 0.0, 0.52));
      float aOut = c.a * uAlpha * (1.0 - rightEdge * 0.14 * pulse);
      fragColor = vec4(col, aOut);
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
      float rx = smoothstep(uRoi.x, uRoi.x + 0.006, vUV.x) * (1.0 - smoothstep(uRoi.z - 0.006, uRoi.z, vUV.x));
      float ry = smoothstep(uRoi.y, uRoi.y + 0.007, vUV.y) * (1.0 - smoothstep(uRoi.w - 0.007, uRoi.w, vUV.y));
      float w = clamp(uBlink, 0.0, 1.0) * rx * ry;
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

  var FS_GOLD_SPARK = `#version 300 es
    precision highp float;
    in vec2 vLocalUV; in float vAlpha, vKind;
    out vec4 fragColor;
    void main() {
      vec2 p = (vLocalUV - 0.5) * 2.0;
      float g;
      if (vKind < 0.5) {
        // Tapered golden farewell petal (rich amber edge + bright honey core, never blown-out white)
        float taper = 1.0 + p.x * 0.35;
        float d = length(vec2(p.x, p.y * 2.1 * taper));
        g = smoothstep(1.0, 0.28, d);
      } else {
        // Crisp warm golden diamond starlight glint
        float d = length(p);
        float cross = exp(-abs(p.x)*6.0)*exp(-abs(p.y)*1.7) + exp(-abs(p.y)*6.0)*exp(-abs(p.x)*1.7);
        g = clamp(exp(-d*d*5.2) + cross * 0.68, 0.0, 1.0);
      }
      vec3 col = mix(vec3(1.0, 0.68, 0.16), vec3(1.0, 0.90, 0.44), smoothstep(0.35, 0.95, g));
      fragColor = vec4(col, g * vAlpha);
    }`;

  var FS_ATLAS_GLOW = `#version 300 es
    precision highp float;
    in vec2 vAtlasUV; in float vAlpha;
    uniform sampler2D uAtlas;
    out vec4 fragColor;
    void main() {
      vec4 c = texture(uAtlas, vAtlasUV);
      float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      fragColor = vec4(mix(vec3(1.0, 0.66, 0.16), vec3(1.0, 0.88, 0.42), l), smoothstep(0.24, 0.82, l) * c.a * vAlpha);
    }`;

  var FS_POST = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uScene;
    uniform vec2 uTexel;
    uniform float uTime, uLightStrength, uCamMouseX;
    out vec4 fragColor;
    float hash21(vec2 p) { vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
    void main() {
      vec2 sp = vec2(vUV.x, 1.0 - vUV.y);
      vec3 col = texture(uScene, vUV).rgb;
      vec2 o = uTexel * 4.5;
      vec3 bl = (texture(uScene, clamp(vUV+o, 0.001, 0.999)).rgb + texture(uScene, clamp(vUV-o, 0.001, 0.999)).rgb +
                 texture(uScene, clamp(vUV+vec2(o.x,-o.y), 0.001, 0.999)).rgb + texture(uScene, clamp(vUV+vec2(-o.x,o.y), 0.001, 0.999)).rgb)*0.25;
      // Restore rich amber-on-violet sunset depth (no milky screen-blend washout!)
      col = clamp((col - 0.5) * 1.11 + 0.485, 0.0, 1.0);
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      col = clamp(mix(vec3(luma), col, 1.12), 0.0, 1.0);

      // Vivid breathing amber-gold radial sunset shafts from horizon sun (0.825, 0.455)
      vec2 sunPos = vec2(0.825 - uCamMouseX * 0.012, 0.455);
      vec2 d = (sp - sunPos) * vec2(1.0, 0.72);
      float r = length(d);
      float ang = atan(d.y, d.x);
      float rays = 0.5 + 0.5 * sin(ang * 13.0 + sin(uTime * 0.45) * 0.55 + uTime * 0.12);
      rays = pow(rays, 2.2) * exp(-r * 1.85) * smoothstep(0.02, 0.12, r);
      float f1 = smoothstep(0.06, 0.15, length((sp - vec2(0.61, 0.16)) * vec2(1.5, 1.2)));
      float f2 = smoothstep(0.06, 0.15, length((sp - vec2(0.38, 0.18)) * vec2(1.5, 1.2)));
      float glow = (rays * 0.18 + exp(-r * r * 7.5) * 0.10) * mix(0.45, 1.0, min(f1, f2)) * uLightStrength;
      col = mix(col, vec3(1.0, 0.74, 0.24), clamp(glow * 0.75, 0.0, 0.36));

      // Warm amber aura tightly hugging dissolving spirit girl's right edge
      vec2 spD = (sp - vec2(0.66, 0.44)) * vec2(2.8, 1.15);
      float spiritAura = exp(-dot(spD, spD) * 4.2) * (0.14 + 0.05 * sin(uTime * 1.6)) * uLightStrength;
      col = mix(col, vec3(1.0, 0.78, 0.26), clamp(spiritAura, 0.0, 0.28));

      // Emerald staff crystal hint
      vec2 stD = (sp - vec2(0.28, 0.17)) * vec2(2.6, 2.2);
      float stG = exp(-dot(stD, stD) * 24.0) * (0.06 + 0.04 * sin(uTime * 1.8)) * uLightStrength;
      col = 1.0 - (1.0 - col) * (1.0 - vec3(0.45, 1.0, 0.65) * stG);

      col += (hash21(gl_FragCoord.xy + fract(uTime) * 37.0) - 0.5) / 255.0;
      fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }`;

  function guardEdges(bx, by, sx, sy, left, right, top, bottom) {
    if (left && bx < 110 && sx > 0) { var lg = smoothstep(0, 110, bx); sx = Math.min(sx*(0.3+0.7*lg), 14+24*lg); }
    if (right && bx > REF_W - 110 && sx < 0) { var rg = smoothstep(REF_W, REF_W - 110, bx); sx = Math.max(sx*(0.3+0.7*rg), -(14+24*rg)); }
    if (top && by < 60 && sy > 0) { var tg = smoothstep(0, 60, by); sy = Math.min(sy*(0.3+0.7*tg), 10+16*tg); }
    if (bottom && by > REF_H - 95 && sy < 0) { sy *= smoothstep(REF_H, REF_H - 95, by); }
    return [sx, sy];
  }

  function deformAll(meshes, s, t) {
    var wAmt = settings.wind;
    // Tree canopy (drawn BEHIND c3 so purple catgirl's face stays unobstructed!)
    var m = meshes.treeCanopy, b = m.basePos, o = m.defPos;
    for (var i = 0; i < m.vCount; i++) {
      var bx = b[i*2], by = b[i*2+1];
      var leafW = smoothstep(60, 740, bx) * smoothstep(20, 320, by);
      var lx = Math.sin(t * 1.35 + bx * 0.008) * 10.5 * leafW * wAmt;
      var ly = Math.cos(t * 1.12 + by * 0.012) * 4.8 * leafW * wAmt;
      var gT = guardEdges(bx, by, -s.camPxX * 0.35 + lx, -s.camPxY * 0.35 + ly, true, false, true, false);
      o[i*2] = bx + gT[0]; o[i*2+1] = by + gT[1];
    }

    // c3 (far left purple catgirl, midground)
    m = meshes.c3HairBack; b = m.basePos; o = m.defPos;
    for (i = 0; i < m.vCount; i++) {
      bx = b[i*2]; by = b[i*2+1];
      var d3 = Math.hypot(bx - 285, by - 95), w3 = smoothstep(50, 480, d3);
      var g3 = guardEdges(bx, by, s.c3PxX + Math.sin(t*1.65 - d3*0.009)*16.0*w3*wAmt, s.c3PxY, true, false, false, false);
      o[i*2] = bx + g3[0]; o[i*2+1] = by + g3[1];
    }
    m = meshes.c3CoatTails; b = m.basePos; o = m.defPos;
    for (i = 0; i < m.vCount; i++) {
      bx = b[i*2]; by = b[i*2+1];
      var cw3 = smoothstep(325, 650, by);
      o[i*2] = bx + s.c3PxX + (Math.sin(t*1.85 - by*0.012)*18.0 + 4.5)*cw3*wAmt;
      o[i*2+1] = by + s.c3PxY;
    }
    m = meshes.c3Body; b = m.basePos; o = m.defPos;
    for (i = 0; i < m.vCount; i++) {
      bx = b[i*2]; by = b[i*2+1];
      var pin3 = smoothstep(820, 420, by);
      o[i*2] = bx + s.c3PxX;
      o[i*2+1] = by + s.c3PxY - 2.4 * s.c3Breath * pin3;
    }
    var c3HY = -2.8 * s.c3Breath;
    m = meshes.c3Ears; b = m.basePos; o = m.defPos;
    var et = Math.sin(s.c3EarTwitch * Math.PI);
    for (i = 0; i < m.vCount; i++) {
      bx = b[i*2]; by = b[i*2+1];
      o[i*2] = bx + s.c3PxX; o[i*2+1] = by + s.c3PxY + c3HY + smoothstep(100, 42, by) * et * 4.5;
    }
    m = meshes.c3Head; b = m.basePos; o = m.defPos;
    for (i = 0; i < m.vCount; i++) { o[i*2] = b[i*2] + s.c3PxX; o[i*2+1] = b[i*2+1] + s.c3PxY + c3HY; }
    m = meshes.c3HairFront; b = m.basePos; o = m.defPos;
    for (i = 0; i < m.vCount; i++) {
      bx = b[i*2]; by = b[i*2+1];
      o[i*2] = bx + s.c3PxX + Math.sin(t*1.55 + bx*0.02)*3.5*smoothstep(140, 295, by)*wAmt;
      o[i*2+1] = by + s.c3PxY + c3HY;
    }

    // c2 & c1 COUPLED at exact hand-clasp plane (pairPxX, pairPxY) so hands NEVER separate!
    m = meshes.c2HairBack; b = m.basePos; o = m.defPos;
    for (i = 0; i < m.vCount; i++) {
      bx = b[i*2]; by = b[i*2+1];
      var d2 = Math.hypot(bx - 638, by - 128), w2 = smoothstep(50, 440, d2);
      o[i*2] = bx + s.pairPxX + (-9.5 + Math.sin(t*1.75 - d2*0.008)*26.0)*w2*wAmt;
      o[i*2+1] = by + s.pairPxY + Math.cos(t*1.62 - d2*0.008)*6.8*w2*wAmt;
    }
    m = meshes.c2Cloak; b = m.basePos; o = m.defPos;
    for (i = 0; i < m.vCount; i++) {
      bx = b[i*2]; by = b[i*2+1];
      var clw = smoothstep(625, 290, bx) * smoothstep(310, 760, by);
      o[i*2] = bx + s.pairPxX + (-11.0 + Math.sin(t*1.72 - bx*0.011)*32.0 + Math.cos(t*2.5 - by*0.01)*9.5)*clw*wAmt;
      o[i*2+1] = by + s.pairPxY + Math.cos(t*1.65 - bx*0.011)*9.0*clw*wAmt;
    }
    m = meshes.c2Body; b = m.basePos; o = m.defPos;
    var claspPinY = smoothstep(895, 520, 318);
    for (i = 0; i < m.vCount; i++) {
      bx = b[i*2]; by = b[i*2+1];
      var pin2 = smoothstep(900, 460, by);
      var handBias = smoothstep(715, 825, bx) * (1.0 - smoothstep(260, 410, Math.abs(by - 318)));
      var breathY = mix(-2.6 * s.c2Breath * pin2, -2.6 * s.pairBreath * claspPinY, handBias);
      o[i*2] = bx + s.pairPxX;
      o[i*2+1] = by + s.pairPxY + breathY;
    }
    var c2HY = -2.8 * s.c2Breath;
    m = meshes.c2Head; b = m.basePos; o = m.defPos;
    for (i = 0; i < m.vCount; i++) { o[i*2] = b[i*2] + s.pairPxX; o[i*2+1] = b[i*2+1] + s.pairPxY + c2HY; }
    m = meshes.c2HairFront; b = m.basePos; o = m.defPos;
    for (i = 0; i < m.vCount; i++) {
      bx = b[i*2]; by = b[i*2+1];
      o[i*2] = bx + s.pairPxX + Math.sin(t*1.58 + bx*0.02)*4.2*smoothstep(170, 410, by)*wAmt;
      o[i*2+1] = by + s.pairPxY + c2HY;
    }

    // c1 (spirit girl — locked horizontally with c2 at hand clasp!)
    m = meshes.c1HairBack; b = m.basePos; o = m.defPos;
    for (i = 0; i < m.vCount; i++) {
      bx = b[i*2]; by = b[i*2+1];
      var rw1 = smoothstep(260, 680, by);
      o[i*2] = bx + s.pairPxX + (-4.0 + Math.sin(t*1.38 - by*0.011)*12.5)*rw1*wAmt;
      o[i*2+1] = by + s.pairPxY - 2.6 * s.pairBreath;
    }
    m = meshes.c1Body; b = m.basePos; o = m.defPos;
    for (i = 0; i < m.vCount; i++) {
      bx = b[i*2]; by = b[i*2+1];
      var pin1 = smoothstep(910, 460, by);
      var hBias1 = (1.0 - smoothstep(825, 920, bx)) * (1.0 - smoothstep(260, 410, Math.abs(by - 318)));
      var brY1 = mix(-2.6 * s.pairBreath * pin1, -2.6 * s.pairBreath * claspPinY, hBias1);
      o[i*2] = bx + s.pairPxX;
      o[i*2+1] = by + s.pairPxY + brY1;
    }
    m = meshes.c1Sleeves; b = m.basePos; o = m.defPos;
    for (i = 0; i < m.vCount; i++) {
      bx = b[i*2]; by = b[i*2+1];
      // Pin hand-clasp wrist near x=835,y=318 so sheer sleeve stays attached!
      var wristPin = smoothstep(60, 175, Math.hypot(bx - 835, by - 318));
      var sw1 = smoothstep(285, 675, by) * wristPin;
      o[i*2] = bx + s.pairPxX + (-6.5 + Math.sin(t*1.62 - by*0.013)*26.0)*sw1*wAmt;
      o[i*2+1] = by + s.pairPxY - 2.6 * s.pairBreath + Math.cos(t*1.45 - by*0.01)*7.2*sw1*wAmt;
    }
    m = meshes.c1HairFront; b = m.basePos; o = m.defPos;
    for (i = 0; i < m.vCount; i++) {
      bx = b[i*2]; by = b[i*2+1];
      var ahw = smoothstep(105, 46, by);
      o[i*2] = bx + s.pairPxX + Math.sin(t*2.1)*4.5*ahw*wAmt;
      o[i*2+1] = by + s.pairPxY - 2.6 * s.pairBreath;
    }

    // Foreground meadow flowers (strong parallax + gentle sunset breeze wave)
    m = meshes.meadowFlowers; b = m.basePos; o = m.defPos;
    for (i = 0; i < m.vCount; i++) {
      bx = b[i*2]; by = b[i*2+1];
      var fw = smoothstep(935, 635, by);
      var fx = Math.sin(t * 1.68 - bx * 0.008) * 19.0 * fw * wAmt;
      var fy = Math.cos(t * 1.42 - bx * 0.010) * 4.5 * fw * wAmt;
      var gF = guardEdges(bx, by, s.fgFlowersPxX + fx, s.fgFlowersPxY + fy, true, true, false, true);
      o[i*2] = bx + gF[0]; o[i*2+1] = by + gF[1];
    }
  }

  function initParticles() {
    var rand = mulberry32(669911);
    var golden = [];
    // Dense rich golden farewell stream tightly hugging spirit girl's right silhouette, sleeves & ankles!
    for (var i = 0; i < 120; i++) {
      var nearSpirit = i < 96;
      var isPetal = (i % 2 === 0);
      golden.push({
        x: nearSpirit ? (995 + rand() * 210) : (rand() * REF_W),
        y: nearSpirit ? (85 + rand() * 785) : (rand() * REF_H),
        vx: nearSpirit ? (26 + rand() * 44) : (12 + rand() * 18),
        vy: nearSpirit ? (-24 - rand() * 36) : (-8 - rand() * 14),
        size: isPetal ? (18 + rand() * 26) : (8 + rand() * 14),
        phase: rand() * Math.PI * 2,
        angle: rand() * Math.PI * 2,
        vAngle: (rand() - 0.5) * 1.3,
        alpha: (nearSpirit ? 0.78 : 0.42) + rand() * 0.22,
        kind: isPetal ? 0 : 1,
        nearSpirit: nearSpirit,
        parallax: nearSpirit ? 0.35 : (0.50 + rand() * 0.40)
      });
    }
    var atlasPetals = [];
    for (var j = 0; j < 12; j++) {
      atlasPetals.push({
        x: 920 + rand() * 680, y: 80 + rand() * 680,
        vx: 18 + rand() * 22, vy: -14 - rand() * 14,
        size: 20 + rand() * 24, angle: rand() * Math.PI * 2,
        vAngle: (rand() - 0.5) * 0.65, cell: j % 8, alpha: 0.48 + rand() * 0.28,
        phase: rand() * Math.PI * 2
      });
    }
    return { golden: golden, atlasPetals: atlasPetals };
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

  var progBG = createProgram(gl, VS_BG, FS_BG_WATER);
  var progLayer = createProgram(gl, VS_MESH, FS_LAYER);
  var progSpirit = createProgram(gl, VS_MESH, FS_SPIRIT);
  var progHead = createProgram(gl, VS_MESH, FS_HEAD_2STATE);
  var progGold = createProgram(gl, VS_PARTICLE, FS_GOLD_SPARK);
  var progAtlas = createProgram(gl, VS_PARTICLE, FS_ATLAS_GLOW);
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

  var rand = mulberry32(224488), particles = initParticles(), M = RIG.motion;
  var sim = {
    time: 0, targetMouseX: 0, targetMouseY: 0, headMouseX: 0, headMouseY: 0, camMouseX: 0, camMouseY: 0,
    camPxX: 0, camPxY: 0, breathZoom: 1.0,
    c3PxX: 0, c3PxY: 0, pairPxX: 0, pairPxY: 0, fgFlowersPxX: 0, fgFlowersPxY: 0,
    c2Breath: 0, c3Breath: 0, pairBreath: 0,
    c2Blink: 0, c3Blink: 0, c2BP: -1, c2BT: 2.3, c3BP: -1, c3BT: 3.6,
    c3TP: -1, c3TT: 3.0, c3EarTwitch: 0
  };

  function stepBlink(phase, dt) {
    if (phase < 0) return { p: -1, v: 0 };
    phase += dt;
    var c = 0.12, h = 0.12, o = 0.18, tot = c + h + o;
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
    sim.c2Breath = 0.5 - 0.5 * Math.cos(t * 1.28);
    sim.pairBreath = 0.5 - 0.5 * Math.cos(t * 1.20 + 0.4);
    sim.c3Breath = 0.5 - 0.5 * Math.cos(t * 1.38 + 1.5);

    sim.camPxX = sim.camMouseX * M.bgParallaxX + Math.sin(t * 0.28) * 4.5;
    sim.camPxY = sim.camMouseY * M.bgParallaxY + Math.cos(t * 0.22) * 2.0;
    sim.c3PxX = sim.headMouseX * M.c3ParallaxX;
    sim.c3PxY = sim.headMouseY * M.c3ParallaxY;
    sim.pairPxX = sim.headMouseX * M.pairParallaxX + Math.sin(t * 0.40) * 1.5;
    sim.pairPxY = sim.headMouseY * M.pairParallaxY;
    sim.fgFlowersPxX = sim.headMouseX * M.fgFlowersParallaxX;
    sim.fgFlowersPxY = sim.headMouseY * M.fgFlowersParallaxY;

    if (sim.c2BP < 0) { sim.c2BT -= dt; if (sim.c2BT <= 0) { sim.c2BP = 0; sim.c2BT = 4.4 + rand()*3.0; } }
    if (sim.c3BP < 0) { sim.c3BT -= dt; if (sim.c3BT <= 0) { sim.c3BP = 0; sim.c3BT = 4.9 + rand()*3.2; } }
    var b2 = stepBlink(sim.c2BP, dt); sim.c2BP = b2.p; sim.c2Blink = b2.v;
    var b3 = stepBlink(sim.c3BP, dt); sim.c3BP = b3.p; sim.c3Blink = b3.v;
    if (sim.c3TP < 0) { sim.c3TT -= dt; if (sim.c3TT <= 0) { sim.c3TP = 0; sim.c3TT = 3.8 + rand()*3.5; } }
    if (sim.c3TP >= 0) { sim.c3TP += dt; if (sim.c3TP >= 0.26) { sim.c3TP = -1; sim.c3EarTwitch = 0; } else sim.c3EarTwitch = sim.c3TP / 0.26; }

    deformAll(meshes, sim, t);
  }

  var textures = null, bgSource = null;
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
  function drawSpirit(m, tex, alpha, vs) {
    uploadMesh(gl, m); gl.useProgram(progSpirit);
    gl.uniform2f(gl.getUniformLocation(progSpirit, "uRefSize"), REF_W, REF_H);
    gl.uniform2f(gl.getUniformLocation(progSpirit, "uViewScale"), vs[0], vs[1]);
    gl.uniform1f(gl.getUniformLocation(progSpirit, "uTime"), sim.time);
    gl.uniform1f(gl.getUniformLocation(progSpirit, "uLightStrength"), settings.lighting);
    gl.uniform1f(gl.getUniformLocation(progSpirit, "uAlpha"), alpha);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(gl.getUniformLocation(progSpirit, "uTex"), 0);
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
    ensureSize(); bgSource.update(); var vs = computeViewScale();
    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFBO); gl.viewport(0, 0, fboW, fboH); gl.disable(gl.BLEND);
    var useDepth = (!bgSource.isVideoActive() || RIG.backgroundVideo.useDepthParallax !== false) ? 1.0 : 0.0;
    gl.useProgram(progBG);
    gl.uniform2f(gl.getUniformLocation(progBG, "uViewScale"), vs[0], vs[1]);
    gl.uniform2f(gl.getUniformLocation(progBG, "uCamOffsetUV"), sim.camPxX/REF_W, sim.camPxY/REF_H);
    gl.uniform2f(gl.getUniformLocation(progBG, "uDepthDispUV"), (sim.camMouseX*M.bgDepthDispX)/REF_W, (sim.camMouseY*M.bgDepthDispY)/REF_H);
    gl.uniform1f(gl.getUniformLocation(progBG, "uTime"), sim.time);
    gl.uniform1f(gl.getUniformLocation(progBG, "uWindStrength"), settings.wind);
    gl.uniform1f(gl.getUniformLocation(progBG, "uLightStrength"), settings.lighting);
    gl.uniform1f(gl.getUniformLocation(progBG, "uUseDepth"), useDepth);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, bgSource.getTexture()); gl.uniform1i(gl.getUniformLocation(progBG, "uBgTex"), 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, textures.bgDepth); gl.uniform1i(gl.getUniformLocation(progBG, "uDepthTex"), 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, textures.waterMask); gl.uniform1i(gl.getUniformLocation(progBG, "uWaterMask"), 2);
    gl.bindVertexArray(quadVAO); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    // Tree canopy BEHIND c3 so purple catgirl's face is completely clear!
    drawLayer(meshes.treeCanopy, textures.treeCanopy, 1.0, vs);

    // c3 (far left purple catgirl)
    drawLayer(meshes.c3HairBack, textures.c3HairBack, 1.0, vs);
    drawLayer(meshes.c3CoatTails, textures.c3CoatTails, 1.0, vs);
    drawLayer(meshes.c3Body, textures.c3Body, 1.0, vs);
    drawLayer(meshes.c3Ears, textures.c3Ears, 1.0, vs);
    drawHead(meshes.c3Head, textures.c3HeadOpen, textures.c3HeadClosed, sim.c3Blink, [246, 98, 336, 168], vs);
    drawLayer(meshes.c3HairFront, textures.c3HairFront, 1.0, vs);

    // c2 (center-left blonde mage, coupled horizontally with c1)
    drawLayer(meshes.c2HairBack, textures.c2HairBack, 1.0, vs);
    drawLayer(meshes.c2Cloak, textures.c2Cloak, 1.0, vs);
    drawLayer(meshes.c2Body, textures.c2Body, 1.0, vs);
    drawHead(meshes.c2Head, textures.c2HeadOpen, textures.c2HeadClosed, sim.c2Blink, [640, 140, 696, 200], vs);
    drawLayer(meshes.c2HairFront, textures.c2HairFront, 1.0, vs);

    // c1 (spirit girl dissolving in warm sunset backlight)
    drawSpirit(meshes.c1HairBack, textures.c1HairBack, 0.92, vs);
    drawSpirit(meshes.c1Body, textures.c1Body, 0.96, vs);
    drawSpirit(meshes.c1Sleeves, textures.c1Sleeves, 0.90, vs);
    drawSpirit(meshes.c1HairFront, textures.c1HairFront, 0.98, vs);

    // Golden farewell light petals streaming from spirit girl toward sunset
    // Normal alpha blend preserves vivid honey-gold saturation against bright sunset sky!
    var pScale = clamp(settings.particles, 0, 1.5);
    var gn = Math.min(particles.golden.length, Math.round(particles.golden.length * pScale));
    for (var i = 0; i < gn; i++) {
      var p = particles.golden[i];
      p.x += (p.vx + Math.sin(sim.time * 1.1 + p.phase) * 8) * dtStep;
      p.y += (p.vy + Math.cos(sim.time * 0.9 + p.phase) * 6) * dtStep;
      p.angle += p.vAngle * dtStep;
      if (p.x > REF_W + 30 || p.y < -30) {
        if (p.nearSpirit) { p.x = 960 + ((i * 23) % 240); p.y = 740 - ((i * 41) % 520); }
        else { p.x = 180 + ((i * 97) % 1200); p.y = REF_H + 20; }
      }
      var pxD = p.x + sim.headMouseX * 14 * p.parallax, pyD = p.y + sim.headMouseY * 8 * p.parallax;
      var tw = 0.45 + 0.55 * Math.sin(sim.time * 2.2 + p.phase);
      // Avoid occluding any of the 3 faces
      tw *= smoothstep(0.65, 1.25, Math.hypot((pxD - 1015) / 85, (pyD - 140) / 85));
      tw *= smoothstep(0.65, 1.25, Math.hypot((pxD - 640) / 80, (pyD - 165) / 80));
      tw *= smoothstep(0.65, 1.25, Math.hypot((pxD - 285) / 75, (pyD - 125) / 75));
      var off = i * 8;
      instData[off]=pxD; instData[off+1]=pyD; instData[off+2]=p.size; instData[off+3]=p.size;
      instData[off+4]=p.angle; instData[off+5]=0; instData[off+6]=p.alpha*tw; instData[off+7]=p.kind;
    }
    drawParticles(progGold, null, gn, vs);

    var an = Math.min(particles.atlasPetals.length, Math.round(particles.atlasPetals.length * pScale));
    for (var j = 0; j < an; j++) {
      var ap = particles.atlasPetals[j];
      ap.x += ap.vx * dtStep; ap.y += (ap.vy + Math.sin(sim.time * 1.0 + ap.phase) * 5) * dtStep;
      ap.angle += ap.vAngle * dtStep;
      if (ap.x > REF_W + 40 || ap.y < -40) { ap.x = 960 + ((j * 53) % 280); ap.y = 660 - ((j * 37) % 360); }
      var o2 = j * 8;
      instData[o2]=ap.x + sim.headMouseX*14; instData[o2+1]=ap.y + sim.headMouseY*8;
      instData[o2+2]=ap.size; instData[o2+3]=ap.size; instData[o2+4]=ap.angle; instData[o2+5]=ap.cell;
      instData[o2+6]=ap.alpha; instData[o2+7]=0;
    }
    drawParticles(progAtlas, textures.petalsAtlas, an, vs);

    // Foreground meadow wildflowers (strong parallax + grass wave)
    drawLayer(meshes.meadowFlowers, textures.meadowFlowers, 1.0, vs);

    // Post-processing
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
      if (opts.blink) { sim.c2BP = 0; sim.c3BP = 0; }
      stepSimulation(dt); renderFrame(dt); gl.finish();
    };
  }
  Promise.all(Object.keys(RIG.assets).map(function (k) {
    return loadTexture(gl, RIG.assets[k]).then(function (tex) { return [k, tex]; });
  })).then(function (pairs) {
    textures = {}; pairs.forEach(function (p) { textures[p[0]] = p[1]; });
    bgSource = createBackgroundSource(gl, RIG.backgroundVideo, textures.bgClean);
    global.WALLPAPER_BG_SLOT = bgSource;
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
