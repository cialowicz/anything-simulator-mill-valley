import { describe, expect, it } from 'vitest';
import { callRepeat, dinoAmbient, voiceOf } from '../../src/gameplay/dino-voice';
import { dinoVoice, fallbackVoice, rexLoud, stompMix } from '../../src/audio/events';
import { samples, winterSamples } from '../../src/audio/samples';
import { playDinos } from '../../src/gameplay/play-dino';
import type { DinoCall } from '../../src/gameplay/dinosaurs';
import type { DinoSpecies } from '../../src/world/models/dinosaurs';

const calls: DinoCall['what'][] = ['honk', 'bellow', 'grunt', 'stamp', 'swish', 'roar', 'growl', 'shriek', 'chirp', 'snarl', 'cry', 'step', 'bite'];
const species: DinoSpecies[] = ['brachio', 'parasaur', 'trike', 'stego', 'rex', 'raptor', 'ptero', 'compy', 'mosa'];
const plantEaters: DinoSpecies[] = ['brachio', 'parasaur', 'trike', 'stego'];
/** Recordings a dinosaur may borrow: summer's own, and outside winter the reindeer's, loaded with the island's. */
const known = [...Object.keys(samples), ...Object.keys(winterSamples)];

describe('dinosaur calls (specs/45-mesozoic-mountain.md#calls)', () => {
  it('fit what each is doing', () => {
    // A T. rex snarls hunting you, roars chasing your car, and growls prowling.
    expect(voiceOf({ species: 'rex', state: 'hunt' })).toBe('snarl');
    expect(voiceOf({ species: 'rex', state: 'chase' })).toBe('roar');
    expect(voiceOf({ species: 'rex', state: 'roar' })).toBe('roar');
    expect(voiceOf({ species: 'rex', state: 'graze' })).toBe('growl');
    expect(voiceOf({ species: 'trike', state: 'graze' })).toBeNull();
    expect(voiceOf({ species: 'raptor', state: 'hunt' })).toBe('growl');
    expect(voiceOf({ species: 'raptor', state: 'stalk' })).toBe('snarl');
    expect(voiceOf({ species: 'raptor', state: 'lunge' })).toBe('growl');
    for (const state of ['circle', 'dive', 'flee'] as const) expect(voiceOf({ species: 'ptero', state })).toBe('shriek');
    expect(voiceOf({ species: 'compy', state: 'flee' })).toBe('chirp');
    expect(voiceOf({ species: 'brachio', state: 'flee' })).toBe('bellow');
  });

  it('gives players and both herds the same T. rex roar and rough raptor growl', () => {
    expect(playDinos.rex.call).toBe(voiceOf({ species: 'rex', state: 'chase' }));
    expect(playDinos.raptor.call).toBe(voiceOf({ species: 'raptor', state: 'hunt' }));
    const rex = dinoVoice(playDinos.rex.call, 'rex')!;
    expect(rex[0]).toMatchObject({ sample: 'dinoScreech', pitch: 1.1 });
    expect(rex[1]).toMatchObject({ sample: 'dinoRoar', range: 500 });
    expect(rex[1].level).toBeLessThan(rex[0].level);
    const raptor = dinoVoice(playDinos.raptor.call, 'raptor')!;
    expect(raptor.map(v => v.sample)).toEqual(['dinoGrowl', 'dinoSnarl']);
    expect(raptor[0].level).toBeGreaterThan(raptor[1].level);
    expect(dinoVoice('roar', 'mosa')!.map(v => v.sample)).toEqual(['dinoRoar']);
  });

  it('keep coming from a circling pteranodon, a hunting T. rex and a chasing one', () => {
    expect(callRepeat({ species: 'ptero', state: 'circle' })).toBeGreaterThan(1);
    expect(callRepeat({ species: 'ptero', state: 'circle' })).toBeLessThan(4);
    expect(callRepeat({ species: 'ptero', state: 'fly' })).toBeNull();
    expect(callRepeat({ species: 'rex', state: 'hunt' })).toBe(4);
    expect(callRepeat({ species: 'rex', state: 'chase' })).toBe(7);
    expect(callRepeat({ species: 'raptor', state: 'hunt' })).toBeNull();
  });

  it('are recordings, at a sensible level, pitch and range, all but the swish', () => {
    for (const what of calls)
      for (const who of species) {
        const v = dinoVoice(what, who);
        if (what === 'swish' || (what === 'stamp' && who !== 'trike')) {
          expect(v, `${who} ${what}`).toBeNull();
          continue;
        }
        expect(v!.length, `${who} ${what}`).toBeGreaterThan(0);
        for (const layer of v!) {
          expect(known, `${who} ${what}`).toContain(layer.sample);
          expect(layer.level, `${who} ${what}`).toBeGreaterThan(0);
          expect(layer.level, `${who} ${what}`).toBeLessThanOrEqual(who === 'rex' ? rexLoud : 1);
          expect(layer.pitch, `${who} ${what}`).toBeGreaterThan(0.45);
          expect(layer.pitch, `${who} ${what}`).toBeLessThan(2);
          expect(layer.range, `${who} ${what}`).toBeGreaterThanOrEqual(80);
          expect(layer.range, `${who} ${what}`).toBeLessThanOrEqual(700);
        }
      }
    // A T. rex's roar carries; its cry, heard from far off, farther still.
    expect(dinoVoice('roar', 'rex')![0].range).toBe(500);
    expect(Math.min(...dinoVoice('cry', 'rex')!.map((v) => v.range))).toBe(700);
  });

  it('are 3 dB louder from a T. rex, its footfalls too, and no louder from a raptor', () => {
    expect(rexLoud).toBeCloseTo(10 ** (3 / 20), 5);
    expect(dinoVoice('roar', 'rex')![0].level).toBeCloseTo(rexLoud, 5);
    expect(dinoVoice('snarl', 'rex')![0].level).toBeCloseTo(0.9 * rexLoud, 5);
    expect(dinoVoice('snarl', 'raptor')![0].level).toBe(0.75);
    expect(dinoVoice('growl', 'raptor')![0].level).toBe(0.7);
    // The stomp is the T. rex's alone: its recording itself plays 3 dB up.
    expect(samples.dinoStep.loudness).toBeCloseTo(-5.5, 1);
  });

  it('cry out as a screech and a growl together, deep', () => {
    const cry = dinoVoice('cry', 'rex')!;
    expect(cry.map((v) => v.sample).sort()).toEqual(['dinoGrowl', 'dinoScreech']);
    for (const v of cry) expect(v.pitch).toBeLessThan(1);
  });

  it('bite into a kill with a deep snarl and a growl, heard well off', () => {
    const bite = dinoVoice('bite', 'rex')!;
    expect(bite.map((v) => v.sample).sort()).toEqual(['dinoGrowl', 'dinoSnarl']);
    for (const v of bite) expect(v.pitch).toBeLessThan(1);
    expect(Math.min(...bite.map((v) => v.range))).toBeGreaterThanOrEqual(300);
  });

  it('snarl deeper from a T. rex than from a raptor', () => {
    expect(dinoVoice('snarl', 'rex')![0].sample).toBe('dinoSnarl');
    expect(dinoVoice('snarl', 'rex')![0].pitch).toBeLessThan(dinoVoice('snarl', 'raptor')![0].pitch);
  });

  it('give each plant eater its own grunt and bellow, from the bellow, a snort and the reindeer', () => {
    const grunts = plantEaters.map((s) => dinoVoice('grunt', s)![0]);
    expect(new Set(grunts.map((v) => `${v.sample}@${v.pitch}`)).size).toBe(plantEaters.length);
    expect(dinoVoice('grunt', 'trike')![0].sample).toBe('snort');
    expect(dinoVoice('stamp', 'trike')![0].sample).toBe('snort');
    expect(dinoVoice('grunt', 'stego')![0].sample).toBe('reindeer');
    expect(dinoVoice('grunt', 'parasaur')![0].sample).toBe('reindeer');
    // The biggest calls lowest.
    const bellow = (s: DinoSpecies) => dinoVoice('bellow', s)![0];
    for (const s of plantEaters) expect(bellow(s).sample).toBe(s === 'parasaur' ? 'dinoHonk' : 'dinoBellow');
    expect(bellow('brachio').pitch).toBeLessThan(bellow('stego').pitch);
    expect(bellow('stego').pitch).toBeGreaterThan(bellow('trike').pitch);
    expect(bellow('brachio').range).toBeGreaterThan(bellow('parasaur').range);
  });

  it('give the parasaurs a trumpeting honk of their own, deeper than when they flee', () => {
    const honk = dinoVoice('honk', 'parasaur')![0];
    expect(honk.sample).toBe('dinoHonk');
    expect(honk.pitch).toBeLessThan(dinoVoice('bellow', 'parasaur')![0].pitch);
    expect(honk.range).toBeGreaterThanOrEqual(400);
  });

  it('borrow the reindeer only as a stand-in that falls back to the bellow until it loads', () => {
    const v = dinoVoice('grunt', 'stego')![0];
    expect(fallbackVoice(v).sample).toBe('dinoBellow');
    expect(fallbackVoice(dinoVoice('roar', 'rex')![0])).toEqual(dinoVoice('roar', 'rex')![0]);
  });
});

