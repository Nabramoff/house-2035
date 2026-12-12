// Sun model shared with blender/hf/scene.py. Compass: north is +z (street side), east is -x.
import { Vector3 } from 'three';

export const LAT = 31.0;
export const DECL = 2.0;
export const SOLAR_NOON = 13.33;
const D = Math.PI / 180;

/** Azimuth (from north, clockwise) and elevation in degrees for a clock time in hours. */
export function sunAngles(hour: number): { az: number; el: number } {
  const h = 15 * (hour - SOLAR_NOON) * D;
  const lat = LAT * D;
  const dec = DECL * D;
  const el = Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(h));
  const az = Math.atan2(Math.sin(h), Math.cos(h) * Math.sin(lat) - Math.tan(dec) * Math.cos(lat)) + Math.PI;
  return { az: az / D, el: el / D };
}

/** Unit vector toward the sun in scene coordinates. */
export function sunDir(hour: number, out = new Vector3()): Vector3 {
  const { az, el } = sunAngles(hour);
  const a = az * D;
  const e = el * D;
  return out.set(-Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e));
}

export const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
