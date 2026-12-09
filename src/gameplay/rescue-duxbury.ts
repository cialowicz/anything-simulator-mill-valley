// Adrift off Duxbury Reef (specs/57-rescues.md#steelsuit--flying-and-carrying): a tour yacht's
// engines have quit in the fog, and it drifts for the reef with its passengers on deck. Flying
// against its hull pushes it the way he flies, at up to `push` m/s; let go and it drifts on. Push it
// `clear` m from the reef before it touches. Medal by the time left, none if it touches.
import type { Simulation } from './simulation';
import type { DuxburySite } from './rescue-sites';
import type { RescueScene, ScenePerson, SceneProp } from './rescue-runner';
import type { Point } from '../world/map';

export const duxburyRules = {
  rescueTime: 120,
  /** It starts this far from the reef, m, drifting onto it at `drift` m/s. */
  start: 80,
  drift: 0.8,
  /** Pushed at up to this, m/s, and how quickly it takes up a new speed, per second. */
  push: 3,
  respond: 1.2,
  /** Safe this far from the reef; on it within `touch` m. */
  clear: 200,
  touch: 12,
  /** The hull: length and beam, m, and its deck above the water. */
  length: 14,
  beam: 4.5,
  deck: 1.6,
  /** He's against it within this of the hull's side, flying no higher than `above` m over its deck. */
  reach: 1.5,
  above: 3,
  /** It turns toward the way it's pushed, at most this fast, radians a second. */
  turn: 0.3,
  /** How thick its fog is, 0–1. */
  fog: 0.6,
  passengers: 10,
};

/** How far `p` is from the reef's line of rocks. */
export function reefDistance(site: Pick<DuxburySite, 'reef'>, p: Point) {
  const { a, b } = site.reef;
  const dx = b.x - a.x,
    dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(p.x - (a.x + dx * t), p.z - (a.z + dz * t));
}

export class DuxburyScene implements RescueScene {
  readonly total = duxburyRules.passengers;
  readonly rescueTime = duxburyRules.rescueTime;
  readonly center;
  readonly landing;
  slips = 0;
  readonly yacht: { x: number; z: number; yaw: number; vx: number; vz: number };
  /** On the reef, or pushed clear; or time ran out and the lifeboat has them. */
  aground = false;
  clear = false;
  private handedOn = false;
  private began = false;

  constructor(
    private readonly site: DuxburySite,
    private readonly water: number,
  ) {
    this.center = site.center;
    this.landing = site.landing;
    const r = duxburyRules;
    this.yacht = { x: site.yacht.x, z: site.yacht.z, yaw: site.yacht.yaw, vx: site.drift.x * r.drift, vz: site.drift.z * r.drift };
  }

  saved() {
    return this.clear ? this.total : 0;
  }

  over() {
    return this.aground || this.clear || this.handedOn;
  }

  begin() {
    this.began = true;
  }

  /** Whether he's flying against the hull and into it; his push, capped, if so. */
  private pushing(sim: Simulation): Point | null {
    const w = sim.walker;
    const f = w.flight;
    if (!f) return null;
    const y = this.yacht;
    const r = duxburyRules;
    if (w.y < this.water - 1.5 || w.y > this.water + r.deck + r.above) return null;
    const fx = -Math.sin(y.yaw),
      fz = -Math.cos(y.yaw);
    const ax = w.x - y.x,
      az = w.z - y.z;
    const along = ax * fx + az * fz,
      across = ax * -fz + az * fx;
    if (Math.abs(along) > r.length / 2 + r.reach || Math.abs(across) > r.beam / 2 + r.reach) return null;
    // Flying into it, not away.
    const vx = f.velocity.x,
      vz = f.velocity.z;
    if (vx * -ax + vz * -az <= 0) return null;
    const speed = Math.hypot(vx, vz);
    if (speed < 0.1) return null;
    const k = Math.min(1, r.push / speed);
    return { x: vx * k, z: vz * k };
  }

