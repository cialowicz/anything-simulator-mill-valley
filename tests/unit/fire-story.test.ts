// Fire Season, the story (specs/63-fire-season.md#the-story): its order, weather, talks and Homecoming.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Activities, loadActivityProgress, type ActivityHost, type FireJob } from '../../src/gameplay/activities';
import { activityMap } from '../../src/gameplay/activity-map';
import { defaultHero, sanitizeHero } from '../../src/gameplay/character';
import { fireStoryMissions, loadFireStory } from '../../src/gameplay/fire-story';
import { smokySky } from '../../src/gameplay/graphics';
import { skyAt } from '../../src/gameplay/sky';
import { Fires } from '../../src/gameplay/fires';
import { millValleyLayout } from '../../src/gameplay/fleet';
import type { Homecoming } from '../../src/gameplay/homecoming';
import { Weather } from '../../src/gameplay/weather';
import { wildGround } from '../../src/gameplay/wildfire-map';
import { personModel } from '../../src/world/models';
import { parseMap, type MapJson, type Point } from '../../src/world/map';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const world = parseMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const map = activityMap(world, millValleyLayout(world));
const ground = wildGround(world);
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

class Memory {
  private data = new Map<string, string>();
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
}

/** You, put wherever the story says, with the rain coming down unless `fair`. */
class Season {
  readonly storage = new Memory();
  readonly a = new Activities(map, { storage: this.storage, route: (from, to) => dist(from, to) * 1.3 });
  readonly said: string[] = [];
  readonly cuts: string[] = [];
  readonly home: string[] = [];
  helmets = 0;
  blocked = false;
  fair = false;
  readonly host: ActivityHost;
  constructor() {
    this.a.fires = new Fires();
    this.a.wildGround = ground;
    this.a.fireWeather = () => this.fair;
    const on = (mode: string, at: Point) => {
      this.host.mode = mode;
      Object.assign(this.host.active, { x: at.x, z: at.z });
      this.host.plane = mode === 'cargo' ? {} : undefined;
      this.host.aircraft = mode === 'cargo' ? { model: 'cargo', seaplane: false, seats: 3, airborne: true, afloat: false, y: 400, agl: 250, vx: 80, vz: 0, ramp: 0 } : undefined;
      return true;
    };
    this.host = {
      mode: 'foot',
      time: 0,
      helpless: false,
      car: null,
      plane: undefined,
      active: { x: 0, z: 0, yaw: 0, speed: 0 },
      wind: { x: 2, z: 0 },
      message: (t: string) => void this.said.push(t),
      cut: (t: string) => void this.cuts.push(t),
      placeVehicle: () => false,
      bringHome: (id: string) => void this.home.push(id),
      placeWalker: (at: Point) => void on('foot', at),
      travel: (at: Point) => !this.blocked && on('foot', at),
      startFlight: (id: string, at: Point) => !this.blocked && on(id, at),
      startDrive: (id: string, at: Point) => on(id, at),
      toHold: (at: Point) => on('foot', at),
      giveCrewHelmet: () => void this.helmets++,
    } as unknown as ActivityHost;
  }
  step(seconds: number, dt = 0.1) {
    for (let t = 0; t < seconds - 1e-9; t += dt) {
      this.host.time += dt;
      this.a.step(dt, this.host);
    }
  }
  /** Ends what's running, won or not, as its own tests show it can be. */
  end(won = true) {
    const { a } = this;
    const stars = won ? 2 : 0;
    if (a.danger) a.danger.ended = { won, stars, share: 0.9, mistakes: 0, why: won ? 'done' : 'thin' };
    else if (a.burnover) a.burnover.ended = { won, stars, mistakes: 0, why: won ? 'out' : 'late' } as never;
    else a.fireRun!.ended = { won, stars, said: won ? 'Won!' : 'Lost!', seconds: 5 };
    if (a.burnover && won) a.burnover.boxed ??= { left: 60 } as never;
    this.step(0.1);
  }
  get at() {
    return this.a.progress.fireStory?.step;
  }
}

