// Dense masks cut from the reference sheets (specs/50-vehicle-silhouettes.md#closer-fit), and
// the model's own three straight views drawn the same way: outline, glass and black trim.
// Both are framed by the car's own bounds (side: nose to tail; ends: side to side; ground to roof),
// and the sheet is stretched to the model's proportions, which come from the real car (the
// generated sheets run tall). The sheets' ends are framed by the widest row between 12% and 55%
// of the height (fixture.py), so a fit with `band` frames the model's ends the same way, leaving
// out mirrors and whatever else stands out up high; the hatchback, fitted first, keeps the
// side-to-side frame its limits were set with.
import { readFileSync } from 'node:fs';
import type { VehicleSpec } from '../../../src/gameplay/vehicles';
import { assemble, vertices, type Part } from '../../../src/gallery-parts';
import type { VehicleModel } from '../../../src/world/models/types';

/**
 * What a refitted vehicle must reach in every view, or in each of front, side and rear; a null
 * class (or view) isn't scored (say why beside it). Bikes (`kind: 'bike'`) are thin frames:
 * their wheels count as solid discs side on, silver the sheet can't tell from its backdrop
 * counts as nothing, masks grow by `dilate` cells before they are compared, and the paint
 * (frame, bodywork) is scored on its own. A `band` fit frames its end views by the widest the
 * vehicle is between 12% and 55% of its height, as its sheet is (the heavy vehicles).
 */
type Limit = number | null;
type Limits = Limit | [Limit, Limit, Limit];
export type Fit = { outline: number | [Limit, Limit, Limit]; glass: Limits; black: Limits; paint?: Limits; kind?: 'bike'; dilate?: number; band?: boolean };

/** A fit's limit for one class in one view (0 front, 1 side, 2 rear). */
export const limitFor = (l: Limits | number | undefined, view: number): Limit => (Array.isArray(l) ? l[view] : (l ?? null));
const car: Fit = { outline: 0.93, glass: 0.8, black: 0.45 };
// Bikes: no glass anywhere, so glass is null. Their sheets are cut without hole filling, the
// wheels scored as discs, and the masks grown two cells so a thin tube a cell off still counts.
// Each limit sits just under what the refitted model reaches.
const bike = (outline: number, paint: number | null, black: number): Fit => ({ outline, glass: null, black, paint, kind: 'bike', dilate: 2 });

