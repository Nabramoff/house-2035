// Time-of-day lighting: baked lightmap pass weights, sun, sky and lamp levels.
import * as THREE from 'three';
import { sunAngles, sunDir, smoothstep } from './sun';
import lmManifest from '../generated/lightmaps.json';

export type PassName = 'sky' | 'sunam' | 'sunpm' | 'lamps';
export const PASSES: PassName[] = ['sky', 'sunam', 'sunpm', 'lamps'];

interface Manifest {
  passes: Record<string, Record<string, number>>;
  atlases: Record<string, number>;
}
export const LM = lmManifest as unknown as Manifest;
export const ATLASES = Object.keys(LM.atlases);

/** Per-atlas uniforms shared by every material on that atlas. */
export const atlasUniforms: Record<string, Record<PassName, { value: THREE.Vector3 }>> = {};
for (const a of ATLASES) {
  atlasUniforms[a] = {
    sky: { value: new THREE.Vector3() },
    sunam: { value: new THREE.Vector3() },
    sunpm: { value: new THREE.Vector3() },
    lamps: { value: new THREE.Vector3() },
  };
}

/** Global levels consumed by emissive fixtures, background and sun. */
export const levels = {
  day: 1, // 0 night .. 1 full day
  sun: 1, // direct sun factor
  lamps: 0, // 0..1 interior lamps
  sunColor: new THREE.Color(),
  sunDir: new THREE.Vector3(0, 1, 0),
  skyTint: new THREE.Color(),
  exposure: 1,
  bgIntensity: 1,
};

/** Look-development knobs (exposure and how strongly each baked pass shows). */
export const tune = { exposure: 1.25, sky: 2.3, sun: 1.5, lamps: 1, ceil: 2.5 };

// Baked sun strength in Blender is 3.2 (irradiance on a surface facing the sun).
export const SUN_STRENGTH = 3.2;

const tmp = new THREE.Color();
const warm = new THREE.Color('#ffd29a');
const noonSun = new THREE.Color('#fff4e6');
const skyNoon = new THREE.Color(0.98, 0.95, 0.9);
const skyDusk = new THREE.Color(1.0, 0.78, 0.6);
const lampTint = new THREE.Color(1.0, 0.86, 0.68);

/** Lamps on in the dark morning and in the evening. */
export function lampLevel(hour: number): number {
  const morning = 1 - smoothstep(6.6, 7.4, hour);
  const evening = smoothstep(18.4, 19.2, hour) * (1 - smoothstep(23.2, 23.9, hour));
  return Math.max(hour < 12 ? morning : 0, evening);
}

export function updateLighting(hour: number) {
  const { az, el } = sunAngles(hour);
  sunDir(hour, levels.sunDir);
  const day = smoothstep(-7, 12, el);
  const sunUp = smoothstep(-0.5, 6, el);
  levels.day = day;
  levels.sun = sunUp * (0.35 + 0.65 * smoothstep(2, 30, el));
  levels.sunColor.copy(warm).lerp(noonSun, smoothstep(4, 35, el));
  levels.lamps = lampLevel(hour);
  levels.skyTint.copy(skyDusk).lerp(skyNoon, smoothstep(0, 25, el));
  // a camera that exposes for the interior: brighter at dusk and night
  levels.exposure = tune.exposure * (1.0 + 0.9 * (1 - day) * (1 - 0.5 * levels.lamps));
  levels.bgIntensity = 0.06 + 0.94 * day;

  // afternoon bake was made with the sun at 16:30, morning at 9:30
  const pm = smoothstep(11.5, 14.5, hour);
  const sunW = levels.sun;
  for (const a of ATLASES) {
    const u = atlasUniforms[a];
    // ceilings only see light bounced off the floor; a photographer would lift them, and so do we
    const sc = (p: PassName) => (LM.passes[p]?.[a] ?? 0) * Math.PI * (a === 'ceil' ? tune.ceil : 1);
    u.sky.value.set(levels.skyTint.r, levels.skyTint.g, levels.skyTint.b).multiplyScalar(day * sc('sky') * tune.sky);
    tmp.copy(levels.sunColor);
    u.sunam.value.set(tmp.r, tmp.g, tmp.b).multiplyScalar(sunW * (1 - pm) * sc('sunam') * tune.sun);
    u.sunpm.value.set(tmp.r, tmp.g, tmp.b).multiplyScalar(sunW * pm * sc('sunpm') * tune.sun);
    u.lamps.value.set(lampTint.r, lampTint.g, lampTint.b).multiplyScalar(levels.lamps * sc('lamps') * tune.lamps);
  }
  void az;
}
