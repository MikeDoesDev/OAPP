import type {CSSProperties} from 'react';

/**
 * The profile colors (T26): six presets from the One Army palette, each with a light- and a dark-theme value that
 * stays at least 4.5:1 against the card (`--surface`), so it can mark dots and edges as well as the profile band.
 * Only the key is stored (ProfileAccents.java has the same keys in the same order), so a color can change here
 * without a migration. Wave 6 reuses this list for goal colors: import it, never copy the values.
 */
export const ACCENTS = [
  {key: 'navy', label: 'Navy', light: '#070552', dark: '#8f96f5'},
  {key: 'royal', label: 'Royal', light: '#3b38c4', dark: '#c7cdff'},
  {key: 'gold', label: 'Gold', light: '#9a6b00', dark: '#f2c14e'},
  {key: 'green', label: 'Green', light: '#2f7a47', dark: '#8fd19e'},
  {key: 'crimson', label: 'Crimson', light: '#a3202e', dark: '#ff8a96'},
  {key: 'slate', label: 'Slate', light: '#5e6278', dark: '#b3b7d0'},
] as const;

export type Accent = (typeof ACCENTS)[number];
export type AccentKey = Accent['key'];

/** The preset for a stored key; the first (navy) when there is none or it's no longer offered. */
export function accentOf(key: string | null | undefined): Accent {
  return ACCENTS.find((a) => a.key === key) ?? ACCENTS[0];
}

/**
 * The preset's colors for an element with the `accented` class: inside it, `var(--profile-accent)` is the value for
 * the current theme (profile.css picks light or dark).
 */
export function accentStyle(key: string | null | undefined): CSSProperties {
  const accent = accentOf(key);
  return {'--profile-accent-light': accent.light, '--profile-accent-dark': accent.dark} as CSSProperties;
}
