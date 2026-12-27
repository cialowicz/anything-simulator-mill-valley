// The car radio, put together (specs/89-car-radio.md): the sets, the stream, the panel and the
// first-time tip. Installed by `startGame`.
import { RadioStream, staysTuned } from '../audio/radio-stream';
import type { SoundSystem } from '../audio/sound';
import { CarRadio, hasRadio, needsRadioTip, radioTip, radioTipShown, stations } from '../gameplay/car-radio';
import { clearOf, freeSpot } from '../gameplay/hud-layout';
import type { Simulation } from '../gameplay/simulation';
import { specs } from '../gameplay/vehicles';
import type { SettingsStorage } from '../settings';
import { NowPlaying } from './now-playing';

/** How long the tip stays up, and how often the panel's place is looked at, s. */
const tipTime = 9,
  lookEvery = 0.4;

/** The panel's sizes on, the roomiest first, and with only its power button; on a phone, shallower. */
const sizes = {
  usual: { on: [{ width: 380, height: 56 }, { width: 296, height: 56 }], small: { width: 66, height: 56 } },
  compact: { on: [{ width: 320, height: 46 }, { width: 252, height: 46 }], small: { width: 46, height: 46 } },
};
/** What it goes beside, the first with room, and what else it keeps clear of. */
const anchors = ['.telemetry', '#weapon', '.mission', '.mode', '.map'];
const others = '#pause, #full-screen-corner, #touch .touch-top button, #touch .stick, #touch .tb, #touch .lever, #direction, #compass, #threat, #challenge-card, #scoreboard, #dipsea, #pace, #points, #speech, #prompt, #keys, #fps, #chat-feed, #radio-tip';

