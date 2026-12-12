# Plan

A one-story house of about 185 m² (2,000 sq ft) set around 2035, walkable in the browser. Every room has a few robots or sensors, and every one of them is visibly, physically asleep until it has a job.

This file is the working plan. It is kept in step with what is actually built; the "Status" section at the end says where things stand.

## Coordinates and units

- Meters. Three.js world axes: `x` east, `y` up, `z` south. The street is to the south (+z), the backyard to the north (−z).
- Finished floor at `y = 0`, flat ceilings at `y = 2.75` (9 ft) everywhere, garage included.
- Walls are defined by their centerlines in `plan/house.json`. Exterior walls are 0.25 m thick, interior partitions 0.12 m, the garage/house wall 0.20 m (fire separation).
- Blender works Z-up; the scripts place everything at Blender `(x, −z, y)` so the glTF export lands in the same Three.js coordinates.

## Floor plan

Main house: x 7.0 → 26.2, z 0 → 10.4 (19.2 × 10.4 m, about 200 m² gross, 185 m² net). Garage: x 0 → 7.0, z 3.0 → 10.4 (7.0 × 7.4 m) on the west end, door facing the street.

```
 z=0 (backyard, north)
 x: 0      7.0          12.4        16.0          21.2       26.2
           +------------+-----------+-------------+-----------+
           |  KITCHEN   |  DINING   |   LIVING    |  PRIMARY  |
           |   5.4x6.0  |  3.6x6.0  |   5.2x6.0   |  BEDROOM  |
           |            |           |             |  5.0x6.0  |
 z=3.0 +---+            |           |             |           |
       |   |            |           |             |           |
       | G |            |           |    +--------+--+---+---+
 z=6.0 | A +---+--+-----+  (open)   +-+ (open)     |   CLOSET  |
       | R |MUD |PAN|      ENTRY    | HALLWAY ...   +-------+  z=7.6
       | A |ROOM|TRY|    3.6x4.4    +---+-----+------+  PRIMARY
       | G |    +---+               |HALL | OFFICE   |  BATH
       | E |    |CLO|               |BATH | 4.0x3.2  | 3.6x2.8
 z=10.4+---+----+---+------[door]---+-----+----------+-----------+
 (street, south)
```

| Room | x | z | Size (m) | Floor |
|---|---|---|---|---|
| Kitchen | 7.0–12.4 | 0–6.0 | 5.4 × 6.0 | white oak |
| Dining | 12.4–16.0 | 0–6.0 | 3.6 × 6.0 | white oak |
| Living | 16.0–21.2 | 0–6.0 | 5.2 × 6.0 | white oak |
| Entry / foyer | 12.4–16.0 | 6.0–10.4 | 3.6 × 4.4 | white oak |
| Hallway | 16.0–22.6 | 6.0–7.2 | 6.6 × 1.2 | white oak |
| Laundry / mudroom | 7.0–10.4 | 6.0–10.4 | 3.4 × 4.4 | terracotta tile |
| Walk-in pantry | 10.4–12.4 | 6.0–8.4 | 2.0 × 2.4 | white oak |
| Coat closet | 10.4–12.4 | 8.4–10.4 | 2.0 × 2.0 | white oak |
| Hall bath | 16.0–18.6 | 7.2–10.4 | 2.6 × 3.2 | stone tile |
| Office (second bedroom) | 18.6–22.6 | 7.2–10.4 | 4.0 × 3.2 | white oak |
| Primary bedroom | 21.2–26.2 | 0–6.0 | 5.0 × 6.0 | white oak |
| Primary closet | 22.6–26.2 | 6.0–7.6 | 3.6 × 1.6 | white oak |
| Primary bath | 22.6–26.2 | 7.6–10.4 | 3.6 × 2.8 | stone tile |
| Garage | 0–7.0 | 3.0–10.4 | 7.0 × 7.4 | sealed concrete |

Circulation: front door (south wall of the entry) → entry, open to the dining and living rooms → kitchen (open) → pantry and mudroom off the kitchen's south wall → garage through the mudroom. The bedroom wing is reached from the entry by the hallway: hall bath and office on its south side, primary bedroom door at its east end, then closet and bath behind the bedroom (walk-through closet).

Openings:

