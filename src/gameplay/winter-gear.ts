// Winter's gear (specs/48-seasons.md): skates, snowshoes and skis, taken off racks in winter and
// worn on your feet. Skates glide on the ice; on ice without them you slip. This module holds
// where the racks stand and the skating and slipping models; the simulation moves you with them.
import { clamp } from '../physics/math';
import { Kind, type MillValley, type Point } from '../world/map';

export type GearKind = 'skates' | 'snowshoes' | 'skis';
export const gearNames: Record<GearKind, string> = { skates: 'skates', snowshoes: 'snowshoes', skis: 'skis' };

/** A rack of gear: what it holds, its place's name, and where it stands facing `yaw`. */
export interface GearRack {
  kind: GearKind;
  name: string;
  x: number;
  z: number;
  yaw: number;
}

export const winterGearRules = {
  /**
   * E takes gear off a rack within this far (m); it goes back to its rack once you're `home` m
   * from the rack, skis `skisHome` m, past the foot of the longest run (Cascade Park is 2.1 km
   * from Gardner's east rack).
   */
  reach: 2.5,
  home: 400,
  skisHome: 3000,
  /** Landing on skis or skates, the snow and your knees take this much more (m/s into the slope) than on foot. */
  softer: 4,
  /** Sliding into something faster than this (m/s), and stopped by it, knocks you over. */
  crash: 8,
  /** Skating: strides up to `top` m/s, pushing on at `push` m/s², gliding with next to no loss, carving, a hockey stop, and a walk off the ice. */
  skate: { top: 8.8, push: 2.4, glide: 0.06, carve: 1.7, follow: 3, stop: 5, offIce: 0.5 },
  /** On ice without skates: you speed up and slow down at 30% of `walk` m/s², and turning harder than `turn` rad at over `fast` m/s knocks you over. */
  slip: { walk: 10, share: 0.3, turn: 1.1, fast: 4 },
};

/** Where the racks stand, from places on the map (specs/48-seasons.md#ice-skating, #clothes, #skiing). */
const rackPlaces: { kind: GearKind; name: string; at: Point }[] = [
  { kind: 'skates', name: 'Bayfront Park', at: { x: 2019, z: 1321 } },
  { kind: 'skates', name: "Blackie's Pasture", at: { x: 5066, z: 1126 } },
  // Pantoll ranger station, on the Panoramic Highway, and Mountain Home Inn.
  { kind: 'snowshoes', name: 'Pantoll', at: { x: -4973, z: 310 } },
  { kind: 'snowshoes', name: 'Mountain Home', at: { x: -2524, z: -395 } },
];

/**
 * The racks: each on dry, open ground near its place (out of buildings and the water), facing
 * the way it should be found from; the skis' at each hang-glider launch.
 */
