// The garage panel: pick a weapon, a ram plate, armor, paint and looks for the car you drove in.
// Changes apply to the car as you pick them; Done (or Escape) closes the panel.
import { cabYellow, mountStats, paints, type Badge, type Loadout, type MountId } from '../gameplay/garage';
import { finishes, plateLength, plateText, rimPaint, rims, stripeColorOf, stripeColors, stripePaint, stripes, wheelPatterns, type CarLook, type Finish, type Rim, type Stripe, type StripeColor, type WheelPattern } from '../gameplay/car-look';
import type { Tires } from '../physics/world';
import { quietFocus } from './quiet-focus';

export interface GarageChange {
  weapon?: MountId | null;
  ram?: boolean;
  armor?: boolean;
  badge?: Badge | null;
  paint?: number;
  tires?: Tires;
  look?: CarLook;
}

/** What the car in the garage is wearing, and whether it takes looks and stripes at all. */
export interface Dress {
  look?: CarLook;
  takes: boolean;
  stripes: boolean;
}

const paintNames = ['Red', 'Blue', 'Yellow', 'Green', 'Black', 'White', 'Orange', 'Purple'];
/** Gold paint, unlocked by discovering ten places. */
const gold = 0xd4af37;
const capital = (s: string) => s[0].toUpperCase() + s.slice(1);
const patternNames: Record<WheelPattern, string> = { five: 'Five-spoke', split: 'Split-spoke', ten: 'Ten-spoke', deep: 'Deep dish', steel: 'Steel' };
const stripeNames: Record<Stripe, string> = { racing: 'Racing stripes', center: 'Center stripe', side: 'Side stripes', flames: 'Flames' };
/** The rows on the Parts tab; the rest are looks. */
const parts = new Set(['weapon', 'front', 'armor', 'tires']);
/** Seconds after the last key before the plate is made. */
const typing = 0.4;
const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');

