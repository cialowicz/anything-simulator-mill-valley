// Weapons and powers on screen and in your ears (specs/18-weapons.md, specs/37-superheroes.md):
// shots and swings become tracers, puffs and sounds; blasts shake the view; Webshot's webs,
// Steelsuit's blasts, Eyeblast's beam and Mr. Hangreen's pounds; and how your hero holds the
// weapon, throws a punch or swipes a claw. Installed by `startGame` (src/engine/game.ts), which
// calls `fireworks`, `pose` and `drawWebs` each frame.
import type { Story } from '../gameplay/story';
import type { AppBase } from 'playcanvas';
import type { SoundSystem } from '../audio/sound';
import type { Simulation } from '../gameplay/simulation';
import type { townSystems } from '../gameplay/town-setup';
import type { LobbyClient } from '../net/client';
import type { FxOutbox } from '../net/outbox';
import type { Forest } from '../world/trees';
import type { WalkerActor } from './actors';
import type { CameraRig } from './camera';
import type { Effects } from './effects';
import type { ParkScene } from './park';
import type { OfficerRenderer } from './police-actors';
import type { RemoteFx } from './remote-fx';
import type { RemotePlayers } from './remote-players';
import { type Punch, punchTime, type Slash, slashTime } from '../gameplay/animation';
import { V3 } from '../physics/math';
import { personCocoon, townWebs, WebActors } from './webs';
import { hangreenRules } from '../gameplay/hangreen';
import { shakeRules } from '../gameplay/shake';
import { weaponStats } from '../gameplay/weapons';

/** What weapons and powers need of the game around them. */
export interface WeaponsSetting {
  app: AppBase;
  game: Simulation;
  audio: SoundSystem;
  effects: Effects;
  sentFx: FxOutbox;
  othersFx: RemoteFx;
  rig: CameraRig;
  /** How far a point is from the camera, for how hard a blast shakes it. */
  fromEye: (at: { x: number; y: number; z: number }) => number;
  officers: OfficerRenderer;
  park: ParkScene | null;
  /** The story, for Ranger Kai's shots up the grade. */
  story: Story;
  remotes: RemotePlayers;
  forest: Forest;
  walker: WalkerActor;
  ticks: { elapsed: number };
  town: ReturnType<typeof townSystems>;
  client: () => LobbyClient | null;
}

