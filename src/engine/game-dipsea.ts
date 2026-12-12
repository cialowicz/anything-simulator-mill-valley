// The Dipsea in the game (specs/60-dipsea.md): race day with Marshal June, her board of runners,
// the strip over the view, your runner's look, the hour the race keeps, drivers stopping for the
// field, and the drawing. Installed by `startGame` (src/engine/game.ts), which calls
// `frameDipsea` each frame.
import type { AppBase } from 'playcanvas';
import type { Simulation } from '../gameplay/simulation';
import type { Monsters } from '../gameplay/monsters';
import type { Wildlife } from '../gameplay/animals';
import type { GameClock } from '../gameplay/sky';
import type { Traffic } from '../gameplay/traffic';
import type { MillValley } from '../world/map';
import type { Forest } from '../world/trees';
import type { PersonLook } from '../world/models/types';
import type { SettingsStorage } from '../settings';
import { courseRoads, dipseaRules, traceDipsea, type DipseaCourse } from '../gameplay/dipsea';
import { dipseaBarricades, type KeptClear } from '../gameplay/dipsea-crowd';
import { DipseaDay } from '../gameplay/dipsea-day';
import { dipseaLooks, inBlackShirt } from '../world/models/dipsea';
import { DipseaBoard, dipseaStrip } from './dipsea-board';
import type { PersonActor } from './actors';
import { DipseaRenderer, pin, runnersDrawn } from './dipsea-actors';
import { DipseaCrowd } from './dipsea-crowd';
import { personModelFor } from './person-models';

export interface DipseaSetting {
  app: AppBase;
  world: MillValley;
  game: Simulation;
  forest: Forest;
  traffic: Traffic;
  wildlife: Wildlife;
  monsters: Monsters;
  storage: SettingsStorage | undefined;
  clock: GameClock;
  /** Pauses the game and opens a panel; and back to the game once it's closed. */
  pauseFor: (open: () => void) => void;
  backToGame: () => void;
  /** Anything else running, by name. */
  busy: () => string | null;
  /** Wears `look` over your own, or (null) your own again, with your own powers. */
  wear: (look: PersonLook | null) => void;
  /** You, as you're drawn. */
  player: () => PersonActor;
  /** How much detail this graphics level draws. */
  detail: () => number;
  /** Who else stands about town. */
  people: readonly { x: number; z: number }[];
  /** The crowd roars at `at`, this loud; null to have it ready. */
  cheer: (at: { x: number; y: number; z: number } | null, level?: number) => void;
}

