import { Simulation } from '../gameplay/simulation';
import type { WeaponId } from '../gameplay/weapons';
import { inputMode, playMode } from './input-mode';
import { bindMenuTabs } from '../engine/menu-tabs';
import { quietFocus } from '../engine/quiet-focus';
import { needsTouchTip, touchTipShown } from '../gameplay/first-run';

function localSaves() {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

/**
 * `extra` maps key codes to actions, like H for the horn or Tab for the map. `intercept` may
 * take a key first (as the emote picker takes 1–4), returning true when it did.
 */
export function bindControls(canvas: HTMLCanvasElement, game: Simulation, extra: Record<string, () => void> = {}, intercept?: (code: string) => boolean) {
  const keys = new Set<string>();
  // A quick tap can go down and up between two simulation steps. Hold released keys
  // until a step has seen them, so taps (like a jump) are never lost.
  const seen = new Set<string>();
  const released = new Set<string>();
  const button = document.querySelector<HTMLButtonElement>('#play')!;
  const menu = document.getElementById('menu')!;
  const hud = document.getElementById('hud')!;
  const pauseButton = document.getElementById('pause')!;
  // The menu's tabs, and its look as a pause menu once you've played (specs/41-menus.md).
  bindMenuTabs(menu);
  const touchTip = document.getElementById('touch-tip')!;
  const dismissTip = () => {
    if (touchTip.hidden) return;
    touchTip.hidden = true;
    touchTipShown(localSaves());
  };
  document.getElementById('touch-tip-ok')!.addEventListener('click', dismissTip);
  const menuMode = document.getElementById('menu-mode')!;
  // Touch plays without mouse capture, and the Pause button stands in for Esc. How Play is
  // pressed decides (see input-mode.ts); until then, go by the device.
  const matches = (query: string) => matchMedia(query).matches;
  let touch = inputMode(location.search, matches) === 'touch';
  // The Controls tab shows the touch controls on a touch screen from the start.
  document.body.classList.toggle('touch-input', touch);
  let pressedWith: string | undefined;
  // By a gamepad (specs/87-gamepad.md#whichever-you-touched-last): `padInUse` while it's what was
  // touched last, and `pad` while playing by it without the mouse captured, as touch plays.
  let padInUse = false;
  let pad = false;
  const free = () => touch || pad;
  let touchPlaying = false;
  let started = false;
  let wasPlaying = false;
  let liveDialog: HTMLDialogElement | null = null;
  const sync = () => {
    if (liveDialog?.open && !game.paused) return;
    const playing = free() ? touchPlaying : document.pointerLockElement === canvas;
    keys.clear();
    released.clear();
    const intro = document.getElementById('intro')!;
    if (playing) {
      game.resume();
      started = true;
      intro.classList.remove('alert');
    } else {
      game.pause();
      if (started) {
        button.firstChild!.textContent = 'Resume ';
        intro.textContent = 'Paused. Resume where you left off, or jump to another part of Mill Valley.';
        intro.classList.remove('alert');
      }
    }
    menu.hidden = playing;
    hud.hidden = !playing;
    const paused = started && !playing;
    menu.classList.toggle('paused', paused);
    menuMode.textContent = paused ? 'Paused' : 'Free roam';
    pauseButton.hidden = !(touch && playing);
    // The touch controls show, and the HUD makes room for them (style.css).
    document.body.classList.toggle('touch-play', touch && playing);
    // Touch is how you play, paused or talking too: what people say names the buttons (story-ui.ts).
    document.body.classList.toggle('touch-input', touch);
    // The first time you play by touch, where the controls are (specs/30-touch-controls.md#the-first-time).
    if (touch && playing && needsTouchTip(localSaves()) && touchTip.hidden) {
      touchTip.hidden = false;
      // Seen long enough: it goes by itself, for good.
      setTimeout(dismissTip, 15_000);
    }
    if (!playing) touchTip.hidden = true;
    // Just paused: Resume has the focus, so Enter goes back in (specs/41-menus.md#the-pause-menu).
    if (wasPlaying && !playing && !menu.hidden) quietFocus(button);
    wasPlaying = playing;
    // The pointer's hidden over the game until the mouse is clicked (style.css).
    document.body.classList.toggle('pad-free', pad && playing);
  };
  const release = () => {
    keys.clear();
    game.pause();
    liveDialog?.close();
    touchPlaying = false;
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    else sync();
  };
  /** Goes (back) into the game: captures the mouse, or on a touch screen simply resumes. */
  const capture = async () => {
    // A browser captures the mouse only for a click or a key, so a gamepad goes without.
    pad = padInUse && !touch;
    if (free()) {
      touchPlaying = true;
      sync();
      return;
    }
    await canvas.requestPointerLock();
  };
  const captureFailed = () => {
    const intro = document.getElementById('intro')!;
    // Said in the pause menu too, which otherwise leaves the intro out (style.css).
    intro.classList.add('alert');
    intro.textContent = started
      ? 'Click Resume again to capture the mouse.'
      : 'Click Play to capture the mouse. If capture is blocked, open the game in its own browser tab.';
  };
  button.disabled = false;
  /** Into the game from a press of Play (or the lobby's Enter game) made with `pointerType`. */
  const play = async (pointerType: string | undefined) => {
    // Pressed by the gamepad, it's as it was: on a touch screen, touch is still there to go back to.
    if (!padInUse) touch = playMode(location.search, pointerType, matches) === 'touch';
    try {
      await capture();
    } catch {
      captureFailed();
    }
  };
  // Any press, not only Play's own: Jump to and the Activities tab's buttons press Play for
  // you, and a finger there on a laptop with a touch screen must still mean touch controls.
  document.addEventListener('pointerdown', (e) => (pressedWith = e.pointerType), true);
  button.addEventListener('click', () => {
    void play(pressedWith);
    pressedWith = undefined;
  });
  pauseButton.addEventListener('click', release);
  document.addEventListener('pointerlockerror', captureFailed);
  document.addEventListener('pointerlockchange', () => {
    // Captured by a click while the gamepad played without it: the mouse has the game.
    if (document.pointerLockElement === canvas) pad = false;
    sync();
  });
  canvas.addEventListener('click', () => {
    if (pad && !game.paused) void canvas.requestPointerLock()?.catch(() => {});
  });
  window.addEventListener('blur', release);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) release();
  });
  /** A key going down, from the keyboard or a touch button: held for the simulation, and its action. */
  const down = (code: string, repeat = false) => {
    const duplicate = keys.has(code) && !released.has(code);
    keys.add(code);
    released.delete(code);
    seen.delete(code);
    if (repeat || duplicate) return;
    if (intercept?.(code)) return;
    // The screen's black from a cut: only the menu and starting over (specs/63-fire-season.md#no-dull-drives).
    if (game.handsOff && code !== 'Escape') return;
    if (game.dino && ['KeyR', 'KeyB', 'KeyF', 'KeyG', 'KeyZ', 'KeyP', 'KeyN'].includes(code)) return;
    if (code === 'KeyE') game.interact();
    if (code === 'KeyV') game.toggleView();
    // Delete (labelled delete on a Mac, which sends Backspace) resets.
    if (code === 'Backspace' || code === 'Delete') game.reset();
    if (code === 'Escape') release();
    // Weapons: 1–5 pick one, 0 or Q puts it away, R reloads.
    const weapon = { Digit1: 'bat', Digit2: 'pistol', Digit3: 'shotgun', Digit4: 'rifle', Digit5: 'rpg' }[code] as WeaponId | undefined;
    if (weapon) game.selectWeapon(weapon);
    if (code === 'Digit0' || code === 'KeyQ') game.selectWeapon(null);
    if (code === 'KeyR') game.reloadWeapon();
    // Pitch trim in the yoke: ] trims the nose up, [ down.
    if (code === 'BracketRight') game.trimStep(1);
    if (code === 'BracketLeft') game.trimStep(-1);
    extra[code]?.();
  };
  /** A key coming up; a quick tap is held until a step has seen it. */
  const up = (code: string) => {
    if (seen.has(code)) keys.delete(code);
    else released.add(code);
  };
  window.addEventListener('keydown', (e) => {
    if (game.paused) return;
    // Typing in a text field, like the chat line, isn't driving.
    if (e.target instanceof HTMLElement && e.target.matches('input, textarea, select')) return;
    // (/ opens Firefox's quick find.)
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'Backspace', 'Slash'].includes(e.code)) e.preventDefault();
    down(e.code, e.repeat);
  });
  window.addEventListener('keyup', (e) => up(e.code));
  window.addEventListener('mousemove', (e) => {
    if (!pad) game.look(e.movementX, e.movementY);
  });
  // Mouse buttons count as keys (Mouse0 fires, Mouse2 aims), latched like quick key taps.
  window.addEventListener('mousedown', (e) => {
    if (game.paused || document.pointerLockElement !== canvas) return;
    const code = 'Mouse' + e.button;
    keys.add(code);
    released.delete(code);
    seen.delete(code);
  });
  window.addEventListener('mouseup', (e) => up('Mouse' + e.button));
  window.addEventListener(
    'wheel',
    (e) => {
      if (!game.paused && document.pointerLockElement === canvas && e.deltaY) game.wheel(Math.sign(e.deltaY));
    },
    { passive: true },
  );
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  return {
    keys,
    /** Yield the pointer to a modal without suspending a shared race. A
     * backgrounded tab still takes the normal pause and timeout path. */
    liveDialog(dialog: HTMLDialogElement) {
      keys.clear();
      released.clear();
      liveDialog = dialog;
      if (document.pointerLockElement === canvas) document.exitPointerLock();
      dialog.addEventListener('close', () => {
        liveDialog = null;
        if (game.paused || free()) return;
        void capture().catch(() => {
          release();
          captureFailed();
        });
      }, { once: true });
    },
    /** Touch controls rather than the mouse. */
    get touch() {
      return touch;
    },
    /** The gamepad was touched last, or something else was. */
    usePad(on: boolean) {
      padInUse = on;
    },
    /** Into the game from a press made with `pointerType`, as Play does; call from a click. */
    play: (pointerType: string | undefined) => void play(pointerType),
    /** Back into the game after a panel closes. */
    capture: () => void capture().catch(captureFailed),
    /** Out of the game for a panel to open: lets go of the mouse, or on a touch screen pauses. */
    release() {
      if (free()) {
        if (touchPlaying) release();
      } else if (document.pointerLockElement) document.exitPointerLock();
    },
    /** A touch button pressing `code` (and doing its action, as the key would); `lift` lets go. */
    press(code: string) {
      if (!game.paused) down(code);
    },
    lift: up,
    /** Pauses, as the Pause button does. */
    pause: release,
    /** Call after each simulation step. */
    stepped() {
      for (const k of keys) seen.add(k);
      for (const k of released) keys.delete(k);
      released.clear();
    },
  };
}
