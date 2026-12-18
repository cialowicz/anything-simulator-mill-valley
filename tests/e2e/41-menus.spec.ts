import { expect, test } from '@playwright/test';
import { openSettings, skipDrawing, startPlaying, waitForPlay } from './controls';

test.use({ deviceScaleFactor: 0.5 });

test('the loading bar fills as the map downloads and the town is built, then gives way to Play', async ({ page }) => {
  // Everything the bar and the status line say, as they say it.
  await page.addInitScript(() => {
    const seen: { value: number[]; text: string[]; placed?: { centered: boolean; onScreen: boolean } } = { value: [], text: [] };
    (window as unknown as { loadingSeen: typeof seen }).loadingSeen = seen;
    const watch = () => {
      const bar = document.getElementById('loading'),
        status = document.getElementById('startup-status');
      if (!bar || !status) {
        requestAnimationFrame(watch);
        return;
      }
      new MutationObserver(() => {
        // Where the bar is while it fills: in the middle of the screen, without scrolling.
        if (!seen.placed) {
          const box = bar.getBoundingClientRect();
          const mid = (box.left + box.right) / 2;
          seen.placed = { centered: Math.abs(mid - innerWidth / 2) < 4 && box.top < innerHeight / 2 && box.bottom > innerHeight / 2 - 60, onScreen: box.top >= 0 && box.bottom <= innerHeight };
        }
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
  const seen = await page.evaluate(() => (window as unknown as { loadingSeen: { value: number[]; text: string[]; placed?: { centered: boolean; onScreen: boolean } } }).loadingSeen);
  expect(seen.placed).toEqual({ centered: true, onScreen: true });
  // Then it's out of the middle, the line saying so at the top of the menu, above the title.
  const line = await page.getByRole('status').boundingBox();
  expect(line!.y + line!.height).toBeLessThanOrEqual((await page.locator('#menu h1').boundingBox())!.y);
  // It only ever moves forward, passes through the download's share and ends full.
  for (let i = 1; i < seen.value.length; i++) expect(seen.value[i]).toBeGreaterThanOrEqual(seen.value[i - 1]);
  expect(seen.value.some((v) => v > 10 && v < 75)).toBe(true);
  expect(seen.value.at(-1)).toBe(100);
  expect(seen.text.some((t) => /^Downloading Mill Valley… \d+ of \d+ MB$/.test(t))).toBe(true);
  for (const stage of ['Reading the map…', 'Building the town…', 'Waking up the townspeople…']) expect(seen.text).toContain(stage);
});

test('the menu keeps its parts in tabs, and pausing turns it into a pause menu with places to jump to', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  const tab = (name: string) => page.getByRole('tab', { name });
  await startPlaying(page, browserName, '?quality=low&traffic=off', async () => {
    // Before playing (not a first visit): the Locations tab, and beside Play where you start, your
    // car, the season, the time of day and the weather, in that order.
    await expect(page.getByRole('tablist', { name: 'Menu' }).getByRole('tab')).toHaveText(['Stories', 'Activities', 'Locations', 'You']);
    await expect(tab('Locations')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByLabel('Start at')).toBeVisible();
    await expect(page.getByLabel('Your car')).toBeVisible();
    await expect(page.getByRole('radiogroup', { name: 'Season' })).toBeVisible();
    await expect(page.locator('.launch-options')).toContainText(/Season.*Time of day.*Weather.*Graphics/s);
    await expect(page.getByLabel('Time of day')).toHaveValue('cycle');
    await expect(page.getByLabel('Weather')).toHaveValue('changing');
    // Summer's and Winter's words sit on one line, as tall as Graphics', and Graphics ends where the lists do.
    const layout = await page.evaluate(() => {
      const words = [...document.querySelectorAll('.launch-options [role=radiogroup] label')].map((label) => {
        const range = document.createRange();
        range.selectNodeContents([...label.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim()).pop()!);
        return { bottom: range.getBoundingClientRect().bottom - label.getBoundingClientRect().top, height: label.getBoundingClientRect().height };
      });
      const right = (selector: string) => document.querySelector(selector)!.getBoundingClientRect().right;
      return { words, overhang: right('.quality-toggle') - right('#weather') };
    });
    for (const word of layout.words) {
      expect(word.bottom).toBeCloseTo(layout.words[0].bottom, 0);
      expect(word.height).toBeCloseTo(layout.words[0].height, 0);
    }
    expect(Math.abs(layout.overhang)).toBeLessThan(1);
    // On a wide, short screen with Join game shown (served from the Mac), Join sits under Play and
    // every choice on both toggles shows in full, none cut off at the end.
    const viewport = page.viewportSize()!;
    await page.setViewportSize({ width: 2560, height: 900 });
    const wide = await page.evaluate(() => {
      const join = document.getElementById('join')!;
      const wasHidden = join.hidden;
      join.hidden = false;
      const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
      const cut = [...document.querySelectorAll<HTMLElement>('.launch-options [role=radiogroup]')].map((t) => t.scrollWidth - t.clientWidth);
      const result = { cut, joinTop: box('#join').top, playBottom: box('#play').bottom };
      join.hidden = wasHidden;
      return result;
    });
    // On a phone held upright (an iPhone 15), nothing runs past the menu's edge: the toggles and
    // lists all end inside it, and each toggle shows every choice.
    await page.setViewportSize({ width: 393, height: 852 });
    const upright = await page.evaluate(() => {
      const menu = document.querySelector('.menu-content')!;
      const edge = menu.getBoundingClientRect().right;
      const past = [...document.querySelectorAll<HTMLElement>('.launch-options :is(select, [role=radiogroup])')]
        .filter((el) => el.getBoundingClientRect().right > edge - 10 + 0.5)
        .map((el) => el.id || el.className || el.textContent);
      const cut = [...document.querySelectorAll<HTMLElement>('.launch-options [role=radiogroup]')].map((t) => t.scrollWidth - t.clientWidth);
      return { past, cut, overflow: menu.scrollWidth - menu.clientWidth };
    });
    await page.setViewportSize(viewport);
    expect(wide.cut).toEqual([0, 0]);
    expect(wide.joinTop).toBeGreaterThanOrEqual(wide.playBottom);
    expect(upright).toEqual({ past: [], cut: [0, 0], overflow: 0 });
    // Directions lists the places in their groups, and Start at names downtown.
    const groups = ['Mill Valley', 'Around Marin', 'Schools', 'Airfields', 'Marinas', 'Emergency & bases'];
    expect(await page.getByLabel('Directions').locator('optgroup').evaluateAll((all) => all.map((g) => (g as HTMLOptGroupElement).label))).toEqual(groups);
    await expect(page.getByLabel('Start at')).toHaveText('Downtown Mill Valley');
    expect((await page.getByLabel('Directions').locator('option').allTextContents()).slice(0, 3)).toEqual(['Follow the current goal', 'Nearest ride', 'No directions']);
    await expect(page.getByRole('group', { name: 'Play as' })).toBeHidden();
    // Graphics too, with the URL's level chosen, so nothing asks for a pick.
    await expect(page.getByRole('radiogroup', { name: 'Graphics' }).getByRole('radio', { name: 'Low' })).toBeChecked();
    await expect(page.locator('#quality-note')).toBeEmpty();
    // You: your character and the choice of Human, Superhero or Dinosaur.
    await tab('You').click();
    await expect(page.getByRole('group', { name: 'Play as' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Character' })).toBeVisible();
    // Settings opens, with Your save and Controls, in the tab's place, and lights.
    const settingsButton = page.getByRole('button', { name: 'Settings', exact: true });
    await openSettings(page);
    await expect(settingsButton).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByLabel('Traffic')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Back up' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Controls' })).toContainText('Z then 1–4');
    await expect(page.getByRole('group', { name: 'Play as' })).toBeHidden();
    await expect(tab('You')).toHaveAttribute('aria-selected', 'false');
    // Whatever shows, the start row stays beside Play.
    await expect(page.getByRole('radiogroup', { name: 'Graphics' })).toBeVisible();
    await expect(page.getByLabel('Start at')).toBeVisible();
    await expect(page.getByRole('radiogroup', { name: 'Season' })).toBeVisible();
    await expect(page.getByLabel('Time of day')).toBeVisible();
    await expect(page.getByLabel('Weather')).toBeVisible();
    // A tab brings the tabs back; so does Settings again.
    await tab('You').click();
    await expect(page.getByLabel('Traffic')).toBeHidden();
    await expect(settingsButton).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('group', { name: 'Play as' })).toBeVisible();
    await settingsButton.click();
    await settingsButton.click();
    await expect(page.getByLabel('Traffic')).toBeHidden();
    await expect(tab('You')).toHaveAttribute('aria-selected', 'true');
    // The arrow keys step through the tabs, wrapping around.
    await tab('You').press('ArrowRight');
    await expect(tab('Stories')).toBeFocused();
    await expect(tab('Stories')).toHaveAttribute('aria-selected', 'true');
    await tab('Stories').press('End');
    await expect(tab('You')).toHaveAttribute('aria-selected', 'true');
    await tab('You').press('ArrowLeft');
    await expect(tab('Locations')).toHaveAttribute('aria-selected', 'true');
  });
  await expect(page.locator('#menu')).toBeHidden();
  // Paused: Resume, and the Locations tab with places to jump to, the title and intro gone.
  await page.keyboard.press('Escape');
  await expect(page.locator('#menu')).toBeVisible();
  await expect(page.locator('#menu h1')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
  await expect(tab('Locations')).toHaveAttribute('aria-selected', 'true');
  const travel = page.getByRole('navigation', { name: 'Fast travel' });
  await expect(travel.getByRole('heading')).toHaveText(['Mill Valley', 'Around Marin', 'Schools', 'Airfields', 'Marinas', 'Emergency & bases']);
  await expect(travel.getByRole('group', { name: 'Emergency & bases' }).getByRole('button', { name: 'Fort Baker' })).toBeVisible();
  for (const station of ['Mill Valley Fire Station', 'Throckmorton Ridge Fire Station'])
    await expect(travel.getByRole('group', { name: 'Emergency & bases' }).getByRole('button', { name: station })).toBeVisible();
  await expect(travel.getByRole('group', { name: 'Around Marin' }).getByRole('button', { name: 'Mesozoic Mountain Landing' })).toBeVisible();
  await expect(page.getByLabel('Start at')).toBeHidden();
  await expect(page.getByLabel('Your car')).toBeVisible();
  await expect(page.getByRole('radiogroup', { name: 'Season' })).toBeVisible();
  await expect(page.getByRole('radiogroup', { name: 'Graphics' })).toBeVisible();
  await openSettings(page);
  await expect(page.getByLabel('Traffic')).toBeVisible();
});

test('the pause menu is a card: the choices on top, lined up, the tabs and Resume under them, and the places filling the rest, on any screen', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  // The LAN server offers Join game beside Resume, which used to push You out of sight.
  await page.route('**/net', (route) => route.fulfill({ json: { lobby: true } }));
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('#menu')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Join game' })).toBeVisible();
  const screens = [
    { name: 'laptop', width: 1440, height: 900, phone: false, row: false },
    { name: 'tablet sideways', width: 1180, height: 820, phone: false, row: false },
    { name: 'small tablet sideways', width: 1024, height: 680, phone: false, row: false },
    { name: 'small tablet with wider text', width: 1024, height: 680, phone: false, row: false, wide: true },
    { name: 'tablet upright', width: 820, height: 1180, phone: false, row: false },
    { name: 'phone upright', width: 390, height: 844, phone: true, row: false },
    { name: 'phone sideways', width: 844, height: 390, phone: false, row: true },
  ];
  for (const screen of screens) {
    await page.setViewportSize({ width: screen.width, height: screen.height });
    // Leave room for wider system fonts even on machines with Avenir installed.
    const spacing = screen.wide
      ? await page.addStyleTag({ content: '#menu.paused .menu-tabbar button, #menu.paused .menu-buttons button { letter-spacing: .04em }' })
      : null;
    const seen = await page.evaluate(() => {
      const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
      const content = document.querySelector('.menu-content')!;
      const menu = document.getElementById('menu')!;
      const card = box('.menu-content'),
        tabs = box('.menu-tabs'),
        resume = box('#play'),
        strip = box('.launch-options'),
        list = box('#places'),
        rail = box('#panel-locations .picker-rail');
      const buttons = [...document.querySelectorAll('.menu-tabs [role=tab]')].map((t) => t.getBoundingClientRect());
      const settings = box('#open-settings');
      const lists = ['#your-car', '#time-of-day', '#weather'].map(box);
      const toggles = ['#season-row [role=radiogroup]', '#quality-toggle'].map(box);
      const same = (values: number[]) => Math.max(...values) - Math.min(...values) < 1;
      const rows = [...document.querySelectorAll('#places .place-row')].filter((r) => {
        const b = r.getBoundingClientRect();
        return b.height > 0 && b.top >= list.top - 1 && b.bottom <= list.bottom + 1;
      }).length;
      return {
        onScreen: card.left >= 0 && card.top >= 0 && card.right <= innerWidth + 0.5 && card.bottom <= innerHeight + 0.5,
        // How far the card's content and the menu run past their boxes. (Not the page's: the game's
        // canvas takes the new size on the next frame, and the page never scrolls anyway.)
        overflow: [content.scrollHeight - content.clientHeight, menu.scrollHeight - menu.clientHeight, menu.scrollWidth - menu.clientWidth],
        tabsOnOneLine: same(buttons.map((b) => b.top)),
        tabsInView: tabs.top >= 0 && tabs.bottom <= innerHeight &&
          buttons.every((b) => b.left >= tabs.left - 1 && b.right <= tabs.right + 1) &&
          tabs.right <= settings.left + 1 && settings.right <= card.right,
        resumeInView: resume.top >= 0 && resume.bottom <= innerHeight && resume.left >= 0 && resume.right <= innerWidth,
        stripAboveTabs: strip.bottom <= tabs.top + 1,
        listUnderTabs: list.top >= tabs.bottom - 1,
        rows,
        // The lists start at one edge and are one width; so are the toggles. Upright on a phone, all five start at one edge.
        listsLinedUp: same(lists.map((b) => b.left)) && same(lists.map((b) => b.width)),
        togglesLinedUp: same(toggles.map((b) => b.left)) && same(toggles.map((b) => b.right)),
        oneEdge: same([...lists, ...toggles].map((b) => b.left)),
        // Every choice shows whole, none cut off at the card's edge.
        choicesInCard: [...lists, ...toggles].every((b) => b.left >= card.left && b.right <= card.right + 0.5),
        sharedLine: resume.top < tabs.bottom && resume.bottom > tabs.top,
        resumeUnderList: resume.top >= list.bottom - 1,
        railBeside: rail.right <= list.left + 1 && rail.top < list.bottom,
        chipsAbove: rail.bottom <= list.top + 1,
      };
    });
    await spacing?.evaluate((style) => style.parentNode!.removeChild(style));
    const { rows, overflow, choicesInCard, ...rest } = seen;
    expect(rows, screen.name).toBeGreaterThanOrEqual(3);
    // In a row that scrolls sideways, some are past the edge until scrolled to.
    if (!screen.row) expect(choicesInCard, screen.name).toBe(true);
    for (const past of overflow) expect(past, `${screen.name}: overflow ${overflow}`).toBeLessThanOrEqual(1);
    expect(rest, screen.name).toEqual({
      onScreen: true,
      tabsOnOneLine: true,
      tabsInView: true,
      resumeInView: true,
      stripAboveTabs: true,
      listUnderTabs: true,
      listsLinedUp: !screen.row,
      togglesLinedUp: !screen.row,
      oneEdge: screen.phone,
      sharedLine: !screen.phone,
      resumeUnderList: screen.phone,
      railBeside: !screen.phone,
      chipsAbove: screen.phone,
    });
  }
  await page.setViewportSize({ width: 1133, height: 680 });
  const you = page.getByRole('tab', { name: 'You' });
  await expect(you).toBeInViewport({ ratio: 1 });
  await you.click();
  await expect(page.getByRole('button', { name: 'Character', exact: true })).toBeVisible();
});

test('the season toggle beside Play turns winter on and off, and remembers it', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/?quality=low&traffic=off');
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled({ timeout: 30_000 });
  const season = page.getByRole('radiogroup', { name: 'Season' });
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('anything-simulator:settings') ?? '{}').season);
  await expect(season.getByRole('radio', { name: /Summer/ })).toBeChecked();
  await season.getByText(/Winter/).click();
  await expect(season.getByRole('radio', { name: /Winter/ })).toBeChecked();
  expect(await saved()).toBe('winter');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled({ timeout: 30_000 });
  await expect(season.getByRole('radio', { name: /Winter/ })).toBeChecked();
  await season.getByText(/Summer/).click();
  expect(await saved()).toBe('summer');
});

