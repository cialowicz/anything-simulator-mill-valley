// Short ribbons share cross sections, including through the off-camber cuts.
// Keep paint close to the road. Depth layers separate the stripes at a distance.
import { MeshData, shade, type Vec3 } from './lowpoly';
import { placedMesh } from './farm-models';
import { pixelText, textWidth } from './pixel-font';
import { approachWidth, apron, loop, pitEdge, plaza, teamColors, type Lagunitas } from './lagunitas';
import { branchIndex, lineMarks, barrier, curb, cushion, hasCurb, offset, runoff, span, tunnel, widthAt, type Profile, type Station } from './ridge-profile';
import { turnRadius, type Section } from './race-access';
import type { Terrain } from './map';

const approachAsphalt = 0x535655;
const asphalt = 0x46494b, white = 0xf2efdc, red = 0xc64638, pine = 0x16534e, gold = 0xf7ae42;
const steel = 0x384447, stone = 0xa7a499, timber = 0xad7644, dark = 0x252f34;

type Pose = { x: number; z: number; y: number; yaw: number };
function place(mesh: MeshData, p: Pose, part: MeshData, yaw = p.yaw) {
  mesh.append(placedMesh(part, p.x, p.y, p.z, yaw));
}

function sign(mesh: MeshData, p: Pose, label: string, scale: number, color = pine, ink = white) {
  const m = new MeshData();
  const w = (textWidth(label) + 4) * scale, h = 8 * scale;
  for (const side of [-1, 1]) m.box(w * 0.36 * side, 0.25, 0.1, 0.095, 2.3, 0.095, timber);
  m.box(0, 1.25, 0, w, h, 0.13, color);
  pixelText(m, label, 0, 1.25, -0.076, scale, ink, 0);
  place(mesh, p, m, p.yaw + Math.PI);
}

function vertex(p: Station, d: number, h = 0): Vec3 {
  const { x, y, z } = offset(p, d);
  return [x, y + h, z];
}

function asphaltRow(p: Station, length: number) {
  const s = p.s % length;
  let i = 0;
  while (i + 1 < lineMarks.length && lineMarks[i + 1][0] <= s) i++;
  const a = lineMarks[i], b = lineMarks[i + 1] ?? lineMarks[0];
  const t = (s - a[0]) / ((b[0] || length) - a[0]);
  const blend = t * t * (3 - 2 * t);
  const d = a[1] + (b[1] - a[1]) * blend;
  const wear = (a[2] + (b[2] - a[2]) * blend) * (0.156 + 0.014 * Math.sin(s * 0.56));
  const w = widthAt(s);
  // Two soft tire bands blended into the asphalt itself, with no overlay
  // to flicker at speed. The edges always meet the curbs at the survey width.
  return [[-w, 0], [d - 2, 0], [d - 0.86, 1], [d, 0.61], [d + 0.86, 1], [d + 2, 0], [w, 0]]
    .map(([x, strength]) => ({ point: vertex(p, x), color: shade(asphalt, -wear * strength) }));
}

