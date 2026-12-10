// The Rescue Board (specs/57-rescues.md#nova-and-the-rescue-board): talking to Ops Chief Nova
// opens it, with her briefing on the emergency she has for your hero (Go or Not now) and the
// board of all eighteen rescues under their heroes, your own hero's to pick again.
import type { HeroId } from '../gameplay/heroes';
import { heroIds, heroStats } from '../gameplay/heroes';
import { novaPick, rescueById, rescueClock, rescueList, type RescueId } from '../gameplay/rescues';
import type { Rescues } from '../gameplay/rescue-runner';

export class RescueBoard {
  private panel = document.getElementById('rescue-board')!;
  open = false;

  constructor(
    private readonly rescues: Rescues,
    /** Starts the rescue picked; false if it couldn't. */
    private readonly go: (id: RescueId) => boolean,
    private readonly closed: () => void,
  ) {
    document.addEventListener('keydown', (e) => {
      if (this.open && e.code === 'Escape') {
        e.stopPropagation();
        this.close();
      }
    });
    document.getElementById('rescue-close')!.addEventListener('click', () => this.close());
  }

  show(hero: HeroId | null) {
    const pick = novaPick(hero, this.rescues.progress, this.rescues.built);
    const brief = document.getElementById('rescue-brief')!;
    const choices = document.getElementById('rescue-choices')!;
    const button = (text: string, onClick: () => void, secondary = false) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      if (secondary) b.className = 'secondary';
      b.addEventListener('click', onClick);
      return b;
    };
    const take = (id: RescueId) => {
      if (this.go(id)) this.close();
    };
    if (this.rescues.running) {
      brief.textContent = `You're already on ${this.rescues.running.info.name}. Get out there!`;
      choices.replaceChildren();
    } else if (!hero) brief.textContent = 'Heroes only in here, I’m afraid.';
    else if (!pick) {
      brief.textContent = `All quiet for ${heroStats[hero].name} right now. Check back soon.`;
      choices.replaceChildren();
    } else {
      const r = rescueById.get(pick)!;
      brief.textContent = `${heroStats[hero].name}, we’ve got one. ${r.brief} ${r.drive ? 'It’s just down the road: take a car from the garage.' : 'The launcher’s two floors down, or grab an Apache off the helipad.'}`;
      choices.replaceChildren(button('Not now', () => this.close(), true), button(`Go: ${r.name}`, () => take(pick)));
    }
    const list = document.getElementById('rescue-list')!;
    // Your own hero's card first; each card says once who its rescues need.
    const order = hero ? [hero, ...heroIds.filter((h) => h !== hero)] : heroIds;
    list.replaceChildren(
      ...order.map((h) => {
        const group = document.createElement('div');
        group.className = `rescue-hero${h === hero ? ' yours' : ''}`;
        const head = document.createElement('h4');
        head.textContent = heroStats[h].name;
        group.append(head);
        if (h !== hero) group.append(Object.assign(document.createElement('p'), { className: 'rescue-needs', textContent: `Needs ${heroStats[h].name}` }));
        const ul = document.createElement('ul');
        for (const r of rescueList.filter((q) => q.hero === h)) {
          const li = document.createElement('li');
          const text = document.createElement('span');
          text.className = 'rescue-name';
          text.textContent = r.name;
          text.append(Object.assign(document.createElement('small'), { textContent: r.where }));
          li.append(text);
          const side = document.createElement('span');
          side.className = 'rescue-side';
          const best = this.rescues.progress.best[r.id];
          if (best) side.append(Object.assign(document.createElement('small'), { className: `rescue-medal rescue-medal-${best.medal}`, textContent: `${best.medal[0].toUpperCase()}${best.medal.slice(1)} · ${rescueClock(best.time)}` }));
          const built = this.rescues.built.includes(r.id);
          if (!built) side.append(Object.assign(document.createElement('small'), { textContent: 'Coming soon' }));
          else if (h === hero && !this.rescues.running) side.append(button(best ? 'Again' : 'Go', () => take(r.id)));
          li.append(side);
          ul.append(li);
        }
        group.append(ul);
        return group;
      }),
    );
    this.panel.hidden = false;
    this.open = true;
  }

  close() {
    if (!this.open) return;
    this.panel.hidden = true;
    this.open = false;
    this.closed();
  }
}
