import { Simulation } from '../gameplay/simulation';

export function bindControls(canvas: HTMLCanvasElement, game: Simulation) {
  const keys = new Set<string>();
  const button = document.querySelector<HTMLButtonElement>('#play')!;
  const menu = document.getElementById('menu')!;
  const hud = document.getElementById('hud')!;
  let started = false;
  const sync = () => {
    const playing = document.pointerLockElement === canvas;
    keys.clear();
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
    if (e.repeat) return;
    if (e.code === 'KeyE') game.interact();
    if (e.code === 'KeyV') game.toggleView();
    if (e.code === 'KeyR') game.reset();
    if (e.code === 'Escape') release();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('mousemove', (e) => game.look(e.movementX, e.movementY));
  return keys;
}
