// The game's side of the lobby connection: says hello with this tab's token, keeps the latest
// lobby and chat, and reconnects after a drop (an iPad going to sleep) until told to stop.
// Only erasable TypeScript and .ts imports, so Node can run it too.
import type { ChatLine, LobbyView } from './lobby.ts';
import type { ClientMessage, ServerMessage } from './protocol.ts';

export type LobbyStatus = 'connecting' | 'open' | 'closed' | 'refused';

interface Options {
  /** First wait before reconnecting, doubling up to `maxRetryMs`. */
  retryMs?: number;
  maxRetryMs?: number;
}

const chatKept = 50;

export class LobbyClient {
  id: string | null = null;
  view: LobbyView | null = null;
  readonly chat: ChatLine[] = [];
  status: LobbyStatus = 'closed';
  /** The last thing the server refused, until the next change. */
  error: string | null = null;
  /** Called after anything above changes. */
  onChange?: () => void;
  private socket: WebSocket | null = null;
  private stopped = true;
  private wait: number;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly url: string;
  private readonly token: string;
  private readonly name: () => string;
  private readonly retryMs: number;
  private readonly maxRetryMs: number;

  constructor(url: string, token: string, name: () => string, options: Options = {}) {
    this.url = url;
    this.token = token;
    this.name = name;
    this.retryMs = options.retryMs ?? 1000;
    this.maxRetryMs = options.maxRetryMs ?? 5000;
    this.wait = this.retryMs;
  }

  /** Is this player the host? */
  get host() {
    return this.id !== null && this.view?.host === this.id;
  }

  connect() {
    this.stopped = false;
    this.open();
  }

  send(m: ClientMessage) {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(m));
  }

  /** Gives up the seat and disconnects. */
  leave() {
    this.send({ t: 'leave' });
    this.close();
    this.id = null;
    this.view = null;
    this.chat.length = 0;
    this.changed();
  }

  /** Disconnects without giving up the seat, and stops reconnecting. */
  close() {
    this.stopped = true;
    clearTimeout(this.timer);
    this.socket?.close();
    this.socket = null;
    if (this.status !== 'refused') this.status = 'closed';
  }

  private open() {
    this.status = 'connecting';
    this.changed();
    const socket = new WebSocket(this.url);
    this.socket = socket;
    socket.addEventListener('open', () => {
      this.wait = this.retryMs;
      socket.send(JSON.stringify({ t: 'hello', token: this.token, name: this.name() } satisfies ClientMessage));
    });
    socket.addEventListener('message', (e) => {
      if (typeof e.data !== 'string') return;
      let m: ServerMessage;
      try {
        m = JSON.parse(e.data);
      } catch {
        return;
      }
      this.receive(m);
    });
    socket.addEventListener('close', () => {
      if (this.socket !== socket) return;
      this.socket = null;
      if (this.status !== 'refused') this.status = 'closed';
      this.changed();
      if (this.stopped || this.status === 'refused') return;
      this.timer = setTimeout(() => !this.stopped && this.open(), this.wait);
      this.wait = Math.min(this.wait * 2, this.maxRetryMs);
    });
    // A failed connection also closes, which schedules the retry.
    socket.addEventListener('error', () => {});
  }

  private receive(m: ServerMessage) {
    switch (m.t) {
      case 'welcome':
        this.id = m.id;
        this.view = m.view;
        this.chat.splice(0, this.chat.length, ...m.chat);
        this.status = 'open';
        this.error = null;
        break;
      case 'view':
        this.view = m.view;
        break;
      case 'chat':
        this.chat.push(m.line);
        if (this.chat.length > chatKept) this.chat.splice(0, this.chat.length - chatKept);
        break;
      case 'error':
        this.error = m.reason;
        break;
      case 'refused':
        this.error = m.reason;
        this.status = 'refused';
        this.stopped = true;
        break;
      default:
        return;
    }
    this.changed();
  }

  private changed() {
    this.onChange?.();
  }
}
