import { describe, expect, it } from 'vitest';
import { seatPoints, type Ride, type Rides } from '../../src/gameplay/seats';
import { specs, type ModelId } from '../../src/gameplay/vehicles';
import { Quat, V3 } from '../../src/physics/math';
import { situationOf } from '../../src/controls/touch';
import { touchActions, touchButtons } from '../../src/controls/touch-layout';
import { hold, testGame } from './helpers';

/** Another player's vehicle, as this device draws it, and the rides a game sees. */
function setup(model: ModelId = 'suv', at = new V3(20, 0, 0), local: Parameters<typeof testGame>[1] = []) {
  const game = testGame({}, local);
  game.resume();
  const ride: Ride = {
    driver: 'p2',
    name: 'Sam',
    model,
    position: at,
    orientation: Quat.fromYawPitchRoll(0),
    velocity: new V3(0, 0, 0),
    airborne: false,
    ramp: 0,
    aboard: [],
  };
  let present = true;
  const rides: Rides = { me: 'p5', get: (id) => (present && id === ride.driver ? ride : undefined), all: () => (present ? [ride] : []) };
  game.rides = rides;
  return { game, ride, gone: () => (present = false) };
}

/** The world point beside seat `i`'s door (the driver's side is the left, -x). */
function door(ride: Ride, i: number) {
  const spec = specs[ride.model];
  const p = seatPoints(spec)[i];
  const half = spec.kind === 'car' ? spec.width / 2 : 1;
  const side = p[0] < 0 ? -1 : 1;
  return ride.position.add(new V3(side * (half + 0.6), 0, p[2]));
}

const stand = (game: ReturnType<typeof setup>['game'], p: V3) => Object.assign(game.walker, { x: p.x, y: p.y, z: p.z });