describe('calls now and then (specs/45-mesozoic-mountain.md#calls)', () => {
  it('come from grazing plant eaters near you and a T. rex out and far off, the same moments for everyone', () => {
    const herd = [
      { key: 'dino:1', x: 0, z: 0, species: 'stego' as DinoSpecies, state: 'graze', out: false },
      { key: 'dino:2', x: 400, z: 0, species: 'trike' as DinoSpecies, state: 'graze', out: false },
      { key: 'dino:3', x: 10, z: 0, species: 'trike' as DinoSpecies, state: 'flee', out: false },
      { key: 'dino:4', x: 600, z: 0, species: 'rex' as DinoSpecies, state: 'walk', out: true },
      { key: 'dino:5', x: 20, z: 0, species: 'rex' as DinoSpecies, state: 'walk', out: true },
      { key: 'dino:6', x: 600, z: 0, species: 'rex' as DinoSpecies, state: 'walk', out: false },
    ];
    const ear = { x: 0, z: 0 };
    const heard = dinoAmbient(0, 1200, herd, ear);
    const by = (k: string) => heard.filter((h) => h.thing.key === k).length;
    // About every half minute from the stegosaurus, a minute from the T. rex.
    expect(by('dino:1')).toBeGreaterThan(20);
    expect(by('dino:1')).toBeLessThan(60);
    expect(by('dino:2')).toBe(0);
    expect(by('dino:3')).toBe(0);
    expect(by('dino:4')).toBeGreaterThan(8);
    expect(by('dino:4')).toBeLessThan(30);
    expect(by('dino:5')).toBe(0);
    expect(by('dino:6')).toBe(0);
    for (const h of heard) expect(h.what).toBe(h.thing.species === 'rex' ? 'cry' : 'grunt');
    expect(dinoAmbient(0, 1200, herd, ear)).toEqual(heard);
  });
});

