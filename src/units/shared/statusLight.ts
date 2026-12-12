// Registry of status-light meshes (the only things that bloom).
import { useSyncExternalStore } from 'react';
import type { Object3D } from 'three';

let list: Object3D[] = [];
const live = new Set<Object3D>();
const subs = new Set<() => void>();
// Deferred: lights are registered while units are being built, which can happen during a
// render, so the published list only changes in a microtask afterwards.
let queued = false;
const emit = () => {
  if (queued) return;
  queued = true;
  queueMicrotask(() => {
    queued = false;
    list = [...live];
    subs.forEach((f) => f());
  });
};

export function addStatusLight(o: Object3D) {
  if (!live.has(o)) {
    live.add(o);
    emit();
  }
  return () => {
    live.delete(o);
    emit();
  };
}

export function useStatusLights(): Object3D[] {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => list,
  );
}
