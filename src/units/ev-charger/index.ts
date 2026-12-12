// EV charger arm: a slim housing on the garage wall beside the car's nose. The cover slides aside,
// the arm unfolds, finds the charge port with its wrist camera, plugs in, and folds away when the
// car is full. The charging cable runs inside the arm.
import * as THREE from 'three';
import { Arm, type Joints } from '../shared/arm';
import { M, StatusLight, cyl, ease, rbox } from '../shared/parts';
import { armTo, call, par, status, tween, wait, type Step } from '../shared/seq';
import { makeMaterial } from '../../world/materials';
import type { UnitDef, UnitInstance } from '../types';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const WALL = 6.9; // garage face of the wall between garage and kitchen
const HX0 = 6.78; // housing front
const HZ0 = 4.5;
const HZ1 = 5.0;
const HY0 = 0.62;
const HY1 = 1.42;
const BASE = V(WALL - 0.012, 1.0, 4.8);
const PORT = V(6.51, 0.86, 4.78);
const OUT = Math.PI / 2; // tool pitch that points straight out from the wall
const STOWED: Joints = [Math.PI / 2, 0, -Math.PI, Math.PI, 0];

function plug() {
  const g = new THREE.Group();
  const neck = cyl(0.02, 0.03, M.shellGraphite, 'z', 28);
  neck.position.z = 0.015;
  g.add(neck);
  const body = rbox(0.056, 0.064, 0.07, 0.014, M.shellGraphite, 3);
  body.position.z = 0.062;
  g.add(body);
  const collar = cyl(0.029, 0.012, M.rubber, 'z', 32);
  collar.position.z = 0.1;
  g.add(collar);
  const face = cyl(0.024, 0.004, M.dark, 'z', 32);
  face.position.z = 0.107;
  g.add(face);
  for (const [px, py] of [[-0.009, 0.006], [0.009, 0.006], [0, -0.009]]) {
    const pin = cyl(0.0035, 0.006, M.steel, 'z', 12);
    pin.position.set(px, py, 0.108);
    g.add(pin);
  }
  return g;
}