export function gearRacks(world: Pick<MillValley, 'terrain' | 'waterLevel' | 'buildingNear' | 'launches'>): GearRack[] {
  const dry = (x: number, z: number) => world.terrain.heightAt(x, z) > world.waterLevel + 0.5 && !world.buildingNear(x, z, 3);
  const out: GearRack[] = [];
  const wet = (x: number, z: number) => world.terrain.heightAt(x, z) < world.waterLevel - 0.05;
  for (const p of rackPlaces) {
    // Skates stand on the shore nearest the place, 8 m back from the water.
    if (p.kind === 'skates') {
      let water: Point | null = null;
      for (let r = 0; r <= 400 && !water; r += 5)
        for (let k = 0; k < Math.max(1, r); k++) {
          const a = (k / Math.max(1, r)) * Math.PI * 2;
          if (wet(p.at.x + Math.cos(a) * r, p.at.z + Math.sin(a) * r)) {
            water = { x: p.at.x + Math.cos(a) * r, z: p.at.z + Math.sin(a) * r };
            break;
          }
        }
      if (water) {
        const d = Math.hypot(water.x - p.at.x, water.z - p.at.z);
        let shore: Point | null = null;
        for (let t = 0; t <= d; t += 1) {
          const x = p.at.x + ((water.x - p.at.x) * t) / d,
            z = p.at.z + ((water.z - p.at.z) * t) / d;
          if (wet(x, z)) break;
          if (dry(x, z)) shore = { x, z };
        }
        if (shore) {
          const back = Math.max(0, Math.hypot(water.x - shore.x, water.z - shore.z) < 8 ? 8 - Math.hypot(water.x - shore.x, water.z - shore.z) : 0);
          const x = shore.x - ((water.x - p.at.x) / d) * back,
            z = shore.z - ((water.z - p.at.z) / d) * back;
          out.push({ kind: p.kind, name: p.name, x, z, yaw: Math.atan2(water.x - x, water.z - z) });
          continue;
        }
      }
    }
    let best: Point | null = null;
    for (let r = 0; r <= 120 && !best; r += 4)
      for (let k = 0; k < Math.max(1, r); k++) {
        const a = (k / Math.max(1, r)) * Math.PI * 2;
        const x = p.at.x + Math.cos(a) * r,
          z = p.at.z + Math.sin(a) * r;
        if (dry(x, z)) {
          best = { x, z };
          break;
        }
      }
    if (best) out.push({ kind: p.kind, name: p.name, ...best, yaw: Math.atan2(p.at.x - best.x, p.at.z - best.z) || 0 });
  }
  (world.launches ?? []).forEach((l, i) => {
    // A few steps back from the launch's edge, beside its path.
    const x = l.x + Math.sin(l.yaw) * 6 + Math.cos(l.yaw) * 3,
      z = l.z + Math.cos(l.yaw) * 6 - Math.sin(l.yaw) * 3;
    out.push({ kind: 'skis', name: i < 2 ? `Gardner Lookout ${i ? 'west' : 'east'}` : "Mayor's Lookout", x, z, yaw: l.yaw });
  });
  return out;
}

/** Velocity along the ground, m/s. */
export interface Slide {
  vx: number;
  vz: number;
}

/**
 * One step on skates (specs/48-seasons.md#ice-skating): W strides you on toward where you face
 * (`fx`, `fz`), A/D (`turn`, −1 left … 1 right) carve, S stops hard; otherwise you glide.
 */
export function skate(v: Slide, fx: number, fz: number, push: number, turn: number, stop: boolean, dt: number): Slide {
  const r = winterGearRules.skate;
  let { vx, vz } = v;
  let speed = Math.hypot(vx, vz);
  if (stop) {
    const left = Math.max(0, speed - r.stop * dt);
    return speed > 0 ? { vx: (vx / speed) * left, vz: (vz / speed) * left } : { vx: 0, vz: 0 };
  }
  // Carving swings the way you're going.
  if (turn && speed > 0.2) {
    const a = -turn * r.carve * dt;
    const c = Math.cos(a),
      s = Math.sin(a);
    [vx, vz] = [vx * c - vz * s, vx * s + vz * c];
  }
  // The blades track where you face: what's going sideways to it comes round to it.
  if (speed > 0.2) {
    const along = vx * fx + vz * fz;
    const k = Math.min(1, r.follow * dt);
    vx += (fx * Math.sign(along || 1) * speed - vx) * k * 0.5;
    vz += (fz * Math.sign(along || 1) * speed - vz) * k * 0.5;
    const l = Math.hypot(vx, vz) || 1;
    vx = (vx / l) * speed;
    vz = (vz / l) * speed;
  }
  if (push > 0) {
    vx += fx * r.push * push * dt;
    vz += fz * r.push * push * dt;
  }
  speed = Math.hypot(vx, vz);
  const next = clamp(speed - r.glide * dt, 0, r.top);
  return speed > 0 ? { vx: (vx / speed) * next, vz: (vz / speed) * next } : { vx: 0, vz: 0 };
}

/**
 * One step slipping on ice without skates: your speed comes round toward what you'd walk at
 * (`wx`, `wz`) at 30% of the usual rate. True in `fall` when a hard turn at a run knocks you over.
 */
