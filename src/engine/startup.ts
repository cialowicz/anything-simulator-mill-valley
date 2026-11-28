export async function showStartupStatus(
  status: Pick<HTMLElement, 'textContent'>,
  startScene: () => Promise<void>,
): Promise<void> {
  try {
    await startScene();
    status.textContent = 'Ready to play';
  } catch (error) {
    console.error('PlayCanvas startup failed', error);
    status.textContent = 'PlayCanvas could not start. Check WebGL 2 support and reload.';
  }
}

/** How far along the bar each stage of loading starts (specs/41-menus.md#loading). */
export const loadingShares = { download: 0.75, read: 0.78, town: 0.86, people: 0.95 };

const stageText: Record<Exclude<keyof typeof loadingShares, 'download'>, string> = {
  read: 'Reading the map…',
  town: 'Building the town…',
  people: 'Waking up the townspeople…',
};

/**
 * The bar under the menu while the game loads: three quarters for the map's download (by
 * bytes, when the server says how many), then a step for each stage of building the town.
 */
export class LoadingBar {
  private shown = 0;

  constructor(
    private readonly bar: { hidden: boolean | string; setAttribute(name: string, value: string): void },
    private readonly fill: { width: string },
    private readonly status: Pick<HTMLElement, 'textContent'>,
  ) {}

  private set(fraction: number) {
    this.shown = Math.max(this.shown, Math.min(1, fraction));
    const percent = Math.round(this.shown * 100);
    this.fill.width = percent + '%';
    this.bar.setAttribute('aria-valuenow', String(percent));
  }

  /** `received` bytes of `total` (0 when unknown) have come. */
  downloaded(received: number, total: number) {
    const mb = (n: number) => Math.round(n / 1e6);
    const known = total > 0 && received <= total;
    this.status.textContent = known ? `Downloading Mill Valley… ${mb(received)} of ${mb(total)} MB` : `Downloading Mill Valley… ${mb(received)} MB`;
    this.set(known ? loadingShares.download * (received / total) : this.shown);
  }

  stage(name: keyof typeof stageText) {
    this.status.textContent = stageText[name];
    this.set(loadingShares[name]);
  }

  done() {
    this.set(1);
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
