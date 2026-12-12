// One light probe captured inside the baked house. The robots and props are not in the
// lightmaps, so this is what makes them sit in the room's light (and what every surface
// reflects). It is captured again when the house finishes loading and as the day moves on.
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { useStore } from '../state/store';
import { houseRefs } from './houseRefs';

const AT = new THREE.Vector3(14.2, 1.45, 3.6);

export function InteriorProbe() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const ready = useStore((s) => s.ready);
  const parts = useRef(0);
  const last = useRef({ time: -1, parts: -1, at: 0 });
  const rig = useMemo(() => {
    const target = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType, generateMipmaps: false });
    const cam = new THREE.CubeCamera(0.1, 60, target);
    cam.position.copy(AT);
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
    parts.current = n;
    const l = last.current;
    const dt = Math.abs(st.time - l.time);
    const due = l.parts !== n || dt > 0.2 || (dt > 0 && state.clock.elapsedTime - l.at > 1.5);
    if (!due) return;
    l.time = st.time;
    l.parts = n;
    l.at = state.clock.elapsedTime;
    // capture the room without the units and without the outdoor background bleeding in
    const units = scene.getObjectByName('units');
    const uv = units?.visible ?? true;
    if (units) units.visible = false;
    const bg = scene.background;
    const env = scene.environment;
    rig.cam.update(gl, scene);
    if (units) units.visible = uv;
    scene.background = bg;
    scene.environment = env;
    const next = rig.pmrem.fromCubemap(rig.target.texture).texture;
    rig.env?.dispose();
    rig.env = next;
    scene.environment = next;
    scene.environmentIntensity = 1;
  }, -1);

  return null;
}
