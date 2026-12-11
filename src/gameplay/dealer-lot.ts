// Porsche Marin's lot, off Redwood Highway Frontage Road in Strawberry
// (specs/28-parked-cars.md#the-dealers-lot): sports cars and RS Trons on the lawn west of the
// showroom's north wing, in two rows back to back, each nosed out toward the road in front of it
// so it can drive straight off. The lawn's trees stay: a slot a trunk or bush would touch is left
// empty, and the cars fill the slots that are left, the same ones every time.
import type { MillValley } from '../world/map';
import type { Clutter, ParkingSpot } from './fleet';
import { specs, type CarSpec, type ModelId } from './vehicles';

export const dealerLotRules = {
  /** The dealer, as the map's points of interest name it (a car dealer, so it has a garage pad). */
  dealer: 'Porsche Marin',
  /** The rows: their line (x), where they run from and to southward (z), and the way their cars face (+1 east, −1 west). */
  rows: [
    // Nosed west, at the frontage road.
    { x: 2867.6, z0: 652, z1: 686, face: -1 },
    // Nosed east, at the service drive beside the wing.
    { x: 2876.6, z0: 652, z1: 686, face: 1 },
  ],
  /** Side to side between neighbors in a row, m, and the step a row is searched in. */
  gap: 0.9,
  step: 0.25,
  /** The sports cars' paints, one each, then the RS Trons'. */
  sportPaints: [0xb33a35, 0xd8d8d4, 0x2b2f36, 0xc9a24a, 0x2f5f9e, 0x1aa0a0, 0xe07b39, 0x9aa3ab, 0x3f6b4c],
  tronPaints: [0x6e7277, 0xc9b48a, 0x3f5a46],
  /** Clear of a car's sides and ends, m: of roads, buildings, trunks and bushes. */
  margin: 0.4,
  /** The run ahead of each car, clear of buildings, trunks and bushes, so it drives straight off, m. */
  run: 5,
  /** How far its ground may fall away from its middle, m. */
  level: 0.35,
  /** Clear of the dealer's garage pad, m. */
  pad: 6,
};

/** The models, in the order they take slots: the RS Trons spread among the sports cars. */
export function dealerLotModels(): ModelId[] {
  const { sportPaints, tronPaints } = dealerLotRules;
  const out: ModelId[] = [];
  let s = 0,
    t = 0;
  while (s < sportPaints.length || t < tronPaints.length) {
    // Every fourth car is an RS Tron.
    if (t < tronPaints.length && (out.length % 4 === 1 || s >= sportPaints.length)) out.push('rstron'), t++;
    else out.push('sport'), s++;
  }
  return out;
}

/**
 * Whether a car of `model` fits at (x, z) facing `face` along x: its footprint, grown by the
 * margin, off every road and building and clear of trunks and bushes; its ground level; and
 * the run ahead of it clear.
 */
function fits(world: MillValley, model: ModelId, x: number, z: number, face: number, plants?: Clutter) {
  const spec = specs[model] as CarSpec;
  const { margin, run, level } = dealerLotRules;
  const halfL = spec.length / 2 + margin,
    halfW = spec.width / 2 + margin;
  const y = world.terrain.heightAt(x, z);
  if (y < world.waterLevel + 0.5) return false;
  for (let a = -halfL; a <= halfL + 1e-6; a += halfL / 3)
    for (let b = -halfW; b <= halfW + 1e-6; b += halfW) {
      const px = x + a,
        pz = z + b;
      if (world.roadAt(px, pz) || world.buildingNear(px, pz, 0.2)) return false;
      if (Math.abs(world.terrain.heightAt(px, pz) - y) > level) return false;
    }
  // No trunk or bush within its reach (half its length) and a little more, as for every parked car.
  if (plants?.clutter(x, z, spec.length / 2 + 0.2)) return false;
  if (world.solid(x, z, halfW, y + 0.2, y + 1.6)) return false;
  // Straight off the lot: nothing standing in the way out to `run` m past its nose.
  for (let s = 0.5; s <= run; s += 0.5) {
    const px = x + face * (spec.length / 2 + s);
    for (const b of [-halfW + margin, 0, halfW - margin]) if (world.buildingNear(px, z + b, 0.2) || plants?.clutter(px, z + b, 0.3)) return false;
  }
  return true;
}

/**
 * The lot's cars as parking spots. Each model in turn goes in the row with fewer cars (the
 * frontage road's on a tie), or the other if it's full: at the first place down it (north to
 * south) where it fits, a gap past the row's last car and clear of the garage pads and the
 * vehicles already `taken`. Empty without the dealer on the map.
 */
export function dealerLotSpots(world: MillValley, taken: { x: number; z: number }[], plants?: Clutter, pads: { x: number; z: number }[] = []): ParkingSpot[] {
  if (!world.pois.some((p) => p.name === dealerLotRules.dealer)) return [];
  const { rows, gap, step, sportPaints, tronPaints } = dealerLotRules;
  const half = (m: ModelId) => (specs[m] as CarSpec).width / 2;
  // Each row's cars so far, and the last one's place and model.
  const state = rows.map((r) => ({ ...r, count: 0, from: r.z0, last: null as ModelId | null }));
  const out: ParkingSpot[] = [];
  let s = 0,
    t = 0;
  for (const model of dealerLotModels()) {
    const paint = model === 'rstron' ? tronPaints[t++] : sportPaints[s++];
    for (const r of [...state].sort((a, b) => a.count - b.count)) {
      let z = r.last ? r.from + half(r.last) + gap + half(model) : r.from;
      for (; z <= r.z1; z += step) {
        if (pads.some((p) => Math.hypot(p.x - r.x, p.z - z) < dealerLotRules.pad)) continue;
        if (taken.some((o) => Math.hypot(o.x - r.x, o.z - z) < 4.5)) continue;
        if (fits(world, model, r.x, z, r.face, plants)) break;
      }
      if (z > r.z1) continue;
      // Forward is (−sin yaw, −cos yaw): east is yaw −π/2, west +π/2.
      out.push({ id: `dealer-${out.length}`, model, x: r.x, z, yaw: (-r.face * Math.PI) / 2, paint });
      Object.assign(r, { count: r.count + 1, from: z, last: model });
      break;
    }
  }
  return out;
}
