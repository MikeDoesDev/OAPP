import {useEffect, useState} from 'react';

export type ThemeChoice = 'light' | 'dark' | 'system';
const KEY = 'theme';
const EVENT = 'themechange';

export function readTheme(): ThemeChoice {
  try {
    const value = localStorage.getItem(KEY);
    return value === 'dark' || value === 'system' ? value : 'light';
  } catch {
    return 'light';
  }
}

function prefersDark(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function resolveTheme(choice: ThemeChoice): 'light' | 'dark' {
  return choice === 'system' ? (prefersDark() ? 'dark' : 'light') : choice;
}

/** Applies a choice to the page (used at startup, before React renders, to avoid a flash). */
export function applyTheme(choice: ThemeChoice = readTheme()) {
  document.documentElement.dataset.theme = resolveTheme(choice);
}

/** Theme choice shared by every component that uses it; follows the phone setting when "system". */
export function useTheme(): [ThemeChoice, (choice: ThemeChoice) => void, 'light' | 'dark'] {
  const [choice, setChoiceState] = useState<ThemeChoice>(readTheme);
  const [resolved, setResolved] = useState(() => resolveTheme(readTheme()));

  useEffect(() => {
    const sync = () => {
      const current = readTheme();
      setChoiceState(current);
      setResolved(resolveTheme(current));
      applyTheme(current);
    };
    window.addEventListener(EVENT, sync);
    const media = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    media?.addEventListener?.('change', sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      media?.removeEventListener?.('change', sync);
    };
  }, []);

  function setChoice(next: ThemeChoice) {
    try { localStorage.setItem(KEY, next); } catch { /* private mode: applies for this visit only */ }
    applyTheme(next);
    setChoiceState(next);
    setResolved(resolveTheme(next));
    window.dispatchEvent(new Event(EVENT));
  }

  return [choice, setChoice, resolved];
}
