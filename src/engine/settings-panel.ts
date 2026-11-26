// Binds the menu's Settings form to the settings object: fills it in, applies each change
// at once, and saves it. Values overridden by the URL are only saved once you change them.
import { loadSettings, markQualityPicked, saveSettings, type Settings, type SettingsStorage } from '../settings';

export function bindSettingsPanel(
  form: HTMLFormElement,
  settings: Settings,
  storage: SettingsStorage | undefined,
  apply: (settings: Settings, changed: keyof Settings) => void,
) {
  const field = (name: keyof Settings) => form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement;
  const label = (name: keyof Settings) => {
    const out = field(name).parentElement?.querySelector('output');
    if (out) out.textContent = Math.round(Number(settings[name]) * 100) + '%';
  };
  for (const name of Object.keys(settings) as (keyof Settings)[]) {
    const input = field(name);
    if (input instanceof HTMLInputElement && input.type === 'checkbox') input.checked = settings[name] as boolean;
    else input.value = String(settings[name]);
    label(name);
    input.addEventListener('input', () => {
      const value =
        input instanceof HTMLInputElement && input.type === 'checkbox'
          ? input.checked
          : input instanceof HTMLInputElement && input.type === 'range'
            ? Number(input.value)
            : input.value;
      Object.assign(settings, { [name]: value });
      label(name);
      // Save only this change on top of what's stored, so URL overrides stay unsaved.
      if (name === 'quality') markQualityPicked(storage);
      saveSettings(storage, { ...loadSettings(storage, ''), [name]: value });
      apply(settings, name);
    });
  }
  // Keep key presses in the form from reaching the game.
  form.addEventListener('keydown', (e) => e.stopPropagation());
}

export function browserStorage(): SettingsStorage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}
