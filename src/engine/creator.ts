// The character creator: pickers for each part of your look beside a turning view of your
// character. Opened from the menu (everything) or at a shop (just that shop's section).
import { gearCover, savedGear } from '../gameplay/formula-gear';
import { armyKinds, bags, beards, bootKinds, bottoms, camos, candyBags, costumes, glassesKinds, hairStyles, helmetKinds, nvgKinds, palettes, randomHero, sanitizeHero, tops, type Hero } from '../gameplay/character';
import { heroIds, heroStats, type HeroId } from '../gameplay/heroes';
import { suitClassicPaints, suitPaintChoices, suitPaintColors, suitPaintLabels, suitPaintNames, type SuitPaintName } from '../world/models';
import { quietFocus } from './quiet-focus';

/** Everything, a shop's part, or the Suit Station's heroes and their colors (specs/56-suit-station.md). */
export type CreatorSection = 'all' | 'hair' | 'clothes' | 'suit';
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
  { group: 'clothes', label: 'Helmet', key: 'helmet', options: helmetKinds, names: { army: 'Army helmet', crew: 'Crew helmet' } },
  { group: 'clothes', label: 'Night vision', key: 'nvg', options: nvgKinds },
  { group: 'clothes', label: 'Costume', key: 'costume', options: costumes, names: { none: 'None', ghost: 'Ghost', pumpkin: 'Pumpkin', skeleton: 'Skeleton', witch: 'Witch', cat: 'Black cat', vampire: 'Vampire', superhero: 'Superhero' } },
  { group: 'clothes', label: 'Costume colors', key: 'colorway', options: [0, 1, 2], names: { 0: 'First', 1: 'Second', 2: 'Third' } },
  { group: 'clothes', label: 'Candy bag', key: 'candyBag', options: candyBags, names: { none: 'None', bucket: 'Pumpkin bucket', pillowcase: 'Pillowcase', paper: 'Paper bag' } },
];

const categories = {
  Body: ['skin', 'height', 'build'],
  Face: ['hairStyle', 'hair', 'beard', 'glasses', 'cap'],
  Clothes: ['top', 'shirt', 'jacket', 'bottom', 'pants', 'shoes', 'bag'],
  Gear: ['camo', 'boots', 'belt', 'helmet', 'nvg'],
  Costume: ['costume', 'colorway', 'candyBag'],
} satisfies Record<string, Row['key'][]>;

export class Creator {
  private categories = document.getElementById('creator-categories')!;
  private panel = document.getElementById('creator')!;
  private title = document.getElementById('creator-title')!;
  private name = document.getElementById('hero-name') as HTMLInputElement;
  private views = new Map<Row, { element: HTMLElement; refresh: () => void }>();
  private resume = false;
  open = false;
  private suitBox: HTMLElement;
  private refreshSuit: () => void = () => {};
  /** Whether a hero has earned Chrome and Neon (specs/57-rescues.md#rewards): the game sets it. */
  rewards: (id: HeroId) => boolean = () => false;
  /** Whether you've earned the crew's helmet (specs/63-fire-season.md#the-story): the game sets it. */
  crewHelmet: () => boolean = () => false;

