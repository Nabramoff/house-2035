// Tidy unit: lives in the side cabinet at the end of the sofa. It folds the throw over the sofa arm,
// takes the shoes to the entry and the mug to the kitchen sink, then goes home.
import * as THREE from 'three';
import { makeMaterial } from '../../world/materials';
import { MobileBase, ARM_STOWED, column, drive, roll, turnTo } from '../shared/mobile';
import { M, StatusLight, ease, rbox } from '../shared/parts';
import { H, mug } from '../shared/fixtures';
import { armTo, call, par, status, tween, wait, type Step } from '../shared/seq';
import type { Joints } from '../shared/arm';
import type { UnitDef, UnitInstance } from '../types';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const CAB = { x0: 17.0, x1: 17.55, z0: 1.17, z1: 1.67, h: 0.62 };
const HOME: [number, number] = [17.25, 1.42];
const OUT: [number, number] = [18.0, 1.42];
const READY: Joints = [0, 0.9, -1.9, -0.5, 0];

// ---- the throw: one cloth surface morphing between lying, held and draped ----------------------
const NU = 24;
const NV = 18;
function crumpled(u: number, v: number, out: THREE.Vector3) {
  const edge = Math.min(u, 1 - u, v, 1 - v) * 4;
  const bump = 0.5 + 0.5 * Math.sin(7.3 * u + 2.1 * v) * Math.cos(5.2 * v + 1.3 * u);
  return out.set(17.44 + (v - 0.5) * 0.5 + 0.03 * Math.sin(9 * u), 0.452 + 0.012 + 0.075 * bump * Math.min(1, edge), 3.6 + (u - 0.5) * 0.58 + 0.03 * Math.cos(8 * v));
}
function held(u: number, v: number, L: THREE.Vector3, R: THREE.Vector3, fwd: THREE.Vector3, out: THREE.Vector3) {
  // hanging from two corners: gathered toward the bottom, with soft vertical folds
  const g = 0.5 + (u - 0.5) * (1 - 0.3 * v);
  out.lerpVectors(L, R, g);
  out.y -= 0.07 * Math.sin(Math.PI * u) * (1 - v) + v * 0.96;
  const folds = Math.sin(u * Math.PI * 6 + 0.7) * 0.035 * (0.25 + 0.75 * v) + Math.sin(u * Math.PI * 2.3) * 0.02;
  out.addScaledVector(fwd, folds + 0.04 * Math.sin(Math.PI * v));
  if (out.y < 0.02) out.y = 0.02;
  return out;
}
function draped(u: number, v: number, out: THREE.Vector3) {
  const x = 17.36 + (u - 0.5) * 0.4 + 0.015 * Math.sin(u * 40) * 0.3;
  const s = v * 1.0;
  const r = 0.115;
  const arc = Math.PI * r;
  if (s < 0.12) return out.set(x, 0.445 + s, 2.0 + r);
  if (s < 0.12 + arc) {
    const a = (s - 0.12) / r;
    return out.set(x, 0.565 + Math.sin(a) * r, 2.0 + Math.cos(a) * r);
  }
  return out.set(x, 0.565 - (s - 0.12 - arc), 2.0 - r - 0.004);
}

function cloth() {
  const g = new THREE.PlaneGeometry(1, 1, NU, NV);
  const mat = (makeMaterial('fabric_throw', null, 'great') as THREE.MeshStandardMaterial).clone();
  mat.side = THREE.DoubleSide;
  const m = new THREE.Mesh(g, mat);
  m.castShadow = false;
  m.receiveShadow = true;
  m.frustumCulled = false;
  const pos = g.attributes.position as THREE.BufferAttribute;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  /** blend between two shapes and write the vertices */
  const write = (fa: (u: number, v: number, o: THREE.Vector3) => THREE.Vector3, fb: ((u: number, v: number, o: THREE.Vector3) => THREE.Vector3) | null, k: number) => {
    for (let j = 0; j <= NV; j++)
      for (let i = 0; i <= NU; i++) {
        const u = i / NU;
        const v = j / NV;
        fa(u, v, a);
        if (fb && k > 0) {
          fb(u, v, b);
          a.lerp(b, k);
        }
        pos.setXYZ(j * (NU + 1) + i, a.x, a.y, a.z);
      }
    pos.needsUpdate = true;
    g.computeVertexNormals();
    g.computeBoundingSphere();
  };
  return { mesh: m, write };
}

