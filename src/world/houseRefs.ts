// References into the loaded house for view modes and picking.
import * as THREE from 'three';
import { MeshBVH, acceleratedRaycast } from 'three-mesh-bvh';

export const houseRefs = {
  root: null as THREE.Object3D | null,
  roof: [] as THREE.Object3D[],
  ceilings: [] as THREE.Object3D[],
  caps: [] as THREE.Object3D[],
  pickables: [] as THREE.Object3D[],
};

const registered = new Set<THREE.Object3D>();
let cutaway = false;

/** Add a loaded part of the house (the house arrives in two files). */
export function registerHouse(root: THREE.Object3D) {
  if (registered.has(root)) return;
  registered.add(root);
  if (!houseRefs.root) houseRefs.root = root;
  root.traverse((o) => {
    const role = o.userData?.role;
    if (!(o as THREE.Mesh).isMesh) return;
    if (role === 'roof') houseRefs.roof.push(o);
    else if (role === 'ceiling') houseRefs.ceilings.push(o);
    else if (role === 'caps') houseRefs.caps.push(o);
    if (role !== 'glass') {
      houseRefs.pickables.push(o);
      bvhQueue.push(o as THREE.Mesh);
    }
  });
  setCutaway(cutaway);
  if (!bvhTimer) bvhTimer = window.setTimeout(buildSome, 0);
}

// Picking rays test the house a few times a second. A bounding volume tree per mesh keeps
// each test well under a millisecond; trees are built a few at a time so no frame stalls long.
const bvhQueue: THREE.Mesh[] = [];
let bvhTimer = 0;
function buildSome() {
  bvhTimer = 0;
  const t0 = performance.now();
  while (bvhQueue.length && performance.now() - t0 < 6) {
    const m = bvhQueue.shift()!;
    const g = m.geometry;
    if (!g.boundsTree) g.boundsTree = new MeshBVH(g, { maxLeafTris: 8 });
    m.raycast = acceleratedRaycast;
  }
  if (bvhQueue.length) bvhTimer = window.setTimeout(buildSome, 20);
}

/** Dollhouse: hide roof and ceilings (they still cast sun shadows when hidden from the camera only). */
export function setCutaway(on: boolean) {
  cutaway = on;
  for (const o of [...houseRefs.roof, ...houseRefs.ceilings]) o.visible = !on;
}

export function isCutaway() {
  return cutaway;
}
