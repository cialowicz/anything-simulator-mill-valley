// The story's monsters: slimes by the creek (and the samples they leave), the wave on the
// school, and the nest on Mt. Tamalpais with its helpers, for the players near them. A
// single-player story runs it on the device; in co-op the server runs it for everyone. See
// specs/22-story.md and specs/31-multiplayer.md#co-op.
import type { Monster, Monsters, SafeArea } from './monsters';
import type { Progress, StepId, StoryMap } from './story';
import { actOneOver } from './story-steps';
import { climbLines, climbRules, slicks } from './climb';
import { nestRules, type NestView } from './nest-fight';
import { ambushLines, driveRules } from './drives';
import { eggIndex, TidePools } from './tide-pools';
import { RunTheBay } from './run-the-bay';
import { TheDive, type Diver } from './the-dive';
import { TideMother, type MotherView } from './tide-mother';
import { LastClutch, lastClutchTag } from './last-clutch';

export const storyWorldRules = {
  /** The slime group by the creek appears when someone is this close. */
  creek: 600,
  samples: 3,
  gooLife: 60,
  // Past `away` from the school with nobody nearer, the wave goes until someone comes back.
  wave: { size: 12, start: 120, away: 400, yard: 40, fail: 3 },
  nest: { appear: 400, near: 100, every: 10, helpers: 6, health: 1500 },
};

const waveKinds = ['zombie', 'zombie', 'zombie', 'zombie', 'zombie', 'zombie', 'runner', 'runner', 'runner', 'runner', 'brute', 'brute'] as const;

/** A slime sample on the ground, for anyone to pick up. */
export interface Goo {
  id: number;
  x: number;
  z: number;
  expires: number;
}

/** What happened this step: news to show, and the mission to move on to. */
export interface StoryWorldEvent {
  news: string;
  advance?: StepId;
  /** A fight on the climb up the grade won, by index (specs/22-story.md#the-climb). */
  won?: number;
  /** An egg cluster on Tide Pools smashed, by index (specs/49-the-tide-things.md#tide-pools). */
  smashed?: number;
  /** A raft on Run the Bay sunk, by index (specs/49-the-tide-things.md#run-the-bay). */
  sunk?: number;
  /** A pod on The Dive popped, by index (specs/49-the-tide-things.md#the-dive). */
  popped?: number;
  /** A stage of the Tide Mother won: how many so far (specs/49-the-tide-things.md#the-tide-mother). */
  stage?: number;
  /** The Last Clutch up Redwood Creek smashed (specs/55-muir-woods.md#the-last-clutch). */
  clutch?: boolean;
}

type Point = { x: number; z: number };

export class StoryWorld {
  goo: Goo[] = [];
  private nextGoo = 1;
  private creekSpawned = -Infinity;
  private wave: { arrived: number } | null = null;
  private schoolRadius: number | null = null;
  private nestMonster: Monster | null = null;
  private helperTimer = 0;
  private groups: { day: number; night: number } | null = null;
  /** The climb's fights out now, by index, and whether each one's second bunch has come. */
  private fights = new Map<number, { more: boolean }>();
  /** The drives' ambushes out now, and won this mission, by tag (specs/22-story.md#on-the-road). */
  private ambushes = new Set<string>();
  private ambushesWon = new Set<string>();
  /** Those out whose second call (**BRAKE!**) has been made. */
  private ambushesNear = new Set<string>();
  private ambushStep: StepId | null = null;
  /** The nest fight (specs/22-story.md#the-nest-fight). */
  private fight: {
    stage: 1 | 2 | 3;
    pods: Monster[];
    health: number;
    said: boolean;
    lobTimer: number;
    slamTimer: number;
    slams: number;
    lobs: { id: number; x: number; z: number; launched: number; down: boolean }[];
    puddles: { id: number; x: number; z: number; until: number }[];
  } | null = null;
  private nextLob = 1;
  /** Tide Pools (specs/49-the-tide-things.md#tide-pools). */
  private readonly tide: TidePools;
  /** Run the Bay (specs/49-the-tide-things.md#run-the-bay). */
  private readonly bay: RunTheBay;
  /** The Dive (specs/49-the-tide-things.md#the-dive). */
  private readonly dive: TheDive;
  /** The Tide Mother (specs/49-the-tide-things.md#the-tide-mother). */
  private readonly tideMother: TideMother;
  /** Clusters defeated since the last step, by index. */
  private smashed: number[] = [];
  /** The Last Clutch (specs/55-muir-woods.md#the-last-clutch), and whether it was defeated since the last step. */
  private readonly lastClutch: LastClutch;
  private clutchSmashed = false;

