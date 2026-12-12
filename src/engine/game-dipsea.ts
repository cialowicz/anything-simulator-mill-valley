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
import type { Edge, MillValley } from '../world/map';
import type { Forest } from '../world/trees';
import type { PersonLook } from '../world/models/types';
import type { SettingsStorage } from '../settings';
import { courseRoads, dipseaLegs, dipseaRules, traceDipsea, type DipseaCourse } from '../gameplay/dipsea';
import { DipseaDay } from '../gameplay/dipsea-day';
import { dipseaLooks } from '../world/models/dipsea';
import { DipseaBoard, dipseaStrip } from './dipsea-board';
import { DipseaRenderer, runnersDrawn } from './dipsea-actors';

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
  /** How much detail this graphics level draws. */
  detail: () => number;
}

export function installDipsea(setting: DipseaSetting) {
  const { app, world, game, forest, traffic, wildlife, monsters, storage, clock, pauseFor, backToGame, busy, wear, detail } = setting;
  let traced: DipseaCourse | null | undefined;
  let roads: ReadonlySet<Edge> | null = null;
  const course = () =>
    (traced ??= traceDipsea(world, (x, z, r) => {
      const y = world.ground(x, z, 1e4).y;
      return Boolean(world.solid(x, z, r, y + 0.3, y + 1.7)) || forest.clutter(x, z, r);
    }));
  const day = new DipseaDay({
    storage,
    course,
    day: () => ({ season: clock.season, hour: clock.base, shared: Boolean(game.shared) }),
    busy,
    wildlife,
    monsters,
    changed: (runner) => {
      wear(runner && dipseaLooks[runner.id]);
      // The roads are the runners' until the last of them you'll see is in.
      traffic.held = runner ? (roads ??= courseRoads(world, course()!, dipseaLegs[0])) : null;
    },
    // Alone, a cycling clock carries on from the race's hour.
    ended: (hour) => {
      if (!game.shared) clock.morning(hour);
    },
  });
  const board = new DipseaBoard(day, (id) => day.start(id, game), backToGame);
  day.openBoard = () => pauseFor(() => board.show());
  const actors = new DipseaRenderer(app, world, day);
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

  const frameDipsea = (dt: number, eye: { x: number; y: number; z: number }) => {
    actors.update(game.paused ? 0 : dt, eye, runnersDrawn(detail()), day.speech()?.name === 'Marshal June');
    strip(day.view());
  };

  return { day, board, actors, frameDipsea };
}
