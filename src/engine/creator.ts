// The character creator: pickers for each part of your look beside a turning view of your
// character. Opened from the menu (everything) or at a shop (just that shop's section).
import { armyKinds, bags, beards, bootKinds, bottoms, camos, candyBags, costumes, glassesKinds, hairStyles, nvgKinds, palettes, randomHero, sanitizeHero, tops, type Hero } from '../gameplay/character';
import { quietFocus } from './quiet-focus';

export type CreatorSection = 'all' | 'hair' | 'clothes';
type Group = 'body' | 'hair' | 'clothes';

const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');
const words: Record<string, string> = {
  short: 'Short',
  long: 'Long',
  buzz: 'Buzz cut',
  curly: 'Curly',
  ponytail: 'Ponytail',
  mohawk: 'Mohawk',
  bald: 'Bald',
  cap: 'Cap',
  none: 'None',
  stubble: 'Stubble',
  mustache: 'Mustache',
  full: 'Full beard',
  round: 'Round',
  square: 'Square',
  sunglasses: 'Sunglasses',
  beanie: 'Beanie',
  sunhat: 'Sun hat',
  tee: 'T-shirt',
  tank: 'Tank top',
  hoodie: 'Hoodie',
  jacket: 'Jacket',
  pants: 'Pants',
  shorts: 'Shorts',
  skirt: 'Skirt',
  backpack: 'Backpack',
  woodland: 'Woodland',
  desert: 'Desert',
  snow: 'Snow',
  goggles: 'Goggles',
};

interface Row {
  group: Group;
  label: string;
  key: keyof Hero['look'];
  options?: readonly (string | number)[];
  range?: [number, number, number];
  /** Names for this row's choices where they differ from the shared ones. */
  names?: Record<string, string>;
  /** Why this row does nothing for the look now, shown in place of its choice. */
  covered?: (look: Hero['look']) => string | false;
}

const inCamo = (look: Hero['look']) => look.camo !== 'none' && 'Camo';

const rows: Row[] = [
  { group: 'body', label: 'Skin', key: 'skin', options: palettes.skin },
  { group: 'body', label: 'Height', key: 'height', range: [1.3, 1.95, 0.01] },
  { group: 'body', label: 'Build', key: 'build', range: [0, 1, 0.01] },
  { group: 'hair', label: 'Hair style', key: 'hairStyle', options: hairStyles },
  { group: 'hair', label: 'Hair color', key: 'hair', options: palettes.hair },
  { group: 'hair', label: 'Facial hair', key: 'beard', options: beards },
  { group: 'clothes', label: 'Glasses', key: 'glasses', options: glassesKinds },
  { group: 'clothes', label: 'Top', key: 'top', options: tops, names: { long: 'Long sleeves' } },
  { group: 'clothes', label: 'Shirt', key: 'shirt', options: palettes.shirt, covered: inCamo },
  { group: 'clothes', label: 'Jacket', key: 'jacket', options: palettes.jacket, covered: inCamo },
  { group: 'clothes', label: 'Bottoms', key: 'bottom', options: bottoms },
  { group: 'clothes', label: 'Pants', key: 'pants', options: palettes.pants, covered: inCamo },
  { group: 'clothes', label: 'Shoes', key: 'shoes', options: palettes.shoes, covered: (look) => look.boots === 'army' && 'Boots on' },
  { group: 'clothes', label: 'Hat color', key: 'cap', options: palettes.cap },
  { group: 'clothes', label: 'Backpack', key: 'bag', options: bags },
  // Army gear (specs/16-character.md#army-gear).
  { group: 'clothes', label: 'Camouflage', key: 'camo', options: camos },
  { group: 'clothes', label: 'Boots', key: 'boots', options: bootKinds, names: { none: 'Shoes', army: 'Army boots', snowshoes: 'Snowshoes' } },
  { group: 'clothes', label: 'Belt', key: 'belt', options: armyKinds, names: { army: 'Army belt' } },
  { group: 'clothes', label: 'Helmet', key: 'helmet', options: armyKinds, names: { army: 'Army helmet' } },
  { group: 'clothes', label: 'Night vision', key: 'nvg', options: nvgKinds },
  { group: 'clothes', label: 'Costume', key: 'costume', options: costumes, names: { none: 'None', ghost: 'Ghost', pumpkin: 'Pumpkin', skeleton: 'Skeleton', witch: 'Witch', cat: 'Black cat', vampire: 'Vampire', superhero: 'Superhero' } },
  { group: 'clothes', label: 'Costume colors', key: 'colorway', options: [0, 1, 2], names: { 0: 'First', 1: 'Second', 2: 'Third' } },
  { group: 'clothes', label: 'Candy bag', key: 'candyBag', options: candyBags, names: { none: 'None', bucket: 'Pumpkin bucket', pillowcase: 'Pillowcase', paper: 'Paper bag' } },
];

