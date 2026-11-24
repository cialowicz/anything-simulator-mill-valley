// "The Night Things": the story that ties Mill Valley together. Six people give missions in
// order (scouting, slime samples, gearing up, defending the school, and destroying the nest
// on Mt. Tamalpais), while first-aid kits, golden acorns and discoveries wait around town.
// Progress is saved in the browser after every change.
import type { Monster, Monsters, SafeArea } from './monsters';
import { healthRules, type Simulation } from './simulation';
import { linesFor, storyTeller, type Line } from './dialogue';

export const characterIds = ['mayor', 'scientist', 'mechanic', 'coach', 'ranger', 'pilot'] as const;
export type CharacterId = (typeof characterIds)[number];
export const stepIds = ['meet', 'scout', 'report', 'samples', 'gear', 'defend', 'source', 'nest', 'home', 'done'] as const;
export type StepId = (typeof stepIds)[number];
export type ItemId = 'goo' | 'firstAid' | 'acorn';

/** Short names for objectives, full names for conversations. */
export const characterNames: Record<CharacterId, { short: string; full: string; place: string }> = {
  mayor: { short: 'Mayor Rosa', full: 'Mayor Rosa Alvarez', place: 'Lytton Square' },
  scientist: { short: 'Dr. Patel', full: 'Dr. Priya Patel', place: 'the library' },
  mechanic: { short: 'Dee', full: 'Dee Okafor, mechanic', place: 'the garage' },
  coach: { short: 'Coach Sam', full: 'Coach Sam Lee', place: 'Tam Valley Elementary' },
  ranger: { short: 'Ranger Kai', full: 'Ranger Kai Moana', place: 'the Old Railroad Grade' },
  pilot: { short: 'Pilot Lou', full: 'Pilot Lou Fontaine', place: 'the airfield' },
};

export const missionTitles: Record<StepId, string> = {
  meet: 'Strange Things',
  scout: 'Sightings',
  report: 'Report',
  samples: 'Samples',
  gear: 'Gear Up',
  defend: 'Hold the Line',
  source: 'The Source',
  nest: 'The Nest',
  home: 'Home',
  done: 'Mill Valley is safe (mostly)',
};

export const storyRules = {
  storageKey: 'anything-simulator.story.v1',
  /** Reach to talk, see a sighting, discover a place, and pick things up (on foot, by car). */
  talk: 3,
  sighting: 15,
  discover: 30,
  pickup: { foot: 1.5, car: 3 },
  samples: 3,
  aid: { heal: 50, keep: 3, auto: 30 },
  aidRespawn: 120,
  gooLife: 60,
  /** The slime group by the creek appears when you're this close. */
  creek: 600,
  wave: { size: 12, start: 120, yard: 40, fail: 3 },
  nest: { appear: 400, near: 100, every: 10, helpers: 6 },
  rewardEvery: 10,
  gold: 0xd4af37,
};

const waveKinds = ['zombie', 'zombie', 'zombie', 'zombie', 'zombie', 'zombie', 'runner', 'runner', 'runner', 'runner', 'brute', 'brute'] as const;

export interface Place {
  x: number;
  z: number;
}

/** Where everything in the story is. */
export interface StoryMap {
  characters: Record<CharacterId, Place & { yaw: number }>;
  sightings: (Place & { name: string })[];
  slimeCreek: Place;
  school: Place & { radius: number };
  waveStarts: Place[];
  nest: Place;
  discoveries: (Place & { id: string; name: string })[];
  acorns: Place[];
  aid: Place[];
}

export interface Progress {
  step: StepId;
  /** Sightings checked, by index. */
  sightings: number[];
  items: { goo: number; firstAid: number };
  /** Golden acorns found, by index. */
  acorns: number[];
  /** Discoveries made, by id, oldest first. */
  found: string[];
}