/** The vehicles refitted to their sheets' dense masks, in their real dimensions, and their limits. */
export const closerFit: Record<string, Fit> = {
  hatchback: car,
  // Cars hold 0.93 / 0.80 / 0.45 in every view, except where the sheet can't be matched for a
  // reason in the sheet rather than the model:
  // The Sienna's sheet draws its tires a third wider than the real 235 mm ones and further in,
  // and scatters black through its grille's chrome and along its window frames.
  minivan: { ...car, black: [0.38, 0.33, 0.45] },
  wagon: car,
  // The RS 6's tinted side glass reads as black or paint over most of its area (about 60%
  // black, 8% paint), so neither the glass nor the black can line up there.
  rs6: { ...car, glass: [0.8, 0.24, 0.8], black: [0.45, 0.18, 0.45] },
  // The Cayman's sheet shows its wrapped windshield through the side, where the model's is a
  // flat pane; its hatch glass sits between the sails, narrower than the roof's crown, which
  // the model's rear glass spans; and its side black is scattered round its black wheels.
  sport: { ...car, glass: [0.8, 0.57, 0.53], black: [0.45, 0.23, 0.45] },
  // Aircraft (scripts/vehicles/sheets/air.py) score a tolerant overlap in front, side and rear.
  // Their sheets' end views run tall for their span (the Cessna's by half), so a wing, strut or
  // gear leg in real proportions can't sit where the sheet draws it: the end views' outlines
  // are held lower than the side's. Black is mostly tires, which stand at the gear points the
  // physics uses rather than where a sheet draws them, so it's scored only where it's a part
  // of the form (intakes, a radial's face, a painted stripe). Rear glass is a sliver behind a
  // fin at best.
  plane: { outline: [0.63, 0.9, 0.5], glass: [0.87, 0.78, null], black: null },
  cub: { outline: [0.61, 0.88, 0.59], glass: [0.92, 0.67, null], black: [null, 0.37, null] },
  beaver: { outline: [0.74, 0.76, 0.67], glass: [0.84, 0.45, null], black: [0.65, null, null] },
  // Dark grey: its shaded underside reads as black on the sheet.
  spooky: { outline: [0.71, 0.84, 0.6], glass: [0.33, 0.48, null], black: null },
  f16: { outline: [0.72, 0.88, 0.75], glass: [0.84, 0.82, null], black: [0.42, null, null] },
  // The TS-11's sheet draws its canopy clear, the seats showing through, so its glass reads as
  // paint and isn't scored; side on, its only black is the tires and the intake's sliver.
  jet: { outline: [0.89, 0.96, 0.89], glass: null, black: [0.45, null, 0.32] },
  bmx: bike(0.71, 0.56, 0.35),
  roadBike: bike(0.68, 0.51, 0.37),
  // Head-on the sheet's suspension fork and brace read as paint, where the model's are black and silver.
  mountainBike: bike(0.6, 0.18, 0.37),
  dirtBike: bike(0.68, 0.37, 0.24),
  // The sheet's dark purple reads half as black trim.
  sportBike: bike(0.78, 0.37, 0.32),
  scooter: bike(0.68, 0.57, 0.08),
  // A black bike: its sheet's paint reads as black trim and its chrome as paint, so paint isn't scored.
  cruiser: bike(0.63, null, 0.15),
  // Boats stand on their hulls' bottoms: keels, drives and props below are judged by eye.
  // Head-on its only black is the windshield's thin frame.
  runabout: { outline: 0.9, glass: 0.5, black: null },
  // Its gun and open screen leave little glass from behind; head-on black is the screen's frame.
  seaPickle: { outline: 0.86, glass: 0.35, black: null },
  // Its only black in the sheet is the sterndrives, below the hull.
  speedboat: { outline: 0.9, glass: 0.58, black: null },
  // From behind, the visor hides behind the bars and the saddle.
  jetski: { outline: 0.88, glass: null, black: 0.5 },
  // The mast stays where the sail's physics puts it (spec), 0.8 m aft of the sheet's, so the rig's
  // side envelope peaks later; the sheet has no glass or black to speak of (a few ports, a stripe).
  sloop: { outline: 0.7, glass: null, black: null },
  // The sheet's windows read as black, not glass; its cockpit's lower bulwark aft is drawn at the
  // standing deck's height.
  yacht: { outline: 0.82, glass: null, black: 0.45 },
  // Things (scored by thingScores; outlines only where a class means nothing on the sheet or
  // the model). The helicopters' sheets paint the glass as dark as the body, and their black is
  // a few skid and blade pixels that no model pose matches.
  apache: { outline: 0.74, glass: null, black: null },
  md500: { outline: 0.7, glass: null, black: null },
  // The gyro's only glass is its windscreen, edge-on from the side and hidden from behind; its
  // black is the seats and engine seen through the open pod, posed differently on the sheet.
  gyro: { outline: 0.5, glass: null, black: null },
  // All tubes and wires: grown by a cell to compare at all, and the frame under the wing is
  // held to the pilot's stance, so the sheet's taller one is out of reach. No glass or black.
  glider: { outline: 0.32, glass: null, black: null },
  // No glass or black on the sleigh at all.
  sleigh: { outline: 0.71, glass: null, black: null },
  // The windscreen is edge-on from the side.
  snowmobile: { outline: 0.78, glass: null, black: 0.16 },
  // The sheet's rear shows no glass; the cab's back light is hidden by the bed.
  plow: { outline: 0.74, glass: null, black: 0.09 },
  // The F30's and the Civic's blue paint reads as glass along their sides, and their end views
  // put the rear window lower than their side views do; their sheets' tires are drawn larger
  // than the real ones. The Crown Victoria's black paint reads as body where it catches the
  // light, and its end views are drawn wider at the roof. It's scored in its own livery.
  compact: car,
  sedan: { outline: [0.93, 0.93, 0.91], glass: [0.76, 0.69, 0.43], black: [0.35, 0.34, 0.4] },
  coupe: { outline: [0.92, 0.93, 0.93], glass: [0.71, 0.68, 0.56], black: [0.38, 0.27, 0.45] },
  police: { outline: [0.91, 0.91, 0.89], glass: [0.8, 0.64, 0.71], black: 0.45 },
  suv: car,
  offroad: car,
  // The pickup's paint is black, so the sheet can't tell trim from paint. Its side view is drawn in
  // perspective (the roll bar's near and far posts and its four lamps stand apart), and its track
  // is wider than the sheet's to hold its cornering rating on 32-inch tires: outline 0.918 to 0.92,
  // glass 0.80 to 0.83.
  pickup: { outline: 0.915, glass: 0.78, black: null },
  // Its sheet is drawn 23% stubbier than the real car, so stretched to the real length its tires
  // turn to ellipses the round wheels can't fill (side outline 0.929); and it has little black
  // trim, the side's mostly the thin window seals (0.22).
  maluch: { outline: 0.92, glass: 0.8, black: 0.2, band: true },
  // The sheet's back window is tinted so dark that half of it reads as black (rear glass 0.47,
  // rear black 0.245), and its rear roof and floor shadow stand out from the model's square back
  // (rear outline 0.80).
  bus: { outline: 0.8, glass: 0.45, black: 0.24, band: true },
  // Head-on, the sheet's frame includes the big mirrors' lower loops, so its body is drawn narrower
  // than the model's real width (front outline 0.86).
  schoolBus: { outline: 0.85, glass: 0.8, black: 0.38, band: true },
  // Glass isn't scored: neither back has a window, so the score there is a few stray cells
  // (front 0.88, side 0.79). Its chrome bumper and steps read as backdrop (front outline
  // 0.81), and its black is thin lines and the arches' shade (side 0.16).
  fireEngine: { outline: 0.8, glass: null, black: 0.15, band: true },
  // Glass isn't scored: neither back has a window, so the score there is a few stray cells
  // (front 0.79, side 0.60). The floor's shadow under it reads as body (outline 0.83), and its
  // olive panels' shading as black lines on the side (0.13).
  humvee: { outline: 0.83, glass: null, black: 0.12, band: true },
  // Glass isn't scored: the only glass is a few pixels of the sights. The sheet is far stubbier
  // than the real tank, its road wheels and track squeezed (side outline 0.82), and its only black
  // is the track (side 0.15).
  tank: { outline: 0.82, glass: null, black: 0.15, band: true },
};

