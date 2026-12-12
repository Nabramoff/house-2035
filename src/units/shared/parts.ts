// Shared hardware for every unit: housing materials, joint modules, the status light, the camera
// module with its shutter, and the tool heads that fit the quick-change flange.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { addStatusLight } from './statusLight';

const ENV = 0.55;

function std(p: THREE.MeshStandardMaterialParameters) {
  const m = new THREE.MeshStandardMaterial(p);
  m.envMapIntensity = ENV;
  return m;
}
function phys(p: THREE.MeshPhysicalMaterialParameters) {
  const m = new THREE.MeshPhysicalMaterial(p);
  m.envMapIntensity = ENV;
  return m;
}

/** One palette for all units: matte warm white or graphite housings, champagne anodized rings. */
export const M = {
  shell: phys({ color: '#ece8e1', roughness: 0.5, clearcoat: 0.2, clearcoatRoughness: 0.45 }),
  shellGraphite: phys({ color: '#3b3c3e', roughness: 0.55, clearcoat: 0.15, clearcoatRoughness: 0.5 }),
  ring: std({ color: '#cdc6ba', metalness: 1, roughness: 0.32 }),
  joint: std({ color: '#d9d4cc', roughness: 0.42 }),
  dark: std({ color: '#222325', roughness: 0.6 }),
  rubber: std({ color: '#2a2a2b', roughness: 0.85 }),
  lens: phys({ color: '#060708', roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.03 }),
  steel: std({ color: '#b8b9bb', metalness: 1, roughness: 0.28 }),
  bristle: std({ color: '#6c6f72', roughness: 0.9 }),
  pad: std({ color: '#d6d3cb', roughness: 0.95 }),
  porcelain: phys({ color: '#f4f3ef', roughness: 0.12, clearcoat: 0.6, clearcoatRoughness: 0.08 }),
  water: phys({ color: '#dfe8ea', roughness: 0.02, transmission: 0, transparent: true, opacity: 0.55, clearcoat: 1 }),
};
for (const m of Object.values(M)) (m as THREE.Material).name = 'unit';

const geoCache = new Map<string, THREE.BufferGeometry>();
function cached(key: string, make: () => THREE.BufferGeometry) {
  let g = geoCache.get(key);
  if (!g) {
    g = make();
    geoCache.set(key, g);
  }
  return g;
}

export function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, shadows = true) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = shadows;
  m.receiveShadow = shadows;
  return m;
}

/** Texture coordinates projected from the box sides, in metres: wood and fabric then show the same
 *  grain size as on the baked house, whose materials are tiled per metre. */
function metricUV(g: THREE.BufferGeometry) {
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i));
    const ay = Math.abs(n.getY(i));
    const az = Math.abs(n.getZ(i));
    let u: number;
    let v: number;
    if (ax >= ay && ax >= az) [u, v] = [p.getZ(i), p.getY(i)];
    else if (ay >= az) [u, v] = [p.getX(i), p.getZ(i)];
    else [u, v] = [p.getX(i), p.getY(i)];
    uv[2 * i] = u;
    uv[2 * i + 1] = v;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/** Rounded box centred on its own origin. */
export function rbox(w: number, h: number, d: number, r: number, mat: THREE.Material, seg = 3) {
  const key = `rb${w.toFixed(4)}_${h.toFixed(4)}_${d.toFixed(4)}_${r.toFixed(4)}_${seg}`;
  return mesh(cached(key, () => metricUV(new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2, h / 2, d / 2)))), mat);
}

/** Cylinder along an axis, centred on its origin. */
export function cyl(r: number, len: number, mat: THREE.Material, axis: 'x' | 'y' | 'z' = 'y', seg = 32, r2?: number) {
  const key = `cy${r}_${len}_${seg}_${r2 ?? r}`;
  const m = mesh(cached(key, () => new THREE.CylinderGeometry(r2 ?? r, r, len, seg)), mat);
  if (axis === 'x') m.rotation.z = Math.PI / 2;
  if (axis === 'z') m.rotation.x = Math.PI / 2;
  return m;
}