  constructor(
    readonly map: StoryMap,
    readonly monsters: Monsters,
  ) {
    this.tide = new TidePools(map.pools, monsters);
    this.bay = new RunTheBay(map.bay, monsters);
    this.dive = new TheDive(map.dive);
    this.tideMother = new TideMother(map.mother, monsters);
    this.lastClutch = new LastClutch(map.clutch ?? null, monsters);
  }

  /** The wave is on, and how many of it are left. */
  get waveOn() {
    return this.wave !== null;
  }
  waveLeft() {
    return this.monsters.monsters.filter((m) => m.tag === 'wave' && m.state !== 'defeated').length;
  }
  /** The nest's health, 0–100, while it's out. */
  nestHealth(): number | null {
    const n = this.nestMonster;
    return n ? Math.max(0, Math.round((n.health / storyWorldRules.nest.health) * 100)) : null;
  }

  /** How the Tide Mother stands, while she's up (specs/49-the-tide-things.md#the-tide-mother). */
  mother(): MotherView | null {
    return this.tideMother.view();
  }

  /** The nest fight as it stands, for the devices to draw and feel; null with no nest out. */
  boss(): NestView | null {
    const f = this.fight;
    if (!f || !this.nestMonster) return null;
    return {
      stage: f.stage,
      pods: f.pods.filter((p) => p.state !== 'defeated').length,
      lobs: f.lobs.map(({ id, x, z }) => ({ id, x, z })),
      puddles: f.puddles.map(({ id, x, z }) => ({ id, x, z })),
      slams: f.slams,
    };
  }

  /** Picks up sample `id`, if it's still there. */
  takeGoo(id: number) {
    const i = this.goo.findIndex((g) => g.id === id);
    if (i < 0) return false;
    this.goo.splice(i, 1);
    return true;
  }

  /** `players`: everyone's position, with its height where known (for The Dive's pods). */
  step(dt: number, time: number, players: Diver[], progress: Progress): StoryWorldEvent[] {
    const out: StoryWorldEvent[] = [];
    this.calm(actOneOver(progress.step));
    this.goo = this.goo.filter((g) => g.expires > time);
    this.readMonsters(time, progress, out);
    if (!players.length) return out;
    const near = (p: Point, r: number) => players.some((a) => Math.hypot(p.x - a.x, p.z - a.z) <= r);
    this.ambush(progress.step, near, out);
    if (progress.step === 'samples') this.slimeCreek(time, progress, near);
    else if (progress.step === 'defend') this.defend(near, out, progress.rallied === true);
    else if (progress.step === 'nest') {
      this.climb(progress, near, out);
      this.nest(dt, time, near, players, out);
    } else if (progress.step === 'pools') this.tide.step(dt, near, progress, this.smashed.splice(0), out);
    else if (progress.step === 'bay') this.bay.step(dt, near, progress, out);
    else if (progress.step === 'dive') this.dive.step(players, progress, out);
    else if (progress.step === 'mother') this.tideMother.step(dt, players, near, progress, out);
    if (progress.step !== 'mother') this.tideMother.end();
    if (progress.step !== 'dive') this.dive.end();
    if (progress.step !== 'pools') this.tide.end();
    if (progress.step !== 'bay') this.bay.end();
    // Not a mission: up the creek at any step after Tide Pools, until it's smashed.
    this.lastClutch.step(near, progress, this.clutchSmashed, out);
    this.clutchSmashed = false;
    // A mission left behind (a reset, or another player moved the party on) takes its monsters with it.
    if (progress.step !== 'defend' && this.wave) this.endWave();
    if (progress.step !== 'nest') this.endClimb();
    if (progress.step !== 'nest' && progress.step !== 'home' && this.nestMonster) {
      this.dropNest();
    }
    return out;
  }

