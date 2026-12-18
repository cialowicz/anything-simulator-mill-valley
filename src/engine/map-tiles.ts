// The pictures under the minimap and the big map (specs/13-navigation.md#map-pictures): tiles
// at 4 m per pixel made as the minimap needs them, and one small picture of the whole map.
// A single 4 m picture of the whole map is too big for an iPad's canvas limit.
import { Kind, type MillValley, type Terrain } from '../world/map';
import { groundColor } from '../world/terrain-mesh';
import type { Season } from '../net/town-clock';

/** The minimap's detail; markers and routes are drawn in these pixels. */
export const MAP_METERS_PER_PIXEL = 4;
/** A tile's width and height in pixels: 2 km. */
export const TILE = 512;
/**
 * Pixels of the neighboring tiles drawn round each tile's edge. Enlarged, a picture's edge pixels
 * have nothing to blend toward and show a seam; with its neighbors' pixels there they blend.
 */
export const TILE_PAD = 2;
/** A tile's canvas, with its border. */
export const TILE_CANVAS = TILE + 2 * TILE_PAD;
/** How many tiles are kept at once. */
export const KEPT_TILES = 16;
/** Budget per rendered frame, even on a browser with a coarse timer. */
const tileSlice = { ms: 1.5, rows: 64 };
/** The big map's picture of the whole map. */
export const OVERVIEW_METERS_PER_PIXEL = 16;
/** The largest canvas iOS Safari draws, in pixels. */
export const CANVAS_LIMIT = 16_777_216;

type Grid = Pick<Terrain, 'cols' | 'rows' | 'cell'>;
type Size = { width: number; height: number };

const sizeAt = (t: Grid, metersPerPixel: number): Size => ({
  width: Math.ceil(((t.cols - 1) * t.cell) / metersPerPixel),
  height: Math.ceil(((t.rows - 1) * t.cell) / metersPerPixel),
});
/** The whole map's size in minimap pixels. */
export const mapSize = (t: Grid) => sizeAt(t, MAP_METERS_PER_PIXEL);
/** The big map picture's size. */
export const overviewSize = (t: Grid) => sizeAt(t, OVERVIEW_METERS_PER_PIXEL);

export const tileKey = (i: number, j: number) => j * 4096 + i;

/** The tiles a rectangle of minimap pixels overlaps, row by row, only those on the map. */
export function tilesIn(rect: { x0: number; z0: number; x1: number; z1: number }, size: Size) {
  const across = Math.ceil(size.width / TILE),
    down = Math.ceil(size.height / TILE);
  const i0 = Math.max(0, Math.floor(rect.x0 / TILE)),
    i1 = Math.min(across - 1, Math.floor(rect.x1 / TILE));
  const j0 = Math.max(0, Math.floor(rect.z0 / TILE)),
    j1 = Math.min(down - 1, Math.floor(rect.z1 / TILE));
  const out: { i: number; j: number }[] = [];
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) out.push({ i, j });
  return out;
}

/** Keeps at most `limit` values, letting the one unused longest go first. */
export class TileCache<T> {
  private readonly kept = new Map<number, T>();
  constructor(private readonly limit: number) {}
  get size() {
    return this.kept.size;
  }
  /** The value, marked as just used. */
  get(key: number) {
    const value = this.kept.get(key);
    if (value === undefined) return undefined;
    this.kept.delete(key);
    this.kept.set(key, value);
    return value;
  }
  /** Makes and keeps a value; when full, `make` gets the one unused longest to reuse. */
  add(key: number, make: (reuse: T | undefined) => T) {
    let reuse: T | undefined;
    if (this.kept.size >= this.limit) {
      const [oldest, value] = this.kept.entries().next().value as [number, T];
      this.kept.delete(oldest);
      reuse = value;
    }
    const value = make(reuse);
    this.kept.set(key, value);
    return value;
  }
  clear() {
    this.kept.clear();
  }
}

