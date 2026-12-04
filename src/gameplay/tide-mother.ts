// The Tide Mother, the second act's finale (specs/49-the-tide-things.md#the-tide-mother): she
// rises off Sausalito with glowing barnacles to pop, swims up the bay to fight again, and makes a
// last stand off the Mill Valley shore; her brood comes for whoever is near, and Pilot Frank
// strafes from the air. Run by the story's world: on the device alone, on the server for a party.
import type { Monster, Monsters } from './monsters';
import type { Place, Progress } from './story';
import type { StoryWorldEvent } from './story-world';

export const motherRules = {
  /** She's out while anyone is this close to where she is, m, and goes back under with nobody within `gone`. */
  appear: 1500,
  gone: 2500,
  /** How fast she swims from one stage's spot to the next, m/s: a little under the Sea Pickle's best, so she's easy to follow. */
  speed: 15,
  /** How fast she turns to face someone while she stands, rad/s. */
  turn: 0.4,
  /** Her health in the last stand (the kind's). */
  health: 2000,
  /** How far below the surface her middle sits, m (she rises about 15 m out of the water). */
  sink: 1,
  /** The barnacles on her sides: how many, how far out from her middle, and how high over the water, m. */
  barnacles: { count: 4, ring: 7.6, low: 3.5, high: 7.5 },
  /** Her brood: for anyone this close to her (m), `per` every `every` s, `most` at once, `ring` m out. */
  brood: { near: 250, every: 6, per: 2, most: 6, ring: [40, 60] as [number, number] },
  /** Frank's strafing runs: every so often (s), with anyone this close to her (m), for this much damage; his circle over her. */
  frank: { every: 20, near: 600, damage: 60, height: 120, circle: 250 },
};

/** Where she's fought: the three stages' spots, the swims between them (each from one spot to the next), and the shore by the last. */
export interface MotherMap {
  spots: Place[];
  paths: Place[][];
  shore: Place & { yaw: number };
}

/** How she stands, for the objective and the devices: the stage (1–3), where, barnacles left, health (0–100), and whether she's swimming. */
export interface MotherView {
  stage: 1 | 2 | 3;
  x: number;
  z: number;
  barnacles: number;
  health: number;
  swimming: boolean;
}

export const motherLines = {
  rise: 'The Tide Mother rises off Sausalito! Shoot her glowing barnacles!',
  left: (n: number) => `Barnacles left · ${n}`,
  dive: ["She's diving! After her, up the bay!", "She's heading for Mill Valley! Stop her at the shore!"],
  brood: 'Her brood is coming! Watch the water!',
  strafe: '📻 Pilot Frank: Strafing run! Keep your heads down!',
  done: "The Tide Mother sinks beneath the bay for good! Everyone's gathering at Lytton Square.",
};

const tags = { mother: 'tide:mother', barnacle: 'tide:barnacle', brood: 'tide:brood', fled: 'tide:fled' };

export class TideMother {
  private mother: Monster | null = null;
  /** Stages won here, before the saved progress catches up. */
  private won = 0;
  /** Swimming to the next spot: the path, and how far along it, m. */
  private swim: { path: Place[]; along: number } | null = null;
  private barnaclesLeft = 0;
  private broodTimer = 0;
  private broodTurn = 0;
  private broodSaid = false;
  private frankTimer = motherRules.frank.every;

  constructor(
    private readonly map: MotherMap,
    private readonly monsters: Monsters,
  ) {}

  /** The stage she's in now. */
  private get stage(): 1 | 2 | 3 {
    return Math.min(3, this.won + 1) as 1 | 2 | 3;
  }

  view(): MotherView | null {
    const m = this.mother;
    if (!m) return null;
    return {
      stage: this.stage,
      x: m.x,
      z: m.z,
      barnacles: this.standing().length,
      health: Math.max(0, Math.round((m.health / motherRules.health) * 100)),
      swimming: this.swim !== null,
    };
  }

