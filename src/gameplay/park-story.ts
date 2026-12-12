// Blackout on the real island (specs/45-mesozoic-mountain.md#the-story-blackout): the story's
// places, what it does to the dinosaurs as it goes (the strays that break out, the flares that
// lure them home), and what you can do where. Alone it runs on this device; on the home
// network the server runs it and each device shows it.
import type { SharedState } from '../net/shared-state';
import { closestOnSegment, type Point } from '../world/map';
import { storySpots, type MesozoicPark } from '../world/mesozoic';
import { actions, Blackout, blackoutRules, chasing, type Action, type BlackoutSave, type BlackoutSpots, type StoryPlayer } from './blackout';
import { killRules, type Dino, type Dinosaurs } from './dinosaurs';
import { predatorRules } from './predators';

export const parkStoryRules = {
  /** The use number that ends the story (actions count from 0). */
  quit: 99,
  /**
   * A flare goes over the fence from within this of it (from a car pulled up on the road too), and
   * lures strays within this of you, m; within `told` of the red lamp, the objective says to press E.
   */
  flare: { fence: 12, near: 150, into: 12, told: 40 },
  /** A tour stop's herd comes over to be seen as you come within this of it, m. */
  gather: 400,
  /**
   * The raptors at the generator (specs/45-mesozoic-mountain.md#at-the-generator): `scouts` come
   * out about 80 m off (x, z from it) once it's filled, the rest from `pack` once it's primed; every
   * `every` s, any of them not hunting sets off toward the nearest player within `near` m of it.
   */
  raptors: {
    scouts: 2,
    x: -70,
    z: 40,
    pack: { x: 40, z: -69 },
    every: 6,
    near: 150,
    /**
     * Cut off with the fuel can: `at` s after it's taken, the scouts spring out `ahead` m in front
     * of whoever has it on the way to the generator, `side` m either side of the line, if they're
     * still more than `from` m from it.
     */
    ambush: { at: 4.5, ahead: 22, side: 5, from: 30 },
  },
  /** The marker for the round-up stands this far outside the fence. */
  outside: 3,
  /**
   * The story's sightings (specs/45-mesozoic-mountain.md#sightings): seconds into the crossing
   * for the T. rex's first, none once someone is within `fort` m of the generator (its second is
   * at the fork); and seconds after the fuel can is taken for the raptors'.
   */
  sightings: { at: [12], fort: 200, raptors: 2.5 },
  /**
   * The fork (#the-fork): someone within `reach` m of the junction sees the T. rex standing in the
   * road down the way the directions point, and they turn to the other.
   */
  fork: { reach: 30 },
  /**
   * The kill (#the-chase): on a burst, a car within `reach` m of the road beside Parasaur Hollow
   * (storySpots.kill) has a parasaurolophus bolt out `behind` m back on its line, from `out` m to
   * the hollow's side across to `across` m the other; the T. rex goes for it. At the landing,
   * `talk` s later, it comes to the gate.
   */
  kill: { reach: 30, behind: 10, out: 7, across: 9, talk: 14, ...killRules },
  /** The gate (#the-chase): a car within `reach` m of it has got away. */
  gate: { reach: 12 },
  /** The escape is over once no T. rex is within this of anyone, m. */
  calm: 100,
};


/** Where the T. rex stops short of the gate: `predatorRules.stand.back` m out along the road, on the far side from the landing. */
export function gateOutside(gate: { x: number; z: number; yaw: number }, ranger: Point): Point {
  const back = predatorRules.stand.back;
  const ux = -Math.sin(gate.yaw),
    uz = -Math.cos(gate.yaw);
  const [a, b] = [1, -1].map((k) => ({ x: gate.x + ux * back * k, z: gate.z + uz * back * k }));
  return Math.hypot(a.x - ranger.x, a.z - ranger.z) > Math.hypot(b.x - ranger.x, b.z - ranger.z) ? a : b;
}

/** The story's places on the park's own spots. */
export function parkStorySpots(park: MesozoicPark): BlackoutSpots {
  const hut = park.huts[1];
  const { ranger, generator, radio, apache } = storySpots;
  return {
    ranger,
    // Triceratops Flats, Brachiosaur Valley, then Stegosaur Ridge.
    tour: tourStops.map(({ hut }) => ({ x: park.huts[hut].x, z: park.huts[hut].z })),
    tourNames: tourStops.map(({ paddock }) => park.paddocks[paddock].name),
    // Beside Fort McDowell's hut door.
    fuel: { x: hut.x - Math.sin(hut.yaw) * 2.6 + Math.cos(hut.yaw) * 1.4, z: hut.z - Math.cos(hut.yaw) * 2.6 - Math.sin(hut.yaw) * 1.4 },
    generator,
    radio,
    camp: { x: park.huts[7].x, z: park.huts[7].z },
    apache,
  };
}

