// The dock wall in the garage: spare tool heads on a rail, a water and waste service station
// plumbed to the utility sink, and a floor dock for long charges. No sensors and no light.
import * as THREE from 'three';
import { Gripper, M, brushPad, cyl, paddles, rbox } from '../shared/parts';
import type { UnitDef, UnitInstance } from '../types';

const WALL = 3.125;

function flange() {
  const g = new THREE.Group();
  const plate = cyl(0.03, 0.012, M.ring, 'z', 40);
  plate.position.z = -0.006;
  g.add(plate);
  const face = cyl(0.022, 0.003, M.dark, 'z', 32);
  face.position.z = -0.0135;
  g.add(face);
  return g;
}

function sponge() {
  const g = new THREE.Group();
  const neck = cyl(0.012, 0.04, M.shell, 'z', 24);
  neck.position.z = 0.02;
  g.add(neck);
  const back = rbox(0.06, 0.016, 0.1, 0.006, M.shell);
  back.position.z = 0.09;
  g.add(back);
  const foam = rbox(0.058, 0.026, 0.098, 0.01, new THREE.MeshStandardMaterial({ color: '#d9cfb8', roughness: 1 }), 4);
  foam.position.set(0, -0.02, 0.09);
  g.add(foam);
  return g;
}

function sprayer() {
  const g = new THREE.Group();
  const body = cyl(0.016, 0.09, M.shell, 'z', 28);
  body.position.z = 0.045;
  g.add(body);
  const band = cyl(0.0165, 0.006, M.ring, 'z', 28);
  band.position.z = 0.07;
  g.add(band);
  const tip = cyl(0.005, 0.025, M.steel, 'z', 16, 0.009);
  tip.position.z = 0.1;
  g.add(tip);
  return g;
}

function roundBrush() {
  const g = new THREE.Group();
  const neck = cyl(0.012, 0.035, M.shell, 'z', 24);
  neck.position.z = 0.0175;
  g.add(neck);
  const hub = cyl(0.022, 0.02, M.shell, 'z', 28);
  hub.position.z = 0.045;
  g.add(hub);
  const bristles = cyl(0.034, 0.05, M.bristle, 'z', 32, 0.03);
  bristles.position.z = 0.078;
  g.add(bristles);
  return g;
}

function make(): UnitInstance {
  const g = new THREE.Group();

  // ---- tool rail ------------------------------------------------------------------------------
  const rail = rbox(1.0, 0.05, 0.025, 0.006, M.shellGraphite, 2);
  rail.position.set(1.47, 1.42, WALL + 0.0125);
  g.add(rail);
  const heads: THREE.Object3D[] = [new Gripper(1).group, brushPad(1), roundBrush(), sponge(), sprayer(), paddles(0.85)];
  heads.forEach((tool, i) => {
    const x = 1.07 + i * 0.16;
    const cradle = rbox(0.07, 0.022, 0.07, 0.006, M.shell, 2);
    cradle.position.set(x, 1.39, WALL + 0.06);
    g.add(cradle);
    const hang = new THREE.Group();
    hang.position.set(x, 1.372, WALL + 0.065);
    hang.rotation.x = Math.PI / 2; // tool axis pointing down
    hang.add(flange());
    hang.add(tool);
    g.add(hang);
  });

  // ---- service station ---------------------------------------------------------------------------
  const sx0 = 2.08;
  const sx1 = 2.78;
  const body = rbox(sx1 - sx0, 0.9, 0.19, 0.012, M.shell, 3);
  body.position.set((sx0 + sx1) / 2, 0.45, WALL + 0.095);
  g.add(body);
  const top = rbox(sx1 - sx0 - 0.04, 0.014, 0.15, 0.004, M.shellGraphite, 2);
  top.position.set((sx0 + sx1) / 2, 0.905, WALL + 0.095);
  g.add(top);
  // two level gauges: clean water on the left, grey water on the right
  const slot = new THREE.MeshPhysicalMaterial({ color: '#25282a', roughness: 0.12, clearcoat: 1 });
  const clean = new THREE.MeshStandardMaterial({ color: '#cfdcdf', roughness: 0.2 });
  const grey = new THREE.MeshStandardMaterial({ color: '#9c9a8f', roughness: 0.3 });
  ([[2.3, 0.72, clean], [2.56, 0.28, grey]] as [number, number, THREE.Material][]).forEach(([x, level, mat]) => {
    const s = rbox(0.034, 0.42, 0.006, 0.004, slot, 2);
    s.position.set(x, 0.56, WALL + 0.19);
    g.add(s);
    const fill = rbox(0.022, 0.4 * level, 0.004, 0.002, mat, 1);
    fill.position.set(x, 0.36 + 0.2 * level, WALL + 0.192);
    g.add(fill);
  });
  // service couplings at floor level, where a mobile unit backs in
  for (const x of [2.33, 2.53]) {
    const cup = cyl(0.022, 0.018, M.dark, 'z', 28);
    cup.position.set(x, 0.16, WALL + 0.195);
    g.add(cup);
    const pin = cyl(0.009, 0.02, M.steel, 'z', 16);
    pin.position.set(x, 0.16, WALL + 0.2);
    g.add(pin);
  }
  // plumbing over to the utility sink
  const pipe = cyl(0.011, 0.14, M.steel, 'x', 16);
  pipe.position.set(2.85, 0.32, WALL + 0.06);
  g.add(pipe);
  const pipe2 = cyl(0.011, 0.14, M.steel, 'x', 16);
  pipe2.position.set(2.85, 0.24, WALL + 0.06);
  g.add(pipe2);

  // ---- floor dock --------------------------------------------------------------------------------
  const plate = rbox(0.62, 0.012, 0.5, 0.005, M.shellGraphite, 2);
  plate.position.set(1.47, 0.006, WALL + 0.34);
  g.add(plate);
  const back = rbox(0.4, 0.26, 0.04, 0.01, M.shell, 3);
  back.position.set(1.47, 0.16, WALL + 0.02);
  g.add(back);
  for (const dx of [-0.07, 0.07]) {
    const c = rbox(0.05, 0.03, 0.012, 0.003, M.steel, 1);
    c.position.set(1.47 + dx, 0.11, WALL + 0.045);
    g.add(c);
  }

  return { object: g, cycle: () => [], reset: () => {} };
}

export const dockWall: UnitDef = {
  id: 'dock-wall',
  name: 'Dock wall',
  room: 'garage',
  passive: true,
  passiveText: 'No camera',
  order: 2,
  card: [
    'The mobile units come here for what their own cabinets cannot give them: a different tool head, clean water, an empty waste tank, a long charge.',
    'Spare heads hang on the rail. Any arm in the house can take any of them, because every wrist has the same flange.',
    'The service station is plumbed to the utility sink next to it. There is no camera and no light on this wall.',
  ],
  marker: [1.87, 1.25, 3.6],
  view: { pos: [2.6, 1.62, 5.6], look: [1.8, 0.8, 3.2] },
  create: make,
};
