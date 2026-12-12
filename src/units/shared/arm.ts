// The home arm: base yaw, shoulder, elbow and wrist pitch, wrist roll, quick-change flange.
// Links are offset sideways at each pitch joint so the arm folds flat into a Z.
// IK is analytic: tool tip position plus the tool's pitch in the arm plane and its roll.
import * as THREE from 'three';
import { CameraModule, M, cyl, jointModule, link, rbox } from './parts';

export type Joints = [number, number, number, number, number]; // yaw, shoulder, elbow, wrist pitch, roll

export interface ArmSpec {
  a1: number; // shoulder to elbow
  a2: number; // elbow to wrist
  a3: number; // wrist joint to flange face
  sh?: number; // shoulder height above the base plate
  r?: number; // upper link radius
  tool?: THREE.Object3D;
  toolLen?: number;
  shell?: THREE.Material;
}

export interface CartKey {
  p: THREE.Vector3; // tool tip, world space
  phi: number; // tool pitch, radians, 0 = level, -PI/2 = pointing down
  roll?: number;
}

const tmp = new THREE.Vector3();

export class Arm {
  /** count of IK requests that were out of reach (checked in development) */
  static misses = 0;
  static lastMiss: number[] = [];
  readonly root = new THREE.Group();
  readonly yawG = new THREE.Group();
  readonly shoulderG = new THREE.Group();
  readonly elbowG = new THREE.Group();
  readonly wristG = new THREE.Group();
  readonly rollG = new THREE.Group();
  readonly toolMount = new THREE.Group();
  readonly tip = new THREE.Object3D();
  readonly cam: CameraModule;
  readonly a1: number;
  readonly a2: number;
  readonly a3: number;
  readonly sh: number;
  readonly off: number;
  toolLen: number;
  q: Joints = [0, 0, 0, 0, 0];

  constructor(spec: ArmSpec) {
    const r = spec.r ?? 0.026;
    const shell = spec.shell ?? M.shell;
    this.a1 = spec.a1;
    this.a2 = spec.a2;
    this.a3 = spec.a3;
    this.sh = spec.sh ?? r * 2.2;
    this.off = r * 2.25;
    this.toolLen = spec.toolLen ?? 0.1;
    const s = r / 0.026;

    // base: plate, yaw drum with a ring
    const plate = cyl(r * 2.2, r * 0.5, M.joint, 'y', 48);
    plate.position.y = r * 0.25;
    this.root.add(plate);
    const plateRing = cyl(r * 2.24, r * 0.12, M.ring, 'y', 48);
    plateRing.position.y = r * 0.5;
    this.root.add(plateRing);
    this.root.add(this.yawG);
    const yawDrum = cyl(r * 1.6, this.sh - r * 0.5, shell, 'y', 40);
    yawDrum.position.y = r * 0.5 + (this.sh - r * 0.5) / 2;
    this.yawG.add(yawDrum);

    // shoulder
    this.shoulderG.position.set(0, this.sh, 0);
    this.yawG.add(this.shoulderG);
    const shJ = jointModule(r * 1.35, r * 2.0);
    this.shoulderG.add(shJ);
    this.shoulderG.add(link(r, this.a1, shell));

    // elbow, offset sideways
    this.elbowG.position.set(this.off, 0, this.a1);
    this.shoulderG.add(this.elbowG);
    const elJ = jointModule(r * 1.15, this.off + r * 1.6);
    elJ.position.x = -this.off / 2;
    this.elbowG.add(elJ);
    this.elbowG.add(link(r * 0.85, this.a2, shell));

    // wrist pitch, offset again
    this.wristG.position.set(this.off * 0.9, 0, this.a2);
    this.elbowG.add(this.wristG);
    const wrJ = jointModule(r * 0.95, this.off * 0.9 + r * 1.4);
    wrJ.position.x = (-this.off * 0.9) / 2;
    this.wristG.add(wrJ);

    // wrist roll housing with the camera, then the flange
    this.wristG.add(this.rollG);
    const house = rbox(r * 1.9, r * 1.7, this.a3 - r * 0.4, r * 0.5, shell);
    house.position.z = (this.a3 - r * 0.4) / 2 + r * 0.2;
    this.rollG.add(house);
    this.cam = new CameraModule(0.85 * s);
    this.cam.group.position.set(0, r * 0.85 + 0.001, this.a3 * 0.62);
    this.cam.group.rotation.x = -Math.PI / 2 + 0.35; // on top, tilted forward along the tool
    this.cam.group.rotation.z = 0;
    this.rollG.add(this.cam.group);
    const flange = cyl(r * 0.82, r * 0.25, M.ring, 'z', 40);
    flange.position.z = this.a3 - r * 0.125;
    this.rollG.add(flange);
    this.toolMount.position.z = this.a3;
    this.rollG.add(this.toolMount);
    if (spec.tool) this.setTool(spec.tool, spec.toolLen ?? 0.1);
    this.setJoints(this.q);
  }

