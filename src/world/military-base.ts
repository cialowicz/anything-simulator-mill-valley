// Bolinas Mesa Air Base's buildings (specs/38-military-base.md): where each stands, in the
// base's own frame, laid square to the runway. The renderer draws them and the physics makes
// them solid from the same list.
import type { Airfield } from './map';
import type { PlacedProp } from './solids';
import type { PropKind } from './models/props';
import { militarySizes } from './models/military';

export { militarySizes };

/**
 * The base's frame: `t` meters along the runway (toward its second end) from the flight line's
 * middle, and `s` meters out from the runway's centerline toward the base. `facing` is the yaw
 * that points a model's front (-z) back at the runway.
 */
export function baseFrame(af: Airfield) {
  const [a, b] = af.centerline;
  const length = Math.hypot(b.x - a.x, b.z - a.z);
  const u = { x: (b.x - a.x) / length, z: (b.z - a.z) / length };
  const near = { x: (af.apron[0].x + af.apron[1].x) / 2, z: (af.apron[0].z + af.apron[1].z) / 2 };
  const far = { x: (af.apron[2].x + af.apron[3].x) / 2, z: (af.apron[2].z + af.apron[3].z) / 2 };
  const ol = Math.hypot(far.x - near.x, far.z - near.z);
  const out = { x: (far.x - near.x) / ol, z: (far.z - near.z) / ol };
  // The flight line's middle, brought onto the runway's centerline.
  const back = (near.x - a.x) * out.x + (near.z - a.z) * out.z;
  const origin = { x: near.x - out.x * back, z: near.z - out.z * back };
  const facing = Math.atan2(out.x, out.z);
  return {
    u,
    out,
    facing,
    /** The point `t` along and `s` out. */
    world: (t: number, s: number) => ({ x: origin.x + u.x * t + out.x * s, z: origin.z + u.z * t + out.z * s }),
    local: (x: number, z: number) => ({ t: (x - origin.x) * u.x + (z - origin.z) * u.z, s: (x - origin.x) * out.x + (z - origin.z) * out.z }),
    /** How far a yaw is turned from facing the runway. */
    turn: (yaw: number) => yaw - facing,
  };
}

/** Half extents of each military building's ground footprint in its own frame: across (x) and deep (z). */
const footprints: Partial<Record<PropKind, [number, number]>> = {
  shelter: [militarySizes.shelter.width / 2, militarySizes.shelter.depth / 2],
  bigHangar: [militarySizes.bigHangar.width / 2, militarySizes.bigHangar.depth / 2],
  controlTower: [3.1, 2.6],
  headquarters: [15, 8.5],
  messHall: [12, 7],
  barracks: [18, 6],
  motorPool: [20, 8],
  fuelTank: [7, 7],
  waterTower: [5.5, 5.5],
  radarDome: [6, 6],
  flagpole: [7, 5],
  obstacleCourse: [40, 10],
  firingRange: [15, 35],
  helipad: [10, 10],
  guardHouse: [4, 2],
  fence: [5, 0.1],
  windsock: [1, 1],
};

/** A building's footprint in the base's frame, turned by `turn` (a whole number of quarter turns): half along `t` and `s`. */
export function militaryFootprint(kind: PropKind, turn: number) {
  const [hx, hz] = footprints[kind] ?? [1, 1];
  const sideways = Math.abs(Math.sin(turn)) > 0.5;
  return sideways ? { ht: hz, hs: hx } : { ht: hx, hs: hz };
}

/** Where everything stands: t along, s out, and quarter turns from facing the runway. */
const layout: { kind: PropKind; t: number; s: number; turn?: number }[] = [
  // The flight line: shelters west, the tower, hangars east, helipads past them.
  ...[-340, -290, -240, -190].map((t) => ({ kind: 'shelter' as const, t, s: 132.5 })),
  { kind: 'controlTower', t: -120, s: 140 },
  { kind: 'bigHangar', t: 10, s: 127 },
  { kind: 'bigHangar', t: 90, s: 127 },
  { kind: 'helipad', t: 200, s: 90 },
  { kind: 'helipad', t: 260, s: 90 },
  { kind: 'helipad', t: 320, s: 90 },
  // The grounds.
  { kind: 'flagpole', t: -60, s: 168 },
  { kind: 'headquarters', t: -60, s: 190 },
  { kind: 'messHall', t: 20, s: 190 },
  ...[190, 220, 250].map((s) => ({ kind: 'barracks' as const, t: -250, s })),
  { kind: 'motorPool', t: 110, s: 195 },
  ...[190, 215, 240].map((t) => ({ kind: 'fuelTank' as const, t, s: 195 })),
  { kind: 'waterTower', t: 300, s: 200 },
  { kind: 'radarDome', t: 330, s: 270 },
  { kind: 'obstacleCourse', t: -150, s: 335 },
  { kind: 'firingRange', t: 120, s: 345 },
  // The gate is in the middle of the back fence, where the road comes in: the guard house
  // stands inside it, its barrier on the road side.
  { kind: 'guardHouse', t: 14, s: 399 },
];

