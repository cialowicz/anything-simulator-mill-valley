// Homecoming, the end of Fire Season (specs/63-fire-season.md#the-story): the crew back in Lytton
// Square, the weather breaking, and the helmet.
import type { MillValley, Point } from '../world/map';
import type { ActivityHost } from './activities';
import { crewNames, type Dropper, type DropScene } from './danger-close';
import { fireRunRules, type FireObjective, type FireRun, type FireRunEnd } from './fire-run';
import { fireStoryRules } from './fire-story';
import { clearSpot } from './story-map';

export interface HomecomingSite {
  /** Where you stand, facing them. */
  start: Point & { yaw: number };
  /** By their place in `crewNames`: Teo first. */
  crew: (Point & { yaw: number })[];
}

/** The crew gathered on clear ground by Lytton Square, Teo in front, a little way from where you arrive downtown; null without room. */
export function homecomingSite(world: MillValley, arrival: (Point & { yaw: number }) | null): HomecomingSite | null {
  if (!arrival) return null;
  const { terrain } = world;
  // Off the road, and away from whoever stands by the arrival (Mayor Rosa).
  const ok = (q: Point) => Math.hypot(q.x - arrival.x, q.z - arrival.z) >= 11;
  const taken: (Point & { r: number })[] = [];
  const teo = clearSpot(world, arrival, taken, { min: 12, max: 40, ok });
  if (!teo) return null;
  const away = Math.atan2(teo.x - arrival.x, teo.z - arrival.z);
  const crew: HomecomingSite['crew'] = [];
  for (let i = 0; i < crewNames.length; i++) {
    // The rest in a loose arc behind Teo.
    const a = away + ((i - 4) / 4) * 1.5;
    const want = i ? { x: teo.x + Math.sin(a) * 2.6, z: teo.z + Math.cos(a) * 2.6 } : teo;
    const level = (q: Point) => ok(q) && Math.abs(terrain.heightAt(q.x, q.z) - terrain.heightAt(teo.x, teo.z)) < 1.5;
    const p = i ? clearSpot(world, want, taken, { min: 0, max: 9, ok: level }) : teo;
    if (!p) return null;
    taken.push({ ...p, r: 1.2 });
    crew.push({ ...p, yaw: Math.atan2(p.x - arrival.x, p.z - arrival.z) });
  }
  return { start: { x: arrival.x, z: arrival.z, yaw: Math.atan2(-(teo.x - arrival.x), -(teo.z - arrival.z)) }, crew };
}

/** The last of it: the crew in Lytton Square, the weather breaking, and the helmet. */
export class Homecoming implements FireRun {
  readonly name = 'Homecoming';
  readonly tanker = false;
  ended: FireRunEnd | null = null;
  private time = 0;
  /** Since you came up to Teo, s; null before. */
  private met: number | null = null;
  private line = -1;
  /** Since the helmet, s; null before. */
  private given: number | null = null;
  private readonly crew: DropScene['crew'];

  constructor(
    readonly site: HomecomingSite,
    private readonly autumn: boolean,
    private readonly painted: boolean,
    private readonly say: (text: string, seconds?: number) => void,
  ) {
    this.crew = crewNames.map((name, i) => ({ name, ...site.crew[i], speed: 0, goal: site.crew[i], down: 0, painted: false }));
  }

  /** How far the weather's broken, 0–1. */
  get breaking() {
    return Math.min(1, this.time / fireStoryRules.breaks);
  }

  /** What's said, and for how long. */
  private get lines(): [string, number][] {
    return [
      [this.autumn ? 'Teo: There’s our rookie. Feel that? Rain. I’d forgotten what it smells like.' : 'Teo: There’s our rookie. Look at that fog come in. Prettiest thing I’ve seen all month.', 6],
      ['Teo: Eight of us went up that mountain. Nine came down. That doesn’t happen unless somebody’s looking out for us.', 7],
      [this.painted ? 'Marlow: I’m still finding red behind my ears, by the way.' : 'Pike: And not a drop of red on any of us. I’m almost disappointed.', 5],
      ['Teo: So this is from all of us. It’s scuffed, it smells of smoke, and it’s yours. Put it on.', 6],
    ];
  }

  step(dt: number, _plane: Dropper | null, _wind: Point, host: ActivityHost) {
    if (this.ended) return;
    if (this.time === 0) this.say('It’s over. The crew’s here, and they’re looking for you.', 5);
    this.time += dt;
    this.face(dt, host);
    if (this.met === null) {
      const you = host.active;
      if (Math.hypot(you.x - this.site.start.x, you.z - this.site.start.z) > fireStoryRules.left) {
        this.ended = { won: false, stars: 0, said: 'The crew will be in the square, whenever you’re ready.', seconds: 5 };
        return;
      }
      const teo = this.site.crew[0];
      if (host.mode === 'foot' && !host.helpless && Math.hypot(you.x - teo.x, you.z - teo.z) <= fireStoryRules.hello) this.met = 0;
      return;
    }
    let until = 0;
    const lines = this.lines;
    for (let i = 0; i < lines.length; i++) {
      if (this.met >= until && i > this.line) {
        this.line = i;
        this.say(...lines[i]);
        if (i === lines.length - 1) {
          host.giveCrewHelmet?.();
          this.given = 0;
        }
      }
      until += lines[i][1];
    }
    this.met += dt;
    if (this.met >= until) this.ended = { won: true, stars: 0, said: 'Fire Season, finished! Your crew helmet’s in the menu: You, then your character.', seconds: 8 };
  }

  objective(): FireObjective {
    const teo = this.site.crew[0];
    if (this.met !== null) return { text: 'Homecoming', target: null, here: true };
    return { text: 'Homecoming · Go and see Teo', target: { x: teo.x, z: teo.z, label: 'Teo' } };
  }

  wildfires() {
    return [];
  }

  hour(sunset: number) {
    return sunset - fireStoryRules.before;
  }

  quiet() {
    return { x: this.site.start.x, z: this.site.start.z, radius: 200 };
  }

  /** Once you've come up to them, they turn to you as you go by. */
  private face(dt: number, host: ActivityHost) {
    if (this.given !== null) this.given += dt;
    if (this.met === null) return;
    const you = host.active;
    for (const c of this.crew) if (c) c.yaw = Math.atan2(-(you.x - c.x), -(you.z - c.z));
  }

  /** They're in no hurry. */
  linger(dt: number, host: ActivityHost) {
    this.time += dt;
    this.face(dt, host);
    return Math.hypot(host.active.x - this.site.crew[0].x, host.active.z - this.site.crew[0].z) < fireRunRules.linger;
  }

  scene(): DropScene {
    return { center: this.site.crew[0], crew: this.crew, clear: () => true, unmarked: true, wave: this.met === null, cheer: this.given !== null && this.given < fireStoryRules.cheer, shelter: false, panels: [], smoke: [] };
  }

  stop() {}
}
