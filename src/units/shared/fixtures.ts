// Ordinary household things the units work with: a dishwasher, a drawer, dishes, appliance doors.
// They are drawn here (not baked) because they move.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { makeMaterial } from '../../world/materials';
import { cyl, mesh, rbox } from './parts';

const std = (p: THREE.MeshStandardMaterialParameters) => {
  const m = new THREE.MeshStandardMaterial(p);
  m.envMapIntensity = 0.55;
  return m;
};
const phys = (p: THREE.MeshPhysicalMaterialParameters) => {
  const m = new THREE.MeshPhysicalMaterial(p);
  m.envMapIntensity = 0.55;
  return m;
};

/** House materials for parts that sit next to baked surfaces of the same finish. */
export const H = {
  cab: () => makeMaterial('cab_paint', null, 'great'),
  brass: () => makeMaterial('brass', null, 'great'),
  oak: () => makeMaterial('oak', null, 'great'),
  walnut: () => makeMaterial('walnut', null, 'great'),
};

export const F = {
  stainless: std({ color: '#c3c4c4', metalness: 0.9, roughness: 0.34 }),
  tub: std({ color: '#9fa2a3', metalness: 0.85, roughness: 0.42 }),
  wire: std({ color: '#d4d6d6', roughness: 0.38, metalness: 0.2 }),
  rackGray: std({ color: '#8d9192', roughness: 0.5 }),
  ceramic: phys({ color: '#f1efe9', roughness: 0.28, clearcoat: 0.5, clearcoatRoughness: 0.12 }),
  stoneware: phys({ color: '#b9ab98', roughness: 0.45, clearcoat: 0.3, clearcoatRoughness: 0.3 }),
  glass: phys({ color: '#e9eeee', roughness: 0.05, transparent: true, opacity: 0.32, clearcoat: 1, depthWrite: false }),
  residue: std({ color: '#8a6a45', roughness: 0.8 }),
  darkPlastic: std({ color: '#2b2b2c', roughness: 0.6 }),
  whitePlastic: std({ color: '#efeeea', roughness: 0.45 }),
  liner: std({ color: '#f3f3f1', roughness: 0.4 }),
  gasket: std({ color: '#3a3b3c', roughness: 0.8 }),
  water: phys({ color: '#e8f0f2', roughness: 0.02, transparent: true, opacity: 0.38, clearcoat: 1, depthWrite: false }),
};

// ---- dishes -----------------------------------------------------------------------------------
function lathe(profile: [number, number][], mat: THREE.Material, seg = 40) {
  const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg);
  return mesh(g, mat);
}

/** Dinner plate, 27 cm, centered on its foot. */
export function plate(dirty = false) {
  const g = new THREE.Group();
  g.add(
    lathe(
      [
        [0, 0.004],
        [0.06, 0.004],
        [0.062, 0.0],
        [0.068, 0.0],
        [0.075, 0.006],
        [0.112, 0.012],
        [0.135, 0.02],
        [0.136, 0.023],
        [0.131, 0.023],
        [0.11, 0.016],
        [0.074, 0.01],
        [0, 0.009],
      ],
      F.ceramic,
      48,
    ),
  );
  if (dirty) {
    const r = mesh(new THREE.CircleGeometry(0.045, 20), F.residue);
    r.rotation.x = -Math.PI / 2;
    r.position.set(0.02, 0.0105, -0.015);
    r.scale.set(1, 0.7, 1);
    r.name = 'residue';
    g.add(r);
  }
  return g;
}

export function bowl() {
  return lathe(
    [
      [0, 0.0],
      [0.035, 0.0],
      [0.04, 0.006],
      [0.07, 0.03],
      [0.082, 0.062],
      [0.078, 0.062],
      [0.066, 0.032],
      [0.036, 0.009],
      [0, 0.008],
    ],
    F.ceramic,
  );
}

export function glass() {
  return lathe(
    [
      [0, 0.0],
      [0.03, 0.0],
      [0.033, 0.004],
      [0.037, 0.11],
      [0.035, 0.11],
      [0.031, 0.008],
      [0, 0.008],
    ],
    F.glass,
    28,
  );
}

export function mug() {
  const g = new THREE.Group();
  g.add(
    lathe(
      [
        [0, 0],
        [0.038, 0],
        [0.041, 0.004],
        [0.042, 0.092],
        [0.038, 0.092],
        [0.037, 0.008],
        [0, 0.008],
      ],
      F.stoneware,
      32,
    ),
  );
  const h = mesh(new THREE.TorusGeometry(0.026, 0.0065, 10, 20, Math.PI * 1.25), F.stoneware);
  h.rotation.z = -Math.PI * 0.625;
  h.position.set(0.044, 0.048, 0);
  g.add(h);
  return g;
}