/** The sleigh's lead reindeer (the model's first five deer parts: body and legs) against its own sheet. */
export const reindeerFit = { outline: 0.64, glass: null, black: null } satisfies Fit;

export type View = 'front' | 'side' | 'rear';
const views: View[] = ['front', 'side', 'rear'];
/** Labels: 0 none, 1 body, 2 glass, 3 black trim, 4 wheel. */
type Grid = { w: number; h: number; cells: Uint8Array };

/**
 * How a sheet is framed and scored: a car's end views by its body's width; an aircraft's by its
 * whole extents (scripts/vehicles/sheets/air.py); a bike as a car, with the bike rules above. A
 * boat ('boat' in its fixture) stands on its hull's bottom (keels and drives below it left
 * out), spans its full width in every view, counts what its stays, rails and mast enclose as
 * inside (as the sheet's mask does), and its glass is a greyish blue, not a bright blue hull.
 */
export type Kind = 'car' | 'air' | 'bike' | 'boat';

export function sheet(id: string): Record<View, Grid & { aspect: number }> & { kind: Kind } {
  const raw = JSON.parse(readFileSync(new URL(`./sheets/${id}.json`, import.meta.url), 'utf8'));
  const out = { kind: raw.kind ?? 'car' } as Record<View, Grid & { aspect: number }> & { kind: Kind };
  for (const v of views) {
    const { width, aspect, rows } = raw[v] as { width: number; aspect: number; rows: string[] };
    const cells = new Uint8Array(width * rows.length);
    rows.forEach((row, y) => {
      let x = 0;
      for (const run of row.split(' ')) {
        const n = run.length > 1 ? Number(run.slice(1)) : 1;
        cells.fill(Number(run[0]), y * width + x, y * width + x + n);
        x += n;
      }
    });
    out[v] = { w: width, h: rows.length, cells, aspect };
  }
  return out;
}

const red = 0xc83c3c;

/**
 * The spec a model is scored in: painted a red the classes can't mistake, and an aircraft's
 * trim, where it would read as glass (the Cessna's blue stripe), a darker red.
 */
