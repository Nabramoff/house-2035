import { Suspense, useEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { PerformanceMonitor, useProgress } from '@react-three/drei';
import * as THREE from 'three';
import { House } from './world/House';
import { SunLight } from './world/SunLight';
import { Post } from './world/Post';
import { CameraRig } from './nav/CameraRig';
import { attachInput } from './nav/input';
import { useStore } from './state/store';
import { Backdrop } from './world/Backdrop';
import { UnitsLayer } from './units/UnitsLayer';
import { Markers } from './ui/Markers';
import { Hud } from './ui/Hud';
import { Picker } from './nav/Picker';
import { Dollhouse } from './ui/Dollhouse';
import { InteriorProbe } from './world/InteriorProbe';
import { applyLinkEarly, applyLinkLate, readLink, startUrlSync } from './nav/links';
import { startTourDriver } from './nav/tour';
import { startSound } from './ui/sound';

// Render resolution adapts to the machine: it starts sharp and steps down while the frame rate
// stays under the display's, then steps back up when there is headroom.
const COARSE = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
const DPR_MAX = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, COARSE ? 1.5 : 1.75);
const DPR_MIN = Math.min(DPR_MAX, COARSE ? 0.85 : 1);

function InputBinder() {
  const gl = useThree((s) => s.gl);
  useEffect(() => attachInput(gl.domElement), [gl]);
  return null;
}

/** Moves the clock while the day plays. */
function DayClock() {
  useFrame((_, dt) => {
    const st = useStore.getState();
    if (!st.dayPlaying) return;
    const t = st.time + (Math.min(dt, 0.1) * st.daySpeed) / 60;
    if (t >= 24) st.set({ time: 24, dayPlaying: false });
    else st.set({ time: t });
  });
  return null;
}

if (import.meta.env.DEV) {
  import('./nav/CameraRig').then((m) => ((window as unknown as Record<string, unknown>).__rig = m.rig));
  import('./world/lighting').then((m) => ((window as unknown as Record<string, unknown>).__light = m));
  import('./state/store').then((m) => ((window as unknown as Record<string, unknown>).__store = m.useStore));
  import('./world/houseRefs').then((m) => ((window as unknown as Record<string, unknown>).__houseRefs = m.houseRefs));
}

// read once per page load (a hot reload in development must not apply it again)
const w = window as unknown as { __linkRead?: boolean };
const link = w.__linkRead ? null : readLink();
w.__linkRead = true;
if (link) applyLinkEarly(link);

let firstLoadDone = false;

function Intro() {
  const entered = useStore((s) => s.entered);
  const ready = useStore((s) => s.ready);
  const { progress, active } = useProgress();
  // the rest of the house loads after Enter; that later loading must not bring the veil back
  if (ready && !active) firstLoadDone = true;
  const loaded = firstLoadDone;
  if (entered && loaded) return null;
  if (entered) {
    return (
      <div className="veil" aria-live="polite">
        <span>Loading the house {Math.round(progress)}%</span>
      </div>
    );
  }
  return (
    <div className="intro">
      <h1>House, 2035</h1>
      <p>Walk through a one-story house in 2035. The robots in it stay folded away and dark until they have a job.</p>
      <button disabled={!loaded} onClick={() => useStore.getState().set({ entered: true })}>
        {loaded ? 'Enter' : `Loading ${Math.round(progress)}%`}
      </button>
    </div>
  );
}

export function App() {
  const ready = useStore((s) => s.ready);
  const [lateDone, setLateDone] = useState(false);
  const [dpr, setDpr] = useState(DPR_MAX);
  const [quality, setQuality] = useState<'high' | 'low'>(COARSE ? 'low' : 'high');
  const dprNow = useRef(DPR_MAX);
  const decline = () => {
    const d = dprNow.current;
    if (d <= DPR_MIN + 1e-3) {
      setQuality('low');
      return;
    }
    dprNow.current = Math.max(DPR_MIN, Math.round((d - 0.25) * 100) / 100);
    setDpr(dprNow.current);
  };
  const incline = () => {
    const d = dprNow.current;
    if (d >= DPR_MAX - 1e-3) return;
    dprNow.current = Math.min(DPR_MAX, Math.round((d + 0.25) * 100) / 100);
    setDpr(dprNow.current);
  };
  if (import.meta.env.DEV) (window as unknown as { __perf: unknown }).__perf = { dpr, quality };
  useEffect(() => startUrlSync(), []);
  useEffect(() => startTourDriver(), []);
  useEffect(() => startSound(), []);
  useEffect(() => {
    if (!ready || lateDone) return;
    setLateDone(true);
    if (link) applyLinkLate(link);
  }, [ready, lateDone]);
  return (
    <div className="app">
      <Canvas
        shadows={{ type: THREE.PCFShadowMap }}
        dpr={dpr}
        gl={{ antialias: false, powerPreference: 'high-performance', stencil: false }}
        camera={{ fov: 62, near: 0.05, far: 300, position: [14.3, 1.65, 9.3] }}
        onCreated={({ gl }) => {
          gl.outputColorSpace = THREE.SRGBColorSpace;
        }}
      >
        <Suspense fallback={null}>
          <Backdrop />
          <House />
          <InteriorProbe />
          <UnitsLayer />
          <Markers />
          <Dollhouse />
          <SunLight />
          <Post quality={quality} />
        </Suspense>
        <PerformanceMonitor onDecline={decline} onIncline={incline} />
        <CameraRig />
        <Picker />
        <DayClock />
        <InputBinder />
      </Canvas>
      <Hud />
      <Intro />
    </div>
  );
}
