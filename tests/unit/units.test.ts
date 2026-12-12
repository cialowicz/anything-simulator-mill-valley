import { describe, expect, it } from 'vitest';
import { airspeedText, climbText, distanceText, heightText, knotsText, mph, speedText } from '../../src/gameplay/units';

describe('miles, feet and mph', () => {
  it('shows speeds in mph', () => {
    expect(mph(26.8224)).toBeCloseTo(60, 6);
    expect(speedText(0)).toBe('0 mph');
    expect(speedText(13.4112)).toBe('30 mph');
    expect(speedText(-13.4112)).toBe('30 mph');
  });

  it('shows airspeed in knots', () => {
    expect(airspeedText(0)).toBe('0 kt');
    expect(airspeedText(51.4444)).toBe('100 kt');
    expect(airspeedText(-51.4444)).toBe('100 kt');
    expect(knotsText(85)).toBe('85 kt');
  });

  it('shows short distances in feet (to 10 ft) and longer ones in miles', () => {
    expect(distanceText(0)).toBe('0 ft');
    expect(distanceText(30.48)).toBe('100 ft');
    expect(distanceText(101)).toBe('330 ft');
    expect(distanceText(160)).toBe('520 ft');
    expect(distanceText(161)).toBe('0.1 mi');
    expect(distanceText(1609.344)).toBe('1.0 mi');
    expect(distanceText(8500)).toBe('5.3 mi');
  });

  it('shows heights in feet and climb in feet per minute', () => {
    expect(heightText(100)).toBe('328 ft');
    expect(heightText(-2)).toBe('-7 ft');
    expect(climbText(5.08)).toBe('↑ 1000 ft/min');
    expect(climbText(-2.54)).toBe('↓ 500 ft/min');
    expect(climbText(0)).toBe('↑ 0 ft/min');
  });
});