describe('the order', () => {
  it('each of the eight in turn, in the rain, from wherever the last one left you', () => {
    const s = new Season();
    const jobs: (string | undefined)[] = [];
    expect(s.a.storyMission?.job).toBe('firstSmoke');
    for (const [i, m] of fireStoryMissions.entries()) {
      expect(s.a.startStory(s.host), m.name).toBe(true);
      jobs.push(s.a.running?.kind);
      expect(s.a.runningName()).toBe(m.name);
      const title = s.cuts.at(-1)!;
      expect(title.startsWith(m.when), title).toBe(true);
      s.step(2);
      expect(s.a.running, `${m.name} rained out`).not.toBeNull();
      expect(s.a.storyWeather).toBe(m.job === 'homecoming' ? 'home' : 'dry');
      s.end();
      expect(s.a.running).toBeNull();
      expect(s.a.storyWeather).toBe(m.wait ? 'dry' : m.job === 'homecoming' ? 'home' : null);
      expect(s.at).toBe(i + 1);
      expect(loadActivityProgress(s.storage).fireStory?.step).toBe(i + 1);
      if (!m.after) continue;
      if (m.wait) {
        // The same day: it goes on by itself, as its own test has it.
        s.step(3);
        s.a.progress.fireStory = { ...s.a.progress.fireStory!, step: i + 1 };
        continue;
      }
      s.step(20);
      expect(s.said.at(-2)).toBe(m.after);
      expect(s.said.at(-1)).toBe(`Next: ${fireStoryMissions[i + 1].name} · whenever you’re ready`);
    }
    expect(jobs).toEqual(['firstSmoke', 'redFlag', 'smokejumpers', 'dangerClose', 'burnover', 'backburn', 'radio', 'homecoming']);
    // Homecoming isn't a job for stars; the rest are.
    expect(Object.keys(s.a.progress.fireSeason!)).toHaveLength(7);
    expect(s.a.storyMission).toBeNull();
    // Again, from the first, the helmet kept.
    expect(s.a.startStory(s.host)).toBe(true);
    expect(s.a.progress.fireStory).toEqual({ step: 0, helmet: true });
  }, 60_000);

  it('the same day, it goes straight on: the crew stays, nothing points miles away, and the next is on the same hill', () => {
    for (const [step, next] of [[2, 'dangerClose'], [5, 'radio'], [6, 'homecoming']] as const) {
      const s = new Season();
      s.a.progress.fireStory = { step };
      s.a.startStory(s.host);
      s.step(0.5);
      const center = s.a.scene()!.center;
      Object.assign(s.host.active, { x: center.x + 5, z: center.z });
      s.host.mode = 'foot';
      s.host.aircraft = undefined;
      s.end();
      expect(s.a.running).toBeNull();
      const wait = { text: `Fire Season · ${fireStoryMissions[step].wait}`, target: null, here: true };
      expect(s.a.objective(s.host)).toEqual(wait);
      s.step(8);
      expect(s.a.scene()).not.toBeNull();
      expect(s.a.storyWeather).toBe('dry');
      expect(s.said.at(-1)).toBe(fireStoryMissions[step].after);
      // Out cold, it waits for you.
      (s.host as { helpless: boolean }).helpless = true;
      s.step(10);
      expect(s.a.running).toBeNull();
      (s.host as { helpless: boolean }).helpless = false;
      s.step(0.2);
      expect(s.a.running?.kind).toBe(next);
      expect(s.cuts.at(-1)!.startsWith(`${fireStoryMissions[step + 1].when} · `)).toBe(true);
      const to = s.a.danger ? s.a.danger.site.fire : s.a.scene()!.center;
      if (next !== 'homecoming') expect(dist(to, center)).toBeLessThan(2100);
      expect(s.said.some((t) => /^Next:/.test(t))).toBe(false);
    }
  });

  it('where it can’t cut straight on, it’s left for Continue; and starting anything else calls it off', () => {
    const won = () => {
      const s = new Season();
      s.a.progress.fireStory = { step: 2 };
      s.a.startStory(s.host);
      s.step(0.5);
      s.end();
      return s;
    };
    const s = won();
    s.blocked = true;
    s.step(25);
    expect(s.a.running).toBeNull();
    expect(s.said.at(-1)).toBe('Next: Danger Close · whenever you’re ready');
    // Nor does it leave you with nothing to go on: Y does what Continue does.
    expect(s.a.objective(s.host)).toEqual({ text: 'Fire Season · Next: Danger Close', target: null, here: true });
    expect(s.a.storyWeather).toBeNull();
    const t = won();
    t.fair = true;
    t.a.finishTalk('vega', t.host, true, 4);
    expect(t.a.running?.kind).toBe('redFlag');
    t.step(25);
    expect(t.a.running?.kind).toBe('redFlag');
  });

  it('after a win, what’s next is on the HUD for two minutes, and Y goes on to it; gone once you start something else', () => {
    const won = () => {
      const s = new Season();
      s.a.progress.fireStory = { step: 1 };
      s.a.startStory(s.host);
      expect(s.a.storyOffer).toBeNull();
      s.step(0.5);
      s.end();
      return s;
    };
    const s = won();
    expect(s.a.storyOffer).toEqual({ name: 'Smokejumpers', again: false });
    expect(s.a.objective(s.host)).toEqual({ text: 'Fire Season · Next: Smokejumpers', target: null, here: true });
    s.step(110);
    expect(s.a.goOn(s.host)).toBe(true);
    expect(s.a.running?.kind).toBe('smokejumpers');
    expect(s.a.storyOffer).toBeNull();
    const t = won();
    t.step(121);
    expect(t.a.storyOffer).toBeNull();
    expect(t.a.objective(t.host)).toBeNull();
    expect(t.a.goOn(t.host)).toBe(false);
    const u = won();
    u.fair = true;
    u.a.finishTalk('vega', u.host, true, 4);
    u.a.quit(u.host);
    expect(u.a.storyOffer).toBeNull();
    // Where it can't cut from, it stays, and says so.
    const v = won();
    v.blocked = true;
    expect(v.a.goOn(v.host)).toBe(false);
    expect(v.said.at(-1)).toBe('You can’t go on from here right now');
    expect(v.a.storyOffer).not.toBeNull();
    // Not in winter, nor in the 15 s before it goes straight on.
    const w = won();
    w.a.season = 'winter';
    expect(w.a.storyOffer).toBeNull();
  });

  it('after a loss, Y tries it again, while Delete would', () => {
    const s = new Season();
    s.a.progress.fireStory = { step: 5 };
    s.a.startStory(s.host);
    s.step(0.5);
    s.end(false);
    expect(s.a.storyOffer).toEqual({ name: 'Backburn', again: true });
    expect(s.a.objective(s.host)).toMatchObject({ text: 'Fire Season · Backburn', here: true });
    expect(s.a.goOn(s.host)).toBe(true);
    expect(s.a.running?.kind).toBe('backburn');
    // Not a new day: the same one again.
    expect(s.cuts.at(-1)).toMatch(/^The last ridge · /);
    s.end(false);
    s.step(31);
    expect(s.a.storyOffer).toBeNull();
    expect(s.a.objective(s.host)).toBeNull();
  });

  it('a loss or quitting leaves you on it; Delete and Continue start it over, without the days', () => {
    const s = new Season();
    s.a.progress.fireStory = { step: 3 };
    s.a.startStory(s.host);
    expect(s.cuts.at(-1)).toMatch(/^That afternoon · Over .* · Tanker 122$/);
    s.end(false);
    expect(s.at).toBe(3);
    // Still held, so the rain doesn't stop Delete.
    s.step(5);
    expect(s.a.storyWeather).toBe('dry');
    expect(s.a.canRetry(s.host)).toBe(true);
    expect(s.a.retry(s.host)).toBe(true);
    expect(s.cuts.at(-1)).toMatch(/^Over .* · Tanker 122$/);
    s.step(1);
    s.end();
    expect(s.at).toBe(4);
    s.a.startStory(s.host);
    s.a.quit(s.host);
    s.step(35);
    expect(s.at).toBe(4);
    expect(s.a.storyWeather).toBeNull();
    // A news item doesn't talk over the next mission.
    const n = s.said.length;
    s.a.startStory(s.host);
    s.step(0.1);
    expect(s.said.slice(n).some((t) => /^Next:/.test(t))).toBe(false);
  });

  it('the job on its own counts for stars, not for the story; and waits for a dry day', () => {
    const s = new Season();
    s.a.progress.fireStory = { step: 1 };
    s.fair = true;
    s.a.finishTalk('vega', s.host, true, 4);
    expect(s.a.running?.kind).toBe('redFlag');
    expect(s.a.storyWeather).toBeNull();
    s.end();
    expect(s.at).toBe(1);
    expect(s.a.progress.fireSeason?.redFlag?.runs).toBe(1);
    s.fair = false;
    s.a.finishTalk('vega', s.host, true, 4);
    expect(s.a.running).toBeNull();
  });

  it('not in winter, nor when you can’t go', () => {
    const s = new Season();
    s.a.season = 'winter';
    expect(s.a.startStory(s.host)).toBe(false);
    s.a.season = 'autumn';
    s.blocked = true;
    s.host.mode = 'maluch';
    expect(s.a.startStory(s.host)).toBe(false);
    expect(s.a.running).toBeNull();
    expect(s.a.storyWeather).toBeNull();
    expect(s.a.progress.fireStory).toBeUndefined();
  });

  it('a bad save is put right', () => {
    expect(loadFireStory({ step: 3, helmet: true, painted: 'yes' })).toEqual({ step: 3, helmet: true });
    for (const bad of [null, 4, {}, { step: -1 }, { step: 9 }, { step: 1.5 }]) expect(loadFireStory(bad)).toBeUndefined();
  });
});

