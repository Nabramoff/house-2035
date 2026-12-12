// House doors that units ask the house to operate: the sectional garage door and the door between the
// mudroom and the garage (an ordinary door with an ordinary automatic opener). Drawn once, shared.
import * as THREE from 'three';
import { makeMaterial } from '../../world/materials';
import { setDynamicBox } from '../../world/collision';
import { M, cyl, rbox } from './parts';

/** Box whose UVs are in metres, so tiled house textures keep their scale. */
export function metricBox(w: number, h: number, d: number, mat: THREE.Material) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  // face order: +x, -x, +y, -y, +z, -z; four vertices each
  const dims: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      uv.setXY(i, uv.getX(i) * dims[f][0], uv.getY(i) * dims[f][1]);
    }
  }
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

export interface HouseDoor {
  group: THREE.Group;
  u: number;
  set(u: number): void;
}

const GX0 = 0.85;
const GX1 = 6.15;
const GH = 2.2;
const GZ = 10.25; // centre of the panels, just inside the wall face
const R = 0.25; // track bend
const SECTIONS = 4;

function makeGarageDoor(): HouseDoor {
  const g = new THREE.Group();
  const cedar = makeMaterial('cedar', null, 'service');
  const steel = M.steel;
  const sh = GH / SECTIONS;
  const w = GX1 - GX0;
  const panels: THREE.Object3D[] = [];
  for (let i = 0; i < SECTIONS; i++) {
    const p = new THREE.Group();
    const face = metricBox(w, sh - 0.006, 0.04, cedar);
    p.add(face);
    // a thin shadow line between sections
    const seam = rbox(w - 0.02, 0.006, 0.042, 0.002, M.dark, 1);
    seam.position.y = -sh / 2 + 0.003;
    p.add(seam);
    g.add(p);
    panels.push(p);
  }
  const seal = rbox(w, 0.02, 0.05, 0.006, M.rubber, 1);
  panels[0].add(seal);
  seal.position.y = -sh / 2 - 0.004;
  // tracks: vertical beside the opening, bend, then horizontal under the ceiling
  for (const x of [GX0 - 0.03, GX1 + 0.03]) {
    const v = rbox(0.04, GH, 0.06, 0.004, steel, 1);
    v.position.set(x, GH / 2, GZ);
    g.add(v);
    const hz = rbox(0.04, 0.06, GH + 0.3, 0.004, steel, 1);
    hz.position.set(x, GH + R, GZ - R - (GH + 0.3) / 2);
    g.add(hz);
    const bend = new THREE.Mesh(new THREE.TorusGeometry(R, 0.022, 6, 12, Math.PI / 2), steel);
    bend.rotation.y = Math.PI / 2;
    bend.position.set(x, GH, GZ - R);
    g.add(bend);
  }
  const arc = (Math.PI / 2) * R;
  const at = (s: number, out: THREE.Vector3) => {
    if (s <= GH) return { pos: out.set(0, s, GZ), ang: 0 };
    if (s <= GH + arc) {
      const a = (s - GH) / R;
      return { pos: out.set(0, GH + Math.sin(a) * R, GZ - R + Math.cos(a) * R), ang: a };
    }
    return { pos: out.set(0, GH + R, GZ - R - (s - GH - arc)), ang: Math.PI / 2 };
  };
  const tmp = new THREE.Vector3();
  const door: HouseDoor = {
    group: g,
    u: 0,
    set(u: number) {
      door.u = u;
      const travel = GH + arc;
      panels.forEach((p, i) => {
        const r = at(i * sh + sh / 2 + u * travel, tmp);
        p.position.set((GX0 + GX1) / 2, r.pos.y, r.pos.z);
        p.rotation.x = -r.ang;
      });
    },
  };
  door.set(0);
  // the walker never leaves through the garage door
  setDynamicBox('garage_door', [0.9, 10.2, 6.1, 10.53]);
  return door;
}

const MX = 7.1; // mudroom face of the wall
const MZ_HINGE = 9.796;
const ML = 0.888;
const MH = 2.034;

function makeMudDoor(): HouseDoor {
  const g = new THREE.Group();
  const paint = makeMaterial('paint_door', null, 'service');
  const black = makeMaterial('black_metal', null, 'service');
  const pivot = new THREE.Group();
  pivot.position.set(MX, 0, MZ_HINGE);
  g.add(pivot);
  const slab = rbox(0.04, MH, ML, 0.003, paint, 2);
  slab.position.set(-0.02, 0.012 + MH / 2, -ML / 2);
  pivot.add(slab);
  for (const side of [-1, 1]) {
    const rose = cyl(0.026, 0.01, black, 'x', 24);
    rose.position.set(-0.02 + side * 0.025, 1.0, -ML + 0.065);
    pivot.add(rose);
    const lever = rbox(0.016, 0.018, 0.12, 0.006, black, 2);
    lever.position.set(-0.02 + side * 0.04, 1.0, -ML + 0.065 + 0.05);
    pivot.add(lever);
  }
  // the opener: a slim arm unit on the head of the door, mudroom side
  const opener = rbox(0.07, 0.07, 0.5, 0.012, makeMaterial('plastic_white', null, 'service'), 2);
  opener.position.set(MX + 0.04, 2.13, MZ_HINGE - 0.3);
  g.add(opener);
  const door: HouseDoor = {
    group: g,
    u: 0,
    set(u: number) {
      door.u = u;
      pivot.rotation.y = -u * 1.72;
      setDynamicBox('mud_door', u < 0.05 ? [6.9, 8.9, MX, 9.8] : null);
    },
  };
  door.set(0);
  return door;
}

let doors: { garage: HouseDoor; mud: HouseDoor } | null = null;
export function houseDoors() {
  if (!doors) doors = { garage: makeGarageDoor(), mud: makeMudDoor() };
  return doors;
}
