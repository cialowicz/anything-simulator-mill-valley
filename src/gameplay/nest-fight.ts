// The nest fight (specs/22-story.md#the-nest-fight): its rules, and what each device makes of
// the fight it's sent. The story world (the server, in co-op) decides when the nest lobs goo
// and slams; each device times the lobs' flights and the slams' wind-up from when it first
// hears of them, draws them, and works out whether they hit its own player.
import type { Place } from './story';

export const nestRules = {
  /** Three pods, this far from the nest's middle (m), with this much health; the nest takes this share of a hit while any stands. */
  pods: { count: 3, ring: 4.5, health: 120, armor: 0.1 },
  /** Goo lobs: how often (s; `fast` in the last push), at whoever is nearest within `reach` (m), in the air for `flight` (s), hitting within `radius` (m). */
  lob: { every: 4, fast: 2.5, reach: 80, flight: 1.5, radius: 3, foot: 12, vehicle: 6 },
  /** The puddle a lob leaves: across (radius, m), for `life` (s), and its grip. */
  puddle: { radius: 2, life: 10, grip: 0.25 },
  /** The slam: every so often (s) while anyone is within `reach` (m), after swelling for `warn` (s). */
  slam: { every: 3, reach: 9, warn: 1, foot: 10, shove: 7 },
  /** Knocked down, nothing here hurts you or knocks you down again till this long after you're up, s. */
  grace: 3,
  /** The last push: from this share of its health, a runner this often (s), up to this many helpers. */
  last: { at: 0.5, every: 5, helpers: 8 },
};

/** The nest fight as the story world tells it: lobs and puddles by id, and slams counted. */
export interface NestView {
  /** 1 armored, 2 awake, 3 the last push. */
  stage: 1 | 2 | 3;
  /** Pods still on it. */
  pods: number;
  /** Goo in the air: where it will land. */
  lobs: { id: number; x: number; z: number }[];
  /** Where lobs have landed lately. */
  puddles: { id: number; x: number; z: number }[];
  /** Slams so far: a new one has begun when this goes up. */
  slams: number;
}

export interface NestHits {
  /** Where lobs came down this step. */
  landed: Place[];
  /** One came down on you, here. */
  hit?: Place;
  /** A slam caught you: which way it throws you. */
  slam?: Place;
}

export class NestFx {
  private lobs = new Map<number, { x: number; z: number; launched: number; down: boolean }>();
  private pools = new Map<number, { x: number; z: number; until: number }>();
  private slams: number | null = null;
  private slamAt: number | null = null;
  /** When you were last on the ground, or hit on foot. */
  private downAt = -Infinity;

  /** Takes in the fight as it is at `time`, for the player at `me`. */
  step(time: number, view: NestView | null, me: Place & { foot: boolean; helpless?: boolean }, nest: Place): NestHits {
    const out: NestHits = { landed: [] };
    if (!view) {
      this.lobs.clear();
      this.pools.clear();
      this.slams = this.slamAt = null;
      this.downAt = -Infinity;
      return out;
    }
    if (me.helpless) this.downAt = time;
    const spared = me.foot && time - this.downAt < nestRules.grace;
    for (const l of view.lobs) if (!this.lobs.has(l.id)) this.lobs.set(l.id, { x: l.x, z: l.z, launched: time, down: false });
    for (const [id, l] of this.lobs) {
      if (l.down) {
        // Forgotten once the server has too.
        if (!view.lobs.some((v) => v.id === id)) this.lobs.delete(id);
        continue;
      }
      if (time - l.launched < nestRules.lob.flight) continue;
      l.down = true;
      out.landed.push({ x: l.x, z: l.z });
      if (!spared && Math.hypot(me.x - l.x, me.z - l.z) <= nestRules.lob.radius) out.hit = { x: l.x, z: l.z };
    }
    for (const p of view.puddles) if (!this.pools.has(p.id)) this.pools.set(p.id, { x: p.x, z: p.z, until: time + nestRules.puddle.life });
    for (const [id, p] of this.pools) if (time > p.until && !view.puddles.some((v) => v.id === id)) this.pools.delete(id);
    // A slam we hear begin swells for a moment, then lands.
    if (this.slams !== null && view.slams > this.slams) this.slamAt = time;
    this.slams = view.slams;
    if (this.slamAt !== null && time - this.slamAt >= nestRules.slam.warn) {
      this.slamAt = null;
      const d = Math.hypot(me.x - nest.x, me.z - nest.z);
      if (!spared && d <= nestRules.slam.reach) out.slam = d > 0.01 ? { x: (me.x - nest.x) / d, z: (me.z - nest.z) / d } : { x: 1, z: 0 };
    }
    if (me.foot && (out.hit || out.slam)) this.downAt = time;
    return out;
  }

  /** The rings where lobs will land, and how far through their flight (0–1). */
  rings(time: number) {
    return [...this.lobs.values()].filter((l) => !l.down).map((l) => ({ x: l.x, z: l.z, radius: nestRules.lob.radius, done: Math.min(1, Math.max(0, (time - l.launched) / nestRules.lob.flight)) }));
  }

  /** The puddles still lying, with seconds left. */
  puddles(time: number) {
    return [...this.pools.values()].filter((p) => p.until >= time).map((p) => ({ x: p.x, z: p.z, radius: nestRules.puddle.radius, left: p.until - time }));
  }

  /** How swollen the nest is before a slam, 0–1. */
  swelling(time: number) {
    return this.slamAt === null ? 0 : Math.min(1, (time - this.slamAt) / nestRules.slam.warn);
  }

  /** A tire's share of grip at (x, z): a quarter in a puddle. */
  grip(x: number, z: number, time: number) {
    for (const p of this.pools.values()) if (p.until >= time && Math.hypot(x - p.x, z - p.z) <= nestRules.puddle.radius) return nestRules.puddle.grip;
    return 1;
  }
}