/** Capsule-like link from the origin along +z, length len. */
export function link(r: number, len: number, mat: THREE.Material) {
  const key = `ln${r}_${len}`;
  const g = cached(key, () => {
    const c = new THREE.CapsuleGeometry(r, Math.max(0.001, len), 6, 24);
    c.rotateX(Math.PI / 2);
    c.translate(0, 0, len / 2);
    return c;
  });
  return mesh(g, mat);
}

/** Joint module: a short drum across the x axis with anodized rings at both faces. */
export function jointModule(r: number, w: number) {
  const g = new THREE.Group();
  g.add(cyl(r, w, M.joint, 'x', 40));
  for (const s of [-1, 1]) {
    const ring = cyl(r * 1.02, w * 0.12, M.ring, 'x', 40);
    ring.position.x = (s * w) / 2;
    g.add(ring);
    const cap = cyl(r * 0.55, 0.003, M.shell, 'x', 32);
    cap.position.x = s * (w / 2 + 0.0035);
    g.add(cap);
  }
  return g;
}

// ---- status light ---------------------------------------------------------------------------
/** The one light every unit shares: a thin warm bar or ring that is lit only while sensors are live. */
export class StatusLight {
  readonly meshes: THREE.Mesh[] = [];
  readonly mat: THREE.MeshStandardMaterial;
  level = 0;
  target = 0;
  private undo: (() => void)[] = [];
  constructor() {
    this.mat = new THREE.MeshStandardMaterial({ color: '#57504a', roughness: 0.35, emissive: new THREE.Color('#ffb46e') });
    this.mat.emissiveIntensity = 0;
    this.mat.name = 'status';
  }
  bar(len: number, axis: 'x' | 'z' = 'x', thick = 0.004) {
    const g = new THREE.CapsuleGeometry(thick, len, 4, 12);
    if (axis === 'x') g.rotateZ(Math.PI / 2);
    else g.rotateX(Math.PI / 2);
    return this.add(new THREE.Mesh(g, this.mat));
  }
  ring(r: number, thick = 0.004) {
    return this.add(new THREE.Mesh(new THREE.TorusGeometry(r, thick, 10, 96), this.mat));
  }
  private add(m: THREE.Mesh) {
    m.layers.enable(11);
    this.meshes.push(m);
    this.undo.push(addStatusLight(m));
    return m;
  }
  set(on: boolean) {
    this.target = on ? 1 : 0;
  }
  get on() {
    return this.target > 0;
  }
  update(dt: number) {
    const k = 1 - Math.exp(-dt / 0.12);
    this.level += (this.target - this.level) * k;
    if (Math.abs(this.target - this.level) < 0.002) this.level = this.target;
    this.mat.emissiveIntensity = this.level * 2.4;
    this.mat.color.setRGB(0.34 + this.level * 0.5, 0.31 + this.level * 0.35, 0.29 + this.level * 0.2);
  }
  dispose() {
    this.undo.forEach((f) => f());
  }
}

// ---- camera module with shutter ------------------------------------------------------------------
/** Camera + depth sensor behind a sliding shutter. Faces +z of its group. Closed = covered. */
export class CameraModule {
  readonly group = new THREE.Group();
  readonly shutter: THREE.Mesh;
  open = 0;
  private w: number;
  constructor(scale = 1, shellMat: THREE.Material = M.shell) {
    const s = scale;
    this.w = 0.03 * s;
    const bezel = rbox(0.05 * s, 0.024 * s, 0.006 * s, 0.003 * s, M.dark);
    this.group.add(bezel);
    const lens = cyl(0.0065 * s, 0.003 * s, M.lens, 'z', 32);
    lens.position.set(-0.009 * s, 0, 0.0035 * s);
    this.group.add(lens);
    const lensRing = new THREE.Mesh(new THREE.TorusGeometry(0.0072 * s, 0.0011 * s, 8, 32), M.ring);
    lensRing.position.copy(lens.position);
    lensRing.position.z += 0.0015 * s;
    this.group.add(lensRing);
    for (const dx of [0.009, 0.017]) {
      const d = cyl(0.0028 * s, 0.003 * s, M.lens, 'z', 20);
      d.position.set(dx * s, 0, 0.0035 * s);
      this.group.add(d);
    }
    this.shutter = rbox(0.026 * s, 0.021 * s, 0.0025 * s, 0.002 * s, shellMat);
    this.shutter.position.set(-0.009 * s, 0, 0.0062 * s);
    this.group.add(this.shutter);
    this.setOpen(0);
  }
  setOpen(u: number) {
    this.open = u;
    // slides sideways off the lens, uncovering the camera and depth sensor
    this.shutter.position.x = -0.009 * (this.w / 0.03) - u * 0.03 * (this.w / 0.03);
    this.shutter.visible = u < 0.999;
  }
}

