(function (global) {
  "use strict";

  var RIG = global.WALLPAPER_RIG;
  var REF_W = RIG.width;
  var REF_H = RIG.height;

  // ---------------------------------------------------------------------------
  // User-configurable properties (Wallpaper Engine properties API)
  // ---------------------------------------------------------------------------
  var settings = {
    parallax: 1.0,
    glitch: 1.0,
    petals: 1.0,
    wind: 1.0,
    lighting: 1.0,
    fpsLimit: 60
  };

  var isCaptureMode = /[?&]capture=1(?:&|$)/.test(window.location.search);

  // ---------------------------------------------------------------------------
  // Math & Spring Helpers (zero allocation in render loop)
  // ---------------------------------------------------------------------------
  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function smoothstep(edge0, edge1, x) {
    var t = clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0);
    return t * t * (3.0 - 2.0 * t);
  }

  function mix(a, b, t) {
    return a + (b - a) * t;
  }

  function expAlpha(dt, tau) {
    return tau <= 0.0001 ? 1.0 : 1.0 - Math.exp(-dt / tau);
  }

  function createSpring(stiffness, damping) {
    return { x: 0, y: 0, vx: 0, vy: 0, k: stiffness, d: damping };
  }

  function stepSpring(s, tx, ty, dt) {
    var subDt = Math.min(dt, 0.033);
    var ax = (tx - s.x) * s.k - s.vx * s.d;
    var ay = (ty - s.y) * s.k - s.vy * s.d;
    s.vx += ax * subDt;
    s.vy += ay * subDt;
    s.x += s.vx * subDt;
    s.y += s.vy * subDt;
  }

  // Deterministic PRNG for particles & blink scheduler
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------------------------------------------------------------------------
  // WebGL2 Helpers & Background Video Slot
  // ---------------------------------------------------------------------------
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
      if (window.location.protocol !== "file:") {
        img.crossOrigin = "anonymous";
      }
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
      img.onerror = function () {
        reject(new Error("Failed to load texture: " + url));
      };
      img.src = url;
    });
  }

  function createBackgroundSource(gl, cfg, staticBgTex) {
    cfg = cfg || {};
    var videoEl = null;
    var videoTex = null;
    var videoReady = false;
    var lastVideoTime = -1;

    function detachVideo() {
      if (videoEl) {
        try {
          videoEl.pause();
          videoEl.removeAttribute("src");
          videoEl.load();
        } catch (e) {}
        videoEl = null;
      }
      videoReady = false;
      lastVideoTime = -1;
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
      v.muted = true;
      v.loop = opts.loop !== undefined ? !!opts.loop : (cfg.loop !== false);
      v.playsInline = true;
      v.playbackRate = opts.playbackRate || cfg.playbackRate || 1.0;
      if (window.location.protocol !== "file:") {
        v.crossOrigin = "anonymous";
      }
      v.addEventListener("canplay", function () {
        videoReady = true;
        var p = v.play();
        if (p && p.catch) p.catch(function () {});
      });
      v.addEventListener("error", function () {
        videoReady = false;
      });
      v.src = src;
      videoEl = v;
    }

    if (cfg.enabled && cfg.src) {
      attachVideo(cfg.src, cfg);
    }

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
      isVideoActive: function () {
        return !!(videoEl && videoReady && lastVideoTime >= 0);
      }
    };
  }

  // ---------------------------------------------------------------------------
  // ArtMesh Builder (tight bounding-box grid with pre-allocated CPU buffers)
  // ---------------------------------------------------------------------------
  function createArtMesh(gl, cfg) {
    var x0 = cfg.bbox[0], y0 = cfg.bbox[1], x1 = cfg.bbox[2], y1 = cfg.bbox[3];
    var cols = cfg.cols, rows = cfg.rows;
    var vCount = (cols + 1) * (rows + 1);
    var basePos = new Float32Array(vCount * 2);
    var defPos = new Float32Array(vCount * 2);
    var uvs = new Float32Array(vCount * 2);

    var idx = 0;
    for (var r = 0; r <= rows; r++) {
      var ty = r / rows;
      var py = y0 + (y1 - y0) * ty;
      var v = py / REF_H;
      for (var c = 0; c <= cols; c++) {
        var tx = c / cols;
        var px = x0 + (x1 - x0) * tx;
        var u = px / REF_W;
        basePos[idx * 2] = px;
        basePos[idx * 2 + 1] = py;
        defPos[idx * 2] = px;
        defPos[idx * 2 + 1] = py;
        uvs[idx * 2] = u;
        uvs[idx * 2 + 1] = v;
        idx++;
      }
    }

    var triCount = cols * rows * 2;
    var indices = new Uint16Array(triCount * 3);
    var ptr = 0;
    for (var r2 = 0; r2 < rows; r2++) {
      for (var c2 = 0; c2 < cols; c2++) {
        var tl = r2 * (cols + 1) + c2;
        var tr = tl + 1;
        var bl = tl + (cols + 1);
        var br = bl + 1;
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

    return {
      vao: vao,
      posBuf: posBuf,
      basePos: basePos,
      defPos: defPos,
      vCount: vCount,
      indexCount: indices.length
    };
  }

  function uploadMeshPositions(gl, mesh) {
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.posBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, mesh.defPos);
  }

  // ---------------------------------------------------------------------------
  // GLSL Shaders (WebGL2 GLSL ES 3.00)
  // ---------------------------------------------------------------------------
  var VS_MESH = `#version 300 es
    precision highp float;
    layout(location = 0) in vec2 aPixelPos;
    layout(location = 1) in vec2 aUV;
    uniform vec2 uRefSize;
    uniform vec2 uViewScale;
    out vec2 vUV;
    void main() {
      vec2 ndc = vec2(
        (aPixelPos.x / uRefSize.x) * 2.0 - 1.0,
        1.0 - (aPixelPos.y / uRefSize.y) * 2.0
      );
      gl_Position = vec4(ndc * uViewScale, 0.0, 1.0);
      vUV = aUV;
    }
  `;

  var VS_FULLSCREEN = `#version 300 es
    precision highp float;
    layout(location = 0) in vec2 aPos;
    out vec2 vUV;
    void main() {
      vUV = aPos * 0.5 + 0.5;
      gl_Position = vec4(aPos, 0.0, 1.0);
    }
  `;

  var VS_BG = `#version 300 es
    precision highp float;
    layout(location = 0) in vec2 aPos;
    uniform vec2 uViewScale;
    out vec2 vUV;
    out vec2 vScreenUV;
    void main() {
      vec2 refNdc = aPos / uViewScale;
      vUV = vec2(refNdc.x * 0.5 + 0.5, 0.5 - refNdc.y * 0.5);
      vScreenUV = aPos * 0.5 + 0.5;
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
      // Near objects (bright depth) displace less than far background -> true monotonic parallax
      vec2 dispUV = baseUV - uDepthDispUV * (d * uUseDepth);
      vec3 col = texture(uBgTex, clamp(dispUV, 0.001, 0.999)).rgb;

      // Upper-left window atmospheric light breath
      float winDist = length((dispUV - vec2(0.08, 0.12)) * vec2(1.0, 1.35));
      float winBreath = 0.65 + 0.35 * sin(uTime * 0.55);
      float winGlow = exp(-winDist * 2.0) * (0.028 * winBreath) * uLightStrength;
      col += vec3(0.95, 0.93, 1.0) * winGlow * (1.0 - col * 0.45);

      // Subtle drifting corridor mist in far depth zone (d < 0.35)
      float farMask = 1.0 - smoothstep(0.12, 0.38, d);
      float mistWave = 0.5 + 0.5 * sin(dispUV.x * 11.0 - uTime * 0.32 + sin(dispUV.y * 7.0 + uTime * 0.21));
      float mistBand = exp(-pow((dispUV.y - 0.56) * 3.8, 2.0));
      col += vec3(0.90, 0.89, 0.98) * (farMask * mistWave * mistBand * 0.032 * uLightStrength);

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
      if (c.a < 0.002) {
        fragColor = vec4(c.rgb, 0.0);
        return;
      }
      // Cool silver-lavender traveling silk sheen synchronized with upper-left backlight
      float luma = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      float leftLit = smoothstep(0.66, 0.22, vUV.x);
      float diagWave = 0.5 + 0.5 * sin(vUV.x * 7.5 + vUV.y * 5.2 - uTime * 0.82);
      float sheenMask = pow(diagWave, 2.4) * smoothstep(0.32, 0.86, luma) * (0.28 + 0.72 * leftLit);
      float rimGlow = leftLit * smoothstep(0.55, 0.95, luma) * (0.65 + 0.35 * sin(uTime * 0.55 + vUV.y * 3.0)) * uRimBias;
      float boost = (sheenMask * 0.055 + rimGlow * 0.038) * uLightStrength;
      vec3 col = 1.0 - (1.0 - c.rgb) * (1.0 - vec3(0.95, 0.93, 1.0) * boost);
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
      // Soft dynamic chin shadow cast onto upper neck
      vec2 chinCenter = vec2(0.545, 0.428) + uChinDeltaUV;
      vec2 d = (vUV - chinCenter) * vec2(1.0, 2.2);
      float dist = length(d);
      float neckBand = smoothstep(0.34, 0.40, vUV.y) * (1.0 - smoothstep(0.45, 0.52, vUV.y));
      float chinShadow = exp(-dist * dist * 165.0) * neckBand * 0.055;
      vec3 col = mix(c.rgb, c.rgb * vec3(0.88, 0.84, 0.94), chinShadow);
      fragColor = vec4(col, c.a);
    }
  `;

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
      if (eyeMask < 0.002) {
        return baseRGB;
      }
      vec3 sclera = texture(uHeadSclera, uvSample).rgb;
      vec4 iris = texture(uEyesIris, uvSample - gazeUV);
      float scleraLuma = dot(sclera, vec3(0.299, 0.587, 0.114));
      float lidShade = clamp(scleraLuma / 0.86, 0.72, 1.0);
      vec3 irisShaded = iris.rgb * mix(1.0, lidShade, 0.65);
      vec3 eyeInterior = mix(sclera, irisShaded, iris.a);
      return mix(baseRGB, eyeInterior, eyeMask);
    }

    void main() {
      vec4 base = texture(uHeadOpen, vUV);
      if (base.a < 0.002) {
        fragColor = vec4(base.rgb, 0.0);
        return;
      }

      // Clean eye + brow ROI guard covering open, half, and closed eyelid travel
      float roiX = smoothstep(0.460, 0.474, vUV.x) * (1.0 - smoothstep(0.642, 0.654, vUV.x));
      float roiY = smoothstep(0.215, 0.229, vUV.y) * (1.0 - smoothstep(0.335, 0.350, vUV.y));
      float roi = roiX * roiY;

      vec3 finalRGB = base.rgb;
      if (roi > 0.001) {
        float b = clamp(uBlink, 0.0, 1.0);
        // Localized eyelid warp band (strictly on lashes/lids, leaving brow & lower cheek crisp)
        float lidBand = smoothstep(234.0 / 941.0, 248.0 / 941.0, vUV.y)
                      * (1.0 - smoothstep(282.0 / 941.0, 304.0 / 941.0, vUV.y));
        float lidMask = lidBand * roi;

        // Iris relaxes gently downward & inward as lid lowers
        vec2 effGazeUV = uGazeUV * (1.0 - b * 0.55) + vec2(0.0, (1.2 / 941.0) * b);

        vec3 blended;
        if (b <= 0.001) {
          blended = sampleOpenEye(vUV, uGazeUV);
        } else if (b <= 0.48) {
          float t1 = smoothstep(0.0, 1.0, b / 0.48);
          float shift1 = (10.5 / 941.0) * lidMask;
          vec3 cOpen = sampleOpenEye(vUV - vec2(0.0, shift1 * t1), effGazeUV);
          vec3 cHalf = texture(uBlinkHalf, vUV + vec2(0.0, shift1 * (1.0 - t1))).rgb;
          blended = mix(cOpen, cHalf, t1);
        } else {
          float t2 = smoothstep(0.0, 1.0, (b - 0.48) / 0.52);
          float shift2 = (16.5 / 941.0) * lidMask;
          vec3 cHalf = texture(uBlinkHalf, vUV - vec2(0.0, shift2 * t2)).rgb;
          vec3 cClosed = texture(uBlinkClosed, vUV + vec2(0.0, shift2 * (1.0 - t2))).rgb;
          blended = mix(cHalf, cClosed, t2);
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
      float faceFade = 1.0 - smoothstep(0.36, 0.43, vUV.y);
      float aB = texture(uHairBangs, vUV - uBangsOffUV).a;
      float aL = texture(uHairLeft, vUV - uLeftOffUV).a * 0.85;
      float aR = texture(uHairRight, vUV - uRightOffUV).a * 0.80;
      float cov = clamp(max(aB, max(aL, aR)), 0.0, 1.0);
      fragColor = vec4(0.46, 0.42, 0.56, cov * headA * faceFade * 0.068);
    }
  `;

  var VS_PARTICLE = `#version 300 es
    precision highp float;
    layout(location = 0) in vec2 aCorner;   // [-0.5, 0.5]
    layout(location = 1) in vec2 aCenterPx; // 1672x941 coords
    layout(location = 2) in vec4 aParams;   // sizeX, sizeY, angle, cellIndex
    layout(location = 3) in vec2 aStyle;    // alpha, blurAmount
    uniform vec2 uRefSize;
    uniform vec2 uViewScale;
    out vec2 vAtlasUV;
    out vec2 vLocalUV;
    out float vAlpha;
    out float vBlur;

    void main() {
      float c = cos(aParams.z);
      float s = sin(aParams.z);
      vec2 scaled = aCorner * aParams.xy;
      vec2 rot = vec2(scaled.x * c - scaled.y * s, scaled.x * s + scaled.y * c);
      vec2 px = aCenterPx + rot;

      vec2 ndc = vec2(
        (px.x / uRefSize.x) * 2.0 - 1.0,
        1.0 - (px.y / uRefSize.y) * 2.0
      );
      gl_Position = vec4(ndc * uViewScale, 0.0, 1.0);

      vec2 localUV = vec2(aCorner.x + 0.5, 0.5 - aCorner.y);
      vLocalUV = localUV;

      float cell = floor(aParams.w + 0.5);
      float col = mod(cell, 4.0);
      float row = floor(cell / 4.0);
      vAtlasUV = vec2((col + localUV.x) * 0.25, (row + localUV.y) * 0.5);
      vAlpha = aStyle.x;
      vBlur = aStyle.y;
    }
  `;

  var FS_PETAL = `#version 300 es
    precision highp float;
    in vec2 vAtlasUV;
    in vec2 vLocalUV;
    in float vAlpha;
    in float vBlur;
    uniform sampler2D uAtlas;
    out vec4 fragColor;

    void main() {
      vec4 c = texture(uAtlas, vAtlasUV);
      vec3 lumCol = mix(c.rgb, vec3(1.0, 0.988, 1.0), 0.78 + vBlur * 0.18);
      float aOut = clamp(c.a * vAlpha, 0.0, 1.0);
      fragColor = vec4(lumCol, aOut);
    }
  `;

  var FS_GLITCH_SHARD = `#version 300 es
    precision highp float;
    in vec2 vLocalUV;
    in float vAlpha;
    out vec4 fragColor;
    void main() {
      float envY = smoothstep(0.0, 0.24, vLocalUV.y) * (1.0 - smoothstep(0.76, 1.0, vLocalUV.y));
      float core = smoothstep(0.06, 0.22, vLocalUV.x) * (1.0 - smoothstep(0.78, 0.94, vLocalUV.x));
      float cyanEdge = smoothstep(0.0, 0.16, vLocalUV.x) * (1.0 - smoothstep(0.32, 0.48, vLocalUV.x));
      float roseEdge = smoothstep(0.52, 0.68, vLocalUV.x) * (1.0 - smoothstep(0.84, 1.0, vLocalUV.x));
      vec3 col = vec3(0.98, 0.96, 1.0) * core
               + vec3(0.76, 0.93, 1.0) * cyanEdge * 0.72
               + vec3(0.98, 0.85, 0.99) * roseEdge * 0.72;
      float a = clamp((core * 0.88 + (cyanEdge + roseEdge) * 0.50) * envY * vAlpha, 0.0, 1.0);
      fragColor = vec4(col, a);
    }
  `;

  var FS_DUST = `#version 300 es
    precision highp float;
    in vec2 vLocalUV;
    in float vAlpha;
    out vec4 fragColor;
    void main() {
      float d = length(vLocalUV - 0.5) * 2.0;
      float glow = exp(-d * d * 4.0) * smoothstep(1.0, 0.22, d);
      fragColor = vec4(0.98, 0.96, 1.0, glow * vAlpha);
    }
  `;

  var FS_POST = `#version 300 es
    precision highp float;
    in vec2 vUV;
    uniform sampler2D uScene;
    uniform vec2 uTexel;
    uniform float uTime;
    uniform float uGlitchStrength;
    uniform float uGlitchPulse;
    uniform float uMouseSpeed;
    uniform float uLightStrength;
    uniform float uCamMouseX;
    out vec4 fragColor;

    float hash21(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    float valueNoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      float a = hash21(i);
      float b = hash21(i + vec2(1.0, 0.0));
      float c = hash21(i + vec2(0.0, 1.0));
      float d = hash21(i + vec2(1.0, 1.0));
      return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
    }

    void main() {
      vec2 screenPos = vec2(vUV.x, 1.0 - vUV.y); // top-left = (0,0)

      // Face protection mask: keep face, eyes, and upper collar clean during Reality Ripple
      vec2 faceDelta = (screenPos - vec2(0.555, 0.275)) * vec2(1.40, 1.15);
      float faceProtect = smoothstep(0.16, 0.34, length(faceDelta));

      // Periodic Reality Ripple scan-band tear + micro chromatic breath
      float pulse = clamp(uGlitchPulse, 0.0, 1.0);
      float pulseBand = exp(-pow((screenPos.y - fract(uTime * 0.85)) * 4.5, 2.0));
      float rowIdx = floor(screenPos.y * 220.0);
      float rowRand = hash21(vec2(rowIdx, floor(uTime * 11.0)));
      float rippleSlip = step(0.86, hash21(vec2(floor(screenPos.y * 135.0), floor(uTime * 15.0))))
                       * (rowRand - 0.5) * 5.2 * pulse * pulseBand;
      float totalSlipPx = rippleSlip * uGlitchStrength * faceProtect;

      vec2 sampleUV = clamp(vUV + vec2(totalSlipPx * uTexel.x, 0.0), 0.0005, 0.9995);

      float caPx = (1.45 * pulse * pulseBand + min(uMouseSpeed * 0.28, 0.55)) * uGlitchStrength * faceProtect;
      vec2 caOff = vec2(caPx * uTexel.x, 0.0);

      float r = texture(uScene, clamp(sampleUV + caOff, 0.0005, 0.9995)).r;
      float g = texture(uScene, sampleUV).g;
      float b = texture(uScene, clamp(sampleUV - caOff, 0.0005, 0.9995)).b;
      vec3 col = vec3(r, g, b);

      // Gentle airy bloom
      vec2 o1 = uTexel * 3.0;
      vec2 o2 = uTexel * 7.5;
      vec3 blurCol = (
        texture(uScene, clamp(sampleUV + vec2( o1.x,  o1.y), 0.001, 0.999)).rgb +
        texture(uScene, clamp(sampleUV + vec2(-o1.x,  o1.y), 0.001, 0.999)).rgb +
        texture(uScene, clamp(sampleUV + vec2( o1.x, -o1.y), 0.001, 0.999)).rgb +
        texture(uScene, clamp(sampleUV + vec2(-o1.x, -o1.y), 0.001, 0.999)).rgb +
        texture(uScene, clamp(sampleUV + vec2( o2.x,  0.0 ), 0.001, 0.999)).rgb +
        texture(uScene, clamp(sampleUV + vec2(-o2.x,  0.0 ), 0.001, 0.999)).rgb +
        texture(uScene, clamp(sampleUV + vec2( 0.0,   o2.y), 0.001, 0.999)).rgb +
        texture(uScene, clamp(sampleUV + vec2( 0.0,  -o2.y), 0.001, 0.999)).rgb
      ) * 0.125;

      // Subtle milky lifted-black shadow toe preserving cool ethereal contrast
      float baseLuma = dot(col, vec3(0.299, 0.587, 0.114));
      float shadowWeight = smoothstep(0.62, 0.22, baseLuma);
      col += vec3(0.042, 0.038, 0.056) * shadowWeight;

      // Upper-left & mid-left soft rose-lavender backlit veil
      vec2 leftHazeD = (screenPos - vec2(0.20, 0.32)) * vec2(1.45, 1.18);
      float leftHaze = exp(-dot(leftHazeD, leftHazeD) * 1.50) * (0.092 + 0.020 * sin(uTime * 0.52)) * uLightStrength;
      col = 1.0 - (1.0 - col) * (1.0 - vec3(0.96, 0.90, 0.99) * leftHaze);

      // Gentle highlight glow (soft knee preventing p90 clipping)
      float blurLuma = dot(blurCol, vec3(0.299, 0.587, 0.114));
      float bloomAmt = smoothstep(0.75, 1.0, blurLuma) * 0.072;
      col += blurCol * bloomAmt * (1.0 - col * 0.55);

      // Volumetric animated diagonal god-rays from upper-left window (3 soft overlapping shafts)
      vec2 rayOrigin = vec2(0.02 - uCamMouseX * 0.015, -0.02);
      vec2 rayDir = normalize(vec2(0.76, 0.65));
      vec2 rayPerp = vec2(-rayDir.y, rayDir.x);
      vec2 rel = screenPos - rayOrigin;
      float rayProj = dot(rel, rayPerp);
      float rayAlong = dot(rel, rayDir);

      float n1 = valueNoise(vec2(rayProj * 7.5 + uTime * 0.16, rayAlong * 1.4 - uTime * 0.08));
      float n2 = valueNoise(vec2(rayProj * 15.0 - uTime * 0.22, rayAlong * 2.2 + uTime * 0.10));
      float shaft1 = exp(-pow((rayProj + 0.08 + 0.03 * sin(uTime * 0.35)) * 5.2, 2.0));
      float shaft2 = exp(-pow((rayProj - 0.10 - 0.025 * cos(uTime * 0.29)) * 6.0, 2.0));
      float shaft3 = exp(-pow((rayProj - 0.27 + 0.02 * sin(uTime * 0.42)) * 6.8, 2.0));
      float shafts = (shaft1 * 0.72 + shaft2 * 0.90 + shaft3 * 0.58) * (0.58 + 0.42 * n1 * 0.65 + 0.22 * n2);
      float rayFalloff = exp(-max(rayAlong, 0.0) * 1.75) * smoothstep(-0.08, 0.12, rayAlong);
      // Gently attenuate rays right over the face/eyes so facial contrast stays crisp
      float faceRayAtten = mix(0.42, 1.0, smoothstep(0.14, 0.32, length(faceDelta)));
      float rayVal = shafts * rayFalloff * faceRayAtten * 0.068 * uLightStrength;
      col = 1.0 - (1.0 - col) * (1.0 - vec3(0.97, 0.94, 1.0) * rayVal);

      // Micro-dither to prevent 8-bit lavender gradient banding
      float dither = (hash21(gl_FragCoord.xy + fract(uTime) * 37.0) - 0.5) / 255.0;
      col = clamp(col + dither, 0.0, 1.0);

      fragColor = vec4(col, 1.0);
    }
  `;

  // ---------------------------------------------------------------------------
  // Mesh Deformation Kernels (operating in-place on mesh.defPos)
  // ---------------------------------------------------------------------------
  function deformBackHair(mesh, state, t) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var px0 = RIG.pivots.hairBackCrown[0], py0 = RIG.pivots.hairBackCrown[1];
    var ox = state.hairBackSpring.x + state.headPxX * 0.55;
    var oy = state.hairBackSpring.y + state.headPxY * 0.55;
    var windAmt = settings.wind;
    var gustScale = 0.75 + 0.45 * state.windGust;

    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var dx = bx - px0, dy = by - py0;
      var dist = Math.sqrt(dx * dx + dy * dy);
      var w = smoothstep(45.0, 520.0, dist);

      // Left backlit silk cascade catches lush slow breeze
      var leftBoost = 1.0 + 0.75 * smoothstep(820.0, 220.0, bx);
      var phase1 = t * 1.48 - dist * 0.0072 + bx * 0.0028;
      var phase2 = t * 2.38 - by * 0.0105 - bx * 0.0042;
      var phase3 = t * 3.55 - dist * 0.014;

      var breezeX = (Math.sin(phase1) * 16.5 + Math.cos(phase2) * 6.8 + Math.sin(phase3) * 2.8 * w)
                  * w * leftBoost * windAmt * gustScale;
      var breezeY = (Math.cos(phase1 - 0.6) * 6.4 + Math.sin(phase2) * 3.0)
                  * w * leftBoost * windAmt * gustScale;

      var shiftX = ox * (0.30 + 0.70 * w) + breezeX - state.camPxX * 0.14;
      var shiftY = oy * (0.30 + 0.70 * w) + breezeY - state.camPxY * 0.08;

      // Edge cut safety guards (keep x=0, y=0, y=940 boundaries safely hidden behind 1.042 overscan)
      if (bx < 140.0 && shiftX > 0.0) {
        var leftEdgeGuard = smoothstep(0.0, 140.0, bx);
        shiftX = Math.min(shiftX * (0.35 + 0.65 * leftEdgeGuard), 22.0 + 30.0 * leftEdgeGuard);
      }
      if (by < 55.0 && shiftY > 0.0) {
        var topGuard = smoothstep(0.0, 55.0, by);
        shiftY = Math.min(shiftY * (0.35 + 0.65 * topGuard), 12.5 + 16.0 * topGuard);
      }
      if (by > 820.0 && shiftY < 0.0) {
        shiftY *= smoothstep(941.0, 820.0, by);
      }

      out[i * 2] = bx + shiftX;
      out[i * 2 + 1] = by + shiftY;
    }
  }

  function deformTorso(mesh, state, t) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var cx = RIG.pivots.torsoChest[0], cy = RIG.pivots.torsoChest[1];
    var hpx = RIG.pivots.headNeck[0], hpy = RIG.pivots.headNeck[1];
    var cosA = Math.cos(state.headRoll);
    var sinA = Math.sin(state.headRoll);
    var b = state.breath;
    var windAmt = settings.wind;

    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var pinBottom = smoothstep(941.0, 740.0, by);
      var neckFollow = smoothstep(495.0, 345.0, by);

      var chestExpX = (bx - cx) * (0.0145 * b) * pinBottom;
      var chestLiftY = -10.5 * b * pinBottom * smoothstep(935.0, 520.0, by);

      // Subtle cloth breeze on outer sailor sleeves
      var sleeveW = smoothstep(140.0, 360.0, Math.abs(bx - cx)) * smoothstep(540.0, 860.0, by) * pinBottom;
      var sleeveWave = Math.sin(t * 1.38 + by * 0.012 + bx * 0.005) * 3.2 * sleeveW * windAmt;

      var bodyX = bx + state.torsoPxX * pinBottom + chestExpX + sleeveWave;
      var bodyY = by + state.torsoPxY * pinBottom + chestLiftY;

      // Exact head transform at neck top so neck seam stays 100% watertight during full head roll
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
    var b = state.breath;
    var windAmt = settings.wind;
    var gustScale = 0.75 + 0.40 * state.windGust;

    // Exact torso breathing displacement at ribbon knot (1074, 650)
    var knotPin = smoothstep(941.0, 740.0, ky);
    var knotLift = -10.5 * b * knotPin * smoothstep(935.0, 520.0, ky);
    var knotOffX = state.torsoPxX * knotPin + (kx - cx) * (0.0145 * b) * knotPin;
    var knotOffY = state.torsoPxY * knotPin + knotLift;

    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var tailW = smoothstep(ky + 8.0, 915.0, by);
      var tailDist = Math.max(0.0, by - ky);

      var flutterTail = (Math.sin(t * 1.72 - tailDist * 0.018) * 12.5
                      + Math.cos(t * 2.65 - tailDist * 0.028) * 4.8) * windAmt * gustScale;

      // Upper/left bow loops also flutter gently in the breeze
      var bowDist = Math.hypot(bx - kx, by - ky);
      var bowW = (by <= ky + 8.0 ? 1.0 : 0.0) * smoothstep(22.0, 145.0, bowDist);
      var flutterBowX = Math.sin(t * 1.62 + bx * 0.025) * 6.2 * bowW * windAmt * gustScale;
      var flutterBowY = Math.cos(t * 1.48 + by * 0.022) * 3.4 * bowW * windAmt * gustScale;

      var shiftX = knotOffX + (state.ribbonSpring.x + flutterTail) * tailW + flutterBowX + state.ribbonSpring.x * 0.35 * bowW;
      var shiftY = knotOffY + state.ribbonSpring.y * (tailW * 0.38 + bowW * 0.25) + flutterBowY;

      if (by > 860.0 && shiftY < 0.0) {
        shiftY *= smoothstep(941.0, 860.0, by);
      }

      out[i * 2] = bx + shiftX;
      out[i * 2 + 1] = by + shiftY;
    }
  }

  function deformHead(mesh, state) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var px0 = RIG.pivots.headNeck[0], py0 = RIG.pivots.headNeck[1];
    var fcx = RIG.pivots.faceCenter[0], fcy = RIG.pivots.faceCenter[1];
    var cosA = Math.cos(state.headRoll);
    var sinA = Math.sin(state.headRoll);

    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var rx = bx - px0, ry = by - py0;
      var rotX = rx * cosA - ry * sinA + px0;
      var rotY = rx * sinA + ry * cosA + py0;

      // Pseudo-3D Live2D face turn: center features shift smoothly relative to outer silhouette
      var fdx = (bx - fcx) / 145.0;
      var fdy = (by - fcy) / 155.0;
      var centerWeight = Math.exp(-(fdx * fdx + fdy * fdy) * 1.10);

      out[i * 2] = rotX + state.headPxX + state.headTurnX * centerWeight;
      out[i * 2 + 1] = rotY + state.headPxY + state.headTurnY * centerWeight;
    }
  }

  function deformSideHair(mesh, state, root, spring, parallaxMult, t, phaseOffset) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var rx0 = root[0], ry0 = root[1];
    var px0 = RIG.pivots.headNeck[0], py0 = RIG.pivots.headNeck[1];
    var cosA = Math.cos(state.headRoll);
    var sinA = Math.sin(state.headRoll);
    var windAmt = settings.wind;
    var gustScale = 0.75 + 0.42 * state.windGust;

    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var dist = Math.hypot(bx - rx0, by - ry0);
      var tipW = smoothstep(55.0, 540.0, dist);
      var rootFollow = 1.0 - smoothstep(140.0, 560.0, dist);

      // Lock temple/crown roots strictly to head transform, transition smoothly to silk pendulum lower down
      var rx = bx - px0, ry = by - py0;
      var rotX = rx * cosA - ry * sinA + px0;
      var rotY = rx * sinA + ry * cosA + py0;
      var baseFollowX = (rotX - bx) * (0.35 + 0.65 * rootFollow) + state.headPxX * (0.48 + 0.52 * rootFollow) + state.headTurnX * 0.42 * rootFollow;
      var baseFollowY = (rotY - by) * (0.35 + 0.65 * rootFollow) + state.headPxY * (0.48 + 0.52 * rootFollow) + state.headTurnY * 0.35 * rootFollow;

      var waveX = (Math.sin(t * 1.56 - dist * 0.0085 + phaseOffset) * 14.0
                + Math.cos(t * 2.48 - dist * 0.013 + phaseOffset) * 5.0) * windAmt * gustScale;
      var waveY = Math.cos(t * 1.56 - dist * 0.0085 + phaseOffset) * 3.8 * windAmt * gustScale;

      out[i * 2] = bx + baseFollowX + (spring.x + waveX) * tipW + state.mouseX * parallaxMult * tipW;
      out[i * 2 + 1] = by + baseFollowY + (spring.y * 0.38 + waveY) * tipW;
    }
  }

  function deformBangs(mesh, state, t) {
    var base = mesh.basePos, out = mesh.defPos, n = mesh.vCount;
    var px0 = RIG.pivots.headNeck[0], py0 = RIG.pivots.headNeck[1];
    var fcx = RIG.pivots.faceCenter[0], fcy = RIG.pivots.faceCenter[1];
    var cosA = Math.cos(state.headRoll);
    var sinA = Math.sin(state.headRoll);
    var windAmt = settings.wind;
    var gustScale = 0.78 + 0.35 * state.windGust;

    for (var i = 0; i < n; i++) {
      var bx = base[i * 2], by = base[i * 2 + 1];
      var rx = bx - px0, ry = by - py0;
      var rotX = rx * cosA - ry * sinA + px0;
      var rotY = rx * sinA + ry * cosA + py0;

      var fdx = (bx - fcx) / 170.0;
      var fdy = (by - fcy) / 180.0;
      var centerW = Math.exp(-(fdx * fdx + fdy * fdy) * 0.9);
      var tipW = smoothstep(135.0, 315.0, by);
      var tipWave = (Math.sin(t * 1.65 + bx * 0.020) * 4.8 + Math.cos(t * 2.55 - bx * 0.032) * 2.0) * tipW * windAmt * gustScale;

      var shiftX = (rotX - bx) + state.headPxX + state.headTurnX * (centerW * 1.15 + 0.18) + state.bangsSpring.x * tipW + tipWave;
      var shiftY = (rotY - by) + state.headPxY + state.headTurnY * (centerW * 1.12 + 0.15) + state.bangsSpring.y * tipW * 0.4;

      // Top crown edge guard so y=0 never drops inside 1.042 overscan boundary (y=19)
      if (by < 55.0 && shiftY > 0.0) {
        var topGuard = smoothstep(0.0, 55.0, by);
        shiftY = Math.min(shiftY * (0.40 + 0.60 * topGuard), 12.0 + 14.0 * topGuard);
      }

      out[i * 2] = bx + shiftX;
      out[i * 2 + 1] = by + shiftY;
    }
  }

  // ---------------------------------------------------------------------------
  // Particle Systems (Mist Motes, Mid Petals, FG Bokeh Petals, Prism Sparkles, Shards)
  // ---------------------------------------------------------------------------
  function initParticles() {
    var rand = mulberry32(20261218);

    var mistMotes = [];
    for (var m = 0; m < 36; m++) {
      mistMotes.push({
        x: rand() * REF_W * 0.95,
        y: rand() * REF_H,
        vx: 7 + rand() * 11,
        vy: -3 + rand() * 8,
        size: 5.0 + rand() * 9.0,
        phase: rand() * Math.PI * 2,
        alpha: 0.14 + rand() * 0.24,
        parallax: 0.20 + rand() * 0.30
      });
    }

    var midPetals = [];
    for (var i = 0; i < 14; i++) {
      midPetals.push({
        x: rand() * REF_W,
        y: rand() * REF_H,
        vx: 14 + rand() * 18,
        vy: 10 + rand() * 13,
        size: 28 + rand() * 26,
        angle: rand() * Math.PI * 2,
        vAngle: (rand() - 0.5) * 0.55,
        tumblePhase: rand() * Math.PI * 2,
        tumbleSpeed: 0.65 + rand() * 0.75,
        cell: i % 8,
        alpha: 0.42 + rand() * 0.22,
        blur: 0.25,
        parallax: 0.30 + rand() * 0.35
      });
    }

    var fgPetals = [];
    var fgAnchors = [
      [255, 815, 195, 0.88, 1.0],
      [435, 875, 175, 0.84, 1.0],
      [185, 535, 185, 0.84, 1.0],
      [310, 415, 150, 0.76, 1.0],
      [220, 210, 155, 0.78, 1.0],
      [1465, 535, 170, 0.82, 1.0],
      [1355, 255, 145, 0.76, 1.0],
      [1520, 775, 155, 0.78, 1.0],
      [1285, 690, 138, 0.74, 1.0],
      [460, 685, 142, 0.76, 1.0],
      [120, 680, 165, 0.80, 1.0],
      [615, 895, 140, 0.72, 1.0],
      [1600, 385, 158, 0.76, 1.0],
      [115, 340, 148, 0.74, 1.0]
    ];
    for (var j = 0; j < fgAnchors.length; j++) {
      var fa = fgAnchors[j];
      fgPetals.push({
        x: fa[0] + (rand() - 0.5) * 32,
        y: fa[1] + (rand() - 0.5) * 32,
        vx: 11 + rand() * 9,
        vy: 8 + rand() * 7,
        size: fa[2],
        angle: rand() * Math.PI * 2,
        vAngle: (rand() - 0.5) * 0.36,
        tumblePhase: rand() * Math.PI * 2,
        tumbleSpeed: 0.45 + rand() * 0.50,
        cell: j % 8,
        alpha: fa[3],
        blur: fa[4],
        parallax: 0.85 + rand() * 0.35
      });
    }

    var glitchShards = [];
    var pockets = [
      { count: 23, x0: 340, x1: 660, y0: 835, y1: 935 },
      { count: 24, x0: 1230, x1: 1620, y0: 450, y1: 660 },
      { count: 9,  x0: 240, x1: 460, y0: 210, y1: 305 }
    ];
    for (var pi = 0; pi < pockets.length; pi++) {
      var pk = pockets[pi];
      for (var si = 0; si < pk.count; si++) {
        glitchShards.push({
          x0: pk.x0, x1: pk.x1, y0: pk.y0, y1: pk.y1,
          x: pk.x0 + rand() * (pk.x1 - pk.x0),
          y: pk.y0 + rand() * (pk.y1 - pk.y0),
          vx: (rand() < 0.5 ? -1 : 1) * (12 + rand() * 14),
          w: 7 + rand() * 22,
          h: 2.0 + rand() * 2.5,
          phase: rand() * Math.PI * 2,
          freq: 1.5 + rand() * 2.3,
          alpha: (pi === 2 ? 0.28 : 0.36) + rand() * 0.34,
          parallax: 0.45 + rand() * 0.35
        });
      }
    }

    var sparkles = [];
    for (var k = 0; k < 28; k++) {
      sparkles.push({
        x: rand() * REF_W * 0.85,
        y: rand() * REF_H * 0.92,
        vx: 9 + rand() * 13,
        vy: -2 + rand() * 10,
        size: 3.5 + rand() * 5.0,
        phase: rand() * Math.PI * 2,
        alpha: 0.24 + rand() * 0.38,
        parallax: 0.50 + rand() * 0.55
      });
    }

    return {
      mistMotes: mistMotes,
      midPetals: midPetals,
      fgPetals: fgPetals,
      glitchShards: glitchShards,
      sparkles: sparkles
    };
  }

  function stepParticleList(list, dt, t, gust, parallaxX, parallaxY, outBuf, countLimit) {
    var count = Math.min(list.length, countLimit);
    var windBoost = 0.82 + 0.42 * gust;
    for (var i = 0; i < count; i++) {
      var p = list[i];
      p.x += (p.vx * windBoost + Math.sin(t * 0.72 + p.tumblePhase) * 9.0) * dt;
      p.y += (p.vy + Math.cos(t * 0.58 + p.tumblePhase) * 5.5) * dt;
      p.angle += p.vAngle * dt;

      var pad = p.size + 40;
      if (p.x > REF_W + pad) p.x = -pad;
      if (p.x < -pad) p.x = REF_W + pad;
      if (p.y > REF_H + pad) { p.y = -pad; p.x = (p.x + 310) % REF_W; }

      var sx = p.size * (0.58 + 0.42 * Math.cos(t * p.tumbleSpeed + p.tumblePhase));
      var sy = p.size;

      var edgeFade = smoothstep(-pad * 0.7, 45.0, p.x) * (1.0 - smoothstep(REF_W - 45.0, REF_W + pad * 0.7, p.x)) *
                     smoothstep(-pad * 0.7, 45.0, p.y) * (1.0 - smoothstep(REF_H - 45.0, REF_H + pad * 0.7, p.y));
      var pxDraw = p.x + parallaxX * p.parallax;
      var pyDraw = p.y + parallaxY * p.parallax;
      // Smooth elliptical face-avoidance fade so petals never block eyes/face
      var fdx = (pxDraw - 935.0) / 225.0;
      var fdy = (pyDraw - 265.0) / 185.0;
      edgeFade *= smoothstep(0.65, 1.25, Math.sqrt(fdx * fdx + fdy * fdy));

      var off = i * 8;
      outBuf[off + 0] = pxDraw;
      outBuf[off + 1] = pyDraw;
      outBuf[off + 2] = sx;
      outBuf[off + 3] = sy;
      outBuf[off + 4] = p.angle;
      outBuf[off + 5] = p.cell;
      outBuf[off + 6] = p.alpha * edgeFade;
      outBuf[off + 7] = p.blur;
    }
    return count;
  }

  function stepGlitchShardList(list, dt, t, parallaxX, parallaxY, glitchStrength, pulseVal, outBuf, maxCount) {
    if (glitchStrength <= 0.01) return 0;
    var count = Math.min(list.length, maxCount);
    var hop = pulseVal * 14.0;
    for (var i = 0; i < count; i++) {
      var s = list[i];
      s.x += s.vx * (1.0 + pulseVal * 2.5) * dt;
      if (s.x > s.x1) s.x = s.x0;
      if (s.x < s.x0) s.x = s.x1;

      var life = 0.45 + 0.55 * Math.max(0.0, Math.sin(t * s.freq + s.phase));
      var edgeX = smoothstep(s.x0, s.x0 + 28.0, s.x) * (1.0 - smoothstep(s.x1 - 28.0, s.x1, s.x));
      var jitterX = Math.sin(t * 24.0 + s.phase * 7.0) * hop * (i % 3 === 0 ? 1.0 : -0.6);

      var off = i * 8;
      outBuf[off + 0] = s.x + jitterX + parallaxX * s.parallax;
      outBuf[off + 1] = s.y + parallaxY * s.parallax;
      outBuf[off + 2] = s.w * (1.0 + pulseVal * 0.45);
      outBuf[off + 3] = s.h;
      outBuf[off + 4] = 0.0;
      outBuf[off + 5] = 0.0;
      outBuf[off + 6] = s.alpha * life * edgeX * (1.0 + pulseVal * 0.55) * glitchStrength;
      outBuf[off + 7] = 0.0;
    }
    return count;
  }

  function stepDustList(list, dt, t, parallaxX, parallaxY, outBuf, countLimit, avoidFace) {
    var count = Math.min(list.length, countLimit);
    for (var i = 0; i < count; i++) {
      var d = list[i];
      d.x += d.vx * dt;
      d.y += (d.vy + Math.sin(t * 0.85 + d.phase) * 3.5) * dt;
      if (d.x > REF_W + 20) d.x = -20;
      if (d.y > REF_H + 20) d.y = -20;
      if (d.y < -20) d.y = REF_H + 20;

      var pxDraw = d.x + parallaxX * d.parallax;
      var pyDraw = d.y + parallaxY * d.parallax;
      var twinkle = 0.50 + 0.50 * Math.sin(t * 1.65 + d.phase);
      if (avoidFace) {
        var fdx = (pxDraw - 935.0) / 185.0;
        var fdy = (pyDraw - 265.0) / 155.0;
        twinkle *= smoothstep(0.65, 1.25, Math.sqrt(fdx * fdx + fdy * fdy));
      }

      var off = i * 8;
      outBuf[off + 0] = pxDraw;
      outBuf[off + 1] = pyDraw;
      outBuf[off + 2] = d.size;
      outBuf[off + 3] = d.size;
      outBuf[off + 4] = 0.0;
      outBuf[off + 5] = 0.0;
      outBuf[off + 6] = d.alpha * twinkle;
      outBuf[off + 7] = 0.0;
    }
    return count;
  }

  // ---------------------------------------------------------------------------
  // Main Bootstrap
  // ---------------------------------------------------------------------------
  var canvas = document.getElementById("glcanvas");
  var gl = canvas.getContext("webgl2", {
    alpha: false,
    antialias: true,
    depth: false,
    stencil: false,
    powerPreference: "high-performance",
    preserveDrawingBuffer: isCaptureMode
  });

  if (!gl) {
    console.error("WebGL2 is not supported in this browser/WebView.");
    return;
  }

  // Fullscreen quad & instanced particle VAO setup
  var quadVBO = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadVBO);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

  var quadVAO = gl.createVertexArray();
  gl.bindVertexArray(quadVAO);
  gl.bindBuffer(gl.ARRAY_BUFFER, quadVBO);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  var MAX_INSTANCES = 160;
  var instanceData = new Float32Array(MAX_INSTANCES * 8);
  var pCornerVBO = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, pCornerVBO);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
    -0.5, -0.5,  0.5, -0.5,  -0.5,  0.5,
     0.5, -0.5,  0.5,  0.5,  -0.5,  0.5
  ]), gl.STATIC_DRAW);

  var pInstVBO = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, pInstVBO);
  gl.bufferData(gl.ARRAY_BUFFER, instanceData, gl.DYNAMIC_DRAW);

  var particleVAO = gl.createVertexArray();
  gl.bindVertexArray(particleVAO);
  gl.bindBuffer(gl.ARRAY_BUFFER, pCornerVBO);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  gl.bindBuffer(gl.ARRAY_BUFFER, pInstVBO);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 32, 0);
  gl.vertexAttribDivisor(1, 1);

  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 8);
  gl.vertexAttribDivisor(2, 1);

  gl.enableVertexAttribArray(3);
  gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 32, 24);
  gl.vertexAttribDivisor(3, 1);
  gl.bindVertexArray(null);

  // Programs
  var progBG = createProgram(gl, VS_BG, FS_BG);
  var progLayer = createProgram(gl, VS_MESH, FS_LAYER);
  var progHair = createProgram(gl, VS_MESH, FS_HAIR);
  var progTorso = createProgram(gl, VS_MESH, FS_TORSO);
  var progHead = createProgram(gl, VS_MESH, FS_HEAD);
  var progShadow = createProgram(gl, VS_MESH, FS_HEAD_SHADOW);
  var progPetal = createProgram(gl, VS_PARTICLE, FS_PETAL);
  var progDust = createProgram(gl, VS_PARTICLE, FS_DUST);
  var progGlitchShard = createProgram(gl, VS_PARTICLE, FS_GLITCH_SHARD);
  var progPost = createProgram(gl, VS_FULLSCREEN, FS_POST);

  // Meshes
  var meshes = {
    hairBack: createArtMesh(gl, RIG.meshes.hairBack),
    torso: createArtMesh(gl, RIG.meshes.torso),
    ribbonFront: createArtMesh(gl, RIG.meshes.ribbonFront),
    head: createArtMesh(gl, RIG.meshes.head),
    hairSideLeft: createArtMesh(gl, RIG.meshes.hairSideLeft),
    hairSideRight: createArtMesh(gl, RIG.meshes.hairSideRight),
    hairBangs: createArtMesh(gl, RIG.meshes.hairBangs)
  };

  // Offscreen Scene FBO
  var sceneFBO = gl.createFramebuffer();
  var sceneTex = gl.createTexture();
  var fboW = 0, fboH = 0;

  function ensureSize() {
    var dpr = isCaptureMode ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    var w = Math.max(2, Math.floor(window.innerWidth * dpr));
    var h = Math.max(2, Math.floor(window.innerHeight * dpr));
    if (canvas.width !== w || canvas.height !== h || fboW !== w || fboH !== h) {
      canvas.width = w;
      canvas.height = h;
      fboW = w;
      fboH = h;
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

  // Simulation state
  var rand = mulberry32(99173);
  var particles = initParticles();
  var M = RIG.motion;

  var sim = {
    time: 0,
    targetMouseX: 0,
    targetMouseY: 0,
    gazeMouseX: 0,
    gazeMouseY: 0,
    headMouseX: 0,
    headMouseY: 0,
    camMouseX: 0,
    camMouseY: 0,
    prevTargetMX: 0,
    prevTargetMY: 0,
    mouseSpeed: 0,

    breath: 0,
    breathLag: 0,
    breathZoom: 1.0,
    windGust: 0.6,

    headPxX: 0,
    headPxY: 0,
    headRoll: 0,
    headTurnX: 0,
    headTurnY: 0,
    torsoPxX: 0,
    torsoPxY: 0,
    camPxX: 0,
    camPxY: 0,
    idleGazeX: 0,
    idleGazeY: 0,
    mouseX: 0,
    mouseY: 0,

    blinkVal: 0,
    blinkDip: 0,
    blinkTimer: 2.2,
    blinkPhase: -1, // -1 idle, >=0 active elapsed
    blinkGapElapsed: -1,
    blinkDurScale: 1.0,
    blinkPendingDouble: false,

    glitchTimer: 7.8,
    glitchPulseElapsed: -1,
    glitchPulseVal: 0,

    hairBackSpring: createSpring(M.springs.hairBack.k, M.springs.hairBack.d),
    hairLeftSpring: createSpring(M.springs.hairSideLeft.k, M.springs.hairSideLeft.d),
    hairRightSpring: createSpring(M.springs.hairSideRight.k, M.springs.hairSideRight.d),
    bangsSpring: createSpring(M.springs.hairBangs.k, M.springs.hairBangs.d),
    ribbonSpring: createSpring(M.springs.ribbon.k, M.springs.ribbon.d)
  };

  function triggerBlink(isDouble) {
    if (sim.blinkPhase < 0 && sim.blinkGapElapsed < 0) {
      sim.blinkPhase = 0;
      sim.blinkDurScale = 1.0;
      sim.blinkPendingDouble = !!isDouble;
    }
  }

  function triggerGlitchPulse() {
    sim.glitchPulseElapsed = 0;
  }

  function stepSimulation(dt) {
    dt = Math.min(Math.max(dt, 0.0001), 0.05);
    sim.time += dt;
    var t = sim.time;
    var pAmt = settings.parallax;
    var windAmt = settings.wind;

    // Mouse speed for subtle dynamic chromatic breath
    var vx = (sim.targetMouseX - sim.prevTargetMX) / dt;
    var vy = (sim.targetMouseY - sim.prevTargetMY) / dt;
    sim.prevTargetMX = sim.targetMouseX;
    sim.prevTargetMY = sim.targetMouseY;
    var instSpeed = Math.hypot(vx, vy);
    sim.mouseSpeed += (instSpeed - sim.mouseSpeed) * expAlpha(dt, 0.12);

    // Multi-timescale critical smoothing
    var mx = sim.targetMouseX * pAmt;
    var my = sim.targetMouseY * pAmt;
    sim.gazeMouseX += (mx - sim.gazeMouseX) * expAlpha(dt, M.tauGaze);
    sim.gazeMouseY += (my - sim.gazeMouseY) * expAlpha(dt, M.tauGaze);
    sim.headMouseX += (mx - sim.headMouseX) * expAlpha(dt, M.tauHead);
    sim.headMouseY += (my - sim.headMouseY) * expAlpha(dt, M.tauHead);
    sim.camMouseX += (mx - sim.camMouseX) * expAlpha(dt, M.tauCamera);
    sim.camMouseY += (my - sim.camMouseY) * expAlpha(dt, M.tauCamera);

    sim.mouseX = sim.headMouseX;
    sim.mouseY = sim.headMouseY;

    // Organic asymmetric breathing + phase-lagged follow-through
    var bAng = (t / M.breathPeriod) * Math.PI * 2.0;
    sim.breath = clamp(0.5 - 0.48 * Math.cos(bAng) + 0.07 * Math.sin(bAng * 2.0 - 0.4), 0.0, 1.0);
    var bAngLag = ((t - 0.28) / M.breathPeriod) * Math.PI * 2.0;
    sim.breathLag = clamp(0.5 - 0.48 * Math.cos(bAngLag) + 0.07 * Math.sin(bAngLag * 2.0 - 0.4), 0.0, 1.0);
    sim.breathZoom = 1.0 + 0.003 * Math.sin(t * 0.40);

    // Silky slow-blink state machine (smooth S-curve close, hold, languid open, optional double-blink gap)
    if (sim.blinkPhase < 0 && sim.blinkGapElapsed < 0) {
      sim.blinkTimer -= dt;
      if (sim.blinkTimer <= 0) {
        triggerBlink(rand() < M.doubleBlinkProb);
        sim.blinkTimer = M.blinkMinInterval + rand() * (M.blinkMaxInterval - M.blinkMinInterval);
      }
    }
    if (sim.blinkGapElapsed >= 0) {
      sim.blinkGapElapsed += dt;
      sim.blinkVal = 0.0;
      if (sim.blinkGapElapsed >= M.doubleBlinkGapDur) {
        sim.blinkGapElapsed = -1;
        sim.blinkPhase = 0;
        sim.blinkDurScale = 0.78;
      }
    } else if (sim.blinkPhase >= 0) {
      sim.blinkPhase += dt;
      var sc = sim.blinkDurScale;
      var cDur = M.blinkCloseDur * sc;
      var hDur = M.blinkHoldDur * sc;
      var oDur = M.blinkOpenDur * sc;
      var tot = cDur + hDur + oDur;
      if (sim.blinkPhase < cDur) {
        var u1 = sim.blinkPhase / cDur;
        sim.blinkVal = u1 * u1 * (3.0 - 2.0 * u1); // smooth ease-in-out descent
      } else if (sim.blinkPhase < cDur + hDur) {
        sim.blinkVal = 1.0;
      } else if (sim.blinkPhase < tot) {
        var u2 = (sim.blinkPhase - cDur - hDur) / oDur;
        // Languid slow-open curve spending more silky frames in dreamy half-lidded zone
        var easeOpen = 1.0 - Math.pow(1.0 - u2, 2.2);
        sim.blinkVal = 1.0 - easeOpen * easeOpen * (3.0 - 2.0 * easeOpen);
      } else {
        sim.blinkVal = 0.0;
        sim.blinkPhase = -1;
        if (sim.blinkPendingDouble) {
          sim.blinkPendingDouble = false;
          sim.blinkGapElapsed = 0;
        }
      }
    } else {
      sim.blinkVal = 0.0;
    }
    sim.blinkDip += (sim.blinkVal - sim.blinkDip) * expAlpha(dt, 0.08);

    // Vivid idle presence (camera breath, torso sway, head float & autonomous gaze micro-drift)
    var idleCamX = Math.sin(t * 0.34) * 6.5;
    var idleCamY = Math.cos(t * 0.27) * 3.2;
    var idleTorsoX = Math.sin(t * 0.52) * 3.8 + Math.sin(t * 0.29) * 1.6;
    var idleTorsoY = Math.cos(t * 0.44) * 1.4;
    var idleHeadX = Math.sin(t * 0.58 - 0.35) * 5.2 + Math.cos(t * 0.33) * 1.8;
    var idleHeadY = -5.4 * sim.breathLag + Math.cos(t * 0.48) * 1.8 + sim.blinkDip * 1.1;
    var idleRoll = Math.sin(t * 0.41) * 0.020 + Math.cos(t * 0.25) * 0.007;

    var idleFactor = 1.0 - smoothstep(0.05, 0.25, Math.hypot(sim.targetMouseX, sim.targetMouseY));
    sim.idleGazeX = (Math.sin(t * 0.47) * 0.85 + Math.cos(t * 0.23) * 0.45) * idleFactor;
    sim.idleGazeY = (Math.cos(t * 0.39) * 0.50 + Math.sin(t * 0.19) * 0.20) * idleFactor;

    // Monotonic Z-depth parallax coordinates:
    // +camPxX shifts BG UV right -> moves far BG LEFT when mouse moves RIGHT, while torso/head/fg move RIGHT.
    sim.camPxX = sim.camMouseX * M.bgParallaxX + idleCamX;
    sim.camPxY = sim.camMouseY * M.bgParallaxY + idleCamY;

    sim.torsoPxX = sim.headMouseX * M.torsoParallaxX + idleTorsoX;
    sim.torsoPxY = sim.headMouseY * M.torsoParallaxY + idleTorsoY;

    sim.headPxX = sim.headMouseX * M.headParallaxX + idleHeadX;
    sim.headPxY = sim.headMouseY * M.headParallaxY + idleHeadY;
    sim.headRoll = clamp(-sim.headMouseX * 0.032 + sim.headMouseY * 0.009 + idleRoll, -M.headRollMaxRad, M.headRollMaxRad);
    sim.headTurnX = sim.headMouseX * M.headTurnWarpX + Math.sin(t * 0.38) * 1.6 * idleFactor;
    sim.headTurnY = sim.headMouseY * M.headTurnWarpY + Math.cos(t * 0.31) * 0.8 * idleFactor;

    // Periodic gentle Reality Glitch ripple
    if (sim.glitchPulseElapsed < 0) {
      sim.glitchTimer -= dt;
      if (sim.glitchTimer <= 0) {
        triggerGlitchPulse();
        sim.glitchTimer = 7.5 + rand() * 4.5;
      }
    }
    if (sim.glitchPulseElapsed >= 0) {
      sim.glitchPulseElapsed += dt;
      var gDur = 0.56;
      if (sim.glitchPulseElapsed >= gDur) {
        sim.glitchPulseElapsed = -1;
        sim.glitchPulseVal = 0.0;
      } else {
        var gu = sim.glitchPulseElapsed / gDur;
        sim.glitchPulseVal = Math.sin(gu * Math.PI);
      }
    } else {
      sim.glitchPulseVal = 0.0;
    }

    // Coherent wind gust envelope & secondary silk spring oscillators
    var gust = clamp(0.62 + 0.38 * Math.sin(t * 0.48) * Math.cos(t * 0.31 + 0.7) + 0.16 * Math.sin(t * 0.89 + 1.1), 0.15, 1.25);
    sim.windGust = gust;
    var windX = (Math.sin(t * 0.88) * 10.5 + Math.cos(t * 1.42) * 4.2) * gust * windAmt;
    var windY = (Math.cos(t * 0.76) * 3.8 + Math.sin(t * 1.31) * 1.6) * gust * windAmt;

    stepSpring(sim.hairBackSpring, -sim.headMouseX * 12.0 + windX * 1.25, -sim.headMouseY * 4.8 + windY, dt);
    stepSpring(sim.hairLeftSpring, -sim.headMouseX * 10.5 + windX * 0.95, -sim.headMouseY * 3.8 + sim.breath * 2.2, dt);
    stepSpring(sim.hairRightSpring, -sim.headMouseX * 11.0 + windX * 1.05, -sim.headMouseY * 3.8 + sim.breath * 2.2, dt);
    stepSpring(sim.bangsSpring, -sim.headMouseX * 4.2 + windX * 0.42, -sim.headMouseY * 1.8, dt);
    stepSpring(sim.ribbonSpring, -sim.headMouseX * 12.5 + windX * 1.35, -sim.headMouseY * 4.0 + sim.breath * 4.2, dt);

    // Deform all ArtMeshes
    deformBackHair(meshes.hairBack, sim, t);
    deformTorso(meshes.torso, sim, t);
    deformRibbon(meshes.ribbonFront, sim, t);
    deformHead(meshes.head, sim);
    deformSideHair(meshes.hairSideLeft, sim, RIG.pivots.hairLeftRoot, sim.hairLeftSpring, 3.6, t, 0.2);
    deformSideHair(meshes.hairSideRight, sim, RIG.pivots.hairRightRoot, sim.hairRightSpring, 3.4, t, 1.4);
    deformBangs(meshes.hairBangs, sim, t);
  }

  // ---------------------------------------------------------------------------
  // Render Pipeline
  // ---------------------------------------------------------------------------
  var textures = null;
  var bgSource = null;

  function computeViewScale() {
    var viewAspect = fboW / fboH;
    var refAspect = REF_W / REF_H;
    var over = RIG.overscan * sim.breathZoom;
    if (viewAspect >= refAspect) {
      return [over, over * (viewAspect / refAspect)];
    }
    return [over * (refAspect / viewAspect), over];
  }

  function drawHairLayer(mesh, tex, rimBias, viewScale) {
    uploadMeshPositions(gl, mesh);
    gl.useProgram(progHair);
    gl.uniform2f(gl.getUniformLocation(progHair, "uRefSize"), REF_W, REF_H);
    gl.uniform2f(gl.getUniformLocation(progHair, "uViewScale"), viewScale[0], viewScale[1]);
    gl.uniform1f(gl.getUniformLocation(progHair, "uTime"), sim.time);
    gl.uniform1f(gl.getUniformLocation(progHair, "uLightStrength"), settings.lighting);
    gl.uniform1f(gl.getUniformLocation(progHair, "uRimBias"), rimBias);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(gl.getUniformLocation(progHair, "uTex"), 0);
    gl.bindVertexArray(mesh.vao);
    gl.drawElements(gl.TRIANGLES, mesh.indexCount, gl.UNSIGNED_SHORT, 0);
  }

  function drawSimpleLayer(mesh, tex, alpha, viewScale) {
    uploadMeshPositions(gl, mesh);
    gl.useProgram(progLayer);
    gl.uniform2f(gl.getUniformLocation(progLayer, "uRefSize"), REF_W, REF_H);
    gl.uniform2f(gl.getUniformLocation(progLayer, "uViewScale"), viewScale[0], viewScale[1]);
    gl.uniform1f(gl.getUniformLocation(progLayer, "uAlpha"), alpha);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(gl.getUniformLocation(progLayer, "uTex"), 0);
    gl.bindVertexArray(mesh.vao);
    gl.drawElements(gl.TRIANGLES, mesh.indexCount, gl.UNSIGNED_SHORT, 0);
  }

  function drawParticles(prog, tex, count, viewScale) {
    if (count <= 0) return;
    gl.useProgram(prog);
    gl.uniform2f(gl.getUniformLocation(prog, "uRefSize"), REF_W, REF_H);
    gl.uniform2f(gl.getUniformLocation(prog, "uViewScale"), viewScale[0], viewScale[1]);
    if (tex) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(gl.getUniformLocation(prog, "uAtlas"), 0);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, pInstVBO);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, instanceData.subarray(0, count * 8));
    gl.bindVertexArray(particleVAO);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count);
  }

  function renderFrame(dtStep) {
    if (!textures) return;
    ensureSize();
    bgSource.update();
    var viewScale = computeViewScale();

    // 1. Render full layered 2.5D scene into offscreen FBO
    gl.bindFramebuffer(gl.FRAMEBUFFER, sceneFBO);
    gl.viewport(0, 0, fboW, fboH);
    gl.disable(gl.BLEND);

    // Layer 1: Background (or optional video slot) with monotonic 2.5D depth parallax
    var useDepth = (!bgSource.isVideoActive() || (RIG.backgroundVideo && RIG.backgroundVideo.useDepthParallax !== false)) ? 1.0 : 0.0;
    gl.useProgram(progBG);
    gl.uniform2f(gl.getUniformLocation(progBG, "uViewScale"), viewScale[0], viewScale[1]);
    gl.uniform2f(gl.getUniformLocation(progBG, "uCamOffsetUV"),
      sim.camPxX / REF_W, sim.camPxY / REF_H);
    gl.uniform2f(gl.getUniformLocation(progBG, "uDepthDispUV"),
      (sim.camMouseX * M.bgDepthDispX + Math.sin(sim.time * 0.34) * 3.5) / REF_W,
      (sim.camMouseY * M.bgDepthDispY + Math.cos(sim.time * 0.27) * 1.8) / REF_H);
    gl.uniform1f(gl.getUniformLocation(progBG, "uTime"), sim.time);
    gl.uniform1f(gl.getUniformLocation(progBG, "uLightStrength"), settings.lighting);
    gl.uniform1f(gl.getUniformLocation(progBG, "uUseDepth"), useDepth);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, bgSource.getTexture());
    gl.uniform1i(gl.getUniformLocation(progBG, "uBgTex"), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, textures.bgDepth);
    gl.uniform1i(gl.getUniformLocation(progBG, "uDepthTex"), 1);
    gl.bindVertexArray(quadVAO);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // Enable clean straight-RGBA alpha blending for all character & particle layers
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    // Layer 2: Far luminous mist motes & midground drifting petals (behind character)
    var mistCount = Math.round(particles.mistMotes.length * clamp(settings.petals, 0.25, 1.5));
    var cMist = stepDustList(particles.mistMotes, dtStep, sim.time, -sim.camPxX * 0.45, -sim.camPxY * 0.45, instanceData, Math.min(mistCount, MAX_INSTANCES), false);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    drawParticles(progDust, null, cMist, viewScale);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    var petalCountMid = Math.round(particles.midPetals.length * clamp(settings.petals, 0, 1.5));
    var cMid = stepParticleList(particles.midPetals, dtStep, sim.time, sim.windGust, -sim.camPxX * 0.25, -sim.camPxY * 0.25, instanceData, Math.min(petalCountMid, MAX_INSTANCES));
    drawParticles(progPetal, textures.petalsAtlas, cMid, viewScale);

    // Layer 3: Back Hair with backlit silk shimmer
    drawHairLayer(meshes.hairBack, textures.hairBack, 1.0, viewScale);

    // Layer 4: Torso + neck with subtle dynamic chin shadow
    uploadMeshPositions(gl, meshes.torso);
    gl.useProgram(progTorso);
    gl.uniform2f(gl.getUniformLocation(progTorso, "uRefSize"), REF_W, REF_H);
    gl.uniform2f(gl.getUniformLocation(progTorso, "uViewScale"), viewScale[0], viewScale[1]);
    gl.uniform2f(gl.getUniformLocation(progTorso, "uChinDeltaUV"),
      (sim.headPxX - sim.torsoPxX) / REF_W,
      (sim.headPxY - sim.torsoPxY) / REF_H);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, textures.torso);
    gl.uniform1i(gl.getUniformLocation(progTorso, "uTex"), 0);
    gl.bindVertexArray(meshes.torso.vao);
    gl.drawElements(gl.TRIANGLES, meshes.torso.indexCount, gl.UNSIGNED_SHORT, 0);

    // Layer 5: Front Ribbon
    drawSimpleLayer(meshes.ribbonFront, textures.ribbonFront, 1.0, viewScale);

    // Layer 6: Head + Masked Eye Gaze + Continuous Optical-Flow Slow Blink
    uploadMeshPositions(gl, meshes.head);
    gl.useProgram(progHead);
    gl.uniform2f(gl.getUniformLocation(progHead, "uRefSize"), REF_W, REF_H);
    gl.uniform2f(gl.getUniformLocation(progHead, "uViewScale"), viewScale[0], viewScale[1]);
    var gazePxX = Math.tanh(sim.gazeMouseX * 1.15) * M.gazeMaxX + sim.idleGazeX;
    var gazePxY = Math.tanh(sim.gazeMouseY * 1.15) * M.gazeMaxY + sim.idleGazeY;
    gl.uniform2f(gl.getUniformLocation(progHead, "uGazeUV"), gazePxX / REF_W, gazePxY / REF_H);
    gl.uniform1f(gl.getUniformLocation(progHead, "uBlink"), sim.blinkVal);

    var headTexSlots = [
      ["uHeadOpen", textures.headOpen],
      ["uHeadSclera", textures.headSclera],
      ["uEyesIris", textures.eyesIris],
      ["uBlinkHalf", textures.headBlinkHalf],
      ["uBlinkClosed", textures.headBlinkClosed],
      ["uEyeMask", textures.eyeMask]
    ];
    for (var s = 0; s < headTexSlots.length; s++) {
      gl.activeTexture(gl.TEXTURE0 + s);
      gl.bindTexture(gl.TEXTURE_2D, headTexSlots[s][1]);
      gl.uniform1i(gl.getUniformLocation(progHead, headTexSlots[s][0]), s);
    }
    gl.bindVertexArray(meshes.head.vao);
    gl.drawElements(gl.TRIANGLES, meshes.head.indexCount, gl.UNSIGNED_SHORT, 0);

    // Layer 7: Real-Time Hair-on-Face Soft Shadow
    gl.useProgram(progShadow);
    gl.uniform2f(gl.getUniformLocation(progShadow, "uRefSize"), REF_W, REF_H);
    gl.uniform2f(gl.getUniformLocation(progShadow, "uViewScale"), viewScale[0], viewScale[1]);
    gl.uniform2f(gl.getUniformLocation(progShadow, "uBangsOffUV"),
      (3.5 + sim.bangsSpring.x * 0.45) / REF_W, (5.2 + sim.bangsSpring.y * 0.45) / REF_H);
    gl.uniform2f(gl.getUniformLocation(progShadow, "uLeftOffUV"),
      (3.8 + sim.hairLeftSpring.x * 0.35) / REF_W, (5.0 + sim.hairLeftSpring.y * 0.35) / REF_H);
    gl.uniform2f(gl.getUniformLocation(progShadow, "uRightOffUV"),
      (2.8 + sim.hairRightSpring.x * 0.35) / REF_W, (5.0 + sim.hairRightSpring.y * 0.35) / REF_H);
    var shSlots = [
      ["uHeadOpen", textures.headOpen],
      ["uHairBangs", textures.hairBangs],
      ["uHairLeft", textures.hairSideLeft],
      ["uHairRight", textures.hairSideRight]
    ];
    for (var sh = 0; sh < shSlots.length; sh++) {
      gl.activeTexture(gl.TEXTURE0 + sh);
      gl.bindTexture(gl.TEXTURE_2D, shSlots[sh][1]);
      gl.uniform1i(gl.getUniformLocation(progShadow, shSlots[sh][0]), sh);
    }
    gl.bindVertexArray(meshes.head.vao);
    gl.drawElements(gl.TRIANGLES, meshes.head.indexCount, gl.UNSIGNED_SHORT, 0);

    // Layer 8 & 9: Left and Right Side Hair (behind Bangs crown)
    drawHairLayer(meshes.hairSideLeft, textures.hairSideLeft, 0.75, viewScale);
    drawHairLayer(meshes.hairSideRight, textures.hairSideRight, 0.55, viewScale);

    // Layer 10: Front Bangs & Crown
    drawHairLayer(meshes.hairBangs, textures.hairBangs, 0.65, viewScale);

    // Layer 10.5: Drifting Luminous Pastel Glitch-Shard Particles (additive, pocket-localized)
    var cShards = stepGlitchShardList(particles.glitchShards, dtStep, sim.time, sim.headPxX * 0.6, sim.headPxY * 0.6, settings.glitch, sim.glitchPulseVal, instanceData, MAX_INSTANCES);
    if (cShards > 0) {
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      drawParticles(progGlitchShard, null, cShards, viewScale);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }

    // Layer 11: Foreground Sunbeam Prism Sparkles & Shallow-DoF Glowing Bokeh Petals
    var sparkleCount = Math.round(particles.sparkles.length * clamp(settings.petals, 0.25, 1.5));
    var cSparkles = stepDustList(particles.sparkles, dtStep, sim.time, sim.headMouseX * 22.0, sim.headMouseY * 12.0, instanceData, Math.min(sparkleCount, MAX_INSTANCES), true);
    if (cSparkles > 0) {
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      drawParticles(progDust, null, cSparkles, viewScale);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }

    var fgMax = Math.min(particles.fgPetals.length, MAX_INSTANCES);
    var petalCountFg = Math.round(fgMax * clamp(settings.petals, 0, 1.5));
    var cFg = stepParticleList(particles.fgPetals, dtStep, sim.time, sim.windGust, sim.headMouseX * M.fgPetalParallaxX, sim.headMouseY * M.fgPetalParallaxY, instanceData, Math.min(petalCountFg, MAX_INSTANCES));
    drawParticles(progPetal, textures.petalsBokehAtlas, cFg, viewScale);

    // 2. Post-Processing Pass (Volumetric God-Rays + Cool Ethereal Haze + Reality Ripple)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, fboW, fboH);
    gl.disable(gl.BLEND);
    gl.useProgram(progPost);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sceneTex);
    gl.uniform1i(gl.getUniformLocation(progPost, "uScene"), 0);
    gl.uniform2f(gl.getUniformLocation(progPost, "uTexel"), 1.0 / fboW, 1.0 / fboH);
    gl.uniform1f(gl.getUniformLocation(progPost, "uTime"), sim.time);
    gl.uniform1f(gl.getUniformLocation(progPost, "uGlitchStrength"), settings.glitch);
    gl.uniform1f(gl.getUniformLocation(progPost, "uGlitchPulse"), sim.glitchPulseVal);
    gl.uniform1f(gl.getUniformLocation(progPost, "uMouseSpeed"), sim.mouseSpeed);
    gl.uniform1f(gl.getUniformLocation(progPost, "uLightStrength"), settings.lighting);
    gl.uniform1f(gl.getUniformLocation(progPost, "uCamMouseX"), sim.camMouseX);
    gl.bindVertexArray(quadVAO);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  // ---------------------------------------------------------------------------
  // Event Listeners & Wallpaper Engine Integration
  // ---------------------------------------------------------------------------
  window.addEventListener("mousemove", function (e) {
    if (isCaptureMode) return;
    var nx = (e.clientX / Math.max(window.innerWidth, 1)) * 2.0 - 1.0;
    var ny = (e.clientY / Math.max(window.innerHeight, 1)) * 2.0 - 1.0;
    sim.targetMouseX = clamp(nx, -1.0, 1.0);
    sim.targetMouseY = clamp(ny, -1.0, 1.0);
  });

  window.addEventListener("mouseleave", function () {
    if (isCaptureMode) return;
    sim.targetMouseX = 0;
    sim.targetMouseY = 0;
  });

  window.wallpaperPropertyListener = {
    applyUserProperties: function (props) {
      if (props.parallax) settings.parallax = props.parallax.value / 100.0;
      if (props.glitch) settings.glitch = props.glitch.value / 100.0;
      if (props.petals) settings.petals = props.petals.value / 100.0;
      if (props.wind) settings.wind = props.wind.value / 100.0;
      if (props.lighting) settings.lighting = props.lighting.value / 100.0;
      if (props.fpslimit) settings.fpsLimit = parseInt(props.fpslimit.value, 10) || 60;
    }
  };

  var isPaused = false;
  document.addEventListener("visibilitychange", function () {
    isPaused = document.hidden;
  });

  // ---------------------------------------------------------------------------
  // Texture Initialization & Runtime / Capture Loop
  // ---------------------------------------------------------------------------
  var keys = Object.keys(RIG.assets);
  var loadPromises = keys.map(function (k) {
    return loadTexture(gl, RIG.assets[k]).then(function (tex) {
      return [k, tex];
    });
  });

  var readyResolve;
  if (isCaptureMode) {
    global.__captureReady = new Promise(function (res) {
      readyResolve = res;
    });
    global.__captureStep = function (dt, mx, my, opts) {
      opts = opts || {};
      sim.targetMouseX = clamp(mx, -1.0, 1.0);
      sim.targetMouseY = clamp(my, -1.0, 1.0);
      if (opts.blink) triggerBlink(!!opts.doubleBlink);
      if (opts.glitchPulse) triggerGlitchPulse();
      stepSimulation(dt);
      renderFrame(dt);
      gl.finish();
    };
  }

  Promise.all(loadPromises).then(function (pairs) {
    textures = {};
    for (var i = 0; i < pairs.length; i++) {
      textures[pairs[i][0]] = pairs[i][1];
    }

    bgSource = createBackgroundSource(gl, RIG.backgroundVideo, textures.bgClean);
    global.WALLPAPER_BG_SLOT = bgSource;

    ensureSize();
    stepSimulation(0.016);
    renderFrame(0.016);
    gl.finish();

    if (isCaptureMode) {
      readyResolve(true);
      return;
    }

    var lastTime = performance.now();
    var accum = 0;
    function frameLoop(now) {
      requestAnimationFrame(frameLoop);
      if (isPaused) {
        lastTime = now;
        return;
      }
      var elapsed = (now - lastTime) / 1000.0;
      lastTime = now;
      if (elapsed <= 0 || elapsed > 0.25) elapsed = 1.0 / 60.0;

      var minInterval = 1.0 / Math.max(settings.fpsLimit, 15);
      accum += elapsed;
      if (accum + 0.001 < minInterval) return;

      var stepDt = Math.min(accum, 0.05);
      accum = 0;
      stepSimulation(stepDt);
      renderFrame(stepDt);
    }
    requestAnimationFrame(frameLoop);
  }).catch(function (err) {
    console.error("Wallpaper initialization failed:", err);
  });
})(window);
