import { describe, expect, it } from 'vitest';
import { specs } from '../../src/gameplay/vehicles';
import { PoseTrack, ServerClock, releasedRide, allyOf, blendPose, parseLook, parsePose, poseDue, playerColor, playerColors, playerStatus, presenceRules, statusIcons, type FootPose, type RidePose, type SeatPose } from '../../src/net/presence';

const foot = (x: number, z: number, yaw = 0, extra: Partial<FootPose> = {}): FootPose => ({
  k: 'foot',
  x,
  y: 10,
  z,
  yaw,
  fw: 1,
  sd: 0,
  vy: 0,
  air: false,
  swim: false,
  dive: false,
  fall: 0,
  open: 0,
  w: null,
  pitch: 0,
  tq: null,
  ...extra,
});

const ride = (x: number, q: [number, number, number, number], extra: Partial<RidePose> = {}): RidePose => ({
  k: 'ride',
  model: 'maluch',
  paint: null,
  x,
  y: 10,
  z: 0,
  yaw: 0,
  q,
  speed: 10,
  steer: 0,
  siren: false,
  ramp: 0,
  ...extra,
});

const seat = (x: number, extra: Partial<SeatPose> = {}): SeatPose => ({ k: 'seat', of: 'p2', seat: 1, x, y: 10, z: 0, yaw: 0, ...extra });

describe('riding a horse', () => {
  it('passes the network check, and drops a horse that does not look like one', () => {
    expect((parsePose(foot(1, 2, 0, { hr: [7, 12.5] })) as FootPose).hr).toEqual([7, 12.5]);
    for (const hr of [[1.5, 0], [-1, 0], [99, 0], [2, 400], [2], 'comet'])
      expect((parsePose(foot(1, 2, 0, { hr: hr as [number, number] })) as FootPose).hr).toBeUndefined();
  });
});

describe('a passenger’s update', () => {
  it('names the driver and the seat, and where the seat is', () => {
    expect(parsePose(seat(3, { seat: 4 }))).toEqual(seat(3, { seat: 4 }));
    expect(parsePose({ ...seat(3), extra: 1 })).toEqual(seat(3));
  });

  it('refuses a bad driver id or seat number', () => {
    for (const b of [
      { ...seat(0), of: '' },
      { ...seat(0), of: 'p'.repeat(40) },
      { ...seat(0), of: '<script>' },
      { ...seat(0), of: 7 },
      { ...seat(0), seat: 0 },
      { ...seat(0), seat: 16 },
      { ...seat(0), seat: 1.5 },
      { ...seat(0), x: NaN },
    ])
      expect(parsePose(b), JSON.stringify(b)).toBeNull();
  });

  it('blends between two updates in the same seat, and holds across a change of seat or vehicle', () => {
    const track = new PoseTrack();
    track.push(1, seat(0));
    track.push(2, seat(10));
    expect((track.sample(1.5) as SeatPose).x).toBeCloseTo(5);
    const moved = new PoseTrack();
    moved.push(1, seat(0));
    moved.push(2, seat(10, { seat: 2 }));
    expect((moved.sample(1.5) as SeatPose).x).toBe(0);
    const other = new PoseTrack();
    other.push(1, seat(0));
    other.push(2, seat(10, { of: 'p3' }));
    expect((other.sample(1.5) as SeatPose).x).toBe(0);
  });
});

