// Rooms, viewpoints and the walking graph used by tour hops.
import plan from '../../plan/house.json';
import { segmentClear } from './collision';

export interface Room {
  id: string;
  name: string;
  rect: [number, number, number, number];
  zone: string;
  hidden?: boolean;
}

interface PlanJson {
  ceiling: number;
  rooms: Room[];
  walls: { id: string; a: [number, number]; b: [number, number]; t: number }[];
  openings: { id: string; wall: string; type: string; from: number; to: number; sill?: number; head?: number }[];
  outline: [number, number][];
}
export const PLAN = plan as unknown as PlanJson;
export const ROOMS = PLAN.rooms;
export const EYE = 1.65;

export interface View {
  pos: [number, number];
  look: [number, number, number];
}

/** Where a visitor stands when they hop to a room. */
export const ROOM_VIEWS: Record<string, View> = {
  entry: { pos: [14.3, 9.3], look: [17.6, 1.25, 2.4] },
  living: { pos: [20.5, 5.4], look: [16.6, 1.0, 0.8] },
  dining: { pos: [15.4, 5.3], look: [12.6, 1.0, 1.0] },
  kitchen: { pos: [12.1, 4.9], look: [8.6, 1.0, 0.6] },
  pantry: { pos: [11.4, 6.45], look: [11.4, 1.0, 8.3] },
  mudroom: { pos: [8.4, 6.6], look: [10.2, 0.9, 8.2] },
  garage: { pos: [6.3, 9.7], look: [2.2, 1.0, 4.6] },
  hallway: { pos: [16.7, 6.6], look: [22.4, 1.25, 6.6] },
  hallbath: { pos: [17.0, 7.75], look: [17.8, 0.8, 10.1] },
  office: { pos: [19.5, 7.8], look: [21.6, 1.0, 10.0] },
  primary: { pos: [21.9, 5.3], look: [25.4, 0.9, 2.6] },
  closet: { pos: [23.8, 6.45], look: [25.9, 1.2, 6.9] },
  primarybath: { pos: [23.8, 7.95], look: [25.6, 0.8, 9.8] },
};

export function roomAt(x: number, z: number): Room | null {
  for (const r of ROOMS) {
    const [x0, z0, x1, z1] = r.rect;
    if (x >= x0 && x <= x1 && z >= z0 && z <= z1) return r;
  }
  return null;
}

/** Outside every room, with a margin that covers wall thickness and doorways. */
export function isOutdoors(x: number, z: number, margin = 0.35): boolean {
  for (const r of ROOMS) {
    const [x0, z0, x1, z1] = r.rect;
    if (x >= x0 - margin && x <= x1 + margin && z >= z0 - margin && z <= z1 + margin) return false;
  }
  return true;
}

export function roomById(id: string): Room | undefined {
  return ROOMS.find((r) => r.id === id);
}

/** yaw/pitch for looking from (x, EYE, z) at a point. yaw 0 looks toward -z. */
export function lookAngles(pos: [number, number], look: [number, number, number]) {
  const dx = look[0] - pos[0];
  const dz = look[2] - pos[1];
  const dy = look[1] - EYE;
  const yaw = Math.atan2(-dx, -dz);
  const pitch = Math.atan2(dy, Math.hypot(dx, dz));
  return { yaw, pitch };
}

// ---- walking graph -------------------------------------------------------------------------
type P = [number, number];
let nodes: P[] | null = null;

function wallById(id: string) {
  return PLAN.walls.find((w) => w.id === id)!;
}

function buildNodes(): P[] {
  const out: P[] = [];
  for (const v of Object.values(ROOM_VIEWS)) out.push(v.pos);
  for (const r of ROOMS) {
    if (r.hidden) continue;
    out.push([(r.rect[0] + r.rect[2]) / 2, (r.rect[1] + r.rect[3]) / 2]);
  }
  for (const o of PLAN.openings) {
    if (!['door', 'opening'].includes(o.type)) continue;
    const w = wallById(o.wall);
    const horiz = Math.abs(w.a[1] - w.b[1]) < 1e-6;
    const s = (o.from + o.to) / 2;
    for (const off of [-0.55, 0, 0.55]) {
      out.push(horiz ? [s, w.a[1] + off] : [w.a[0] + off, s]);
    }
  }
  return out;
}

const R = 0.24;

/** Shortest clear path between two plan points through the node graph. */
export function findPath(a: P, b: P): P[] {
  if (segmentClear(a[0], a[1], b[0], b[1], R)) return [a, b];
  nodes = nodes || buildNodes();
  const pts: P[] = [a, b, ...nodes];
  const n = pts.length;
  const dist = new Array(n).fill(Infinity);
  const prev = new Array(n).fill(-1);
  const done = new Array(n).fill(false);
  dist[0] = 0;
  const edge = new Map<number, boolean>();
  const clear = (i: number, j: number) => {
    const k = i < j ? i * 10000 + j : j * 10000 + i;
    let v = edge.get(k);
    if (v === undefined) {
      v = segmentClear(pts[i][0], pts[i][1], pts[j][0], pts[j][1], R);
      edge.set(k, v);
    }
    return v;
  };
  for (let it = 0; it < n; it++) {
    let u = -1;
    for (let i = 0; i < n; i++) if (!done[i] && (u < 0 || dist[i] < dist[u])) u = i;
    if (u < 0 || dist[u] === Infinity) break;
    if (u === 1) break;
    done[u] = true;
    for (let v = 0; v < n; v++) {
      if (done[v] || v === u) continue;
      const d = Math.hypot(pts[u][0] - pts[v][0], pts[u][1] - pts[v][1]);
      if (dist[u] + d >= dist[v]) continue;
      if (!clear(u, v)) continue;
      dist[v] = dist[u] + d;
      prev[v] = u;
    }
  }
  if (prev[1] < 0) return [a, b];
  const path: P[] = [];
  for (let v = 1; v >= 0; v = prev[v]) path.unshift(pts[v]);
  // shortcut pass
  const out: P[] = [path[0]];
  let i = 0;
  while (i < path.length - 1) {
    let j = path.length - 1;
    while (j > i + 1 && !segmentClear(path[i][0], path[i][1], path[j][0], path[j][1], R)) j--;
    out.push(path[j]);
    i = j;
  }
  return out;
}
