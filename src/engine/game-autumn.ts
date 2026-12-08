// Autumn in the game (specs/52-autumn.md): falling leaves and coastal monarchs, raked leaf piles
// and vehicle/rotor leaf wakes, Diablo wind buffeting on light aircraft, and (in phases 2–4)
// Mt. Tam downhill mountain biking, Halloween, and the Bolinas pumpkin patch and corn maze.
import type { AppBase, Entity } from 'playcanvas';
import type { SoundSystem } from '../audio/sound';
import type { Simulation } from '../gameplay/simulation';
import type { GameClock } from '../gameplay/sky';
import type { Traffic } from '../gameplay/traffic';
import type { Weather } from '../gameplay/weather';
import type { LobbyClient } from '../net/client';
import type { Settings } from '../settings';
import type { MillValley } from '../world/map';
import type { Forest } from '../world/trees';
import { autumnTreeTint } from '../world/autumn-foliage';
import { windDrift } from '../gameplay/graphics';
import { LeafPiles, type LeafMover } from '../gameplay/leaf-piles';
import { AutumnLeavesFx } from './leaves-fx';
import { LeafPilesRenderer } from './leaf-piles-actors';
import { V3 } from '../physics/math';

export interface AutumnSetting {
  app: AppBase;
  world: MillValley;
  game: Simulation;
  forest: Forest;
  traffic: Traffic;
  settings: Settings;
  weather: Weather;
  clock: GameClock;
  audio: SoundSystem;
  camera: Entity;
  ticks: { elapsed: number };
  client: () => LobbyClient | null;
}

const hexToRgb = (c: number): [number, number, number] => [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];
const defaultLeafColors: [[number, number, number], [number, number, number], [number, number, number]] = [
  [0.82, 0.36, 0.14],
  [0.88, 0.62, 0.16],
  [0.72, 0.24, 0.14],
];