export function installDipsea(setting: DipseaSetting) {
  const { app, world, game, forest, traffic, wildlife, monsters, storage, clock, pauseFor, backToGame, busy, wear, player, detail, people, cheer } = setting;
  let traced: DipseaCourse | null | undefined;
  let roads: ReturnType<typeof courseRoads> | null = null;
  let barricades: KeptClear[] | null = null;
  /** Your vehicles left on the course, put aside until the race is over. */
  let aside: string[] = [];
  const course = () =>
    (traced ??= traceDipsea(world, (x, z, r) => {
      const y = world.ground(x, z, 1e4).y;
      return Boolean(world.solid(x, z, r, y + 0.3, y + 1.7)) || forest.clutter(x, z, r);
    }));
  /** Cars, parked and left about, which nobody stands in. */
  const layoutSpots = (): KeptClear[] => [...game.vehicles.map((v) => ({ x: v.physics.body.position.x, z: v.physics.body.position.z, radius: 2.6 })), ...game.parked.map((p) => ({ x: p.x, z: p.z, radius: 2.6 }))];
  /** Throckmorton and the square are the runners': the cars there go, and yours off the course until it's over. */
  const clearStreet = (c: DipseaCourse) => {
    const mid = c.main.at(c.park / 2, 0);
    const on = (x: number, z: number, past: number) => {
      const n = c.main.nearest(x, z, 0, c.park);
      return n.away < c.main.half(n.s) + past;
    };
    traffic.clearHeld(mid, c.park * 0.75, (x, z) => on(x, z, 6));
    for (const v of [...game.vehicles]) {
      const { x, z } = v.physics.body.position;
      const n = c.main.nearest(x, z);
      if (v.mission || v.pursuer || n.away > c.main.half(n.s) + 1.5) continue;
      game.lock(v.id, true);
      aside.push(v.id);
    }
  };
  const day = new DipseaDay({
    storage,
    course,
    day: () => ({ season: clock.season, hour: clock.base, shared: Boolean(game.shared) }),
    busy,
    wildlife,
    monsters,
    changed: (runner) => {
      const number = runner && day.shirt(runner.id);
      wear(runner && (number ? inBlackShirt(dipseaLooks[runner.id]) : dipseaLooks[runner.id]));
      if (runner && number) pin(app, player(), personModelFor(`dipsea-black-${runner.id}`, inBlackShirt(dipseaLooks[runner.id])), number, true);
      // The roads are the runners' until the last of them you'll see is in.
      traffic.held = runner ? (roads ??= courseRoads(world, course()!)) : null;
      if (!runner) {
        for (const id of aside.splice(0)) game.lock(id, false);
        return;
      }
      clearStreet(course()!);
      cheer(null);
    },
    crowd: () => ({
      share: detail() > 3000 ? 1 : detail() > 1000 ? 0.6 : 0.3,
      clear: [
        ...people.map((p) => ({ x: p.x, z: p.z, radius: 1 })),
        ...layoutSpots(),
        ...(barricades ??= dipseaBarricades(course()!, world.edges).map((b) => ({ x: b.x, z: b.z, radius: 1 }))),
      ],
    }),
    // Alone, a cycling clock carries on from the race's hour.
    ended: (hour) => {
      if (!game.shared) clock.morning(hour);
    },
  });
  const board = new DipseaBoard(day, (id) => day.start(id, game), backToGame);
  day.openBoard = () => pauseFor(() => board.show());
  const actors = new DipseaRenderer(app, world, day, player);
  const crowd = new DipseaCrowd(app, world, day, course);
  const strip = dipseaStrip();

  // Stepped with the game, after the story, the activities and the rescues.
  const stepped = game.story?.step;
  if (game.story)
    game.story.step = (dt, sim) => {
      stepped?.(dt, sim);
      day.step(dt, sim);
    };
  // E: during a race only the call, and otherwise June when you're beside her.
  const prevExtra = game.extraAction;
  game.extraAction = () => day.action(game) ?? (game.footRace ? null : (prevExtra?.() ?? null));
  // Drivers stop for the runners crossing the road (specs/60-dipsea.md#the-mountain-on-race-day).
  traffic.creatures.push(function* () {
    for (const r of day.race?.field ?? []) if (r.near) yield { x: r.x, z: r.z, radius: dipseaRules.radius };
  });

  let phase = day.phase,
    roar = 0;
  /** The crowd's roar as you go, as you come home, and now and then as you run by them. */
  const cheering = (dt: number) => {
    const was = phase;
    phase = day.phase;
    const race = day.race;
    if (!race || phase === 'off') return;
    roar -= dt;
    const you = { ...race.at, y: game.walker.y + 1.5 };
    if ((phase === 'run' && was === 'countdown') || (phase === 'over' && was === 'run')) {
      roar = 4;
      cheer(you, 0.9);
    } else if (phase === 'run' && roar <= 0) {
      const near = day.fans.filter((f) => Math.hypot(f.x - you.x, f.z - you.z) < 22).length;
      roar = near > 4 ? 5 : 1;
      if (near > 4) cheer(you, Math.min(0.7, 0.2 + near * 0.012));
    }
  };

  const frameDipsea = (dt: number, eye: { x: number; y: number; z: number }) => {
    actors.update(game.paused ? 0 : dt, eye, runnersDrawn(detail()), day.speech()?.name === 'Marshal June');
    crowd.update(game.paused ? 0 : dt, eye, detail(), (r) => actors.shows(r));
    if (!game.paused) cheering(dt);
    strip(day.view());
  };

  return { day, board, actors, crowd, frameDipsea };
}
