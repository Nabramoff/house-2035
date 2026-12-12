// An ordinary robot vacuum. It sleeps in a low dock under the entry console and runs when the house
// is empty. Lidar on top, no camera. The house gives it the same status light as everything else.
import * as THREE from 'three';
import { M, StatusLight, cyl, ease, rbox } from '../shared/parts';
import { call, status, wait, type Step } from '../shared/seq';
import type { UnitDef, UnitInstance } from '../types';

const DOCK: [number, number] = [15.6, 8.2];
const PRE: [number, number] = [15.12, 8.2];
const FACE_OUT = -Math.PI / 2; // docked facing -x
const R = 0.165;
const SPEED = 0.3;

const plastic = new THREE.MeshPhysicalMaterial({ color: '#f1f0ec', roughness: 0.32, clearcoat: 0.5, clearcoatRoughness: 0.2 });
plastic.envMapIntensity = 0.55;
const smoke = new THREE.MeshPhysicalMaterial({ color: '#2a2c2e', roughness: 0.2, clearcoat: 0.8 });
smoke.envMapIntensity = 0.55;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** The cleaning pattern over the entry floor: lanes along z, linked by half turns. */
function pattern(): [number, number][] {
  const xs = [15.12, 14.74, 14.36, 13.98, 13.6, 13.22, 12.84];
  const zN = 6.4;
  const zS = 9.4; // the half turns at the south end stay clear of the parcel bench
  const pts: [number, number][] = [];
  xs.forEach((x, i) => {
    const down = i % 2 === 0; // first lane runs north (toward -z)
    const a = down ? zS : zN;
    const b = down ? zN : zS;
    const z0 = i === 0 ? 8.2 : a;
    for (let k = 0; k <= 8; k++) pts.push([x, z0 + ((b - z0) * k) / 8]);
    const next = xs[i + 1];
    if (next === undefined) return;
    // half turn toward the next lane
    const r = (x - next) / 2;
    const cx = x - r;
    for (let k = 1; k < 8; k++) {
      const t = (Math.PI * k) / 8;
      const dz = Math.sin(t) * r * (down ? -1 : 1);
      pts.push([cx + Math.cos(t) * r, b + dz]);
    }
  });
  // back along the north edge to the dock approach
  const last = pts[pts.length - 1];
  pts.push([last[0] + 0.3, 6.45], [14.0, 6.6], [14.9, 7.3], [PRE[0], 7.85], PRE);
  return pts;
}

