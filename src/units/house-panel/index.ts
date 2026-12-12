// The house panel by the front door and the small panel on the bedside table. Both are plain e-paper
// screens that list what the house is doing. The bedside one carries the mechanical privacy switch.
import * as THREE from 'three';
import { useStore } from '../../state/store';
import { UNITS } from '../registry';
import { M, rbox } from '../shared/parts';
import type { UnitDef, UnitInstance } from '../types';

const LIT = new Set(['waking', 'awake', 'working', 'folding']);
const WORD: Record<string, string> = { asleep: 'Asleep', waking: 'Waking', awake: 'Awake', working: 'Working', folding: 'Folding away' };
const INK = '#2d2c2a';
const PAPER = '#e7e4dc';
const AMBER = '#d98a3d';
const FONT = '"Inter Variable", Inter, system-ui, sans-serif';

function screen(w: number, h: number, px: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * px);
  canvas.height = Math.round(h * px);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 });
  mat.envMapIntensity = 0.4;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  return { canvas, ctx: canvas.getContext('2d')!, tex, mesh };
}

function signature() {
  const s = useStore.getState();
  return UNITS.map((u) => s.units[u.id]?.status ?? 'asleep').join(',') + (s.privacy ? '|p' : '');
}

const panelUnits = () => UNITS.filter((u) => !u.note);