describe('riding along in another player’s vehicle', () => {
  it('offers a free seat within 3 m of a door, naming the driver', () => {
    const { game, ride } = setup();
    stand(game, door(ride, 1));
    expect(game.nearby()).toBe('ride:p2');
    expect(game.targetName('ride:p2')).toBe('SUV with Sam');
    stand(game, door(ride, 1).add(new V3(4, 0, 0)));
    expect(game.nearby()).toBeUndefined();
  });

  it('offers nothing while it’s moving, in the air, or full', () => {
    const { game, ride } = setup();
    stand(game, door(ride, 1));
    ride.velocity = new V3(0, 0, -3);
    expect(game.nearby()).toBeUndefined();
    ride.velocity = new V3(0, 0, 0);
    ride.airborne = true;
    expect(game.nearby()).toBeUndefined();
    ride.airborne = false;
    ride.aboard = [1, 2, 3, 4].map((seat) => ({ id: `p${10 + seat}`, seat }));
    expect(game.nearby()).toBeUndefined();
    ride.aboard.pop();
    expect(game.nearby()).toBe('ride:p2');
  });

  it('can face a parked car across the gap from a passenger seat', () => {
    const { game, ride } = setup('suv', new V3(20, 0, 0), [{ id: 'car', model: 'compact', x: 24, z: 0, yaw: 0 }]);
    stand(game, door(ride, 1));
    game.walker.yaw = -Math.PI / 2;
    expect(game.nearby()).toBe('car');
    game.walker.yaw = Math.PI / 2;
    expect(game.nearby()).toBe('ride:p2');
  });

  it('prefers the other player’s vehicle to the parked copy of it on this device', () => {
    const { game, ride } = setup('suv', new V3(20, 0, 0), [{ id: 'suv', model: 'suv', x: 20, z: 0, yaw: 0 }]);
    stand(game, door(ride, 1));
    expect(game.nearby()).toBe('ride:p2');
  });

  it('takes the free seat nearest you and rides along, without driving, shooting or resetting', () => {
    const { game, ride } = setup();
    game.armory.select('pistol');
    stand(game, door(ride, 1));
    game.interact();
    expect(game.mode).toBe('passenger');
    expect(game.passenger?.seat).toBe(1);
    expect(game.passenger?.name).toBe('Sam');
    expect(game.notice).toContain('Riding with Sam');
    expect(game.current).toBeUndefined();
    expect(game.armory.current).toBeNull();
    // The vehicle drives off; you go with it, in your seat.
    ride.position = new V3(20, 0, -50);
    hold(game, ['KeyW', 'Mouse0'], 0.2);
    const seat = ride.position.add(new V3(...seatPoints(specs.suv)[1]));
    expect(Math.hypot(game.walker.x - seat.x, game.walker.z - seat.z)).toBeLessThan(0.5);
    expect(game.passenger!.eye.sub(seat).length()).toBeLessThan(0.01);
    expect(game.shots).toHaveLength(0);
    game.reset();
    expect(game.mode).toBe('passenger');
    expect(Math.hypot(game.walker.x - seat.x, game.walker.z - seat.z)).toBeLessThan(0.5);
  });

  it('fast travel takes you out of your seat and away', () => {
    const { game, ride } = setup();
    stand(game, door(ride, 1));
    game.interact();
    expect(game.mode).toBe('passenger');
    game.travel({ x: 400, z: 400, yaw: 0 });
    expect(game.mode).toBe('foot');
    expect(game.passenger).toBeNull();
    expect(game.walker).toMatchObject({ x: 400, z: 400 });
    hold(game, [], 0.5);
    expect(game.walker.x).toBe(400);
  });

  it('gets out beside your seat’s door, on your feet', () => {
    const { game, ride } = setup();
    stand(game, door(ride, 2));
    game.interact();
    expect(game.passenger?.seat).toBe(2);
    hold(game, [], 0.2);
    game.interact();
    expect(game.mode).toBe('foot');
    expect(game.passenger).toBeNull();
    const d = door(ride, 2);
    expect(Math.hypot(game.walker.x - d.x, game.walker.z - d.z)).toBeLessThan(1.2);
    expect(game.walker.tumble).toBeNull();
  });

  it('throws a flare out of the window at a stray’s pen, riding along in a Humvee, instead of getting out (specs/45-mesozoic-mountain.md#flares)', () => {
    const { game, ride } = setup('humvee');
    stand(game, door(ride, 2));
    game.interact();
    expect(game.mode).toBe('passenger');
    hold(game, [], 0.2);
    let thrown = 0;
    let offered = true;
    game.parkAct = () => offered && ++thrown > 0;
    game.interact();
    expect(thrown).toBe(1);
    expect(game.mode).toBe('passenger');
    // Nothing to throw at: E gets you out as ever.
    offered = false;
    game.interact();
    expect(game.mode).toBe('foot');
  });

  it('tumbles out of a car moving faster than 4 m/s', () => {
    const { game, ride } = setup();
    stand(game, door(ride, 1));
    game.interact();
    ride.velocity = new V3(0, 0, -12);
    hold(game, [], 0.1);
    game.interact();
    game.interact();
    expect(game.mode).toBe('foot');
    expect(game.walker.tumble).not.toBeNull();
  });

  it('jumps out of the door of an airplane in the air, or out of the C-130’s open ramp', () => {
    const cessna = setup('plane');
    stand(cessna.game, door(cessna.ride, 1));
    cessna.game.interact();
    expect(cessna.game.mode).toBe('passenger');
    cessna.ride.airborne = true;
    cessna.ride.position = new V3(20, 300, 0);
    cessna.ride.velocity = new V3(0, 0, -50);
    hold(cessna.game, [], 0.1);
    cessna.game.interact();
    cessna.game.interact();
    expect(cessna.game.mode).toBe('foot');
    expect(cessna.game.walker.fall).toMatchObject({ opened: false });
    expect(cessna.game.walker.y).toBeGreaterThan(290);
    expect(cessna.game.walker.fall!.vz).toBeCloseTo(-50, 0);

    const herc = setup('spooky');
    stand(herc.game, door(herc.ride, 5));
    herc.game.interact();
    expect(herc.game.passenger?.seat).toBeGreaterThanOrEqual(2);
    Object.assign(herc.ride, { airborne: true, ramp: 1, position: new V3(20, 600, 0), velocity: new V3(0, 0, -60) });
    hold(herc.game, [], 0.1);
    herc.game.interact();
    herc.game.interact();
    expect(herc.game.mode).toBe('foot');
    expect(herc.game.walker.fall).not.toBeNull();
    // Out the back, behind the hold.
    expect(herc.game.walker.z).toBeGreaterThan(herc.ride.position.z + specs.spooky.hold!.back);
  });

  it('puts you out where your seat was when the ride ends', () => {
    const { game, ride, gone } = setup();
    stand(game, door(ride, 1));
    game.interact();
    ride.position = new V3(20, 0, -30);
    hold(game, [], 0.1);
    gone();
    hold(game, [], 0.1);
    expect(game.mode).toBe('foot');
    expect(game.passenger).toBeNull();
    expect(game.notice).toBe("Your ride's over");
    expect(Math.hypot(game.walker.x - 20, game.walker.z + 30)).toBeLessThan(4);
  });

  it('moves over when someone who joined first took the same seat, and gets out if none is left', () => {
    const { game, ride } = setup('sport');
    stand(game, door(ride, 1));
    game.interact();
    expect(game.passenger?.seat).toBe(1);
    ride.aboard = [{ id: 'p1', seat: 1 }];
    hold(game, [], 0.1);
    expect(game.mode).toBe('foot');
    expect(game.notice).toBe('No seat left');

    const suv = setup('suv');
    stand(suv.game, door(suv.ride, 1));
    suv.game.interact();
    suv.ride.aboard = [{ id: 'p1', seat: 1 }];
    hold(suv.game, [], 0.1);
    expect(suv.game.mode).toBe('passenger');
    expect(suv.game.passenger?.seat).toBe(2);
    // Someone who joined later doesn't move you.
    suv.ride.aboard = [{ id: 'p9', seat: 2 }];
    hold(suv.game, [], 0.1);
    expect(suv.game.passenger?.seat).toBe(2);
  });

  it('slumps out beside the vehicle when knocked out', () => {
    const { game, ride } = setup();
    stand(game, door(ride, 1));
    game.interact();
    game.hurt(1000);
    expect(game.mode).toBe('foot');
    expect(game.passenger).toBeNull();
    expect(game.walker.tumble).not.toBeNull();
  });

  it('shows only Use and the actions menu on a touch screen', () => {
    const { game, ride } = setup();
    stand(game, door(ride, 1));
    game.interact();
    const s = situationOf(game, false);
    expect(s.mode).toBe('passenger');
    expect(touchButtons(s).map((b) => b.id)).toEqual(['use', 'actions']);
    expect(touchActions(s).map((a) => a.id)).toEqual(['view']);
  });
});

it('allows the Iskra passenger to eject independently', () => {
  const { game, ride } = setup('jet');
  stand(game, door(ride, 1));
  game.interact();
  ride.airborne = true;
  ride.position.y = 400;
  game.interact();
  expect(game.mode).toBe('passenger');
  game.interact();
  expect(game.ejection).toBeTruthy();
  hold(game, [], 0.65);
  expect(game.walker.fall?.opened).toBe(true);
});

it('launches the rear seat when the pilot ejects, but not when the driver disconnects', () => {
  for (const ejected of [false, true]) {
    const { game, ride, gone } = setup('jet');
    stand(game, door(ride, 1));
    game.interact();
    ride.airborne = true;
    ride.position.y = 400;
    hold(game, [], 0.1);
    game.rides!.ejected = () => ejected;
    gone();
    hold(game, [], 0.7);
    expect(!!game.walker.fall?.opened).toBe(ejected);
  }
});
