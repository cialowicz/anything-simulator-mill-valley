// Smokejumpers (specs/63-fire-season.md#smokejumpers): Teo's crew go out of Tanker 122 over a
// clearing, from a point upwind of it that their parachutes drift back from; then you go after them.
import type { MillValley, Point } from '../world/map';
import { Forest } from '../world/trees';
import type { ActivityHost } from './activities';
import { crewNames, hillName, hillsides, lineUp, onMap, walkCrew, type AirStart, type CrewMember, type Dropper, type DropScene } from './danger-close';
import type { FireObjective, FireRun, FireRunEnd } from './fire-run';
import type { Fires } from './fires';
import { Wildfire, type WildGround } from './wildfire';
import { nearHome } from './wildfire-map';

export const jumpRules = {
  /** The clearing: how far across it's open, m; how many trees at most; how steep; and how far from homes, m. */
  clearing: { open: 35, trees: 4, steep: 0.25, homes: 150 },
  /** The fire, this far off, m. */
  fire: { near: 400, far: 900 },
  tower: 1500,
  /** In the air: this far short of the jump point, m; this high over the clearing, and over the ground on the way; at most so high; and how fast, m/s. */
  begin: { back: 3500, over: 480, clear: 160, most: 760, speed: 78 },
  /** Jumping's allowed between these heights over the clearing, m, and up to this fast, m/s. */
  height: [245, 800] as const,
  fast: 100,
  /** One goes every so often, s. Each falls free for `chute` s; then sinks, and glides as fast as `glide`, though they only count on `sure`, m/s. */
  every: 0.6,
  chute: 2,
  sink: 4.5,
  glide: 10,
  sure: 4.5,
  /** Jo lowers the ramp this far out, m. */
  ramp: 2600,
  /** You, after them: this high over the clearing, m, this long after the last of them, s; `drift` s of the wind upwind. */
  you: { up: 610, after: 3, drift: 80, speed: 70 },
  /** Come down this near the middle to keep your star, m; and near enough to Teo to say hello. */
  near: 60,
  hello: 5,
  /** No monsters within this of the clearing, m. */
  quiet: 500,
  /** How fast the crew gathers round Teo once they're down, m/s. */
  jog: 2.6,
};

const R = jumpRules;
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

export interface JumpSite {
  /** The middle of the clearing, and the fire on the next slope. */
  clearing: Point;
  fire: Point;
  name: string;
  /** In the air, in line with the jump point in this wind. */
  start(wind: Point): AirStart | null;
}

const forests = new WeakMap<MillValley, Forest>();

/** Whether `p` is open, gentle ground. */
function clear(world: MillValley, ground: WildGround, p: Point) {
  const C = R.clearing;
  if (!onMap(world, p) || nearHome(world, p.x, p.z, C.homes) || (world.hq && dist(world.hq, p) < R.tower)) return false;
  const h = ground.height(p.x, p.z);
  for (let a = 0; a < 8; a++) {
    const x = p.x + Math.cos((a * Math.PI) / 4) * C.open,
      z = p.z + Math.sin((a * Math.PI) / 4) * C.open;
    if (Math.abs(ground.height(x, z) - h) > C.open * C.steep) return false;
  }
  let forest = forests.get(world);
  if (!forest) forests.set(world, (forest = new Forest(world)));
  let trees = 0;
  for (const t of forest.within(p.x - C.open, p.z - C.open, p.x + C.open, p.z + C.open)) if (dist(t, p) <= C.open && ++trees > C.trees) return false;
  return true;
}

/** Where to jump from, in a wind, for `p`: as far upwind as a parachute drifts from `up` m over it. */
export function jumpPoint(p: Point, wind: Point, up = R.begin.over): Point {
  const t = (up - 25) / R.sink;
  return { x: p.x - wind.x * t, z: p.z - wind.z * t };
}

