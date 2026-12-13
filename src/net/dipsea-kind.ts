// The town's Dipsea on the wire (specs/60-dipsea.md#together): the runners near each player, and
// the race itself with everybody playing in it, as two kinds of shared thing (kinds.ts).
import { raceNet, runnerNet, togetherRules, type DipseaLink, type RaceNet, type RunnerNet, type TownDipsea } from '../gameplay/dipsea-together';
import type { SharedKind } from './kinds';
import { townNetRules } from './town-net';

/** Their lists in the snapshot. */
const [runners, race] = ['dipsea', 'racers'];

/** On the server. */
export function dipseaKinds(town: TownDipsea): SharedKind[] {
  const device = { mirror() {}, clear() {} };
  return [
    {
      ...device,
      name: runners,
      on: [runners],
      range: togetherRules.sent,
      pack: (near) => town.race?.field.filter((r) => near(r)).map(runnerNet) ?? [],
      // Calls to players: to which, by whom.
      drain: () => {
        const r = town.race;
        return r ? r.calls.splice(0).map(({ to, by }) => ({ k: runners, i: to.seat + 1, e: `call:${by.bib}`, x: to.racer.x, z: to.racer.z })) : [];
      },
    },
    // Wherever a player is, they know a race is on.
    { ...device, name: race, on: [race], range: Infinity, pack: () => (town.race ? raceNet(town.race) : []) },
  ];
}

/** On a device. */
export function dipseaMirrors(link: DipseaLink): SharedKind[] {
  let near: RunnerNet[] = [];
  return [
    {
      name: runners,
      on: [runners],
      range: togetherRules.sent,
      pack: () => [],
      mirror: (list) => void (near = list as RunnerNet[]),
      clear: () => void (near = []),
      heard(e) {
        const by = /^call:(-?\d+)$/.exec(e.e);
        if (by && link.race && link.race.seat === e.i) link.race.called(Number(by[1]));
      },
    },
    // Out of the shared town for a moment the race is kept, in case it comes back: the day lets go of it (dipsea-day.ts).
    { name: race, on: [race], range: Infinity, pack: () => [], mirror: (list, { dt }) => link.take(list as RaceNet[], near, dt, townNetRules.delay), clear() {} },
  ];
}
