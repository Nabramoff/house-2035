import type { UnitStatus } from '../state/store';
import { ROOMS } from '../world/rooms';

export const STATUS_WORD: Record<UnitStatus, string> = {
  asleep: 'Asleep',
  waking: 'Waking',
  awake: 'Awake',
  working: 'Working',
  folding: 'Folding away',
};

export const roomName = (id: string) => ROOMS.find((r) => r.id === id)?.name ?? id;

/** Lit means the status light is on: anything but asleep. */
export const isLit = (s: UnitStatus | undefined) => !!s && s !== 'asleep';
