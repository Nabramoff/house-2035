// Small markers next to each unit, shown for the room the visitor is in.
import { Html } from '@react-three/drei';
import { useStore } from '../state/store';
import { UNITS } from '../units/registry';
import { isLit } from './words';

/** Rooms that read as one open space share their markers. */
const GROUPS: string[][] = [['entry', 'living', 'dining', 'kitchen']];
const groupOf = (room: string) => GROUPS.find((g) => g.includes(room)) ?? [room];

function Marker({ id, name, pos, note }: { id: string; name: string; pos: [number, number, number]; note?: boolean }) {
  const status = useStore((s) => s.units[id]?.status);
  const open = useStore((s) => s.card === id);
  return (
    <Html position={pos} center zIndexRange={[20, 10]} style={{ pointerEvents: 'none' }}>
      <button
        className={`marker${isLit(status) ? ' lit' : ''}${open ? ' open' : ''}${note ? ' note' : ''}`}
        onClick={(e) => {
          e.stopPropagation();
          useStore.getState().set({ card: open ? null : id });
        }}
      >
        <span className="dot" />
        <span className="label">{name}</span>
      </button>
    </Html>
  );
}

export function Markers() {
  const room = useStore((s) => s.room);
  const view = useStore((s) => s.view);
  const entered = useStore((s) => s.entered);
  const tour = useStore((s) => s.tour.active);
  if (!entered || view !== 'walk') return null;
  const group = groupOf(room);
  return (
    <>
      {UNITS.filter((u) => group.includes(u.room) && !(tour && u.note)).map((u) => (
        <Marker key={u.id} id={u.id} name={u.name} pos={u.marker} note={u.note} />
      ))}
    </>
  );
}