export function scoringSpec(spec: VehicleSpec): VehicleSpec {
  if (spec.kind !== 'plane') return { ...spec, paint: red };
  const t = spec.trim;
  const glassy = t !== undefined && label([(t >> 16) & 255, (t >> 8) & 255, t & 255], 'body') === 2;
  return { ...spec, paint: red, ...(glassy ? { trim: 0x7a2424 } : {}) };
}

/** An aircraft's propellers: each hub, and how far its blades reach. */
export function blades(m: VehicleModel) {
  const out: { hub: number[]; r: number }[] = [];
  const reach = (mesh: { positions: ArrayLike<number> }) => {
    let r = 0;
    for (let i = 0; i < mesh.positions.length; i += 3) r = Math.max(r, Math.hypot(mesh.positions[i], mesh.positions[i + 1]));
    return r;
  };
  if (m.propeller) out.push({ hub: [...m.propeller.hub], r: reach(m.propeller.mesh) });
  for (const h of m.propellers?.hubs ?? []) out.push({ hub: [...h], r: reach(m.propellers!.mesh) });
  return out;
}

/**
 * What an aircraft is drawn with for scoring: no blades (they stand at any angle) and no flaps
 * (stowed, the real ones are flush in the wing the sheets show), but its lamp lenses, as on the sheets.
 */
export function airParts(m: VehicleModel): Part[] {
  const parts = assemble(m).filter((p) => !['effect', 'beam', 'halo', 'deer', 'blade', 'flap'].includes(p.name));
  for (const mesh of [m.navLights?.position, m.navLights?.beacon, m.navLights?.strobe])
    if (mesh?.triangleCount) parts.push({ name: 'nav', mesh, at: [0, 0, 0], pitch: 0 });
  return parts;
}

function label(color: number[], part: string, kind: Kind = 'car') {
  if (part === 'wheel') return 4;
  const [r, g, b] = color.map((c) => c / 255);
  // Light, unsaturated silver: the sheet's cut can't see it on the backdrop.
  if (kind === 'bike' && (Math.max(r, g, b) - Math.min(r, g, b)) / Math.max(r, g, b, 1e-6) < 0.18 && (3 * r + 6 * g + b) / 10 > 145 / 255) return 0;
  if (b > r + 0.08 && g > r && b < 0.72 && (kind !== 'boat' || (b - r) / b < 0.7)) return 2;
  if (Math.max(r, g, b) < 0.36 && Math.max(r, g, b) - Math.min(r, g, b) < 0.08) return 3;
  return 1;
}

