// Keyboard, mouse, pointer lock and touch input. Read by the camera rig each frame.
export const input = {
  keys: new Set<string>(),
  lookDX: 0,
  lookDY: 0,
  wheel: 0,
  joyX: 0,
  joyY: 0,
  locked: false,
  dragging: false,
  /** pointer position in normalized device coordinates, and whether it is over the view */
  px: 0,
  py: 0,
  over: false,
  /** the on-screen stick only makes sense while walking */
  joyEnabled: true,
};

type ClickHandler = (x: number, y: number) => void;
let onClick: ClickHandler | null = null;
export function setClickHandler(fn: ClickHandler | null) {
  onClick = fn;
}

const typing = (e: Event) => {
  const t = e.target as HTMLElement | null;
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
};

export function attachInput(el: HTMLElement) {
  const down = (e: KeyboardEvent) => {
    if (typing(e)) return;
    input.keys.add(e.code);
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  };
  const up = (e: KeyboardEvent) => input.keys.delete(e.code);
  const blur = () => input.keys.clear();

  let sx = 0;
  let sy = 0;
  let moved = 0;
  let mouseDown = false;
  const md = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    if (e.button !== 0) return;
    mouseDown = true;
    moved = 0;
    sx = e.clientX;
    sy = e.clientY;
    el.setPointerCapture(e.pointerId);
  };
  const mm = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    const r = el.getBoundingClientRect();
    input.px = ((e.clientX - r.left) / r.width) * 2 - 1;
    input.py = -((e.clientY - r.top) / r.height) * 2 + 1;
    input.over = true;
    if (input.locked) {
      input.lookDX += e.movementX;
      input.lookDY += e.movementY;
      return;
    }
    if (!mouseDown) return;
    const dx = e.clientX - sx;
    const dy = e.clientY - sy;
    sx = e.clientX;
    sy = e.clientY;
    moved += Math.abs(dx) + Math.abs(dy);
    if (moved > 4) {
      input.dragging = true;
      // drag the view: moving the mouse right turns the view left, like grabbing the scene
      input.lookDX -= dx * 0.9;
      input.lookDY -= dy * 0.9;
    }
  };
  const mu = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    if (!mouseDown) return;
    mouseDown = false;
    input.dragging = false;
    if (moved <= 4 && !input.locked && onClick) {
      const r = el.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * 2 - 1;
      const y = -((e.clientY - r.top) / r.height) * 2 + 1;
      // wait a moment so a double-click (mouse look) does not also count as a click
      clearTimeout(pending);
      pending = window.setTimeout(() => onClick?.(x, y), 230);
    }
  };
  let pending = 0;
  const dbl = () => {
    clearTimeout(pending);
    if (!input.locked) el.requestPointerLock?.();
  };
  const leave = () => {
    input.over = false;
  };
  const plc = () => {
    input.locked = document.pointerLockElement === el;
  };
  const wheel = (e: WheelEvent) => {
    input.wheel += e.deltaY;
    e.preventDefault();
  };

  // touch: left half joystick, right half look, tap to move
  const touches = new Map<number, { x: number; y: number; sx: number; sy: number; joy: boolean; t: number; moved: number }>();
  const ts = (e: TouchEvent) => {
    for (const t of Array.from(e.changedTouches)) {
      const joy = input.joyEnabled && t.clientX < window.innerWidth * 0.33 && t.clientY > window.innerHeight * 0.45;
      touches.set(t.identifier, { x: t.clientX, y: t.clientY, sx: t.clientX, sy: t.clientY, joy, t: performance.now(), moved: 0 });
      if (joy) joyStart?.(t.clientX, t.clientY);
    }
    e.preventDefault();
  };
  // two fingers on the view pinch to zoom (the dollhouse uses it) instead of turning
  let pinchD = 0;
  const lookTouches = () => [...touches.values()].filter((s) => !s.joy);
  const tm = (e: TouchEvent) => {
    let ldx = 0;
    let ldy = 0;
    for (const t of Array.from(e.changedTouches)) {
      const s = touches.get(t.identifier);
      if (!s) continue;
      const dx = t.clientX - s.x;
      const dy = t.clientY - s.y;
      s.moved += Math.abs(dx) + Math.abs(dy);
      s.x = t.clientX;
      s.y = t.clientY;
      if (s.joy) {
        const jx = (t.clientX - s.sx) / 50;
        const jy = (t.clientY - s.sy) / 50;
        const l = Math.hypot(jx, jy);
        const k = l > 1 ? 1 / l : 1;
        input.joyX = jx * k;
        input.joyY = -jy * k;
        joyMove?.(input.joyX, input.joyY);
      } else {
        ldx += dx;
        ldy += dy;
      }
    }
    const looks = lookTouches();
    if (looks.length >= 2) {
      const d = Math.hypot(looks[0].x - looks[1].x, looks[0].y - looks[1].y);
      if (pinchD > 0) input.wheel -= (d - pinchD) * 4;
      pinchD = d;
      for (const s of looks) s.moved += 100;
    } else if (looks.length === 1) {
      pinchD = 0;
      input.lookDX -= ldx * 1.3;
      input.lookDY -= ldy * 1.3;
    }
    e.preventDefault();
  };
  const te = (e: TouchEvent) => {
    for (const t of Array.from(e.changedTouches)) {
      const s = touches.get(t.identifier);
      if (!s) continue;
      touches.delete(t.identifier);
      if (lookTouches().length < 2) pinchD = 0;
      if (s.joy) {
        input.joyX = 0;
        input.joyY = 0;
        joyEnd?.();
      } else if (s.moved < 10 && performance.now() - s.t < 350 && onClick) {
        const r = el.getBoundingClientRect();
        onClick(((t.clientX - r.left) / r.width) * 2 - 1, -((t.clientY - r.top) / r.height) * 2 + 1);
      }
    }
  };

  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  window.addEventListener('blur', blur);
  el.addEventListener('pointerdown', md);
  el.addEventListener('pointermove', mm);
  el.addEventListener('pointerup', mu);
  el.addEventListener('dblclick', dbl);
  el.addEventListener('pointerleave', leave);
  el.addEventListener('wheel', wheel, { passive: false });
  el.addEventListener('touchstart', ts, { passive: false });
  el.addEventListener('touchmove', tm, { passive: false });
  el.addEventListener('touchend', te);
  el.addEventListener('touchcancel', te);
  document.addEventListener('pointerlockchange', plc);
  return () => {
    window.removeEventListener('keydown', down);
    window.removeEventListener('keyup', up);
    window.removeEventListener('blur', blur);
    el.removeEventListener('pointerdown', md);
    el.removeEventListener('pointermove', mm);
    el.removeEventListener('pointerup', mu);
    el.removeEventListener('dblclick', dbl);
    el.removeEventListener('pointerleave', leave);
    el.removeEventListener('wheel', wheel);
    clearTimeout(pending);
    el.removeEventListener('touchstart', ts);
    el.removeEventListener('touchmove', tm);
    el.removeEventListener('touchend', te);
    el.removeEventListener('touchcancel', te);
    document.removeEventListener('pointerlockchange', plc);
  };
}

// joystick visual hooks (set by the UI)
let joyStart: ((x: number, y: number) => void) | null = null;
let joyMove: ((x: number, y: number) => void) | null = null;
let joyEnd: (() => void) | null = null;
export function setJoystickHooks(s: typeof joyStart, m: typeof joyMove, e: typeof joyEnd) {
  joyStart = s;
  joyMove = m;
  joyEnd = e;
}
