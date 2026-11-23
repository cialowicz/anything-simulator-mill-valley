import { Simulation } from '../gameplay/simulation';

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
  let started = false;
  const sync = () => {
    const playing = document.pointerLockElement === canvas;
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
  };
  const release = () => {
    keys.clear();
    game.pause();
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    else sync();
  };
  const captureFailed = () => {
    document.getElementById('intro')!.textContent = started
      ? 'Click Resume again to capture the mouse.'
      : 'Click Play to capture the mouse. If capture is blocked, open the game in its own browser tab.';
  };
  button.disabled = false;
  button.addEventListener('click', async () => {
    try {
      await canvas.requestPointerLock();
    } catch {
      captureFailed();
    }
  });
  document.addEventListener('pointerlockerror', captureFailed);
  document.addEventListener('pointerlockchange', sync);
  window.addEventListener('blur', release);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) release();
  });
  window.addEventListener('keydown', (e) => {
    if (game.paused) return;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
    keys.add(e.code);
    released.delete(e.code);
    seen.delete(e.code);
    if (e.repeat) return;
    if (e.code === 'KeyE') game.interact();
    if (e.code === 'KeyV') game.toggleView();
    if (e.code === 'KeyR') game.reset();
    if (e.code === 'Escape') release();
    extra[e.code]?.();
  });
  window.addEventListener('keyup', (e) => {
    if (seen.has(e.code)) keys.delete(e.code);
    else released.add(e.code);
  });
  window.addEventListener('mousemove', (e) => game.look(e.movementX, e.movementY));
  return {
    keys,
    /** Call after each simulation step. */
    stepped() {
      for (const k of keys) seen.add(k);
      for (const k of released) keys.delete(k);
      released.clear();
    },
  };
}