  /** Starts over: the story's monsters go, and the town's numbers come back. */
  reset() {
    this.endAmbushes();
    this.ambushesWon.clear();
    this.endWave();
    this.dropNest();
    this.endClimb();
    this.tide.reset();
    this.bay.reset();
    this.dive.end();
    this.tideMother.reset();
    this.lastClutch.end();
    this.clutchSmashed = false;
    this.smashed = [];
    this.goo = [];
    this.calm(false);
  }

  /** After the story: half as many monster groups (and back to normal on a fresh start). */
  calm(done: boolean) {
    const o = this.monsters.options;
    if (done && !this.groups) {
      this.groups = { day: o.groupsDay, night: o.groupsNight };
      o.groupsDay = Math.ceil(o.groupsDay / 2);
      o.groupsNight = Math.ceil(o.groupsNight / 2);
    } else if (!done && this.groups) {
      o.groupsDay = this.groups.day;
      o.groupsNight = this.groups.night;
      this.groups = null;
    }
  }

  /** Samples from defeated slimes; the wave's arrivals and the nest's end. */
  private readMonsters(time: number, progress: Progress, out: StoryWorldEvent[]) {
    const m = this.monsters;
    for (const d of m.defeats) {
      // A sample only while the party needs them: after, they were picked up and counted forever.
      if ((d.kind === 'slime' || d.kind === 'smallSlime') && progress.step === 'samples') this.goo.push({ id: this.nextGoo++, x: d.x, z: d.z, expires: time + storyWorldRules.gooLife });
      const egg = eggIndex(d.tag);
      if (egg !== null && progress.step === 'pools') this.smashed.push(egg);
      if (d.tag === lastClutchTag) this.clutchSmashed = true;
      if (d.tag === 'nest' && progress.step === 'nest') {
        this.nestMonster = null;
        this.fight = null;
        m.removeTagged('nestHelper');
        m.removeTagged('nestPod');
        out.push({ news: 'The nest is destroyed! Tell Mayor Rosa!', advance: 'home' });
      }
    }
    m.defeats.length = 0;
    for (const r of m.arrivals) if (r.tag === 'wave' && this.wave) this.wave.arrived++;
    m.arrivals.length = 0;
  }

  private slimeCreek(time: number, progress: Progress, near: (p: Point, r: number) => boolean) {
    if (progress.items.goo >= storyWorldRules.samples) return;
    const c = this.map.slimeCreek;
    if (!near(c, storyWorldRules.creek) || time - this.creekSpawned < 30) return;
    const live = this.monsters.monsters.some((s) => (s.kind === 'slime' || s.kind === 'smallSlime') && s.state !== 'defeated' && Math.hypot(s.x - c.x, s.z - c.z) < 60);
    if (live) return;
    this.creekSpawned = time;
    this.monsters.addGroup('slime', c.x, c.z, 4);
  }

  private schoolArea(): SafeArea | undefined {
    const s = this.map.school;
    return this.monsters.options.safe.find((a) => Math.hypot(a.x - s.x, a.z - s.z) < 1);
  }

  private startWave() {
    const s = this.map.school;
    const area = this.schoolArea();
    if (area) {
      this.schoolRadius ??= area.radius;
      area.radius = storyWorldRules.wave.yard;
    }
    waveKinds.forEach((kind, k) => {
      const start = this.map.waveStarts[k % this.map.waveStarts.length];
      const angle = k * 2.4;
      const [monster] = this.monsters.addGroup(kind, start.x + Math.cos(angle) * 4, start.z + Math.sin(angle) * 4, 1);
      monster.tag = 'wave';
      monster.goal = { x: s.x, z: s.z, radius: storyWorldRules.wave.yard };
    });
    this.wave = { arrived: 0 };
  }

  private endWave() {
    this.monsters.removeTagged('wave');
    const area = this.schoolArea();
    if (area && this.schoolRadius !== null) area.radius = this.schoolRadius;
    this.schoolRadius = null;
    this.wave = null;
  }