function siteAt(world: MillValley, ground: WildGround, spots: readonly Point[], p: Point): JumpSite | null {
  if (!clear(world, ground, p)) return null;
  const F = R.fire;
  const fire = spots.find((q) => dist(p, q) >= F.near && dist(p, q) <= F.far && !nearHome(world, q.x, q.z, R.clearing.homes));
  if (!fire) return null;
  const h = ground.height(p.x, p.z);
  const start = (wind: Point) => {
    const at = jumpPoint(p, wind);
    // As high over the clearing, whatever the jump point's own ground does.
    const over = { ...R.begin, over: h + R.begin.over - ground.height(at.x, at.z), most: h + R.begin.most - ground.height(at.x, at.z) };
    for (let k = 0; k < 16; k++) {
      const a = (k * Math.PI) / 8;
      const dir = { x: Math.cos(a), z: Math.sin(a) };
      if (!onMap(world, { x: at.x + dir.x * 1500, z: at.z + dir.z * 1500 })) continue;
      const s = lineUp(world, ground, at, dir, over);
      if (s && s.y - h <= R.begin.over + 120) return s;
    }
    return null;
  };
  for (const wind of [{ x: 0, z: 0 }, ...Array.from({ length: 8 }, (_, k) => ({ x: Math.cos((k * Math.PI) / 4) * 6, z: Math.sin((k * Math.PI) / 4) * 6 }))]) if (!start(wind)) return null;
  return { clearing: { x: p.x, z: p.z }, fire, name: hillName(world, ground, p), start };
}

/** Every clearing there is, 800 m apart or more: for tests; the game picks one at a time. */
export function jumpSites(world: MillValley, ground: WildGround): JumpSite[] {
  const spots = hillsides(world, ground);
  const out: JumpSite[] = [];
  for (const p of spots) {
    if (out.some((s) => dist(s.clearing, p) < 800)) continue;
    const s = siteAt(world, ground, spots, p);
    if (s) out.push(s);
  }
  return out;
}

/** A clearing, by `pick` (0–1), away from where you've jumped before while there's anywhere else. */
export function pickJumpSite(world: MillValley, ground: WildGround, pick: number, flown: readonly Point[] = []): JumpSite | null {
  const spots = hillsides(world, ground);
  for (const fresh of [true, false])
    for (let k = 0, i = Math.floor(pick * spots.length); k < spots.length; k++, i = (i + 37) % spots.length) {
      if (fresh && flown.some((f) => dist(f, spots[i]) < 1500)) continue;
      const s = siteAt(world, ground, spots, spots[i]);
      if (s) return s;
    }
  return null;
}

/** One of the crew, in the airplane, in the air, or down. */
export interface Jumper extends CrewMember {
  state: 'aboard' | 'falling' | 'canopy' | 'down';
  y: number;
  vx: number;
  vy: number;
  vz: number;
  /** How long since they left, s. */
  t: number;
  /** Where in the clearing they're making for. */
  spot: Point;
}

type Phase = 'run' | 'jump' | 'meet';

/** Where a run's got to, for starting again from your jump. */
export interface Jumped {
  passes: number;
}

export class Smokejumpers implements FireRun {
  readonly name = 'Smokejumpers';
  readonly crew: Jumper[];
  readonly fire: Wildfire;
  ended: FireRunEnd | null = null;
  phase: Phase = 'run';
  passes = 0;
  /** They're going out now. */
  going = false;
  private next = 0;
  private time = 0;
  /** Since the last of them left, s. */
  private since = 0;
  private told = { near: false, green: false, hello: 0 };
  private landed: number | null = null;
  private ramp = false;
  private wind: Point = { x: 0, z: 0 };

  constructor(
    readonly site: JumpSite,
    private readonly ground: WildGround,
    fires: Fires,
    private readonly seed: number,
    private readonly say: (text: string, seconds?: number) => void,
    jumped?: Jumped,
  ) {
    const { clearing: c } = site;
    this.crew = crewNames.map((name, i) => {
      const a = i * 2.4,
        r = i ? 7 + i * 1.5 : 12;
      const spot = { x: c.x + Math.cos(a) * r, z: c.z + Math.sin(a) * r };
      return { name, x: spot.x, z: spot.z, y: 0, yaw: 0, speed: 0, goal: this.round(i), down: 0, painted: false, state: 'aboard', vx: 0, vy: 0, vz: 0, t: 0, spot };
    });
    this.fire = new Wildfire(fires, ground, site.fire, seed, { start: 9, chance: 0, wake: Infinity, fuel: Infinity, size: 1.6 });
    if (jumped) {
      this.passes = jumped.passes;
      this.phase = 'jump';
      // They've had a few seconds' start on you.
      const at = jumpPoint(c, { x: 0, z: 0 });
      this.crew.forEach((m, i) => this.out(m, { x: at.x + (i - 4) * 30, z: at.z, vx: 60, vz: 0 }, ground.height(c.x, c.z) + R.begin.over));
    }
  }