/** Wide enough for half the widest line (the runway's 7 px) and a tile's border, and a little more. */
const ROAD_MARGIN = 6;

/** For each tile, the roads with a stretch inside it (or within a line's width of it). */
export function roadTiles(edges: readonly { points: readonly { x: number; z: number }[] }[], px: (x: number) => number, pz: (z: number) => number, size: Size) {
  const out = new Map<number, number[]>();
  edges.forEach((e, n) => {
    for (let k = 1; k < e.points.length; k++) {
      const a = e.points[k - 1],
        b = e.points[k];
      const ax = px(a.x),
        az = pz(a.z),
        bx = px(b.x),
        bz = pz(b.z);
      const rect = {
        x0: Math.min(ax, bx) - ROAD_MARGIN,
        z0: Math.min(az, bz) - ROAD_MARGIN,
        x1: Math.max(ax, bx) + ROAD_MARGIN,
        z1: Math.max(az, bz) + ROAD_MARGIN,
      };
      for (const { i, j } of tilesIn(rect, size)) {
        const key = tileKey(i, j);
        let list = out.get(key);
        if (!list) out.set(key, (list = []));
        if (list[list.length - 1] !== n) list.push(n);
      }
    }
  });
  return out;
}

const styles: [Kind[], string, number, number[]][] = [
  [[Kind.Path, Kind.Footway], '#e8dcc0', 1, [2, 2]],
  [[Kind.Track], '#c58f52', 1.6, [4, 2]],
  [[Kind.Service], '#d8d6cf', 1.2, []],
  [[Kind.Residential], '#f4f2ea', 1.8, []],
  [[Kind.Tertiary, Kind.Link], '#fff8de', 2.6, []],
  [[Kind.Secondary, Kind.Primary], '#ffe9a6', 3.2, []],
  [[Kind.Motorway], '#f7c46b', 4, []],
  [[Kind.Runway], '#5d6264', 7, []],
];

/** A grid point's color on the map: water blue, or the ground's own color, a little darker. */
function mapColor(t: Terrain, c: number, r: number, season: Season) {
  const color = t.height(r * t.cols + c) < 0 ? 0x3f7a99 : groundColor(t, c, r, season);
  return [((color >> 16) & 255) * 0.85, ((color >> 8) & 255) * 0.85, (color & 255) * 0.85] as const;
}

const canvas = (width: number, height: number) => {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  return c;
};

/**
 * The map's pictures. Draw with the context in minimap pixels (`px`, `pz`): `drawView` for
 * the part of the map a view shows, `drawWhole` for all of it.
 */
export class MapPictures {
  readonly size: Size;
  overview: HTMLCanvasElement;
  readonly px: (x: number) => number;
  readonly pz: (z: number) => number;
  private readonly tiles = new TileCache<HTMLCanvasElement>(KEPT_TILES);
  private readonly roads: Map<number, number[]>;
  /** Terrain colors for one tile, before they're scaled onto it. */
  private scratch: HTMLCanvasElement | null = null;
  private readonly missing = new Map<number, { i: number; j: number }>();
  private painting?: { key: number; steps: Generator<void> };
  private season: Season = 'summer';

  constructor(private readonly world: MillValley, season: Season = 'summer') {
    this.season = season;
    const t = world.terrain;
    this.size = mapSize(t);
    this.px = (x: number) => (x - t.minX) / MAP_METERS_PER_PIXEL;
    this.pz = (z: number) => (z - t.minZ) / MAP_METERS_PER_PIXEL;
    this.roads = roadTiles(world.edges, this.px, this.pz, this.size);
    this.overview = this.drawOverview();
  }

  /** Switches season colors on the minimap and big map, clearing cached tiles when ground colors change. */
  setSeason(season: Season) {
    const beforeAutumn = this.season === 'autumn';
    const nextAutumn = season === 'autumn';
    this.season = season;
    if (beforeAutumn === nextAutumn) return;
    this.hide();
    this.tiles.clear();
    this.overview = this.drawOverview();
  }