export function installWeapons(setting: WeaponsSetting) {
  const { app, game, audio, effects, sentFx, othersFx, rig, fromEye, officers, park, story, remotes, forest, walker, ticks, town } = setting;
  const { traffic, wildlife, monsters, police } = town;
  const lobby = { get client() {
    return setting.client();
  } };
  // When the F-16's Vulcan last fired, to keep its buzz going while it does.
  let lastVulcan = -Infinity;
  let lastShot = -Infinity,
    lastSwing = -Infinity,
    wasReloading = false;
  let lastMark: Simulation['hitMark'] = null;
  let lastPunch: { hand: 'left' | 'right'; at: number } | null = null;
  let lastSlash: { move: 'swipe' | 'jab'; hand: 'left' | 'right'; at: number } | null = null;
  // Webshot's webs (specs/37-superheroes.md): cocoons, webbed cars, swing lines and strands.
  const webs = new WebActors(app);
  let lastWeb: { at: number; pitch: number } | null = null;
  let lastBeam = -Infinity;
  let lastDrawn = 0;
  const fireworks = () => {
    const fired = new Set<string>();
    const sharing = lobby.client?.status === 'open';
    for (const shot of game.shots) {
      if (shot.weapon === 'web') {
        // A web from Webshot's hand: a strand for a moment, his arm out, and a thwip.
        webs.shot({ from: walker.rightHand(), to: shot.to });
        lastWeb = { at: ticks.elapsed, pitch: game.lookPitch };
        audio.swing(shot.hit !== null && shot.hit !== 'world');
        continue;
      }
      if (shot.weapon === 'wingblade' || shot.weapon === 'grapple') {
        // A wingblade thrown, or the grappling gun's line firing out.
        audio.swing(false);
        if (shot.weapon === 'grapple') audio.click();
        lastWeb = { at: ticks.elapsed, pitch: game.lookPitch };
        continue;
      }
      if (shot.weapon === 'blaster') {
        // From Steelsuit's palm, his arm thrown out after it.
        effects.shot({ ...shot, from: walker.rightHand() });
        lastWeb = { at: ticks.elapsed, pitch: game.lookPitch };
        audio.blaster();
        continue;
      }
      // The fire engine's water: a stream of droplets arcing out, splashing where it lands.
      if (shot.weapon === 'water') {
        effects.water(shot.from, shot.to, shot.time ?? 0.7);
        continue;
      }
      // The tanker's retardant: a red curtain falling from the belly, splashing where it lands.
      if (shot.weapon === 'retardant') {
        effects.retardant(shot.from, shot.to, shot.time ?? 3);
        continue;
      }
      // A hand gun's flash starts at its drawn muzzle (in first person the hero isn't drawn).
      const muzzle = shot.weapon === 'pistol' || shot.weapon === 'shotgun' || shot.weapon === 'rifle' || shot.weapon === 'rpg' ? walker.muzzle() : null;
      effects.shot(muzzle ? { ...shot, from: muzzle } : shot);
      if (sharing) sentFx.shot(muzzle ? { ...shot, from: muzzle } : shot);
      if (shot.weapon !== 'bat' && !fired.has(shot.weapon)) {
        fired.add(shot.weapon);
        // The tank's cannon jolts the view as it fires.
        if (shot.weapon === 'cannon') rig.shake.blast(shakeRules.smallReach * 0.4, false);
        audio.gunshot(shot.weapon === 'howitzer' ? 'cannon' : shot.weapon);
        if (shot.weapon === 'vulcan') lastVulcan = ticks.elapsed;
        lastShot = ticks.elapsed;
      }
      // Then where the bullet strikes (specs/10-sound.md#impacts): metal, flesh, or the world.
      if (shot.hit && shot.weapon !== 'bat' && shot.weapon !== 'rpg')
        audio.impact(shot.hit === 'car' || shot.hit === 'vehicle' ? 'metal' : shot.hit === 'world' ? 'world' : 'flesh', shot.to);
    }
    game.shots.length = 0;
    // Your recruits' pistols at monsters (specs/29-police.md#recruits).
    for (const s of police.shots) {
      effects.shot({ weapon: 'pistol', from: s.from, to: s.to, hit: s.hit });
      audio.shotAt('pistol', s.from);
      officers.fired(s.by);
    }
    police.shots.length = 0;
    // Officer Brooks' tranquilizer darts on Mesozoic Mountain.
    for (const s of park?.shots ?? []) {
      effects.shot({ weapon: 'pistol', from: s.from, to: s.to, hit: s.hit ? 'monster' : 'world' });
      audio.shotAt('pistol', s.from);
    }
    if (park) park.shots.length = 0;
    // Ranger Kai's rifle out of the window, up the grade (specs/22-story.md#ranger-kai-rides-along): others see and hear it too.
    for (const s of story.kaiShots) {
      const from = new V3(s.from.x, s.from.y, s.from.z),
        to = new V3(s.to.x, s.to.y, s.to.z);
      const shot = { weapon: 'rifle' as const, from, to, hit: s.hit ? ('monster' as const) : ('world' as const) };
      effects.shot(shot);
      audio.shotAt('rifle', from);
      if (sharing) sentFx.shot(shot);
    }
    story.kaiShots.length = 0;
    // At five stars, the military's guns, rockets and shells at you (specs/32-wanted.md#five-stars-the-military): heard from where
    // they're fired, a round striking near you heard there; others see and hear them too.
    for (const shot of game.wanted?.strike?.shots.splice(0) ?? []) {
      if (shot.to !== shot.from) effects.shot(shot);
      audio.shotAt(shot.weapon === 'lmg' || shot.weapon === 'chaingun' || shot.weapon === 'rockets' ? shot.weapon : 'cannon', shot.from);
      if (shot.hit) audio.impact(shot.hit === 'vehicle' ? 'metal' : shot.hit === 'world' ? 'world' : 'flesh', shot.to);
      if (sharing) sentFx.shot(shot);
    }
    // Rockets in flight, their bursts, and an empty mount's click.
    const flying = [...game.rockets, ...othersFx.rockets()];
    effects.rockets(flying.filter((r) => !r.missile), 1 / 60);
    // Sidewinders larger, with smoke that hangs in the air (specs/39-military-vehicles.md#seeing-the-missiles).
    effects.missiles.update(flying.filter((r) => r.missile), game.paused ? 0 : Math.min(0.1, ticks.elapsed - lastDrawn), game.wind, rig.camera.getPosition());
    lastDrawn = ticks.elapsed;
    for (const b of game.blasts) {
      if (sharing) sentFx.blast(b);
      rig.shake.blast(fromEye(b.at), Boolean(b.big || b.shell));
      if (b.big || b.shell) effects.explosion(b.at);
      else effects.blast(b.at);
      audio.boom(b.at, b.big, b.shell);
    }
    game.blasts.length = 0;
    // Mr. Hangreen's pounds, his own and other players': dust rolling out and a deep boom.
    for (const p of [...game.pounds, ...remotes.pounds.map((q) => ({ ...q, radius: hangreenRules.pound.radius }))]) {
      effects.pound(p, p.radius);
      audio.boom(p, false);
      rig.shake.blast(fromEye(p), false);
    }
    game.pounds.length = 0;
    remotes.pounds.length = 0;
    // A brute's fists coming down (specs/19-monsters.md#the-monsters): a ring of dust and a thump.
    for (const s of monsters.slams.splice(0)) {
      const at = { x: s.x, y: monsters.monsters.find((m) => m.id === s.id)?.y ?? game.walker.y, z: s.z };
      effects.pound(at, 1.6);
      audio.slam(at);
      if (fromEye(at) < 12) rig.shake.blast(shakeRules.smallReach * 0.4, false);
    }
    // A headshot pings and a defeat knocks (specs/18-weapons.md#on-screen-and-in-your-ears).
    if (game.hitMark && game.hitMark !== lastMark) audio.hitMark(game.hitMark.kind);
    lastMark = game.hitMark;
    // Felled trees stand again once nobody's near.
    forest.now = game.time;
    forest.standAgain(hangreenRules.fell.back, hangreenRules.fell.away, [game.active, ...remotes.markers()]);
    if (game.dryFire) {
      audio.click();
      game.dryFire = false;
    }
    for (const swing of game.swings) {
      audio.swing(swing.hit);
      if (swing.hit) effects.thwack(swing.at);
      // Others see each swing of a bat, punch and claw (a wingblade's or a smash's thwack is theirs to see in the town).
      const move = swing.move ?? (swing.hand ? 'punch' : game.armory.current === 'bat' ? 'bat' : null);
      if (sharing && move) sentFx.swing({ move, hand: swing.hand, at: swing.hit ? swing.at : undefined });
      if (swing.move && swing.hand) lastSlash = { move: swing.move, hand: swing.hand, at: ticks.elapsed };
      else if (swing.hand) lastPunch = { hand: swing.hand, at: ticks.elapsed };
      else lastSwing = ticks.elapsed;
    }
    game.swings.length = 0;
    // A reload starts with the magazine (or the shotgun's pump), and ends with a click.
    const reloading = game.armory.reloading > 0;
    if (reloading && !wasReloading && game.armory.current) audio.reload(game.armory.current);
    else if (reloading !== wasReloading) audio.click();
    wasReloading = reloading;
  };
  const hold = () => {
    const weapon = game.armory.current;
    if (!weapon) return undefined;
    const swing = ticks.elapsed - lastSwing;
    const reload = weaponStats[weapon].reload;
    return {
      weapon,
      pitch: game.lookPitch,
      swing: swing < 0.45 ? swing / 0.45 : -1,
      recoil: Math.max(0, 1 - (ticks.elapsed - lastShot) / 0.15),
      ...(game.armory.reloading > 0 && reload ? { reload: Math.min(0.999, Math.max(0.001, 1 - game.armory.reloading / reload)) } : {}),
      ...(game.armory.aiming ? { aim: true } : {}),
      ...(game.rider ? { turn: game.lookYaw } : {}),
    };
  };
  /** Wolfclaw's swipe or jab under way, for his arms and legs. */
  const slash = (): Slash | undefined => {
    if (!lastSlash || game.powers.current !== 'claws') return undefined;
    const t = (ticks.elapsed - lastSlash.at) / slashTime;
    return t < 1 ? { move: lastSlash.move, hand: lastSlash.hand, t } : undefined;
  };
  /** A punch being thrown, for the hero's arms. */
  const punch = (): Punch | undefined => {
    if (!lastPunch || game.armory.current) return undefined;
    const t = (ticks.elapsed - lastPunch.at) / punchTime;
    return t < 1 ? { hand: lastPunch.hand, t } : undefined;
  };
  /** Eyeblast's eye beam (fingers to his visor, head along the beam, a crackle and sparks), and the arm out toward a web just shot. */
  const pose = () => {
    walker.visor = game.beam !== null;
    walker.gaze = game.beam ? new V3(0, 1.6 + Math.sin(game.lookPitch) * 10, -Math.cos(game.lookPitch) * 10) : null;
    if (game.beam && ticks.elapsed - lastBeam >= 0.15) {
      lastBeam = ticks.elapsed;
      audio.beam();
      if (game.beam.hit) effects.thwack(game.beam.to);
    }
    // The arm out toward a web just shot.
    walker.reach = lastWeb && ticks.elapsed - lastWeb.at < 0.3 ? new V3(0, Math.sin(lastWeb.pitch), -Math.cos(lastWeb.pitch)) : null;
  };
  /** Everything tied up in a web, you and other players too, and the swing lines. */
  const drawWebs = (dt: number) => {
    // Everything tied up in a web, you and other players too, and the swing lines.
    const town = townWebs({ traffic, wildlife, monsters, police });
    const others = remotes.webs();
    const w = game.walker;
    if (game.webbed > 0 && game.mode === 'foot') town.cocoons.push(personCocoon(w.x, w.y, w.z, w.yaw));
    for (const o of others.stuck) town.cocoons.push(personCocoon(o.x, o.y, o.z, o.yaw));
    const lines = [...others.lines];
    if (walker.web && !game.firstPerson) lines.push({ from: walker.rightHand(), to: walker.web });
    const beams = [...others.beams];
    if (game.beam) beams.push({ from: game.beam.from, to: game.beam.to });
    const cables = [...others.cables];
    if (walker.grapple && !game.firstPerson) cables.push({ from: walker.rightHand(), to: walker.grapple });
    webs.update(dt, town.cocoons, town.cars, lines, beams, cables, game.wingblades);
  };
  return { fireworks, hold, slash, punch, pose, drawWebs, lastVulcan: () => lastVulcan };
}
