// The game's three airfields, all fictional.
//
// Richardson Bay Airfield: a strip on fill in Richardson Bay, along the Tiburon shore beside
// McKegney Field, its runway running north-west to south-east with the coast. Mill Valley has
// no airport, so the game builds one where it collides with no real road or building. A
// causeway runs along the fill's inner edge and ashore at Blackie's Pasture.
//
// Stinson Beach Airport: a coastal strip in the style of Shelter Cove, on the low ground
// between Stinson Beach's park and the surf, running into the headland where the sand ends.
// It is carved into the real terrain: the pad follows the ground's own gentle grade, and cut
// and fill slopes meet the natural ground (see `grading`).
//
// Bolinas Ridge Air Base: a military base on a coastal plain built out from the made-up north
// coast below the north-west headland, where the real land would carry on and there is no
// flat ground (specs/38-military-base.md). Its pad is level at a set height, its fill slopes
// into the sea gently as beach and shelf, and behind its flight line lie the base's grounds.
export const sites = [
  {
    name: 'Richardson Bay Airfield',
    runway: 'Runway 13/31',
    road: 'Airfield Road',
    kind: 'fill',
    // About 300 m off McKegney Field, so the fill stops short of the shore path.
    center: { x: 5362, z: 1819 },
    // Heading of runway 31, radians clockwise from north, along the shore. Runway 13 is the
    // reciprocal.
    heading: (308 * Math.PI) / 180,
    length: 900,
    width: 30,
    // Positive offsets are on the north-east (shore) side of the runway.
    taxiwayOffset: 75,
    // From the apron's gate along the fill's inner edge to its north-west end, then ashore to
    // the Blackie's Pasture road (the nearest street to the last point).
    causeway: [{ x: 5090, z: 1404 }],
  },
  {
    name: 'Stinson Beach Airport',
    runway: 'Runway 14/32',
    road: 'Airport Road',
    kind: 'graded',
    center: { x: -8000, z: 1300 },
    // Heading of runway 14; runway 32 is the reciprocal.
    heading: (135 * Math.PI) / 180,
    length: 900,
    width: 30,
    /** Mown shoulders either side of the runway, and overruns past each end, leveled with it. */
    shoulder: 10,
    /**
     * The apron, on the inland side: along the runway × away from it, centered `at` meters
     * toward the runway's second end (clear of the beach park's buildings).
     */
    apron: { along: 140, depth: 75, at: 150 },
  },
  {
    name: 'Bolinas Ridge Air Base',
    runway: 'Runway 09/27',
    road: 'Air Base Road',
    kind: 'graded',
    military: true,
    center: { x: -10200, z: -3660 },
    // Runway 09 heads east; 27 is the reciprocal.
    heading: Math.PI / 2,
    length: 2400,
    width: 45,
    shoulder: 10,
    /** Level at this height, rather than fitted to the ground. */
    elevation: 6,
    /** The base lies south of the runway, in the bay east of the headland. */
    side: 1,
    /** Fill slopes into the sea at 1 in 8, as beach and a sandy shelf. */
    fill: 0.125,
    /** The flight line: concrete along the runway. */
    apron: { along: 800, depth: 120, at: 800 },
    /** The grounds: level lawn behind the flight line, as long as it, for the buildings. */
    grounds: { depth: 260 },
    /**
     * A level shelf this wide beside the runway on the base's side, from the runway's west end
     * to the flight line, cut into the headland's foot for the road: the gate is where the shelf
     * meets the flight line.
     */
    shelf: 25,
    /**
     * The road from the runway's west end down the west shore, just above the water, to
     * Shoreline Highway where it ends at the made-up coast.
     */
    via: [
      { x: -11360, z: -3540 },
      { x: -11385, z: -3200 },
      { x: -11392, z: -2800 },
      { x: -11385, z: -2400 },
    ],
    street: 'Shoreline Highway',
  },
];

/** Cut and fill around a graded pad, and the limits on its plane. */
export const grading = {
  /** Steepest rise of the natural ground above the pad, per meter from its edge (≈35°). */
  cut: 0.7,
  /** Steepest fall below the pad, per meter from its edge (≈27°). */
  fill: 0.5,
  /** Grade along the runway, at most. */
  maxGrade: 0.015,
  /** Lowest the pad may sit above the sea. */
  minElevation: 4,
};

/** The layout of one site, sampling the natural ground with `heightAt`. */
export function airfield(site, { heightAt }) {
  const { center, heading, length, width } = site;
  const fx = Math.sin(heading),
    fz = -Math.cos(heading);
  // Unit vector to the right of the runway heading.
  const rx = -fz,
    rz = fx;
  const along = (t, side = 0) => ({
    x: center.x + fx * t + rx * side,
    z: center.z + fz * t + rz * side,
  });
  const centerline = [along(-length / 2), along(length / 2)];
  const base = { name: site.name, runway: site.runway, road: site.road, kind: site.kind, heading, centerline, width };
  if (site.kind === 'graded') return graded(site, base, along, { fx, fz, rx, rz }, heightAt);

  const { taxiwayOffset: offset } = site;
  const elevation = Math.max(2.5, heightAt(center.x, center.z) + 0.5);
  const taxiways = [
    [along(-length / 2 + 40, offset), along(length / 2 - 40, offset)],
    [along(-length / 2 + 40), along(-length / 2 + 40, offset)],
    [along(length / 2 - 40), along(length / 2 - 40, offset)],
    [along(0), along(0, offset)],
  ];
  const apron = [
    along(-90, offset + 15),
    along(90, offset + 15),
    along(90, offset + 85),
    along(-90, offset + 85),
  ];
  const gate = along(0, offset + 85);
  // One level pad of fill under the runway, taxiway and apron.
  const pad = [
    along(-length / 2 - 40, -45),
    along(length / 2 + 40, -45),
    along(length / 2 + 40, offset + 100),
    along(-length / 2 - 40, offset + 100),
  ];
  return {
    ...base,
    elevation,
    grade: 0,
    taxiways,
    apron,
    pad,
    causeway: [gate, ...site.causeway],
  };
}

