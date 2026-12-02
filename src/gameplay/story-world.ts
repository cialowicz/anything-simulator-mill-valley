// The story's monsters: slimes by the creek (and the samples they leave), the wave on the
// school, and the nest on Mt. Tamalpais with its helpers, for the players near them. A
// single-player story runs it on the device; in co-op the server runs it for everyone. See
// specs/22-story.md and specs/31-multiplayer.md#co-op.
import type { Monster, Monsters, SafeArea } from './monsters';
import type { Progress, StepId, StoryMap } from './story';
import { climbLines, climbRules, slicks } from './climb';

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
  /** The climb's fights out now, by index. */
  private fights = new Set<number>();

  constructor(
    readonly map: StoryMap,
    readonly monsters: Monsters,
  ) {}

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

  /** Picks up sample `id`, if it's still there. */
  takeGoo(id: number) {
    const i = this.goo.findIndex((g) => g.id === id);
    if (i < 0) return false;
    this.goo.splice(i, 1);
    return true;
  }

  step(dt: number, time: number, players: Point[], progress: Progress): StoryWorldEvent[] {
    const out: StoryWorldEvent[] = [];
    this.calm(progress.step === 'done');
    this.goo = this.goo.filter((g) => g.expires > time);
    this.readMonsters(time, progress, out);
    if (!players.length) return out;
    const near = (p: Point, r: number) => players.some((a) => Math.hypot(p.x - a.x, p.z - a.z) <= r);
    if (progress.step === 'samples') this.slimeCreek(time, progress, near);
    else if (progress.step === 'defend') this.defend(near, out, progress.rallied === true);
    else if (progress.step === 'nest') {
      this.climb(progress, near, out);
      this.nest(dt, time, near);
    }
    // A mission left behind (a reset, or another player moved the party on) takes its monsters with it.
    if (progress.step !== 'defend' && this.wave) this.endWave();
    if (progress.step !== 'nest') this.endClimb();
    if (progress.step !== 'nest' && progress.step !== 'home' && this.nestMonster) {
      this.monsters.removeTagged('nest');
      this.monsters.removeTagged('nestHelper');
      this.nestMonster = null;
    }
    return out;
  }

  /** Starts over: the story's monsters go, and the town's numbers come back. */
  reset() {
    this.endWave();
    this.monsters.removeTagged('nest');
    this.monsters.removeTagged('nestHelper');
    this.nestMonster = null;
    this.endClimb();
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
      if (d.tag === 'nest' && progress.step === 'nest') {
        this.nestMonster = null;
        m.removeTagged('nestHelper');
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

  /** The climb's fights: out for whoever comes near, gone with nobody near, and each won once. */
  private climb(progress: Progress, near: (p: Point, r: number) => boolean, out: StoryWorldEvent[]) {
    const won = progress.climb ?? [];
    this.map.climb.forEach((f, i) => {
      const tag = `climb:${i}`;
      if (won.includes(i)) {
        if (this.fights.delete(i)) this.monsters.removeTagged(tag);
        return;
      }
      if (this.fights.has(i)) {
        if (!near(f, climbRules.gone)) {
          this.monsters.removeTagged(tag);
          this.fights.delete(i);
        } else if (!this.monsters.monsters.some((m) => m.tag === tag && m.state !== 'defeated')) {
          // Won: the fallen fade away as usual.
          this.fights.delete(i);
          out.push({ news: climbLines[i].won, won: i });
        }
        return;
      }
      if (!near(f, climbRules.appear)) return;
      this.fights.add(i);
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
      add('brute', f.x, f.z, 1);
      add('zombie', f.x - f.dx * 6, f.z - f.dz * 6, 3);
    }
  }

  private endClimb() {
    for (const i of this.fights) this.monsters.removeTagged(`climb:${i}`);
    this.fights.clear();
  }

  private nest(dt: number, time: number, near: (p: Point, r: number) => boolean) {
    const m = this.monsters;
    const n = this.map.nest;
    if (this.nestMonster && !m.monsters.includes(this.nestMonster)) this.nestMonster = null;
    if (!this.nestMonster) {
      if (!near(n, storyWorldRules.nest.appear)) return;
      const [nest] = m.addGroup('nest', n.x, n.z, 1);
      nest.tag = 'nest';
      this.nestMonster = nest;
    }
    if (!near(n, storyWorldRules.nest.near)) return;
    this.helperTimer += dt;
    if (this.helperTimer < storyWorldRules.nest.every) return;
    this.helperTimer = 0;
    const helpers = m.monsters.filter((h) => h.tag === 'nestHelper' && h.state !== 'defeated').length;
    if (helpers >= storyWorldRules.nest.helpers) return;
    const angle = time * 1.7;
    const [helper] = m.addGroup(Math.floor(time) % 3 === 0 ? 'runner' : 'zombie', n.x + Math.cos(angle) * 5, n.z + Math.sin(angle) * 5, 1);
    helper.tag = 'nestHelper';
    helper.state = 'chase';
  }
}