export interface Pickup {
  id: number;
  item: ItemId;
  x: number;
  z: number;
  /** Goo melts away at this time. */
  expires?: number;
  /** The acorn or first-aid spot it belongs to. */
  slot?: number;
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const freshProgress = (): Progress => ({ step: 'meet', sightings: [], items: { goo: 0, firstAid: 0 }, acorns: [], found: [] });

const isCount = (v: unknown, max: number) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;

/** The saved story, or a fresh one if there's nothing readable. */
export function loadProgress(storage: StorageLike | undefined): Progress {
  try {
    const raw = storage?.getItem(storyRules.storageKey);
    if (!raw) return freshProgress();
    const p = JSON.parse(raw);
    if (!stepIds.includes(p.step)) return freshProgress();
    if (!Array.isArray(p.sightings) || !p.sightings.every((v: unknown) => isCount(v, 2))) return freshProgress();
    if (!Array.isArray(p.acorns) || !p.acorns.every((v: unknown) => isCount(v, 999))) return freshProgress();
    if (!Array.isArray(p.found) || !p.found.every((v: unknown) => typeof v === 'string')) return freshProgress();
    if (!p.items || !isCount(p.items.goo, 999) || !isCount(p.items.firstAid, storyRules.aid.keep)) return freshProgress();
    return {
      step: p.step,
      sightings: [...new Set<number>(p.sightings)],
      items: { goo: p.items.goo, firstAid: p.items.firstAid },
      acorns: [...new Set<number>(p.acorns)],
      found: [...new Set<string>(p.found)],
    };
  } catch {
    return freshProgress();
  }
}

export function saveProgress(storage: StorageLike | undefined, progress: Progress) {
  try {
    storage?.setItem(storyRules.storageKey, JSON.stringify({ ...progress, found: [...new Set(progress.found)] }));
  } catch {
    // Storage blocked or full: the story carries on unsaved.
  }
}

export class Story {
  progress: Progress;
  pickups: Pickup[] = [];
  /** Your character's name, for the lines that use it. */
  heroName = 'friend';
  /** Called after anything the journal shows changes. */
  onChange?: () => void;
  private nextPickup = 0;
  private aidTimers: number[];
  private creekSpawned = -Infinity;
  private wave: { arrived: number } | null = null;
  private schoolRadius: number | null = null;
  private nestMonster: Monster | null = null;
  private helperTimer = 0;
  private groups: { day: number; night: number } | null = null;
  private storage?: StorageLike;
  private monsters?: Monsters;

  constructor(
    readonly map: StoryMap,
    options: { storage?: StorageLike; monsters?: Monsters } = {},
  ) {
    this.storage = options.storage;
    this.monsters = options.monsters;
    this.progress = loadProgress(this.storage);
    this.aidTimers = map.aid.map(() => 0);
    this.placePickups();
    if (this.progress.step === 'done') this.calmDown();
  }

  private placePickups() {
    this.pickups = [];
    this.map.acorns.forEach((a, i) => {
      if (!this.progress.acorns.includes(i)) this.pickups.push({ id: this.nextPickup++, item: 'acorn', x: a.x, z: a.z, slot: i });
    });
    this.map.aid.forEach((a, i) => this.pickups.push({ id: this.nextPickup++, item: 'firstAid', x: a.x, z: a.z, slot: i }));
  }

  private changed() {
    saveProgress(this.storage, this.progress);
    this.onChange?.();
  }

  private advance(step: StepId, sim: Simulation, news?: string) {
    this.progress.step = step;
    if (news) sim.message(news, 4);
    if (step === 'done') this.calmDown();
    this.changed();
  }

  /** After the story: half as many monster groups. */
  private calmDown() {
    const o = this.monsters?.options;
    if (!o || this.groups) return;
    this.groups = { day: o.groupsDay, night: o.groupsNight };
    o.groupsDay = Math.ceil(o.groupsDay / 2);
    o.groupsNight = Math.ceil(o.groupsNight / 2);
  }

  /** Starts the story over (keeping nothing). */
  reset() {
    this.endWave();
    this.monsters?.removeTagged('nest');
    this.monsters?.removeTagged('nestHelper');
    this.nestMonster = null;
    if (this.groups && this.monsters) {
      this.monsters.options.groupsDay = this.groups.day;
      this.monsters.options.groupsNight = this.groups.night;
      this.groups = null;
    }
    this.progress = freshProgress();
    this.placePickups();
    this.changed();
  }

  // -------------------------------------------------------------------------------------
  // People

  /** Someone within reach on foot, to talk to with E, and how far away. */
  talkable(sim: Simulation): { id: CharacterId; distance: number } | undefined {
    if (sim.mode !== 'foot' || sim.helpless) return;
    const w = sim.walker;
    let best: { id: CharacterId; distance: number } | undefined;
    for (const id of characterIds) {
      const c = this.map.characters[id];
      const d = Math.hypot(c.x - w.x, c.z - w.z);
      if (d <= (best?.distance ?? storyRules.talk)) best = { id, distance: d };
    }
    return best;
  }