  /** How many tiles are kept now. */
  get kept() {
    return this.tiles.size;
  }

  /** Stop work on the old view, keeping finished tiles for the trip back. */
  hide() {
    this.missing.clear();
    this.painting = undefined;
  }

  /** Work on one visible tile between HUD redraws. Never expose half a tile. */
  nextFrame() {
    if (!this.missing.size) return;
    if (!this.painting) {
      const [key, { i, j }] = this.missing.entries().next().value!;
      this.painting = { key, steps: this.drawTile(i, j) };
    }
    if (this.painting.steps.next().done) {
      this.missing.delete(this.painting.key);
      this.painting = undefined;
    }
  }

  /** The whole map, from the big map's picture. */
  drawWhole(g: CanvasRenderingContext2D) {
    this.hide();
    g.drawImage(this.overview, 0, 0, this.size.width, this.size.height);
  }

  /** The tiles under a rectangle of minimap pixels; `scale` is device pixels per minimap pixel. */
  drawView(g: CanvasRenderingContext2D, rect: { x0: number; z0: number; x1: number; z1: number }, scale: number) {
    this.missing.clear();
    // A hair of overlap so neighboring tiles leave no seam between them.
    const overlap = 1 / scale;
    for (const { i, j } of tilesIn(rect, this.size)) {
      const key = tileKey(i, j);
      const tile = this.tiles.get(key);
      const x = i * TILE,
        z = j * TILE;
      if (tile) {
        // Only the tile's own square: its border is there to blend toward, not to be shown.
        g.save();
        g.beginPath();
        g.rect(x, z, TILE + overlap, TILE + overlap);
        g.clip();
        g.drawImage(tile, x - TILE_PAD, z - TILE_PAD, TILE_CANVAS, TILE_CANVAS);
        g.restore();
      } else {
        this.missing.set(key, { i, j });
        // Not made yet: the big map's picture, enlarged, for now.
        const k = MAP_METERS_PER_PIXEL / OVERVIEW_METERS_PER_PIXEL;
        g.drawImage(this.overview, x * k, z * k, TILE * k, TILE * k, x, z, TILE + overlap, TILE + overlap);
      }
    }
    if (this.painting && !this.missing.has(this.painting.key)) this.painting = undefined;
  }

  /** The whole map at 16 m per pixel, each pixel the nearest grid point's color. */
  private drawOverview() {
    const t = this.world.terrain;
    const { width, height } = overviewSize(t);
    const picture = canvas(width, height);
    const g = picture.getContext('2d')!;
    const image = g.createImageData(width, height);
    const step = OVERVIEW_METERS_PER_PIXEL / t.cell;
    for (let y = 0; y < height; y++) {
      const r = Math.min(t.rows - 1, Math.round((y + 0.5) * step));
      for (let x = 0; x < width; x++) {
        const c = Math.min(t.cols - 1, Math.round((x + 0.5) * step));
        const [red, green, blue] = mapColor(t, c, r, this.season);
        const o = (y * width + x) * 4;
        image.data[o] = red;
        image.data[o + 1] = green;
        image.data[o + 2] = blue;
        image.data[o + 3] = 255;
      }
    }
    g.putImageData(image, 0, 0);
    // The roads and the Grade, drawn in minimap pixels shrunk to fit.
    const k = MAP_METERS_PER_PIXEL / OVERVIEW_METERS_PER_PIXEL;
    g.scale(k, k);
    this.drawLines(g, this.world.edges);
    return picture;
  }

