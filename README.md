# House, 2035

A one-story, 185 m² (2,000 sq ft) house you can walk through in the browser, set around 2035, when general-purpose home robots work. Each room has a few robots or sensors. All of them retrofit ordinary fixtures (a normal dishwasher, washer, dryer and toilet), and all of them are visibly, physically off when they are not working: folded into an enclosure, camera shutter closed, status light dark.

Live: https://nabramoff.github.io/house-2035/

## Moving around

- Drag to look. Click (or tap) the floor to walk there. W A S D or the arrow keys walk; Shift walks faster. Double-click for mouse look (Esc to leave it).
- On a phone: drag to look, tap the floor to walk, hold the lower-left corner for a joystick. In the dollhouse, pinch to zoom.
- Click a room on the floor plan to go there. Click a marker, or a robot itself, to open its card; the card's button runs that unit's cycle.
- **Guided tour** visits every unit and room card in walking order, runs each cycle and moves on when the unit has folded away. Pause, Back and Next are in the bar at the bottom.
- **Dollhouse** lifts the roof off. Room names and status dots (dark asleep, amber awake) sit over the plan; click a room or a dot to go in.
- **Time of day** opens a scrubber from 6:00 to midnight. Light changes with the time (a few lamps stay on through the day, as in a listing photograph, more in the rooms without windows; all of them come up at dusk and go off at 23:30); press play and the units run on their own schedules (shower glass 7:30, toilets 10:30 and 10:45, vacuum 11:00, deliveries, laundry in the afternoon, dishes after dinner, bins on trash night, car charging at 22:00).
- **House panel** lists every unit and whether it is asleep. The same list is on the e-paper panel by the front door. Everything starts asleep.
- The bedside panel has a mechanical privacy switch: while it is up, every unit stays asleep.

## Links

The address keeps up with where you are, so any view can be shared.

| Link | Opens |
|---|---|
| `?room=entry` | entry (also `living`, `dining`, `kitchen`, `pantry`, `mudroom`, `garage`, `hallway`, `hallbath`, `office`, `primary`, `closet`, `primarybath`) |
| `?unit=toilet-arm` | a unit's watching spot with its card open (ids are the folder names under `src/units/`, plus `toilet-arm-primary`) |
| `?view=dollhouse` | the dollhouse view |
| `?tour=1` | the guided tour from the first stop (`?tour=5` starts at stop 5) |
| `?time=10:30` | the house at 10:30, with the time bar open |

Links combine, for example `?unit=bin-unit&time=21:30`.

## Running it locally

```bash
npm ci
npm run dev
```

Node 24 or newer. `npm run build` type-checks and writes the static site to `dist/`.

## How it is made

- **Web app.** Vite, TypeScript, React, three.js through @react-three/fiber and drei, @react-three/postprocessing (ACES tone mapping, half-resolution N8AO, SMAA, bloom on the status lights only), zustand for state.
- **The house.** Built by Python scripts in `blender/` from `plan/house.json` (walls, openings, rooms) and `plan/materials.json`. Cycles bakes four lightmap passes per zone (sky, morning sun bounce, afternoon sun bounce, lamps); the browser mixes them by time of day and draws direct sun with a real-time shadow map. The robots are not baked: a light probe, captured from the baked room the visitor is in, lights them.
- **The robots.** Each unit is one folder under `src/units/<id>/index.ts` that exports a `UnitDef` (name, room, card text, marker, watching spot, schedule) and a `create()` that builds its model and returns its cycle as a list of timed steps. The arms share one analytic inverse-kinematics solver (`src/units/shared/arm.ts`), the mobile units one base (`shared/mobile.ts`), and every unit the same status light and camera shutter (`shared/parts.ts`). Adding a unit means adding a folder; the registry, house panel, minimap, markers, tour and schedule pick it up.
- **Collision.** 2D: wall segments and furniture footprints exported from Blender (`src/generated/house-meta.json`), a 0.25 m circle for the walker, and boxes for doors the units open.

## Rebuilding the assets

The built assets in `public/` are committed. To rebuild them:

```bash
node scripts/fetch-assets.mjs
```

```bash
npm run assets:blender -- --stage full --bake 768 --res 0.75
```

```bash
node scripts/build-assets.mjs --only textures
```

The first downloads the Poly Haven files into `assets-src/` (ignored by git). The second runs Blender headless (`BLENDER=/path/to/blender` overrides the macOS default), bakes the lightmaps (about 20 minutes on an M-series GPU at 768 samples; `--bake 64 --res 0.5` gives a quick, noisy preview in a few minutes) and writes `public/models/house.glb`, `house-b.glb` and `public/lightmaps/`. The third resizes the PBR textures.

## What it does not do

- The laundry unit leaves folded stacks on the bed; it does not put clothes away in drawers or hang shirts.
- The shower niche arm squeegees most of the fixed glass panel; the far end and the glass door are out of its reach.
- The prep arm from the brief (a speculative kitchen arm that cooks) is not built.
- Sound is deliberately minimal: when it is on, units working near you make a soft motor whir and a muted click as an enclosure opens or closes. It is off by default.

## Files

- `PLAN.md`: plan, floor plan, unit list and how the parts fit, kept in step with what was built.
- `ASSETS.md`: every external asset with its source and license.