function shoe(mat: THREE.Material, sole: THREE.Material) {
  const g = new THREE.Group();
  const s = rbox(0.095, 0.025, 0.27, 0.02, sole, 3);
  s.position.y = 0.0125;
  const upper = rbox(0.088, 0.06, 0.2, 0.035, mat, 4);
  upper.position.set(0, 0.05, -0.03);
  const toe = rbox(0.085, 0.04, 0.09, 0.035, mat, 4);
  toe.position.set(0, 0.04, 0.085);
  const collar = rbox(0.07, 0.03, 0.08, 0.025, mat, 3);
  collar.position.set(0, 0.085, -0.075);
  g.add(s, upper, toe, collar);
  return g;
}

function makeTidy(): UnitInstance {
  const root = new THREE.Group();
  const light = new StatusLight();

  // ---- the cabinet: walnut side table with a drop front ----
  const walnut = H.walnut();
  const cw = CAB.x1 - CAB.x0;
  const cd = CAB.z1 - CAB.z0;
  const cx = (CAB.x0 + CAB.x1) / 2;
  const cz = (CAB.z0 + CAB.z1) / 2;
  const t = 0.02;
  const parts: [number, number, number, number, number, number][] = [
    [cw, t, cd, cx, CAB.h - t / 2, cz],
    [cw - 0.02, 0.012, cd - 0.02, cx, 0.006, cz],
    [cw, CAB.h - t, t, cx, (CAB.h - t) / 2, CAB.z0 + t / 2],
    [cw, CAB.h - t, t, cx, (CAB.h - t) / 2, CAB.z1 - t / 2],
    [t, CAB.h - t, cd, CAB.x0 + t / 2, (CAB.h - t) / 2, cz],
  ];
  for (const [w, h, d, x, y, z] of parts) {
    const b = rbox(w, h, d, 0.004, walnut, 2);
    b.position.set(x, y, z);
    root.add(b);
  }
  const top = rbox(cw + 0.02, 0.03, cd + 0.02, 0.008, walnut, 3);
  top.position.set(cx, CAB.h + 0.015, cz);
  root.add(top);
  // the light: a thin bar under the top's front edge
  const bar = light.bar(0.18, 'z', 0.0035);
  bar.position.set(CAB.x1 + 0.0105, CAB.h - 0.012, cz);
  root.add(bar);
  // drop front, hinged along the floor
  const front = new THREE.Group();
  front.position.set(CAB.x1 - 0.01, 0.0, cz);
  const fp = rbox(0.018, CAB.h - 0.034, cd - 0.006, 0.003, walnut, 2);
  fp.position.set(0, (CAB.h - 0.034) / 2 + 0.004, 0);
  const grain = rbox(0.004, 0.006, cd * 0.4, 0.002, H.brass(), 1);
  grain.position.set(0.011, CAB.h - 0.09, 0);
  front.add(fp, grain);
  root.add(front);
  let frontU = 0;
  const setFront = (u: number) => {
    frontU = u;
    front.rotation.z = -u * (Math.PI / 2) * 0.985;
  };
  // a book and a coaster on top, as any side table would have
  const book = rbox(0.17, 0.025, 0.24, 0.003, makeMaterial('books_c', null, 'great'), 1);
  book.position.set(cx - 0.05, CAB.h + 0.043, cz + 0.05);
  book.rotation.y = 0.2;
  root.add(book);

  // ---- the robot ----
  const bot = new MobileBase({ arms: 2, light, lift: 0.46, a1: 0.27, a2: 0.25, colZ: 0.06 });
  root.add(bot.root);
  const [armL, armR] = bot.arms;
  const [gL, gR] = bot.grippers;

  // ---- things to tidy ----
  const blanket = cloth();
  root.add(blanket.mesh);
  const cup = mug();
  root.add(cup);
  const leather = makeMaterial('leather', null, 'great');
  const soleM = M.rubber;
  const shoes = [shoe(leather, soleM), shoe(leather, soleM)];
  shoes.forEach((s) => root.add(s));

  const putProps = () => {
    blanket.write(crumpled, null, 0);
    root.add(cup);
    cup.position.set(18.48, 0.38, 2.5);
    cup.rotation.set(0, 0.6, 0);
    shoes.forEach((s) => root.add(s));
    shoes[0].position.set(18.5, 0, 4.18);
    shoes[0].rotation.set(0, 0.5, 0);
    shoes[1].position.set(18.72, 0, 4.32);
    shoes[1].rotation.set(0, 2.1, 0);
  };

  // ---- helpers ----
  const pose = (p: THREE.Vector3, phi: number, roll = 0) => ({ p, phi, roll });
  const fwd = () => V(Math.sin(bot.heading), 0, Math.cos(bot.heading));
  const both = (a: Step, b: Step) => par(a, b);
  const grip = (g: typeof gL, to: number, dur = 0.4): Step => {
    let from = 0.5;
    return { dur, begin: () => (from = g.openness), update: (u) => g.set(from + (to - from) * ease.inOut(u)) };
  };

  // blanket corners follow the grippers while held
  let blanketMode: 'lying' | 'held' | 'draped' = 'lying';
  let blend = 0;
  const L = new THREE.Vector3();
  const R = new THREE.Vector3();
  const heldShape = (u: number, v: number, o: THREE.Vector3) => held(u, v, L, R, fwd(), o);
  const updateBlanket = () => {
    if (blanketMode === 'lying') return;
    armL.tipWorld(L);
    armR.tipWorld(R);
    if (blanketMode === 'held') blanket.write(crumpled, heldShape, blend);
    else blanket.write(heldShape, draped, blend);
  };

  const wakeSteps = (): Step[] => [
    status('waking', 'Waking'),
    call(() => light.set(true)),
    wait(0.9),
    tween(() => frontU, setFront, 1, 1.8, ease.inOut, 'Opening the cabinet'),
    tween(() => bot.cam.open, (v) => bot.cam.setOpen(v), 1, 0.6, ease.inOut, 'Opening the camera shutter'),
    roll(bot, 0.78, 3.0, 'Rolling out'),
    column(bot, 0.35, 1.6),
    both(armTo(armL, READY, 1.6, 'joint'), armTo(armR, READY, 1.6, 'joint')),
  ];
  const sleepSteps = (): Step[] => [
    status('folding', 'Going home'),
    drive(bot, [[18.25, 2.2], [18.35, 1.55], OUT], 0.4, 'Going home', Math.PI / 2),
    turnTo(bot, OUT[0] + 1, OUT[1], 1.0),
    both(armTo(armL, ARM_STOWED, 1.6, 'joint'), armTo(armR, ARM_STOWED, 1.6, 'joint')),
    column(bot, 0, 1.6, 'Folding away'),
    roll(bot, -0.75, 3.0, 'Rolling in'),
    tween(() => bot.cam.open, (v) => bot.cam.setOpen(v), 0, 0.6, ease.inOut, 'Closing the camera shutter'),
    tween(() => frontU, setFront, 0, 1.8, ease.inOut, 'Closing the cabinet'),
    wait(0.7),
    call(() => light.set(false)),
    status('asleep', ''),
  ];

  const cycle = (): Step[] => {
    const seat = V(17.46, 0.47, 3.6);
    return [
      call(putProps),
      ...wakeSteps(),
      status('working', 'Looking'),
      turnTo(bot, 18.6, 3.2, 0.8),
      wait(1.0),
      turnTo(bot, 17.4, 3.4, 0.8),
      wait(0.8),
      // the throw
      drive(bot, [[18.2, 2.4], [18.0, 3.6]], 0.4, 'Folding the throw', -Math.PI / 2),
      column(bot, 0.2, 1.0),
      both(
        armTo(armL, () => pose(V(seat.x + 0.05, 0.62, seat.z - 0.3), -1.3), 1.8, 'joint'),
        armTo(armR, () => pose(V(seat.x + 0.05, 0.62, seat.z + 0.3), -1.3), 1.8, 'joint'),
      ),
      both(
        armTo(armL, () => pose(V(seat.x + 0.02, 0.5, seat.z - 0.29), -1.3), 0.8, 'line'),
        armTo(armR, () => pose(V(seat.x + 0.02, 0.5, seat.z + 0.29), -1.3), 0.8, 'line'),
      ),
      both(grip(gL, 0.1), grip(gR, 0.1)),
      call(() => {
        blanketMode = 'held';
        blend = 0;
      }),
      par(
        // the column lags the hands, so the arms never stretch past their reach while lifting
        column(bot, 1, 2.6, undefined, (u) => u * u * u),
        armTo(armL, () => pose(V(seat.x + 0.22, 1.2, seat.z - 0.33), -0.3), 2.6, 'line'),
        armTo(armR, () => pose(V(seat.x + 0.22, 1.2, seat.z + 0.33), -0.3), 2.6, 'line'),
        { dur: 2.6, update: (u) => (blend = ease.inOut(u)) },
      ),
      { dur: 1.2, label: 'Folding the throw', update: () => updateBlanket() },
      // carry it to the sofa arm
      drive(bot, [[18.02, 2.7], [18.0, 2.0]], 0.3, 'Folding the throw', -Math.PI / 2),
      call(() => {
        blanketMode = 'draped';
        blend = 0;
      }),
      par(
        armTo(armL, () => pose(V(17.6, 0.92, 1.84), -0.9), 2.4, 'line'),
        armTo(armR, () => pose(V(17.5, 0.92, 2.16), -0.9), 2.4, 'line'),
        column(bot, 0.55, 2.4),
        { dur: 2.4, update: (u) => (blend = ease.inOut(u) * 0.85) },
      ),
      par(
        armTo(armL, () => pose(V(17.6, 0.72, 1.87), -1.1), 1.2, 'line'),
        armTo(armR, () => pose(V(17.5, 0.72, 2.14), -1.1), 1.2, 'line'),
        { dur: 1.2, update: (u) => (blend = 0.85 + 0.15 * ease.inOut(u)) },
      ),
      both(grip(gL, 0.8), grip(gR, 0.8)),
      call(() => {
        blanketMode = 'lying';
        blanket.write(draped, null, 0);
      }),
      both(armTo(armL, READY, 1.4, 'joint'), armTo(armR, READY, 1.4, 'joint')),
      // the mug
      drive(bot, [[18.13, 2.24]], 0.3, 'Picking up a mug'),
      turnTo(bot, 18.4, 2.62, 0.9, 'Picking up a mug'),
      column(bot, 0.12, 1.0),
      armTo(armR, () => pose(cup.position.clone().add(V(0, 0.2, 0)), -Math.PI / 2), 1.6, 'joint', 'Picking up a mug'),
      armTo(armR, () => pose(cup.position.clone().add(V(0, 0.06, 0)), -Math.PI / 2), 0.8, 'line'),
      grip(gR, 0.55),
      call(() => armR.grab(cup)),
      armTo(armR, () => pose(cup.getWorldPosition(V(0, 0, 0)).add(V(0, 0.25, 0)), -Math.PI / 2), 0.9, 'line'),
      armTo(armR, () => pose(bot.head.localToWorld(V(0.2, 0.1, 0.25)), -Math.PI / 2), 1.4, 'joint'),
      // the shoes
      drive(bot, [[18.1, 3.4], [18.25, 3.92]], 0.35, 'Picking up shoes', Math.PI * 0.55),
      column(bot, 0, 1.2),
      armTo(armL, () => pose(shoes[0].localToWorld(V(0, 0.1, -0.08)), -Math.PI / 2), 1.6, 'joint', 'Picking up shoes'),
      armTo(armL, () => pose(shoes[0].localToWorld(V(0, 0.07, -0.08)), -Math.PI / 2), 0.7, 'line'),
      grip(gL, 0.25),
      call(() => armL.grab(shoes[0])),
      armTo(armL, () => pose(shoes[1].localToWorld(V(0, 0.2, -0.08)), -Math.PI / 2), 1.4, 'line'),
      armTo(armL, () => pose(shoes[1].localToWorld(V(0, 0.09, -0.08)), -Math.PI / 2), 0.6, 'line'),
      call(() => armL.grab(shoes[1])),
      armTo(armL, () => pose(bot.head.localToWorld(V(-0.22, -0.05, 0.25)), -Math.PI / 2), 1.6, 'joint'),
      column(bot, 0.3, 1.0),
      // to the entry
      drive(bot, [[18.1, 4.55], [17.0, 4.95], [15.6, 5.6], [14.1, 7.0], [13.05, 9.02]], 0.5, 'Taking the shoes to the entry', 0),
      column(bot, 0, 1.0),
      armTo(armL, () => pose(V(12.92, 0.12, 9.42), -Math.PI / 2), 1.8, 'joint', 'Leaving the shoes by the bench'),
      armTo(armL, () => pose(V(12.92, 0.085, 9.42), -Math.PI / 2), 0.6, 'line'),
      {
        dur: 0.6,
        begin: () => {
          for (const s of shoes) root.attach(s);
        },
        update: (u) => {
          const k = ease.inOut(u);
          shoes[0].position.lerp(V(12.84, 0, 9.42), k);
          shoes[1].position.lerp(V(13.0, 0, 9.42), k);
          shoes[0].quaternion.slerp(new THREE.Quaternion(), k);
          shoes[1].quaternion.slerp(new THREE.Quaternion(), k);
        },
      },
      grip(gL, 0.8),
      armTo(armL, READY, 1.4, 'joint'),
      // to the kitchen sink
      drive(bot, [[13.1, 7.2], [12.7, 5.1], [11.85, 4.2], [11.75, 1.4], [9.6, 1.2], [9.13, 0.99]], 0.5, 'Taking the mug to the sink', Math.PI),
      column(bot, 1, 2.2),
      armTo(armR, () => pose(V(8.99, 1.06, 0.5), -Math.PI / 2), 2.0, 'joint', 'Putting the mug in the sink'),
      armTo(armR, () => pose(V(8.99, 0.8, 0.48), -Math.PI / 2), 1.2, 'line'),
      call(() => root.attach(cup)),
      tween(() => 0, (v) => {
        cup.position.y = Math.max(0.694, cup.position.y - v * 0.02);
      }, 1, 0.4),
      call(() => {
        cup.position.set(8.99, 0.694, 0.47);
        cup.rotation.set(0, 1.2, 0);
      }),
      grip(gR, 0.8),
      armTo(armR, () => pose(V(9.1, 1.12, 0.62), -1.2), 1.0, 'line'),
      armTo(armR, READY, 1.4, 'joint'),
      column(bot, 0.35, 1.6),
      // home, the long way around the dining table
      drive(bot, [[9.6, 1.25], [11.7, 1.25], [12.6, 0.78], [15.2, 0.78], [16.3, 0.95], [17.4, 0.78], [18.3, 0.95], [18.25, 1.42]], 0.5, 'Going home', Math.PI / 2),
      ...sleepSteps().slice(2),
    ];
  };

  const reset = () => {
    bot.place(HOME[0], HOME[1], Math.PI / 2);
    bot.setColumn(0);
    armL.setJoints(ARM_STOWED);
    armR.setJoints(ARM_STOWED);
    bot.cam.setOpen(0);
    gL.set(0.5);
    gR.set(0.5);
    setFront(0);
    blanketMode = 'lying';
    putProps();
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
      for (const s of shoes) root.attach(s);
      root.attach(cup);
      return sleepSteps();
    },
    reset,
    update: (dt) => {
      light.update(dt);
      if (blanketMode !== 'lying') updateBlanket();
    },
  };
}

export const tidyUnit: UnitDef = {
  id: 'tidy-unit',
  name: 'Tidy unit',
  room: 'living',
  card: [
    'Lives in the side table at the end of the sofa and comes out when the room is empty. It folds throws, picks up shoes, cups and toys, and puts them where they usually go.',
    'It knows a few dozen places, not every drawer. Anything it does not recognize stays where it is and shows up on the house panel.',
  ],
  marker: [17.28, 0.95, 1.42],
  view: { pos: [19.9, 1.6, 3.4], look: [17.6, 0.45, 2.4] },
  schedule: [{ at: 13.5 }],
  create: makeTidy,
};