export function slip(v: Slide, wx: number, wz: number, dt: number): { slide: Slide; fall: boolean } {
  const r = winterGearRules.slip;
  const speed = Math.hypot(v.vx, v.vz);
  const want = Math.hypot(wx, wz);
  if (speed > r.fast && want > 0.5) {
    const turn = Math.acos(clamp((v.vx * wx + v.vz * wz) / (speed * want), -1, 1));
    if (turn > r.turn) return { slide: v, fall: true };
  }
  const step = r.walk * r.share * dt;
  const dx = wx - v.vx,
    dz = wz - v.vz;
  const d = Math.hypot(dx, dz);
  if (d <= step) return { slide: { vx: wx, vz: wz }, fall: false };
  return { slide: { vx: v.vx + (dx / d) * step, vz: v.vz + (dz / d) * step }, fall: false };
}

/** Where winter's snowmobiles park (specs/48-seasons.md#snowmobiles): beside the road at each place. */
const snowmobilePlaces: { name: string; at: Point; count: number }[] = [
  // East Peak's parking lot, below Gardner Lookout.
  { name: 'East Peak', at: { x: -2680, z: -2228 }, count: 2 },
  { name: 'Pantoll', at: { x: -4973, z: 310 }, count: 2 },
  // For the ice.
  { name: 'Bayfront Park', at: { x: 2019, z: 1321 }, count: 1 },
];

/** The snowmobiles' spots: off the road at each place, side by side, facing along it. */
export function snowmobileSpots(world: Pick<MillValley, 'terrain' | 'waterLevel' | 'buildingNear' | 'streetNear' | 'roadAt'>) {
  const out: { id: string; model: 'snowmobile'; x: number; z: number; yaw: number }[] = [];
  for (const p of snowmobilePlaces) {
    // Beside the nearest road; Bayfront Park has none near, so on the open ground there.
    const road = world.streetNear(p.at.x, p.at.z, 200) ?? p.at;
    // The road's way here, from a step either side along it.
    let best: { x: number; z: number; yaw: number; across: Point } | null = null;
    for (let r = 6; r <= 70 && !best; r += 2)
      for (let k = 0; k < 16 && !best; k++) {
        const a = (k / 16) * Math.PI * 2;
        const x = road.x + Math.cos(a) * r,
          z = road.z + Math.sin(a) * r;
        const clear = (dx: number, dz: number) => {
          const h = world.terrain.heightAt(x + dx, z + dz);
          return h > world.waterLevel + 0.5 && !world.buildingNear(x + dx, z + dz, 2) && !world.roadAt(x + dx, z + dz);
        };
        // Room for them all, 3 m apart, on fairly level ground.
        const slope = Math.abs(world.terrain.heightAt(x + 3, z) - world.terrain.heightAt(x - 3, z)) + Math.abs(world.terrain.heightAt(x, z + 3) - world.terrain.heightAt(x, z - 3));
        if (slope > 2) continue;
        const across = { x: -Math.sin(a), z: Math.cos(a) };
        let ok = true;
        for (let i = 0; i < p.count && ok; i++) for (const d of [-2, 0, 2]) ok &&= clear(across.x * 3 * i + Math.cos(a) * d, across.z * 3 * i + Math.sin(a) * d);
        if (ok) best = { x, z, yaw: Math.atan2(road.x - x, road.z - z) + Math.PI, across };
      }
    if (!best) continue;
    const { across } = best;
    for (let i = 0; i < p.count; i++) out.push({ id: `snowmobile-${p.name.toLowerCase().replace(/[^a-z]+/g, '-')}-${i}`, model: 'snowmobile', x: best.x + across.x * 3 * i, z: best.z + across.z * 3 * i, yaw: best.yaw });
  }
  return out;
}

/** Where the snowplow waits: Westamerica Bank's service lane downtown (specs/48-seasons.md#the-snowplow). */
export const plowHome: Point = { x: 207, z: 75 };

