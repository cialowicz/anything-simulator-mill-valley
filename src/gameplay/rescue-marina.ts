// Tangled at the Marina (specs/57-rescues.md#wolfclaw--clawing-and-healing): a torn fishing net
// has drifted in among Schoonmaker Point's docks, and five sea lions are tangled in it, three on the
// dock and two in the water. Claw slashes cut each free; it barks and slides off into the bay. The
// tide comes in, pulling the net tighter: each takes one more slash every `tighter` s.
import type { Simulation, Target } from './simulation';
import type { MarinaSite } from './rescue-sites';
import type { RescueScene, ScenePerson, SceneProp } from './rescue-runner';

export const marinaRules = {
  rescueTime: 120,
  /** Slashes to cut one free at first; slashes closer together than `again` s are one swing. */
  slashes: 3,
  again: 0.2,
  /** The net pulls tighter, one more slash, every this many seconds. */
  tighter: 40,
  /** A freed sea lion slides off into the bay at this, m/s, gone after `gone` s. */
  slide: 2.5,
  gone: 8,
};

type LionState = 'tangled' | 'free' | 'handed';

export interface SeaLion {
  x: number;
  y: number;
  z: number;
  yaw: number;
  wet: boolean;
  state: LionState;
  slashes: number;
  lastSlash: number;
  /** Seconds since freed. */
  t: number;
}

export class MarinaScene implements RescueScene {
  readonly total: number;
  readonly rescueTime = marinaRules.rescueTime;
  readonly center;
  readonly landing;
  slips = 0;
  readonly seaLions: SeaLion[];
  private clock = -1;
  private time = 0;

  constructor(
    private readonly site: MarinaSite,
    private readonly water: number,
  ) {
    this.center = site.center;
    this.landing = site.landing;
    const u = site.out;
    this.seaLions = site.seaLions.map((l, i) => ({ x: l.x, y: l.y, z: l.z, yaw: Math.atan2(-u.x, -u.z) + i * 1.3, wet: l.wet, state: 'tangled', slashes: 0, lastSlash: -Infinity, t: 0 }));
    this.total = this.seaLions.length;
  }

  /** Slashes it takes now to cut one free. */
  needed() {
    return marinaRules.slashes + Math.floor(Math.max(0, this.clock) / marinaRules.tighter);
  }

  saved() {
    return this.seaLions.filter((l) => l.state === 'free').length;
  }

  over() {
    return this.seaLions.every((l) => l.state !== 'tangled');
  }

  begin() {
    this.clock = 0;
  }

  step(dt: number, sim: Simulation, say: (text: string) => void) {
    this.time += dt;
    if (this.clock < 0) return;
    const before = this.needed();
    this.clock += dt;
    if (this.needed() > before && !this.over()) say('The tide’s pulling the net tighter!');
    // The freed slide off the dock and swim out into the bay.
    const u = this.site.out;
    for (const l of this.seaLions) {
      if (l.state !== 'free' || l.t > marinaRules.gone) continue;
      l.t += dt;
      const side = { x: -u.z, z: u.x };
      const k = l.wet ? 0 : 1;
      l.x += (u.x + side.x * k * 0.6) * marinaRules.slide * dt;
      l.z += (u.z + side.z * k * 0.6) * marinaRules.slide * dt;
      l.yaw = Math.atan2(-(u.x + side.x * k * 0.6), -(u.z + side.z * k * 0.6));
      l.y = Math.max(this.water - 0.3, l.y - dt * 0.8);
    }
    void sim;
  }

  targets(x: number, z: number, range: number): Target[] {
    const out: Target[] = [];
    for (const l of this.seaLions) {
      if (l.state !== 'tangled' || Math.hypot(l.x - x, l.z - z) > range + 2) continue;
      out.push({
        kind: 'animal',
        x: l.x,
        z: l.z,
        y0: l.wet ? this.water - 1.6 : l.y,
        y1: l.y + 1.2,
        radius: 1,
        hit: (_damage, _push, _point, _melee, weapon) => {
          if (weapon !== 'claws' || l.state !== 'tangled' || this.time - l.lastSlash < marinaRules.again) return;
          l.lastSlash = this.time;
          l.slashes++;
          if (l.slashes >= this.needed()) {
            l.state = 'free';
            l.t = 0;
            this.say?.(`Arf! Free! ${this.saved()} of ${this.total}`);
          }
        },
      });
    }
    return out;
  }

  /** The HUD's line for a sea lion freed, set by the runner's step. */
  private say: ((text: string) => void) | null = null;

  timeUp(_sim: Simulation, say: (text: string) => void) {
    let n = 0;
    for (const l of this.seaLions)
      if (l.state === 'tangled') {
        l.state = 'handed';
        n++;
      }
    if (n) say(`The marine rescue team will cut the last ${n === 1 ? 'one' : n} free.`);
  }

  action(sim: Simulation) {
    this.say = (text) => sim.message(text, 2.5);
    return null;
  }

  objective(sim: Simulation) {
    this.say = (text) => sim.message(text, 2.5);
    const w = sim.walker;
    const left = this.seaLions.filter((l) => l.state === 'tangled');
    const next = left.reduce((a, b) => (Math.hypot(b.x - w.x, b.z - w.z) < Math.hypot(a.x - w.x, a.z - w.z) ? b : a), left[0] ?? this.seaLions[0]);
    return { text: `Claw the sea lions free of the net: ${left.length} tangled · ${this.needed()} slashes each`, target: { x: next.x, z: next.z, label: 'Sea lion' } };
  }

  stop() {}

  people(): ScenePerson[] {
    return [];
  }

  props(): SceneProp[] {
    const out: SceneProp[] = [];
    for (const [i, l] of this.seaLions.entries()) {
      if (l.state === 'free' && l.t > marinaRules.gone) continue;
      out.push({ key: `lion${i}`, kind: 'sealion', x: l.x, y: l.y, z: l.z, yaw: l.yaw });
      if (l.state !== 'free') out.push({ key: `net${i}`, kind: 'net', x: l.x, y: l.y, z: l.z, yaw: l.yaw, size: 1 - l.slashes / Math.max(1, this.needed()) });
    }
    return out;
  }

  shaking() {
    return 0;
  }

  cars() {
    return [];
  }
}
