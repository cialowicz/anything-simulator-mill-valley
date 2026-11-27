import { describe, expect, it, vi } from 'vitest';
import { LoadingBar, loadingShares, showStartupStatus } from '../../src/engine/startup';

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

      expect(status.textContent).toBe('PlayCanvas could not start. Check WebGL 2 support and reload.');
      expect(log).toHaveBeenCalledWith('PlayCanvas startup failed', failure);
    } finally {
      log.mockRestore();
    }
  });
});

describe('the loading bar', () => {
  const parts = () => {
    const bar = { hidden: false, attrs: {} as Record<string, string>, setAttribute(k: string, v: string) { this.attrs[k] = v; }, style: { width: '' } };
    const status = { textContent: '' };
    return { bar, status, loading: new LoadingBar(bar, bar.style, status) };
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
});
