(function (global) {
  "use strict";

  var REF_W = 1672;
  var REF_H = 941;

  global.WALLPAPER_RIG = {
    width: REF_W,
    height: REF_H,
    // Guarantees zero exposed edges even when Human is scaled down at midpoint dolly / Portal Lens
    overscan: 1.072,

    // Exact iris-to-iris similarity registration measured by scripts/prepare_assets.py
    align: {
      scale: 1.07877,
      rotRad: -0.01073,
      dCenter: [842.57, 319.31],
      hCenter: [846.45, 316.32]
    },

    assets: {
      demon: {
        bgClean:         "assets/d_01_bg_clean.png",
        bgDepth:         "assets/d_02_bg_depth.png",
        fgCandles:       "assets/d_03_fg_candles.png",
        tailBack:        "assets/d_04_tail_back.png",
        hairBack:        "assets/d_05_hair_back.png",
        torso:           "assets/d_06_body_torso.png",
        ribbonBell:      "assets/d_07_ribbon_bell.png",
        horns:           "assets/d_08_horns.png",
        headOpen:        "assets/d_10_head_open.png",
        headSclera:      "assets/d_11_head_sclera.png",
        eyesIris:        "assets/d_12_eyes_iris.png",
        headBlinkHalf:   "assets/d_13_head_blink_half.png",
        headBlinkClosed: "assets/d_14_head_blink_closed.png",
        eyeMask:         "assets/d_eye_mask.png",
        hairSideLeft:    "assets/d_15_hair_side_left.png",
        hairSideRight:   "assets/d_16_hair_side_right.png",
        hairBangs:       "assets/d_17_hair_bangs.png",
        fxAtlas:         "assets/d_09_fx_demon_atlas.png",
        fxBokehAtlas:    "assets/d_09_fx_demon_bokeh_atlas.png"
      },
      human: {
        bgClean:         "assets/h_01_bg_clean.png",
        bgDepth:         "assets/h_02_bg_depth.png",
        bgRosesIvy:      "assets/h_03_bg_roses_ivy.png",
        hairBack:        "assets/h_04_hair_back.png",
        torso:           "assets/h_05_body_torso.png",
        jewelryBow:      "assets/h_06_jewelry_bow.png",
        headOpen:        "assets/h_08_head_open.png",
        headSclera:      "assets/h_09_head_sclera.png",
        eyesIris:        "assets/h_10_eyes_iris.png",
        headBlinkHalf:   "assets/h_11_head_blink_half.png",
        headBlinkClosed: "assets/h_12_head_blink_closed.png",
        eyeMask:         "assets/h_eye_mask.png",
        hairSideLeft:    "assets/h_13_hair_side_left.png",
        hairSideRight:   "assets/h_14_hair_side_right.png",
        hairBangs:       "assets/h_15_hair_bangs.png",
        fxAtlas:         "assets/h_07_fx_dream_atlas.png",
        fxBokehAtlas:    "assets/h_07_fx_dream_bokeh_atlas.png"
      }
    },

    meshes: {
      demon: {
        tailBack:      { bbox: [1346, 323, 1672, 941], cols: 24, rows: 28 },
        hairBack:      { bbox: [69,     0, 1588, 941], cols: 44, rows: 34 },
        torso:         { bbox: [416,  428, 1344, 941], cols: 30, rows: 24 },
        ribbonBell:    { bbox: [787,  542, 1230, 899], cols: 22, rows: 20 },
        horns:         { bbox: [383,    0, 1145, 278], cols: 24, rows: 14 },
        head:          { bbox: [606,   12, 1065, 559], cols: 28, rows: 28 },
        hairSideLeft:  { bbox: [181,    0,  832, 941], cols: 28, rows: 32 },
        hairSideRight: { bbox: [956,  207, 1345, 582], cols: 20, rows: 20 },
        hairBangs:     { bbox: [514,    0, 1118, 495], cols: 28, rows: 24 },
        fgCandles:     { bbox: [0,    357,  142, 941], cols: 14, rows: 26 }
      },
      human: {
        bgRosesIvy:    { bbox: [1119,   0, 1672, 941], cols: 24, rows: 30 },
        hairBack:      { bbox: [52,     0, 1578, 941], cols: 44, rows: 34 },
        torso:         { bbox: [405,  448, 1291, 941], cols: 30, rows: 24 },
        jewelryBow:    { bbox: [875,  620, 1105, 941], cols: 16, rows: 18 },
        head:          { bbox: [610,   39, 1074, 525], cols: 28, rows: 28 },
        hairSideLeft:  { bbox: [420,  134,  873, 883], cols: 24, rows: 28 },
        hairSideRight: { bbox: [878,    0, 1578, 941], cols: 30, rows: 34 },
        hairBangs:     { bbox: [352,    0, 1262, 490], cols: 32, rows: 24 }
      }
    },

    pivots: {
      demon: {
        torsoChest:     [880, 740],
        neckBaseY:      605,
        chinY:          468,
        headNeck:       [912, 492],
        faceCenter:     [848, 336],
        hairBackCrown:  [828, 110],
        hairLeftRoot:   [720, 125],
        hairRightRoot:  [995, 220],
        hairBangsCrown: [815, 75],
        ribbonKnot:     [980, 610],
        bellPivot:      [1000, 646],
        tailRoot:       [1430, 925],
        hornsBase:      [760, 145],
        candleAnchor:   [45, 910]
      },
      human: {
        torsoChest:     [880, 750],
        neckBaseY:      615,
        chinY:          465,
        headNeck:       [916, 488],
        faceCenter:     [852, 334],
        hairBackCrown:  [832, 115],
        hairLeftRoot:   [685, 165],
        hairRightRoot:  [1015, 130],
        hairBangsCrown: [820, 75],
        jewelryAnchor:  [990, 650],
        rosesPivot:     [1620, 880]
      }
    },

    // Measured via scripts/prepare_assets.py on cleaned assets
    eyes: {
      demon: {
        roiX0: 674 / REF_W,
        roiX1: 1016 / REF_W,
        roiY0: 231 / REF_H,
        roiY1: 407 / REF_H,
        lidY0: 235 / REF_H,
        lidY1: 257 / REF_H,
        lidY2: 391 / REF_H,
        lidY3: 409 / REF_H,
        shift1Px: 16.42,
        shift2Px: 26.00,
        gazeMaxX: 4.8,
        gazeMaxY: 2.0
      },
      human: {
        roiX0: 665 / REF_W,
        roiX1: 1028 / REF_W,
        roiY0: 220 / REF_H,
        roiY1: 411 / REF_H,
        lidY0: 224 / REF_H,
        lidY1: 246 / REF_H,
        lidY2: 392 / REF_H,
        lidY3: 410 / REF_H,
        shift1Px: 20.38,
        shift2Px: 28.05,
        gazeMaxX: 5.4,
        gazeMaxY: 2.2
      }
    },

    motion: {
      breathPeriod: 4.95,

      // Monotonic 2.5D Z-depth parallax (safely bounded inside 1.072 overscan + midpoint dolly)
      bgParallaxX: 19.0,
      bgParallaxY: 10.5,
      bgDepthDispX: 14.5,
      bgDepthDispY: 7.5,

      torsoParallaxX: 5.6,
      torsoParallaxY: 3.0,
      headParallaxX: 12.6,
      headParallaxY: 6.4,
      headRollMaxRad: 0.046,
      headTurnWarpX: 10.5,
      headTurnWarpY: 4.8,

      fgCandleParallaxX: 25.0,
      fgCandleParallaxY: 12.0,
      fgParticleParallaxX: 30.0,
      fgParticleParallaxY: 17.0,

      tauGaze: 0.13,
      tauHead: 0.30,
      tauCamera: 0.44,

      // Serene crisp optical-flow slow blink timing
      blinkMinInterval: 4.4,
      blinkMaxInterval: 7.0,
      doubleBlinkProb: 0.24,
      blinkCloseDur: 0.105,
      blinkHoldDur: 0.115,
      blinkOpenDur: 0.165,
      doubleBlinkGapDur: 0.135,

      springs: {
        hairBack:      { k: 17.0, d: 3.5 },
        hairSideLeft:  { k: 21.0, d: 3.8 },
        hairSideRight: { k: 22.0, d: 4.0 },
        hairBangs:     { k: 34.0, d: 5.2 },
        bell:          { k: 15.0, d: 3.0 },
        jewelry:       { k: 22.0, d: 3.8 },
        tail:          { k: 11.5, d: 2.9 },
        roses:         { k: 14.0, d: 3.6 }
      }
    }
  };
})(window);
