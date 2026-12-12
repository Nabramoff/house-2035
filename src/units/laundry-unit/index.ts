// Laundry unit. It sleeps in the hamper cabinet beside the washer, empties the dryer into the tray on
// its back, folds on the counter with a gripper on one arm and a flat paddle on the other, and keeps one
// stack per person. Later it carries the stacks to the bed. It does not open dresser drawers.
import * as THREE from 'three';
import { makeMaterial } from '../../world/materials';
import { ARM_STOWED, MobileBase, column, drive, roll, turnTo } from '../shared/mobile';
import { M, StatusLight, cyl, ease, paddles, rbox } from '../shared/parts';
import { F, H, shakerFrame } from '../shared/fixtures';
import { Garment } from '../shared/cloth';
import { armTo, call, par, status, tween, wait, type Step } from '../shared/seq';
import type { Arm, CartKey, Joints } from '../shared/arm';
import type { UnitDef, UnitInstance } from '../types';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const UP = new THREE.Vector3(0, 1, 0);
const TOP = 0.914;
const CAB = { x0: 9.69, x1: 10.34, z0: 6.12, z1: 6.8 };
const HOME: [number, number] = [9.99, 6.46];
const OUT: [number, number] = [9.24, 6.46];
const FRONT = 9.7; // machine fronts
const DOOR_Y = 0.39;
const WASHER_Z = 7.19;
const DRYER_Z = 7.89;
const DRY_AT: [number, number] = [8.95, 7.75];
const FOLD_AT: [number, number] = [9.49, 8.72];
const SURF = 0.915; // counter surface
const SPREAD = V(9.93, SURF, 8.72);
const GW = 0.44;
const GD = 0.4;
/** folded garments: centers of the folded quarter, one stack per person */
const STACK = [V(9.82, SURF, 8.36), V(9.82, SURF, 8.1)];
const LAYER = 0.034;
const BED_AT: [number, number] = [24.37, 4.72];
const BED_Y = 0.64;
const BED_SPOT = [V(24.62, BED_Y, 4.2), V(24.16, BED_Y, 4.18)];
/** arms folded up beside the head while driving */
const CARRY: Joints = [0, 1.57, -2.84, 2.84, 0];
/** the way through the house to the primary bedroom, from just outside the cabinet */
const ROUTE: [number, number][] = [
  OUT, [8.55, 6.62], [8.4, 5.5], [9.6, 4.75], [12.4, 4.75], [15.2, 4.9], [16.45, 6.1], [17.3, 6.6], [21.3, 6.6],
  [22.0, 6.0], [22.0, 5.4], [23.0, 4.85], BED_AT,
];

interface Machine {
  group: THREE.Group;
  u: number;
  set(u: number): void;
  /** world position of the door handle when the door is open by u */
  handle(u: number): THREE.Vector3;
}

