import {readFileSync} from 'node:fs';
import {describe, expect, it} from 'vitest';
import {ACCENTS, accentOf, accentStyle} from '@/features/me/accents';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

/** WCAG contrast ratio of two #rrggbb colors. */
function contrast(a: string, b: string): number {
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('profile accents', () => {
  it('offers six presets with the same keys, in the same order, as the server', () => {
    const java = read('../../../../backend/src/main/java/org/orgpoints/members/ProfileAccents.java');
    const keys = [...java.match(/List\.of\(([^)]*)\)/)![1].matchAll(/"([a-z]+)"/g)].map((m) => m[1]);
    expect(ACCENTS.map((a) => a.key)).toEqual(keys);
    expect(ACCENTS).toHaveLength(6);
  });

  it('keeps every color at least 4.5:1 against the card in both themes', () => {
    const css = read('../../styles.css');
    const light = css.match(/:root\{[^}]*?--surface:(#[0-9a-f]{6})/)![1];
    const dark = css.match(/\[data-theme="dark"\]\{[^}]*?--surface:(#[0-9a-f]{6})/)![1];
    for (const accent of ACCENTS) {
      expect(contrast(accent.light, light), accent.key + ' light').toBeGreaterThanOrEqual(4.5);
      expect(contrast(accent.dark, dark), accent.key + ' dark').toBeGreaterThanOrEqual(4.5);
    }
  });

  it('falls back to navy for a missing or retired key', () => {
    expect(accentOf(null).key).toBe('navy');
    expect(accentOf('purple').key).toBe('navy');
    expect(accentOf('gold').label).toBe('Gold');
    expect(accentStyle('green')).toEqual({'--profile-accent-light': '#2f7a47', '--profile-accent-dark': '#8fd19e'});
  });
});