describe('checking an update', () => {
  it('accepts a well-formed pose on foot and in a vehicle', () => {
    expect(parsePose(foot(1, 2, 0.5, { w: 'rifle', pitch: 0.2 }))).toEqual(foot(1, 2, 0.5, { w: 'rifle', pitch: 0.2 }));
    expect(parsePose(foot(1, 2, 0.5, { w: 'rpg', pitch: 0.2 }))).toEqual(foot(1, 2, 0.5, { w: 'rpg', pitch: 0.2 }));
    expect(parsePose(ride(5, [0, 0, 0, 1], { paint: 0xff0000, siren: true }))).toEqual(ride(5, [0, 0, 0, 1], { paint: 0xff0000, siren: true }));
    expect(parsePose(ride(5, [0, 0, 0, 1], { lk: '41404-MV 1' }))).toMatchObject({ lk: '41404-MV 1' });
    for (const lk of ['41404-<b>', 'x', 7, '41404-TOOLONG1']) expect('lk' in parsePose({ ...ride(5, [0, 0, 0, 1]), lk })!, String(lk)).toBe(false);
  });

  it("carries an emote, leaving out one it doesn't know", () => {
    expect(parsePose(foot(1, 2, 0, { em: 'cheer' }))).toMatchObject({ em: 'cheer' });
    expect('em' in parsePose({ ...foot(1, 2), em: 'moonwalk' })!).toBe(false);
  });

  it('carries a reload under way, aiming down the sights and binoculars up, refusing anything else', () => {
    expect(parsePose(foot(1, 2, 0, { w: 'rifle', rl: 0.4, ad: 1 }))).toMatchObject({ rl: 0.4, ad: 1 });
    expect(parsePose(foot(1, 2, 0, { bn: 1 }))).toMatchObject({ bn: 1 });
    // Out of range or the wrong type: left out, not the whole pose.
    const bad = parsePose({ ...foot(1, 2), rl: 3, ad: true, bn: 'yes' }) as FootPose;
    expect(bad).not.toBeNull();
    expect('rl' in bad || 'ad' in bad || 'bn' in bad).toBe(false);
    // A reload blends along; aiming and binoculars switch at halfway.
    const a = foot(0, 0, 0, { w: 'rifle', rl: 0.2 }),
      b = foot(1, 0, 0, { w: 'rifle', rl: 0.6, ad: 1 });
    expect((blendPose(a, b, 0.5) as FootPose).rl).toBeCloseTo(0.4);
    expect((blendPose(a, b, 0.25) as FootPose).ad).toBeUndefined();
    expect((blendPose(a, b, 0.75) as FootPose).ad).toBe(1);
  });

  it("carries a vehicle's damage: its condition, fire, a burnt shell and how many dents, refusing anything else", () => {
    expect(parsePose(ride(5, [0, 0, 0, 1], { cd: 25, fi: 1, dn: 3 }))).toMatchObject({ cd: 25, fi: 1, dn: 3 });
    expect(parsePose(ride(5, [0, 0, 0, 1], { cd: 0, bt: 1 }))).toMatchObject({ cd: 0, bt: 1 });
    const odd = parsePose({ ...ride(5, [0, 0, 0, 1]), cd: 150, fi: true, bt: 2, dn: -1 }) as RidePose;
    expect(odd).not.toBeNull();
    for (const k of ['cd', 'fi', 'bt', 'dn']) expect(k in odd, k).toBe(false);
  });

  it("carries the driver's throttle, kept between 0 and 1", () => {
    expect(parsePose(ride(5, [0, 0, 0, 1], { th: 0.6 }))).toMatchObject({ th: 0.6 });
    expect((parsePose(ride(5, [0, 0, 0, 1], { th: 3 })) as RidePose).th).toBe(1);
    expect(parsePose({ ...ride(5, [0, 0, 0, 1]), th: 'full' })).toBeNull();
    expect('th' in (parsePose(ride(5, [0, 0, 0, 1])) as RidePose)).toBe(false);
  });

  it("carries a sailboat's boom and whether its sails luff, refusing anything else", () => {
    expect(parsePose(ride(5, [0, 0, 0, 1], { model: 'sloop', sl: [-0.6, 1] }))).toMatchObject({ sl: [-0.6, 1] });
    expect(parsePose({ ...ride(5, [0, 0, 0, 1], { model: 'sloop' }), sl: [9, 0] })).toBeNull();
    expect(parsePose({ ...ride(5, [0, 0, 0, 1], { model: 'sloop' }), sl: [0.2, 2] })).toBeNull();
    const a = ride(5, [0, 0, 0, 1], { model: 'sloop', sl: [0, 0] }),
      b = ride(5, [0, 0, 0, 1], { model: 'sloop', sl: [1, 1] });
    expect(blendPose(a, b, 0.5)).toMatchObject({ sl: [0.5, 1] });
  });

  // A crafted update naming "constructor" made other devices build a vehicle from a function.
  it('carries an elevator ride, refusing one that does not look like one', () => {
    expect(parsePose(foot(1, 2, 0, { lf: [0, 2, 3.5] }))).toMatchObject({ lf: [0, 2, 3.5] });
    for (const lf of [[0, 0, 1], [0, 2, -1], [0, 2, 99], [0.5, 2, 1], [0, 2], 'up'])
      expect(parsePose(foot(1, 2, 0, { lf } as unknown as Partial<FootPose>))).not.toHaveProperty('lf');
  });

  it('carries a zip line ride, leaving out one that does not look like one, not the whole pose', () => {
    expect(parsePose(foot(1, 2, 0, { zl: [3, 41.5, -0.4] }))).toMatchObject({ zl: [3, 41.5, -0.4] });
    for (const zl of [[0.5, 1, 0], [-1, 1, 0], [16, 1, 0], [2, -1, 0], [2, 1e4, 0], [2, 1, 2], [2, 1], 'on']) {
      const pose = parsePose(foot(1, 2, 0, { zl } as unknown as Partial<FootPose>));
      expect(pose).toMatchObject({ k: 'foot', x: 1 });
      expect(pose).not.toHaveProperty('zl');
    }
  });

  it('finds no vehicle for a model named after something every object has', () => {
    for (const name of ['constructor', 'toString', 'hasOwnProperty', '__proto__']) {
      expect(name in specs, name).toBe(false);
      expect(specs[name as keyof typeof specs], name).toBeUndefined();
    }
  });

  // The timer went back to 0 on each send, dropping the rest of the frame: at 30 frames a
  // second a pose went every third frame, 10 a second, and others ran out of motion to blend.
  it('sends 15 poses a second at 30 or 60 frames a second, without bursting after a hitch', () => {
    for (const fps of [30, 60, 45]) {
      let timer = 0,
        sent = 0;
      for (let f = 0; f < fps * 10; f++) {
        const next = poseDue(timer, 1 / fps);
        timer = next.timer;
        if (next.send) sent++;
      }
      expect(sent / 10, `${fps} fps`).toBeGreaterThan(presenceRules.rate - 1);
      expect(sent / 10, `${fps} fps`).toBeLessThanOrEqual(presenceRules.rate + 0.5);
    }
    // A half-second hitch sends one, and the next frame doesn't send another at once.
    const hitch = poseDue(0, 0.5);
    expect(hitch.send).toBe(true);
    expect(poseDue(hitch.timer, 1 / 60).send).toBe(false);
  });

  it('accepts every vehicle in the game, whose ids are camelCase like roadBike', () => {
    for (const model of Object.keys(specs)) expect(parsePose(ride(0, [0, 0, 0, 1], { model })), model).not.toBeNull();
  });

  it('drops unknown fields and normalizes the rotation', () => {
    const p = parsePose({ ...ride(5, [0, 0, 0, 2]), admin: true }) as RidePose;
    expect(p).not.toHaveProperty('admin');
    expect(p.q).toEqual([0, 0, 0, 1]);
  });

  // A walker's heading winds up with every turn of the mouse: past 16 turns the pose was
  // refused, and the player vanished from everyone else's screen.
  it('wraps a heading wound past a full turn, whatever you are in', () => {
    for (const p of [foot(1, 2, 150), ride(5, [0, 0, 0, 1], { yaw: -700 }), seat(3, { yaw: 1000 })]) {
      const parsed = parsePose(p)!;
      expect(parsed, p.k).not.toBeNull();
      expect(Math.abs(parsed.yaw)).toBeLessThanOrEqual(Math.PI);
      expect(Math.cos(parsed.yaw - p.yaw)).toBeCloseTo(1, 6);
    }
    expect(parsePose(foot(1, 2, 2.5))!.yaw).toBe(2.5);
    expect(parsePose({ ...foot(1, 2), yaw: NaN })).toBeNull();
  });

  it('clamps speeds past their range rather than dropping the whole pose', () => {
    expect(parsePose(foot(1, 2, 0, { fw: 300, sd: -200, vy: -900 }))).toMatchObject({ fw: 100, sd: -100, vy: -500 });
    expect(parsePose(ride(5, [0, 0, 0, 1], { speed: 650, steer: -3 }))).toMatchObject({ speed: 500, steer: -2 });
    expect(parsePose({ ...ride(5, [0, 0, 0, 1]), speed: 'fast' })).toBeNull();
  });

  it('refuses bad numbers, places off the map and unknown names', () => {
    const bad = [
      null,
      'pose',
      { ...foot(0, 0), x: NaN },
      { ...foot(0, 0), x: Infinity },
      { ...foot(0, 0), z: 1e6 },
      { ...foot(0, 0), y: -5000 },
      { ...foot(0, 0), w: 'laser' },
      { ...foot(0, 0), fall: 3 },
      { ...foot(0, 0), tq: [0, 0, 0] },
      { ...ride(0, [0, 0, 0, 1]), model: '../../etc' },
      { ...ride(0, [0, 0, 0, 1]), model: 'x'.repeat(40) },
      { ...ride(0, [0, 0, 0, 0]) },
      { ...ride(0, [0, 0, 0, 1]), paint: -1 },
      { ...ride(0, [0, 0, 0, 1]), paint: 2 ** 24 },
      { ...foot(0, 0), k: 'fly' },
    ];
    for (const b of bad) expect(parsePose(b), JSON.stringify(b)).toBeNull();
  });
});

