// June's board (specs/60-dipsea.md#pick-a-runner): the six runners to race as, each with their
// age, head start, what they're like and your best place; and the strip that shows your place,
// legs and the next pack while you run.
import { padName } from '../controls/pad-layout';
import { padId } from './say';
import { dipseaRunners, headStart, ordinal, type RunnerId } from '../gameplay/dipsea';
import type { DipseaDay, DipseaView } from '../gameplay/dipsea-day';
import { clockTime } from '../gameplay/activities';

const welcome = '“Morning! Seven miles, over the mountain to Stinson Beach. The oldest and youngest start first, the quickest last, and the first one over the line wins. Who’s running?”';

export class DipseaBoard {
  private readonly panel = document.getElementById('dipsea-board')!;
  open = false;

  constructor(
    private readonly day: DipseaDay,
    /** Starts the race as the runner picked; false if it couldn't. */
    private readonly go: (id: RunnerId) => boolean,
    private readonly closed: () => void,
  ) {
    document.addEventListener('keydown', (e) => {
      if (this.open && e.code === 'Escape') {
        e.stopPropagation();
        this.close();
      }
    });
    document.getElementById('dipsea-close')!.addEventListener('click', () => this.close());
  }

  /** Keeps up with the shared town's race while it's open: who's running as whom, whose group has gone, and how long's left. */
  refresh() {
    if (!this.open) return;
    const lineup = this.day.lineup();
    const set = (e: Element, words: string) => {
      if (e.textContent !== words) e.textContent = words;
    };
    set(this.panel.querySelector('h2 + p')!, lineup?.words ?? welcome);
    for (const r of dipseaRunners) {
      const card = this.panel.querySelector<HTMLButtonElement>(`[data-runner="${r.id}"]`)!;
      const gone = lineup?.gone(r.id) ?? false,
        by = lineup?.by(r.id) ?? [];
      if (card.disabled !== gone) card.disabled = gone;
      const line = card.querySelector<HTMLElement>('.dipsea-taken')!;
      line.hidden = !gone && !by.length;
      set(line, [by.length ? `Running: ${by.join(', ')}` : '', gone ? 'Gone' : ''].filter(Boolean).join(' · '));
    }
  }

  show() {
    const text = (tag: string, className: string, words: string) => Object.assign(document.createElement(tag), { className, textContent: words });
    document.getElementById('dipsea-runners')!.replaceChildren(
      ...dipseaRunners.map((r) => {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'dipsea-runner';
        card.dataset.runner = r.id;
        const lost = this.day.lost(r.id),
          start = headStart(r.sex, r.age) - lost;
        const best = this.day.bests[r.id],
          number = this.day.shirt(r.id);
        const minutes = (n: number) => `${n} minute${n === 1 ? '' : 's'}`;
        const won = !best?.wins ? '' : best.wins === 1 ? ' · won once' : best.wins === 2 ? ' · won twice' : ` · won ${best.wins} times`;
        card.append(
          text('strong', '', `${r.name}, ${r.age}`),
          text('span', 'dipsea-start', (start > 0 ? `${start} minute head start` : start < 0 ? `Starts ${minutes(-start)} after scratch` : lost ? 'No head start' : 'Scratch · no head start') + (lost ? ` · ${minutes(lost)} lost for winning` : '')),
          text('span', 'dipsea-about', r.about),
          text('span', 'dipsea-best', best ? `Best ${ordinal(best.place)} · ${clockTime(best.time)}${won}` : 'Not run yet'),
          text('span', 'dipsea-taken', ''),
        );
        if (number) {
          const shirt = text('span', 'dipsea-shirt', String(number));
          shirt.title = `Black shirt No. ${number}`;
          shirt.setAttribute('aria-label', shirt.title);
          card.append(shirt);
        }
        card.addEventListener('click', () => {
          if (this.go(r.id)) this.close();
        });
        return card;
      }),
    );
    const pad = padId();
    document.getElementById('dipsea-how')!.textContent = pad !== undefined
      ? `${padName('b', pad)} pushes, and tires your legs · sit in a pack or walk the steep climbs to rest them · ${padName('y', pad)} calls “On your left!”`
      : document.body.classList.contains('touch-input')
      ? 'Push goes harder, and tires your legs · sit in a pack or walk the steep climbs to rest them · Use calls “On your left!”'
      : 'Shift pushes, and tires your legs · sit in a pack or walk the steep climbs to rest them · E calls “On your left!”';
    this.panel.hidden = false;
    this.open = true;
    this.refresh();
    this.panel.querySelector<HTMLButtonElement>('.dipsea-runner:enabled')?.focus({ preventScroll: true });
  }

  close() {
    if (!this.open) return;
    this.panel.hidden = true;
    this.open = false;
    this.closed();
  }
}

/** Returns what keeps the strip up to date, called each frame with the race's view (null: none). */
export function dipseaStrip() {
  const strip = document.getElementById('dipsea')!;
  const part = (name: string) => strip.querySelector<HTMLElement>(`.${name}`)!;
  const [place, of, ahead, state, meter] = ['place', 'of', 'ahead', 'state', 'legs'].map(part);
  const bar = meter.firstElementChild as HTMLElement;
  const set = (e: HTMLElement, words: string) => {
    if (e.textContent !== words) e.textContent = words;
  };
  return (v: DipseaView | null) => {
    if (strip.hidden === Boolean(v)) strip.hidden = !v;
    if (!v) return;
    set(place, v.place);
    set(of, `of ${v.of}`);
    set(ahead, v.ahead);
    set(state, v.wait !== null ? `You go in ${Math.ceil(v.wait)} s` : v.wobble > 0.45 ? 'Wobbling!' : v.spent ? 'Spent' : v.pack ? 'In a pack' : v.walking ? 'Walking' : 'Legs');
    const width = `${Math.round(v.legs * 100)}%`;
    if (bar.style.width !== width) bar.style.width = width;
    meter.setAttribute('aria-valuenow', String(Math.round(v.legs * 100)));
    strip.classList.toggle('waiting', v.wait !== null);
    strip.classList.toggle('spent', v.spent);
    strip.classList.toggle('pack', v.pack && !v.spent);
    strip.classList.toggle('wobble', v.wobble > 0.45);
  };
}
