/**
 * Playing full screen (specs/30-touch-controls.md#full-screen). Browsers that can fill the screen
 * get a button; Safari on the iPhone can't, so it's told to add the game to the Home Screen, where
 * the web app manifest opens it with no Safari bars.
 */
export type FullScreenWay = 'button' | 'home-screen' | 'none';

export function fullScreenWay(device: { api: boolean; iPhone: boolean; standalone: boolean }): FullScreenWay {
  if (device.standalone) return 'none';
  if (device.api) return 'button';
  return device.iPhone ? 'home-screen' : 'none';
}

/** Safari before iPadOS 16.4 has only the webkit-prefixed names. */
interface Prefixed {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => void;
}
interface PrefixedElement {
  webkitRequestFullscreen?: () => void;
}

const prefixed = () => document as Document & Prefixed;

function apiAvailable() {
  const doc = prefixed();
  return typeof doc.fullscreenEnabled === 'boolean' ? doc.fullscreenEnabled : !!doc.webkitFullscreenEnabled;
}

/** Started from the Home Screen (or an installed app), so already without browser bars. */
function standalone() {
  const media = (query: string) => typeof matchMedia === 'function' && matchMedia(query).matches;
  return (navigator as Navigator & { standalone?: boolean }).standalone === true || media('(display-mode: standalone)') || media('(display-mode: fullscreen)');
}

/** How this device plays full screen. */
export function deviceFullScreenWay() {
  return fullScreenWay({ api: apiAvailable(), iPhone: /\biPhone\b|\biPod\b/.test(navigator.userAgent), standalone: standalone() });
}

export function isFullScreen() {
  const doc = prefixed();
  return !!(doc.fullscreenElement ?? doc.webkitFullscreenElement);
}

/** Fills the screen, or leaves full screen. Call within a tap or click. */
export function toggleFullScreen() {
  const doc = prefixed();
  if (isFullScreen()) {
    if (doc.exitFullscreen) void doc.exitFullscreen().catch(() => {});
    else doc.webkitExitFullscreen?.();
    return;
  }
  const root = document.documentElement as HTMLElement & PrefixedElement;
  if (root.requestFullscreen) void root.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
  else root.webkitRequestFullscreen?.();
}

/** Calls `changed` when full screen starts or ends, by any means. */
export function onFullScreenChange(changed: () => void) {
  document.addEventListener('fullscreenchange', changed);
  document.addEventListener('webkitfullscreenchange', changed);
}

/**
 * The small ⤢ button in the top right corner and Full screen in the Settings tab, or the iPhone's
 * Home Screen tip.
 */
export function bindFullScreenMenu() {
  const way = deviceFullScreenWay();
  document.getElementById('full-screen-tip')!.hidden = way !== 'home-screen';
  const row = document.getElementById('full-screen-row')!;
  const button = document.getElementById('full-screen')!;
  const corner = document.getElementById('full-screen-corner')!;
  row.hidden = corner.hidden = way !== 'button';
  if (way !== 'button') return;
  // The panels in the top right corner make room for it (style.css).
  document.body.classList.add('can-full-screen');
  const label = () => {
    const on = isFullScreen();
    button.textContent = on ? 'Exit full screen' : 'Full screen';
    corner.setAttribute('aria-label', button.textContent);
    corner.classList.toggle('on', on);
  };
  button.addEventListener('click', toggleFullScreen);
  corner.addEventListener('click', toggleFullScreen);
  onFullScreenChange(label);
}
