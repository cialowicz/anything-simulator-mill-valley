// Tide Pools, the second act's third mission (specs/49-the-tide-things.md#tide-pools): three egg
// clusters on Muir Beach to smash, while scuttlers walk out of the surf at whoever is near. Run
// by the story's world: on the device alone, on the server for a party.
import type { Monster, Monsters } from './monsters';
import type { Place, Progress } from './story';
import type { StoryWorldEvent } from './story-world';

export const poolRules = {
  /** The clusters are out while anyone is this close to one, m, and go with nobody within `gone`. */
  appear: 400,
  gone: 600,
  /** Scuttlers come for anyone this close to a cluster still standing, m: `per` every `every` s, `most` at once. */
  near: 120,
  every: 5,
  per: 2,
  most: 6,
  /** A knockout wakes you beside your car if it's this close to the beach, m. */
  checkpoint: 300,
};

/** Where Tide Pools is played: the clusters, a surf point off each, and where a knockout wakes you. */
export interface PoolsMap {
  eggs: Place[];
  surf: Place[];
  wake: Place & { yaw: number };
}

export const poolLines = {
  come: "Scuttlers! They're coming out of the surf!",
  smashed: (n: number, of: number) => `Eggs smashed · ${n} / ${of}`,
  done: 'The eggs are smashed! The scuttlers fled into the sea, toward the bay. You’ll need a boat…',
};

const eggTag = (i: number) => `pools:egg:${i}`;
const scuttlerTag = 'pools:scuttler';
/** Scuttlers headed back into the sea once the eggs are gone: they outlast the mission until they get there. */
const fledTag = 'pools:fled';

/** The cluster a defeated monster's tag names, if it's one. */
export function eggIndex(tag: string | undefined): number | null {
  const m = tag?.match(/^pools:egg:(\d+)$/);
  return m ? Number(m[1]) : null;
}

export class TidePools {
  private out = false;
  /** Seconds to the next scuttlers. */
  private timer = 0;
  private said = false;
  /** Which cluster's surf the next come out of, in turn. */
  private turn = 0;

  constructor(
    private readonly map: PoolsMap,
    private readonly monsters: Monsters,
  ) {}

  /** On Tide Pools: `smashed`, the clusters just defeated, by index. */
  step(dt: number, near: (p: Place, r: number) => boolean, progress: Progress, smashed: number[], out: StoryWorldEvent[]) {
    const eggs = this.map.eggs;
    const done = new Set(progress.eggs ?? []);
    for (const i of smashed) {
      if (done.has(i)) continue;
      done.add(i);
      if (done.size < eggs.length) out.push({ news: poolLines.smashed(done.size, eggs.length), smashed: i });
      else {
        out.push({ news: poolLines.done, smashed: i, advance: 'boat' });
        this.flee();
        return;
      }
    }
    if (!progress.rallied || !eggs.length) return this.end();
    const standing = eggs.map((e, i) => ({ e, i })).filter(({ i }) => !done.has(i));
    if (!this.out) {
      if (!standing.some(({ e }) => near(e, poolRules.appear))) return;
      this.out = true;
      this.timer = 0;
      for (const { e, i } of standing) {
        const [c] = this.monsters.addGroup('clutch', e.x, e.z, 1);
        c.tag = eggTag(i);
      }
    } else if (!eggs.some((e) => near(e, poolRules.gone))) return this.end();
    if (!standing.some(({ e }) => near(e, poolRules.near))) return;
    this.timer -= dt;
    if (this.timer > 1e-9) return;
    this.timer = poolRules.every;
    const live = this.monsters.monsters.filter((m) => m.tag === scuttlerTag && m.state !== 'defeated').length;
    const n = Math.min(poolRules.per, poolRules.most - live);
    if (n <= 0) return;
    const { i } = standing[this.turn++ % standing.length];
    const s = this.map.surf[i] ?? this.map.surf[0];
    for (let k = 0; k < n; k++) {
      const [m] = this.monsters.addGroup('scuttler', s.x + k * 1.5, s.z, 1);
      m.tag = scuttlerTag;
      m.state = 'chase';
    }
    if (!this.said) {
      this.said = true;
      out.push({ news: poolLines.come });
    }
  }

  /** The eggs are gone: the scuttlers left head back into the sea, and the mission's over. */
  private flee() {
    for (const m of this.monsters.monsters) {
      if (m.tag !== scuttlerTag || m.state === 'defeated') continue;
      const s = nearest(this.map.surf, m);
      m.tag = fledTag;
      m.goal = { x: s.x, z: s.z, radius: 0 };
      m.state = 'wander';
      m.timer = 0;
      m.target = null;
      m.wary = Infinity;
    }
    this.end();
  }

  /** The clusters and the scuttlers fighting go (those fleeing carry on to the sea). */
  end() {
    this.map.eggs.forEach((_, i) => this.monsters.removeTagged(eggTag(i)));
    this.monsters.removeTagged(scuttlerTag);
    this.out = false;
    this.said = false;
  }

  /** Starts over: everything of it goes. */
  reset() {
    this.end();
    this.monsters.removeTagged(fledTag);
    this.turn = 0;
  }
}

function nearest(list: Place[], m: Monster) {
  return list.reduce((a, b) => (Math.hypot(b.x - m.x, b.z - m.z) < Math.hypot(a.x - m.x, a.z - m.z) ? b : a));
}
