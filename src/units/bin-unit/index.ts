// Bin unit: the same mobile base as the tidy and laundry units. It sleeps in a bay beside the trash
// pull-out, swaps the bag when it is full, carries the full bag out to the bin in the garage, and on
// trash night wheels the bin down the driveway to the curb.
import * as THREE from 'three';
import { makeMaterial } from '../../world/materials';
import { ARM_STOWED, MobileBase, column, drive, roll, turnTo } from '../shared/mobile';
import { M, StatusLight, cyl, ease, rbox } from '../shared/parts';
import { H, shakerFrame } from '../shared/fixtures';
import { houseDoors } from '../shared/houseDoors';
import { armTo, call, par, status, tween, wait, type Step } from '../shared/seq';
import type { Arm, CartKey, Joints } from '../shared/arm';
import type { UnitDef, UnitInstance } from '../types';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const BAY = { x0: 7.755, x1: 8.335, z0: 0.125, z1: 0.755, top: 0.865 };
const HOME: [number, number] = [8.045, 0.44];
const OUT: [number, number] = [8.045, 1.3];
const PX = 8.56; // trash pull-out centre
const PZ = 0.755; // cabinet front plane
const TRAVEL = 0.42;
const BIN = { w: 0.32, d: 0.4, h: 0.5, y0: 0.13, z: 0.5 };
const KNOT_Y = BIN.y0 + BIN.h + 0.05;
const AT_PULL: [number, number] = [PX, 1.55];
const HANDLE_Y = 0.79;
const CARRY: Joints = [0, 1.57, -2.84, 2.84, 0];
const READY: Joints = [0, 0.9, -1.9, -0.5, 0];
// garage carts: trash on the right (east), recycling on the left
const CART = { w: 0.58, d: 0.68, h: 0.95 };
const TRASH_AXLE = V(1.45, 0.1, 9.86);
const RECYCLE_AXLE = V(0.75, 0.1, 9.86);
const AT_CART: [number, number] = [1.45, 8.95];
const KITCHEN_PATH: [number, number][] = [OUT, [8.3, 2.1], [8.3, 3.5], [8.35, 5.3], [8.4, 6.1], [8.42, 7.2], [8.45, 8.25]];
const MUD_WAIT: [number, number] = [8.45, 8.25];
const THROUGH: [number, number][] = [[7.85, 9.3], [7.0, 9.35], [6.25, 9.3]];
const GARAGE_IN: [number, number] = [6.25, 9.3];
const CURB_Z = 17.7;

/** driveway height outside the garage door */
function ground(z: number) {
  if (z <= 10.3) return 0;
  const prof: [number, number][] = [[10.3, 0], [10.4, -0.03], [16.4, -0.12], [17.85, -0.14]];
  for (let i = 1; i < prof.length; i++) {
    if (z <= prof[i][0]) {
      const [z0, y0] = prof[i - 1];
      const [z1, y1] = prof[i];
      return y0 + ((y1 - y0) * (z - z0)) / (z1 - z0);
    }
  }
  return -0.14;
}

function openBox(w: number, h: number, d: number, mat: THREE.Material) {
  const g = new THREE.Group();
  let geo: THREE.BufferGeometry = new THREE.CylinderGeometry(Math.SQRT1_2, Math.SQRT1_2, 1, 4, 1, true);
  geo.rotateY(Math.PI / 4);
  geo = geo.toNonIndexed();
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat);
  m.scale.set(w, h, d);
  g.add(m);
  const b = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
  b.rotation.x = -Math.PI / 2;
  b.position.y = -h / 2 + 0.003;
  g.add(b);
  return g;
}

function trashBag(mat: THREE.Material) {
  const prof: [number, number][] = [[0, -0.54], [0.12, -0.535], [0.155, -0.5], [0.165, -0.34], [0.158, -0.18], [0.12, -0.11], [0.05, -0.07], [0.022, -0.04], [0.03, -0.01], [0, 0]];
  const geo = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 28);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const a = Math.atan2(z, x);
    const k = 1 + 0.05 * Math.sin(7 * a + y * 9) + 0.035 * Math.sin(13 * a - y * 17) * Math.min(1, -y * 3);
    pos.setXYZ(i, x * k * 0.95, y, z * k * 1.12);
  }
  geo.computeVertexNormals();
  const g = new THREE.Group();
  const body = new THREE.Mesh(geo, mat);
  g.add(body);
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8), mat);
    ear.scale.set(1, 0.5, 0.35);
    ear.position.set(s * 0.03, 0.005, 0);
    ear.rotation.z = s * 0.5;
    g.add(ear);
  }
  return g;
}

