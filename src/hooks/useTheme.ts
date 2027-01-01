import { useSyncExternalStore } from 'react';
import type { ThemePreference } from '@shared/types';
import { DEFAULT_THEME, applyTheme, effectiveTheme, getStoredTheme, observeStoredTheme, setStoredTheme } from '@shared/theme';

let theme = DEFAULT_THEME;
let initialized = false;
let revision = 0;
const listeners = new Set<() => void>();

function updateTheme(preference: ThemePreference) {
  revision += 1;
  theme = preference;
  applyTheme(preference);
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!initialized) {
    initialized = true;
    const initialRevision = revision;
    observeStoredTheme(updateTheme);
    void getStoredTheme().then((preference) => {
      if (revision === initialRevision) updateTheme(preference);
    });
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (theme !== 'system') return;
      applyTheme(theme);
      listeners.forEach((listener) => listener());
    });
  }
  return () => { listeners.delete(listener); };
}

function getSnapshot() {
  return theme;
}

function setTheme(preference: ThemePreference) {
  updateTheme(preference);
  void setStoredTheme(preference);
}

function getResolvedSnapshot() {
  return effectiveTheme(theme);
}

function toggleTheme() {
  setTheme(getResolvedSnapshot() === 'dark' ? 'light' : 'dark');
}

export function useTheme() {
  return {
    theme: useSyncExternalStore(subscribe, getSnapshot),
    resolvedTheme: useSyncExternalStore(subscribe, getResolvedSnapshot),
    setTheme,
    toggleTheme,
  };
}
