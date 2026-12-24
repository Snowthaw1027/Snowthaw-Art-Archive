(function (global) {
  "use strict";

  var REF_W = 1672;
  var REF_H = 941;

  global.WALLPAPER_RIG = {
    width: REF_W,
    height: REF_H,

    // Zero-smear top-anchored framing: y=0 stays safely 4px above viewport border (ZERO clamp streaks!)
    // paired with gentle ahoge tuck inside deformBangs so full loop remains unclipped inside frame.
    overscan: 1.034,
    headroomPx: -4.0,

    // Measured via scripts/prepare_assets.py (iris-to-iris similarity registration)
    align: {
      scale: 1.00874,
      rotRad: 0.00457,
      c1Center: [1007.53, 314.18],
      c2Center: [1008.80, 316.42]
    },

    assets: {
      c1: {
        bgClean:         "assets/c1_01_bg_clean.png",
        bgDepth:         "assets/c1_02_bg_depth.png",
        pendantLamp:     "assets/c1_03_pendant_lamp.png",
        cloche:          "assets/c1_04_cloche_specimen.png",
        clocheCracks:    "assets/c_prop_cloche_cracks.png",
        tailBack:        "assets/c1_05_tail_back.png",
        hairBack:        "assets/c1_06_hair_back.png",
        torso:           "assets/c1_07_body_torso.png",
        catEars:         "assets/c1_08_cat_ears.png",
        headOpen:        "assets/c1_09_head_open.png",
        headSclera:      "assets/c1_10_head_sclera.png",
        eyesIris:        "assets/c1_11_eyes_iris.png",
        headBlinkHalf:   "assets/c1_12_head_blink_half.png",
        headBlinkClosed: "assets/c1_13_head_blink_closed.png",
        eyeMask:         "assets/c1_eye_mask.png",
        hairSideLeft:    "assets/c1_14_hair_side_left.png",
        hairSideRight:   "assets/c1_15_hair_side_right.png",
        hairBangs:       "assets/c1_16_hair_bangs.png",
        starHairpins:    "assets/c1_17_star_hairpins.png",
        fxAtlas:         "assets/c1_18_fx_noon_atlas.png",
        fxBokehAtlas:    "assets/c1_18_fx_noon_bokeh_atlas.png",
        fxKirikoAtlas:   "assets/vol2_kiriko_prism_snow_atlas.png"
      },
      c2: {
        bgClean:          "assets/c2_01_bg_clean.png",
        bgDepth:          "assets/c2_02_bg_depth.png",
        spiderLilies:     "assets/c2_03_red_spider_lilies.png",
        shatteredCloche:  "assets/c2_04_shattered_cloche.png",
        skyShards:        "assets/c2_05_sky_shards.png",
        shardMeta:        "assets/c2_05_shard_meta.png",
        tornDrafts:       "assets/c2_06_torn_drafts.png",
        draftAnnotations: "assets/c_prop_draft_annotations.png",
        tailBack:         "assets/c2_07_tail_back.png",
        hairBack:         "assets/c2_08_hair_back.png",
        torso:            "assets/c2_09_body_torso.png",
        catEars:          "assets/c2_10_cat_ears.png",
        headOpen:         "assets/c2_11_head_open.png",
        headVulnerable:   "assets/c2_head_vulnerable_dissoc.png",
        headSclera:       "assets/c2_12_head_sclera.png",
        eyesIris:         "assets/c2_13_eyes_iris.png",
        headBlinkHalf:    "assets/c2_14_head_blink_half.png",
        headBlinkClosed:  "assets/c2_15_head_blink_closed.png",
        eyeMask:          "assets/c2_eye_mask.png",
        hairSideLeft:     "assets/c2_16_hair_side_left.png",
        hairSideRight:    "assets/c2_17_hair_side_right.png",
        hairBangs:        "assets/c2_18_hair_bangs.png",
        starHairpins:     "assets/c2_19_star_hairpins.png",
        fxAtlas:          "assets/c2_20_fx_draft_atlas.png",
        fxBokehAtlas:     "assets/c2_20_fx_draft_bokeh_atlas.png",
        fxVermilionAtlas: "assets/vol2_vermilion_ink_thread_atlas.png"
      },
      shared: {
        archiveLabel: "assets/c_prop_archive_label.png"
      }
    },

    meshes: {
      c1: {
        pendantLamp:   { bbox: [440,    0,  757, 195], cols: 16, rows: 14 },
        cloche:        { bbox: [91,   422,  488, 908], cols: 24, rows: 26 },
        tailBack:      { bbox: [1257, 326, 1672, 903], cols: 24, rows: 28 },
        hairBack:      { bbox: [432,   53, 1672, 941], cols: 44, rows: 34 },
        torso:         { bbox: [600,  321, 1549, 941], cols: 34, rows: 26 },
        catEars:       { bbox: [634,   41, 1229, 277], cols: 26, rows: 16 },
        head:          { bbox: [837,   95, 1128, 440], cols: 28, rows: 28 },
        hairSideLeft:  { bbox: [805,   89, 1045, 833], cols: 22, rows: 30 },
        hairSideRight: { bbox: [1071, 182, 1239, 798], cols: 18, rows: 28 },
        hairBangs:     { bbox: [805,    0, 1178, 439], cols: 28, rows: 24 },
        starHairpins:  { bbox: [768,   95, 1185, 367], cols: 24, rows: 18 }
      },
      c2: {
        tornDrafts:      { bbox: [409,   34, 1670, 923], cols: 36, rows: 28 },
        tailBack:        { bbox: [1289, 334, 1672, 935], cols: 24, rows: 28 },
        hairBack:        { bbox: [489,   52, 1672, 941], cols: 44, rows: 34 },
        torso:           { bbox: [645,  379, 1553, 941], cols: 34, rows: 26 },
        catEars:         { bbox: [629,   41, 1232, 268], cols: 26, rows: 16 },
        head:            { bbox: [848,  115, 1126, 436], cols: 28, rows: 28 },
        hairSideLeft:    { bbox: [806,   87, 1072, 861], cols: 22, rows: 30 },
        hairSideRight:   { bbox: [1082, 191, 1242, 846], cols: 18, rows: 28 },
        hairBangs:       { bbox: [794,    0, 1180, 440], cols: 28, rows: 24 },
        starHairpins:    { bbox: [768,   95, 1187, 368], cols: 24, rows: 18 },
        spiderLilies:    { bbox: [37,   315,  529, 932], cols: 24, rows: 28 },
        shatteredCloche: { bbox: [0,    379,  494, 893], cols: 22, rows: 24 },
        skyShards:       { bbox: [98,     0, 1672, 464], cols: 38, rows: 20 }
      }
    },

    // Physical archive paper tag (bottom-left safe margin, dual-state RGBA top/bottom crop)
    archiveLabelRect: {
      x0: 44, y0: 828, x1: 412, y1: 910,
      uvC1: [130 / 1024, 40 / 512, 892 / 1024, 209 / 512],
      uvC2: [130 / 1024, 302 / 512, 892 / 1024, 471 / 512]
    },

    pivots: {
      c1: {
        torsoChest:     [1020, 690],
        neckBaseY:      545,
        chinY:          428,
        headNeck:       [1036, 446],
        faceCenter:     [1008, 322],
        hairBackCrown:  [978, 130],
        bunLeft:        [780, 295],
        bunRight:       [1190, 225],
        hairLeftRoot:   [910, 170],
        hairRightRoot:  [1120, 215],
        hairBangsCrown: [965, 92],
        ahogeBase:      [930, 95],
        earLeftBase:    [870, 210],
        earRightBase:   [1080, 145],
        tasselPivot:    [1138, 228],
        starPinRight:   [1135, 175],
        starPinLeft:    [795, 290],
        tailRoot:       [1365, 865],
        lampPivot:      [598, 0],
        clocheCenter:   [286, 675]
      },
      c2: {
        torsoChest:     [1022, 692],
        neckBaseY:      548,
        chinY:          426,
        headNeck:       [1038, 444],
        faceCenter:     [1009, 324],
        hairBackCrown:  [980, 132],
        bunLeft:        [782, 296],
        bunRight:       [1192, 226],
        hairLeftRoot:   [912, 172],
        hairRightRoot:  [1122, 216],
        hairBangsCrown: [966, 94],
        ahogeBase:      [932, 96],
        earLeftBase:    [872, 212],
        earRightBase:   [1082, 146],
        tasselPivot:    [1138, 228],
        starPinRight:   [1135, 175],
        starPinLeft:    [795, 290],
        tailRoot:       [1370, 865],
        lilyRoot:       [260, 882],
        clocheCenter:   [270, 675]
      }
    },

    eyes: {
      c1: {
        eyeMid: [1007.53, 314.18],
        uAxis: [0.921861, -0.38752],
        vAxis: [0.38752, 0.921861],
        localU0: -119.73, localU1: 118.41,
        localV0: -38.42, localV1: -19.42, localV2: 25.32, localV3: 41.32,
        shift1Px: 7.0, shift2Px: 7.0,
        gazeMaxX: 5.39, gazeMaxY: 2.0
      },
      c2: {
        eyeMid: [1008.80, 316.42],
        uAxis: [0.923661, -0.38321],
        vAxis: [0.38321, 0.923661],
        localU0: -119.19, localU1: 118.72,
        localV0: -38.13, localV1: -19.13, localV2: 25.73, localV3: 41.73,
        shift1Px: 7.0, shift2Px: 11.51,
        gazeMaxX: 5.53, gazeMaxY: 2.0
      }
    },

    hotspots: {
      cloche:      { x0: 90,   y0: 360, x1: 495,  y1: 905, originUV: [0.172, 0.705] },
      starPin:     { x0: 1065, y0: 92,  x1: 1205, y1: 380 },
      ears:        { x0: 660,  y0: 0,   x1: 1170, y1: 235 },
      tail:        { x0: 1310, y0: 340, x1: 1672, y1: 870 },
      pendantLamp: { x0: 440,  y0: 0,   x1: 757,  y1: 195 },
      gazeZone:    { x0: 875,  y0: 215, x1: 1135, y1: 395 },
      skyShards:   { x0: 540,  y0: 10,  x1: 1670, y1: 440 }
    },

    // Verified 5 torn draft-paper bounding boxes from ANTIGRAVITY_HANDOFF_V2.md
    draftPapers: [
      { id: 0, x0: 417,  y0: 194, x1: 589,  y1: 362, cx: 503,  cy: 278, rot: -0.34, blank: true  },
      { id: 1, x0: 428,  y0: 704, x1: 641,  y1: 896, cx: 534,  cy: 800, rot:  0.18, blank: true  },
      { id: 2, x0: 1266, y0: 317, x1: 1477, y1: 501, cx: 1372, cy: 409, rot: -0.30, blank: true  },
      { id: 3, x0: 1426, y0: 685, x1: 1661, y1: 914, cx: 1544, cy: 800, rot:  0.38, blank: false },
      { id: 4, x0: 1459, y0: 42,  x1: 1637, y1: 265, cx: 1548, cy: 154, rot: -0.26, blank: false }
    ],

    presets: [
      { id: 0, name: "敲击裂解", transitionMode: 0, annotations: 1, forceMorph: null },
      { id: 1, name: "晴雪正午", transitionMode: 2, annotations: 0, forceMorph: 0.0 },
      { id: 2, name: "惨白废稿", transitionMode: 3, annotations: 1, forceMorph: 1.0 },
      { id: 3, name: "棱镜窥窗", transitionMode: 1, annotations: 1, forceMorph: 0.0 },
      { id: 4, name: "退稿循环", transitionMode: 4, annotations: 2, forceMorph: null }
    ],

    motion: {
      breathPeriod: 5.1,

      // Tightly bounded inside overscan 1.034 (no top-edge smearing!)
      bgParallaxX: 14.0,
      bgParallaxY: 3.0,
      bgDepthDispX: 10.5,
      bgDepthDispY: 2.0,

      torsoParallaxX: 4.8,
      torsoParallaxY: 2.4,
      headParallaxX: 10.2,
      headParallaxY: 4.6,
      headRollMaxRad: 0.040,
      headTurnWarpX: 8.6,
      headTurnWarpY: 3.8,

      fgParticleParallaxX: 24.0,
      fgParticleParallaxY: 12.0,

      tauGaze: 0.13,
      tauHead: 0.30,
      tauCamera: 0.44,

      blinkMinInterval: 4.2,
      blinkMaxInterval: 6.8,
      doubleBlinkProb: 0.26,
      blinkCloseDur: 0.112,
      blinkHoldDur: 0.112,
      blinkOpenDur: 0.172,
      doubleBlinkGapDur: 0.135,

      springs: {
        hairBack:      { k: 16.5, d: 3.6 },
        hairSideLeft:  { k: 21.0, d: 4.0 },
        hairSideRight: { k: 21.5, d: 4.0 },
        hairBangs:     { k: 34.0, d: 5.2 },
        ahoge:         { k: 42.0, d: 4.2 },
        earL:          { k: 46.0, d: 5.0 },
        earR:          { k: 44.0, d: 4.8 },
        tassel:        { k: 14.0, d: 2.1 },
        tail:          { k: 10.8, d: 2.8 },
        lamp:          { k: 9.5,  d: 2.2 },
        lilies:        { k: 18.0, d: 3.2 },
        draftPulse:    { k: 28.0, d: 4.4 }
      }
    }
  };
})(window);
