(function (global) {
  "use strict";

  var RIG = global.WALLPAPER_RIG;
  var REF_W = RIG.width;
  var REF_H = RIG.height;

  var settings = {
    parallax: 1.0,
    particles: 1.0,
    wind: 1.0,
    lighting: 1.0,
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
      throw new Error("Shader compile error: " + gl.getShaderInfoLog(sh));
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

  function createBackgroundSource(gl, cfg, staticBgTex) {
    cfg = cfg || {};
    var videoEl = null, videoTex = null, videoReady = false, lastVideoTime = -1;
    function detachVideo() {
      if (videoEl) {
        try { videoEl.pause(); videoEl.removeAttribute("src"); videoEl.load(); } catch (e) {}
        videoEl = null;
      }
      videoReady = false; lastVideoTime = -1;
    }
    function attachVideo(src, opts) {
      opts = opts || {};
      detachVideo();
      if (!src) return;
      if (!videoTex) {
        videoTex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, videoTex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      }
      var v = document.createElement("video");
      v.muted = true; v.loop = opts.loop !== undefined ? !!opts.loop : (cfg.loop !== false);
      v.playsInline = true; v.playbackRate = opts.playbackRate || cfg.playbackRate || 1.0;
      if (window.location.protocol !== "file:") v.crossOrigin = "anonymous";
      v.addEventListener("canplay", function () {
        videoReady = true;
        var p = v.play();
        if (p && p.catch) p.catch(function () {});
      });
      v.addEventListener("error", function () { videoReady = false; });
      v.src = src; videoEl = v;
    }
    if (cfg.enabled && cfg.src) attachVideo(cfg.src, cfg);
    return {
      update: function () {
        if (!videoEl || !videoReady || videoEl.readyState < 2) return;
        var ct = videoEl.currentTime;
        if (ct !== lastVideoTime) {
          lastVideoTime = ct;
          gl.bindTexture(gl.TEXTURE_2D, videoTex);
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, videoEl);
        }
      },
      getTexture: function () {
        return (videoEl && videoReady && videoTex && lastVideoTime >= 0) ? videoTex : staticBgTex;
      },
      attachVideo: attachVideo,
      detachVideo: detachVideo,
      isVideoActive: function () { return !!(videoEl && videoReady && lastVideoTime >= 0); }
    };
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
  // Shaders
  // ---------------------------------------------------------------------------
  var VS_MESH = `#version 300 es
    precision highp float;
    layout(location = 0) in vec2 aPixelPos;
    layout(location = 1) in vec2 aUV;
    uniform vec2 uRefSize;
    uniform vec2 uViewScale;
    out vec2 vUV;
    void main() {
      vec2 ndc = vec2((aPixelPos.x / uRefSize.x) * 2.0 - 1.0, 1.0 - (aPixelPos.y / uRefSize.y) * 2.0);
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
    uniform vec2 uViewScale;
    out vec2 vUV;
    void main() {
      vec2 refNdc = aPos / uViewScale;
      vUV = vec2(refNdc.x * 0.5 + 0.5, 0.5 - refNdc.y * 0.5);
      gl_Position = vec4(aPos, 0.0, 1.0);
    }
  `;

  var FS_BG = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uBgTex;
    uniform sampler2D uDepthTex;
    uniform vec2 uCamOffsetUV;
    uniform vec2 uDepthDispUV;
    uniform float uTime;
    uniform float uLightStrength;
    uniform float uUseDepth;
    out vec4 fragColor;
    void main() {
      vec2 baseUV = vUV + uCamOffsetUV;
      float d = texture(uDepthTex, clamp(baseUV, 0.001, 0.999)).r;
      vec2 dispUV = baseUV - uDepthDispUV * (d * uUseDepth);
      vec3 col = texture(uBgTex, clamp(dispUV, 0.001, 0.999)).rgb;

      // Upper-right stained-glass sanctuary window breath
      float winDist = length((dispUV - vec2(0.88, 0.14)) * vec2(1.0, 1.3));
      float winBreath = 0.72 + 0.28 * sin(uTime * 0.52);
      float winGlow = exp(-winDist * 1.9) * 0.055 * winBreath * uLightStrength;
      col = 1.0 - (1.0 - col) * (1.0 - vec3(1.0, 0.94, 0.96) * winGlow);

      // Ethereal rising sanctuary mist + luminous rose-lavender left glow
      float farMask = 1.0 - smoothstep(0.18, 0.56, d);
      float mistWave = 0.5 + 0.5 * sin(dispUV.x * 9.0 + uTime * 0.34 + sin(dispUV.y * 6.0 - uTime * 0.25));
      float mistBand = exp(-pow((dispUV.y - 0.50) * 2.5, 2.0));
      col = 1.0 - (1.0 - col) * (1.0 - vec3(1.0, 0.91, 0.99) * (farMask * mistWave * mistBand * 0.085 * uLightStrength));
      vec2 midLeftGlow = (dispUV - vec2(0.32, 0.28)) * vec2(1.4, 1.3);
      col = 1.0 - (1.0 - col) * (1.0 - vec3(0.95, 0.88, 1.0) * (exp(-dot(midLeftGlow, midLeftGlow) * 2.0) * 0.11 * uLightStrength));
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

  var FS_HAIR = `#version 300 es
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
      // Warm rose-ivory rim aligned with upper-right sanctuary light
      float rightLit = smoothstep(0.45, 0.88, vUV.x);
      float diagWave = 0.5 + 0.5 * sin(vUV.x * 7.2 - vUV.y * 5.0 - uTime * 0.78);
      float sheenMask = pow(diagWave, 2.6) * smoothstep(0.38, 0.90, luma) * (0.28 + 0.72 * rightLit);
      float rimGlow = rightLit * smoothstep(0.60, 0.96, luma) * (0.68 + 0.32 * sin(uTime * 0.52 + vUV.y * 2.8)) * uRimBias;
      float boost = (sheenMask * 0.048 + rimGlow * 0.036) * uLightStrength;
      vec3 col = 1.0 - (1.0 - c.rgb) * (1.0 - vec3(1.0, 0.93, 0.96) * boost);
      fragColor = vec4(col, c.a);
    }
  `;

  var FS_TORSO = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uTex;
    uniform vec2 uChinDeltaUV;
    out vec4 fragColor;
    void main() {
      vec4 c = texture(uTex, vUV);
      vec2 chinCenter = vec2(0.655, 0.352) + uChinDeltaUV;
      vec2 d = (vUV - chinCenter) * vec2(1.1, 2.4);
      float neckBand = smoothstep(0.29, 0.34, vUV.y) * (1.0 - smoothstep(0.38, 0.44, vUV.y));
      float chinShadow = exp(-dot(d, d) * 180.0) * neckBand * 0.06;
      vec3 col = mix(c.rgb, c.rgb * vec3(0.90, 0.84, 0.90), chinShadow);
      fragColor = vec4(col, c.a);
    }
  `;

  var E = RIG.eyes;
  var FS_HEAD = `#version 300 es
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
    out vec4 fragColor;

    vec3 sampleOpenEye(vec2 uvSample, vec2 gazeUV) {
      vec3 baseRGB = texture(uHeadOpen, uvSample).rgb;
      float eyeMask = texture(uEyeMask, uvSample).r;
      if (eyeMask < 0.002) return baseRGB;
      vec3 sclera = texture(uHeadSclera, uvSample).rgb;
      vec4 iris = texture(uEyesIris, uvSample - gazeUV);
      float scleraLuma = dot(sclera, vec3(0.299, 0.587, 0.114));
      float lidShade = clamp(scleraLuma / 0.90, 0.78, 1.0);
      vec3 irisShaded = iris.rgb * mix(1.0, lidShade, 0.55);
      vec3 eyeInterior = mix(sclera, irisShaded, iris.a);
      return mix(baseRGB, eyeInterior, eyeMask);
    }

    void main() {
      vec4 base = texture(uHeadOpen, vUV);
      if (base.a < 0.002) { fragColor = vec4(base.rgb, 0.0); return; }

      float roiX = smoothstep(${(E.roiX0).toFixed(5)}, ${(E.roiX0 + 0.008).toFixed(5)}, vUV.x)
                 * (1.0 - smoothstep(${(E.roiX1 - 0.008).toFixed(5)}, ${(E.roiX1).toFixed(5)}, vUV.x));
      float roiY = smoothstep(${(E.roiY0).toFixed(5)}, ${(E.roiY0 + 0.010).toFixed(5)}, vUV.y)
                 * (1.0 - smoothstep(${(E.roiY1 - 0.010).toFixed(5)}, ${(E.roiY1).toFixed(5)}, vUV.y));
      float roi = roiX * roiY;

      vec3 finalRGB = base.rgb;
      if (roi > 0.001) {
        float b = clamp(uBlink, 0.0, 1.0);
        float lidBand = smoothstep(${(E.lidY0).toFixed(5)}, ${(E.lidY1).toFixed(5)}, vUV.y)
                      * (1.0 - smoothstep(${(E.lidY2).toFixed(5)}, ${(E.lidY3).toFixed(5)}, vUV.y));
        float lidMask = lidBand * roi;
        vec2 effGazeUV = uGazeUV * (1.0 - b * 0.55) + vec2(0.0, (1.1 / 941.0) * b);

        vec3 blended;
        if (b <= 0.45) {
          blended = sampleOpenEye(vUV, uGazeUV);
        } else {
          blended = texture(uBlinkClosed, vUV).rgb;
        }
        finalRGB = mix(base.rgb, blended, roi);
      }
      fragColor = vec4(finalRGB, base.a);
    }
  `;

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
    out vec4 fragColor;
    void main() {
      float headA = texture(uHeadOpen, vUV).a;
      if (headA < 0.01) discard;
      float faceFade = 1.0 - smoothstep(0.28, 0.36, vUV.y);
      float aB = texture(uHairBangs, vUV - uBangsOffUV).a;
      float aL = texture(uHairLeft, vUV - uLeftOffUV).a * 0.72;
      float aR = texture(uHairRight, vUV - uRightOffUV).a * 0.65;
      float cov = clamp(max(aB, max(aL, aR)), 0.0, 1.0);
      fragColor = vec4(0.58, 0.42, 0.48, cov * headA * faceFade * 0.055);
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
    out vec2 vAtlasUV;
    out vec2 vLocalUV;
    out float vAlpha;
    out float vBlur;
    void main() {
      float c = cos(aParams.z), s = sin(aParams.z);
      vec2 sc = aCorner * aParams.xy;
      vec2 px = aCenterPx + vec2(sc.x * c - sc.y * s, sc.x * s + sc.y * c);
      vec2 ndc = vec2((px.x / uRefSize.x) * 2.0 - 1.0, 1.0 - (px.y / uRefSize.y) * 2.0);
      gl_Position = vec4(ndc * uViewScale, 0.0, 1.0);
      vec2 localUV = vec2(aCorner.x + 0.5, 0.5 - aCorner.y);
      vLocalUV = localUV;
      float cell = floor(aParams.w + 0.5);
      vAtlasUV = vec2((mod(cell, 4.0) + localUV.x) * 0.25, (floor(cell / 4.0) + localUV.y) * 0.5);
      vAlpha = aStyle.x;
      vBlur = aStyle.y;
    }
  `;

  var FS_CRYSTAL = `#version 300 es
    precision highp float;
    in vec2 vAtlasUV;
    in float vAlpha;
    in float vBlur;
    uniform sampler2D uAtlas;
    out vec4 fragColor;
    void main() {
      vec4 c = texture(uAtlas, vAtlasUV);
      // Translucent iridescent ice-blue / pastel-lilac faceted crystal (no blown-out pure white)
      vec3 iceTint = mix(vec3(0.76, 0.85, 1.0), vec3(1.0, 0.80, 0.96), smoothstep(0.25, 0.78, vBlur));
      vec3 lumCol = mix(c.rgb, iceTint, 0.52);
      float aOut = clamp(c.a * vAlpha * 0.82, 0.0, 0.88);
      fragColor = vec4(lumCol, aOut);
    }
  `;

  var FS_DUST = `#version 300 es
    precision highp float;
    in vec2 vLocalUV;
    in float vAlpha;
    out vec4 fragColor;
    void main() {
      float d = length(vLocalUV - 0.5) * 2.0;
      float glow = exp(-d * d * 4.2) * smoothstep(1.0, 0.20, d);
      fragColor = vec4(1.0, 0.93, 0.98, glow * vAlpha);
    }
  `;

  var FS_POST = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uScene;
    uniform vec2 uTexel;
    uniform float uTime;
    uniform float uLightStrength;
    uniform float uCamMouseX;
    out vec4 fragColor;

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

    void main() {
      vec2 sp = vec2(vUV.x, 1.0 - vUV.y);
      vec3 col = texture(uScene, vUV).rgb;

      // Soft airy highlight bloom
      vec2 o1 = uTexel * 3.5, o2 = uTexel * 8.0;
      vec3 blurCol = (
        texture(uScene, clamp(vUV + vec2( o1.x,  o1.y), 0.001, 0.999)).rgb +
        texture(uScene, clamp(vUV + vec2(-o1.x,  o1.y), 0.001, 0.999)).rgb +
        texture(uScene, clamp(vUV + vec2( o1.x, -o1.y), 0.001, 0.999)).rgb +
        texture(uScene, clamp(vUV + vec2(-o1.x, -o1.y), 0.001, 0.999)).rgb +
        texture(uScene, clamp(vUV + vec2( o2.x,  0.0 ), 0.001, 0.999)).rgb +
        texture(uScene, clamp(vUV + vec2(-o2.x,  0.0 ), 0.001, 0.999)).rgb +
        texture(uScene, clamp(vUV + vec2( 0.0,   o2.y), 0.001, 0.999)).rgb +
        texture(uScene, clamp(vUV + vec2( 0.0,  -o2.y), 0.001, 0.999)).rgb
      ) * 0.125;

      // Soft backlit rose-ivory veil matching original ethereal CG mood
      vec2 hazeD = (sp - vec2(0.84, 0.22)) * vec2(1.1, 1.25);
      float haze = exp(-dot(hazeD, hazeD) * 1.4) * (0.095 + 0.020 * sin(uTime * 0.48)) * uLightStrength;
      col = 1.0 - (1.0 - col) * (1.0 - vec3(1.0, 0.93, 0.96) * haze);

      vec2 leftCool = (sp - vec2(0.18, 0.26)) * vec2(1.15, 1.15);
      float lHaze = exp(-dot(leftCool, leftCool) * 1.45) * 0.072 * uLightStrength;
      col = 1.0 - (1.0 - col) * (1.0 - vec3(0.96, 0.88, 1.0) * lHaze);

      // Iconic radiant pink-white lens flare over bottom-left silver hair (matching source CG!)
      vec2 blFlare = (sp - vec2(0.055 - uCamMouseX * 0.025, 0.72)) * vec2(1.3, 1.8);
      float blGlow = exp(-dot(blFlare, blFlare) * 6.5) * (0.34 + 0.09 * sin(uTime * 1.1)) * uLightStrength;
      col = 1.0 - (1.0 - col) * (1.0 - vec3(1.0, 0.88, 0.98) * blGlow);
      vec2 blCore = (sp - vec2(0.048 - uCamMouseX * 0.025, 0.72)) * vec2(2.6, 4.2);
      col = 1.0 - (1.0 - col) * (1.0 - vec3(1.0, 0.96, 1.0) * exp(-dot(blCore, blCore) * 12.0) * 0.42 * uLightStrength);

      float blurLuma = dot(blurCol, vec3(0.299, 0.587, 0.114));
      float bloomAmt = smoothstep(0.70, 1.0, blurLuma) * 0.095 * uLightStrength;
      col = 1.0 - (1.0 - col) * (1.0 - blurCol * bloomAmt);

      // Diagonal god-rays from upper-right cathedral window
      vec2 rayOrigin = vec2(0.98 - uCamMouseX * 0.015, -0.04);
      vec2 rayDir = normalize(vec2(-0.70, 0.71));
      vec2 rayPerp = vec2(-rayDir.y, rayDir.x);
      vec2 rel = sp - rayOrigin;
      float rp = dot(rel, rayPerp), ra = dot(rel, rayDir);
      float n1 = valueNoise(vec2(rp * 7.0 - uTime * 0.14, ra * 1.5 - uTime * 0.08));
      float s1 = exp(-pow((rp + 0.08 + 0.025 * sin(uTime * 0.34)) * 5.0, 2.0));
      float s2 = exp(-pow((rp - 0.14 - 0.022 * cos(uTime * 0.28)) * 5.8, 2.0));
      float s3 = exp(-pow((rp - 0.34 + 0.018 * sin(uTime * 0.40)) * 6.5, 2.0));
      float shafts = (s1 * 0.8 + s2 * 0.9 + s3 * 0.55) * (0.62 + 0.38 * n1);
      float falloff = exp(-max(ra, 0.0) * 1.55) * smoothstep(-0.08, 0.12, ra);
      vec2 faceD = (sp - vec2(0.66, 0.20)) * vec2(1.4, 1.25);
      float faceAtten = mix(0.38, 1.0, smoothstep(0.12, 0.30, length(faceD)));
      float rayVal = shafts * falloff * faceAtten * 0.072 * uLightStrength;
      col = 1.0 - (1.0 - col) * (1.0 - vec3(1.0, 0.94, 0.97) * rayVal);

      float dither = (hash21(gl_FragCoord.xy + fract(uTime) * 37.0) - 0.5) / 255.0;
      fragColor = vec4(clamp(col + dither, 0.0, 1.0), 1.0);
    }
  `;

  // ---------------------------------------------------------------------------
  // Mesh Deformers (with strict overscan edge guards)
  // ---------------------------------------------------------------------------
  function guardBorders(bx, by, sx, sy, left, right, top, bottom) {
    if (left && bx < 120.0 && sx > 0.0) {
      var lg = smoothstep(0.0, 120.0, bx);
      sx = Math.min(sx * (0.35 + 0.65 * lg), 18.0 + 28.0 * lg);
    }
    if (right && bx > REF_W - 120.0 && sx < 0.0) {
      var rg = smoothstep(REF_W, REF_W - 120.0, bx);
      sx = Math.max(sx * (0.35 + 0.65 * rg), -(18.0 + 28.0 * rg));
    }
    if (top && by < 65.0 && sy > 0.0) {
      var tg = smoothstep(0.0, 65.0, by);
      sy = Math.min(sy * (0.30 + 0.70 * tg), 11.0 + 18.0 * tg);
    }
    if (bottom && by > REF_H - 110.0 && sy < 0.0) {
      sy *= smoothstep(REF_H, REF_H - 110.0, by);
    }
    return [sx, sy];
  }

  function deformBackHair(mesh, state, t) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var px0 = RIG.pivots.hairBackCrown[0], py0 = RIG.pivots.hairBackCrown[1];
    var ox = state.hairBackSpring.x + state.headPxX * 0.55;
    var oy = state.hairBackSpring.y + state.headPxY * 0.55;
    var wAmt = settings.wind, gust = 0.72 + 0.45 * state.windGust;
    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var dist = Math.hypot(bx - px0, by - py0);
      var w = smoothstep(45.0, 500.0, dist);
      var phase1 = t * 1.38 - dist * 0.007 + bx * 0.002;
      var phase2 = t * 2.25 - by * 0.009 - bx * 0.003;
      var bX = (Math.sin(phase1) * 21.0 + Math.cos(phase2) * 8.5) * w * wAmt * gust;
      var bY = (Math.cos(phase1 - 0.6) * 7.2 + Math.sin(phase2) * 3.5) * w * wAmt * gust;
      var sx = ox * (0.32 + 0.68 * w) + bX - state.camPxX * 0.12;
      var sy = oy * (0.32 + 0.68 * w) + bY - state.camPxY * 0.06;
      var g = guardBorders(bx, by, sx, sy, false, true, true, true);
      out[i * 2] = bx + g[0]; out[i * 2 + 1] = by + g[1];
    }
  }

  function deformTorso(mesh, state, t) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var cx = RIG.pivots.torsoChest[0], hpx = RIG.pivots.headNeck[0], hpy = RIG.pivots.headNeck[1];
    var cosA = Math.cos(state.headRoll), sinA = Math.sin(state.headRoll);
    var b = state.breath, wAmt = settings.wind;
    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var pinBot = smoothstep(REF_H, 740.0, by);
      var neckFollow = smoothstep(385.0, 295.0, by);
      var expX = (bx - cx) * (0.013 * b) * pinBot;
      var liftY = -8.5 * b * pinBot * smoothstep(REF_H - 6.0, 440.0, by);
      var sleeveW = smoothstep(140.0, 320.0, Math.abs(bx - cx)) * smoothstep(430.0, 820.0, by) * pinBot;
      var sleeveWave = Math.sin(t * 1.32 + by * 0.012 + bx * 0.005) * 3.0 * sleeveW * wAmt;
      var bodyX = bx + state.torsoPxX * pinBot + expX + sleeveWave;
      var bodyY = by + state.torsoPxY * pinBot + liftY;
      var rx = bx - hpx, ry = by - hpy;
      var headX = (rx * cosA - ry * sinA + hpx) + state.headPxX;
      var headY = (rx * sinA + ry * cosA + hpy) + state.headPxY;
      out[i * 2] = mix(bodyX, headX, neckFollow);
      out[i * 2 + 1] = mix(bodyY, headY, neckFollow);
    }
  }

  function deformRibbon(mesh, state, t) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var kx = RIG.pivots.ribbonKnot[0], ky = RIG.pivots.ribbonKnot[1];
    var cx = RIG.pivots.torsoChest[0];
    var b = state.breath, wAmt = settings.wind, gust = 0.75 + 0.40 * state.windGust;
    var kPin = smoothstep(REF_H, 740.0, ky);
    var kOffX = state.torsoPxX * kPin + (kx - cx) * (0.013 * b) * kPin;
    var kOffY = state.torsoPxY * kPin - 8.5 * b * kPin * smoothstep(REF_H - 6.0, 440.0, ky);
    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var tailW = smoothstep(ky + 8.0, 595.0, by);
      var td = Math.max(0.0, by - ky);
      var flX = (Math.sin(t * 1.65 - td * 0.022) * 8.5 + Math.cos(t * 2.55 - td * 0.032) * 3.4) * wAmt * gust;
      var bowDist = Math.hypot(bx - kx, by - ky);
      var bowW = (by <= ky + 8.0 ? 1.0 : 0.0) * smoothstep(18.0, 110.0, bowDist);
      var fBX = Math.sin(t * 1.55 + bx * 0.025) * 4.0 * bowW * wAmt * gust;
      out[i * 2] = bx + kOffX + (state.ribbonSpring.x * 0.8 + flX) * tailW + fBX;
      out[i * 2 + 1] = by + kOffY + state.ribbonSpring.y * 0.3 * tailW;
    }
  }

  function deformHead(mesh, state) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var px0 = RIG.pivots.headNeck[0], py0 = RIG.pivots.headNeck[1];
    var fcx = RIG.pivots.faceCenter[0], fcy = RIG.pivots.faceCenter[1];
    var cosA = Math.cos(state.headRoll), sinA = Math.sin(state.headRoll);
    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var rx = bx - px0, ry = by - py0;
      var rotX = rx * cosA - ry * sinA + px0;
      var rotY = rx * sinA + ry * cosA + py0;
      var fdx = (bx - fcx) / 115.0, fdy = (by - fcy) / 120.0;
      var cw = Math.exp(-(fdx * fdx + fdy * fdy) * 1.15);
      var sx = (rotX - bx) + state.headPxX + state.headTurnX * cw;
      var sy = (rotY - by) + state.headPxY + state.headTurnY * cw;
      var g = guardBorders(bx, by, sx, sy, false, false, true, false);
      out[i * 2] = bx + g[0]; out[i * 2 + 1] = by + g[1];
    }
  }

  function deformSideHair(mesh, state, root, spring, pMult, t, phaseOff, guardRight) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var rx0 = root[0], ry0 = root[1];
    var px0 = RIG.pivots.headNeck[0], py0 = RIG.pivots.headNeck[1];
    var cosA = Math.cos(state.headRoll), sinA = Math.sin(state.headRoll);
    var wAmt = settings.wind, gust = 0.72 + 0.42 * state.windGust;
    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var dist = Math.hypot(bx - rx0, by - ry0);
      var tipW = smoothstep(55.0, 500.0, dist);
      var rf = 1.0 - smoothstep(120.0, 480.0, dist);
      var rx = bx - px0, ry = by - py0;
      var rotX = rx * cosA - ry * sinA + px0;
      var rotY = rx * sinA + ry * cosA + py0;
      var sx = (rotX - bx) * (0.35 + 0.65 * rf) + state.headPxX * (0.48 + 0.52 * rf)
             + (spring.x + (Math.sin(t * 1.62 - dist * 0.0085 + phaseOff) * 17.0 + Math.cos(t * 2.5 - dist * 0.013 + phaseOff) * 6.2) * wAmt * gust) * tipW
             + state.mouseX * pMult * tipW;
      var sy = (rotY - by) * (0.35 + 0.65 * rf) + state.headPxY * (0.48 + 0.52 * rf)
             + (spring.y * 0.35 + Math.cos(t * 1.48 - dist * 0.0085 + phaseOff) * 3.0 * wAmt * gust) * tipW;
      var g = guardBorders(bx, by, sx, sy, false, guardRight, true, guardRight);
      out[i * 2] = bx + g[0]; out[i * 2 + 1] = by + g[1];
    }
  }

  function deformBangs(mesh, state, t) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var px0 = RIG.pivots.headNeck[0], py0 = RIG.pivots.headNeck[1];
    var fcx = RIG.pivots.faceCenter[0], fcy = RIG.pivots.faceCenter[1];
    var cosA = Math.cos(state.headRoll), sinA = Math.sin(state.headRoll);
    var wAmt = settings.wind, gust = 0.78 + 0.35 * state.windGust;
    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var rx = bx - px0, ry = by - py0;
      var rotX = rx * cosA - ry * sinA + px0;
      var rotY = rx * sinA + ry * cosA + py0;
      var fdx = (bx - fcx) / 145.0, fdy = (by - fcy) / 150.0;
      var cw = Math.exp(-(fdx * fdx + fdy * fdy) * 0.9);
      var tipW = smoothstep(85.0, 290.0, by);
      var wave = (Math.sin(t * 1.55 + bx * 0.020) * 4.0 + Math.cos(t * 2.4 - bx * 0.030) * 1.6) * tipW * wAmt * gust;
      var sx = (rotX - bx) + state.headPxX + state.headTurnX * (cw * 1.08 + 0.14) + state.bangsSpring.x * tipW + wave;
      var sy = (rotY - by) + state.headPxY + state.headTurnY * (cw * 1.06 + 0.12) + state.bangsSpring.y * tipW * 0.35;
      var g = guardBorders(bx, by, sx, sy, false, false, true, false);
      out[i * 2] = bx + g[0]; out[i * 2 + 1] = by + g[1];
    }
  }

  function deformFgSilverHair(mesh, state, t) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var wAmt = settings.wind, gust = 0.7 + 0.45 * state.windGust;
    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var rightFree = smoothstep(100.0, 1050.0, bx);
      var swayX = (Math.sin(t * 0.92 + by * 0.004) * 9.0 + Math.cos(t * 1.48 - bx * 0.003) * 4.0) * (0.35 + 0.65 * rightFree) * wAmt * gust;
      var swayY = Math.cos(t * 0.85 + bx * 0.004) * 5.0 * wAmt * gust;
      var sx = state.fgHairPxX + state.fgHairSpring.x * (0.4 + 0.6 * rightFree) + swayX;
      var sy = state.fgHairPxY + state.fgHairSpring.y * 0.35 + swayY;
      var g = guardBorders(bx, by, sx, sy, true, false, true, true);
      out[i * 2] = bx + g[0]; out[i * 2 + 1] = by + g[1];
    }
  }

  // ---------------------------------------------------------------------------
  // Particles (Crystal shards + cathedral sparkles/dust)
  // ---------------------------------------------------------------------------
  function initParticles() {
    var rand = mulberry32(20261219);
    var dust = [];
    for (var m = 0; m < 44; m++) {
      dust.push({
        x: rand() * REF_W, y: rand() * REF_H,
        vx: -8 + rand() * -6, vy: -5 + rand() * 10,
        size: 4.5 + rand() * 11.0, phase: rand() * Math.PI * 2,
        alpha: 0.16 + rand() * 0.30, parallax: 0.25 + rand() * 0.35
      });
    }
    var midCrystals = [];
    // Hero composition crystals matching the iconic shards in the original CG (gently floating in 2.5D!)
    var heroCrystals = [
      [710, 225, 118, 0.25, 0, 0.88, 0.42],
      [535, 155,  72, -0.4, 1, 0.82, 0.35],
      [1585, 425, 145, 0.15, 2, 0.90, 0.68],
      [135, 165,  88, 0.55, 3, 0.78, 0.52],
      [440, 315,  64, -0.2, 4, 0.74, 0.38],
      [1620, 745, 112, 0.32, 5, 0.84, 0.72]
    ];
    for (var hi = 0; hi < heroCrystals.length; hi++) {
      var hc = heroCrystals[hi];
      midCrystals.push({
        x: hc[0], y: hc[1], baseX: hc[0], baseY: hc[1], isHero: true,
        vx: 0, vy: 0, size: hc[2], angle: hc[3], vAngle: (hi % 2 === 0 ? 1 : -1) * 0.08,
        tumblePhase: hi * 1.15, tumbleSpeed: 0.48 + (hi % 3) * 0.14,
        cell: hc[4], alpha: hc[5], blur: 0.12, parallax: hc[6]
      });
    }
    for (var i = 0; i < 18; i++) {
      midCrystals.push({
        x: rand() * REF_W, y: rand() * REF_H, isHero: false,
        vx: -12 - rand() * 14, vy: 4 + rand() * 9,
        size: 26 + rand() * 38, angle: rand() * Math.PI * 2,
        vAngle: (rand() - 0.5) * 0.50,
        tumblePhase: rand() * Math.PI * 2, tumbleSpeed: 0.55 + rand() * 0.65,
        cell: i % 8, alpha: 0.52 + rand() * 0.32, blur: 0.22,
        parallax: 0.35 + rand() * 0.32
      });
    }
    var fgAnchors = [
      [140, 740, 150, 0.72], [390, 260, 130, 0.68], [580, 180, 115, 0.62],
      [740, 270, 105, 0.58], [1560, 480, 165, 0.78], [1480, 240, 128, 0.64],
      [1520, 800, 155, 0.72], [680, 840, 140, 0.64], [240, 420, 142, 0.66],
      [1290, 620, 120, 0.58], [860, 680, 125, 0.58]
    ];
    var fgCrystals = fgAnchors.map(function (fa, idx) {
      return {
        x: fa[0] + (rand() - 0.5) * 35, y: fa[1] + (rand() - 0.5) * 35,
        vx: -7 - rand() * 8, vy: 4 + rand() * 7,
        size: fa[2], angle: rand() * Math.PI * 2,
        vAngle: (rand() - 0.5) * 0.28,
        tumblePhase: rand() * Math.PI * 2, tumbleSpeed: 0.40 + rand() * 0.45,
        cell: idx % 8, alpha: fa[3], blur: 1.0,
        parallax: 0.85 + rand() * 0.35
      };
    });
    var sparkles = [];
    for (var k = 0; k < 34; k++) {
      sparkles.push({
        x: rand() * REF_W, y: rand() * REF_H,
        vx: -9 - rand() * 10, vy: -4 + rand() * 9,
        size: 3.5 + rand() * 6.5, phase: rand() * Math.PI * 2,
        alpha: 0.26 + rand() * 0.42, parallax: 0.55 + rand() * 0.50
      });
    }
    return { dust: dust, midCrystals: midCrystals, fgCrystals: fgCrystals, sparkles: sparkles };
  }

  function stepCrystalList(list, dt, t, gust, px, py, outBuf, limit) {
    var count = Math.min(list.length, limit);
    var wb = 0.80 + 0.40 * gust;
    for (var i = 0; i < count; i++) {
      var p = list[i];
      if (p.isHero) {
        p.x = p.baseX + Math.sin(t * 0.62 + p.tumblePhase) * 14.0;
        p.y = p.baseY + Math.cos(t * 0.50 + p.tumblePhase) * 18.0;
        p.angle += p.vAngle * dt;
      } else {
        p.x += (p.vx * wb + Math.sin(t * 0.65 + p.tumblePhase) * 6.5) * dt;
        p.y += (p.vy + Math.cos(t * 0.52 + p.tumblePhase) * 5.0) * dt;
        p.angle += p.vAngle * dt;
        var pad = p.size + 40;
        if (p.x < -pad) p.x = REF_W + pad;
        if (p.y > REF_H + pad) { p.y = -pad; p.x = (p.x + 280) % REF_W; }
      }
      var sx = p.size * (p.isHero ? (0.86 + 0.14 * Math.cos(t * p.tumbleSpeed + p.tumblePhase)) : (0.62 + 0.38 * Math.cos(t * p.tumbleSpeed + p.tumblePhase)));
      var pxD = p.x + px * p.parallax, pyD = p.y + py * p.parallax;
      var ef = 1.0;
      if (!p.isHero) {
        var pad2 = p.size + 40;
        ef = smoothstep(-pad2 * 0.7, 45.0, p.x) * (1.0 - smoothstep(REF_W - 45.0, REF_W + pad2 * 0.7, p.x))
           * smoothstep(-pad2 * 0.7, 45.0, p.y) * (1.0 - smoothstep(REF_H - 45.0, REF_H + pad2 * 0.7, p.y));
      }
      var fdx = (pxD - 1105.0) / 195.0, fdy = (pyD - 192.0) / 165.0;
      ef *= smoothstep(0.65, 1.25, Math.hypot(fdx, fdy));
      var off = i * 8;
      outBuf[off] = pxD; outBuf[off + 1] = pyD; outBuf[off + 2] = sx; outBuf[off + 3] = p.size;
      outBuf[off + 4] = p.angle; outBuf[off + 5] = p.cell; outBuf[off + 6] = p.alpha * ef; outBuf[off + 7] = p.blur;
    }
    return count;
  }

  function stepDustList(list, dt, t, px, py, outBuf, limit, avoidFace) {
    var count = Math.min(list.length, limit);
    for (var i = 0; i < count; i++) {
      var d = list[i];
      d.x += d.vx * dt; d.y += (d.vy + Math.sin(t * 0.8 + d.phase) * 3.0) * dt;
      if (d.x < -20) d.x = REF_W + 20;
      if (d.y > REF_H + 20) d.y = -20;
      if (d.y < -20) d.y = REF_H + 20;
      var pxD = d.x + px * d.parallax, pyD = d.y + py * d.parallax;
      var tw = 0.5 + 0.5 * Math.sin(t * 1.5 + d.phase);
      if (avoidFace) {
        tw *= smoothstep(0.65, 1.25, Math.hypot((pxD - 1105.0) / 170.0, (pyD - 192.0) / 145.0));
      }
      var off = i * 8;
      outBuf[off] = pxD; outBuf[off + 1] = pyD; outBuf[off + 2] = d.size; outBuf[off + 3] = d.size;
      outBuf[off + 4] = 0; outBuf[off + 5] = 0; outBuf[off + 6] = d.alpha * tw; outBuf[off + 7] = 0;
    }
    return count;
  }

  // ---------------------------------------------------------------------------
  // Bootstrap & Render Loop
  // ---------------------------------------------------------------------------
  var canvas = document.getElementById("glcanvas");
  var gl = canvas.getContext("webgl2", {
    alpha: false, antialias: true, depth: false, stencil: false,
    powerPreference: "high-performance", preserveDrawingBuffer: isCaptureMode
  });
  if (!gl) { console.error("WebGL2 is not supported."); return; }

  var quadVBO = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadVBO);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  var quadVAO = gl.createVertexArray();
  gl.bindVertexArray(quadVAO);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  var MAX_INSTANCES = 128;
  var instanceData = new Float32Array(MAX_INSTANCES * 8);
  var pCornerVBO = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, pCornerVBO);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.5,-0.5, 0.5,-0.5, -0.5,0.5, 0.5,-0.5, 0.5,0.5, -0.5,0.5]), gl.STATIC_DRAW);
  var pInstVBO = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, pInstVBO);
  gl.bufferData(gl.ARRAY_BUFFER, instanceData, gl.DYNAMIC_DRAW);
  var particleVAO = gl.createVertexArray();
  gl.bindVertexArray(particleVAO);
  gl.bindBuffer(gl.ARRAY_BUFFER, pCornerVBO);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, pInstVBO);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 32, 0); gl.vertexAttribDivisor(1, 1);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 8); gl.vertexAttribDivisor(2, 1);
  gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 32, 24); gl.vertexAttribDivisor(3, 1);
  gl.bindVertexArray(null);

  var progBG = createProgram(gl, VS_BG, FS_BG);
  var progLayer = createProgram(gl, VS_MESH, FS_LAYER);
  var progHair = createProgram(gl, VS_MESH, FS_HAIR);
  var progTorso = createProgram(gl, VS_MESH, FS_TORSO);
  var progHead = createProgram(gl, VS_MESH, FS_HEAD);
  var progShadow = createProgram(gl, VS_MESH, FS_HEAD_SHADOW);
  var progCrystal = createProgram(gl, VS_PARTICLE, FS_CRYSTAL);
  var progDust = createProgram(gl, VS_PARTICLE, FS_DUST);
  var progPost = createProgram(gl, VS_FULLSCREEN, FS_POST);

  var meshes = {
    hairBack: createArtMesh(gl, RIG.meshes.hairBack),
    torso: createArtMesh(gl, RIG.meshes.torso),
    ribbonFront: createArtMesh(gl, RIG.meshes.ribbonFront),
    head: createArtMesh(gl, RIG.meshes.head),
    hairSideLeft: createArtMesh(gl, RIG.meshes.hairSideLeft),
    hairSideRight: createArtMesh(gl, RIG.meshes.hairSideRight),
    hairBangs: createArtMesh(gl, RIG.meshes.hairBangs),
    fgSilverHair: createArtMesh(gl, RIG.meshes.fgSilverHair)
  };

  var sceneFBO = gl.createFramebuffer(), sceneTex = gl.createTexture(), fboW = 0, fboH = 0;
  function ensureSize() {
    var dpr = isCaptureMode ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    var w = Math.max(2, Math.floor(window.innerWidth * dpr));
    var h = Math.max(2, Math.floor(window.innerHeight * dpr));
    if (canvas.width !== w || canvas.height !== h || fboW !== w || fboH !== h) {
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

  var rand = mulberry32(812345);
  var particles = initParticles();
  var M = RIG.motion;
  var sim = {
    time: 0, targetMouseX: 0, targetMouseY: 0,
    gazeMouseX: 0, gazeMouseY: 0, headMouseX: 0, headMouseY: 0, camMouseX: 0, camMouseY: 0,
    mouseX: 0, mouseY: 0,
    breath: 0, breathLag: 0, breathZoom: 1.0, windGust: 0.6,
    camPxX: 0, camPxY: 0, torsoPxX: 0, torsoPxY: 0, headPxX: 0, headPxY: 0,
    headRoll: 0, headTurnX: 0, headTurnY: 0, fgHairPxX: 0, fgHairPxY: 0,
    idleGazeX: 0, idleGazeY: 0,
    blinkVal: 0, blinkDip: 0, blinkTimer: 5.4, blinkPhase: -1, blinkGapElapsed: -1,
    blinkDurScale: 1.0, blinkPendingDouble: false,
    hairBackSpring: createSpring(M.springs.hairBack.k, M.springs.hairBack.d),
    hairLeftSpring: createSpring(M.springs.hairSideLeft.k, M.springs.hairSideLeft.d),
    hairRightSpring: createSpring(M.springs.hairSideRight.k, M.springs.hairSideRight.d),
    bangsSpring: createSpring(M.springs.hairBangs.k, M.springs.hairBangs.d),
    ribbonSpring: createSpring(M.springs.ribbon.k, M.springs.ribbon.d),
    fgHairSpring: createSpring(M.springs.fgHair.k, M.springs.fgHair.d)
  };

  function triggerBlink(isDouble) {
    if (sim.blinkPhase < 0 && sim.blinkGapElapsed < 0) {
      sim.blinkPhase = 0; sim.blinkDurScale = 1.0; sim.blinkPendingDouble = !!isDouble;
    }
  }

  function stepSimulation(dt) {
    dt = clamp(dt, 0.0001, 0.05);
    sim.time += dt;
    var t = sim.time, pAmt = settings.parallax, wAmt = settings.wind;
    var mx = sim.targetMouseX * pAmt, my = sim.targetMouseY * pAmt;
    sim.gazeMouseX += (mx - sim.gazeMouseX) * expAlpha(dt, M.tauGaze);
    sim.gazeMouseY += (my - sim.gazeMouseY) * expAlpha(dt, M.tauGaze);
    sim.headMouseX += (mx - sim.headMouseX) * expAlpha(dt, M.tauHead);
    sim.headMouseY += (my - sim.headMouseY) * expAlpha(dt, M.tauHead);
    sim.camMouseX += (mx - sim.camMouseX) * expAlpha(dt, M.tauCamera);
    sim.camMouseY += (my - sim.camMouseY) * expAlpha(dt, M.tauCamera);
    sim.mouseX = sim.headMouseX; sim.mouseY = sim.headMouseY;

    var bAng = (t / M.breathPeriod) * Math.PI * 2.0;
    sim.breath = clamp(0.5 - 0.48 * Math.cos(bAng) + 0.07 * Math.sin(bAng * 2.0 - 0.4), 0.0, 1.0);
    var bAngLag = ((t - 0.28) / M.breathPeriod) * Math.PI * 2.0;
    sim.breathLag = clamp(0.5 - 0.48 * Math.cos(bAngLag) + 0.07 * Math.sin(bAngLag * 2.0 - 0.4), 0.0, 1.0);
    sim.breathZoom = 1.0 + 0.0028 * Math.sin(t * 0.38);

    if (sim.blinkPhase < 0 && sim.blinkGapElapsed < 0) {
      sim.blinkTimer -= dt;
      if (sim.blinkTimer <= 0) {
        triggerBlink(rand() < M.doubleBlinkProb);
        sim.blinkTimer = M.blinkMinInterval + rand() * (M.blinkMaxInterval - M.blinkMinInterval);
      }
    }
    if (sim.blinkGapElapsed >= 0) {
      sim.blinkGapElapsed += dt; sim.blinkVal = 0;
      if (sim.blinkGapElapsed >= M.doubleBlinkGapDur) {
        sim.blinkGapElapsed = -1; sim.blinkPhase = 0; sim.blinkDurScale = 0.78;
      }
    } else if (sim.blinkPhase >= 0) {
      sim.blinkPhase += dt;
      var sc = sim.blinkDurScale, cD = M.blinkCloseDur * sc, hD = M.blinkHoldDur * sc, oD = M.blinkOpenDur * sc;
      if (sim.blinkPhase < cD) {
        var u1 = sim.blinkPhase / cD; sim.blinkVal = u1 * u1 * (3.0 - 2.0 * u1);
      } else if (sim.blinkPhase < cD + hD) {
        sim.blinkVal = 1.0;
      } else if (sim.blinkPhase < cD + hD + oD) {
        var u2 = (sim.blinkPhase - cD - hD) / oD;
        var eo = 1.0 - Math.pow(1.0 - u2, 2.2);
        sim.blinkVal = 1.0 - eo * eo * (3.0 - 2.0 * eo);
      } else {
        sim.blinkVal = 0.0; sim.blinkPhase = -1;
        if (sim.blinkPendingDouble) { sim.blinkPendingDouble = false; sim.blinkGapElapsed = 0; }
      }
    } else {
      sim.blinkVal = 0.0;
    }
    sim.blinkDip += (sim.blinkVal - sim.blinkDip) * expAlpha(dt, 0.08);

    var idleF = 1.0 - smoothstep(0.05, 0.25, Math.hypot(sim.targetMouseX, sim.targetMouseY));
    sim.idleGazeX = (Math.sin(t * 0.45) * 0.8 + Math.cos(t * 0.22) * 0.4) * idleF;
    sim.idleGazeY = (Math.cos(t * 0.37) * 0.45 + Math.sin(t * 0.18) * 0.2) * idleF;

    sim.camPxX = sim.camMouseX * M.bgParallaxX + Math.sin(t * 0.32) * 5.8;
    sim.camPxY = sim.camMouseY * M.bgParallaxY + Math.cos(t * 0.26) * 2.8;
    sim.torsoPxX = sim.headMouseX * M.torsoParallaxX + Math.sin(t * 0.50) * 3.0;
    sim.torsoPxY = sim.headMouseY * M.torsoParallaxY + Math.cos(t * 0.42) * 1.2;
    sim.headPxX = sim.headMouseX * M.headParallaxX + Math.sin(t * 0.54 - 0.35) * 4.2;
    sim.headPxY = sim.headMouseY * M.headParallaxY - 4.4 * sim.breathLag + sim.blinkDip * 0.9;
    sim.headRoll = clamp(-sim.headMouseX * 0.026 + sim.headMouseY * 0.008 + Math.sin(t * 0.40) * 0.017, -M.headRollMaxRad, M.headRollMaxRad);
    sim.headTurnX = sim.headMouseX * M.headTurnWarpX + Math.sin(t * 0.36) * 1.3 * idleF;
    sim.headTurnY = sim.headMouseY * M.headTurnWarpY + Math.cos(t * 0.30) * 0.6 * idleF;
    sim.fgHairPxX = sim.headMouseX * M.fgHairParallaxX + Math.sin(t * 0.38 + 0.5) * 6.0;
    sim.fgHairPxY = sim.headMouseY * M.fgHairParallaxY + Math.cos(t * 0.31) * 3.0;

    var gust = clamp(0.60 + 0.36 * Math.sin(t * 0.46) * Math.cos(t * 0.30 + 0.7) + 0.14 * Math.sin(t * 0.85), 0.18, 1.22);
    sim.windGust = gust;
    var windX = (Math.sin(t * 0.84) * 9.5 + Math.cos(t * 1.38) * 3.6) * gust * wAmt;
    var windY = (Math.cos(t * 0.72) * 3.2 + Math.sin(t * 1.25) * 1.4) * gust * wAmt;

    stepSpring(sim.hairBackSpring, -sim.headMouseX * 10.0 + windX * 1.15, -sim.headMouseY * 4.0 + windY, dt);
    stepSpring(sim.hairLeftSpring, -sim.headMouseX * 9.0 + windX * 0.95, -sim.headMouseY * 3.2 + sim.breath * 1.8, dt);
    stepSpring(sim.hairRightSpring, -sim.headMouseX * 9.5 + windX * 1.0, -sim.headMouseY * 3.2 + sim.breath * 1.8, dt);
    stepSpring(sim.bangsSpring, -sim.headMouseX * 3.5 + windX * 0.38, -sim.headMouseY * 1.4, dt);
    stepSpring(sim.ribbonSpring, -sim.headMouseX * 9.5 + windX * 1.1, -sim.headMouseY * 3.0 + sim.breath * 2.5, dt);
    stepSpring(sim.fgHairSpring, -sim.headMouseX * 6.5 + windX * 0.65, -sim.headMouseY * 2.8, dt);

    deformBackHair(meshes.hairBack, sim, t);
    deformTorso(meshes.torso, sim, t);
    deformRibbon(meshes.ribbonFront, sim, t);
    deformHead(meshes.head, sim);
    deformSideHair(meshes.hairSideLeft, sim, RIG.pivots.hairLeftRoot, sim.hairLeftSpring, 3.2, t, 0.2, false);
    deformSideHair(meshes.hairSideRight, sim, RIG.pivots.hairRightRoot, sim.hairRightSpring, 3.0, t, 1.5, true);
    deformBangs(meshes.hairBangs, sim, t);
    deformFgSilverHair(meshes.fgSilverHair, sim, t);
  }

  var textures = null, bgSource = null;

  function computeViewScale() {
    var viewAspect = fboW / fboH, refAspect = REF_W / REF_H;
    var over = RIG.overscan * sim.breathZoom;
    return viewAspect >= refAspect ? [over, over * (viewAspect / refAspect)] : [over * (refAspect / viewAspect), over];
  }

  function drawHair(mesh, tex, rimBias, viewScale) {
    uploadMeshPositions(gl, mesh);
    gl.useProgram(progHair);
    gl.uniform2f(gl.getUniformLocation(progHair, "uRefSize"), REF_W, REF_H);
    gl.uniform2f(gl.getUniformLocation(progHair, "uViewScale"), viewScale[0], viewScale[1]);
    gl.uniform1f(gl.getUniformLocation(progHair, "uTime"), sim.time);
    gl.uniform1f(gl.getUniformLocation(progHair, "uLightStrength"), settings.lighting);
    gl.uniform1f(gl.getUniformLocation(progHair, "uRimBias"), rimBias);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(gl.getUniformLocation(progHair, "uTex"), 0);
    gl.bindVertexArray(mesh.vao); gl.drawElements(gl.TRIANGLES, mesh.indexCount, gl.UNSIGNED_SHORT, 0);
  }

  function drawLayer(mesh, tex, alpha, viewScale) {
    uploadMeshPositions(gl, mesh);
    gl.useProgram(progLayer);
    gl.uniform2f(gl.getUniformLocation(progLayer, "uRefSize"), REF_W, REF_H);
    gl.uniform2f(gl.getUniformLocation(progLayer, "uViewScale"), viewScale[0], viewScale[1]);
    gl.uniform1f(gl.getUniformLocation(progLayer, "uAlpha"), alpha);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(gl.getUniformLocation(progLayer, "uTex"), 0);
    gl.bindVertexArray(mesh.vao); gl.drawElements(gl.TRIANGLES, mesh.indexCount, gl.UNSIGNED_SHORT, 0);
  }

  function drawParticles(prog, tex, count, viewScale) {
    if (count <= 0) return;
    gl.useProgram(prog);
    gl.uniform2f(gl.getUniformLocation(prog, "uRefSize"), REF_W, REF_H);
    gl.uniform2f(gl.getUniformLocation(prog, "uViewScale"), viewScale[0], viewScale[1]);
    if (tex) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(gl.getUniformLocation(prog, "uAtlas"), 0); }
    gl.bindBuffer(gl.ARRAY_BUFFER, pInstVBO);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, instanceData.subarray(0, count * 8));
    gl.bindVertexArray(particleVAO); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count);
  }

  function renderFrame(dtStep) {
    if (!textures) return;
    ensureSize(); bgSource.update();
    var viewScale = computeViewScale();

    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFBO);
    gl.viewport(0, 0, fboW, fboH);
    gl.disable(gl.BLEND);

    var useDepth = (!bgSource.isVideoActive() || RIG.backgroundVideo.useDepthParallax !== false) ? 1.0 : 0.0;
    gl.useProgram(progBG);
    gl.uniform2f(gl.getUniformLocation(progBG, "uViewScale"), viewScale[0], viewScale[1]);
    gl.uniform2f(gl.getUniformLocation(progBG, "uCamOffsetUV"), sim.camPxX / REF_W, sim.camPxY / REF_H);
    gl.uniform2f(gl.getUniformLocation(progBG, "uDepthDispUV"),
      (sim.camMouseX * M.bgDepthDispX + Math.sin(sim.time * 0.32) * 3.0) / REF_W,
      (sim.camMouseY * M.bgDepthDispY + Math.cos(sim.time * 0.26) * 1.5) / REF_H);
    gl.uniform1f(gl.getUniformLocation(progBG, "uTime"), sim.time);
    gl.uniform1f(gl.getUniformLocation(progBG, "uLightStrength"), settings.lighting);
    gl.uniform1f(gl.getUniformLocation(progBG, "uUseDepth"), useDepth);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, bgSource.getTexture()); gl.uniform1i(gl.getUniformLocation(progBG, "uBgTex"), 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, textures.bgDepth); gl.uniform1i(gl.getUniformLocation(progBG, "uDepthTex"), 1);
    gl.bindVertexArray(quadVAO); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    // Far dust & mid crystals
    var cDust = stepDustList(particles.dust, dtStep, sim.time, -sim.camPxX * 0.4, -sim.camPxY * 0.4, instanceData, Math.min(Math.round(particles.dust.length * clamp(settings.particles, 0, 1.5)), MAX_INSTANCES), false);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE); drawParticles(progDust, null, cDust, viewScale);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    var cMid = stepCrystalList(particles.midCrystals, dtStep, sim.time, sim.windGust, -sim.camPxX * 0.35, -sim.camPxY * 0.35, instanceData, Math.min(Math.round(particles.midCrystals.length * clamp(settings.particles, 0, 1.5)), MAX_INSTANCES));
    drawParticles(progCrystal, textures.crystalAtlas, cMid, viewScale);

    // Character
    drawHair(meshes.hairBack, textures.hairBack, 0.9, viewScale);

    uploadMeshPositions(gl, meshes.torso);
    gl.useProgram(progTorso);
    gl.uniform2f(gl.getUniformLocation(progTorso, "uRefSize"), REF_W, REF_H);
    gl.uniform2f(gl.getUniformLocation(progTorso, "uViewScale"), viewScale[0], viewScale[1]);
    gl.uniform2f(gl.getUniformLocation(progTorso, "uChinDeltaUV"), (sim.headPxX - sim.torsoPxX) / REF_W, (sim.headPxY - sim.torsoPxY) / REF_H);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, textures.torso); gl.uniform1i(gl.getUniformLocation(progTorso, "uTex"), 0);
    gl.bindVertexArray(meshes.torso.vao); gl.drawElements(gl.TRIANGLES, meshes.torso.indexCount, gl.UNSIGNED_SHORT, 0);

    drawLayer(meshes.ribbonFront, textures.ribbonFront, 1.0, viewScale);

    uploadMeshPositions(gl, meshes.head);
    gl.useProgram(progHead);
    gl.uniform2f(gl.getUniformLocation(progHead, "uRefSize"), REF_W, REF_H);
    gl.uniform2f(gl.getUniformLocation(progHead, "uViewScale"), viewScale[0], viewScale[1]);
    var gazePxX = Math.tanh(sim.gazeMouseX * 1.15) * M.gazeMaxX + sim.idleGazeX;
    var gazePxY = Math.tanh(sim.gazeMouseY * 1.15) * M.gazeMaxY + sim.idleGazeY;
    gl.uniform2f(gl.getUniformLocation(progHead, "uGazeUV"), gazePxX / REF_W, gazePxY / REF_H);
    gl.uniform1f(gl.getUniformLocation(progHead, "uBlink"), sim.blinkVal);
    [["uHeadOpen", textures.headOpen], ["uHeadSclera", textures.headSclera], ["uEyesIris", textures.eyesIris],
     ["uBlinkHalf", textures.headBlinkHalf], ["uBlinkClosed", textures.headBlinkClosed], ["uEyeMask", textures.eyeMask]
    ].forEach(function (pair, idx) {
      gl.activeTexture(gl.TEXTURE0 + idx); gl.bindTexture(gl.TEXTURE_2D, pair[1]);
      gl.uniform1i(gl.getUniformLocation(progHead, pair[0]), idx);
    });
    gl.bindVertexArray(meshes.head.vao); gl.drawElements(gl.TRIANGLES, meshes.head.indexCount, gl.UNSIGNED_SHORT, 0);

    gl.useProgram(progShadow);
    gl.uniform2f(gl.getUniformLocation(progShadow, "uRefSize"), REF_W, REF_H);
    gl.uniform2f(gl.getUniformLocation(progShadow, "uViewScale"), viewScale[0], viewScale[1]);
    gl.uniform2f(gl.getUniformLocation(progShadow, "uBangsOffUV"), (3.0 + sim.bangsSpring.x * 0.4) / REF_W, (4.5 + sim.bangsSpring.y * 0.4) / REF_H);
    gl.uniform2f(gl.getUniformLocation(progShadow, "uLeftOffUV"), (3.2 + sim.hairLeftSpring.x * 0.3) / REF_W, (4.2 + sim.hairLeftSpring.y * 0.3) / REF_H);
    gl.uniform2f(gl.getUniformLocation(progShadow, "uRightOffUV"), (2.5 + sim.hairRightSpring.x * 0.3) / REF_W, (4.2 + sim.hairRightSpring.y * 0.3) / REF_H);
    [["uHeadOpen", textures.headOpen], ["uHairBangs", textures.hairBangs], ["uHairLeft", textures.hairSideLeft], ["uHairRight", textures.hairSideRight]]
      .forEach(function (pair, idx) {
        gl.activeTexture(gl.TEXTURE0 + idx); gl.bindTexture(gl.TEXTURE_2D, pair[1]);
        gl.uniform1i(gl.getUniformLocation(progShadow, pair[0]), idx);
      });
    gl.bindVertexArray(meshes.head.vao); gl.drawElements(gl.TRIANGLES, meshes.head.indexCount, gl.UNSIGNED_SHORT, 0);

    drawHair(meshes.hairSideLeft, textures.hairSideLeft, 0.5, viewScale);
    drawHair(meshes.hairSideRight, textures.hairSideRight, 1.0, viewScale);
    drawHair(meshes.hairBangs, textures.hairBangs, 0.7, viewScale);

    // Foreground sparkles + bokeh crystals
    var cSp = stepDustList(particles.sparkles, dtStep, sim.time, sim.headMouseX * 20.0, sim.headMouseY * 11.0, instanceData, Math.min(Math.round(particles.sparkles.length * clamp(settings.particles, 0, 1.5)), MAX_INSTANCES), true);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE); drawParticles(progDust, null, cSp, viewScale);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    var cFg = stepCrystalList(particles.fgCrystals, dtStep, sim.time, sim.windGust, sim.headMouseX * M.fgPetalParallaxX, sim.headMouseY * M.fgPetalParallaxY, instanceData, Math.min(Math.round(particles.fgCrystals.length * clamp(settings.particles, 0, 1.5)), MAX_INSTANCES));
    drawParticles(progCrystal, textures.crystalBokehAtlas, cFg, viewScale);

    // Extreme foreground out-of-focus silver hair layer (strong parallax depth!)
    drawLayer(meshes.fgSilverHair, textures.fgSilverHair, 1.0, viewScale);

    // Post-processing
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, fboW, fboH);
    gl.disable(gl.BLEND);
    gl.useProgram(progPost);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sceneTex); gl.uniform1i(gl.getUniformLocation(progPost, "uScene"), 0);
    gl.uniform2f(gl.getUniformLocation(progPost, "uTexel"), 1.0 / fboW, 1.0 / fboH);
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

  var keys = Object.keys(RIG.assets);
  var readyResolve;
  if (isCaptureMode) {
    global.__captureReady = new Promise(function (res) { readyResolve = res; });
    global.__captureStep = function (dt, mx, my, opts) {
      opts = opts || {};
      sim.targetMouseX = clamp(mx, -1.0, 1.0);
      sim.targetMouseY = clamp(my, -1.0, 1.0);
      if (opts.blink) triggerBlink(!!opts.doubleBlink);
      stepSimulation(dt); renderFrame(dt); gl.finish();
    };
  }

  Promise.all(keys.map(function (k) {
    return loadTexture(gl, RIG.assets[k]).then(function (tex) { return [k, tex]; });
  })).then(function (pairs) {
    textures = {};
    for (var i = 0; i < pairs.length; i++) textures[pairs[i][0]] = pairs[i][1];
    bgSource = createBackgroundSource(gl, RIG.backgroundVideo, textures.bgClean);
    global.WALLPAPER_BG_SLOT = bgSource;
    ensureSize(); stepSimulation(0.016); renderFrame(0.016); gl.finish();
    if (isCaptureMode) { readyResolve(true); return; }
    var lastTime = performance.now(), accum = 0;
    function frameLoop(now) {
      requestAnimationFrame(frameLoop);
      if (isPaused) { lastTime = now; return; }
      var elapsed = (now - lastTime) / 1000.0; lastTime = now;
      if (elapsed <= 0 || elapsed > 0.25) elapsed = 1.0 / 60.0;
      accum += elapsed;
      if (accum + 0.001 < 1.0 / Math.max(settings.fpsLimit, 15)) return;
      var stepDt = Math.min(accum, 0.05); accum = 0;
      stepSimulation(stepDt); renderFrame(stepDt);
    }
    requestAnimationFrame(frameLoop);
  }).catch(function (err) { console.error("Wallpaper init failed:", err); });
})(window);