  /** Hold the Line: the wave comes once Coach Sam has warned you (`rallied`) and someone is near the school. */
  private defend(near: (p: Point, r: number) => boolean, out: StoryWorldEvent[], rallied: boolean) {
    if (!this.wave) {
      if (rallied && near(this.map.school, storyWorldRules.wave.start)) {
        this.startWave();
        out.push({ news: 'Here they come! Protect the school!' });
      }
      return;
    }
    if (!near(this.map.school, storyWorldRules.wave.away) && this.waveLeft() > 0) {
      this.endWave();
      out.push({ news: 'The monsters at the school slunk back into the hills. They’ll return when you do.' });
      return;
    }
    if (this.wave.arrived >= storyWorldRules.wave.fail) {
      this.endWave();
      this.startWave();
      out.push({ news: "The school's doors held, but monsters got through. Here they come again!" });
      return;
    }
    if (this.waveLeft() === 0) {
      this.endWave();
      out.push({ news: 'The school is safe! Ranger Kai wants to talk to you.', advance: 'source' });
    }
  }

  /** The drives' ambushes: out for whoever comes near on their mission, gone with nobody near, and each won once a mission. */
  private ambush(step: StepId, near: (p: Point, r: number) => boolean, out: StoryWorldEvent[]) {
    if (step !== this.ambushStep) {
      this.endAmbushes();
      this.ambushesWon.clear();
      this.ambushStep = step;
    }
    const drive = this.map.drives.find((d) => d.step === step);
    drive?.ambushes.forEach((a, i) => {
      const tag = `ambush:${step}:${i}`;
      if (this.ambushesWon.has(tag)) return;
      if (this.ambushes.has(tag)) {
        if (!near(a, driveRules.gone)) {
          this.monsters.removeTagged(tag);
          this.ambushes.delete(tag);
          this.ambushesNear.delete(tag);
        } else if (!this.monsters.monsters.some((m) => m.tag === tag && m.state !== 'defeated')) {
          this.ambushes.delete(tag);
          this.ambushesWon.add(tag);
          out.push({ news: ambushLines[a.kind].won });
        } else if (a.kind === 'bigOne' && !this.ambushesNear.has(tag) && near(a, driveRules.bigOne.brake)) {
          this.ambushesNear.add(tag);
          if (this.monsters.monsters.some((m) => m.tag === tag && m.kind === 'brute' && m.state !== 'defeated')) out.push({ news: ambushLines.bigOne.near! });
        }
        return;
      }
      if (!near(a, a.kind === 'bigOne' ? driveRules.bigOne.appear : driveRules.appear)) return;
      this.ambushes.add(tag);
      const add = (kind: 'zombie' | 'runner' | 'brute' | 'slime', x: number, z: number, size: number, lurking = false) => {
        for (const m of this.monsters.addGroup(kind, x, z, size)) {
          m.tag = tag;
          if (lurking) m.hold = { x: a.x, z: a.z, radius: driveRules.spring };
        }
      };
      if (a.kind === 'crossing') {
        // Shambling across the road, and two waiting in the trees.
        add('zombie', a.x, a.z, 5);
        add('runner', a.lurk.x, a.lurk.z, 2, true);
      } else if (a.kind === 'pack') {
        // Out onto the road in front of you, strung along it.
        const { spring, gap } = driveRules.pack;
        this.monsters.addGroup('runner', a.lurk.x, a.lurk.z, 6).forEach((m, k, all) => {
          const s = (k - (all.length - 1) / 2) * gap;
          m.tag = tag;
          m.hold = { x: a.x, z: a.z, radius: spring, rush: { x: a.x + a.dx * s, z: a.z + a.dz * s } };
        });
      } else {
        add('brute', a.x, a.z, 1);
        add('slime', a.x + a.dx * 10, a.z + a.dz * 10, 2);
      }
      out.push({ news: ambushLines[a.kind].call });
    });
  }

  private endAmbushes() {
    for (const tag of this.ambushes) this.monsters.removeTagged(tag);
    this.ambushes.clear();
    this.ambushesNear.clear();
  }

