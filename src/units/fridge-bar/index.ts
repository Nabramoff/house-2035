// Fridge sensor bar: a slim bar across the top of the fridge opening, with two small cameras behind
// shutters. It wakes when someone opens a door, looks at the shelves, and goes dark when the door is
// shut. The fridge itself (doors, shelves, food) is ordinary and drawn here because the doors move.
import * as THREE from 'three';
import { CameraModule, M, StatusLight, cyl, ease, rbox } from '../shared/parts';
import { F } from '../shared/fixtures';
import { call, par, status, tween, wait, type Step } from '../shared/seq';
import type { UnitDef, UnitInstance } from '../types';

const FX = 7.76; // front plane of the cabinet
const Z0 = 3.56;
const Z1 = 4.45;
const ZM = (Z0 + Z1) / 2;
const FREEZER_TOP = 0.62;
const TOPY = 1.765;
const DOOR_T = 0.072;

const std = (color: string, roughness = 0.6, extra: THREE.MeshStandardMaterialParameters = {}) => {
  const m = new THREE.MeshStandardMaterial({ color, roughness, ...extra });
  m.envMapIntensity = 0.55;
  return m;
};
const clearPlastic = new THREE.MeshPhysicalMaterial({ color: '#eef2f2', roughness: 0.08, transparent: true, opacity: 0.35, clearcoat: 1, depthWrite: false });
clearPlastic.envMapIntensity = 0.6;
const shelfGlass = new THREE.MeshPhysicalMaterial({ color: '#e6eeee', roughness: 0.05, transparent: true, opacity: 0.4, clearcoat: 1, depthWrite: false });
shelfGlass.envMapIntensity = 0.6;

function food() {
  const g = new THREE.Group();
  const add = (o: THREE.Object3D, x: number, y: number, z: number) => {
    o.position.set(x, y, z);
    g.add(o);
    return o;
  };
  const carton = std('#efe9dc', 0.7);
  const cap = std('#c9a227', 0.5);
  const kraft = std('#c8ab84', 0.85);
  const jarGlass = new THREE.MeshPhysicalMaterial({ color: '#f2efe6', roughness: 0.1, transparent: true, opacity: 0.55, clearcoat: 1, depthWrite: false });
  const lid = std('#3b3c3e', 0.5);
  const jam = std('#7a2630', 0.5);
  const yogurt = std('#f4f2ec', 0.5);
  const greens = std('#5d7a3a', 0.8);
  const lemon = std('#e3c547', 0.55);
  const apple = std('#a33a2c', 0.45);
  const wine = std('#2c3a2a', 0.2, { metalness: 0.1 });
  const butter = std('#efe2a8', 0.6);
  const cheese = std('#e8c779', 0.7);
  // milk on the top shelf, front left: the carton the house watches
  const milk = add(rbox(0.07, 0.2, 0.07, 0.006, carton), 7.58, 1.465 + 0.1, 3.68);
  const milkCap = cyl(0.014, 0.012, cap, 'y', 16);
  milkCap.position.y = 0.105;
  milk.add(milkCap);
  // jars and tubs
  add(cyl(0.04, 0.1, jarGlass, 'y', 24), 7.36, 1.465 + 0.05, 3.8);
  add(cyl(0.032, 0.08, jam, 'y', 20), 7.36, 1.465 + 0.04, 3.8);
  add(cyl(0.041, 0.012, lid, 'y', 24), 7.36, 1.465 + 0.106, 3.8);
  add(cyl(0.05, 0.08, yogurt, 'y', 28), 7.5, 1.465 + 0.04, 4.05);
  add(cyl(0.05, 0.08, yogurt, 'y', 28), 7.4, 1.465 + 0.04, 4.17);
  add(rbox(0.2, 0.06, 0.13, 0.01, kraft), 7.4, 1.465 + 0.03, 4.32);
  // middle shelf: leftovers in glass boxes, cheese, butter
  add(rbox(0.18, 0.07, 0.14, 0.012, jarGlass), 7.45, 1.205 + 0.035, 3.72);
  add(rbox(0.16, 0.05, 0.12, 0.01, greens), 7.45, 1.205 + 0.03, 3.72);
  add(rbox(0.18, 0.012, 0.14, 0.004, lid), 7.45, 1.205 + 0.076, 3.72);
  add(rbox(0.12, 0.05, 0.08, 0.008, cheese), 7.48, 1.205 + 0.025, 4.0);
  add(rbox(0.1, 0.04, 0.06, 0.006, butter), 7.42, 1.205 + 0.02, 4.2);
  // bottom shelf: a pot with a lid, a wine bottle lying down
  add(cyl(0.11, 0.13, F.stainless, 'y', 32), 7.4, 0.945 + 0.065, 3.82);
  add(cyl(0.112, 0.01, F.stainless, 'y', 32), 7.4, 0.945 + 0.135, 3.82);
  const bottle = add(cyl(0.037, 0.3, wine, 'z', 24), 7.42, 0.945 + 0.04, 4.22);
  bottle.rotation.x = Math.PI / 2;
  // crispers: greens, lemons, apples
  for (let i = 0; i < 5; i++) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.032, 16, 12), i % 2 ? lemon : apple);
    s.scale.set(1, 0.9, i % 2 ? 1.25 : 1);
    add(s, 7.3 + (i % 3) * 0.09, 0.7, 4.12 + Math.floor(i / 3) * 0.09);
  }
  add(rbox(0.3, 0.07, 0.2, 0.03, greens, 3), 7.4, 0.71, 3.79);
  return { group: g, milk };
}