  /** Tile (i, j) and its border: the terrain's colors scaled up smoothly, then its roads and the Grade. */
  private *drawTile(i: number, j: number) {
    const t = this.world.terrain;
    // Where the canvas starts, in minimap pixels.
    const left = i * TILE - TILE_PAD,
      top = j * TILE - TILE_PAD;
    // The grid points under it, one beyond each edge so the smoothing has neighbors.
    const perCell = t.cell / MAP_METERS_PER_PIXEL;
    const c0 = Math.max(0, Math.floor(left / perCell) - 1),
      c1 = Math.min(t.cols - 1, Math.ceil((left + TILE_CANVAS) / perCell) + 1);
    const r0 = Math.max(0, Math.floor(top / perCell) - 1),
      r1 = Math.min(t.rows - 1, Math.ceil((top + TILE_CANVAS) / perCell) + 1);
    const w = c1 - c0 + 1, h = r1 - r0 + 1;
    if (!this.scratch || this.scratch.width < w || this.scratch.height < h) this.scratch = canvas(w, h);
    const scratch = this.scratch;
    const sg = scratch.getContext('2d')!;
    const image = sg.createImageData(w, h);
    let r = r0;
    while (r <= r1) {
      const until = performance.now() + tileSlice.ms;
      const end = Math.min(r1 + 1, r + tileSlice.rows);
      while (r < end) {
        for (let c = c0; c <= c1; c++) {
          const [red, green, blue] = mapColor(t, c, r, this.season);
          const o = ((r - r0) * w + (c - c0)) * 4;
          image.data[o] = red;
          image.data[o + 1] = green;
          image.data[o + 2] = blue;
          image.data[o + 3] = 255;
        }
        r++;
        if ((r - r0) % 4 === 0 && performance.now() >= until) break;
      }
      yield;
    }
    // Only reclaim a canvas once the replacement is ready. A pan, a race
    // start or a palette change may have cancelled us during any yield.
    sg.putImageData(image, 0, 0);
    const key = tileKey(i, j);
    this.tiles.add(key, reuse => {
      const tile = reuse ?? canvas(TILE_CANVAS, TILE_CANVAS);
      const g = tile.getContext('2d')!;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, TILE_CANVAS, TILE_CANVAS);
      // Each grid point's pixel centered on the point.
      g.imageSmoothingEnabled = true;
      g.drawImage(scratch, 0, 0, w, h, c0 * perCell - perCell / 2 - left, r0 * perCell - perCell / 2 - top, w * perCell, h * perCell);
      g.translate(-left, -top);
      const edges = (this.roads.get(key) ?? []).map((n) => this.world.edges[n]);
      this.drawLines(g, edges);
      g.setTransform(1, 0, 0, 1, 0, 0);
      return tile;
    });
  }

  /** Roads and trails by kind, then the Old Railroad Grade, in minimap pixels. */
  private drawLines(g: CanvasRenderingContext2D, edges: readonly MillValley['edges'][number][]) {
    const { px, pz } = this;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (const [kinds, color, width, dash] of styles) {
      g.strokeStyle = color;
      g.lineWidth = width;
      g.setLineDash(dash);
      g.beginPath();
      for (const e of edges) {
        if (!kinds.includes(e.kind)) continue;
        for (const { points } of e.trailSections ?? [e])
          points.forEach((p, n) => (n ? g.lineTo(px(p.x), pz(p.z)) : g.moveTo(px(p.x), pz(p.z))));
      }
      g.stroke();
    }
    g.setLineDash([]);
    if (this.world.lagunitas) {
      g.beginPath();
      this.world.lagunitas.lap.points.forEach((p, n) => n ? g.lineTo(px(p.x), pz(p.z)) : g.moveTo(px(p.x), pz(p.z)));
      g.lineWidth = 4;
      g.strokeStyle = '#253739';
      g.stroke();
      g.lineWidth = 2;
      g.strokeStyle = '#ffdf92';
      g.stroke();
    }
    g.strokeStyle = '#ff7a2f';
    g.lineWidth = 2.5;
    g.beginPath();
    this.world.race.forEach((p, n) => (n ? g.lineTo(px(p.x), pz(p.z)) : g.moveTo(px(p.x), pz(p.z))));
    g.stroke();
  }
}
