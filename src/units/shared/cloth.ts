// A garment as one cloth surface: crumpled, spread flat, folded in half twice, all procedural so the
// arms can follow the moving fold edge.
import * as THREE from 'three';

const NU = 16;
const NV = 14;

export interface GarmentState {
  /** world center of the flat garment, on the surface it lies on */
  center: THREE.Vector3;
  yaw: number;
  w: number; // along local x
  d: number; // along local z
  crumple: number; // 0 flat .. 1 crumpled heap
  fold1: number; // 0..1, the +x half folds over onto the -x half
  fold2: number; // 0..1, the +z half folds over onto the -z half
  lift: number; // extra height while carried
  hang: number; // 0 lying .. 1 hanging from the cloth point (hu, hv)
  hu: number;
  hv: number;
}

export class Garment {
  readonly mesh: THREE.Mesh;
  readonly s: GarmentState;
  private geo: THREE.PlaneGeometry;
  private seed: number;

  constructor(mat: THREE.Material, w: number, d: number, seed = 1) {
    this.geo = new THREE.PlaneGeometry(1, 1, NU, NV);
    const m = (mat as THREE.MeshStandardMaterial).clone();
    m.side = THREE.DoubleSide;
    this.mesh = new THREE.Mesh(this.geo, m);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = true;
    this.seed = seed;
    this.s = { center: new THREE.Vector3(), yaw: 0, w, d, crumple: 1, fold1: 0, fold2: 0, lift: 0, hang: 0, hu: 0.5, hv: 0.5 };
  }

  /** world point of a cloth coordinate (u, v in 0..1), for the arms to follow */
  point(u: number, v: number, out = new THREE.Vector3()) {
    const { center, yaw, w, d, crumple, fold1, fold2, lift, hang, hu, hv } = this.s;
    let px = (u - 0.5) * w;
    let pz = (v - 0.5) * d;
    let py = 0.004;
    // first fold about local x = 0
    if (px > 0 && fold1 > 0) {
      const a = fold1 * Math.PI * 0.985;
      const r = px;
      px = Math.cos(a) * r;
      py = Math.sin(a) * r + 0.004 + 0.007 * fold1;
    }
    // second fold about local z = 0
    if (pz > 0 && fold2 > 0) {
      const a = fold2 * Math.PI * 0.985;
      const r = pz;
      const y0 = py;
      pz = Math.cos(a) * r - Math.sin(a) * (y0 - 0.004) * 0.2;
      py = Math.sin(a) * r + y0 + 0.008 * fold2;
    }
    if (crumple > 0) {
      const k = this.seed;
      const hx = Math.sin(u * 7.1 + k) * Math.cos(v * 5.3 + k * 2) * 0.5 + 0.5;
      const cx = (u - 0.5) * w * 0.42 + Math.sin(v * 9 + k) * 0.03;
      const cz = (v - 0.5) * d * 0.42 + Math.cos(u * 8 + k) * 0.03;
      const cy = 0.02 + hx * 0.09 * Math.min(1, Math.min(u, 1 - u, v, 1 - v) * 5);
      px += (cx - px) * crumple;
      pz += (cz - pz) * crumple;
      py += (cy - py) * crumple;
    }
    if (hang > 0) {
      // hanging from one point: cloth distance from that point becomes drop, with a little sway
      const du = (u - hu) * w;
      const dv = (v - hv) * d;
      const r = Math.hypot(du, dv);
      const k = this.seed;
      const sway = Math.min(1, r * 4) * 0.022;
      const hx = (hu - 0.5) * w + du * 0.16 + Math.sin(v * 6.3 + k) * sway;
      const hz = (hv - 0.5) * d + dv * 0.16 + Math.cos(u * 7.1 + k * 1.7) * sway;
      const hy = 0.004 - r * 0.88;
      px += (hx - px) * hang;
      pz += (hz - pz) * hang;
      py += (hy - py) * hang;
    }
    const c = Math.cos(yaw);
    const sn = Math.sin(yaw);
    return out.set(center.x + px * c + pz * sn, center.y + py + lift, center.z - px * sn + pz * c);
  }

  write() {
    const pos = this.geo.attributes.position as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    for (let j = 0; j <= NV; j++)
      for (let i = 0; i <= NU; i++) {
        this.point(i / NU, j / NV, v);
        pos.setXYZ(j * (NU + 1) + i, v.x, v.y, v.z);
      }
    pos.needsUpdate = true;
    this.geo.computeVertexNormals();
  }
}
