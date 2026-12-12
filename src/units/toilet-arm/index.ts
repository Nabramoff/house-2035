// Toilet arm: replaces the tank lid with a slightly taller housing. The arm folds flat inside it.
// Coordinates below are in the toilet's own frame: x across, y up, z out from the wall.
import * as THREE from 'three';
import { Arm, type Joints } from '../shared/arm';
import { M, StatusLight, cyl, ease, mesh, rbox } from '../shared/parts';
import { armTo, call, par, path, scrub, status, tween, wait, type Step } from '../shared/seq';
import type { UnitDef, UnitInstance } from '../types';

const HINGE = new THREE.Vector3(0, 0.422, 0.236); // seat and lid hinge
const ARM_BASE = new THREE.Vector3(-0.25, 0.8, 0.15);
const STOWED: Joints = [Math.PI / 2, 0, -Math.PI, Math.PI, 0];
const LIFTED: Joints = [Math.PI / 2, 1.05, -Math.PI, Math.PI, 0];

const seatMat = new THREE.MeshPhysicalMaterial({ color: '#f3f2ee', roughness: 0.32, clearcoat: 0.5, clearcoatRoughness: 0.2 });
seatMat.envMapIntensity = 0.55;

function ellipseShape(rx: number, rz: number, cz: number, hole?: [number, number, number]) {
  const s = new THREE.Shape();
  s.absellipse(0, -cz, rx, rz, 0, Math.PI * 2, false, 0);
  if (hole) {
    const h = new THREE.Path();
    h.absellipse(0, -hole[2], hole[0], hole[1], 0, Math.PI * 2, true, 0);
    s.holes.push(h);
  }
  return s;
}

function slab(shape: THREE.Shape, thick: number, mat: THREE.Material) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 3, curveSegments: 48 });
  g.rotateX(-Math.PI / 2);
  return mesh(g, mat);
}

