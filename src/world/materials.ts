// PBR materials built from plan/materials.json. Baked surfaces get four lightmap passes mixed
// in the shader by time of day; unbaked ones (robots, props) use the environment probe.
import * as THREE from 'three';
import table from '../../plan/materials.json';
import { atlasUniforms, levels, type PassName } from './lighting';

export interface MatDef {
  tex?: string;
  map?: boolean;
  tile?: number;
  color?: string;
  rough?: number;
  metal?: number;
  normalScale?: number;
  glass?: boolean;
  frosted?: boolean;
  mirror?: boolean;
  water?: boolean;
  brushed?: boolean;
  clearcoat?: number;
  sheen?: number;
  glowNight?: number;
  emissiveNight?: number;
  texRes?: number;
  img?: string;
}

export const MATS = (table as unknown as { materials: Record<string, MatDef> }).materials;
const BASE = import.meta.env.BASE_URL;

const loader = new THREE.TextureLoader();
const sources = new Map<string, THREE.Texture>();

/** Texture and lightmap loads in flight. `settled` goes up each time they have all arrived, so the
 * room's light probe can be captured again with the house fully textured. */
export const loads = { pending: 0, settled: 0 };
function loadDone() {
  if (--loads.pending === 0) loads.settled++;
}
let anisotropy = 8;
export function setAnisotropy(a: number) {
  anisotropy = a;
}

// Copies made before their image arrives are flagged for upload when it does (flagging them earlier
// makes three warn on every frame until then).
const waiting = new Map<string, THREE.Texture[]>();
function texture(id: string, kind: 'diff' | 'nor' | 'rough', tile: number): THREE.Texture {
  const key = `${id}_${kind}`;
  let src = sources.get(key);
  if (!src) {
    waiting.set(key, []);
    loads.pending++;
    src = loader.load(
      `${BASE}textures/${key}.webp`,
      () => {
        for (const c of waiting.get(key) ?? []) c.needsUpdate = true;
        waiting.delete(key);
        loadDone();
      },
      undefined,
      loadDone,
    );
    src.wrapS = src.wrapT = THREE.RepeatWrapping;
    src.colorSpace = kind === 'diff' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    sources.set(key, src);
  }
  // a copy that shares the image (Texture.clone would flag it for upload at once)
  const t = new THREE.Texture();
  t.source = src.source;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = src.colorSpace;
  t.anisotropy = anisotropy;
  t.repeat.set(1 / tile, 1 / tile);
  const list = waiting.get(key);
  if (list) list.push(t);
  else t.needsUpdate = true;
  return t;
}

// ---- lightmap textures --------------------------------------------------------------------
const lmCache = new Map<string, THREE.Texture>();
const BLACK = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
BLACK.needsUpdate = true;

export function lightmap(atlas: string, pass: PassName): THREE.Texture {
  const key = `${atlas}_${pass}`;
  let t = lmCache.get(key);
  if (!t) {
    loads.pending++;
    t = loader.load(`${BASE}lightmaps/lm_${key}.webp`, loadDone, undefined, loadDone);
    t.flipY = false;
    t.channel = 1;
    t.colorSpace = THREE.SRGBColorSpace;
    t.generateMipmaps = false;
    t.minFilter = THREE.LinearFilter;
    t.magFilter = THREE.LinearFilter;
    lmCache.set(key, t);
  }
  return t;
}

const orig = THREE.ShaderChunk.lights_fragment_maps;
const specStart = orig.indexOf('#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )');
const LM_CHUNK = `
#if defined( RE_IndirectDiffuse )
	#ifdef USE_LIGHTMAP
		vec3 lightMapIrradiance = texture2D( lightMap, vLightMapUv ).rgb * lmWSky
			+ texture2D( lmSunAM, vLightMapUv ).rgb * lmWSunAM
			+ texture2D( lmSunPM, vLightMapUv ).rgb * lmWSunPM
			+ texture2D( lmLamps, vLightMapUv ).rgb * lmWLamps;
		irradiance += lightMapIrradiance;
	#endif
#endif
${orig.slice(specStart)}`;

export function patchLightmapped(mat: THREE.MeshStandardMaterial, atlas: string) {
  const u = atlasUniforms[atlas];
  const extra = {
    lmSunAM: { value: lightmap(atlas, 'sunam') },
    lmSunPM: { value: lightmap(atlas, 'sunpm') },
    lmLamps: { value: lightmap(atlas, 'lamps') },
    lmWSky: u.sky,
    lmWSunAM: u.sunam,
    lmWSunPM: u.sunpm,
    lmWLamps: u.lamps,
  };
  mat.lightMap = lightmap(atlas, 'sky');
  mat.lightMapIntensity = 1;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, extra);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <lightmap_pars_fragment>',
        `#include <lightmap_pars_fragment>
uniform sampler2D lmSunAM;
uniform sampler2D lmSunPM;
uniform sampler2D lmLamps;
uniform vec3 lmWSky;
uniform vec3 lmWSunAM;
uniform vec3 lmWSunPM;
uniform vec3 lmWLamps;`,
      )
      .replace('#include <lights_fragment_maps>', LM_CHUNK);
  };
  mat.customProgramCacheKey = () => 'lm4';
}