describe('by talking', () => {
  it('whoever’s next brings it up first, and their usual jobs still work', () => {
    const s = new Season();
    s.fair = true;
    const plain = s.a.conversation('vega', 'Sam');
    // Not before it's begun.
    expect(s.a.conversation('hollis', 'Sam')[0].choices).toBeUndefined();
    s.a.progress.fireStory = { step: 2 };
    const lines = s.a.conversation('vega', 'Sam');
    expect(lines).toHaveLength(plain.length + 1);
    expect(lines[0].text).toBe(fireStoryMissions[2].pitch);
    expect(lines[0].choices?.map((c) => c.next)).toEqual([lines.length, 1]);
    // Every choice leads where it did.
    expect(lines[1].choices?.map((c) => c.next)).toEqual(plain[0].choices?.map((c) => c.next + 1));
    s.a.finishTalk('vega', s.host, true, 5);
    expect(s.a.running?.kind).toBe('redFlag');
    s.a.quit(s.host);
    s.a.conversation('vega', 'Sam');
    s.a.finishTalk('vega', s.host, false, 0);
    expect(s.a.running?.kind).toBe('smokejumpers');
    expect(s.a.storyWeather).toBe('dry');
    // Hollis has nothing for the story meanwhile.
    s.a.quit(s.host);
    expect(s.a.conversation('hollis', 'Sam')[0].text).not.toBe(fireStoryMissions[2].pitch);
    // Closed early, nothing starts.
    s.a.conversation('vega', 'Sam');
    s.a.finishTalk('vega', s.host, false, -1);
    expect(s.a.running).toBeNull();
  });
});

