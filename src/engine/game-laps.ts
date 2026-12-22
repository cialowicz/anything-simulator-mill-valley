// Lap times at Lagunitas Ridge in the browser (specs/83-ridge-lap-times.md): the strip with your
// clock, the ghost of your best lap, and the board of vehicles by the pit lane.
import type { AppBase } from 'playcanvas';
import { HotLaps, LapBook, lapKey, lapTime, timedCar } from '../gameplay/hot-laps';
import type { Simulation } from '../gameplay/simulation';
import { specs, type ModelId } from '../gameplay/vehicles';
import { carSections } from '../gameplay/your-car';
import { Car } from '../physics/car';
import type { SettingsStorage } from '../settings';
import type { Lagunitas } from '../world/lagunitas';
import { LapGhostActor } from './lap-ghost';

/** Seconds a finished lap's result stays up, and how near the board you stand to use it, m. */
const shown = 6, reach = 2.6;

export function installLaps(
  app: AppBase,
  game: Simulation,
  course: Lagunitas | null,
  storage: SettingsStorage | undefined,
  hooks: {
    pauseFor(show: () => void): void;
    /** Something else is running that keeps its own time. */
    busy(): boolean;
    /** The stand cheers a new best. */
    cheer(at: { x: number; y: number; z: number }): void;
  },
) {
  const book = new LapBook(storage);
  const laps = course && new HotLaps(course.lap, book);
  const ghost = new LapGhostActor(app);
  const slope = (p: { x: number; z: number }) => course?.lap.project(p.x, p.z)?.grade ?? 0;
  const strip = document.getElementById('laps')!;
  const part = (name: string) => strip.querySelector<HTMLElement>('.' + name)!;
  const [vehicle, clock, gap, times] = ['vehicle', 'clock', 'gap', 'times'].map(part);
  const prompt = document.getElementById('prompt')!;
  const dialog = document.getElementById('pit-board') as HTMLDialogElement;
  let told = laps?.result ?? null, since = 0, busy = false;

  /** Your best in `model` with the driving model set now. */
  const takes = new Map<ModelId, boolean>();
  const best = (model: ModelId) => {
    const spec = specs[model];
    if (spec.kind !== 'car') return 0;
    if (!takes.has(model)) takes.set(model, new Car(spec).takesArcade);
    return book.best(lapKey(model, { takesArcade: takes.get(model)!, handling: game.drivingModel === 'default' ? 'arcade' : 'realistic' }));
  };

  function step() {
    if (!laps || !course) return;
    const car = timedCar(game);
    // Far from the circuit there's nothing to watch.
    if (!car || !(laps.running || laps.onCircuit(car))) return laps.step(game.time, null);
    busy = hooks.busy();
    laps.step(game.time, busy ? null : car);
    if (laps.result === told) return;
    told = laps.result;
    if (told?.best) {
      const p = course.stands[0];
      hooks.cheer({ x: p.x, y: p.y + 2, z: p.z });
    }
  }

  const set = (e: HTMLElement, words: string) => {
    if (e.textContent !== words) e.textContent = words;
  };
  const signed = (s: number) => `${s < 0 ? '−' : '+'}${Math.abs(s).toFixed(2)}`;
  function show() {
    const car = timedCar(game);
    const on = !!laps && !!car && !busy && (laps.running || laps.onCircuit(car));
    if (strip.hidden === on) strip.hidden = !on;
    if (!on) return;
    const { result, running, lost } = laps;
    const recent = result && running && game.time - result.at < shown ? result : null;
    set(vehicle, game.current!.spec.name);
    set(clock, running ? lapTime(laps.time(game.time)) : 'Cross the line to start');
    const compare = recent ? recent.gap : laps.gap;
    set(gap, recent
      ? `${lapTime(recent.time)} · ${recent.best ? (recent.gap === null ? 'First lap!' : `Best! ${signed(recent.gap)}`) : signed(recent.gap ?? 0)}`
      : !running && lost ? `Lap lost: ${lost}` : compare === null ? '' : signed(compare));
    gap.dataset.is = recent?.best || (compare !== null && compare < 0) ? 'ahead' : compare !== null || lost ? 'behind' : '';
    set(times, `Last ${lapTime(laps.last)} · Best ${lapTime(book.best(car.key))}`);
  }

  function frame(dt: number) {
    if (!laps || !course) return;
    const car = timedCar(game);
    if (!car) busy = false;
    ghost.draw(game.paused ? 0 : dt, game.current?.model ?? 'sport', car && !busy ? laps.ghostAt(game.time) : null, game.active, slope);
    since += dt;
    if (since < 0.05) return;
    since = 0;
    show();
  }

  const nearby = () => !!course && game.mode === 'foot' && Math.hypot(game.walker.x - course.board.x, game.walker.z - course.board.z) < reach;

  function open() {
    if (!course) return;
    const list = dialog.querySelector('.pit-vehicles')!;
    list.replaceChildren(...carSections().map(({ label, cars }) => {
      const section = document.createElement('section'), heading = document.createElement('h3');
      heading.textContent = label;
      section.append(heading, ...cars.map(({ model, name }) => {
        const button = document.createElement('button'), time = document.createElement('small'), b = best(model);
        button.type = 'button';
        button.dataset.model = model;
        time.textContent = b ? `Best ${lapTime(b)}` : 'No lap yet';
        button.append(name, time);
        button.onclick = () => {
          if (game.takeOut(model, course.pitLane)) dialog.close();
        };
        return button;
      }));
      return section;
    }));
    dialog.showModal();
    list.querySelector('button')?.focus({ preventScroll: true });
    list.scrollTop = 0;
  }
  dialog.querySelector<HTMLButtonElement>('.pit-close')!.onclick = () => dialog.close();
  // Back into the game as Play does: the board can open from the start menu, before the sound or touch controls have started.
  dialog.addEventListener('close', () => document.getElementById('play')!.click());

  return {
    open,
    /** E at the board opens it. */
    intercept(code: string) {
      if (code !== 'KeyE' || game.paused || !nearby() || game.travelBlocked() !== null) return false;
      hooks.pauseFor(open);
      return true;
    },
    step,
    frame,
    hint() {
      if (!nearby()) return;
      prompt.hidden = false;
      set(prompt, 'Use · Choose a vehicle to lap in');
    },
    /** For the Activities tab: how many vehicles have a time, and the quickest of them. */
    status() {
      const keys = book.keys();
      if (!keys.length) return 'Any vehicle · chase your own ghost';
      const quick = keys.reduce((a, b) => (book.best(b) < book.best(a) ? b : a));
      const models = new Set(keys.map((k) => k.split(':')[0])).size;
      return `${models} vehicle${models === 1 ? '' : 's'} timed · ${lapTime(book.best(quick))} in the ${specs[quick.split(':')[0] as ModelId]?.name ?? 'car'}`;
    },
    laps,
    book,
    ghost,
  };
}
