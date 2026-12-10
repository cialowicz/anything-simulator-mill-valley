// Stuck on the Canopy Line (specs/57-rescues.md#steelsuit--flying-and-carrying): a zip line's brake
// has jammed, and four riders hang along the Canopy Line's longest line, high in the redwoods.
// Hovering beside one, E picks them off the line; on either deck, on his feet, E sets them down.
// The line sags 2 m lower every 30 s (most in its middle), toward the creek.
import type { Simulation } from './simulation';
import type { CanopySite } from './rescue-sites';
import type { RescueScene, ScenePerson, SceneProp } from './rescue-runner';

export const canopyRescueRules = {
  rescueTime: 150,
  /** The line sags this much more in its middle every `every` s. */
  sag: 2,
  every: 30,
  /** A rider's middle hangs this far under the cable. */
  hang: 1.4,
  /** Hovering this close to pick one up, m. */
  reach: 2.5,
  /** On a deck: within its edge plus this, m, and this close to its floor's height. */
  onDeck: 1.5,
  deckHeight: 1.5,
};

type State = 'hanging' | 'carried' | 'safe' | 'lost';

export interface Rider {
  state: State;
  /** How far along the cable, m. */
  d: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export class CanopyScene implements RescueScene {
  readonly total: number;
  readonly rescueTime = canopyRescueRules.rescueTime;
  readonly center;
  readonly landing;
  slips = 0;
  readonly riders: Rider[];
  private clock = -1;

  constructor(private readonly site: CanopySite) {
    this.center = site.center;
    this.landing = site.landing;
    this.riders = site.riders.map((d) => ({ state: 'hanging', d, x: 0, y: 0, z: 0, yaw: 0 }));
    this.total = this.riders.length;
    this.hangAll();
  }

  /** How much more the line sags in its middle now. */
  private sagNow() {
    return this.clock < 0 ? 0 : Math.floor(this.clock / canopyRescueRules.every) * canopyRescueRules.sag;
  }

  private hangAll() {
    const c = this.site.cable;
    const sag = this.sagNow();
    for (const r of this.riders) {
      if (r.state !== 'hanging') continue;
      const p = c.at(r.d);
      const f = r.d / c.length;
      r.x = p.x;
      r.y = p.y - canopyRescueRules.hang - sag * 4 * f * (1 - f);
      r.z = p.z;
      const t = c.tangent(r.d);
      r.yaw = Math.atan2(-t.x, -t.z);
    }
  }

  saved() {
    return this.riders.filter((r) => r.state === 'safe').length;
  }

  over() {
    return this.riders.every((r) => r.state === 'safe' || r.state === 'lost');
  }

  begin() {
    this.clock = 0;
  }

  private carried() {
    return this.riders.find((r) => r.state === 'carried') ?? null;
  }

  step(dt: number, sim: Simulation, say: (text: string) => void) {
    if (this.clock < 0) return;
    const was = this.sagNow();
    this.clock += dt;
    if (this.sagNow() > was) say('The line’s sagging lower! Keep going!');
    this.hangAll();
    const w = sim.walker;
    const held = this.carried();
    if (held && (sim.helpless || sim.hero !== 'steelsuit' || !sim.carriesSomeone)) {
      // Dropped: the rangers' ropes catch them, as not saved.
      sim.carriesSomeone = false;
      held.state = 'lost';
      say('The rangers’ ropes caught them. Careful with the rest!');
    }
    for (const r of this.riders)
      if (r.state === 'carried') {
        r.x = w.x;
        r.y = w.y;
        r.z = w.z;
        r.yaw = w.yaw;
      }
  }

  /** The deck you're on your feet on, if any. */
  private onDeck(sim: Simulation) {
    const w = sim.walker;
    if (w.flight || w.swimming) return null;
    const R = canopyRescueRules;
    return this.site.decks.find((d) => Math.hypot(w.x - d.x, w.z - d.z) <= d.outer + R.onDeck && Math.abs(w.y - d.y) <= R.deckHeight) ?? null;
  }

  action(sim: Simulation) {
    if (sim.hero !== 'steelsuit' || sim.helpless) return null;
    const w = sim.walker;
    const held = this.carried();
    if (held) {
      if (!this.onDeck(sim)) return null;
      return {
        label: 'Set down',
        run: () => {
          held.state = 'safe';
          held.x = w.x - Math.sin(w.yaw) * 0.8;
          held.y = w.y;
          held.z = w.z - Math.cos(w.yaw) * 0.8;
          sim.carriesSomeone = false;
          sim.message(`Safe on the deck! ${this.saved()} of ${this.total}`, 2.5);
        },
      };
    }
    if (!w.flight) return null;
    for (const r of this.riders) {
      if (r.state !== 'hanging' || Math.hypot(w.x - r.x, w.y - r.y, w.z - r.z) > canopyRescueRules.reach) continue;
      return {
        label: 'Pick up',
        run: () => {
          r.state = 'carried';
          sim.carriesSomeone = true;
          sim.message('Got you! To a deck · no boost while carrying', 3);
        },
      };
    }
    return null;
  }

  timeUp(sim: Simulation, say: (text: string) => void) {
    let n = 0;
    for (const r of this.riders)
      if (r.state === 'hanging' || r.state === 'carried') {
        r.state = 'lost';
        n++;
      }
    sim.carriesSomeone = false;
    if (n) say(`The park rangers are lowering the last ${n === 1 ? 'rider' : `${n} riders`} down.`);
  }

  objective(sim: Simulation) {
    const w = sim.walker;
    if (this.carried()) {
      const d = this.site.decks.reduce((a, b) => (Math.hypot(b.x - w.x, b.z - w.z) < Math.hypot(a.x - w.x, a.z - w.z) ? b : a));
      return { text: 'Fly them to a deck, land and set them down', target: { x: d.x, z: d.z, label: 'Deck' } };
    }
    const left = this.riders.filter((r) => r.state === 'hanging');
    const next = left.reduce((a, b) => (Math.hypot(b.x - w.x, b.z - w.z) < Math.hypot(a.x - w.x, a.z - w.z) ? b : a), left[0] ?? this.riders[0]);
    return { text: `Fly up and pick the riders off the line: ${left.length} hanging`, target: { x: next.x, z: next.z, label: 'Rider' } };
  }

  stop(sim: Simulation) {
    if (this.carried()) sim.carriesSomeone = false;
  }

  people(): ScenePerson[] {
    return this.riders.flatMap((r, i): ScenePerson[] => {
      if (r.state === 'lost') return [];
      const pose = r.state === 'carried' ? 'carried' : 'stand';
      // Hanging: from the harness, hands up on the trolley.
      const y = r.state === 'hanging' ? r.y - 0.9 : r.y;
      return [{ key: `rider${i}`, x: r.x, y, z: r.z, yaw: r.yaw, pose, sliding: r.state === 'hanging', wave: r.state === 'hanging' && i % 2 === 0, look: 'hiker' }];
    });
  }

  props(): SceneProp[] {
    return [];
  }

  shaking() {
    return 0;
  }

  cars() {
    return [];
  }
}
