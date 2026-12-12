// Rooms with no hardware still get a card, so the absence reads as a decision.
import * as THREE from 'three';
import type { UnitDef, UnitInstance } from '../types';

const nothing = (): UnitInstance => ({ object: new THREE.Group(), cycle: () => [], reset: () => {} });

export const diningNote: UnitDef = {
  id: 'dining-note',
  name: 'Dining room',
  room: 'dining',
  note: true,
  card: [
    'Nothing is installed here. After dinner the tidy unit carries plates and glasses to the sink, and the sink arm takes it from there.',
    'The table is where people sit longest, so nothing in this room watches or waits.',
  ],
  marker: [14.2, 1.2, 2.7],
  view: { pos: [12.7, 1.62, 5.0], look: [14.3, 0.8, 2.5] },
  create: nothing,
};

export const mudroomNote: UnitDef = {
  id: 'bench-note',
  name: 'Mudroom bench',
  room: 'mudroom',
  note: true,
  order: 5,
  card: [
    'No robot at the bench. Shoes, bags and coats are for people to sort.',
    'The laundry unit handles what goes into a hamper and nothing else.',
  ],
  marker: [7.35, 1.05, 7.45],
  view: { pos: [9.1, 1.62, 9.6], look: [7.3, 0.7, 7.3] },
  create: nothing,
};

export const officeNote: UnitDef = {
  id: 'office-note',
  name: 'Office',
  room: 'office',
  note: true,
  card: [
    'Nothing is installed in the office, and no unit comes in unless someone asks it to. Papers and cables stay where they were left.',
    'It doubles as the guest room. Cleaning happens here when someone asks, not on a schedule.',
  ],
  marker: [20.6, 1.25, 8.8],
  view: { pos: [19.1, 1.62, 7.7], look: [21.3, 0.9, 9.6] },
  create: nothing,
};