  /** Whether someone has something new to say about the story. */
  hasNews(id: CharacterId) {
    const step = this.progress.step;
    if (storyTeller[step] !== id) return false;
    if (step === 'samples') return this.progress.items.goo >= storyRules.samples;
    return true;
  }

  conversation(id: CharacterId, name = this.heroName): Line[] {
    return linesFor(id, this.progress.step, {
      name,
      samples: this.progress.items.goo,
      acorns: this.progress.acorns.length,
      found: this.progress.found.length,
    });
  }

  /** A conversation ended: the story may move on. */
  finishTalk(id: CharacterId, sim: Simulation) {
    const step = this.progress.step;
    if (storyTeller[step] !== id) return;
    if (step === 'meet') this.advance('scout', sim, 'New mission: check the three monster sightings');
    else if (step === 'report') this.advance('samples', sim, 'New mission: collect 3 slime samples');
    else if (step === 'samples' && this.progress.items.goo >= storyRules.samples) {
      this.progress.items.goo -= storyRules.samples;
      this.advance('gear', sim, 'New mission: get a weapon fitted at a garage');
    } else if (step === 'source') this.advance('nest', sim, 'New mission: destroy the nest on Mt. Tamalpais');
    else if (step === 'home') this.advance('done', sim, `Mill Valley is safe! Thank you, ${this.heroName}!`);
  }

  /** Paint the garages offer for discoveries: gold at ten. */
  unlockedPaints() {
    return this.progress.found.length >= storyRules.rewardEvery ? [storyRules.gold] : [];
  }

  // -------------------------------------------------------------------------------------
  // Objectives

  objective(sim: Simulation): { text: string; target: (Place & { label: string }) | null } {
    const p = this.progress;
    const who = (id: CharacterId) => ({ ...this.map.characters[id], label: characterNames[id].short });
    switch (p.step) {
      case 'meet':
        return { text: 'Talk to Mayor Rosa at Lytton Square', target: who('mayor') };
      case 'scout': {
        const a = sim.active;
        const left = this.map.sightings.map((s, i) => ({ s, i })).filter(({ i }) => !p.sightings.includes(i));
        left.sort((u, v) => Math.hypot(u.s.x - a.x, u.s.z - a.z) - Math.hypot(v.s.x - a.x, v.s.z - a.z));
        return { text: `Check the monster sightings · ${p.sightings.length} / 3`, target: left[0] ? { ...left[0].s, label: 'Sighting' } : null };
      }
      case 'report':
        return { text: 'Tell Dr. Patel at the library what you saw', target: who('scientist') };
      case 'samples':
        if (p.items.goo >= storyRules.samples) return { text: 'Bring the samples to Dr. Patel', target: who('scientist') };
        return { text: `Collect slime samples · ${p.items.goo} / ${storyRules.samples}`, target: { ...this.map.slimeCreek, label: 'Slimes' } };
      case 'gear':
        return { text: 'Get a weapon fitted at a garage', target: who('mechanic') };
      case 'defend':
        if (!this.wave) return { text: 'Get to Tam Valley Elementary', target: who('coach') };
        return { text: `Stop the monsters attacking the school · ${this.waveLeft()} left`, target: { ...this.map.school, label: 'School' } };
      case 'source':
        return { text: 'Talk to Ranger Kai at the Old Railroad Grade', target: who('ranger') };
      case 'nest': {
        const n = this.nestMonster;
        const health = n ? ` · ${Math.max(0, Math.round((n.health / 1500) * 100))}%` : '';
        return { text: `Destroy the nest on Mt. Tamalpais${health}`, target: { ...this.map.nest, label: 'Nest' } };
      }
      case 'home':
        return { text: 'Tell Mayor Rosa the good news', target: who('mayor') };
      case 'done':
        return {
          text: `Explore · ${p.found.length} / ${this.map.discoveries.length} places · ${p.acorns.length} / ${this.map.acorns.length} acorns`,
          target: null,
        };
    }
  }

  // -------------------------------------------------------------------------------------
  // Each frame

