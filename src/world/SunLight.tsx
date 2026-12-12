import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { useStore } from '../state/store';
import { levels, SUN_STRENGTH, updateLighting } from './lighting';
import { updateNightGlow, updateOutdoorEnv } from './materials';
import { isOutdoors } from './rooms';

const CENTER = new THREE.Vector3(13.1, 0, 5.2);
/** How far the exposure drops outdoors by day. */
const OUTDOOR_STOP = 0.45;
export const shadowState = { dirty: true, forceFrames: 0 };

export function SunLight() {
  const sun = useRef<THREE.DirectionalLight>(null!);
  const scene = useThree((s) => s.scene);
  const gl = useThree((s) => s.gl);
  const target = useMemo(() => {
    const o = new THREE.Object3D();
    o.position.copy(CENTER);
    return o;
  }, []);
  const lastTime = useRef(-1);
  // eye adaptation: the interior exposure would wash out the garden, so outdoors (and from above) the camera stops down
  const adapt = useRef(1);

  useEffect(() => {
    scene.add(target);
    const l = sun.current;
    l.target = target;
    l.shadow.autoUpdate = false;
    l.shadow.needsUpdate = true;
    const cam = l.shadow.camera as THREE.OrthographicCamera;
    cam.left = -19;
    cam.right = 19;
    cam.top = 19;
    cam.bottom = -19;
    cam.near = 1;
    cam.far = 120;
    cam.updateProjectionMatrix();
    return () => {
      scene.remove(target);
    };
  }, [scene, target]);

  useFrame((state, dt) => {
    const st = useStore.getState();
    const t = st.time;
    if (t !== lastTime.current) {
      lastTime.current = t;
      updateLighting(t);
      updateNightGlow();
      updateOutdoorEnv(levels.day);
      const l = sun.current;
      l.position.copy(CENTER).addScaledVector(levels.sunDir, 60);
      l.intensity = SUN_STRENGTH * levels.sun;
      l.color.copy(levels.sunColor);
      l.visible = levels.sun > 0.001;
      shadowState.dirty = true;
      scene.backgroundIntensity = levels.bgIntensity;
      // environment light comes from the interior probe, captured with the baked lighting
    }
    const cam = state.camera.position;
    const out = st.view === 'dollhouse' || isOutdoors(cam.x, cam.z);
    const want = out ? 1 - OUTDOOR_STOP * levels.day : 1;
    adapt.current += (want - adapt.current) * (1 - Math.exp(-Math.min(dt, 0.1) * 2.5));
    gl.toneMappingExposure = levels.exposure * adapt.current;
    if (shadowState.dirty || shadowState.forceFrames > 0) {
      sun.current.shadow.needsUpdate = true;
      shadowState.dirty = false;
      if (shadowState.forceFrames > 0) shadowState.forceFrames--;
    }
  });

  return (
    <directionalLight
      ref={sun}
      castShadow
      intensity={SUN_STRENGTH}
      shadow-mapSize-width={4096}
      shadow-mapSize-height={4096}
      shadow-bias={-0.00025}
      shadow-normalBias={0.025}
      shadow-radius={2}
    />
  );
}
