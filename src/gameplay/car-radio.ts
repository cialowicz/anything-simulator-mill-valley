// The car radio's stations and sets (specs/89-car-radio.md): what's on, and which
// vehicles have one. Yours alone, never sent to other players. src/audio/radio-stream.ts plays it.
import { saveKeys } from './saves';
import type { CarStyle, VehicleSpec } from './vehicles';

export interface Station {
  id: string;
  name: string;
  /** The station's own live stream. Its server must let a page mix it (CORS), or it plays silence. */
  url: string;
  /** How loud it's broadcast, LUFS, as measured on 2026-12-26: where the levelling starts (#levelling). */
  loudness: number;
  /** What you hear, for want of a song. */
  about: string;
  /** Where it says what's playing, if a page may read it, and how to (#the-song). */
  song?: { url: string; read: (data: unknown) => string | null };
}

/** How often to ask for the song, how long to wait for an answer, ms, and the longest shown. */
export const songRules = { every: 20_000, patience: 8000, longest: 120 };

const field = (data: unknown, name: string): unknown => (data && typeof data === 'object' ? (data as Record<string, unknown>)[name] : undefined);
const words = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/** `Skating · Andrew Bird`, from an answer's title and artist; null without a title. */
function songOf(data: unknown, title = 'title') {
  const name = words(field(data, title)),
    artist = words(field(data, 'artist'));
  return name ? [name, artist].filter(Boolean).join(' · ').slice(0, songRules.longest) : null;
}

export const stations: readonly Station[] = [
  { id: 'sausalito', name: 'Radio Sausalito', about: 'Jazz and Southern Marin news', url: 'https://quarrel.streamguys1.com:7090/live', loudness: -15 },
  { id: 'kwmr', name: 'KWMR', about: 'West Marin talk and music', url: 'https://listen.kwmr.org/live', loudness: -19 },
  { id: 'kcsm', name: 'KCSM 91.1', about: 'Jazz from San Mateo', url: 'https://ice5.securenetsystems.net/KCSM', loudness: -12.9 },
  // stream.bff.fm sends you here, but without the CORS header, so the browser refuses.
  { id: 'bff', name: 'BFF.fm', about: 'Independent San Francisco DJs', url: 'https://ais-sa2.cdnstream1.com/2053_128.mp3', loudness: -19.7, song: { url: 'https://data.bff.fm/api/data/tracks/now.json', read: (d) => songOf(d) } },
  { id: 'kalw', name: 'KALW 91.7', about: 'Local news, culture and music', url: 'https://kalw-live.streamguys1.com/kalw', loudness: -14.2 },
  { id: 'kexp', name: 'KEXP', about: 'Indie rock and new music', url: 'https://kexp.streamguys1.com/kexp160.aac', loudness: -16.4, song: { url: 'https://api.kexp.org/v2/plays/?limit=1&format=json', read: (d) => songOf(field(field(d, 'results'), '0'), 'song') } },
  { id: 'kpfa', name: 'KPFA 94.1', about: 'Public affairs and eclectic music', url: 'https://streams.kpfa.org:8443/kpfa', loudness: -21.6 },
  // One channel, −17.4 by itself: heard from both speakers, 3 dB more.
  { id: 'kqed', name: 'KQED 88.5', about: 'News and public affairs', url: 'https://streams.kqed.org/kqedradio.mp3', loudness: -14.4 },
  { id: 'truckers', name: 'TruckersFM', about: 'Pop and driving shows', url: 'https://radio.truckers.fm/', loudness: -8.5, song: { url: 'https://radiocloud.pro/api/public/v1/song/current', read: (d) => songOf(field(d, 'data')) } },
  { id: 'ooc', name: 'OOC Radio', about: 'Hits, for gamers', url: 'https://radio.oocradio.com/', loudness: -7.9 },
];

const without: readonly CarStyle[] = ['tank', 'tractor', 'snowmobile'];

/** Whether it has a radio: anything on four wheels or more with a dashboard, and every aircraft but the hang glider. */
export const hasRadio = (spec: VehicleSpec | undefined) =>
  spec?.kind === 'plane' ? spec.style !== 'glider' : spec?.kind === 'car' && !spec.bike && !spec.formula && !without.includes(spec.style);

/** Your radio: one that goes with you, whichever vehicle you're in. */
export class CarRadio {
  /** Whether what you're in has a radio. */
  here = false;
  private on = false;
  private at = 0;

  /** What's on, or null: off, or no radio here. */
  get station(): Station | null {
    return this.here && this.on ? stations[this.at] : null;
  }

  /** On, on the last station heard; or off. */
  toggle() {
    if (this.here) this.on = !this.on;
  }

  /** The station `by` further round the list. False with the radio off, which it leaves off. */
  step(by: number): boolean {
    if (!this.station) return false;
    this.at = (this.at + by + stations.length) % stations.length;
    return true;
  }

  /** That station, by its id, turning it on; or null for off. */
  pick(id: string | null) {
    if (!this.here) return;
    const at = stations.findIndex((s) => s.id === id);
    if (id === null) this.on = false;
    else if (at >= 0) {
      this.on = true;
      this.at = at;
    }
  }
}

type Storage = { getItem(key: string): string | null; setItem(key: string, value: string): void };

/** The first time in something with a radio: how to work it, on the keys, by touch, or on a gamepad whose More button is `more`. */
export function radioTip(by: 'keys' | 'touch' | 'pad', more = '') {
  if (by === 'touch') return "There's a radio in here. Tap the power button to turn it on, then the arrows to change stations.";
  if (by === 'pad') return `There's a radio in here. Press ${more}, then pick Radio, to turn it on or change stations.`;
  return "There's a radio in here. Press / to turn it on or off, and comma (,) or period (.) to change stations.";
}

export function needsRadioTip(storage: Storage | undefined) {
  try {
    return (storage?.getItem(saveKeys.radioTip.key) ?? null) === null;
  } catch {
    return false;
  }
}

export function radioTipShown(storage: Storage | undefined) {
  try {
    storage?.setItem(saveKeys.radioTip.key, '1');
  } catch {
    // Storage blocked: said again next visit.
  }
}
