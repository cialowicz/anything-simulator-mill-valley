// Friends off the minimap, tabbed outside its frame in their direction, with how far they are
// (specs/31-multiplayer.md#the-map), and the objective likewise (specs/13-navigation.md#straight-there). The layout is plain math; MapEdgeTags draws it as HTML on
// the minimap's panel, so the tabs stay sharp and readable when the minimap is shrunk.
import { distanceText } from '../gameplay/units';

export interface EdgeFriend {
  id: string;
  name: string;
  color: string;
  x: number;
  z: number;
  /** The objective rather than a friend: placed first, and never sharing a tab. */
  goal?: boolean;
}

export type EdgeSide = 'top' | 'right' | 'bottom' | 'left';

/** The minimap's panel as shown, in on-screen pixels. */
export interface EdgeFrame {
  /** The panel's size, frame included. */
  width: number;
  height: number;
  /** The minimap inside it, from the panel's top left. */
  map: { left: number; top: number; width: number; height: number };
  /** Meters each on-screen pixel of the minimap covers. */
  metersPerPixel: number;
  /** Pixels from each side of the panel to the screen's edge or the next panel. */
  room: Record<EdgeSide, number>;
}

export interface EdgeTag {
  /** The nearest friend's id, and everyone's in the tab, nearest first. */
  id: string;
  ids: string[];
  /** The nearest's name, and "+N" for the others in the same spot. */
  name: string;
  distance: string;
  /** The whole tab as read: name and distance. */
  text: string;
  /** Everyone's colors, nearest first, for the edge facing the map. */
  colors: string[];
  side: EdgeSide;
  /** 0 next to the frame, then outward. */
  row: number;
  /** The tab's box from the panel's top left. On the left and right sides it stands on end. */
  left: number;
  top: number;
  width: number;
  height: number;
  /** Where the stem leaves the tab: from the box's left (top and bottom sides) or top (left and right). */
  stemAt: number;
  /** The stem's length from the tab to the frame; 0 when the tab lies over the frame. */
  stem: number;
  /** Drawing order: higher is in front. */
  z: number;
  /** The spot on the frame the stem points at, from the panel's top left. */
  anchor: { x: number; y: number };
  /** The objective's. */
  goal: boolean;
}

/** The tab's thickness, and the gaps from the frame to the first row and between rows. */
const TAB = 15,
  GAP = 5,
  ROW_GAP = 3,
  MAX_ROWS = 3;
/** Padding at the tab's ends, and the gap between the name and the distance. */
const PAD = 4,
  PART_GAP = 3;
/** The most of a name a tab shows, about 14 letters; the rest is cut short with "…". */
const NAME_MAX = 84;
/** A tab covers its stem's spot at least this far from either end. */
const END = 6;
/** A dot this many pixels inside the minimap's edge counts as on it. */
const INSET = 4;
/** Friends whose stems are this close, and distances this close, share a tab. */
const SAME_PX = 3,
  SAME_M = 30,
  SAME_SHARE = 0.05;
const EPS = 1e-6;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** A tab being laid out along its side, in reading order: `u` runs the way its text reads. */
interface Slot {
  /** Its friends, nearest first; `rank` is the nearest's place among all tabs, nearest 0. */
  friends: { f: EdgeFriend; meters: number }[];
  rank: number;
  side: EdgeSide;
  anchor: { x: number; y: number };
  /** The stem's spot along the side. */
  u: number;
  name: string;
  distance: string;
  /** Length, and how much of its start must show for the name to. */
  w: number;
  nameLead: number;
  /** Where its start may go and would rather go. */
  lo: number;
  hi: number;
  pref: number;
}

/**
 * Places one row's tabs along its side: in order of their stems, from centered on them, pushed
 * apart with the farther friend's tab moving first. Where they can't all fit, each overlaps the
 * next by the same, least amount. Returns each tab's start, in `slots` order, and the tabs in
 * reading order (later ones in front).
 */
