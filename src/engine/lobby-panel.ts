// The lobby screen: shown in place of the menu when the game is served by `npm run lan`.
// Seats you under your name, shows the players, game type, arena and teams, the host's
// controls, Ready, the chat, and Enter game once the host starts. Text goes in as text only.
import { LobbyClient } from '../net/client';
import { pageBuild } from '../net/build';
import { arenaNames, modeNames, type ArenaId, type ChatLine, type GameMode, type Team } from '../net/lobby';
import type { ClientMessage } from '../net/protocol';
import type { LocalSky } from '../net/town-clock';

interface NameStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const nameKey = 'anything-simulator:lobby-name';
const tokenKey = 'anything-simulator:lobby-token';
const teamNames: Record<Team, string> = { red: 'Red', blue: 'Blue' };

export interface LobbyHooks {
  /** This player's character look, shared with the others. */
  look: () => object;
  /** Go to player `id` from a click made with `pointerType`. */
  goTo: (id: string, pointerType: string | undefined) => void;
  /** Each new chat line, for the chat in the game. */
  chat: (line: ChatLine) => void;
  /** This player's clock and Time of day and Weather settings, brought in as host. */
  sky: () => LocalSky;
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** This tab's seat token: kept for the tab's life, so a reload keeps the seat. */
function seatToken() {
  let store: Storage | undefined;
  try {
    store = window.sessionStorage;
    const kept = store.getItem(tokenKey);
    if (kept) return kept;
  } catch {
    // No session storage: a fresh token each load.
  }
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const token = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  try {
    store?.setItem(tokenKey, token);
  } catch {
    // Not kept; still works for this load.
  }
  return token;
}

export class LobbyPanel {
  private connection: LobbyClient | null = null;
  /** The look has gone out on the current connection. */
  private lookSent = false;
  private readonly panel = $<HTMLElement>('lobby');
  private readonly join = $<HTMLButtonElement>('join');
  private readonly nameField = $<HTMLInputElement>('lobby-name');
  private readonly status = $<HTMLElement>('lobby-status');
  private readonly mode = $<HTMLSelectElement>('lobby-mode');
  private readonly arena = $<HTMLSelectElement>('lobby-arena');
  private readonly players = $<HTMLUListElement>('lobby-players');
  private readonly chat = $<HTMLOListElement>('lobby-chat');
  private readonly ready = $<HTMLButtonElement>('lobby-ready');
  private pressedWith: string | undefined;
  /** What the player rows and chat last showed: they're rebuilt only when it changes, so a
   * button isn't swapped out from under a tap (the lobby refreshes every second). */
  private shownPlayers = '';
  private shownChat = '';

