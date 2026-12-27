// The car radio's one live stream and its level (specs/89-car-radio.md#connection). RadioStream
// keeps an <audio> element tuned to the station wanted, trying again by itself; Leveler has every
// station play equally loud. sound.ts mixes it.

export const streamRules = {
  /** This long without starting, or with nothing new, and it's lost, ms. */
  patience: 8000,
  /** The waits before trying again, ms; the last goes on. */
  waits: [1000, 2000, 4000, 8000, 16_000, 30_000],
  /** Failures in a row before the panel says so. */
  lostAfter: 3,
  /** Playing this long, it's well again: the next failure is a first, ms. */
  well: 30_000,
  /** How long it stays connected with nothing to be heard (paused, muted), ms. */
  linger: 20_000,
  /** The loudness every station is brought to, LUFS, and the most it's turned up or down, dB. */
  target: -13,
  up: 12,
  down: 14,
  /** How quickly the level follows, s, and how much a quiet passage (`soft` dB under the usual) counts. */
  follow: 10,
  soft: 12,
  softly: 0.15,
  /** Under this is silence, LUFS. */
  silence: -60,
};

/** What it needs of an <audio> element. */
export interface StreamElement {
  crossOrigin: string | null;
  preload: string;
  src: string;
  readonly currentTime: number;
  readonly error: unknown;
  readonly ended: boolean;
  play(): Promise<void>;
  pause(): void;
  load(): void;
  removeAttribute(name: string): void;
  addEventListener(type: 'error' | 'ended', heard: () => void): void;
}

/** `lost`: can't be reached, though it goes on trying. `blocked`: the browser wants a press first. */
export type StreamStatus = 'off' | 'tuning' | 'playing' | 'lost' | 'blocked';

export class RadioStream {
  private url: string | null = null;
  private state: 'off' | 'starting' | 'playing' | 'failed' | 'waiting' | 'blocked' = 'off';
  /** Which start this is: news of an earlier one is ignored. */
  private start = 0;
  private fails = 0;
  /** When it started, or last had something new; when it began playing; and when to try again. */
  private since = 0;
  private playedSince: number | null = null;
  private again = 0;
  private heard = 0;

  constructor(private readonly el: StreamElement) {
    // Before any address: without it the mixer gets silence.
    el.crossOrigin = 'anonymous';
    el.preload = 'none';
    // The element's error is cleared as it's given another address, so an old one's is told apart.
    el.addEventListener('error', () => el.error && this.fail());
    el.addEventListener('ended', () => el.ended && this.fail());
  }

  get status(): StreamStatus {
    if (this.state === 'off' || this.state === 'playing' || this.state === 'blocked') return this.state;
    return this.fails >= streamRules.lostAfter ? 'lost' : 'tuning';
  }

  /** Keeps it tuned to `url`, or off. Call each frame, and at once on a press, which lets it sound. */
  want(url: string | null, now: number) {
    if (url !== this.url) {
      this.release();
      this.url = url;
      this.state = 'off';
      this.fails = 0;
      if (url) this.connect(now);
      return;
    }
    if (!url) return;
    if (this.state === 'playing') {
      if (this.playedSince === null || this.el.currentTime !== this.heard) {
        this.playedSince ??= now;
        this.heard = this.el.currentTime;
        this.since = now;
      }
      if (now - this.playedSince > streamRules.well) this.fails = 0;
    }
    if ((this.state === 'starting' || this.state === 'playing') && now - this.since > streamRules.patience) this.fail();
    if (this.state === 'failed') {
      this.release();
      this.state = 'waiting';
      this.again = now + streamRules.waits[Math.min(this.fails, streamRules.waits.length) - 1];
    }
    if (this.state === 'waiting' && now >= this.again) this.connect(now);
  }

  /** A click, tap or key: one the browser refused may start now. */
  pressed(now: number) {
    if (this.state === 'blocked') this.connect(now);
  }

  private connect(now: number) {
    const start = ++this.start;
    this.state = 'starting';
    this.since = now;
    this.playedSince = null;
    this.el.src = this.url!;
    this.el.play().then(
      () => {
        if (start === this.start) this.state = 'playing';
      },
      (e: { name?: string }) => {
        if (start !== this.start || this.state !== 'starting') return;
        if (e?.name === 'NotAllowedError') this.state = 'blocked';
        else this.fail();
      },
    );
  }

  private fail() {
    if (this.state !== 'starting' && this.state !== 'playing') return;
    this.state = 'failed';
    this.fails++;
  }

  /** Drops the connection: paused alone, it would go on downloading and play what's old. */
  private release() {
    this.start++;
    if (!this.el.src) return;
    this.el.pause();
    this.el.removeAttribute('src');
    this.el.load();
  }
}

/** Whether it stays connected: heard, or quiet (paused, muted) for `quietFor` ms on a page that shows. */
export const staysTuned = (s: { quietFor: number; hidden: boolean }) => !s.hidden && s.quietFor <= streamRules.linger;

const loudnessOf = (power: number) => 10 * Math.log10(power) - 0.691;
const powerOf = (loudness: number) => 10 ** ((loudness + 0.691) / 10);

/** Brings a station to the loudness every one has (specs/89-car-radio.md#levelling). */
export class Leveler {
  private power = powerOf(streamRules.target);

  /** A station known to be `loudness` LUFS. */
  start(loudness: number) {
    this.power = powerOf(loudness);
  }

  /** `dt` seconds of sound: the mean square of its two channels together, as the ear weighs it. */
  hear(meanSquare: number, dt: number) {
    // Both speakers' power adds up.
    const now = 2 * meanSquare;
    if (!(now > powerOf(streamRules.silence))) return;
    const quiet = loudnessOf(now) < loudnessOf(this.power) - streamRules.soft;
    this.power += (now - this.power) * (1 - Math.exp((-dt * (quiet ? streamRules.softly : 1)) / streamRules.follow));
  }

  get gain() {
    const db = streamRules.target - loudnessOf(this.power);
    return 10 ** (Math.max(-streamRules.down, Math.min(streamRules.up, db)) / 20);
  }
}