interface Cart {
  group: THREE.Group; // origin on the wheel axle
  lid: THREE.Group;
  setLid(a: number): void;
  setTilt(a: number): void;
  lidA: number;
  tilt: number;
  handle(out: THREE.Vector3): THREE.Vector3;
  lidEdge(out: THREE.Vector3): THREE.Vector3;
}

function cart(color: string): Cart {
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.55, side: THREE.DoubleSide });
  mat.envMapIntensity = 0.5;
  const g = new THREE.Group();
  const tiltG = new THREE.Group();
  g.add(tiltG);
  // body: open bin, axle at its back bottom
  const body = openBox(CART.w, CART.h, CART.d, mat);
  body.position.set(0, -0.1 + 0.06 + CART.h / 2, -CART.d / 2 + 0.03);
  tiltG.add(body);
  // rim: four bars, so the bin stays open
  for (const [w, d, x, z] of [
    [CART.w + 0.03, 0.03, 0, -CART.d + 0.03],
    [CART.w + 0.03, 0.03, 0, 0.03],
    [0.03, CART.d, -CART.w / 2, -CART.d / 2 + 0.03],
    [0.03, CART.d, CART.w / 2, -CART.d / 2 + 0.03],
  ] as [number, number, number, number][]) {
    const b = rbox(w, 0.035, d, 0.008, mat, 1);
    b.position.set(x, -0.1 + 0.06 + CART.h - 0.0175, z);
    tiltG.add(b);
  }
  for (const s of [-1, 1]) {
    const wheel = cyl(0.1, 0.05, M.rubber, 'x', 28);
    wheel.position.set(s * (CART.w / 2 - 0.02), 0, 0.02);
    tiltG.add(wheel);
    const foot = rbox(0.05, 0.06, 0.05, 0.01, mat, 1);
    foot.position.set(s * (CART.w / 2 - 0.07), -0.07, -CART.d + 0.08);
    tiltG.add(foot);
  }
  const axle = cyl(0.012, CART.w - 0.06, M.steel, 'x', 12);
  tiltG.add(axle);
  const handle = cyl(0.016, CART.w - 0.1, mat, 'x', 16);
  handle.position.set(0, 0.86, 0.1);
  tiltG.add(handle);
  for (const s of [-1, 1]) {
    const arm = rbox(0.03, 0.04, 0.1, 0.008, mat, 1);
    arm.position.set(s * (CART.w / 2 - 0.06), 0.88, 0.06);
    tiltG.add(arm);
  }
  // lid hinged at the back, above the handle
  const lid = new THREE.Group();
  lid.position.set(0, -0.1 + 0.06 + CART.h + 0.01, 0.04);
  tiltG.add(lid);
  const lidM = rbox(CART.w + 0.05, 0.03, CART.d + 0.06, 0.012, mat, 2);
  lidM.position.set(0, 0.015, -(CART.d + 0.06) / 2);
  lid.add(lidM);
  const c: Cart = {
    group: g,
    lid,
    lidA: 0,
    tilt: 0,
    setLid(a: number) {
      c.lidA = a;
      lid.rotation.x = a;
    },
    setTilt(a: number) {
      c.tilt = a;
      tiltG.rotation.x = a;
    },
    handle(out: THREE.Vector3) {
      handle.updateWorldMatrix(true, false);
      return handle.getWorldPosition(out);
    },
    lidEdge(out: THREE.Vector3) {
      lid.updateWorldMatrix(true, false);
      return out.set(0, 0.03, -(CART.d + 0.06)).applyMatrix4(lid.matrixWorld);
    },
  };
  return c;
}

