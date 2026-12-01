// A browser tab's seat token in the lobby: kept in the tab's session storage, so a reload keeps
// its seat. A duplicated tab copies that storage, token and all, and the two tabs would take
// each other's seat in turn; so each tab asks the others (on a BroadcastChannel) whether its
// token is taken, and one that is makes itself a fresh one. See specs/31-multiplayer.md.
import { saveKeys } from '../gameplay/saves';

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

type Message = { t: 'mine?'; token: string } | { t: 'taken'; token: string };

const key = saveKeys.lobbyToken.key;

function fresh() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export class SeatToken {
  private token: string;
  private readonly channel: BroadcastChannel | null;

  constructor(
    private readonly store: StorageLike | undefined,
    name = 'anything-simulator:seats',
  ) {
    let kept: string | null = null;
    try {
      kept = store?.getItem(key) ?? null;
    } catch {
      // No session storage: a fresh token each load.
    }
    this.token = kept ?? this.renew();
    this.channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(name);
    this.channel?.addEventListener('message', (e: MessageEvent<Message>) => {
      const m = e.data;
      if (m?.token !== this.token) return;
      if (m.t === 'mine?') this.channel!.postMessage({ t: 'taken', token: m.token } satisfies Message);
      else if (m.t === 'taken') this.token = this.renew();
    });
    // Only a token that came from storage can be another tab's.
    if (kept) this.channel?.postMessage({ t: 'mine?', token: kept } satisfies Message);
  }

  get value() {
    return this.token;
  }

  close() {
    this.channel?.close();
  }

  private renew() {
    const token = fresh();
    try {
      this.store?.setItem(key, token);
    } catch {
      // Not kept; still works for this load.
    }
    return token;
  }
}
