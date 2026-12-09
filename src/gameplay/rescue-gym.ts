// Fire at Redwood High (specs/57-rescues.md#wolfclaw--clawing-and-healing): the gym has caught fire
// after practice, and four students are shut in behind jammed fire doors along its side. Two claw
// slashes tear a door open, and its student runs out to the playing field. The fire moves along
// the gym from one end, past a door every 25 s; a student still inside when it gets to their door
// is brought out by the firefighters, as not saved. Standing in the flames hurts.
import type { Simulation, Target } from './simulation';
import type { GymSite } from './rescue-sites';
import type { RescueScene, ScenePerson, SceneProp } from './rescue-runner';

export const gymRules = {
  rescueTime: 100,
  /** Slashes to tear a door open; slashes closer together than `again` s are one swing. */
  slashes: 2,
  again: 0.2,
  /** The fire reaches each door in turn, this many seconds apart. */
  every: 25,
  /** The students run out at this pace, m/s. */
  run: 3,
  /** The flames at a burnt door hurt this much a second within `reach` m. */
  burn: 8,
  reach: 2.5,
};

type DoorState = 'shut' | 'open' | 'lost';

export interface FireDoor {
  state: DoorState;
  slashes: number;
  lastSlash: number;
  /** Its student, once out: where they are and whether they've reached the field. */
  student: { x: number; z: number; yaw: number; out: boolean } | null;
}

export class GymScene implements RescueScene {
  readonly total: number;
  readonly rescueTime = gymRules.rescueTime;
  readonly center;
  readonly landing;
  slips = 0;
  readonly doors: FireDoor[];
  private clock = -1;
  private time = 0;
  /** Doors the fire has reached. */
  private burnt = 0;

  constructor(private readonly site: GymSite) {
    this.center = site.center;
    this.landing = site.landing;
    this.doors = site.doors.map(() => ({ state: 'shut', slashes: 0, lastSlash: -Infinity, student: null }));
    this.total = this.doors.length;
  }

  saved() {
    return this.doors.filter((d) => d.student?.out).length;
  }

  over() {
    return this.doors.every((d) => d.state === 'lost' || d.student?.out);
  }

  begin() {
    this.clock = 0;
  }

  step(dt: number, sim: Simulation, say: (text: string) => void) {
    this.time += dt;
    if (this.clock < 0) return;
    this.clock += dt;
    while (this.burnt < this.doors.length && this.clock >= gymRules.every * (this.burnt + 1)) {
      const d = this.doors[this.burnt];
      if (d.state === 'shut') {
        d.state = 'lost';
        say('The fire’s reached a door. The firefighters will bring that student out.');
      }
      this.burnt++;
    }
    const w = sim.walker;
    if (sim.mode === 'foot' && this.site.doors.slice(0, this.burnt).some((p) => Math.hypot(p.x - w.x, p.z - w.z) < gymRules.reach)) sim.hurt(gymRules.burn * dt, true);
    const field = this.site.field;
    for (const d of this.doors) {
      const s = d.student;
      if (!s || s.out) continue;
      const dist = Math.hypot(field.x - s.x, field.z - s.z);
      if (dist < 3) {
        s.out = true;
        sim.message(`Out on the field! ${this.saved()} of ${this.total}`, 2.5);
        continue;
      }
      const k = Math.min(1, (gymRules.run * dt) / dist);
      s.yaw = Math.atan2(-(field.x - s.x), -(field.z - s.z));
      s.x += (field.x - s.x) * k;
      s.z += (field.z - s.z) * k;
    }
  }

  targets(x: number, z: number, range: number): Target[] {
    const out: Target[] = [];
    for (const [i, d] of this.doors.entries()) {
      const p = this.site.doors[i];
      if (d.state !== 'shut' || Math.hypot(p.x - x, p.z - z) > range + 1) continue;
      out.push({
        kind: 'vehicle',
        x: p.x,
        z: p.z,
        y0: p.y,
        y1: p.y + 2.2,
        radius: 0.9,
        hit: (_damage, _push, _point, _melee, weapon) => {
          if (weapon !== 'claws' || d.state !== 'shut' || this.time - d.lastSlash < gymRules.again) return;
          d.lastSlash = this.time;
          d.slashes++;
          if (d.slashes >= gymRules.slashes) {
            d.state = 'open';
            d.student = { x: p.x + p.out.x * 0.8, z: p.z + p.out.z * 0.8, yaw: Math.atan2(-p.out.x, -p.out.z), out: false };
          }
        },
      });
    }
    return out;
  }

  timeUp(_sim: Simulation, say: (text: string) => void) {
    let n = 0;
    for (const d of this.doors)
      if (d.state === 'shut') {
        d.state = 'lost';
        n++;
      } else if (d.student && !d.student.out) d.student.out = true;
    if (n) say(`The firefighters are bringing out the last ${n === 1 ? 'student' : `${n} students`}.`);
  }

  action() {
    return null;
  }

  objective(sim: Simulation) {
    const w = sim.walker;
    const shut = this.site.doors.filter((_, i) => this.doors[i].state === 'shut');
    const next = shut.reduce((a, b) => (Math.hypot(b.x - w.x, b.z - w.z) < Math.hypot(a.x - w.x, a.z - w.z) ? b : a), shut[0] ?? this.site.doors[0]);
    return { text: `Claw the jammed fire doors open: ${shut.length} shut`, target: { x: next.x, z: next.z, label: 'Door' } };
  }

  stop() {}

  people(sim: Simulation): ScenePerson[] {
    const out: ScenePerson[] = [];
    for (const [i, d] of this.doors.entries()) {
      const s = d.student;
      if (!s) continue;
      out.push({ key: `student${i}`, x: s.x, y: sim.world.ground(s.x, s.z, 1e4).y, z: s.z, yaw: s.yaw, pose: s.out ? 'stand' : 'walk', wave: s.out, look: 'student', speed: s.out ? 0 : gymRules.run });
    }
    return out;
  }

  props(): SceneProp[] {
    const out: SceneProp[] = [];
    for (const [i, p] of this.site.doors.entries()) {
      const d = this.doors[i];
      out.push({ key: `door${i}`, kind: 'door', x: p.x, y: p.y, z: p.z, yaw: Math.atan2(-p.out.x, -p.out.z), size: d.state === 'open' ? 0 : 1 });
      // The flames on the roof above each door the fire has reached.
      if (i < this.burnt) out.push({ key: `fire${i}`, kind: 'fire', x: p.x - p.out.x * 4, y: this.site.top, z: p.z - p.out.z * 4, yaw: 0, size: 3 });
    }
    // Its first flames, at the far end, from the start.
    if (this.burnt === 0) {
      const p = this.site.doors[0];
      out.push({ key: 'fireStart', kind: 'fire', x: p.x - p.out.x * 6, y: this.site.top, z: p.z - p.out.z * 6, yaw: 0, size: 2.5 });
    }
    return out;
  }

  shaking() {
    return 0;
  }

  cars() {
    return [];
  }
}
