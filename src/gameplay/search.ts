// Searching the menu's pickers: the places (specs/13-navigation.md#the-place-picker) and the
// Activities tab (specs/46-activities-tab.md#the-tab).

/**
 * The words of `text` to search by: lower case, accents and apostrophes dropped (Mayor's is
 * "mayors"), split at anything else that isn't a letter or a digit.
 */
export function searchWords(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 0);
}

/** Whether each word of `query` starts a word of `text`, in any order. Nothing typed matches everything. */
export function matchesSearch(query: string, text: string): boolean {
  const wanted = searchWords(query);
  if (wanted.length === 0) return true;
  const words = searchWords(text);
  return wanted.every((w) => words.some((word) => word.startsWith(w)));
}