/** follow a moving target with an arm, solving every frame */
function armFollow(arm: Arm, key: (u: number) => CartKey, dur: number, label?: string, e = ease.inOut): Step {
  return {
    dur,
    label,
    update: (u) => {
      const q = arm.solve(key(e(u)));
      if (q) arm.setJoints(q);
    },
  };
}

function makeBin(): UnitInstance {
  const root = new THREE.Group();
  const light = new StatusLight();
  const cab = H.cab();
  const brass = H.brass();
  const doors = houseDoors();
  // The doors belong to the house; this unit is the only one that drives them, so it carries them.
  root.add(doors.garage.group, doors.mud.group);

  // ---- the bay: an open-bottomed cabinet with a door, beside the trash pull-out ----
  const bx = (BAY.x0 + BAY.x1) / 2;
  const bw = BAY.x1 - BAY.x0;
  const bd = BAY.z1 - BAY.z0;
  for (const [w, h, d, x, y, z] of [
    [0.018, BAY.top, bd - 0.02, BAY.x0 + 0.009, BAY.top / 2, BAY.z0 + bd / 2 - 0.01],
    [0.018, BAY.top, bd - 0.02, BAY.x1 - 0.009, BAY.top / 2, BAY.z0 + bd / 2 - 0.01],
    [bw, 0.018, bd - 0.02, bx, BAY.top - 0.009, BAY.z0 + bd / 2 - 0.01],
    [bw, BAY.top, 0.012, bx, BAY.top / 2, BAY.z0 + 0.006],
  ] as [number, number, number, number, number, number][]) {
    const m = rbox(w, h, d, 0.002, M.shellGraphite, 1);
    m.position.set(x, y, z);
    root.add(m);
  }
  const plate = rbox(0.2, 0.06, 0.012, 0.004, M.steel, 1);
  plate.position.set(bx, 0.12, BAY.z0 + 0.015);
  root.add(plate);
  const lbar = light.bar(0.34, 'x', 0.0028);
  lbar.position.set(bx, BAY.top + 0.009, BAY.z1 + 0.003);
  root.add(lbar);
  const bayPivot = new THREE.Group();
  bayPivot.position.set(BAY.x0 + 0.002, 0, BAY.z1);
  root.add(bayPivot);
  const bayDoor = rbox(bw - 0.004, BAY.top - 0.1, 0.019, 0.003, cab, 2);
  bayDoor.position.set((bw - 0.004) / 2, 0.1 + (BAY.top - 0.1) / 2, -0.0095);
  const bayFrame = shakerFrame(bw - 0.004, BAY.top - 0.1, cab);
  bayFrame.position.set((bw - 0.004) / 2, 0.1 + (BAY.top - 0.1) / 2, 0);
  bayPivot.add(bayDoor, bayFrame);
  const knob = rbox(0.012, 0.13, 0.02, 0.005, brass, 1);
  knob.position.set(bw - 0.05, BAY.top - 0.16, 0.012);
  bayPivot.add(knob);
  let bayU = 0;
  const setBay = (u: number) => {
    bayU = u;
    bayPivot.rotation.y = -u * 1.48;
  };

  // ---- the trash pull-out: carcass, sliding frame, bin ----
  for (const x of [8.344, 8.776]) {
    const s = rbox(0.018, BAY.top, bd - 0.02, 0.002, cab, 1);
    s.position.set(x, BAY.top / 2, BAY.z0 + bd / 2 - 0.01);
    root.add(s);
  }
  const drawer = new THREE.Group();
  root.add(drawer);
  const front = rbox(0.444, BAY.top - 0.1, 0.019, 0.003, cab, 2);
  front.position.set(PX, 0.1 + (BAY.top - 0.1) / 2, PZ - 0.0095);
  const frontFrame = shakerFrame(0.444, BAY.top - 0.1, cab);
  frontFrame.position.set(PX, 0.1 + (BAY.top - 0.1) / 2, PZ);
  drawer.add(front, frontFrame);
  const pull = cyl(0.007, 0.26, brass, 'x', 12);
  pull.position.set(PX, HANDLE_Y, PZ + 0.03);
  drawer.add(pull);
  for (const dx of [-0.11, 0.11]) {
    const post = cyl(0.005, 0.03, brass, 'z', 10);
    post.position.set(PX + dx, HANDLE_Y, PZ + 0.015);
    drawer.add(post);
  }
  const frameBase = rbox(0.4, 0.012, 0.52, 0.003, M.steel, 1);
  frameBase.position.set(PX, BIN.y0 - 0.006, BIN.z);
  drawer.add(frameBase);
  const binMat = new THREE.MeshStandardMaterial({ color: '#ece9e2', roughness: 0.5, side: THREE.DoubleSide });
  binMat.envMapIntensity = 0.5;
  const bin = openBox(BIN.w, BIN.h, BIN.d, binMat);
  bin.position.set(PX, BIN.y0 + BIN.h / 2, BIN.z);
  drawer.add(bin);
  const bagMat = new THREE.MeshPhysicalMaterial({ color: '#2b2d2f', roughness: 0.42, clearcoat: 0.4, clearcoatRoughness: 0.3, side: THREE.DoubleSide });
  bagMat.envMapIntensity = 0.6;
  // the new liner: an open sack inside the bin with its edge folded over the rim
  const liner = new THREE.Group();
  const linerBox = openBox(BIN.w - 0.012, BIN.h - 0.03, BIN.d - 0.012, bagMat);
  linerBox.position.y = -BIN.h / 2 + 0.015 + 0.0;
  liner.add(linerBox);
  for (const [w, d, x, z] of [
    [BIN.w + 0.012, 0.014, 0, -BIN.d / 2],
    [BIN.w + 0.012, 0.014, 0, BIN.d / 2],
    [0.014, BIN.d, -BIN.w / 2, 0],
    [0.014, BIN.d, BIN.w / 2, 0],
  ] as [number, number, number, number][]) {
    const r = rbox(w, 0.04, d, 0.004, bagMat, 1);
    r.position.set(x, -0.012, z);
    liner.add(r);
  }
  liner.position.set(PX, BIN.y0 + BIN.h, BIN.z);
  drawer.add(liner);
  const folded = rbox(0.11, 0.016, 0.11, 0.006, bagMat, 1);
  const fullBag = trashBag(bagMat);
  root.add(fullBag);
  let drawerU = 0;
  const setDrawer = (u: number) => {
    drawerU = u;
    drawer.position.z = u * TRAVEL;
  };

  // ---- garage carts ----
  const trash = cart('#3d3f41');
  const recycle = cart('#4d5a51');
  root.add(trash.group, recycle.group);
  const binBag = trashBag(bagMat); // last week's bag, already in the cart
  trash.lid.parent!.add(binBag);
  binBag.position.set(0.02, 0.5, -0.3);
  binBag.rotation.z = 0.5;

  // ---- the robot ----
  const bot = new MobileBase({ arms: 2, light, lift: 0.46, a1: 0.36, a2: 0.34, colZ: 0.09 });
  root.add(bot.root);
  const [armL, armR] = bot.arms;
  const [gL, gR] = bot.grippers;
  bot.root.add(folded);
  folded.position.set(0.08, 0.18, -0.1);

  const grip = (g: typeof gL, to: number, dur = 0.4): Step => {
    let from = 0.5;
    return { dur, begin: () => (from = g.openness), update: (u) => g.set(from + (to - from) * ease.inOut(u)) };
  };
  const pose = (p: THREE.Vector3, phi: number, roll = 0): CartKey => ({ p, phi, roll });
  /** a point given in the robot's frame (x right, y up, z forward) */
  const local = (x: number, y: number, z: number) => bot.root.localToWorld(V(x, y, z));

  // what the full bag is attached to
  let bagOn: 'bin' | 'armL' | 'cart' = 'bin';
  const tip = new THREE.Vector3();
  const placeBag = () => {
    if (bagOn === 'bin') {
      fullBag.position.set(PX, KNOT_Y, BIN.z + drawerU * TRAVEL);
      fullBag.rotation.set(0, 0, 0);
    } else if (bagOn === 'armL') {
      armL.tipWorld(tip);
      fullBag.position.copy(tip);
      fullBag.rotation.set(0, bot.heading, 0);
    }
  };

  let cartTow = false;
  const towOff = new THREE.Vector3();
  const placeCart = (c: Cart, axle: THREE.Vector3) => {
    c.group.position.copy(axle);
    c.group.rotation.set(0, 0, 0);
  };

  // ---- shared steps ----
  const doorStep = (d: typeof doors.mud, to: number, dur: number, label?: string) => tween(() => d.u, (v) => d.set(v), to, dur, ease.inOut, label);
  const wakeSteps = (): Step[] => [
    status('waking', 'Waking'),
    call(() => light.set(true)),
    wait(0.9),
    tween(() => bayU, setBay, 1, 1.6, ease.inOut, 'Opening the bay'),
    tween(() => bot.cam.open, (v) => bot.cam.setOpen(v), 1, 0.6, ease.inOut, 'Opening the camera shutter'),
    status('working'),
    roll(bot, OUT[1] - HOME[1], 3.0, 'Rolling out'),
    column(bot, 0.35, 1.4),
    par(armTo(armL, CARRY, 1.4, 'joint'), armTo(armR, CARRY, 1.4, 'joint')),
  ];
  const homeSteps = (): Step[] => [
    status('folding', 'Going home'),
    drive(bot, [[8.2, 1.9], OUT], 0.4, 'Going home'),
    turnTo(bot, OUT[0], OUT[1] + 1, 1.0),
    par(armTo(armL, ARM_STOWED, 1.4, 'joint'), armTo(armR, ARM_STOWED, 1.4, 'joint')),
    column(bot, 0, 1.4, 'Folding away'),
    roll(bot, -(OUT[1] - HOME[1]), 3.0, 'Backing into the bay'),
    tween(() => bot.cam.open, (v) => bot.cam.setOpen(v), 0, 0.6, ease.inOut, 'Closing the camera shutter'),
    tween(() => bayU, setBay, 0, 1.6, ease.inOut, 'Closing the bay'),
    wait(0.6),
    call(() => light.set(false)),
    status('asleep', ''),
  ];
  const toGarage = (): Step[] => [
    drive(bot, KITCHEN_PATH.slice(1), 0.42, 'Heading for the garage'),
    turnTo(bot, 7.0, 9.35, 1.0),
    wait(0.6, 'Asking the house to open the garage door'),
    doorStep(doors.mud, 1, 2.6, 'The mudroom door opens'),
    drive(bot, THROUGH, 0.36, 'Into the garage'),
    doorStep(doors.mud, 0, 2.6, 'The mudroom door closes'),
  ];
  const fromGarage = (): Step[] => [
    drive(bot, [[5.0, 9.05], GARAGE_IN], 0.42, 'Going back inside'),
    turnTo(bot, 7.0, 9.35, 1.0),
    doorStep(doors.mud, 1, 2.6, 'The mudroom door opens'),
    drive(bot, [[7.0, 9.35], [7.85, 9.3], MUD_WAIT], 0.36, 'Going back inside'),
    doorStep(doors.mud, 0, 2.6, 'The mudroom door closes'),
    drive(bot, KITCHEN_PATH.slice(0, -1).reverse(), 0.42, 'Going home'),
  ];

  // ---- change the bag and take it out ----
  const handleAt = (u: number, dz = 0) => pose(V(PX - 0.0, HANDLE_Y, PZ + 0.03 + u * TRAVEL + dz), 0, Math.PI / 2);
  const bagScenario = (): Step[] => [
    ...wakeSteps(),
    drive(bot, [[8.35, 1.7], AT_PULL], 0.35, 'Going to the trash drawer', Math.PI),
    column(bot, 0.55, 1.2),
    wait(0.8, 'Looking at the drawer'),
    armTo(armR, handleAt(0, 0.06), 1.8, 'joint', 'Taking the handle'),
    armTo(armR, handleAt(0), 0.7, 'line'),
    grip(gR, 0.05),
    par(tween(() => drawerU, setDrawer, 1, 2.6, ease.inOut, 'Pulling the drawer out'), roll(bot, -0.25, 2.6), armFollow(armR, () => handleAt(drawerU), 2.6)),
    grip(gR, 0.7),
    armTo(armR, handleAt(1, 0.08), 0.6, 'line'),
    par(armTo(armR, CARRY, 1.4, 'joint'), roll(bot, 0.2, 1.4)),
    column(bot, 0.85, 1.2),
    armTo(armL, () => pose(V(PX, KNOT_Y + 0.12, BIN.z + TRAVEL), -1.2), 1.8, 'joint', 'Taking the bag by its knot'),
    armTo(armL, () => pose(V(PX, KNOT_Y + 0.01, BIN.z + TRAVEL), -1.2), 0.8, 'line'),
    grip(gL, 0.04),
    call(() => (bagOn = 'armL')),
    par(column(bot, 1, 2.6, 'Lifting the full bag out'), armTo(armL, () => pose(V(PX, KNOT_Y + 0.52, BIN.z + TRAVEL + 0.05), -1.2), 2.6, 'line')),
    armTo(armL, () => pose(local(-0.3, 1.18, 0.12), -1.0), 2.0, 'joint', 'Holding it to one side'),
    // fresh liner from the deck
    armTo(armR, () => pose(local(0.08, 0.32, -0.1), -Math.PI / 2), 2.0, 'joint', 'Taking a new bag'),
    armTo(armR, () => pose(local(0.08, 0.2, -0.1), -Math.PI / 2), 0.8, 'line'),
    grip(gR, 0.1),
    call(() => armR.grab(folded)),
    armTo(armR, () => pose(V(PX, 0.95, BIN.z + TRAVEL), -Math.PI / 2), 2.0, 'joint'),
    armTo(armR, () => pose(V(PX, 0.66, BIN.z + TRAVEL), -Math.PI / 2), 1.0, 'line', 'Fitting the new bag'),
    call(() => {
      folded.visible = false;
      liner.visible = true;
      liner.scale.set(0.3, 0.2, 0.3);
    }),
    tween(() => liner.scale.x, (v) => liner.scale.set(v, Math.min(1, v * v), v), 1, 1.6, ease.out, 'Fitting the new bag'),
    grip(gR, 0.6),
    armTo(armR, () => pose(V(PX, 0.95, BIN.z + TRAVEL), -Math.PI / 2), 0.8, 'line'),
    roll(bot, -0.2, 1.2),
    armTo(armR, handleAt(1, 0.07), 1.6, 'joint', 'Closing the drawer'),
    armTo(armR, handleAt(1), 0.5, 'line'),
    grip(gR, 0.05),
    par(tween(() => drawerU, setDrawer, 0, 2.4, ease.inOut, 'Closing the drawer'), roll(bot, 0.25, 2.4), armFollow(armR, () => handleAt(drawerU), 2.4)),
    grip(gR, 0.6),
    armTo(armR, handleAt(0, 0.08), 0.5, 'line'),
    armTo(armR, CARRY, 1.4, 'joint'),
    armTo(armL, () => pose(local(-0.22, 1.2, 0.0), -1.4), 1.6, 'joint', 'Carrying the bag'),
    roll(bot, -0.2, 1.2),
    ...toGarage(),
    drive(bot, [[4.4, 9.0], [2.6, 8.85], AT_CART], 0.4, 'Going to the trash bin', 0),
    wait(0.8, 'Looking at the bin'),
    // lift the lid from the front edge, slide the bag in under it
    armTo(armR, () => pose(trash.lidEdge(V(0, 0, 0)).add(V(0.1, -0.02, -0.03)), -0.3, Math.PI / 2), 1.8, 'joint', 'Lifting the lid'),
    grip(gR, 0.05),
    par(
      tween(() => trash.lidA, (v) => trash.setLid(v), 0.62, 2.2, ease.inOut, 'Lifting the lid'),
      armFollow(armR, () => pose(trash.lidEdge(V(0, 0, 0)).add(V(0.1, -0.02, -0.03)), -0.3, Math.PI / 2), 2.2),
    ),
    armTo(armL, () => pose(V(1.36, 1.3, 9.42), -0.7), 2.4, 'joint', 'Putting the bag in'),
    grip(gL, 0.7),
    call(() => {
      bagOn = 'cart';
      trash.lid.parent!.attach(fullBag);
    }),
    tween(() => fullBag.position.y, (v) => (fullBag.position.y = v), 0.62, 0.5, ease.in),
    armTo(armL, () => pose(local(-0.22, 1.2, 0.0), -1.4), 1.6, 'joint'),
    par(
      tween(() => trash.lidA, (v) => trash.setLid(v), 0, 2.0, ease.inOut, 'Closing the lid'),
      armFollow(armR, () => pose(trash.lidEdge(V(0, 0, 0)).add(V(0.1, -0.02, -0.03)), -0.3, Math.PI / 2), 2.0),
    ),
    grip(gR, 0.7),
    armTo(armR, CARRY, 1.4, 'joint'),
    armTo(armL, CARRY, 1.2, 'joint'),
    column(bot, 0.35, 1.2),
    ...fromGarage(),
    ...homeSteps(),
  ];

  // ---- trash night ----
  const handleKey = (dx: number) => () => pose(trash.handle(V(0, 0, 0)).add(V(dx, 0, 0.012)), 0, Math.PI / 2);
  const nightScenario = (): Step[] => [
    ...wakeSteps(),
    ...toGarage(),
    drive(bot, [[4.4, 9.05], [2.75, 9.2]], 0.42, 'Going to the bins'),
    turnTo(bot, 2.75, 11, 1.0),
    wait(0.6, 'Asking the house to open the garage door'),
    doorStep(doors.garage, 1, 7.0, 'The garage door opens'),
    drive(bot, [[2.75, 10.7], [2.3, 11.35], [1.6, 11.3], [1.45, 10.95]], 0.36, 'Going round to the handle', Math.PI),
    turnTo(bot, 1.45, 9, 0.8),
    roll(bot, 10.95 - 10.5, 1.8),
    column(bot, 1, 1.6),
    wait(0.8, 'Looking for the handle'),
    par(armTo(armL, () => handleKey(0.13)(), 2.0, 'joint', 'Taking the handle'), armTo(armR, () => handleKey(-0.13)(), 2.0, 'joint')),
    par(grip(gL, 0.12), grip(gR, 0.12)),
    // tip the cart back onto its wheels, arms following the handle
    {
      dur: 2.2,
      label: 'Tipping it onto its wheels',
      update: (u) => {
        trash.setTilt(0.26 * ease.inOut(u));
        trash.group.updateMatrixWorld(true);
        const a = armL.solve(handleKey(0.13)());
        const b = armR.solve(handleKey(-0.13)());
        if (a) armL.setJoints(a);
        if (b) armR.setJoints(b);
      },
    },
    call(() => {
      cartTow = true;
      towOff.copy(trash.group.position).sub(bot.pos);
      towOff.applyAxisAngle(new THREE.Vector3(0, 1, 0), -bot.heading);
    }),
    roll(bot, -(CURB_Z - 10.5), (CURB_Z - 10.5) / 0.4 + 1.5, 'Wheeling it down the driveway'),
    call(() => (cartTow = false)),
    {
      dur: 2.0,
      label: 'Setting it down at the curb',
      update: (u) => {
        trash.setTilt(0.26 * (1 - ease.inOut(u)));
        trash.group.updateMatrixWorld(true);
        const a = armL.solve(handleKey(0.13)());
        const b = armR.solve(handleKey(-0.13)());
        if (a) armL.setJoints(a);
        if (b) armR.setJoints(b);
      },
    },
    par(grip(gL, 0.7), grip(gR, 0.7)),
    par(armTo(armL, CARRY, 1.4, 'joint'), armTo(armR, CARRY, 1.4, 'joint')),
    column(bot, 0.35, 1.2),
    roll(bot, -0.3, 1.2),
    drive(bot, [[2.3, CURB_Z - 0.9], [2.4, 13.0], [2.6, 10.9], [2.75, 9.6]], 0.45, 'Going back up the driveway'),
    doorStep(doors.garage, 0, 7.0, 'The garage door closes'),
    ...fromGarage(),
    ...homeSteps(),
  ];

  const normalize = () => {
    // the morning after trash night someone brought the cart back in
    placeCart(trash, TRASH_AXLE);
    trash.setTilt(0);
    trash.setLid(0);
    placeCart(recycle, RECYCLE_AXLE);
    recycle.setTilt(0);
    recycle.setLid(0);
    // a full bag in the kitchen bin, no liner showing
    root.attach(fullBag);
    bagOn = 'bin';
    fullBag.visible = true;
    liner.visible = false;
    bot.root.attach(folded);
    folded.position.set(0.08, 0.18, -0.1);
    folded.rotation.set(0, 0, 0);
    folded.visible = true;
    setDrawer(0);
    placeBag();
  };

  const cycle = (scenario: string): Step[] => {
    return [call(normalize), ...(scenario === 'night' ? nightScenario() : bagScenario())];
  };

  const reset = () => {
    bot.place(HOME[0], HOME[1], 0);
    bot.setColumn(0);
    armL.setJoints(ARM_STOWED);
    armR.setJoints(ARM_STOWED);
    gL.set(0.5);
    gR.set(0.5);
    bot.cam.setOpen(0);
    setBay(0);
    doors.mud.set(0);
    doors.garage.set(0);
    cartTow = false;
    normalize();
    light.set(false);
    light.level = 0;
    light.update(0);
  };
  reset();

  return {
    object: root,
    light,
    cycle,
    wake: () => [...wakeSteps(), status('awake', '')],
    sleep: () => {
      // let go of anything, then take the shortest way home
      const steps: Step[] = [status('folding', 'Going home')];
      steps.push(
        call(() => {
          cartTow = false;
          trash.setTilt(0);
          if (bagOn === 'armL') {
            bagOn = 'cart';
            trash.lid.parent!.attach(fullBag);
            fullBag.position.set(0, 0.62, -0.32);
          }
          drawerU > 0 && setDrawer(0);
          liner.scale.set(1, 1, 1);
        }),
        par(grip(gL, 0.6), grip(gR, 0.6)),
        par(armTo(armL, CARRY, 1.2, 'joint'), armTo(armR, CARRY, 1.2, 'joint')),
      );
      const p = bot.pos;
      if (p.z > 10.2) {
        steps.push(drive(bot, [[2.4, 13.0], [2.6, 10.9], [2.75, 9.6]], 0.45, 'Going back inside'), doorStep(doors.garage, 0, 5.0));
      } else if (doors.garage.u > 0) {
        steps.push(doorStep(doors.garage, 0, 5.0));
      }
      if (p.x < 7.0) steps.push(...fromGarage());
      else if (p.z > 6.3) steps.push(drive(bot, KITCHEN_PATH.slice(0, -1).reverse(), 0.42, 'Going home'));
      if (doors.mud.u > 0) steps.push(doorStep(doors.mud, 0, 2.0));
      steps.push(...homeSteps());
      return steps;
    },
    reset,
    update: (dt) => {
      light.update(dt);
      if (bagOn !== 'cart') placeBag();
      if (cartTow) {
        const off = towOff.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), bot.heading);
        trash.group.position.set(bot.pos.x + off.x, 0.1 + ground(bot.pos.z + off.z), bot.pos.z + off.z);
      }
      bot.root.position.y = ground(bot.pos.z);
    },
  };
}

export const binUnit: UnitDef = {
  id: 'bin-unit',
  name: 'Bin unit',
  room: 'kitchen',
  order: 3,
  card: [
    'Sleeps in a bay beside the trash drawer, on the same base as the tidy and laundry units. When the bag is full it lifts it out, fits a new one, and takes the full bag to the bin in the garage.',
    'On trash night it wheels the bin down the driveway to the curb. The house opens the doors for it; it does not open doors itself.',
  ],
  scenarios: [
    { id: 'bag', label: 'Take the bag out' },
    { id: 'night', label: 'Trash night' },
  ],
  marker: [8.05, 1.1, 0.8],
  view: { pos: [9.6, 1.62, 3.4], look: [8.3, 0.5, 0.9] },
  schedule: [
    { at: 20.75, scenario: 'bag' },
    { at: 21.5, scenario: 'night' },
  ],
  create: makeBin,
};
