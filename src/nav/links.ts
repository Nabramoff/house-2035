// Deep links: ?room=kitchen, ?unit=toilet-arm, ?view=dollhouse, ?tour=1, ?time=10:30.
// A link skips the opening screen. While the visitor moves around, the address keeps up.
import { useStore, fmtTime, parseTime } from '../state/store';
import { ROOM_VIEWS } from '../world/rooms';
import { unitById } from '../units/registry';
import { TOUR, startTour } from './tour';
import { openDollhouse, poseFrom, roomPose } from './actions';

const ALIAS: Record<string, string> = {
  foyer: 'entry',
  laundry: 'mudroom',
  bedroom: 'primary',
  'primary-bedroom': 'primary',
  'primary-bath': 'primarybath',
  'hall-bath': 'hallbath',
  bath: 'hallbath',
  bathroom: 'hallbath',
  hall: 'hallway',
};

export interface StartLink {
  room?: string;
  unit?: string;
  dollhouse?: boolean;
  tour?: number;
  time?: number;
}

export const DEFAULT_TIME = 15.5;

export function readLink(): StartLink | null {
  const q = new URLSearchParams(window.location.search);
  const out: StartLink = {};
  const room = q.get('room')?.toLowerCase();
  if (room) {
    const id = ALIAS[room] ?? room;
    if (ROOM_VIEWS[id]) out.room = id;
  }
  const unit = q.get('unit')?.toLowerCase();
  if (unit && unitById(unit)) out.unit = unit;
  if (q.get('view')?.toLowerCase() === 'dollhouse') out.dollhouse = true;
  const tour = q.get('tour');
  if (tour !== null) {
    const n = Number(tour);
    out.tour = Number.isFinite(n) && n >= 1 ? Math.min(TOUR.length, Math.floor(n)) : 1;
  }
  const time = q.get('time');
  if (time) {
    const t = parseTime(time);
    if (t !== null) out.time = Math.max(6, Math.min(24, t));
  }
  return Object.keys(out).length ? out : null;
}

/** Put the camera where the link says before the first frame, and skip the opening screen. */
export function applyLinkEarly(l: StartLink) {
  const st = useStore.getState();
  if (l.time !== undefined) st.set({ time: l.time, dayOpen: true });
  const def = l.unit ? unitById(l.unit) : undefined;
  const pose = def ? poseFrom(def.view.pos, def.view.look) : l.room ? roomPose(l.room) : null;
  if (pose) st.gotoPose(pose, true);
  if (def) st.set({ card: def.id });
  st.set({ entered: true });
}

/** Parts of a link that need the house loaded first. */
export function applyLinkLate(l: StartLink) {
  if (l.tour !== undefined) startTour(l.tour - 1);
  else if (l.dollhouse) openDollhouse();
}

function currentQuery(): string {
  const s = useStore.getState();
  const q = new URLSearchParams();
  if (s.tour.active) q.set('tour', String(s.tour.index + 1));
  else if (s.view === 'dollhouse') q.set('view', 'dollhouse');
  else if (s.card) q.set('unit', s.card);
  else q.set('room', s.room);
  if (Math.abs(s.time - DEFAULT_TIME) > 1e-3) q.set('time', s.time >= 23.999 ? '24:00' : fmtTime(s.time).padStart(5, '0'));
  return q.toString().replace(/%3A/g, ':');
}

/** Keep the address bar in step with where the visitor is. */
export function startUrlSync(): () => void {
  let last = '';
  let t = 0;
  const write = () => {
    t = 0;
    const s = useStore.getState();
    if (!s.entered) return;
    const q = currentQuery();
    if (q === last) return;
    last = q;
    const url = `${window.location.pathname}?${q}${window.location.hash}`;
    window.history.replaceState(null, '', url);
  };
  const unsub = useStore.subscribe((s, p) => {
    if (s.room === p.room && s.card === p.card && s.view === p.view && s.tour === p.tour && s.time === p.time && s.entered === p.entered) return;
    if (!t) t = window.setTimeout(write, 400);
  });
  return () => {
    unsub();
    clearTimeout(t);
  };
}
