// Quiet sound, off by default: a soft motor whir from units working near the visitor, and a
// muted click when an enclosure opens or closes. Synthesized with Web Audio; no files.
import { useStore, type UnitStatus } from '../state/store';
import { UNITS } from '../units/registry';
import { rig } from '../nav/CameraRig';

const LIT: UnitStatus[] = ['waking', 'awake', 'working', 'folding'];
const MOVING: UnitStatus[] = ['waking', 'working', 'folding'];

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let motor: GainNode | null = null;
let hum: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let timer = 0;

function near(id: string): number {
  const u = UNITS.find((x) => x.id === id);
  if (!u) return 0;
  const d = Math.hypot(u.marker[0] - rig.pos.x, u.marker[2] - rig.pos.z);
  const k = Math.max(0, 1 - d / 7);
  return k * k;
}

function build() {
  ctx = new AudioContext();
  master = ctx.createGain();
  master.gain.value = 0.9;
  master.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = noiseBuf.getChannelData(0);
  let b = 0;
  for (let i = 0; i < data.length; i++) {
    // brownish noise: softer than white
    b = (b + 0.02 * (Math.random() * 2 - 1)) / 1.02;
    data[i] = b * 3.5;
  }
  // motor: band-passed noise with a slow wander, plus a faint low tone
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 700;
  bp.Q.value = 1.4;
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.35;
  const lfoAmt = ctx.createGain();
  lfoAmt.gain.value = 180;
  lfo.connect(lfoAmt).connect(bp.frequency);
  motor = ctx.createGain();
  motor.gain.value = 0;
  src.connect(bp).connect(motor).connect(master);
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.value = 118;
  hum = ctx.createGain();
  hum.gain.value = 0;
  osc.connect(hum).connect(master);
  src.start();
  lfo.start();
  osc.start();
}

function click(level: number) {
  if (!ctx || !master || !noiseBuf || level <= 0.01) return;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 1800;
  const g = ctx.createGain();
  const t = ctx.currentTime;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.25 * level, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
  src.connect(hp).connect(g).connect(master);
  src.start(t, Math.random() * 0.5, 0.1);
}

function tick() {
  if (!ctx || !motor || !hum) return;
  const st = useStore.getState();
  let level = 0;
  for (const u of UNITS) {
    const s = st.units[u.id]?.status;
    if (s && MOVING.includes(s)) level += near(u.id);
  }
  level = Math.min(1, level);
  const t = ctx.currentTime;
  motor.gain.setTargetAtTime(0.09 * level, t, 0.25);
  hum.gain.setTargetAtTime(0.012 * level, t, 0.25);
}

/** Starts listening to the store; returns a stop function. */
export function startSound(): () => void {
  const unsub = useStore.subscribe((s, p) => {
    if (s.sound !== p.sound) {
      if (s.sound) {
        if (!ctx) build();
        ctx?.resume();
        clearInterval(timer);
        timer = window.setInterval(tick, 120);
      } else {
        clearInterval(timer);
        ctx?.suspend();
      }
    }
    if (!s.sound || s.units === p.units) return;
    // a click as a unit's light comes on (enclosure about to open) and as it goes dark (closed)
    for (const u of UNITS) {
      const a = p.units[u.id]?.status;
      const b = s.units[u.id]?.status;
      if (!a || !b || a === b) continue;
      const wasLit = LIT.includes(a);
      const isLit = LIT.includes(b);
      if (wasLit !== isLit) click(near(u.id));
    }
  });
  return () => {
    unsub();
    clearInterval(timer);
    ctx?.close();
    ctx = null;
  };
}