function surface(m: MeshData, pavement: MeshData, line: Profile, terrain: Terrain) {
  const race = line.circuit;
  let row = race ? asphaltRow(line.points[0], line.length) : [];
  for (let i = 1; i < line.points.length; i++) {
    const a = line.points[i - 1], b = line.points[i];
    const s = (a.s + b.s) / 2;
    const strip = (l: number, r: number, color: number, h = 0, l2 = l, r2 = r) => {
      pavement.polygon([vertex(a, l, h), vertex(a, r, h), vertex(b, r2, h), vertex(b, l2, h)], color, h > 0.01 ? 18 : 7);
    };
    const wall = (x: number, y: number, top: number, color: number, x2 = x) => {
      const v = [vertex(a, x, y), vertex(a, x, top), vertex(b, x2, top), vertex(b, x2, y)];
      m.polygon(v, color).polygon(v.reverse(), color);
    };
    const guard = (x: number, x2: number) => {
      wall(x, -0.16, 0.72, stone, x2);
      wall(x, 0.72, 0.86, steel, x2);
      const w = Math.sign(x) * 0.31;
      strip(Math.min(x, x + w), Math.max(x, x + w), white, 0.86, Math.min(x2, x2 + w), Math.max(x2, x2 + w));
    };
    const bridge = span(s, race);
    const crossing = race && Math.abs(s - 975) < 33;
    const w = race ? widthAt(a.s) : approachWidth(a.s), v = race ? widthAt(b.s) : approachWidth(b.s);
    const outer = race ? w + runoff(a.s, -1) : w, next = race ? v + runoff(b.s, -1) : v;
    const right = race ? w + runoff(a.s, 1) : w, rightNext = race ? v + runoff(b.s, 1) : v;
    if (race) {
      const nextRow = asphaltRow(b, line.length);
      for (let k = 1; k < row.length; k++) {
        const quad = [row[k - 1], row[k], nextRow[k], nextRow[k - 1]];
        pavement.polygon(quad.map(q => q.point), quad.map(q => q.color), 7);
      }
      row = nextRow;
      for (const side of [-1, 1]) {
        const bands = (start: number, end: number, color: number, lift: number) =>
          strip(w * side + start, w * side + end, color, lift, v * side + start, v * side + end);
        const trap = runoff(s, side) > 6;
        const color = trap ? 0xc7ad83 : bridge ? 0x858371 : 0x929257;
        if (side === 1) strip(w, right, color, 0, v, rightNext);
        else strip(-outer, -w, color, 0, -next, -v);
        if (trap) bands(side > 0 ? 0 : -2, side > 0 ? 2 : 0, 0x8c8a77, 0.006);
        if (hasCurb(a, b, side)) {
          // Keep the corners just above the runoff paint. Four facets meet
          // at the same raised center the suspension crosses.
          const left = side > 0 ? 0 : -curb.width, right = left + curb.width;
          const corners = [
            vertex(a, w * side + left, 0.008), vertex(a, w * side + right, 0.008),
            vertex(b, v * side + right, 0.008), vertex(b, v * side + left, 0.008),
          ];
          const p = line.at(s, side * (widthAt(s) + curb.width / 2));
          const top: Vec3 = [p.x, p.y + curb.height, p.z];
          for (let j = 0; j < 4; j++) pavement.polygon([corners[j], corners[(j + 1) % 4], top], i % 2 ? red : white, 18);
        }
        bands(side > 0 ? -0.28 : 0.08, side > 0 ? -0.08 : 0.28, white, 0.012);
        const x = barrier(a.s, side), x2 = barrier(b.s, side);
        if (x !== null && x2 !== null) {
          // Interlocking low pads. Only the larger gravel beds get the
          // contrasting cream sections, so the forest still reads behind them.
          const h = cushion.height, back = x + side * cushion.thickness, back2 = x2 + side * cushion.thickness;
          const face = trap && i % 6 < 2 ? 0xe1deca : i % 2 ? 0x396859 : 0x335e54;
          const front = [vertex(a, x, -0.06), vertex(a, x, h), vertex(b, x2, h), vertex(b, x2, -0.06)];
          const rear = [vertex(a, back, -0.45), vertex(a, back, h), vertex(b, back2, h), vertex(b, back2, -0.45)];
          m.polygon(side > 0 ? front : front.reverse(), face);
          m.polygon(side > 0 ? rear.reverse() : rear, 0x3c5147);
          strip(Math.min(x, back), Math.max(x, back), trap ? face : 0x647d6d, h, Math.min(x2, back2), Math.max(x2, back2));
          if (side > 0 && (barrier(a.s - 5, side) === null || barrier(b.s + 5, side) === null)) {
            const end = barrier(a.s - 5, side) === null ? a : b;
            const d = end === a ? x : x2;
            const cap = [vertex(end, d, 0), vertex(end, d + cushion.thickness, 0), vertex(end, d + cushion.thickness, h), vertex(end, d, h)];
            m.polygon(cap, gold).polygon(cap.reverse(), gold);
          }
        }
      }
      if (s > 220 && s < 910) {
        strip(w, pitEdge(a.s), 0x646867, 0.009, v, pitEdge(b.s));
        if (s > 344 && s < 785) {
          if (s >= apron.start && s <= apron.end) {
            strip(pitEdge(a.s), apron.edge, 0x9b9c93, 0.006, pitEdge(b.s), apron.edge);
            strip(apron.edge - 0.4, apron.edge - 0.23, white, 0.025);
          }
          strip(11.2, 11.4, white, 0.025);
          strip(19.6, 19.8, gold, 0.025);
        }
      }
    } else {
      strip(-w, w, approachAsphalt, 0, -v, v);
      strip(-0.1, 0.1, 0xf1c765, 0.012);
      strip(-3.75, -3.58, white, 0.012);
      if (Math.abs(s - line.points[branchIndex].s) > 10) {
        strip(3.58, w, 0xbcb6a6, 0.02, 3.58, v);
        strip(3.5, 3.68, white, 0.045);
      }
      if (tunnel(s)) {
        const roof = [vertex(a, -6.5, 6.3), vertex(b, -6.5, 6.3), vertex(b, 6.5, 6.3), vertex(a, 6.5, 6.3)];
        m.polygon(roof, 0x545b5a);
        strip(-6.5, 6.5, 0x7d854e, 6.75);
        for (const side of [-1, 1]) {
          const d = 6.3 * side;
          wall(d, -0.6, 6.75, i % 2 ? 0x908f83 : 0x939184);
          wall(d * 0.993, 0.35, 1.25, pine);
          wall(d * 0.992, 1.25, 1.38, gold);
          if (i % 3 === 0) place(m, offset(a, d * 0.97), new MeshData().box(0, 5.25, 0, 0.26, 0.19, 2.2, 0xffefb5));
        }
      }
      if (bridge) for (const side of [-1, 1]) guard(side * 6.1, side * 6.1);
    }
    const bottom = crossing ? -2.02 : bridge ? -1.55 : -0.7;
    wall(-outer, bottom, 0, bridge ? steel : 0x726858, -next);
    wall(right, bottom, 0, bridge ? steel : 0x726858, rightNext);
    if (crossing) {
      m.polygon([vertex(a, -outer, -2.02), vertex(b, -next, -2.02), vertex(b, rightNext, -2.02), vertex(a, right, -2.02)], stone);
    }
    if (bridge) {
      m.polygon([vertex(a, -outer, -1.55), vertex(b, -next, -1.55), vertex(b, rightNext, -1.55), vertex(a, right, -1.55)], steel);
      if (i % 8 === 0) {
        const h = a.y - terrain.heightAt(a.x, a.z);
        if (h <= 2) continue;
        const pier = new MeshData();
        pier.box(0, -2.2, 0, outer * 1.75, 1.4, 3.3, stone, [1.24, 1]);
        for (const d of [-3, 3]) pier.box(d, -h / 2 - 2, 0, 2.5, h + 1, 3, 0x938f80, [0.78, 0.9]);
        place(m, offset(a, 0), pier);
      }
    }
  }
}