function arrange(slots: Slot[]): { at: number[]; order: number[] } {
  const order = slots.map((_, i) => i).sort((i, j) => slots[i].u - slots[j].u || slots[j].rank - slots[i].rank);
  const s = order.map((i) => slots[i]);
  const n = s.length;
  // The least overlap that fits, the same for every pair.
  const fits = (o: number) => {
    let next = -Infinity;
    for (const t of s) {
      const l = Math.max(t.lo, next);
      if (l > t.hi + EPS) return false;
      next = l + t.w - o;
    }
    return true;
  };
  let o = 0;
  if (!fits(0)) {
    let lo = 0,
      hi = Math.max(...s.map((t) => t.w));
    for (let k = 0; k < 30; k++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) hi = mid;
      else lo = mid;
    }
    o = hi;
  }
  // The first and last place each tab can take with that overlap.
  const first: number[] = [],
    last: number[] = [];
  for (let k = 0; k < n; k++) first[k] = Math.max(s[k].lo, k ? first[k - 1] + s[k - 1].w - o : -Infinity);
  for (let k = n - 1; k >= 0; k--) last[k] = Math.min(s[k].hi, k < n - 1 ? last[k + 1] - s[k].w + o : Infinity);
  // Push overlapping neighbors apart, half the way each round, the farther friend's tab first.
  const at = s.map((t) => t.pref);
  for (let round = 0; round < 60; round++) {
    const move = new Array<number>(n).fill(0);
    let any = false;
    for (let k = 0; k < n - 1; k++) {
      const need = at[k] + s[k].w - at[k + 1];
      if (need <= EPS) continue;
      any = true;
      const left = at[k] - s[k].lo,
        right = s[k + 1].hi - at[k + 1];
      if (s[k].rank > s[k + 1].rank) {
        const a = Math.min(need, left);
        move[k] -= a;
        move[k + 1] += Math.min(need - a, right);
      } else {
        const b = Math.min(need, right);
        move[k + 1] += b;
        move[k] -= Math.min(need - b, left);
      }
    }
    if (!any) break;
    for (let k = 0; k < n; k++) at[k] = clamp(at[k] + move[k] / 2, s[k].lo, s[k].hi);
  }
  // Exactly within the overlap allowed.
  for (let k = 0; k < n; k++) at[k] = clamp(clamp(at[k], Math.max(first[k], k ? at[k - 1] + s[k - 1].w - o : -Infinity), last[k]), s[k].lo, s[k].hi);
  const out = new Array<number>(n);
  order.forEach((i, k) => (out[i] = at[k]));
  return { at: out, order };
}

/** The least, over a row's tabs, of how much more than its name, and than its stem, shows. */
function shows(slots: Slot[], at: number[], order: number[]) {
  let names = Infinity,
    stems = Infinity;
  order.forEach((i, k) => {
    const start = at[i];
    let end = start + slots[i].w;
    for (const j of order.slice(k + 1)) if (at[j] < end && at[j] + slots[j].w > start) end = Math.min(end, Math.max(at[j], start));
    const visible = end - start;
    names = Math.min(names, visible - slots[i].nameLead);
    stems = Math.min(stems, visible - (slots[i].u - start + END / 2));
  });
  return { names, stems };
}

/**
 * Tabs for the friends off the minimap, centered on you, north up. `measure` gives a text's
 * width in pixels. Friends are placed nearest first, each on the innermost row of its side
 * where every name and stem on the row still shows (see the spec). The objective comes before them all.
 */
