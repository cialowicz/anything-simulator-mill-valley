import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The menu's words (specs/41-menus.md): the Controls section names every key the game binds,
// and the intro doesn't sell a map smaller than the one we ship.
const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const controls = html.slice(html.indexOf('id="panel-controls"'), html.indexOf('</dl>', html.indexOf('id="panel-controls"')));
const text = controls.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('the menu text', () => {
  it('lists every bound key in Controls', () => {
    // Each key as the Controls text spells it, with what it does next to it.
    const keys: [string, RegExp][] = [
      ['5 RPG', /5 RPG/],
      ['G gear', /G gear/],
      ['B ramp', /B the cargo ramp/],
      ['B binoculars', /B raises your binoculars/],
      ['L siren', /L lights and siren/],
      ['J journal', /J opens your journal/],
      ['T chat', /Enter or T chats/],
      ['P photo', /P takes a photo/],
      ['X quit', /X quits an activity/],
      ['F hero car', /F calls/],
      ['C dive', /hold C to dive/],
      ['M mute', /M mutes/],
      ['Z emotes', /Z then 1–4 waves/],
      ['K gunner', /K takes the gunner's seat/],
      ['H horn', /H horn/],
    ];
    for (const [name, pattern] of keys) expect(text, name).toMatch(pattern);
  });

  it('groups the controls by what you are doing', () => {
    for (const group of ['On foot', 'Superheroes', 'Driving', 'Flying', 'Hang glider', 'Jet pack', 'Gyrocopter', 'Helicopters', 'Boats', 'Everywhere']) expect(controls).toContain(`<dt>${group}</dt>`);
  });

  it('pitches the whole map', () => {
    const intro = html.slice(html.indexOf('id="intro"'), html.indexOf('</p>', html.indexOf('id="intro"')));
    expect(intro).toMatch(/Bolinas/);
    expect(intro).not.toMatch(/race the pickup/);
  });
});
