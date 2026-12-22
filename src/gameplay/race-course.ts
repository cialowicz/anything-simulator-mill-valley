// A time trial's or rally stage's roads, cleared for whoever's racing (specs/24-activities.md#a-clear-road):
// which streets close, and who's kept off them. `CourseKeeper` does it to a town, on a device alone or
// on the server; `ClearedCourse` asks for it as your race starts, and for your own vehicles left there.
import { Kind, type Edge, type MillValley, type Point } from '../world/map';
import type { Activities } from './activities';
import type { RoutePoint, Trial } from './activity-map';
import type { Wildlife } from './animals';
import { KeptOff } from './kept-off';
import type { Monsters } from './monsters';
import type { Simulation } from './simulation';
import type { Traffic } from './traffic';

export const courseRules = {
  /** Animals this near the road are gone as a race starts, and none turn up there during it, m. */
  wild: 40,
  /** Monsters, coyotes and lions keep this far from whoever's racing, m; looked at again every so many meters. */
  round: 120,
  again: 30,
  /** On the server, a race starts this near its gate, m. */
  start: 60,
};

const drivable = (e: Edge) => e.kind <= Kind.Track || e.kind === Kind.Link;

/** A route's road: what's on it or near it, and the streets that close for it. */
export class RaceCourse {
  /** The road itself, and with the streets that join it, a block of each: cars crossing it would come from there. */
  readonly run: ReadonlySet<Edge>;
  readonly roads: ReadonlySet<Edge>;
  /** The junctions along it, crosswalks and all. */
  readonly nodes: ReadonlySet<number>;
  private readonly cells = new Map<string, { x: number; z: number; half: number }[]>();
  private static readonly cell = 48;
  private static readonly step = 3;

  constructor(
    world: Pick<MillValley, 'edges' | 'nodes'>,
    readonly id: string,
    points: readonly RoutePoint[],
  ) {
    const { cell, step } = RaceCourse;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / step));
      for (let k = i === 1 ? 0 : 1; k <= n; k++) {
        const p = { x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n, half: b.width / 2 };
        const key = `${Math.floor(p.x / cell)},${Math.floor(p.z / cell)}`, list = this.cells.get(key);
        if (list) list.push(p);
        else this.cells.set(key, [p]);
      }
    }
    // Along the road, not just crossing it: two places on one of its pieces are both on the route.
    const on = (a: Point, b: Point, t: number) => this.near(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, 2.2);
    const run = new Set(world.edges.filter((e) => drivable(e) && e.points.some((b, i) => i > 0 && on(e.points[i - 1], b, 0.25) && on(e.points[i - 1], b, 0.5))));
    const nodes = new Set<number>();
    for (const e of run) for (const n of [e.a, e.b]) if (this.near(world.nodes[n].x, world.nodes[n].z, 2.2)) nodes.add(n);
    this.run = run;
    this.nodes = nodes;
    this.roads = new Set(world.edges.filter((e) => run.has(e) || (drivable(e) && (nodes.has(e.a) || nodes.has(e.b)))));
  }

  /** Whether (x, z) is within `r` m (up to 48) of the middle of the road. */
  near(x: number, z: number, r: number) {
    return this.look(x, z, () => r);
  }

  /** Whether (x, z) is on the road, or within `past` m of its edge. */
  onRoad(x: number, z: number, past = 0) {
    return this.look(x, z, (half) => half + past);
  }

  private look(x: number, z: number, reach: (half: number) => number) {
    const { cell } = RaceCourse, i = Math.floor(x / cell), j = Math.floor(z / cell);
    for (let di = -1; di <= 1; di++)
      for (let dj = -1; dj <= 1; dj++) for (const p of this.cells.get(`${i + di},${j + dj}`) ?? []) if (Math.hypot(p.x - x, p.z - z) <= reach(p.half)) return true;
    return false;
  }
}

/** Clears courses in a town, each for whoever's racing on it, and gives them back. */
export class CourseKeeper {
  private readonly held = new Map<string, { kept: KeptOff; at: Point | null }>();

  constructor(private readonly town: { traffic: Traffic; monsters: Pick<Monsters, 'options' | 'clear'>; wildlife: Pick<Wildlife, 'courses' | 'clear'> }) {}

  hold(who: string, course: RaceCourse, at: Point) {
    const { traffic, monsters, wildlife } = this.town;
    this.release(who);
    // The animals ask `courses` themselves whether to be shy.
    this.held.set(who, { kept: new KeptOff(monsters, { shy: false }), at: null });
    traffic.holdCourse(who, course);
    const near = (x: number, z: number) => course.near(x, z, courseRules.wild);
    wildlife.courses.set(who, near);
    wildlife.clear(near);
    this.follow(who, at);
  }

  /** Whoever's racing is at `at` now. */
  follow(who: string, at: Point) {
    const h = this.held.get(who);
    if (!h || (h.at && Math.hypot(h.at.x - at.x, h.at.z - at.z) < courseRules.again)) return;
    h.at = { x: at.x, z: at.z };
    h.kept.hold({ ...h.at, radius: courseRules.round });
  }

  release(who: string) {
    const h = this.held.get(who);
    if (!h) return;
    this.held.delete(who);
    h.kept.hold(null);
    this.town.traffic.releaseCourse(who);
    this.town.wildlife.courses.delete(who);
  }

  who() {
    return [...this.held.keys()];
  }
}

/** Your race's course, clear from the moment it starts until it ends. */
export class ClearedCourse {
  private readonly courses = new Map<string, RaceCourse>();
  private on: { trial: Trial; shared: boolean } | null = null;
  /** Your vehicles left on the road, put aside until the race is over. */
  private readonly aside: string[] = [];

  constructor(
    private readonly o: {
      world: Pick<MillValley, 'edges' | 'nodes'>;
      game: Simulation;
      activities: Pick<Activities, 'racing'>;
      keeper: CourseKeeper;
      /** Tells the shared town's server which course you're racing, or that you're done. */
      send: (id: string | null) => void;
    },
  ) {}

  private course(t: Trial) {
    const known = this.courses.get(t.id) ?? new RaceCourse(this.o.world, t.id, t.points);
    this.courses.set(t.id, known);
    return known;
  }

  /** Clears `trial`'s course for you. */
  begin(trial: Trial) {
    const { game, keeper, send } = this.o;
    const shared = Boolean(game.shared);
    if (this.on?.trial === trial && this.on.shared === shared) return;
    this.end();
    this.on = { trial, shared };
    const course = this.course(trial);
    if (shared) send(trial.id);
    else keeper.hold('you', course, game.active);
    for (const v of [...game.vehicles]) {
      const { x, z } = v.physics.body.position;
      if (v === game.current || v.mission || v.pursuer || v.aboard || game.isElsewhere(v.id) || !course.onRoad(x, z, 0.5)) continue;
      game.lock(v.id, true);
      this.aside.push(v.id);
    }
  }

  private end() {
    if (!this.on) return;
    if (this.on.shared) this.o.send(null);
    else this.o.keeper.release('you');
    this.on = null;
    for (const id of this.aside.splice(0)) this.o.game.lock(id, false);
  }

  step() {
    const trial = this.o.activities.racing;
    if (!trial) return this.end();
    // The one you've begun, unless you've since joined or left a shared town.
    this.begin(trial);
    if (this.on && !this.on.shared) this.o.keeper.follow('you', this.o.game.active);
  }
}
