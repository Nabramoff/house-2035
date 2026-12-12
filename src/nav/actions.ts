// Camera moves the UI asks for: hop to a room, go and watch a unit.
import { useStore, type Pose } from '../state/store';
import { EYE, ROOM_VIEWS } from '../world/rooms';
import type { UnitDef } from '../units/types';
import { enterDollhouse, rig } from './CameraRig';

export function poseFrom(pos: [number, number, number], look: [number, number, number]): Pose {
  const dx = look[0] - pos[0];
  const dy = look[1] - pos[1];
  const dz = look[2] - pos[2];
  return { pos, yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
}

export function roomPose(id: string): Pose | null {
  const v = ROOM_VIEWS[id];
  if (!v) return null;
  return poseFrom([v.pos[0], EYE, v.pos[1]], v.look);
}

export function goRoom(id: string, instant = false, then?: () => void) {
  const p = roomPose(id);
  if (!p) return;
  useStore.getState().gotoPose(p, instant, then);
}

/** Move to the unit's watching spot. With run set, start its cycle once the camera arrives. */
export function watchUnit(def: UnitDef, run?: string | true, instant = false) {
  const st = useStore.getState();
  const pose = poseFrom(def.view.pos, def.view.look);
  const start = () => {
    if (run !== undefined) useStore.getState().runUnit(def.id, run === true ? undefined : run);
  };
  const near = Math.hypot(rig.pos.x - pose.pos[0], rig.pos.z - pose.pos[2]) < 0.5 && Math.abs(rig.yaw - pose.yaw) < 0.4;
  if (near && st.view === 'walk' && rig.mode === 'walk') {
    start();
    return;
  }
  st.gotoPose(pose, instant, start);
}

/** Lift the roof off and look down on the whole house. */
export function openDollhouse() {
  const st = useStore.getState();
  if (st.view === 'dollhouse') return;
  st.set({ view: 'dollhouse', card: null, panelOpen: false });
  enterDollhouse();
}

/** Back down into a room (the one the visitor was in, unless another is given). */
export function closeDollhouse(room?: string) {
  goRoom(room ?? useStore.getState().room);
}
