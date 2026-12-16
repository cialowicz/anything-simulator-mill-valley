import { describe, expect, it } from 'vitest';
import { Lobby, cleanName, lobbyRules } from '../../src/net/lobby';
import { halloweenDusk } from '../../src/net/town-clock';
import type { NetPose } from '../../src/net/presence';
import { freshParty, type PartyProgress } from '../../src/net/party';

/** Joins and returns the new seat's id, failing the test on a refusal. */
function seat(lobby: Lobby, token: string, name: string, now = 0) {
  const r = lobby.join(token, name, now);
  if (!r.ok) throw new Error(r.reason);
  return r.id;
}

const names = (lobby: Lobby) => lobby.view().players.map((p) => p.name);
const player = (lobby: Lobby, id: string) => lobby.view().players.find((p) => p.id === id)!;

describe('names', () => {
  it('trims, collapses spaces, removes control characters and cuts to 16', () => {
    expect(cleanName('  Sam   the\tGreat  ')).toBe('Sam the Great');
    expect(cleanName('A\u0000B\u001fC\u007f')).toBe('ABC');
    expect(cleanName('Maximilian Alexander')).toBe('Maximilian Alexa');
    expect(cleanName('   ')).toBe('Player');
    expect(cleanName(42 as unknown as string)).toBe('Player');
  });

  it('numbers a name already taken, ignoring case', () => {
    const lobby = new Lobby();
    seat(lobby, 'a', 'Sam');
    seat(lobby, 'b', 'sam');
    seat(lobby, 'c', 'SAM');
    expect(names(lobby)).toEqual(['Sam', 'sam 2', 'SAM 3']);
  });

  it('keeps your own name when you rename to it, and numbers a clash', () => {
    const lobby = new Lobby();
    const a = seat(lobby, 'a', 'Sam');
    const b = seat(lobby, 'b', 'Leo');
    expect(lobby.rename(a, 'Sam').ok).toBe(true);
    expect(player(lobby, a).name).toBe('Sam');
    lobby.rename(b, 'Sam');
    expect(player(lobby, b).name).toBe('Sam 2');
  });
});

describe('seats', () => {
  it('seats up to 12 and refuses the 13th', () => {
    const lobby = new Lobby();
    for (let i = 0; i < lobbyRules.maxPlayers; i++) seat(lobby, 't' + i, 'P' + i);
    const r = lobby.join('late', 'Late', 0);
    expect(r).toEqual({ ok: false, reason: 'The game is full (12 players).' });
    expect(lobby.view().players).toHaveLength(12);
  });

  it('makes the first player host and hands over to the longest-seated when the host leaves', () => {
    const lobby = new Lobby();
    const a = seat(lobby, 'a', 'Dad');
    const b = seat(lobby, 'b', 'Sam');
    seat(lobby, 'c', 'Leo');
    expect(lobby.view().host).toBe(a);
    lobby.leave(a, 1);
    expect(lobby.view().host).toBe(b);
    expect(lobby.chat.at(-1)?.text).toBe('Sam is now the host.');
  });

  // The role went to the first seat even if it was away, leaving nobody able to start or end.
  it('hands the host to someone who is here, not someone away', () => {
    const lobby = new Lobby();
    const a = seat(lobby, 'a', 'Dad');
    const b = seat(lobby, 'b', 'Sam');
    const c = seat(lobby, 'c', 'Leo');
    lobby.disconnect(b, 1);
    lobby.leave(a, 2);
    expect(lobby.view().host).toBe(c);
    expect(lobby.chat.at(-1)?.text).toBe('Leo is now the host.');
  });

  it('keeps a dropped seat for 60 seconds, then frees it', () => {
    const lobby = new Lobby();
    const a = seat(lobby, 'a', 'Dad');
    const b = seat(lobby, 'b', 'Sam');
    lobby.disconnect(b, 10);
    expect(player(lobby, b).away).toBe(true);
    expect(lobby.expire(69)).toBe(false);
    expect(player(lobby, b)).toBeDefined();
    expect(lobby.expire(70)).toBe(true);
    expect(lobby.view().players.map((p) => p.id)).toEqual([a]);
    expect(lobby.chat.at(-1)?.text).toBe('Sam left.');
  });

  it('gives a returning token its seat back, with name, team and host', () => {
    const lobby = new Lobby();
    const a = seat(lobby, 'a', 'Dad');
    seat(lobby, 'b', 'Sam');
    lobby.setMode(a, 'ctf');
    lobby.disconnect(a, 5);
    const again = lobby.join('a', 'Someone else', 30);
    expect(again).toEqual({ ok: true, id: a, returning: true });
    expect(player(lobby, a)).toMatchObject({ name: 'Dad', team: 'red', away: false });
    expect(lobby.view().host).toBe(a);
  });

  it('never shows tokens', () => {
    const lobby = new Lobby();
    seat(lobby, 'secret-token', 'Dad');
    expect(JSON.stringify(lobby.view())).not.toContain('secret-token');
  });
});

