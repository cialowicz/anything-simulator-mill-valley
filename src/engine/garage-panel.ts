// The garage panel: pick a weapon, a ram plate, armor and paint for the car you drove in.
// Changes apply to the car as you pick them; Done (or Escape) closes the panel.
import { cabYellow, mountStats, paints, type Badge, type Loadout, type MountId } from '../gameplay/garage';
import type { Tires } from '../physics/world';
import { quietFocus } from './quiet-focus';

export interface GarageChange {
  weapon?: MountId | null;
  ram?: boolean;
  armor?: boolean;
  badge?: Badge | null;
  paint?: number;
  tires?: Tires;
}

const paintNames = ['Red', 'Blue', 'Yellow', 'Green', 'Black', 'White', 'Orange', 'Purple'];
/** Gold paint, unlocked by discovering ten places. */
const gold = 0xd4af37;
const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');

export class GaragePanel {
  private panel = document.getElementById('garage')!;
  private title = document.getElementById('garage-title')!;
  private note = document.getElementById('garage-note')!;
  private mine = document.getElementById('garage-mine') as HTMLButtonElement;
  open = false;

  constructor(
    private readonly change: (c: GarageChange) => void,
    private readonly closed: () => void,
    /** Makes the car in the garage your car. */
    private readonly makeMine: () => void,
  ) {
    const rows = document.getElementById('garage-rows')!;
    const group = (name: string, legend: string, options: { label: string; value: string; swatch?: number }[]) => {
      const set = document.createElement('fieldset');
      set.className = 'garage-row';
      set.dataset.row = name;
      const title = document.createElement('legend');
      title.textContent = legend;
      set.appendChild(title);
      for (const o of options) {
        const label = document.createElement('label');
        const input = document.createElement('input');
        input.type = 'radio';
        input.name = 'garage-' + name;
        input.value = o.value;
        input.addEventListener('change', () => this.pick(name, o.value));
        label.appendChild(input);
        if (o.swatch !== undefined) {
          const swatch = document.createElement('span');
          swatch.className = 'swatch';
          swatch.style.background = hex(o.swatch);
          label.appendChild(swatch);
          label.setAttribute('aria-label', o.label);
          label.title = o.label;
        } else label.append(o.label);
        set.appendChild(label);
      }
      rows.appendChild(set);
    };
    group('weapon', 'Weapon', [
      { label: 'None', value: '' },
      { label: mountStats.guns.name, value: 'guns' },
      { label: mountStats.rockets.name, value: 'rockets' },
    ]);
    group('front', 'Front', [
      { label: 'Bumper', value: '' },
      { label: 'Ram plate', value: 'ram' },
    ]);
    group('armor', 'Armor', [
      { label: 'None', value: '' },
      { label: 'Armor plates', value: 'armor' },
    ]);
    // Snow tires and chains (specs/48-seasons.md#snow-tires-and-chains).
    group('tires', 'Tires', [
      { label: 'Standard', value: 'standard' },
      { label: 'Snow tires', value: 'snow' },
      { label: 'Chains (30 mph top)', value: 'chains' },
    ]);
    // Earned at the taxi and pizza jobs (specs/21-garage.md#signs).
    group('badge', 'Sign', [
      { label: 'None', value: '' },
      { label: 'Taxi sign', value: 'taxi' },
      { label: 'Yellow checker cab', value: 'checker' },
      { label: 'Pizza sign', value: 'pizza' },
    ]);
    group('paint', 'Paint', [...paints.map((p, i) => ({ label: paintNames[i], value: String(p), swatch: p })), { label: 'Gold', value: String(gold), swatch: gold }]);
    document.getElementById('garage-done')!.addEventListener('click', () => this.close());
    this.mine.addEventListener('click', () => {
      this.makeMine();
      this.markYours(true);
    });
    document.addEventListener('keydown', (e) => {
      if (this.open && e.code === 'Escape') this.close();
    });
    this.panel.addEventListener('keydown', (e) => {
      if (e.code !== 'Escape') e.stopPropagation();
    });
  }

  private pick(row: string, value: string) {
    if (row === 'weapon') this.change({ weapon: (value || null) as MountId | null });
    else if (row === 'front') this.change({ ram: value === 'ram' });
    else if (row === 'armor') this.change({ armor: value === 'armor' });
    else if (row === 'badge') {
      this.change({ badge: (value || null) as Badge | null });
      if (value === 'checker') this.showPaint(cabYellow);
    } else if (row === 'tires') this.change({ tires: value as Tires });
    else this.change({ paint: Number(value) });
  }

  private select(row: string, value: string) {
    const input = this.panel.querySelector<HTMLInputElement>(`input[name="garage-${row}"][value="${value}"]`);
    if (input) input.checked = true;
  }

  private showPaint(paint: number | undefined) {
    for (const input of this.panel.querySelectorAll<HTMLInputElement>('input[name="garage-paint"]')) input.checked = Number(input.value) === paint;
  }

  private markYours(yours: boolean) {
    this.mine.textContent = yours ? 'This is your car' : 'Make this my car';
    this.mine.disabled = yours;
  }

  /** Opens the panel for a car with this loadout. Bikes only get paint, and a scooter the delivery box; `signs` are the ones earned that fit. */
  show(title: string, loadout: Loadout | undefined, paint: number | undefined, bike: boolean, unlocked: number[] = [], yours = false, tires: Tires | null = null, signs: readonly Badge[] = []) {
    this.markYours(yours);
    const goldInput = this.panel.querySelector<HTMLInputElement>(`input[name="garage-paint"][value="${gold}"]`);
    if (goldInput) (goldInput.parentElement as HTMLElement).hidden = !unlocked.includes(gold);
    this.title.textContent = title;
    this.note.textContent = bike ? (signs.length ? 'Repaired. Paint it, or fit the delivery box.' : 'Repaired. Bikes can only be repainted.') : `Repaired${loadout?.weapon ? ' and reloaded' : ''}. Everything here is free.`;
    for (const row of ['weapon', 'front', 'armor'])
      (this.panel.querySelector(`[data-row="${row}"]`) as HTMLElement).hidden = bike;
    this.select('weapon', loadout?.weapon ?? '');
    this.select('front', loadout?.ram ? 'ram' : '');
    this.select('armor', loadout?.armor ? 'armor' : '');
    // Only cars, trucks and SUVs take snow tires or chains.
    (this.panel.querySelector('[data-row="tires"]') as HTMLElement).hidden = tires === null;
    if (tires) this.select('tires', tires);
    (this.panel.querySelector('[data-row="badge"]') as HTMLElement).hidden = !signs.length;
    for (const input of this.panel.querySelectorAll<HTMLInputElement>('input[name="garage-badge"]'))
      (input.parentElement as HTMLElement).hidden = input.value !== '' && !signs.includes(input.value as Badge);
    // On a scooter it's the box, not a sign.
    (this.panel.querySelector('input[name="garage-badge"][value="pizza"]')!.nextSibling as Text).data = bike ? 'Delivery box' : 'Pizza sign';
    this.select('badge', loadout?.badge ?? '');
    this.showPaint(paint);
    this.panel.hidden = false;
    this.open = true;
    document.body.classList.add('creating');
    quietFocus(document.getElementById('garage-done'));
  }

  close() {
    if (!this.open) return;
    this.panel.hidden = true;
    this.open = false;
    document.body.classList.remove('creating');
    this.closed();
  }
}
