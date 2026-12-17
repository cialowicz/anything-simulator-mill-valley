// Binds the menu's Settings form to the settings object: fills it in, applies each change
// at once, and saves it. Values overridden by the URL are only saved once you change them.
// A field can sit outside the form with form="settings", as the Season toggle beside Play does
// (specs/41-menus.md#next-to-play): a choice of radio buttons there is bound as one field.
import { loadSettings, markQualityPicked, saveSettings, type Settings, type SettingsStorage } from '../settings';

export function bindSettingsPanel(
  form: HTMLFormElement,
  settings: Settings,
  storage: SettingsStorage | undefined,
  apply: (settings: Settings, changed: keyof Settings) => void,
) {
  const label = (input: Element, name: keyof Settings) => {
    const out = input.parentElement?.querySelector('output');
    if (out) out.textContent = Math.round(Number(settings[name]) * 100) + '%';
  };
  // The form only offers valid values, so they go in as given.
  const change = (name: keyof Settings, value: string | number | boolean) => {
    Object.assign(settings, { [name]: value });
    // Save only this change on top of what's stored, so URL overrides stay unsaved.
    if (name === 'quality') markQualityPicked(storage);
    saveSettings(storage, { ...loadSettings(storage, ''), [name]: value });
    apply(settings, name);
  };
  // Keep key presses in the settings from reaching the game.
  const keepKeys = (target: EventTarget) => target.addEventListener('keydown', (e) => e.stopPropagation());
  for (const name of Object.keys(settings) as (keyof Settings)[]) {
    const field = form.elements.namedItem(name);
    if (field instanceof RadioNodeList) {
      field.value = String(settings[name]);
      for (const radio of field) {
        radio.addEventListener('input', () => change(name, field.value));
        keepKeys(radio);
      }
      continue;
    }
    const input = field as HTMLInputElement | HTMLSelectElement;
    if (input instanceof HTMLInputElement && input.type === 'checkbox') input.checked = settings[name] as boolean;
    else input.value = String(settings[name]);
    label(input, name);
    input.addEventListener('input', () => {
      change(
        name,
        input instanceof HTMLInputElement && input.type === 'checkbox'
          ? input.checked
          : input instanceof HTMLInputElement && input.type === 'range'
            ? Number(input.value)
            : input.value,
      );
      label(input, name);
    });
  }
  keepKeys(form);
  // Launching a seasonal activity uses the same save and apply path as the radio buttons.
  return (season: Settings['season']) => {
    (form.elements.namedItem('season') as RadioNodeList).value = season;
    change('season', season);
  };
}

export function browserStorage(): SettingsStorage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}