describe('game type, arena and teams', () => {
  it('lets only the host pick the type and arena', () => {
    const lobby = new Lobby();
    const a = seat(lobby, 'a', 'Dad');
    const b = seat(lobby, 'b', 'Sam');
    expect(lobby.setMode(b, 'deathmatch')).toEqual({ ok: false, reason: 'Only the host can do that.' });
    expect(lobby.setMode(a, 'deathmatch').ok).toBe(true);
    expect(lobby.setArena(a, 'airfield').ok).toBe(true);
    expect(lobby.view()).toMatchObject({ mode: 'deathmatch', arena: 'airfield' });
    expect(lobby.setMode(a, 'tag' as never).ok).toBe(false);
    expect(lobby.setArena(a, 'moon' as never).ok).toBe(false);
  });

  it('starts as co-op downtown and keeps the arena across types', () => {
    const lobby = new Lobby();
    const a = seat(lobby, 'a', 'Dad');
    expect(lobby.view()).toMatchObject({ mode: 'coop', arena: 'downtown' });
    lobby.setArena(a, 'school');
    lobby.setMode(a, 'ctf');
    lobby.setMode(a, 'coop');
    expect(lobby.view().arena).toBe('school');
  });

  it('deals teams to the smaller side in join order when switching to capture the flag, ties to red', () => {
    const lobby = new Lobby();
    const ids = ['Dad', 'Sam', 'Leo', 'Max', 'Ben'].map((n, i) => seat(lobby, 't' + i, n));
    expect(ids.map((id) => player(lobby, id).team)).toEqual([null, null, null, null, null]);
    lobby.setMode(ids[0], 'ctf');
    expect(ids.map((id) => player(lobby, id).team)).toEqual(['red', 'blue', 'red', 'blue', 'red']);
    const late = seat(lobby, 'late', 'Late');
    expect(player(lobby, late).team).toBe('blue');
    lobby.setMode(ids[0], 'deathmatch');
    expect(lobby.view().players.every((p) => p.team === null)).toBe(true);
  });

  it('lets players switch teams themselves, only in capture the flag', () => {
    const lobby = new Lobby();
    const a = seat(lobby, 'a', 'Dad');
    const b = seat(lobby, 'b', 'Sam');
    expect(lobby.setTeam(b, 'red').ok).toBe(false);
    lobby.setMode(a, 'ctf');
    expect(lobby.setTeam(b, 'red').ok).toBe(true);
    expect(player(lobby, b).team).toBe('red');
    expect(lobby.setTeam(b, 'green' as never).ok).toBe(false);
  });

  it('shuffles as evenly as possible', () => {
    const lobby = new Lobby();
    const ids = ['A', 'B', 'C', 'D', 'E'].map((n, i) => seat(lobby, 't' + i, n));
    lobby.setMode(ids[0], 'ctf');
    for (const id of ids.slice(1)) lobby.setTeam(id, 'blue');
    let i = 0;
    const rand = () => [0.9, 0.1, 0.5, 0.3, 0.7][i++ % 5];
    expect(lobby.shuffle(ids[1], rand).ok).toBe(false);
    expect(lobby.shuffle(ids[0], rand).ok).toBe(true);
    const teams = lobby.view().players.map((p) => p.team);
    expect(teams.filter((t) => t === 'red')).toHaveLength(3);
    expect(teams.filter((t) => t === 'blue')).toHaveLength(2);
  });
});