// ---- dishwasher -------------------------------------------------------------------------------
/** Wire rack: frame, posts and tines merged into one mesh. Origin at the rack's bottom center. */
function rackMesh(w: number, d: number, h: number, tinesAlong: 'z' | 'x' | 'none') {
  const parts: THREE.BufferGeometry[] = [];
  const bar = (a: THREE.Vector3, b: THREE.Vector3, r = 0.0022) => {
    const len = a.distanceTo(b);
    const g = new THREE.CylinderGeometry(r, r, len, 6, 1, true);
    const m = new THREE.Matrix4().lookAt(a, b, new THREE.Vector3(0, 1, 0.0001));
    g.rotateX(Math.PI / 2);
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromRotationMatrix(m)));
    g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    parts.push(g);
  };
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const hw = w / 2;
  const hd = d / 2;
  for (const y of [0, h]) {
    bar(v(-hw, y, -hd), v(hw, y, -hd), 0.003);
    bar(v(-hw, y, hd), v(hw, y, hd), 0.003);
    bar(v(-hw, y, -hd), v(-hw, y, hd), 0.003);
    bar(v(hw, y, -hd), v(hw, y, hd), 0.003);
  }
  for (const x of [-hw, hw]) for (const z of [-hd, hd]) bar(v(x, 0, z), v(x, h, z), 0.003);
  // floor grid
  for (let x = -hw + 0.04; x < hw; x += 0.045) bar(v(x, 0, -hd), v(x, 0, hd));
  for (let z = -hd + 0.06; z < hd; z += 0.08) bar(v(-hw, 0, z), v(hw, 0, z));
  // side walls
  for (let z = -hd + 0.05; z < hd; z += 0.05) {
    bar(v(-hw, 0, z), v(-hw, h, z), 0.0018);
    bar(v(hw, 0, z), v(hw, h, z), 0.0018);
  }
  for (let x = -hw + 0.05; x < hw; x += 0.05) {
    bar(v(x, 0, -hd), v(x, h, -hd), 0.0018);
    bar(v(x, 0, hd), v(x, h, hd), 0.0018);
  }
  if (tinesAlong === 'z') {
    for (const x of [-0.17, -0.12, 0.12, 0.17]) for (let z = -hd + 0.04; z < hd - 0.02; z += 0.045) bar(v(x, 0, z), v(x, 0.09, z + 0.012), 0.0017);
  }
  const g = mergeGeometries(parts.map((p) => p.toNonIndexed()));
  parts.forEach((p) => p.dispose());
  const m = mesh(g, F.wire);
  m.castShadow = false;
  return m;
}

export interface Dishwasher {
  root: THREE.Group;
  door: THREE.Group;
  bottomRack: THREE.Group;
  topRack: THREE.Group;
  setDoor(t: number): void; // 0 closed .. 1 fully open (horizontal)
  setBottom(t: number): void; // 0 in .. 1 rolled out onto the door
  setTop(t: number): void;
  doorT: number;
  bottomT: number;
  topT: number;
  /** door handle bar center, local */
  handle: THREE.Vector3;
}

/**
 * Standard 60 cm dishwasher. Local frame: origin at floor level on the cabinet front plane, centered
 * across the opening; +z points into the room.
 */
export function dishwasher(): Dishwasher {
  const root = new THREE.Group();
  const W = 0.594;
  // tub, only seen with the door open
  const tubParts: [number, number, number, number, number, number][] = [
    [0.012, 0.73, 0.58, -0.285, 0.475, -0.31],
    [0.012, 0.73, 0.58, 0.285, 0.475, -0.31],
    [0.57, 0.73, 0.012, 0, 0.475, -0.6],
    [0.57, 0.012, 0.58, 0, 0.84, -0.31],
    [0.57, 0.012, 0.58, 0, 0.11, -0.31],
  ];
  for (const [w, h, d, x, y, z] of tubParts) {
    const b = rbox(w, h, d, 0.004, F.tub, 1);
    b.position.set(x, y, z);
    b.castShadow = false;
    root.add(b);
  }
  // spray arm and filter
  const spray = rbox(0.42, 0.012, 0.03, 0.006, F.rackGray, 1);
  spray.position.set(0, 0.135, -0.3);
  root.add(spray);
  // rails on the tub walls
  for (const x of [-0.272, 0.272]) {
    for (const y of [0.155, 0.47]) {
      const r = rbox(0.012, 0.01, 0.56, 0.003, F.rackGray, 1);
      r.position.set(x, y, -0.32);
      root.add(r);
    }
  }

  // door, hinged at the bottom front edge
  const door = new THREE.Group();
  door.position.set(0, 0.1, 0.0);
  const front = rbox(W, 0.775, 0.05, 0.004, F.stainless);
  front.position.set(0, 0.3875, 0.026);
  const strip = rbox(W - 0.004, 0.02, 0.05, 0.003, F.darkPlastic, 1);
  strip.position.set(0, 0.77, 0.026);
  const liner = rbox(W - 0.06, 0.7, 0.008, 0.003, F.tub, 1);
  liner.position.set(0, 0.38, -0.002);
  const cup = rbox(0.12, 0.08, 0.012, 0.004, F.rackGray, 1);
  cup.position.set(0.1, 0.42, -0.008);
  const handle = cyl(0.008, 0.42, F.stainless, 'x', 16);
  handle.position.set(0, 0.69, 0.078);
  door.add(front, strip, liner, cup, handle);
  for (const x of [-0.2, 0.2]) {
    const s = cyl(0.006, 0.03, F.stainless, 'z', 10);
    s.position.set(x, 0.69, 0.062);
    door.add(s);
  }
  root.add(door);

  const bottomRack = new THREE.Group();
  bottomRack.add(rackMesh(0.53, 0.5, 0.12, 'z'));
  for (const x of [-0.27, 0.27])
    for (const z of [-0.2, 0.2]) {
      const w = cyl(0.016, 0.01, F.rackGray, 'x', 14);
      w.position.set(x, 0.0, z);
      bottomRack.add(w);
    }
  root.add(bottomRack);
  const topRack = new THREE.Group();
  topRack.add(rackMesh(0.52, 0.48, 0.1, 'none'));
  root.add(topRack);

  const api: Dishwasher = {
    root,
    door,
    bottomRack,
    topRack,
    doorT: 0,
    bottomT: 0,
    topT: 0,
    handle: new THREE.Vector3(0, 0.79, 0.078),
    setDoor(t) {
      api.doorT = t;
      door.rotation.x = (t * Math.PI) / 2;
    },
    setBottom(t) {
      api.bottomT = t;
      bottomRack.position.set(0, 0.165, -0.32 + 0.5 * t);
    },
    setTop(t) {
      api.topT = t;
      topRack.position.set(0, 0.49, -0.32 + 0.4 * t);
    },
  };
  api.setDoor(0);
  api.setBottom(0);
  api.setTop(0);
  return api;
}

