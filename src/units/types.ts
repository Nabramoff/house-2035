import type * as THREE from 'three';
import type { Step } from './shared/seq';
import type { StatusLight } from './shared/parts';

export interface UnitView {
  pos: [number, number, number];
  look: [number, number, number];
}

export interface UnitDef {
  /** unique id, also used in ?unit= links */
  id: string;
  /** name on the card and the house panel */
  name: string;
  room: string;
  /** card text: a few plain sentences, as paragraphs */
  card: string[];
  /** marked as further out than the rest */
  speculative?: boolean;
  /** scenarios a card can run; first is the default */
  scenarios?: { id: string; label: string }[];
  /** where the card marker sits */
  marker: [number, number, number];
  /** a good camera pose for watching it work */
  view: UnitView;
  /** clock times (hours) it runs on its own in day mode */
  schedule?: { at: number; scenario?: string }[];
  /** units with no moving hardware (shown on the panel, never "run") */
  passive?: boolean;
  /** a card about a room with no hardware: marker and card only, not on the house panel */
  note?: boolean;
  /** sort order within a room */
  order?: number;
  /** label on the Run button when it should say something more specific */
  runLabel?: string;
  /** what the house panel says for a passive unit */
  passiveText?: string;
  /** a card button that does something other than run a cycle */
  action?: 'panel' | 'privacy';
  create(): UnitInstance;
}

export interface UnitInstance {
  object: THREE.Object3D;
  light?: StatusLight;
  /** full dormant -> working -> dormant cycle */
  cycle(scenario: string): Step[];
  /** wake in place (light on, shutter open, enclosure open, arm ready) */
  wake?(): Step[];
  /** fold back from wherever it is to dormant */
  sleep?(): Step[];
  /** put props and parts back to the dormant state at once */
  reset(): void;
  update?(dt: number): void;
}