function graded(site, base, along, { fx, fz, rx, rz }, heightAt) {
  const { center, length, width, shoulder, apron: size } = site;
  const half = width / 2 + shoulder;
  // The apron goes on the higher, inland side.
  let left = 0,
    right = 0;
  for (let t = -length / 2; t <= length / 2; t += 50) {
    left += heightAt(along(t, -120).x, along(t, -120).z);
    right += heightAt(along(t, 120).x, along(t, 120).z);
  }
  const side = site.side ?? (left > right ? -1 : 1);
  // A plane along the runway through the natural ground: least squares, then capped.
  let n = 0,
    st = 0,
    se = 0,
    stt = 0,
    ste = 0;
  for (let t = -length / 2; t <= length / 2; t += 10)
    for (let s = -half; s <= half; s += 10) {
      const p = along(t, s);
      const e = heightAt(p.x, p.z);
      n++;
      st += t;
      se += e;
      stt += t * t;
      ste += t * e;
    }
  const fitted = Math.max(-grading.maxGrade, Math.min(grading.maxGrade, (n * ste - st * se) / (n * stt - st * st)));
  const level = site.elevation !== undefined;
  const grade = level ? 0 : fitted;
  const elevation = level ? site.elevation : Math.max(se / n - (grade * st) / n, grading.minElevation + (Math.abs(grade) * length) / 2);
  const at = size.at ?? 0;
  const apron = [
    along(at - size.along / 2, side * half),
    along(at + size.along / 2, side * half),
    along(at + size.along / 2, side * (half + size.depth)),
    along(at - size.along / 2, side * (half + size.depth)),
  ];
  const taxiways = [[along(at), along(at, side * half)]];
  // A base's grounds, behind its flight line.
  const back = site.grounds?.depth ?? 0;
  const grounds = back
    ? [
        along(at - size.along / 2, side * (half + size.depth)),
        along(at + size.along / 2, side * (half + size.depth)),
        along(at + size.along / 2, side * (half + size.depth + back)),
        along(at - size.along / 2, side * (half + size.depth + back)),
      ]
    : null;
  // A road shelf beside the runway, from its far end to the flight line (`site.shelf`).
  const shelf = site.shelf ?? 0;
  const shelfEnd = at - size.along / 2;
  const gate = shelf ? along(shelfEnd, side * (half + shelf / 2)) : along(at, side * (half + size.depth + back));
  // The road's own path, gate first, before it heads for the nearest street (or `site.street`).
  const route = shelf ? [gate, along(-length / 2 + 20, side * (half + shelf / 2)), ...(site.via ?? [])] : [gate];
  // Where you arrive: inside the gate.
  const arrival = shelf ? along(shelfEnd + 30, side * (half + 35)) : null;
  // The apron is level at the runway's height beside it.
  const apronElevation = elevation + grade * at;
  // In the runway's own frame: t along it, s across (positive to the right).
  const frame = (x, z) => ({ t: (x - center.x) * fx + (z - center.z) * fz, s: (x - center.x) * rx + (z - center.z) * rz });
  const s0 = side > 0 ? half : -half - size.depth - back,
    s1 = side > 0 ? half + size.depth + back : -half;
  /** Distance to the pad (runway strip or apron), and the pad's height at its nearest point. */
  const padAt = (x, z) => {
    const { t, s } = frame(x, z);
    const end = length / 2 + shoulder;
    const dRun = Math.hypot(Math.max(0, Math.abs(t) - end), Math.max(0, Math.abs(s) - half));
    const dApron = Math.hypot(Math.max(0, Math.abs(t - at) - size.along / 2), Math.max(0, s0 - s, s - s1));
    const dShelf = shelf ? Math.hypot(Math.max(0, -length / 2 - t, t - shelfEnd), side > 0 ? Math.max(0, half - s, s - half - shelf) : Math.max(0, s + half, -half - shelf - s)) : Infinity;
    if (dShelf < Math.min(dApron, dRun)) return { distance: dShelf, height: apronElevation };
    if (dApron < dRun) return { distance: dApron, height: apronElevation };
    return { distance: dRun, height: elevation + grade * Math.max(-end, Math.min(end, t)) };
  };
  // How far the cut and fill could possibly reach: the tallest difference over the gentler slope.
  const fill = site.fill ?? grading.fill;
  const reach = Math.max(length / 2, Math.abs(at) + size.along / 2) + half + size.depth + back + Math.max(160, (elevation + 30) / fill);
  return {
    ...base,
    military: Boolean(site.military),
    elevation,
    apronElevation,
    grade,
    taxiways,
    apron,
    grounds,
    gate,
    route,
    street: site.street ?? null,
    arrival,
    side,
    fill,
    beach: site.fill !== undefined,
    padAt,
    box: { x: center.x, z: center.z, reach },
  };
}
