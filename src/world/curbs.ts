// Curbs along built-up streets (specs/07-low-poly-look.md#curbs): a low concrete edge between the
// pavement and the verge, for looks alone (nothing bumps over it). They run along the streets that
// have streetlights, and stop, sloping down, wherever another road, a drive or a footpath meets
// the street.
import { MeshData, type Vec3 } from './lowpoly';
import { Kind, onApronPavement, roadLift, type Edge, type MillValley } from './map';
import { buildingDensity, streetlightRules } from './street';
import { groundColor, groundColorAt } from './terrain-mesh';
import type { Season } from '../net/town-clock';

export const curbRules = {
  /** The curb's top over the road, how wide it is, how much of its back shows, and how far the earth behind it slopes out to the ground, m. */
  height: 0.09,
  width: 0.15,
  lip: 0.04,
  back: 0.3,
  /** Its ends slope down over this, m. */
  ramp: 0.5,
  /** The street is looked over for crossings this often, and the curb laid in pieces up to `piece` long, m. */
  step: 1,
  piece: 4,
  /** The shortest curb worth laying, m. */
  least: 3,
};

export interface CurbRun {
  /** 1 to the right of the street's direction, -1 to its left. */
  side: 1 | -1;
  from: number;
  to: number;
}

const densities = new WeakMap<MillValley, ReturnType<typeof buildingDensity>>();
const runs = new WeakMap<Edge, CurbRun[]>();

/** Where `edge` has curbs, in meters along it. Worked out once for each street. */
export function curbRuns(world: MillValley, edge: Edge): readonly CurbRun[] {
  let found = runs.get(edge);
  if (!found) runs.set(edge, (found = layRuns(world, edge)));
  return found;
}

function layRuns(world: MillValley, edge: Edge) {
  const out: CurbRun[] = [];
  if (edge.kind < Kind.Primary || edge.kind > Kind.Residential || edge.unpaved || edge.deck || edge.ridge || edge.trailSections) return out;
  let density = densities.get(world);
  if (!density) densities.set(world, (density = buildingDensity(world)));
  const r = curbRules;
  const main = edge.kind <= Kind.Tertiary;
  const steps = Math.floor(edge.length / r.step);
  for (const side of [1, -1] as const) {
    let from = -1;
    let built = false;
    for (let k = 0; k <= steps + 1; k++) {
      const d = k * r.step;
      let clear = k <= steps;
      if (clear) {
        const p = world.along(edge, d);
        if (k % 20 === 0 || k === 0) built = density(p.x, p.z) >= (main ? streetlightRules.denseMain : streetlightRules.dense) || (main && Math.hypot(p.x, p.z) <= streetlightRules.downtownRadius);
        clear = built && open(world, edge, p, side);
      }
      if (clear) from = from < 0 ? d : from;
      else if (from >= 0) {
        if (d - r.step - from >= r.least) out.push({ side, from, to: Math.min(edge.length, d - r.step) });
        from = -1;
      }
    }
  }
  return out;
}

/** Whether nothing else is paved where the curb would stand, `p` along the street. */
function open(world: MillValley, edge: Edge, p: { x: number; z: number; dx: number; dz: number }, side: number) {
  const { width, back } = curbRules;
  // Just past the pavement, and at the curb's far foot.
  for (const out of [0.05, width + back + 0.1]) {
    const off = (edge.width / 2 + out) * side;
    const x = p.x - p.dz * off,
      z = p.z + p.dx * off;
    if (world.airfields.some((f) => onApronPavement(f, x, z))) return false;
    const road = world.roadAt(x, z);
    if (!road) continue;
    if (road === edge) return false;
    // A sidewalk running alongside is no crossing.
    if (road.kind !== Kind.Footway && road.kind !== Kind.Path) return false;
    if (!alongside(road, x, z, p)) return false;
  }
  return true;
}

function alongside(road: Edge, x: number, z: number, p: { dx: number; dz: number }) {
  let best = Infinity,
    same = false;
  for (let i = 1; i < road.points.length; i++) {
    const a = road.points[i - 1],
      b = road.points[i];
    const dx = b.x - a.x,
      dz = b.z - a.z,
      l = Math.hypot(dx, dz);
    if (l < 1e-6) continue;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (l * l)));
    const d = Math.hypot(a.x + dx * t - x, a.z + dz * t - z);
    if (d < best) {
      best = d;
      same = Math.abs(dx * p.dx + dz * p.dz) / l > 0.9;
    }
  }
  return same;
}

const face = 0x8d8a82,
  foot = 0x5f605e,
  top = 0xb7b2a6,
  behind = 0x8f8b7c;
/** The road material's layers: concrete keeps plain on a line's, and the bank takes the ground's texture on a road's. */
const concreteLayer = 14,
  bankLayer = 4;

/** Lays `edge`'s curbs between `range.from` and `range.to` meters along it: one chunk's piece. */
export function addCurbs(mesh: MeshData, world: MillValley, edge: Edge, range: { from: number; to: number } = { from: 0, to: edge.length }, season: Season = 'summer') {
  const corner = (c: number, r: number) => groundColor(world.terrain, c, r, season);
  const r = curbRules;
  const lift = roadLift[edge.kind];
  for (const run of curbRuns(world, edge)) {
    const from = Math.max(run.from, range.from),
      to = Math.min(run.to, range.to);
    if (to - from < 0.05) continue;
    // Pieces end where the street bends, so the curb hugs its edge.
    const at = [from, ...edge.lengths.filter((l) => l > from + 0.05 && l < to - 0.05), run.from + r.ramp, run.to - r.ramp, to].filter((l) => l >= from && l <= to).sort((a, b) => a - b);
    const stops: number[] = [];
    for (const l of at) {
      const last = stops[stops.length - 1];
      if (last === undefined) stops.push(l);
      else {
        const n = Math.ceil((l - last) / r.piece);
        for (let k = 1; k <= n; k++) stops.push(last + ((l - last) * k) / n);
      }
    }
    const rows = stops.map((d) => {
      const p = world.along(edge, d);
      const rise = r.height * Math.min(1, (d - run.from) / r.ramp, (run.to - d) / r.ramp);
      const point = (out: number, up: number): Vec3 => {
        const off = (edge.width / 2 + out) * run.side;
        const x = p.x - p.dz * off,
          z = p.z + p.dx * off;
        return [x, world.terrain.heightAt(x, z) + up, z];
      };
      const low = point(-0.02, lift - 0.06),
        high = point(0, lift + rise),
        far = point(r.width, lift + rise);
      // The top is level across, whatever the ground does.
      far[1] = high[1];
      const lip: Vec3 = [far[0], far[1] - r.lip, far[2]];
      return [low, high, far, lip, point(r.width + r.back, -0.02)] as const;
    });
    for (let i = 1; i < rows.length; i++) {
      const a = rows[i - 1],
        b = rows[i];
      const strip = (j: number, c0: number, c1: number) => {
        const layer = j === 3 ? bankLayer : concreteLayer;
        const pair = [c0, c1, c1, c0];
        if (run.side > 0) mesh.polygon([a[j], a[j + 1], b[j + 1], b[j]], pair, layer);
        else mesh.polygon([b[j], b[j + 1], a[j + 1], a[j]], pair, layer);
      };
      strip(0, foot, face);
      strip(1, top, top);
      strip(2, behind, behind);
      // The bank is the color of the ground it's dug from.
      const ground = groundColorAt(world.terrain, a[4][0], a[4][2], corner);
      const earth = ground ? ground.reduce((n, v) => n * 256 + Math.round(v * 255), 0) : behind;
      strip(3, earth, earth);
    }
  }
}
