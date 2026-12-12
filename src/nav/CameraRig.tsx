// One camera for walking, gliding between rooms and the dollhouse overview.
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { useStore } from '../state/store';
import { moveCircle } from '../world/collision';
import { EYE, findPath, lookAngles, roomAt, ROOM_VIEWS } from '../world/rooms';
import { input } from './input';
import { setCutaway } from '../world/houseRefs';

export type RigMode = 'walk' | 'glide' | 'dollhouse' | 'fly';

const start = lookAngles(ROOM_VIEWS.entry.pos, ROOM_VIEWS.entry.look);
export const rig = {
  pos: new THREE.Vector3(ROOM_VIEWS.entry.pos[0], EYE, ROOM_VIEWS.entry.pos[1]),
  yaw: start.yaw,
  pitch: start.pitch,
  mode: 'walk' as RigMode,
  vel: new THREE.Vector2(),
  bob: 0,
  /** standing eye height; a watch pose can lower it until the visitor moves again */
  height: EYE,
  h0: EYE,
  h1: EYE,
  // glide
  curve: null as THREE.CatmullRomCurve3 | null,
  glideT: 0,
  glideDur: 1,
  yaw0: 0,
  pitch0: 0,
  yaw1: 0,
  pitch1: 0,
  straight: true,
  // dollhouse orbit
  orbit: { az: -0.75, polar: 0.92, radius: 27, target: new THREE.Vector3(13.1, 0, 5.2) },
  // fly transition (any pose to any pose)
  flyFrom: new THREE.Vector3(),
  flyTo: new THREE.Vector3(),
  qFrom: new THREE.Quaternion(),
  qTo: new THREE.Quaternion(),
  flyT: 0,
  flyDur: 1.6,
  flyThen: 'walk' as RigMode,
  onArrive: null as null | (() => void),
};

const euler = new THREE.Euler(0, 0, 0, 'YXZ');
const tmpV = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
/** ease that spends less time accelerating: in-out with a cruising middle */
const cruise = (t: number) => {
  const a = 0.22;
  if (t < a) return (t * t) / (2 * a * (1 - a));
  if (t > 1 - a) return 1 - ((1 - t) * (1 - t)) / (2 * a * (1 - a));
  return (t - a / 2) / (1 - a);
};

export function orbitPose(out: THREE.Vector3, q: THREE.Quaternion) {
  const o = rig.orbit;
  out.set(
    o.target.x + o.radius * Math.sin(o.polar) * Math.sin(o.az),
    o.target.y + o.radius * Math.cos(o.polar),
    o.target.z + o.radius * Math.sin(o.polar) * Math.cos(o.az),
  );
  const m = new THREE.Matrix4().lookAt(out, o.target, new THREE.Vector3(0, 1, 0));
  q.setFromRotationMatrix(m);
}

/** Start a glide to a standing pose (walk mode). y lets a watch pose stand lower or higher. */
export function glideTo(x: number, z: number, yaw: number, pitch: number, y = EYE) {
  rig.h0 = rig.height;
  rig.h1 = y;
  const path = findPath([rig.pos.x, rig.pos.z], [x, z]);
  const pts = path.map(([px, pz]) => new THREE.Vector3(px, EYE, pz));
  if (pts.length === 2) pts.splice(1, 0, pts[0].clone().lerp(pts[1], 0.5));
  rig.curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
  const len = rig.curve.getLength();
  rig.glideDur = Math.min(8, Math.max(1.3, len / 1.45 + 0.5));
  rig.glideT = 0;
  rig.yaw0 = rig.yaw;
  rig.pitch0 = rig.pitch;
  rig.yaw1 = yaw;
  rig.pitch1 = pitch;
  rig.straight = path.length <= 2 && len < 4.5;
  rig.mode = 'glide';
  useStore.getState().set({ gliding: true });
}

export function flyTo(pos: THREE.Vector3, q: THREE.Quaternion, then: RigMode, dur = 1.8) {
  rig.flyFrom.copy(curPos);
  rig.qFrom.copy(curQuat);
  rig.flyTo.copy(pos);
  rig.qTo.copy(q);
  rig.flyT = 0;
  rig.flyDur = dur;
  rig.flyThen = then;
  rig.mode = 'fly';
  useStore.getState().set({ gliding: true });
}

const curPos = new THREE.Vector3();
const curQuat = new THREE.Quaternion();