  step(dt: number, sim: Simulation, say: (text: string) => void) {
    if (!this.began || this.over()) return;
    const r = duxburyRules;
    const y = this.yacht;
    const push = this.pushing(sim);
    const want = push ?? { x: this.site.drift.x * r.drift, z: this.site.drift.z * r.drift };
    const k = Math.min(1, r.respond * dt);
    y.vx += (want.x - y.vx) * k;
    y.vz += (want.z - y.vz) * k;
    y.x += y.vx * dt;
    y.z += y.vz * dt;
    // Its bow swings round toward the way it's going (either end first: it turns the short way).
    const speed = Math.hypot(y.vx, y.vz);
    if (speed > 0.3) {
      let to = Math.atan2(-y.vx, -y.vz) - y.yaw;
      to = Math.atan2(Math.sin(to), Math.cos(to));
      if (Math.abs(to) > Math.PI / 2) to -= Math.sign(to) * Math.PI;
      y.yaw += Math.max(-r.turn * dt, Math.min(r.turn * dt, to));
    }
    // He can't fly through it.
    const w = sim.walker;
    if (w.flight && w.y < this.water + r.deck + 0.5) {
      const fx = -Math.sin(y.yaw),
        fz = -Math.cos(y.yaw);
      const ax = w.x - y.x,
        az = w.z - y.z;
      const along = ax * fx + az * fz,
        across = ax * -fz + az * fx;
      if (Math.abs(along) < r.length / 2 && Math.abs(across) < r.beam / 2) {
        const out = Math.sign(across || 1) * (r.beam / 2 + 0.3);
        w.x = y.x + fx * along - fz * out;
        w.z = y.z + fz * along + fx * out;
      }
    }
    const d = reefDistance(this.site, y);
    if (d <= r.touch) {
      this.aground = true;
      say('She’s on the reef! The lifeboat’s taking them off.');
    } else if (d >= r.clear) {
      this.clear = true;
    }
  }

  timeUp(_sim: Simulation, say: (text: string) => void) {
    if (this.over()) return;
    this.handedOn = true;
    say('The lifeboat’s got a line on her now. They’ll tow her in.');
  }

  action() {
    return null;
  }

  objective() {
    const togo = Math.max(0, duxburyRules.clear - reefDistance(this.site, this.yacht));
    return { text: `Push the yacht clear of the reef: ${Math.ceil(togo)} m to go`, target: { x: this.yacht.x, z: this.yacht.z, label: 'Yacht' } };
  }

  stop() {}

  people(): ScenePerson[] {
    const y = this.yacht;
    const fx = -Math.sin(y.yaw),
      fz = -Math.cos(y.yaw);
    // Two rows along the deck, waving.
    return Array.from({ length: this.total }, (_, i) => {
      const along = -4 + Math.floor(i / 2) * 2,
        across = i % 2 ? 1.1 : -1.1;
      return {
        key: `passenger${i}`,
        x: y.x + fx * along - fz * across,
        y: this.water + duxburyRules.deck,
        z: y.z + fz * along + fx * across,
        yaw: y.yaw + (i % 2 ? -Math.PI / 2 : Math.PI / 2),
        pose: 'stand',
        wave: !this.clear,
        look: 'office',
      };
    });
  }

  props(): SceneProp[] {
    const y = this.yacht;
    const out: SceneProp[] = [{ key: 'yacht', kind: 'yacht', x: y.x, y: this.water, z: y.z, yaw: y.yaw }];
    // The reef's rocks, breaking the surface every 30 m along it.
    const { a, b } = this.site.reef;
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    for (let d = 0, i = 0; d <= len; d += 30, i++) {
      const f = d / len;
      out.push({ key: `rock${i}`, kind: 'boulder', x: a.x + (b.x - a.x) * f + ((i * 7) % 5) - 2, y: this.water - 1.2, z: a.z + (b.z - a.z) * f + ((i * 3) % 5) - 2, yaw: i, size: 2.2 + (i % 3) * 0.5 });
    }
    return out;
  }

  shaking() {
    return 0;
  }

  cars() {
    return [];
  }

  fog() {
    return duxburyRules.fog;
  }
}