  /**
   * `changed` gets your own look as you edit it; `suited` gets a change made at the Suit Station
   * (the hero you play, or his colors), which also changes who you are.
   */
  constructor(
    private hero: Hero,
    private readonly changed: (hero: Hero) => void,
    private readonly closed: (resume: boolean) => void,
    private readonly suited: (hero: Hero) => void = changed,
  ) {
    const holder = document.getElementById('creator-rows')!;
    this.suitBox = this.suitRows(holder);
    for (const [label, fields] of Object.entries(categories)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.onclick = () => {
        for (const b of this.categories.children) b.setAttribute('aria-pressed', String(b === button));
        this.name.parentElement!.hidden = label !== 'Body';
        for (const [row, view] of this.views) view.element.hidden = !(fields as readonly string[]).includes(row.key);
        holder.scrollTop = 0;
      };
      this.categories.append(button);
    }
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
          const list = row.options!.filter((o) => o !== 'crew' || this.crewHelmet());
          const i = list.indexOf((this.hero.look[row.key] ?? 0) as string | number);
          this.set(row.key, list[(i + by + list.length) % list.length]);
        };
        back.addEventListener('click', () => step(-1));
        next.addEventListener('click', () => step(1));
        picker.append(back, value, next);
        element.appendChild(picker);
        refresh = () => {
          const v = this.hero.look[row.key] ?? 0;
          const racing = this.section === 'all' ? gearCover(this.hero.look, row.key) : undefined;
          const covered = racing ?? row.covered?.(this.hero.look);
          back.disabled = next.disabled = Boolean(covered);
          value.replaceChildren();
          if (covered) value.textContent = covered;
          else if (typeof v === 'number' && !row.names) {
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
      const next: Hero = { ...randomHero(Math.random, this.hero.name), paints: this.hero.paints };
      // At a shop, only that shop's part changes.
      const keep = (key: keyof Hero['look']) => {
        const row = rows.find((r) => r.key === key)!;
        return !this.shows(row.group);
      };
      for (const key of Object.keys(next.look) as (keyof Hero['look'])[]) if (keep(key)) (next.look as unknown as Record<string, unknown>)[key] = this.hero.look[key];
      Object.assign(next.look, savedGear(this.hero.look));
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
    return this.section === 'all' || (this.section === 'hair' ? group === 'hair' : this.section === 'clothes' && group === 'clothes');
  }

  /** Which section is showing. */
  get shown() {
    return this.section;
  }

  /**
   * The Suit Station's rows: the hero you play, his three paints, and Classic colors. Each paint
   * steps through Classic and the shared colors; with Human picked they're off.
   */
  private suitRows(holder: HTMLElement) {
    const box = document.createElement('div');
    box.id = 'creator-suit';
    box.hidden = true;
    holder.appendChild(box);
    const heroes: (HeroId | null)[] = [null, ...heroIds];
    const playing = () => this.hero.look.suit ?? null;
    const paintsOf = (id: HeroId): SuitPaintName[] => {
      const names = (this.hero.paints?.[id] ?? 'classic,classic,classic').split(',');
      return names.map((n) => ((suitPaintNames as readonly string[]).includes(n) ? n : 'classic')) as SuitPaintName[];
    };
    const suit = (hero: Hero) => {
      this.hero = sanitizeHero(hero);
      this.refresh();
      this.suited(this.hero);
    };
    const pickHero = (by: number) => {
      const i = heroes.indexOf(playing());
      const next = heroes[(i + by + heroes.length) % heroes.length];
      const { suit: _old, ...look } = this.hero.look;
      suit({ ...this.hero, look: next ? { ...look, suit: next } : look });
    };
    const setPaint = (k: number, by: number) => {
      const id = playing();
      if (!id) return;
      const names = paintsOf(id);
      const choices = suitPaintChoices(this.rewards(id));
      const i = choices.indexOf(names[k]);
      names[k] = choices[(i + by + choices.length) % choices.length];
      suit({ ...this.hero, paints: { ...this.hero.paints, [id]: names.join(',') } });
    };
    const row = (label: string, step: (by: number) => void) => {
      const element = document.createElement('div');
      element.className = 'creator-row';
      const name = document.createElement('span');
      name.textContent = label;
      const picker = document.createElement('div');
      picker.className = 'picker';
      const back = document.createElement('button'),
        next = document.createElement('button');
      back.type = next.type = 'button';
      back.textContent = '‹';
      next.textContent = '›';
      const value = document.createElement('span');
      value.className = 'value';
      value.setAttribute('aria-live', 'polite');
      back.addEventListener('click', () => step(-1));
      next.addEventListener('click', () => step(1));
      picker.append(back, value, next);
      element.append(name, picker);
      box.appendChild(element);
      const label_ = (text: string) => {
        name.textContent = text;
        back.setAttribute('aria-label', `Previous ${text.toLowerCase()}`);
        next.setAttribute('aria-label', `Next ${text.toLowerCase()}`);
      };
      label_(label);
      return { element, back, next, value, label: label_ };
    };
    const heroRow = row('Hero', pickHero);
    heroRow.element.dataset.row = 'hero';
    const paintRows = [0, 1, 2].map((k) => {
      const r = row(`Paint ${k + 1}`, (by) => setPaint(k, by));
      r.element.dataset.row = `paint-${k + 1}`;
      return r;
    });
    const classic = document.createElement('button');
    classic.type = 'button';
    classic.id = 'suit-classic';
    classic.className = 'secondary';
    classic.textContent = 'Classic colors';
    classic.addEventListener('click', () => {
      const id = playing();
      if (!id) return;
      const { [id]: _gone, ...rest } = this.hero.paints ?? {};
      suit({ ...this.hero, paints: rest });
    });
    box.appendChild(classic);
    // How to earn the reward paints, until he has them.
    const earn = document.createElement('p');
    earn.id = 'suit-earn';
    earn.className = 'creator-note';
    box.appendChild(earn);
    this.refreshSuit = () => {
      const id = playing();
      heroRow.value.textContent = id ? heroStats[id].name : 'Human';
      heroRow.value.dataset.value = id ?? 'human';
      const names = id ? paintsOf(id) : null;
      paintRows.forEach((r, k) => {
        r.label(id ? suitPaintLabels[id][k] : `Paint ${k + 1}`);
        r.back.disabled = r.next.disabled = !id;
        r.value.replaceChildren();
        if (!id || !names) {
          r.value.textContent = 'Pick a hero';
          r.value.dataset.value = '';
          return;
        }
        const n = names[k];
        const swatch = document.createElement('span');
        swatch.className = 'swatch';
        swatch.style.background = hex(n === 'classic' ? suitClassicPaints[id][k] : suitPaintColors[n]);
        r.value.append(swatch, n === 'classic' ? 'Classic' : n[0].toUpperCase() + n.slice(1));
        r.value.dataset.value = n;
      });
      classic.disabled = !id || !this.hero.paints?.[id];
      earn.hidden = !id || this.rewards(id);
      earn.textContent = id ? `Win gold in all three of ${heroStats[id].name}’s rescues to earn Chrome and Neon.` : '';
    };
    return box;
  }

  private set(key: keyof Hero['look'], value: string | number) {
    this.hero = sanitizeHero({ ...this.hero, look: { ...this.hero.look, [key]: value } });
    this.refresh();
    this.changed(this.hero);
  }

  private refresh() {
    this.name.value = this.hero.name;
    for (const { refresh } of this.views.values()) refresh();
    this.refreshSuit();
  }

  /** Takes up who you are now (the menu may have picked another hero while it was closed). */
  load(hero: Hero) {
    this.hero = hero;
    this.refresh();
  }

  /** Shows the creator. `resume` returns straight to playing when done. */
  show(section: CreatorSection, title: string, resume: boolean) {
    this.section = section;
    this.resume = resume;
    this.title.textContent = title;
    for (const [row, view] of this.views) view.element.hidden = !this.shows(row.group);
    this.categories.hidden = section !== 'all';
    this.name.parentElement!.hidden = true;
    if (section === 'all') this.categories.querySelector('button')!.click();
    document.getElementById('creator-rows')!.scrollTop = 0;
    this.suitBox.hidden = section !== 'suit';
    document.getElementById('surprise')!.hidden = section === 'suit';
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
