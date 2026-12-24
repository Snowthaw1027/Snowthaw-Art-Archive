/* Rig & motion parameters for st02_v01_a02_reflame (Re:Flame World — Ice Witch Grace back view). */
window.RIG = {
  width: 1672,
  height: 941,
  overscan: 1.045,
  backgroundVideo: { enabled: false, src: "" },

  assets: {
    bg: "assets/01b_bg_far_castle_clean.png",
    depth: "assets/02_bg_depth.png",
    midRuins: "assets/02b_mid_ruins_crystals.png",
    ribbonLeft: "assets/03_char_ribbon_left.png",
    cloak: "assets/04_char_cloak_body.png",
    crestMask: "assets/04b_crest_glow_mask.png",
    hairBase: "assets/05_char_hair_base.png",
    hairRight: "assets/06_char_hair_stream_right.png",
    hairLeft: "assets/07_char_hair_stream_left.png",
    flyaways: "assets/08_char_hair_flyaways.png",
    fgBranches: "assets/09_fg_snow_branches.png",
    snowAtlas: "assets/10_fx_snowflakes_atlas.png",
    snowBokeh: "assets/10_fx_snowflakes_bokeh_atlas.png",
    emberAtlas: "assets/10b_fx_memory_embers_atlas.png",
    emberBokeh: "assets/10b_fx_memory_embers_bokeh_atlas.png"
  },

  pivots: {
    headNeck: [890, 415],
    crestCenter: [954.7, 655.7],
    castleSpire: [1310, 195]
  },

  parallax: {
    bgCamX: 22.0,
    bgCamY: 11.5,
    depthDispX: 13.0,
    depthDispY: 7.0,
    midRuins: [2.5, 1.5],
    ribbon: [7.5, 3.8],
    cloak: [8.8, 4.4],
    hairBase: [11.0, 5.5],
    hairRight: [12.5, 6.2],
    hairLeft: [14.5, 7.2],
    flyaways: [16.0, 8.0],
    fgBranches: [28.0, 14.0]
  },

  motion: { breathPeriod: 5.2 },

  // Lore-verified mood: cold solitary winter ruins + restrained "memory shards / civilization embers"
  presets: [
    { name: "凛冬孤望", wind: 1.0, lighting: 1.0, snowFx: 1.0, emberFx: 0.35, dawnGlow: 0.14, crestMode: 0.0, tint: [0.99, 1.0, 1.03], vignette: 0.16 },
    { name: "朔风冰原", wind: 1.62, lighting: 1.05, snowFx: 1.48, emberFx: 0.25, dawnGlow: 0.10, crestMode: 0.2, tint: [0.95, 0.99, 1.06], vignette: 0.20 },
    { name: "文明残火 · Re:Flame", wind: 0.88, lighting: 1.18, snowFx: 0.82, emberFx: 0.95, dawnGlow: 0.42, crestMode: 1.0, tint: [1.03, 1.0, 0.99], vignette: 0.18 }
  ],

  meshes: {
    midRuins:   { bbox: [0, 0, 1672, 941],    nx: 22, ny: 14 },
    ribbonLeft: { bbox: [0, 582, 784, 941],   nx: 20, ny: 12 },
    cloak:      { bbox: [426, 378, 1162, 941],nx: 22, ny: 20 },
    hairBase:   { bbox: [640, 134, 1076, 826],nx: 18, ny: 22 },
    hairRight:  { bbox: [878, 134, 1268, 918],nx: 16, ny: 22 },
    hairLeft:   { bbox: [12, 134, 968, 926],  nx: 30, ny: 24 },
    flyaways:   { bbox: [578, 134, 1078, 472],nx: 18, ny: 12 },
    fgBranches: { bbox: [0, 0, 1672, 941],    nx: 20, ny: 14 }
  }
};