  step(dt: number, sim: Simulation) {
    const a = sim.active;
    this.collect(sim);
    this.firstAid(dt, sim);
    if (!sim.plane) this.discover(sim, a);
    this.readMonsters(sim);
    const p = this.progress;
    if (p.step === 'scout') {
      this.map.sightings.forEach((s, i) => {
        if (p.sightings.includes(i) || Math.hypot(s.x - a.x, s.z - a.z) > storyRules.sighting) return;
        p.sightings.push(i);
        sim.message(`Found: ${s.name} · ${p.sightings.length} / 3`, 3);
        this.changed();
      });
      if (p.sightings.length >= 3) this.advance('report', sim, 'All three checked. Tell Dr. Patel at the library!');
    } else if (p.step === 'samples') this.slimeCreek(sim, a);
    else if (p.step === 'gear') {
      if (sim.vehicles.some((e) => e.loadout?.weapon)) this.advance('defend', sim, 'Coach Sam is calling from Tam Valley Elementary!');
    } else if (p.step === 'defend') this.defend(sim, a);
    else if (p.step === 'nest') this.nest(dt, sim, a);
  }

  private collect(sim: Simulation) {
    if (sim.plane || sim.helpless) return;
    const a = sim.active;
    const reach = sim.mode === 'foot' ? storyRules.pickup.foot : storyRules.pickup.car;
    for (const pick of [...this.pickups]) {
      if (pick.expires !== undefined && sim.time > pick.expires) {
        this.pickups.splice(this.pickups.indexOf(pick), 1);
        continue;
      }
      if (Math.hypot(pick.x - a.x, pick.z - a.z) > reach) continue;
      const items = this.progress.items;
      if (pick.item === 'firstAid') {
        if (sim.health < healthRules.max) sim.health = Math.min(healthRules.max, sim.health + storyRules.aid.heal);
        else if (items.firstAid < storyRules.aid.keep) items.firstAid++;
        else continue;
        sim.message('First-aid kit', 2);
        this.aidTimers[pick.slot!] = storyRules.aidRespawn;
      } else if (pick.item === 'acorn') {
        this.progress.acorns.push(pick.slot!);
        sim.message(`Golden acorn · ${this.progress.acorns.length} / ${this.map.acorns.length}`, 3);
      } else {
        items.goo++;
        sim.message(`Slime sample · ${items.goo}`, 2);
      }
      this.pickups.splice(this.pickups.indexOf(pick), 1);
      this.changed();
    }
  }

  private firstAid(dt: number, sim: Simulation) {
    this.aidTimers.forEach((t, i) => {
      if (t <= 0) return;
      this.aidTimers[i] = t - dt;
      if (this.aidTimers[i] <= 0) this.pickups.push({ id: this.nextPickup++, item: 'firstAid', ...this.map.aid[i], slot: i });
    });
    const items = this.progress.items;
    if (items.firstAid > 0 && sim.health > 0 && sim.health < storyRules.aid.auto && sim.knockedOut <= 0) {
      items.firstAid--;
      sim.health = Math.min(healthRules.max, sim.health + storyRules.aid.heal);
      sim.message('Used a first-aid kit', 2);
      this.changed();
    }
  }

  private discover(sim: Simulation, a: Place) {
    const found = this.progress.found;
    for (const d of this.map.discoveries) {
      if (found.includes(d.id) || Math.hypot(d.x - a.x, d.z - a.z) > storyRules.discover) continue;
      found.push(d.id);
      let text = `Discovered: ${d.name} · ${found.length} / ${this.map.discoveries.length}`;
      if (found.length % storyRules.rewardEvery === 0)
        text = found.length === storyRules.rewardEvery ? `${found.length} places discovered! Gold paint unlocked at the garages` : `${found.length} places discovered! Amazing explorer!`;
      sim.message(text, 3.5);
      this.changed();
    }
  }

  /** Slime samples from defeated slimes; wave and nest results. */
  private readMonsters(sim: Simulation) {
    const m = this.monsters;
    if (!m) return;
    for (const d of m.defeats) {
      if (d.kind === 'slime' || d.kind === 'smallSlime')
        this.pickups.push({ id: this.nextPickup++, item: 'goo', x: d.x, z: d.z, expires: sim.time + storyRules.gooLife });
      if (d.tag === 'nest' && this.progress.step === 'nest') {
        this.nestMonster = null;
        this.monsters?.removeTagged('nestHelper');
        this.advance('home', sim, 'The nest is destroyed! Tell Mayor Rosa!');
      }
    }
    m.defeats.length = 0;
    for (const r of m.arrivals) if (r.tag === 'wave' && this.wave) this.wave.arrived++;
    m.arrivals.length = 0;
  }

