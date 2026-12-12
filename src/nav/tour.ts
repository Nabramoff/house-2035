// The guided tour: every unit and every room card, in the order you would walk the house.
// At each stop the camera glides to the unit, its card opens and its cycle runs. With auto on,
// the tour moves on once the unit has folded away again (or after time to read a card).
import { useStore } from '../state/store';
import { UNITS } from '../units/registry';
import type { UnitDef } from '../units/types';
import { poseFrom } from './actions';

export const TOUR: UnitDef[] = UNITS;

const runnable = (d: UnitDef) => !d.note && !d.passive;

/** Seconds to leave a card without a cycle on screen. */
function readTime(d: UnitDef) {
  const words = d.card.join(' ').split(/\s+/).length;
  return Math.min(16, Math.max(7, words * 0.28));
}

let timer = 0;
let arrivedAt = 0;
let sawActive = false;

function clear() {
  clearTimeout(timer);
  timer = 0;
}

function sleepStop(i: number) {
  const d = TOUR[i];
  if (!d || !runnable(d)) return;
  const st = useStore.getState();
  const s = st.units[d.id]?.status;
  if (s && s !== 'asleep') st.wakeUnit(d.id, false);
}

export function gotoStop(i: number) {
  const st = useStore.getState();
  const n = TOUR.length;
  if (i < 0 || i >= n) return;
  clear();
  if (st.tour.active && st.tour.index !== i) sleepStop(st.tour.index);
  const d = TOUR[i];
  sawActive = false;
  arrivedAt = 0;
  st.set({ tour: { ...st.tour, active: true, index: i }, card: null, panelOpen: false });
  st.gotoPose(poseFrom(d.view.pos, d.view.look), false, () => {
    const now = useStore.getState();
    if (!now.tour.active || now.tour.index !== i) return;
    arrivedAt = performance.now();
    now.set({ card: d.id });
    if (runnable(d)) {
      // a short look before it starts, the way you would stop and watch
      timer = window.setTimeout(() => {
        const s2 = useStore.getState();
        if (s2.tour.active && s2.tour.index === i) s2.runUnit(d.id);
      }, 900);
    } else if (now.tour.auto) {
      timer = window.setTimeout(() => advance(i), readTime(d) * 1000);
    }
  });
}

function advance(from: number) {
  const st = useStore.getState();
  if (!st.tour.active || st.tour.index !== from) return;
  if (from + 1 >= TOUR.length) endTour();
  else gotoStop(from + 1);
}

export function startTour(i = 0) {
  gotoStop(Math.max(0, Math.min(TOUR.length - 1, i)));
}

export function nextStop() {
  const st = useStore.getState();
  if (st.tour.index + 1 >= TOUR.length) endTour();
  else gotoStop(st.tour.index + 1);
}

export function prevStop() {
  gotoStop(Math.max(0, useStore.getState().tour.index - 1));
}

export function endTour() {
  clear();
  const st = useStore.getState();
  st.set({ tour: { ...st.tour, active: false } });
}

export function setTourAuto(auto: boolean) {
  const st = useStore.getState();
  st.set({ tour: { ...st.tour, auto } });
  clear();
  if (!auto || !st.tour.active || !arrivedAt) return;
  const d = TOUR[st.tour.index];
  if (!runnable(d)) timer = window.setTimeout(() => advance(st.tour.index), readTime(d) * 1000);
  else if (sawActive && st.units[d.id]?.status === 'asleep') timer = window.setTimeout(() => advance(st.tour.index), 2500);
}

/** Watch the current stop's unit; once its cycle is over, move on (when auto is on). */
export function startTourDriver(): () => void {
  return useStore.subscribe((s, prev) => {
    if (!s.tour.active) return;
    const d = TOUR[s.tour.index];
    if (!d || !runnable(d)) return;
    const now = s.units[d.id]?.status;
    const before = prev.units[d.id]?.status;
    if (now && now !== 'asleep') sawActive = true;
    if (sawActive && now === 'asleep' && before !== 'asleep' && s.tour.auto) {
      clear();
      const i = s.tour.index;
      timer = window.setTimeout(() => advance(i), 2500);
    }
  });
}