/** A front-loading machine, drawn here so the drum can be seen through the door. Faces -x. */
function frontLoader(cz: number, hingePlusZ: boolean, washer: boolean): Machine {
  const g = new THREE.Group();
  const white = makeMaterial('appliance_white', null, 'service');
  const W = 0.66;
  const HH = 0.85;
  const D = 0.63;
  const x0 = FRONT;
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material = white, r = 0.01) => {
    const b = rbox(w, h, d, r, mat, 2);
    b.position.set(x, y, z);
    g.add(b);
    return b;
  };
  box(D, 0.03, W, x0 + D / 2, HH - 0.015, cz);
  box(D, HH - 0.03, 0.025, x0 + D / 2, (HH - 0.03) / 2, cz - W / 2 + 0.0125);
  box(D, HH - 0.03, 0.025, x0 + D / 2, (HH - 0.03) / 2, cz + W / 2 - 0.0125);
  box(0.02, HH - 0.03, W - 0.05, x0 + D - 0.01, (HH - 0.03) / 2, cz);
  // front panel with the round opening
  const shape = new THREE.Shape();
  shape.moveTo(-W / 2 + 0.008, 0.012);
  shape.lineTo(W / 2 - 0.008, 0.012);
  shape.lineTo(W / 2 - 0.008, HH - 0.02);
  shape.lineTo(-W / 2 + 0.008, HH - 0.02);
  shape.closePath();
  const hole = new THREE.Path();
  hole.absarc(0, DOOR_Y, 0.215, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const plate = new THREE.Mesh(new THREE.ShapeGeometry(shape, 48), white);
  plate.rotation.y = -Math.PI / 2;
  plate.position.set(x0 - 0.0005, 0, cz);
  plate.receiveShadow = true;
  g.add(plate);
  // controls along the top
  box(0.012, 0.09, W - 0.04, x0 - 0.006, HH - 0.07, cz, white, 0.004);
  box(0.004, 0.03, 0.1, x0 - 0.0125, HH - 0.07, cz + 0.04, F.darkPlastic, 0.002);
  const dial = cyl(0.03, 0.02, M.steel, 'x', 32);
  dial.position.set(x0 - 0.022, HH - 0.07, cz + W / 2 - 0.1);
  g.add(dial);
  if (washer) box(0.016, 0.075, 0.18, x0 - 0.008, HH - 0.07, cz - W / 2 + 0.12, white, 0.004);
  // drum, its lifters and the gasket
  const tub = F.tub.clone();
  tub.side = THREE.BackSide;
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.212, 0.212, 0.5, 40, 1, true), tub);
  drum.rotation.z = Math.PI / 2;
  drum.position.set(x0 + 0.26, DOOR_Y, cz);
  g.add(drum);
  const back = cyl(0.212, 0.01, F.tub, 'x', 40);
  back.position.set(x0 + 0.51, DOOR_Y, cz);
  g.add(back);
  for (let k = 0; k < 3; k++) {
    const a = k * ((Math.PI * 2) / 3) + 0.4;
    const rib = rbox(0.44, 0.035, 0.05, 0.012, F.tub, 2);
    rib.position.set(x0 + 0.27, DOOR_Y + Math.cos(a) * 0.19, cz + Math.sin(a) * 0.19);
    rib.rotation.x = a;
    g.add(rib);
  }
  const gasket = new THREE.Mesh(new THREE.TorusGeometry(0.214, 0.018, 10, 48), F.gasket);
  gasket.rotation.y = Math.PI / 2;
  gasket.position.set(x0 + 0.006, DOOR_Y, cz);
  g.add(gasket);
  // the door: ring, glass bowl, handle; hinged on one side
  const s = hingePlusZ ? -1 : 1; // direction from the hinge to the door center, along z
  const pivot = new THREE.Group();
  pivot.position.set(x0 - 0.035, DOOR_Y, cz - s * 0.262);
  const door = new THREE.Group();
  door.position.z = s * 0.262;
  pivot.add(door);
  g.add(pivot);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.232, 0.03, 16, 64), white);
  ring.rotation.y = Math.PI / 2;
  ring.castShadow = true;
  const inner = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.008, 10, 64), M.steel);
  inner.rotation.y = Math.PI / 2;
  inner.position.x = -0.026;
  const glassMat = F.glass.clone();
  glassMat.side = THREE.DoubleSide;
  const R = 0.385;
  const bowl = new THREE.Mesh(new THREE.SphereGeometry(R, 40, 8, 0, Math.PI * 2, 0, 0.55), glassMat);
  bowl.rotation.z = -Math.PI / 2;
  bowl.position.x = -R * Math.cos(0.55);
  const handle = rbox(0.028, 0.13, 0.03, 0.01, white, 2);
  handle.position.set(-0.03, 0, s * 0.228);
  const hinge = rbox(0.03, 0.12, 0.04, 0.008, M.steel, 2);
  hinge.position.set(0.01, 0, -s * 0.25);
  door.add(ring, inner, bowl, handle, hinge);
  const px = pivot.position.x;
  const pz = pivot.position.z;
  const m: Machine = {
    group: g,
    u: 0,
    set(u) {
      m.u = u;
      pivot.rotation.y = -s * 1.75 * u;
    },
    handle(u) {
      const th = -s * 1.75 * u;
      const hx = -0.03;
      const hz = s * 0.49;
      return V(px + hx * Math.cos(th) + hz * Math.sin(th), DOOR_Y, pz - hx * Math.sin(th) + hz * Math.cos(th));
    },
  };
  return m;
}