- Back wall: kitchen ribbon window above the backsplash (sill 1.40 m), dining picture window, living sliding door to the patio, bedroom window.
- Front wall: garage door (5.2 m), mudroom window, front door with a sidelight, high frosted windows in both baths, office window.
- East wall: one bedroom window.
- Interior doors stand open (they are modeled swung back against the wall), except the coat closet and the mudroom-to-garage door, which has a retrofit door operator so mobile units can pass.

Outside: backyard lawn with a concrete-paver patio and a horizontal-slat cedar fence, side fences, a front lawn, a concrete driveway and walk, a sidewalk and the street. Flat roof with a 0.6 m overhang (hidden in the dollhouse view).

## Shared hardware language

- **Home arm.** 6-axis. Joint 1 yaw at the base, 2 and 3 pitch (shoulder, elbow), 4–6 a compact wrist (roll, pitch, roll). Link lengths are set per install (80–110 cm reach, 60–75 cm on small installs). Matte warm-white housing (graphite in the garage), anodized aluminum joint rings, internal cabling, a wrist pod with a camera and depth sensor behind a sliding shutter, and a quick-change tool flange. Tools: two-finger gripper, round soft brush, sponge, spray nozzle, folding paddles, squeegee, toilet brush, wiping pad.
- **Mobile base.** About 44 cm across and 62 cm tall when stowed, the size of a kitchen bin. Hidden drive wheels, a soft bumper, a telescoping column (+50 cm), and one or two small home arms on the column head. Mast camera with its own shutter.
- **Status light.** One warm amber (about 2,200 K, `#ffb25e`) thin light on every unit: a ring at an arm's base, a bar on an enclosure. It comes on before an enclosure opens and goes out only after it is fully closed. Bloom is applied to it and nothing else. No other LEDs anywhere.
- **Camera shutter.** Every camera sits behind a small sliding shutter, closed whenever the unit is stowed. The toilet arm gets the close-up.
- **Enclosures.** Cabinet door, tambour (roll-top), hinged lid, clamshell, or hinged tile door. Closed, they read as furniture or an appliance accessory.
- **House panel.** E-ink style panel by the front door, a copy on the nightstand, and the same list on the phone overlay in the UI. Default state: everything asleep.

## Units

| Unit | Room | Form factor | Enclosure | Cycle |
|---|---|---|---|---|
| House panel | Entry | wall panel | none | shows live state of every unit |
| Parcel locker | Entry | small gantry arm in the bench | outside door in the front wall, inside door in the bench | package in, moved across, inside door opens, closes |
| Sink arm | Kitchen | home arm, 95 cm reach | countertop appliance garage with an oak tambour door, right of the sink, above the dishwasher | scrape and rinse dishes, open the ordinary dishwasher, load plates bottom and glasses top, close it; second scenario unloads into drawers and a cabinet |
| Fridge sensor bar | Kitchen | slim camera bar inside the fridge, top of the door opening | the fridge door itself | images only while the door is open; inventory and a grocery list in the card |
| Pantry shelf scales | Pantry | thin weight-sensing shelf liners | none (no cameras) | a reading pass; staples and "running low" in the card |
| Prep arm (further out) | Kitchen | — | — | not built; the brief marked it optional |
| Mobile tidy unit | Living | mobile base, one arm | oak side cabinet with a clamshell lid | picks up shoes and a mug, folds a blanket over the sofa arm, carries the mug to the sink |
| Robot vacuum | Entry | an ordinary robot vacuum, lidar, no camera | dock under the entry console | vacuums the entry in lanes and docks; the continuity point |
| Bin unit | Kitchen | mobile base, two arms | a bay with a cabinet door beside the trash pull-out | pulls the drawer, lifts the full bag out, fits a new one, carries the bag through the mudroom door (the house opens it) to the cart in the garage; on trash night wheels the cart down the driveway to the curb |
| Laundry unit | Mudroom | mobile base, two arms, folding paddles | hamper cabinet beside the washer | collects the hamper, loads the washer, moves to the dryer, folds on the counter, leaves the stack on the bed |
| EV charger arm | Garage | short graphite home arm | slim wall housing with a hinged cover | plugs the parked car in and later unplugs it |
| Dock wall | Garage | charging pads, tool-head rack, water and waste station over a utility sink | wall cabinetry | static |
| Toilet arm ×2 | Hall bath, primary bath | slim home arm, 75 cm reach | replaces the tank lid with a slightly taller lid housing | lifts the toilet lid, scrubs the bowl, wipes seat and rim, sprays and wipes the floor at the base, rinses its brush, flushes with the normal handle, stows |
| Shower niche unit | Primary bath | small arm, squeegee | recessed niche behind a hinged tile-faced door | squeegees most of the fixed glass panel; the far end and the door glass stay a person's job |
| Nightstand panel and privacy switch | Primary bedroom | panel plus a mechanical switch | none | switch blocks every unit from entering; a mechanical flag confirms it |
| Dining, office, mudroom bench | — | nothing installed | — | the absence is stated on the room cards |

