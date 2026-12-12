// Pantry shelf scales: every shelf rests on load cells, wired through a thin graphite strip along
// its front edge. No cameras and no moving parts.
import * as THREE from 'three';
import { M, rbox } from '../shared/parts';
import type { UnitDef, UnitInstance } from '../types';

const SHELVES = [0.45, 0.85, 1.25, 1.65, 2.05];
const T = 0.025;

function make(): UnitInstance {
  const g = new THREE.Group();
  for (const y of SHELVES) {
    const cy = y - T / 2;
    // west run faces +x, east run faces -x, both from z 6.06 to the south run at 7.94
    for (const x of [10.8645, 11.9355]) {
      const s = rbox(0.009, 0.029, 1.86, 0.002, M.shellGraphite, 1);
      s.position.set(x, cy, 7.0);
      g.add(s);
    }
    const s = rbox(1.062, 0.029, 0.009, 0.002, M.shellGraphite, 1);
    s.position.set(11.4, cy, 7.9355);
    g.add(s);
  }
  return { object: g, cycle: () => [], reset: () => {} };
}

export const pantryScales: UnitDef = {
  id: 'pantry-scales',
  name: 'Pantry shelf scales',
  room: 'pantry',
  passive: true,
  passiveText: 'Always on, no camera',
  card: [
    'Each shelf rests on four small load cells; the dark strip on its front edge carries the wiring. When something is taken out or put back, the shelf notices the change in weight, so the house knows roughly how much is left.',
    'There are no cameras in the pantry. The scales cannot read a label, so a new jar is named once by whoever shelves it.',
    'Running low: rolled oats, olive oil, coffee beans.',
  ],
  marker: [11.4, 1.5, 7.6],
  view: { pos: [11.4, 1.62, 6.35], look: [11.4, 1.0, 8.2] },
  create: make,
};
