(function (global) {
  "use strict";

  var REF_W = 1672;
  var REF_H = 941;

  global.WALLPAPER_RIG = {
    width: REF_W,
    height: REF_H,
    overscan: 1.038,

    // Optional seamless looping background video slot (disabled by default)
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
      waterMask: "assets/03_bg_water_mask.png",
      treeCanopy: "assets/04_fg_tree_canopy.png",
      meadowFlowers: "assets/05_fg_meadow_flowers.png",
      petalsAtlas: "assets/06_fx_golden_petals_atlas.png",
      c1HairBack: "assets/c1_01_hair_ribbon_back.png",
      c1Body: "assets/c1_02_body_dress.png",
      c1Sleeves: "assets/c1_03_sheer_sleeves.png",
      c1HairFront: "assets/c1_04_hair_front_ahoge.png",
      c2HairBack: "assets/c2_01_hair_back.png",
      c2Cloak: "assets/c2_02_cloak_billow.png",
      c2Body: "assets/c2_03_body_skirt_staff.png",
      c2HeadOpen: "assets/c2_04_head_open.png",
      c2HeadClosed: "assets/c2_05_head_blink_closed.png",
      c2HairFront: "assets/c2_06_hair_front.png",
      c3HairBack: "assets/c3_01_hair_tail_back.png",
      c3CoatTails: "assets/c3_02_coat_tails.png",
      c3Body: "assets/c3_03_body_legs.png",
      c3Ears: "assets/c3_04_ears.png",
      c3HeadOpen: "assets/c3_05_head_open.png",
      c3HeadClosed: "assets/c3_06_head_blink_closed.png",
      c3HairFront: "assets/c3_07_hair_front.png"
    },

    meshes: {
      treeCanopy:    { bbox: [0,     0,  835, 368], cols: 24, rows: 16 },
      meadowFlowers: { bbox: [0,   614, 1672, 941], cols: 38, rows: 16 },
      c1HairBack:    { bbox: [710,  66, 1088, 710], cols: 20, rows: 26 },
      c1Body:        { bbox: [805,  62, 1200, 926], cols: 22, rows: 30 },
      c1Sleeves:     { bbox: [710, 245, 1212, 710], cols: 24, rows: 24 },
      c1HairFront:   { bbox: [922,  30, 1110, 256], cols: 14, rows: 16 },
      c2HairBack:    { bbox: [258,  76,  696, 588], cols: 24, rows: 24 },
      c2Cloak:       { bbox: [258, 294,  818, 836], cols: 26, rows: 24 },
      c2Body:        { bbox: [302,  20,  874, 930], cols: 26, rows: 32 },
      c2Head:        { bbox: [570,  90,  708, 250], cols: 14, rows: 14 },
      c2HairFront:   { bbox: [528,  76,  730, 428], cols: 16, rows: 20 },
      c3HairBack:    { bbox: [0,    34,  496, 765], cols: 24, rows: 28 },
      c3CoatTails:   { bbox: [44,  284,  460, 682], cols: 20, rows: 22 },
      c3Body:        { bbox: [115, 140,  460, 842], cols: 18, rows: 26 },
      c3Ears:        { bbox: [192,  22,  370, 116], cols: 12, rows: 10 },
      c3Head:        { bbox: [228,  55,  342, 188], cols: 12, rows: 12 },
      c3HairFront:   { bbox: [168,  34,  376, 310], cols: 14, rows: 16 }
    },

    pivots: {
      handClasp: [835, 318],
      c1Shoulder:[995, 295],
      c2CloakPin:[660, 322],
      c2Neck:    [640, 224],
      c2Crown:   [638, 128],
      c3Waist:   [285, 318],
      c3Neck:    [285, 165],
      c3Crown:   [285,  88]
    },

    motion: {
      bgParallaxX: 18.0,
      bgParallaxY: 9.5,
      bgDepthDispX: 15.0,
      bgDepthDispY: 7.5,
      c3ParallaxX: 3.0,
      c3ParallaxY: 1.4,
      pairParallaxX: 7.5, // Shared by c1 and c2 so hands stay 100% locked!
      pairParallaxY: 3.2,
      fgTreeParallaxX: 1.5,
      fgTreeParallaxY: 0.8,
      fgFlowersParallaxX: 23.0,
      fgFlowersParallaxY: 10.5,
      tauHead: 0.24,
      tauCamera: 0.28
    }
  };
})(window);
