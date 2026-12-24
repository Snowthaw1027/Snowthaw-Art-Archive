(function (global) {
  "use strict";

  var REF_W = 1672;
  var REF_H = 941;

  global.WALLPAPER_RIG = {
    width: REF_W,
    height: REF_H,
    overscan: 1.044,

    backgroundVideo: {
      enabled: false,
      src: "",
      poster: "assets/01_bg_clean.png",
      playbackRate: 1.0,
      loop: true,
      useDepthParallax: true
    },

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
      hairSideLeft: "assets/11_hair_side_left.png",
      hairSideRight: "assets/12_hair_side_right.png",
      hairBangs: "assets/13_hair_bangs.png",
      fgSilverHair: "assets/14_fg_silver_hair.png",
      crystalAtlas: "assets/15_fx_crystal_atlas.png",
      crystalBokehAtlas: "assets/15_fx_crystal_bokeh_atlas.png"
    },

    meshes: {
      hairBack:      { bbox: [380,   0, 1672, 941], cols: 44, rows: 34 },
      torso:         { bbox: [365, 250, 1560, 941], cols: 30, rows: 26 },
      ribbonFront:   { bbox: [930, 368, 1230, 622], cols: 16, rows: 18 },
      head:          { bbox: [950,   0, 1266, 355], cols: 26, rows: 26 },
      hairSideLeft:  { bbox: [385,   0, 1095, 765], cols: 28, rows: 30 },
      hairSideRight: { bbox: [1135,  0, 1672, 941], cols: 26, rows: 32 },
      hairBangs:     { bbox: [868,   0, 1388, 360], cols: 26, rows: 20 },
      fgSilverHair:  { bbox: [0,     0, 1350, 941], cols: 30, rows: 26 }
    },

    pivots: {
      torsoChest:    [1045, 620],
      ribbonKnot:    [1086, 422],
      headNeck:      [1092, 326],
      faceCenter:    [1105, 192],
      hairBackCrown: [1095,  60],
      hairLeftRoot:  [995,   70],
      hairRightRoot: [1215,  70],
      hairBangsCrown:[1105,  60]
    },

    // Measured via qc_and_bleed.py --eye-measure on prepared a01 assets
    eyes: {
      roiX0: 970.0 / REF_W,
      roiX1: 1242.0 / REF_W,
      roiY0: 118.0 / REF_H,
      roiY1: 218.0 / REF_H,
      lidY0: 132.0 / REF_H,
      lidY1: 146.0 / REF_H,
      lidY2: 196.0 / REF_H,
      lidY3: 214.0 / REF_H,
      shift1Px: 11.4,
      shift2Px: 22.8
    },

    motion: {
      breathPeriod: 5.05,

      // Monotonic 2.5D depth parallax (safely inside 1.044 overscan: ~36.8px H, ~20.7px V)
      bgParallaxX: 21.0,
      bgParallaxY: 11.0,
      bgDepthDispX: 16.0,
      bgDepthDispY: 8.5,

      torsoParallaxX: 5.8,
      torsoParallaxY: 3.2,
      headParallaxX: 12.8,
      headParallaxY: 6.5,
      headRollMaxRad: 0.048, // ~2.75 deg serene limit
      headTurnWarpX: 10.2,
      headTurnWarpY: 4.8,

      // Extreme shallow-DoF foreground silver hair moves strongest toward camera
      fgHairParallaxX: 23.0,
      fgHairParallaxY: 12.0,
      fgPetalParallaxX: 32.0,
      fgPetalParallaxY: 18.0,

      // Eye gaze kept strictly inside measured sclera clearance
      gazeMaxX: 5.8,
      gazeMaxY: 2.6,

      tauGaze: 0.12,
      tauHead: 0.28,
      tauCamera: 0.42,

      // Crisp yet serene natural blink cadence (never drowsy or double-triggered)
      blinkMinInterval: 4.5,
      blinkMaxInterval: 7.2,
      doubleBlinkProb: 0.22,
      blinkCloseDur: 0.065,
      blinkHoldDur: 0.085,
      blinkOpenDur: 0.075,
      doubleBlinkGapDur: 0.145,

      springs: {
        hairBack:      { k: 18.0, d: 3.7 },
        hairSideLeft:  { k: 21.0, d: 3.9 },
        hairSideRight: { k: 20.0, d: 3.8 },
        hairBangs:     { k: 34.0, d: 5.2 },
        ribbon:        { k: 18.0, d: 3.4 },
        fgHair:        { k: 15.0, d: 3.5 }
      }
    }
  };
})(window);
