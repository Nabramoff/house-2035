import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { useStore } from '../state/store';
import { levels, SUN_STRENGTH, updateLighting } from './lighting';
import { updateNightGlow } from './materials';

const CENTER = new THREE.Vector3(13.1, 0, 5.2);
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

  useFrame(() => {
    const t = useStore.getState().time;
    if (t !== lastTime.current) {
      lastTime.current = t;
      updateLighting(t);
      updateNightGlow();
      const l = sun.current;
      l.position.copy(CENTER).addScaledVector(levels.sunDir, 60);
      l.intensity = SUN_STRENGTH * levels.sun;
      l.color.copy(levels.sunColor);
      l.visible = levels.sun > 0.001;
      shadowState.dirty = true;
      gl.toneMappingExposure = levels.exposure;
      scene.backgroundIntensity = levels.bgIntensity;
      // environment light comes from the interior probe, captured with the baked lighting
    }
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
