// Everything drawn over the 3D view once the visitor has entered.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useStore, fmtTime } from '../state/store';
import { closeDollhouse, openDollhouse } from '../nav/actions';
import { endTour, startTour } from '../nav/tour';
import { input, setJoystickHooks } from '../nav/input';
import { Bars } from './Bars';
import { UNITS, unitsInRoom } from '../units/registry';
import { Card } from './Card';
import { HousePanel, panelSummary } from './HousePanel';
import { Minimap } from './Minimap';
import { isLit, roomName } from './words';

function WakeRoom() {
  const room = useStore((s) => s.room);
  const units = useStore((s) => s.units);
  const privacy = useStore((s) => s.privacy);
  const here = unitsInRoom(room).filter((u) => !u.note && !u.passive);
  if (!here.length) return null;
  const anyLit = here.some((u) => isLit(units[u.id]?.status));
  return (
    <button
      className={anyLit ? 'on' : ''}
      disabled={privacy && !anyLit}
      title={privacy && !anyLit ? 'The privacy switch is on' : undefined}
      onClick={() => {
        const st = useStore.getState();
        for (const u of here) st.wakeUnit(u.id, !anyLit);
      }}
    >
      {anyLit ? 'Put room to sleep' : 'Wake room'}
    </button>
  );
}

const touchDevice = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;

/** One line on how to move, until the visitor has moved. */
// One line of help per view, shown until the visitor starts moving (or for a while).
const hintSeen = new Set<string>();
const HINTS = {
  walk: touchDevice
    ? 'Drag to look around. Tap the floor to walk there, or hold the lower left corner to move.'
    : 'Drag to look around. Click the floor to walk there, or use W A S D. Double-click for mouse look.',
  dollhouse: touchDevice
    ? 'Drag to turn the house, pinch to zoom. Tap a room to go in.'
    : 'Drag to turn the house, scroll to zoom. Click a room to go in.',
};

function Hint() {
  const view = useStore((s) => s.view);
  return <HintLine key={view} mode={view} />;
}

function HintLine({ mode }: { mode: 'walk' | 'dollhouse' }) {
  const [show, setShow] = useState(() => !hintSeen.has(mode));
  const gliding = useStore((s) => s.gliding);
  const tour = useStore((s) => s.tour.active);
  useEffect(() => {
    if (!show) return;
    const t0 = performance.now();
    const id = window.setInterval(() => {
      const age = performance.now() - t0;
      const moved = input.keys.size > 0 || input.dragging || input.locked || input.joyX !== 0 || input.wheel !== 0;
      if ((moved && age > 800) || age > 14000) {
        hintSeen.add(mode);
        setShow(false);
      }
    }, 250);
    return () => clearInterval(id);
  }, [show, mode]);
  if (!show || gliding || tour) return null;
  return <div className="hint">{HINTS[mode]}</div>;
}

/** The on-screen stick for touch screens. */
function Joystick() {
  const ring = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setJoystickHooks(
      (x, y) => {
        const r = ring.current;
        if (!r) return;
        r.style.left = `${x}px`;
        r.style.top = `${y}px`;
        r.style.opacity = '1';
        if (knob.current) knob.current.style.transform = 'translate(-50%, -50%)';
      },
      (jx, jy) => {
        if (knob.current) knob.current.style.transform = `translate(calc(-50% + ${jx * 34}px), calc(-50% + ${-jy * 34}px))`;
      },
      () => {
        if (ring.current) ring.current.style.opacity = '0';
      },
    );
    return () => setJoystickHooks(null, null, null);
  }, []);
  return (
    <div className="joy" ref={ring} aria-hidden="true">
      <div className="knob" ref={knob} />
    </div>
  );
}

/** The bottom of the screen holds the buttons (on narrow screens), the tour or time bar and a
 * unit's card. Their heights change with wrapping, so the card and bars are stacked by measure. */
function useBottomStack(hud: React.RefObject<HTMLDivElement | null>, entered: boolean) {
  useLayoutEffect(() => {
    const el = hud.current;
    if (!el) return;
    const tools = el.querySelector<HTMLElement>('.tools');
    const bars = el.querySelector<HTMLElement>('.bars');
    const update = () => {
      const r = tools?.getBoundingClientRect();
      const atBottom = !!r && r.top > el.clientHeight / 2;
      const base = atBottom && r ? el.clientHeight - r.top + 8 : 20;
      const bh = bars?.offsetHeight ?? 0;
      // on wide screens the card sits left of a centred bar and only moves up if the two would meet
      const meets = bh > 0 && (atBottom || (bars?.getBoundingClientRect().left ?? 0) < 20 + 330 + 12);
      el.style.setProperty('--bars-bottom', `${base}px`);
      el.style.setProperty('--card-bottom', `${base + (meets ? bh + 8 : 0)}px`);
    };
    const ro = new ResizeObserver(update);
    if (tools) ro.observe(tools);
    if (bars) ro.observe(bars);
    ro.observe(el);
    update();
    return () => ro.disconnect();
  }, [hud, entered]);
}

export function Hud() {
  const hudRef = useRef<HTMLDivElement>(null);
  const entered = useStore((s) => s.entered);
  const room = useStore((s) => s.room);
  const view = useStore((s) => s.view);
  const time = useStore((s) => s.time);
  const units = useStore((s) => s.units);
  const panelOpen = useStore((s) => s.panelOpen);
  const sound = useStore((s) => s.sound);
  const tour = useStore((s) => s.tour.active);
  const dayOpen = useStore((s) => s.dayOpen);
  useBottomStack(hudRef, entered);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.code !== 'Escape') return;
      const st = useStore.getState();
      if (st.card) st.set({ card: null });
      else if (st.panelOpen) st.set({ panelOpen: false });
      else if (st.view === 'dollhouse') closeDollhouse();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  if (!entered) return null;
  const anyLit = UNITS.some((u) => !u.note && isLit(units[u.id]?.status));
  const set = useStore.getState().set;
  return (
    <div className="hud" ref={hudRef}>
      <div className="where">
        <span className="mark">House, 2035</span>
        <span className="room">{view === 'dollhouse' ? 'Whole house' : roomName(room)}</span>
        <span className="time">{fmtTime(time)}</span>
      </div>
      <div className="tools">
        {view === 'walk' && <WakeRoom />}
        <button className={tour ? 'on' : ''} onClick={() => (tour ? endTour() : startTour(0))} aria-pressed={tour}>
          Guided tour
        </button>
        <button className={view === 'dollhouse' ? 'on' : ''} onClick={() => (view === 'dollhouse' ? closeDollhouse() : openDollhouse())} aria-pressed={view === 'dollhouse'}>
          Dollhouse
        </button>
        <button className={dayOpen ? 'on' : ''} onClick={() => set({ dayOpen: !dayOpen, dayPlaying: false })} aria-pressed={dayOpen}>
          Time of day
        </button>
        <button className={`panel-btn${panelOpen ? ' on' : ''}`} onClick={() => useStore.getState().set({ panelOpen: !panelOpen })}>
          <i className={anyLit ? 'lit' : ''} />
          House panel
        </button>
        <button onClick={() => useStore.getState().set({ sound: !sound })} aria-pressed={sound}>
          {sound ? 'Sound on' : 'Sound off'}
        </button>
      </div>
      <div className="status-line" aria-live="polite">{panelSummary(units)}</div>
      <Card />
      <HousePanel />
      <Minimap />
      <Bars />
      <Hint />
      {touchDevice && <Joystick />}
    </div>
  );
}