// ---- tool heads ----------------------------------------------------------------------------------
export type ToolKind = 'gripper' | 'brushpad' | 'sponge' | 'paddle' | 'plug' | 'none';

/** Gripper with two parallel fingers. open: 0 closed .. 1 fully open. Built along +z from the flange. */
export class Gripper {
  readonly group = new THREE.Group();
  private fingers: THREE.Object3D[] = [];
  readonly length: number;
  constructor(scale = 1) {
    const s = scale;
    const palm = rbox(0.06 * s, 0.03 * s, 0.035 * s, 0.006 * s, M.shell);
    palm.position.z = 0.0175 * s;
    this.group.add(palm);
    for (const side of [-1, 1]) {
      const f = new THREE.Group();
      const body = rbox(0.012 * s, 0.022 * s, 0.06 * s, 0.003 * s, M.dark);
      body.position.z = 0.03 * s;
      const tip = rbox(0.006 * s, 0.024 * s, 0.03 * s, 0.002 * s, M.rubber);
      tip.position.set(-side * 0.006 * s, 0, 0.045 * s);
      f.add(body, tip);
      f.position.z = 0.033 * s;
      f.userData.side = side;
      this.fingers.push(f);
      this.group.add(f);
    }
    this.length = 0.095 * s;
    this.set(0.5);
  }
  openness = 0.5;
  set(open: number) {
    this.openness = open;
    for (const f of this.fingers) f.position.x = f.userData.side * (0.008 + 0.022 * open);
  }
}

/** Toilet tool: soft brush on one face, wiping pad on the other, spray nozzle along the axis. */
export function brushPad(scale = 1) {
  const s = scale;
  const g = new THREE.Group();
  const neck = cyl(0.012 * s, 0.05 * s, M.shell, 'z', 24);
  neck.position.z = 0.025 * s;
  g.add(neck);
  const head = rbox(0.05 * s, 0.03 * s, 0.07 * s, 0.01 * s, M.shell);
  head.position.z = 0.08 * s;
  g.add(head);
  // brush faces -y (down when the wrist is level), pad faces +y
  const bristles = rbox(0.046 * s, 0.03 * s, 0.075 * s, 0.012 * s, M.bristle, 4);
  bristles.position.set(0, -0.026 * s, 0.08 * s);
  g.add(bristles);
  const pad = rbox(0.046 * s, 0.012 * s, 0.07 * s, 0.005 * s, M.pad);
  pad.position.set(0, 0.02 * s, 0.08 * s);
  g.add(pad);
  const nozzle = cyl(0.004 * s, 0.014 * s, M.steel, 'z', 12);
  nozzle.position.z = 0.122 * s;
  g.add(nozzle);
  g.userData.length = 0.13 * s;
  return g;
}

/** Folding paddles for laundry: two flat plates that hinge out from the flange. */
export function paddles(scale = 1) {
  const s = scale;
  const g = new THREE.Group();
  const hub = rbox(0.05 * s, 0.02 * s, 0.03 * s, 0.006 * s, M.shell);
  hub.position.z = 0.015 * s;
  g.add(hub);
  const blade = rbox(0.16 * s, 0.006 * s, 0.2 * s, 0.003 * s, M.shell);
  blade.position.z = 0.13 * s;
  g.add(blade);
  g.userData.length = 0.23 * s;
  return g;
}

export const ease = {
  inOut: (t: number) => t * t * t * (t * (t * 6 - 15) + 10),
  out: (t: number) => 1 - Math.pow(1 - t, 3),
  in: (t: number) => t * t * t,
  linear: (t: number) => t,
};
