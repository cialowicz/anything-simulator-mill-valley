// Run the Bay, the second act's fifth mission (specs/49-the-tide-things.md#run-the-bay): three
// rafts of floating pods on Richardson Bay to sink at night, while swimmers come up round them at
// whoever is near. Run by the story's world: on the device alone, on the server for a party.
import type { Monsters } from './monsters';
import type { Place, Progress } from './story';
import type { StoryWorldEvent } from './story-world';

export const bayRules = {
  /** The rafts are out while anyone is this close to one, m, and go with nobody within `gone`. */
  appear: 600,
  gone: 900,
  /** Swimmers come for anyone this close to a raft afloat, m: `per` every `every` s, `most` at once, from `ring` m out. */
  near: 250,
  every: 6,
  per: 2,
  most: 6,
  ring: [40, 60] as [number, number],
  /** A raft's pods: how far from its middle, and how high over the water they float, m; the mat's reach. */
  pods: 3,
  ring3: 2.6,
  float: 0.35,
  mat: 8,
};

/** Where Run the Bay is played: the rafts, Kai's spot on the dock, and the Sea Pickle's vehicle id. */
export interface BayMap {
  rafts: Place[];
  kai: Place & { yaw: number };
  pickle: string;
}

export const bayLines = {
  come: 'Swimmers! Watch the water!',
  sunk: (n: number, of: number) => `Raft sunk · ${n} / ${of}`,
  done: 'All three rafts sunk! Their last pods drifted off toward Fort Baker…',
};

const raftTag = (i: number) => `bay:raft:${i}`;
const swimmerTag = 'bay:swimmer';

export class RunTheBay {
  private out = false;
  /** Seconds to the next swimmers. */
  private timer = 0;
  private said = false;
  /** Which raft the next come up round, in turn, and where round it. */
  private turn = 0;

  constructor(
    private readonly map: BayMap,
    private readonly monsters: Monsters,
  ) {}

  /** On Run the Bay. */
  step(dt: number, near: (p: Place, r: number) => boolean, progress: Progress, out: StoryWorldEvent[]) {
    const rafts = this.map.rafts;
    const sunk = new Set(progress.rafts ?? []);
    // A raft out with none of its pods afloat has sunk.
    if (this.out)
      for (let i = 0; i < rafts.length; i++) {
        if (sunk.has(i) || this.monsters.monsters.some((m) => m.tag === raftTag(i) && m.state !== 'defeated')) continue;
        sunk.add(i);
        if (sunk.size < rafts.length) out.push({ news: bayLines.sunk(sunk.size, rafts.length), sunk: i });
        else {
          out.push({ news: bayLines.done, sunk: i, advance: 'dive' });
          this.dive();
          return;
        }
      }
    if (!rafts.length) return;
    const afloat = rafts.map((r, i) => ({ r, i })).filter(({ i }) => !sunk.has(i));
    if (!this.out) {
      if (!afloat.some(({ r }) => near(r, bayRules.appear))) return;
      this.out = true;
      this.timer = 0;
      for (const { r, i } of afloat)
        for (let k = 0; k < bayRules.pods; k++) {
          const a = (k / bayRules.pods) * Math.PI * 2 + i;
          const [pod] = this.monsters.addGroup('pod', r.x + Math.cos(a) * bayRules.ring3, r.z + Math.sin(a) * bayRules.ring3, 1);
          pod.tag = raftTag(i);
          pod.y = this.monsters.waterLevel + bayRules.float;
        }
    } else if (!rafts.some((r) => near(r, bayRules.gone))) return this.end();
    const close = afloat.filter(({ r }) => near(r, bayRules.near));
    if (!close.length) return;
    this.timer -= dt;
    if (this.timer > 1e-9) return;
    this.timer = bayRules.every;
    const live = this.monsters.monsters.filter((m) => m.tag === swimmerTag && m.state !== 'defeated').length;
    const n = Math.min(bayRules.per, bayRules.most - live);
    if (n <= 0) return;
    const { r } = close[this.turn % close.length];
    const [lo, hi] = bayRules.ring;
    for (let k = 0; k < n; k++) {
      const a = this.turn * 2.4 + k * 0.5;
      const d = lo + ((this.turn * 7 + k * 11) % 10) * ((hi - lo) / 10);
      const [m] = this.monsters.addGroup('swimmer', r.x + Math.cos(a) * d, r.z + Math.sin(a) * d, 1);
      m.tag = swimmerTag;
      m.state = 'chase';
    }
    this.turn++;
    if (!this.said) {
      this.said = true;
      out.push({ news: bayLines.come });
    }
  }

  /** The rafts are sunk: the swimmers left dive and are gone, and the mission's over. */
  private dive() {
    for (const m of this.monsters.monsters)
      if (m.tag === swimmerTag && m.state !== 'defeated') {
        m.tag = 'bay:dived';
        m.state = 'defeated';
        m.timer = 1.5;
      }
    this.out = false;
    this.said = false;
  }

  /** The rafts and swimmers go (those diving fade on their own). */
  end() {
    this.map.rafts.forEach((_, i) => this.monsters.removeTagged(raftTag(i)));
    this.monsters.removeTagged(swimmerTag);
    this.out = false;
    this.said = false;
  }

  reset() {
    this.end();
    this.monsters.removeTagged('bay:dived');
    this.turn = 0;
  }
}
