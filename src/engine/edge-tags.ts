// Friends off the minimap, tagged just inside its edge in their direction, with how far they
// are (specs/31-multiplayer.md#the-map). The layout is plain math; MapEdgeTags draws it as
// HTML over the minimap, so the tags stay sharp and readable when the minimap is shrunk.
import { distanceText } from '../gameplay/units';

export interface EdgeFriend {
  id: string;
  name: string;
  color: string;
  x: number;
  z: number;
}

export interface EdgeTag {
  id: string;
  name: string;
  color: string;
  /** One of 8 arrows, north up, pointing at the friend. */
  arrow: string;
  distance: string;
  /** The whole tag as read: arrow, name and distance. */
  text: string;
  /** The tag's box, in the minimap's on-screen pixels from its top left. */
  left: number;
  top: number;
  width: number;
  height: number;
}

/** The minimap as shown: its on-screen size and the meters each of those pixels covers. */
export interface EdgeView {
  width: number;
  height: number;
  metersPerPixel: number;
}

/** A dot this many pixels inside the edge counts as on the minimap. */
const INSET = 4;
/** Rows a tag may move to make room before it stays where it last tried. */
const TRIES = 4;
const arrows = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];

const overlaps = (a: Box, b: Box) => a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;
type Box = Pick<EdgeTag, 'left' | 'top' | 'width' | 'height'>;

/**
 * Tags for the friends off the minimap, centered on you, north up. `measure` gives a tag's
 * width in pixels for its text, and `rowHeight` its height. The nearest friend is placed
 * first; later tags that would overlap move a row along the left and right edges, or a row
 * inward from the top and bottom.
 */
export function edgeTags(me: { x: number; z: number }, friends: EdgeFriend[], view: EdgeView, measure: (text: string) => number, rowHeight: number): EdgeTag[] {
  const { width: W, height: H, metersPerPixel } = view;
  const cx = W / 2,
    cy = H / 2;
  const off = friends
    .map((f) => ({ f, dx: (f.x - me.x) / metersPerPixel, dy: (f.z - me.z) / metersPerPixel, meters: Math.hypot(f.x - me.x, f.z - me.z) }))
    .filter(({ dx, dy }) => Math.abs(dx) >= cx - INSET || Math.abs(dy) >= cy - INSET)
    .sort((a, b) => a.meters - b.meters);
  const placed: EdgeTag[] = [];
  for (const { f, dx, dy, meters } of off) {
    const arrow = arrows[(Math.round(Math.atan2(dx, -dy) / (Math.PI / 4)) + 8) % 8];
    const distance = distanceText(meters);
    const text = `${arrow} ${f.name} ${distance}`;
    const width = Math.min(W, measure(text)),
      height = Math.min(H, rowHeight);
    // Where the line from you toward them leaves the minimap.
    const tx = dx ? cx / Math.abs(dx) : Infinity,
      ty = dy ? cy / Math.abs(dy) : Infinity;
    const sideways = tx <= ty;
    const t = Math.min(tx, ty);
    const ax = cx + dx * t,
      ay = cy + dy * t;
    const clamp = (left: number, top: number): Box => ({
      left: Math.max(0, Math.min(W - width, left)),
      top: Math.max(0, Math.min(H - height, top)),
      width,
      height,
    });
    const at = (k: number): Box => {
      if (sideways) {
        // 0, +1, -1, +2, -2 rows along the edge.
        const shift = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * height;
        return clamp(dx < 0 ? 0 : W - width, ay - height / 2 + shift);
      }
      return clamp(ax - width / 2, dy < 0 ? k * height : H - height - k * height);
    };
    const tries = sideways ? TRIES * 2 : TRIES;
    let box = at(0);
    for (let k = 1; k <= tries && placed.some((p) => overlaps(p, box)); k++) box = at(k);
    placed.push({ id: f.id, name: f.name, color: f.color, arrow, distance, text, ...box });
  }
  return placed;
}

/** The tags as HTML laid over the minimap, one element per friend, kept between frames. */
export class MapEdgeTags {
  private readonly layer: HTMLElement;
  private readonly shown = new Map<string, { el: HTMLElement; arrow: HTMLElement; name: HTMLElement; distance: HTMLElement; key: string }>();
  private readonly measurer = document.createElement('canvas').getContext('2d');
  private readonly widths = new Map<string, number>();
  private size = { width: 0, height: 0 };

  constructor(private readonly minimap: HTMLCanvasElement) {
    this.layer = document.createElement('div');
    this.layer.className = 'map-edge';
    minimap.insertAdjacentElement('afterend', this.layer);
    // The minimap's on-screen size, without reading layout every frame.
    const fit = () => {
      this.size = { width: minimap.clientWidth || minimap.width, height: minimap.clientHeight || minimap.height };
      Object.assign(this.layer.style, { left: minimap.offsetLeft + 'px', top: minimap.offsetTop + 'px', width: this.size.width + 'px', height: this.size.height + 'px' });
    };
    fit();
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(fit).observe(minimap);
  }

  private measure = (text: string) => {
    let w = this.widths.get(text);
    if (w === undefined) {
      if (this.measurer) this.measurer.font = '700 10px system-ui, sans-serif';
      // Text, the gaps between its three parts, and the padding: see .map-edge in style.css.
      w = Math.ceil((this.measurer?.measureText(text).width ?? text.length * 6) + 10);
      if (this.widths.size > 500) this.widths.clear();
      this.widths.set(text, w);
    }
    return w;
  };

  /**
   * Shows the friends off the minimap. `metersPerPixel` is the minimap's own, per canvas pixel;
   * the tags are laid out in its on-screen pixels.
   */
  update(me: { x: number; z: number }, friends: EdgeFriend[], metersPerPixel: number) {
    const { width, height } = this.size;
    const scale = width ? this.minimap.width / width : 1;
    const tags = width && height ? edgeTags(me, friends, { width, height, metersPerPixel: metersPerPixel * scale }, this.measure, 14) : [];
    const seen = new Set<string>();
    for (const t of tags) {
      seen.add(t.id);
      let s = this.shown.get(t.id);
      if (!s) {
        const el = document.createElement('div');
        el.className = 'map-edge-tag';
        const arrow = document.createElement('b'),
          name = document.createElement('span'),
          distance = document.createElement('i');
        el.append(arrow, name, distance);
        this.layer.append(el);
        s = { el, arrow, name, distance, key: '' };
        this.shown.set(t.id, s);
      }
      const key = `${t.text}|${t.color}|${t.left}|${t.top}|${t.width}`;
      if (s.key === key) continue;
      s.key = key;
      s.arrow.textContent = t.arrow;
      s.name.textContent = t.name;
      s.distance.textContent = t.distance;
      s.el.style.borderBottomColor = t.color;
      s.el.style.transform = `translate(${t.left}px, ${t.top}px)`;
      s.el.style.width = t.width + 'px';
    }
    for (const [id, s] of this.shown)
      if (!seen.has(id)) {
        s.el.remove();
        this.shown.delete(id);
      }
  }
}