/**
 * The snowplow's spot: on the nearest street to its home (not a service lane), at least 25 m
 * from the street's ends, lined up the way it runs on furthest.
 */
export function plowSpot(world: Pick<MillValley, 'edges'>) {
  let best: { x: number; z: number; yaw: number } | null = null,
    bd = 150;
  for (const e of world.edges) {
    if (e.kind > Kind.Residential || e.kind === Kind.Motorway) continue;
    const pts = e.points;
    const lengths = [0];
    for (let i = 1; i < pts.length; i++) lengths.push(lengths[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
    const total = lengths[lengths.length - 1];
    if (total < 60) continue;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1],
        b = pts[i];
      const dx = b.x - a.x,
        dz = b.z - a.z;
      const l2 = dx * dx + dz * dz;
      if (!l2) continue;
      const t = Math.max(0, Math.min(1, ((plowHome.x - a.x) * dx + (plowHome.z - a.z) * dz) / l2));
      const along = lengths[i - 1] + Math.sqrt(l2) * t;
      if (along < 25 || total - along < 25) continue;
      const x = a.x + dx * t,
        z = a.z + dz * t;
      const d = Math.hypot(x - plowHome.x, z - plowHome.z);
      if (d >= bd) continue;
      bd = d;
      // Facing on toward the street's far end (a vehicle faces −z at yaw 0, toward (−sin, −cos)).
      const ahead = total - along >= along ? 1 : -1;
      best = { x, z, yaw: Math.atan2(-dx * ahead, -dz * ahead) };
    }
  }
  return best && { id: 'plow', model: 'plow' as const, ...best };
}

/**
 * Where Hal looks for ground to stand on: off the plow's right side, toward the curb, from
 * where the nearest open ground beside it is found (specs/48-seasons.md#the-snowplow).
 */
export function besidePlow(spot: { x: number; z: number; yaw: number }, out = 5): Point {
  // A vehicle faces (−sin, −cos) of its yaw; its right is (cos, −sin).
  return { x: spot.x + Math.cos(spot.yaw) * out, z: spot.z - Math.sin(spot.yaw) * out };
}

/** The snowplow's blade: how wide a swath it clears (m). */
export const plowRules = { width: 3.4, moving: 1 };

/**
 * Skiing (specs/48-seasons.md#skiing): gravity down the slope, gliding friction, edges that hold
 * the skis to where they point (a turn scrubs speed), a snowplow ("pizza") to slow, poling on the flat.
 *
 * - `steer`: how fast A/D turn the skis (rad/s).
 * - `edge`: how quickly the edges take out sideways speed (1/s); `keep` of what they take is
 *   carried round into the new way, the rest is lost to the snow.
 * - `turnDrag`: the extra drag of a held turn, as a share of speed (1/s).
 * - `plow` + `plowRate` × speed: the snowplow's braking (m/s²).
 */
export const skiRules = {
  glide: 0.04,
  drag: 0.004,
  steer: 1.7,
  edge: 5,
  keep: 0.4,
  turnDrag: 0.2,
  plow: 3,
  plowRate: 0.35,
  pole: 1.6,
  poleTop: 4,
  scrape: 6,
  top: 30,
  deep: 0.05,
  knock: 12,
  /**
   * Climbing with W where the skis point uphill: scooting up a gentle slope, a herringbone (a
   * reverse snowplow) up a steeper one, sidestepping slowly beyond. Speeds in m/s, slopes in radians.
   * Pointing uphill you never slide back: the skis hold you where you stop.
   */
  climb: { scoot: 2.2, herringbone: 1.3, sidestep: 0.5, steep: (10 * Math.PI) / 180, steepest: (25 * Math.PI) / 180, uphill: (2 * Math.PI) / 180 },
};

export type SkiClimb = 'scoot' | 'herringbone' | 'sidestep';

