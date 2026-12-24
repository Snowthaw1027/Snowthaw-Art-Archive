(function (global) {
  "use strict";

  var REF_W = 1536;
  var REF_H = 864;

  global.WALLPAPER_RIG = {
    width: REF_W,
    height: REF_H,
    overscan: 1.044,

    assets: {
      bgClean: "assets/01_bg_clean.png",
      bgDepth: "assets/02_bg_depth.png",
      lantern: "assets/03_bg_lantern.png",
      campfire: "assets/04_fg_campfire.png",
      rightProps: "assets/05_fg_right_props.png",
      slimeOpen: "assets/06_c3_slime_open.png",
      slimeBlink: "assets/07_c3_slime_blink.png",
      c2Tail: "assets/08_c2_tail.png",
      fireAtlas: "assets/09_fx_fire_embers_atlas.png",
      magicAtlas: "assets/10_fx_magic_stars_atlas.png",
      c1HairBack: "assets/c1_01_hair_back_cloak.png",
      c1Body: "assets/c1_02_body_staff.png",
      c1HeadOpen: "assets/c1_03_head_open.png",
      c1HeadClosed: "assets/c1_04_head_blink_closed.png",
      c1HairFront: "assets/c1_05_hair_front.png",
      c2HairBack: "assets/c2_01_hair_back.png",
      c2Body: "assets/c2_02_body_hands.png",
      c2Ears: "assets/c2_03_ears.png",
      c2HeadOpen: "assets/c2_04_head_open.png",
      c2HeadClosed: "assets/c2_05_head_blink_closed.png",
      c2HairFront: "assets/c2_06_hair_front.png"
    },

    meshes: {
      lantern:    { bbox: [56,    0,  288, 260], cols: 12, rows: 16 },
      campfire:   { bbox: [0,   535,  418, 864], cols: 20, rows: 20 },
      rightProps: { bbox: [1082, 538, 1536, 864], cols: 18, rows: 16 },
      slime:      { bbox: [162, 442,  465, 730], cols: 20, rows: 20 },
      c2Tail:     { bbox: [115, 474,  400, 636], cols: 16, rows: 12 },
      c1HairBack: { bbox: [604,  28, 1536, 680], cols: 32, rows: 26 },
      c1Body:     { bbox: [734,   0, 1435, 738], cols: 26, rows: 28 },
      c1Head:     { bbox: [878,  66, 1080, 282], cols: 18, rows: 18 },
      c1HairFront:{ bbox: [845,  26, 1118, 462], cols: 20, rows: 20 },
      c2HairBack: { bbox: [158, 102,  726, 594], cols: 26, rows: 24 },
      c2Body:     { bbox: [206, 255,  686, 656], cols: 22, rows: 20 },
      c2Ears:     { bbox: [418,  66,  656, 224], cols: 16, rows: 12 },
      c2Head:     { bbox: [498, 165,  650, 340], cols: 16, rows: 16 },
      c2HairFront:{ bbox: [372,  66,  726, 448], cols: 20, rows: 20 }
    },

    pivots: {
      lanternHook: [168, 6],
      c1Ground:    [1080, 695],
      c1Neck:      [982, 256],
      c1Crown:     [980, 110],
      c2Ground:    [475, 625],
      c2Neck:      [575, 312],
      c2Crown:     [572, 160],
      c2TailRoot:  [345, 570],
      slimeBase:   [312, 706]
    },

    motion: {
      bgParallaxX: 16.0,
      bgParallaxY: 8.5,
      bgDepthDispX: 12.0,
      bgDepthDispY: 6.5,
      c1ParallaxX: 3.8,
      c1ParallaxY: 2.0,
      c2ParallaxX: 5.2,
      c2ParallaxY: 2.6,
      slimeParallaxX: 11.5,
      slimeParallaxY: 5.8,
      fgParallaxX: 18.0,
      fgParallaxY: 9.0,
      tauHead: 0.32,
      tauCamera: 0.45
    }
  };
})(window);