/** The fence: panels along the back of the grounds (a gap for the gate) and up both ends toward the runway. */
function fence() {
  const out: { kind: PropKind; t: number; s: number; turn: number }[] = [];
  // A few meters in from the pad's edge, where the ground is still level.
  for (let t = -390; t <= 390; t += 10) if (Math.abs(t) > 10) out.push({ kind: 'fence', t, s: 407, turn: 0 });
  for (const t of [-395, 395]) for (let s = 45; s <= 405; s += 10) out.push({ kind: 'fence', t, s, turn: 1 });
  return out;
}

/**
 * Where the base's vehicles park (specs/39-military-vehicles.md): a row on the grounds in front
 * of the motor pool, three Humvees then three tanks, an Apache on each helipad, an F-16 in
 * each of the three westernmost shelters, and the AC-130 on the apron, all facing the runway.
 */
export function militaryVehicleSpots(af: Airfield) {
  const frame = baseFrame(af);
  const row: { model: 'humvee' | 'tank' | 'apache' | 'f16'; t: number; s: number }[] = [
    ...[48, 55, 62].map((t) => ({ model: 'humvee' as const, t, s: 170 })),
    ...[80, 92, 104].map((t) => ({ model: 'tank' as const, t, s: 170 })),
    ...layout.filter((p) => p.kind === 'helipad').map((p) => ({ model: 'apache' as const, t: p.t, s: p.s })),
    // Inside the three westernmost shelters, a little back from the door.
    ...layout
      .filter((p) => p.kind === 'shelter')
      .slice(0, 3)
      .map((p) => ({ model: 'f16' as const, t: p.t, s: p.s + 2 })),
  ];
  const spots: { id: string; model: 'humvee' | 'tank' | 'apache' | 'f16' | 'spooky'; x: number; z: number; yaw: number }[] = row.map(({ model, t, s }, i) => ({
    id: `base-${model}-${i % 3}`,
    model,
    ...frame.world(t, s),
    yaw: frame.facing,
  }));
  // The AC-130 gunship on the apron between the big hangars and the runway (specs/39-military-vehicles.md#the-ac-130).
  spots.push({ id: 'base-spooky', model: 'spooky', ...frame.world(50, 62), yaw: frame.facing });
  return spots;
}

/**
 * Where you arrive at the base: on the grounds just behind the row of Humvees and tanks, in the
 * gap between the two, facing the runway with the row in front of you.
 */
export function baseArrival(af: Airfield) {
  const frame = baseFrame(af);
  return { ...frame.world(71, 181), yaw: frame.facing };
}

/**
 * A detachment at a civilian airfield (Richardson Bay): two F-16s and two Apaches on the apron
 * past the Iskra, and two Humvees in front of the F-16s, all facing the runway. In the apron's
 * frame (`baseFrame`): `t` from its middle, and `depth` in from its runway-side edge.
 */
export function airfieldMilitarySpots(af: Airfield) {
  const frame = baseFrame(af);
  const near = { x: (af.apron[0].x + af.apron[1].x) / 2, z: (af.apron[0].z + af.apron[1].z) / 2 };
  const edge = frame.local(near.x, near.z).s;
  // Clear of the civilian flight line (35 m out), where the Iskra taxis along to the end of
  // the apron: the F-16s and Humvees in a row on its runway side, each airplane with a clear
  // way straight ahead to the runway, and the Apaches behind the line, where they lift off.
  const row: { model: 'humvee' | 'apache' | 'f16'; t: number; depth: number }[] = [
    { model: 'f16', t: 45, depth: 12 },
    { model: 'f16', t: 62, depth: 12 },
    { model: 'apache', t: 55, depth: 58 },
    { model: 'apache', t: 75, depth: 58 },
    { model: 'humvee', t: 75, depth: 12 },
    { model: 'humvee', t: 82, depth: 12 },
  ];
  return row.map(({ model, t, depth }, i) => ({ id: `rb-${model}-${i % 2}`, model, ...frame.world(t, edge + depth), yaw: frame.facing }));
}

/** Every building on a military airfield, with the windsock by its runway's west end. */
export function militaryBaseProps(af: Airfield, groundAt?: (x: number, z: number) => number): PlacedProp[] {
  const frame = baseFrame(af);
  const y = af.apronElevation;
  const props: PlacedProp[] = [...layout, ...fence()].map(({ kind, t, s, turn = 0 }) => {
    const p = frame.world(t, s);
    return { kind, x: p.x, y, z: p.z, yaw: frame.facing + (turn * Math.PI) / 2 };
  });
  // The windsock, across the runway from the base near its west end.
  const [a] = af.centerline;
  const sock = { x: a.x + frame.u.x * 150 - frame.out.x * 50, z: a.z + frame.u.z * 150 - frame.out.z * 50 };
  props.push({ kind: 'windsock', ...sock, y: groundAt ? groundAt(sock.x, sock.z) : y, yaw: Math.atan2(-frame.u.x, -frame.u.z) });
  return props;
}
