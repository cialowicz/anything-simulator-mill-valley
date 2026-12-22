// A single race director for local sprints, practice and the shared town.
import { specs, formulaPaints as paints } from './vehicles';
import { aeroLoad, tireHeat } from '../physics/car';
import { contact, passingLane, type Impact, type Traffic } from './formula-contact';
import type { PracticeGhost } from './formula-ghost';
import { barrier, lineMarks, runoff, widthAt, type Profile } from '../world/ridge-profile';

export const formulaSpec = specs.formula;
export { paints };
export function storedPaint(s: string | null) {
  return s && /^[0-5]$/.test(s) ? Number(s) : 0;
}

export function numbers(ids: number[]) {
  const defaults = ids.map((i) => paints[i].number);
  let next = 1;
  return defaults.map((n, i) => {
    if (defaults.indexOf(n) === i) return n;
    while (defaults.includes(next)) next++;
    return next++;
  });
}

export type Pace = 'Practice' | 'Rookie' | 'Club' | 'Pro';
export interface Location {
  x: number;
  y: number;
  z: number;
  yaw: number;
}
export interface Driver extends Location {
  id: string;
  paint: number;
  number: number;
  ai: boolean;
  slot: number;
  speed: number;
  heat: number;
  lap: number;
  gate: number;
  clean: boolean;
  missed: boolean;
  since: number;
  last: number;
  best: number;
  finish: number;
  out: boolean;
  progress: number;
  reset: number;
  protected?: boolean;
  impacts?: Impact[];
}
export interface Grid {
  host: string;
  start: number | null;
  drivers: Driver[];
  pace: Pace;
}
export function order(grid: Grid) {
  return grid.drivers
    .slice()
    .sort(
      (a, b) =>
        Number(a.out) - Number(b.out) ||
        (a.finish || Infinity) - (b.finish || Infinity) ||
        (a.finish ? 0 : b.progress - a.progress) ||
        a.slot - b.slot,
    );
}

const line = 643,
  count = 64,
  edgeAllowance = 1.6;
/** Faster than any Formula 88 goes, even downhill, m/s: how far a car could have come between two updates. */
const fastest = 106;
/** The most ground that updates held up on the network can make up, s: as long as a silent driver counts as there. */
const heldUp = 3;
export function gridSpot(lap: Profile, slot: number) {
  return lap.at(634 - slot * 9, slot % 2 ? -3.6 : 3.6);
}
export function garage(lap: Profile) {
  const p = lap.at(505, 26);
  return { ...p, yaw: p.yaw + Math.PI / 2 };
}
export function recovery(lap: Profile, d: Driver, practice: boolean) {
  return d.lap ? lap.at(line + (d.gate * lap.length) / count) : practice ? garage(lap) : gridSpot(lap, d.slot);
}

// The simplified driver has no wheel simulation. Calibrate its net pull against
// a full-throttle Formula 88, including the traction lost at the driven axle.
const engine: { launch?: number; physical?: { launch?: number } } = formulaSpec;
const warmLaunch = engine.launch ?? 1;
const coldLaunch = engine.physical?.launch ?? warmLaunch;
const rivals = {
  Rookie: { reaction: 0.4, throttle: 0.84, pace: 0.64 },
  Club: { reaction: 0.26, throttle: 0.95, pace: 0.78 },
  Pro: { reaction: 0.15, throttle: 1, pace: 0.93 },
};

interface Trace {
  previous: Location;
  vx: number;
  vz: number;
  overlap: boolean;
  stale: boolean;
  at: number;
  missing?: number;
  /** Ground the car could have covered but hasn't yet, m: what late updates may still make up. */
  spare: number;
  s: number;
  offset: number;
  lateral: number;
}

/** The garage can stay open as another driver creates or starts a grid. */
export function gridOffer(fresh: boolean, grid?: Grid) {
  if (!fresh) return { enabled: false, label: 'Waiting for LAN town' };
  if (grid?.start === null && grid.drivers.length < 12)
    return { enabled: true, label: 'Join grid · ' + grid.drivers.length + ' ready' };
  if (grid && (grid.start === null || grid.drivers.some(d => !d.ai && !d.out && !d.finish)))
    return { enabled: false, label: 'Grid locked' };
  return { enabled: true, label: 'Open a grid' };
}

