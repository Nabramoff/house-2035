// Clicks in the 3D view: walk to a spot on the floor, open the card of a unit, or (in the
// dollhouse) go into the room under the pointer. A soft ring on the floor shows where a click
// would take you.
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { useStore } from '../state/store';
import { houseRefs } from '../world/houseRefs';
import { pointFree } from '../world/collision';
import { EYE, roomAt } from '../world/rooms';
import { input, setClickHandler } from './input';
import { goRoom } from './actions';
import { rig } from './CameraRig';

const ray = new THREE.Raycaster();
ray.firstHitOnly = true;
const ndc = new THREE.Vector2();
const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const tmp = new THREE.Vector3();

function shown(o: THREE.Object3D): boolean {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false;
  return true;
}

function firstHit(objects: THREE.Object3D[], recursive: boolean): THREE.Intersection | null {
  const hits = ray.intersectObjects(objects, recursive);
  for (const h of hits) {
    const m = h.object as THREE.Mesh;
    if (!shown(m)) continue;
    const mat = m.material as THREE.Material;
    if (mat && (mat.transparent && mat.opacity < 0.3)) continue;
    if (m.userData.role === 'glass') continue;
    return h;
  }
  return null;
}

function unitIdOf(o: THREE.Object3D): string | null {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p.userData.unitId) return p.userData.unitId as string;
  return null;
}

/** Nearest free standing spot to (x, z), searching outward a little. */
function freeSpot(x: number, z: number): [number, number] | null {
  if (pointFree(x, z, 0.26)) return [x, z];
  for (let r = 0.15; r <= 0.75; r += 0.15) {
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 8) {
      const px = x + Math.cos(a) * r;
      const pz = z + Math.sin(a) * r;
      if (pointFree(px, pz, 0.26)) return [px, pz];
    }
  }
  return null;
}

/** Where a click on the view would take the visitor, or null. */
function walkTarget(camera: THREE.Camera, nx: number, ny: number): { x: number; z: number; y: number } | null {
  ndc.set(nx, ny);
  ray.setFromCamera(ndc, camera);
  const hit = firstHit(houseRefs.pickables, false);
  if (!hit) return null;
  const n = hit.face ? tmp.copy(hit.face.normal).transformDirection(hit.object.matrixWorld) : tmp.set(0, 1, 0);
  let x = hit.point.x;
  let z = hit.point.z;
  if (n.y > 0.8 && hit.point.y < 0.25) {
    // the floor (or porch, or driveway)
  } else if (Math.abs(n.y) < 0.3) {
    // a wall or the side of something: stop short of it
    x -= ray.ray.direction.x * 0.55;
    z -= ray.ray.direction.z * 0.55;
  } else {
    // the top of furniture: stand beside it, on this side
    if (!ray.ray.intersectPlane(floorPlane, tmp)) return null;
    x = hit.point.x - ray.ray.direction.x * 0.6;
    z = hit.point.z - ray.ray.direction.z * 0.6;
  }
  const spot = freeSpot(x, z);
  if (!spot) return null;
  return { x: spot[0], z: spot[1], y: hit.point.y };
}

export function Picker() {
  const camera = useThree((s) => s.camera);
  const scene = useThree((s) => s.scene);

  const ring = useMemo(() => {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: '#f7f3ec', transparent: true, opacity: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const fill = new THREE.MeshBasicMaterial({ color: '#f7f3ec', transparent: true, opacity: 0.14, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const r = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.225, 48), mat);
    const d = new THREE.Mesh(new THREE.CircleGeometry(0.2, 48), fill);
    for (const m of [r, d]) {
      m.rotation.x = -Math.PI / 2;
      m.renderOrder = 3;
      g.add(m);
    }
    g.visible = false;
    return g;
  }, []);

  useEffect(() => {
    scene.add(ring);
    return () => {
      scene.remove(ring);
    };
  }, [scene, ring]);

  useEffect(() => {
    setClickHandler((nx, ny) => {
      const st = useStore.getState();
      if (!st.entered || !st.ready) return;
      ndc.set(nx, ny);
      ray.setFromCamera(ndc, camera);
      if (rig.mode === 'dollhouse') {
        const hit = firstHit(houseRefs.pickables, false);
        const room = hit ? roomAt(hit.point.x, hit.point.z) : null;
        if (room && !room.hidden) goRoom(room.id);
        return;
      }
      if (rig.mode !== 'walk') return;
      // a unit in front of the house geometry opens its card
      const units = scene.getObjectByName('units');
      const uh = units ? firstHit([units], true) : null;
      const hh = firstHit(houseRefs.pickables, false);
      if (uh && (!hh || uh.distance < hh.distance + 0.02)) {
        const id = unitIdOf(uh.object);
        if (id) {
          st.set({ card: id });
          return;
        }
      }
      const t = walkTarget(camera, nx, ny);
      if (!t) return;
      const dx = t.x - rig.pos.x;
      const dz = t.z - rig.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.2) return;
      // face the way you are going on longer moves; keep the view on short ones
      const yaw = dist > 2.2 ? Math.atan2(-dx, -dz) : rig.yaw;
      const pitch = Math.max(-0.3, Math.min(0.12, rig.pitch));
      st.gotoPose({ pos: [t.x, EYE, t.z], yaw, pitch });
    });
    return () => setClickHandler(null);
  }, [camera, scene]);

  // the hover ring: cheap plane test each frame, checked against the house a few times a second
  const probe = useMemo(() => ({ t: 0, ok: false, x: 0, y: 0, z: 0 }), []);
  useFrame((state) => {
    const st = useStore.getState();
    const active = st.entered && st.ready && rig.mode === 'walk' && input.over && !input.locked && !input.dragging && !st.gliding;
    if (!active) {
      ring.visible = false;
      return;
    }
    if (state.clock.elapsedTime - probe.t > 0.08) {
      probe.t = state.clock.elapsedTime;
      ndc.set(input.px, input.py);
      ray.setFromCamera(ndc, camera);
      const hit = firstHit(houseRefs.pickables, false);
      probe.ok = false;
      if (hit && hit.face && hit.distance < 14) {
        const n = tmp.copy(hit.face.normal).transformDirection(hit.object.matrixWorld);
        if (n.y > 0.8 && hit.point.y < 0.25 && pointFree(hit.point.x, hit.point.z, 0.2)) {
          probe.ok = true;
          probe.x = hit.point.x;
          probe.y = hit.point.y;
          probe.z = hit.point.z;
        }
      }
    }
    ring.visible = probe.ok;
    if (probe.ok) {
      ring.position.set(probe.x, probe.y + 0.004, probe.z);
      const d = camera.position.distanceTo(ring.position);
      ring.scale.setScalar(Math.max(0.8, Math.min(1.6, d / 4)));
    }
  });

  return null;
}
