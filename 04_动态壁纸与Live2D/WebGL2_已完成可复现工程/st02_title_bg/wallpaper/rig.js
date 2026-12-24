/* Rig & motion parameters for st02_title_bg (Grace & Rozelica — Starlight Mirror World Tree). */
window.RIG = {
  width: 1672,
  height: 941,
  overscan: 1.032,
  backgroundVideo: { enabled: false, src: "" },

  assets: {
    bg: "assets/01_bg_clean.png",
    depth: "assets/02_bg_depth.png",
    c1HairBack: "assets/c1_hair_back.png",
    c1Cape: "assets/c1_cape_back.png",
    c1Body: "assets/c1_body_full.png",
    c1HeadOpen: "assets/c1_head_open.png",
    c1HeadClosed: "assets/c1_head_blink_closed.png",
    c1HeadSmile: "assets/c1_head_smile.png",
    c1HairFront: "assets/c1_hair_front_locks.png",
    c2HairBack: "assets/c2_hair_back.png",
    c2Body: "assets/c2_body_clean.png",
    c2Skirt: "assets/c2_skirt_flow.png",
    c2HeadOpen: "assets/c2_head_open_clean.png",
    c2HeadClosed: "assets/c2_head_blink_closed_clean.png",
    c2HeadSmile: "assets/c2_head_smile.png",
    fxAtlas: "assets/fx_petals_atlas.png",
    fxBokeh: "assets/fx_petals_bokeh_atlas.png"
  },

  pivots: {
    joinedHands: [577.1, 336.6],
    c1HeadNeck: [785, 315],
    c1Face: [792, 240],
    c1FootY: 940,
    c2HeadNeck: [646, 232],
    c2Face: [656, 174],
    c2Waist: [528, 300],
    c2FootY: 882,
    horizonY: 536,
    treeCore: [1285, 290]
  },

  parallax: {
    bgCamX: 20.0,
    bgCamY: 9.5,
    depthDispX: 13.0,
    depthDispY: 6.0,
    chars: [11.0, 5.2],
    heads: [14.0, 6.4],
    headRollRad: 0.020
  },

  motion: {
    c1BreathPeriod: 4.5,
    c2BreathPeriod: 4.9,
    c2PhaseOffset: 1.8,
    blinkCloseDur: 0.145,
    blinkHoldDur: 0.125,
    blinkOpenDur: 0.230
  },

  presets: [
    { name: "星夜启程", wind: 1.0, lighting: 1.0, fx: 1.0, treeGlow: 0.30, rippleAmp: 1.0, tint: [1.0, 1.0, 1.02], vignette: 0.12 },
    { name: "世界树圣辉", wind: 1.38, lighting: 1.28, fx: 1.48, treeGlow: 0.65, rippleAmp: 1.25, tint: [1.03, 0.99, 1.04], vignette: 0.08 },
    { name: "静谧水镜", wind: 0.62, lighting: 0.94, fx: 0.72, treeGlow: 0.22, rippleAmp: 0.55, tint: [0.97, 0.99, 1.05], vignette: 0.18 }
  ],

  meshes: {
    c1HairBack:  { bbox: [486, 146, 1264, 688], nx: 28, ny: 22 },
    c1Cape:      { bbox: [454, 332, 1164, 856], nx: 26, ny: 22 },
    c1Body:      { bbox: [486, 264, 958, 941],  nx: 18, ny: 24 },
    c1Head:      { bbox: [726, 154, 892, 344],  nx: 12, ny: 12 },
    c1HairFront: { bbox: [486, 228, 1264, 686], nx: 24, ny: 18 },
    c2HairBack:  { bbox: [274, 0, 748, 352],    nx: 22, ny: 18 },
    c2Body:      { bbox: [166, 150, 664, 908],  nx: 18, ny: 26 },
    c2Skirt:     { bbox: [228, 232, 636, 556],  nx: 24, ny: 18 },
    c2Head:      { bbox: [504, 68, 742, 266],   nx: 14, ny: 12 }
  }
};
