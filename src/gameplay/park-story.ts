// Blackout on the real island (specs/45-mesozoic-mountain.md#the-story-blackout): the story's
// places, what it does to the dinosaurs as it goes (the strays that break out, the flares that
// lure them home), and what you can do where. Alone it runs on this device; on the home
// network the server runs it and each device shows it.
import type { SharedState } from '../net/shared-state';
import { closestOnSegment, type Point } from '../world/map';
import { storySpots, type MesozoicPark } from '../world/mesozoic';
import { actions, Blackout, type Action, type BlackoutSpots, type StoryPlayer } from './blackout';
import type { Dinosaurs } from './dinosaurs';
import { predatorRules } from './predators';

export const parkStoryRules = {
  /** The use number that ends the story (actions count from 0). */
  quit: 99,
  /** A flare goes over the fence from within this of it, and lures strays within this of you, m. */
  flare: { fence: 7, near: 90, into: 12 },
  /** A tour stop's herd comes over to be seen as you come within this of it, m. */
  gather: 400,
  /** Where the raptors come out once the generator is filled, from it: about 80 m off, m. */
  raptors: { x: -70, z: 40 },
};


/** The story's places on the park's own spots. */
export function parkStorySpots(park: MesozoicPark): BlackoutSpots {
  const hut = park.huts[1];
  const { ranger, generator, radio, apache } = storySpots;
  return {
    ranger,
    // Triceratops Flats, Brachiosaur Valley, then Stegosaur Ridge.
    tour: tourStops.map(({ hut }) => ({ x: park.huts[hut].x, z: park.huts[hut].z })),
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
  /** The raptors have come out at the generator. */
  private raptorsOut = false;
  /** Each driver's line on the crossing, and how long they've driven, for the chase. */
  private readonly drives = new Map<string, { trail: Point[]; time: number }>();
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
      let best: { distance: number; x: number; z: number } | null = null;
      for (const run of this.park.fences[d.paddock]) {
        const c = closestOnSegment(at.x, at.z, run.a, run.b);
        if (!best || c.distance < best.distance) best = c;
      }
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
  };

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

  /** Once you're working on the generator, a pack of raptors comes out a way off and prowls up. */
  private sendRaptors(players: StoryPlayer[]) {
    this.raptorsOut = true;
    const { x, z } = this.story.spots.generator;
    const off = parkStoryRules.raptors;
    this.dinos.breakOut(
      this.dinos.dinos.filter((d) => d.species === 'raptor' && d.pack === 0 && d.state !== 'asleep'),
      { x: x + off.x, z: z + off.z },
      players,
      { x, z },
    );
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

  /** On the crossing, the T. rex comes after a car once it has driven a while. */
  private chase(dt: number, players: StoryPlayer[]) {
    const r = predatorRules.chase;
    const crossing = this.story.stage === 'crossing';
    const state = this.state.get('bo:chase') as number;
    const fort = this.story.spots.generator;
    const toFort = (p: Point) => Math.hypot(p.x - fort.x, p.z - fort.z);
    if (state === 1) {
      const prey = this.dinos.chasing();
      const near = players.find((p) => (p.id ?? 'me') === prey);
      if (!crossing || !prey || (near && toFort(near) < r.fort)) {
        this.dinos.stopChase();
        this.state.set('bo:chase', 2);
      }
      return;
    }
    if (!crossing) {
      this.drives.clear();
      if (this.dinos.chasing()) this.dinos.stopChase();
      return;
    }
    if (state !== 0) return;
    for (const p of players) {
      const id = p.id ?? 'me';
      if (p.driving === undefined) {
        this.drives.delete(id);
        continue;
      }
      let drive = this.drives.get(id);
      if (!drive) this.drives.set(id, (drive = { trail: [], time: 0 }));
      const last = drive.trail[drive.trail.length - 1];
      if (!last || Math.hypot(last.x - p.x, last.z - p.z) >= r.crumb) drive.trail.push({ x: p.x, z: p.z });
      if (drive.trail.length > (r.behind * 2) / r.crumb) drive.trail.shift();
      drive.time += p.driving >= r.speed ? dt : 0;
      if (drive.time < r.delay || p.driving < r.speed || toFort(p) < r.from || drive.trail.length * r.crumb < r.behind) continue;
      if (this.dinos.chase(id, drive.trail)) this.state.set('bo:chase', 1);
      return;
    }
  }

  /** Moves the story on, and does to the park what its stage calls for. */
  step(dt: number, players: StoryPlayer[]) {
    this.story.step(dt, players, this.view);
    this.dinos.fenced = this.state.get('park:power') as boolean;
    const stage = this.story.stage;
    this.chase(dt, players);
    this.herdOver(players);
    if (stage !== 'generator') this.raptorsOut = false;
    else if (!this.raptorsOut && this.state.get('bo:fill')) this.sendRaptors(players);
    if (stage === this.stage) return;
    const was = this.stage;
    this.stage = stage;
    if (stage === 'crossing') {
      // The fences drop and everything gets out; the T. rex comes out to the road the crossing takes.
      this.dinos.escape(players, storySpots.generator);
      this.dinos.breakOut(
        this.dinos.dinos.filter((d) => d.species === 'rex'),
        { x: storySpots.tree.x + 40, z: storySpots.tree.z + 60 },
        players,
      );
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
  }
}
