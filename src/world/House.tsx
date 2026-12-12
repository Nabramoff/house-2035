import { Suspense, useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useGLTF } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { lightOutdoors, makeMaterial, patchLightmapped, setAnisotropy } from './materials';
import { registerHouse } from './houseRefs';
import { useStore } from '../state/store';
import { shadowState } from './SunLight';

const BASE = import.meta.env.BASE_URL;
export const HOUSE_URL = `${BASE}models/house.glb`;
export const HOUSE_B_URL = `${BASE}models/house-b.glb`;

function extrasOf(o: THREE.Object3D): Record<string, unknown> {
  let p: THREE.Object3D | null = o;
  while (p) {
    if (p.userData && (p.userData.role !== undefined || p.userData.atlas !== undefined)) return p.userData;
    p = p.parent;
  }
  return {};
}

// Poly Haven materials keep their own textures; baked copies get the lightmap patch per atlas.
const phCache = new Map<string, THREE.Material>();
function phMaterial(src: THREE.MeshStandardMaterial, atlas: string | null, zone: string): THREE.Material {
  const key = `${src.name}|${atlas || ''}|${atlas ? '' : zone}`;
  const hit = phCache.get(key);
  if (hit) return hit;
  const m = src.clone();
  if (m.map) m.map.anisotropy = 4;
  if (atlas) {
    patchLightmapped(m, atlas);
    m.envMapIntensity = 0.5;
  } else if (zone === 'exterior' || zone === '') {
    lightOutdoors(m);
  } else {
    m.envMapIntensity = 0.45;
  }
  phCache.set(key, m);
  return m;
}

// Ground beyond the lot is seen from far above in the dollhouse, where a single texture scale
// shows as a grid. Mixing in the same texture at a second, unrelated scale hides the repeat.
const FAR_GROUND = new Set(['grass', 'asphalt', 'concrete_ext']);
const farCache = new Map<string, THREE.Material>();
function farGround(name: string): THREE.Material {
  const hit = farCache.get(name);
  if (hit) return hit;
  const m = (makeMaterial(name, null, '') as THREE.MeshStandardMaterial).clone();
  lightOutdoors(m);
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <map_fragment>',
      `#ifdef USE_MAP
        diffuseColor *= mix(texture2D(map, vMapUv), texture2D(map, vMapUv * 0.29 + vec2(0.37, 0.71)), 0.5);
      #endif`,
    );
  };
  m.customProgramCacheKey = () => 'far-ground';
  farCache.set(name, m);
  return m;
}

function prepareHouse(scene: THREE.Object3D) {
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const ex = extrasOf(mesh);
    const role = String(ex.role || '');
    const zone = String(ex.zone || '');
    const atlas = role === 'glass' || role === 'caps' || role === 'unbaked' ? null : String(ex.atlas || '') || null;
    const src = mesh.material as THREE.MeshStandardMaterial;
    mesh.material = src.name.startsWith('PH_')
      ? phMaterial(src, atlas, zone)
      : role === 'unbaked' && FAR_GROUND.has(src.name)
        ? farGround(src.name)
        : makeMaterial(src.name, atlas, zone);
    mesh.userData.role = role;
    mesh.userData.atlas = atlas;
    mesh.userData.zone = zone;
    if (role === 'glass') {
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.renderOrder = 2;
    } else {
      mesh.castShadow = role !== 'caps';
      mesh.receiveShadow = role !== 'caps';
    }
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
  });
  return scene;
}

function HousePart({ url, onReady }: { url: string; onReady?: () => void }) {
  const gltf = useGLTF(url);
  const gl = useThree((s) => s.gl);
  setAnisotropy(Math.min(8, gl.capabilities.getMaxAnisotropy()));
  const root = useMemo(() => prepareHouse(gltf.scene), [gltf]);
  useEffect(() => {
    registerHouse(root);
    shadowState.forceFrames = 2;
    onReady?.();
  }, [root, onReady]);
  return <primitive object={root} />;
}

const markReady = () => useStore.getState().set({ ready: true });

/** The part seen on arrival loads first; the bedroom wing and service rooms follow after Enter. */
export function House() {
  const entered = useStore((s) => s.entered);
  const ready = useStore((s) => s.ready);
  return (
    <>
      <HousePart url={HOUSE_URL} onReady={markReady} />
      {entered && ready && (
        <Suspense fallback={null}>
          <HousePart url={HOUSE_B_URL} />
        </Suspense>
      )}
    </>
  );
}

useGLTF.preload(HOUSE_URL);