  /** Where each gathers, round Teo at the edge of the clearing. */
  private round(i: number): Point {
    const { clearing: c } = this.site;
    const teo = { x: c.x + 12, z: c.z };
    if (!i) return teo;
    const a = ((i - 4) / 7) * 2.4;
    return { x: teo.x + Math.cos(a) * 3.6, z: teo.z + Math.sin(a) * 3.6 };
  }

  get tanker() {
    return this.phase === 'run';
  }

  private floor() {
    const { clearing: c } = this.site;
    return this.ground.height(c.x, c.z);
  }

  /** Whether someone leaving at `p`, `up` m over the clearing, going (vx, vz), can be counted on to make it. */
  private makes(p: Point & { vx: number; vz: number }, up: number) {
    if (up < R.height[0] || up > R.height[1]) return false;
    const { clearing: c } = this.site;
    const t = (up - 25) / R.sink;
    const x = p.x + p.vx * 1.2 + this.wind.x * t - c.x,
      z = p.z + p.vz * 1.2 + this.wind.z * t - c.z;
    return Math.hypot(x, z) <= R.sure * t;
  }

  private aboard() {
    return this.crew.filter((m) => m.state === 'aboard');
  }

  private radio(text: string, seconds = 5, who = 'Teo') {
    this.say(`📻 ${who}: ${text}`, seconds);
  }

  /** Whether the button would give them the green light, or have Teo say why not. */
  canGo(host: Pick<ActivityHost, 'aircraft'>) {
    const air = host.aircraft;
    return this.phase === 'run' && !this.going && !!air && air.airborne && air.ramp >= 1 && this.aboard().length > 0;
  }

  /** The button: green light. */
  go(host: ActivityHost) {
    if (!this.canGo(host)) return false;
    const air = host.aircraft!;
    const up = air.y - this.floor();
    const p = { x: host.active.x, z: host.active.z, vx: air.vx, vz: air.vz };
    if (up < R.height[0]) this.radio("We're too low. Get us up to 1,500 feet or so.");
    else if (up > R.height[1]) this.radio("We're way too high. Bring her down to 2,000 feet.");
    else if (Math.hypot(air.vx, air.vz) > R.fast) this.radio('Too fast! Slow her down.');
    else if (!this.makes(p, up)) this.radio("Not from here. We'd be in the trees.");
    else {
      this.going = true;
      this.passes++;
      this.next = 0;
      this.radio(this.passes > 1 ? 'Here we go again! Go, go, go!' : 'Go, go, go!', 4);
    }
    return this.going;
  }

  private out(m: Jumper, p: Point & { vx: number; vz: number }, y: number) {
    Object.assign(m, { x: p.x, z: p.z, y, vx: p.vx, vy: 0, vz: p.vz, t: 0, state: 'falling', yaw: Math.atan2(-p.vx, -p.vz) });
  }

  step(dt: number, plane: Dropper | null, wind: Point, host: ActivityHost) {
    if (this.ended) return;
    this.time += dt;
    this.wind = wind;
    this.fire.step(dt, wind);
    for (const m of this.crew) this.move(m, dt);
    if (this.phase === 'run') this.runIn(dt, plane, host);
    else if (this.phase === 'jump') this.jump(host);
    else this.meet(dt, host);
  }