describe('ready, start and end', () => {
  it('starts only when every connected player is ready, and only for the host', () => {
    const lobby = new Lobby();
    const a = seat(lobby, 'a', 'Dad');
    const b = seat(lobby, 'b', 'Sam');
    const c = seat(lobby, 'c', 'Leo');
    lobby.setReady(a, true);
    expect(lobby.start(a)).toEqual({ ok: false, reason: 'Waiting for Sam and Leo to be ready.' });
    lobby.setReady(b, true);
    lobby.disconnect(c, 1);
    expect(lobby.start(b)).toEqual({ ok: false, reason: 'Only the host can do that.' });
    expect(lobby.start(a).ok).toBe(true);
    expect(lobby.view().playing).toBe(true);
    expect(lobby.chat.at(-1)?.text).toBe('Dad started Co-op.');
  });

  it('needs someone connected on each team for capture the flag', () => {
    const lobby = new Lobby();
    const a = seat(lobby, 'a', 'Dad');
    const b = seat(lobby, 'b', 'Sam');
    lobby.setMode(a, 'ctf');
    lobby.setTeam(b, 'red');
    lobby.setReady(a, true);
    lobby.setReady(b, true);
    expect(lobby.start(a)).toEqual({ ok: false, reason: 'Each team needs at least one player.' });
    lobby.setTeam(b, 'blue');
    expect(lobby.start(a).ok).toBe(true);
    expect(lobby.chat.at(-1)?.text).toBe('Dad started Capture the flag at Downtown Mill Valley.');
  });

  it('unreadies everyone when the type or arena changes, and when the game ends', () => {
    const lobby = new Lobby();
    const a = seat(lobby, 'a', 'Dad');
    const b = seat(lobby, 'b', 'Sam');
    const allReady = () => lobby.view().players.every((p) => p.ready);
    lobby.setReady(a, true);
    lobby.setReady(b, true);
    lobby.setMode(a, 'deathmatch');
    expect(lobby.view().players.some((p) => p.ready)).toBe(false);
    lobby.setReady(a, true);
    lobby.setReady(b, true);
    expect(allReady()).toBe(true);
    lobby.setArena(a, 'school');
    expect(lobby.view().players.some((p) => p.ready)).toBe(false);
    lobby.setReady(a, true);
    lobby.setReady(b, true);
    lobby.start(a);
    expect(lobby.setMode(a, 'coop')).toEqual({ ok: false, reason: 'End the game first.' });
    expect(lobby.end(b).ok).toBe(false);
    expect(lobby.end(a).ok).toBe(true);
    expect(lobby.view().playing).toBe(false);
    expect(lobby.view().players.some((p) => p.ready)).toBe(false);
  });
});

describe('chat', () => {
  it('cuts long messages, ignores empty ones and keeps the last 50 lines', () => {
    const lobby = new Lobby();
    const a = seat(lobby, 'a', 'Dad');
    expect(lobby.say(a, '   ', 0).ok).toBe(false);
    lobby.say(a, 'x'.repeat(300), 0);
    expect(lobby.chat.at(-1)).toMatchObject({ from: 'Dad', text: 'x'.repeat(200) });
    for (let i = 0; i < 60; i++) lobby.say(a, 'line ' + i, 10 + i * 2);
    expect(lobby.chat).toHaveLength(50);
    expect(lobby.chat.at(-1)?.text).toBe('line 59');
  });

  it('allows 5 messages in any 5 seconds', () => {
    const lobby = new Lobby();
    const a = seat(lobby, 'a', 'Dad');
    for (let i = 0; i < 5; i++) expect(lobby.say(a, 'hi', 1 + i * 0.1).ok).toBe(true);
    expect(lobby.say(a, 'hi', 1.6)).toEqual({ ok: false, reason: 'Slow down.' });
    expect(lobby.say(a, 'hi', 6.05).ok).toBe(true);
  });

  it('announces joins and leaves', () => {
    const lobby = new Lobby();
    const a = seat(lobby, 'a', 'Dad');
    seat(lobby, 'b', 'Sam');
    lobby.leave(a, 1);
    expect(lobby.chat.map((l) => l.text)).toEqual(['Dad joined.', 'Sam joined.', 'Dad left.', 'Sam is now the host.']);
    expect(lobby.chat.every((l) => l.from === null)).toBe(true);
  });
});

describe('in the town together', () => {
  it('shares each look, none until sent', () => {
    const lobby = new Lobby();
    const a = seat(lobby, 'a', 'Dad');
    expect(player(lobby, a).look).toBeNull();
    expect(lobby.setLook(a, { skin: 1, hairStyle: 'short' }).ok).toBe(true);
    expect(player(lobby, a).look).toEqual({ skin: 1, hairStyle: 'short' });
  });

  it('announces a player going to another', () => {
    const lobby = new Lobby();
    const a = seat(lobby, 'a', 'Dad');
    const b = seat(lobby, 'b', 'Leo');
    expect(lobby.went(b, a, 1).ok).toBe(true);
    expect(lobby.chat.at(-1)).toMatchObject({ from: null, text: 'Leo went to Dad.' });
    expect(lobby.went(b, b, 2).ok).toBe(false);
    expect(lobby.went(b, 'p99', 3).ok).toBe(false);
  });

  it('has no going to others during a match', () => {
    const lobby = new Lobby();
    const a = seat(lobby, 'a', 'Dad');
    const b = seat(lobby, 'b', 'Leo');
    lobby.setMode(a, 'deathmatch');
    lobby.setReady(a, true);
    lobby.setReady(b, true);
    lobby.start(a);
    expect(lobby.went(b, a, 1)).toEqual({ ok: false, reason: 'Not during a match.' });
    lobby.end(a);
    expect(lobby.went(b, a, 2).ok).toBe(true);
  });

  it('counts going to others against the chat limit', () => {
    const lobby = new Lobby();
    const a = seat(lobby, 'a', 'Dad');
    const b = seat(lobby, 'b', 'Leo');
    for (let i = 0; i < 5; i++) expect(lobby.went(b, a, 1 + i * 0.1).ok).toBe(true);
    expect(lobby.went(b, a, 1.6)).toEqual({ ok: false, reason: 'Slow down.' });
  });
});

