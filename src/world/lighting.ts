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

/** Look-development knobs: day and night exposure, how strongly each baked pass shows, how warm the sun bounce stays. */
export const tune = { exposure: 2.4, night: 1.8, sky: 2.6, sun: 1.5, lamps: 1, ceil: 2.5, sunWarm: 0.25 };

// Baked sun strength in Blender is 3.2 (irradiance on a surface facing the sun).
export const SUN_STRENGTH = 3.2;

const tmp = new THREE.Color();
const warm = new THREE.Color('#ffd29a');
const noonSun = new THREE.Color('#fff4e6');
// The baked sky light is blue where a wall sees open sky (red/green 0.72, blue/green 1.25 by a window)
// and near neutral where it sees the oak floor (a ceiling: 0.89, 1.0). A photographer white-balances
// an interior for the light in the middle of the room (0.78, 1.15), and so does this.
const SKY_WB = new THREE.Color(1.22, 0.952, 0.828);
// Outdoors a daylight-balanced camera keeps some of the sky's blue in the shade (and the lawn green).
const SKY_WB_OUT = new THREE.Color(1, 1, 1).lerp(SKY_WB, 0.45);
// Outdoors the sky is only fill for the sun; the boost that brightens the rooms would flatten the garden.
const SKY_GAIN: Record<string, number> = { exterior: 0.5 };
const skyCol = new THREE.Color();
const skyNoon = new THREE.Color(1, 1, 1);
const skyDusk = new THREE.Color(1.0, 0.84, 0.7);
// The sun passes are bounce light off the oak floor and the garden, measured on white walls at
// red/green 1.33 and blue/green 0.575. The camera is balanced for most of that; tune.sunWarm keeps the rest.
const SUN_RAW_RG = 1.33;
const SUN_RAW_BG = 0.575;
const sunWB = new THREE.Color();
const bounceTint = new THREE.Color();
const white = new THREE.Color(1, 1, 1);
// Baked lamps are 2700 K; by day, with the camera balanced for daylight, that reads orange. Nudge them toward 3300 K.
const lampTint = new THREE.Color(0.9, 1.0, 1.2);

/** How far the lamps are on, 0 by day to 1 in the evening. */
function nightLamps(hour: number): number {
  const morning = 1 - smoothstep(6.6, 7.4, hour);
  const evening = smoothstep(18.4, 19.2, hour) * (1 - smoothstep(23.2, 23.9, hour));
  return Math.max(hour < 12 ? morning : 0, evening);
}
/**
 * Lamps left on through the day, per atlas, at a listing-photo level: low in the daylit great room,
 * higher in the service rooms and the bedroom wing, where the pantry, closet and baths have no windows.
 */
const DAY_LAMPS: Record<string, number> = { great: 0.18, ceil: 0.3, service: 0.55, wing: 0.5, exterior: 0 };
const DAY_LAMPS_FIXTURES = 0.35;
/** Lamp level for an atlas (or the glowing shades and bulbs); off late at night. */
export function lampLevel(hour: number, day: number, atlas?: string): number {
  const d = atlas === undefined ? DAY_LAMPS_FIXTURES : (DAY_LAMPS[atlas] ?? DAY_LAMPS_FIXTURES);
  const n = nightLamps(hour);
  return n + (1 - n) * d * day;
}

export function updateLighting(hour: number) {
  const { az, el } = sunAngles(hour);
  sunDir(hour, levels.sunDir);
  const day = smoothstep(-7, 12, el);
  const sunUp = smoothstep(-0.5, 6, el);
  levels.day = day;
  levels.sun = sunUp * (0.35 + 0.65 * smoothstep(2, 30, el));
  levels.sunColor.copy(warm).lerp(noonSun, smoothstep(4, 35, el));
  levels.lamps = lampLevel(hour, day);
  levels.skyTint.copy(skyDusk).lerp(skyNoon, smoothstep(0, 25, el));
  // a camera that exposes for the interior: its own exposure at night, opened up further once the lamps go off
  levels.exposure = (tune.night + (tune.exposure - tune.night) * day) * (1 + 0.31 * (1 - day) * (1 - levels.lamps));
  levels.bgIntensity = 0.06 + 0.94 * day;

  // afternoon bake was made with the sun at 16:30, morning at 9:30
  const pm = smoothstep(11.5, 14.5, hour);
  const sunW = levels.sun;
  const k = tune.sunWarm;
  sunWB.setRGB((1 + k * (SUN_RAW_RG - 1)) / SUN_RAW_RG, 1, (1 + k * (SUN_RAW_BG - 1)) / SUN_RAW_BG);
  for (const a of ATLASES) {
    const u = atlasUniforms[a];
    // ceilings only see light bounced off the floor; a photographer would lift them, and so do we
    const sc = (p: PassName) => (LM.passes[p]?.[a] ?? 0) * Math.PI * (a === 'ceil' ? tune.ceil : 1);
    skyCol.copy(levels.skyTint).multiply(a === 'exterior' ? SKY_WB_OUT : SKY_WB);
    u.sky.value.set(skyCol.r, skyCol.g, skyCol.b).multiplyScalar(day * sc('sky') * tune.sky * (SKY_GAIN[a] ?? 1));
    tmp.copy(bounceTint.copy(levels.sunColor).lerp(white, 0.6)).multiply(sunWB);
    u.sunam.value.set(tmp.r, tmp.g, tmp.b).multiplyScalar(sunW * (1 - pm) * sc('sunam') * tune.sun);
    u.sunpm.value.set(tmp.r, tmp.g, tmp.b).multiplyScalar(sunW * pm * sc('sunpm') * tune.sun);
    u.lamps.value.set(lampTint.r, lampTint.g, lampTint.b).multiplyScalar(lampLevel(hour, day, a) * sc('lamps') * tune.lamps);
  }
  void az;
}
