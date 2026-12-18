// The two-stage Play as picker. Opening a list never changes the saved form.
import { heroIds, heroStats, type HeroId } from '../gameplay/heroes';
import { playDinos, type PlayDino } from '../gameplay/play-dino';

export class HeroPicker {
  private readonly modes = [...document.querySelectorAll<HTMLButtonElement>('#play-as button')];
  private readonly human = document.getElementById('human-options')!;
  private readonly heroes = document.getElementById('hero-list')!;
  private readonly dinos = document.getElementById('dino-list')!;
  private readonly note = document.getElementById('suit-note')!;
  private readonly status = document.getElementById('form-status')!;

  constructor(
    private current: HeroId | null,
    private dino: PlayDino | null,
    private readonly picked: (hero: HeroId | null, dino: PlayDino | null) => string,
  ) {
    for (const id of heroIds) {
      const s = heroStats[id];
      this.add(this.heroes, s.name, s.blurb, () => this.pick(id, null)).dataset.hero = id;
    }
    for (const id of Object.keys(playDinos) as PlayDino[]) {
      const s = playDinos[id];
      this.add(this.dinos, s.name, s.hint, () => this.pick(null, id)).dataset.dino = id;
    }
    for (const b of this.modes)
      b.addEventListener('click', () => {
        if (b.dataset.mode === 'human') this.pick(null, null);
        else this.render(b.dataset.mode);
      });
    const menu = document.getElementById('menu')!;
    new MutationObserver(() => {
      if (menu.hidden) this.render();
    }).observe(menu, { attributes: true, attributeFilter: ['hidden'] });
    this.render();
  }

  private add(list: HTMLElement, title: string, hint: string, choose: () => void) {
    const b = document.createElement('button');
    b.type = 'button';
    for (const [name, text] of [
      ['hero-name', title],
      ['hero-blurb', hint],
    ]) {
      const span = document.createElement('span');
      span.className = name;
      span.textContent = text;
      b.append(span);
    }
    b.addEventListener('click', choose);
    list.append(b);
    return b;
  }

  set(hero: HeroId | null, dino: PlayDino | null = null) {
    this.current = hero;
    this.dino = dino;
    this.render();
  }

  private pick(hero: HeroId | null, dino: PlayDino | null) {
    const error = this.picked(hero, dino);
    if (error) {
      this.status.textContent = error;
      return;
    }
    this.set(hero, dino);
  }

  private render(mode = this.dino ? 'dino' : this.current ? 'hero' : 'human') {
    this.status.textContent = '';
    for (const b of this.modes) b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
    this.human.hidden = mode !== 'human';
    this.heroes.hidden = this.note.hidden = mode !== 'hero';
    this.dinos.hidden = mode !== 'dino';
    for (const b of this.heroes.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.hero === this.current));
    for (const b of this.dinos.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.dino === this.dino));
  }
}
