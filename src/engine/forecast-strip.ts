// Draws the forecast under the minimap (specs/20-water.md#the-forecast): a lit box for the weather
// now, and a row of whole pictures that steps toward it every two game hours.
import { forecast, forecastRules, forecastText, type ForecastIcon } from '../gameplay/forecast';
import type { Weather } from '../gameplay/weather';

// Drawn on a 24 × 24 square, in a few flat colors that read at 12 px.
const sunAt = (x: number, y: number, r: number) =>
  `<g stroke="#ffd35c" stroke-width="2" stroke-linecap="round"><circle cx="${x}" cy="${y}" r="${r}" fill="#ffd35c" stroke="none"/>${[0, 1, 2, 3, 4, 5, 6, 7]
    .map((i) => {
      const [c, s] = [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)];
      const at = (d: number) => `${(x + c * d).toFixed(1)} ${(y + s * d).toFixed(1)}`;
      return `<path d="M${at(r + 2.4)}L${at(r + 4.4)}"/>`;
    })
    .join('')}</g>`;
const moon = '<path fill="#dfe6ff" d="M15.5 3.2A9 9 0 1 0 21 15.6 7.6 7.6 0 0 1 15.5 3.2Z"/>';
const smallMoon = '<path fill="#dfe6ff" d="M13.5 1.5A6.2 6.2 0 1 0 18.6 10 5.3 5.3 0 0 1 13.5 1.5Z"/>';
const gusts = (color: string, ...paths: string[]) => `<g fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round">${paths.map((d) => `<path d="${d}"/>`).join('')}</g>`;
const gust = gusts('#e6f3f5', 'M2 16H17a2.7 2.7 0 1 1-2.4 4', 'M5 20.5H10');
const cloud = (color: string) => `<path fill="${color}" d="M7 14.5a4.5 4.5 0 0 1-.4-9A6 6 0 0 1 17.8 6.2 4.2 4.2 0 0 1 18 14.5Z"/>`;
const drops = (...xs: number[]) => `<g stroke="#79c8ff" stroke-width="2.2" stroke-linecap="round">${xs.map((x) => `<path d="M${x} 17.5l-1.6 4"/>`).join('')}</g>`;
const balls = (color: string, ...at: [number, number][]) => `<g fill="${color}">${at.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.7"/>`).join('')}</g>`;
const flake = (x: number, y: number) => `<path stroke="#fff" stroke-width="1.5" stroke-linecap="round" d="M${x - 2.4} ${y}h4.8M${x - 1.2} ${y - 2.1}l2.4 4.2M${x + 1.2} ${y - 2.1}l-2.4 4.2"/>`;
const bolt = '<path fill="#ffd35c" d="M13.5 11.5 8 18.3h3.4L10 23.5l6.2-7.2h-3.6l2.4-4.8Z"/>';

const mist = gusts('#d3dcdc', 'M3 17.5H16', 'M7 21.5H21');

const pictures: Record<ForecastIcon, string> = {
  fog: cloud('#e3e9e6') + mist,
  sun: sunAt(12, 12, 5),
  moon,
  breeze: sunAt(11, 8.6, 3) + gust,
  'breeze-night': smallMoon + gust,
  wind: gusts('#bfe0e6', 'M2 8H14.5a3 3 0 1 0-2.8-4', 'M2 12.5H19a2.8 2.8 0 1 1-2.6 3.8', 'M4 17H10.5a2.4 2.4 0 1 1-2.2 3.4'),
  showers: cloud('#e3e9e6') + drops(9, 15.5),
  storm: cloud('#9fb0b8') + drops(7, 12, 17),
  hail: cloud('#9fb0b8') + balls('#fff', [6.5, 18.2], [12, 21], [17.5, 18.2]),
  snow: cloud('#e3e9e6') + flake(7.5, 19) + flake(16, 20),
  thunder: cloud('#9fb0b8') + bolt,
  thundersnow: cloud('#9fb0b8') + bolt + flake(19, 19.5),
};

export class ForecastStrip {
  private readonly now = document.createElement('i');
  private readonly row = document.createElement('div');
  private readonly cells: HTMLElement[] = [];
  private shown = '';
  private step = NaN;

  constructor(private readonly el: HTMLElement) {
    this.now.className = 'now';
    this.row.className = 'row';
    const ahead = document.createElement('div');
    ahead.className = 'ahead';
    ahead.append(this.row);
    for (let i = 0; i < forecastRules.pictures; i++) this.cells.push(this.row.appendChild(document.createElement('i')));
    el.replaceChildren(this.now, ahead);
  }

  /** Shows the weather at game hour `hours` of its schedule; worked out anew every hundredth of an hour (0.6 s). */
  update(weather: Weather, hours: number, clock: { hour: number; held: boolean; noFog?: boolean }) {
    const key = `${Math.floor(hours * 100)}|${weather.setting}|${weather.season}|${weather.kind}|${Math.floor(clock.hour * 100)}|${clock.held}|${clock.noFog}|${weather.fog.toFixed(1)}`;
    if (key === this.shown) return;
    this.shown = key;
    const f = forecast(weather, hours, clock);
    this.picture(this.now, f.now);
    for (const [i, cell] of this.cells.entries()) this.picture(cell, f.icons[i]);
    // A step on: the row slides over a picture's width, once. Not for a jump of the clock.
    if (f.step === this.step + 1 && !matchMedia('(prefers-reduced-motion: reduce)').matches)
      this.row.animate([{ transform: 'translateX(var(--picture))' }, { transform: 'none' }], { duration: 600, easing: 'ease-out' });
    this.step = f.step;
    const text = forecastText(weather, f);
    if (this.el.getAttribute('aria-label') !== text) this.el.setAttribute('aria-label', text);
  }

  private picture(cell: HTMLElement, icon: ForecastIcon) {
    if (cell.dataset.icon === icon) return;
    cell.dataset.icon = icon;
    cell.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${pictures[icon]}</svg>`;
  }
}