function make(): UnitInstance {
  const g = new THREE.Group();
  const light = new StatusLight();

  // ---- housing: a shallow box on the wall, with a cover that slides aside on a rail ----
  const hd = WALL - HX0;
  const hw = HZ1 - HZ0;
  const hh = HY1 - HY0;
  const hc = V(WALL - hd / 2, (HY0 + HY1) / 2, (HZ0 + HZ1) / 2);
  const back = rbox(0.012, hh, hw, 0.004, M.shellGraphite, 1);
  back.position.set(WALL - 0.006, hc.y, hc.z);
  g.add(back);
  for (const z of [HZ0 + 0.006, HZ1 - 0.006]) {
    const side = rbox(hd - 0.016, hh, 0.012, 0.004, M.shell, 2);
    side.position.set(WALL - (hd - 0.016) / 2, hc.y, z);
    g.add(side);
  }
  for (const y of [HY0 + 0.01, HY1 - 0.025]) {
    const cap = rbox(hd, y > 1 ? 0.05 : 0.02, hw, 0.006, M.shell, 2);
    cap.position.set(hc.x, y, hc.z);
    g.add(cap);
  }
  const lbar = light.bar(hw - 0.12, 'z', 0.003);
  lbar.position.set(HX0 - 0.001, HY1 - 0.022, hc.z);
  g.add(lbar);
  // rail above, running past the housing so the cover has somewhere to go
  const rail = rbox(0.016, 0.012, hw * 2 + 0.06, 0.004, M.ring, 1);
  rail.position.set(HX0 - 0.012, HY1 + 0.012, HZ0 + hw);
  g.add(rail);
  const cover = new THREE.Group();
  g.add(cover);
  const panel = rbox(0.016, hh - 0.06, hw, 0.006, M.shell, 3);
  panel.position.set(HX0 - 0.012, HY0 + (hh - 0.06) / 2 + 0.01, hc.z);
  cover.add(panel);
  const pull = rbox(0.008, 0.16, 0.012, 0.004, M.ring, 1);
  pull.position.set(HX0 - 0.024, hc.y - 0.03, HZ1 - 0.04);
  cover.add(pull);
  const setCover = (u: number) => {
    cover.position.z = u * (hw + 0.01);
  };

  // ---- the arm, mounted on the back of the housing with its base facing out ----
  const tool = plug();
  const arm = new Arm({ a1: 0.26, a2: 0.24, a3: 0.07, r: 0.022, tool, toolLen: 0.11 });
  arm.root.position.copy(BASE);
  arm.root.rotation.z = Math.PI / 2; // base axis points out of the wall, toward the car
  g.add(arm.root);

  // ---- the car's own port door (the car opens it when asked) ----
  const carPaint = makeMaterial('car_paint', null, 'service');
  const port = new THREE.Group();
  port.position.copy(PORT);
  g.add(port);
  const recess = cyl(0.034, 0.01, M.dark, 'x', 32);
  recess.position.x = 0.002;
  port.add(recess);
  for (const [py, pz] of [[0.008, -0.01], [0.008, 0.01], [-0.012, 0]]) {
    const pin = cyl(0.004, 0.006, M.steel, 'x', 12);
    pin.position.set(0.006, py, pz);
    port.add(pin);
  }
  const flapPivot = new THREE.Group();
  flapPivot.position.set(0.008, 0, -0.05); // hinged on its front edge
  port.add(flapPivot);
  const flap = rbox(0.006, 0.085, 0.1, 0.012, carPaint, 3);
  flap.position.set(0, 0, 0.05);
  flapPivot.add(flap);
  const setFlap = (u: number) => {
    flapPivot.rotation.y = -u * 1.7;
  };

  let cov = 0;
  let flp = 0;
  let shut = 0;
  const cv = (u: number) => {
    cov = u;
    setCover(u);
  };
  const fl = (u: number) => {
    flp = u;
    setFlap(u);
  };
  const sh = (u: number) => {
    shut = u;
    arm.cam.setOpen(u);
  };
  const at = (x: number, y = PORT.y, z = PORT.z) => ({ p: V(x, y, z), phi: OUT, roll: 0 });

  const foldAway = (): Step[] => [
    armTo(arm, at(6.68), 2.2, 'line', 'Backing away'),
    tween(() => shut, sh, 0, 0.6, ease.inOut, 'Closing the camera shutter'),
    armTo(arm, STOWED, 3.4, 'joint', 'Folding'),
    status('folding'),
    tween(() => cov, cv, 0, 2.2, ease.inOut, 'Closing the cover'),
    wait(0.4),
    call(() => light.set(false)),
    wait(0.6),
  ];

  const cycle = (): Step[] => [
    call(() => light.set(true), 'Waking', 'waking'),
    wait(0.8),
    tween(() => cov, cv, 1, 2.4, ease.inOut, 'Sliding the cover aside'),
    status('working'),
    armTo(arm, at(6.68), 3.2, 'joint', 'Unfolding'),
    tween(() => shut, sh, 1, 0.6, ease.inOut, 'Opening the camera shutter'),
    tween(() => flp, fl, 1, 1.6, ease.inOut, 'The car opens its charge port'),
    wait(1.4, 'Finding the port'),
    armTo(arm, at(6.6), 1.8, 'line', 'Lining up'),
    wait(0.6, 'Lining up'),
    armTo(arm, at(6.515), 3.0, 'line', 'Plugging in', ease.inOut),
    tween(() => shut, sh, 0, 0.6, ease.inOut, 'Charging'),
    wait(6, 'Charging until the car is full'),
    tween(() => shut, sh, 1, 0.6, ease.inOut, 'Car is full'),
    armTo(arm, at(6.62), 2.2, 'line', 'Unplugging'),
    tween(() => flp, fl, 0, 1.4, ease.inOut, 'The car closes its port'),
    ...foldAway(),
  ];

  const reset = () => {
    arm.setJoints(STOWED);
    cv(0);
    fl(0);
    sh(0);
    light.set(false);
    light.level = 0;
    light.update(0);
  };
  reset();

  return {
    object: g,
    light,
    cycle,
    sleep: () => {
      const tip = arm.tipWorld(new THREE.Vector3());
      const plugged = tip.x < 6.6 && Math.abs(tip.y - PORT.y) < 0.05;
      const steps: Step[] = [call(() => {}, 'Going to sleep', 'folding')];
      if (shut < 1) steps.push(tween(() => shut, sh, 1, 0.5));
      if (plugged) steps.push(armTo(arm, at(6.62), 2.0, 'line', 'Unplugging'));
      if (flp > 0) steps.push(tween(() => flp, fl, 0, 1.2, ease.inOut, 'The car closes its port'));
      if (arm.q.some((v, i) => Math.abs(v - STOWED[i]) > 0.01)) {
        steps.push(tween(() => shut, sh, 0, 0.5), armTo(arm, STOWED, 3.0, 'joint', 'Folding'));
      }
      steps.push(tween(() => cov, cv, 0, Math.max(0.3, cov * 2.2), ease.inOut, 'Closing the cover'), call(() => light.set(false)), wait(0.6));
      return steps;
    },
    reset,
    update: (dt) => light.update(dt),
  };
}

export const evCharger: UnitDef = {
  id: 'ev-charger',
  name: 'EV charger arm',
  room: 'garage',
  order: 1,
  card: [
    'A shallow housing on the wall beside the car. When the car needs charging, the cover slides aside, the arm unfolds, finds the port with its wrist camera, and plugs in. The cable runs inside the arm.',
    'While the car charges, the camera shutter stays closed. When the car is full, the arm unplugs and folds back behind its cover. The charge shown here is shortened to a few seconds.',
  ],
  scenarios: [{ id: 'charge', label: 'Charge the car' }],
  runLabel: 'Charge the car',
  marker: [6.7, 1.55, 4.75],
  view: { pos: [5.9, 1.62, 6.9], look: [6.65, 0.9, 4.75] },
  schedule: [{ at: 22.0 }],
  create: make,
};