function fixtures(m: MeshData, course: Lagunitas) {
  const { lap, access } = course;
  for (const turn of [1190, 1590, 2600, 3750, 4770, 5200]) {
    for (const d of [150, 100, 50]) {
      const p = lap.at(turn - d, -widthAt(turn - d) - runoff(turn - d, -1) - 1.6);
      sign(m, { ...p, y: p.y + 0.76 }, String(d), 0.155, white, dark);
    }
  }
  for (const d of [1912, 2027]) {
    const arch = new MeshData();
    arch.box(0, 6.74, 0, 16, 0.95, 1.4, stone);
    arch.box(0, 6.43, 0, 13, 0.18, 1.5, gold);
    for (const side of [-1, 1]) {
      arch.box(side * 7.25, 3, 0, 2, 7.1, 1.8, 0xb4af99);
      for (let i = 0; i < 6; i++) arch.box(side * 6.44, 0.42 + 0.52 * i, 0, 0.4, 0.52, 1.88, i % 2 ? dark : gold);
    }
    place(m, access.at(d), arch);
  }
  sign(m, access.at(25, 4.8), 'LAGUNITAS RIDGE', 0.087);
  sign(m, access.at(1855, -5.2), 'PADDOCK', 0.1);
  // The board of vehicles, before an empty bay, turned to whoever arrives and the lane.
  const board = lap.at(545, 22.1);
  sign(m, { ...board, yaw: board.yaw - Math.PI / 3 }, 'ANY CAR', 0.075, gold, dark);

  const gate = new MeshData();
  for (let i = 0; i < 30; i++) for (let j = 0; j < 3; j++)
    gate.box((i - 14.5) * 0.5, 0.018, j * 0.5, 0.5, 0.018, 0.5, (i + j) % 2 ? white : dark);
  for (const x of [15.4, -10]) gate.box(x, 3.45, 0, 0.48, 7.55, 0.65, steel);
  gate.box(2.7, 7.35, 0, 26, 1.72, 0.7, pine);
  gate.box(2.7, 6.51, 0, 26, 0.11, 0.72, gold);
  pixelText(gate, 'LAGUNITAS RIDGE', 0, 7.36, -0.366, 0.18, white, 0);
  gate.box(0, 5.96, 0, 4.6, 1, 0.4, dark);
  for (let i = -2; i <= 2; i++) for (const h of [5.74, 6.16])
    gate.cylinder([i * 0.86, h, -0.21], [i * 0.86, h, -0.27], 0.165, 0.165, 10, 0x722a24);
  const start = lap.at(643);
  place(m, start, gate, start.yaw + Math.PI);
  for (let i = 0; i < 12; i++) {
    const grid = new MeshData().box(0, 0.025, 0, 3, 0.02, 0.16, white);
    for (const d of [-1.43, 1.43]) grid.box(d, 0.026, 0.63, 0.14, 0.02, 1.26, white);
    place(m, lap.at(634 - i * 9, i % 2 ? -3.6 : 3.6), grid);
  }
}