  private slimeCreek(sim: Simulation, a: Place) {
    const m = this.monsters;
    if (!m || this.progress.items.goo >= storyRules.samples) return;
    const c = this.map.slimeCreek;
    if (Math.hypot(c.x - a.x, c.z - a.z) > storyRules.creek || sim.time - this.creekSpawned < 30) return;
    const live = m.monsters.some((s) => (s.kind === 'slime' || s.kind === 'smallSlime') && s.state !== 'defeated' && Math.hypot(s.x - c.x, s.z - c.z) < 60);
    if (live) return;
    this.creekSpawned = sim.time;
    m.addGroup('slime', c.x, c.z, 4);
  }

  private waveLeft() {
    return this.monsters?.monsters.filter((m) => m.tag === 'wave' && m.state !== 'defeated').length ?? 0;
  }

  private schoolArea(): SafeArea | undefined {
    const s = this.map.school;
    return this.monsters?.options.safe.find((a) => Math.hypot(a.x - s.x, a.z - s.z) < 1);
  }

  private startWave() {
    const m = this.monsters!;
    const s = this.map.school;
    const area = this.schoolArea();
    if (area) {
      this.schoolRadius ??= area.radius;
      area.radius = storyRules.wave.yard;
    }
    waveKinds.forEach((kind, k) => {
      const start = this.map.waveStarts[k % this.map.waveStarts.length];
      const angle = k * 2.4;
      const [monster] = m.addGroup(kind, start.x + Math.cos(angle) * 4, start.z + Math.sin(angle) * 4, 1);
      monster.tag = 'wave';
      monster.goal = { x: s.x, z: s.z, radius: storyRules.wave.yard };
    });
    this.wave = { arrived: 0 };
  }

  private endWave() {
    this.monsters?.removeTagged('wave');
    const area = this.schoolArea();
    if (area && this.schoolRadius !== null) area.radius = this.schoolRadius;
    this.schoolRadius = null;
    this.wave = null;
  }

  private defend(sim: Simulation, a: Place) {
    if (!this.monsters) return;
    const s = this.map.school;
    if (!this.wave) {
      if (Math.hypot(s.x - a.x, s.z - a.z) <= storyRules.wave.start) {
        this.startWave();
        sim.message('Here they come! Protect the school!', 4);
        this.onChange?.();
      }
      return;
    }
    if (this.wave.arrived >= storyRules.wave.fail) {
      this.endWave();
      this.startWave();
      sim.message("The school's doors held, but monsters got through. Here they come again!", 5);
      return;
    }
    if (this.waveLeft() === 0) {
      this.endWave();
      this.advance('source', sim, 'The school is safe! Ranger Kai wants to talk to you.');
    }
  }

  private nest(dt: number, sim: Simulation, a: Place) {
    const m = this.monsters;
    if (!m) return;
    const n = this.map.nest;
    const d = Math.hypot(n.x - a.x, n.z - a.z);
    if (this.nestMonster && !m.monsters.includes(this.nestMonster)) this.nestMonster = null;
    if (!this.nestMonster) {
      if (d > storyRules.nest.appear) return;
      const [nest] = m.addGroup('nest', n.x, n.z, 1);
      nest.tag = 'nest';
      this.nestMonster = nest;
    }
    if (d > storyRules.nest.near) return;
    this.helperTimer += dt;
    if (this.helperTimer < storyRules.nest.every) return;
    this.helperTimer = 0;
    const helpers = m.monsters.filter((h) => h.tag === 'nestHelper' && h.state !== 'defeated').length;
    if (helpers >= storyRules.nest.helpers) return;
    const angle = sim.time * 1.7;
    const [helper] = m.addGroup(Math.floor(sim.time) % 3 === 0 ? 'runner' : 'zombie', n.x + Math.cos(angle) * 5, n.z + Math.sin(angle) * 5, 1);
    helper.tag = 'nestHelper';
    helper.state = 'chase';
  }

  /** What the journal shows. */
  journal(sim: Simulation) {
    const p = this.progress;
    const index = stepIds.indexOf(p.step);
    const names = new Map(this.map.discoveries.map((d) => [d.id, d.name]));
    return {
      mission: missionTitles[p.step],
      objective: this.objective(sim).text,
      finished: stepIds.slice(0, index).map((s) => missionTitles[s]),
      items: [
        ...(p.items.goo ? [`Slime samples × ${p.items.goo}`] : []),
        ...(p.items.firstAid ? [`First-aid kits × ${p.items.firstAid}`] : []),
      ],
      acorns: `${p.acorns.length} / ${this.map.acorns.length}`,
      places: `${p.found.length} / ${this.map.discoveries.length}`,
      recent: p.found
        .slice(-5)
        .reverse()
        .map((id) => names.get(id) ?? id),
    };
  }
}