describe('one time of day', () => {
  it('lets only the host set the time and weather, and announces it', () => {
    const lobby = new Lobby();
    const dad = seat(lobby, 'a', 'Dad');
    const sam = seat(lobby, 'b', 'Sam');
    expect(lobby.setSky(sam, { time: 'night', weather: 'clear' }, 10)).toEqual({ ok: false, reason: 'Only the host can do that.' });
    expect(lobby.sky(10)).toMatchObject({ time: 'cycle', weather: 'changing' });
    expect(lobby.setSky(dad, { time: 'sunset', weather: 'changing' }, 10)).toEqual({ ok: true });
    expect(lobby.sky(100)).toMatchObject({ time: 'sunset', hour: 19.75 });
    expect(lobby.chat.at(-1)?.text).toBe('Dad set the time to sunset.');
    lobby.setSky(dad, { time: 'cycle', weather: 'stormy' }, 20);
    expect(lobby.chat.slice(-2).map((l) => l.text)).toEqual(['Dad let the day go by.', 'Dad set the weather to stormy.']);
    lobby.setSky(dad, { time: 'cycle', weather: 'changing' }, 30);
    expect(lobby.chat.at(-1)?.text).toBe('Dad let the weather change.');
    // No change, no announcement.
    const lines = lobby.total;
    lobby.setSky(dad, { time: 'cycle', weather: 'changing' }, 40);
    expect(lobby.total).toBe(lines);
  });

  it('takes the clock of the first player seated in an empty lobby, and nobody else', () => {
    const lobby = new Lobby();
    const dad = seat(lobby, 'a', 'Dad', 100);
    const sam = seat(lobby, 'b', 'Sam', 100);
    const lines = lobby.total;
    lobby.setSky(dad, { time: 'cycle', weather: 'changing', hour: 21, hours: 55 }, 100);
    expect(lobby.sky(100).hour).toBeCloseTo(21);
    expect(lobby.sky(100).hours).toBeCloseTo(55);
    // Bringing a clock in isn't news.
    expect(lobby.total).toBe(lines);
    // Sam isn't the host: no seed from him.
    expect(lobby.setSky(sam, { time: 'cycle', weather: 'changing', hour: 5 }, 100).ok).toBe(false);
    // A second seed (a reconnect, say) changes only the settings.
    lobby.setSky(dad, { time: 'cycle', weather: 'changing', hour: 3, hours: 0 }, 160);
    expect(lobby.sky(160).hour).toBeCloseTo(22);
    lobby.leave(sam, 200);
    lobby.leave(dad, 200);
    // Empty again: the next first player seeds it.
    const leo = seat(lobby, 'c', 'Leo', 300);
    lobby.setSky(leo, { time: 'cycle', weather: 'changing', hour: 7, hours: 2 }, 300);
    expect(lobby.sky(300).hour).toBeCloseTo(7);
  });
});