export class GaragePanel {
  private panel = document.getElementById('garage')!;
  private title = document.getElementById('garage-title')!;
  private note = document.getElementById('garage-note')!;
  private mine = document.getElementById('garage-mine') as HTMLButtonElement;
  private plate!: HTMLInputElement;
  private plateTimer = 0;
  open = false;
  private readonly tabs = [...document.querySelectorAll<HTMLButtonElement>('#garage-tabs button')];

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
    // Looks (specs/21-garage.md#wheels-stripes-plates-and-finishes).
    group('finish', 'Finish', [{ label: 'Gloss', value: '' }, ...finishes.map((f) => ({ label: capital(f), value: f }))]);
    group('stripe', 'Stripes', [{ label: 'None', value: '' }, ...stripes.map((s) => ({ label: stripeNames[s], value: s }))]);
    group('stripeColor', 'Stripe color', stripeColors.map((c) => ({ label: `${capital(c)} stripes`, value: c, swatch: stripePaint[c] })));
    group('wheels', 'Wheels', [{ label: 'Standard wheels', value: '' }, ...wheelPatterns.map((w) => ({ label: patternNames[w], value: w }))]);
    group('rim', 'Wheel color', rims.map((r) => ({ label: `${capital(r)} wheels`, value: r, swatch: rimPaint[r] })));
    const plateRow = document.createElement('fieldset');
    plateRow.className = 'garage-row';
    plateRow.dataset.row = 'plate';
    plateRow.innerHTML = `<legend>License plate</legend><input type="text" id="garage-plate" maxlength="${plateLength}" size="9" placeholder="Usual" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="License plate">`;
    rows.appendChild(plateRow);
    this.plate = plateRow.querySelector('input')!;
    this.plate.addEventListener('input', () => {
      window.clearTimeout(this.plateTimer);
      this.plateTimer = window.setTimeout(() => this.setPlate(), typing * 1000);
    });
    this.plate.addEventListener('change', () => this.setPlate());
    for (const b of this.tabs) b.addEventListener('click', () => this.turnTo(b.dataset.tab as 'parts' | 'looks'));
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
      // Its stripe has the sides to itself.
      if (value === 'checker' && ['side', 'flames'].includes(this.chosen('stripe'))) this.showStripe(undefined);
    } else if (row === 'finish') this.change({ look: { finish: (value || undefined) as Finish | undefined } });
    else if (row === 'stripe') {
      const stripe = (value || undefined) as Stripe | undefined;
      this.change({ look: { stripe, stripeColor: undefined } });
      this.showStripe(stripe && { stripe });
      if ((stripe === 'side' || stripe === 'flames') && this.chosen('badge') === 'checker') this.select('badge', 'taxi');
    } else if (row === 'stripeColor') this.change({ look: { stripeColor: value as StripeColor } });
    else if (row === 'wheels') {
      this.change({ look: { wheels: (value || undefined) as WheelPattern | undefined, rim: undefined } });
      this.showWheels(value ? { wheels: value as WheelPattern } : undefined);
    } else if (row === 'rim') this.change({ look: { rim: value as Rim } });
    else if (row === 'tires') this.change({ tires: value as Tires });
    else this.change({ paint: Number(value) });
  }

  private setPlate() {
    window.clearTimeout(this.plateTimer);
    const plate = plateText(this.plate.value);
    if (plate === this.plated) return;
    this.plated = plate;
    this.change({ look: { plate: plate || undefined } });
  }
  /** The letters on the car now. */
  private plated = '';

  private turnTo(tab: 'parts' | 'looks') {
    for (const b of this.tabs) b.setAttribute('aria-pressed', String(b.dataset.tab === tab));
    for (const row of this.panel.querySelectorAll<HTMLElement>('.garage-row')) row.classList.toggle('off-tab', parts.has(row.dataset.row!) !== (tab === 'parts'));
    document.getElementById('garage-rows')!.scrollTop = 0;
  }

  private row(name: string) {
    return this.panel.querySelector(`[data-row="${name}"]`) as HTMLElement;
  }

  private chosen(row: string) {
    return this.panel.querySelector<HTMLInputElement>(`input[name="garage-${row}"]:checked`)?.value ?? '';
  }

  /** Shows a stripe picked, and its color only when there is one. */
  private showStripe(look: CarLook | undefined) {
    this.select('stripe', look?.stripe ?? '');
    this.row('stripeColor').hidden = !look?.stripe;
    if (look?.stripe) this.select('stripeColor', stripeColorOf(look));
  }

  private showWheels(look: CarLook | undefined) {
    this.select('wheels', look?.wheels ?? '');
    this.row('rim').hidden = !look?.wheels;
    if (look?.wheels) this.select('rim', look.rim ?? 'silver');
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
  show(title: string, loadout: Loadout | undefined, paint: number | undefined, bike: boolean, unlocked: number[] = [], yours = false, tires: Tires | null = null, signs: readonly Badge[] = [], dress: Dress = { takes: false, stripes: false }) {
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
    const look = dress.takes ? dress.look : undefined;
    for (const row of ['finish', 'wheels', 'plate']) this.row(row).hidden = !dress.takes;
    this.select('finish', look?.finish ?? '');
    this.showWheels(look);
    this.row('stripe').hidden = !dress.stripes;
    this.showStripe(dress.stripes ? look : undefined);
    this.plate.value = this.plated = look?.plate ?? '';
    // A bike has no parts to pick.
    document.getElementById('garage-tabs')!.hidden = bike;
    this.turnTo(bike ? 'looks' : 'parts');
    this.panel.hidden = false;
    this.open = true;
    document.body.classList.add('creating');
    quietFocus(document.getElementById('garage-done'));
  }

  close() {
    if (!this.open) return;
    this.setPlate();
    this.panel.hidden = true;
    this.open = false;
    document.body.classList.remove('creating');
    this.closed();
  }
}
