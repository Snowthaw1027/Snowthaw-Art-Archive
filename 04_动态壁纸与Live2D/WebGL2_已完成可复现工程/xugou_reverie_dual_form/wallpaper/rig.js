(function (global) {
  "use strict";

  var REF_W = 1672;
  var REF_H = 941;

  global.WALLPAPER_RIG = {
    width: REF_W,
    height: REF_H,
    overscan: 1.052,

    // Exact iris-to-iris similarity registration measured by scripts/prepare_assets.py
    align: {
      scale: 1.00004,
      rotRad: 0.00092,
      dCenter: [859.88, 333.80],
      hCenter: [860.08, 334.44]
    },

    assets: {
      demon: {
        bgClean:         "assets/d_01_bg_clean.png",
        bgDepth:         "assets/d_02_bg_depth.png",
        demonEars:       "assets/d_03_demon_ears.png",
        hairBack:        "assets/d_04_hair_back.png",
        torso:           "assets/d_05_body_torso.png",
        ribbonBell:      "assets/d_06_ribbon_bell.png",
        horns:           "assets/d_07_horns.png",
        headOpen:        "assets/d_09_head_open.png",
        headSclera:      "assets/d_10_head_sclera.png",
        eyesIris:        "assets/d_11_eyes_iris.png",
        headBlinkHalf:   "assets/d_12_head_blink_half.png",
        headBlinkClosed: "assets/d_13_head_blink_closed.png",
        eyeMask:         "assets/d_eye_mask.png",
        hairSideLeft:    "assets/d_14_hair_side_left.png",
        hairSideRight:   "assets/d_15_hair_side_right.png",
        hairBangs:       "assets/d_16_hair_bangs.png",
        fxAtlas:         "assets/d_08_fx_demon_atlas.png",
        fxBokehAtlas:    "assets/d_08_fx_demon_bokeh_atlas.png"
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

    // Exact tight bounding boxes measured by scripts/prepare_assets.py
    meshes: {
      demon: {
        hairBack:      { bbox: [179, 110, 1460, 941], cols: 44, rows: 32 },
        demonEars:     { bbox: [383, 239, 1308, 577], cols: 32, rows: 16 },
        torso:         { bbox: [483, 401, 1207, 941], cols: 28, rows: 24 },
        ribbonBell:    { bbox: [790, 564, 1066, 814], cols: 20, rows: 20 },
        horns:         { bbox: [500,  25, 1144, 229], cols: 24, rows: 12 },
        head:          { bbox: [652,  68, 1033, 517], cols: 26, rows: 26 },
        hairSideLeft:  { bbox: [538, 337,  827, 817], cols: 18, rows: 24 },
        hairSideRight: { bbox: [927, 205, 1354, 809], cols: 20, rows: 26 },
        hairBangs:     { bbox: [559,   0, 1138, 446], cols: 26, rows: 22 }
      },
      human: {
        bgRosesIvy:    { bbox: [0,     0, 1672, 934], cols: 34, rows: 28 },
        hairBack:      { bbox: [179, 150, 1459, 941], cols: 44, rows: 32 },
        torso:         { bbox: [451, 415, 1208, 941], cols: 28, rows: 24 },
        jewelryBow:    { bbox: [829, 584, 1044, 935], cols: 18, rows: 24 },
        head:          { bbox: [642,  49, 1033, 517], cols: 26, rows: 26 },
        hairSideLeft:  { bbox: [410, 371,  824, 813], cols: 20, rows: 24 },
        hairSideRight: { bbox: [922, 354, 1350, 810], cols: 20, rows: 24 },
        hairBangs:     { bbox: [445,   0, 1180, 571], cols: 28, rows: 24 }
      }
    },

    pivots: {
      demon: {
        torsoChest:     [865, 745],
        neckBaseY:      590,
        chinY:          495,
        headNeck:       [872, 505],
        faceCenter:     [852, 345],
        hairBackCrown:  [840, 180],
        hairLeftRoot:   [622, 366],
        hairRightRoot:  [1088, 233],
        hairBangsCrown: [835, 65],
        leftEarRoot:    [630, 293],
        rightEarRoot:   [1045, 265],
        ribbonKnot:     [882, 595],
        bellPivot:      [890, 610],
        bellHotspot:    [918, 676]
      },
      human: {
        torsoChest:     [865, 745],
        neckBaseY:      590,
        chinY:          495,
        headNeck:       [872, 505],
        faceCenter:     [852, 345],
        hairBackCrown:  [840, 180],
        hairLeftRoot:   [584, 402],
        hairRightRoot:  [1064, 381],
        hairBangsCrown: [835, 65],
        teardropPivot:  [900, 598],
        teardropHotspot:[901, 633],
        chestBowHotspot:[940, 823],
        jewelryAnchor:  [918, 640]
      }
    },

    // Measured via scripts/prepare_assets.py on cleaned assets
    eyes: {
      demon: {
        roiX0: 697 / REF_W,
        roiX1: 1016 / REF_W,
        roiY0: 248 / REF_H,
        roiY1: 416 / REF_H,
        lidY0: 252 / REF_H,
        lidY1: 274 / REF_H,
        lidY2: 396 / REF_H,
        lidY3: 414 / REF_H,
        shift1Px: 17.34,
        shift2Px: 30.89,
        gazeMaxX: 3.5,
        gazeMaxY: 1.8,
        crossCenterUV: [777.81 / REF_W, 352.07 / REF_H]
      },
      human: {
        roiX0: 697 / REF_W,
        roiX1: 1017 / REF_W,
        roiY0: 249 / REF_H,
        roiY1: 416 / REF_H,
        lidY0: 253 / REF_H,
        lidY1: 275 / REF_H,
        lidY2: 396 / REF_H,
        lidY3: 414 / REF_H,
        shift1Px: 24.13,
        shift2Px: 27.59,
        gazeMaxX: 3.5,
        gazeMaxY: 1.8,
        crossCenterUV: [777.98 / REF_W, 352.64 / REF_H]
      }
    },

    motion: {
      breathPeriod: 4.95,

      // Monotonic 2.5D Z-depth parallax bounded inside 1.052 overscan
      bgParallaxX: 18.0,
      bgParallaxY: 10.0,
      bgDepthDispX: 14.0,
      bgDepthDispY: 7.2,

      torsoParallaxX: 5.5,
      torsoParallaxY: 2.8,
      headParallaxX: 12.5,
      headParallaxY: 6.2,
      headRollMaxRad: 0.045,
      headTurnWarpX: 10.0,
      headTurnWarpY: 4.6,

      fgParticleParallaxX: 28.0,
      fgParticleParallaxY: 16.0,

      tauGaze: 0.13,
      tauHead: 0.30,
      tauCamera: 0.44,

      // Serene crisp optical-flow slow blink timing
      blinkMinInterval: 4.2,
      blinkMaxInterval: 6.8,
      doubleBlinkProb: 0.25,
      blinkCloseDur: 0.105,
      blinkHoldDur: 0.110,
      blinkOpenDur: 0.165,
      doubleBlinkGapDur: 0.135,

      springs: {
        hairBack:      { k: 17.0, d: 3.5 },
        hairSideLeft:  { k: 21.0, d: 3.8 },
        hairSideRight: { k: 22.0, d: 4.0 },
        hairBangs:     { k: 34.0, d: 5.2 },
        demonEars:     { k: 13.5, d: 3.0 },
        bell:          { k: 18.0, d: 2.6 },
        jewelry:       { k: 22.0, d: 3.4 }
      }
    }
  };
})(window);