function makeLaundry(): UnitInstance {
  const root = new THREE.Group();
  const light = new StatusLight();
  const cab = H.cab();

  // ---- hamper cabinet: the unit's enclosure ---------------------------------------------------------
  const cw = CAB.x1 - CAB.x0;
  const cd = CAB.z1 - CAB.z0;
  const cx = (CAB.x0 + CAB.x1) / 2;
  const cz = (CAB.z0 + CAB.z1) / 2;
  const t = 0.018;
  const shell: [number, number, number, number, number, number][] = [
    [cw, TOP - 0.03, t, cx, (TOP - 0.03) / 2, CAB.z0 + t / 2],
    [cw, TOP - 0.03, t, cx, (TOP - 0.03) / 2, CAB.z1 - t / 2],
    [t, TOP - 0.03, cd, CAB.x1 - t / 2, (TOP - 0.03) / 2, cz],
  ];
  for (const [w, h, d, x, y, z] of shell) {
    const b = rbox(w, h, d, 0.003, cab, 1);
    b.position.set(x, y, z);
    root.add(b);
  }
  const top = rbox(cw + 0.012, 0.03, cd, 0.003, makeMaterial('quartz', null, 'service'), 2);
  top.position.set(cx - 0.006, TOP - 0.015, cz);
  root.add(top);
  const rail = rbox(0.019, 0.05, cd - 0.004, 0.003, cab, 1);
  rail.position.set(CAB.x0 + 0.0095, TOP - 0.055, cz);
  root.add(rail);
  const bar = light.bar(0.2, 'z', 0.0035);
  bar.position.set(CAB.x0 - 0.0005, TOP - 0.055, cz);
  root.add(bar);
  const door = new THREE.Group();
  door.position.set(CAB.x0 + 0.01, 0, CAB.z0 + 0.004);
  const dp = rbox(0.019, TOP - 0.115, cd - 0.01, 0.003, cab, 2);
  dp.position.set(0, (TOP - 0.115) / 2 + 0.03, (cd - 0.01) / 2);
  const dpFrame = shakerFrame(cd - 0.01, TOP - 0.115, cab);
  dpFrame.rotation.y = -Math.PI / 2;
  dpFrame.position.set(-0.0095, (TOP - 0.115) / 2 + 0.03, (cd - 0.01) / 2);
  door.add(dpFrame);
  const pull = rbox(0.022, 0.16, 0.012, 0.004, H.brass(), 2);
  pull.position.set(-0.02, 0.62, cd - 0.06);
  door.add(dp, pull);
  root.add(door);
  let doorU = 0;
  const setDoor = (u: number) => {
    doorU = u;
    door.rotation.y = -u * Math.PI * 0.49;
  };

  // ---- washer and dryer, hinged away from each other -------------------------------------------------
  const washer = frontLoader(WASHER_Z, false, true);
  const dryer = frontLoader(DRYER_Z, true, false);
  root.add(washer.group, dryer.group);

  // ---- the robot: gripper on the left arm, folding paddle on the right -------------------------------
  const bot = new MobileBase({
    arms: 2,
    light,
    lift: 0.46,
    a1: 0.34,
    a2: 0.32,
    colZ: 0.09,
    tools: [undefined, paddles(0.85)],
    toolLens: [0.085, 0.11],
  });
  root.add(bot.root);
  const [armL, armR] = bot.arms;
  const gr = bot.grippers[0];
  const tray = new THREE.Group();
  tray.add(rbox(0.46, 0.012, 0.23, 0.006, M.shellGraphite, 2));
  for (const [w, d, x, z] of [
    [0.46, 0.01, 0, -0.11],
    [0.46, 0.01, 0, 0.11],
    [0.01, 0.23, -0.225, 0],
    [0.01, 0.23, 0.225, 0],
  ]) {
    const l = rbox(w, 0.035, d, 0.004, M.shellGraphite, 1);
    l.position.set(x, 0.0175, z);
    tray.add(l);
  }
  tray.position.set(0, 0.172, -0.085);
  bot.chassis.add(tray);
  const trayPt = (lx: number, dy: number) => bot.chassis.localToWorld(V(lx, 0.178 + dy, -0.085));

  // ---- clothes: the last load already folded on the counter, this load in the dryer -------------------
  const mk = (mat: string, seed: number) => {
    const g = new Garment(makeMaterial(mat, null, 'service'), GW, GD, seed);
    root.add(g.mesh);
    return g;
  };
  const setA = [mk('clothes_e', 1.3), mk('clothes_b', 2.1), mk('clothes_a', 3.7)];
  const setB = [mk('clothes_c', 4.4), mk('clothes_f', 5.2), mk('clothes_d', 6.9)];
  const all = [...setA, ...setB];
  const owner = new Map<Garment, number>();
  [0, 1, 0].forEach((k, i) => owner.set(setA[i], k));
  [1, 0, 1].forEach((k, i) => owner.set(setB[i], k));
  const ownerOf = (g: Garment) => owner.get(g) ?? 0;
  const counter: Garment[][] = [[], []];
  const bed: Garment[][] = [[], []];
  const inTray = new Map<Garment, { c: THREE.Vector3; yaw: number }>();

  const qOff = (yaw: number) => V(-GW / 4, 0, -GD / 4).applyAxisAngle(UP, yaw);
  const quarter = (g: Garment) => g.s.center.clone().add(qOff(g.s.yaw));
  const stackAt = (where: 'counter' | 'bed', k: number, n: number) =>
    (where === 'counter' ? STACK : BED_SPOT)[k].clone().add(V(0, n * LAYER, 0));
  const setFolded = (g: Garment, q: THREE.Vector3, yaw: number) => {
    Object.assign(g.s, { crumple: 0, fold1: 1, fold2: 1, hang: 0, lift: 0, yaw });
    g.s.center.copy(q).sub(qOff(yaw));
    g.mesh.visible = true;
    g.write();
  };
  const drumHeap = (i: number) => V(9.84 + 0.05 * i, 0.185 + 0.012 * i, DRYER_Z + (i - 1) * 0.05);
  const unlist = (g: Garment) => {
    for (const l of [...counter, ...bed]) {
      const i = l.indexOf(g);
      if (i >= 0) l.splice(i, 1);
    }
    inTray.delete(g);
  };
  const toDryer = (g: Garment) => {
    unlist(g);
    const i = setB.indexOf(g);
    Object.assign(g.s, { crumple: 1, fold1: 0, fold2: 0, hang: 0, lift: 0, yaw: i * 1.4 + 0.3 });
    g.s.center.copy(drumHeap(i));
    g.mesh.visible = true;
    g.write();
  };
  const restack = () => {
    counter.forEach((l, k) => l.forEach((g, n) => setFolded(g, stackAt('counter', k, n), g.s.yaw)));
    bed.forEach((l, k) => l.forEach((g, n) => setFolded(g, stackAt('bed', k, n), g.s.yaw)));
  };
  /** let the stacks settle onto their exact places, instead of snapping */
  const settleStacks = (dur = 0.45): Step => {
    const from = new Map<Garment, THREE.Vector3>();
    return {
      dur,
      begin: () => {
        from.clear();
        for (const l of [...counter, ...bed]) for (const g of l) from.set(g, g.s.center.clone());
      },
      update: (u) => {
        const e = ease.inOut(u);
        const go = (where: 'counter' | 'bed', l: Garment[], k: number) =>
          l.forEach((g, n) => {
            const c0 = from.get(g);
            if (!c0) return;
            g.s.center.lerpVectors(c0, stackAt(where, k, n).sub(qOff(g.s.yaw)), e);
            g.write();
          });
        counter.forEach((l, k) => go('counter', l, k));
        bed.forEach((l, k) => go('bed', l, k));
      },
    };
  };

  // ---- carrying: a held cloth point, a slide or rigid carry on the paddle, or riding in the tray -------
  interface Hold {
    g: Garment;
    arm: Arm;
    mode: 'point' | 'rigid' | 'slide';
    rel: THREE.Vector3;
    yaw0: number;
    ay0: number;
  }
  let holds: Hold[] = [];
  const armYaw = (a: Arm) => bot.heading + a.q[0];
  const follow = () => {
    for (const h of holds) {
      const tip = h.arm.tipWorld();
      if (h.mode === 'point') {
        h.g.s.center.add(tip.sub(h.g.point(h.g.s.hu, h.g.s.hv)));
      } else if (h.mode === 'slide') {
        h.g.s.center.copy(tip).add(h.rel);
      } else {
        const d = armYaw(h.arm) - h.ay0;
        h.g.s.center.copy(tip).add(h.rel.clone().applyAxisAngle(UP, d));
        h.g.s.yaw = h.yaw0 + d;
      }
      h.g.write();
    }
    for (const [g, r] of inTray) {
      g.s.center.copy(bot.chassis.localToWorld(r.c.clone()));
      g.s.yaw = bot.heading + r.yaw;
      g.write();
    }
  };
  const take = (gs: Garment[] | (() => Garment[]), arm: Arm, mode: Hold['mode'], u = 0.5, v = 0.5): Step =>
    call(() => {
      const tip = arm.tipWorld();
      for (const g of typeof gs === 'function' ? gs() : gs) {
        inTray.delete(g);
        g.s.hu = u;
        g.s.hv = v;
        holds.push({ g, arm, mode, rel: g.s.center.clone().sub(tip), yaw0: g.s.yaw, ay0: armYaw(arm) });
      }
    });
  const letGo = (gs?: Garment[]) =>
    call(() => {
      holds = gs ? holds.filter((h) => !gs.includes(h.g)) : [];
    });
  const toTray = (g: Garment) => inTray.set(g, { c: bot.chassis.worldToLocal(g.s.center.clone()), yaw: g.s.yaw - bot.heading });

  // ---- step helpers --------------------------------------------------------------------------------
  const pose = (p: THREE.Vector3, phi: number, roll = 0): CartKey => ({ p, phi, roll });
  const up = (p: THREE.Vector3, dy: number) => p.clone().add(V(0, dy, 0));
  /** a point pulled back from the tool tip toward the arm's base, as when drawing a paddle out */
  const back = (arm: Arm, dist: number, dy: number) => {
    const tip = arm.tipWorld();
    const r = arm.root.getWorldPosition(new THREE.Vector3());
    return tip.clone().add(r.sub(tip).setY(0).normalize().multiplyScalar(dist)).add(V(0, dy, 0));
  };
  const grip = (to: number, dur = 0.45): Step => {
    let from = 0.5;
    return { dur, begin: () => (from = gr.openness), update: (u) => gr.set(from + (to - from) * ease.inOut(u)) };
  };
  const st = (g: Garment, key: 'hang' | 'crumple' | 'fold1' | 'fold2', to: number, dur: number): Step =>
    tween(() => g.s[key], (v) => (g.s[key] = v), to, dur);
  const settle = (g: Garment, target: () => THREE.Vector3, dur = 0.5, yaw?: number): Step => {
    const c0 = new THREE.Vector3();
    let y0 = 0;
    return {
      dur,
      begin: () => {
        c0.copy(g.s.center);
        y0 = g.s.yaw;
      },
      update: (u) => {
        const e = ease.inOut(u);
        g.s.center.lerpVectors(c0, target(), e);
        if (yaw !== undefined) g.s.yaw = y0 + (yaw - y0) * e;
        g.write();
      },
    };
  };
  /** IK every frame toward a moving target */
  const track = (arm: Arm, dur: number, target: (u: number) => CartKey, extra?: (u: number) => void, begin?: () => void, label?: string): Step => ({
    dur,
    label,
    begin,
    update: (u) => {
      extra?.(u);
      const q = arm.solve(target(u));
      if (q) arm.setJoints(q);
    },
  });
  const doorSwing = (m: Machine, to: number, dur: number, label?: string): Step => {
    let from = 0;
    return {
      dur,
      label,
      begin: () => (from = m.u),
      update: (k) => {
        const u = from + (to - from) * ease.inOut(k);
        m.set(u);
        const q = armL.solve(pose(m.handle(u).add(V(-0.012, 0, 0)), -0.15));
        if (q) armL.setJoints(q);
      },
    };
  };
  /** drive along a path worked out when the step starts */
  const driveRoute = (pts: () => [number, number][], speed: number, label?: string, face?: number): Step => {
    let inner: Step | null = null;
    const s: Step = {
      dur: 1,
      label,
      begin: () => {
        inner = drive(bot, pts(), speed, label, face);
        inner.begin?.();
        s.dur = inner.dur;
      },
      update: (u) => inner?.update?.(u),
    };
    return s;
  };
  const routeHome = (): [number, number][] => {
    const p = bot.pos;
    if (p.x < 10.4 && p.z > 6.05) return Math.hypot(p.x - OUT[0], p.z - OUT[1]) < 0.3 ? [OUT] : [[8.8, 7.5], OUT];
    let best = 0;
    let bd = Infinity;
    ROUTE.forEach(([x, z], i) => {
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    return ROUTE.slice(0, best + 1).reverse();
  };

  // ---- phases --------------------------------------------------------------------------------------
  const wakeSteps = (): Step[] => [
    status('waking', 'Waking'),
    call(() => light.set(true)),
    wait(0.9),
    tween(() => doorU, setDoor, 1, 2.0, ease.inOut, 'Opening the cabinet'),
    tween(() => bot.cam.open, (v) => bot.cam.setOpen(v), 1, 0.6, ease.inOut, 'Opening the camera shutter'),
    roll(bot, 0.75, 3.2, 'Rolling out'),
    column(bot, 0.3, 1.4),
    par(armTo(armL, CARRY, 1.6, 'joint'), armTo(armR, CARRY, 1.6, 'joint')),
  ];
  const homeSteps = (): Step[] => [
    turnTo(bot, OUT[0] - 1, OUT[1], 0.9),
    par(armTo(armL, ARM_STOWED, 1.6, 'joint'), armTo(armR, ARM_STOWED, 1.6, 'joint')),
    column(bot, 0, 1.4, 'Folding away'),
    roll(bot, -0.75, 3.2, 'Rolling in'),
    tween(() => bot.cam.open, (v) => bot.cam.setOpen(v), 0, 0.6, ease.inOut, 'Closing the camera shutter'),
    tween(() => doorU, setDoor, 0, 2.0, ease.inOut, 'Closing the cabinet'),
    wait(0.7),
    call(() => light.set(false)),
    status('asleep', ''),
  ];

  const unloadOne = (g: Garment, i: number): Step[] => {
    const lx = [-0.14, 0, 0.14][i];
    return [
      armTo(armL, () => pose(V(9.6, 0.44, DRYER_Z), -0.2), 1.5, 'joint', 'Emptying the dryer'),
      armTo(armL, () => pose(up(g.point(0.5, 0.5), 0.012), -0.35), 1.0, 'line'),
      grip(0.12),
      take([g], armL, 'point', 0.5, 0.5),
      par(armTo(armL, () => pose(V(9.56, 0.5, DRYER_Z + 0.02), -0.15), 1.7, 'line'), st(g, 'hang', 0.8, 1.7), st(g, 'crumple', 0.45, 1.7)),
      armTo(armL, () => pose(trayPt(lx, 0.36), -Math.PI / 2), 1.9, 'joint'),
      par(armTo(armL, () => pose(trayPt(lx, 0.1), -Math.PI / 2), 1.1, 'line'), st(g, 'hang', 0, 1.1), st(g, 'crumple', 1, 1.1)),
      grip(0.85),
      letGo([g]),
      settle(g, () => trayPt(lx, 0), 0.5),
      call(() => toTray(g)),
    ];
  };

  const foldOne = (g: Garment): Step[] => {
    const k = ownerOf(g);
    const relQ = new THREE.Vector3();
    let n = 0;
    let press = new THREE.Vector3();
    let start = new THREE.Vector3();
    const withdraw = (u: number, dx: number, dy: number) => {
      const e = ease.inOut(Math.max(0, (u - 0.55) / 0.45));
      return press.clone().add(V(dx * e, dy * e, 0));
    };
    return [
      // take the bundle from the tray and drop it on the counter
      column(bot, 0.3, 1.2),
      armTo(armL, () => pose(up(g.point(0.5, 0.5), 0.14), -Math.PI / 2), 1.5, 'joint', 'Folding'),
      armTo(armL, () => pose(up(g.point(0.5, 0.5), 0.012), -Math.PI / 2), 0.7, 'line'),
      grip(0.12),
      take([g], armL, 'point', 0.5, 0.5),
      par(armTo(armL, () => pose(up(armL.tipWorld(), 0.2), -Math.PI / 2), 1.0, 'line'), st(g, 'hang', 0.35, 1.0)),
      column(bot, 1, 1.6),
      armTo(armL, () => pose(up(SPREAD, 0.2), -Math.PI / 2), 1.6, 'joint'),
      par(armTo(armL, () => pose(up(SPREAD, 0.08), -Math.PI / 2), 0.9, 'line'), st(g, 'hang', 0, 0.9), st(g, 'crumple', 1, 0.9)),
      grip(0.85),
      letGo([g]),
      settle(g, () => SPREAD, 0.45, 0),
      // spread it: draw the near edge toward the front of the counter and the cloth opens out behind it
      armTo(armL, () => pose(up(g.point(0, 0.5), 0.05), -1.25), 1.1, 'joint', 'Spreading it flat'),
      armTo(armL, () => pose(up(g.point(0, 0.5), 0.006), -1.25), 0.6, 'line'),
      grip(0.12),
      take([g], armL, 'point', 0, 0.5),
      track(
        armL,
        2.6,
        (u) => pose(start.clone().lerp(V(SPREAD.x - GW / 2, SURF + 0.006, SPREAD.z), ease.inOut(u)), -1.25),
        (u) => (g.s.crumple = 1 - 0.92 * ease.inOut(u)),
        () => (start = armL.tipWorld()),
      ),
      grip(0.85),
      letGo([g]),
      settle(g, () => SPREAD, 0.3),
      armTo(armL, () => pose(up(armL.tipWorld(), 0.12), -1.1), 0.7, 'line'),
      // smooth it with the paddle, far edge to near
      armTo(armR, () => pose(V(10.1, SURF + 0.04, 8.7), 0), 1.4, 'joint', 'Smoothing it'),
      armTo(armR, () => pose(V(10.1, SURF + 0.007, 8.7), 0), 0.5, 'line'),
      track(armR, 1.6, (u) => pose(V(10.1 - 0.28 * ease.inOut(u), SURF + 0.007, 8.7), 0), (u) => {
        g.s.crumple = 0.08 * (1 - u);
        g.write();
      }),
      armTo(armR, () => pose(up(armR.tipWorld(), 0.07), 0), 0.5, 'line'),
      // first fold: the paddle holds the near half, the gripper turns the far half over
      armTo(armL, () => pose(up(g.point(1, 0.6), 0.04), -1.0), 1.1, 'joint', 'Folding in half'),
      armTo(armL, () => pose(up(g.point(1, 0.6), 0.004), -1.0), 0.5, 'line'),
      grip(0.12),
      armTo(armR, () => pose(up(g.point(0.3, 0.45), 0.007), 0), 0.9, 'line'),
      track(
        armL,
        2.8,
        (u) => pose(up(g.point(1, 0.6), 0.006), -1.0 + 0.45 * Math.sin(Math.PI * u)),
        (u) => {
          g.s.fold1 = ease.inOut(u);
          g.write();
          const q = armR.solve(pose(withdraw(u, -0.16, 0.06), 0));
          if (q) armR.setJoints(q);
        },
        () => (press = armR.tipWorld()),
      ),
      grip(0.85),
      armTo(armL, () => pose(up(armL.tipWorld(), 0.08), -1.0), 0.6, 'line'),
      // second fold, across
      armTo(armL, () => pose(up(g.point(0.25, 0.97), 0.04), -1.1), 1.0, 'joint', 'Folding again'),
      armTo(armL, () => pose(up(g.point(0.25, 0.97), 0.006), -1.1), 0.5, 'line'),
      grip(0.12),
      armTo(armR, () => pose(up(g.point(0.25, 0.3), 0.02), 0), 0.9, 'line'),
      track(
        armL,
        2.6,
        (u) => pose(up(g.point(0.25, 0.97), 0.008), -1.1 + 0.4 * Math.sin(Math.PI * u)),
        (u) => {
          g.s.fold2 = ease.inOut(u);
          g.write();
          const q = armR.solve(pose(withdraw(u, -0.12, 0.07), 0));
          if (q) armR.setJoints(q);
        },
        () => (press = armR.tipWorld()),
      ),
      grip(0.85),
      par(armTo(armL, CARRY, 1.4, 'joint'), armTo(armR, () => pose(up(quarter(g), 0.06), 0), 1.0, 'line')),
      // press it flat, then slide the paddle under it and move it onto this person's stack
      armTo(armR, () => pose(up(quarter(g), 0.04), 0), 0.5, 'line', 'Stacking'),
      armTo(armR, () => pose(up(quarter(g), 0.07), 0), 0.4, 'line'),
      armTo(armR, () => pose(V(9.68, SURF + 0.006, quarter(g).z), 0), 1.2, 'joint'),
      armTo(armR, () => pose(V(9.86, SURF + 0.004, quarter(g).z), 0), 1.3, 'line'),
      call(() => {
        n = counter[k].length;
        relQ.copy(quarter(g)).sub(armR.tipWorld());
      }),
      take([g], armR, 'slide'),
      armTo(armR, () => pose(up(armR.tipWorld(), 0.06 + n * LAYER), 0), 0.7, 'line'),
      armTo(armR, () => pose(stackAt('counter', k, n).add(V(0, 0.06, 0)).sub(relQ), 0), 1.4, 'line'),
      armTo(armR, () => pose(stackAt('counter', k, n).add(V(0, 0.004, 0)).sub(relQ), 0), 0.6, 'line'),
      letGo([g]),
      call(() => {
        counter[k].push(g);
        setFolded(g, stackAt('counter', k, n), g.s.yaw);
      }),
      armTo(armR, () => pose(back(armR, 0.2, 0.012), 0), 1.0, 'line'),
      armTo(armR, CARRY, 1.2, 'joint'),
    ];
  };

  // ---- setup: put the clothes where the scenario starts ---------------------------------------------
  const normalize = () => {
    holds = [];
    inTray.clear();
    for (const g of all) {
      if ([...counter, ...bed].some((l) => l.includes(g))) continue;
      if (setB.includes(g)) toDryer(g);
      else counter[ownerOf(g)].push(g);
    }
    restack();
  };

  const foldCycle = (): Step[] => [
    call(() => {
      normalize();
      setB.forEach(toDryer);
      restack();
    }),
    ...wakeSteps(),
    status('working', 'Looking'),
    wait(1.0),
    drive(bot, [[8.85, 7.05], DRY_AT], 0.35, 'Emptying the dryer', Math.PI / 2),
    armTo(armL, () => pose(dryer.handle(0).add(V(-0.012, 0, 0)), -0.15), 1.7, 'joint', 'Opening the dryer'),
    grip(0.2),
    doorSwing(dryer, 1, 2.8, 'Opening the dryer'),
    grip(0.85),
    armTo(armL, CARRY, 1.2, 'joint'),
    roll(bot, 0.3, 1.8),
    ...setB.flatMap(unloadOne),
    armTo(armL, CARRY, 1.2, 'joint'),
    roll(bot, -0.3, 1.8),
    armTo(armL, () => pose(dryer.handle(1).add(V(-0.012, 0, 0)), -0.15), 1.7, 'joint', 'Closing the dryer'),
    grip(0.2),
    doorSwing(dryer, 0, 2.6, 'Closing the dryer'),
    grip(0.85),
    armTo(armL, CARRY, 1.2, 'joint'),
    drive(bot, [[9.05, 8.42], FOLD_AT], 0.3, 'Folding', Math.PI / 2),
    ...setB.flatMap(foldOne),
    status('folding', 'Going home'),
    column(bot, 0.3, 1.4),
    roll(bot, -0.3, 1.8),
    drive(bot, [[8.75, 8.0], [8.6, 7.0], OUT], 0.35, 'Going home'),
    ...homeSteps(),
  ];

  const deliverCycle = (): Step[] => {
    const hold0: Garment[] = [];
    const hold1: Garment[] = [];
    const rel0 = new THREE.Vector3();
    const rel1 = new THREE.Vector3();
    let ay0 = 0;
    let ay1 = 0;
    /** where the arm tip should go so its stack lands on the bed spot */
    const landing = (arm: Arm, rel: THREE.Vector3, ay: number, k: number, dy: number) =>
      stackAt('bed', k, bed[k].length).add(V(0, dy, 0)).sub(rel.clone().applyAxisAngle(UP, armYaw(arm) - ay));
    return [
      call(() => {
        normalize();
        if (counter[0].length + counter[1].length === 0) {
          // nothing left on the counter: bring the last stacks back so there is something to carry
          bed.forEach((l, k) => counter[k].push(...l.splice(0)));
          restack();
        }
      }),
      ...wakeSteps(),
      status('working', 'Looking'),
      drive(bot, [[8.95, 7.4], [9.08, 8.45], FOLD_AT], 0.3, 'Picking up the stacks', Math.PI / 2),
      column(bot, 1, 2.0),
      // the paddle slides under one stack, the gripper takes the other by its edge
      armTo(armR, () => pose(V(9.68, SURF + 0.006, STACK[1].z), 0), 1.6, 'joint', 'Picking up the stacks'),
      armTo(armR, () => pose(V(9.86, SURF + 0.004, STACK[1].z), 0), 1.4, 'line'),
      call(() => {
        hold1.splice(0, hold1.length, ...counter[1]);
        if (hold1[0]) rel1.copy(quarter(hold1[0])).sub(armR.tipWorld());
        ay1 = armYaw(armR);
      }),
      take(() => hold1, armR, 'rigid'),
      armTo(armL, () => pose(V(STACK[0].x, SURF + 0.02, STACK[0].z + GD / 4 + 0.06), -0.35, Math.PI / 2), 1.6, 'joint'),
      armTo(armL, () => pose(V(STACK[0].x, SURF + 0.02, STACK[0].z + GD / 4 - 0.01), -0.35, Math.PI / 2), 0.8, 'line'),
      grip(0.1),
      call(() => {
        hold0.splice(0, hold0.length, ...counter[0]);
        if (hold0[0]) rel0.copy(quarter(hold0[0])).sub(armL.tipWorld());
        ay0 = armYaw(armL);
        counter[0] = [];
        counter[1] = [];
      }),
      take(() => hold0, armL, 'rigid'),
      par(
        armTo(armR, () => pose(up(armR.tipWorld(), 0.06), 0), 0.8, 'line'),
        armTo(armL, () => pose(up(armL.tipWorld(), 0.06), -0.35, Math.PI / 2), 0.8, 'line'),
      ),
      column(bot, 0.45, 1.6),
      par(
        armTo(armR, () => pose(bot.chassis.localToWorld(V(0.12, 0.66, 0.34)), 0), 1.8, 'joint'),
        armTo(armL, () => pose(bot.chassis.localToWorld(V(-0.16, 0.66, 0.3)), -0.35, Math.PI / 2), 1.8, 'joint'),
      ),
      roll(bot, -0.3, 1.8),
      wait(1.2, 'Checking the bedroom is empty'),
      drive(bot, ROUTE.slice(1), 0.38, 'Taking the stacks to the bedroom', Math.PI),
      // set them down on the bed
      par(
        armTo(armR, () => pose(landing(armR, rel1, ay1, 1, 0.05), 0), 1.8, 'joint', 'Leaving the stacks on the bed'),
        armTo(armL, () => pose(landing(armL, rel0, ay0, 0, 0.07), -0.35, Math.PI / 2), 1.8, 'joint'),
      ),
      par(
        armTo(armR, () => pose(landing(armR, rel1, ay1, 1, 0.004), 0), 0.8, 'line'),
        armTo(armL, () => pose(landing(armL, rel0, ay0, 0, 0.02), -0.35, Math.PI / 2), 0.8, 'line'),
      ),
      grip(0.8),
      letGo(),
      call(() => {
        bed[0].push(...hold0);
        bed[1].push(...hold1);
      }),
      settleStacks(),
      call(restack),
      par(
        armTo(armR, () => pose(back(armR, 0.2, 0.015), 0), 1.1, 'line'),
        armTo(armL, () => pose(back(armL, 0.08, 0.08), -0.35, Math.PI / 2), 1.1, 'line'),
      ),
      par(armTo(armL, CARRY, 1.4, 'joint'), armTo(armR, CARRY, 1.4, 'joint')),
      status('folding', 'Going home'),
      drive(bot, [...ROUTE].reverse().slice(1), 0.38, 'Going home'),
      ...homeSteps(),
    ];
  };

  const reset = () => {
    holds = [];
    inTray.clear();
    bot.place(HOME[0], HOME[1], -Math.PI / 2);
    bot.setColumn(0);
    armL.setJoints(ARM_STOWED);
    armR.setJoints(ARM_STOWED);
    bot.cam.setOpen(0);
    gr.set(0.5);
    setDoor(0);
    washer.set(0);
    dryer.set(0);
    counter[0] = [setA[0], setA[2]];
    counter[1] = [setA[1]];
    bed[0] = [];
    bed[1] = [];
    setA.forEach((g) => (g.s.yaw = 0));
    restack();
    setB.forEach(toDryer);
    light.set(false);
    light.level = 0;
    light.update(0);
  };
  reset();

  return {
    object: root,
    light,
    cycle: (scenario) => (scenario === 'deliver' ? deliverCycle() : foldCycle()),
    wake: () => [...wakeSteps(), status('awake', '')],
    sleep: () => [
      status('folding', 'Going home'),
      call(() => {
        // anything still in hand goes into the tray
        for (const h of holds) {
          unlist(h.g);
          setFolded(h.g, trayPt(ownerOf(h.g) ? 0.115 : -0.115, 0), bot.heading);
          toTray(h.g);
        }
        holds = [];
      }),
      grip(0.5),
      par(armTo(armL, CARRY, 1.4, 'joint'), armTo(armR, CARRY, 1.4, 'joint')),
      column(bot, 0.3, 1.0),
      driveRoute(routeHome, 0.38, 'Going home'),
      ...homeSteps(),
    ],
    reset,
    update: (dt) => {
      light.update(dt);
      follow();
    },
  };
}

export const laundryUnit: UnitDef = {
  id: 'laundry-unit',
  name: 'Laundry unit',
  room: 'mudroom',
  card: [
    'Sleeps in the hamper cabinet next to the washer. It collects the hampers, loads the washer, moves the load to the dryer, and folds on the counter with a gripper on one arm and a flat paddle on the other. Each person gets a stack.',
    'It carries the stacks to the bed and leaves them there. It does not open dresser drawers or hang shirts, and it goes into a bedroom only when nobody is in it.',
  ],
  scenarios: [
    { id: 'fold', label: 'Fold a load' },
    { id: 'deliver', label: 'Take the stacks to the bedroom' },
  ],
  marker: [9.66, 1.15, 6.46],
  view: { pos: [7.75, 1.62, 9.75], look: [9.75, 0.8, 7.9] },
  schedule: [
    { at: 15.0, scenario: 'fold' },
    { at: 16.5, scenario: 'deliver' },
  ],
  create: makeLaundry,
};
