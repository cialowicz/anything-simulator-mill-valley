// Helping a friend up in co-op (specs/31-multiplayer.md#helping-each-other-up): a player
// knocked out stays down a while for a friend to come, who bends down, takes their hands and
// pulls them up where they lie. Each device runs its own side: the helper's move, and the
// helped player's rise once the helper's hands reach theirs.
import type { Simulation } from './simulation';

export const helpRules = {
  /** Seconds a knocked-out player stays down for a friend in co-op, before waking downtown. */
  wait: 30,
  /** Space wakes you downtown instead, after this long down. */
  giveUp: 1,
  /** How close (m) to a friend's body you can help them, and how far above or below. */
  reach: 2,
  height: 1.5,
  /** The helper's whole move, seconds: bending down, taking hold, pulling up. */
  time: 2,
  /** Seconds into it the hands meet, and the friend starts to rise. */
  grasp: 0.6,
  /** Seconds the helped rise takes (getting up alone takes 1). */
  rise: 1.2,
  /** Health a knocked-out player is helped up with, at least. */
  health: 50,
  /** A friend tumbling faster than this (m/s) is still flying, not lying. */
  still: 4,
  /** The server's check: the helper within this many meters of the friend's body. */
  serverReach: 4,
};

/** Another player lying down (knocked out or tumbled), where their body is. */
export interface DownedFriend {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
}

const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/**
 * The helper's move at progress `t` (0–1 of `helpRules.time`): how far bent down (0 standing,
 * 1 down with hands at the friend's), and how far through the pull (0–1).
 */
export function helpCurve(t: number): { bend: number; pull: number } {
  const s = Math.max(0, Math.min(1, t)) * helpRules.time;
  const hold = helpRules.grasp + 0.15;
  if (s < helpRules.grasp) return { bend: smooth(s / helpRules.grasp), pull: 0 };
  if (s < hold) return { bend: 1, pull: 0 };
  const pull = (s - hold) / (helpRules.time - hold);
  return { bend: 1 - smooth(pull), pull };
}

export class HelpUp {
  /** Helping a friend up: who, and seconds into the move. */
  helping: { id: string; name: string; t: number } | null = null;
  /** Being helped: by whom, toward where they stand, and seconds until their hands reach yours. */
  private coming: { by: string; toward: { x: number; z: number }; wait: number } | null = null;

  constructor(
    private readonly sim: Simulation,
    /** Tells friend `id` you're helping them up. */
    private readonly send: (id: string) => void,
    /** Friends lying down, where this device draws them. */
    private readonly friends: () => DownedFriend[],
    /** Whether a friend could come: co-op, with someone else in it. */
    private readonly together: () => boolean,
  ) {}

  /** Seconds a knockout keeps you down. */
  knockoutTime(fallback: number) {
    // In the water nobody can pull you up, so there's no waiting for them.
    return this.together() && !this.sim.walker.swimming ? helpRules.wait : fallback;
  }

  /** Knocked out and waiting for a friend (longer than a plain knockout). */
  waiting() {
    return this.sim.knockedOut > 0 && this.sim.knockedOutFor === helpRules.wait;
  }

  /** Seconds left before waking downtown. */
  waitLeft() {
    return Math.max(0, this.sim.knockedOut);
  }

  /** The friend you'd help with E: the nearest lying within reach, while you're on your feet. */
  offer(): DownedFriend | null {
    const sim = this.sim;
    if (sim.mode !== 'foot' || sim.helpless || this.helping || sim.paused) return null;
    const w = sim.walker;
    if (w.swimming || w.airborne || w.fall) return null;
    let best: DownedFriend | null = null,
      distance = helpRules.reach;
    for (const f of this.friends()) {
      const d = Math.hypot(f.x - w.x, f.z - w.z);
      if (d <= distance && Math.abs(f.y - w.y) <= helpRules.height) {
        best = f;
        distance = d;
      }
    }
    return best;
  }

  /** Starts helping the friend on offer, if there is one. */
  start() {
    const f = this.offer();
    if (!f) return false;
    const w = this.sim.walker;
    w.yaw = Math.atan2(-(f.x - w.x), -(f.z - w.z));
    this.sim.armory.select(null);
    this.helping = { id: f.id, name: f.name, t: 0 };
    w.help = 0;
    this.send(f.id);
    return true;
  }

  /** Whether you're lying where a friend can help you up. */
  private canBeHelped() {
    const sim = this.sim;
    const w = sim.walker;
    if (sim.mode !== 'foot' || w.swimming) return false;
    if (w.tumble) return w.tumble.velocity.length() < helpRules.still;
    return sim.knockedOut > 0 || (w.getUp < 0.5 && w.lying !== null);
  }

  /** Friend `by`, standing at `toward`, is helping you up. */
  helped(by: string, toward: { x: number; z: number }) {
    if (this.coming || !this.canBeHelped()) return;
    this.coming = { by, toward, wait: helpRules.grasp };
  }

  step(dt: number) {
    const sim = this.sim;
    const w = sim.walker;
    const h = this.helping;
    if (h) {
      h.t += dt;
      if (w.tumble || sim.knockedOut > 0 || sim.mode !== 'foot' || h.t >= helpRules.time) {
        this.helping = null;
        w.help = undefined;
      } else w.help = h.t / helpRules.time;
    }
    const c = this.coming;
    if (c) {
      c.wait -= dt;
      if (c.wait <= 0) {
        this.coming = null;
        if (this.canBeHelped()) sim.riseHelped(c.toward, c.by, helpRules.health, helpRules.rise);
      }
    }
  }

  /** Back to nothing going on (leaving the game). */
  clear() {
    this.helping = this.coming = null;
    this.sim.walker.help = undefined;
  }
}