function makeEntryPanel(): UnitInstance {
  const g = new THREE.Group();
  const W = 0.26;
  const rows = panelUnits().length;
  const Hh = Math.max(0.24, (150 + rows * 31 + 16) / 2000);
  const frame = rbox(0.014, Hh + 0.03, W + 0.03, 0.004, M.shell, 2);
  frame.position.set(15.933, 1.45, 9.55);
  g.add(frame);
  const sc = screen(W, Hh, 2000);
  sc.mesh.rotation.y = -Math.PI / 2;
  sc.mesh.position.set(15.9255, 1.45, 9.55);
  g.add(sc.mesh);
  let sig = '';
  let acc = 1;
  const draw = () => {
    const { ctx, canvas } = sc;
    const s = useStore.getState();
    const list = panelUnits();
    const moving = list.filter((u) => !u.passive);
    const lit = moving.filter((u) => LIT.has(s.units[u.id]?.status ?? 'asleep')).length;
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = INK;
    ctx.font = `600 30px ${FONT}`;
    ctx.fillText('House', 28, 52);
    ctx.font = `400 21px ${FONT}`;
    ctx.fillStyle = '#5c5a55';
    const summary = s.privacy ? 'Privacy switch on. Everything asleep.' : lit === 0 ? `All ${moving.length} units asleep.` : `${lit} of ${moving.length} awake.`;
    ctx.fillText(summary, 28, 86);
    ctx.fillRect(28, 104, canvas.width - 56, 1);
    let y = 140;
    for (const u of list) {
      const st = s.units[u.id]?.status ?? 'asleep';
      const on = LIT.has(st);
      ctx.beginPath();
      ctx.arc(36, y - 7, 6, 0, Math.PI * 2);
      if (on) {
        ctx.fillStyle = AMBER;
        ctx.fill();
      } else {
        ctx.strokeStyle = '#8d8a84';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.fillStyle = INK;
      ctx.font = `400 20px ${FONT}`;
      ctx.fillText(u.name.length > 24 ? u.name.slice(0, 23) + '.' : u.name, 54, y);
      ctx.fillStyle = '#6e6b65';
      const word = u.passive ? (u.passiveText ?? 'Always on') : WORD[st];
      const tw = ctx.measureText(word).width;
      ctx.fillText(word, canvas.width - 28 - tw, y);
      y += 31;
    }
    sc.tex.needsUpdate = true;
  };
  document.fonts?.ready.then(() => (sig = ''));
  return {
    object: g,
    cycle: () => [],
    reset: () => {},
    update: (dt) => {
      acc += dt;
      if (acc < 0.25) return;
      acc = 0;
      const next = signature();
      if (next !== sig) {
        sig = next;
        draw();
      }
    },
  };
}

function makeBedside(): UnitInstance {
  const g = new THREE.Group();
  // a small leaning slab on the bedside table, with a rocker switch on its side
  const base = new THREE.Group();
  base.position.set(25.74, 0.58, 4.76);
  base.rotation.y = -Math.PI / 2; // screen faces -x, toward the bed
  g.add(base);
  const foot = rbox(0.15, 0.012, 0.06, 0.004, M.shellGraphite, 2);
  foot.position.set(0, 0.006, 0);
  base.add(foot);
  const slab = new THREE.Group();
  slab.position.set(0, 0.012, -0.01);
  slab.rotation.x = -0.32;
  base.add(slab);
  const body = rbox(0.14, 0.095, 0.012, 0.004, M.shell, 2);
  body.position.y = 0.0475;
  slab.add(body);
  const sc = screen(0.124, 0.079, 2000);
  sc.mesh.position.set(0, 0.0475, 0.0062);
  slab.add(sc.mesh);
  // the privacy switch: a mechanical rocker; its up position shows a terracotta flag
  const rocker = new THREE.Group();
  rocker.position.set(0.078, 0.07, 0);
  slab.add(rocker);
  const housing = rbox(0.016, 0.03, 0.016, 0.003, M.shellGraphite, 2);
  rocker.add(housing);
  const lever = new THREE.Group();
  rocker.add(lever);
  const paddle = rbox(0.01, 0.022, 0.01, 0.003, M.shell, 2);
  paddle.position.y = 0.012;
  lever.add(paddle);
  const flag = rbox(0.0175, 0.008, 0.012, 0.002, new THREE.MeshStandardMaterial({ color: '#b5593a', roughness: 0.6 }), 2);
  flag.position.set(0, -0.012, 0.004);
  rocker.add(flag);
  let sig = '';
  let acc = 1;
  let leverA = 0;
  const draw = () => {
    const { ctx, canvas } = sc;
    const s = useStore.getState();
    const list = panelUnits();
    const lit = list.filter((u) => LIT.has(s.units[u.id]?.status ?? 'asleep')).length;
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = INK;
    ctx.font = `600 22px ${FONT}`;
    ctx.fillText(s.privacy ? 'Privacy on' : 'House', 16, 34);
    ctx.font = `400 16px ${FONT}`;
    ctx.fillStyle = '#5c5a55';
    const line = s.privacy ? 'Every unit is held asleep.' : lit === 0 ? 'All units asleep.' : `${lit} awake.`;
    ctx.fillText(line, 16, 62);
    sc.tex.needsUpdate = true;
  };
  document.fonts?.ready.then(() => (sig = ''));
  return {
    object: g,
    cycle: () => [],
    reset: () => {},
    update: (dt) => {
      const on = useStore.getState().privacy;
      leverA += ((on ? 0.45 : -0.45) - leverA) * Math.min(1, dt * 14);
      lever.rotation.x = leverA;
      flag.visible = on;
      acc += dt;
      if (acc < 0.25) return;
      acc = 0;
      const next = signature();
      if (next !== sig) {
        sig = next;
        draw();
      }
    },
  };
}

export const housePanel: UnitDef = {
  id: 'house-panel',
  name: 'House panel',
  room: 'entry',
  note: true,
  order: -1,
  action: 'panel',
  card: [
    'A plain e-paper screen by the front door. It lists every unit in the house and whether it is awake. Unless something is working, every line says asleep.',
    'The same list is in the menu at the top of this page.',
  ],
  marker: [15.88, 1.72, 9.55],
  view: { pos: [14.3, 1.62, 9.0], look: [15.9, 1.4, 9.55] },
  create: makeEntryPanel,
};

export const bedsidePanel: UnitDef = {
  id: 'bedside-panel',
  name: 'Bedside panel',
  room: 'primary',
  note: true,
  action: 'privacy',
  card: [
    'The bedroom has the least hardware in the house: no cameras, nothing built into the walls. The laundry unit comes in only when the room is empty, and only as far as the bed.',
    'The switch on this panel is mechanical. When it is up, every unit in the house stays asleep until someone puts it down again.',
  ],
  marker: [25.74, 0.86, 4.76],
  view: { pos: [23.6, 1.45, 5.45], look: [25.7, 0.62, 4.75] },
  create: makeBedside,
};