describe('Halloween dusk in a shared town (specs/52-autumn.md#playing-together)', () => {
  const autumnLobby = () => {
    const lobby = new Lobby();
    const dad = seat(lobby, 'a', 'Dad', 100);
    const sam = seat(lobby, 'b', 'Sam', 100);
    lobby.setSky(dad, { time: 'cycle', weather: 'changing', season: 'autumn', hour: 14, hours: 0 }, 100);
    return { lobby, dad, sam };
  };

  it('brings dusk on for everyone when anyone goes trick-or-treating in daylight, and says so', () => {
    const { lobby, sam } = autumnLobby();
    expect(lobby.dusk(sam, 'trick', 'Tam Valley', 110)).toBe(true);
    expect(lobby.sky(110)).toMatchObject({ time: 'cycle', season: 'autumn' });
    expect(lobby.sky(110).hour).toBeCloseTo(halloweenDusk.hour);
    expect(lobby.chat.at(-1)?.text).toBe('Sam went trick-or-treating in Tam Valley. Dusk falls on the town.');
    // Already dusk: the clock runs on, and the next one out is still news.
    expect(lobby.dusk(sam, 'trick', 'Sycamore', 170)).toBe(false);
    expect(lobby.sky(170).hour).toBeCloseTo(halloweenDusk.hour + 1);
    expect(lobby.chat.at(-1)?.text).toBe('Sam went trick-or-treating in Sycamore.');
  });

  it('brings dusk for the haunted house too, quietly if it is already evening', () => {
    const { lobby, dad } = autumnLobby();
    expect(lobby.dusk(dad, 'haunted', undefined, 110)).toBe(true);
    expect(lobby.chat.at(-1)?.text).toBe('Dad went to the haunted house. Dusk falls on the town.');
    const lines = lobby.total;
    expect(lobby.dusk(dad, 'haunted', undefined, 120)).toBe(false);
    expect(lobby.total).toBe(lines);
  });

  it('lets the day go by from dusk if the time was pinned, and after closing time too', () => {
    const { lobby, dad, sam } = autumnLobby();
    lobby.setSky(dad, { time: 'night', weather: 'changing' }, 110);
    expect(lobby.dusk(sam, 'trick', 'Depot Plaza', 120)).toBe(true);
    expect(lobby.sky(120)).toMatchObject({ time: 'cycle' });
    expect(lobby.sky(120).hour).toBeCloseTo(halloweenDusk.hour);
  });

  it('leaves the clock alone out of autumn and during a match', () => {
    const { lobby, dad, sam } = autumnLobby();
    lobby.setSky(dad, { time: 'cycle', weather: 'changing', season: 'summer' }, 110);
    expect(lobby.dusk(sam, 'trick', 'Tam Valley', 110)).toBe(false);
    expect(lobby.sky(110).hour).toBeCloseTo(14 + 10 / 60);
    lobby.setSky(dad, { time: 'cycle', weather: 'changing', season: 'autumn' }, 110);
    lobby.setMode(dad, 'deathmatch');
    lobby.setReady(dad, true);
    lobby.setReady(sam, true);
    expect(lobby.start(dad, 110).ok).toBe(true);
    expect(lobby.dusk(sam, 'trick', 'Tam Valley', 110)).toBe(false);
    // Someone not seated can't move it either.
    expect(lobby.dusk('nobody', 'trick', 'Tam Valley', 110)).toBe(false);
  });
});

describe('a morning for the Dipsea (specs/60-dipsea.md#together)', () => {
  it('slows everyone’s day while it’s on, through the host’s changes, and lets it go after', () => {
    const lobby = new Lobby();
    const dad = seat(lobby, 'a', 'Dad', 100);
    lobby.setSky(dad, { time: 'cycle', weather: 'changing', season: 'summer', hour: 8, hours: 0 }, 100);
    expect(lobby.dayPace(1, 100)).toBe(false);
    expect(lobby.dayPace(4 / 60, 100)).toBe(true);
    expect(lobby.sky(100 + 900).hour).toBeCloseTo(9);
    lobby.setSky(dad, { time: 'cycle', weather: 'clear' }, 1000);
    expect(lobby.sky(1000 + 900).hour).toBeCloseTo(10);
    expect(lobby.dayPace(1, 1900)).toBe(true);
    expect(lobby.sky(1960).hour).toBeCloseTo(11);
  });
});