describe("a player's status over their name", () => {
  const none = { jailed: false, down: false, wanted: false, activity: false, typing: false };

  it('shows the one that matters most: jail, then knocked out, wanted, an activity, typing', () => {
    expect(playerStatus(none)).toBeUndefined();
    expect(playerStatus({ ...none, typing: true })).toBe('typing');
    expect(playerStatus({ ...none, typing: true, activity: true })).toBe('activity');
    expect(playerStatus({ ...none, activity: true, wanted: true })).toBe('wanted');
    expect(playerStatus({ ...none, wanted: true, down: true })).toBe('down');
    expect(playerStatus({ ...none, down: true, jailed: true })).toBe('jail');
    for (const s of ['jail', 'down', 'wanted', 'activity', 'typing'] as const) expect(statusIcons[s].length).toBeGreaterThan(0);
  });

  it('rides along with any kind of update, and an unknown one is left out', () => {
    expect(parsePose(foot(1, 2, 0, { st: 'wanted' }))).toMatchObject({ st: 'wanted' });
    expect(parsePose(ride(5, [0, 0, 0, 1], { st: 'activity' }))).toMatchObject({ st: 'activity' });
    expect(parsePose(seat(5, { st: 'typing' }))).toMatchObject({ st: 'typing' });
    const odd = parsePose({ ...foot(1, 2), st: '<b>boss</b>' })!;
    expect(odd).not.toBeNull();
    expect('st' in odd).toBe(false);
    // Blending keeps the nearer update's status.
    expect(blendPose(foot(0, 0, 0, { st: 'down' }), foot(1, 0), 0.25).st).toBe('down');
    expect(blendPose(seat(0, { st: 'typing' }), seat(1), 0.75).st).toBeUndefined();
  });
});

