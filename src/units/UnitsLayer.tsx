// Mounts every unit in the scene and plays its cycles when the store asks for them.
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { useStore, type UnitRuntime } from '../state/store';
import { UNITS } from './registry';
import { Player, type Step } from './shared/seq';
import type { UnitDef, UnitInstance } from './types';

interface Live {
  def: UnitDef;
  inst: UnitInstance;
  player: Player;
  seenReq: number;
  mode: 'run' | 'wake' | 'sleep' | null;
}

export const liveUnits: Live[] = [];

function prepare(o: THREE.Object3D) {
  o.traverse((m) => {
    const mesh = m as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = false;
      mesh.receiveShadow = true;
    }
  });
}

function play(u: Live, steps: Step[], mode: Live['mode']) {
  u.mode = mode;
  u.player.play(steps);
}

/** Fold a unit back to dormant from wherever it is. */
function foldNow(u: Live) {
  const steps = u.inst.sleep?.();
  if (steps && steps.length) play(u, steps, 'sleep');
  else {
    u.player.stop();
    u.inst.reset();
    useStore.getState().setUnit(u.def.id, { status: 'asleep', step: '' });
  }
}

export function UnitsLayer() {
  const scene = useThree((s) => s.scene);
  const live = useMemo<Live[]>(
    () =>
      UNITS.map((def) => {
        const inst = def.create();
        prepare(inst.object);
        inst.object.userData.unitId = def.id;
        return { def, inst, player: new Player(), seenReq: 0, mode: null };
      }),
    [],
  );

  useEffect(() => {
    const group = new THREE.Group();
    group.name = 'units';
    liveUnits.length = 0;
    const units: Record<string, UnitRuntime> = {};
    for (const u of live) {
      liveUnits.push(u);
      group.add(u.inst.object);
      units[u.def.id] = { status: 'asleep', step: '', req: 0, reqKind: 'run', scenario: u.def.scenarios?.[0]?.id ?? '' };
      const id = u.def.id;
      u.player.onStatus = (s) => useStore.getState().setUnit(id, { status: s });
      u.player.onLabel = (l) => useStore.getState().setUnit(id, { step: l });
      u.player.onDone = () => {
        const m = u.mode;
        u.mode = null;
        if (m === 'wake') useStore.getState().setUnit(id, { status: 'awake', step: '' });
        else useStore.getState().setUnit(id, { status: 'asleep', step: '' });
      };
    }
    scene.add(group);
    useStore.getState().set({ units });
    if (import.meta.env.DEV) {
      const w = window as unknown as Record<string, unknown>;
      w.__units = live;
      import('./shared/arm').then((m) => (w.__Arm = m.Arm));
      // run a whole cycle offline and report IK misses and duration
      w.__check = (id: string, scenario = '') => {
        const u = live.find((x) => x.def.id === id);
        if (!u) return 'no unit';
        const A = w.__Arm as { misses: number; lastMiss: number[] };
        const m0 = A.misses;
        const misses: string[] = [];
        let label = '';
        u.inst.reset();
        const p = new Player();
        p.onLabel = (l) => (label = l);
        p.play(u.inst.cycle(scenario));
        let t = 0;
        let last = A.misses;
        while (p.playing && t < 600) {
          p.tick(1 / 30);
          u.inst.update?.(1 / 30);
          t += 1 / 30;
          if (A.misses !== last) {
            if (misses.length < 12) misses.push(`${t.toFixed(1)}s ${label} ${A.lastMiss.join(',')}`);
            last = A.misses;
          }
        }
        u.inst.reset();
        return { seconds: +t.toFixed(1), misses: A.misses - m0, where: misses };
      };
      // jump a unit's cycle forward by some seconds, for checking poses
      w.__seek = (id: string, seconds: number, scenario = '') => {
        const u = live.find((x) => x.def.id === id);
        if (!u) return 'no unit';
        u.inst.reset();
        play(u, u.inst.cycle(scenario), 'run');
        for (let t = 0; t < seconds; t += 1 / 60) {
          u.player.tick(1 / 60);
          u.inst.update?.(1 / 60);
        }
        for (let i = 0; i < 120; i++) u.inst.update?.(1 / 60);
        return useStore.getState().units[id]?.step;
      };
    }

    const unsub = useStore.subscribe((s, prev) => {
      for (const u of live) {
        const r = s.units[u.def.id];
        if (!r || r.req === u.seenReq) continue;
        u.seenReq = r.req;
        if (u.def.passive) continue;
        if (r.reqKind === 'run') {
          if (u.mode === 'run') continue;
          play(u, u.inst.cycle(r.scenario || u.def.scenarios?.[0]?.id || ''), 'run');
        } else if (r.reqKind === 'wake') {
          if (u.mode) continue;
          const w = u.inst.wake?.();
          if (w && w.length) play(u, w, 'wake');
        } else if (r.reqKind === 'sleep') {
          if (u.mode === 'sleep') continue;
          foldNow(u);
        }
      }
      if (s.privacy && !prev.privacy) {
        for (const u of live) {
          const st = s.units[u.def.id]?.status;
          if (st && st !== 'asleep' && u.mode !== 'sleep') foldNow(u);
        }
      }
    });
    return () => {
      unsub();
      scene.remove(group);
    };
  }, [live, scene]);

  // scheduled runs while the day plays
  const sched = useMemo(() => ({ last: useStore.getState().time }), []);
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const st = useStore.getState();
    if (st.dayPlaying && st.entered) {
      const t0 = sched.last;
      const t1 = st.time;
      if (t1 > t0 && t1 - t0 < 1) {
        for (const u of live) {
          for (const s of u.def.schedule || []) {
            if (s.at > t0 && s.at <= t1) st.runUnit(u.def.id, s.scenario);
          }
        }
      }
    }
    sched.last = st.time;
    const paused = import.meta.env.DEV && (window as unknown as Record<string, unknown>).__pause === true;
    for (const u of live) {
      if (u.player.playing && !paused) u.player.tick(dt);
      u.inst.update?.(dt);
    }
  });

  return null;
}
