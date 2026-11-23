import { describe, expect, it, vi } from 'vitest';
import { showStartupStatus } from '../../src/engine/startup';

describe('PlayCanvas startup status', () => {
  it('shows readiness after the scene starts', async () => {
    const status = { textContent: 'Starting PlayCanvas…' };
    const startScene = vi.fn(async () => {
      expect(status.textContent).toBe('Starting PlayCanvas…');
    });

    await showStartupStatus(status, startScene);

    expect(startScene).toHaveBeenCalledOnce();
    expect(status.textContent).toBe('PlayCanvas ready');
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