export class FormulaRace {
  readonly state: Grid;
  private traces = new Map<Driver, Trace>();
  private time = 0;
  private sequence = 0;
  private readonly lastHit = new Map<number, number>();
  private gates;
  private curve;
  constructor(
    readonly lap: Profile,
    pace: Pace,
    readonly ghost?: PracticeGhost,
  ) {
    this.state = { host: '', start: null, drivers: [], pace };
    this.gates = Array.from({ length: count }, (_, i) => {
      const s = line + (i * lap.length) / count,
        p = lap.at(s);
      const station = s % lap.length;
      const width = widthAt(station);
      const clean = width + edgeAllowance;
      // The two sides can have very different gravel beds. At a pit opening
      // extend only through the normal runoff, never across the pit lane.
      const limit = (side: number) => pace === 'Practice' ? clean :
        Math.max(clean, Math.abs(barrier(station, side) ?? (width + runoff(station, side))));
      return { ...p, dx: -Math.sin(p.yaw), dz: -Math.cos(p.yaw), clean, left: limit(-1), right: limit(1) };
    });
    // Radius and grade at each survey sample. Shared by all seven drivers.
    this.curve = lap.points.map((p) => {
      const a = lap.at(p.s - 12),
        b = lap.at(p.s + 12);
      return { bend: Math.abs(Math.sin(b.yaw - a.yaw)) / 24, grade: p.grade };
    });
  }

  join(id: string, paint: number, ai = false) {
    const g = this.state,
      ds = g.drivers,
      slot = ds.length;
    if (g.start !== null || slot >= 12 || ds.some((d) => d.id === id) || !paints[paint]) return;
    if (!slot) g.host = id;
    const p = g.pace === 'Practice' ? garage(this.lap) : gridSpot(this.lap, slot);
    const d: Driver = {
      ...p,
      id,
      paint,
      number: 0,
      ai,
      slot,
      speed: 0,
      heat: 0,
      lap: 0,
      gate: 0,
      clean: true,
      missed: false,
      since: 0,
      last: 0,
      best: g.pace === 'Practice' ? this.ghost?.best ?? 0 : 0,
      finish: 0,
      out: false,
      progress: -9 * (slot + 1),
      reset: 0,
    };
    ds.push(d);
    numbers(ds.map((r) => r.paint)).forEach((n, i) => (ds[i].number = n));
    this.traces.set(d, { previous: p, vx: 0, vz: 0, overlap: false, stale: false, at: 0, spare: 0, s: 634 - slot * 9, offset: slot % 2 ? -3.6 : 3.6, lateral: 0 });
  }
  start(id: string, now: number, fill: boolean) {
    const g = this.state;
    if (!id || id !== g.host || g.start !== null) return false;
    if (fill) while (g.drivers.length < 8) this.join('CPU ' + g.drivers.length, g.drivers.length % 6, true);
    this.time = now;
    g.start = now + (g.pace === 'Practice' ? 0 : 5);
    for (const d of g.drivers) {
      const t = this.traces.get(d)!;
      t.at = g.start;
      t.previous = gridSpot(this.lap, d.slot);
    }
    return true;
  }
  retire(d: Driver) {
    if (this.state.start === null) {
      const rest = this.state.drivers.filter((r) => r !== d);
      // Keep each remaining driver's trace, including an outstanding disconnect timer.
      this.traces.delete(d);
      this.state.drivers = rest;
      this.state.host = rest[0]?.id ?? '';
      const labels = numbers(rest.map((r) => r.paint));
      rest.forEach((r, slot) => {
        Object.assign(r, gridSpot(this.lap, slot), { slot, number: labels[slot], progress: -9 * (slot + 1) });
      });
    } else if (!d.finish) d.out = true;
  }
  recover(d: Driver, now: number) {
    Object.assign(d, recovery(this.lap, d, this.state.pace === 'Practice'));
    d.clean = false;
    d.missed = false;
    d.speed = 0;
    d.reset++;
    d.progress = d.lap ? (d.lap - 1 + d.gate / count) * this.lap.length : -9 * (d.slot + 1);
    const trace = this.traces.get(d)!;
    trace.at = now;
    trace.spare = 0;
    trace.s = line + d.progress;
    trace.offset = d.lap ? 0 : d.slot % 2 ? -3.6 : 3.6;
    trace.lateral = 0;
    this.reanchor(d, trace);
  }

