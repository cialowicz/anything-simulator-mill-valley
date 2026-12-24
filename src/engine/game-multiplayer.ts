// Playing together (specs/31-multiplayer.md): the lobby and chat, the town's vehicles others
// claim and the wrecks you send, the shared town the server runs, other players drawn and heard,
// what they fire and set off, deathmatch and capture the flag, co-op's party story and Santa's
// rescue, running others over, riding along, and the pose you send. Installed by `startGame`
// (src/engine/game.ts), which calls `sync`, `step` and `sendPose` each frame.
import type { AppBase, Entity } from 'playcanvas';
import { hornOf } from '../audio/horns';
import type { SoundSystem } from '../audio/sound';
import type { Activities } from '../gameplay/activities';
import type { Emotes } from '../gameplay/emotes';
import type { Hero } from '../gameplay/character';
import type { SantaQuest } from '../gameplay/santa';
import type { GameClock } from '../gameplay/sky';
import type { Simulation } from '../gameplay/simulation';
import type { Story } from '../gameplay/story';
import type { horseHerd, townSystems } from '../gameplay/town-setup';
import type { Wanted } from '../gameplay/wanted';
import type { NetCast } from '../net/outbox';
import type { Settings } from '../settings';
import type { MillValley } from '../world/map';
import type { PlayerVehicleActor } from './actors';
import type { CameraRig } from './camera';
import type { Gore } from './gore';
import type { HorseRenderer } from './horse-actors';
import type { createHud } from './hud';
import type { browserStorage } from './settings-panel';
import { type ArenaGeometry, arenaGeometry } from '../gameplay/arena';
import { type ArenaId } from '../net/lobby';
import { ChatBar } from './chat-bar';
import { type CopHit, escortBlast, escortTargets } from '../gameplay/escort-hits';
import { Effects } from './effects';
import { FlagMarkers } from './flags';
import { FxOutbox } from '../net/outbox';
import { HelpUp } from '../gameplay/help-up';
import { type LobbyClient } from '../net/client';
import { LobbyPanel } from './lobby-panel';
import { MatchPlay, pvpHit } from '../gameplay/match-play';
import { RemoteFx } from './remote-fx';
import { escortPoses, localPose, RemotePlayers } from './remote-players';
import { SharedTown } from '../net/shared-town';
import { Vec3 } from 'playcanvas';
import { clamp } from '../physics/math';
import { playerStatus, poseDue, presenceRules } from '../net/presence';

/** What playing together needs of the game around it. */
export interface MultiplayerSetting {
  app: AppBase;
  world: MillValley;
  game: Simulation;
  storage: ReturnType<typeof browserStorage>;
  settings: Settings;
  clock: GameClock;
  weatherClock: { hours: number };
  ticks: { elapsed: number };
  /** Who you are now, and starting play from the lobby's Enter game (or Go to a player). */
  hero: () => Hero;
  enterGame: (pointerType: string | undefined) => void;
  audio: SoundSystem;
  camera: Entity;
  rig: CameraRig;
  fromEye: (at: { x: number; y: number; z: number }) => number;
  hud: ReturnType<typeof createHud>;
  town: ReturnType<typeof townSystems>;
  horses: ReturnType<typeof horseHerd>;
  horseActors: HorseRenderer | null;
  gore: Gore;
  story: Story;
  santa: () => SantaQuest;
  /** Your vehicles as drawn, by id. */
  vehicles: Map<string, PlayerVehicleActor>;
  extraKeys: Record<string, () => void>;
  emoting: Emotes;
  wanted: Wanted;
  activities: Activities;
  /** Mesozoic Mountain's cast with you, sent with your pose. */
  parkOut: { cast: NetCast | null };
  /** How your hero holds the weapon now. */
  hold: () => ReturnType<ReturnType<typeof import('./game-weapons').installWeapons>['hold']>;
}

