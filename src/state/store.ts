import { create } from 'zustand';

export type View = 'walk' | 'dollhouse';
export type UnitStatus = 'asleep' | 'waking' | 'awake' | 'working' | 'folding';
export type UnitRequest = 'run' | 'wake' | 'sleep';

export interface UnitRuntime {
  status: UnitStatus;
  /** short description of the current step, e.g. "Scrubbing the bowl" */
  step: string;
  /** increments with every request; the units layer acts on changes */
  req: number;
  reqKind: UnitRequest;
  /** which scenario to run (units with more than one) */
  scenario: string;
}

const blank: UnitRuntime = { status: 'asleep', step: '', req: 0, reqKind: 'run', scenario: '' };

export interface Pose {
  pos: [number, number, number];
  yaw: number;
  pitch: number;
}

interface State {
  entered: boolean;
  /** the house is loaded and registered */
  ready: boolean;
  loaded: number; // 0..1
  view: View;
  room: string;
  time: number; // clock hours, 6..24
  dayPlaying: boolean;
  daySpeed: number; // clock minutes per real second
  units: Record<string, UnitRuntime>;
  card: string | null;
  sound: boolean;
  privacy: boolean;
  /** guided tour: current stop, and whether it moves on by itself */
  tour: { active: boolean; index: number; auto: boolean };
  /** the day bar (time scrubber) is open */
  dayOpen: boolean;
  gliding: boolean;
  panelOpen: boolean;
  headBob: boolean;
  /** requested camera move, consumed by the camera rig */
  goto: { pose: Pose; id: number; instant?: boolean; then?: () => void } | null;
  set: (p: Partial<State>) => void;
  setUnit: (id: string, p: Partial<UnitRuntime>) => void;
  runUnit: (id: string, scenario?: string) => boolean;
  wakeUnit: (id: string, on: boolean) => void;
  gotoPose: (pose: Pose, instant?: boolean, then?: () => void) => void;
}

let gotoId = 0;

export const useStore = create<State>((set, get) => ({
  entered: false,
  ready: false,
  loaded: 0,
  view: 'walk',
  room: 'entry',
  time: 15.5,
  dayPlaying: false,
  daySpeed: 5,
  units: {},
  card: null,
  sound: false,
  privacy: false,
  tour: { active: false, index: 0, auto: true },
  dayOpen: false,
  gliding: false,
  panelOpen: false,
  headBob: false,
  goto: null,
  set: (p) => set(p),
  setUnit: (id, p) =>
    set((s) => ({
      units: {
        ...s.units,
        [id]: { ...(s.units[id] || blank), ...p },
      },
    })),
  runUnit: (id, scenario) => {
    const u = get().units[id] || blank;
    if (get().privacy) return false;
    if (u.status !== 'asleep' && u.status !== 'awake') return false;
    get().setUnit(id, { req: u.req + 1, reqKind: 'run', scenario: scenario || u.scenario || '' });
    return true;
  },
  wakeUnit: (id, on) => {
    const u = get().units[id] || blank;
    if (on && (get().privacy || u.status !== 'asleep')) return;
    if (!on && u.status === 'asleep') return;
    get().setUnit(id, { req: u.req + 1, reqKind: on ? 'wake' : 'sleep' });
  },
  gotoPose: (pose, instant, then) => set({ goto: { pose, id: ++gotoId, instant, then } }),
}));

export const fmtTime = (h: number) => {
  const hh = Math.floor(h) % 24;
  const mm = Math.floor((h - Math.floor(h)) * 60 + 1e-6);
  return `${hh}:${mm.toString().padStart(2, '0')}`;
};

export const parseTime = (s: string): number | null => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const h = Number(m[1]) + Number(m[2]) / 60;
  return h >= 0 && h <= 24 ? h : null;
};