  private reanchor(d: Driver, t: Trace) {
    t.previous = { x: d.x, y: d.y, z: d.z, yaw: d.yaw };
    t.vx = t.vz = 0;
    // Only races run the contact step that clears overlap protection.
    if (this.state.pace !== 'Practice') d.protected = true;
    delete d.impacts;
  }

  /** Signed distance of station `s` past the last gate, including reversing through start and bypassing the finish in pit lane. */
  private ahead(d: Driver, s: number) {
    const length = this.lap.length;
    const raw = ((s - line + length) % length) - (d.gate * length) / count;
    return raw - Math.round(raw / length) * length;
  }

  move(d: Driver, p: Location, now: number, velocity?: { x: number; z: number }) {
    const { start, pace } = this.state;
    if (start === null || now < start || d.out || d.finish) return;
    const t = this.traces.get(d)!;
    const dx = p.x - d.x,
      dz = p.z - d.z,
      distance = Math.hypot(dx, dz),
      dt = now - t.at;
    // Several held-up updates can arrive in the same instant.
    if (dt < 0 || !Number.isFinite(distance) || !Number.isFinite(p.y) || !Number.isFinite(p.yaw)) return;
    // Over Wi-Fi updates come late and bunched together, so check the ground covered against all
    // the time there's been for it, not just the instant since the last one.
    const possible = t.spare + dt * fastest;
    const on = this.lap.project(p.x, p.z);
    if (distance > Math.min(220, possible + 4)) {
      // A long gap breaks the sweep. Resume sampling here without crediting unseen gates.
      Object.assign(d, { x: p.x, y: p.y, z: p.z, yaw: p.yaw, speed: 0, clean: false });
      d.missed = !on || this.ahead(d, on.s) > (d.lap ? this.lap.length / count : 0);
      t.at = now;
      t.spare = 0;
      this.reanchor(d, t);
      return;
    }
    t.spare = Math.max(0, Math.min(heldUp * fastest, possible - distance));
    if (d.lap && (!on || Math.abs(on.d) > widthAt(on.s) + edgeAllowance || Math.abs(p.y - on.y) > 3)) d.clean = false;
    // Sweep the segment through the next gate plane. A delayed sample can span several.
    let prev = -1;
    for (let i = 0; i < 4; i++) {
      const next = d.lap ? (d.gate + 1) % count : 0;
      const g = this.gates[next];
      const along = dx * g.dx + dz * g.dz;
      if (along <= 0) break;
      const f = ((g.x - d.x) * g.dx + (g.z - d.z) * g.dz) / along;
      if (f < 0 || f > 1 || f <= prev || Math.abs(d.y + (p.y - d.y) * f - g.y) > 3) break;
      const side = (d.z + dz * f - g.z) * g.dx - (d.x + dx * f - g.x) * g.dz;
      if (side < -g.left || side > g.right) break;
      if (d.lap && Math.abs(side) > g.clean) d.clean = false;
      prev = f;
      const crossing = t.at + dt * f;
      d.gate = next;
      d.missed = false;
      if (!next) {
        if (d.lap) {
          d.last = crossing - d.since;
          if (d.clean && (!d.best || d.last < d.best - 1e-6)) d.best = d.last;
          if (d.lap === 3 && pace !== 'Practice') {
            d.finish = crossing - start;
            break;
          }
        }
        if (pace === 'Practice') this.ghost?.cross(d, p, f, d.last, d.clean);
        d.since = crossing;
        d.lap++;
        d.clean = true;
      }
    }
    if (on) {
      const length = this.lap.length;
      const delta = this.ahead(d, on.s);
      if (d.lap && delta > length / count) d.missed = true;
      // Back through the last credited gate after running wide: the
      // next gate is ahead again. The invalid lap stays invalid.
      if (delta <= 0 && delta >= -length / count) d.missed = false;
      d.progress = d.lap ? (d.lap - 1 + d.gate / count) * length + Math.max(0, Math.min(length / count, delta)) : ((on.s - line + length) % length) - length;
    }
    if (d.missed) d.clean = false;
    if (pace === 'Practice' && d.lap && d.clean) this.ghost?.sample(now - d.since, p);
    if (velocity || dt > 0) {
      t.vx = velocity?.x ?? dx / dt;
      t.vz = velocity?.z ?? dz / dt;
      if (!d.ai) d.speed = Math.hypot(t.vx, t.vz);
    }
    d.x = p.x;
    d.y = p.y;
    d.z = p.z;
    d.yaw = p.yaw;
    if (t.stale || dt > 0.5) this.reanchor(d, t);
    t.at = now;
  }