/** The tour's stops, in order: each one's hut and paddock. */
export const tourStops = [
  { hut: 3, paddock: 1 },
  { hut: 2, paddock: 0 },
  { hut: 4, paddock: 2 },
];

export const actionLabels: Record<Action, string> = {
  start: 'Start the island story',
  fuel: 'Take the fuel can',
  fill: 'Fill the generator',
  prime: 'Prime the generator',
  breaker: 'Throw a breaker',
  radio: 'Restore the radio',
  flare: 'Throw a flare into the paddock',
};

export class ParkStory {
  readonly story: Blackout;
  private stage = 'off';
  /** The raptors that have come out at the generator, and how many rounds of them (0–2). */
  private readonly sent = new Set<Dino>();
  private wave = 0;
  private prowling = 0;
  /** Each player's line on the escape, driving or not, and how far they've gone, for the chase. */
  private readonly drives = new Map<string, { trail: Point[]; driven: number }>();
  /** How far each had driven when the lull began. */
  private readonly lulled = new Map<string, number>();
  /** Seconds into the crossing, and since the fuel can was taken. */
  private crossed = 0;
  private fueled = 0;
  /** The scouts have sprung out on whoever has the fuel can. */
  private ambushed = false;
  /** The kill (#the-chase): whose car the T. rex left for it, the road that car drove on from it to the gate, and seconds talked at the landing. */
  private killed: { prey: string; road: Point[]; talked: number } | null = null;
  /** Where everyone was at the last step. */
  private players: StoryPlayer[] = [];
  /** Which tour stops' herds have come over. */
  private readonly gathered = new Set<number>();

  constructor(
    private readonly park: MesozoicPark,
    private readonly dinos: Dinosaurs,
    readonly state: SharedState,
  ) {
    this.story = new Blackout(parkStorySpots(park), state);
  }

  /** The paddock a flare from `at` would go into, with a stray of it near, or null. */
  private flareTarget(at: Point): { paddock: number; at: Point } | null {
    const r = parkStoryRules.flare;
    const strays = this.dinos.strays().filter((d) => Math.hypot(d.x - at.x, d.z - at.z) < r.near);
    for (const d of strays) {
      const best = this.fenceNear(d.paddock, at);
      if (!best || best.distance > r.fence) continue;
      // Into the paddock, well clear of the fence.
      const p = this.park.paddocks[d.paddock];
      const l = Math.hypot(p.x - best.x, p.z - best.z) || 1;
      return { paddock: d.paddock, at: { x: best.x + ((p.x - best.x) / l) * r.into, z: best.z + ((p.z - best.z) / l) * r.into } };
    }
    return null;
  }

  private readonly view = {
    strays: () => this.dinos.strays().length,
    flare: (at: Point) => this.flareTarget(at) !== null,
    lure: (at: Point) => {
      const target = this.flareTarget(at);
      if (target) this.dinos.lure(target.paddock, target.at);
    },
    calm: () => !this.staged() && !this.dinos.dinos.some((d) => d.species === 'rex' && this.players.some((p) => Math.hypot(p.x - d.x, p.z - d.z) < parkStoryRules.calm)),
    staged: () => this.staged(),
  };

  /** Whether the T. rex is at its kill, or stopping short at the gate: the escape isn't over. */
  private staged() {
    const chase = this.state.get('bo:chase');
    return chase === 5 || chase === 6;
  }

  offer(at: Point) {
    return this.story.offer(at, this.view);
  }

  act(action: Action, at: Point) {
    return this.story.act(action, at, this.view);
  }

  /** A device's use: an action's number, or the one that ends it. Returns a note for the chat. */
  use(id: number, at: Point, host: boolean): string | null {
    if (id === parkStoryRules.quit) {
      if (!host || this.story.stage === 'off') return null;
      this.story.quit();
      return 'ended the island story.';
    }
    const action = actions[id];
    if (!action || !this.act(action, at)) return null;
    return action === 'start' ? 'started the island story.' : null;
  }

