(function (global) {
  "use strict";

  var REF_W = 1672;
  var REF_H = 941;

  global.WALLPAPER_RIG = {
    width: REF_W,
    height: REF_H,

    // Zero-smear top-edge framing: keep y=0 strictly at or above top viewport border (headroomPx = -2.0)
    // so ahoge apex (y=5..6px) still has clean unclipped breathing room with ZERO clamp barcode streaks!
    overscan: 1.014,
    headroomPx: -2.0,

    // Measured Sobel-gradient phase-correlation alignment (scale=1.000 -> face NCC=0.592)
    align: {
      scale: 1.0,
      rotRad: 0.0,
      dxA1ToA2: 1.08,
      dyA1ToA2: 2.40,
      a1Center: [958.38, 300.34],
      a2Center: [959.46, 302.74]
    },

    assets: {
      a1: {
        bgOutside:       "assets/a1_01_bg_outside.png",
        bgDepth:         "assets/a1_02_bg_outside_depth.png",
        cabin:           "assets/a1_03_bg_cabin.png",
        handstraps:      "assets/a1_04_handstraps.png",
        sillLilyUmb:     "assets/a1_05_sill_lily_umbrella.png",
        tailBack:        "assets/a1_06_tail_back.png",
        hairBack:        "assets/a1_07_hair_back.png",
        torso:           "assets/a1_08_body_torso.png",
        armHand:         "assets/a1_09_arm_hand_chin.png",
        catEars:         "assets/a1_11_cat_ears_ahoge.png",
        headOpen:        "assets/a1_12_head_open.png",
        headGentleSmile: "assets/a1_head_gentle_smile.png",
        headSclera:      "assets/a1_13_head_sclera.png",
        eyesIris:        "assets/a1_14_eyes_iris.png",
        headBlinkHalf:   "assets/a1_15_head_blink_half.png",
        headBlinkClosed: "assets/a1_16_head_blink_closed.png",
        eyeMask:         "assets/a1_eye_mask.png",
        hairSideLeft:    "assets/a1_17_hair_side_left.png",
        hairSideRight:   "assets/a1_18_hair_side_right.png",
        hairBangs:       "assets/a1_19_hair_bangs.png",
        hairpinStar:     "assets/a1_20_hairpin_star.png",
        fxAtlas:         "assets/a1_10_fx_twilight_atlas.png",
        fxBokehAtlas:    "assets/a1_10_fx_twilight_bokeh_atlas.png"
      },
      a2: {
        bgOutside:       "assets/a2_01_bg_outside.png",
        bgDepth:         "assets/a2_02_bg_outside_depth.png",
        cabin:           "assets/a2_03_bg_cabin.png",
        handstraps:      "assets/a2_04_handstraps.png",
        lycorisCanopy:   "assets/a2_05_lycoris_canopy.png",
        tailBack:        "assets/a2_06_tail_back.png",
        hairBack:        "assets/a2_07_hair_back.png",
        torso:           "assets/a2_08_body_torso.png",
        armHand:         "assets/a2_09_arm_hand_chin.png",
        haloCrimson:     "assets/a2_10_halo_crimson.png",
        catEars:         "assets/a2_12_cat_ears_ahoge.png",
        headOpen:        "assets/a2_13_head_open.png",
        headSclera:      "assets/a2_14_head_sclera.png",
        eyesIris:        "assets/a2_15_eyes_iris.png",
        headBlinkHalf:   "assets/a2_16_head_blink_half.png",
        headBlinkClosed: "assets/a2_17_head_blink_closed.png",
        headVulnerable:  "assets/a2_18_head_vulnerable.png",
        eyeMask:         "assets/a2_eye_mask.png",
        hairSideLeft:    "assets/a2_19_hair_side_left.png",
        hairSideRight:   "assets/a2_20_hair_side_right.png",
        hairBangs:       "assets/a2_21_hair_bangs.png",
        hairpinStar:     "assets/a2_22_hairpin_star.png",
        fxAtlas:         "assets/a2_11_fx_eclipse_atlas.png",
        fxBokehAtlas:    "assets/a2_11_fx_eclipse_bokeh_atlas.png",
        fxThornDustAtlas:"assets/vol1_eclipse_thorn_dust_atlas.png"
      },
      shared: {
        ticketsInk:      "assets/a_prop_tickets_orthographic.png",
        mistCalligraphy: "assets/a_prop_mist_calligraphy.png",
        clockPlaque:     "assets/a_prop_clock_plaque.png"
      }
    },

    // Exact tight bboxes (a1 hairSideLeft / hairSideRight updated from prepare_v2_assets.py)
    meshes: {
      a1: {
        cabin:         { bbox: [0,    0, 1672, 941], cols: 20, rows: 14 },
        handstraps:    { bbox: [1314, 0, 1672, 258], cols: 16, rows: 14 },
        sillLily:      { bbox: [482,  446, 684, 807], cols: 14, rows: 18 },
        umbrella:      { bbox: [1499, 451, 1661, 941], cols: 12, rows: 18 },
        tailBack:      { bbox: [1193, 762, 1672, 941], cols: 22, rows: 12 },
        hairBack:      { bbox: [518,  55, 1556, 941], cols: 40, rows: 32 },
        torso:         { bbox: [611,  299, 1357, 941], cols: 28, rows: 24 },
        catEars:       { bbox: [656,  0, 1164, 243], cols: 26, rows: 14 },
        head:          { bbox: [806,  95, 1097, 420], cols: 24, rows: 24 },
        armHand:       { bbox: [784,  339, 1056, 827], cols: 20, rows: 26 },
        hairSideLeft:  { bbox: [616,  94, 929, 707], cols: 20, rows: 26 },
        hairSideRight: { bbox: [890,  73, 1157, 736], cols: 20, rows: 26 },
        hairBangs:     { bbox: [769,  57, 1116, 402], cols: 24, rows: 22 },
        hairpinStar:   { bbox: [750,  95, 1119, 350], cols: 20, rows: 18 }
      },
      a2: {
        cabin:         { bbox: [0,    0, 1672, 941], cols: 20, rows: 14 },
        lycorisCanopy: { bbox: [0,    0, 1672, 941], cols: 38, rows: 24 },
        handstraps:    { bbox: [1327, 0, 1650, 159], cols: 16, rows: 12 },
        tailBack:      { bbox: [1245, 768, 1672, 941], cols: 22, rows: 12 },
        haloCrimson:   { bbox: [849,  0, 1217, 195], cols: 20, rows: 12 },
        hairBack:      { bbox: [520,  61, 1586, 941], cols: 40, rows: 32 },
        torso:         { bbox: [556,  314, 1450, 941], cols: 30, rows: 24 },
        catEars:       { bbox: [676,  0, 1164, 263], cols: 26, rows: 14 },
        head:          { bbox: [804,  85, 1077, 419], cols: 24, rows: 24 },
        armHand:       { bbox: [558,  355, 1068, 941], cols: 22, rows: 28 },
        hairSideLeft:  { bbox: [619,  95, 933, 703], cols: 20, rows: 26 },
        hairSideRight: { bbox: [892,  75, 1160, 750], cols: 20, rows: 26 },
        hairBangs:     { bbox: [773,  61, 1118, 403], cols: 24, rows: 22 },
        hairpinStar:   { bbox: [755,  100, 1143, 383], cols: 20, rows: 18 }
      }
    },

    // Verified sill ticket 4-vertex perspective quads from ANTIGRAVITY_HANDOFF_V2.md
    // Left/Right split inside a_prop_tickets_orthographic.png (1024x512 RGB #FFFFFF)
    ticketQuads: {
      ticket1: {
        // [TL, TR, BR, BL] -> sill corners: 左(195,774) 上(294,746) 右(371,764) 下(272,797)
        quad: [[195, 774], [294, 746], [371, 764], [272, 797]],
        uvBox: [30 / 1024, 134 / 512, 473 / 1024, 377 / 512]
      },
      ticket2: {
        // [TL, TR, BR, BL] -> sill corners: 左(319,740) 上(402,716) 右(473,731) 下(389,758)
        quad: [[319, 740], [402, 716], [473, 731], [389, 758]],
        uvBox: [550 / 1024, 134 / 512, 993 / 1024, 376 / 512]
      }
    },

    // Cold left-window mist calligraphy placement (matches a_prop_mist_calligraphy.png aspect 2:1)
    mistRect: { x0: 44, y0: 214, x1: 472, y1: 428 },

    pivots: {
      a1: {
        torsoChest:     [990, 620],
        neckBaseY:      520,
        chinY:          412,
        headNeck:       [996, 445],
        faceCenter:     [956, 304],
        hairBackCrown:  [926, 110],
        hairLeftRoot:   [842, 130],
        hairRightRoot:  [1045, 120],
        hairBangsCrown: [918, 86],
        armElbow:       [928, 705],
        armChinContact: [912, 405],
        earLeftPivot:   [818, 178],
        earRightPivot:  [976, 108],
        ahogeRoot:      [898, 112],
        hairpinPivot:   [1055, 165],
        tailRoot:       [1252, 875],
        sillLilyBase:   [566, 725],
        umbrellaBase:   [1580, 915]
      },
      a2: {
        torsoChest:     [994, 628],
        neckBaseY:      526,
        chinY:          414,
        headNeck:       [998, 447],
        faceCenter:     [957, 305],
        hairBackCrown:  [928, 114],
        hairLeftRoot:   [844, 134],
        hairRightRoot:  [1048, 124],
        hairBangsCrown: [920, 88],
        armElbow:       [850, 750],
        armChinContact: [915, 412],
        earLeftPivot:   [822, 186],
        earRightPivot:  [978, 114],
        ahogeRoot:      [900, 112],
        hairpinPivot:   [1060, 168],
        tailRoot:       [1270, 878],
        haloCenter:     [1043, 93]
      }
    },

    eyes: {
      a1: {
        eyeMid:     [958.38, 300.34],
        eyeTangent: [0.92178, -0.38772],
        eyeNormal:  [0.38772, 0.92178],
        roiHalfW:   112.4,
        roiHalfH:   42.0,
        lidN0:      -28.3,
        lidN1:      -12.3,
        lidN2:      20.7,
        lidN3:      36.7,
        shift1Px:   5.0,
        shift2Px:   17.49,
        gazeMaxX:   4.2,
        gazeMaxY:   1.7
      },
      a2: {
        eyeMid:     [957.05, 300.52],
        eyeTangent: [0.92130, -0.38884],
        eyeNormal:  [0.38884, 0.92130],
        roiHalfW:   114.0,
        roiHalfH:   42.0,
        lidN0:      -24.5,
        lidN1:      -8.5,
        lidN2:      20.5,
        lidN3:      36.5,
        shift1Px:   5.0,
        shift2Px:   15.42,
        gazeMaxX:   4.0,
        gazeMaxY:   1.6
      }
    },

    anchors: {
      a1SunsetUV:    [0.2228, 0.3055],
      a2EclipseUV:   [0.2866, 0.1482],
      a2CrossingUV:  [0.2273, 0.3964],
      a2ShorelineV:  0.515,
      leftWindowBox: [0.0, 0.0, 0.332, 0.722],
      rightWindowBox:[0.668, 0.273, 1.0, 0.502]
    },

    hotspots: {
      ticket1:      { x0: 190, y0: 740, x1: 376, y1: 804 },
      ticket2:      { x0: 312, y0: 710, x1: 480, y1: 766 },
      sillLily:     { x0: 492, y0: 458, x1: 658, y1: 775 },
      wristThread:  { x0: 845, y0: 428, x1: 970, y1: 540 },
      catEars:      { x0: 668, y0: 10,  x1: 1148, y1: 235 },
      starHairpin:  { x0: 1000, y0: 102, x1: 1134, y1: 365 },
      crossingLamp: { x0: 332, y0: 318, x1: 432, y1: 448 },
      eclipse:      { x0: 405, y0: 68,  x1: 552, y1: 215 },
      umbrella:     { x0: 1495, y0: 455, x1: 1665, y1: 938 },
      handstraps:   { x0: 1310, y0: 0,   x1: 1668, y1: 265 },
      tail:         { x0: 1200, y0: 760, x1: 1670, y1: 940 }
    },

    motion: {
      breathPeriod: 5.20,

      bgParallaxX: 7.5,
      bgParallaxY: 2.0,
      bgDepthDispX: 4.8,
      bgDepthDispY: 1.5,

      torsoParallaxX: 3.4,
      torsoParallaxY: 1.5,
      headParallaxX: 7.4,
      headParallaxY: 2.6,
      headRollMaxRad: 0.030,
      headTurnWarpX: 6.4,
      headTurnWarpY: 2.2,

      fgParticleParallaxX: 22.0,
      fgParticleParallaxY: 12.0,

      tauGaze: 0.13,
      tauHead: 0.30,
      tauCamera: 0.45,

      blinkMinInterval: 4.5,
      blinkMaxInterval: 7.2,
      doubleBlinkProb: 0.25,
      blinkCloseDur: 0.125,
      blinkHoldDur: 0.130,
      blinkOpenDur: 0.205,
      doubleBlinkGapDur: 0.140,

      springs: {
        hairBack:      { k: 16.0, d: 3.6 },
        hairSideLeft:  { k: 20.0, d: 3.9 },
        hairSideRight: { k: 20.5, d: 4.0 },
        hairBangs:     { k: 32.0, d: 5.0 },
        hairpin:       { k: 24.0, d: 3.2 },
        handstraps:    { k: 12.5, d: 2.2 },
        tail:          { k: 11.0, d: 2.7 },
        ear:           { k: 64.0, d: 6.2 },
        ahoge:         { k: 40.0, d: 4.2 },
        sillLily:      { k: 19.0, d: 3.1 },
        umbrella:      { k: 26.0, d: 4.0 }
      }
    }
  };
})(window);