describe('the weather', () => {
  it('held dry, it’s breezy with no rain, fog or thunder; breaking, fog in summer and rain in autumn; neither in winter', () => {
    for (const season of ['summer', 'autumn'] as const)
      for (const setting of ['stormy', 'thunder', 'foggy'] as const) {
        const w = new Weather(3);
        Object.assign(w, { season, setting, dry: 1 });
        w.update(5);
        expect([w.kind, w.rain, w.fog, w.thunder, w.haze]).toEqual(['breezy', 0, 0, 0, 0]);
        w.breaking = 1;
        w.update(5);
        if (season === 'summer') expect([w.fog, w.rain, w.fogHours(18)]).toEqual([1, 0, 1]);
        else expect(w.rain).toBeCloseTo(0.5);
      }
    const w = new Weather(3);
    Object.assign(w, { season: 'winter', setting: 'stormy', dry: 1, breaking: 1 });
    const plain = new Weather(3);
    Object.assign(plain, { season: 'winter', setting: 'stormy' });
    w.update(5);
    plain.update(5);
    expect([w.kind, w.snow, w.hail, w.rain, w.fog]).toEqual([plain.kind, plain.snow, plain.hail, plain.rain, plain.fog]);
  });
  it('the smoke turns the daylight orange from Burnover on, and leaves the night alone', () => {
    const s = new Season();
    const smoke: Partial<Record<FireJob, number>> = {};
    for (const [step, m] of fireStoryMissions.entries()) {
      s.a.progress.fireStory = { step };
      s.a.startStory(s.host);
      if (s.a.storySmoke) smoke[m.job] = s.a.storySmoke;
      s.a.quit(s.host);
    }
    expect(Object.keys(smoke)).toEqual(['burnover', 'backburn', 'radio']);
    const noon = skyAt(13),
      night = skyAt(1);
    const orange = smokySky(noon, 1);
    expect(orange.horizon[0] / orange.horizon[2]).toBeGreaterThan(1.5 * (noon.horizon[0] / noon.horizon[2]));
    expect(orange.sunIntensity).toBeLessThan(noon.sunIntensity);
    expect(smokySky(night, 1)).toBe(night);
  });
});