describe('a rag doll between players', () => {
  const points = (k: number) => Array.from({ length: 48 }, (_, i) => Math.round(Math.sin(i + k) * 80) / 100);
  const q: [number, number, number, number] = [0, 0, 0, 1];

  it("carries a tumbling body's points, and blends them", () => {
    const a = parsePose(foot(0, 0, 0, { tq: q, rd: points(0) })) as FootPose;
    expect(a.rd).toEqual(points(0));
    const b = foot(0, 0, 0, { tq: q, rd: points(1) });
    const mid = blendPose(a, b, 0.5) as FootPose;
    expect(mid.rd![3]).toBeCloseTo((points(0)[3] + points(1)[3]) / 2, 6);
  });

  it('drops a doll that is the wrong size or far-flung, but keeps the pose', () => {
    for (const rd of [points(0).slice(1), points(0).map((v, i) => (i === 5 ? 9 : v)), 'doll']) {
      const p = parsePose({ ...foot(0, 0, 0, { tq: q }), rd }) as FootPose;
      expect(p).not.toBeNull();
      expect(p.rd).toBeUndefined();
    }
    // Only with a tumble.
    expect((parsePose(foot(0, 0, 0, { rd: points(0) })) as FootPose).rd).toBeUndefined();
  });
});

describe('a canopy between players (specs/54-steerable-canopy.md#how-it-looks)', () => {
  const under = (cw: unknown) => ({ ...foot(0, 0, 0, { fall: 2, open: 1 }), cw });

  it('carries its bank, swing and toggles, and blends them', () => {
    const a = parsePose(under([0.5, 0.1, 0.25, 1])) as FootPose;
    expect(a.cw).toEqual([0.5, 0.1, 0.25, 1]);
    const b = parsePose(under([0.7, -0.1, 0.75, 0])) as FootPose;
    const mid = blendPose(a, b, 0.5) as FootPose;
    expect(mid.cw![0]).toBeCloseTo(0.6, 6);
    expect(mid.cw![2]).toBeCloseTo(0.5, 6);
  });

  it('leaves out a canopy that does not look like one, but keeps the pose', () => {
    for (const cw of [[0.5, 0.1, 0.25], [9, 0, 0, 0], [0, 0, 2, 0], 'wing']) {
      const p = parsePose(under(cw)) as FootPose;
      expect(p).not.toBeNull();
      expect(p.cw).toBeUndefined();
    }
    // Only under an open canopy.
    expect((parsePose({ ...foot(0, 0, 0, { fall: 1 }), cw: [0, 0, 0, 0] }) as FootPose).cw).toBeUndefined();
  });
});