  quit() {
    this.story.quit();
  }

  /**
   * Picks the story up from a save (specs/45-mesozoic-mountain.md#saving-your-place). Past the
   * crossing the dinosaurs are let out again here; the step's own start (the T. rex at the fork,
   * the strays by their pens) follows on the next step.
   */
  resume(save: BlackoutSave) {
    this.story.resume(save);
    this.dinos.reset();
    this.stage = 'off';
    this.sent.clear();
    this.wave = 0;
    this.prowling = 0;
    this.ambushed = false;
    this.killed = null;
    this.drives.clear();
    this.lulled.clear();
    this.gathered.clear();
    if (save.stage === 'generator' || save.stage === 'escape' || save.stage === 'roundup') this.dinos.escape([], this.story.spots.generator);
  }

  /**
   * Raptors at the generator, in rounds: scouts once it's filled, the rest of them once it's
   * primed (waking any scout put to sleep), all of them coming back for you while you work.
   */
  private raptors(dt: number, players: StoryPlayer[]) {
    const r = parkStoryRules.raptors;
    if (this.story.stage !== 'generator') {
      this.sent.clear();
      this.wave = 0;
      this.ambushed = false;
      return;
    }
    const { x, z } = this.story.spots.generator;
    // (Not while someone stands where they'd come out: next time.)
    const send = (dinos: Dino[], off: Point) => {
      if (!this.dinos.breakOut(dinos, { x: x + off.x, z: z + off.z }, players, { x, z })) return false;
      for (const d of dinos) this.sent.add(d);
      return true;
    };
    const awake = () => this.dinos.dinos.filter((d) => d.species === 'raptor' && d.state !== 'asleep' && !this.sent.has(d));
    // Cut off on the way back with the fuel can: the scouts spring out ahead, one either side. Then
    // filling the generator brings two more, and priming it the rest.
    const a = r.ambush;
    if (this.wave === 0 && !this.ambushed && this.state.get('bo:fuel') && !this.state.get('bo:fill') && this.fueled >= a.at) {
      this.ambushed = true;
      const fuel = this.story.spots.fuel;
      const carrier = players
        .filter((p) => Math.hypot(p.x - x, p.z - z) > a.from)
        .sort((p, q) => Math.hypot(p.x - fuel.x, p.z - fuel.z) - Math.hypot(q.x - fuel.x, q.z - fuel.z))[0];
      if (carrier) {
        const l = Math.hypot(x - carrier.x, z - carrier.z);
        const u = { x: (x - carrier.x) / l, z: (z - carrier.z) / l };
        const scouts = awake()
          .sort((p, q) => p.pack - q.pack)
          .slice(0, r.scouts);
        scouts.forEach((d, i) => {
          const side = i % 2 ? 1 : -1;
          const spot = { x: carrier.x + u.x * a.ahead - u.z * a.side * side, z: carrier.z + u.z * a.ahead + u.x * a.side * side };
          if (!this.dinos.breakOut([d], spot, players, { x, z }, a.ahead - a.side * 2)) return;
          this.sent.add(d);
          d.target = { x: carrier.x, z: carrier.z };
          this.dinos.enter(d, 'walk', 30);
          this.dinos.call(d, 'snarl');
        });
      }
    }
    if (this.wave === 0 && this.state.get('bo:fill') && send(awake().sort((a, b) => a.pack - b.pack).slice(0, r.scouts), r)) this.wave = 1;
    if (this.wave === 1 && (this.state.get('bo:prime') as number) >= blackoutRules.primes && send(awake(), r.pack)) {
      this.wave = 2;
      for (const d of this.sent) if (d.state === 'asleep') d.timer = Math.min(d.timer, 0.1);
    }
    // Lost track of you or scattered, they come back, slowly.
    this.prowling += dt;
    if (this.prowling < r.every) return;
    this.prowling = 0;
    for (const d of this.sent) {
      if (d.state !== 'graze' && d.state !== 'walk') continue;
      let best: Point | null = null;
      for (const p of players) {
        if (Math.hypot(p.x - x, p.z - z) > r.near) continue;
        if (!best || Math.hypot(p.x - d.x, p.z - d.z) < Math.hypot(best.x - d.x, best.z - d.z)) best = p;
      }
      if (!best) continue;
      d.target = { x: best.x, z: best.z };
      this.dinos.enter(d, 'walk', 30);
    }
  }

