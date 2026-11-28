import { expect, test } from '@playwright/test';

test.use({ deviceScaleFactor: 0.5 });

test('the loading bar fills as the map downloads and the town is built, then gives way to Play', async ({ page }) => {
  // Everything the bar and the status line say, as they say it.
  await page.addInitScript(() => {
    const seen: { value: number[]; text: string[] } = { value: [], text: [] };
    (window as unknown as { loadingSeen: typeof seen }).loadingSeen = seen;
    const watch = () => {
      const bar = document.getElementById('loading'),
        status = document.getElementById('startup-status');
      if (!bar || !status) {
        requestAnimationFrame(watch);
        return;
      }
      new MutationObserver(() => {
        seen.value.push(Number(bar.getAttribute('aria-valuenow')));
        seen.text.push(status.textContent ?? '');
      }).observe(bar, { attributes: true, attributeFilter: ['aria-valuenow'] });
      new MutationObserver(() => seen.text.push(status.textContent ?? '')).observe(status, { childList: true, characterData: true, subtree: true });
    };
    document.addEventListener('DOMContentLoaded', watch);
  });
  await page.goto('/?quality=low');
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled({ timeout: 30_000 });
  await expect(page.getByRole('status')).toHaveText('Ready to play');
  await expect(page.getByRole('progressbar', { name: 'Loading' })).toBeHidden();
  const seen = await page.evaluate(() => (window as unknown as { loadingSeen: { value: number[]; text: string[] } }).loadingSeen);
  // It only ever moves forward, passes through the download's share and ends full.
  for (let i = 1; i < seen.value.length; i++) expect(seen.value[i]).toBeGreaterThanOrEqual(seen.value[i - 1]);
  expect(seen.value.some((v) => v > 10 && v < 75)).toBe(true);
  expect(seen.value.at(-1)).toBe(100);
  expect(seen.text.some((t) => /^Downloading Mill Valley… \d+ of \d+ MB$/.test(t))).toBe(true);
  for (const stage of ['Reading the map…', 'Building the town…', 'Waking up the townspeople…']) expect(seen.text).toContain(stage);
});
