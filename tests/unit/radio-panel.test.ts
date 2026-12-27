// The car radio's panel (specs/89-car-radio.md#the-panel): where it goes, and the song.
import { describe, expect, it } from 'vitest';
import { clearOf, freeSpot } from '../../src/gameplay/hud-layout';
import { songRules, stations } from '../../src/gameplay/car-radio';
import { NowPlaying } from '../../src/engine/now-playing';

const box = (left: number, top: number, width: number, height: number) => ({ left, top, right: left + width, bottom: top + height });
const screen = { width: 1280, height: 720 };
const size = { width: 300, height: 56 };
const at = (p: { left: number; top: number }) => box(p.left, p.top, size.width, size.height);

describe('its place', () => {
  const speed = box(1120, 560, 138, 104);
  it('is over the speed panel, in line with its right side', () => {
    const p = freeSpot(size, [speed], [speed], screen)!;
    expect(at(p).right).toBe(speed.right);
    expect(at(p).bottom).toBeLessThan(speed.top);
  });

  it('moves on from one that is taken, and is always clear and on the screen', () => {
    const weapon = box(1100, 470, 158, 70),
      mission = box(900, 20, 358, 90);
    const blockers = [speed, weapon, mission];
    const p = freeSpot(size, [speed, mission], blockers, screen)!;
    expect(clearOf(at(p), blockers)).toBe(true);
    expect(at(p).left).toBeGreaterThanOrEqual(0);
    expect(at(p).right).toBeLessThanOrEqual(screen.width);
  });

  it('is nowhere when there is no room', () => {
    expect(freeSpot(size, [speed], [box(0, 0, 1280, 720)], screen)).toBeNull();
    expect(freeSpot(size, [box(10, 10, 50, 20)], [], { width: 200, height: 100 })).toBeNull();
  });
});

const song = (id: string) => stations.find((s) => s.id === id)!.song!;

describe('the song', () => {
  it('is read from each station that says', () => {
    expect(song('kexp').read({ results: [{ play_type: 'trackplay', song: 'Upside Down', artist: 'Diana Ross' }] })).toBe('Upside Down · Diana Ross');
    expect(song('bff').read({ title: 'Skating', artist: 'Andrew Bird', album: 'HARK!' })).toBe('Skating · Andrew Bird');
    expect(song('truckers').read({ status: 'success', data: { title: 'Can We Go?', artist: 'MYTH' } })).toBe('Can We Go? · MYTH');
  });

  it('is nothing while they talk, or from nonsense', () => {
    expect(song('kexp').read({ results: [{ play_type: 'airbreak', song: null, artist: null }] })).toBeNull();
    for (const s of stations)
      for (const junk of [null, undefined, 7, 'hello', [], {}, { results: [] }, { results: [null] }, { data: null }, { title: 3, artist: {} }]) expect(s.song?.read(junk) ?? null).toBeNull();
    expect(song('bff').read({ title: ' ', artist: 'x' })).toBeNull();
    expect(song('bff').read({ title: 'Alone', artist: '' })).toBe('Alone');
    expect(song('bff').read({ title: 'a'.repeat(5000), artist: 'b' })!.length).toBeLessThanOrEqual(songRules.longest);
  });

  it('says something of every station without one', () => {
    for (const s of stations) expect(s.about.length).toBeGreaterThan(3);
  });
});

describe('asking for it', () => {
  const settle = () => new Promise((r) => setTimeout(r, 0));
  const setup = () => {
    const asked: { url: string; answer: (v: unknown) => void; fail: () => void }[] = [];
    const now = new NowPlaying((url) => new Promise((answer, no) => asked.push({ url, answer, fail: () => no(new Error('down')) })));
    return { asked, now };
  };
  const bff = stations.find((s) => s.id === 'bff')!,
    kexp = stations.find((s) => s.id === 'kexp')!,
    kcsm = stations.find((s) => s.id === 'kcsm')!;

  it('goes as it starts, then every 20 s, one at a time', async () => {
    const { asked, now } = setup();
    now.update(bff, true, 0);
    now.update(bff, true, 100);
    expect(asked).toHaveLength(1);
    asked[0].answer({ title: 'Skating', artist: 'Andrew Bird' });
    await settle();
    expect(now.song).toBe('Skating · Andrew Bird');
    now.update(bff, true, songRules.every - 100);
    expect(asked).toHaveLength(1);
    now.update(bff, true, songRules.every + 100);
    expect(asked).toHaveLength(2);
  });

  it('not while it is silent, nor of a station that does not say', () => {
    const { asked, now } = setup();
    now.update(bff, false, 0);
    now.update(kcsm, true, 100);
    now.update(null, false, 200);
    expect(asked).toEqual([]);
  });

  it('forgets the station before, and its late answer', async () => {
    const { asked, now } = setup();
    now.update(bff, true, 0);
    now.update(kexp, true, 100);
    expect(asked).toHaveLength(2);
    asked[0].answer({ title: 'Skating', artist: 'Andrew Bird' });
    await settle();
    expect(now.song).toBeNull();
    now.update(kcsm, true, 200);
    expect(now.song).toBeNull();
  });

  it('drops the song when an answer fails, and asks again', async () => {
    const { asked, now } = setup();
    now.update(bff, true, 0);
    asked[0].answer({ title: 'Skating', artist: 'Andrew Bird' });
    await settle();
    now.update(bff, true, songRules.every + 1);
    asked[1].fail();
    await settle();
    expect(now.song).toBeNull();
    now.update(bff, true, 2 * songRules.every + 2);
    expect(asked).toHaveLength(3);
  });
});