/** One of the two French doors. hingeZ is the outer edge; it swings out toward the room. */
function frenchDoor(hingeZ: number, right: boolean, steel: THREE.Material) {
  const pivot = new THREE.Group();
  pivot.position.set(FX + DOOR_T, 0, hingeZ);
  const s = right ? -1 : 1;
  const w = (Z1 - Z0) / 2 - 0.003;
  const y0 = FREEZER_TOP + 0.025;
  const h = 1.77 - y0;
  const leaf = new THREE.Group();
  pivot.add(leaf);
  const slab = rbox(DOOR_T, h, w, 0.008, steel, 2);
  slab.position.set(-DOOR_T / 2, y0 + h / 2, (s * w) / 2);
  leaf.add(slab);
  // inner liner and gasket, so the open door looks like a fridge door
  const liner = rbox(0.012, h - 0.05, w - 0.04, 0.004, F.liner, 1);
  liner.position.set(-DOOR_T - 0.006, y0 + h / 2, (s * w) / 2);
  leaf.add(liner);
  // door bins with a few bottles
  const bottleMat = std('#d9d3c4', 0.4);
  const juice = std('#e0a339', 0.4);
  for (const [k, by] of [0.12, 0.45, 0.78].entries()) {
    const bin = rbox(0.085, 0.07, w - 0.07, 0.006, clearPlastic, 1);
    bin.position.set(-DOOR_T - 0.055, y0 + by * h, (s * w) / 2);
    leaf.add(bin);
    const floor = rbox(0.08, 0.006, w - 0.08, 0.002, F.liner, 1);
    floor.position.set(-DOOR_T - 0.055, y0 + by * h - 0.032, (s * w) / 2);
    leaf.add(floor);
    const n = k === 0 ? 3 : 2;
    for (let i = 0; i < n; i++) {
      const tall = k === 0 ? 0.24 : 0.14;
      const b = cyl(k === 0 ? 0.034 : 0.028, tall, (i + k) % 2 ? juice : bottleMat, 'y', 20);
      b.position.set(-DOOR_T - 0.055, y0 + by * h - 0.029 + tall / 2, s * (0.08 + i * 0.11));
      leaf.add(b);
    }
  }
  // bar handle near the seam
  const hz = s * (w - 0.05);
  const bar = cyl(0.011, 0.6, F.stainless, 'y', 20);
  bar.position.set(0.05, y0 + h * 0.48, hz);
  leaf.add(bar);
  for (const dy of [-0.26, 0.26]) {
    const post = cyl(0.008, 0.05, F.stainless, 'x', 16);
    post.position.set(0.025, y0 + h * 0.48 + dy, hz);
    leaf.add(post);
  }
  const set = (u: number) => {
    leaf.rotation.y = s * u * 1.75;
  };
  return { pivot, set };
}

