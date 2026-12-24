/* Rig & motion parameters for st02_v02_b02_tree_call (Rozelica — World Tree's Call). */
window.RIG = {
  width: 1344,
  height: 756,
  overscan: 1.046,
  backgroundVideo: { enabled: false, src: "" },

  assets: {
    bg: "assets/01_bg_clean.png",
    depth: "assets/02_bg_depth.png",
    ribbonsBack: "assets/03_fx_ribbons_back.png",
    hairBack: "assets/04_hair_back.png",
    torso: "assets/05_body_torso.png",
    skirt: "assets/06_skirt_flow.png",
    armReach: "assets/07_arm_reaching.png",
    headOpen: "assets/08_head_open.png",
    headSclera: "assets/09_head_sclera.png",
    eyesIris: "assets/10_eyes_iris.png",
    headBlinkHalf: "assets/11_head_blink_half.png",
    headBlinkClosed: "assets/12_head_blink_closed.png",
    headYearning: "assets/12b_head_yearning_call.png",
    headResolve: "assets/12c_head_fading_resolve.png",
    eyeMask: "assets/eye_mask.png",
    hairFront: "assets/13_hair_front.png",
    ribbonsFront: "assets/14_fg_ribbons_front.png",
    petalAtlas: "assets/15_fx_petals_atlas.png",
    petalBokeh: "assets/15_fx_petals_bokeh_atlas.png",
    sparkAtlas: "assets/15b_fx_energy_sparks_atlas.png",
    sparkBokeh: "assets/15b_fx_energy_sparks_bokeh_atlas.png"
  },

  pivots: {
    headNeck: [678, 258],
    faceCenter: [688, 198],
    shoulderReach: [608, 286],
    handTip: [478, 305],
    waist: [595, 398],
    treeCore: [1085, 315],
    neckBaseY: 280,
    chinY: 242
  },

  // Measured from prepare_assets.py (--eye-measure) on 1344x756
  eyes: {
    tiltRad: (6.5 * Math.PI) / 180,
    left: { center: [656.3, 191.1], radius: [24, 20], shift1Px: 5.5, shift2Px: 12.0 },
    right: { center: [721.4, 198.5], radius: [20, 19], shift1Px: 5.6, shift2Px: 11.0 },
    gazeMaxPx: [2.2, 1.5]
  },

  parallax: {
    bgCamX: 18.0,
    bgCamY: 10.0,
    depthDispX: 11.0,
    depthDispY: 6.0,
    ribbonsBack: [3.8, 2.0],
    hairBack: [9.0, 4.8],
    torso: [10.0, 5.2],
    skirt: [10.5, 5.4],
    head: [13.5, 7.0],
    hairFront: [15.0, 7.6],
    armReach: [20.5, 10.2],
    ribbonsFront: [25.0, 12.5],
    headTurnX: 6.5,
    headTurnY: 3.5,
    headRollRad: 0.028
  },

  motion: {
    breathPeriod: 4.1,
    blinkCloseDur: 0.16,
    blinkHoldDur: 0.14,
    blinkOpenDur: 0.27,
    doubleBlinkGap: 0.14,
    blinkIntervalMin: 4.5,
    blinkIntervalMax: 6.8
  },

  // Lore-verified presets: forced mana absorption & silent vow to return to Grace
  presets: [
    {
      name: "魔力抽离",
      wind: 1.0,
      lighting: 1.0,
      fx: 1.0,
      siphonSpeed: 1.0,
      tint: [1.0, 0.98, 1.01],
      vignette: 0.18,
      treeGlow: 0.36
    },
    {
      name: "无声呼唤",
      wind: 1.48,
      lighting: 1.22,
      fx: 1.32,
      siphonSpeed: 1.55,
      tint: [1.03, 0.96, 1.02],
      vignette: 0.22,
      treeGlow: 0.56
    },
    {
      name: "余光立誓",
      wind: 0.72,
      lighting: 0.92,
      fx: 0.85,
      siphonSpeed: 0.72,
      tint: [0.97, 0.94, 1.04],
      vignette: 0.28,
      treeGlow: 0.28
    }
  ],

  meshes: {
    ribbonsBack:  { bbox: [0, 0, 1344, 756],   nx: 28, ny: 18 },
    hairBack:     { bbox: [68, 70, 842, 548],  nx: 26, ny: 18 },
    torso:        { bbox: [152, 162, 754, 756],nx: 20, ny: 22 },
    skirt:        { bbox: [70, 358, 814, 756], nx: 26, ny: 20 },
    armReach:     { bbox: [390, 210, 696, 418],nx: 14, ny: 12 },
    head:         { bbox: [580, 80, 762, 286], nx: 16, ny: 16 },
    hairFront:    { bbox: [582, 70, 842, 410], nx: 16, ny: 18 },
    ribbonsFront: { bbox: [0, 0, 1114, 756],   nx: 28, ny: 20 }
  }
};