function make(): UnitInstance {
  const g = new THREE.Group();
  const light = new StatusLight();

  // ---- dock ----
  const dock = new THREE.Group();
  dock.position.set(15.87, 0, 8.2);
  g.add(dock);
  const tower = rbox(0.1, 0.12, 0.3, 0.025, plastic, 3);
  tower.position.set(0, 0.06, 0);
  dock.add(tower);
  const ramp = rbox(0.16, 0.008, 0.28, 0.004, smoke, 2);
  ramp.position.set(-0.11, 0.004, 0);
  dock.add(ramp);
  for (const dz of [-0.06, 0.06]) {
    const c = rbox(0.03, 0.004, 0.025, 0.002, M.steel, 1);
    c.position.set(-0.12, 0.009, dz);
    dock.add(c);
  }

  // ---- robot ----
  const bot = new THREE.Group();
  g.add(bot);
  const shell = cyl(R, 0.07, plastic, 'y', 64);
  shell.position.y = 0.043;
  bot.add(shell);
  const top = cyl(R - 0.004, 0.004, plastic, 'y', 64);
  top.position.y = 0.079;
  bot.add(top);
  const bumper = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.004, R + 0.004, 0.04, 64, 1, true, -Math.PI / 2, Math.PI), M.dark);
  bumper.position.y = 0.04;
  bot.add(bumper);
  const skirt = cyl(R - 0.01, 0.01, M.rubber, 'y', 48);
  skirt.position.y = 0.01;
  bot.add(skirt);
  // lidar turret, set back from the front
  const turret = new THREE.Group();
  turret.position.set(0, 0.081, -0.04);
  bot.add(turret);
  const tBase = cyl(0.044, 0.006, M.shellGraphite, 'y', 40);
  tBase.position.y = 0.003;
  turret.add(tBase);
  const spin = new THREE.Group();
  turret.add(spin);
  const cap = cyl(0.04, 0.022, smoke, 'y', 40);
  cap.position.y = 0.017;
  spin.add(cap);
  const window = rbox(0.016, 0.008, 0.006, 0.002, M.lens, 1);
  window.position.set(0, 0.016, 0.039);
  spin.add(window);
  const ring = light.ring(0.047, 0.0028);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.0065;
  turret.add(ring);
  // side brush at the front left
  const brush = new THREE.Group();
  brush.position.set(0.11, 0.006, 0.1);
  bot.add(brush);
  for (let i = 0; i < 3; i++) {
    const arm = rbox(0.004, 0.002, 0.07, 0.001, M.bristle, 1);
    arm.position.z = 0.035;
    const holder = new THREE.Group();
    holder.rotation.y = (i * Math.PI * 2) / 3;
    holder.add(arm);
    brush.add(holder);
  }

  let x = DOCK[0];
  let z = DOCK[1];
  let h = FACE_OUT;
  let lidar = 0; // spin speed 0..1
  let brushing = 0;
  const place = () => {
    bot.position.set(x, 0, z);
    bot.rotation.y = h;
  };

  const tweenSpin = (to: number, dur: number): Step => {
    let from = 0;
    return { dur, begin: () => (from = lidar), update: (u) => (lidar = from + (to - from) * u) };
  };
  const turnTo = (target: number, label?: string): Step => {
    let h0 = 0;
    let d = 0;
    return {
      dur: 1,
      label,
      begin() {
        h0 = h;
        d = wrap(target - h0);
        this.dur = Math.max(0.4, Math.abs(d) / 1.6);
      },
      update: (u) => {
        h = h0 + d * ease.inOut(u);
        place();
      },
    };
  };
  /** one slow turn in place, the way lidar vacuums look around before they start */
  const spinOnce = (label: string): Step => {
    let h0 = 0;
    return {
      dur: 5,
      label,
      begin: () => (h0 = h),
      update: (u) => {
        h = h0 + Math.PI * 2 * ease.inOut(u);
        place();
      },
    };
  };
  /** straight move along the heading (negative = reverse) */
  const move = (dist: number, dur: number, label?: string): Step => {
    let x0 = 0;
    let z0 = 0;
    return {
      dur,
      label,
      begin: () => {
        x0 = x;
        z0 = z;
      },
      update: (u) => {
        const s = dist * ease.inOut(u);
        x = x0 + Math.sin(h) * s;
        z = z0 + Math.cos(h) * s;
        place();
      },
    };
  };
  /** follow a polyline at constant speed, facing along it */
  const follow = (ptsOrFn: [number, number][] | (() => [number, number][]), label: string): Step => {
    let pts: [number, number][] = [];
    let cum: number[] = [];
    let total = 0;
    return {
      dur: 1,
      label,
      begin() {
        pts = typeof ptsOrFn === 'function' ? ptsOrFn() : ptsOrFn;
        cum = [0];
        for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
        total = cum[cum.length - 1];
        this.dur = Math.max(0.5, total / SPEED);
      },
      update: (u) => {
        // gentle start and stop, constant speed in between
        const ramp = 0.6 / Math.max(0.6, total / SPEED);
        const k = u < ramp ? (u * u) / (2 * ramp) / (1 - ramp) : u > 1 - ramp ? 1 - ((1 - u) * (1 - u)) / (2 * ramp) / (1 - ramp) : (u - ramp / 2) / (1 - ramp);
        const s = Math.min(1, Math.max(0, k)) * total;
        let i = 1;
        while (i < cum.length - 1 && cum[i] < s) i++;
        const seg = cum[i] - cum[i - 1] || 1;
        const t = (s - cum[i - 1]) / seg;
        x = pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t;
        z = pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t;
        // heading follows the path a little ahead, so turns are smooth
        const a = Math.min(total, s + 0.08);
        let j = 1;
        while (j < cum.length - 1 && cum[j] < a) j++;
        const tj = (a - cum[j - 1]) / (cum[j] - cum[j - 1] || 1);
        const ax = pts[j - 1][0] + (pts[j][0] - pts[j - 1][0]) * tj;
        const az = pts[j - 1][1] + (pts[j][1] - pts[j - 1][1]) * tj;
        if (Math.hypot(ax - x, az - z) > 1e-4) {
          const target = Math.atan2(ax - x, az - z);
          h += wrap(target - h) * 0.35;
        }
        place();
      },
    };
  };

  const dockSteps = (): Step[] => [
    call(() => (brushing = 0), 'Going back to the dock', 'folding'),
    follow(() => [[x, z], PRE], 'Going back to the dock'),
    turnTo(FACE_OUT, 'Turning to back in'),
    move(-(DOCK[0] - PRE[0]), 2.6, 'Backing onto the dock'),
    tweenSpin(0, 1.2),
    wait(0.4),
    call(() => light.set(false)),
    wait(0.6),
  ];

  const cycle = (): Step[] => [
    call(() => light.set(true), 'Waking', 'waking'),
    wait(0.8),
    tweenSpin(1, 1.2),
    status('working', 'Leaving the dock'),
    move(DOCK[0] - PRE[0], 2.4, 'Leaving the dock'),
    spinOnce('Finding itself on the map'),
    turnTo(Math.PI),
    call(() => (brushing = 1)),
    follow(pattern(), 'Vacuuming the entry'),
    call(() => (brushing = 0)),
    turnTo(FACE_OUT, 'Turning to back in'),
    status('folding', 'Backing onto the dock'),
    move(-(DOCK[0] - PRE[0]), 2.6, 'Backing onto the dock'),
    tweenSpin(0, 1.2),
    wait(0.4),
    call(() => light.set(false)),
    wait(0.6),
  ];

  const reset = () => {
    x = DOCK[0];
    z = DOCK[1];
    h = FACE_OUT;
    lidar = 0;
    brushing = 0;
    light.set(false);
    light.level = 0;
    light.update(0);
    place();
  };
  reset();

  return {
    object: g,
    light,
    cycle,
    wake: () => [call(() => light.set(true), 'Waking', 'waking'), tweenSpin(1, 1.2)],
    sleep: () => {
      const docked = Math.hypot(x - DOCK[0], z - DOCK[1]) < 0.02;
      if (docked) return [call(() => (brushing = 0), 'Going to sleep', 'folding'), tweenSpin(0, 1.0), call(() => light.set(false)), wait(0.6)];
      return dockSteps();
    },
    reset,
    update: (dt) => {
      light.update(dt);
      spin.rotation.y += dt * lidar * 9;
      brush.rotation.y -= dt * brushing * 14;
    },
  };
}

export const robotVacuum: UnitDef = {
  id: 'vacuum',
  name: 'Robot vacuum',
  room: 'entry',
  order: 2,
  card: [
    'An ordinary robot vacuum, the kind people already own. It sleeps under the entry console and runs when nobody is home.',
    'It finds its way with lidar and has no camera. While it is docked, the lidar is still and its light is off.',
  ],
  scenarios: [{ id: 'run', label: 'Vacuum the entry' }],
  marker: [15.3, 0.55, 8.2],
  view: { pos: [13.2, 1.62, 7.0], look: [14.6, 0.1, 8.4] },
  schedule: [{ at: 11.0 }],
  create: make,
};
