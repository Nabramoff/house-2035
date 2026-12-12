// Labels and status dots drawn over the house when the roof is off.
import { Html } from '@react-three/drei';
import { useStore } from '../state/store';
import { ROOMS } from '../world/rooms';
import { UNITS } from '../units/registry';
import { goRoom, poseFrom } from '../nav/actions';
import { isLit } from './words';

function Dot({ id, name, pos }: { id: string; name: string; pos: [number, number, number] }) {
  const lit = useStore((s) => isLit(s.units[id]?.status));
  const def = UNITS.find((u) => u.id === id)!;
  return (
    <Html position={pos} center zIndexRange={[30, 20]}>
      <button
        className={`dh-dot${lit ? ' lit' : ''}`}
        title={name}
        aria-label={name}
        onClick={() => {
          const st = useStore.getState();
          st.gotoPose(poseFrom(def.view.pos, def.view.look), false, () => useStore.getState().set({ card: id }));
        }}
      />
    </Html>
  );
}

export function Dollhouse() {
  const view = useStore((s) => s.view);
  const entered = useStore((s) => s.entered);
  if (!entered || view !== 'dollhouse') return null;
  return (
    <>
      {ROOMS.filter((r) => !r.hidden && r.id !== 'hallway').map((r) => {
        const [x0, z0, x1, z1] = r.rect;
        return (
          <Html key={r.id} position={[(x0 + x1) / 2, 2.9, (z0 + z1) / 2]} center zIndexRange={[25, 15]}>
            <button className="dh-room" onClick={() => goRoom(r.id)}>
              {r.name}
            </button>
          </Html>
        );
      })}
      {UNITS.filter((u) => !u.note).map((u) => (
        <Dot key={u.id} id={u.id} name={u.name} pos={[u.marker[0], Math.min(u.marker[1], 1.2), u.marker[2]]} />
      ))}
    </>
  );
}