function make(): UnitInstance {
  const g = new THREE.Group();
  const light = new StatusLight();
  // brushed stainless doors
  const steel = std('#c9cac8', 0.36, { metalness: 0.85 });

  // ---- inside the cabinet: liner, shelves, crispers ----
  const inX0 = 7.125;
  const inX1 = FX;
  const d = inX1 - inX0;
  const parts: [number, number, number, number, number, number, THREE.Material][] = [
    [0.01, TOPY - FREEZER_TOP, Z1 - Z0 - 0.01, inX0 + 0.005, (TOPY + FREEZER_TOP) / 2, ZM, F.liner], // back
    [d, TOPY - FREEZER_TOP, 0.01, inX0 + d / 2, (TOPY + FREEZER_TOP) / 2, Z0 + 0.01, F.liner],
    [d, TOPY - FREEZER_TOP, 0.01, inX0 + d / 2, (TOPY + FREEZER_TOP) / 2, Z1 - 0.01, F.liner],
    [d, 0.012, Z1 - Z0 - 0.02, inX0 + d / 2, TOPY - 0.006, ZM, F.liner],
    [d, 0.045, Z1 - Z0 - 0.02, inX0 + d / 2, FREEZER_TOP + 0.0225, ZM, F.liner], // mullion
  ];
  for (const [w, h, dd, x, y, z, mat] of parts) {
    const m = rbox(w, h, dd, 0.003, mat, 1);
    m.position.set(x, y, z);
    g.add(m);
  }
  for (const y of [0.945, 1.205, 1.465]) {
    const s = rbox(0.52, 0.006, Z1 - Z0 - 0.04, 0.002, shelfGlass, 1);
    s.position.set(7.14 + 0.26, y - 0.003, ZM);
    g.add(s);
    const trim = rbox(0.014, 0.016, Z1 - Z0 - 0.04, 0.003, F.liner, 1);
    trim.position.set(7.66 - 0.007, y - 0.004, ZM);
    g.add(trim);
  }
  for (const z of [ZM - 0.21, ZM + 0.21]) {
    const bin = rbox(0.5, 0.2, 0.4, 0.01, clearPlastic, 2);
    bin.position.set(7.15 + 0.25, FREEZER_TOP + 0.045 + 0.1, z);
    g.add(bin);
    const lidm = rbox(0.5, 0.008, 0.4, 0.003, shelfGlass, 1);
    lidm.position.set(7.15 + 0.25, FREEZER_TOP + 0.045 + 0.205, z);
    g.add(lidm);
  }
  const { group: foodGroup } = food();
  g.add(foodGroup);

  // ---- the sensor bar across the top of the opening ----
  const barG = new THREE.Group();
  barG.position.set(FX - 0.03, TOPY - 0.022, ZM);
  g.add(barG);
  const housing = rbox(0.045, 0.03, Z1 - Z0 - 0.04, 0.008, M.shell, 3);
  barG.add(housing);
  const lightBar = light.bar(0.6, 'z', 0.0026);
  lightBar.position.set(0.0235, -0.006, 0);
  barG.add(lightBar);
  const cams: CameraModule[] = [];
  for (const dz of [-0.26, 0.26]) {
    const cam = new CameraModule(0.75);
    cam.group.position.set(0.0, -0.016, dz);
    cam.group.rotation.order = 'YXZ';
    cam.group.rotation.set(1.15, -Math.PI / 2, 0); // looking down and back into the shelves
    barG.add(cam.group);
    cams.push(cam);
  }

  // ---- doors and freezer drawer ----
  const left = frenchDoor(Z0, false, steel);
  const right = frenchDoor(Z1, true, steel);
  g.add(left.pivot, right.pivot);
  const freezer = rbox(DOOR_T, FREEZER_TOP - 0.025, Z1 - Z0, 0.008, steel, 2);
  freezer.position.set(FX + DOOR_T / 2, 0.02 + (FREEZER_TOP - 0.025) / 2, ZM);
  g.add(freezer);
  const fbar = cyl(0.011, 0.6, F.stainless, 'z', 20);
  fbar.position.set(FX + DOOR_T + 0.05, FREEZER_TOP - 0.07, ZM);
  g.add(fbar);
  for (const dz of [-0.26, 0.26]) {
    const post = cyl(0.008, 0.05, F.stainless, 'x', 16);
    post.position.set(FX + DOOR_T + 0.025, FREEZER_TOP - 0.07, ZM + dz);
    g.add(post);
  }

  let doorL = 0;
  const setL = (u: number) => {
    doorL = u;
    left.set(u);
  };
  let shutter = 0;
  const setShutter = (u: number) => {
    shutter = u;
    cams.forEach((c) => c.setOpen(u));
  };

  const cycle = (): Step[] => [
    status('asleep', 'Door closed'),
    tween(() => doorL, setL, 1, 2.2, ease.inOut, 'Someone opens the door'),
    call(() => light.set(true), 'Waking', 'waking'),
    wait(0.5),
    tween(() => shutter, setShutter, 1, 0.8, ease.inOut, 'Opening the shutters'),
    status('working', 'Looking at the shelves'),
    wait(3.2, 'Looking at the shelves'),
    wait(1.6, 'Milk is low; adding it to the list'),
    status('folding', 'Door closing'),
    tween(() => doorL, setL, 0, 2.0, ease.inOut, 'Door closing'),
    tween(() => shutter, setShutter, 0, 0.8, ease.inOut, 'Closing the shutters'),
    wait(0.3),
    call(() => light.set(false)),
    wait(0.6),
  ];

  const reset = () => {
    setL(0);
    right.set(0);
    setShutter(0);
    light.set(false);
    light.level = 0;
    light.update(0);
  };
  reset();

  return {
    object: g,
    light,
    cycle,
    sleep: () => [
      call(() => {}, 'Going to sleep', 'folding'),
      par(tween(() => doorL, setL, 0, Math.max(0.3, doorL * 1.8)), tween(() => shutter, setShutter, 0, 0.8)),
      call(() => light.set(false)),
      wait(0.5),
    ],
    reset,
    update: (dt) => light.update(dt),
  };
}

export const fridgeBar: UnitDef = {
  id: 'fridge-bar',
  name: 'Fridge sensor bar',
  room: 'kitchen',
  order: 2,
  card: [
    'A slim bar across the top of the fridge opening, with two small cameras behind shutters. It is the only camera in the kitchen that is not on an arm.',
    'It wakes when someone opens a door, looks at the shelves while the door is open, and goes dark when the door shuts. It never sees the room, only the inside of the fridge.',
    'Running low: milk, eggs, lemons.',
  ],
  scenarios: [{ id: 'open', label: 'Open the fridge' }],
  runLabel: 'Open the fridge',
  marker: [7.9, 1.55, 3.85],
  view: { pos: [9.2, 1.55, 4.35], look: [7.5, 1.25, 3.95] },
  create: make,
};