Every robot is one folder under `src/units/<id>/` with its model, state machine, timeline and card text.

## Rendering approach

- Blender builds the static house (shell, built-ins, appliances, furniture, Poly Haven props, exterior) from `plan/house.json`, unwraps a second UV set, and bakes four lightmaps per atlas with Cycles: sky light, the indirect bounce of morning sun, the indirect bounce of afternoon sun, and interior lamps. Lighting is linear, so the browser mixes them per time of day. Built geometry gets Smart UV islands; downloaded models keep their own UVs and are packed as one block per part (thousands of tiny islands from scanned models left the first bake with almost no texels). Each atlas is baked from one temporary joined copy of its objects: a multi-object Cycles bake prepares the whole scene again for every object, and joining took the full bake from about 45 minutes to a few. Before unwrapping, every closed part is checked by its signed volume and turned right way out if its faces point inward (the box builders produced about 1,160 such parts: cabinetry, trim, rugs, beds, fences, paving). Cycles bakes from the face normal and the browser culls back faces, so inward parts baked black and showed their inside.
- Lightmap texel density. Atlases are 1,536 px (the ceilings 768 px). Islands are scaled by role, so walls, floors, roofs, lawn and paving give up texels to furniture and fittings (about 50 texels a metre on furniture). Islands that would still be thinner than about two and a half texels (trim edges, frame sides, curtain pleat sides, spokes) are not packed at all: each such face borrows the light of the nearest large face with a similar normal on the same part, or failing that on a neighbour. They are parked in a reserved corner during the bake so they cannot overwrite anyone's texels, then remapped. Each pass is baked at 768 samples, smoothed within islands only, then denoised; at 128 samples the noise left inside islands read as a mottled pattern on cabinet fronts, fabrics and walls.
- Direct sun is a real-time directional light with one 4096 shadow map that only re-renders when the sun moves or a unit is active.
- One interior light probe is captured from the baked house in the room the visitor is in: at load, whenever they walk into another room, and as the time of day changes. Robots and moving parts get their light from it, so they sit in the same light as the room around them; surfaces use it for reflections.
- Tone mapping ACES, sRGB output, SMAA, light ambient occlusion at half resolution, bloom only on the status lights. Exposure and per-pass gains live in `src/world/lighting.ts` (`tune`), set to read like a bright listing photograph (AgX and Khronos Neutral were tried; AgX greyed the rooms and Neutral pushed them warmer). The shader white-balances the baked light the way a photographer would for an interior: the sky pass is blue by the windows and near neutral where it sees the oak floor, so it is balanced for the middle of a room; the sun bounce off the floor is warm and is balanced most of the way; lamps read a little warm by day. Lamps stay on through the day at a low level that differs by zone: low in the great room, higher in the bedroom wing and the service rooms, where the pantry, closet and baths have no windows. They come up fully at dusk and go off at 23:30; night has its own exposure.
- The camera adapts like an eye: outdoors and in the dollhouse view it stops down by about half by day, over a second or so, so the garden is not washed out by the interior exposure. Outdoors the baked sky light is also halved, since there it is only fill for the sun. Unbaked outdoor surfaces (the ground beyond the lot, shrubs, potted plants by the door) take their ambient light from the outdoor photo, dimmed with the daylight, rather than from the room probe.
- Parts that face both ways are split so each side is baked with its own zone: the front door is two skins, the outer one in the exterior atlas. Lamp shades, glass globes and bulbs use a material that shadow rays pass straight through, so the bake lights the room from the bulb inside them (with an opaque globe the porch lights and kitchen pendants lit nothing). Shrubs along the front are lumpy noise-displaced spheres with the leaf texture, which bake and render cheaply.
- The house ships as two files: `house.glb` (entry, great room, exterior) loads before the Enter button; `house-b.glb` (bedroom wing, mudroom, pantry, garage) loads after.
- Collision is 2D: wall segments and furniture footprints exported from Blender, a 0.25 m circle for the walker.
- Clicks and the hover ring raycast the full-detail house through a bounding volume tree per mesh (three-mesh-bvh), built a few meshes at a time after each file loads: about 0.1 ms a ray instead of 4 ms.
- Render resolution adapts: it starts at up to 1.75 device pixels per CSS pixel (1.5 on touch screens) and steps down by 0.25 while the frame rate stays below the display's, then lowers ambient occlusion quality; it steps back up when there is headroom.
- Small-scale fabric and outdoor textures ship at 512 px, the rest at 1024 px, so the first file plus its textures stays near the 15 MB target before Enter.