/** The view's shape, kept so the dollhouse can frame the whole house on a narrow screen. */
const view = { aspect: 1.6, fov: 62 };
let fitRadius = 27;

export function enterDollhouse() {
  const p = new THREE.Vector3();
  const q = new THREE.Quaternion();
  // On a tall screen, look along the long side of the house and stand back far enough that
  // its width fits.
  const halfH = Math.tan(THREE.MathUtils.degToRad(view.fov / 2));
  const halfW = halfH * view.aspect;
  if (view.aspect < 1) {
    rig.orbit.az = -1.2;
    fitRadius = Math.min(60, Math.max(27, 11.8 / halfW));
  } else {
    fitRadius = 27;
  }
  rig.orbit.radius = fitRadius;
  orbitPose(p, q);
  setCutaway(true);
  flyTo(p, q, 'dollhouse', 2.0);
}

export function leaveDollhouse(x: number, z: number, yaw: number, pitch: number, y = EYE) {
  rig.height = y;
  rig.pos.set(x, y, z);
  rig.yaw = yaw;
  rig.pitch = pitch;
  euler.set(pitch, yaw, 0);
  const q = new THREE.Quaternion().setFromEuler(euler);
  flyTo(rig.pos.clone(), q, 'walk', 2.0);
  rig.onArrive = () => setCutaway(false);
}

