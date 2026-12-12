// A light probe captured inside the baked house. The robots and props are not in the
// lightmaps, so this is what makes them sit in the room's light (and what every surface
// reflects). It is captured in the room the visitor is in, again when that room changes,
// when the house and its textures finish loading and as the day moves on.
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { useStore } from '../state/store';
import { houseRefs, isCutaway, setCutaway } from './houseRefs';
import { roomById } from './rooms';
import { loads } from './materials';

const GREAT_ROOM = new THREE.Vector3(14.2, 1.45, 3.6);
/** Rooms whose middle is taken by something tall. */
const OVERRIDE: Record<string, [number, number, number]> = {
  garage: [3.3, 1.4, 6.9], // beside the car, in front of the dock wall
};

function probePoint(roomId: string | null, out: THREE.Vector3) {
  const r = roomId ? roomById(roomId) : undefined;
  if (!r) return out.copy(GREAT_ROOM);
  const o = OVERRIDE[r.id];
  if (o) return out.set(o[0], o[1], o[2]);
  const [x0, z0, x1, z1] = r.rect;
  return out.set((x0 + x1) / 2, 1.35, (z0 + z1) / 2);
}

export function InteriorProbe() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const ready = useStore((s) => s.ready);
  const last = useRef({ time: -1, parts: -1, at: 0, settled: -1, count: 0 });
  const want = useMemo(() => new THREE.Vector3(), []);
  const rig = useMemo(() => {
    const target = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType, generateMipmaps: false });
    const cam = new THREE.CubeCamera(0.1, 60, target);
    cam.position.set(-999, 0, 0);
    const pmrem = new THREE.PMREMGenerator(gl);
    return { target, cam, pmrem, env: null as THREE.Texture | null };
  }, [gl]);

  useEffect(
    () => () => {
      rig.env?.dispose();
      rig.target.dispose();
      rig.pmrem.dispose();
    },
    [rig],
  );

  useFrame((state) => {
    if (!ready) return;
    const st = useStore.getState();
    const n = houseRefs.pickables.length;
    const l = last.current;
    const dt = Math.abs(st.time - l.time);
    probePoint(st.room, want);
    const moved = want.distanceToSquared(rig.cam.position) > 1e-6;
    // the first capture runs while shaders compile and can come out dark, so two more follow it a second apart
    const warming = l.count < 3 && state.clock.elapsedTime - l.at > 1;
    const due = moved || warming || l.parts !== n || l.settled !== loads.settled || dt > 0.2 || (dt > 0 && state.clock.elapsedTime - l.at > 1.5);
    if (!due) return;
    const t0 = performance.now();
    l.time = st.time;
    l.parts = n;
    l.settled = loads.settled;
    l.count++;
    l.at = state.clock.elapsedTime;
    rig.cam.position.copy(want);
    // capture the room without the units, with its ceiling, and without the outdoor background bleeding in
    const units = scene.getObjectByName('units');
    const uv = units?.visible ?? true;
    if (units) units.visible = false;
    const cut = isCutaway();
    if (cut) setCutaway(false);
    const bg = scene.background;
    const env = scene.environment;
    rig.cam.update(gl, scene);
    if (units) units.visible = uv;
    if (cut) setCutaway(true);
    scene.background = bg;
    scene.environment = env;
    const next = rig.pmrem.fromCubemap(rig.target.texture).texture;
    rig.env?.dispose();
    rig.env = next;
    scene.environment = next;
    scene.environmentIntensity = 1;
    if (import.meta.env.DEV) (window as unknown as { __probe: object }).__probe = { ms: performance.now() - t0, at: want.toArray(), room: st.room };
  }, -1);

  return null;
}