describe('checking a look', () => {
  it('keeps a small flat object of strings, numbers and booleans', () => {
    const look = { skin: 0xc68642, hairStyle: 'short', height: 1.6, beard: 'none' };
    expect(parseLook(look)).toEqual(look);
  });

  it('refuses nesting, too many keys and long text', () => {
    expect(parseLook({ a: { b: 1 } })).toBeNull();
    expect(parseLook(Object.fromEntries(Array.from({ length: 33 }, (_, i) => ['k' + i, i])))).toBeNull();
    expect(parseLook({ hair: 'x'.repeat(100) })).toBeNull();
    expect(parseLook([1, 2])).toBeNull();
    const sneaky = parseLook(JSON.parse('{"__proto__": "x", "constructor": "y", "ok": 1}'))!;
    expect(Object.keys(sneaky)).toEqual(['ok']);
    expect(Object.getPrototypeOf(sneaky)).toBe(Object.prototype);
  });
});

describe('blending between updates', () => {
  it('blends positions and takes headings the short way around', () => {
    const track = new PoseTrack();
    track.push(1, foot(0, 0, Math.PI - 0.1));
    track.push(2, foot(10, -4, -Math.PI + 0.1));
    const p = track.sample(1.5) as FootPose;
    expect(p.x).toBeCloseTo(5);
    expect(p.z).toBeCloseTo(-2);
    expect(Math.abs(Math.abs(p.yaw) - Math.PI)).toBeLessThan(1e-6);
  });

  it('holds the first and last poses outside the range, and has nothing before any update', () => {
    const track = new PoseTrack();
    expect(track.sample(1)).toBeNull();
    track.push(1, foot(0, 0));
    track.push(2, foot(10, 0));
    expect((track.sample(0.5) as FootPose).x).toBe(0);
    expect((track.sample(3) as FootPose).x).toBe(10);
  });

  it('jumps instead of sliding across a big move, or between foot and a vehicle', () => {
    const track = new PoseTrack();
    track.push(1, foot(0, 0));
    track.push(2, foot(presenceRules.jump + 1, 0));
    expect((track.sample(1.5) as FootPose).x).toBe(0);
    expect((track.sample(2) as FootPose).x).toBe(presenceRules.jump + 1);
    const t2 = new PoseTrack();
    t2.push(1, foot(0, 0));
    t2.push(2, ride(1, [0, 0, 0, 1]));
    expect(t2.sample(1.4)!.k).toBe('foot');
    expect(t2.sample(1.6)!.k).toBe('foot');
    expect(t2.sample(2)!.k).toBe('ride');
  });

  it('blends a vehicle rotation along the shortest arc', () => {
    const track = new PoseTrack();
    const s = Math.SQRT1_2;
    track.push(1, ride(0, [0, 0, 0, 1]));
    // The same 90° turn about y written with its sign flipped: blend must not go the long way.
    track.push(2, ride(1, [0, -s, 0, -s]));
    const q = (track.sample(1.5) as RidePose).q;
    const angle = 2 * Math.acos(Math.min(1, Math.abs(q[3])));
    expect(angle).toBeCloseTo(Math.PI / 4, 3);
    expect(Math.hypot(...q)).toBeCloseTo(1);
  });

  it('forgets updates older than two seconds behind the newest', () => {
    const track = new PoseTrack();
    for (let i = 0; i <= 60; i++) track.push(i * 0.1, foot(i, 0));
    expect(track.size).toBeLessThanOrEqual(22);
    expect(track.latest).toBeCloseTo(6);
  });

  it('ignores an update older than the newest', () => {
    const track = new PoseTrack();
    track.push(2, foot(10, 0));
    track.push(1, foot(0, 0));
    expect((track.sample(1.5) as FootPose).x).toBe(10);
  });
});

