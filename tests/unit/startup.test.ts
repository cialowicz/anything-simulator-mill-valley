import { describe, expect, it, vi } from 'vitest';
import { BuildProgress, inSteps, LatestBuild, LoadingBar, loadingShares, showStartupStatus, startupFailure, worthReporting } from '../../src/engine/startup';

describe('PlayCanvas startup status', () => {
  it('shows readiness after the scene starts', async () => {
    const status = { textContent: 'Starting PlayCanvas…' };
    const startScene = vi.fn(async () => {
      expect(status.textContent).toBe('Starting PlayCanvas…');
    });

    await showStartupStatus(status, startScene);

    expect(startScene).toHaveBeenCalledOnce();
    expect(status.textContent).toBe('Ready to play');
  });

  it('shows a recovery message when startup fails', async () => {
    const status = { textContent: 'Starting PlayCanvas…' };
    const failure = new Error('WebGL 2 unavailable');
    const startScene = vi.fn().mockRejectedValue(failure);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      await showStartupStatus(status, startScene);

      expect(status.textContent).toBe('This browser couldn’t start 3D graphics (WebGL 2). Update it, or try another browser.');
      expect(log).toHaveBeenCalledWith('Startup failed', failure);
    } finally {
      log.mockRestore();
    }
  });
});

// Every failure used to read "Check WebGL 2 support", a dropped download among them.
describe('why the game could not start', () => {
  const downloading = 'Downloading Mill Valley… 3 of 24 MB';

  it('blames the download for a download that failed, came short or came damaged', () => {
    // A map from another version than the code (a deploy just happened): reload, not the connection.
    expect(startupFailure(new Error('Map version: 123 bytes, expected 456'), 'Downloading Mill Valley… 20 of 24 MB')).toBe('The game has just been updated. Try again to load the new version.');
    const message = 'Couldn’t download the map. Check your connection and try again.';
    expect(startupFailure(new TypeError('Failed to fetch'), 'Loading Mill Valley…')).toBe(message);
    expect(startupFailure(new TypeError('Load failed'), downloading)).toBe(message);
    expect(startupFailure(new Error('Map terrain: 404'), 'Loading Mill Valley…')).toBe(message);
    expect(startupFailure(new Error('Terrain size 5, expected 10'), 'Reading the map…')).toBe(message);
    expect(startupFailure(new SyntaxError('Unexpected end of JSON input'), 'Reading the map…')).toBe(message);
    expect(startupFailure(new Error('aborted'), downloading)).toBe(message);
  });

  it('says a browser without gzip streams is too old', () => {
    expect(startupFailure(new ReferenceError("Can't find variable: DecompressionStream"), 'Reading the map…')).toBe('This browser is too old for the game. Update it (Safari 16.4 or newer) and try again.');
  });

  it('otherwise says what went wrong, briefly', () => {
    expect(startupFailure(new TypeError('x is undefined'), 'Building the town…')).toBe('The game couldn’t start (x is undefined). Try again.');
    expect(startupFailure('y'.repeat(500), 'Building the town…').length).toBeLessThan(180);
  });

  it('reports an error of ours thrown during play, not the browser’s own noise', () => {
    expect(worthReporting({ message: 'Uncaught TypeError: x', error: new TypeError('x') })).toBe(true);
    expect(worthReporting({ message: 'Script error.', error: null })).toBe(false);
    expect(worthReporting({ message: 'ResizeObserver loop limit exceeded', error: new Error('ResizeObserver loop limit exceeded') })).toBe(false);
  });
});

