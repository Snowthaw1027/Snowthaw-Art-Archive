/* Rig & motion parameters for st02_v02_a01_elixir (Susanna — Legendary Elixir). */
window.RIG = {
  width: 1672,
  height: 941,
  overscan: 1.046,
  backgroundVideo: { enabled: false, src: "" },

  assets: {
    bg: "assets/01_bg_clean.png",
    depth: "assets/02_bg_depth.png",
    hairBack: "assets/03_hair_back.png",
    torso: "assets/04_body_torso.png",
    ribbon: "assets/05_ribbon_collar.png",
    handFg: "assets/06_hand_fg.png",
    headOpen: "assets/07_head_open.png",
    headSclera: "assets/08_head_sclera.png",
    eyesIris: "assets/09_eyes_iris.png",
    headBlinkHalf: "assets/10_head_blink_half.png",
    headBlinkClosed: "assets/11_head_blink_closed.png",
    headSmileHappy: "assets/11b_head_smile_happy.png",
    headWink: "assets/11c_head_wink_playful.png",
    headSmirk: "assets/11d_head_teasing_smirk.png",
    eyeMask: "assets/eye_mask.png",
    hairSideLeft: "assets/12_hair_side_left.png",
    hairSideRight: "assets/13_hair_side_right.png",
    hairBangs: "assets/14_hair_bangs.png",
    fgBooks: "assets/15c_fg_books_hourglass_left.png",
    fgOrb: "assets/15b_fg_elixir_orb_right.png",
    fgLilies: "assets/15_fg_lilies_right.png",
    fxAtlas: "assets/16_fx_petals_sparkles_atlas.png",
    fxBokehAtlas: "assets/16_fx_petals_sparkles_bokeh_atlas.png"
  },

  pivots: {
    headNeck: [895, 425],
    faceCenter: [765, 275],
    hairpin: [924, 150],
    ribbonKnot: [888, 456],
    handBase: [540, 880],
    elixirOrb: [1585, 240],
    windowOrigin: [180, 90],
    neckBaseY: 465,
    chinY: 392
  },

  // Measured from prepare_assets.py (--eye-measure) on tilted eyes (-26.68 deg)
  eyes: {
    tiltRad: (-26.68 * Math.PI) / 180,
    left: { center: [673.4, 297.4], radius: [68, 48], shift1Px: 10.2, shift2Px: 25.3 },
    right: { center: [834.3, 216.6], radius: [82, 54], shift1Px: 15.7, shift2Px: 29.8 },
    gazeMaxPx: [5.4, 3.6]
  },

  parallax: {
    bgCamX: 24.0,
    bgCamY: 14.0,
    depthDispX: 16.0,
    depthDispY: 8.5,
    hairBack: [6.0, 3.6],
    torso: [10.0, 5.8],
    ribbon: [13.0, 7.2],
    handFg: [16.5, 8.8],
    head: [19.0, 9.8],
    hairSide: [23.0, 11.4],
    hairBangs: [25.5, 12.6],
    fgBooks: [-7.8, -5.2],
    fgOrb: [-7.8, -5.2],
    fgLilies: [36.0, 18.0],
    headTurnX: 15.0,
    headTurnY: 8.5,
    headRollRad: 0.042
  },

  motion: {
    breathPeriod: 4.8,
    blinkCloseDur: 0.145,
    blinkHoldDur: 0.130,
    blinkOpenDur: 0.240,
    doubleBlinkGap: 0.130,
    blinkIntervalMin: 3.8,
    blinkIntervalMax: 6.2
  },

  // Lore-accurate presets for Susanna (calm, teasing, confident big-sister alchemist)
  presets: [
    {
      name: "午后花房",
      wind: 1.0,
      lighting: 1.0,
      fx: 1.0,
      rayStrength: 0.28,
      orbGlow: 0.42,
      warmTint: [1.01, 1.00, 1.045],
      vignette: 0.08,
      exprInterval: 14.0,
      preferredExpr: 0
    },
    {
      name: "秘药筹谋",
      wind: 0.78,
      lighting: 1.24,
      fx: 1.28,
      rayStrength: 0.30,
      orbGlow: 0.80,
      warmTint: [1.04, 0.97, 1.04],
      vignette: 0.16,
      exprInterval: 9.5,
      preferredExpr: 3 // teasing smirk
    },
    {
      name: "穿堂花风",
      wind: 1.55,
      lighting: 1.08,
      fx: 1.38,
      rayStrength: 0.34,
      orbGlow: 0.46,
      warmTint: [1.02, 1.01, 1.045],
      vignette: 0.08,
      exprInterval: 12.0,
      preferredExpr: 2 // playful wink
    }
  ],

  meshes: {
    hairBack:     { bbox: [326, 0, 1506, 941],   nx: 26, ny: 26 },
    torso:        { bbox: [398, 290, 1626, 941], nx: 26, ny: 24 },
    ribbon:       { bbox: [746, 358, 1086, 666], nx: 14, ny: 16 },
    handFg:       { bbox: [398, 714, 766, 941],  nx: 12, ny: 10 },
    head:         { bbox: [574, 52, 994, 452],   nx: 18, ny: 18 },
    hairSideLeft: { bbox: [326, 0, 862, 784],    nx: 18, ny: 26 },
    hairSideRight:{ bbox: [800, 0, 1424, 564],   nx: 22, ny: 22 },
    hairBangs:    { bbox: [500, 0, 992, 366],    nx: 20, ny: 18 },
    fgBooks:      { bbox: [0, 408, 362, 941],    nx: 10, ny: 12 },
    fgOrb:        { bbox: [1378, 0, 1672, 712],  nx: 10, ny: 16 },
    fgLilies:     { bbox: [956, 564, 1672, 941], nx: 18, ny: 12 }
  }
};