describe("the server's clock", () => {
  it('follows the server time from the stamps it sends, and ignores small delays', () => {
    const clock = new ServerClock();
    clock.observe(1000, 5);
    expect(clock.now(5)).toBeCloseTo(1000);
    expect(clock.now(6)).toBeCloseTo(1001);
    // A late packet (stamped earlier than expected) doesn't pull the clock back.
    clock.observe(1000.9, 6);
    expect(clock.now(6)).toBeCloseTo(1001, 1);
    // A big jump (the server restarted) resets it.
    clock.observe(50, 7);
    expect(clock.now(7)).toBeCloseTo(50);
  });
});

describe('player colors', () => {
  const view = (mode: 'coop' | 'ctf', teams: ('red' | 'blue' | null)[]) => ({
    players: teams.map((team, i) => ({ id: 'p' + (i + 1), name: 'P' + i, team, ready: false, away: false, look: null })),
    host: 'p1',
    mode,
    arena: 'downtown' as const,
    playing: false,
    vehicles: [],
  });

  it('gives each player a palette color in seating order', () => {
    const v = view('coop', [null, null, null]);
    expect(playerColor(v, 'p1')).toBe(playerColors[0]);
    expect(playerColor(v, 'p3')).toBe(playerColors[2]);
    expect(new Set(playerColors).size).toBe(12);
  });

  it('uses team colors in capture the flag', () => {
    const v = view('ctf', ['red', 'blue']);
    expect(playerColor(v, 'p1')).toBe(presenceRules.teamColors.red);
    expect(playerColor(v, 'p2')).toBe(presenceRules.teamColors.blue);
  });
});