describe("the town's vehicles", () => {
  const ride = (vid: string | undefined, x: number): NetPose => ({
    k: 'ride',
    model: 'pickup',
    ...(vid ? { vid } : {}),
    paint: null,
    x,
    y: 1,
    z: 2,
    q: [0, 0, 0, 1],
    yaw: 0,
    speed: 3,
    steer: 0,
    siren: false,
    ramp: 0,
  });
  const walk: NetPose = { k: 'foot', x: 0, y: 0, z: 0, yaw: 0, fw: 0, sd: 0, vy: 0, air: false, swim: false, dive: false, fall: 0, open: 0, w: null, pitch: 0, tq: null };

  it('hands off the coupled rig in the same bend and keeps one driver', () => {
    const lobby = new Lobby();
    const sam = seat(lobby, 'token-sam', 'Sam');
    const leo = seat(lobby, 'token-leo', 'Leo');
    const rig = { ...ride('transporter', 10), model: 'transporter', trailer: [0.7, 0.11, -0.01] } as NetPose;
    expect(lobby.claim(sam, rig)).toBe(true);
    expect(lobby.claim(leo, rig)).toBe(false);
    lobby.claim(sam, walk);
    expect(lobby.view().vehicles[0]).toMatchObject({ by: null, trailer: [0.7, 0.11, -0.01] });
    expect(lobby.claim(leo, rig)).toBe(true);
  });

  it('belong to whoever drives one first, until they get out, and stay where they were left', () => {
    const lobby = new Lobby();
    const sam = seat(lobby, 'token-sam', 'Sam');
    const leo = seat(lobby, 'token-leo', 'Leo');
    expect(lobby.claim(sam, ride('pickup', 10))).toBe(true);
    expect(lobby.view().vehicles).toEqual([{ id: 'pickup', by: sam }]);
    // Leo can't take it while Sam drives.
    expect(lobby.claim(leo, ride('pickup', 11))).toBe(false);
    expect(lobby.view().vehicles[0].by).toBe(sam);
    // Driving on changes nothing anyone needs to hear of.
    expect(lobby.claim(sam, ride('pickup', 40))).toBe(false);
    // Out of it: free, where it was last driven.
    expect(lobby.claim(sam, walk)).toBe(true);
    expect(lobby.view().vehicles).toEqual([{ id: 'pickup', by: null, at: [40, 1, 2, 0, 0, 0, 1] }]);
    // Now Leo can.
    expect(lobby.claim(leo, ride('pickup', 41))).toBe(true);
    expect(lobby.view().vehicles[0].by).toBe(leo);
  });

  it('keep what a driver left it like: its damage, burning or burnt', () => {
    const lobby = new Lobby();
    const sam = seat(lobby, 'token-sam', 'Sam');
    lobby.claim(sam, ride('pickup', 10));
    lobby.claim(sam, { ...ride('pickup', 12), cd: 35, fi: 1 } as NetPose);
    lobby.claim(sam, walk);
    expect(lobby.view().vehicles).toEqual([{ id: 'pickup', by: null, at: [12, 1, 2, 0, 0, 0, 1], dm: { cd: 35, fi: 1 } }]);
  });

  it('are listed with their models where they stand, for the town to steer round, but not while driven', () => {
    const lobby = new Lobby();
    const sam = seat(lobby, 'token-sam', 'Sam');
    const leo = seat(lobby, 'token-leo', 'Leo');
    lobby.claim(sam, { ...ride('parked-7', 10), model: 'sedan' } as NetPose);
    lobby.claim(leo, { ...ride('mine', 20), model: 'maluch', ow: 1 } as NetPose);
    expect(lobby.standing()).toEqual([]);
    lobby.claim(sam, walk);
    lobby.claim(leo, walk);
    expect(lobby.standing()).toEqual([
      { id: 'parked-7', model: 'sedan', at: [10, 1, 2, 0, 0, 0, 1] },
      { id: `${leo}-mine`, model: 'maluch', at: [20, 1, 2, 0, 0, 0, 1] },
    ]);
    // Damaged where it stood at home, it was never moved: the town already knows that spot.
    lobby.record('rs6', { cd: 60 }, 5);
    expect(lobby.standing().map((v) => v.id)).toEqual(['parked-7', `${leo}-mine`]);
    // Back in it, it moves with its driver's pose instead.
    lobby.claim(sam, { ...ride('parked-7', 11), model: 'sedan' } as NetPose);
    expect(lobby.standing().map((v) => v.id)).toEqual([`${leo}-mine`]);
  });

  it('keep the worst damage any player saw done to one standing idle, but none while someone drives it', () => {
    const lobby = new Lobby();
    const sam = seat(lobby, 'token-sam', 'Sam');
    expect(lobby.record('rs6', { cd: 60 }, 5)).toBe(true);
    expect(lobby.view().vehicles).toEqual([{ id: 'rs6', by: null, dm: { cd: 60 } }]);
    // Only worse counts: one device's own copy, mended out of its sight, mends nobody else's.
    expect(lobby.record('rs6', { cd: 100 }, 6)).toBe(false);
    expect(lobby.record('rs6', { cd: 20, fi: 1 }, 7)).toBe(true);
    expect(lobby.record('rs6', { cd: 0, bt: 1 }, 8)).toBe(true);
    expect(lobby.view().vehicles[0].dm).toEqual({ cd: 0, fi: 1, bt: 1 });
    // Driven, it's its driver's.
    lobby.claim(sam, ride('pickup', 1));
    expect(lobby.record('pickup', { cd: 10 }, 9)).toBe(false);
  });

  it('let a vehicle left alone for 10 minutes go home for everyone', () => {
    const lobby = new Lobby();
    const sam = seat(lobby, 'token-sam', 'Sam');
    lobby.record('rs6', { cd: 60 }, 100);
    lobby.claim(sam, ride('pickup', 1), 200);
    lobby.claim(sam, walk, 300);
    expect(lobby.expireVehicles(100 + 599)).toBe(false);
    expect(lobby.expireVehicles(100 + 601)).toBe(true);
    expect(lobby.view().vehicles.map((v) => v.id)).toEqual(['pickup']);
    expect(lobby.expireVehicles(300 + 601)).toBe(true);
    expect(lobby.view().vehicles).toEqual([]);
  });

  it('is told to a player who joins later, and freed when its driver leaves', () => {
    const lobby = new Lobby();
    const sam = seat(lobby, 'token-sam', 'Sam');
    lobby.claim(sam, ride('jet', 5));
    lobby.claim(sam, ride('jet', 9));
    lobby.leave(sam, 1);
    seat(lobby, 'token-ben', 'Ben', 2);
    expect(lobby.view().vehicles).toEqual([{ id: 'jet', by: null, at: [9, 1, 2, 0, 0, 0, 1] }]);
    // A vehicle of your own (no id) is never claimed.
    const ben = lobby.view().players[0].id;
    expect(lobby.claim(ben, ride(undefined, 3))).toBe(false);
  });
});