  /** The paddock's fence point nearest `at`, and how far. */
  private fenceNear(paddock: number, at: Point) {
    let best: { distance: number; x: number; z: number } | null = null;
    for (const run of this.park.fences[paddock]) {
      const c = closestOnSegment(at.x, at.z, run.a, run.b);
      if (!best || c.distance < best.distance) best = c;
    }
    return best;
  }

  /**
   * The round-up's objective for someone at `at`: the nearest stray, and the spot just outside its
   * own pen's fence nearest it, or null with none out (specs/45-mesozoic-mountain.md#the-round-up).
   */
  goal(at: Point): { text: string; target: Point & { label: string } } | null {
    const d = this.dinos.strays().sort((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z))[0];
    if (!d) return null;
    const p = this.park.paddocks[d.paddock];
    const c = this.fenceNear(d.paddock, d);
    if (!c) return null;
    const l = Math.hypot(c.x - p.x, c.z - p.z) || 1;
    const out = parkStoryRules.outside;
    const target = { x: c.x + ((c.x - p.x) / l) * out, z: c.z + ((c.z - p.z) / l) * out, label: p.name };
    // Far off, where to go; at the lamp, what to do there (specs/45-mesozoic-mountain.md#the-round-up).
    const there = Math.hypot(target.x - at.x, target.z - at.z) <= parkStoryRules.flare.told;
    const text = there ? 'At the red lamp, press E: throw a flare' : d.species === 'rex' ? 'Lure the T. rex home · go to the red lamp' : 'Lure the raptors home · go to the red lamp';
    return { text, target };
  }

  /** At the fence of a pen none of whose strays is near: its name; otherwise null. */
  wrongPen(at: Point): string | null {
    if (this.story.stage !== 'roundup' || this.flareTarget(at)) return null;
    const i = this.park.paddocks.findIndex((_, i) => (this.fenceNear(i, at)?.distance ?? Infinity) <= parkStoryRules.flare.fence);
    return i < 0 ? null : this.park.paddocks[i].name;
  }

  /** Where a flare thrown from `at` would land, or null if it wouldn't lure anything. */
  flareAt(at: Point): Point | null {
    return this.flareTarget(at)?.at ?? null;
  }

  /** On the tour, each stop's herd comes over as someone nears it. */
  private herdOver(players: StoryPlayer[]) {
    if (this.story.stage !== 'tour') return this.gathered.clear();
    const mask = this.state.get('bo:tour') as number;
    this.story.spots.tour.forEach((stop, i) => {
      if (this.gathered.has(i) || mask & (1 << i) || !players.some((p) => Math.hypot(p.x - stop.x, p.z - stop.z) < parkStoryRules.gather)) return;
      this.gathered.add(i);
      this.dinos.gather(tourStops[i].paddock, stop);
    });
  }

  /**
   * The story's sightings: the T. rex twice on the crossing, the raptors once the fuel can's
   * taken. The story only counts them; each device shows them (specs/45-mesozoic-mountain.md#sightings).
   */
  private sightings(dt: number, players: StoryPlayer[]) {
    const r = parkStoryRules.sightings;
    const stage = this.story.stage;
    const shown = this.state.get('bo:sight') as number;
    this.crossed = stage === 'crossing' ? this.crossed + dt : 0;
    this.fueled = stage === 'generator' && this.state.get('bo:fuel') ? this.fueled + dt : 0;
    if (stage === 'crossing') {
      const fort = this.story.spots.generator;
      const near = players.some((p) => Math.hypot(p.x - fort.x, p.z - fort.z) < r.fort);
      const due = r.at.filter((t) => this.crossed >= t).length;
      if (!near && due > shown) this.state.set('bo:sight', due);
      // The second: the T. rex in the road at the fork, as someone comes up to the junction.
      const { fork } = storySpots;
      if (shown < 2 && players.some((p) => Math.hypot(p.x - fork.x, p.z - fork.z) < parkStoryRules.fork.reach)) this.state.set('bo:sight', 2);
    } else if (this.fueled >= r.raptors && shown < 3) this.state.set('bo:sight', 3);
  }

