// What Mesozoic Mountain's people say (specs/45-mesozoic-mountain.md#the-people).
import { describe, expect, it } from 'vitest';
import { Banter, Narrator, type ParkContext } from '../../src/gameplay/park-banter';
import { cast, scenes, type Speaker } from '../../src/gameplay/park-script';

const dt = 1 / 10;
const everyone = new Set<Speaker>(['founder', 'scientist', 'hiker', 'officer']);

const context = (over: Partial<ParkContext> = {}): ParkContext => ({
  stage: 'off',
  tourSeen: 0,
  tourMask: 0,
  chase: 0,
  power: true,
  sight: 0,
  riding: false,
  near: { post: false, gate: false, landing: false, heli: false, exhibit: null, stop: null, ptero: false, brachio: false, rex: false, raptors: false, pair: false, deer: false },
  pair: 'stranded',
  fuel: false,
  fill: false,
  prime: 0,
  breakers: 0,
  strays: 0,
  hurt: false,
  rammed: false,
  present: new Set<Speaker>(['founder', 'scientist']),
  ...over,
});
const near = (over: Partial<ParkContext['near']>) => ({ ...context().near, ...over });

/** Runs the narrator for `seconds`, returning each line as it starts. */
function listen(n: Narrator, ctx: ParkContext, seconds: number) {
  const said: { who: Speaker; text: string }[] = [];
  let last: object | null = null;
  for (let t = 0; t < seconds; t += dt) {
    const line = n.step(dt, ctx);
    if (line && line !== last) said.push(line);
    last = line;
  }
  return said;
}
const text = (said: { text: string }[]) => said.map((l) => l.text).join(' | ');

describe('captions', () => {
  it('play one at a time, long enough to read, urgent ones cutting in', () => {
    const b = new Banter();
    b.say('a', { lines: [{ who: 'founder', text: 'One.' }, { who: 'scientist', text: 'Two.' }] }, everyone);
    const first = b.update(dt)!;
    expect(first.text).toBe('One.');
    expect(b.update(1)!).toBe(first);
    b.say('b', { urgent: true, lines: [{ who: 'officer', text: 'Run!' }] }, everyone);
    expect(b.update(dt)!.text).toBe('Run!');
    for (let t = 0; t < 10; t += dt) b.update(dt);
    expect(b.update(dt)).toBeNull();
    expect(b.quiet).toBeGreaterThan(3);
  });

  it('never drop what to do next, however urgent the news', () => {
    const b = new Banter();
    b.say('chatter', { lines: [{ who: 'founder', text: 'Lamps.' }, { who: 'founder', text: 'Gates.' }] }, everyone);
    b.say('how', { keep: true, lines: [{ who: 'scientist', text: 'Press E.' }] }, everyone);
    b.update(dt);
    b.say('danger', { urgent: true, lines: [{ who: 'officer', text: 'Raptors!' }] }, everyone);
    const said: string[] = [];
    for (let t = 0; t < 30; t += dt) {
      const line = b.update(dt);
      if (line && said[said.length - 1] !== line.text) said.push(line.text);
    }
    expect(said).toEqual(['Raptors!', 'Press E.']);
    for (const id of ['generator', 'roundup', 'radio', 'camp'] as const) expect((scenes[id] as { keep?: boolean }).keep, id).toBe(true);
  });

  it('only come from those there, and once unless they may again', () => {
    const b = new Banter();
    const scene = { again: 20, lines: [{ who: 'hiker' as const, text: 'Help.' }] };
    expect(b.say('x', scene, new Set<Speaker>(['founder']))).toBe(false);
    expect(b.say('x', scene, everyone)).toBe(true);
    expect(b.say('x', scene, everyone)).toBe(false);
    for (let t = 0; t < 21; t += dt) b.update(dt);
    expect(b.say('x', scene, everyone)).toBe(true);
    const once = { lines: scene.lines };
    expect(b.say('y', once, everyone)).toBe(true);
    for (let t = 0; t < 100; t += 1) b.update(1);
    expect(b.say('y', once, everyone)).toBe(false);
  });

  it('are written for everyone, and short enough to read on a phone', () => {
    for (const [id, s] of Object.entries(scenes)) {
      expect(s.lines.length, id).toBeGreaterThan(0);
      for (const l of s.lines) {
        expect(cast[l.who], id).toBeDefined();
        expect(l.text.length, l.text).toBeLessThanOrEqual(120);
      }
    }
  });
});