// ---- outdoor environment ----------------------------------------------------------------
// The interior probe becomes scene.environment; unbaked outdoor surfaces (the ground beyond the lot)
// keep the outdoor photo instead, or they pick up the colour of the room the visitor stands in.
const outdoorMats = new Set<THREE.MeshStandardMaterial>();
let outdoorEnv: THREE.Texture | null = null;
let outdoorLevel = 1;
export function setOutdoorEnv(t: THREE.Texture | null) {
  outdoorEnv = t;
  for (const m of outdoorMats) {
    m.envMap = t;
    m.needsUpdate = true;
  }
}
/** Light an unbaked outdoor material with the outdoor photo rather than the room probe. */
export function lightOutdoors(m: THREE.MeshStandardMaterial) {
  outdoorMats.add(m);
  m.envMap = outdoorEnv;
  m.envMapIntensity = OUTDOOR_ENV * outdoorLevel;
}
/** The photo is a daytime one: dim it with the daylight. */
export function updateOutdoorEnv(day: number) {
  outdoorLevel = 0.02 + 0.98 * day;
  for (const m of outdoorMats) m.envMapIntensity = OUTDOOR_ENV * outdoorLevel;
}

// ---- material factory --------------------------------------------------------------------
const cache = new Map<string, THREE.Material>();
/** Materials whose emissive follows the lamp level. */
export const nightGlow: { mat: THREE.MeshStandardMaterial; k: number }[] = [];

/** Ambient strength of the outdoor photo on unbaked ground, matched by eye to the baked lawn. */
export const OUTDOOR_ENV = 1.5;

export function makeMaterial(name: string, atlas: string | null, zone = ''): THREE.Material {
  const interiorUnbaked = !atlas && zone !== '' && zone !== 'exterior';
  const key = `${name}|${atlas || ''}|${interiorUnbaked ? 'in' : ''}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const d = MATS[name] || { color: '#ff00ff' };
  let m: THREE.MeshStandardMaterial;
  const needsPhysical = d.clearcoat || d.sheen;
  if (d.glass) {
    const g = new THREE.MeshStandardMaterial({
      color: d.frosted ? new THREE.Color('#f2f2f0') : new THREE.Color('#0a0c0d'),
      roughness: d.frosted ? 0.55 : 0.03,
      metalness: 0,
      transparent: true,
      opacity: d.frosted ? 0.88 : 0.16,
      depthWrite: false,
      envMapIntensity: d.frosted ? 0.4 : 1.4,
    });
    g.name = name;
    cache.set(key, g);
    return g;
  }
  if (needsPhysical) {
    const p = new THREE.MeshPhysicalMaterial();
    if (d.clearcoat) {
      p.clearcoat = d.clearcoat;
      p.clearcoatRoughness = 0.08;
    }
    if (d.sheen) {
      p.sheen = d.sheen;
      p.sheenRoughness = 0.75;
      p.sheenColor = new THREE.Color(d.color || '#ffffff').lerp(new THREE.Color('#ffffff'), 0.3);
    }
    m = p;
  } else {
    m = new THREE.MeshStandardMaterial();
  }
  m.name = name;
  m.color = new THREE.Color(d.color || '#808080');
  m.roughness = d.rough ?? 0.6;
  m.metalness = d.metal ?? 0;
  if (d.tex) {
    const tile = d.tile || 1;
    if (d.map !== false) m.map = texture(d.tex, 'diff', tile);
    m.normalMap = texture(d.tex, 'nor', tile);
    const ns = d.normalScale ?? 0.6;
    m.normalScale = new THREE.Vector2(ns, ns);
    m.roughnessMap = texture(d.tex, 'rough', tile);
  }
  if (d.img) {
    const t = loader.load(`${BASE}${d.img}`);
    t.flipY = false; // glTF UV convention
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = anisotropy;
    m.map = t;
    m.color = new THREE.Color('#ffffff');
  }
  if (d.water) {
    m.transparent = true;
    m.opacity = 0.75;
  }
  if (d.glowNight || d.emissiveNight) {
    m.emissive = new THREE.Color(d.color || '#ffffff');
    m.emissiveIntensity = 0;
    nightGlow.push({ mat: m, k: d.glowNight || d.emissiveNight || 1 });
  }
  if (atlas) {
    patchLightmapped(m, atlas);
    m.envMapIntensity = 0.5;
  } else if (interiorUnbaked) {
    m.envMapIntensity = 0.45;
  } else {
    lightOutdoors(m);
  }
  cache.set(key, m);
  return m;
}

export function updateNightGlow() {
  for (const g of nightGlow) g.mat.emissiveIntensity = g.k * levels.lamps;
}
