# Exclusive Anatomical Hair Partition Protocol (Fixes Multi-Layer Hair Ghosting)

## Why v1 Produced 3 Stacked Copies of the Same Hair
When Nano Banana 3 receives separate instructions for `hair_back`, `hair_side_left`, `hair_side_right`, and `hair_bangs` without hard exclusion boundaries, it safely includes the crown, temples, and upper-cheek locks in **every** layer. Under mouse parallax or head roll, those identical pixels slide apart and produce unmistakable double/triple hair ghosting.

## Mandatory Prompt Rules (Copy into Every NB3 Hair Batch)

| Layer | STRICTLY INCLUDE | STRICTLY EXCLUDE (Alpha = 0) |
| :--- | :--- | :--- |
| `hair_bangs` | Forehead bangs, top crown parting, central ahoge | Ears, twin buns behind head, shoulder/cheek side locks, hairpins/horns |
| `hair_side_left` | Forward cheek/shoulder locks hanging **in front of** the left ear/shoulder | Crown top hair, bangs, back hair behind neck/shoulders, hairpins |
| `hair_side_right` | Forward cheek/shoulder locks hanging **in front of** the right ear/shoulder | Crown top hair, bangs, back hair behind neck/shoulders, hairpins |
| `hair_back` | Hair falling **behind** neck/shoulders/torso + rear twin buns (inpainted behind head/shoulders) | Bangs, front cheek locks, cat ears, tail, hairpins/horns |
| `star_hairpins` / `horns` | Rigid head ornaments only | All hair strands |

## Safe Overlap Tuck Rule
Only keep a soft-feathered seam tuck *deep inside* the occluding front layer's interior (handled automatically by `deduplicate_hair_layers()` in `vn_studio/dynamic25d/hair_and_layer_qc.py`), never in the outer top crown halo (`y < 0.17 * H`).