  /** The climb's fights: out for whoever comes near, gone with nobody near, and each won once. */
  private climb(progress: Progress, near: (p: Point, r: number) => boolean, out: StoryWorldEvent[]) {
    const won = progress.climb ?? [];
    this.map.climb.forEach((f, i) => {
      const tag = `climb:${i}`;
      if (won.includes(i)) {
        if (this.fights.delete(i)) this.monsters.removeTagged(tag);
        return;
      }
      const fight = this.fights.get(i);
      if (fight) {
        if (!near(f, climbRules.gone)) {
          this.monsters.removeTagged(tag);
          this.fights.delete(i);
        } else if (!fight.more && this.secondBunch(i)) {
          fight.more = true;
          out.push({ news: climbLines[i].more! });
        } else if (!this.monsters.monsters.some((m) => m.tag === tag && m.state !== 'defeated')) {
          // Won: the fallen fade away as usual.
          this.fights.delete(i);
          out.push({ news: climbLines[i].won, won: i });
        }
        return;
      }
      if (!near(f, climbRules.appear)) return;
      this.fights.set(i, { more: false });
      this.putOut(i);
      out.push({ news: climbLines[i].call });
    });
  }

  /** Fight `i`'s monsters (src/gameplay/climb.ts): the Wreck, the Hairpin, the Goo and the Guardian. */
  private putOut(i: number) {
    const f = this.map.climb[i];
    const tag = `climb:${i}`;
    const add = (kind: 'zombie' | 'runner' | 'brute' | 'slime', x: number, z: number, size: number) => {
      const list = this.monsters.addGroup(kind, x, z, size);
      for (const m of list) m.tag = tag;
      return list;
    };
    // The Wreck's zombies on the near side of the barricade; the Guardian's on the road.
    if (i === 0) add('zombie', f.x - f.dx * 8, f.z - f.dz * 8, 6);
    else if (i === 1) {
      for (const m of add('runner', f.lurk.x, f.lurk.z, 6)) m.hold = { x: f.x, z: f.z, radius: climbRules.spring };
      add('zombie', f.x, f.z, 2);
    } else if (i === 2) for (const s of slicks(this.map)) add('slime', s.x, s.z, 1);
    else {
      for (const m of add('brute', f.x, f.z, 1)) m.health = climbRules.guardian.health;
      add('zombie', f.x - f.dx * 6, f.z - f.dz * 6, 3);
    }
  }

  /** The Hairpin's second bunch, down out of the trees, or the runners the Guardian calls, once it's time: whether they came. */
  private secondBunch(i: number) {
    if (i !== 1 && i !== 3) return false;
    const f = this.map.climb[i];
    const tag = `climb:${i}`;
    const up = this.monsters.monsters.filter((m) => m.tag === tag && m.state !== 'defeated');
    const { second, guardian } = climbRules;
    if (i === 1 ? up.length > second.left : up.some((m) => m.kind === 'brute' && m.health > guardian.health / 2)) return false;
    const at = i === 1 ? f.lurk : { x: f.x + f.dx * guardian.from, z: f.z + f.dz * guardian.from };
    for (const m of this.monsters.addGroup('runner', at.x, at.z, i === 1 ? second.runners : guardian.runners)) {
      m.tag = tag;
      m.state = 'chase';
    }
    return true;
  }

  private endClimb() {
    for (const i of this.fights.keys()) this.monsters.removeTagged(`climb:${i}`);
    this.fights.clear();
  }

  /** The nest and everything of its fight goes. */
  private dropNest() {
    this.monsters.removeTagged('nest');
    this.monsters.removeTagged('nestHelper');
    this.monsters.removeTagged('nestPod');
    this.nestMonster = null;
    this.fight = null;
  }