export function installAutumn(setting: AutumnSetting) {
  const { app, world, game, forest, traffic, settings, weather, clock, audio, camera, ticks } = setting;
  const leavesFx = new AutumnLeavesFx(app);
  const piles = new LeafPiles(world);
  const pilesRenderer = new LeafPilesRenderer(app);

  // Cache nearby turned-tree & coastal-eucalyptus survey every 0.4 s so frame cost stays negligible.
  let lastSurvey = -1;
  let nearbyTurned = 0;
  let nearbyMonarchs = 0;
  let leafColors = defaultLeafColors;

  const surveyTrees = (ex: number, ez: number) => {
    let turned = 0;
    let euc = 0;
    const sampled: [number, number, number][] = [];
    const coastal = ex < -3400; // Bolinas & Stinson Beach coastal belt.
    for (const t of forest.within(ex - 42, ez - 42, ex + 42, ez + 42)) {
      if (t.kind === 'eucalyptus' && coastal) {
        euc++;
        continue;
      }
      if (t.kind !== 'oak' && t.kind !== 'bush') continue;
      const tint = autumnTreeTint(world, t.kind, t.x, t.z);
      if (tint.turns) {
        turned++;
        if (sampled.length < 3) sampled.push(hexToRgb(tint.color));
      }
    }
    nearbyTurned = turned;
    nearbyMonarchs = coastal && euc > 0 ? Math.min(1, euc / 4) : 0;
    if (sampled.length) {
      leafColors = [sampled[0], sampled[1] ?? sampled[0], sampled[2] ?? sampled[0]];
    } else {
      leafColors = defaultLeafColors;
    }
  };

  /** Gently buffets hang gliders and light aircraft during Diablo wind gusts over Mt. Tam ridges. */
  const buffetAircraft = (dt: number) => {
    if (clock.season !== 'autumn' || weather.diabloGust <= 0.05 || game.paused) return;
    const plane = game.plane;
    if (!plane || !plane.airborne) return;
    const mass = plane.spec.mass;
    const isGlider = plane.spec.style === 'glider';
    if (!isGlider && mass > 1800) return;
    const p = plane.body.position;
    // Stronger along Mt. Tam's ridges (elevation > 150 m).
    const ridge = Math.max(0.25, Math.min(1, (p.y - 100) / 250));
    const gust = weather.diabloGust * ridge * (isGlider ? 2.4 : 1.1);
    const drift = windDrift(weather.wind, weather.direction);
    const wave = Math.sin(ticks.elapsed * 3.1) * 0.6 + Math.cos(ticks.elapsed * 5.7) * 0.4;
    plane.body.velocity = plane.body.velocity.add(
      new V3((drift.x * 0.04 + wave * 0.5) * gust * dt, wave * 0.45 * gust * dt, (drift.z * 0.04 - wave * 0.4) * gust * dt),
    );
  };

  const frameAutumn = (dt: number, skyDaylight: number, underwater: boolean) => {
    const autumn = clock.season === 'autumn';
    const eye = camera.getPosition();

    // Falling leaves and coastal monarchs (off on Low graphics or underwater).
    const showFx = autumn && !underwater && settings.quality !== 'low';
    if (showFx && ticks.elapsed - lastSurvey > 0.4) {
      lastSurvey = ticks.elapsed;
      surveyTrees(eye.x, eye.z);
    }
    const windSpeed = weather.wind;
    const leafBase = nearbyTurned > 0 ? Math.min(1, nearbyTurned / 14) : 0;
    // Calm weather: a few leaves; breezy/showers/stormy: noticeably more; Diablo gust: flurry!
    const windFactor = Math.min(1, 0.12 + Math.max(0, windSpeed - 2) * 0.055 + weather.diabloGust * 0.65);
    const leafAmount = showFx ? Math.min(1, leafBase * windFactor) : 0;
    const monarchAmount = showFx && skyDaylight > 0.3 && weather.rain < 0.2 ? nearbyMonarchs * 0.7 : 0;
    const pixels = app.graphicsDevice.height / (2 * Math.tan(((camera.camera!.fov ?? 60) * Math.PI) / 360));
    leavesFx.update({
      enabled: showFx,
      time: game.time,
      leafAmount,
      monarchAmount,
      wind: windDrift(weather.wind, weather.direction),
      pixels,
      light: Math.max(skyDaylight, 0.15),
      colors: leafColors,
    });

    // Raked leaf piles and vehicle/rotor wakes.
    if (autumn && !game.paused) {
      const movers: LeafMover[] = [];
      if (game.mode === 'foot') {
        const w = game.walker;
        movers.push({ x: w.x, y: w.y, z: w.z, vx: -Math.sin(w.yaw) * w.speed, vz: -Math.cos(w.yaw) * w.speed, radius: 0.45, speed: w.speed, local: true });
      }
      for (const e of game.vehicles) {
        const b = e.physics.body;
        if (b.sleeping && e.id !== game.mode) continue;
        const p = b.position;
        const v = b.velocity;
        const speed = Math.hypot(v.x, v.z);
        const air = e.spec.kind === 'plane';
        const agl = air ? Math.max(0, p.y - world.terrain.heightAt(p.x, p.z)) : undefined;
        const radius = e.spec.kind === 'plane' ? e.spec.length * 0.45 : Math.max(e.spec.width, e.spec.length) * 0.45;
        movers.push({
          x: p.x,
          y: p.y,
          z: p.z,
          vx: v.x,
          vz: v.z,
          radius,
          speed,
          agl,
          air,
          local: e.id === game.mode,
        });
      }
      for (const car of traffic.cars) {
        const speed = Math.abs(car.speed);
        if (speed < 1) continue;
        movers.push({
          x: car.x,
          y: car.y,
          z: car.z,
          vx: -Math.sin(car.yaw) * car.speed,
          vz: -Math.cos(car.yaw) * car.speed,
          radius: 1.1,
          speed,
        });
      }
      piles.step(game.time, movers);
      // Shots and blasts burst leaf piles too (inspected before weapons.fireworks() clears them).
      for (const s of game.shots) piles.hit(s.to.x, s.to.z, 1.5, game.time, true);
      for (const b of game.blasts) piles.hit(b.at.x, b.at.z, b.big ? 16 : 8, game.time, true);
      for (const b of piles.takeBursts()) {
        pilesRenderer.spawnBurst(b);
        audio.leafPile({ x: b.x, y: b.y + 0.5, z: b.z });
        if (b.local) setting.client()?.townEvent({ k: 'use', on: 'leafpile', id: b.id });
      }
    }
    pilesRenderer.update(dt, game.time, { x: eye.x, z: eye.z }, piles, autumn);
    buffetAircraft(dt);
  };

  /** Bursts leaf piles near a shot or blast impact. */
  const hitPiles = (x: number, z: number, radius: number) => {
    if (clock.season !== 'autumn') return;
    piles.hit(x, z, radius, game.time, true);
  };

  return { frameAutumn, hitPiles, piles };
}
