// Bottom-centre controls: the guided tour and the day (time of day) bar.
import { useMemo } from 'react';
import { useStore, fmtTime } from '../state/store';
import { UNITS } from '../units/registry';
import { TOUR, endTour, nextStop, prevStop, setTourAuto } from '../nav/tour';

const DAY0 = 6;
const DAY1 = 24;

function TourBar() {
  const tour = useStore((s) => s.tour);
  if (!tour.active) return null;
  const d = TOUR[tour.index];
  return (
    <div className="bar tour-bar" role="group" aria-label="Guided tour">
      <span className="count">
        {tour.index + 1} of {TOUR.length}
      </span>
      <span className="name">{d?.name}</span>
      <span className="btns">
        <button onClick={prevStop} disabled={tour.index === 0} aria-label="Previous stop">
          Back
        </button>
        <button onClick={() => setTourAuto(!tour.auto)} aria-pressed={tour.auto}>
          {tour.auto ? 'Pause' : 'Play'}
        </button>
        <button onClick={nextStop}>{tour.index + 1 >= TOUR.length ? 'Finish' : 'Next'}</button>
        <button onClick={endTour} className="quiet">
          End tour
        </button>
      </span>
    </div>
  );
}

function DayBar() {
  const open = useStore((s) => s.dayOpen);
  const time = useStore((s) => s.time);
  const playing = useStore((s) => s.dayPlaying);
  const ticks = useMemo(
    () =>
      UNITS.flatMap((u) =>
        (u.schedule || []).map((s) => ({
          at: s.at,
          title: `${fmtTime(s.at)} ${u.name}${s.scenario && u.scenarios ? `: ${u.scenarios.find((x) => x.id === s.scenario)?.label.toLowerCase() ?? ''}` : ''}`,
        })),
      ).sort((a, b) => a.at - b.at),
    [],
  );
  if (!open) return null;
  const set = useStore.getState().set;
  const pct = (h: number) => `${(((h - DAY0) / (DAY1 - DAY0)) * 100).toFixed(2)}%`;
  return (
    <div className="bar day-bar" role="group" aria-label="Time of day">
      <button
        className="play"
        onClick={() => {
          const st = useStore.getState();
          if (!st.dayPlaying && st.time >= DAY1 - 0.01) set({ time: DAY0 });
          set({ dayPlaying: !st.dayPlaying });
        }}
        aria-label={playing ? 'Pause the day' : 'Play the day'}
      >
        {playing ? (
          <svg viewBox="0 0 12 12" width="12" height="12"><path d="M3 2h2v8H3zM7 2h2v8H7z" fill="currentColor" /></svg>
        ) : (
          <svg viewBox="0 0 12 12" width="12" height="12"><path d="M3 1.8v8.4L10 6z" fill="currentColor" /></svg>
        )}
      </button>
      <span className="clock">{fmtTime(time)}</span>
      <div className="track">
        <input
          type="range"
          min={DAY0}
          max={DAY1}
          step={1 / 60}
          value={time}
          aria-label="Time of day"
          onChange={(e) => set({ time: Number(e.target.value) })}
        />
        <div className="ticks" aria-hidden="true">
          {ticks.map((t, i) => (
            <i key={i} style={{ left: pct(t.at) }} title={t.title} />
          ))}
        </div>
        <div className="hours" aria-hidden="true">
          {[6, 9, 12, 15, 18, 21, 24].map((h) => (
            <span key={h} style={{ left: pct(h) }}>
              {h === 24 ? '0:00' : `${h}:00`}
            </span>
          ))}
        </div>
      </div>
      <button className="close" onClick={() => set({ dayOpen: false, dayPlaying: false })} aria-label="Close the day bar">
        <svg viewBox="0 0 12 12" width="12" height="12"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.3" /></svg>
      </button>
    </div>
  );
}

export function Bars() {
  return (
    <div className="bars">
      <TourBar />
      <DayBar />
    </div>
  );
}