export function installMultiplayer(setting: MultiplayerSetting) {
  const { app, world, game, storage, settings, clock, weatherClock, enterGame, audio, camera, rig, fromEye, hud, town, horses, horseActors, gore, story, vehicles, extraKeys, ticks, emoting, wanted, activities, parkOut } = setting;
  const { traffic, wildlife, monsters, police, sealife } = town;
  const chatBar = new ChatBar((text) => lobby.client?.send({ t: 'chat', text }));
  const lobby = new LobbyPanel(storage, () => setting.hero().name, enterGame, {
    look: () => setting.hero().look,
    sky: () => ({ time: settings.time, weather: settings.weather, season: settings.season, hour: clock.base, hours: weatherClock.hours }),
    chat: (line) => chatBar.add(line),
    goTo: (id, pointerType) => {
      const p = remotes.poseOf(id);
      if (p) {
        // 3 m behind them, facing their way, on the ground or the water's surface under them.
        const x = p.x + Math.sin(p.yaw) * 3,
          z = p.z + Math.cos(p.yaw) * 3;
        const from = { x: game.walker.x, z: game.walker.z };
        game.travel({ x, z, yaw: p.yaw });
        if (game.walker.x !== from.x || game.walker.z !== from.z) {
          const surface = game.water?.surface(x, z, game.time);
          if (surface !== undefined && surface > game.walker.y) game.walker.y = surface;
          lobby.client?.send({ t: 'went', to: id });
        }
      }
      enterGame(pointerType);
    },
  });
  void lobby.probe();
  // The town's vehicles others drive are theirs: the copy here goes until they leave it, where they left it.
  const leftAt = new Map<string, string>();
  const applyClaims = (client: LobbyClient | null) => {
    const me = client?.status === 'open' ? client.id : null;
    const list = me ? (client!.view?.vehicles ?? []) : [];
    const listed = new Set<string>();
    // Those the server keeps somewhere or damaged stay as it says (docs/object-model-design.md).
    game.recorded.clear();
    for (const v of list) {
      // A player's own vehicle: theirs to keep (src/engine/remote-players.ts draws others').
      if (v.own !== undefined) continue;
      listed.add(v.id);
      if (!v.by && (v.at || v.dm)) game.recorded.add(v.id);
      if (!v.by && v.dm) game.applyRecord(v.id, v.dm);
      if (v.by && v.by !== me) {
        // Two got in at once, and the server gave it to the other: out of this copy, beside it.
        if (game.current?.id === v.id) game.putOut(v.id, `${client!.view?.players.find((p) => p.id === v.by)?.name ?? 'Someone'} got in first`);
        if (!game.isElsewhere(v.id)) game.driveElsewhere(v.id);
        leftAt.delete(v.id);
      } else if (!v.by) {
        const key = v.at ? [...v.at, ...(v.trailer ?? [])].join(',') : '';
        if (game.isElsewhere(v.id) || leftAt.get(v.id) !== key) {
          game.leftElsewhere(v.id, v.at, v.trailer);
          leftAt.set(v.id, key);
        }
      }
    }
    // Out of the lobby (or forgotten by it): everything set aside comes back.
    for (const e of game.allVehicleIds()) if (!listed.has(e) && game.isElsewhere(e)) game.leftElsewhere(e);
  };
  let wrecksSent = -Infinity;
  const sendWrecks = (client: LobbyClient | null) => {
    if (!game.wrecked.size || game.time - wrecksSent < 0.25) return;
    wrecksSent = game.time;
    if (client?.status === 'open')
      for (const id of game.wrecked) {
        const e = game.entry(id);
        if (!e) continue;
        const dm = { cd: Math.round(e.condition), ...(e.burning !== undefined ? { fi: 1 as const } : {}), ...(e.burnt ? { bt: 1 as const } : {}) };
        if (!game.isOwnVehicle(e)) {
          client.send({ t: 'wreck', vid: id, ...dm });
          continue;
        }
        // A car of your own, left standing and hit: where it stands now too (its model's origin
        // and rotation), told again while it's still moving.
        const b = e.physics.body;
        const o = b.position.add(b.up.scale(-e.physics.cgHeight));
        const r2 = (v: number) => Math.round(v * 100) / 100;
        const r4 = (v: number) => Math.round(v * 10000) / 10000;
        client.send({ t: 'wreck', vid: id, ...dm, ow: 1, at: [r2(o.x), r2(o.y), r2(o.z), r4(b.orientation.x), r4(b.orientation.y), r4(b.orientation.z), r4(b.orientation.w)] });
      }
    const moving = [...game.wrecked].filter((id) => {
      const e = game.entry(id);
      return !!e && game.isOwnVehicle(e) && e.physics.body.velocity.length() > 0.2;
    });
    game.wrecked.clear();
    for (const id of moving) game.wrecked.add(id);
  };
  // In the lobby, the server runs the town: this device mirrors it (src/net/shared-town.ts).
  const sharedTown = new SharedTown({ traffic, wildlife, monsters, police, dinos: town.dinos, baldHill: town.baldHill, sealife, horses }, () => lobby.client, game);
  const syncSharedTown = () => {
    const client = lobby.client;
    if (client) {
      client.onEffects ??= (list) => {
        sharedTown.apply(list);
        for (const e of list) {
          if (e.k === 'shot') matchPlay.shot(e.by, e.n, e.push, e.w);
          // A friend is helping you up (specs/31-multiplayer.md#helping-each-other-up).
          if (e.k === 'help') game.helpUp?.helped(client.view?.players.find((p) => p.id === e.by)?.name ?? 'A friend', { x: e.at[0], z: e.at[1] });
        }
      };
      client.onTook ??= (id, car) => sharedTown.took(id, car);
    }
    applyClaims(client);
    // Town vehicles damaged here while they stood idle: the server keeps the worst anyone saw.
    sendWrecks(client);
    staleBanner.hidden = !client?.stale;
    const sharing = !!client?.sharedTown;
    if (sharing === !!game.shared) return;
    sharedTown.clear();
    if (sharing) {
      game.shared = sharedTown;
      game.npcs = sharedTown;
    } else {
      // Back to this device's own town.
      game.shared = undefined;
      game.npcs = settings.traffic ? traffic : undefined;
      if (settings.traffic) traffic.spawnAll(game.active, 25, 700);
    }
  };
  const remotes = new RemotePlayers(app, world, () => lobby.client, (x, y, z) => {
    const cam = camera.camera!;
    const toPoint = new Vec3(x, y, z).sub(camera.getPosition());
    if (toPoint.dot(camera.forward) <= 0) return null;
    const screen = cam.worldToScreen(new Vec3(x, y, z), new Vec3());
    return { x: screen.x, y: screen.y };
  });
  hud.players = () => remotes.markers();
  // Where something in the shared town holds a player (specs/31-multiplayer.md#held-players), yours or another's.
  game.grips = (on, id) => (game.shared ? sharedTown.grip(on, id) : on === 'dino' ? (town.dinos?.grip(id) ?? null) : on === 'baldhill' ? (town.baldHill?.grip(id) ?? null) : null);
  remotes.grips = game.grips;
  remotes.onBitten = (p, look) => {
    if (game.gore) gore.bite({ x: p.x, y: p.y, z: p.z, yaw: p.yaw }, p.bt === 2 ? look : null);
  };
  remotes.horses = horses;
  remotes.saddle = (id) => horseActors?.saddle(id) ?? null;
  // Other players' vehicles are solid where they're drawn; not the one you ride in.
  // Other players' vehicles, and the police cars chasing them, are solid where they're drawn.
  game.others = { onFoot: () => remotes.onFoot(), obstacles: (x, z, r) => [...remotes.obstacles(x, z, r, game.mode === 'passenger' ? game.passenger?.driver : undefined), ...othersFx.obstacles(x, z, r)] };
  // A page older than the game the Mac serves says so, with a reload.
  const staleBanner = document.getElementById('stale-build')!;
  staleBanner.querySelector('button')!.addEventListener('click', () => location.reload());

  // Deathmatch and capture the flag (specs/31-multiplayer.md#matches): the server keeps the
  // score and the flags; this device plays its part.
  const matchPlay = new MatchPlay(game, (m) => lobby.client?.send(m), () => remotes.markers());
  // Co-op: a knockout waits for a friend, and friends lying down can be helped up (specs/31-multiplayer.md#helping-each-other-up).
  const inCoop = () => {
    const v = lobby.client?.status === 'open' ? lobby.client.view : null;
    return !!v?.playing && v.mode === 'coop';
  };
  game.helpUp = new HelpUp(
    game,
    (to) => lobby.client?.send({ t: 'help', to }),
    () => (inCoop() ? remotes.downed() : []),
    () => inCoop() && remotes.markers().length > 0,
  );
  const flagMarkers = new FlagMarkers(app);
  const arenas = new Map<ArenaId, ArenaGeometry>();
  const arenaOf = (id: ArenaId) => {
    let a = arenas.get(id);
    if (!a) arenas.set(id, (a = arenaGeometry(world, id)));
    return a;
  };
  /** The match on now, as the lobby has it. */
  const currentMatch = () => {
    const client = lobby.client;
    // Through a blip too: ending the match here and starting it again would respawn you healed.
    const v = client?.status === 'open' || client?.reconnecting ? client.view : null;
    return v?.playing && v.match ? { client: client!, view: v, match: v.match } : null;
  };
  /** Where player `id` is drawn: you, or another player. */
  const playerAt = (id: string) => {
    if (id === lobby.client?.id) return game.active;
    return remotes.poseOf(id);
  };
  const flagsNow = () => {
    const m = currentMatch();
    return m ? FlagMarkers.where(m.match, arenaOf(m.match.arena), playerAt) : null;
  };
  hud.arena = () => {
    const m = currentMatch();
    if (!m) return null;
    const a = arenaOf(m.match.arena);
    const where = flagsNow();
    const flags = where ? (['red', 'blue'] as const).flatMap((t) => (where[t] ? [{ x: where[t]!.x, z: where[t]!.z, color: presenceRules.teamColors[t] }] : [])) : [];
    return { x: a.center.x, z: a.center.z, radius: a.radius, flags };
  };
  const scoreboard = document.getElementById('scoreboard')!;
  let scoreText = '';
  /** Starts and ends this device's part in a match, and keeps the scoreboard. */
  const syncMatch = () => {
    const m = currentMatch();
    const on = !!m && !m.match.over;
    if (on && !matchPlay.active) {
      const client = m!.client;
      const team = m!.match.mode === 'ctf' ? (m!.view.players.find((p) => p.id === client.id)?.team ?? null) : null;
      matchPlay.start(arenaOf(m!.match.arena), team);
      game.rivals = {
        targets: (x, z, range) =>
          remotes.rivalTargets(x, z, range, (to, n, push, w) => {
            const hit = pvpHit(game, n, w);
            client.pvp(to, hit.n, [push.x, push.z], hit.w);
          }),
      };
    } else if (!on && matchPlay.active) {
      matchPlay.end();
      game.rivals = undefined;
    }
    document.body.classList.toggle('in-match', !!m);
    scoreboard.hidden = !m;
    if (!m) return;
    const { match, view, client } = m;
    const left = Math.max(0, Math.ceil(match.endsAt - client.serverNow()));
    const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    const name = (id: string) => view.players.find((p) => p.id === id)?.name ?? 'Someone';
    let score: [string, string][] = [];
    let flags = '';
    if (match.mode === 'ctf') {
      score = [
        [`Red ${match.score.red ?? 0}`, 'red'],
        ['–', ''],
        [`${match.score.blue ?? 0} Blue`, 'blue'],
      ];
      const said = (t: 'red' | 'blue') => {
        const f = match.flags![t];
        return f.at === 'home' ? 'home' : f.at === 'dropped' ? 'dropped' : `with ${name(f.by)}`;
      };
      flags = `Red flag ${said('red')} · Blue flag ${said('blue')}`;
    } else {
      const ranked = Object.entries(match.score).sort((a, b) => b[1] - a[1]);
      const top = ranked.slice(0, 3);
      score = top.map(([id, n]) => [`${name(id)} ${n}`, '']);
      if (client.id && !top.some(([id]) => id === client.id)) score.push([`You ${match.score[client.id] ?? 0}`, '']);
      if (!score.length) score = [['No knockouts yet', '']];
    }
    const text = JSON.stringify([clock, score, flags, match.over?.text ?? '']);
    if (text === scoreText) return;
    scoreText = text;
    (scoreboard.querySelector('.clock') as HTMLElement).textContent = clock;
    const s = scoreboard.querySelector('.score') as HTMLElement;
    s.replaceChildren(
      ...score.map(([t, team], i) => {
        const b = document.createElement('b');
        b.textContent = (i && match.mode !== 'ctf' ? ' · ' : ' ') + t;
        if (team) b.className = team;
        return b;
      }),
    );
    (scoreboard.querySelector('.flags') as HTMLElement).textContent = flags;
    (scoreboard.querySelector('.result') as HTMLElement).textContent = match.over?.text ?? '';
  };
  // Co-op (specs/31-multiplayer.md#co-op): the party's story, shared through the server.
  let lastParty: unknown;
  const syncParty = () => {
    const client = lobby.client;
    const v = client?.status === 'open' ? client.view : null;
    const party = v?.playing && v.mode === 'coop' ? v.party : undefined;
    if (party && client) {
      if (!story.inParty) story.joinParty(party.progress, { send: (p) => client.send({ t: 'story', p }), takeGoo: (id) => client.send({ t: 'goo', id }) });
      // Santa's rescue is the party's too (specs/48-seasons.md#santa).
      const santa = setting.santa();
      if (!santa.inParty) santa.joinParty(party.progress.santa, { send: (s) => client.send({ t: 'santa', s }) });
      if (party === lastParty) return;
      lastParty = party;
      // With the shared town, the server runs the story's monsters.
      const world = client.sharedTown ? (party.world ?? { wave: false, left: 0, nest: null, goo: [] }) : null;
      if (story.partyUpdate(party.progress, world)) game.message(`New mission: ${story.objective(game).text}`, 4);
      const rescue = santa.partyUpdate(party.progress.santa);
      if (rescue && clock.season === 'winter') game.message(rescue, 4);
    } else if (story.inParty || setting.santa().inParty) {
      story.leaveParty();
      setting.santa().leaveParty();
      lastParty = undefined;
    }
  };
  /** Each other player your vehicle runs into, at most once a second each. */
  const runOver = new Map<string, number>();
  const hitWithVehicle = () => {
    const e = game.current;
    const client = lobby.client;
    if (!matchPlay.active || !e || !client) return;
    const speed = Math.abs(e.physics.speed);
    if (speed <= 4) return;
    const v = e.physics.body.velocity;
    const circles = e.physics.footprint();
    for (const o of remotes.onFoot()) {
      if (ticks.elapsed - (runOver.get(o.id) ?? -Infinity) < 1) continue;
      if (!circles.some((c) => Math.hypot(c.x - o.x, c.z - o.z) < c.radius + 0.4 && o.y < c.y1 && o.y + 1.8 > c.y0)) continue;
      runOver.set(o.id, ticks.elapsed);
      client.pvp(o.id, Math.min(200, Math.round(12 * (speed - 4))), [clamp(v.x, -50, 50), clamp(v.z, -50, 50)], 'runover');
    }
  };
  // Riding along in others' vehicles, and others riding in yours.
  game.rides = remotes;
  remotes.own = () => {
    const c = game.current;
    const v = c && vehicles.get(c.id);
    return c && v ? { root: v.entity, built: v.built, model: c.model, speed: c.physics.speed } : null;
  };
  remotes.onBoard = (name) => game.message(`${name} hopped in`);
  const openChat = () => {
    if (lobby.client?.status === 'open') chatBar.show();
  };
  extraKeys.Enter = openChat;
  extraKeys.NumpadEnter = openChat;
  extraKeys.KeyT = openChat;
  let poseTime = 0;
  const drawnVehicle = (id: string) => {
    const v = vehicles.get(id);
    return v ? { position: v.entity.getPosition(), rotation: v.entity.getRotation() } : null;
  };
  extraKeys.KeyH = () => {
    const spec = game.current?.spec;
    if (!game.car) return;
    const bell = spec?.kind === 'car' && spec.bike === 'bicycle';
    audio.honk(bell, hornOf(spec?.kind === 'car' ? spec.style : undefined));
    if (lobby.client?.status === 'open') sentFx.honk(bell);
    // On the story's business, the police let you off (specs/32-wanted.md#official-mayoral-business).
    game.honked();
    // A horn sends the island's raptors and compys running.
    if (!bell) {
      if (game.shared) lobby.client?.townEvent({ k: 'alarm', x: game.active.x, z: game.active.z, r: 30 });
      else for (const herd of [town.dinos, town.baldHill]) herd?.scare(game.active.x, game.active.z);
    }
  };
  // Weapons: shots and swings become tracers, puffs and sounds; the hero holds the weapon.
  const effects = new Effects(app);
  // In the lobby, what you fire and set off goes out with your pose, and others' plays here
  // (specs/31-multiplayer.md#what-everyone-sees-and-hears).
  const sentFx = new FxOutbox();
  const othersFx = new RemoteFx(app, world, () => lobby.client, effects, audio, (id) => remotes.poseOf(id), (id, a) => remotes.act(id, a));
  othersFx.onBlast = (at, big) => rig.shake.blast(fromEye(at), big);
  othersFx.dented = (id, d) => remotes.dent(id, d);
  // Other players' chasing cruisers can be hit: each hit goes to the player whose device drives them.
  const copHit: CopHit = (owner, vid, n, push) => lobby.client?.cop(owner, vid, n, [push.x, push.z]);
  othersFx.onEscortHit = copHit;
  // Their cars left standing too, without it being an offense: each hit goes to its owner.
  const carHit: CopHit = (owner, vid, n, push) => lobby.client?.car(owner, vid, n, [push.x, push.z]);
  remotes.onLeftHit = carHit;
  game.escorts = {
    targets: (x, z, range) => [...escortTargets(othersFx.drawnEscorts(), x, z, range, copHit), ...escortTargets(remotes.leftDrawn(), x, z, range, carHit, false)],
    blast: (point, power) => {
      escortBlast(remotes.leftDrawn(), point, power, carHit);
      return escortBlast(othersFx.drawnEscorts(), point, power, copHit);
    },
  };
  /** The dents of the vehicle you drive that others have been sent. */
  let sentDents: { entry: object; count: number } | null = null;
  /** The shared town, the match and the party, from the lobby's view: first thing each frame. */
  const sync = () => {
    syncSharedTown();
    syncMatch();
    syncParty();
  };
  /** A match's part, running others over, and the flags: each frame the game runs. */
  const step = (dt: number) => {
    matchPlay.step(dt);
    hitWithVehicle();
    flagMarkers.update(flagsNow(), ticks.elapsed);
  };
  /** Where you are and what you're doing, for the others, 15 times a second. */
  const sendPose = (dt: number) => {
    const due = poseDue(poseTime, dt);
    poseTime = due.timer;
    if (due.send && lobby.client?.status === 'open') {
      // New dents in what you drive go to the others, who press them into their copy of it.
      // Getting into one already dented sends its last dozen.
      const driven = game.current;
      if (!driven) sentDents = null;
      else {
        if (sentDents?.entry !== driven) sentDents = { entry: driven, count: Math.max(0, driven.dents.length - 12) };
        for (let i = sentDents.count; i < driven.dents.length; i++) sentFx.dent(driven.dents[i]);
        sentDents.count = driven.dents.length;
      }
      const sent = localPose(game, drawnVehicle, setting.hold());
      const pose = sent?.k === 'foot' && emoting.shown ? { ...sent, em: emoting.shown } : sent;
      // What you're up to, shown before your name on others' screens.
      const st = playerStatus({ jailed: wanted.jailed, down: game.knockedOut > 0, wanted: wanted.stars > 0, activity: activities.running !== null, typing: chatBar.open });
      if (pose) lobby.client.sendPose(st ? { ...pose, st } : pose, { fx: sentFx.take(), rockets: game.rockets, escorts: escortPoses(game, drawnVehicle), cast: parkOut.cast });
    }
  };
  return { lobby, chatBar, remotes, sharedTown, currentMatch, effects, sentFx, othersFx, matchPlay, sync, step, sendPose };
}