describe('a T. rex\'s stomp (specs/45-mesozoic-mountain.md#footfalls)', () => {
  it('is a recording, heard far', () => {
    const v = dinoVoice('step', 'rex')![0];
    expect(v.sample).toBe('dinoStep');
    expect(samples.dinoStep.files).toHaveLength(2);
    expect(v.range).toBe(450);
  });

  it('is mostly the thud close up and mostly echo far off, deeper and fading with distance', () => {
    const near = stompMix(10, 4),
      mid = stompMix(60, 4),
      far = stompMix(200, 4);
    expect(near.dry).toBeGreaterThan(0.8);
    expect(near.dry).toBeGreaterThan(near.wet * 4);
    expect(far.wet).toBeGreaterThan(far.dry * 2);
    expect(mid.dry).toBeLessThan(near.dry);
    expect(far.dry).toBeLessThan(mid.dry);
    expect(far.wet).toBeLessThan(stompMix(120, 4).wet);
    expect(far.cutoff).toBeLessThan(near.cutoff);
    expect(stompMix(460, 4).dry).toBe(0);
    expect(stompMix(460, 4).wet).toBeGreaterThan(0);
    expect(stompMix(710, 4)).toMatchObject({ dry: 0, wet: 0 });
  });

  it('lands harder running than walking', () => {
    expect(stompMix(20, 17).dry).toBeGreaterThan(stompMix(20, 1.5).dry);
    expect(stompMix(20, 17).dry).toBeLessThanOrEqual(1);
  });
});
