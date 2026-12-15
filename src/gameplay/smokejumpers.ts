// Smokejumpers (specs/63-fire-season.md#smokejumpers): Teo's crew go out of Tanker 122 over a
// clearing, from a point upwind of it that their parachutes drift back from, and you go with them:
// you line her up, Vega takes her, and you walk out off the ramp behind them.
import type { MillValley, Point } from '../world/map';
import { Forest } from '../world/trees';
import type { ActivityHost } from './activities';
import { crewNames, hillName, hillsides, lineUp, onMap, walkCrew, type AirStart, type CrewMember, type Dropper, type DropScene } from './danger-close';
import { fireRunRules, type FireObjective, type FireRun, type FireRunEnd } from './fire-run';
import type { Fires } from './fires';
import { Wildfire, type WildGround } from './wildfire';
import { nearHome } from './wildfire-map';

export const jumpRules = {
  /** The clearing: how far across it's open, m; how many trees at most; how steep; and how far from homes, m. */
  clearing: { open: 35, trees: 4, steep: 0.25, homes: 150 },
  /** The fire, this far off, m. */
  fire: { near: 400, far: 900 },
  tower: 1500,
  /** In the air: this far short of the jump point, m; this high over the clearing, and over the ground on the way; at most so high; how fast, m/s; and turned this far off it, rad. */
  begin: { back: 3500, over: 457, clear: 160, most: 660, speed: 78, off: 0.61 },
  /** Lined up: this near the jump point, m, and no nearer; passing within `off` m of it; this high over the clearing; up to this fast, m/s; and this far over anything on the way. */
  line: { near: 900, far: 3200, off: 130, low: 335, high: 670, fast: 100, clear: 60 },
  /** Gone by: this near it without handing over, m, till you're this far off again. Vega nags this often when you're low, s. */
  by: { near: 600, far: 1500 },
  nag: 12,
  /** In the back: this far short of the jump point, m, with her at this much throttle; the ramp's lowered, then Teo has a word, this long in, s; and the green light's this far short, m, or at `latest` s. */
  back: { short: 1500, throttle: 0.55, ramp: 2.7, word: 8, green: 300, latest: 40 },
  /** Where the crew stands in the hold, two by two, m aft of the middle; where Jo is, and you; how fast they walk out, m/s; and how long after the last of them Jo tells you to go, and walks you out, s. */
  stand: { first: 5, row: 1.4, half: 0.5, side: 0.55, jo: { x: 1.2, z: 6.1 }, you: { x: 0, z: -1.8 }, pace: 2.2, turn: 0.8, late: 8 },
  /** Each falls free for `chute` s; then sinks, and glides as fast as `glide`, though they only count on `sure`, m/s. */
  chute: 2,
  sink: 4.5,
  glide: 10,
  sure: 4.5,
  /** The airplane's sent home this long after you've left her, s. */
  home: 25,
  /** Come down this near the middle to keep your star, m; and near enough to Teo to say hello. */
  near: 60,
  hello: 5,
  /** No monsters within this of the clearing, m. */
  quiet: 500,
  /** How fast the crew gathers round Teo once they're down, m/s. */
  jog: 2.6,
  /** Teo has this long to say hello, then to say they're off, s; they hike at this pace, m/s, to this near the fire, m, or this far. */
  hi: 5.5,
  bye: 5,
  hike: { pace: 1.5, near: 130, far: 400 },
};

const R = jumpRules;
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