  /**
   * The escape (specs/45-mesozoic-mountain.md#the-chase): the T. rex comes after someone on the
   * move away from the fort, whatever they're in or on, stops at the fallen tree and hangs back, bursts out again further on,
   * and turns back at the landing.
   */
  private escape(dt: number, players: StoryPlayer[]) {
    const r = predatorRules.chase;
    const state = this.state.get('bo:chase') as number;
    if (this.story.stage !== 'escape') {
      this.drives.clear();
      this.lulled.clear();
      this.killed = null;
      if (this.dinos.chasing()) this.dinos.turnBack();
      if (state !== 0 && state !== 4) this.state.set('bo:chase', 4);
      return;
    }
    const fort = this.story.spots.generator;
    const { ranger } = this.story.spots;
    const gate = this.park.gate;
    const home = (p: Point) => Math.hypot(p.x - ranger.x, p.z - ranger.z) < blackoutRules.home || Math.hypot(p.x - gate.x, p.z - gate.z) < parkStoryRules.gate.reach;
    // Each player's line, kept long enough to start a burst from, and how far they've gone.
    for (const p of players) {
      const id = p.id ?? 'me';
      if (p.driving === undefined && p.going === undefined) continue;
      let drive = this.drives.get(id);
      if (!drive) this.drives.set(id, (drive = { trail: [], driven: 0 }));
      const last = drive.trail[drive.trail.length - 1];
      const step = last ? Math.hypot(last.x - p.x, last.z - p.z) : Infinity;
      if (step < r.crumb) continue;
      // (A jump, not driving: the line starts afresh.)
      if (step > r.crumb * 20) drive.trail.length = 0;
      else drive.driven += step;
      drive.trail.push({ x: p.x, z: p.z });
      if (drive.trail.length > (r.behind * 2) / r.crumb) drive.trail.shift();
      // From the kill on, the road it drove to the gate, for the T. rex to come up later.
      if (state === 6 && this.killed?.prey === id && !players.some(home)) this.killed.road.push({ x: p.x, z: p.z });
    }
    // Stopping short at the gate, then off.
    if (state === 5) {
      if (!this.dinos.chasing()) this.state.set('bo:chase', 4);
      return;
    }
    // At its kill: once someone's at the landing and they've talked it over, it comes to the gate.
    if (state === 6) {
      const k = this.killed;
      if (!k || !players.some(home)) return;
      k.talked += dt;
      if (k.talked < parkStoryRules.kill.talk) return;
      const outside = gateOutside(gate, ranger);
      const face = players.find((q) => (q.id ?? 'me') === k.prey) ?? players.find(home) ?? ranger;
      // Up the road the car drove from the kill, on to just outside the gate, a point every couple of meters.
      const way = [...(k.road.length ? k.road : [storySpots.kill]), outside];
      const road: Point[] = [way[0]];
      for (let i = 1; i < way.length; i++) {
        const a = way[i - 1],
          b = way[i];
        const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / r.crumb));
        for (let j = 1; j <= n; j++) road.push({ x: a.x + ((b.x - a.x) * j) / n, z: a.z + ((b.z - a.z) * j) / n });
      }
      this.state.set('bo:chase', this.dinos.comeToGate(k.prey, road, outside, face) ? 5 : 4);
      return;
    }
    // Through the gate to the lit landing: it stops short at the gate, or (too far off) turns back.
    if (players.some(home)) {
      if (state !== 4) {
        const prey = this.dinos.chasing();
        const face = players.find((q) => (q.id ?? 'me') === prey) ?? ranger;
        if (prey && this.dinos.standOff(gateOutside(gate, ranger), face)) this.state.set('bo:chase', 5);
        else {
          this.dinos.turnBack();
          this.state.set('bo:chase', 4);
        }
      }
      return;
    }
    const burst = (side: number) => {
      for (const p of players) {
        const id = p.id ?? 'me';
        const drive = this.drives.get(id);
        const moving = (p.driving ?? -1) >= r.speed || (p.going ?? -1) >= r.foot;
        if (!moving || p.sheltered || !drive || drive.trail.length * r.crumb < r.behind) continue;
        if (Math.hypot(p.x - fort.x, p.z - fort.z) < r.from) continue;
        if (state === 2 && drive.driven - (this.lulled.get(id) ?? 0) < r.again) continue;
        return this.dinos.chase(id, drive.trail, side);
      }
      return false;
    };
    const lull = () => {
      this.lulled.clear();
      for (const [id, drive] of this.drives) this.lulled.set(id, drive.driven);
      this.state.set('bo:chase', 2);
    };
    if (state === 0 && burst(0)) this.state.set('bo:chase', 1);
    else if (state === 2 && burst(r.side)) this.state.set('bo:chase', 3);
    else if (chasing(state)) {
      const prey = this.dinos.chasing();
      // Out of the car, or put to sleep: the next burst waits for more driving.
      if (!prey) return lull();
      const p = players.find((q) => (q.id ?? 'me') === prey);
      if (p && this.killAt(p, prey)) return;
      if (state !== 1) return;
      const tree = storySpots.tree;
      if (p && Math.hypot(p.x - tree.x, p.z - tree.z) < r.tree && this.dinos.hangBack()) lull();
    }
  }

  /**
   * The kill (#the-chase): if `p`, the car the T. rex is after, is passing Parasaur Hollow, a
   * parasaurolophus bolts across its line behind it, between it and the T. rex, which goes for it.
   */
  private killAt(p: StoryPlayer, prey: string) {
    const k = parkStoryRules.kill;
    const spot = storySpots.kill;
    if (Math.hypot(p.x - spot.x, p.z - spot.z) > k.reach) return false;
    const victim = this.dinos.dinos
      .filter((d) => d.species === 'parasaur' && d.state !== 'asleep')
      .sort((a, b) => Math.hypot(a.x - spot.x, a.z - spot.z) - Math.hypot(b.x - spot.x, b.z - spot.z))[0];
    const trail = this.drives.get(prey)?.trail ?? [];
    if (!victim || trail.length < 2) return false;
    // `behind` m back along the line it drove, and which way is across it.
    let i = trail.length - 1,
      back = 0;
    for (; i > 0 && back < k.behind; i--) back += Math.hypot(trail[i].x - trail[i - 1].x, trail[i].z - trail[i - 1].z);
    const at = trail[i],
      next = trail[Math.min(trail.length - 1, i + 1)];
    const l = Math.hypot(next.x - at.x, next.z - at.z) || 1;
    const n = { x: -(next.z - at.z) / l, z: (next.x - at.x) / l };
    const hollow = this.park.paddocks.find((q) => q.name === 'Parasaur Hollow') ?? victim;
    const toward = Math.sign((hollow.x - at.x) * n.x + (hollow.z - at.z) * n.z) || 1;
    const from = { x: at.x + n.x * k.out * toward, z: at.z + n.z * k.out * toward };
    const to = { x: at.x - n.x * k.across * toward, z: at.z - n.z * k.across * toward };
    if (!this.dinos.kill(victim, from, to)) return false;
    this.killed = { prey, road: [], talked: 0 };
    this.state.set('bo:chase', 6);
    return true;
  }

  /** Moves the story on, and does to the park what its stage calls for. */
  step(dt: number, players: StoryPlayer[]) {
    this.players = players;
    this.story.step(dt, players, this.view);
    this.dinos.fenced = this.state.get('park:power') as boolean;
    const stage = this.story.stage;
    this.sightings(dt, players);
    this.escape(dt, players);
    this.herdOver(players);
    this.raptors(dt, players);
    if (stage === this.stage) return;
    const was = this.stage;
    this.stage = stage;
    if (stage === 'crossing') {
      // The fences drop and everything gets out; the T. rex stands in the road at the fork, down
      // the branch the directions first take to the fort (#the-fork).
      this.dinos.escape(players, storySpots.generator);
      const { fork } = storySpots;
      this.dinos.guard(fork.rex, fork);
    } else if (stage === 'roundup') {
      // With the lights back, the plant eaters walk home and the strays prowl just outside their
      // own paddocks.
      this.dinos.walkHome();
      for (const paddock of new Set(this.dinos.strays().map((d) => d.paddock))) {
        const p = this.park.paddocks[paddock];
        const to = this.story.spots.generator;
        const l = Math.hypot(to.x - p.x, to.z - p.z) || 1;
        const out = p.radius * 1.12 + 10;
        this.dinos.breakOut(
          this.dinos.strays().filter((d) => d.paddock === paddock),
          { x: p.x + ((to.x - p.x) / l) * out, z: p.z + ((to.z - p.z) / l) * out },
          players,
        );
      }
    } else if ((stage === 'off' || stage === 'done') && was !== 'off') this.dinos.reset();
    // Past the crossing it leaves the fork, off toward the fallen tree where the chase starts from.
    if (stage !== 'crossing') this.dinos.release({ x: storySpots.tree.x + 40, z: storySpots.tree.z + 60 });
  }
}