  /** On The Tide Mother. */
  step(dt: number, players: readonly Place[], near: (p: Place, r: number) => boolean, progress: Progress, out: StoryWorldEvent[]) {
    if (!progress.rallied || !this.map.spots.length) return this.end();
    this.won = Math.max(this.won, Math.min(2, progress.tide ?? 0));
    const water = this.monsters.waterLevel;
    let m = this.mother;
    if (m && !this.monsters.monsters.includes(m)) m = this.mother = null;
    if (!m) {
      const at = this.map.spots[this.won];
      if (!near(at, motherRules.appear)) return;
      [m] = this.monsters.addGroup('mother', at.x, at.z, 1);
      m.tag = tags.mother;
      m.y = water - motherRules.sink;
      m.yaw = 0;
      this.mother = m;
      this.swim = null;
      this.broodTimer = 0;
      this.frankTimer = motherRules.frank.every;
      if (this.stage < 3) this.growBarnacles();
      if (this.won === 0) out.push({ news: motherLines.rise });
    } else if (!near(m, motherRules.gone)) return this.end();

    if (this.stage === 3 && !this.swim) {
      m.armor = 1;
      if (m.state === 'defeated') {
        this.flee();
        this.mother = null;
        out.push({ news: motherLines.done, advance: 'homecoming' });
        return;
      }
    } else {
      // Barnacles standing, or swimming: she shrugs off every hit.
      m.armor = 0;
      m.health = motherRules.health;
      if (m.state !== 'defeated') m.state = 'wander';
    }

    if (this.swim) this.swimOn(dt, m);
    else this.face(dt, m, players);
    if (!this.swim && this.stage < 3) {
      const left = this.standing().length;
      if (left < this.barnaclesLeft && left > 0) out.push({ news: motherLines.left(left) });
      this.barnaclesLeft = left;
      if (left === 0) {
        this.won++;
        out.push({ news: motherLines.dive[this.won - 1], stage: this.won });
        this.monsters.removeTagged(tags.barnacle);
        this.swim = { path: this.map.paths[this.won - 1] ?? [m, this.map.spots[this.won]], along: 0 };
      }
    }
    this.sendBrood(dt, near, m, out);
    this.strafe(dt, near, m, out);
  }

  /** Standing to fight, she turns slowly to face whoever is nearest (her barnacles turn with her). */
  private face(dt: number, m: Monster, players: readonly Place[]) {
    let best: Place | null = null;
    for (const p of players) if (!best || Math.hypot(p.x - m.x, p.z - m.z) < Math.hypot(best.x - m.x, best.z - m.z)) best = p;
    if (!best || Math.hypot(best.x - m.x, best.z - m.z) < 1) return;
    const want = Math.atan2(-(best.x - m.x), -(best.z - m.z));
    const turn = Math.atan2(Math.sin(want - m.yaw), Math.cos(want - m.yaw));
    const by = Math.max(-motherRules.turn * dt, Math.min(motherRules.turn * dt, turn));
    if (!by) return;
    m.yaw += by;
    for (const b of this.standing()) {
      const dx = b.x - m.x,
        dz = b.z - m.z;
      // Turning by `by` about y: (x, z) → (x cos + z sin, −x sin + z cos), as yaw turns −z toward −x.
      b.x = m.x + dx * Math.cos(by) + dz * Math.sin(by);
      b.z = m.z - dx * Math.sin(by) + dz * Math.cos(by);
    }
  }

  /** The barnacles still standing. */
  private standing() {
    return this.monsters.monsters.filter((q) => q.tag === tags.barnacle && q.state !== 'defeated');
  }