  private nest(dt: number, time: number, near: (p: Point, r: number) => boolean, players: Point[], out: StoryWorldEvent[]) {
    const m = this.monsters;
    const n = this.map.nest;
    if (this.nestMonster && !m.monsters.includes(this.nestMonster)) this.dropNest();
    if (!this.nestMonster) {
      if (!near(n, storyWorldRules.nest.appear)) return;
      const [nest] = m.addGroup('nest', n.x, n.z, 1);
      nest.tag = 'nest';
      this.nestMonster = nest;
      // Armored, with its three pods round it.
      nest.armor = nestRules.pods.armor;
      const pods = Array.from({ length: nestRules.pods.count }, (_, k) => {
        const a = (k / nestRules.pods.count) * Math.PI * 2 + 0.5;
        const [pod] = m.addGroup('pod', n.x + Math.cos(a) * nestRules.pods.ring, n.z + Math.sin(a) * nestRules.pods.ring, 1);
        pod.tag = 'nestPod';
        return pod;
      });
      this.fight = { stage: 1, pods, health: nest.health, said: false, lobTimer: 0, slamTimer: 0, slams: 0, lobs: [], puddles: [] };
    }
    this.fightOn(dt, time, players, out);
    const f = this.fight!;
    if (!near(n, storyWorldRules.nest.near)) return;
    const last = f.stage === 3;
    this.helperTimer += dt;
    if (this.helperTimer < (last ? nestRules.last.every : storyWorldRules.nest.every)) return;
    this.helperTimer = 0;
    const helpers = m.monsters.filter((h) => h.tag === 'nestHelper' && h.state !== 'defeated').length;
    if (helpers >= (last ? nestRules.last.helpers : storyWorldRules.nest.helpers)) return;
    const angle = time * 1.7;
    const [helper] = m.addGroup(last || Math.floor(time) % 3 === 0 ? 'runner' : 'zombie', n.x + Math.cos(angle) * 5, n.z + Math.sin(angle) * 5, 1);
    helper.tag = 'nestHelper';
    helper.state = 'chase';
  }

  /** The nest's stages, and its goo and slams once it's open (specs/22-story.md#the-nest-fight). */
  private fightOn(dt: number, time: number, players: Point[], out: StoryWorldEvent[]) {
    const f = this.fight!;
    const nest = this.nestMonster!;
    const n = this.map.nest;
    if (f.stage === 1) {
      if (nest.health < f.health && !f.said) {
        f.said = true;
        out.push({ news: "Kai: It's too tough! Pop the glowing pods first!" });
      }
      if (f.pods.every((p) => p.state === 'defeated')) {
        f.stage = 2;
        delete nest.armor;
        out.push({ news: 'The nest cracks open! Now it’s angry. Hit it with everything!' });
        const [brute] = this.monsters.addGroup('brute', n.x + 6, n.z + 6, 1);
        brute.tag = 'nestHelper';
        brute.state = 'chase';
      }
    }
    f.health = nest.health;
    if (f.stage === 2 && nest.health <= storyWorldRules.nest.health * nestRules.last.at) {
      f.stage = 3;
      out.push({ news: 'The nest is weakening! One last push!' });
    }
    // Lobs land and leave puddles; puddles dry.
    for (const l of f.lobs)
      if (!l.down && time - l.launched >= nestRules.lob.flight) {
        l.down = true;
        f.puddles.push({ id: l.id, x: l.x, z: l.z, until: time + nestRules.puddle.life });
      }
    f.lobs = f.lobs.filter((l) => time - l.launched < nestRules.lob.flight + 0.5);
    f.puddles = f.puddles.filter((p) => p.until > time);
    if (f.stage === 1) return;
    // A lob at whoever is nearest within reach.
    let target: Point | null = null,
      best = nestRules.lob.reach;
    for (const p of players) {
      const d = Math.hypot(p.x - n.x, p.z - n.z);
      if (d <= best) [best, target] = [d, p];
    }
    if (target) {
      f.lobTimer += dt;
      if (f.lobTimer >= (f.stage === 3 ? nestRules.lob.fast : nestRules.lob.every) - 1e-6) {
        f.lobTimer = 0;
        f.lobs.push({ id: this.nextLob++, x: target.x, z: target.z, launched: time, down: false });
      }
    } else f.lobTimer = 0;
    // A slam while anyone is close.
    if (players.some((p) => Math.hypot(p.x - n.x, p.z - n.z) <= nestRules.slam.reach)) {
      f.slamTimer += dt;
      if (f.slamTimer >= nestRules.slam.every - 1e-6) {
        f.slamTimer = 0;
        f.slams++;
      }
    } else f.slamTimer = 0;
  }
}
