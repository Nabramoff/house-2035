// The house panel, mirrored from the screen by the front door: every unit and whether it is awake.
import { useStore } from '../state/store';
import { ROOM_ORDER, UNITS } from '../units/registry';
import { watchUnit } from '../nav/actions';
import { STATUS_WORD, isLit, roomName } from './words';

export const PANEL_UNITS = UNITS.filter((u) => !u.note);

export function panelSummary(units: ReturnType<typeof useStore.getState>['units']) {
  const moving = PANEL_UNITS.filter((u) => !u.passive);
  const lit = moving.filter((u) => isLit(units[u.id]?.status)).length;
  if (lit === 0) return `All ${moving.length} units asleep.`;
  return `${lit} of ${moving.length} awake.`;
}

export function HousePanel() {
  const open = useStore((s) => s.panelOpen);
  const units = useStore((s) => s.units);
  const privacy = useStore((s) => s.privacy);
  if (!open) return null;
  const rooms = ROOM_ORDER.filter((r) => PANEL_UNITS.some((u) => u.room === r));
  return (
    <aside className="panel" aria-label="House panel">
      <header>
        <h2>House panel</h2>
        <button className="close" onClick={() => useStore.getState().set({ panelOpen: false })} aria-label="Close">
          <svg viewBox="0 0 12 12" width="12" height="12"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.3" /></svg>
        </button>
      </header>
      <p className="summary">{panelSummary(units)}</p>
      <div className="rows">
        {rooms.map((r) => (
          <section key={r}>
            <h3>{roomName(r)}</h3>
            {PANEL_UNITS.filter((u) => u.room === r).map((u) => {
              const st = units[u.id]?.status ?? 'asleep';
              return (
                <button
                  key={u.id}
                  className={`row${isLit(st) ? ' lit' : ''}`}
                  onClick={() => {
                    useStore.getState().set({ card: u.id });
                    watchUnit(u);
                  }}
                >
                  <i />
                  <span className="n">{u.name}</span>
                  <span className="s">{u.passive ? (u.passiveText ?? 'Always on, no camera') : STATUS_WORD[st]}</span>
                </button>
              );
            })}
          </section>
        ))}
      </div>
      <label className="privacy">
        <input type="checkbox" checked={privacy} onChange={(e) => useStore.getState().set({ privacy: e.target.checked })} />
        <span>
          Privacy switch, primary bedroom. {privacy ? 'On: every unit is held asleep.' : 'Off.'}
        </span>
      </label>
    </aside>
  );
}
