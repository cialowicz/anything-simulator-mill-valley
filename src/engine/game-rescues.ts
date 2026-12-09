// Rescues in the game (specs/57-rescues.md): Ops Chief Nova and the Rescue Board in Vindicators
// Viewtower's Mission Room, the Heroes only door, the launcher's aim, a running rescue's E actions
// and objective, Nova's call to pull your chute, the aftershocks' shaking, and the drawing.
// Installed by `startGame` (src/engine/game.ts), which calls `frameRescues` each frame.
import type { AppBase } from 'playcanvas';
import type { Simulation } from '../gameplay/simulation';
import type { MillValley } from '../world/map';
import type { Running } from '../gameplay/mission-end';
import type { SettingsStorage } from '../settings';
import { Rescues } from '../gameplay/rescue-runner';
import { allRescuesWon } from '../gameplay/rescues';
import { rescueSites, type RescueSites } from '../gameplay/rescue-sites';
import { heroHQMissionRoom, heroHQRules } from '../world/hero-hq-site';
import { RescueBoard } from './rescue-board';
import { RescueRenderer } from './rescue-actors';

export interface RescueSetting {
  app: AppBase;
  world: MillValley;
  game: Simulation;
  storage: SettingsStorage | undefined;
  /** Pauses the game and opens a panel; and back to the game once it's closed. */
  pauseFor: (open: () => void) => void;
  backToGame: () => void;
  /** Shakes the camera this hard (0–1), for an aftershock. */
  shake: (strength: number) => void;
}

/** How near Nova (m) E talks to her. */
const novaReach = 2.2;

export function installRescues(setting: RescueSetting) {
  const { app, world, game, storage, pauseFor, backToGame, shake } = setting;
  const hq = world.hq;
  let sites: RescueSites | null = null;
  const rescues = new Rescues(storage, () => (sites ??= rescueSites(world)));
  const board = new RescueBoard(rescues, (id) => rescues.start(id, game), backToGame);
  const actors = hq ? new RescueRenderer(app, hq, rescues, (x, z) => world.terrain.heightAt(x, z)) : null;
  const room = heroHQMissionRoom();

  game.launchAim = () => rescues.launchAim();
  // A rescue's own targets, its cars' doors and the roof's rescue line (specs/57-rescues.md#the-rescues).
  game.sceneTargets = (x, z, range) => rescues.targets(x, z, range);
  game.vehicleHitHook = (e, weapon) => rescues.vehicleHit(e, weapon);
  game.grappleHook = (at) => rescues.grapple(game, at);
  // Trees Down's broken trunks to throw, and Lights in the Dark's ridge wind under the cape.
  game.sceneCarriables = (x, z, range) => rescues.carriables(x, z, range);
  game.sceneLift = (x, z) => rescues.lift(x, z);
  // The menu's Vindicators badge, once all eighteen are won (specs/57-rescues.md#rewards).
  const badge = document.getElementById('vindicators-badge');
  const showBadge = () => {
    const won = allRescuesWon(rescues.progress);
    if (badge && badge.hidden === won) badge.hidden = !won;
  };
  showBadge();
  // Stepped with the game, after the story and the activities.
  const stepped = game.story?.step;
  if (game.story) game.story.step = (dt, sim) => {
    stepped?.(dt, sim);
    rescues.step(dt, sim);
    showBadge();
  };

  /** Whether you're standing by Nova, in the Mission Room. */
  const byNova = () => {
    if (!hq || game.mode !== 'foot' || game.walker.airborne) return false;
    const w = game.walker;
    if (Math.abs(w.y - hq.plaza - heroHQRules.observation) > 1) return false;
    return Math.hypot(w.x - hq.x - room.nova.x, w.z - hq.z - room.nova.z) <= novaReach;
  };

  const prevExtra = game.extraAction;
  game.extraAction = () => {
    if (game.missionDoorNear()) return { label: 'Heroes only · Suit up at the Suit Station, or pick a hero in the menu', run: () => game.message('The Mission Room is for heroes: suit up in the lobby, or pick a hero in the menu', 4) };
    if (byNova()) return { label: 'Talk to Ops Chief Nova', run: () => pauseFor(() => board.show(game.hero)) };
    return rescues.action(game) ?? prevExtra?.() ?? null;
  };

  /** On a rescue's arc last frame: once it ends in a fall, Nova calls for the chute. */
  let arcing = false;

  /** Each frame: Nova's call, the aftershocks, and the drawing. */
  const frameRescues = (dt: number, eye: { x: number; y: number; z: number }) => {
    const w = game.walker;
    const onArc = Boolean(w.launch?.arc);
    if (arcing && !onArc && w.fall && !w.fall.opened) game.message('Nova: Pull your chute! E · Open the parachute', 4);
    arcing = onArc;
    const scene = rescues.scene;
    const s = scene?.shaking() ?? 0;
    if (s > 0 && Math.hypot(w.x - scene!.center.x, w.z - scene!.center.z) < 400) shake(s);
    actors?.update(dt, eye, game);
  };

  /** What X and fast travel would end: the rescue under way. */
  const running = (): Running | null => {
    const name = rescues.runningName();
    return name ? { name, end: () => rescues.quit(game) } : null;
  };

  /** Up to the lounge, outside the Mission Room's door and facing it (the Activities tab's Go). */
  const toRoom = () => {
    if (!hq) return;
    const { out, in: inside } = room.door;
    game.placeWalker({ x: hq.x + out.x, z: hq.z + out.z, y: hq.plaza + heroHQRules.observation, yaw: Math.atan2(-(inside.x - out.x), -(inside.z - out.z)) });
  };

  return { rescues, board, frameRescues, running, toRoom, objective: () => rescues.objective(game) };
}