  setTool(tool: THREE.Object3D, len: number) {
    this.toolMount.clear();
    this.toolMount.add(tool);
    this.toolLen = len;
    this.tip.position.set(0, 0, len);
    this.toolMount.add(this.tip);
  }

  setJoints(q: Joints) {
    this.q = [q[0], q[1], q[2], q[3], q[4]];
    this.yawG.rotation.y = q[0];
    this.shoulderG.rotation.x = -q[1];
    this.elbowG.rotation.x = -q[2];
    this.wristG.rotation.x = -q[3];
    this.rollG.rotation.z = q[4];
  }

  /** Tool lateral offset from the yaw axis (sum of the joint offsets). */
  get lateral() {
    return this.off * 1.9;
  }

  /** Solve for a tool tip position (world) with tool pitch phi and roll. Returns null if out of reach. */
  solve(k: CartKey, elbowUp = true): Joints | null {
    this.root.updateWorldMatrix(true, false);
    const p = this.root.worldToLocal(tmp.copy(k.p));
    const d = this.lateral;
    const rho = Math.hypot(p.x, p.z);
    if (rho < d + 1e-4) {
      Arm.misses++;
      return null;
    }
    const yaw = Math.atan2(p.x, p.z) - Math.asin(d / rho);
    const rr = Math.sqrt(rho * rho - d * d);
    const h = p.y - this.sh;
    const L = this.a3 + this.toolLen;
    const wx = rr - L * Math.cos(k.phi);
    const wy = h - L * Math.sin(k.phi);
    const a1 = this.a1;
    const a2 = this.a2;
    let D = Math.hypot(wx, wy);
    const reach = a1 + a2;
    let ok = true;
    if (D > reach * 0.999) {
      D = reach * 0.999;
      ok = false;
    }
    const minD = Math.abs(a1 - a2) * 1.01 + 1e-3;
    if (D < minD) D = minD;
    const c = THREE.MathUtils.clamp((D * D - a1 * a1 - a2 * a2) / (2 * a1 * a2), -1, 1);
    const q2 = (elbowUp ? -1 : 1) * Math.acos(c);
    const ang = Math.atan2(wy, wx);
    const q1 = ang - Math.atan2(a2 * Math.sin(q2), a1 + a2 * Math.cos(q2));
    const q3 = k.phi - q1 - q2;
    if (!ok) {
      Arm.misses++;
      Arm.lastMiss = [...k.p.toArray().map((v) => +v.toFixed(3)), +k.phi.toFixed(2), +D.toFixed(3), +reach.toFixed(3)];
      return null;
    }
    return [yaw, q1, q2, q3, k.roll ?? 0];
  }

  /** Current tool tip in world space. */
  tipWorld(out = new THREE.Vector3()) {
    this.tip.updateWorldMatrix(true, false);
    return this.tip.getWorldPosition(out);
  }

  get phi() {
    return this.q[1] + this.q[2] + this.q[3];
  }

  /** Point the wrist camera at a world point without moving the tool tip much: used for "looking" pauses. */
  grab(obj: THREE.Object3D) {
    this.tip.attach(obj);
  }
  release(obj: THREE.Object3D, parent: THREE.Object3D) {
    parent.attach(obj);
  }
}

export const lerpJoints = (a: Joints, b: Joints, t: number): Joints =>
  a.map((v, i) => v + (b[i] - v) * t) as Joints;
