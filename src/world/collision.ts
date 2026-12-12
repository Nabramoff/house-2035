// Walker collision against axis-aligned plan boxes (walls, closed openings, furniture).
import meta from '../generated/house-meta.json';

export type Box = [number, number, number, number];
const STATIC: Box[] = (meta as { collide: Box[] }).collide;
const dynamic = new Map<string, Box | null>();

export function setDynamicBox(id: string, b: Box | null) {
  dynamic.set(id, b);
}

function boxes(): Box[] {
  const out = STATIC.slice();
  for (const b of dynamic.values()) if (b) out.push(b);
  return out;
}

/** Move a circle of radius r from (x, z) by (dx, dz), sliding along boxes. */
export function moveCircle(x: number, z: number, dx: number, dz: number, r: number): [number, number] {
  const all = boxes();
  let nx = x + dx;
  let nz = z + dz;
  for (let iter = 0; iter < 4; iter++) {
    let moved = false;
    for (const [x0, z0, x1, z1] of all) {
      const cx = Math.max(x0, Math.min(nx, x1));
      const cz = Math.max(z0, Math.min(nz, z1));
      const ox = nx - cx;
      const oz = nz - cz;
      const d2 = ox * ox + oz * oz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-10) {
        const d = Math.sqrt(d2);
        nx = cx + (ox / d) * r;
        nz = cz + (oz / d) * r;
      } else {
        // centre inside the box: push out along the shallowest axis
        const pushes = [
          [x0 - r - nx, 0],
          [x1 + r - nx, 0],
          [0, z0 - r - nz],
          [0, z1 + r - nz],
        ];
        pushes.sort((a, b) => Math.abs(a[0]) + Math.abs(a[1]) - (Math.abs(b[0]) + Math.abs(b[1])));
        nx += pushes[0][0];
        nz += pushes[0][1];
      }
      moved = true;
    }
    if (!moved) break;
  }
  return [nx, nz];
}

/** True if a straight walk from a to b keeps clearance r from every box. */
export function segmentClear(ax: number, az: number, bx: number, bz: number, r: number): boolean {
  const all = boxes();
  const len = Math.hypot(bx - ax, bz - az);
  const steps = Math.max(2, Math.ceil(len / 0.1));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = ax + (bx - ax) * t;
    const z = az + (bz - az) * t;
    for (const [x0, z0, x1, z1] of all) {
      const cx = Math.max(x0, Math.min(x, x1));
      const cz = Math.max(z0, Math.min(z, z1));
      if ((x - cx) ** 2 + (z - cz) ** 2 < r * r) return false;
    }
  }
  return true;
}

export function pointFree(x: number, z: number, r: number): boolean {
  return segmentClear(x, z, x, z, r);
}