export interface JumpSite {
  /** The middle of the clearing, and the fire on the next slope. */
  clearing: Point;
  fire: Point;
  name: string;
  /** In the air, off to one side of the line to the jump point in this wind. */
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
  /** Pointed off to whichever side is lower, if she'd clear it. */
  const aside = (s: AirStart) => {
    const top = (off: number) => {
      const a = s.yaw + off;
      return Math.max(...Array.from({ length: 16 }, (_, k) => ground.height(s.x - Math.sin(a) * k * 120, s.z - Math.cos(a) * k * 120)));
    };
    const off = top(R.begin.off) <= top(-R.begin.off) ? R.begin.off : -R.begin.off;
    return top(off) < s.y - R.begin.clear / 2 ? off : 0;
  };
  const start = (wind: Point) => {
    const at = jumpPoint(p, wind);
    // As high over the clearing, whatever the jump point's own ground does.
    const over = { ...R.begin, over: h + R.begin.over - ground.height(at.x, at.z), most: h + R.begin.most - ground.height(at.x, at.z) };
    for (let k = 0; k < 16; k++) {
      const a = (k * Math.PI) / 8;
      const dir = { x: Math.cos(a), z: Math.sin(a) };
      if (!onMap(world, { x: at.x + dir.x * 1500, z: at.z + dir.z * 1500 })) continue;
      const s = lineUp(world, ground, at, dir, over);
      if (s && s.y - h <= R.begin.over + 120) return { ...s, yaw: s.yaw + aside(s) };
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
  /** Where they are in the hold, in the airplane's own frame. */
  stand: Point;
  y: number;
  vx: number;
  vy: number;
  vz: number;
  /** How long since they left, s. */
  t: number;
  /** Where in the clearing they're making for. */
  spot: Point;
}

type Phase = 'run' | 'hold' | 'jump' | 'meet';

/** Where a run's got to, for starting again in the hold. */
export interface Jumped {
  passes: number;
}

/** How the airplane's placed to hand over, or what's wrong with it. */
type Line = 'low' | 'high' | 'fast' | 'near' | 'hill' | 'turn' | 'far' | 'good';

type Flier = Pick<ActivityHost, 'aircraft' | 'active'>;

export class Smokejumpers implements FireRun {
  readonly name = 'Smokejumpers';
  readonly burnsOn = true;
  readonly crew: Jumper[];
  readonly fire: Wildfire;
  ended: FireRunEnd | null = null;
  phase: Phase = 'run';
  /** How many times you've been by the jump point, the one you handed over on included. */
  passes = 1;
  /** Jo's given the green light. */
  green = false;
  private line: Line = 'far';
  private heading = 0;
  private time = 0;
  /** In the hold, then out of the airplane, then since the last of them left, s. */
  private since = 0;
  private gone = 0;
  private told = { by: false, low: 0, ramp: false, word: false, turn: false, late: false, home: false };
  private hello: number | null = null;
  private off = false;
  private landed: number | null = null;
  private wind: Point = { x: 0, z: 0 };

  constructor(
    readonly site: JumpSite,
    private readonly ground: WildGround,
    fires: Fires,
    seed: number,
    private readonly say: (text: string, seconds?: number) => void,
    jumped?: Jumped,
  ) {
    const { clearing: c } = site;
    const S = R.stand;
    this.crew = crewNames.map((name, i) => {
      const a = i * 2.4,
        r = i ? 7 + i * 1.5 : 12;
      const spot = { x: c.x + Math.cos(a) * r, z: c.z + Math.sin(a) * r };
      // Two by two, Teo at the front.
      const stand = { x: i % 2 ? S.side : -S.side, z: S.first - Math.floor(i / 2) * S.row - (i % 2) * S.half };
      return { name, x: spot.x, z: spot.z, y: 0, yaw: 0, speed: 0, goal: this.round(i), down: 0, painted: false, state: 'aboard', stand, vx: 0, vy: 0, vz: 0, t: 0, spot };
    });
    this.fire = new Wildfire(fires, ground, site.fire, seed, { start: 9, chance: 0, wake: Infinity, fuel: Infinity, size: 1.6 });
    if (jumped) this.passes = jumped.passes;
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

  /** The button's wanted the moment you're lined up, whatever's being said. */
  get urgent() {
    return this.phase === 'run' && this.line === 'good';
  }

  private floor() {
    const { clearing: c } = this.site;
    return this.ground.height(c.x, c.z);
  }

  /** The height to fly, as the altimeter reads it: "2,100". */
  private feet() {
    return (Math.round(((this.floor() + R.begin.over) * 3.28084) / 100) * 100).toLocaleString('en-US');
  }

  private aboard() {
    return this.crew.filter((m) => m.state === 'aboard');
  }

  private radio(text: string, seconds = 5, who = 'Teo') {
    this.say(`📻 ${who}: ${text}`, seconds);
  }

  /** Whether she's placed to hand over: the height first, then the way she's going. */
  private lineOf(host: Flier): Line {
    const air = host.aircraft;
    if (!air || !air.airborne) return 'far';
    const L = R.line;
    const up = air.y - this.floor();
    const p = host.active;
    const at = jumpPoint(this.site.clearing, this.wind, Math.max(L.low, Math.min(L.high, up)));
    const d = dist(p, at);
    this.heading = ((Math.atan2(at.x - p.x, -(at.z - p.z)) * 180) / Math.PI + 360) % 360;
    if (up < L.low) return 'low';
    if (up > L.high) return 'high';
    if (d < L.near) return 'near';
    const v = Math.hypot(air.vx, air.vz) || 1;
    const along = ((at.x - p.x) * air.vx + (at.z - p.z) * air.vz) / v,
      aside = Math.abs((at.x - p.x) * air.vz - (at.z - p.z) * air.vx) / v;
    if (along <= 0 || aside > L.off) return 'turn';
    if (d > L.far) return 'far';
    if (v > L.fast) return 'fast';
    for (let k = 0.1; k <= 1.2; k += 0.1) if (this.ground.height(p.x + (at.x - p.x) * k, p.z + (at.z - p.z) * k) > air.y - L.clear) return 'hill';
    return 'good';
  }

  /** Lined up, with the button to go to the back. */
  canGo(host: Flier) {
    return this.phase === 'run' && this.lineOf(host) === 'good';
  }

  word() {
    return 'Go to the back';
  }

  /** The button: Vega has the airplane. */
  go(host: ActivityHost) {
    return this.canGo(host) && this.toBack(host);
  }

  /** Into the hold, with her straight and level and short of the jump point, however she was flying. */
  toBack(host: ActivityHost) {
    const air = host.aircraft;
    if (!air) return false;
    const { begin: B, line: L, stand: S } = R;
    const floor = this.floor();
    const y = floor + Math.max(L.low + 60, Math.min(L.high, air.y - floor));
    const at = jumpPoint(this.site.clearing, host.wind ?? this.wind, y - floor);
    const p = host.active;
    const d = dist(p, at) || 1;
    const dir = { x: (at.x - p.x) / d, z: (at.z - p.z) / d };
    const short = Math.min(d, R.back.short);
    const from = { x: at.x - dir.x * short, y, z: at.z - dir.z * short, yaw: Math.atan2(-dir.x, -dir.z), speed: B.speed };
    if (!host.toHold?.(from, S.you, R.back.throttle)) return false;
    host.tanksDry = false;
    this.phase = 'hold';
    this.since = 0;
    host.cut?.('In the back · Tanker 122');
    this.radio("I've got the airplane. You're going with them, 122!", 4, 'Vega');
    return true;
  }

  step(dt: number, _plane: Dropper | null, wind: Point, host: ActivityHost) {
    if (this.ended) return;
    this.time += dt;
    this.wind = wind;
    this.fire.step(dt, wind);
    for (const m of this.crew) this.move(m, dt, host);
    if (this.phase === 'run') this.runIn(dt, host);
    else if (this.phase === 'hold') this.inBack(dt, host);
    else if (this.phase === 'jump') this.jump(dt, host);
    else this.meet(dt, host);
  }

  private runIn(dt: number, host: ActivityHost) {
    host.tanksDry = true;
    if (this.time <= dt) this.radio(`Teo's crew's in the back. Take her to ${this.feet()} feet, that's 1,500 over the clearing, and line up on the jump point. Then I'll fly, and you can go with them.`, 9, 'Vega');
    const was = this.line;
    this.line = this.lineOf(host);
    const air = host.aircraft;
    if (!air) return;
    this.told.low = Math.max(0, this.told.low - dt);
    if (this.line === 'low' && this.told.low <= 0 && this.time > 10) {
      this.told.low = R.nag;
      this.radio(`You're too low to jump from. Take her up to ${this.feet()} feet.`, 4, 'Vega');
    } else if (this.line === 'good' && was !== 'good') this.radio("That's it, hold her there. Give her to me, and get in the back!", 4, 'Vega');
    const at = jumpPoint(this.site.clearing, this.wind);
    const d = dist(host.active, at);
    if (d > R.by.far) this.told.by = false;
    else if (d < R.by.near && !this.told.by) {
      this.told.by = true;
      this.passes++;
      this.radio("That's the jump point gone by. Come around, and line up from farther out.", 5, 'Vega');
    }
  }

  /** On your feet in the hold, till you're off the end of the ramp. */
  private inBack(dt: number, host: ActivityHost) {
    this.since += dt;
    const { back: B, stand: S } = R;
    const h = host.hold;
    if (!h) {
      if (!host.falling) return this.finish(false, 'We went without you. Next time, stay in the airplane.');
      this.phase = 'jump';
      this.since = 0;
      return;
    }
    h.others = [...this.aboard().map((m) => m.stand), S.jo];
    if (!this.told.ramp && this.since >= B.ramp) {
      this.told.ramp = true;
      host.openRamp?.();
      this.say("Jo: Ramp's coming down! Stay behind the red light!", 4);
    }
    if (!this.told.word && this.since >= B.word && !this.green) {
      this.told.word = true;
      this.say("Teo: Stay tight on us, rookie. Straight out the back. Count to three, then open up.", 4.5);
    }
    const p = host.holdPoint?.(0, 0);
    if (!this.green && p && p.ramp >= 1) {
      const at = jumpPoint(this.site.clearing, this.wind, p.y - this.floor());
      const left = (at.x - p.x) * -Math.sin(p.yaw) + (at.z - p.z) * -Math.cos(p.yaw);
      if (left <= B.green || this.since >= B.latest) {
        this.green = true;
        this.say('Jo: Green light! Go, go, go!', 3);
      }
    }
    h.open = this.green;
    if (this.aboard().length) return;
    this.gone += dt;
    if (!this.told.turn && this.gone >= S.turn) {
      this.told.turn = true;
      this.say("Jo: That's all eight! Your turn, 122! Go!", 4);
    }
    if (!h.shoved && this.gone >= S.late) {
      h.shoved = true;
      this.say('Jo: Sorry, rookie. Out you go!', 3);
    }
  }

  private jump(dt: number, host: ActivityHost) {
    this.since += dt;
    if (!this.told.home && this.since >= R.home) {
      this.told.home = true;
      host.bringHome?.('cargo');
    }
    if (host.falling) return;
    if ((host.knockedOut ?? 0) > 0) return this.finish(false, "That's gonna leave a mark. Let's try that jump again.");
    this.landed = dist(host.active, this.site.clearing);
    this.phase = 'meet';
    if (this.landed > 400) this.radio(`You're a long way out, rookie! We're by the orange smoke.`, 5);
    else this.radio(this.landed <= R.near ? 'Nice one! Over here, by the smoke.' : "You're down! Over here, by the smoke.", 4);
  }

  private meet(dt: number, host: ActivityHost) {
    const teo = this.crew[0];
    if (this.hello !== null) {
      this.hello += dt;
      if (!this.off && this.hello >= R.hi) {
        this.say("Teo: We'll cut the line. You're worth more to us overhead, in 122. Go on, your ride's coming.", R.bye);
        this.hikeOff();
      }
      if (this.hello < R.hi + R.bye) return;
      const stars = Math.max(1, 3 - (this.passes > 1 ? 1 : 0) - (this.landed! > R.near ? 1 : 0));
      const crew = this.passes > 1 ? `the crew out on pass ${this.passes}` : 'everyone out in one pass';
      this.ended = { won: true, stars, said: `Smokejumpers! ${stars} star${stars > 1 ? 's' : ''}: ${crew}, and you ${Math.round(this.landed!)} m from the middle.`, seconds: 5 };
      return;
    }
    if ((host.knockedOut ?? 0) > 0) return this.finish(false, "That's gonna leave a mark. Let's try that jump again.");
    if (host.helpless) return;
    if (dist(host.active, this.site.clearing) > 2500) return this.finish(false, 'Teo waited, and went on without you.');
    if (teo.state === 'down' && teo.speed === 0 && dist(host.active, teo) <= R.hello) {
      this.hello = 0;
      this.say(this.landed! <= R.near ? `Teo: So you're 122. I'm Teo. You fly like you mean it.` : `Teo: So you're 122. I'm Teo. Next time, land where we land.`, R.hi);
    }
  }

  /** Off to work: up toward the fire in single file, whoever's nearest it first. */
  private hikeOff() {
    this.off = true;
    const { fire } = this.site;
    const teo = this.crew[0];
    const d = dist(teo, fire) || 1;
    const u = { x: (fire.x - teo.x) / d, z: (fire.z - teo.z) / d };
    const far = Math.max(0, Math.min(R.hike.far, d - R.hike.near));
    [...this.crew].sort((a, b) => dist(a, fire) - dist(b, fire)).forEach((m, i) => (m.goal = { x: teo.x + u.x * (far - i * 2.5), z: teo.z + u.z * (far - i * 2.5) }));
  }

  private finish(won: boolean, text: string) {
    this.ended = { won, stars: 0, said: `📻 Teo: ${text}`, seconds: 5 };
  }

  /** The crew at work after it's won, till you've left them. */
  linger(dt: number, host: ActivityHost) {
    this.fire.step(dt, host.wind ?? { x: 0, z: 0 });
    for (const m of this.crew) this.move(m, dt, host);
    const near = fireRunRules.linger;
    return dist(host.active, this.site.clearing) < near || dist(host.active, this.crew[0]) < near;
  }

  /** Each out off the ramp once it's green, down toward their spot in the clearing, then over to Teo. */
  private move(m: Jumper, dt: number, host: ActivityHost) {
    if (m.state === 'aboard') {
      m.speed = 0;
      if (this.green) this.walkOut(m, dt, host);
      return;
    }
    const { clearing: c } = this.site;
    if (m.state === 'down') {
      const teo = this.crew[0];
      const to = this.off ? this.site.fire : m === teo ? c : teo;
      walkCrew(m, dt, this.off ? R.hike.pace : R.jog, Math.atan2(-(to.x - m.x), -(to.z - m.z)));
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

  private walkOut(m: Jumper, dt: number, host: ActivityHost) {
    const end = host.holdPoint?.(m.stand.x, m.stand.z);
    m.speed = R.stand.pace;
    m.stand.z += m.speed * dt;
    if (end && m.stand.z < end.end) return;
    m.speed = 0;
    // With no airplane to leave, over the jump point all the same.
    const p = end ?? { ...jumpPoint(this.site.clearing, this.wind), y: this.floor() + R.begin.over, vx: 0, vz: 0 };
    Object.assign(m, { x: p.x, z: p.z, y: p.y - 0.5, vx: p.vx, vy: 0, vz: p.vz, t: 0, state: 'falling', yaw: Math.atan2(-p.vx, -p.vz) });
  }

  /** From when you've handed her over, it starts again in the hold. */
  checkpoint(): Jumped | null {
    return this.phase === 'run' ? null : { passes: this.passes };
  }

  objective(): FireObjective {
    const { clearing: c } = this.site;
    if (this.phase === 'run') {
      const at = jumpPoint(c, this.wind);
      const target = { x: at.x, z: at.z, label: 'Jump point', radius: (R.sure * (R.begin.over - 25)) / R.sink };
      const to = String(Math.round(this.heading / 5) * 5 % 360 || 360).padStart(3, '0');
      const say: Record<Line, string> = {
        low: `Climb to ${this.feet()} ft`,
        high: `Come down to ${this.feet()} ft`,
        turn: `Turn to ${to}° · hold ${this.feet()} ft`,
        far: `Fly to the jump point · hold ${this.feet()} ft`,
        near: 'Come around · line up from farther out',
        hill: 'Hill in the way · come in from another side',
        fast: 'Too fast · slow her down',
        good: 'Lined up! Give her to Vega',
      };
      return { text: `Smokejumpers · ${say[this.line]}`, target, headings: [this.heading] };
    }
    if (this.phase === 'hold') {
      const text = !this.green ? 'Wait for the green light' : this.aboard().length ? 'Follow them out the back!' : 'Out the back!';
      return { text: `Smokejumpers · ${text}`, target: null, here: true };
    }
    if (this.phase === 'jump') return { text: 'Smokejumpers · Land by the orange smoke', target: { x: c.x, z: c.z, label: 'Clearing' } };
    if (this.hello !== null) return { text: 'Smokejumpers · Teo and the crew', target: null, here: true };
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
      crew: this.crew.map((m) => (m.state !== 'aboard' ? m : this.phase === 'run' ? null : { ...m, aboard: { ...m.stand, yaw: Math.PI } })),
      clear: () => true,
      unmarked: true,
      wave: this.phase === 'meet' && this.hello === null,
      hold: this.phase === 'hold' || (this.phase === 'jump' && this.since < R.home) ? { mate: { ...R.stand.jo, yaw: 0.9, wave: this.green }, lamp: this.green ? 'green' : 'red' } : undefined,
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
