// The mobile base shared by the tidy, bin and laundry units: a low two-wheel chassis, a
// telescoping column, a head with a camera behind a shutter, and one or two of the standard arms.
import * as THREE from 'three';
import { Arm, type Joints } from './arm';
import { CameraModule, Gripper, M, StatusLight, cyl, ease, rbox } from './parts';
import type { Step } from './seq';

export interface MobileSpec {
  arms: 1 | 2;
  a1?: number;
  a2?: number;
  /** extra column travel above the collapsed height */
  lift?: number;
  tools?: (THREE.Object3D | undefined)[];
  toolLens?: number[];
  light: StatusLight;
  /** column position along the chassis, forward of center */
  colZ?: number;
}

export const ARM_STOWED: Joints = [Math.PI, 0, -Math.PI, Math.PI, 0];

export class MobileBase {
  readonly root = new THREE.Group(); // on the floor; position = (x, 0, z); rotation.y = heading
  readonly chassis = new THREE.Group();
  readonly column = new THREE.Group();
  readonly head = new THREE.Group();
  readonly arms: Arm[] = [];
  readonly grippers: Gripper[] = [];
  readonly cam: CameraModule;
  readonly wheels: THREE.Object3D[] = [];
  readonly lift: number;
  colU = 0; // 0 collapsed .. 1 fully raised
  private stages: THREE.Object3D[] = [];
  heading = 0;

  constructor(spec: MobileSpec) {
    this.lift = Math.min(spec.lift ?? 0.46, 0.46);
    const shell = M.shell;
    // chassis: rounded body, graphite bumper, wheels
    const body = rbox(0.4, 0.13, 0.36, 0.06, shell, 4);
    body.position.y = 0.095;
    const bumper = rbox(0.41, 0.04, 0.37, 0.062, M.shellGraphite, 4);
    bumper.position.y = 0.045;
    this.chassis.add(body, bumper);
    for (const side of [-1, 1]) {
      const w = cyl(0.045, 0.03, M.rubber, 'x', 28);
      w.position.set(side * 0.185, 0.045, 0.02);
      this.wheels.push(w);
      this.chassis.add(w);
      const hub = cyl(0.022, 0.032, M.ring, 'x', 20);
      hub.position.copy(w.position);
      this.chassis.add(hub);
    }
    const deck = rbox(0.28, 0.012, 0.24, 0.03, M.joint, 2);
    deck.position.set(0, 0.165, -0.02);
    this.chassis.add(deck);
    this.root.add(this.chassis);

    // telescoping column: three nested stages
    this.column.position.set(0, 0.17, spec.colZ ?? -0.04);
    this.chassis.add(this.column);
    const sizes = [0.13, 0.112, 0.094];
    let parent: THREE.Object3D = this.column;
    for (let i = 0; i < 3; i++) {
      const st = new THREE.Group();
      const s = sizes[i];
      const tube = rbox(s, 0.26, s * 0.8, 0.02, i === 0 ? shell : M.joint, 3);
      tube.position.y = 0.13;
      const ring = rbox(s + 0.004, 0.008, s * 0.8 + 0.004, 0.02, M.ring, 2);
      ring.position.y = 0.26;
      st.add(tube, ring);
      parent.add(st);
      this.stages.push(st);
      parent = st;
    }
    // head
    this.head.position.y = 0.26;
    parent.add(this.head);
    const headBody = rbox(0.22, 0.075, 0.14, 0.03, shell, 4);
    headBody.position.y = 0.04;
    this.head.add(headBody);
    const ring = spec.light.ring(0.06, 0.0035);
    ring.position.set(0, 0.079, 0);
    this.head.add(ring);
    this.cam = new CameraModule(1.1);
    this.cam.group.position.set(0, 0.045, 0.071);
    this.head.add(this.cam.group);

    // arms on the head's sides
    const n = spec.arms;
    for (let i = 0; i < n; i++) {
      const side = n === 1 ? 1 : i === 0 ? -1 : 1;
      const tool = spec.tools?.[i];
      let len = spec.toolLens?.[i] ?? 0.1;
      let grip: Gripper | undefined;
      let t: THREE.Object3D;
      if (tool) t = tool;
      else {
        grip = new Gripper(1.0);
        t = grip.group;
        len = 0.085;
        this.grippers.push(grip);
      }
      const arm = new Arm({ a1: spec.a1 ?? 0.34, a2: spec.a2 ?? 0.32, a3: 0.065, r: 0.019, tool: t, toolLen: len });
      arm.root.position.set(side * 0.13, 0.02, -0.01);
      this.head.add(arm.root);
      arm.setJoints(ARM_STOWED);
      this.arms.push(arm);
    }
    this.setColumn(0);
  }

