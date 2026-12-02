// Your save, in the Settings tab (specs/41-menus.md#your-save): back it up to a file, restore
// one, or start over; and asking the browser to keep it.
import { asksBeforeKeeping, exportSave, importSave, migrateSaves, resetProgress, type SaveStorage } from '../gameplay/saves';

function localSaves(): SaveStorage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

/**
 * Asks the browser to keep the save, rather than clear it after a while unvisited (Safari
 * clears a site's data after seven days without a visit), once you first touch the page. Not
 * in Firefox, whose prompt would block capturing the mouse as Play is pressed (and which clears
 * data only when the disk runs short).
 */
function keepSaves() {
  if (asksBeforeKeeping(navigator.userAgent)) return;
  try {
    void navigator.storage?.persist?.().catch(() => undefined);
  } catch {
    // Not offered here: the save is kept as the browser sees fit.
  }
}

/** Moves old saves into place, then wires up the Settings tab's save buttons; `reload` starts the game again. */
export function bindSaveMenu(reload: () => void) {
  const storage = localSaves();
  migrateSaves(storage);
  document.addEventListener('pointerdown', keepSaves, { once: true });
  document.addEventListener('keydown', keepSaves, { once: true });
  const note = document.getElementById('save-note')!;
  const say = (text: string) => (note.textContent = text);
  document.getElementById('save-backup')!.addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([exportSave(storage)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `anything-simulator-save-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    say('Saved to your downloads. Keep it somewhere safe.');
  });
  const file = document.getElementById('save-file') as HTMLInputElement;
  document.getElementById('save-restore')!.addEventListener('click', () => file.click());
  file.addEventListener('change', async () => {
    const picked = file.files?.[0];
    file.value = '';
    if (!picked) return;
    const text = await picked.text();
    if (!confirm('Restore this save? It replaces the progress in this browser.')) return;
    const done = importSave(storage, text);
    if (!done.ok) return void say(done.reason);
    reload();
  });
  document.getElementById('save-reset')!.addEventListener('click', () => {
    if (!confirm('Start over? Your story, jobs, medals, tamed horses and photos are cleared. Your character, car and settings stay.')) return;
    resetProgress(storage);
    reload();
  });
}