/** The model's view, `width` cells across, depth-buffered. Paint it a red the classes can't mistake. */
export function draw(m: VehicleModel, view: View, width: number, kind: Kind = 'car', band = false): Grid & { aspect: number; skip: Uint8Array } {
  const tris: { p: number[][]; k: number }[] = [];
  const parts = kind === 'air' ? airParts(m) : assemble(m).filter((p) => !['effect', 'beam', 'halo', 'deer'].includes(p.name));
  for (const part of parts) {
    const v = vertices(part),
      c = part.mesh.colors;
    for (let i = 0; i + 2 < v.length; i += 3) {
      const mean = [0, 1, 2].map((j) => (c[i * 4 + j] + c[(i + 1) * 4 + j] + c[(i + 2) * 4 + j]) / 3);
      tris.push({ p: [v[i], v[i + 1], v[i + 2]], k: label(mean, part.name, kind) });
    }
  }
  const u = (p: number[]) => (view === 'side' ? p[2] : view === 'front' ? -p[0] : p[0]);
  const depth = (p: number[]) => (view === 'side' ? p[0] : view === 'front' ? p[2] : -p[2]);
  let u0 = Infinity,
    u1 = -Infinity,
    top = 0,
    bottom = 0;
  for (const { p } of tris) for (const q of p) top = Math.max(top, q[1]);
  // A car's end views are framed like the sheet's: by the width below 55% of the height (mirrors
  // left out). A bike's handlebars are its widest part.
  for (const { p, k } of tris)
    for (const q of p) {
      if (kind === 'boat') bottom = Math.min(bottom, q[1]);
      if (view === 'side' || kind === 'air' || kind === 'boat') {
        u0 = Math.min(u0, u(q));
        u1 = Math.max(u1, u(q));
      } else if (kind !== 'car' || k === 4 || q[1] < 0.55 * top) u1 = Math.max(u1, Math.abs(q[0]));
    }
  if (view !== 'side' && (kind === 'car' || kind === 'bike')) u0 = -u1;
  // Banded end views: the widest the vehicle is between 12% and 55% of its height, as on the sheet.
  if (view !== 'side' && band) {
    u1 = 0;
    for (const { p } of tris)
      if (Math.max(...p.map((q) => q[1])) >= 0.12 * top && Math.min(...p.map((q) => q[1])) <= 0.55 * top) u1 = Math.max(u1, ...p.map((q) => Math.abs(q[0])));
    u0 = -u1;
  }
  const tall = top - bottom;
  const h = kind === 'air' ? Math.round((width * tall) / (u1 - u0)) + 1 : Math.floor((width * tall) / (u1 - u0)) + 1;
  const cells = new Uint8Array(width * h),
    zb = new Float64Array(width * h).fill(Infinity);
  for (const { p, k } of tris) {
    const px = p.map((q) => ((u(q) - u0) / (u1 - u0)) * width),
      py = p.map((q) => ((top - q[1]) / tall) * h),
      pz = p.map(depth);
    const den = (py[1] - py[2]) * (px[0] - px[2]) + (px[2] - px[1]) * (py[0] - py[2]);
    if (Math.abs(den) < 1e-9) continue;
    for (let y = Math.max(0, Math.floor(Math.min(...py))); y <= Math.min(h - 1, Math.ceil(Math.max(...py))); y++)
      for (let x = Math.max(0, Math.floor(Math.min(...px))); x <= Math.min(width - 1, Math.ceil(Math.max(...px))); x++) {
        const X = x + 0.5,
          Y = y + 0.5;
        const l1 = ((py[1] - py[2]) * (X - px[2]) + (px[2] - px[1]) * (Y - py[2])) / den;
        const l2 = ((py[2] - py[0]) * (X - px[2]) + (px[0] - px[2]) * (Y - py[2])) / den;
        const l3 = 1 - l1 - l2;
        if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
        const z = l1 * pz[0] + l2 * pz[1] + l3 * pz[2];
        if (z < zb[y * width + x] - 1e-5) {
          zb[y * width + x] = z;
          cells[y * width + x] = k;
        }
      }
  }
  // A bike's wheels, side on, as solid discs.
  if (kind === 'bike' && view === 'side')
    for (const w of m.wheels) {
      const cx = ((w.position[2] - u0) / (u1 - u0)) * width,
        cy = ((top - w.position[1]) / top) * h,
        rx = (w.radius / (u1 - u0)) * width,
        ry = (w.radius / top) * h;
      for (let y = 0; y < h; y++)
        for (let x = 0; x < width; x++) if (((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1) cells[y * width + x] = 4;
    }
  // Propeller discs (side on, their plane) are left out of the scores.
  const skip = new Uint8Array(width * h);
  const sx = width / (u1 - u0),
    sy = h / top;
  for (const { hub, r } of kind === 'air' ? blades(m) : []) {
    const cx = (u(hub) - u0) * sx,
      cy = (top - hub[1]) * sy;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < width; x++) {
        const dx = x + 0.5 - cx,
          dy = y + 0.5 - cy;
        const out = view === 'side' ? Math.abs(dx) > 0.25 * sx + 1 || Math.abs(dy) > r * sy + 1 : (dx / sx) ** 2 + (dy / sy) ** 2 > (r + 0.1) ** 2;
        if (!out) skip[y * width + x] = 1;
      }
  }
  if (kind === 'boat') {
    fillEnclosed(cells, width, h);
    // Stand the frame on the hull's bottom: the lowest row a fifth of the view wide (keels,
    // drives and propellers below it left out, as in the fixture).
    let bottomRow = h - 1;
    for (; bottomRow > 0; bottomRow--) {
      let n = 0;
      for (let x = 0; x < width; x++) if (cells[bottomRow * width + x]) n++;
      if (n >= 0.2 * width) break;
    }
    return { w: width, h: bottomRow + 1, cells: cells.slice(0, (bottomRow + 1) * width), aspect: width / (bottomRow + 1), skip: skip.slice(0, (bottomRow + 1) * width) };
  }
  return { w: width, h, cells, aspect: (u1 - u0) / tall, skip };
}

/** Empty cells the outside can't reach become body. */
function fillEnclosed(cells: Uint8Array, w: number, h: number) {
  const outside = new Uint8Array(w * h);
  const stack: number[] = [];
  for (let x = 0; x < w; x++) stack.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) stack.push(y * w, y * w + w - 1);
  while (stack.length) {
    const c = stack.pop()!;
    if (outside[c] || cells[c]) continue;
    outside[c] = 1;
    const x = c % w;
    if (x > 0) stack.push(c - 1);
    if (x < w - 1) stack.push(c + 1);
    if (c >= w) stack.push(c - w);
    if (c < w * (h - 1)) stack.push(c + w);
  }
  for (let c = 0; c < cells.length; c++) if (!cells[c] && !outside[c]) cells[c] = 1;
}

