// The unit card: name, a few plain sentences, and one button that runs the cycle.
import { useStore } from '../state/store';
import { unitById } from '../units/registry';
import { watchUnit } from '../nav/actions';
import { STATUS_WORD, roomName } from './words';

export function Card() {
  const id = useStore((s) => s.card);
  const rt = useStore((s) => (s.card ? s.units[s.card] : undefined));
  const privacy = useStore((s) => s.privacy);
  const def = id ? unitById(id) : undefined;
  if (!def) return null;
  const status = rt?.status ?? 'asleep';
  const busy = status === 'waking' || status === 'working' || status === 'folding';
  const close = () => useStore.getState().set({ card: null });
  const scen = def.scenarios?.length ? def.scenarios : [{ id: '', label: def.runLabel ?? 'Run cycle' }];
  return (
    <aside className="card" aria-label={def.name}>
      <header>
        <h2>{def.name}</h2>
        <button className="close" onClick={close} aria-label="Close">
          <svg viewBox="0 0 12 12" width="12" height="12"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.3" /></svg>
        </button>
      </header>
      <div className="meta">
        <span>{roomName(def.room)}</span>
        {!def.note && (
          <span className={`state ${status}`}>
            <i />
            {STATUS_WORD[status]}
            {rt?.step && busy ? `. ${rt.step}` : ''}
          </span>
        )}
      </div>
      {def.card.map((p, i) => (
        <p key={i}>{p}</p>
      ))}
      {def.speculative && <p className="aside">Further out than the rest of the house. Shown as a possibility, not a product.</p>}
      {def.action === 'panel' && (
        <div className="actions">
          <button onClick={() => useStore.getState().set({ panelOpen: true, card: null })}>Open the house panel</button>
        </div>
      )}
      {def.action === 'privacy' && (
        <div className="actions">
          <button onClick={() => useStore.getState().set({ privacy: !privacy })}>{privacy ? 'Turn privacy off' : 'Turn privacy on'}</button>
        </div>
      )}
      {!def.note && !def.passive && (
        <div className="actions">
          {privacy && status === 'asleep' ? (
            <span className="blocked">The bedroom privacy switch is on. Every unit stays asleep until it is turned off.</span>
          ) : busy || status === 'awake' ? (
            <button onClick={() => useStore.getState().wakeUnit(def.id, false)} disabled={status === 'folding'}>
              {status === 'awake' ? 'Put to sleep' : 'Stop and fold away'}
            </button>
          ) : (
            scen.map((s) => (
              <button key={s.id} onClick={() => watchUnit(def, s.id || true)}>
                {s.label}
              </button>
            ))
          )}
        </div>
      )}
    </aside>
  );
}