  private runIn(dt: number, plane: Dropper | null, host: ActivityHost) {
    host.tanksDry = true;
    const air = host.aircraft;
    if (this.time <= dt) this.radio(`Teo's crew's in the back. The wind will carry them, so drop them upwind of the orange smoke, right over the jump point.`, 8, 'Vega');
    if (!this.aboard().length) {
      this.since += dt;
      if (this.since - dt < 1 && this.since >= 1) this.radio("I've got the airplane. You're going with them, 122. Out the back!", 4, 'Vega');
      if (this.since >= R.you.after + 1) this.leap(host);
      return;
    }
    if (!plane || !air) return;
    const at = jumpPoint(this.site.clearing, this.wind, air.y - this.floor());
    const off = dist(plane, at);
    if (!this.ramp && off < R.ramp) {
      this.ramp = true;
      host.openRamp?.();
      this.say('📻 Jo: Ramp coming down. Hold on to something!', 3.5);
    }
    const p = { x: plane.x, z: plane.z, vx: plane.vx, vz: plane.vz };
    const makes = this.makes(p, air.y - this.floor());
    if (!this.going) {
      if (makes && air.ramp >= 1 && !this.told.green) {
        this.told.green = true;
        this.radio('Looks good! Green light!', 3);
      } else if (!makes && off > 900) this.told.green = false;
      return;
    }
    this.next -= dt;
    if (this.next > 0) return;
    if (!makes) {
      this.going = false;
      const n = this.aboard().length;
      this.radio(`Red light! ${['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight'][n]} still aboard. Come around.`, 5);
      return;
    }
    this.next = R.every;
    // Teo's last out, after everyone else.
    const m = this.aboard().at(-1)!;
    this.out(m, p, air.y - 3);
    if (!this.aboard().length) {
      this.going = false;
      this.since = 0;
      this.say('📻 Jo: All eight away! Good chutes!', 3);
    }
  }

  /** Your turn: out behind them, in free fall. */
  leap(host: ActivityHost) {
    this.phase = 'jump';
    const { clearing: c, name } = this.site;
    const Y = R.you;
    const at = { x: c.x - this.wind.x * Y.drift, z: c.z - this.wind.z * Y.drift };
    // A little to one side of it, coming in toward the clearing.
    const a = this.seed * 1.7;
    const from = { x: at.x + Math.cos(a) * 260, z: at.z + Math.sin(a) * 260 };
    const d = { x: -Math.cos(a), z: -Math.sin(a) };
    host.tanksDry = false;
    host.cut?.(`Right behind them · Over ${name}`);
    host.jumpOut?.({ ...from, y: this.floor() + Y.up }, { x: d.x * Y.speed, z: d.z * Y.speed });
  }

  private jump(host: ActivityHost) {
    if (host.falling) {
      this.landed = null;
      return;
    }
    if ((host.knockedOut ?? 0) > 0) return this.finish(false, "That's gonna leave a mark. Let's try that jump again.");
    this.landed = dist(host.active, this.site.clearing);
    this.phase = 'meet';
    if (this.landed > 400) this.radio(`You're a long way out, rookie! We're by the orange smoke.`, 5);
    else this.radio(this.landed <= R.near ? 'Nice one! Over here, by the smoke.' : "You're down! Over here, by the smoke.", 4);
  }

  private meet(dt: number, host: ActivityHost) {
    const teo = this.crew[0];
    if (this.told.hello > 0) {
      this.told.hello += dt;
      if (this.told.hello < 6) return;
      const stars = Math.max(1, 3 - (this.passes > 1 ? 1 : 0) - (this.landed! > R.near ? 1 : 0));
      const crew = this.passes > 1 ? `the crew in ${this.passes} passes` : 'all eight in one pass';
      this.ended = { won: true, stars, said: `Smokejumpers! ${stars} star${stars > 1 ? 's' : ''}: ${crew}, and you ${Math.round(this.landed!)} m from the middle.`, seconds: 6 };
      return;
    }
    if ((host.knockedOut ?? 0) > 0) return this.finish(false, "That's gonna leave a mark. Let's try that jump again.");
    if (host.helpless) return;
    if (dist(host.active, this.site.clearing) > 2500) return this.finish(false, 'Teo waited, and went on without you.');
    if (teo.state === 'down' && teo.speed === 0 && dist(host.active, teo) <= R.hello) {
      this.told.hello = dt;
      this.say(this.landed! <= R.near ? `Teo: So you're 122. I'm Teo. You fly like you mean it. Grab a tool.` : `Teo: So you're 122. I'm Teo. Next time, land where we land. Grab a tool.`, 6);
    }
  }

  private finish(won: boolean, text: string) {
    this.ended = { won, stars: 0, said: `📻 Teo: ${text}`, seconds: 5 };
  }

