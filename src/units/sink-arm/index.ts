// Sink-side arm: lives in an appliance garage on the counter over the dishwasher. It rinses dishes
// under the ordinary faucet, opens the ordinary dishwasher and loads it, and can unload plates and
// bowls into the drawer next to it. World coordinates throughout (the unit's root sits at the origin).
import * as THREE from 'three';
import { Arm, type Joints } from '../shared/arm';
import { Gripper, StatusLight, ease, rbox } from '../shared/parts';
import { F, H, bowl, dishwasher, drawer, glass, plate, stream } from '../shared/fixtures';
import { armTo, call, par, status, tween, wait, type Step } from '../shared/seq';
import type { UnitDef, UnitInstance } from '../types';

const TOP = 0.914; // counter top
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// appliance garage on the counter
const G = { x0: 9.7, x1: 10.27, z0: 0.125, z1: 0.52, h: 0.46 };
const BASE_IN = V(9.775, TOP + 0.014, 0.36);
const BASE_OUT = V(9.775, TOP + 0.014, 0.6);
const STOWED: Joints = [Math.PI / 2, 0, -Math.PI, Math.PI, 0];
const LIFTED: Joints = [Math.PI / 2, 0.95, -Math.PI, Math.PI, 0];
const FAUCET = V(9.235, 1.1, 0.4);
const SINK_FLOOR = TOP - 0.22;

/** Tambour door: slats running on a track that turns from vertical to horizontal under the top. */
function tambour(w: number, x: number, y0: number, hOpen: number, zf: number, zBack: number, mat: THREE.Material) {
  const group = new THREE.Group();
  const p = 0.024;
  const n = Math.ceil(hOpen / p);
  const R = 0.03;
  const arc = (Math.PI / 2) * R;
  const slats: THREE.Mesh[] = [];
  for (let i = 0; i < n; i++) {
    const s = rbox(w, p - 0.002, 0.012, 0.004, mat, 1);
    group.add(s);
    slats.push(s);
  }
  const at = (s: number, out: THREE.Vector3) => {
    if (s <= hOpen) return { pos: out.set(x, y0 + s, zf), ang: 0 };
    if (s <= hOpen + arc) {
      const a = (s - hOpen) / R;
      return { pos: out.set(x, y0 + hOpen + Math.sin(a) * R, zf - R + Math.cos(a) * R), ang: a };
    }
    const d = s - hOpen - arc;
    return { pos: out.set(x, y0 + hOpen + R, zf - R - d), ang: Math.PI / 2 };
  };
  const tmp = new THREE.Vector3();
  const travel = hOpen;
  const set = (u: number) => {
    for (let i = 0; i < n; i++) {
      const s = i * p + p / 2 + u * travel;
      const r = at(Math.min(s, hOpen + arc + (zf - R - zBack)), tmp);
      slats[i].position.copy(r.pos);
      slats[i].rotation.x = -r.ang;
    }
  };
  set(0);
  return { group, set };
}

interface Dish {
  obj: THREE.Object3D;
  kind: 'plate' | 'bowl' | 'glass';
}