export function ridgeMesh(course: Lagunitas, terrain: Terrain) {
  const scenery = new MeshData(), pavement = new MeshData();
  surface(scenery, pavement, course.lap, terrain);
  surface(scenery, pavement, course.access, terrain);
  fixtures(scenery, course);
  grounds(scenery, pavement, course, terrain);
  visitorRoutes(scenery, pavement, course, terrain);
  return { scenery, pavement };
}

function grounds(m: MeshData, pavement: MeshData, course: Lagunitas, terrain: Terrain) {
  for (const p of course.stands) {
    const stand = new MeshData(), w = p.length;
    for (let row = 0; row < p.rows; row++) {
      const y = (row + 1) * 0.36, z = (row + 0.5 - p.rows / 2) * 1.2;
      stand.box(0, y - 0.2, z, w, 0.4, 1.2, row % 2 ? 0x98623f : timber);
      for (const side of [-1, 1]) {
        stand.box(side * (w / 4 - 0.18), y + 0.23, z + 0.28, w / 2 - 2.4, 0.12, 0.45, 0xd6a468);
        stand.box(side * (w / 4 - 0.18), y + 0.12, z + 0.28, w / 2 - 2.6, 0.23, 0.13, steel);
      }
    }
    const last = p.rows * 0.6;
    for (let x = 1 - w / 2; x < w / 2; x += 4) {
      const h = p.rows * 0.36 + (p.name === 'Grid' ? 3.1 : 1);
      stand.box(x, h / 2 - 0.4, last, 0.19, h + 0.8, 0.2, steel);
      for (let r = 1; r < p.rows; r += 3) stand.box(x, r * 0.18 - 0.25, r * 1.2 - last, 0.25, r * 0.36 + 0.8, 0.24, 0x725339);
    }
    stand.box(0, p.rows * 0.36 + 1, last, w, 0.12, 0.12, timber);
    if (p.name === 'Grid') {
      stand.box(0, 6.38, last - 2.9, w + 1, 0.22, 7.3, pine);
      stand.box(0, 6.3, last - 6.55, w + 1, 0.32, 0.16, timber);
      for (let x = 2 - w / 2; x < w / 2; x += 8) stand.box(x, 4.24, last - 5.72, 0.16, 4.28, 0.16, steel);
    }
    place(m, p, stand);
  }

  const colors = teamColors;
  for (let i = 0; i < 12; i++) {
    const bay = new MeshData(), color = colors[Math.floor(i / 2)];
    // The open side looks left, over the pit wall and toward the grandstand.
    bay.box(0, -0.2, 0, 10, 0.42, 11, stone);
    bay.box(0, 4.85, 0, 10.06, 0.26, 12, 0xced2c8);
    bay.box(0, 2.36, 5.25, 10, 4.92, 0.36, 0xa0a398);
    bay.box(-4.86, 2.36, 1.9, 0.28, 4.92, 7.2, 0x747e7b);
    bay.box(-4.86, 2.36, -5.3, 0.32, 4.92, 0.32, color);
    bay.box(0, 4.31, -5.64, 10, 1, 0.4, color);
    pixelText(bay, String(i + 1).padStart(2, '0'), 3.7, 4.3, -5.866, 0.128, white, 0);
    bay.box(0, 0.62, 4.66, 8.8, 1.24, 1.05, color);
    bay.box(0, 1.27, 4.66, 9, 0.09, 1.3, steel);
    bay.box(2.5, 0.56, 0, 1.5, 1, 0.84, color);
    for (let j = 0; j < 4; j++) {
      const y = 0.03 + j * 0.39;
      bay.cylinder([-3.65, y, -2], [-3.65, y + 0.37, -2], 0.51, 0.51, 12, 0x242629);
      bay.cylinder([-3.65, y + 0.14, -2], [-3.65, y + 0.19, -2], 0.52, 0.52, 12, gold);
    }
    const p = course.lap.at(505 + i * 10, 28);
    place(m, p, bay, p.yaw + Math.PI / 2);
  }
  const booth = new MeshData();
  booth.box(0, 2.8, 0, 10, 5.9, 8, 0xdad7bd);
  booth.box(0, 6.57, 0, 10.1, 1.75, 8.1, 0x496a76);
  booth.box(0, 7.55, 0, 11, 0.26, 9, pine);
  booth.box(0, 4.98, -4, 10, 1.22, 0.3, dark);
  pixelText(booth, 'TIMING', 0, 4.98, -4.166, 0.17, white, 0);
  const timing = course.lap.at(643, 28);
  place(m, timing, booth, timing.yaw + Math.PI / 2);

  // Turnaround and the gravel gathering place. Leave the inner island planted.
  // The road shader picks earth grain on warm colors and asphalt on gray.
  pavement.box(plaza.x, plaza.y - 0.32, plaza.z, 56, 0.64, 48, { bottom: 0x907d61, top: 0xbfa982 });
  const rim = Array.from({ length: 40 }, (_, i): Vec3 => {
    const a = i * Math.PI / 20;
    return [loop.x + 22 * Math.cos(a), loop.y + 0.01, loop.z + 22 * Math.sin(a)];
  });
  m.loft([rim.map(([x, , z]) => [x, loop.y - 0.56, z]), rim], approachAsphalt, false);
  // Above the overlapping plaza edge, below the approach and its markings.
  // Leave an actual opening for the island, even when depth bias grows
  // large at altitude.
  const inner = rim.map(([x, y, z]): Vec3 => [loop.x + (x - loop.x) * 0.44, y, loop.z + (z - loop.z) * 0.44]);
  for (let i = 0; i < rim.length; i++) {
    const next = (i + 1) % rim.length;
    pavement.polygon([rim[i], inner[i], inner[next], rim[next]], approachAsphalt, 3);
  }
  m.cylinder([loop.x, loop.y, loop.z], [loop.x, loop.y + 0.12, loop.z], 10, 10, 32, 0x7e924a);
  for (let i = 0; i < 7; i++) {
    const x = loop.x + 6 * Math.sin(i * 1.7), z = loop.z + 6 * Math.cos(i * 1.7);
    m.cylinder([x, loop.y, z], [x, loop.y + 1.2, z], 1.7, 1, 7, 0x536c3e);
  }
  for (let i = 0; i < 5; i++) {
    const tent = new MeshData();
    const color = colors[i];
    for (const x of [-3.7, 3.7]) for (const z of [-3.7, 3.7]) tent.box(x, 1.3, z, 0.11, 2.75, 0.11, steel);
    tent.box(0, 2.74, 0, 8, 0.42, 8, color);
    tent.box(0, 3.72, 0, 8.1, 1.55, 8.1, white, [0.26, 0.04]);
    tent.box(0, 0.56, 1, 5, 1.12, 1, color);
    tent.box(0, 1.14, 1, 5.2, 0.09, 1.15, timber);
    pixelText(tent, ['ENTRY', 'TEAMS', 'WATER', 'FOOD', 'INFO'][i], 0, 2.73, -4.016, 0.067, white, 0);
    place(m, { x: plaza.x + (i - 2) * 10, y: plaza.y, z: plaza.z - 17, yaw: Math.PI }, tent);
  }
  for (const b of course.stops) {
    if (b.name === 'paddock') continue;
    const p = course.ground(b.x, b.z, 1e4);
    const y = p?.y ?? terrain.heightAt(b.x, b.z);
    sign(m, { x: b.x - 4, y, z: b.z - 4, yaw: Math.PI }, b.name.toUpperCase(), 0.072);
  }
}

