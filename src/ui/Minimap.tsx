// Floor plan in the corner: rooms, doors, the visitor and every unit's status dot.
import { useEffect, useMemo, useRef } from 'react';
import { useStore } from '../state/store';
import { PLAN, ROOMS } from '../world/rooms';
import { UNITS } from '../units/registry';
import { goRoom } from '../nav/actions';
import { rig } from '../nav/CameraRig';
import { isLit, roomName } from './words';

const PAD = 0.35;
const X0 = -PAD;
const Z0 = -PAD;
const W = 26.2 + 2 * PAD;
const H = 10.4 + 2 * PAD;

/** Wall segments with door and window gaps cut out, in plan coordinates. */
function wallSegments() {
  const segs: { x0: number; z0: number; x1: number; z1: number; ext: boolean }[] = [];
  for (const w of PLAN.walls) {
    const horiz = Math.abs(w.a[1] - w.b[1]) < 1e-6;
    const lo = horiz ? Math.min(w.a[0], w.b[0]) : Math.min(w.a[1], w.b[1]);
    const hi = horiz ? Math.max(w.a[0], w.b[0]) : Math.max(w.a[1], w.b[1]);
    const gaps = PLAN.openings
      .filter((o) => o.wall === w.id && ['door', 'frontdoor', 'opening', 'garage', 'closet', 'slider'].includes(o.type))
      .map((o) => [o.from, o.to] as [number, number])
      .sort((a, b) => a[0] - b[0]);
    let s = lo;
    const push = (a: number, b: number) => {
      if (b - a < 0.02) return;
      if (horiz) segs.push({ x0: a, z0: w.a[1], x1: b, z1: w.a[1], ext: w.id.startsWith('E_') });
      else segs.push({ x0: w.a[0], z0: a, x1: w.a[0], z1: b, ext: w.id.startsWith('E_') });
    };
    for (const [g0, g1] of gaps) {
      push(s, Math.max(s, g0));
      s = Math.max(s, g1);
    }
    push(s, hi);
  }
  return segs;
}

export function Minimap() {
  const room = useStore((s) => s.room);
  const view = useStore((s) => s.view);
  const units = useStore((s) => s.units);
  const me = useRef<SVGGElement>(null);
  const segs = useMemo(wallSegments, []);

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const g = me.current;
      if (g) {
        const deg = (-rig.yaw * 180) / Math.PI;
        g.setAttribute('transform', `translate(${rig.pos.x.toFixed(3)} ${rig.pos.z.toFixed(3)}) rotate(${(deg + 180).toFixed(1)})`);
        g.style.opacity = rig.mode === 'dollhouse' ? '0' : '1';
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <nav className="minimap" aria-label="Floor plan">
      <svg viewBox={`${X0} ${Z0} ${W} ${H}`} preserveAspectRatio="xMidYMid meet">
        {ROOMS.filter((r) => !r.hidden).map((r) => {
          const [x0, z0, x1, z1] = r.rect;
          return (
            <rect
              key={r.id}
              className={`room${r.id === room && view === 'walk' ? ' here' : ''}`}
              x={x0}
              y={z0}
              width={x1 - x0}
              height={z1 - z0}
              onClick={() => goRoom(r.id)}
            >
              <title>{roomName(r.id)}</title>
            </rect>
          );
        })}
        {segs.map((s, i) => (
          <line key={i} className={s.ext ? 'wall ext' : 'wall'} x1={s.x0} y1={s.z0} x2={s.x1} y2={s.z1} />
        ))}
        {UNITS.filter((u) => !u.note).map((u) => (
          <circle key={u.id} className={`unit${isLit(units[u.id]?.status) ? ' lit' : ''}`} cx={u.marker[0]} cy={u.marker[2]} r={0.19}>
            <title>{u.name}</title>
          </circle>
        ))}
        <g ref={me} className="me">
          <path d="M0 0 L-0.9 1.9 A2.1 2.1 0 0 0 0.9 1.9 Z" className="cone" />
          <circle r={0.26} />
        </g>
      </svg>
    </nav>
  );
}