describe('friends', () => {
  // Who gets a tag on the minimap's edge (specs/31-multiplayer.md#the-map).
  const view = (mode: 'coop' | 'deathmatch' | 'ctf', playing: boolean, teams: ('red' | 'blue' | null)[]) => ({
    players: teams.map((team, i) => ({ id: 'p' + (i + 1), name: 'P' + i, team, ready: false, away: false, look: null })),
    host: 'p1',
    mode,
    arena: 'downtown' as const,
    playing,
    vehicles: [],
  });

  it('counts everyone in co-op, playing or not', () => {
    expect(allyOf(view('coop', true, [null, null]), 'p1', 'p2')).toBe(true);
    expect(allyOf(view('coop', false, [null, null]), 'p1', 'p2')).toBe(true);
    // Before this device has its seat, co-op still shows everyone.
    expect(allyOf(view('coop', true, [null, null]), null, 'p2')).toBe(true);
  });

  it('counts everyone before a game starts, whatever type is picked', () => {
    expect(allyOf(view('deathmatch', false, [null, null]), 'p1', 'p2')).toBe(true);
    expect(allyOf(view('ctf', false, ['red', 'blue']), 'p1', 'p2')).toBe(true);
  });

  it('counts only your own team in capture the flag, and no one without a team', () => {
    const v = view('ctf', true, ['red', 'blue', 'red', null]);
    expect(allyOf(v, 'p1', 'p3')).toBe(true);
    expect(allyOf(v, 'p1', 'p2')).toBe(false);
    expect(allyOf(v, 'p4', 'p1')).toBe(false);
    expect(allyOf(v, 'p1', 'p4')).toBe(false);
    expect(allyOf(v, null, 'p1')).toBe(false);
  });

  it('counts no one in deathmatch', () => {
    expect(allyOf(view('deathmatch', true, [null, null]), 'p1', 'p2')).toBe(false);
  });
});

describe('who is here', () => {
  it('counts a player gone after 3 s without news of them, against the newest news from the server, so a stalled page loses no one', async () => {
    const { LobbyClient } = await import('../../src/net/client');
    const c = new LobbyClient('ws://unused', 'token-test-1', () => 'Me');
    const s = c as unknown as { id: string; view: unknown; status: string; heard: number; tracks: Map<string, PoseTrack>; clock: ServerClock };
    s.id = 'me';
    s.status = 'open';
    s.view = { players: [{ id: 'me', name: 'Me', team: null, ready: false, away: false, look: null }, { id: 'gus', name: 'Gus', team: null, ready: false, away: false, look: null }], host: 'me', mode: 'coop', arena: 'downtown', playing: false, vehicles: [] };
    const track = new PoseTrack();
    track.push(100, { k: 'foot', x: 0, y: 0, z: 0, yaw: 0, fw: 0, sd: 0, vy: 0, air: false, swim: false, dive: false, fall: 0, open: 0, w: null, pitch: 0, tq: null });
    s.tracks.set('gus', track);
    // The page stalled: its clock has run 5 s past the last message it got to.
    s.clock.observe(100, performance.now() / 1000 - 5);
    s.heard = 100.1;
    expect(c.present().map((p) => p.id)).toEqual(['gus']);
    // Messages keep coming, but none from Gus for over 3 s: gone.
    s.heard = 103.5;
    expect(c.present()).toEqual([]);
  });

  it('gives the driver you ride with 15 s, so a stall or a Wi-Fi hiccup on their side keeps you in your seat', async () => {
    const { LobbyClient } = await import('../../src/net/client');
    const c = new LobbyClient('ws://unused', 'token-test-2', () => 'Me');
    const s = c as unknown as { id: string; view: { players: { id: string; away: boolean }[] }; status: string; heard: number; tracks: Map<string, PoseTrack>; clock: ServerClock };
    s.id = 'me';
    s.status = 'open';
    const player = (id: string) => ({ id, name: id, team: null, ready: false, away: false, look: null });
    s.view = { players: [player('me'), player('gus'), player('kim')], host: 'me', mode: 'coop', arena: 'downtown', playing: false, vehicles: [] } as unknown as typeof s.view;
    for (const id of ['gus', 'kim']) {
      const track = new PoseTrack();
      track.push(100, { k: 'ride', model: 'rs6', paint: null, x: 0, y: 0, z: 0, q: [0, 0, 0, 1], speed: 0, throttle: 0, steer: 0, siren: false, ramp: 0 } as unknown as RidePose);
      s.tracks.set(id, track);
    }
    // The clock is well ahead, so only the newest news from the server counts.
    s.clock.observe(100, performance.now() / 1000 - 20);
    // Riding in Gus's car: Gus's device goes quiet for 4 s, and so does Kim's.
    c.sendPose({ k: 'seat', of: 'gus', seat: 1, x: 0, y: 0, z: 0, yaw: 0 });
    s.heard = 104;
    expect(c.present().map((p) => p.id)).toEqual(['gus']);
    // Past 15 s, Gus is gone even so.
    s.heard = 115.5;
    expect(c.present()).toEqual([]);
    // A driver whose seat is away (disconnected) is gone at once.
    s.heard = 104;
    s.view.players[1].away = true;
    expect(c.present()).toEqual([]);
    // Out of the car, the 3 s are back for everyone.
    s.view.players[1].away = false;
    c.sendPose({ k: 'foot', x: 0, y: 0, z: 0, yaw: 0, fw: 0, sd: 0, vy: 0, air: false, swim: false, dive: false, fall: 0, open: 0, w: null, pitch: 0, tq: null });
    expect(c.present()).toEqual([]);
  });
});