function makeSinkArm(): UnitInstance {
  const root = new THREE.Group();
  const light = new StatusLight();
  const cab = H.cab();

  // ---- appliance garage ----
  const gw = G.x1 - G.x0;
  const gd = G.z1 - G.z0;
  const gx = (G.x0 + G.x1) / 2;
  const t = 0.018;
  const walls: [number, number, number, number, number, number][] = [
    [t, G.h, gd, G.x0 + t / 2, TOP + G.h / 2, G.z0 + gd / 2],
    [t, G.h, gd, G.x1 - t / 2, TOP + G.h / 2, G.z0 + gd / 2],
    [gw, t, gd, gx, TOP + G.h - t / 2, G.z0 + gd / 2],
    [gw, G.h, 0.01, gx, TOP + G.h / 2, G.z0 + 0.005],
    [gw, 0.03, gd, gx, TOP + G.h - 0.015, G.z0 + gd / 2],
  ];
  for (const [w, h, d, x, y, z] of walls) {
    const b = rbox(w, h, d, 0.003, cab, 1);
    b.position.set(x, y, z);
    root.add(b);
  }
  // front frame above the door, carrying the status light
  const header = rbox(gw, 0.04, 0.02, 0.003, cab, 1);
  header.position.set(gx, TOP + G.h - 0.02, G.z1 - 0.01);
  root.add(header);
  const bar = light.bar(0.2, 'x', 0.0035);
  bar.position.set(gx, TOP + G.h - 0.03, G.z1 + 0.0005);
  root.add(bar);
  const inner = rbox(gw - 2 * t, 0.006, gd - 0.02, 0.002, F.darkPlastic, 1);
  inner.position.set(gx, TOP + 0.003, G.z0 + gd / 2);
  root.add(inner);
  const door = tambour(gw - 2 * t - 0.004, gx, TOP + 0.006, G.h - 0.07, G.z1 - 0.012, G.z0 + 0.05, cab);
  root.add(door.group);
  let doorU = 0;
  const setDoor = (u: number) => {
    doorU = u;
    door.set(u);
  };

  // ---- dishwasher and drawer ----
  const dw = dishwasher();
  dw.root.position.set(9.985, 0, 0.735);
  root.add(dw.root);
  const dr = drawer(0.894, 0.277, 0.5, 0.42);
  dr.root.position.set(10.735, 0.303, 0.735);
  root.add(dr.root);
  // a few clean plates already in the drawer, at its left end
  for (let i = 0; i < 3; i++) {
    const p = plate();
    p.position.set(-0.265, dr.floor.y + i * 0.013, dr.floor.z);
    dr.box.add(p);
  }

  // ---- faucet water ----
  const water = stream(FAUCET.y - SINK_FLOOR);
  water.position.copy(FAUCET);
  water.visible = false;
  root.add(water);

  // ---- arm on a carriage ----
  const grip = new Gripper(1.25);
  const arm = new Arm({ a1: 0.44, a2: 0.44, a3: 0.075, r: 0.022, tool: grip.group, toolLen: 0.106 });
  const carriage = new THREE.Group();
  const plateG = rbox(0.12, 0.012, 0.16, 0.004, F.darkPlastic, 1);
  plateG.position.y = -0.006;
  carriage.add(plateG, arm.root);
  root.add(carriage);
  const setCarriage = (u: number) => carriage.position.lerpVectors(BASE_IN, BASE_OUT, u);
  let carriageU = 0;

  // ---- dishes ----
  const plates = [plate(true), plate(true)];
  const bw = bowl();
  const gl = glass();
  const dishes: Dish[] = [
    { obj: plates[0], kind: 'plate' },
    { obj: plates[1], kind: 'plate' },
    { obj: bw, kind: 'bowl' },
    { obj: gl, kind: 'glass' },
  ];
  for (const d of dishes) root.add(d.obj);

  // where things rest, in world space (sink) or rack/drawer space
  const sinkPose = (d: Dish, i: number) => {
    const o = d.obj;
    o.quaternion.identity();
    if (d.kind === 'plate') o.position.set(9.2, SINK_FLOOR + i * 0.013, 0.5);
    else if (d.kind === 'bowl') o.position.set(9.42, SINK_FLOOR, 0.33);
    else {
      // lying on its side, rim toward the arm
      o.position.set(9.425, SINK_FLOOR + 0.036, 0.53);
      o.quaternion.setFromAxisAngle(V(0, 0, 1), -Math.PI / 2);
    }
  };
  // slot in the bottom rack: plates stand along z on the left, bowl near the front
  const bottomSlot = (d: Dish, i: number) => {
    const q = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -Math.PI / 2);
    if (d.kind === 'plate') return { pos: V(-0.12, 0.012 + 0.135, -0.06 + i * 0.07), q };
    return { pos: V(0.13, 0.012 + 0.082, 0.12), q: new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -Math.PI / 2 + 0.25) };
  };
  const topSlot = () => ({ pos: V(0.1, 0.112, 0.02), q: new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), Math.PI) });
  const drawerSlot = (i: number) => ({ pos: V(-0.265, dr.floor.y + (3 + i) * 0.013, dr.floor.z), q: new THREE.Quaternion() });

  const putIn = (d: Dish, parent: THREE.Object3D, s: { pos: THREE.Vector3; q: THREE.Quaternion }) => {
    parent.add(d.obj);
    d.obj.position.copy(s.pos);
    d.obj.quaternion.copy(s.q);
    const r = d.obj.getObjectByName('residue');
    if (r) r.visible = false;
  };

  let scenarioState: 'dirty' | 'loaded' | 'unloaded' = 'dirty';
  const setDirty = () => {
    plates.forEach((p, i) => {
      root.add(p);
      sinkPose(dishes[i], i);
      const r = p.getObjectByName('residue');
      if (r) {
        r.visible = true;
        r.scale.set(1, 0.7, 1);
      }
    });
    root.add(bw);
    sinkPose(dishes[2], 0);
    root.add(gl);
    sinkPose(dishes[3], 0);
    scenarioState = 'dirty';
  };
  const setLoaded = () => {
    putIn(dishes[0], dw.bottomRack, bottomSlot(dishes[0], 0));
    putIn(dishes[1], dw.bottomRack, bottomSlot(dishes[1], 1));
    putIn(dishes[2], dw.bottomRack, bottomSlot(dishes[2], 0));
    putIn(dishes[3], dw.topRack, topSlot());
    scenarioState = 'loaded';
  };

  // ---- motion helpers ----
  const W = new THREE.Vector3();
  const pose = (p: THREE.Vector3, phi: number, roll = 0) => ({ p, phi, roll });
  const grabStep = (d: Dish, close: number): Step => ({
    dur: 0.5,
    begin: () => {},
    update: (u) => grip.set(0.9 + (close - 0.9) * ease.inOut(u)),
    end: () => arm.grab(d.obj),
  });
  const releaseStep = (d: Dish, parent: THREE.Object3D, slot?: { pos: THREE.Vector3; q: THREE.Quaternion }): Step => {
    let p0 = new THREE.Vector3();
    let q0 = new THREE.Quaternion();
    return {
      dur: 0.5,
      begin: () => {
        arm.release(d.obj, parent);
        p0 = d.obj.position.clone();
        q0 = d.obj.quaternion.clone();
      },
      update: (u) => {
        grip.set(0.15 + 0.75 * ease.inOut(u));
        if (slot) {
          const k = ease.inOut(Math.min(1, u * 1.4));
          d.obj.position.lerpVectors(p0, slot.pos, k);
          d.obj.quaternion.slerpQuaternions(q0, slot.q, k);
        }
      },
    };
  };
  const waterOn = (on: boolean) => call(() => (water.visible = on));
  const toWorld = (o: THREE.Object3D, v: THREE.Vector3) => o.localToWorld(v.clone());
  /** a point at the far rim of a flat dish, radially out from the arm base */
  const farRim = (center: THREE.Vector3, r: number, y: number) => {
    const b = carriage.position;
    const dir = V(center.x - b.x, 0, center.z - b.z).normalize();
    return V(center.x + dir.x * (r - 0.012), y, center.z + dir.z * (r - 0.012));
  };

  // ---- dishwasher door, racks, drawer ----
  const hingeW = () => toWorld(dw.root, V(0, 0.1, 0.03));
  /** a point on the door at distance s from the hinge, offset across (dx) and out from its front face */
  const doorPt = (t: number, s: number, dx = -0.12, out = 0.06) => {
    const a = (t * Math.PI) / 2;
    const h = hingeW();
    return V(h.x + dx, h.y + Math.cos(a) * s - Math.sin(a) * out, h.z + Math.sin(a) * s + Math.cos(a) * out);
  };
  const doorEdge = (t: number) => doorPt(t, 0.77);
  const followDoor = (to: number, dur: number, s: number, dx: number, out: number, phi: (t: number) => number, label?: string, e = ease.inOut): Step => {
    let from = 0;
    return {
      dur,
      label,
      begin: () => (from = dw.doorT),
      update: (u) => {
        const tt = from + (to - from) * e(u);
        dw.setDoor(tt);
        const q = arm.solve(pose(doorPt(tt, s, dx, out), phi(tt)));
        if (q) arm.setJoints(q);
      },
    };
  };
  /** the door drops the rest of the way on its own hinge springs */
  const doorFalls = (): Step => {
    let from = 0;
    return {
      dur: 1.3,
      begin: () => (from = dw.doorT),
      update: (u) => {
        const k = u < 0.8 ? ease.in(u / 0.8) : 1 - Math.sin(((u - 0.8) / 0.2) * Math.PI) * 0.015;
        dw.setDoor(from + (1 - from) * k);
      },
    };
  };
  const rackFront = (which: 'bottom' | 'top', u: number) =>
    which === 'bottom' ? toWorld(dw.root, V(0.0, 0.165 + 0.12, -0.32 + 0.5 * u + 0.25)) : toWorld(dw.root, V(0.0, 0.49 + 0.1, -0.32 + 0.4 * u + 0.24));
  const moveRack = (which: 'bottom' | 'top', to: number, dur: number, label?: string): Step => {
    let from = 0;
    return {
      dur,
      label,
      begin: () => (from = which === 'bottom' ? dw.bottomT : dw.topT),
      update: (u) => {
        const v = from + (to - from) * ease.inOut(u);
        if (which === 'bottom') dw.setBottom(v);
        else dw.setTop(v);
        const q = arm.solve(pose(rackFront(which, v).add(V(0, 0.01, 0.0)), -1.2));
        if (q) arm.setJoints(q);
      },
    };
  };
  // it hooks the top edge of the drawer front at its near end; the pull in the middle is out of reach
  const pullFront = (u: number) => toWorld(dr.root, V(-0.39, 0.277, 0.01 + 0.42 * u));
  const moveDrawer = (to: number, dur: number, label?: string): Step => {
    let from = 0;
    return {
      dur,
      label,
      begin: () => (from = dr.t),
      update: (u) => {
        const v = from + (to - from) * ease.inOut(u);
        dr.set(v);
        const q = arm.solve(pose(pullFront(v).add(V(0, 0.01, 0)), -1.35));
        if (q) arm.setJoints(q);
      },
    };
  };

  const ready = () => arm.solve(pose(V(9.65, 1.25, 0.72), -1.2)) ?? LIFTED;
  const lookSink = () => arm.solve(pose(V(9.3, 1.12, 0.52), -1.35)) ?? LIFTED;
  const lookDw = () => arm.solve(pose(V(9.95, 1.0, 1.05), -1.4)) ?? LIFTED;

  const HANDLE_S = 0.69;
  const openDishwasher = (): Step[] => [
    call(() => grip.set(0.9)),
    armTo(arm, () => pose(doorPt(0, HANDLE_S, 0.0, 0.2), -0.25), 1.6, 'joint', 'Opening the dishwasher'),
    armTo(arm, () => pose(doorPt(0, HANDLE_S, 0.0, 0.085), -0.25), 0.7, 'line'),
    tween(() => 0.9, (v) => grip.set(v), 0.3, 0.4),
    followDoor(0.42, 2.2, HANDLE_S, 0.0, 0.085, (t) => -0.25 - t * 0.9, 'Opening the dishwasher'),
    tween(() => 0.3, (v) => grip.set(v), 0.9, 0.3),
    par(doorFalls(), armTo(arm, () => pose(doorPt(0.42, HANDLE_S, 0.0, 0.25), -0.7), 1.0, 'line')),
    armTo(arm, ready, 1.2, 'joint'),
  ];
  const closeDishwasher = (): Step[] => [
    // lift the open door by its side edge, close to the hinge, then push it shut by the top
    armTo(arm, () => pose(doorPt(1, 0.3, -0.297, -0.02).add(V(0, 0.12, 0)), -Math.PI / 2), 1.6, 'joint', 'Closing the dishwasher'),
    armTo(arm, () => pose(doorPt(1, 0.3, -0.297, -0.02), -Math.PI / 2), 0.7, 'line'),
    tween(() => 0.9, (v) => grip.set(v), 0.25, 0.4),
    followDoor(0.38, 2.6, 0.3, -0.297, -0.02, () => -Math.PI / 2, 'Closing the dishwasher'),
    tween(() => 0.25, (v) => grip.set(v), 0.9, 0.3),
    armTo(arm, () => pose(doorPt(0.38, 0.77, -0.12, 0.09), -0.6), 1.2, 'joint'),
    armTo(arm, () => pose(doorPt(0.38, 0.77, -0.12, 0.03), -0.6), 0.5, 'line'),
    followDoor(0, 1.8, 0.77, -0.12, 0.03, (t) => -0.35 - t * 0.6, 'Closing the dishwasher'),
    armTo(arm, () => pose(doorEdge(0).add(V(0, 0.08, 0.1)), -0.5), 0.8, 'line'),
  ];
  const rackOut = (which: 'bottom' | 'top', out: boolean): Step[] => [
    armTo(arm, () => pose(rackFront(which, out ? 0 : 1).add(V(0, 0.07, 0.02)), -1.2), 1.2, 'joint', out ? 'Pulling out the rack' : 'Pushing in the rack'),
    armTo(arm, () => pose(rackFront(which, out ? 0 : 1).add(V(0, 0.01, 0)), -1.2), 0.5, 'line'),
    tween(() => 0.9, (v) => grip.set(v), 0.35, 0.3),
    moveRack(which, out ? 1 : 0, 1.8),
    tween(() => 0.35, (v) => grip.set(v), 0.9, 0.3),
    armTo(arm, () => pose(rackFront(which, out ? 1 : 0).add(V(0, 0.12, 0)), -1.2), 0.6, 'line'),
  ];

  // ---- load: one flat dish from the sink into the bottom rack ----
  const loadFlat = (d: Dish, idx: number, stackY: number): Step[] => {
    const r = d.kind === 'plate' ? 0.135 : 0.082;
    const rimY = d.kind === 'plate' ? stackY + 0.02 : SINK_FLOOR + 0.06;
    const c = () => d.obj.getWorldPosition(new THREE.Vector3());
    const slot = bottomSlot(d, idx);
    const slotW = () => toWorld(dw.bottomRack, slot.pos);
    const rinse = d.kind === 'plate' ? 'Rinsing a plate' : 'Rinsing a bowl';
    let residue: THREE.Object3D | undefined;
    return [
      armTo(arm, () => pose(farRim(c(), r, rimY + 0.12), -Math.PI / 2), 1.5, 'joint', d.kind === 'plate' ? 'Picking up a plate' : 'Picking up a bowl'),
      armTo(arm, () => pose(farRim(c(), r, rimY), -Math.PI / 2), 0.8, 'line'),
      grabStep(d, 0.12),
      armTo(arm, () => pose(farRim(c(), r, rimY + 0.16), -Math.PI / 2), 0.8, 'line'),
      // under the faucet, tipped so the water runs off
      armTo(arm, () => pose(V(FAUCET.x - r + 0.01, 0.84, FAUCET.z + 0.04), -Math.PI / 2 + 0.25), 1.3, 'line', rinse),
      waterOn(true),
      {
        dur: 2.4,
        label: rinse,
        begin: () => (residue = d.obj.getObjectByName('residue')),
        update: (u) => {
          const q = arm.solve(pose(V(FAUCET.x - r + 0.01, 0.84, FAUCET.z + 0.04), -Math.PI / 2 + 0.25, Math.sin(u * Math.PI * 2) * 0.35));
          if (q) arm.setJoints(q);
          if (residue) residue.scale.setScalar(Math.max(0.001, 1 - u * 1.4));
        },
        end: () => residue && (residue.visible = false),
      },
      waterOn(false),
      wait(0.6),
      // over the rack, stand it up, lower it into its slot
      armTo(arm, () => pose(slotW().add(V(0, 0.3, 0)), -Math.PI / 2), 1.6, 'joint', 'Loading the bottom rack'),
      armTo(arm, () => pose(slotW().add(V(0, r + 0.2, -0.02)), -0.1), 1.2, 'line'),
      armTo(arm, () => pose(slotW().add(V(0, r - 0.002, -0.01)), -0.1), 1.0, 'line'),
      releaseStep(d, dw.bottomRack, slot),
      armTo(arm, () => pose(slotW().add(V(0, r + 0.16, -0.05)), -0.3), 0.8, 'line'),
    ];
  };

  const loadGlass = (d: Dish): Step[] => {
    const c = () => d.obj.getWorldPosition(new THREE.Vector3());
    const slot = topSlot();
    const slotW = () => toWorld(dw.topRack, slot.pos);
    return [
      armTo(arm, () => pose(c().add(V(0, 0.14, 0)), -Math.PI / 2), 1.5, 'joint', 'Picking up a glass'),
      armTo(arm, () => pose(c().add(V(0, 0.0, 0)), -Math.PI / 2), 0.8, 'line'),
      grabStep(d, 0.75),
      armTo(arm, () => pose(c().add(V(0, 0.22, 0)), -Math.PI / 2), 0.9, 'line'),
      armTo(arm, () => pose(V(FAUCET.x + 0.04, 0.86, FAUCET.z + 0.05), -Math.PI / 2), 1.2, 'line', 'Rinsing a glass'),
      waterOn(true),
      wait(1.6, 'Rinsing a glass'),
      waterOn(false),
      // turn it upside down on the way to the top rack
      armTo(arm, () => pose(slotW().add(V(0, 0.25, -0.1)), 0), 2.0, 'joint', 'Loading the top rack'),
      armTo(arm, () => pose(slotW().add(V(0, 0.06, -0.02)), 0), 0.9, 'line'),
      armTo(arm, () => pose(slotW().add(V(0, 0.003, 0)), 0), 0.6, 'line'),
      releaseStep(d, dw.topRack, slot),
      armTo(arm, () => pose(slotW().add(V(0, 0.02, -0.16)), 0), 0.8, 'line'),
    ];
  };

  // ---- unload: one flat dish from the bottom rack into the drawer ----
  const unloadFlat = (d: Dish, i: number): Step[] => {
    const r = d.kind === 'plate' ? 0.135 : 0.082;
    const top = () => d.obj.localToWorld(V(0, d.kind === 'plate' ? 0.136 : 0.082, 0));
    const slot = drawerSlot(i);
    const slotW = () => toWorld(dr.box, slot.pos);
    return [
      armTo(arm, () => pose(top().add(V(0, 0.12, 0)), -Math.PI / 2), 1.5, 'joint', d.kind === 'plate' ? 'Taking out a plate' : 'Taking out a bowl'),
      armTo(arm, () => pose(top().add(V(0, -0.012, 0)), -Math.PI / 2), 0.8, 'line'),
      grabStep(d, 0.12),
      armTo(arm, () => pose(top().add(V(0, 0.32, 0)), -Math.PI / 2), 1.2, 'line'),
      // lay it flat on the way to the drawer
      armTo(arm, () => {
        const s = slotW();
        const b = carriage.position;
        const dir = V(s.x - b.x, 0, s.z - b.z).normalize();
        return pose(V(s.x - dir.x * (r - 0.012), s.y + 0.14, s.z - dir.z * (r - 0.012)), 0);
      }, 2.0, 'joint', 'Putting it in the drawer'),
      armTo(arm, () => {
        const s = slotW();
        const b = carriage.position;
        const dir = V(s.x - b.x, 0, s.z - b.z).normalize();
        return pose(V(s.x - dir.x * (r - 0.012), s.y + 0.024, s.z - dir.z * (r - 0.012)), 0);
      }, 0.9, 'line'),
      releaseStep(d, dr.box, slot),
      armTo(arm, () => pose(slotW().add(V(-0.08, 0.2, 0)), -0.4), 0.8, 'line'),
    ];
  };

  // ---- wake and sleep ----
  const wakeSteps = (): Step[] => [
    status('waking', 'Waking'),
    call(() => light.set(true)),
    wait(0.9),
    tween(() => doorU, setDoor, 1, 2.4, ease.inOut, 'Opening the garage door'),
    tween(() => arm.cam.open, (v) => arm.cam.setOpen(v), 1, 0.6, ease.inOut, 'Opening the camera shutter'),
    tween(() => carriageU, (v) => {
      carriageU = v;
      setCarriage(v);
    }, 1, 1.8, ease.inOut, 'Sliding out'),
    armTo(arm, LIFTED, 1.6, 'joint'),
    armTo(arm, ready, 1.8, 'joint'),
  ];
  const sleepSteps = (): Step[] => [
    status('folding', 'Folding away'),
    call(() => (water.visible = false)),
    armTo(arm, ready, 1.6, 'joint'),
    armTo(arm, LIFTED, 1.8, 'joint'),
    armTo(arm, STOWED, 1.6, 'joint'),
    tween(() => carriageU, (v) => {
      carriageU = v;
      setCarriage(v);
    }, 0, 1.8, ease.inOut, 'Sliding back in'),
    tween(() => arm.cam.open, (v) => arm.cam.setOpen(v), 0, 0.6, ease.inOut, 'Closing the camera shutter'),
    tween(() => doorU, setDoor, 0, 2.2, ease.inOut, 'Closing the garage door'),
    wait(0.7),
    call(() => light.set(false)),
    status('asleep', ''),
  ];

  const lookAround = (): Step[] => [
    status('working', 'Looking'),
    armTo(arm, lookSink, 1.4, 'joint'),
    wait(1.0),
    armTo(arm, lookDw, 1.4, 'joint'),
    wait(0.8),
  ];

  const cycle = (scenario: string): Step[] => {
    if (scenario === 'unload') {
      return [
        call(() => {
          if (scenarioState !== 'loaded') setLoaded();
        }),
        ...wakeSteps(),
        ...lookAround(),
        ...openDishwasher(),
        ...rackOut('bottom', true),
        armTo(arm, () => pose(pullFront(0).add(V(0, 0.12, 0.04)), -1.35), 1.4, 'joint', 'Opening the drawer'),
        armTo(arm, () => pose(pullFront(0).add(V(0, 0.01, 0)), -1.35), 0.6, 'line'),
        moveDrawer(1, 2.0, 'Opening the drawer'),
        armTo(arm, () => pose(pullFront(1).add(V(0, 0.2, -0.05)), -1.2), 0.8, 'line'),
        ...unloadFlat(dishes[1], 0),
        ...unloadFlat(dishes[0], 1),
        armTo(arm, () => pose(pullFront(1).add(V(0, 0.1, 0.03)), -1.35), 1.2, 'joint', 'Closing the drawer'),
        armTo(arm, () => pose(pullFront(1).add(V(0, 0.01, 0)), -1.35), 0.5, 'line'),
        moveDrawer(0, 2.0, 'Closing the drawer'),
        ...rackOut('bottom', false),
        ...closeDishwasher(),
        call(() => (scenarioState = 'unloaded')),
        ...sleepSteps(),
      ];
    }
    return [
      call(() => {
        if (scenarioState !== 'dirty') setDirty();
      }),
      ...wakeSteps(),
      ...lookAround(),
      ...openDishwasher(),
      ...rackOut('bottom', true),
      ...loadFlat(dishes[1], 0, SINK_FLOOR + 0.013),
      ...loadFlat(dishes[0], 1, SINK_FLOOR),
      ...loadFlat(dishes[2], 0, SINK_FLOOR),
      ...rackOut('bottom', false),
      ...rackOut('top', true),
      ...loadGlass(dishes[3]),
      ...rackOut('top', false),
      ...closeDishwasher(),
      call(() => (scenarioState = 'loaded')),
      ...sleepSteps(),
    ];
  };

  const reset = () => {
    arm.setJoints(STOWED);
    arm.cam.setOpen(0);
    grip.set(0.5);
    carriageU = 0;
    setCarriage(0);
    setDoor(0);
    dw.setDoor(0);
    dw.setBottom(0);
    dw.setTop(0);
    dr.set(0);
    water.visible = false;
    if (scenarioState !== 'dirty') setDirty();
    light.set(false);
    light.level = 0;
    light.update(0);
  };
  setDirty();
  reset();
  void par;
  void W;

  return {
    object: root,
    light,
    cycle,
    wake: () => [...wakeSteps(), status('awake', '')],
    sleep: () => [
      ...(dw.doorT > 0.01 ? [...(dw.bottomT > 0.01 ? rackOut('bottom', false) : []), ...(dw.topT > 0.01 ? rackOut('top', false) : []), ...closeDishwasher()] : []),
      ...(dr.t > 0.01 ? [moveDrawer(0, 1.6)] : []),
      ...sleepSteps(),
    ],
    reset,
    update: (dt) => light.update(dt),
  };
}

export const sinkArm: UnitDef = {
  id: 'sink-arm',
  name: 'Sink arm',
  room: 'kitchen',
  order: 1,
  card: [
    'Lives in an appliance garage on the counter, over the dishwasher. It rinses dishes under the faucet and loads the same dishwasher anyone would buy: plates and bowls on the bottom, glasses on top.',
    'Unloading, it puts plates and bowls in the drawer next to it. Glasses stay in the rack for a person, because the upper cabinets are out of its reach.',
  ],
  scenarios: [
    { id: 'load', label: 'Load the dishwasher' },
    { id: 'unload', label: 'Unload' },
  ],
  marker: [9.985, 1.5, 0.62],
  view: { pos: [10.6, 1.55, 2.35], look: [9.7, 0.75, 0.55] },
  schedule: [{ at: 20.25, scenario: 'load' }],
  create: makeSinkArm,
};
