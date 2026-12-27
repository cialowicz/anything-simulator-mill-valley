// The song on the car radio (specs/89-car-radio.md#the-song), from stations whose servers say.
import { songRules, type Station } from '../gameplay/car-radio';

const ask = async (url: string): Promise<unknown> => {
  const answer = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(songRules.patience) });
  if (!answer.ok) throw new Error(String(answer.status));
  return answer.json();
};

export class NowPlaying {
  /** `Skating · Andrew Bird`, or null: not known. */
  song: string | null = null;
  private station: Station | null = null;
  private due = 0;
  /** Which question this is: the answer to an earlier one is ignored. */
  private asked = 0;

  constructor(private readonly get: (url: string) => Promise<unknown> = ask) {}

  /** Call each frame with the station that's on, and whether it's `playing` where you can hear it. */
  update(station: Station | null, playing: boolean, now: number) {
    if (station !== this.station) {
      this.station = station;
      this.song = null;
      this.asked++;
      this.due = now;
    }
    const from = station?.song;
    if (!from || !playing || now < this.due) return;
    this.due = now + songRules.every;
    const asked = ++this.asked;
    this.get(from.url).then(
      (data) => {
        if (asked === this.asked) this.song = from.read(data);
      },
      () => {
        if (asked === this.asked) this.song = null;
      },
    );
  }
}
