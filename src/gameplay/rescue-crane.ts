// Crane Collapse (specs/57-rescues.md#webshot--webbing-and-swinging): on a building site on Magnolia
// Avenue in downtown Larkspur, a tower crane's cable has snapped and its load of steel beams slips
// off one at a time over the sidewalk. A web that catches a falling beam sticks it where it is; a
// beam you miss crashes onto the sidewalk, people diving clear, and costs a medal. Eight beams,
// 3–5 s apart, each about 2.5 s coming down.
import type { Medal } from './activities';
import type { Simulation, Target } from './simulation';
import type { CraneSite } from './rescue-sites';
import type { RescueScene, ScenePerson, SceneProp } from './rescue-runner';

export const craneRules = {
  rescueTime: 60,
  beams: 8,
  /** The first slips this long after you arrive, s; then each the next gap later. */
  first: 3,
  gaps: [4, 3, 5, 4, 3, 5, 4, 3],
  /** Seconds from the jib to the sidewalk. */
  fall: 2.5,
  /** A beam's half length and reach, for a web to catch it. */
  radius: 1.4,
};

type State = 'waiting' | 'falling' | 'stuck' | 'crashed';

export interface Beam {
  state: State;
  /** Seconds into its fall. */
  t: number;
  x: number;
  y: number;
  z: number;
  /** Which way it lies. */
  yaw: number;
}

export class CraneScene implements RescueScene {
  readonly total = craneRules.beams;
  readonly rescueTime = craneRules.rescueTime;
  readonly center;
  readonly landing;
  slips = 0;
  readonly beams: Beam[];
  private clock = -1;
  private next = 0;
  private nextAt: number = craneRules.first;
  private readonly top: number;

  constructor(private readonly site: CraneSite) {
    this.center = site.center;
    this.landing = site.landing;
    this.top = site.mast.y + site.height - 2;
    this.beams = site.drops.map((d, i) => ({ state: 'waiting', t: 0, x: d.x, y: this.top, z: d.z, yaw: i * 0.7 }));
  }

  saved() {
    return this.beams.filter((b) => b.state === 'stuck').length;
  }

  over() {
    return this.beams.every((b) => b.state === 'stuck' || b.state === 'crashed');
  }

  begin() {
    this.clock = 0;
  }

  /** Gold catching every beam, silver missing one, bronze missing two or three. */
  medal(): Medal | null {
    const missed = this.beams.filter((b) => b.state === 'crashed').length;
    return missed === 0 ? 'gold' : missed === 1 ? 'silver' : missed <= 3 ? 'bronze' : null;
  }

  step(dt: number, sim: Simulation, say: (text: string) => void) {
    this.say = say;
    if (this.clock < 0) return;
    this.clock += dt;
    if (this.next < this.beams.length && this.clock >= this.nextAt) {
      this.beams[this.next].state = 'falling';
      this.nextAt += craneRules.gaps[this.next % craneRules.gaps.length];
      this.next++;
    }
    for (const [i, b] of this.beams.entries()) {
      if (b.state !== 'falling') continue;
      b.t += dt;
      const floor = this.site.drops[i].y + 0.2;
      // Accelerating down from the jib, landing on the sidewalk at `fall` s.
      const k = Math.min(1, b.t / craneRules.fall);
      b.y = this.top + (floor - this.top) * k * k;
      b.yaw += dt * 0.6;
      if (k >= 1) {
        b.state = 'crashed';
        this.slips++;
        say('A beam hit the sidewalk! Everyone dove clear. Catch the next one!');
      }
    }
    void sim;
  }

  targets(x: number, z: number, range: number): Target[] {
    const out: Target[] = [];
    for (const b of this.beams) {
      if (b.state !== 'falling' || Math.hypot(b.x - x, b.z - z) > range + craneRules.radius) continue;
      out.push({
        kind: 'vehicle',
        x: b.x,
        z: b.z,
        y0: b.y - 0.6,
        y1: b.y + 0.6,
        radius: craneRules.radius,
        hit: (_damage, _push, _point, _melee, weapon) => {
          if (weapon !== 'web' || b.state !== 'falling') return;
          b.state = 'stuck';
          this.say?.(`Webbed it! ${this.saved()} of ${this.total}`);
        },
      });
    }
    return out;
  }

  /** Where the HUD's word goes, set by the runner's step. */
  private say: ((text: string) => void) | null = null;

  timeUp(_sim: Simulation, say: (text: string) => void) {
    for (const b of this.beams) if (b.state === 'waiting' || b.state === 'falling') b.state = 'crashed';
    say('The crane crew has it made safe now.');
  }

  action() {
    return null;
  }

  objective() {
    const falling = this.beams.find((b) => b.state === 'falling');
    const left = this.beams.filter((b) => b.state === 'waiting' || b.state === 'falling').length;
    const at = falling ?? this.beams.find((b) => b.state === 'waiting') ?? this.beams[0];
    return { text: `Web the falling beams before they hit the sidewalk: ${left} to come`, target: { x: at.x, z: at.z, label: falling ? 'Beam!' : 'Crane' } };
  }

  stop() {}

  people(sim: Simulation): ScenePerson[] {
    // People on the sidewalk under the jib, waiting to cross, until the beams are all down.
    if (this.over()) return [];
    return this.site.drops
      .filter((_, i) => i % 3 === 1)
      .map((d, i) => {
        const x = d.x + 1.5,
          z = d.z - 1;
        return { key: `walker${i}`, x, y: sim.world.ground(x, z, 1e4).y, z, yaw: i * 2, pose: 'stand', look: 'office' };
      });
  }

  props(): SceneProp[] {
    const s = this.site;
    const out: SceneProp[] = [{ key: 'crane', kind: 'crane', x: s.mast.x, y: s.mast.y, z: s.mast.z, yaw: Math.atan2(-(s.tip.x - s.mast.x), -(s.tip.z - s.mast.z)), size: s.height, to: { x: s.tip.x, y: s.mast.y + s.height, z: s.tip.z } }];
    for (const [i, b] of this.beams.entries()) {
      if (b.state === 'waiting') continue;
      out.push({ key: `beam${i}`, kind: 'beam', x: b.x, y: b.y, z: b.z, yaw: b.yaw });
      // A web holding a stuck one up to the jib.
      if (b.state === 'stuck') out.push({ key: `web${i}`, kind: 'line', x: b.x, y: b.y + 0.2, z: b.z, yaw: 0, to: { x: b.x, y: this.top, z: b.z } });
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
