// Parcel locker in the entry bench. A courier slides a package through a small door in the outside
// wall; a gantry inside the bench lifts it with a suction pad and sets it down inside, away from the
// outside door. The inside door is the bench front.
import * as THREE from 'three';
import { CameraModule, M, StatusLight, cyl, ease, rbox } from '../shared/parts';
import { F, H } from '../shared/fixtures';
import { call, par, status, tween, wait, type Step } from '../shared/seq';
import { makeMaterial } from '../../world/materials';
import type { UnitDef, UnitInstance } from '../types';

const X0 = 12.48;
const X1 = 13.52;
const XC = (X0 + X1) / 2;
const Z0 = 9.82; // bench front
const Z1 = 10.275; // inside face of the front wall
const ZO = 10.525; // outside face
const TOP = 0.46;
const FLOOR = 0.062;
const HX0 = 12.72;
const HX1 = 13.28;
const HY0 = 0.1;
const HY1 = 0.4;
const RAIL_Y = 0.405;
const BOX = { w: 0.3, h: 0.15, d: 0.22 };
const PAD_OFF = 0.06; // suction pad sits ahead of the carriage, toward the wall
const C_HOME = 9.93;
const C_GRAB = 10.27;
const C_DROP = 9.98;

function make(): UnitInstance {
  const g = new THREE.Group();
  const light = new StatusLight();
  const oak = H.oak();

  // ---- the bench ----
  const top = rbox(X1 - X0, 0.035, Z1 - Z0, 0.006, oak, 2);
  top.position.set(XC, TOP - 0.0175, (Z0 + Z1) / 2);
  g.add(top);
  for (const x of [X0 + 0.015, X1 - 0.015]) {
    const side = rbox(0.03, TOP - 0.035, Z1 - Z0, 0.004, oak, 1);
    side.position.set(x, (TOP - 0.035) / 2, (Z0 + Z1) / 2);
    g.add(side);
  }
  const toe = rbox(X1 - X0 - 0.06, 0.05, Z1 - Z0 - 0.05, 0.004, oak, 1);
  toe.position.set(XC, 0.025, (Z0 + Z1) / 2 + 0.025);
  g.add(toe);
  const floor = rbox(X1 - X0 - 0.06, 0.012, Z1 - Z0 - 0.01, 0.003, F.liner, 1);
  floor.position.set(XC, FLOOR - 0.006, (Z0 + Z1) / 2);
  g.add(floor);
  const inner: [number, number, number, number, number, number][] = [
    [0.008, TOP - 0.035 - FLOOR, Z1 - Z0, X0 + 0.034, (TOP - 0.035 + FLOOR) / 2, (Z0 + Z1) / 2],
    [0.008, TOP - 0.035 - FLOOR, Z1 - Z0, X1 - 0.034, (TOP - 0.035 + FLOOR) / 2, (Z0 + Z1) / 2],
  ];
  for (const [w, h, d, x, y, z] of inner) {
    const m = rbox(w, h, d, 0.002, F.liner, 1);
    m.position.set(x, y, z);
    g.add(m);
  }
  // linen cushion on top
  const cushion = rbox(X1 - X0 - 0.06, 0.05, Z1 - Z0 - 0.06, 0.022, makeMaterial('fabric_linen', null, 'great'), 4);
  cushion.position.set(XC, TOP + 0.025, (Z0 + Z1) / 2 - 0.005);
  g.add(cushion);
  // a short lined tunnel through the wall behind the bench
  const tun: [number, number, number, number, number, number][] = [
    [HX1 - HX0, 0.01, ZO - Z1, XC, HY0 - 0.005, (Z1 + ZO) / 2],
    [HX1 - HX0, 0.01, ZO - Z1, XC, HY1 + 0.005, (Z1 + ZO) / 2],
    [0.01, HY1 - HY0, ZO - Z1, HX0 - 0.005, (HY0 + HY1) / 2, (Z1 + ZO) / 2],
    [0.01, HY1 - HY0, ZO - Z1, HX1 + 0.005, (HY0 + HY1) / 2, (Z1 + ZO) / 2],
  ];
  for (const [w, h, d, x, y, z] of tun) {
    const m = rbox(w, h, d, 0.002, F.liner, 1);
    m.position.set(x, y, z);
    g.add(m);
  }
  // status light under the bench top, inside and out
  const bIn = light.bar(0.5, 'x', 0.003);
  bIn.position.set(XC, TOP - 0.043, Z0 - 0.002);
  g.add(bIn);
  const bOut = light.bar(0.36, 'x', 0.003);
  bOut.position.set(XC, HY1 + 0.04, ZO + 0.004);
  g.add(bOut);
  // a graphite frame around the outside opening
  for (const [w, h, x, y] of [
    [HX1 - HX0 + 0.05, 0.025, XC, HY0 - 0.0125],
    [HX1 - HX0 + 0.05, 0.075, XC, HY1 + 0.0375],
    [0.025, HY1 - HY0, HX0 - 0.0125, (HY0 + HY1) / 2],
    [0.025, HY1 - HY0, HX1 + 0.0125, (HY0 + HY1) / 2],
  ] as [number, number, number, number][]) {
    const bar = rbox(w, h, 0.012, 0.004, M.shellGraphite, 1);
    bar.position.set(x, y, ZO + 0.006);
    g.add(bar);
  }

  // ---- outside hatch: hinged at the top, swings out ----
  const hatchPivot = new THREE.Group();
  hatchPivot.position.set(XC, HY1, ZO + 0.012);
  g.add(hatchPivot);
  const hatch = rbox(HX1 - HX0 - 0.004, HY1 - HY0 - 0.004, 0.016, 0.004, M.shellGraphite, 2);
  hatch.position.set(0, -(HY1 - HY0) / 2, 0);
  hatchPivot.add(hatch);
  const setHatch = (u: number) => (hatchPivot.rotation.x = -u * 1.25);

  // ---- inside door: the bench front, hinged at the bottom, drops toward the room ----
  const doorPivot = new THREE.Group();
  doorPivot.position.set(XC, FLOOR, Z0 + 0.001);
  g.add(doorPivot);
  const doorH = TOP - 0.05 - FLOOR;
  const door = rbox(X1 - X0 - 0.07, doorH, 0.02, 0.004, oak, 2);
  door.position.set(0, doorH / 2, 0.01);
  doorPivot.add(door);
  const slot = rbox(0.16, 0.012, 0.006, 0.003, M.dark, 1);
  slot.position.set(0, doorH - 0.03, -0.001);
  doorPivot.add(slot);
  const setDoor = (u: number) => (doorPivot.rotation.x = -u * Math.PI * 0.5);

  // ---- gantry ----
  for (const x of [X0 + 0.05, X1 - 0.05]) {
    const rail = rbox(0.016, 0.012, Z1 - Z0 - 0.04, 0.003, M.ring, 1);
    rail.position.set(x, RAIL_Y, (Z0 + Z1) / 2);
    g.add(rail);
  }
  const carriage = new THREE.Group();
  g.add(carriage);
  const beam = rbox(X1 - X0 - 0.09, 0.02, 0.04, 0.006, M.shell, 2);
  beam.position.set(XC, RAIL_Y - 0.004, 0);
  carriage.add(beam);
  const block = rbox(0.07, 0.04, 0.1, 0.01, M.shell, 2);
  block.position.set(XC, RAIL_Y - 0.03, PAD_OFF / 2);
  carriage.add(block);
  const ring = cyl(0.028, 0.008, M.ring, 'y', 32);
  ring.position.set(XC, RAIL_Y - 0.054, PAD_OFF);
  carriage.add(ring);
  const rod = cyl(0.009, 1, M.steel, 'y', 16);
  carriage.add(rod);
  const pad = cyl(0.03, 0.014, M.rubber, 'y', 32);
  carriage.add(pad);
  const cam = new CameraModule(0.7);
  cam.group.position.set(XC + 0.045, RAIL_Y - 0.03, PAD_OFF / 2);
  cam.group.rotation.x = Math.PI / 2; // looking down
  carriage.add(cam.group);

  // ---- the package ----
  const kraft = new THREE.MeshStandardMaterial({ color: '#b48e62', roughness: 0.85 });
  kraft.envMapIntensity = 0.5;
  const tape = new THREE.MeshStandardMaterial({ color: '#c9a77a', roughness: 0.5 });
  const pkg = new THREE.Group();
  const boxM = rbox(BOX.w, BOX.h, BOX.d, 0.006, kraft, 2);
  pkg.add(boxM);
  const tapeM = rbox(0.05, 0.002, BOX.d + 0.002, 0.001, tape, 1);
  tapeM.position.y = BOX.h / 2;
  pkg.add(tapeM);
  const label = rbox(0.1, 0.002, 0.07, 0.001, new THREE.MeshStandardMaterial({ color: '#f1eee6', roughness: 0.7 }), 1);
  label.position.set(-0.08, BOX.h / 2 + 0.0005, -0.03);
  pkg.add(label);
  g.add(pkg);

  // state
  let cz = C_HOME;
  let drop = 0.03; // pad height below the block
  let held = false;
  const padY = () => RAIL_Y - 0.06 - drop;
  const place = () => {
    carriage.position.z = cz;
    beam.position.z = 0;
    const y = padY();
    pad.position.set(XC, y, PAD_OFF);
    const top = RAIL_Y - 0.058;
    rod.scale.y = Math.max(0.001, top - y);
    rod.position.set(XC, (top + y) / 2, PAD_OFF);
    if (held) pkg.position.set(XC, y - 0.007 - BOX.h / 2, cz + PAD_OFF + grabDz);
  };
  let grabDz = 0;
  let hatchU = 0;
  let doorU = 0;
  let shut = 0;
  const hs = (u: number) => {
    hatchU = u;
    setHatch(u);
  };
  const ds = (u: number) => {
    doorU = u;
    setDoor(u);
  };
  const sh = (u: number) => {
    shut = u;
    cam.setOpen(u);
  };
  const carTo = (z: number, dur: number, label?: string): Step => tween(() => cz, (v) => ((cz = v), place()), z, dur, ease.inOut, label);
  const padTo = (d: number, dur: number, label?: string): Step => tween(() => drop, (v) => ((drop = v), place()), d, dur, ease.inOut, label);
  // pad drop that puts the pad on the package top when it sits in the wall (tunnel floor) or on the bench floor
  const dropAt = (floorY: number) => RAIL_Y - 0.06 - (floorY + BOX.h + 0.007);

  const cycle = (): Step[] => [
    call(() => {
      pkg.visible = false;
      held = false;
    }),
    call(() => light.set(true), 'Waking', 'waking'),
    wait(0.8),
    status('working'),
    tween(() => shut, sh, 1, 0.6, ease.inOut, 'Opening the camera shutter'),
    tween(() => hatchU, hs, 1, 1.6, ease.inOut, 'Opening the outside door'),
    wait(1.0, 'Waiting for the courier'),
    call(() => {
      pkg.visible = true;
      pkg.position.set(XC, HY0 + BOX.h / 2, ZO + 0.26);
    }),
    tween(() => pkg.position.z, (v) => (pkg.position.z = v), 10.36, 2.4, ease.out, 'A courier slides a package in'),
    wait(1.2, 'Checking that it fits'),
    tween(() => hatchU, hs, 0, 1.4, ease.inOut, 'Closing the outside door'),
    carTo(C_GRAB, 1.6, 'Reaching for the package'),
    padTo(dropAt(HY0), 1.0, 'Picking it up'),
    call(() => {
      held = true;
      grabDz = pkg.position.z - (cz + PAD_OFF);
    }),
    wait(0.3),
    padTo(dropAt(HY0) - 0.025, 0.6),
    carTo(C_DROP, 2.4, 'Moving it inside'),
    padTo(dropAt(FLOOR), 0.8, 'Setting it down'),
    call(() => (held = false)),
    wait(0.3),
    padTo(0.03, 0.8),
    carTo(C_HOME, 0.6),
    tween(() => doorU, ds, 1, 1.6, ease.inOut, 'Opening the bench'),
    wait(3.0, 'Ready to take out'),
    status('folding', 'Closing the bench'),
    tween(() => doorU, ds, 0, 1.6, ease.inOut, 'Closing the bench'),
    tween(() => shut, sh, 0, 0.6, ease.inOut, 'Closing the camera shutter'),
    wait(0.3),
    call(() => light.set(false)),
    wait(0.6),
  ];

  const reset = () => {
    cz = C_HOME;
    drop = 0.03;
    held = false;
    pkg.visible = false;
    hs(0);
    ds(0);
    sh(0);
    place();
    light.set(false);
    light.level = 0;
    light.update(0);
  };
  reset();

  return {
    object: g,
    light,
    cycle,
    sleep: () => {
      const steps: Step[] = [call(() => {}, 'Going to sleep', 'folding')];
      if (held) {
        steps.push(carTo(C_DROP, 1.4), padTo(dropAt(FLOOR), 0.6), call(() => (held = false)));
      }
      steps.push(
        par(padTo(0.03, 0.8), tween(() => hatchU, hs, 0, Math.max(0.2, hatchU * 1.4)), tween(() => doorU, ds, 0, Math.max(0.2, doorU * 1.6))),
        carTo(C_HOME, 0.6),
        tween(() => shut, sh, 0, 0.6),
        call(() => light.set(false)),
        wait(0.6),
      );
      return steps;
    },
    reset,
    update: (dt) => light.update(dt),
  };
}

export const parcelLocker: UnitDef = {
  id: 'parcel-locker',
  name: 'Parcel locker',
  room: 'entry',
  order: 1,
  card: [
    'The bench by the front door is also a parcel locker. A courier slides a package through a small door in the outside wall, and a gantry inside the bench lifts it with a suction pad and sets it down inside.',
    'The outside door opens only while the light is on, and the gantry camera sees only the inside of the bench. Anything too big is left on the porch, as it is now.',
  ],
  scenarios: [{ id: 'delivery', label: 'Take a delivery' }],
  runLabel: 'Take a delivery',
  marker: [13.0, 0.8, 9.85],
  view: { pos: [13.75, 1.35, 8.55], look: [13.0, 0.3, 10.0] },
  schedule: [{ at: 13.25 }],
  create: make,
};