  private growBarnacles() {
    const m = this.mother!;
    const { count, ring, low, high } = motherRules.barnacles;
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2 + 0.4;
      const [b] = this.monsters.addGroup('barnacle', m.x + Math.cos(a) * ring, m.z + Math.sin(a) * ring, 1);
      b.tag = tags.barnacle;
      b.y = this.monsters.waterLevel + low + ((high - low) * k) / Math.max(1, count - 1);
    }
    this.barnaclesLeft = count;
  }

  /** On along the swim to the next spot; there, she turns to fight. */
  private swimOn(dt: number, m: Monster) {
    const s = this.swim!;
    s.along += motherRules.speed * dt;
    let left = s.along;
    for (let k = 1; k < s.path.length; k++) {
      const a = s.path[k - 1],
        b = s.path[k];
      const leg = Math.hypot(b.x - a.x, b.z - a.z);
      if (left <= leg) {
        const t = leg > 0 ? left / leg : 1;
        m.x = a.x + (b.x - a.x) * t;
        m.z = a.z + (b.z - a.z) * t;
        m.yaw = Math.atan2(-(b.x - a.x), -(b.z - a.z));
        return;
      }
      left -= leg;
    }
    const end = s.path[s.path.length - 1];
    m.x = end.x;
    m.z = end.z;
    this.swim = null;
    if (this.stage < 3) this.growBarnacles();
  }

  /** Her brood comes up round her for whoever is near: swimmers, and scuttlers too in the last stand. */
  private sendBrood(dt: number, near: (p: Place, r: number) => boolean, m: Monster, out: StoryWorldEvent[]) {
    const r = motherRules.brood;
    if (!near(m, r.near)) return;
    this.broodTimer -= dt;
    if (this.broodTimer > 1e-9) return;
    this.broodTimer = r.every;
    const live = this.monsters.monsters.filter((q) => q.tag === tags.brood && q.state !== 'defeated').length;
    const n = Math.min(r.per, r.most - live);
    if (n <= 0) return;
    const kind = this.stage === 3 && this.broodTurn % 2 === 1 ? 'scuttler' : 'swimmer';
    let made = 0;
    for (let k = 0; k < 24 && made < n; k++) {
      const a = this.broodTurn * 2.4 + k * 0.9;
      const d = r.ring[0] + ((this.broodTurn * 7 + k * 3) % 10) * ((r.ring[1] - r.ring[0]) / 10);
      const x = m.x + Math.cos(a) * d,
        z = m.z + Math.sin(a) * d;
      if (!this.monsters.isWater(x, z)) continue;
      const [q] = this.monsters.addGroup(kind, x, z, 1);
      q.tag = tags.brood;
      q.state = 'chase';
      made++;
    }
    this.broodTurn++;
    if (made && !this.broodSaid) {
      this.broodSaid = true;
      out.push({ news: motherLines.brood });
    }
  }

  /** Frank's strafing run: a barnacle standing, or her in the last stand. */
  private strafe(dt: number, near: (p: Place, r: number) => boolean, m: Monster, out: StoryWorldEvent[]) {
    const f = motherRules.frank;
    this.frankTimer -= dt;
    if (this.frankTimer > 1e-9) return;
    if (!near(m, f.near) || this.swim) {
      this.frankTimer = 0;
      return;
    }
    this.frankTimer = f.every;
    const target = this.stage < 3 ? this.standing()[0] : m;
    if (!target) return;
    this.monsters.hit(target, f.damage, { x: 0, z: 0 }, false);
    out.push({ news: motherLines.strafe });
  }

  /** She's beaten: her brood flees back to sea and fades. */
  private flee() {
    this.monsters.removeTagged(tags.barnacle);
    for (const q of this.monsters.monsters)
      if (q.tag === tags.brood && q.state !== 'defeated') {
        q.tag = tags.fled;
        q.state = 'defeated';
        q.timer = 1.5;
      }
  }

  /** Back under: she and hers go, until someone comes near again. */
  end() {
    this.monsters.removeTagged(tags.mother);
    this.monsters.removeTagged(tags.barnacle);
    this.monsters.removeTagged(tags.brood);
    this.mother = null;
    this.swim = null;
    this.broodSaid = false;
  }

  reset() {
    this.end();
    this.monsters.removeTagged(tags.fled);
    this.won = 0;
    this.broodTurn = 0;
  }
}
