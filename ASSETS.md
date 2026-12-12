# Assets

Every external asset in the walkthrough, where it came from and its license. Everything downloaded is from [Poly Haven](https://polyhaven.com) and released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) (public domain, no attribution required; credited here anyway).

`scripts/fetch-assets.mjs` downloads the files listed in `scripts/assets-manifest.json` into `assets-src/` (not committed). The Blender scripts and `scripts/build-assets.mjs` turn them into what ships in `public/`.

## HDRI

| Asset | Used for | Source | License |
|---|---|---|---|
| `je_gray_park` (2k) | sky and trees seen through the windows (`public/env/backdrop.jpg`), sky light in the Blender bake | https://polyhaven.com/a/je_gray_park | CC0 1.0 |

## Textures

Resized to 1024 px WebP in `public/textures/`.

| Asset | Used for | Source | License |
|---|---|---|---|
| `laminate_floor_02` | oak floor (living areas, bedrooms, office) | https://polyhaven.com/a/laminate_floor_02 | CC0 1.0 |
| `white_plaster_02` | wall and ceiling surface detail (normal and roughness only) | https://polyhaven.com/a/white_plaster_02 | CC0 1.0 |
| `patio_tiles` | mudroom floor | https://polyhaven.com/a/patio_tiles | CC0 1.0 |
| `marble_01` | bathroom floors | https://polyhaven.com/a/marble_01 | CC0 1.0 |
| `long_white_tiles` | shower and bath walls, the shower niche door | https://polyhaven.com/a/long_white_tiles | CC0 1.0 |
| `garage_floor` | garage floor | https://polyhaven.com/a/garage_floor | CC0 1.0 |
| `white_oak_veneer` | oak cabinetry and furniture, the oak fronts on the robot enclosures | https://polyhaven.com/a/white_oak_veneer | CC0 1.0 |
| `oak_veneer_01` | warm oak details and the roof soffits | https://polyhaven.com/a/oak_veneer_01 | CC0 1.0 |
| `natural_walnut_veneer` | walnut furniture | https://polyhaven.com/a/natural_walnut_veneer | CC0 1.0 |
| `cotton_jersey` | sofa and upholstery | https://polyhaven.com/a/cotton_jersey | CC0 1.0 |
| `knitted_fleece` | the throw on the sofa | https://polyhaven.com/a/knitted_fleece | CC0 1.0 |
| `rough_linen` | linen, lampshades, headboard (normal and roughness only) | https://polyhaven.com/a/rough_linen | CC0 1.0 |
| `hessian_230` | jute rug | https://polyhaven.com/a/hessian_230 | CC0 1.0 |
| `poly_wool_herringbone` | wool rug | https://polyhaven.com/a/poly_wool_herringbone | CC0 1.0 |
| `terry_cloth` | towels (normal and roughness only) | https://polyhaven.com/a/terry_cloth | CC0 1.0 |
| `white_planks_clean` | exterior siding | https://polyhaven.com/a/white_planks_clean | CC0 1.0 |
| `japanese_cedar_planks` | fences and the garage door | https://polyhaven.com/a/japanese_cedar_planks | CC0 1.0 |
| `leafy_grass` | lawns | https://polyhaven.com/a/leafy_grass | CC0 1.0 |
| `square_concrete_pavers` | patio | https://polyhaven.com/a/square_concrete_pavers | CC0 1.0 |
| `concrete_floor_01` | driveway and walks | https://polyhaven.com/a/concrete_floor_01 | CC0 1.0 |
| `clean_asphalt` | street | https://polyhaven.com/a/clean_asphalt | CC0 1.0 |

## Models

Placed by the Blender scripts (`blender/hf/interior.py`, `wing.py`, `exterior.py`), decimated where they were heavy, baked into the lightmaps and shipped inside `public/models/house.glb` and `house-b.glb` with their textures at 512 px.

| Asset | Source | License |
|---|---|---|
| `mid_century_lounge_chair` | https://polyhaven.com/a/mid_century_lounge_chair | CC0 1.0 |
| `modern_arm_chair_01` | https://polyhaven.com/a/modern_arm_chair_01 | CC0 1.0 |
| `modern_wooden_cabinet` | https://polyhaven.com/a/modern_wooden_cabinet | CC0 1.0 |
| `side_table_01` | https://polyhaven.com/a/side_table_01 | CC0 1.0 |
| `potted_plant_01` | https://polyhaven.com/a/potted_plant_01 | CC0 1.0 |
| `potted_plant_02` | https://polyhaven.com/a/potted_plant_02 | CC0 1.0 |
| `potted_plant_04` | https://polyhaven.com/a/potted_plant_04 | CC0 1.0 |
| `ceramic_vase_01` | https://polyhaven.com/a/ceramic_vase_01 | CC0 1.0 |
| `ceramic_vase_02` | https://polyhaven.com/a/ceramic_vase_02 | CC0 1.0 |
| `ceramic_vase_03` | https://polyhaven.com/a/ceramic_vase_03 | CC0 1.0 |
| `ceramic_vase_04` | https://polyhaven.com/a/ceramic_vase_04 | CC0 1.0 |
| `wall_clock` | https://polyhaven.com/a/wall_clock | CC0 1.0 |
| `standing_picture_frame_01` | https://polyhaven.com/a/standing_picture_frame_01 | CC0 1.0 |
| `wooden_bowl_01` | https://polyhaven.com/a/wooden_bowl_01 | CC0 1.0 |
| `food_apple_01` | https://polyhaven.com/a/food_apple_01 | CC0 1.0 |
| `lemon` | https://polyhaven.com/a/lemon | CC0 1.0 |
| `wooden_cutting_board` | https://polyhaven.com/a/wooden_cutting_board | CC0 1.0 |
| `modern_ceiling_lamp_01` | https://polyhaven.com/a/modern_ceiling_lamp_01 | CC0 1.0 |
| `wicker_basket_01` | https://polyhaven.com/a/wicker_basket_01 | CC0 1.0 |
| `wicker_basket_02` | https://polyhaven.com/a/wicker_basket_02 | CC0 1.0 |
| `desk_lamp_arm_01` | https://polyhaven.com/a/desk_lamp_arm_01 | CC0 1.0 |
| `wooden_display_shelves_01` | https://polyhaven.com/a/wooden_display_shelves_01 | CC0 1.0 |
| `rubber_boots` | https://polyhaven.com/a/rubber_boots | CC0 1.0 |
| `metal_tool_chest` | https://polyhaven.com/a/metal_tool_chest | CC0 1.0 |
| `steel_frame_shelves_03` | https://polyhaven.com/a/steel_frame_shelves_03 | CC0 1.0 |
| `garden_hose_wall_mounted_01` | https://polyhaven.com/a/garden_hose_wall_mounted_01 | CC0 1.0 |
| `watering_can_metal_01` | https://polyhaven.com/a/watering_can_metal_01 | CC0 1.0 |
| `cardboard_box_01` | https://polyhaven.com/a/cardboard_box_01 | CC0 1.0 |

## Made for this project

- The house itself: walls, windows, doors, cabinetry, counters, appliances, bathroom fixtures, the sofa, beds, dining table and chairs, desk, rugs, lamps, the car, the garage door and the fences are modeled by the Python scripts in `blender/`.
- Every robot, enclosure, status light, camera shutter and handled object (dishes, glasses, laundry, bags, the parcel) is built in code under `src/units/`.
- The framed prints in `public/art/` are original compositions generated by `scripts/make-art.mjs`.
- Lightmaps in `public/lightmaps/` are baked with Cycles by `blender/hf/bake.py`.

## Software and fonts

| Item | License |
|---|---|
| [Inter](https://rsms.me/inter/) via `@fontsource-variable/inter` | SIL Open Font License 1.1 |
| three.js, React, @react-three/fiber, drei, postprocessing, @react-three/postprocessing, n8ao, three-mesh-bvh, zustand | MIT |
| glTF Transform, meshoptimizer, sharp (build time only) | MIT, MIT, Apache 2.0 |
| Blender (build time only) | GPL (the scripts call it; nothing from it ships) |