describe('the narrator', () => {
  it('welcomes you to the tour: no expense spared, and the scientist coming along', () => {
    const n = new Narrator();
    n.step(dt, context());
    const said = listen(n, context({ stage: 'tour' }), 40);
    expect(said[0].who).toBe('founder');
    expect(text(said)).toMatch(/spared no expense/i);
    expect(said.some((l) => l.who === 'scientist')).toBe(true);
  });

  it('explains each exhibit, and asks where the dinosaurs are at the empty ones', () => {
    const n = new Narrator();
    n.step(dt, context());
    listen(n, context({ stage: 'tour' }), 60);
    expect(text(listen(n, context({ stage: 'tour', riding: true, near: near({ exhibit: 'Parasaur Hollow' }) }), 30))).toMatch(/Parasaur/);
    listen(n, context({ stage: 'tour', riding: true, near: near({ exhibit: 'Ankylosaur Glen' }) }), 30);
    expect(text(listen(n, context({ stage: 'tour', riding: true, near: near({ exhibit: 'Iguanodon Grove' }) }), 30))).toMatch(/actually have dinosaurs\?/);
    for (const stop of [0, 1, 2]) expect(listen(n, context({ stage: 'tour', near: near({ stop }) }), 20).length, `stop ${stop}`).toBeGreaterThan(0);
  });

  it('names the next tour stop from those not yet seen, in whatever order you take them', () => {
    // At stop `stop` with the stops in `seen` (a bit each) already visited: what Mr. Pemberton says.
    const at = (stop: number, seen: number) => {
      const n = new Narrator();
      n.step(dt, context());
      listen(n, context({ stage: 'tour' }), 60);
      return text(listen(n, context({ stage: 'tour', tourMask: seen, near: near({ stop }) }), 30));
    };
    // In order: the Brachiosaurs next.
    expect(at(0, 0)).toMatch(/Next stop: Brachiosaur Valley/);
    // The Brachiosaurs first: Triceratops Flats is the next one not seen, and that's not the last.
    expect(at(1, 0)).toMatch(/Next stop: Triceratops Flats/);
    expect(at(1, 0)).not.toMatch(/Last stop/);
    // Stegosaur Ridge first, then the Triceratops: the Brachiosaurs are last.
    expect(at(2, 0)).toMatch(/Next stop: Triceratops Flats/);
    expect(at(0, 0b100)).toMatch(/Last stop after this: Brachiosaur Valley/);
    expect(at(0, 0b100)).not.toMatch(/Stegosaur Ridge/);
    // The last one: no next stop.
    expect(at(1, 0b101)).not.toMatch(/Next stop|Last stop/);
    // The stops' own lines don't promise one.
    for (const id of ['trikeStop', 'brachioStop', 'stegoStop', 'gather1', 'gather2'] as const)
      for (const l of scenes[id].lines) expect(l.text, id).not.toMatch(/next stop|last stop|stegosaurs!/i);
  });

  it('keeps talking on a long quiet drive', () => {
    const n = new Narrator();
    n.step(dt, context());
    listen(n, context({ stage: 'tour' }), 30);
    expect(listen(n, context({ stage: 'tour', riding: true }), 200).length).toBeGreaterThanOrEqual(6);
  });

  it('drops what’s waiting to be said once the story has moved on', () => {
    const n = new Narrator();
    n.step(dt, context());
    listen(n, context({ stage: 'tour' }), 1);
    // On to the generator at once: no more welcome.
    expect(text(listen(n, context({ stage: 'generator' }), 40))).not.toMatch(/spared no expense|first stop/i);
  });

  it('comments as the weather turns, the power fails and the T. rex comes', () => {
    const n = new Narrator();
    const all = { present: everyone, pair: 'following' as const };
    n.step(dt, context(all));
    listen(n, context({ ...all, stage: 'tour' }), 40);
    expect(text(listen(n, context({ ...all, stage: 'tour', tourSeen: 1 }), 30))).toMatch(/dark|weather|coming/i);
    expect(text(listen(n, context({ ...all, stage: 'tour', tourSeen: 2 }), 30))).toMatch(/Pressure|back/i);
    // The storm breaks: nothing said until the bolt takes the power, then what happened, then where to go.
    expect(text(listen(n, context({ ...all, stage: 'outage', tourSeen: 3, power: true }), 2))).not.toMatch(/power|fences/i);
    const cut = text(listen(n, context({ ...all, stage: 'outage', tourSeen: 3, power: false }), 16));
    expect(cut).toMatch(/power/i);
    expect(cut).toMatch(/fences/i);
    expect(cut).not.toMatch(/Fort McDowell/);
    expect(text(listen(n, context({ ...all, stage: 'crossing', tourSeen: 3, power: false }), 20))).toMatch(/Fort McDowell/);
    // Seen in the lightning on the crossing, then standing in the road at the fork: go right.
    expect(text(listen(n, context({ ...all, stage: 'crossing', sight: 1, riding: true }), 12))).toMatch(/what was that/i);
    expect(text(listen(n, context({ ...all, stage: 'crossing', sight: 2, riding: true }), 12))).toMatch(/right/i);
    // At the fort: the deer, then shapes in the trees.
    expect(text(listen(n, context({ ...all, stage: 'generator', sight: 2, near: near({ deer: true }) }), 40))).toMatch(/deer/i);
    expect(text(listen(n, context({ ...all, stage: 'generator', sight: 3, fuel: true }), 15))).toMatch(/raptors/i);
    // Away from the fort, the T. rex comes after you.
    listen(n, context({ ...all, stage: 'escape', sight: 3, riding: true }), 20);
    const chased = listen(n, context({ ...all, stage: 'escape', sight: 3, chase: 1, riding: true }), 3);
    expect(text(chased)).toMatch(/Footsteps|T\. rex/i);
    expect(text(listen(n, context({ ...all, stage: 'escape', sight: 3, chase: 1, riding: true, rammed: true }), 6))).toMatch(/bumper|bit/i);
    // It stops at the tree; you've lost it, or have you?
    expect(text(listen(n, context({ ...all, stage: 'escape', sight: 3, chase: 2, riding: true }), 20))).toMatch(/tree|lost/i);
    expect(text(listen(n, context({ ...all, stage: 'escape', sight: 3, chase: 3, riding: true }), 8))).toMatch(/back|landing/i);
    // It stops at the gate.
    expect(text(listen(n, context({ ...all, stage: 'escape', sight: 3, chase: 5, riding: true }), 20))).toMatch(/gate/i);
  });

  // The kill at Parasaur Hollow, the talk at the landing, then the T. rex at the gate (specs/45-mesozoic-mountain.md#the-chase).
  it('shouts as the T. rex takes a parasaurolophus, talks it over at the landing, then sees it at the gate', () => {
    const n = new Narrator();
    const all = { present: everyone, pair: 'following' as const, stage: 'escape', sight: 3 };
    n.step(dt, context({ ...all, chase: 3, riding: true }));
    listen(n, context({ ...all, chase: 3, riding: true }), 8);
    expect(text(listen(n, context({ ...all, chase: 6, riding: true }), 8))).toMatch(/parasaur/i);
    // Driving on, nothing more about it; at the landing they talk it over.
    listen(n, context({ ...all, chase: 6, riding: true }), 20);
    const talk = text(listen(n, context({ ...all, chase: 6, near: near({ landing: true }) }), 16));
    expect(talk).toMatch(/meal|eating/i);
    expect(talk).not.toMatch(/gate/i);
    // It comes to the gate, and won't come into the lights.
    const gate = text(listen(n, context({ ...all, chase: 5, near: near({ landing: true }) }), 12));
    expect(gate).toMatch(/gate/i);
    expect(gate).toMatch(/lights/i);
  });

  it('says flying in the storm is madness, at a helicopter, and not before the storm', () => {
    const n = new Narrator();
    const all = { present: everyone, pair: 'following' as const };
    n.step(dt, context({ ...all, stage: 'tour' }));
    listen(n, context({ ...all, stage: 'tour' }), 60);
    expect(text(listen(n, context({ ...all, stage: 'tour', near: near({ heli: true }) }), 10))).not.toMatch(/fly/i);
    listen(n, context({ ...all, stage: 'generator' }), 60);
    const said = text(listen(n, context({ ...all, stage: 'generator', near: near({ heli: true }) }), 20));
    expect(said).toMatch(/fly/i);
    expect(said).toMatch(/storm|wind|lightning|see/i);
    // Once, then again only a while later.
    expect(text(listen(n, context({ ...all, stage: 'generator', near: near({ heli: true }) }), 50))).not.toMatch(/fly/i);
    expect(text(listen(n, context({ ...all, stage: 'generator', near: near({ heli: true }) }), 80))).toMatch(/fly/i);
  });

  it('says each sighting once, and nothing of a sighting it joined after', () => {
    const n = new Narrator();
    const all = { present: everyone, pair: 'following' as const, stage: 'crossing' };
    n.step(dt, context({ ...all, sight: 1 }));
    expect(text(listen(n, context({ ...all, sight: 1 }), 20))).not.toMatch(/what was that/i);
    const m = new Narrator();
    m.step(dt, context(all));
    expect(text(listen(m, context({ ...all, sight: 1 }), 12))).toMatch(/what was that/i);
    expect(text(listen(m, context({ ...all, sight: 1 }), 30))).not.toMatch(/what was that/i);
  });

  it('says what to do at each step of the generator, and the round-up', () => {
    const n = new Narrator();
    const all = { present: everyone, pair: 'following' as const };
    n.step(dt, context({ ...all, stage: 'crossing' }));
    expect(text(listen(n, context({ ...all, stage: 'generator' }), 30))).toMatch(/fuel can.*press E/i);
    expect(text(listen(n, context({ ...all, stage: 'generator', fuel: true }), 20))).toMatch(/press E/i);
    expect(text(listen(n, context({ ...all, stage: 'generator', fuel: true, fill: true }), 30))).toMatch(/raptor scouts/i);
    // Primed, the rest of the pack is coming.
    expect(text(listen(n, context({ ...all, stage: 'generator', fuel: true, fill: true, prime: 2 }), 20))).toMatch(/pack/i);
    // The round-up: flares, the stray's own pen, the red lamp, and the car near the T. rex.
    expect(text(listen(n, context({ ...all, stage: 'roundup', strays: 4 }), 40))).toMatch(/flare.*own pen.*red lamp.*stay in the car/is);
    expect(listen(n, context({ ...all, stage: 'radio' }), 20).length).toBeGreaterThan(0);
    expect(listen(n, context({ ...all, stage: 'camp' }), 20).length).toBeGreaterThan(0);
    expect(text(listen(n, context({ ...all, stage: 'done' }), 30))).toMatch(/Apache/);
  });

  it('introduces the hiker and the officer, who join you', () => {
    const n = new Narrator();
    const met = { present: everyone, near: near({ pair: true }) };
    expect(listen(n, context(met), 20).map((l) => l.who)).toEqual(expect.arrayContaining(['officer', 'hiker']));
    expect(text(listen(n, context({ ...met, pair: 'following' }), 20))).toMatch(/rifle|stick/i);
  });

  it('warns you of a T. rex near, raptors closing in and bites', () => {
    const n = new Narrator();
    const all = { present: everyone, pair: 'following' as const, stage: 'roundup' };
    n.step(dt, context(all));
    listen(n, context(all), 40);
    expect(text(listen(n, context({ ...all, near: near({ rex: true }) }), 8))).toMatch(/move/i);
    expect(text(listen(n, context({ ...all, near: near({ raptors: true }) }), 8))).toMatch(/Raptors/i);
    expect(listen(n, context({ ...all, hurt: true }), 8).length).toBeGreaterThan(0);
  });
});