const iou = (a: Uint8Array, b: Uint8Array, test: (v: number) => boolean, skip?: Uint8Array) => {
  let i = 0,
    n = 0;
  for (let c = 0; c < a.length; c++) {
    if (skip?.[c]) continue;
    const x = test(a[c]),
      y = test(b[c]);
    if (x && y) i++;
    if (x || y) n++;
  }
  return n ? i / n : 1;
};

/** A mask grown by `d` cells each way (its eight neighbours at 1), so thin parts a cell apart still overlap. */
function grow(a: Uint8Array, w: number, d = 1) {
  if (!d) return a;
  const out = a.slice(),
    h = a.length / w;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (a[y * w + x])
        for (let j = Math.max(0, y - d); j <= Math.min(h - 1, y + d); j++) for (let i = Math.max(0, x - d); i <= Math.min(w - 1, x + d); i++) out[j * w + i] = 1;
  return out;
}

/** Each mask's cells that the other comes within a cell of, over all cells: a tolerant Dice. */
function overlap(a: Uint8Array, b: Uint8Array, w: number) {
  const ga = grow(a, w),
    gb = grow(b, w);
  let hit = 0,
    n = 0;
  for (let c = 0; c < a.length; c++) {
    n += a[c] + b[c];
    hit += (a[c] && gb[c] ? 1 : 0) + (b[c] && ga[c] ? 1 : 0);
  }
  return n ? hit / n : 1;
}

/** Overlap of the model's outline, glass, black trim and paint with the sheet's, per view (wheels left out of the trim and paint). */
export function denseScores(id: string, m: VehicleModel, fit: Pick<Fit, 'kind' | 'dilate'> = {}) {
  const ref = sheet(id);
  const kind: Kind = fit.kind ?? ref.kind,
    d = fit.dilate ?? 0;
  return views.map((view) => {
    const R = ref[view];
    const M = draw(m, view, R.w, kind, closerFit[id]?.band);
    // The sheet stretched to the model's rows, bottom-aligned.
    const S = new Uint8Array(M.cells.length);
    for (let y = 0; y < M.h; y++)
      for (let x = 0; x < M.w; x++) S[y * M.w + x] = R.cells[Math.min(R.h - 1, Math.floor(((y + 0.5) * R.h) / M.h)) * R.w + x];
    const wheels = S.map((v, c) => (v === 4 || M.cells[c] === 4 ? 1 : 0));
    if (ref.kind === 'air') {
      // Wings and struts are a cell or two thick, so an aircraft scores a tolerant overlap. In a
      // propeller's disc the sheet's blades don't count (they stand at any angle), the body
      // behind them does; the trim class leaves out a cell round each wheel (the sheet's tires
      // are black, not wheel).
      const body = grow(M.cells.map((v) => (v > 0 ? 1 : 0)), M.w);
      for (let c = 0; c < S.length; c++) if (M.skip[c] && !body[c]) S[c] = 0;
      const wide = wheels.slice();
      for (let c = 0; c < wide.length; c++)
        if (wheels[c]) for (const d of [-1, 1, -M.w, M.w]) if (c + d >= 0 && c + d < wide.length) wide[c + d] = 1;
      const mask = (g: Uint8Array, test: (v: number) => boolean, skip?: Uint8Array) => g.map((v, c) => (test(v) && !skip?.[c] ? 1 : 0));
      const score = (test: (v: number) => boolean, skip?: Uint8Array) => overlap(mask(S, test, skip), mask(M.cells, test, skip), M.w);
      return { view, outline: score((v) => v > 0), glass: score((v) => v === 2), black: score((v) => v === 3, wide), paint: score((v) => v === 1, wide) };
    }
    const mask = (A: Uint8Array, test: (v: number) => boolean) => grow(A.map((v, c) => (test(v) && !wheels[c] ? 1 : 0)), M.w, d);
    const grown = (test: (v: number) => boolean, skip = true) =>
      d ? iou(skip ? mask(S, test) : grow(S.map((v) => (test(v) ? 1 : 0)), M.w, d), skip ? mask(M.cells, test) : grow(M.cells.map((v) => (test(v) ? 1 : 0)), M.w, d), (v) => v === 1) : null;
    return {
      view,
      outline: grown((v) => v > 0, false) ?? iou(S, M.cells, (v) => v > 0),
      glass: iou(S, M.cells, (v) => v === 2),
      black: grown((v) => v === 3) ?? iou(S, M.cells, (v) => v === 3, wheels),
      paint: grown((v) => v === 1) ?? iou(S, M.cells, (v) => v === 1, wheels),
    };
  });
}