/** How you'd climb a slope `angle` (radians) up along the skis, and how fast. */
export function skiClimb(angle: number): { kind: SkiClimb; speed: number } {
  const c = skiRules.climb;
  return angle < c.steep ? { kind: 'scoot', speed: c.scoot } : angle < c.steepest ? { kind: 'herringbone', speed: c.herringbone } : { kind: 'sidestep', speed: c.sidestep };
}

/** A step on skis: the new velocity, and how hard the skis scrub the snow (m/s² lost to it), for the spray. */
export interface SkiStep extends Slide {
  scrub: number;
  /** Climbing uphill on W, and how. */
  climb: SkiClimb | null;
}

/**
 * One step on skis pointing along (`fx`, `fz`): the slope (unit normal `n`) pulls you down it, the
 * snow drags a little, the edges bring your way round to the skis' (losing some speed), a held
 * turn (`turn`, ±1) drags a little more, the snowplow (`plow`) slows you, and W (`push`) poles you
 * along the flat. Off the snow (`snowy` false) they scrape and stop you quickly. The caller turns
 * the skis themselves (`steer`).
 */
export function ski(v: Slide, fx: number, fz: number, n: { x: number; y: number; z: number }, push: number, turn: number, plow: boolean, snowy: boolean, dt: number): SkiStep {
  const r = skiRules;
  let { vx, vz } = v;
  let speed = Math.hypot(vx, vz);
  if (!snowy) {
    const left = Math.max(0, speed - r.scrape * dt);
    return speed > 0 ? { vx: (vx / speed) * left, vz: (vz / speed) * left, scrub: 0, climb: null } : { vx: 0, vz: 0, scrub: 0, climb: null };
  }
  // How steeply the skis point down (positive) or up (negative) the slope.
  const downhill = n.x * fx + n.z * fz;
  const along0 = vx * fx + vz * fz;
  if (push > 0 && downhill < -Math.sin(r.climb.uphill) && along0 < r.climb.scoot + 0.5) {
    // Climbing: scoot, herringbone or sidestep up at a walk, on the way the skis point.
    const way = skiClimb(Math.asin(Math.min(1, -downhill)));
    const target = way.speed * push;
    const next = along0 + clamp(target - along0, -6 * dt, 4 * dt);
    return { vx: fx * next, vz: fz * next, scrub: 0, climb: way.kind };
  }
  // Gravity along the skis: across them, the edges hold you.
  const pull = 9.81 * n.y * downhill * dt;
  vx += fx * pull;
  vz += fz * pull;
  // The edges: speed across the skis is taken out, some of it carried round, the rest scrubbed.
  let along = vx * fx + vz * fz;
  const lx = vx - fx * along,
    lz = vz - fz * along;
  const lateral = Math.hypot(lx, lz);
  const taken = lateral * Math.min(1, r.edge * dt);
  const kept = taken * r.keep;
  along += Math.sign(along || 1) * kept;
  const left = lateral > 1e-9 ? (lateral - taken) / lateral : 0;
  vx = fx * along + lx * left;
  vz = fz * along + lz * left;
  let scrub = (taken - kept) / dt;
  if (push > 0 && Math.abs(along) < r.poleTop) {
    vx += fx * r.pole * push * dt;
    vz += fz * r.pole * push * dt;
  }
  speed = Math.hypot(vx, vz);
  const brake = (turn ? r.turnDrag * Math.abs(turn) * speed : 0) + (plow ? r.plow + r.plowRate * speed : 0);
  scrub += speed > 0.3 ? brake : 0;
  const slow = (r.glide * 9.81 * n.y + r.drag * speed * speed + brake) * dt;
  const next = clamp(speed - slow, 0, r.top);
  // Pointing uphill, slowed to a stop: the skis hold you rather than let you slide back.
  if (downhill < 0 && vx * fx + vz * fz <= 0.05) return { vx: 0, vz: 0, scrub, climb: null };
  return speed > 0 ? { vx: (vx / speed) * next, vz: (vz / speed) * next, scrub, climb: null } : { vx: 0, vz: 0, scrub: 0, climb: null };
}