  constructor(
    private readonly storage: NameStorage | undefined,
    private readonly defaultName: () => string,
    /** Into the game, from a click made with `pointerType`. */
    private readonly enter: (pointerType: string | undefined) => void,
    private readonly hooks: LobbyHooks,
  ) {
    // Who's in the town changes with their poses, not the lobby: refresh the Go to buttons.
    setInterval(() => this.render(), 1000);
    this.players.addEventListener('pointerdown', (e) => (this.pressedWith = e.pointerType));
    this.players.addEventListener('click', (e) => {
      const button = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-go]');
      if (!button) return;
      this.hide();
      this.hooks.goTo(button.dataset.go!, this.pressedWith);
      this.pressedWith = undefined;
    });
    this.join.addEventListener('click', () => this.open());
    $('lobby-back').addEventListener('click', () => this.close());
    $('lobby-leave').addEventListener('click', () => {
      this.connection?.leave();
      this.connection = null;
      this.join.textContent = 'Join game';
      this.close();
    });
    const rename = () => {
      const name = this.nameField.value;
      try {
        this.storage?.setItem(nameKey, name);
      } catch {
        // Not remembered; the seat still takes the name.
      }
      this.send({ t: 'name', name });
    };
    this.nameField.addEventListener('change', rename);
    this.nameField.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.nameField.blur();
    });
    this.mode.addEventListener('change', () => this.send({ t: 'mode', mode: this.mode.value as GameMode }));
    this.arena.addEventListener('change', () => this.send({ t: 'arena', arena: this.arena.value as ArenaId }));
    $('lobby-red').addEventListener('click', () => this.send({ t: 'team', team: 'red' }));
    $('lobby-blue').addEventListener('click', () => this.send({ t: 'team', team: 'blue' }));
    $('lobby-shuffle').addEventListener('click', () => this.send({ t: 'shuffle' }));
    this.ready.addEventListener('click', () => this.send({ t: 'ready', ready: this.ready.getAttribute('aria-pressed') !== 'true' }));
    $('lobby-start').addEventListener('click', () => this.send({ t: 'start' }));
    $('lobby-end').addEventListener('click', () => this.send({ t: 'end' }));
    $('lobby-say').addEventListener('submit', (e) => {
      e.preventDefault();
      const field = $<HTMLInputElement>('lobby-message');
      if (field.value.trim()) this.send({ t: 'chat', text: field.value });
      field.value = '';
    });
    const enterButton = $<HTMLButtonElement>('lobby-enter');
    enterButton.addEventListener('pointerdown', (e) => (this.pressedWith = e.pointerType));
    enterButton.addEventListener('click', () => {
      this.hide();
      this.enter(this.pressedWith);
      this.pressedWith = undefined;
    });
  }

  /** Shows Join game when the page came from the LAN server, which answers /net. */
  async probe() {
    try {
      const response = await fetch('net', { cache: 'no-store' });
      const answer = response.ok ? await response.json() : null;
      this.join.hidden = !(answer && answer.lobby === true);
    } catch {
      this.join.hidden = true;
    }
  }

  open() {
    if (!this.connection) {
      const remembered = this.remembered();
      this.nameField.value = remembered;
      const url = new URL('/ws', location.href);
      url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
      this.connection = new LobbyClient(url.href, seatToken(), () => this.nameField.value || remembered, { sky: this.hooks.sky, build: pageBuild() });
      this.connection.onChange = () => this.render();
      this.connection.onChat = (line) => this.hooks.chat(line);
      this.connection.connect();
      this.join.textContent = 'Lobby';
    }
    document.body.classList.add('in-lobby');
    this.panel.hidden = false;
    this.render();
  }

  /** The lobby connection, once you've joined. */
  get client() {
    return this.connection;
  }

  /** Sends your new look after a change in the creator or at a shop. */
  lookChanged() {
    if (this.connection?.status === 'open') this.connection.send({ t: 'look', look: this.lookToSend() });
  }

  private lookToSend() {
    return JSON.parse(JSON.stringify(this.hooks.look())) as Record<string, string | number | boolean>;
  }

  /** Back to the start menu, keeping the seat. */
  close() {
    this.hide();
  }

  private hide() {
    this.panel.hidden = true;
    document.body.classList.remove('in-lobby');
  }

  private remembered() {
    try {
      const kept = this.storage?.getItem(nameKey);
      if (kept) return kept;
    } catch {
      // Fall back to the character's name.
    }
    return this.defaultName();
  }

  private send(m: ClientMessage) {
    if (!this.connection) return;
    this.connection.error = null;
    this.connection.send(m);
    this.render();
  }

  private render() {
    const c = this.connection;
    if (!c) return;
    // Share the look once on each new connection (the seat may have been taken back).
    if (c.status !== 'open') this.lookSent = false;
    else if (!this.lookSent) {
      this.lookSent = true;
      c.send({ t: 'look', look: this.lookToSend() });
    }
    if (this.panel.hidden) return;
    const view = c.view;
    this.status.textContent =
      c.error ?? (c.status === 'refused' ? 'Could not join.' : c.status !== 'open' ? (c.id ? 'Reconnecting…' : 'Connecting…') : '');
    if (!view) {
      this.players.replaceChildren();
      this.shownPlayers = '';
      return;
    }
    const me = view.players.find((p) => p.id === c.id);
    const inTown = new Set(c.present().map((p) => p.id));
    const match = view.playing && view.mode !== 'coop';
    const host = c.host;
    if (me && document.activeElement !== this.nameField) this.nameField.value = me.name;

    this.mode.value = view.mode;
    this.mode.disabled = !host || view.playing;
    this.arena.value = view.arena;
    this.arena.disabled = !host || view.playing;
    $('lobby-arena-row').hidden = view.mode === 'coop';

    const rows = JSON.stringify([c.id, view.host, view.playing, match, view.players.map((p) => [p.id, p.name, p.team, p.away, p.ready, inTown.has(p.id)])]);
    if (rows !== this.shownPlayers) {
      this.shownPlayers = rows;
      this.players.replaceChildren(
        ...view.players.map((p) => {
          const li = document.createElement('li');
          if (p.team) li.classList.add(p.team);
          if (p.away) li.classList.add('away');
          const name = document.createElement('span');
          name.className = 'name';
          name.textContent = p.name;
          li.append(name);
          const tag = (text: string, kind = '') => {
            const span = document.createElement('span');
            span.className = 'tag ' + kind;
            span.textContent = text;
            li.append(span);
          };
          if (p.id === c.id) tag('you');
          if (p.id === view.host) tag('host');
          if (p.team) tag(teamNames[p.team], p.team);
          if (p.away) tag('away');
          else if (p.ready && !view.playing) tag('ready', 'ready');
          if (inTown.has(p.id) && !match) {
            const go = document.createElement('button');
            go.type = 'button';
            go.className = 'secondary go';
            go.dataset.go = p.id;
            go.textContent = 'Go to';
            go.setAttribute('aria-label', 'Go to ' + p.name);
            li.append(go);
          }
          return li;
        }),
      );
    }

    $('lobby-teams').hidden = view.mode !== 'ctf';
    $('lobby-shuffle').hidden = !host || view.playing;
    // Teams are set until the game ends.
    $('lobby-red').hidden = $('lobby-blue').hidden = view.playing;
    this.ready.hidden = view.playing;
    this.ready.setAttribute('aria-pressed', String(Boolean(me?.ready)));
    $('lobby-start').hidden = !host || view.playing;
    $('lobby-end').hidden = !host || !view.playing;
    $('lobby-enter').hidden = !view.playing;
    const game = $('lobby-game');
    game.hidden = !view.playing;
    game.textContent = `${modeNames[view.mode]}${view.mode === 'coop' ? '' : ' at ' + arenaNames[view.arena]} is on.`;
    this.renderChat(c);
  }

  private renderChat(c: LobbyClient) {
    const last = c.chat.at(-1);
    const shown = `${c.chat.length}|${last?.time}|${last?.from}|${last?.text}`;
    if (shown === this.shownChat) return;
    this.shownChat = shown;
    const atBottom = this.chat.scrollTop + this.chat.clientHeight >= this.chat.scrollHeight - 4;
    this.chat.replaceChildren(
      ...c.chat.map((line) => {
        const li = document.createElement('li');
        if (line.from === null) {
          li.className = 'system';
          li.textContent = line.text;
        } else {
          const from = document.createElement('b');
          from.textContent = line.from;
          li.append(from, ': ' + line.text);
        }
        return li;
      }),
    );
    if (atBottom) this.chat.scrollTop = this.chat.scrollHeight;
  }
}
