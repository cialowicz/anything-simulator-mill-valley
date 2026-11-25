import { Simulation } from '../gameplay/simulation';
import type { WeaponId } from '../gameplay/weapons';
import { inputMode, playMode } from './input-mode';

/** `extra` maps key codes to actions, like H for the horn or Tab for the map. */
export function bindControls(canvas: HTMLCanvasElement, game: Simulation, extra: Record<string, () => void> = {}) {
  const keys = new Set<string>();
  // A quick tap can go down and up between two simulation steps. Hold released keys
  // until a step has seen them, so taps (like a jump) are never lost.
  const seen = new Set<string>();
  const released = new Set<string>();
  const button = document.querySelector<HTMLButtonElement>('#play')!;
  const menu = document.getElementById('menu')!;
  const hud = document.getElementById('hud')!;
  const pauseButton = document.getElementById('pause')!;
  // Touch plays without mouse capture, and the Pause button stands in for Esc. How Play is
  // pressed decides (see input-mode.ts); until then, go by the device.
  const matches = (query: string) => matchMedia(query).matches;
  let touch = inputMode(location.search, matches) === 'touch';
  let pressedWith: string | undefined;
  let touchPlaying = false;
  let started = false;
  const sync = () => {
    const playing = touch ? touchPlaying : document.pointerLockElement === canvas;
    keys.clear();
    released.clear();
    if (playing) {
      game.resume();
      started = true;
    } else {
      game.pause();
      if (started) {
        button.firstChild!.textContent = 'Resume ';
        document.getElementById('intro')!.textContent =
          'Paused. Resume where you left off, or step out of your vehicle and jump to another part of Mill Valley.';
      }
    }
    menu.hidden = playing;
    hud.hidden = !playing;
    pauseButton.hidden = !(touch && playing);
  };
  const release = () => {
    keys.clear();
    game.pause();
    touchPlaying = false;
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    else sync();
  };
  /** Goes (back) into the game: captures the mouse, or on a touch screen simply resumes. */
  const capture = async () => {
    if (touch) {
      touchPlaying = true;
      sync();
      return;
    }
    await canvas.requestPointerLock();
  };
  const captureFailed = () => {
    document.getElementById('intro')!.textContent = started
      ? 'Click Resume again to capture the mouse.'
      : 'Click Play to capture the mouse. If capture is blocked, open the game in its own browser tab.';
  };
  button.disabled = false;
  /** Into the game from a press of Play (or the lobby's Enter game) made with `pointerType`. */
  const play = async (pointerType: string | undefined) => {
    touch = playMode(location.search, pointerType, matches) === 'touch';
    try {
      await capture();
    } catch {
      captureFailed();
    }
  };
  button.addEventListener('pointerdown', (e) => (pressedWith = e.pointerType));
  button.addEventListener('click', () => {
    void play(pressedWith);
    pressedWith = undefined;
  });
  pauseButton.addEventListener('click', release);
  document.addEventListener('pointerlockerror', captureFailed);
  document.addEventListener('pointerlockchange', sync);
  window.addEventListener('blur', release);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) release();
  });
  window.addEventListener('keydown', (e) => {
    if (game.paused) return;
    // Typing in a text field, like the chat line, isn't driving.
    if (e.target instanceof HTMLElement && e.target.matches('input, textarea, select')) return;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
    keys.add(e.code);
    released.delete(e.code);
    seen.delete(e.code);
    if (e.repeat) return;
    if (e.code === 'KeyE') game.interact();
    if (e.code === 'KeyV') game.toggleView();
    if (e.code === 'KeyR') game.reset();
    if (e.code === 'Escape') release();
    // Weapons: 1–4 pick one, 0 or Q puts it away, F reloads.
    const weapon = { Digit1: 'bat', Digit2: 'pistol', Digit3: 'shotgun', Digit4: 'rifle' }[e.code] as WeaponId | undefined;
    if (weapon) game.selectWeapon(weapon);
    if (e.code === 'Digit0' || e.code === 'KeyQ') game.selectWeapon(null);
    if (e.code === 'KeyF') game.reloadWeapon();
    extra[e.code]?.();
  });
  window.addEventListener('keyup', (e) => {
    if (seen.has(e.code)) keys.delete(e.code);
    else released.add(e.code);
  });
  window.addEventListener('mousemove', (e) => game.look(e.movementX, e.movementY));
  // Mouse buttons count as keys (Mouse0 fires, Mouse2 aims), latched like quick key taps.
  window.addEventListener('mousedown', (e) => {
    if (game.paused || document.pointerLockElement !== canvas) return;
    const code = 'Mouse' + e.button;
    keys.add(code);
    released.delete(code);
    seen.delete(code);
  });
  window.addEventListener('mouseup', (e) => {
    const code = 'Mouse' + e.button;
    if (seen.has(code)) keys.delete(code);
    else released.add(code);
  });
  window.addEventListener(
    'wheel',
    (e) => {
      if (!game.paused && document.pointerLockElement === canvas && e.deltaY) game.cycleWeapon(Math.sign(e.deltaY));
    },
    { passive: true },
  );
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  return {
    keys,
    /** Touch controls rather than the mouse. */
    get touch() {
      return touch;
    },
    /** Into the game from a press made with `pointerType`, as Play does; call from a click. */
    play: (pointerType: string | undefined) => void play(pointerType),
    /** Back into the game after a panel closes. */
    capture: () => void capture().catch(captureFailed),
    /** Out of the game for a panel to open: lets go of the mouse, or on a touch screen pauses. */
    release() {
      if (touch) {
        if (touchPlaying) release();
      } else if (document.pointerLockElement) document.exitPointerLock();
    },
    /** Call after each simulation step. */
    stepped() {
      for (const k of keys) seen.add(k);
      for (const k of released) keys.delete(k);
      released.clear();
    },
  };
}