export function CameraRig() {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const lastRoomCheck = useRef(0);
  const goto = useStore((s) => s.goto);

  useEffect(() => {
    if (!goto) return;
    // consume the request so a remount never replays it
    useStore.getState().set({ goto: null });
    const { pose, instant, then } = goto;
    if (instant) {
      rig.height = pose.pos[1] || EYE;
      rig.pos.set(pose.pos[0], rig.height, pose.pos[2]);
      rig.yaw = pose.yaw;
      rig.pitch = pose.pitch;
      rig.mode = 'walk';
      setCutaway(false);
      then?.();
      return;
    }
    if (rig.mode === 'dollhouse' || rig.mode === 'fly') {
      leaveDollhouse(pose.pos[0], pose.pos[2], pose.yaw, pose.pitch, pose.pos[1] || EYE);
      useStore.getState().set({ view: 'walk' });
    } else {
      glideTo(pose.pos[0], pose.pos[2], pose.yaw, pose.pitch, pose.pos[1] || EYE);
    }
    if (then) {
      const prev = rig.onArrive;
      rig.onArrive = () => {
        prev?.();
        then();
      };
    }
  }, [goto]);

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const st = useStore.getState();
    const cam = state.camera as THREE.PerspectiveCamera;
    view.aspect = cam.aspect;
    view.fov = cam.fov;
    input.joyEnabled = rig.mode === 'walk' || rig.mode === 'glide';
    if (rig.mode === 'walk') {
      // look
      rig.yaw = wrap(rig.yaw - input.lookDX * 0.0024);
      rig.pitch = Math.max(-1.25, Math.min(1.25, rig.pitch - input.lookDY * 0.0024));
      // move
      const fwd = (input.keys.has('KeyW') || input.keys.has('ArrowUp') ? 1 : 0) - (input.keys.has('KeyS') || input.keys.has('ArrowDown') ? 1 : 0) + input.joyY;
      const side = (input.keys.has('KeyD') || input.keys.has('ArrowRight') ? 1 : 0) - (input.keys.has('KeyA') || input.keys.has('ArrowLeft') ? 1 : 0) + input.joyX;
      const speed = input.keys.has('ShiftLeft') || input.keys.has('ShiftRight') ? 2.6 : 1.45;
      const sx = Math.sin(rig.yaw);
      const cz = Math.cos(rig.yaw);
      let tx = (-sx * fwd + cz * side) * speed;
      let tz = (-cz * fwd - sx * side) * speed;
      const tl = Math.hypot(tx, tz);
      if (tl > speed) {
        tx *= speed / tl;
        tz *= speed / tl;
      }
      const k = 1 - Math.exp(-dt * 9);
      rig.vel.x += (tx - rig.vel.x) * k;
      rig.vel.y += (tz - rig.vel.y) * k;
      if (Math.abs(rig.vel.x) + Math.abs(rig.vel.y) > 1e-4) {
        const [nx, nz] = moveCircle(rig.pos.x, rig.pos.z, rig.vel.x * dt, rig.vel.y * dt, 0.25);
        rig.pos.x = nx;
        rig.pos.z = nz;
      }
      const sp = Math.hypot(rig.vel.x, rig.vel.y);
      rig.bob += sp * dt * 5.2;
      const bob = st.headBob ? Math.sin(rig.bob) * 0.018 * Math.min(1, sp) : 0;
      if (sp > 0.05) rig.height += (EYE - rig.height) * (1 - Math.exp(-dt * 2.5));
      rig.pos.y = rig.height + bob;
      euler.set(rig.pitch, rig.yaw, 0);
      camera.quaternion.setFromEuler(euler);
      camera.position.copy(rig.pos);
    } else if (rig.mode === 'glide' && rig.curve) {
      rig.glideT = Math.min(1, rig.glideT + dt / rig.glideDur);
      const u = cruise(rig.glideT);
      rig.curve.getPointAt(u, rig.pos);
      rig.height = rig.h0 + (rig.h1 - rig.h0) * ease(rig.glideT);
      rig.pos.y = rig.height;
      let yaw: number;
      let pitch: number;
      if (rig.straight) {
        const e = ease(rig.glideT);
        yaw = rig.yaw0 + wrap(rig.yaw1 - rig.yaw0) * e;
        pitch = rig.pitch0 + (rig.pitch1 - rig.pitch0) * e;
      } else {
        rig.curve.getTangentAt(Math.min(0.999, u + 0.06), tmpV);
        const tyaw = Math.atan2(-tmpV.x, -tmpV.z);
        const a = Math.min(1, rig.glideT / 0.3);
        const b = Math.max(0, (rig.glideT - 0.62) / 0.38);
        const ea = ease(a);
        const eb = ease(b);
        const y01 = rig.yaw0 + wrap(tyaw - rig.yaw0) * ea;
        yaw = y01 + wrap(rig.yaw1 - y01) * eb;
        const p01 = rig.pitch0 * (1 - ea) + -0.04 * ea;
        pitch = p01 + (rig.pitch1 - p01) * eb;
      }
      rig.yaw = wrap(yaw);
      rig.pitch = pitch;
      euler.set(rig.pitch, rig.yaw, 0);
      camera.quaternion.setFromEuler(euler);
      camera.position.copy(rig.pos);
      if (rig.glideT >= 1) {
        rig.mode = 'walk';
        rig.vel.set(0, 0);
        useStore.getState().set({ gliding: false });
        const cb = rig.onArrive;
        rig.onArrive = null;
        cb?.();
      }
    } else if (rig.mode === 'fly') {
      rig.flyT = Math.min(1, rig.flyT + dt / rig.flyDur);
      const e = ease(rig.flyT);
      tmpV.lerpVectors(rig.flyFrom, rig.flyTo, e);
      // lift the path so it clears the roof line
      const lift = Math.sin(Math.PI * e) * 3.5 * (Math.min(rig.flyFrom.y, rig.flyTo.y) < 3 ? 1 : 0);
      tmpV.y += lift;
      camera.position.copy(tmpV);
      tmpQ.slerpQuaternions(rig.qFrom, rig.qTo, ease(Math.min(1, rig.flyT * 1.15)));
      camera.quaternion.copy(tmpQ);
      if (rig.flyT >= 1) {
        rig.mode = rig.flyThen;
        useStore.getState().set({ gliding: false });
        const cb = rig.onArrive;
        rig.onArrive = null;
        cb?.();
      }
    } else if (rig.mode === 'dollhouse') {
      const o = rig.orbit;
      o.az -= input.lookDX * 0.004;
      o.polar = Math.max(0.25, Math.min(1.35, o.polar - input.lookDY * 0.003));
      o.radius = Math.max(11, Math.min(Math.max(48, fitRadius * 1.3), o.radius * Math.exp(input.wheel * 0.0012)));
      orbitPose(tmpV, tmpQ);
      camera.position.lerp(tmpV, 1 - Math.exp(-dt * 12));
      camera.quaternion.slerp(tmpQ, 1 - Math.exp(-dt * 12));
    }
    input.lookDX = 0;
    input.lookDY = 0;
    input.wheel = 0;
    curPos.copy(camera.position);
    curQuat.copy(camera.quaternion);

    if (state.clock.elapsedTime - lastRoomCheck.current > 0.25 && rig.mode !== 'dollhouse') {
      lastRoomCheck.current = state.clock.elapsedTime;
      const r = roomAt(camera.position.x, camera.position.z);
      if (r && r.id !== st.room) st.set({ room: r.id });
    }
  });
  return null;
}
