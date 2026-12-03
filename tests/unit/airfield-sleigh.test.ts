import { describe, expect, it } from 'vitest';
import { airfieldSleigh, airfieldSleighSpot, airfieldSwap, type SwapOut } from '../../src/gameplay/airfield-sleigh';

// The sleigh at the airfield (specs/48-seasons.md#the-sleigh-at-the-airfield).
const spot = { x: 100, z: 200 };
const parked = (aboard = false): SwapOut => ({ x: spot.x + 1, z: spot.z, aboard });
const away = (aboard = false): SwapOut => ({ x: spot.x + 400, z: spot.z, aboard });

describe('the sleigh at the airfield', () => {
  it("parks on the A-37B's spot, facing the same way", () => {
    const s = airfieldSleighSpot({ vehicles: [{ id: 'plane', model: 'plane', x: 0, z: 0, yaw: 0 }, { id: 'jet', model: 'jet', x: 5, z: 6, yaw: 1.2 }] });
    expect(s).toEqual({ id: airfieldSleigh.id, model: 'sleigh', x: 5, z: 6, yaw: 1.2 });
    expect(airfieldSleighSpot({ vehicles: [] })).toBeNull();
  });

  it('in winter, puts away a parked A-37B at once and parks the sleigh', () => {
    expect(airfieldSwap(true, parked(), null, { x: spot.x + 3, z: spot.z }, spot)).toEqual({ jet: 'lock', sleigh: 'park' });
  });

  it("leaves the A-37B you're in alone, and parks no sleigh over it", () => {
    expect(airfieldSwap(true, parked(true), null, { x: spot.x + 1, z: spot.z }, spot)).toEqual({ jet: null, sleigh: null });
  });

  it('puts away an A-37B left off its spot once you are 150 m from it, and the sleigh parks meanwhile', () => {
    const jet = away();
    expect(airfieldSwap(true, jet, null, { x: jet.x + 20, z: jet.z }, spot)).toEqual({ jet: null, sleigh: 'park' });
    expect(airfieldSwap(true, jet, null, { x: jet.x + 160, z: jet.z }, spot)).toEqual({ jet: 'lock', sleigh: 'park' });
  });

  it('in summer, sends the sleigh home and brings the A-37B back', () => {
    expect(airfieldSwap(false, null, parked(), { x: spot.x + 3, z: spot.z }, spot)).toEqual({ jet: 'unlock', sleigh: 'drop' });
    expect(airfieldSwap(false, null, parked(true), spot, spot)).toEqual({ jet: null, sleigh: null });
    const sleigh = away();
    expect(airfieldSwap(false, null, sleigh, { x: sleigh.x + 20, z: sleigh.z }, spot)).toEqual({ jet: 'unlock', sleigh: null });
    expect(airfieldSwap(false, null, sleigh, { x: sleigh.x + 160, z: sleigh.z }, spot)).toEqual({ jet: 'unlock', sleigh: 'drop' });
  });

  it("changes nothing once each season's vehicle is out", () => {
    expect(airfieldSwap(true, null, parked(), spot, spot)).toEqual({ jet: null, sleigh: null });
    expect(airfieldSwap(false, parked(), null, spot, spot)).toEqual({ jet: null, sleigh: null });
    expect(airfieldSwap(true, null, away(true), spot, spot)).toEqual({ jet: null, sleigh: null });
  });
});