// ---- cabinet fronts ----------------------------------------------------------------------------
/** Stiles and rails of a Shaker front, w by h, 6 mm proud of the face it sits on (local z = 0 is that
 * face). Same proportions as the baked cabinetry (blender/hf/furniture.py shaker_frame). */
export function shakerFrame(w: number, h: number, mat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const f = Math.min(w, h) > 0.3 ? 0.055 : 0.04;
  if (w < 2.5 * f || h < 2.5 * f) return g;
  const d = 0.006;
  const strips: [number, number, number, number][] = [
    [f, h, -w / 2 + f / 2, 0],
    [f, h, w / 2 - f / 2, 0],
    [w - 2 * f, f, 0, -h / 2 + f / 2],
    [w - 2 * f, f, 0, h / 2 - f / 2],
  ];
  for (const [sw, sh, x, y] of strips) {
    const m = rbox(sw, sh, d, 0.0015, mat, 1);
    m.position.set(x, y, d / 2);
    g.add(m);
  }
  return g;
}

// ---- drawer ------------------------------------------------------------------------------------
export interface Drawer {
  root: THREE.Group;
  box: THREE.Group;
  set(t: number): void;
  t: number;
  /** inside floor center, in the box frame */
  floor: THREE.Vector3;
}

/** A painted drawer front with a brass pull and the box behind it. Local frame like the dishwasher. */
export function drawer(w: number, h: number, depth = 0.5, travel = 0.42): Drawer {
  const root = new THREE.Group();
  const box = new THREE.Group();
  const front = rbox(w, h, 0.019, 0.0025, H.cab(), 2);
  front.position.set(0, h / 2, 0.0095);
  const frame = shakerFrame(w, h, H.cab());
  frame.position.set(0, h / 2, 0.019);
  const pull = rbox(Math.min(0.18, w * 0.35), 0.012, 0.022, 0.004, H.brass(), 2);
  pull.position.set(0, h / 2, 0.03);
  box.add(front, frame, pull);
  const t = 0.012;
  const inner = H.oak();
  const sides: [number, number, number, number, number, number][] = [
    [t, h - 0.05, depth, -w / 2 + 0.03, (h - 0.05) / 2 + 0.02, -depth / 2],
    [t, h - 0.05, depth, w / 2 - 0.03, (h - 0.05) / 2 + 0.02, -depth / 2],
    [w - 0.06, h - 0.05, t, 0, (h - 0.05) / 2 + 0.02, -depth + t / 2],
    [w - 0.06, t, depth, 0, 0.02, -depth / 2],
  ];
  for (const [sw, sh, sd, x, y, z] of sides) {
    const b = rbox(sw, sh, sd, 0.002, inner, 1);
    b.position.set(x, y, z);
    b.castShadow = false;
    box.add(b);
  }
  root.add(box);
  const api: Drawer = {
    root,
    box,
    t: 0,
    floor: new THREE.Vector3(0, 0.026, -depth / 2),
    set(v) {
      api.t = v;
      box.position.z = travel * v;
    },
  };
  return api;
}

// ---- water stream ------------------------------------------------------------------------------
export function stream(len: number) {
  const g = new THREE.CylinderGeometry(0.0045, 0.006, len, 10, 1, true);
  g.translate(0, -len / 2, 0);
  const m = mesh(g, F.water, false);
  m.renderOrder = 3;
  return m;
}