function visitorRoutes(m: MeshData, pavement: MeshData, course: Lagunitas, terrain: Terrain) {
  const { routes, lap, access } = course;
  const v = (p: Section, d: number, lift = 0): Vec3 => [p.x + p.nx * d, p.y + lift, p.z + p.nz * d];
  const center = routes.turn;
  const pad = Array.from({ length: 48 }, (_, i): Vec3 => {
    const a = (-i * Math.PI) / 24;
    return [center.x + turnRadius * Math.cos(a), center.y, center.z + turnRadius * Math.sin(a)];
  });
  pavement.polygon(pad, approachAsphalt, 4);
  m.loft([pad.map(([x, y, z]) => [x, y - 1, z] as Vec3).reverse(), pad.reverse()], stone, false);
  // Interrupted outer edge lines leave both the entry and unloading lane open.
  for (let i = 0; i < 48; i++) {
    const a = (i * Math.PI) / 24,
      b = ((i + 1) * Math.PI) / 24;
    const arc = (angle: number, r: number): Vec3 => [center.x + r * Math.cos(angle), center.y + 0.012, center.z + r * Math.sin(angle)];
    const mid = arc((a + b) / 2, turnRadius - 0.6);
    if (routes.nearest(mid[0], mid[2], 0.8)) continue;
    pavement.polygon([arc(a, 21.5), arc(a, 21.3), arc(b, 21.3), arc(b, 21.5)], white, 17);
  }
  // A marked pull-up space just beyond the last parked transporter.
  for (const d of [36, 42]) {
    const stripe = new MeshData().box(0, 0.024, 0, 0.14, 0.016, 24, white);
    place(pavement, lap.at(634, d), stripe);
  }
  for (const { p, height, wood } of routes.supports) {
    const base = new MeshData();
    base.box(0, -0.8, 0, p.half * 2 + 0.1, 0.48, 0.85, wood ? timber : stone);
    for (const side of [-1, 1]) base.box(side * 0.76, -height / 2 - 0.7, 0, 0.38, height + 0.5, 0.52, wood ? timber : stone);
    place(m, { ...p, yaw: Math.atan2(-p.nz, p.nx) }, base);
  }
  for (const { a, b, motor, raised, timber: wood } of routes.stretches) {
    const strip = (l: number, r: number, color: number, layer: number, l2 = l, r2 = r) => {
      const h = layer > 12 ? 0.012 : 0;
      pavement.polygon([v(a, l, h), v(a, r, h), v(b, r2, h), v(b, l2, h)], color, layer);
    };
    const color = motor ? approachAsphalt : raised ? (wood ? 0xab8254 : 0xaab0a6) : 0xc6a976;
    strip(-a.half, a.half, color, motor ? 6 : 5, -b.half, b.half);
    if (motor && a.along > 10 && a.along < 285) {
      strip(-0.075, 0.075, 0xf1c765, 17);
      for (const side of [-1, 1]) {
        const d = side * (a.half - 0.18),
          e = side * (b.half - 0.18);
        strip(d - 0.065, d + 0.065, white, 17, e - 0.065, e + 0.065);
      }
    }
    const depth = raised ? 0.6 : 0.85;
    for (const side of [-1, 1]) {
      const d = a.half * side,
        e = b.half * side;
      const face = [v(a, d), v(b, e), v(b, e, -depth), v(a, d, -depth)];
      m.polygon(side < 0 ? face : face.reverse(), raised ? (wood ? timber : pine) : 0x887663);
    }
    if (!raised) continue;
    m.polygon([v(a, -a.half, -depth), v(b, -b.half, -depth), v(b, b.half, -depth), v(a, a.half, -depth)], steel);
    // Split rails with slim uprights, shared with the railing contacts.
    for (const side of [-1, 1]) {
      const d = (a.half + 0.06) * side;
      m.box(...v(a, d, 0.53), 0.13, 1.12, 0.13, wood ? timber : steel);
      for (const h of [0.46, 1.04]) m.cylinder(v(a, d, h), v(b, d, h), 0.07, 0.07, 5, wood ? timber : h > 1 ? pine : stone);
    }
    if (wood) {
      // Thin transverse seams suggest planks at walking distance.
      for (let t = 0; t < 1; t += 0.125) {
        const p = { ...a, x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
        const q = { ...p, x: p.x + a.nz * 0.018, z: p.z - a.nx * 0.018 };
        pavement.polygon([v(p, -1, 0.003), v(p, 1, 0.003), v(q, 1, 0.003), v(q, -1, 0.003)], 0x735434, 9);
      }
    }
  }
  // The existing stream passes under the approach and the flared junction.
  // Frame both ends of the covered section where it meets the graded banks.
  for (const [x, z, yaw] of [[-5443.5, -4063.7, -0.62], [-5470.4, -4052, Math.PI / 2]]) {
    const mouth = new MeshData();
    mouth.box(0, 0.04, 0, 2.2, 0.6, 0.24, dark);
    mouth.box(0, 0.39, 0, 2.8, 0.17, 0.57, stone);
    for (const side of [-1, 1]) mouth.box(side * 1.19, -0.04, 0, 0.26, 0.77, 0.54, stone);
    place(m, { x, z, yaw, y: terrain.heightAt(x, z) }, mouth);
  }
  // Flush zebra crossing in line with the existing approach sidewalk.
  for (let ds = -9; ds <= 9; ds += 1.2) {
    const p = access.at(routes.junction + ds, 4.75);
    place(pavement, p, new MeshData().box(0, 0.026, 0, 1.9, 0.015, 0.52, white));
  }
  sign(m, access.at(routes.junction - 19, 6.8), 'PADDOCK >', 0.105);
  sign(m, access.at(routes.junction + 22, 6.7), 'VISITORS', 0.095);
  sign(m, { ...lap.at(657, 49), yaw: lap.at(691).yaw + Math.PI }, 'GARAGES', 0.09);
  sign(m, { x: -5583, y: 367.65, z: -4078, yaw: -Math.PI / 2 }, 'STANDS', 0.082);
  for (const [s, d, label] of [
    [519, 64, 'FOOTBRIDGE'],
    [503, 65, 'TENTS'],
    [557, -48, 'GRID'],
    [581, -48, 'BRAKING'],
    [818, -48, 'BRAKING'],
  ] as const) {
    const p = lap.at(s, d);
    sign(m, { ...p, y: terrain.heightAt(p.x, p.z), yaw: p.yaw + (label === 'FOOTBRIDGE' ? Math.PI : 0) }, label, 0.078);
  }
}