## Asset sources

All external assets are CC0 from Poly Haven (polyhaven.com). `scripts/fetch-assets.mjs` downloads them into the ignored `assets-src/` folder; `ASSETS.md` lists every one with its license.

- HDRI: `je_gray_park` (park, tree line, partly cloudy) for the sky through windows.
- Textures: `laminate_floor_02` (oak floor), `white_plaster_02` (walls), `patio_tiles` (mudroom), `marble_01` and `long_white_tiles` (baths), `garage_floor`, `white_oak_veneer` and `oak_veneer_01` (cabinetry, furniture; `oak_veneer_01` stained to walnut for the darker furniture and the front door, `white_oak_veneer` stained for the fence and garage door), `cotton_jersey`, `knitted_fleece`, `rough_linen`, `hessian_230`, `poly_wool_herringbone`, `terry_cloth` (fabrics), `white_planks_clean` (siding), `leafy_grass`, `square_concrete_pavers`, `concrete_floor_01`, `clean_asphalt`.
- Models: `mid_century_lounge_chair`, `modern_arm_chair_01`, `modern_wooden_cabinet`, `side_table_01`, `potted_plant_01/02/04`, `ceramic_vase_01–04`, `wall_clock`, `standing_picture_frame_01`, `wooden_bowl_01`, `food_apple_01`, `lemon`, `wooden_cutting_board`, `modern_ceiling_lamp_01`, `wicker_basket_01/02`, `desk_lamp_arm_01`, `wooden_display_shelves_01`, `rubber_boots`, `metal_tool_chest`, `steel_frame_shelves_03`, `garden_hose_wall_mounted_01`, `watering_can_metal_01`, `cardboard_box_01`.
- Modeled in Blender by script: walls, windows, doors, cabinetry, counters, appliances (fridge, range, hood, dishwasher, washer, dryer), toilets, vanities, shower, tub, sofa, beds and bedding, dining table and chairs, desk, rugs, the car, the garage door, fences.
- Modeled in code (Three.js): every robot and enclosure, handled objects (dishes, glasses, mug, blanket, clothes, bags).

## Build order

1. Plan (this file) and `plan/house.json`.
2. Shell: Blender script for walls, floors, ceilings, windows, doors, exterior; bake; web app with walking, collision and materials. Deploy.
3. Toilet arm end to end (enclosure, arm, shutter, light, cycle, card). Deploy.
4. Remaining units room by room, reusing the shared arm and mobile base. Deploy.
5. Dollhouse view, minimap, guided tour, day mode. Deploy.
6. Polish: lighting, clutter, sound, transitions, mobile controls, Open Graph image. Deploy.

Screenshots from several viewpoints per room at every stage, taken in the browser preview.

## Status

- [x] Plan
- [x] Shell and walking (collision, click-to-walk, floor plan, touch joystick)
- [x] Toilet arm (hall bath and primary bath)
- [x] Remaining units: house panel and bedside privacy panel, parcel locker, robot vacuum, tidy unit, sink arm, fridge sensor bar, pantry shelf scales, bin unit (with the garage and mudroom doors), laundry unit, EV charger arm, dock wall, shower niche unit, and room cards for the dining room, office and mudroom bench. Every cycle runs dormant to working to dormant with no arm reach misses (checked offline by stepping each cycle).
- [x] Overviews, tour, day mode, deep links
- [ ] Polish and final deploy (see the README for what is live)

Not built: the speculative prep arm. Sound is minimal (a synthesized motor whir near working units and a click as enclosures open and close), off by default.