export function edgeTags(me: { x: number; z: number }, friends: EdgeFriend[], frame: EdgeFrame, measure: (text: string) => number): EdgeTag[] {
  const { width: W, height: H, map, metersPerPixel } = frame;
  const cx = map.width / 2,
    cy = map.height / 2;
  const off = friends
    .map((f) => ({ f, dx: (f.x - me.x) / metersPerPixel, dy: (f.z - me.z) / metersPerPixel, meters: Math.hypot(f.x - me.x, f.z - me.z) }))
    .filter(({ dx, dy }) => Math.abs(dx) >= cx - INSET || Math.abs(dy) >= cy - INSET)
    .sort((a, b) => Number(Boolean(b.f.goal)) - Number(Boolean(a.f.goal)) || a.meters - b.meters);

  // Each friend's side and spot on the frame; friends in one spot share a tab.
  const groups: Omit<Slot, 'name' | 'distance' | 'w' | 'nameLead' | 'lo' | 'hi' | 'pref'>[] = [];
  for (const { f, dx, dy, meters } of off) {
    // Where the line from you toward them leaves the minimap.
    const tx = dx ? cx / Math.abs(dx) : Infinity,
      ty = dy ? cy / Math.abs(dy) : Infinity;
    const t = Math.min(tx, ty);
    const x = map.left + cx + dx * t,
      y = map.top + cy + dy * t;
    const side: EdgeSide = tx <= ty ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'top' : 'bottom';
    const anchor = side === 'left' ? { x: 0, y } : side === 'right' ? { x: W, y } : { x, y: side === 'top' ? 0 : H };
    // Along the side, the way its text reads: across, down the right side, up the left.
    const u = side === 'left' ? H - y : side === 'right' ? y : x;
    const same = groups.find((g) => !f.goal && !g.friends[0].f.goal && g.side === side && Math.abs(g.u - u) <= SAME_PX && Math.abs(meters - g.friends[0].meters) < Math.max(SAME_M, SAME_SHARE * g.friends[0].meters));
    if (same) same.friends.push({ f, meters });
    else groups.push({ friends: [{ f, meters }], rank: groups.length, side, anchor, u });
  }

  // Rows each side has room for, and how far out the first sits (inward, over the frame, if need be).
  const rows = {} as Record<EdgeSide, { count: number; first: number }>;
  for (const side of ['top', 'right', 'bottom', 'left'] as const) {
    const room = frame.room[side] - 1;
    let first = Math.max(-TAB, Math.min(GAP, room - TAB));
    let count = 1;
    if (side === 'bottom' && first < 0) {
      // Over the frame there it would cover what's written under the map: on the map's own edge instead.
      first = map.top + map.height - H - TAB;
      rows[side] = { count, first };
      continue;
    }
    while (count < MAX_ROWS && first + count * (TAB + ROW_GAP) + TAB <= room) count++;
    rows[side] = { count, first };
  }

  // Where tabs lie over the frame, the sides beside them stop short of them.
  const into = (side: EdgeSide) => (groups.some((g) => g.side === side) ? Math.max(0, -rows[side].first) : 0);
  const along: Record<EdgeSide, [number, number]> = {
    top: [into('left'), W - into('right')],
    bottom: [into('left'), W - into('right')],
    right: [into('top'), H - into('bottom')],
    left: [into('bottom'), H - into('top')],
  };

  const slots: Slot[] = groups.map((g) => {
    const [from, to] = along[g.side];
    const name = g.friends[0].f.name + (g.friends.length > 1 ? ` +${g.friends.length - 1}` : '');
    const distance = distanceText(g.friends[0].meters);
    const distW = measure(distance),
      fixed = 2 * PAD + PART_GAP + distW;
    // A long name is cut short, and so that the tab fits its side.
    const nameW = Math.min(NAME_MAX, measure(name));
    const w = Math.min(to - from, Math.ceil(fixed + nameW));
    const nameLead = PAD + Math.max(0, Math.min(nameW, w - fixed));
    // Over its stem's spot, at least END from either end, and within the side.
    const end = Math.min(END, w / 2);
    let lo = Math.max(from, g.u - w + end),
      hi = Math.min(to - w, g.u - end);
    if (lo > hi) lo = hi = clamp(g.u - w / 2, from, to - w);
    return { ...g, name, distance, w, nameLead, lo, hi, pref: clamp(g.u - w / 2, lo, hi) };
  });

  // Nearest first, each on the innermost row where every name and stem shows; failing that,
  // where every name shows; failing that, where the most of them does.
  const onRow = new Map<string, Slot[]>();
  const key = (side: EdgeSide, row: number) => `${side}:${row}`;
  const rowOf = new Map<Slot, number>();
  for (const slot of slots) {
    let strict = -1,
      named = -1,
      most = 0,
      mostShown = -Infinity;
    for (let r = 0; r < rows[slot.side].count; r++) {
      const trial = [...(onRow.get(key(slot.side, r)) ?? []), slot];
      const { at, order } = arrange(trial);
      const q = shows(trial, at, order);
      if (q.names >= -EPS && q.stems >= -EPS) {
        strict = r;
        break;
      }
      if (named < 0 && q.names >= -EPS) named = r;
      if (q.names > mostShown + EPS) {
        mostShown = q.names;
        most = r;
      }
    }
    const r = strict >= 0 ? strict : named >= 0 ? named : most;
    rowOf.set(slot, r);
    onRow.set(key(slot.side, r), [...(onRow.get(key(slot.side, r)) ?? []), slot]);
  }

  const out: EdgeTag[] = [];
  for (const [k, row] of onRow) {
    const r = Number(k.split(':')[1]);
    const { at, order } = arrange(row);
    order.forEach((i, inFront) => {
      const s = row[i],
        l = at[i];
      // A tab behind stops where the one in front of it ends, rather than showing past it.
      let w = s.w;
      for (const j of order.slice(inFront + 1)) if (at[j] < l + w && at[j] + row[j].w > l) w = Math.min(w, Math.max(at[j] + row[j].w - l, 0));
      const offset = rows[s.side].first + r * (TAB + ROW_GAP);
      const box =
        s.side === 'top'
          ? { left: l, top: 0 - (offset + TAB), width: w, height: TAB, stemAt: s.u - l }
          : s.side === 'bottom'
            ? { left: l, top: H + offset, width: w, height: TAB, stemAt: s.u - l }
            : s.side === 'right'
              ? { left: W + offset, top: l, width: TAB, height: w, stemAt: s.u - l }
              : { left: 0 - (offset + TAB), top: H - l - w, width: TAB, height: w, stemAt: l + w - s.u };
      const nearest = s.friends[0].f;
      out.push({
        id: nearest.id,
        ids: s.friends.map((m) => m.f.id),
        name: s.name,
        distance: s.distance,
        text: `${s.name} ${s.distance}`,
        colors: s.friends.map((m) => m.f.color),
        side: s.side,
        row: r,
        ...box,
        stem: Math.max(0, offset),
        // Rows nearer the frame in front, and along a row, each tab in front of the one before.
        z: (MAX_ROWS - r) * 100 + inFront,
        anchor: s.anchor,
        goal: Boolean(nearest.goal),
      });
    });
  }
  return out;
}