function makeToilet(): UnitInstance {
  const root = new THREE.Group();
  const light = new StatusLight();

  // seat and lid, hinged at the back of the bowl
  const seat = new THREE.Group();
  seat.position.copy(HINGE);
  const seatMesh = slab(ellipseShape(0.185, 0.255, 0.475, [0.118, 0.168, 0.495]), 0.014, seatMat);
  seatMesh.position.set(0, 0.402 - HINGE.y + 0.004, -HINGE.z);
  seat.add(seatMesh);
  const lid = new THREE.Group();
  lid.position.copy(HINGE).add(new THREE.Vector3(0, 0.022, 0));
  const lidMesh = slab(ellipseShape(0.19, 0.262, 0.478), 0.014, seatMat);
  lidMesh.position.set(0, 0.402 - HINGE.y + 0.004, -HINGE.z);
  lid.add(lidMesh);
  for (const sx of [-0.09, 0.09]) {
    const h = cyl(0.012, 0.03, M.porcelain, 'x', 20);
    h.position.set(sx, HINGE.y + 0.01, HINGE.z - 0.02);
    root.add(h);
  }
  root.add(seat, lid);

  // housing: an open-topped shell where the tank lid used to be, with the status light on its
  // front face, and a flat lid hinged along the back edge that lifts like a laptop screen
  const BOX_TOP = 0.873;
  const shellParts: [number, number, number, number, number, number][] = [
    // w, h, d, x, y, z
    [0.54, 0.028, 0.245, 0, 0.789, 0.1175],
    [0.54, 0.084, 0.012, 0, 0.831, 0.234],
    [0.54, 0.084, 0.012, 0, 0.831, 0.001],
    [0.012, 0.084, 0.245, -0.264, 0.831, 0.1175],
    [0.012, 0.084, 0.245, 0.264, 0.831, 0.1175],
  ];
  for (const [w, h, d, x, y, z] of shellParts) {
    const b = rbox(w, h, d, 0.005, M.shell);
    b.position.set(x, y, z);
    root.add(b);
  }
  const bar = light.bar(0.2, 'x', 0.0032);
  bar.position.set(0, 0.803, 0.2408);
  root.add(bar);
  const coverPivot = new THREE.Group();
  coverPivot.position.set(0, BOX_TOP, 0.006);
  const cover = rbox(0.546, 0.014, 0.249, 0.006, M.shell);
  cover.position.set(0, 0.007, 0.1185);
  coverPivot.add(cover);
  root.add(coverPivot);

  // flush handle: ordinary chrome lever on the tank front
  const lever = new THREE.Group();
  lever.position.set(-0.205, 0.715, 0.217);
  const plate = cyl(0.018, 0.008, M.steel, 'z', 24);
  const arm = rbox(0.075, 0.012, 0.012, 0.005, M.steel);
  arm.position.set(0.04, 0, 0.012);
  lever.add(plate, arm);
  root.add(lever);

  // the arm
  const head = new THREE.Group();
  const neck = cyl(0.009, 0.04, M.shell, 'z', 20);
  neck.position.z = 0.02;
  const padBody = rbox(0.04, 0.016, 0.06, 0.005, M.shell);
  padBody.position.set(0, 0, 0.07);
  const pad = rbox(0.038, 0.008, 0.058, 0.003, M.pad);
  pad.position.set(0, -0.012, 0.07);
  const brush = cyl(0.024, 0.052, M.bristle, 'z', 24);
  brush.position.z = 0.126;
  const brushCore = cyl(0.012, 0.056, M.shell, 'z', 16);
  brushCore.position.z = 0.126;
  const nozzle = cyl(0.0035, 0.008, M.steel, 'z', 12);
  nozzle.position.z = 0.156;
  head.add(neck, padBody, pad, brush, brushCore, nozzle);
  const a = new Arm({ a1: 0.42, a2: 0.4, a3: 0.07, r: 0.018, tool: head, toolLen: 0.155 });
  a.root.position.copy(ARM_BASE);
  root.add(a.root);
  a.setJoints(STOWED);

  // spray: a faint cone at the nozzle while spraying
  const sprayMat = new THREE.MeshBasicMaterial({ color: '#eef3f4', transparent: true, opacity: 0, depthWrite: false });
  const sprayGeo = new THREE.ConeGeometry(0.045, 0.14, 24, 1, true);
  sprayGeo.rotateX(-Math.PI / 2);
  sprayGeo.translate(0, 0, 0.07 + 0.16);
  const spray = new THREE.Mesh(sprayGeo, sprayMat);
  spray.renderOrder = 3;
  head.add(spray);

  const W = (x: number, y: number, z: number) => root.localToWorld(new THREE.Vector3(x, y, z));
  const useBrush = () => a.setTool(head, 0.155);
  const usePad = () => a.setTool(head, 0.07);

  const setCover = (t: number) => (coverPivot.rotation.x = -t);
  const setLid = (t: number) => (lid.rotation.x = -t);
  const setSeat = (t: number) => (seat.rotation.x = -t);
  const LID_UP = 1.55;
  const SEAT_UP = 1.48;

  const sprayStep = (dur: number, label?: string): Step => ({
    dur,
    label,
    update: (u) => (sprayMat.opacity = 0.22 * Math.sin(Math.PI * u) * (0.8 + 0.2 * Math.sin(u * 60))),
    end: () => (sprayMat.opacity = 0),
  });

  // move a hinged part with the tool riding its front edge
  const carryHinged = (getT: () => number, set: (t: number) => void, to: number, edge: THREE.Vector3, phi: number, dur: number, label: string): Step => {
    let from = 0;
    const p = new THREE.Vector3();
    return {
      dur,
      label,
      begin: () => (from = getT()),
      update: (u) => {
        const t = from + (to - from) * ease.inOut(u);
        set(t);
        p.copy(edge).sub(HINGE).applyAxisAngle(new THREE.Vector3(1, 0, 0), -t).add(HINGE);
        const q = a.solve({ p: root.localToWorld(p.clone()), phi: phi - t * 0.6 });
        if (q) a.setJoints(q);
      },
    };
  };

  const wakeSteps = (): Step[] => [
    status('waking', 'Waking'),
    call(() => light.set(true)),
    wait(0.9),
    tween(() => -coverPivot.rotation.x, setCover, 1.6, 2.2, ease.inOut, 'Opening the housing'),
    tween(() => a.cam.open, (v) => a.cam.setOpen(v), 1, 0.6, ease.inOut, 'Opening the camera shutter'),
    armTo(a, LIFTED, 1.6, 'joint'),
    armTo(a, () => a.solve({ p: W(0.0, 0.74, 0.42), phi: -1.15 }) ?? LIFTED, 2.2, 'joint'),
  ];

  const sleepSteps = (): Step[] => [
    status('folding', 'Folding away'),
    armTo(a, () => a.solve({ p: W(-0.05, 0.98, 0.2), phi: -0.4 }) ?? LIFTED, 1.6, 'joint'),
    armTo(a, LIFTED, 1.8, 'joint'),
    armTo(a, STOWED, 1.6, 'joint'),
    tween(() => a.cam.open, (v) => a.cam.setOpen(v), 0, 0.6, ease.inOut, 'Closing the camera shutter'),
    tween(() => -coverPivot.rotation.x, setCover, 0, 2.0, ease.inOut, 'Closing the housing'),
    wait(0.7),
    call(() => light.set(false)),
    status('asleep', ''),
  ];

  const cycle = (): Step[] => {
    const lidEdge = new THREE.Vector3(0, 0.425, 0.735);
    const seatEdge = new THREE.Vector3(0, 0.405, 0.72);
    const bowlC = new THREE.Vector3(0, 0.3, 0.47);
    const s: Step[] = [
      ...wakeSteps(),
      status('working', 'Looking'),
      armTo(a, () => a.solve({ p: W(0.05, 0.7, 0.5), phi: -1.3 })!, 1.0, 'joint'),
      wait(0.8),
      armTo(a, () => a.solve({ p: W(-0.06, 0.72, 0.46), phi: -1.25 })!, 0.9, 'joint'),
      wait(0.7),
      // floor around the base first, one side at a time
      call(useBrush),
      armTo(a, () => ({ p: W(-0.29, 0.2, 0.3), phi: -1.2 }), 2.0, 'joint', 'Cleaning the floor around the base'),
      sprayStep(1.1),
      path(a, [W(-0.29, 0.035, 0.3), W(-0.3, 0.035, 0.45), W(-0.28, 0.035, 0.6), W(-0.3, 0.035, 0.45), W(-0.29, 0.035, 0.3)], 4.5, -1.2, 0, 'Cleaning the floor around the base'),
      armTo(a, () => ({ p: W(-0.05, 0.8, 0.42), phi: -1.0 }), 1.6, 'joint'),
      armTo(a, () => ({ p: W(0.28, 0.2, 0.3), phi: -1.2 }), 1.8, 'joint'),
      sprayStep(1.1),
      path(a, [W(0.28, 0.035, 0.28), W(0.29, 0.035, 0.4), W(0.27, 0.035, 0.5), W(0.29, 0.035, 0.38), W(0.28, 0.035, 0.28)], 4.5, -1.2, 0, 'Cleaning the floor around the base'),
      armTo(a, () => ({ p: W(0.0, 0.85, 0.6), phi: -0.6 }), 1.8, 'joint'),
      // lid up
      call(useBrush),
      armTo(a, () => ({ p: W(0, 0.43, 0.8), phi: -0.35 }), 1.6, 'joint', 'Lifting the lid'),
      armTo(a, () => ({ p: W(0, 0.415, 0.745), phi: -0.35 }), 0.7, 'line'),
      carryHinged(() => -lid.rotation.x, setLid, LID_UP, lidEdge, -0.35, 2.6, 'Lifting the lid'),
      armTo(a, () => ({ p: W(0.02, 0.72, 0.55), phi: -1.3 }), 1.2, 'line'),
      wait(0.6),
      // bowl
      armTo(a, () => ({ p: W(0, 0.42, 0.5), phi: -1.5 }), 1.0, 'line', 'Scrubbing the bowl'),
      sprayStep(1.0),
      armTo(a, () => ({ p: W(0, 0.33, 0.48), phi: -1.5 }), 0.8, 'line'),
      scrub(a, W(0, 0.32, 0.48), new THREE.Vector3(0.075, 0, 0).applyQuaternion(root.getWorldQuaternion(new THREE.Quaternion())), new THREE.Vector3(0, 0, 0.12).applyQuaternion(root.getWorldQuaternion(new THREE.Quaternion())), 1, 3, 6.5, -1.5, 0, 'Scrubbing the bowl'),
      scrub(a, W(0, 0.37, 0.475), new THREE.Vector3(0.1, 0, 0).applyQuaternion(root.getWorldQuaternion(new THREE.Quaternion())), new THREE.Vector3(0, 0, 0.16).applyQuaternion(root.getWorldQuaternion(new THREE.Quaternion())), 1, 2, 5, -1.35, 0, 'Under the rim'),
      armTo(a, () => ({ p: W(0, 0.6, 0.5), phi: -1.4 }), 1.0, 'line'),
      // seat up, wipe the rim, seat down, wipe the seat
      call(usePad),
      armTo(a, () => ({ p: W(0, 0.43, 0.8), phi: -0.3 }), 1.4, 'joint', 'Lifting the seat'),
      armTo(a, () => ({ p: W(0, 0.395, 0.74), phi: -0.3 }), 0.6, 'line'),
      carryHinged(() => -seat.rotation.x, setSeat, SEAT_UP, seatEdge, -0.3, 2.2, 'Lifting the seat'),
      armTo(a, () => ({ p: W(0.13, 0.43, 0.5), phi: -0.15 }), 1.2, 'line', 'Wiping the rim'),
      path(a, rimPath(0.415, 0.165, 0.24, 0.475).map((v) => W(v.x, v.y, v.z)), 5.5, -0.15, 0, 'Wiping the rim'),
      armTo(a, () => ({ p: W(0, 0.6, 0.62), phi: -0.6 }), 1.0, 'line'),
      armTo(a, () => {
        const p = seatEdge.clone().sub(HINGE).applyAxisAngle(new THREE.Vector3(1, 0, 0), -SEAT_UP).add(HINGE);
        return { p: root.localToWorld(p), phi: -0.3 - SEAT_UP * 0.6 };
      }, 1.2, 'line', 'Lowering the seat'),
      carryHinged(() => -seat.rotation.x, setSeat, 0, seatEdge, -0.3, 2.0, 'Lowering the seat'),
      armTo(a, () => ({ p: W(0.15, 0.45, 0.5), phi: -0.12 }), 1.0, 'line', 'Wiping the seat'),
      path(a, rimPath(0.442, 0.152, 0.215, 0.49).map((v) => W(v.x, v.y, v.z)), 5.0, -0.12, 0, 'Wiping the seat'),
      armTo(a, () => ({ p: W(0, 0.68, 0.56), phi: -1.0 }), 1.0, 'line'),
      // rinse the brush in the bowl
      armTo(a, () => ({ p: W(0, 0.3, 0.47), phi: -1.55 }), 1.2, 'line', 'Rinsing the brush'),
      par(sprayStep(2.0), scrub(a, W(0, 0.29, 0.47), new THREE.Vector3(0.02, 0, 0), new THREE.Vector3(0, 0, 0.02), 1, 6, 2.0, -1.55)),
      armTo(a, () => ({ p: W(0, 0.62, 0.47), phi: -1.4 }), 1.0, 'line'),
      // flush with the normal handle
      armTo(a, () => ({ p: W(-0.13, 0.76, 0.27), phi: -1.3 }), 1.6, 'joint', 'Flushing'),
      armTo(a, () => ({ p: W(-0.135, 0.735, 0.24), phi: -1.3 }), 0.6, 'line'),
      par(
        armTo(a, () => ({ p: W(-0.135, 0.712, 0.24), phi: -1.3 }), 0.5, 'line'),
        tween(() => lever.rotation.z, (v) => (lever.rotation.z = v), -0.42, 0.5),
      ),
      wait(0.5),
      par(
        armTo(a, () => ({ p: W(-0.135, 0.76, 0.26), phi: -1.3 }), 0.6, 'line'),
        tween(() => lever.rotation.z, (v) => (lever.rotation.z = v), 0, 0.6),
      ),
      wait(1.6, 'Flushing'),
      // lid down
      armTo(a, () => {
        const p = lidEdge.clone().sub(HINGE).applyAxisAngle(new THREE.Vector3(1, 0, 0), -LID_UP).add(HINGE);
        return { p: root.localToWorld(p.add(new THREE.Vector3(0, 0, 0.02))), phi: -0.35 - LID_UP * 0.6 };
      }, 1.6, 'joint', 'Closing the lid'),
      carryHinged(() => -lid.rotation.x, setLid, 0, lidEdge, -0.35, 2.6, 'Closing the lid'),
      armTo(a, () => ({ p: W(0, 0.62, 0.62), phi: -0.8 }), 1.0, 'line'),
      ...sleepSteps(),
    ];
    return s;
  };

  const reset = () => {
    a.setJoints(STOWED);
    a.cam.setOpen(0);
    setCover(0);
    setLid(0);
    setSeat(0);
    lever.rotation.z = 0;
    sprayMat.opacity = 0;
    light.set(false);
    light.level = 0;
    light.update(0);
  };
  reset();

  return {
    object: root,
    light,
    cycle,
    wake: () => wakeSteps(),
    sleep: () => sleepSteps(),
    reset,
    update: (dt) => light.update(dt),
  };
}

