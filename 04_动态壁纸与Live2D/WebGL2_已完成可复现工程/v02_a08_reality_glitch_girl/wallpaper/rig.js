(function (global) {
  "use strict";

  // Native reference resolution of all prepared character & background layers.
  var REF_W = 1672;
  var REF_H = 941;

  global.WALLPAPER_RIG = {
    width: REF_W,
    height: REF_H,

    // Safe overscan (~33.7px H, ~19.0px V bleed) for genuine 2.5D depth parallax without exposing edges.
    overscan: 1.042,

    // Optional seamless looping background video slot (disabled by default, zero overhead until enabled).
    backgroundVideo: {
      enabled: false,
      src: "",
      poster: "assets/01_bg_clean.png",
      playbackRate: 1.0,
      loop: true,
      useDepthParallax: true
    },

    // Asset paths relative to index.html (compatible with file:// in Wallpaper Engine).
    assets: {
      bgClean: "assets/01_bg_clean.png",
      bgDepth: "assets/02_bg_depth.png",
      hairBack: "assets/03_hair_back.png",
      torso: "assets/04_body_torso.png",
      ribbonFront: "assets/05_ribbon_front.png",
      headOpen: "assets/06_head_open.png",
      headSclera: "assets/07_head_sclera.png",
      eyesIris: "assets/08_eyes_iris.png",
      headBlinkHalf: "assets/09_head_blink_half.png",
      headBlinkClosed: "assets/10_head_blink_closed.png",
      eyeMask: "assets/eye_mask.png",
      hairBangs: "assets/11_hair_bangs.png",
      hairSideLeft: "assets/12_hair_side_left.png",
      hairSideRight: "assets/13_hair_side_right.png",
      petalsAtlas: "assets/14_fx_petals_atlas.png",
      petalsBokehAtlas: "assets/14_fx_petals_bokeh_atlas.png"
    },

    // High-resolution tight bounding-box ArtMesh grids in 1672x941 pixel coordinates.
    meshes: {
      hairBack: { bbox: [0, 0, 1580, 941], cols: 48, rows: 36 },
      torso: { bbox: [490, 300, 1390, 941], cols: 28, rows: 26 },
      ribbonFront: { bbox: [875, 575, 1265, 941], cols: 18, rows: 24 },
      head: { bbox: [740, 20, 1125, 440], cols: 28, rows: 28 },
      hairSideLeft: { bbox: [705, 55, 1045, 930], cols: 20, rows: 32 },
      hairSideRight: { bbox: [950, 105, 1350, 825], cols: 20, rows: 32 },
      hairBangs: { bbox: [625, 0, 1165, 360], cols: 28, rows: 20 }
    },

    // Anatomical pivots & motion bounds.
    pivots: {
      torsoChest: [930, 740],
      ribbonKnot: [1074, 650],
      headNeck: [925, 415],
      faceCenter: [935, 270],
      hairBackCrown: [920, 130],
      hairLeftRoot: [845, 130],
      hairRightRoot: [1035, 125],
      hairBangsCrown: [935, 110]
    },

    motion: {
      // Breathing period in seconds (~4.85s serene cycle).
      breathPeriod: 4.85,

      // Monotonic 2.5D depth parallax (pixels at ref scale, safely inside 1.042 overscan).
      bgParallaxX: 20.0,
      bgParallaxY: 10.5,
      bgDepthDispX: 16.0,
      bgDepthDispY: 8.5,

      // Layer parallax multipliers relative to mouse input.
      torsoParallaxX: 5.5,
      torsoParallaxY: 3.2,
      headParallaxX: 11.5,
      headParallaxY: 6.2,
      headRollMaxRad: 0.052, // ~3.0 deg max
      headTurnWarpX: 10.5,
      headTurnWarpY: 5.2,
      fgPetalParallaxX: 36.0,
      fgPetalParallaxY: 20.0,

      // Expressive melancholic eye gaze strictly within sclera mask bounds.
      gazeMaxX: 4.4,
      gazeMaxY: 2.4,

      // Silky multi-timescale smoothing time constants (seconds).
      tauGaze: 0.14,
      tauHead: 0.30,
      tauCamera: 0.44,

      // Dreamy slow-blink cadence (~0.52s silky cycle).
      blinkMinInterval: 3.6,
      blinkMaxInterval: 6.8,
      doubleBlinkProb: 0.22,
      blinkCloseDur: 0.145,
      blinkHoldDur: 0.135,
      blinkOpenDur: 0.240,
      doubleBlinkGapDur: 0.130,

      // Fluid silk spring physics parameters [stiffness, damping].
      springs: {
        hairBack: { k: 18.0, d: 3.6 },
        hairSideLeft: { k: 22.0, d: 3.9 },
        hairSideRight: { k: 20.0, d: 3.7 },
        hairBangs: { k: 34.0, d: 5.0 },
        ribbon: { k: 17.0, d: 3.2 }
      }
    }
  };
})(window);