  step(now: number, present?: Set<string>) {
    const g = this.state;
    if (present)
      for (const d of [...g.drivers])
        if (!d.ai && !d.out && !d.finish) {
          const t = this.traces.get(d)!;
          if (present.has(d.id)) t.missing = undefined;
          else if (now - (t.missing ??= now) >= 15) this.retire(d);
        }
    if (g.start === null || now <= g.start || g.pace === 'Practice') return;
    this.time = Math.max(this.time, g.start);
    for (const d of g.drivers) {
      const t = this.traces.get(d)!;
      t.stale = !d.ai && !!present && (!present.has(d.id) || now - t.at > 0.5);
    }
    while (this.time < now && g.drivers.some((d) => !d.finish && !d.out)) {
      const dt = Math.min(0.1, now - this.time);
      this.time += dt;
      for (const d of g.drivers) if (d.ai && !d.finish && !d.out) this.rival(d, dt);
      this.contacts(!!present);
    }
  }

  private contacts(lan: boolean) {
    const field = this.state.drivers;
    for (let i = 0; i < field.length; i++) {
      const a = field[i], ta = this.traces.get(a)!;
      if (a.out || a.finish || ta.stale) continue;
      for (let j = i + 1; j < field.length; j++) {
        const b = field[j], tb = this.traces.get(b)!;
        if (b.out || b.finish || tb.stale) continue;
        const response = contact(formulaSpec, a, ta, b, tb);
        if (!response) continue;
        if (a.protected || b.protected) {
          ta.overlap = tb.overlap = true;
          continue;
        }
        // Allow a round trip for a device to report its corrected pose.
        const pair = i * 12 + j;
        if (lan && (!a.ai || !b.ai)) {
          if (this.time - (this.lastHit.get(pair) ?? -Infinity) < 0.2) continue;
          this.lastHit.set(pair, this.time);
        }
        const { dx, dz, dvx, dvz } = response;
        // Split the distance differently if one car is just short of a gate.
        // Leave the crossing for its next real movement, with no free or lost lap.
        const shareA = this.roomToGate(a, dx, dz);
        const shareB = this.roomToGate(b, -dx, -dz);
        const share = shareA < 1 ? shareA : 2 - shareB;
        this.push(a, ta, dx * share, dz * share, dvx, dvz);
        this.push(b, tb, -dx * (2 - share), -dz * (2 - share), -dvx, -dvz);
      }
    }
    for (const d of field) {
      const t = this.traces.get(d)!;
      if (d.protected && !t.overlap && !t.stale) delete d.protected;
      t.overlap = false;
      const p = t.previous;
      p.x = d.x; p.y = d.y; p.z = d.z; p.yaw = d.yaw;
      if (d.impacts && this.time - d.impacts[d.impacts.length - 1].time > 0.65) delete d.impacts;
    }
  }

  private roomToGate(d: Driver, dx: number, dz: number) {
    const g = this.gates[d.lap ? (d.gate + 1) % count : 0];
    const ahead = (g.x - d.x) * g.dx + (g.z - d.z) * g.dz;
    const push = dx * g.dx + dz * g.dz;
    return ahead >= 0 && push > ahead ? Math.max(0, (ahead - 0.001) / push) : 1;
  }

  private push(d: Driver, t: Trace, dx: number, dz: number, dvx: number, dvz: number) {
    // The correction itself never runs through the timing gates.
    d.x += dx;
    d.z += dz;
    t.vx += dvx;
    t.vz += dvz;
    if (d.ai) {
      const yaw = this.lap.at(t.s).yaw;
      const x = Math.cos(yaw), z = -Math.sin(yaw);
      t.s += dx * z - dz * x;
      t.offset += dx * x + dz * z;
      t.lateral = Math.max(-6, Math.min(6, t.lateral + dvx * x + dvz * z));
      d.speed = Math.max(0, d.speed + dvx * z - dvz * x);
    } else {
      const hits = d.impacts ??= [];
      hits.push({ dx, dz, dvx, dvz, sequence: ++this.sequence, time: this.time });
      if (hits.length > 12) hits.shift();
    }
  }