export class Creator {
  private panel = document.getElementById('creator')!;
  private title = document.getElementById('creator-title')!;
  private name = document.getElementById('hero-name') as HTMLInputElement;
  private views = new Map<Row, { element: HTMLElement; refresh: () => void }>();
  private resume = false;
  open = false;

  constructor(
    private hero: Hero,
    private readonly changed: (hero: Hero) => void,
    private readonly closed: (resume: boolean) => void,
  ) {
    const holder = document.getElementById('creator-rows')!;
    for (const row of rows) {
      const element = document.createElement('div');
      element.className = 'creator-row';
      element.dataset.group = row.group;
      const label = document.createElement('span');
      label.textContent = row.label;
      element.appendChild(label);
      let refresh: () => void;
      if (row.range) {
        const input = document.createElement('input');
        input.type = 'range';
        [input.min, input.max, input.step] = row.range.map(String);
        input.setAttribute('aria-label', row.label);
        input.addEventListener('input', () => this.set(row.key, Number(input.value)));
        element.appendChild(input);
        refresh = () => (input.value = String(this.hero.look[row.key]));
      } else {
        const picker = document.createElement('div');
        picker.className = 'picker';
        const back = document.createElement('button'),
          next = document.createElement('button');
        back.type = next.type = 'button';
        back.textContent = '‹';
        next.textContent = '›';
        back.setAttribute('aria-label', `Previous ${row.label.toLowerCase()}`);
        next.setAttribute('aria-label', `Next ${row.label.toLowerCase()}`);
        const value = document.createElement('span');
        value.className = 'value';
        value.setAttribute('aria-live', 'polite');
        const step = (by: number) => {
          const list = row.options!;
          const i = list.indexOf(this.hero.look[row.key] as never);
          this.set(row.key, list[(i + by + list.length) % list.length]);
        };
        back.addEventListener('click', () => step(-1));
        next.addEventListener('click', () => step(1));
        picker.append(back, value, next);
        element.appendChild(picker);
        refresh = () => {
          const v = this.hero.look[row.key];
          const covered = row.covered?.(this.hero.look);
          back.disabled = next.disabled = Boolean(covered);
          value.replaceChildren();
          if (covered) value.textContent = covered;
          else if (typeof v === 'number') {
            const swatch = document.createElement('span');
            swatch.className = 'swatch';
            swatch.style.background = hex(v);
            value.append(swatch, `${row.options!.indexOf(v) + 1} of ${row.options!.length}`);
          } else value.textContent = row.names?.[String(v)] ?? words[String(v)] ?? String(v);
          value.dataset.value = String(v);
        };
      }
      holder.appendChild(element);
      this.views.set(row, { element, refresh });
    }
    this.name.addEventListener('input', () => {
      this.hero = sanitizeHero({ ...this.hero, name: this.name.value });
      this.changed(this.hero);
    });
    this.name.addEventListener('change', () => (this.name.value = this.hero.name));
    document.getElementById('surprise')!.addEventListener('click', () => {
      // eslint-disable-next-line no-restricted-properties -- the hero creator's Surprise me: your own choice, then sent as your look
      const next = randomHero(Math.random, this.hero.name);
      // At a shop, only that shop's part changes.
      const keep = (key: keyof Hero['look']) => {
        const row = rows.find((r) => r.key === key)!;
        return !this.shows(row.group);
      };
      for (const key of Object.keys(next.look) as (keyof Hero['look'])[]) if (keep(key)) (next.look as unknown as Record<string, unknown>)[key] = this.hero.look[key];
      this.hero = sanitizeHero(next);
      this.refresh();
      this.changed(this.hero);
    });
    document.getElementById('creator-done')!.addEventListener('click', () => this.close());
    // Typing a name shouldn't move the character.
    this.panel.addEventListener('keydown', (e) => e.stopPropagation());
  }

  private section: CreatorSection = 'all';
  private shows(group: Group) {
    return this.section === 'all' || (this.section === 'hair' ? group === 'hair' : group === 'clothes');
  }

  private set(key: keyof Hero['look'], value: string | number) {
    this.hero = sanitizeHero({ ...this.hero, look: { ...this.hero.look, [key]: value } });
    this.refresh();
    this.changed(this.hero);
  }

  private refresh() {
    this.name.value = this.hero.name;
    for (const { refresh } of this.views.values()) refresh();
  }

  /** Shows the creator. `resume` returns straight to playing when done. */
  show(section: CreatorSection, title: string, resume: boolean) {
    this.section = section;
    this.resume = resume;
    this.title.textContent = title;
    for (const [row, view] of this.views) view.element.hidden = !this.shows(row.group);
    (this.name.parentElement as HTMLElement).hidden = section !== 'all';
    this.refresh();
    this.panel.hidden = false;
    this.open = true;
    document.body.classList.add('creating');
    quietFocus(document.getElementById('creator-done'));
  }

  close() {
    if (!this.open) return;
    this.panel.hidden = true;
    this.open = false;
    document.body.classList.remove('creating');
    this.closed(this.resume);
  }

  get current() {
    return this.hero;
  }
}
