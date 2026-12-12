// Every unit lives in its own folder under src/units/<name>/index.ts and exports one or more
// UnitDef objects. Adding a unit means adding a folder; nothing else needs to change.
import type { UnitDef } from './types';

const mods = import.meta.glob<Record<string, unknown>>('./*/index.ts', { eager: true });

const isDef = (v: unknown): v is UnitDef =>
  !!v && typeof v === 'object' && typeof (v as UnitDef).id === 'string' && typeof (v as UnitDef).create === 'function';

/** Order used by the house panel, the guided tour and the minimap legend. */
export const ROOM_ORDER = [
  'entry',
  'living',
  'dining',
  'kitchen',
  'pantry',
  'mudroom',
  'garage',
  'hallway',
  'hallbath',
  'office',
  'primary',
  'closet',
  'primarybath',
];

const seen = new Set<string>();
export const UNITS: UnitDef[] = Object.values(mods)
  .flatMap((m) => Object.values(m).filter(isDef))
  .filter((d) => (seen.has(d.id) ? false : (seen.add(d.id), true)))
  .sort((a, b) => ROOM_ORDER.indexOf(a.room) - ROOM_ORDER.indexOf(b.room) || (a.order ?? 0) - (b.order ?? 0));

export const unitById = (id: string) => UNITS.find((u) => u.id === id);
export const unitsInRoom = (room: string) => UNITS.filter((u) => u.room === room);
