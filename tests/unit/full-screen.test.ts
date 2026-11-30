import { describe, expect, it } from 'vitest';
import { fullScreenWay } from '../../src/engine/full-screen';

const device = { api: false, iPhone: false, standalone: false };

describe('how a device plays full screen (specs/30-touch-controls.md#full-screen)', () => {
  it('uses the browser where it can fill the screen: iPad, Android, a computer', () => {
    expect(fullScreenWay({ ...device, api: true })).toBe('button');
  });

  it('on an iPhone, whose Safari cannot, suggests the Home Screen', () => {
    expect(fullScreenWay({ ...device, iPhone: true })).toBe('home-screen');
  });

  it('uses the browser on an iPhone too, should Safari ever allow it', () => {
    expect(fullScreenWay({ ...device, iPhone: true, api: true })).toBe('button');
  });

  it('offers nothing once started from the Home Screen', () => {
    expect(fullScreenWay({ ...device, iPhone: true, standalone: true })).toBe('none');
    expect(fullScreenWay({ ...device, api: true, standalone: true })).toBe('none');
  });

  it('offers nothing where there is no way', () => {
    expect(fullScreenWay(device)).toBe('none');
  });
});