describe('Homecoming', () => {
  const site = map.homecoming()!;
  it('the crew stands on clear ground in the square, off the road, a few steps from where you arrive', () => {
    expect(site.crew).toHaveLength(8);
    site.crew.forEach((p, i) => {
      const y = world.ground(p.x, p.z, 1e4).y;
      expect(world.solid(p.x, p.z, 0.4, y + 0.2, y + 1.8)).toBeFalsy();
      expect(world.roadAt(p.x, p.z)).toBeFalsy();
      expect(dist(p, site.start)).toBeLessThan(50);
      expect(dist(p, site.crew[0])).toBeLessThan(14);
      for (const q of site.crew.slice(i + 1)) expect(dist(p, q)).toBeGreaterThan(1.1);
    });
  });
  it('walking up to Teo, they say their piece, and the helmet’s yours', () => {
    for (const painted of [false, true]) {
      const s = new Season();
      s.a.progress.fireStory = { step: 7, ...(painted ? { painted } : {}) };
      s.a.startStory(s.host);
      expect(s.cuts).toEqual(['A week later · Lytton Square']);
      s.step(10);
      expect(s.a.objective(s.host)).toMatchObject({ text: 'Homecoming · Go and see Teo', target: { label: 'Teo' } });
      expect(s.a.breaking).toBeCloseTo(0.4);
      expect((s.a.fireRun as Homecoming).scene().crew).toHaveLength(8);
      expect(s.helmets).toBe(0);
      Object.assign(s.host.active, { x: site.crew[0].x + 2, z: site.crew[0].z });
      s.step(20);
      expect(s.helmets).toBe(1);
      expect(s.a.scene()).toMatchObject({ cheer: true });
      s.step(10);
      expect(s.said.some((t) => (painted ? /^Marlow:.*red/ : /^Pike:.*disappointed/).test(t))).toBe(true);
      expect(s.said.at(-1)).toMatch(/Fire Season, finished!/);
      expect(s.a.progress.fireStory).toMatchObject({ step: 8, helmet: true });
      // Nobody's gone, nor the weather, till you leave them; they turn to you as you go by.
      Object.assign(s.host.active, { x: site.crew[0].x + 20, z: site.crew[0].z });
      s.step(30);
      const { crew, cheer } = s.a.scene()!;
      expect(cheer).toBe(false);
      expect(crew.filter(Boolean)).toHaveLength(8);
      for (const c of crew) expect(Math.cos(c!.yaw - Math.atan2(-(s.host.active.x - c!.x), -(s.host.active.z - c!.z)))).toBeCloseTo(1);
      expect([s.a.storyWeather, s.a.breaking, s.a.objective(s.host)]).toEqual(['home', 1, null]);
      expect([s.a.heldHour(20, true), s.a.heldHour(20, false)]).toEqual([18.8, null]);
      s.host.active.x += 400;
      s.step(0.1);
      expect([s.a.scene(), s.a.storyWeather]).toEqual([null, null]);
      // Nothing to start over.
      expect(s.a.canRetry(s.host)).toBe(false);
    }
  });
  it('walking off ends it, to come back to', () => {
    const s = new Season();
    s.a.progress.fireStory = { step: 7 };
    s.a.startStory(s.host);
    s.host.active.x += 200;
    s.step(1);
    expect(s.a.running).toBeNull();
    expect(s.at).toBe(7);
  });
  it('the helmet: yellow, in place of a hat, and kept with your look', () => {
    const look = { ...defaultHero.look, helmet: 'crew' as const };
    expect(sanitizeHero({ ...defaultHero, look }).look.helmet).toBe('crew');
    const positions = (l: typeof defaultHero.look) => personModel(l).parts.head.mesh.positions;
    expect(positions(look)).not.toEqual(positions(defaultHero.look));
    expect(positions(look)).not.toEqual(positions({ ...look, helmet: 'army' }));
    for (const v of positions(look)) expect(Number.isFinite(v)).toBe(true);
  });
});