/**
 * Things other than cars (aircraft, the sleigh and a reindeer, the snowmobile, the snowplow),
 * cut by scripts/vehicles/sheets/things.py: each view framed by the thing's whole bounds, ground
 * to top, across by what's below `span` of the height; rows above `ceiling` left out (the main
 * rotor's blades, whose pose is arbitrary). A fixture's `pitch`, `grow` and `top` pose the model
 * nose up, widen both outlines for wires, and frame the model to a height (see things.py).
 * Labels 0 none, 1 body, 2 glass, 3 black.
 */
export const things = new Set(['apache', 'md500', 'gyro', 'glider', 'sleigh', 'reindeer', 'snowmobile', 'plow']);

function thingLabel(color: number[]) {
  const [r, g, b] = color.map((c) => c / 255);
  if (b > r + 0.08 && g > r && b < 0.72) return 2;
  if (Math.max(r, g, b) < 0.3 && Math.max(r, g, b) - Math.min(r, g, b) < 0.08) return 3;
  return 1;
}

function drawThing(m: VehicleModel, id: string, view: View, width: number, ceiling: number, span: number, pitch = 0, frameTop?: number): Grid {
  const parts = assemble(m);
  const chosen = id === 'reindeer' ? parts.filter((p) => p.name === 'deer').slice(0, 5) : parts.filter((p) => !['deer', 'effect', 'beam', 'halo', 'flap'].includes(p.name));
  const tris: { p: number[][]; k: number }[] = [];
  for (const part of chosen) {
    const v = vertices(part),
      c = part.mesh.colors;
    for (let i = 0; i + 2 < v.length; i += 3) {
      // The sleigh's traces run forward to the team: not the sleigh's (as in compare.ts).
      if (id === 'sleigh' && Math.min(v[i][2], v[i + 1][2], v[i + 2][2]) < -1.7) continue;
      const mean = [0, 1, 2].map((j) => (c[i * 4 + j] + c[(i + 1) * 4 + j] + c[(i + 2) * 4 + j]) / 3);
      // Posed as on the sheet: the nose (-z) raised by `pitch` degrees.
      const a = (pitch * Math.PI) / 180;
      const pose = (q: number[]) => (a ? [q[0], q[1] * Math.cos(a) - q[2] * Math.sin(a), q[2] * Math.cos(a) + q[1] * Math.sin(a)] : q);
      tris.push({ p: [pose(v[i]), pose(v[i + 1]), pose(v[i + 2])], k: thingLabel(mean) });
    }
  }
  const u = (p: number[]) => (view === 'side' ? p[2] : view === 'front' ? -p[0] : p[0]);
  const depth = (p: number[]) => (view === 'side' ? p[0] : view === 'front' ? p[2] : -p[2]);
  let ground = Infinity,
    top = -Infinity;
  for (const { p } of tris)
    for (const q of p) {
      ground = Math.min(ground, q[1]);
      top = Math.max(top, q[1]);
    }
  if (frameTop !== undefined) top = frameTop;
  const H = top - ground;
  const below = ground + H * (span || ceiling || 1);
  let u0 = Infinity,
    u1 = -Infinity;
  for (const { p } of tris)
    for (const q of p)
      if (q[1] <= below + 1e-9) {
        u0 = Math.min(u0, u(q));
        u1 = Math.max(u1, u(q));
      }
  const h = Math.floor((width * H) / (u1 - u0)) + 1;
  const cells = new Uint8Array(width * h),
    zb = new Float64Array(width * h).fill(Infinity);
  for (const { p, k } of tris) {
    const px = p.map((q) => ((u(q) - u0) / (u1 - u0)) * width),
      py = p.map((q) => ((top - q[1]) / H) * h),
      pz = p.map(depth);
    const den = (py[1] - py[2]) * (px[0] - px[2]) + (px[2] - px[1]) * (py[0] - py[2]);
    if (Math.abs(den) < 1e-12) continue;
    for (let y = Math.max(0, Math.floor(Math.min(...py))); y <= Math.min(h - 1, Math.ceil(Math.max(...py))); y++)
      for (let x = Math.max(0, Math.floor(Math.min(...px))); x <= Math.min(width - 1, Math.ceil(Math.max(...px))); x++) {
        const X = x + 0.5,
          Y = y + 0.5;
        const l1 = ((py[1] - py[2]) * (X - px[2]) + (px[2] - px[1]) * (Y - py[2])) / den;
        const l2 = ((py[2] - py[0]) * (X - px[2]) + (px[0] - px[2]) * (Y - py[2])) / den;
        const l3 = 1 - l1 - l2;
        if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
        const z = l1 * pz[0] + l2 * pz[1] + l3 * pz[2];
        if (z < zb[y * width + x] - 1e-5) {
          zb[y * width + x] = z;
          cells[y * width + x] = k;
        }
      }
  }
  if (ceiling) cells.fill(0, 0, Math.round(h * (1 - ceiling)) * width);
  return { w: width, h, cells };
}

