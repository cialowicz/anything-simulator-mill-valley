// The horse you ride, now and then (specs/44-horses.md#riding): a snort or, less often, a
// whinny, at random every 12–35 s of riding.

export const horseVoiceRules = {
  /** Seconds between calls, at random in this range. */
  gap: [12, 35] as [number, number],
  /** The share of calls that are whinnies; the rest are snorts. */
  whinny: 0.25,
};

export class HorseVoice {
  private due: number;

  // eslint-disable-next-line no-restricted-properties -- horses are still each device's own (docs/object-model-inventory.md)
  constructor(private readonly random: () => number = Math.random) {
    this.due = this.gap();
  }

  /** Riding (or not) for `dt` seconds: the call due now, if any. */
  step(dt: number, riding: boolean): 'snort' | 'whinny' | null {
    if (!riding) return null;
    this.due -= dt;
    if (this.due > 0) return null;
    this.due = this.gap();
    return this.random() < horseVoiceRules.whinny ? 'whinny' : 'snort';
  }

  private gap() {
    const [a, b] = horseVoiceRules.gap;
    return a + (b - a) * this.random();
  }
}