/** Closed loop around the rim, starting at the right side, in the toilet frame. */
function rimPath(y: number, rx: number, rz: number, cz: number) {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 16; i++) {
    const t = (i / 16) * Math.PI * 1.6 - Math.PI * 0.3;
    pts.push(new THREE.Vector3(Math.cos(t) * rx, y, cz + Math.sin(t) * rz));
  }
  return pts;
}

const CARD = [
  'Replaces the tank lid. Draws clean water from the tank supply line and runs about 4 minutes, usually mid-morning when nobody is home.',
  'The camera is behind a shutter that only opens while the lid is up. It handles the bowl, seat, and the floor right around the base. Anything else, like a clog, it flags on the house panel.',
];

function place(inst: UnitInstance, x: number, zwall: number) {
  inst.object.position.set(x, 0, zwall);
  inst.object.rotation.y = Math.PI; // faces -z, into the room
  inst.object.updateMatrixWorld(true);
  return inst;
}

export const toiletHall: UnitDef = {
  id: 'toilet-arm',
  name: 'Toilet arm',
  room: 'hallbath',
  card: CARD,
  marker: [18.05, 1.0, 10.15],
  view: { pos: [17.45, 1.3, 8.95], look: [18.02, 0.55, 9.95] },
  schedule: [{ at: 10.5 }],
  create: () => place(makeToilet(), 18.05, 10.275),
};

export const toiletPrimary: UnitDef = {
  id: 'toilet-arm-primary',
  name: 'Toilet arm, primary bath',
  room: 'primarybath',
  card: CARD,
  marker: [25.55, 1.0, 10.15],
  view: { pos: [24.72, 1.35, 9.32], look: [25.5, 0.55, 10.0] },
  schedule: [{ at: 10.75 }],
  create: () => place(makeToilet(), 25.55, 10.275),
};