test('a map that cannot be downloaded says so and offers to try again; an error in play raises a banner', async ({ page }) => {
  await page.route(/\/data\/mill-valley\.pack\.bin/, (route) => route.abort());
  await page.goto('/?quality=low');
  await expect(page.getByRole('status')).toHaveText('Couldn’t download the map. Check your connection and try again.', { timeout: 30_000 });
  await expect(page.getByRole('progressbar', { name: 'Loading' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Play' })).toBeDisabled();
  await page.unroute(/\/data\/mill-valley\.pack\.bin/);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled({ timeout: 30_000 });
  await page.evaluate(() => void setTimeout(() => {
    throw new Error('the frame broke');
  }));
  await expect(page.getByRole('alert')).toContainText('Something went wrong (the frame broke)');
  await page.getByRole('button', { name: 'Dismiss' }).click();
  await expect(page.getByRole('alert')).toBeHidden();
});

test('pausing puts the focus on Resume, and the journal on its Close button, so the keyboard can carry on', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await page.clock.fastForward(300);
  await page.keyboard.press('Escape');
  await expect(page.locator('#menu')).toBeVisible();
  await expect(page.locator('#play')).toBeFocused();
  await expect(page.locator('#play')).toContainText('Resume');
  // Focused for Enter, without a focus ring drawn around it; tabbing to it draws one.
  const ring = (id: string) => page.locator(id).evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(await ring('#play')).toBe('none');
  // The window losing the focus (another app, a screenshot) blurs Resume but leaves it focused:
  // coming back draws no ring either.
  await page.locator('#play').evaluate((el) => el.dispatchEvent(new FocusEvent('blur')));
  await expect(page.locator('#play')).toHaveClass(/quiet-focus/);
  expect(await ring('#play')).toBe('none');
  // The menu scrolls without a scrollbar standing in the middle of the screen.
  expect(await page.locator('.menu-content').evaluate((el) => getComputedStyle(el).scrollbarWidth)).toBe('none');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(page.locator('#play')).toBeFocused();
  expect(await ring('#play')).toBe('solid');
  // Drawn whole: the ring (3 px, 5 px out) is inside the menu's scroll box, not cut off by it.
  const [ringBox, scrollBox] = await Promise.all(['#play', '.menu-content'].map((id) => page.locator(id).evaluate((el) => el.getBoundingClientRect().toJSON())));
  expect(ringBox.left - 8).toBeGreaterThanOrEqual(scrollBox.left);
  expect(ringBox.top - 8).toBeGreaterThanOrEqual(scrollBox.top);
  // Back in, then the journal.
  await page.locator('#play').click();
  await expect(page.locator('#hud')).toBeVisible();
  await page.keyboard.press('j');
  await page.clock.fastForward(100);
  await expect(page.locator('#journal')).toBeVisible();
  await expect(page.locator('#journal-close')).toBeFocused();
  expect(await ring('#journal-close')).toBe('none');
});

test('your save: back it up to a file, start over, and restore it from the file', async ({ page }) => {
  test.setTimeout(150_000);
  // Some progress, and an old unprefixed horse save, as if from before.
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('anything-simulator.story.v1', JSON.stringify({ step: 'gear', sightings: [0, 1, 2], items: { goo: 0, firstAid: 0 }, acorns: [2], found: [] }));
    localStorage.setItem('tamed-horses', '["comet"]');
  });
  await page.goto('/?quality=low');
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled({ timeout: 30_000 });
  // The horses moved to the game's own key.
  expect(await page.evaluate(() => [localStorage.getItem('tamed-horses'), localStorage.getItem('anything-simulator.horses.v1')])).toEqual([null, '["comet"]']);
  await openSettings(page);
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Back up' }).click()]);
  const path = test.info().outputPath('save.json');
  await download.saveAs(path);
  const { readFileSync } = await import('node:fs');
  const saved = JSON.parse(readFileSync(path, 'utf8'));
  expect(saved.keys['anything-simulator.story.v1']).toContain('"gear"');
  expect(saved.keys['anything-simulator.horses.v1']).toBe('["comet"]');
  // Start over: the progress goes, and the game starts again.
  page.once('dialog', (d) => void d.accept());
  await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Start over' }).click()]);
  // Loading again: Play is disabled until it's done, though Firefox puts back a button's state on a reload.
  await expect(page.getByRole('button', { name: 'Play' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled({ timeout: 30_000 });
  const step = () => page.evaluate(() => (JSON.parse(localStorage.getItem('anything-simulator.story.v1') ?? '{"step":"meet"}') as { step: string }).step);
  expect(await step()).toBe('meet');
  // Restore it from the file.
  await openSettings(page);
  page.once('dialog', (d) => void d.accept());
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Restore' }).click()]);
  await Promise.all([page.waitForEvent('load'), chooser.setFiles(path)]);
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled({ timeout: 30_000 });
  expect(await step()).toBe('gear');
});

// The menu said "Free roam" and never mentioned monsters or a story (finding 8.1); then the
// choice showed only once. Now the stories have their own tab (specs/41-menus.md#stories).
test('a first visit opens on Stories with New here?, Start plays the story, and later visits open on Locations', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/?quality=low');
  await waitForPlay(page);
  await skipDrawing(page);
  await expect(page.locator('#intro')).toContainText('Monsters');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Anything Simulator');
  await expect(page.locator('.subtitle')).toHaveText('Mill Valley, CA');
  const tab = (name: string) => page.getByRole('tab', { name });
  const stories = page.getByRole('tabpanel', { name: 'Stories' });
  await expect(tab('Stories')).toHaveAttribute('aria-selected', 'true');
  await expect(stories).toContainText('New here? Start The Night Things, or press Play to just explore.');
  // Santa is discoverable before the first winter.
  await expect(stories.getByRole('heading', { level: 3 })).toHaveText(['The Night Things', 'The Tide Things', 'Fire Season', 'Blackout, the island story', 'The Last Clutch', "❄ Santa's rescue · Juniper"]);
  await expect(stories.getByRole('button', { name: "Go in Winter: Santa's rescue" })).toBeVisible();
  const night = stories.getByRole('article', { name: 'The Night Things' });
  await expect(night).toContainText('Mayor Rosa');
  await expect(night).toContainText('Mission 1 of 9');
  await expect(stories.getByRole('article', { name: 'The Last Clutch' }).getByRole('button')).toHaveCount(0);
  // Locations, made while hidden behind Stories, lights its first group, at the top.
  await tab('Locations').click();
  await expect(page.getByRole('navigation', { name: 'Place groups' }).getByRole('button', { name: /^Mill Valley/ })).toHaveAttribute('aria-current', 'true');
  // Activities has no stories.
  await tab('Activities').click();
  await expect(page.getByRole('navigation', { name: 'Activity sections' })).not.toContainText('Stor');
  await tab('Stories').click();
  // Start goes beside Mayor Rosa, and the visit's no longer a first one.
  await night.getByRole('button', { name: 'Start: The Night Things' }).click();
  await expect(page.locator('#start-prompt')).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem('anything-simulator:welcomed'))).toBe('1');
  const fromRosa = await page.evaluate(() => {
    const { game, story } = (window as unknown as { simulator: { game: { walker: { x: number; z: number } }; story: { placeOf(id: string): { x: number; z: number } } } }).simulator;
    const rosa = story.placeOf('mayor');
    return Math.hypot(game.walker.x - rosa.x, game.walker.z - rosa.z);
  });
  // Beside her: the nearest fast-travel place when it's within 15 m, as downtown is (activity-list.ts).
  expect(fromRosa).toBeLessThan(15);
  // Next time: Locations, and no New here?.
  await page.reload();
  await waitForPlay(page);
  await skipDrawing(page);
  await expect(tab('Locations')).toHaveAttribute('aria-selected', 'true');
  await tab('Stories').click();
  await expect(page.locator('#start-prompt')).toBeHidden();
  await expect(stories.getByRole('button', { name: 'Start: The Night Things' })).toBeVisible();
});
