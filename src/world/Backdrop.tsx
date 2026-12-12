import { useEffect } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import { useTexture } from '@react-three/drei';
import { setOutdoorEnv } from './materials';

const BASE = import.meta.env.BASE_URL;

/** Distant surroundings: an equirectangular photo used as background and, until the
 *  interior probes are captured, as the environment for reflections. */
export function Backdrop() {
  const scene = useThree((s) => s.scene);
  const gl = useThree((s) => s.gl);
  const tex = useTexture(`${BASE}env/backdrop.jpg`);
  useEffect(() => {
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    scene.background = tex;
    const pm = new THREE.PMREMGenerator(gl);
    const env = pm.fromEquirectangular(tex).texture;
    scene.environment = env;
    setOutdoorEnv(env);
    pm.dispose();
    return () => {
      scene.background = null;
      scene.environment = null;
      setOutdoorEnv(null);
      env.dispose();
    };
  }, [tex, scene, gl]);
  return null;
}