type Shown = { el: HTMLElement; name: HTMLElement; distance: HTMLElement; key: string };

/** The tabs as HTML on the minimap's panel, one element per tab, kept between frames. */
export class MapEdgeTags {
  private readonly panel: HTMLElement;
  private readonly layer: HTMLElement;
  private readonly shown = new Map<string, Shown>();
  private readonly measurer = document.createElement('canvas').getContext('2d');
  private readonly widths = new Map<string, number>();
  private frame: Omit<EdgeFrame, 'metersPerPixel'> | null = null;
  private roomAt = -Infinity;
  /** The minimap's width in its drawing units, whatever pixels it's drawn onto (hud.ts). */
  private readonly units: number;

  constructor(private readonly minimap: HTMLCanvasElement) {
    this.units = minimap.width;
    this.panel = minimap.parentElement as HTMLElement;
    this.layer = document.createElement('div');
    this.layer.className = 'map-edge';
    this.panel.append(this.layer);
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => (this.roomAt = -Infinity)).observe(this.panel);
    addEventListener('resize', () => (this.roomAt = -Infinity));
  }

  /** The panel, the minimap in it, and the room around it, read at most once a second. */
  private fit(now: number) {
    if (now - this.roomAt < 1000 && this.frame) return this.frame;
    this.roomAt = now;
    const { panel, minimap } = this;
    const rect = panel.getBoundingClientRect();
    if (!rect.width || !rect.height) return (this.frame = null);
    const room = { top: rect.top, left: rect.left, right: innerWidth - rect.right, bottom: innerHeight - rect.bottom };
    // Other panels beside the minimap's sides.
    for (const other of panel.parentElement?.querySelectorAll<HTMLElement>(':scope > .instrument, :scope > #keys') ?? []) {
      if (other === panel) continue;
      const o = other.getBoundingClientRect();
      if (!o.width || !o.height) continue;
      const across = o.left < rect.right && o.right > rect.left,
        upDown = o.top < rect.bottom && o.bottom > rect.top;
      if (across && o.bottom <= rect.top + 0.5) room.top = Math.min(room.top, rect.top - o.bottom);
      if (across && o.top >= rect.bottom - 0.5) room.bottom = Math.min(room.bottom, o.top - rect.bottom);
      if (upDown && o.right <= rect.left + 0.5) room.left = Math.min(room.left, rect.left - o.right);
      if (upDown && o.left >= rect.right - 0.5) room.right = Math.min(room.right, o.left - rect.right);
    }
    // The layer's origin at the panel's outer corner.
    this.layer.style.left = this.layer.style.top = -panel.clientLeft + 'px';
    this.frame = {
      width: panel.offsetWidth,
      height: panel.offsetHeight,
      map: { left: panel.clientLeft + minimap.offsetLeft, top: panel.clientTop + minimap.offsetTop, width: minimap.clientWidth, height: minimap.clientHeight },
      room,
    };
    return this.frame;
  }

  private measure = (text: string) => {
    let w = this.widths.get(text);
    if (w === undefined) {
      if (this.measurer) this.measurer.font = '700 10px system-ui, sans-serif';
      // A pixel spare, so the page's own text never needs cutting where this fits.
      w = Math.ceil((this.measurer?.measureText(text).width ?? text.length * 6) + 1);
      if (this.widths.size > 500) this.widths.clear();
      this.widths.set(text, w);
    }
    return w;
  };

  /**
   * Shows the friends off the minimap. `metersPerPixel` is the minimap's own, per canvas pixel;
   * the tabs are laid out in on-screen pixels.
   */
  update(me: { x: number; z: number }, friends: EdgeFriend[], metersPerPixel: number) {
    const frame = friends.length ? this.fit(performance.now()) : null;
    const scale = frame?.map.width ? this.units / frame.map.width : 1;
    const tags = frame?.map.width && frame.map.height ? edgeTags(me, friends, { ...frame, metersPerPixel: metersPerPixel * scale }, this.measure) : [];
    const seen = new Set<string>();
    for (const t of tags) {
      seen.add(t.id);
      let s = this.shown.get(t.id);
      if (!s) {
        const el = document.createElement('div'),
          text = document.createElement('span'),
          name = document.createElement('span'),
          distance = document.createElement('i'),
          stem = document.createElement('b');
        text.className = 'map-edge-text';
        name.className = 'map-edge-name';
        stem.className = 'map-edge-stem';
        text.append(name, distance);
        el.append(text, stem);
        this.layer.append(el);
        s = { el, name, distance, key: '' };
        this.shown.set(t.id, s);
      }
      // Whole pixels, the stem still on its spot.
      const left = Math.round(t.left),
        top = Math.round(t.top);
      const sideways = t.side === 'left' || t.side === 'right';
      const at = sideways ? Math.round(t.top + t.stemAt) - top : Math.round(t.left + t.stemAt) - left;
      const key = `${t.goal}|${t.text}|${t.colors}|${t.side}|${left}|${top}|${t.width}|${t.height}|${at}|${t.stem}|${t.z}`;
      if (s.key === key) continue;
      s.key = key;
      s.name.textContent = t.name;
      s.distance.textContent = t.distance;
      s.el.className = `map-edge-tag ${t.side}${t.goal ? ' goal' : ''}`;
      const way = t.side === 'left' ? 'to top' : t.side === 'right' ? 'to bottom' : 'to right';
      const band = t.colors.length > 1 ? `linear-gradient(${way}, ${t.colors.map((c, i) => `${c} ${(i / t.colors.length) * 100}% ${((i + 1) / t.colors.length) * 100}%`).join(', ')})` : t.colors[0];
      Object.assign(s.el.style, { transform: `translate(${left}px, ${top}px)`, width: t.width + 'px', height: t.height + 'px', zIndex: String(t.z) });
      s.el.style.setProperty('--band', band);
      s.el.style.setProperty('--tip', t.colors[0]);
      s.el.style.setProperty('--at', at + 'px');
      s.el.style.setProperty('--stem', t.stem + 'px');
    }
    for (const [id, s] of this.shown)
      if (!seen.has(id)) {
        s.el.remove();
        this.shown.delete(id);
      }
  }
}