describe('matches in the lobby', () => {
  const at = (x: number): NetPose => ({ k: 'foot', x, y: 0, z: 0, yaw: 0, fw: 0, sd: 0, vy: 0, air: false, swim: false, dive: false, fall: 0, open: 0, w: null, pitch: 0, tq: null });
  function ctf() {
    const lobby = new Lobby({ downtown: { red: { x: -60, y: 0, z: 0 }, blue: { x: 60, y: 0, z: 0 } } });
    const sam = seat(lobby, 'token-sam', 'Sam');
    const leo = seat(lobby, 'token-leo', 'Leo');
    lobby.setMode(sam, 'ctf');
    for (const id of [sam, leo]) lobby.setReady(id, true);
    expect(lobby.start(sam, 100).ok).toBe(true);
    return { lobby, sam, leo };
  }

  // A flag carrier who switched sides held their own team's flag: nobody could take, return or
  // capture against it.
  it('keeps teams as they are once the game has started', () => {
    const { lobby, sam, leo } = ctf();
    expect(lobby.setTeam(sam, 'blue')).toMatchObject({ ok: false });
    expect(lobby.shuffle(sam)).toMatchObject({ ok: false });
    expect(player(lobby, sam).team).toBe('red');
    expect(player(lobby, leo).team).toBe('blue');
  });

  it('starts a match with the flags home, announces what the flags do, and scores by name', () => {
    const { lobby, sam, leo } = ctf();
    expect(lobby.view().match).toMatchObject({ mode: 'ctf', arena: 'downtown', endsAt: 700, flags: { red: { at: 'home' }, blue: { at: 'home' } } });
    // Sam is Red: Blue's flag is at x = 60.
    expect(player(lobby, sam).team).toBe('red');
    expect(lobby.matchPose(sam, at(59), 101)).toBe(true);
    expect(lobby.chat.at(-1)!.text).toBe('Sam took the Blue flag!');
    lobby.down(sam, leo, 102);
    expect(lobby.chat.slice(-2).map((l) => l.text)).toEqual(['Leo knocked out Sam.', 'Sam dropped the Blue flag.']);
  });

  it('shows the result, then is back in the lobby, not ready', () => {
    const { lobby, sam } = ctf();
    lobby.tickMatch(700);
    expect(lobby.view().match?.over?.text).toBe('A tie!');
    expect(lobby.view().playing).toBe(true);
    expect(lobby.tickMatch(710)).toBe(true);
    expect(lobby.view().playing).toBe(false);
    expect(lobby.view().match).toBeUndefined();
    expect(player(lobby, sam).ready).toBe(false);
  });

  it('counts hits only between enemies in range, during the match', () => {
    const { lobby, sam, leo } = ctf();
    expect(lobby.hitOk(sam, leo, 20, 'pistol', { x: 0, z: 0 }, { x: 50, z: 0 }, 101)).toBe(true);
    expect(lobby.hitOk(sam, 'nobody', 20, 'pistol', { x: 0, z: 0 }, { x: 50, z: 0 }, 101)).toBe(false);
    lobby.end(sam);
    expect(lobby.hitOk(sam, leo, 20, 'pistol', { x: 0, z: 0 }, { x: 50, z: 0 }, 102)).toBe(false);
  });
});

