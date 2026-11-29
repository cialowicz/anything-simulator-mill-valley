// This device's side of a match: starting at a spawn, other players' hits, telling the server
// who knocked you out, coming back at a spawn away from the others, and the arena's edge. The
// server keeps the score (src/net/match.ts). See specs/31-multiplayer.md#matches.
import { V3 } from '../physics/math';
import type { Team } from '../net/lobby';
import type { ArenaGeometry, Spawn } from './arena';
import { healthRules, type Simulation } from './simulation';
import { webRules } from './web';
import { matchRules } from '../net/match';

export const matchPlayRules = {
  /** Seconds outside the arena before you're knocked out. */
  outside: 5,
  /** Seconds a hit counts toward who knocked you out. */
  credit: 10,
};

/**
 * A hit on another player as this device sends it: never more than the server takes from one
 * hit (the RPG's would be refused whole), and a gun fired from a vehicle (not the pistol from a
 * bike or a horse) as the vehicle's, with the vehicle's reach.
 */
export function pvpHit(sim: Simulation, n: number, w: string) {
  const guns = ['pistol', 'shotgun', 'rifle', 'rpg'];
  return { n: Math.min(matchRules.maxDamage, n), w: sim.current && !sim.rider && guns.includes(w) ? 'vehicle' : w };
}

export class MatchPlay {
  private arena: ArenaGeometry | null = null;
  private team: Team | null = null;
  private lastHit: { by: string; at: number } | null = null;
  private outside = 0;
  private wasOut = false;

  constructor(
    private readonly sim: Simulation,
    private readonly send: (m: { t: 'down'; by: string | null }) => void,
    /** Where the other players are, to come back away from them. */
    private readonly others: () => { x: number; z: number }[],
  ) {}

  get active() {
    return this.arena !== null;
  }

  get geometry() {
    return this.arena;
  }

  /** The match is on: at a spawn, healthy and loaded, with no police after you. */
  start(arena: ArenaGeometry, team: Team | null) {
    const sim = this.sim;
    this.arena = arena;
    this.team = team;
    this.lastHit = null;
    this.outside = 0;
    this.wasOut = false;
    sim.inMatch = true;
    sim.respawn = () => this.spawn();
    sim.wanted?.callOff(sim);
    sim.health = healthRules.max;
    sim.armory.refill();
    const s = this.spawn();
    if (s) sim.place(s);
  }

  end() {
    this.arena = null;
    this.sim.inMatch = false;
    this.sim.respawn = undefined;
  }

  /** The spawn farthest from everyone else (in capture the flag, among your team's). */
  spawn(): Spawn | null {
    const a = this.arena;
    if (!a) return null;
    const list = this.team ? a.teamSpawns[this.team] : a.spawns;
    const others = this.others();
    let best: Spawn | null = null,
      far = -1;
    for (const s of list) {
      const d = others.length ? Math.min(...others.map((o) => Math.hypot(o.x - s.x, o.z - s.z))) : 0;
      if (d > far) {
        far = d;
        best = s;
      }
    }
    return best;
  }

  /** Another player hit you for `n` with `w`, shoving you by `push`. */
  shot(by: string, n: number, push: [number, number], w: string) {
    const sim = this.sim;
    if (!this.arena || sim.knockedOut > 0) return;
    this.lastHit = { by, at: sim.time };
    sim.hurt(n, true);
    // Stuck in Webshot's web for a moment (specs/37-superheroes.md).
    if (w === 'web') sim.webbed = webRules.hold.player;
    // Run over: thrown, as a townsperson would be.
    if (w === 'runover' && sim.knockedOut <= 0 && sim.hero !== 'hangreen') sim.tumble(new V3(push[0], 3, push[1]), 'flop');
  }

  step(dt: number) {
    const sim = this.sim;
    const a = this.arena;
    if (!a) return;
    // Knocked out by anything: tell the server who to credit.
    const out = sim.knockedOut > 0;
    if (out && !this.wasOut) {
      const credit = this.lastHit && sim.time - this.lastHit.at <= matchPlayRules.credit ? this.lastHit.by : null;
      this.send({ t: 'down', by: credit });
      this.lastHit = null;
      this.outside = 0;
    }
    this.wasOut = out;
    if (out) return;
    // The arena's edge.
    const p = sim.active;
    if (Math.hypot(p.x - a.center.x, p.z - a.center.z) > a.radius) {
      this.outside += dt;
      const left = Math.ceil(matchPlayRules.outside - this.outside);
      if (left > 0) sim.message(`Back to the arena! ${left}`, 0.3);
      else {
        this.outside = 0;
        sim.faint();
      }
    } else this.outside = 0;
  }
}