  /** Each down toward their spot in the clearing, then over to Teo. */
  private move(m: Jumper, dt: number) {
    if (m.state === 'aboard') return;
    const { clearing: c } = this.site;
    if (m.state === 'down') {
      const teo = this.crew[0];
      walkCrew(m, dt, R.jog, m === teo ? Math.atan2(-(c.x - m.x), -(c.z - m.z)) : Math.atan2(-(teo.x - m.x), -(teo.z - m.z)));
      m.y = this.ground.height(m.x, m.z);
      return;
    }
    m.t += dt;
    const ground = this.ground.height(m.x, m.z);
    if (m.state === 'falling') {
      m.vy = Math.max(-40, m.vy - 9.8 * dt);
      if (m.t >= R.chute) m.state = 'canopy';
    } else {
      m.vy += (-R.sink - m.vy) * Math.min(1, dt * 1.5);
      const left = Math.max(1, (m.y - this.ground.height(m.spot.x, m.spot.z)) / R.sink);
      // What it takes through the air to come down on the spot as they touch down.
      let ax = (m.spot.x - m.x) / left - this.wind.x,
        az = (m.spot.z - m.z) / left - this.wind.z;
      const need = Math.hypot(ax, az);
      if (need > R.glide) (ax *= R.glide / need), (az *= R.glide / need);
      const k = Math.min(1, dt * 1.2);
      m.vx += (ax + this.wind.x - m.vx) * k;
      m.vz += (az + this.wind.z - m.vz) * k;
      if (need > 0.5) {
        const want = Math.atan2(-ax, -az);
        m.yaw += Math.atan2(Math.sin(want - m.yaw), Math.cos(want - m.yaw)) * Math.min(1, dt);
      }
    }
    m.x += m.vx * dt;
    m.y += m.vy * dt;
    m.z += m.vz * dt;
    if (m.y > ground) return;
    m.y = ground;
    m.state = 'down';
  }

  /** Once they're all out, it starts over from your jump. */
  checkpoint(): Jumped | null {
    return this.phase === 'run' ? null : { passes: this.passes };
  }

  objective(): FireObjective {
    const { clearing: c } = this.site;
    if (this.phase === 'run') {
      const n = this.aboard().length;
      const at = jumpPoint(c, this.wind);
      const ring = (R.sure * (R.begin.over - 25)) / R.sink;
      const target = { x: at.x, z: at.z, label: 'Jump point', radius: ring };
      if (!n) return { text: 'Smokejumpers · All eight away', target: null };
      if (this.going) return { text: `Smokejumpers · ${8 - n} / 8 away · hold her straight`, target };
      return { text: 'Smokejumpers · Give the green light over the jump point', target };
    }
    if (this.phase === 'jump') return { text: 'Smokejumpers · Land by the orange smoke', target: { x: c.x, z: c.z, label: 'Clearing' } };
    const teo = this.crew[0];
    const { x, z } = teo.state === 'down' ? teo : c;
    return { text: 'Smokejumpers · Meet Teo', target: { x, z, label: 'Teo' } };
  }

  /** The clearing, from your jump on. */
  quiet() {
    return this.phase === 'run' ? null : { ...this.site.clearing, radius: R.quiet };
  }

  wildfires() {
    return [this.fire];
  }

  scene(): DropScene {
    const { clearing: c } = this.site;
    const cross = [1, -1].flatMap((s) => [-9, 9].map((d) => ({ x: c.x + (d * s) / Math.SQRT2, z: c.z + d / Math.SQRT2, dir: { x: s / Math.SQRT2, z: 1 / Math.SQRT2 } })));
    return {
      center: c,
      crew: this.crew.map((m) => (m.state === 'aboard' ? null : m)),
      clear: () => true,
      unmarked: true,
      wave: this.phase === 'meet',
      shelter: false,
      // The cross is for finding it from the air: among them on the ground it's only in the way.
      panels: this.phase === 'meet' ? [] : cross,
      smoke: [{ x: c.x - 22, z: c.z, kind: 'orange' }],
    };
  }

  stop(host: ActivityHost) {
    host.tanksDry = false;
    this.fire.extinguish();
  }
}