  private rival(d: Driver, dt: number) {
    const t = this.traces.get(d)!,
      length = this.lap.length,
      v = d.speed;
    const { pace, start } = this.state;
    if (pace === 'Practice' || start === null) return;
    const skill = rivals[pace];
    // Only drive the part of this tick after the driver's reaction, even on a slow host.
    const reaction = skill.reaction + 0.025 * ((3 * d.slot) % 5);
    dt = Math.min(dt, this.time - start - reaction);
    if (dt <= 0) return;
    const consistency = 1 - 0.012 * (d.slot % 5);
    const factor = skill.pace * consistency;
    const mu = formulaSpec.cornering * 9.81 * (0.88 + 0.12 * d.heat);
    const sample = (s: number) => this.curve[Math.floor(((s % length) / length) * (this.curve.length - 1))];
    let limit = formulaSpec.topSpeed * factor;
    const here = sample(t.s);
    for (let ahead = 0; ahead < 230; ahead += 10) {
      const { bend, grade } = sample(t.s + ahead);
      const corner = Math.min((2.6 * mu) / Math.max(bend, 0.0001), mu / Math.max(0.0001, bend - mu * 0.2 * 0.036 ** 2));
      limit = Math.min(limit, Math.sqrt(corner * factor ** 2 + 2 * ahead * (13 + grade * 9.81) * factor));
    }
    const traffic: Traffic[] = [];
    for (const other of this.state.drivers) {
      if (other === d || other.out || other.finish || other.protected || this.traces.get(other)!.stale) continue;
      const delta = other.progress - d.progress;
      const gap = delta - Math.round(delta / length) * length;
      const reach = Math.min(65, 6 + 2 * Math.max(0, v - other.speed));
      if (gap < -4 || gap > reach) continue;
      const lane = this.lap.project(other.x, other.z)?.d;
      if (lane !== undefined && Math.abs(lane) < 8) traffic.push({ lane, gap, speed: other.speed });
    }
    const s = t.s % length;
    const j = lineMarks.findIndex((a) => a[0] > s);
    const a = lineMarks[j < 0 ? lineMarks.length - 1 : j - 1],
      b = lineMarks[j < 0 ? 0 : j];
    const u = (s - a[0]) / ((b[0] || length) - a[0]);
    const line = a[1] + (b[1] - a[1]) * u * u * (3 - 2 * u);
    const pass = passingLane(t.offset, line, v, traffic);
    limit = Math.min(limit, pass.limit);
    const grip = mu * (1 + aeroLoad(v));
    const launch = coldLaunch + (warmLaunch - coldLaunch) * d.heat;
    const pull = Math.min(0.85 * launch * 9.81, formulaSpec.power / formulaSpec.mass / Math.max(v, 1));
    const drag = pull * (v / formulaSpec.topSpeed) ** 3;
    const drive = pull * skill.throttle * consistency - drag;
    const accel = Math.max(-grip, Math.min(drive - here.grade * 9.81, (limit - v) / dt));
    d.speed = Math.max(0, v + accel * dt);
    // Maintaining speed against drag and grade still works the tires.
    const traction = accel + drag + here.grade * 9.81;
    const effort = traction > 0 ? traction / pull : -traction / grip;
    d.heat = tireHeat(d.heat, Math.min(1, Math.hypot(effort, (here.bend * v * v) / grip)), dt);
    t.s += d.speed * dt;
    // Stay in the grid lane until rolling, then ease into line changes. Derive
    // heading from velocity so a tiny step near rest cannot spin the car sideways.
    // Leave room to steer around a stalled starter even at walking speed.
    const merge = Number.isFinite(pass.limit) ? Math.min(1, d.speed / 9) : Math.max(0, Math.min(1, (d.speed - 9) / 12));
    const lateral = merge * Math.max(-3, Math.min(3, 1.6 * (pass.target - t.offset)));
    t.lateral += (lateral - t.lateral) * (1 - Math.exp(-5 * dt));
    t.offset += t.lateral * dt;
    const p = this.lap.at(t.s, t.offset);
    p.yaw -= Math.atan2(t.lateral, d.speed);
    this.move(d, p, this.time, {
      x: -Math.sin(p.yaw) * d.speed, z: -Math.cos(p.yaw) * d.speed,
    });
    if (d.missed) this.recover(d, this.time);
  }
}