  setColumn(u: number) {
    this.colU = u;
    // two moving stages, each sliding out of the one below it
    const e = (this.lift / 2) * u;
    this.stages[1].position.y = e;
    this.stages[2].position.y = e;
  }

  /** world position of the base center */
  get pos() {
    return this.root.position;
  }

  place(x: number, z: number, heading: number) {
    this.root.position.set(x, 0, z);
    this.heading = heading;
    this.root.rotation.y = heading;
    this.root.updateMatrixWorld(true);
  }

  spinWheels(dist: number) {
    for (const w of this.wheels) w.rotation.x += dist / 0.045;
  }
}

/** heading (rotation.y) that makes local +z face from a to b */
export const headingTo = (ax: number, az: number, bx: number, bz: number) => Math.atan2(bx - ax, bz - az);

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Turn in place to face a point. */
export function turnTo(b: MobileBase, x: number, z: number, speed = 1.1, label?: string): Step {
  let h0 = 0;
  let h1 = 0;
  const step: Step = {
    dur: 1,
    label,
    begin: () => {
      h0 = b.heading;
      h1 = h0 + wrap(headingTo(b.pos.x, b.pos.z, x, z) - h0);
      step.dur = Math.max(0.4, Math.abs(h1 - h0) / speed);
    },
    update: (u) => {
      const h = h0 + (h1 - h0) * ease.inOut(u);
      b.place(b.pos.x, b.pos.z, h);
    },
  };
  return step;
}

/** Drive along waypoints (plan x, z), turning smoothly; ends facing along the last segment unless face is given. */
export function drive(b: MobileBase, pts: [number, number][], speed = 0.42, label?: string, face?: number): Step {
  let curve: THREE.CatmullRomCurve3;
  let len = 1;
  let h0 = 0;
  let lastS = 0;
  const p = new THREE.Vector3();
  const tng = new THREE.Vector3();
  const step: Step = {
    dur: 1,
    label,
    begin: () => {
      const all = [new THREE.Vector3(b.pos.x, 0, b.pos.z), ...pts.map(([x, z]) => new THREE.Vector3(x, 0, z))];
      if (all.length === 2) all.splice(1, 0, all[0].clone().lerp(all[1], 0.5));
      curve = new THREE.CatmullRomCurve3(all, false, 'centripetal', 0.5);
      len = curve.getLength();
      step.dur = Math.max(0.8, len / speed + 0.8);
      h0 = b.heading;
      lastS = 0;
    },
    update: (u) => {
      const k = ease.inOut(u);
      curve.getPointAt(k, p);
      curve.getTangentAt(Math.min(0.999, Math.max(0.001, k)), tng);
      let h = Math.atan2(tng.x, tng.z);
      // ease into the path heading at the start and toward the final facing at the end
      const a = Math.min(1, u / 0.15);
      h = h0 + wrap(h - h0) * ease.inOut(a);
      if (face !== undefined && u > 0.8) h = h + wrap(face - h) * ease.inOut((u - 0.8) / 0.2);
      b.place(p.x, p.z, h);
      const s = k * len;
      b.spinWheels(s - lastS);
      lastS = s;
    },
  };
  return step;
}

/** Drive straight forward or back by a distance without turning. */
export function roll(b: MobileBase, dist: number, dur: number, label?: string): Step {
  let x0 = 0;
  let z0 = 0;
  let last = 0;
  return {
    dur,
    label,
    begin: () => {
      x0 = b.pos.x;
      z0 = b.pos.z;
      last = 0;
    },
    update: (u) => {
      const d = dist * ease.inOut(u);
      b.place(x0 + Math.sin(b.heading) * d, z0 + Math.cos(b.heading) * d, b.heading);
      b.spinWheels(d - last);
      last = d;
    },
  };
}

export function column(b: MobileBase, to: number, dur: number, label?: string, e: (u: number) => number = ease.inOut): Step {
  let from = 0;
  return {
    dur,
    label,
    begin: () => (from = b.colU),
    update: (u) => b.setColumn(from + (to - from) * e(u)),
  };
}
