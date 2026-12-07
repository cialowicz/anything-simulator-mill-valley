/** Starts the game, saying on `status` how it went. False if it couldn't start. */
export async function showStartupStatus(
  status: Pick<HTMLElement, 'textContent'>,
  startScene: () => Promise<void>,
): Promise<boolean> {
  try {
    await startScene();
    status.textContent = 'Ready to play';
    return true;
  } catch (error) {
    console.error('Startup failed', error);
    status.textContent = startupFailure(error, status.textContent ?? '');
    return false;
  }
}

const brief = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 120);

/** What to tell the player when the game couldn't start, from the error and what was going on. */
export function startupFailure(error: unknown, during: string) {
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes('DecompressionStream')) return 'This browser is too old for the game. Update it (Safari 16.4 or newer) and try again.';
  if (/^map version/i.test(message)) return 'The game has just been updated. Try again to load the new version.';
  if (during.startsWith('Downloading') || /fetch|network|load failed|terrain size|^map (data|terrain): \d|json/i.test(message))
    return 'Couldn’t download the map. Check your connection and try again.';
  if (/webgl|graphics|context/i.test(message)) return 'This browser couldn’t start 3D graphics (WebGL 2). Update it, or try another browser.';
  return `The game couldn’t start (${brief(error)}). Try again.`;
}

/** Whether an uncaught error is one of the game's own, worth telling the player about. */
export function worthReporting(e: { message: string; error?: unknown }) {
  return e.error instanceof Error && !e.message.includes('ResizeObserver');
}

/**
 * Says on screen when something throws during play, which would otherwise leave a frozen
 * picture with nothing to go on (an iPad shows no console). Shown once until dismissed.
 */
export function reportCrashes(target: Window, page: Document, reload: () => void) {
  let banner: HTMLElement | null = null;
  target.addEventListener('error', (e) => {
    if (banner || !worthReporting(e)) return;
    banner = page.createElement('div');
    banner.id = 'crash';
    banner.setAttribute('role', 'alert');
    const text = page.createElement('p');
    text.textContent = `Something went wrong (${brief(e.error)}). If the game is stuck, reload it.`;
    const button = (label: string, run: () => void) => {
      const b = page.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.addEventListener('click', run);
      return b;
    };
    banner.append(
      text,
      button('Reload', reload),
      button('Dismiss', () => {
        banner?.remove();
        banner = null;
      }),
    );
    page.body.append(banner);
  });
}

/** How far along the bar each stage of loading starts (specs/41-menus.md#loading). */
export const loadingShares = { download: 0.75, read: 0.78, town: 0.86, people: 0.95 };

const stageText: Record<Exclude<keyof typeof loadingShares, 'download'>, string> = {
  read: 'Reading the map…',
  town: 'Building the town…',
  people: 'Waking up the townspeople…',
};

/**
 * The bar in the middle of the screen while the game loads: three quarters for the map's download
 * (by bytes, when the server says how many), then a step for each stage of building the town. Its
 * card (bar and line) leaves the middle once the game is ready, and comes back for every wait
 * after, such as fast travel's (specs/41-menus.md#loading).
 */
export class LoadingBar {
  private shown = 0;
  private failed = false;

  constructor(
    private readonly bar: { hidden: boolean | string; setAttribute(name: string, value: string): void },
    private readonly fill: { width: string },
    private readonly status: Pick<HTMLElement, 'textContent'>,
    private readonly card?: { classList: { toggle(name: string, on?: boolean): boolean } },
  ) {}

  private set(fraction: number) {
    this.shown = Math.max(this.shown, Math.min(1, fraction));
    const percent = Math.round(this.shown * 100);
    this.fill.width = percent + '%';
    this.bar.setAttribute('aria-valuenow', String(percent));
  }

  /** `received` bytes of `total` (0 when unknown) have come. */
  downloaded(received: number, total: number) {
    if (this.failed) return;
    const mb = (n: number) => Math.round(n / 1e6);
    const known = total > 0 && received <= total;
    this.status.textContent = known ? `Downloading Mill Valley… ${mb(received)} of ${mb(total)} MB` : `Downloading Mill Valley… ${mb(received)} MB`;
    this.set(known ? loadingShares.download * (received / total) : this.shown);
  }

  stage(name: keyof typeof stageText) {
    if (this.failed) return;
    this.status.textContent = stageText[name];
    this.set(loadingShares[name]);
  }

  done() {
    this.set(1);
    this.bar.hidden = true;
    this.card?.classList.toggle('centered', false);
  }

  /** Back in the middle of the screen, empty, for another wait: `text` says what for. */
  again(text: string) {
    this.shown = 0;
    this.failed = false;
    this.bar.hidden = false;
    this.card?.classList.toggle('centered', true);
    this.status.textContent = text;
    this.set(0);
  }

  /** The wait is `fraction` done (it never goes back). */
  progress(fraction: number) {
    if (!this.failed) this.set(fraction);
  }

  /** Loading gave up: the bar goes, and anything still arriving says nothing more. */
  fail() {
    this.failed = true;
    this.bar.hidden = true;
  }
}

/** Lets the page draw (and the bar move) between long steps, without timers a test's fake clock holds. */
export function breathe() {
  return new Promise<void>((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => resolve();
    channel.port2.postMessage(0);
  });
}

/**
 * Runs `step` until it says there's nothing left (returns 0), with a breath between steps, so
 * what each step throws away can be collected before the next (specs/35-graphics.md#memory).
 */
export async function inSteps(step: () => number, pause: () => Promise<void> = breathe) {
  while (step() > 0) await pause();
}

/**
 * Building done in steps for the latest request only: one started while another is still going
 * stops the other at its next step (fast travel picked again before the town around the first
 * place was built, specs/35-graphics.md#memory).
 */
export class LatestBuild {
  private latest = 0;

  /** Runs `step` as `inSteps` does: true once it's done, false if a later build took over. */
  async run(step: () => number, pause: () => Promise<void> = breathe) {
    const mine = ++this.latest;
    await inSteps(() => (mine === this.latest ? step() : 0), pause);
    return mine === this.latest;
  }
}

/**
 * How far a build in steps has come, 0 to 1, from the work each step did and the work it saw left
 * (an estimate: building one thing can turn up more). It never goes back, and is full once
 * nothing is left (specs/13-navigation.md#jumping).
 */
export class BuildProgress {
  private done = 0;
  private shown = 0;

  step(work: number, left: number) {
    this.done += work;
    this.shown = Math.max(this.shown, left > 0 ? this.done / (this.done + left) : 1);
    return this.shown;
  }
}