export function installCarRadio(o: {
  game: Simulation;
  audio: SoundSystem;
  storage: SettingsStorage | undefined;
  /** How it's being played, and on a gamepad, its More button's name. */
  by: () => { with: 'keys' | 'touch' | 'pad'; more?: string };
}) {
  const { game, audio } = o;
  const radio = new CarRadio();
  const playing = new NowPlaying();
  const panel = document.getElementById('car-radio')!;
  const name = panel.querySelector('strong')!,
    note = panel.querySelector<HTMLElement>('.dial span')!,
    power = panel.querySelector<HTMLButtonElement>('.power')!;
  const tip = document.getElementById('radio-tip')!;
  const title = document.getElementById('start-title')!;
  const element = new Audio();
  const stream = new RadioStream(element);
  let quietSince: number | null = null;
  let tipLeft = 0,
    lookLeft = 0,
    tipDue = needsRadioTip(o.storage);
  let tuned: string | null = null;

  const here = () => {
    if (game.mode === 'passenger') return !!game.passenger && hasRadio(specs[game.passenger.model]);
    return game.mode !== 'foot' && hasRadio(game.current?.spec);
  };

  /** Tunes to what's on now. Straight from a press too: browsers let sound start only then. */
  const tune = () => {
    const now = performance.now();
    radio.here = here();
    const station = radio.station;
    const quiet = game.paused || audio.muted || !audio.volume || !audio.radioVolume;
    if (!quiet) quietSince = null;
    else quietSince ??= now;
    const stays = station && staysTuned({ quietFor: quietSince === null ? 0 : now - quietSince, hidden: document.hidden });
    // The mixer first, or the element would play past it.
    const ready = !!stays && audio.mixRadio(element);
    const url = ready ? station!.url : null;
    if (url && url !== tuned) audio.levelRadio(station!.loudness);
    tuned = url;
    stream.want(url, now);
  };

  const put = (e: HTMLElement, text: string) => {
    if (e.textContent !== text) e.textContent = text;
  };
  const say = () => {
    const station = radio.station;
    const by = o.by().with;
    const { status } = stream;
    // A gamepad has no buttons here: with the radio off there's nothing to show.
    const shows = radio.here && !game.paused && !game.handsOff && (station !== null || by !== 'pad');
    panel.classList.toggle('off', !station);
    power.setAttribute('aria-pressed', String(!!station));
    put(name, station?.name ?? '');
    const waiting = status === 'blocked' || !audio.started ? (by === 'touch' ? 'Tap for sound' : 'Press a key for sound') : status === 'lost' ? 'No signal' : 'Tuning…';
    put(note, !station ? '' : status === 'playing' ? (playing.song ?? station.about) : waiting);
    if (panel.hidden === shows) {
      panel.hidden = !shows;
      lookLeft = 0;
    }
  };

  /** Its place: where it is, until something covers it (specs/89-car-radio.md#the-panel). */
  let spot: { right: number; top: number; width: number; height: number; compact: boolean; small: boolean; screen: string } | null = null;
  const place = () => {
    const compact = innerHeight < 500 || innerWidth < 520;
    const size = sizes[compact ? 'compact' : 'usual'];
    const seen = (e: Element | null) => {
      const b = e?.getBoundingClientRect();
      return b && b.width > 0 && b.height > 0 ? [b] : [];
    };
    const beside = anchors.flatMap((a) => seen(document.querySelector('#hud ' + a)));
    const blockers = [...beside, ...[...document.querySelectorAll(others)].flatMap(seen)];
    const screen = `${innerWidth} ${innerHeight}`;
    // Kept where it is while that's clear, on or off: turned on, it needs the room it has on.
    if (spot && !spot.small && spot.screen === screen && spot.compact === compact && clearOf({ left: spot.right - spot.width, top: spot.top, right: spot.right, bottom: spot.top + spot.height }, blockers)) return;
    const view = { width: innerWidth, height: innerHeight };
    // Off your car and the road ahead, if there's room.
    const road = { left: innerWidth * 0.44, right: innerWidth * 0.56, top: innerHeight * 0.35, bottom: innerHeight * 0.75 };
    const tries = [...size.on.map((s) => ({ s, clear: [...blockers, road] })), ...size.on.map((s) => ({ s, clear: blockers })), { s: size.small, clear: blockers }];
    spot = null;
    for (const { s, clear } of tries) {
      const at = freeSpot(s, beside, clear, view);
      if (!at) continue;
      spot = { right: at.left + s.width, top: at.top, ...s, compact, small: s === size.small, screen };
      break;
    }
    panel.classList.toggle('compact', compact);
    panel.classList.toggle('small', !!spot?.small);
    // No room at all: ⋯ and the keys still work it.
    panel.style.visibility = spot ? '' : 'hidden';
    if (!spot) return;
    panel.style.right = innerWidth - spot.right + 'px';
    panel.style.top = spot.top + 'px';
    panel.style.setProperty('--on', spot.width + 'px');
  };

  const press = (change: () => void) => {
    if (game.paused) return false;
    radio.here = here();
    if (!radio.here) return false;
    change();
    if (radio.station) {
      // Found it: the tip's done its job.
      tipLeft = 0;
      if (tipDue) radioTipShown(o.storage);
      tipDue = false;
    }
    tune();
    say();
    return true;
  };
  const step = (by: number) =>
    press(() => {
      if (!radio.step(by)) game.message('The radio is off · / turns it on');
    });

  // By touch: on lifting the finger, which lets sound start, and works with another on the stick,
  // when Safari sends no click. A click alone is from a keyboard or a screen reader.
  const button = (which: string, act: () => void) => {
    const b = panel.querySelector<HTMLButtonElement>(which)!;
    let done = false;
    b.addEventListener('pointerdown', () => {
      done = false;
      b.classList.add('down');
    });
    for (const type of ['pointercancel', 'pointerleave'] as const) b.addEventListener(type, () => b.classList.remove('down'));
    b.addEventListener('pointerup', () => {
      if (!b.classList.contains('down')) return;
      b.classList.remove('down');
      done = true;
      act();
    });
    b.addEventListener('click', (e) => {
      if (!done || e.detail === 0) act();
      done = false;
      b.blur();
    });
  };
  button('.power', () => press(() => radio.toggle()));
  button('.before', () => step(-1));
  button('.after', () => step(1));

  const pressed = () => stream.pressed(performance.now());
  for (const type of ['pointerup', 'touchend', 'click', 'keydown'] as const) window.addEventListener(type, pressed);
  // No frames run on a hidden page.
  document.addEventListener('visibilitychange', tune);

  return {
    /** The keys (specs/59-flight-controls.md#bindings). */
    handlers: { radioPower: () => press(() => radio.toggle()), radioBefore: () => step(-1), radioAfter: () => step(1) },
    /** The touch and gamepad lists' picks. */
    picks: Object.fromEntries(['off', ...stations.map((s) => s.id)].map((id) => ['Radio:' + id, () => void press(() => radio.pick(id === 'off' ? null : id))])),
    /** For the lists: what's on, or undefined with no radio here. */
    now: () => (here() ? { station: radio.station?.id ?? null } : undefined),
    update(dt: number) {
      tune();
      playing.update(radio.station, stream.status === 'playing' && !game.paused, performance.now());
      if (!game.paused) {
        tipLeft = radio.here ? Math.max(0, tipLeft - dt) : 0;
        if (tipDue && radio.here && title.hidden) {
          const by = o.by();
          tipDue = false;
          tipLeft = tipTime;
          tip.textContent = radioTip(by.with, by.more);
          radioTipShown(o.storage);
        }
      }
      tip.hidden = !tipLeft;
      say();
      lookLeft -= dt;
      if (!panel.hidden && lookLeft <= 0) {
        lookLeft = lookEvery;
        place();
      }
    },
    /** For tests. */
    get state() {
      return { station: radio.station?.id ?? null, status: stream.status, connected: element.src };
    },
  };
}
