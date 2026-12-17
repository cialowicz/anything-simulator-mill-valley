// The story's screens: the conversation panel (one line at a time, with answer buttons) and
// the journal (missions, items, acorns and discoveries).
import { characterNames, type CharacterId, type Story } from '../gameplay/story';
import type { Line } from '../gameplay/dialogue';
import type { Simulation } from '../gameplay/simulation';
import { touchSpeech } from '../controls/touch-layout';
import { quietFocus } from './quiet-focus';

/**
 * What a key does in a conversation. A held key repeats (E opens the talk), so it's swallowed
 * rather than running through the lines; with answers to pick from, a fresh press is left to
 * the focused button.
 */
export function dialogueKey(e: { code: string; repeat: boolean }, choices: boolean): 'close' | 'next' | 'swallow' | null {
  if (e.code === 'Escape') return 'close';
  if (!['KeyE', 'Space', 'Enter'].includes(e.code)) return null;
  if (e.repeat) return 'swallow';
  return choices ? null : 'next';
}

export class DialoguePanel {
  private panel = document.getElementById('dialogue')!;
  private speaker = document.getElementById('dialogue-speaker')!;
  private text = document.getElementById('dialogue-text')!;
  private choices = document.getElementById('dialogue-choices')!;
  private lines: Line[] = [];
  private index = 0;
  private who: CharacterId | null = null;
  /** Who the conversation is with, named when a line doesn't say someone else is speaking. */
  private name = '';
  /** For people outside the story: called when the talk ends, true if it reached its last line. */
  private done: ((completed: boolean, from: number) => void) | null = null;
  private completed = false;
  /** The line the conversation ended from by a choice or Next/Bye; -1 when closed early. */
  private endedAt = -1;
  open = false;

  constructor(
    private readonly story: Story,
    private readonly game: Simulation,
    private readonly closed: () => void,
  ) {
    document.addEventListener('keydown', (e) => {
      if (!this.open) return;
      const action = dialogueKey(e, Boolean(this.lines[this.index]?.choices));
      if (!action) return;
      e.stopPropagation();
      if (action === 'close') return this.close();
      e.preventDefault();
      if (action === 'next') this.go(this.index + 1);
    });
  }

  /** Who's speaking right now, if anyone in the story: the one you're talking with, or someone joining in. */
  speaking(): CharacterId | null {
    return this.open ? (this.lines[this.index]?.who ?? this.who) : null;
  }

  /** Starts a conversation with someone. */
  show(id: CharacterId) {
    this.who = id;
    this.done = null;
    this.open = false;
    this.begin(characterNames[id].full, this.story.conversation(id));
  }

  /** A conversation with someone outside the story. */
  showLines(speaker: string, lines: Line[], done: (completed: boolean, from: number) => void) {
    this.who = null;
    this.done = done;
    this.begin(speaker, lines);
  }

  private begin(speaker: string, lines: Line[]) {
    this.lines = lines;
    this.completed = false;
    this.endedAt = -1;
    this.name = speaker;
    this.open = true;
    this.panel.hidden = false;
    document.body.classList.add('talking');
    this.go(0);
  }

  private go(index: number) {
    if (index === -1) return this.close();
    if (index >= this.lines.length) {
      this.completed = this.index === this.lines.length - 1;
      this.endedAt = this.index;
      return this.close();
    }
    this.index = index;
    const line = this.lines[index];
    this.speaker.textContent = line.who ? characterNames[line.who].full : this.name;
    // On a touch screen people name the buttons rather than keys and the mouse.
    this.text.textContent = document.body.classList.contains('touch-input') ? touchSpeech(line.text, this.game.flownBy !== 'aim') : line.text;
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
    const who = this.who,
      done = this.done;
    this.who = null;
    this.done = null;
    // Only a talk read to its end (or ended by an answer) moves the story on: Escape just closes it.
    if (who && this.endedAt >= 0) this.story.finishTalk(who, this.game);
    done?.(this.completed, this.endedAt);
    this.closed();
  }
}

export class JournalPanel {
  private panel = document.getElementById('journal')!;
  open = false;
  /** The activities' records and the photo album, when the game has them. */
  extras?: () => { trials: string[]; challenges: string[]; canopy: string; salmon: string; hikers: string; rescues: string; pizzas: string; taxi: string; ambulance: string; tours: string; drops: string; fires: string; wildfires: string; airAttacks: string; dangerClose: string; burnover: string; redFlag: string; smokejumpers: string; backburn: string; radio: string; firstSmoke: string; missions: string; heroes?: string[]; photos: string; album: { name: string; image: string | null }[]; guide: string[]; jobs: string[] };

  constructor(
    private readonly story: Story,
    private readonly game: Simulation,
    private readonly closed: () => void,
  ) {
    document.addEventListener('keydown', (e) => {
      if (this.open && (e.code === 'Escape' || e.code === 'KeyJ')) {
        e.stopPropagation();
        // J held to open it would close it again on its first repeat.
        if (!e.repeat) this.close();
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
    const x = this.extras?.();
    if (x) {
      list('journal-trials', x.trials, 'No time trials yet');
      list('journal-challenges', x.challenges, 'No flight challenges yet');
      list('journal-woods', [x.canopy, x.salmon, x.hikers], '');
      list('journal-errands', [x.rescues, x.pizzas, x.taxi, x.ambulance, x.tours, x.drops, x.fires, x.wildfires, x.firstSmoke, x.airAttacks, x.dangerClose, x.burnover, x.redFlag, x.smokejumpers, x.backburn, x.radio, x.missions], '');
      list('journal-heroes', x.heroes ?? [], 'No rescues won yet');
      set('journal-photos', x.photos);
      list('journal-guide', x.guide, '');
      list('journal-jobs', x.jobs, '');
      const album = document.getElementById('journal-album')!;
      album.replaceChildren(
        ...x.album.map((p) => {
          const fig = document.createElement('figure');
          if (p.image) {
            const img = document.createElement('img');
            img.src = p.image;
            img.alt = p.name;
            fig.appendChild(img);
          }
          const cap = document.createElement('figcaption');
          cap.textContent = p.name;
          fig.appendChild(cap);
          return fig;
        }),
      );
    }
    this.open = true;
    this.panel.hidden = false;
    document.body.classList.add('talking');
    // Enter or Space closes it again.
    quietFocus(document.getElementById('journal-close'));
  }

  close() {
    if (!this.open) return;
    this.open = false;
    this.panel.hidden = true;
    document.body.classList.remove('talking');
    this.closed();
  }
}
