// The compass strip over an aircraft's view (specs/05-flight.md#the-compass): the way the nose
// points in the middle, the headings either side sliding past as you turn, a yellow diamond
// toward where you're going, and green brackets on headings you've been asked to fly.
type Point = { x: number; z: number };

const turn = (h: number) => ((h % 360) + 360) % 360;
/** From one heading to another by the short way round, −180…180, right positive. */
const apart = (to: number, from: number) => turn(to - from + 180) - 180;

/** The compass heading, 0–360°, of the game's `yaw` (0 north, positive turning left). */
export const headingOf = (yaw: number) => turn((-yaw * 180) / Math.PI);

/** The heading from one point to another, 0–360°. */
export const bearingTo = (from: Point, to: Point) => turn((Math.atan2(to.x - from.x, from.z - to.z) * 180) / Math.PI);

/** A heading as pilots say it: three figures, and 360 for north. */
export const headingName = (h: number) => String(turn(Math.round(h)) || 360).padStart(3, '0');

/** Where `heading` is on a strip `width` wide showing `span`° round `nose`; out of view it's held at that edge (−1 or 1). */
export function place(heading: number, nose: number, width: number, span: number): { x: number; held: -1 | 0 | 1 } {
  const x = width / 2 + (apart(heading, nose) / span) * width;
  return x < 0 ? { x: 0, held: -1 } : x > width ? { x: width, held: 1 } : { x, held: 0 };
}

const points: Record<number, string> = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };

/** The ticks in view: every 10°, named every 30° (12 for 120°) with letters for the four points. */
export function tape(nose: number, width: number, span: number) {
  const marks: { heading: number; x: number; label: string }[] = [];
  for (let h = Math.ceil((nose - span / 2) / 10) * 10; h <= nose + span / 2; h += 10) {
    const heading = turn(h);
    marks.push({ heading, x: width / 2 + ((h - nose) / span) * width, label: heading % 30 ? '' : (points[heading] ?? String(heading / 10)) });
  }
  return marks;
}

const span = 100;
const ink = { tick: '#f9fde399', label: '#f9fde3', fly: '#6df08c', goal: '#ffd23a', box: '#15221e' };

export class Compass {
  private readonly canvas = document.getElementById('compass') as HTMLCanvasElement;
  private readonly g = this.canvas.getContext('2d')!;
  private drawn = '';
  private size = { w: 0, h: 0 };

  constructor() {
    // Its size on the screen, kept as it changes rather than asked for every frame.
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => (this.size = { w: this.canvas.clientWidth, h: this.canvas.clientHeight })).observe(this.canvas);
  }

  /** The heading `nose` in the middle, with `fly` in green and `goal` in yellow; null hides it. */
  show(nose: number | null, fly: readonly number[] = [], goal: number | null = null) {
    if (this.canvas.hidden !== (nose === null)) this.canvas.hidden = nose === null;
    const { w, h } = this.size;
    if (nose === null || !w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    // Only when something's moved by enough to see.
    const key = [nose.toFixed(1), fly.map((f) => f.toFixed(1)), goal?.toFixed(1), w, h, dpr].join('|');
    if (key === this.drawn) return;
    this.drawn = key;
    const { canvas, g } = this;
    canvas.setAttribute('aria-label', `Heading ${headingName(nose)}${fly.length ? `, to fly ${fly.map(headingName).join(' or ')}` : ''}`);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const font = Math.round(h * 0.36);
    const box = font * 2.3;
    for (const m of tape(nose, w, span)) {
      g.fillStyle = m.label ? ink.label : ink.tick;
      g.fillRect(m.x - 0.75, h - (m.label ? 7 : 5), 1.5, m.label ? 7 : 5);
      g.font = `700 ${font}px system-ui, sans-serif`;
      // Not half behind the heading's box.
      if (m.label && Math.abs(m.x - w / 2) > box / 2 + font * 0.7) g.fillText(m.label, m.x, h * 0.45);
    }
    if (goal !== null) {
      const { x, held } = place(goal, nose, w, span);
      this.shape(ink.goal, held ? arrow(x - held * 2, h - 8, held) : [[x, h - 12], [x + 5, h - 6], [x, h], [x - 5, h - 6]]);
    }
    for (const f of fly) {
      const { x, held } = place(f, nose, w, span);
      // A bracket along the top to steer the middle into; held at the edge, which way to turn.
      this.shape(ink.fly, held ? arrow(x - held * 2, 8, held) : [[x - 9, 0], [x + 9, 0], [x + 9, 7], [x + 5, 7], [x, 3], [x - 5, 7], [x - 9, 7]]);
    }
    // The heading itself, in a box that turns green on a heading to fly.
    const on = fly.some((f) => Math.abs(apart(f, nose)) <= 3);
    g.fillStyle = on ? ink.fly : ink.label;
    g.fillRect(w / 2 - box / 2, h * 0.24, box, h * 0.46);
    g.fillStyle = ink.box;
    g.font = `800 ${font}px system-ui, sans-serif`;
    g.fillText(headingName(nose), w / 2, h * 0.48);
  }

  private shape(color: string, corners: number[][]) {
    this.g.fillStyle = color;
    this.g.beginPath();
    corners.forEach(([x, y], i) => (i ? this.g.lineTo(x, y) : this.g.moveTo(x, y)));
    this.g.fill();
  }
}

/** A triangle at the strip's edge, pointing off it. */
const arrow = (x: number, y: number, way: -1 | 1) => [[x, y], [x - way * 9, y - 6], [x - way * 9, y + 6]];
