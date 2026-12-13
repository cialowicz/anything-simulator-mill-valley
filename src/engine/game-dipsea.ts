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
import { dipseaBarricades, onRunnersStreet, type KeptClear } from '../gameplay/dipsea-crowd';
import { DipseaDay } from '../gameplay/dipsea-day';
import { DipseaLink, SharedRace } from '../gameplay/dipsea-together';
import { dipseaMirrors } from '../net/dipsea-kind';
import type { LobbyClient } from '../net/client';
import type { SharedTown } from '../net/shared-town';
import type { RemotePlayers } from './remote-players';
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
  /** Playing together: the lobby, whether a match is on, this device's side of the shared town, and the others as drawn. */
  client: () => LobbyClient | null;
  match: () => boolean;
  sharedTown: SharedTown;
  remotes: RemotePlayers;
  /** The crowd roars at `at`, this loud; null to have it ready. */
  cheer: (at: { x: number; y: number; z: number } | null, level?: number) => void;
}

export function installDipsea(setting: DipseaSetting) {
  const { app, world, game, forest, traffic, wildlife, monsters, storage, clock, pauseFor, backToGame, busy, wear, player, detail, people, client, match, sharedTown, remotes, cheer } = setting;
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
  const onCourse = (c: DipseaCourse, x: number, z: number) => {
    const n = c.main.nearest(x, z);
    return n.away < c.main.half(n.s) + 1.5;
  };
  /** Vehicles left on the course are put aside until it's over. */
  const clearCourse = (c: DipseaCourse) => {
    for (const v of [...game.vehicles]) {
      const { x, z } = v.physics.body.position;
      if (v === game.current || v.mission || v.pursuer || v.aboard || !onCourse(c, x, z)) continue;
      game.lock(v.id, true);
      aside.push(v.id);
    }
  };
  const bringBack = () => {
    for (const id of aside.splice(0)) game.lock(id, false);
  };
  // The shared town's race (specs/60-dipsea.md#together), from the server's snapshots.
  const link = new DipseaLink({
    course,
    me: () => client()?.id ?? null,
    name: (id) => client()?.view?.players.find((p) => p.id === id)?.name ?? 'A friend',
    send: (e) => client()?.townEvent(e),
  });
  const mirrors = dipseaMirrors(link);
  sharedTown.kinds.push(...mirrors);
  /** Seconds until the course is looked over again for vehicles left on it. */
  let sweep = 0;
  const day = new DipseaDay({
    storage,
    course,
    day: () => ({ season: clock.season, hour: clock.base, shared: Boolean(game.shared), match: match() }),
    town: () => link,
    // The server holds the roads for everyone; what's left on the course is put aside on each device.
    raceDay: (on) => {
      sweep = 0;
      if (on) cheer(null);
      else bringBack();
    },
    busy,
    wildlife,
    monsters,
    changed: (runner) => {
      const number = runner && day.shirt(runner.id);
      wear(runner && (number ? inBlackShirt(dipseaLooks[runner.id]) : dipseaLooks[runner.id]));
      if (runner && number) pin(app, player(), personModelFor(`dipsea-black-${runner.id}`, inBlackShirt(dipseaLooks[runner.id])), number, true);
      if (runner) cheer(null);
      if (day.race instanceof SharedRace) return;
      // Alone, the roads are the runners' until the last of them you'll see is in.
      traffic.held = runner ? (roads ??= courseRoads(world, course()!)) : null;
      if (!runner) return bringBack();
      // Throckmorton and the square are theirs: the cars there go.
      const c = course()!;
      traffic.clearHeld(c.main.at(c.park / 2, 0), c.park * 0.75, (x, z) => onRunnersStreet(c, x, z, 6));
      clearCourse(c);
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
  const actors = new DipseaRenderer(app, world, day, player, () => {
    const id = day.race instanceof SharedRace ? day.race.champion : null;
    return id && id !== client()?.id && link.kitOf(id) ? remotes.figure(id) : null;
  });
  // Friends in the race are drawn as their runners, black shirts and all.
  remotes.kit = (id) => {
    const kit = game.shared ? link.kitOf(id) : null;
    if (!kit) return null;
    const look = kit.shirt ? inBlackShirt(dipseaLooks[kit.runner]) : dipseaLooks[kit.runner],
      number = kit.shirt;
    return {
      key: `dipsea ${kit.runner} ${number ?? ''}`,
      look,
      won: kit.won,
      ...(number ? { dress: (person: PersonActor) => pin(app, person, personModelFor(`dipsea-black-${kit.runner}`, look), number, true) } : {}),
    };
  };
  remotes.putAside = ({ x, z }) => day.race instanceof SharedRace && onCourse(day.race.course, x, z);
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
    const c = client();
    if (day.race instanceof SharedRace && (sweep -= dt) <= 0) {
      sweep = 2;
      clearCourse(day.race.course);
    }
    // With June's board open the game waits, but the race being called doesn't.
    if (board.open && game.shared) {
      const s = c?.town.at(c.serverNow());
      if (s) for (const k of mirrors) k.mirror((s[k.name] ?? []) as Parameters<typeof k.mirror>[0], { dt, time: 0, clock: s.t, boom() {} });
      board.refresh();
    }
    strip(day.view());
  };

  return { day, board, actors, crowd, link, frameDipsea };
}
