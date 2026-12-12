// Shower niche unit: an arm folded into a recess in the shower wall, behind a tile-faced door. After
// a shower it squeegees the part of the glass panel beside it that it can reach.
import * as THREE from 'three';
import { Arm, type Joints } from '../shared/arm';
import { M, StatusLight, cyl, ease, rbox } from '../shared/parts';
import { F } from '../shared/fixtures';
import { armTo, call, status, tween, wait, type Step } from '../shared/seq';
import { makeMaterial } from '../../world/materials';
import type { UnitDef, UnitInstance } from '../types';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const WALL = 26.075; // tile face
const BACK = WALL + 0.15;
const NZ0 = 8.4;
const NZ1 = 9.1;
const NY0 = 0.75;
const NY1 = 1.25;
const GLASS_Z = 9.195; // inner face of the glass panel on the south side
const GX0 = 24.92;
const GX1 = 26.06;
const GY0 = 0.06;
const GY1 = 2.0;
const BASE = V(BACK - 0.006, 0.95, 8.465);
const STOWED: Joints = [0, 0, -Math.PI, Math.PI, 0];
const BLADE = 0.3;
const TIP_Z = GLASS_Z - 0.012;
const ROLL = Math.PI / 2; // blade horizontal

function squeegee() {
  const g = new THREE.Group();
  const neck = cyl(0.016, 0.05, M.shell, 'z', 24);
  neck.position.z = 0.025;
  g.add(neck);
  const holder = rbox(BLADE, 0.022, 0.05, 0.008, M.shellGraphite, 2);
  holder.position.z = 0.075;
  g.add(holder);
  const rubber = rbox(BLADE - 0.004, 0.004, 0.022, 0.0015, M.rubber, 1);
  rubber.position.z = 0.108;
  g.add(rubber);
  return g;
}

/** Water drops on the glass, drawn into a canvas; the blade clears them as it passes. */
function drops() {
  const W = 300;
  const H = 512;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.08, metalness: 0, depthWrite: false });
  mat.envMapIntensity = 1.2;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(GX1 - GX0, GY1 - GY0), mat);
  mesh.position.set((GX0 + GX1) / 2, (GY0 + GY1) / 2, GLASS_Z - 0.002);
  mesh.rotation.y = Math.PI; // faces into the shower (-z)
  mesh.renderOrder = 2;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const fill = () => {
    seed = 7;
    ctx.clearRect(0, 0, W, H);
    // clear water: mostly invisible, a faint body and a small highlight
    for (let i = 0; i < 700; i++) {
      const x = rnd() * W;
      const y = Math.pow(rnd(), 0.8) * H;
      const r = 0.5 + rnd() * rnd() * 2.4;
      ctx.fillStyle = `rgba(235,240,240,${0.06 + rnd() * 0.08})`;
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * (1.1 + rnd() * 0.5), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.32)';
      ctx.beginPath();
      ctx.arc(x - r * 0.3, y - r * 0.35, r * 0.22, 0, Math.PI * 2);
      ctx.fill();
    }
    // a few runs where drops have already slid down
    for (let i = 0; i < 26; i++) {
      const x = rnd() * W;
      const y0 = rnd() * H * 0.7;
      const len = 30 + rnd() * 160;
      ctx.fillStyle = 'rgba(235,240,240,0.08)';
      ctx.fillRect(x, y0, 1.2, len);
    }
    tex.needsUpdate = true;
  };
  const clear = () => {
    ctx.clearRect(0, 0, W, H);
    tex.needsUpdate = true;
  };
  /** clear along the blade: world x range and world y */
  const wipe = (xa: number, xb: number, y: number) => {
    // the plane is turned to face -z, so world x runs right to left across the canvas
    const u0 = (GX1 - Math.max(xa, xb)) / (GX1 - GX0);
    const u1 = (GX1 - Math.min(xa, xb)) / (GX1 - GX0);
    const v = (GY1 - y) / (GY1 - GY0);
    ctx.clearRect(u0 * W - 1, v * H - 6, (u1 - u0) * W + 2, 12);
    tex.needsUpdate = true;
  };
  return { mesh, fill, clear, wipe };
}

