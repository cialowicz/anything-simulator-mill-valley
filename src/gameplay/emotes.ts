// Emotes for playing together (specs/31-multiplayer.md#emotes): wave, point, cheer and hands
// up. Z opens a picker for a few seconds and 1–4 picks one (on a touch screen, the hand menu has
// each); it plays for a moment, or until you walk off, get in something or are knocked down.

export const emotes = ['wave', 'point', 'cheer', 'handsUp'] as const;
export type Emote = (typeof emotes)[number];

export const emoteRules = {
  /** Seconds the picker stays open. */
  menu: 3,
  /** Seconds each plays. */
  last: { wave: 2.5, point: 2, cheer: 3, handsUp: 4 } as Record<Emote, number>,
  names: { wave: 'Wave', point: 'Point', cheer: 'Cheer', handsUp: 'Hands up' } as Record<Emote, string>,
};

export class Emotes {
  /** Seconds the picker has left open. */
  private menu = 0;
  private current: { kind: Emote; left: number } | null = null;

  /** The picker's line for the prompt. */
  static menuText() {
    return emotes.map((e, i) => `${i + 1} ${emoteRules.names[e]}`).join(' · ');
  }

  get picking() {
    return this.menu > 0;
  }

  /** The emote playing now, if any. */
  get shown(): Emote | null {
    return this.current?.kind ?? null;
  }

  open() {
    this.menu = emoteRules.menu;
  }

  /** Picks the `n`th emote (1–4) while the picker is open; true if it took the key. */
  pick(n: number) {
    if (!this.picking || n < 1 || n > emotes.length) return false;
    this.play(emotes[n - 1]);
    return true;
  }

  play(kind: Emote) {
    this.menu = 0;
    this.current = { kind, left: emoteRules.last[kind] };
  }

  /** Steps `dt` s; `free` is standing on foot with your hands free to wave, `moving` walking. */
  update(dt: number, s: { free: boolean; moving: boolean }) {
    if (!s.free) this.menu = 0;
    else this.menu = Math.max(0, this.menu - dt);
    const c = this.current;
    if (!c) return;
    c.left -= dt;
    if (c.left <= 0 || !s.free || s.moving) this.current = null;
  }
}
