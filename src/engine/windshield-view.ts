// Draws rain on the windshield (src/gameplay/windshield.ts) over the view from a closed car's
// seat or a cockpit: beads of water with a glint, short trails behind the ones running, and the
// wiper arm while it sweeps. A 2D canvas over the game, cleared when not in use.
import { Windshield } from '../gameplay/windshield';

export class WindshieldView {
  readonly glass = new Windshield(7);
  private readonly canvas: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D | null;
  private drawn = false;
  private washing = false;

  constructor(parent: HTMLElement) {
    this.canvas = document.createElement('canvas');
    this.canvas.id = 'windshield';
    this.canvas.setAttribute('aria-hidden', 'true');
    parent.prepend(this.canvas);
    this.g = this.canvas.getContext('2d');
  }

  /** Steps and draws; `inside` while you look out through a windshield, `wipers` in a car. */
  update(dt: number, s: { inside: boolean; wash?: number; rain: number; speed: number; wipers: boolean }) {
    const g = this.g;
    if (!s.inside) {
      // Out of the seat, the glass and what's on it are gone from view.
      if (this.drawn && g) g.clearRect(0, 0, this.canvas.width, this.canvas.height);
      this.drawn = false;
      this.glass.drops.length = 0;
      this.glass.wiper = -1;
      this.canvas.hidden = true;
      return;
    }
    const t = s.wash;
    if (this.washing && t === undefined) this.glass.drops.length = 0;
    this.washing = t !== undefined;
    this.glass.update(dt, t === undefined ? { rain: s.rain, speed: s.speed, wipers: s.wipers && s.rain > 0.15 }
      : { rain: t < 7 ? 1 : 0, speed: t >= 7 ? 90 : 0, wipers: false });
    if (!g) return;
    this.canvas.hidden = false;
    const w = Math.round(this.canvas.clientWidth * Math.min(2, devicePixelRatio)),
      h = Math.round(this.canvas.clientHeight * Math.min(2, devicePixelRatio));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    g.clearRect(0, 0, w, h);
    this.drawn = this.glass.drops.length > 0 || this.glass.wiper >= 0;
    for (const d of this.glass.drops) {
      const x = d.x * w,
        y = d.y * h,
        r = d.r * h;
      const fade = Math.min(1, (6 - d.age) / 1.5);
      if (d.vy !== 0) {
        // A thin wet trail where it ran.
        g.strokeStyle = `rgba(215, 230, 240, ${0.22 * fade})`;
        g.lineWidth = r * 0.9;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x - d.vx * h * 0.25, y - d.vy * h * 0.35);
        g.stroke();
      }
      g.fillStyle = `rgba(200, 220, 232, ${0.32 * fade})`;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = `rgba(20, 30, 40, ${0.28 * fade})`;
      g.lineWidth = Math.max(1, r * 0.25);
      g.stroke();
      g.fillStyle = `rgba(255, 255, 255, ${0.6 * fade})`;
      g.beginPath();
      g.arc(x - r * 0.35, y - r * 0.35, r * 0.3, 0, Math.PI * 2);
      g.fill();
    }
    // Clusters cling at the edges of the glass, then run down in the rinse.
    if (t !== undefined && t < 7) {
      this.drawn = true;
      for (let i = 0; i < 185; i++) {
        const seed = (i * 0.618034) % 1;
        const x = ((i * 0.75488) % 1) * w;
        const run = Math.max(0, t - 5 - seed * 0.7);
        const y = (seed + run * run) * h;
        const edge = Math.max(Math.abs(x / w - 0.5), Math.abs(seed - 0.5));
        const r = h * (0.025 + 0.064 * ((i * 0.377) % 1)) * Math.min(1, Math.max(0, t - seed) * 2) * Math.min(1, edge * 3);
        g.fillStyle = i % 4 ? 'rgba(241,252,255,.77)' : 'rgba(251,206,241,.78)';
        g.beginPath();
        g.arc(x, y, r, 0, 2 * Math.PI);
        g.fill();
        g.fillStyle = '#fff';
        g.beginPath();
        g.arc(x - 0.28*r, y - 0.4*r, r*0.2, 0, 2*Math.PI);
        g.fill();
      }
    }
    const a = this.glass.wiper;
    if (a >= 0) {
      // The wiper arm, from its pivot below the view.
      const px = 0.5 * w,
        py = 1.12 * h,
        reach = 0.95 * h;
      g.strokeStyle = 'rgba(12, 14, 16, 0.85)';
      g.lineWidth = Math.max(3, h * 0.012);
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(px, py);
      g.lineTo(px - Math.cos(a) * reach, py - Math.sin(a) * reach);
      g.stroke();
    }
  }
}
