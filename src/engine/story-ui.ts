// The story's screens: the conversation panel (one line at a time, with answer buttons) and
// the journal (missions, items, acorns and discoveries).
import { characterNames, type CharacterId, type Story } from '../gameplay/story';
import type { Line } from '../gameplay/dialogue';
import type { Simulation } from '../gameplay/simulation';

export class DialoguePanel {
  private panel = document.getElementById('dialogue')!;
  private speaker = document.getElementById('dialogue-speaker')!;
  private text = document.getElementById('dialogue-text')!;
  private choices = document.getElementById('dialogue-choices')!;
  private lines: Line[] = [];
  private index = 0;
  private who: CharacterId | null = null;
  open = false;

  constructor(
    private readonly story: Story,
    private readonly game: Simulation,
    private readonly closed: () => void,
  ) {
    document.addEventListener('keydown', (e) => {
      if (!this.open) return;
      if (e.code === 'Escape') this.close();
      else if (['KeyE', 'Space', 'Enter'].includes(e.code) && !this.lines[this.index]?.choices) {
        e.preventDefault();
        this.go(this.index + 1);
      } else return;
      e.stopPropagation();
    });
  }

  /** Starts a conversation with someone. */
  show(id: CharacterId) {
    this.who = id;
    this.lines = this.story.conversation(id);
    this.speaker.textContent = characterNames[id].full;
    this.open = true;
    this.panel.hidden = false;
    document.body.classList.add('talking');
    this.go(0);
  }

  private go(index: number) {
    if (index >= this.lines.length) return this.close();
    this.index = index;
    const line = this.lines[index];
    this.text.textContent = line.text;
    this.choices.replaceChildren();
    const options = line.choices ?? [{ label: index === this.lines.length - 1 ? 'Bye!' : 'Next', next: index + 1 }];
    for (const c of options) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = c.label;
      b.addEventListener('click', () => this.go(c.next));
      this.choices.appendChild(b);
    }
    (this.choices.firstElementChild as HTMLButtonElement | null)?.focus();
  }

  close() {
    if (!this.open) return;
    this.open = false;
    this.panel.hidden = true;
    document.body.classList.remove('talking');
    const who = this.who;
    this.who = null;
    if (who) this.story.finishTalk(who, this.game);
    this.closed();
  }
}

export class JournalPanel {
  private panel = document.getElementById('journal')!;
  open = false;

  constructor(
    private readonly story: Story,
    private readonly game: Simulation,
    private readonly closed: () => void,
  ) {
    document.addEventListener('keydown', (e) => {
      if (this.open && (e.code === 'Escape' || e.code === 'KeyJ')) {
        e.stopPropagation();
        this.close();
      }
    });
    document.getElementById('journal-close')!.addEventListener('click', () => this.close());
  }

  show() {
    const j = this.story.journal(this.game);
    const set = (id: string, text: string) => (document.getElementById(id)!.textContent = text);
    set('journal-mission', j.mission);
    set('journal-objective', j.objective);
    set('journal-acorns', j.acorns);
    set('journal-places', j.places);
    const list = (id: string, items: string[], empty: string) => {
      const ul = document.getElementById(id)!;
      ul.replaceChildren(
        ...(items.length ? items : [empty]).map((t) => {
          const li = document.createElement('li');
          li.textContent = t;
          return li;
        }),
      );
    };
    list('journal-finished', j.finished, 'None yet');
    list('journal-items', j.items, 'Nothing yet');
    list('journal-recent', j.recent, 'Explore to discover places');
    this.open = true;
    this.panel.hidden = false;
    document.body.classList.add('talking');
  }

  close() {
    if (!this.open) return;
    this.open = false;
    this.panel.hidden = true;
    document.body.classList.remove('talking');
    this.closed();
  }
}