function make(): UnitInstance {
  const g = new THREE.Group();
  const light = new StatusLight();
  const tile = makeMaterial('tile_white', null, 'wing');

  // ---- niche lining ----
  const d = BACK - WALL;
  const lining: [number, number, number, number, number, number][] = [
    [0.01, NY1 - NY0, NZ1 - NZ0, BACK - 0.005, (NY0 + NY1) / 2, (NZ0 + NZ1) / 2],
    [d, 0.01, NZ1 - NZ0, WALL + d / 2, NY0 + 0.005, (NZ0 + NZ1) / 2],
    [d, 0.01, NZ1 - NZ0, WALL + d / 2, NY1 - 0.005, (NZ0 + NZ1) / 2],
    [d, NY1 - NY0, 0.01, WALL + d / 2, (NY0 + NY1) / 2, NZ0 + 0.005],
    [d, NY1 - NY0, 0.01, WALL + d / 2, (NY0 + NY1) / 2, NZ1 - 0.005],
  ];
  for (const [w, h, dd, x, y, z] of lining) {
    const m = rbox(w, h, dd, 0.002, M.shellGraphite, 1);
    m.position.set(x, y, z);
    g.add(m);
  }
  const lbar = light.bar(NZ1 - NZ0 - 0.16, 'z', 0.0028);
  lbar.position.set(WALL - 0.002, NY1 + 0.03, (NZ0 + NZ1) / 2);
  g.add(lbar);

  // ---- tile-faced door, hinged on its north edge ----
  const pivot = new THREE.Group();
  pivot.position.set(WALL - 0.001, 0, NZ0 + 0.003);
  g.add(pivot);
  const dw = NZ1 - NZ0 - 0.006;
  const dh = NY1 - NY0 - 0.006;
  const backing = rbox(0.012, dh, dw, 0.002, M.shellGraphite, 1);
  backing.position.set(0.008, (NY0 + NY1) / 2, dw / 2);
  pivot.add(backing);
  const face = new THREE.PlaneGeometry(dw, dh);
  // tile UVs in metres, lined up with the wall around it
  const uv = face.attributes.uv as THREE.BufferAttribute;
  const pos = face.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, -(NZ0 + dw / 2 + pos.getX(i)), (NY0 + NY1) / 2 + pos.getY(i));
  const faceM = new THREE.Mesh(face, tile);
  faceM.rotation.y = -Math.PI / 2; // faces -x, into the shower
  faceM.position.set(0.0015, (NY0 + NY1) / 2, dw / 2);
  pivot.add(faceM);
  const setDoor = (u: number) => (pivot.rotation.y = -u * 1.75);

  // ---- the arm ----
  const tool = squeegee();
  const arm = new Arm({ a1: 0.55, a2: 0.52, a3: 0.07, r: 0.026, tool, toolLen: 0.12 });
  arm.root.position.copy(BASE);
  arm.root.rotation.z = Math.PI / 2;
  g.add(arm.root);

  // ---- the water on the glass ----
  const water = drops();
  g.add(water.mesh);

  let door = 0;
  let shut = 0;
  let wiping = false;
  const ds = (u: number) => {
    door = u;
    setDoor(u);
  };
  const sh = (u: number) => {
    shut = u;
    arm.cam.setOpen(u);
  };
  const onGlass = (x: number, y: number, off = 0) => ({ p: V(x, y, TIP_Z - off), phi: 0, roll: ROLL });
  const READY: Joints = [0.0, 0.5, -1.3, 0.8, ROLL];

  // vertical strokes, top to bottom, each one blade wide and overlapping a little
  const strokes: [number, number, number][] = [
    [25.92, 1.86, 0.16],
    [25.66, 1.76, 0.18],
    [25.43, 1.5, 0.4],
    [25.31, 1.28, 0.62],
  ];
  const strokeSteps = (): Step[] => {
    const out: Step[] = [];
    strokes.forEach(([x, top, bot], i) => {
      out.push(armTo(arm, onGlass(x, top, 0.05), i === 0 ? 2.6 : 1.6, i === 0 ? 'joint' : 'line', i === 0 ? 'Reaching for the glass' : 'Next stroke'));
      out.push(armTo(arm, onGlass(x, top), 0.6, 'line', 'Squeegeeing the glass'));
      out.push(
        call(() => (wiping = true)),
        armTo(arm, onGlass(x, bot), 3.2, 'line', 'Squeegeeing the glass', ease.inOut),
        call(() => (wiping = false)),
        armTo(arm, onGlass(x, bot, 0.05), 0.5, 'line'),
      );
    });
    return out;
  };

  const cycle = (): Step[] => [
    call(() => water.fill()),
    call(() => light.set(true), 'Waking', 'waking'),
    wait(0.8),
    tween(() => door, ds, 1, 2.0, ease.inOut, 'Opening the niche'),
    status('working'),
    armTo(arm, READY, 2.6, 'joint', 'Unfolding'),
    tween(() => shut, sh, 1, 0.6, ease.inOut, 'Opening the camera shutter'),
    wait(1.4, 'Looking at the glass'),
    ...strokeSteps(),
    armTo(arm, READY, 2.4, 'joint', 'Checking for streaks'),
    wait(1.2, 'Checking for streaks'),
    tween(() => shut, sh, 0, 0.6, ease.inOut, 'Closing the camera shutter'),
    armTo(arm, STOWED, 3.0, 'joint', 'Folding'),
    status('folding'),
    tween(() => door, ds, 0, 2.0, ease.inOut, 'Closing the niche'),
    wait(0.4),
    call(() => light.set(false)),
    wait(0.6),
  ];

  const reset = () => {
    arm.setJoints(STOWED);
    ds(0);
    sh(0);
    wiping = false;
    water.clear(); // the unit cleared the glass after this morning's shower
    light.set(false);
    light.level = 0;
    light.update(0);
  };
  reset();

  const tip = new THREE.Vector3();
  return {
    object: g,
    light,
    cycle,
    sleep: () => {
      const steps: Step[] = [call(() => (wiping = false), 'Going to sleep', 'folding')];
      if (arm.q.some((v, i) => Math.abs(v - STOWED[i]) > 0.01)) {
        const t = arm.tipWorld(new THREE.Vector3());
        if (t.z > GLASS_Z - 0.1) steps.push(armTo(arm, onGlass(t.x, t.y, 0.08), 0.8, 'line'));
        steps.push(armTo(arm, READY, 2.0, 'joint'), tween(() => shut, sh, 0, 0.5), armTo(arm, STOWED, 2.6, 'joint', 'Folding'));
      }
      steps.push(tween(() => door, ds, 0, Math.max(0.3, door * 2.0), ease.inOut, 'Closing the niche'), call(() => light.set(false)), wait(0.6));
      return steps;
    },
    reset,
    update: (dt) => {
      light.update(dt);
      if (wiping) {
        arm.tipWorld(tip);
        water.wipe(tip.x - BLADE / 2, tip.x + BLADE / 2, tip.y);
      }
    },
  };
}

export const showerNiche: UnitDef = {
  id: 'shower-niche',
  name: 'Shower niche unit',
  room: 'primarybath',
  order: 1,
  card: [
    'An arm folded into a recess in the shower wall, behind a door faced with the same tile. After a shower it squeegees most of the glass panel beside it.',
    'The far end of that panel and the glass door are out of its reach, so those are still done by hand. The camera shutter is open only while it works.',
  ],
  scenarios: [{ id: 'glass', label: 'Squeegee the glass' }],
  runLabel: 'Squeegee the glass',
  marker: [26.0, 1.45, 8.75],
  view: { pos: [24.0, 1.6, 8.1], look: [25.7, 1.05, 8.9] },
  schedule: [{ at: 7.5 }],
  create: make,
};