/** Like `denseScores`, for the things that aren't cars; for 'reindeer' pass the sleigh's model. */
/** A grid's filled cells grown by n each way (a 3x3 dilation n times), as 0/1. */
function grown(cells: Uint8Array, w: number, n: number): Uint8Array {
  let a = Uint8Array.from(cells, (v) => (v > 0 ? 1 : 0));
  const h = a.length / w;
  for (let k = 0; k < n; k++) {
    const b = new Uint8Array(a.length);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let on = 0;
        for (let dy = -1; dy <= 1 && !on; dy++)
          for (let dx = -1; dx <= 1 && !on; dx++) {
            const X = x + dx,
              Y = y + dy;
            if (X >= 0 && X < w && Y >= 0 && Y < h && a[Y * w + X]) on = 1;
          }
        b[y * w + x] = on;
      }
    a = b;
  }
  return a;
}

export function thingScores(id: string, m: VehicleModel) {
  const ref = sheet(id);
  const {
    ceiling = 0,
    span = 0,
    pitch = 0,
    grow = 0,
    top,
  } = JSON.parse(readFileSync(new URL(`./sheets/${id}.json`, import.meta.url), 'utf8')) as { ceiling?: number; span?: number; pitch?: number; grow?: number; top?: number };
  return views.map((view) => {
    const R = ref[view];
    const M = drawThing(m, id, view, R.w, ceiling, span, pitch, top);
    const S = new Uint8Array(M.cells.length);
    for (let y = 0; y < M.h; y++)
      for (let x = 0; x < M.w; x++) S[y * M.w + x] = R.cells[Math.min(R.h - 1, Math.floor(((y + 0.5) * R.h) / M.h)) * R.w + x];
    // The sheet's rows above the ceiling are already clear; clear the stretched copy's the same.
    if (ceiling) S.fill(0, 0, Math.round(M.h * (1 - ceiling)) * M.w);
    return {
      view,
      outline: grow ? iou(grown(S, M.w, grow), grown(M.cells, M.w, grow), (v) => v > 0) : iou(S, M.cells, (v) => v > 0),
      glass: iou(S, M.cells, (v) => v === 2),
      black: iou(S, M.cells, (v) => v === 3),
    };
  });
}