describe('shooting while riding', () => {
  it('carries where a rider aims, on a bike or a horse, and drops a bad aim', () => {
    expect((parsePose(foot(1, 2, 0, { hr: [7, 5], w: 'pistol', ga: [1.2, -0.3] })) as FootPose).ga).toEqual([1.2, -0.3]);
    const bike = parsePose({ k: 'ride', model: 'bmx', paint: null, x: 1, y: 2, z: 3, q: [0, 0, 0, 1], yaw: 0, speed: 4, steer: 0, siren: false, ramp: 0, ga: [-2.6, 0.5] }) as RidePose;
    expect(bike.ga).toEqual([-2.6, 0.5]);
    for (const ga of [[9, 0], [0, 3], [1], 'left'] as unknown[]) {
      expect((parsePose({ ...foot(1, 2), ga }) as FootPose).ga).toBeUndefined();
      expect((parsePose({ ...bike, ga }) as RidePose).ga).toBeUndefined();
    }
  });
});

it('keeps truck articulation bounded and interpolates it across a LAN turn', () => {
  const a = ride(0, [0,0,0,1], { model: 'transporter', trailer: [0,0,0] });
  const b = ride(2, [0,0,0,1], { model: 'transporter', trailer: [1,0.1,0] });
  expect(parsePose(b)).toEqual(b);
  expect(blendPose(a,b,0.5)).toMatchObject({ trailer: [0.5,0.05,0] });
  expect(parsePose({ ...a, trailer: [9,0,0] })).toBeNull();
});

it('drops the previous driver’s delayed pose as soon as the shared rig is released', () => {
  const p = ride(0, [0, 0, 0, 1], { model: 'transporter', vid: 'transporter', trailer: [0.56, 0, 0] });
  expect(releasedRide(p, 'first', [{ id: 'transporter', by: 'first' }])).toBe(false);
  expect(releasedRide(p, 'first', [{ id: 'transporter', by: null }])).toBe(true);
  expect(releasedRide(p, 'first', [{ id: 'transporter', by: 'second' }])).toBe(true);
  expect(releasedRide({ ...p, ow: 1 }, 'first', [{ id: 'transporter', by: null }])).toBe(false);
});

it('sends afterburner intensity separately from dry power and marks a pilot ejection', () => {
  const jet = ride(5, [0,0,0,1], { model: 'f16', th: 1, ab: 0.6 });
  expect(parsePose(jet)).toMatchObject({ ab: 0.6 });
  expect(parsePose({ ...jet, ab: 2 })).toBeNull();
  expect(parsePose({ ...jet, model: 'jet' })).toBeNull();
  expect(parsePose(foot(1,2,0,{ fall: 1, eject: 1 }))).toMatchObject({ eject: 1 });
});
