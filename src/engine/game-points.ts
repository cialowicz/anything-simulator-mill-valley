// Driving points on screen (specs/84-driving-points.md#on-screen): what you're doing, the chain
// it adds to, and what became of it.
import { DrivingPoints, drivingView, pointRules } from '../gameplay/driving-points';
import { formulaRaceId } from '../gameplay/vehicles';
import type { Simulation } from '../gameplay/simulation';
import type { SettingsStorage } from '../settings';

/** Seconds a banked or lost chain stays up. */
const shown = 1.8;

export function installPoints(game: Simulation, storage: SettingsStorage | undefined, busy: () => boolean) {
  const points = new DrivingPoints(storage);
  const box = document.getElementById('points')!;
  const feat = box.querySelector('b')!, chain = box.querySelector('strong')!;
  let since = 0, odd = false;
  const set = (e: HTMLElement, words: string) => {
    if (e.textContent !== words) e.textContent = words;
  };
  const number = (n: number) => n.toLocaleString('en-US');

  return {
    points,
    step() {
      // Every other step: 60 a second is plenty, and the traffic near you is looked up each time.
      odd = !odd;
      if (odd) return;
      const e = game.current, { car } = game;
      if (!e || !car || game.mode !== e.id || e.id === formulaRaceId || busy()) return points.step(game.time, null);
      const { x, z } = car.body.position;
      const fast = car.speed >= pointRules.miss.speed;
      points.step(game.time, drivingView(e, car, fast ? (game.npcs?.obstacles(x, z, pointRules.miss.reach) ?? []) : []));
    },
    frame(dt: number) {
      since += dt;
      if (since < 0.05) return;
      since = 0;
      const { now, ended, feats } = points;
      const over = !feats && ended && game.time - ended.at < shown ? ended : null;
      const on = feats > 0 || !!over;
      if (box.hidden === on) box.hidden = !on;
      if (!on) return;
      box.dataset.is = over ? (over.banked ? 'banked' : 'lost') : 'going';
      set(feat, over ? (over.banked ? (over.best ? 'Best chain!' : 'Banked') : 'Lost it!') : `${now!.label} ${number(now!.points)}`);
      set(chain, over ? `${over.banked ? '+' : ''}${number(over.points)}` : `${number(points.chain)}${points.multiplier > 1 ? ` ×${points.multiplier}` : ''}`);
      box.style.setProperty('--left', String(over ? 0 : points.left));
    },
    /** For the Activities tab. */
    status: () => (points.total ? `Best chain ${number(points.best)} · ${number(points.total)} in all` : 'Slides, near misses and jumps'),
  };
}
