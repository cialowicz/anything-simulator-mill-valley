// The menu's Play as row (specs/37-superheroes.md): Human or Superhero, and which hero.
import { heroIds, heroStats, type HeroId } from '../gameplay/heroes';

export class HeroPicker {
  private readonly modes: HTMLButtonElement[];
  private readonly list: HTMLElement;
  private readonly heroes = new Map<HeroId, HTMLButtonElement>();
  /** The list is showing (Superhero picked) even before a hero is. */
  private browsing = false;
  /** Where to change a suit's colors (specs/56-suit-station.md#the-menus-note), shown with the heroes. */
  private readonly note: HTMLElement | null;

  constructor(
    private current: HeroId | null,
    private readonly picked: (hero: HeroId | null) => void,
  ) {
    this.modes = [...document.querySelectorAll<HTMLButtonElement>('#play-as button')];
    this.list = document.getElementById('hero-list')!;
    this.note = document.getElementById('suit-note');
    for (const id of heroIds) {
      const s = heroStats[id];
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.hero = id;
      const name = document.createElement('span');
      name.className = 'hero-name';
      name.textContent = s.name;
      const blurb = document.createElement('span');
      blurb.className = 'hero-blurb';
      blurb.textContent = s.blurb;
      b.append(name, blurb);
      b.addEventListener('click', () => this.pick(id));
      this.list.append(b);
      this.heroes.set(id, b);
    }
    for (const b of this.modes)
      b.addEventListener('click', () => {
        if (b.dataset.mode === 'human') this.pick(null);
        else {
          this.browsing = true;
          this.render();
        }
      });
    this.render();
  }

  /** You became `hero` elsewhere (the Suit Station). */
  set(hero: HeroId | null) {
    this.current = hero;
    this.browsing = hero !== null;
    this.render();
  }

  private pick(hero: HeroId | null) {
    this.browsing = hero !== null;
    if (hero !== this.current) {
      this.current = hero;
      this.picked(hero);
    }
    this.render();
  }

  private render() {
    const heroMode = this.browsing || this.current !== null;
    for (const b of this.modes) b.setAttribute('aria-pressed', String((b.dataset.mode === 'hero') === heroMode));
    this.list.hidden = !heroMode;
    if (this.note) this.note.hidden = !heroMode;
    for (const [id, b] of this.heroes) b.setAttribute('aria-pressed', String(id === this.current));
  }
}