describe("co-op's party", () => {
  function coop(party?: PartyProgress) {
    const lobby = new Lobby({}, party);
    const sam = seat(lobby, 'token-sam', 'Sam');
    const leo = seat(lobby, 'token-leo', 'Leo');
    for (const id of [sam, leo]) lobby.setReady(id, true);
    return { lobby, sam, leo };
  }
  const at = (step: PartyProgress['step'], more: Partial<PartyProgress> = {}): PartyProgress => ({ ...freshParty(), step, ...more });

  it('starts from the party save, merges what players send, and shows it to everyone in co-op', () => {
    const { lobby, sam, leo } = coop(at('scout', { sightings: [1] }));
    // Not before the game starts.
    expect(lobby.story(leo, at('report'))).toBe(false);
    expect(lobby.view().party).toBeUndefined();
    lobby.start(sam, 1);
    expect(lobby.view().party?.progress).toMatchObject({ step: 'scout', sightings: [1] });
    expect(lobby.story(leo, at('scout', { sightings: [0], acorns: [4] }))).toBe(true);
    expect(lobby.view().party?.progress).toMatchObject({ step: 'scout', sightings: [1, 0], acorns: [4] });
    expect(lobby.chat.at(-1)!.text).toBe('Leo found a golden acorn.');
    // The same again changes nothing.
    expect(lobby.story(leo, at('scout', { sightings: [0], acorns: [4] }))).toBe(false);
    expect(lobby.partySave()).toMatchObject({ step: 'scout', acorns: [4] });
  });

  it("takes the story world's news, and its move to the next mission", () => {
    const { lobby, sam } = coop(at('defend'));
    lobby.start(sam, 1);
    expect(lobby.storyWorld([{ news: 'The school is safe! Ranger Kai wants to talk to you.', advance: 'source' }], { wave: false, left: 0, nest: null, goo: [] })).toBe(true);
    expect(lobby.view().party?.progress.step).toBe('source');
    expect(lobby.chat.at(-1)!.text).toBe('The school is safe! Ranger Kai wants to talk to you.');
    // A sample picked up counts for the party.
    lobby.addGoo();
    expect(lobby.view().party?.progress.items.goo).toBe(1);
  });

  it('saves the fights won on the climb for the party (specs/22-story.md#the-climb)', () => {
    const { lobby, sam } = coop(at('nest'));
    lobby.start(sam, 1);
    const world = { wave: false, left: 0, nest: null, goo: [] };
    expect(lobby.storyWorld([{ news: 'Kai: Road clear!', won: 0 }], world)).toBe(true);
    expect(lobby.storyWorld([{ news: 'Kai: Ha!', won: 1 }, { news: 'Kai: Ha!', won: 1 }], world)).toBe(true);
    expect(lobby.view().party?.progress.climb).toEqual([0, 1]);
  });

  it('saves the Last Clutch smashed for the party (specs/55-muir-woods.md#the-last-clutch)', () => {
    const { lobby, sam } = coop(at('boat'));
    lobby.start(sam, 1);
    const world = { wave: false, left: 0, nest: null, goo: [] };
    expect(lobby.storyWorld([{ news: 'The glow is out.', clutch: true }], world)).toBe(true);
    expect(lobby.view().party?.progress.clutch).toBe(true);
    // Kept as the party moves on.
    expect(lobby.storyWorld([{ news: 'On!', advance: 'bay' }], world)).toBe(true);
    expect(lobby.view().party?.progress).toMatchObject({ step: 'bay', clutch: true });
  });

  it('restarts for the host only', () => {
    const { lobby, sam, leo } = coop(at('nest', { acorns: [1, 2] }));
    lobby.start(sam, 1);
    expect(lobby.restartStory(leo).ok).toBe(false);
    expect(lobby.restartStory(sam).ok).toBe(true);
    expect(lobby.view().party?.progress).toEqual({ ...freshParty(), run: 1 });
    // A device still on the old story sends it back: it doesn't undo the restart.
    lobby.story(leo, at('nest', { acorns: [1, 2] }));
    expect(lobby.view().party?.progress).toEqual({ ...freshParty(), run: 1 });
  });

  // Only the host's restart moves the run on, on the server: a device sending a later run than
  // the party's wiped its progress (and a huge one broke the save).
  it("refuses a story from a run the party hasn't reached", () => {
    const { lobby, sam, leo } = coop(at('nest', { acorns: [1, 2], run: 2 }));
    lobby.start(sam, 1);
    expect(lobby.story(leo, at('meet', { run: 1_000_000 }))).toBe(false);
    expect(lobby.story(leo, at('meet', { run: 3 }))).toBe(false);
    expect(lobby.view().party?.progress).toMatchObject({ step: 'nest', acorns: [1, 2], run: 2 });
    // Its own run still merges.
    expect(lobby.story(leo, at('nest', { acorns: [3], run: 2 }))).toBe(true);
    expect(lobby.view().party?.progress.acorns).toEqual([1, 2, 3]);
  });

  // Santa's rescue in co-op (specs/48-seasons.md#santa): one rescue for the party.
  it("shares Santa's rescue: each player's step and reindeer merged, and kept when the story starts over", () => {
    const { lobby, sam, leo } = coop(at('meet'));
    lobby.start(sam, 1);
    expect(lobby.santa(sam, { step: 'reindeer', found: [2] })).toBe(true);
    expect(lobby.santa(leo, { step: 'reindeer', found: [5, 2] })).toBe(true);
    expect(lobby.view().party?.progress.santa).toEqual({ step: 'reindeer', found: [2, 5] });
    // Nothing new: nothing to share.
    expect(lobby.santa(leo, { step: 'santa', found: [5] })).toBe(false);
    expect(lobby.chat.at(-1)!.text).toMatch(/reindeer/);
    lobby.restartStory(sam);
    expect(lobby.view().party?.progress.santa).toEqual({ step: 'reindeer', found: [2, 5] });
    // Not outside co-op.
    const solo = new Lobby();
    const ann = seat(solo, 'a', 'Ann');
    expect(solo.santa(ann, { step: 'ready', found: [] })).toBe(false);
  });
});
