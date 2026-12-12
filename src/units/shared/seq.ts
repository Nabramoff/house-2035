// Scripted cycles. A cycle is a flat list of steps played one after another; par() runs several
// at once. Steps capture their start state when they begin, so any step can follow any other.
import * as THREE from 'three';
import { Arm, type CartKey, type Joints, lerpJoints } from './arm';
import { ease } from './parts';
import type { UnitStatus } from '../../state/store';

export interface Step {
  dur: number;
  label?: string;
  status?: UnitStatus;
  begin?: () => void;
  update?: (u: number) => void;
  end?: () => void;
}

export class Player {
  private steps: Step[] = [];
  private i = 0;
  private t = 0;
  private started = false;
  playing = false;
  onLabel?: (label: string) => void;
  onStatus?: (s: UnitStatus) => void;
  onDone?: () => void;

  play(steps: Step[]) {
    this.steps = steps;
    this.i = 0;
    this.t = 0;
    this.started = false;
    this.playing = steps.length > 0;
  }

  stop() {
    this.playing = false;
    this.steps = [];
  }

  tick(dt: number) {
    let budget = dt;
    let guard = 0;
    while (this.playing && guard++ < 64) {
      const s = this.steps[this.i];
      if (!s) {
        this.playing = false;
        this.onDone?.();
        return;
      }
      if (!this.started) {
        this.started = true;
        this.t = 0;
        if (s.label) this.onLabel?.(s.label);
        if (s.status) this.onStatus?.(s.status);
        s.begin?.();
      }
      const left = s.dur - this.t;
      if (budget < left) {
        this.t += budget;
        s.update?.(s.dur > 0 ? this.t / s.dur : 1);
        return;
      }
      budget -= Math.max(0, left);
      s.update?.(1);
      s.end?.();
      this.i++;
      this.started = false;
    }
  }
}

// ---- step builders -------------------------------------------------------------------------------
export const wait = (dur: number, label?: string): Step => ({ dur, label });
export const call = (fn: () => void, label?: string, status?: UnitStatus): Step => ({ dur: 0, begin: fn, label, status });
export const status = (s: UnitStatus, label?: string): Step => ({ dur: 0, status: s, label });

/** Run steps side by side; the group lasts as long as its longest member. */
export function par(...steps: Step[]): Step {
  const dur = Math.max(0, ...steps.map((s) => s.dur));
  const done = new Set<Step>();
  return {
    dur,
    begin: () => {
      done.clear();
      steps.forEach((s) => s.begin?.());
    },
    update: (u) => {
      const t = u * dur;
      for (const s of steps) {
        if (done.has(s)) continue;
        const k = s.dur > 0 ? Math.min(1, t / s.dur) : 1;
        s.update?.(k);
        if (k >= 1) {
          s.end?.();
          done.add(s);
        }
      }
    },
    end: () => {
      for (const s of steps) if (!done.has(s)) {
        s.update?.(1);
        s.end?.();
      }
    },
  };
}

/** Tween any number from its value at step start to a target. */
export function tween(get: () => number, set: (v: number) => void, to: number, dur: number, e = ease.inOut, label?: string): Step {
  let from = 0;
  return {
    dur,
    label,
    begin: () => (from = get()),
    update: (u) => set(from + (to - from) * e(u)),
  };
}

export type ArmKey = Joints | CartKey;
const isJoints = (k: ArmKey): k is Joints => Array.isArray(k);

/**
 * Move the arm. 'joint' interpolates joint angles (used for folding and big repositioning moves);
 * 'line' moves the tool tip in a straight line with IK every frame (used near objects).
 */
export function armTo(arm: Arm, key: ArmKey | (() => ArmKey), dur: number, mode: 'joint' | 'line' = 'joint', label?: string, e = ease.inOut): Step {
  let q0: Joints = [0, 0, 0, 0, 0];
  let q1: Joints | null = null;
  const p0 = new THREE.Vector3();
  let phi0 = 0;
  let roll0 = 0;
  let k: ArmKey;
  const p = new THREE.Vector3();
  return {
    dur,
    label,
    begin: () => {
      k = typeof key === 'function' ? key() : key;
      q0 = [...arm.q] as Joints;
      arm.tipWorld(p0);
      phi0 = arm.phi;
      roll0 = arm.q[4];
      // A straight-line move solves every frame, so its end is checked when it is reached:
      // the base may still be moving (a column rising, a robot rolling) while the hand travels.
      q1 = isJoints(k) ? k : mode === 'joint' ? arm.solve(k) : null;
      if (!q1 && mode === 'joint' && !isJoints(k)) console.warn('armTo: target out of reach', k.p.toArray());
    },
    update: (u) => {
      const t = e(u);
      if (mode === 'joint' || isJoints(k)) {
        if (q1) arm.setJoints(lerpJoints(q0, q1, t));
        return;
      }
      p.lerpVectors(p0, k.p, t);
      const q = arm.solve({ p, phi: phi0 + (k.phi - phi0) * t, roll: roll0 + ((k.roll ?? roll0) - roll0) * t });
      if (q) arm.setJoints(q);
    },
  };
}

/** Small circular scrubbing motion around a point, in the plane given by two axes. */
export function scrub(arm: Arm, center: THREE.Vector3, ax: THREE.Vector3, ay: THREE.Vector3, radius: number, turns: number, dur: number, phi: number, roll = 0, label?: string): Step {
  const p = new THREE.Vector3();
  return {
    dur,
    label,
    update: (u) => {
      const a = u * turns * Math.PI * 2;
      const fade = Math.min(1, u * 6, (1 - u) * 6);
      p.copy(center).addScaledVector(ax, Math.cos(a) * radius * fade).addScaledVector(ay, Math.sin(a) * radius * fade);
      const q = arm.solve({ p, phi, roll });
      if (q) arm.setJoints(q);
    },
  };
}

/** Follow a path of points with IK at constant tool pitch (used for wiping along a rim or floor edge). */
export function path(arm: Arm, pts: THREE.Vector3[], dur: number, phi: number | ((u: number) => number), roll = 0, label?: string): Step {
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const p = new THREE.Vector3();
  return {
    dur,
    label,
    update: (u) => {
      curve.getPointAt(ease.inOut(u), p);
      const ph = typeof phi === 'function' ? phi(u) : phi;
      const q = arm.solve({ p, phi: ph, roll });
      if (q) arm.setJoints(q);
    },
  };
}
