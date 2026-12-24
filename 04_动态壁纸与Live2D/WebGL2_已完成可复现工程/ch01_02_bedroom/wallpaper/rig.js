(function (global) {
  "use strict";

  var REF_W = 1536;
  var REF_H = 864;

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
      curtains: "assets/03_bg_curtains.png",
      plants: "assets/04_bg_hanging_plants.png",
      morningAtlas: "assets/05_fx_morning_atlas.png",
      morningBokehAtlas: "assets/05_fx_morning_bokeh_atlas.png",
      c1HairBack: "assets/c1_01_hair_back.png",
      c1Body: "assets/c1_02_body_book.png",
      c1PointArm: "assets/c1_03_pointing_arm.png",
      c1HeadBase: "assets/c1_04_head_base.png",
      c1HeadPeek: "assets/c1_05_head_open_peek.png",
      c1HairFront: "assets/c1_06_hair_front.png",
      c2Tail: "assets/c2_01_tail.png",
      c2HairBack: "assets/c2_02_hair_back.png",
      c2Body: "assets/c2_03_body_legs.png",
      c2Ears: "assets/c2_04_ears_ahoge.png",
      c2HeadBase: "assets/c2_05_head_base.png",
      c2HeadPeek: "assets/c2_06_head_peek_half.png",
      c2HairFront: "assets/c2_07_hair_front.png",
      c2TempleArm: "assets/c2_08_temple_arm.png"
    },

    meshes: {
      curtains:    { bbox: [170,   0,  730, 645], cols: 24, rows: 24 },
      plants:      { bbox: [765,   0, 1240, 275], cols: 22, rows: 16 },
      c1HairBack:  { bbox: [15,    0,  795, 864], cols: 32, rows: 32 },
      c1Body:      { bbox: [125, 215,  715, 864], cols: 24, rows: 26 },
      c1PointArm:  { bbox: [560, 170,  732, 650], cols: 14, rows: 22 },
      c1Head:      { bbox: [405,  55,  602, 284], cols: 20, rows: 20 },
      c1HairFront: { bbox: [325,   0,  640, 365], cols: 22, rows: 18 },
      c2Tail:      { bbox: [1245, 322, 1468, 695], cols: 14, rows: 22 },
      c2HairBack:  { bbox: [720, 175, 1536, 830], cols: 30, rows: 28 },
      c2Body:      { bbox: [905, 360, 1445, 864], cols: 24, rows: 22 },
      c2Ears:      { bbox: [860, 132, 1255, 320], cols: 20, rows: 12 },
      c2Head:      { bbox: [968, 210, 1182, 448], cols: 20, rows: 20 },
      c2HairFront: { bbox: [895, 175, 1252, 655], cols: 22, rows: 22 },
      c2TempleArm: { bbox: [875, 288, 1062, 730], cols: 14, rows: 22 }
    },

    pivots: {
      c1Chest: [475, 580],
      c1Neck:  [496, 260],
      c1Face:  [512, 172],
      c1Crown: [495,  80],
      c1ArmShoulder: [608, 520],
      c2Chest: [1110, 560],
      c2Neck:  [1078, 418],
      c2Face:  [1072, 345],
      c2Crown: [1072, 235],
      c2TailRoot: [1295, 635]
    },

    motion: {
      c1BreathPeriod: 4.35,
      c2BreathPeriod: 5.40,

      bgParallaxX: 16.0,
      bgParallaxY: 8.5,
      bgDepthDispX: 12.0,
      bgDepthDispY: 6.5,

      c1ParallaxX: 7.5,
      c1ParallaxY: 3.8,
      c2ParallaxX: 4.2,
      c2ParallaxY: 2.2,
      fgDustParallaxX: 24.0,
      fgDustParallaxY: 12.0,

      tauHead: 0.30,
      tauCamera: 0.44,

      springs: {
        c1HairBack: { k: 19.0, d: 3.8 },
        c2HairBack: { k: 17.0, d: 3.8 },
        c2Tail:     { k: 14.0, d: 2.8 }
      }
    }
  };
})(window);
