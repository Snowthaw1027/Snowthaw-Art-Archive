/* Rig & motion parameters for st02_v02_b06_bloom_ice (Rozelica — Bloom Inside Ice). */
window.RIG = {
  width: 1672,
  height: 941,
  overscan: 1.045,
  backgroundVideo: { enabled: false, src: "" },

  assets: {
    bg: "assets/01b_bg_far_clean.png",
    depth: "assets/02_bg_depth.png",
    skyRibbons: "assets/02c_sky_ice_ribbons.png",
    midRoses: "assets/02b_mid_ice_crystals_roses.png",
    midRosesMask: "assets/02b_mid_roses_mask.png",
    hairBack: "assets/04_char_hair_back.png",
    staff: "assets/07_char_rose_staff.png",
    staffGlow: "assets/07b_staff_rose_bloom_glow.png",
    body: "assets/05_char_body_torso.png",
    skirt: "assets/06_char_skirt_petticoat.png",
    handGrip: "assets/07c_left_hand_grip.png",
    headOpen: "assets/08_char_head_open.png",
    headClosed: "assets/09_char_head_blink_closed.png",
    headSmile: "assets/10_char_head_smile.png",
    headFearless: "assets/10b_char_head_fearless_smile.png",
    hairFront: "assets/11_char_hair_front.png",
    fgVines: "assets/03_fg_rose_vines.png",
    fxAtlas: "assets/12_fx_rose_petals_atlas.png",
    fxBokeh: "assets/12_fx_rose_petals_bokeh_atlas.png"
  },

  pivots: {
    headNeck: [754, 272],
    faceCenter: [752, 224],
    waist: [740, 412],
    leftGrip: [832, 408],
    staffRose: [921.5, 268.5],
    footY: 809.0,
    treeCore: [1375, 285]
  },

  parallax: {
    bgCamX: 20.0,
    bgCamY: 14.5,
    depthDispX: 14.0,
    depthDispY: 8.5,
    skyRibbons: [-7.5, -5.0],
    midRoses: [3.5, 2.8],
    charBody: [9.5, 6.8],
    charHead: [12.5, 8.4],
    fgVines: [28.0, 18.5],
    headRollRad: 0.022
  },

  motion: {
    breathPeriod: 4.5,
    blinkCloseDur: 0.14,
    blinkHoldDur: 0.12,
    blinkOpenDur: 0.22,
    doubleBlinkGap: 0.13,
    blinkIntervalMin: 4.2,
    blinkIntervalMax: 6.4
  },

  presets: [
    { name: "冰中初绽", wind: 1.0, lighting: 1.0, fx: 1.0, baseBloom: 0.28, ribbonPulse: 0.35, tint: [1.0, 0.99, 1.01], vignette: 0.16 },
    { name: "春意盎然 · 破冰", wind: 1.48, lighting: 1.28, fx: 1.45, baseBloom: 0.85, ribbonPulse: 0.78, tint: [1.03, 0.97, 0.99], vignette: 0.12 },
    { name: "霜镜接纳", wind: 0.68, lighting: 0.95, fx: 0.82, baseBloom: 0.42, ribbonPulse: 0.25, tint: [0.97, 0.98, 1.04], vignette: 0.22 }
  ],

  meshes: {
    skyRibbons: { bbox: [550, 0, 1672, 584],   nx: 26, ny: 14 },
    midRoses:   { bbox: [0, 312, 1672, 941],   nx: 24, ny: 14 },
    hairBack:   { bbox: [452, 156, 940, 578],  nx: 24, ny: 18 },
    staff:      { bbox: [584, 198, 1006, 754], nx: 12, ny: 22 },
    body:       { bbox: [602, 224, 862, 816],  nx: 16, ny: 26 },
    skirt:      { bbox: [534, 306, 898, 650],  nx: 24, ny: 18 },
    handGrip:   { bbox: [802, 378, 858, 438],  nx: 6, ny: 6 },
    head:       { bbox: [692, 158, 808, 286],  nx: 12, ny: 12 },
    hairFront:  { bbox: [686, 164, 808, 376],  nx: 12, ny: 14 },
    fgVines:    { bbox: [0, 396, 1672, 941],   nx: 22, ny: 12 }
  }
};