describe('the loading bar', () => {
  const parts = () => {
    const bar = { hidden: false, attrs: {} as Record<string, string>, setAttribute(k: string, v: string) { this.attrs[k] = v; }, style: { width: '' } };
    const status = { textContent: '' };
    // The card holding the bar and the line, in the middle of the screen while it's waited on.
    const card = { centered: true, classList: { toggle: (name: string, on?: boolean) => (card.centered = name === 'centered' ? on! : card.centered) } };
    return { bar, status, card, loading: new LoadingBar(bar, bar.style, status, card) };
  };

  it('fills to three quarters as the map downloads, saying how much', () => {
    const { bar, status, loading } = parts();
    loading.downloaded(0, 100e6);
    expect(bar.style.width).toBe('0%');
    loading.downloaded(50e6, 100e6);
    expect(bar.attrs['aria-valuenow']).toBe(String(Math.round(loadingShares.download * 50)));
    expect(status.textContent).toBe('Downloading Mill Valley… 50 of 100 MB');
    loading.downloaded(100e6, 100e6);
    expect(bar.style.width).toBe(Math.round(loadingShares.download * 100) + '%');
  });

  it('without a known size, says how much has come and holds the bar', () => {
    const { bar, status, loading } = parts();
    loading.downloaded(12e6, 0);
    expect(status.textContent).toBe('Downloading Mill Valley… 12 MB');
    expect(bar.style.width).toBe('0%');
  });

  // One map file failing leaves the other still arriving, and still reporting.
  it('says nothing more once loading has failed', () => {
    const { bar, status, loading } = parts();
    loading.downloaded(10e6, 100e6);
    loading.fail();
    status.textContent = 'Couldn’t download the map.';
    loading.downloaded(90e6, 100e6);
    loading.stage('town');
    expect(status.textContent).toBe('Couldn’t download the map.');
    expect(bar.hidden).toBe(true);
  });

  it('moves on through each stage, never backwards, and is gone once ready', () => {
    const { bar, status, loading } = parts();
    loading.stage('town');
    expect(status.textContent).toBe('Building the town…');
    expect(bar.attrs['aria-valuenow']).toBe(String(Math.round(loadingShares.town * 100)));
    loading.downloaded(1, 100);
    expect(bar.attrs['aria-valuenow']).toBe(String(Math.round(loadingShares.town * 100)));
    loading.stage('people');
    expect(status.textContent).toBe('Waking up the townspeople…');
    loading.done();
    expect(bar.hidden).toBe(true);
  });

  it('leaves the middle of the screen once ready, and stays there if loading failed', () => {
    const ready = parts();
    expect(ready.card.centered).toBe(true);
    ready.loading.done();
    expect(ready.card.centered).toBe(false);
    const failed = parts();
    failed.loading.fail();
    expect(failed.card.centered).toBe(true);
  });

  // specs/41-menus.md#loading: every wait shows the same card, fast travel's too.
  it('comes back for another wait, empty, and fills by its progress until done', () => {
    const { bar, status, card, loading } = parts();
    loading.done();
    loading.again('Building the town…');
    expect(card.centered).toBe(true);
    expect(bar.hidden).toBe(false);
    expect(status.textContent).toBe('Building the town…');
    expect(bar.style.width).toBe('0%');
    loading.progress(0.4);
    expect(bar.attrs['aria-valuenow']).toBe('40');
    loading.progress(0.3);
    expect(bar.attrs['aria-valuenow']).toBe('40');
    loading.done();
    expect(bar.hidden).toBe(true);
    expect(card.centered).toBe(false);
  });
});

describe('Loading in steps (specs/35-graphics.md#memory)', () => {
  it('runs until a step has nothing left, with a breath before each step after the first', async () => {
    const log: string[] = [];
    let left = 3;
    await inSteps(
      () => {
        log.push('step');
        return left-- > 0 ? 1 : 0;
      },
      async () => void log.push('breath'),
    );
    expect(log).toEqual(['step', 'breath', 'step', 'breath', 'step', 'breath', 'step']);
  });

  it('takes no breath when there is nothing to do', async () => {
    const breath = vi.fn(async () => {});
    const step = vi.fn(() => 0);
    await inSteps(step, breath);
    expect(step).toHaveBeenCalledOnce();
    expect(breath).not.toHaveBeenCalled();
  });
});

// specs/35-graphics.md#memory: fast travel builds the town in steps too, and picking another
// place before it's done builds around that one instead.
describe('the latest build', () => {
  it('runs in steps to the end and says it finished', async () => {
    const build = new LatestBuild();
    let left = 3;
    const breath = vi.fn(async () => {});
    expect(await build.run(() => (left-- > 0 ? 1 : 0), breath)).toBe(true);
    expect(breath).toHaveBeenCalledTimes(3);
  });

  it('stops at its next step once a later one starts, which then runs to the end', async () => {
    const build = new LatestBuild();
    const log: string[] = [];
    let release = () => {};
    const held = new Promise<void>((r) => (release = r));
    let first = 5;
    const earlier = build.run(
      () => (log.push('first'), first-- > 0 ? 1 : 0),
      () => held,
    );
    let second = 2;
    const later = build.run(
      () => (log.push('second'), second-- > 0 ? 1 : 0),
      async () => {},
    );
    release();
    expect(await earlier).toBe(false);
    expect(await later).toBe(true);
    // The first stepped once before the second began, and never after.
    expect(log).toEqual(['first', 'second', 'second', 'second']);
  });
});

// specs/13-navigation.md#jumping: the button you pressed fills as the town is built.
describe('build progress', () => {
  it('fills by the work done against the work said to be left, and is full once nothing is', () => {
    const progress = new BuildProgress();
    expect(progress.step(0, 12)).toBe(0);
    expect(progress.step(4, 12)).toBe(0.25);
    expect(progress.step(4, 4)).toBeCloseTo(2 / 3);
    expect(progress.step(4, 0)).toBe(1);
  });

  it('never goes back when more work turns up', () => {
    const progress = new BuildProgress();
    expect(progress.step(4, 4)).toBe(0.5);
    expect(progress.step(4, 40)).toBe(0.5);
    expect(progress.step(30, 10)).toBeCloseTo(38 / 48);
  });
});

