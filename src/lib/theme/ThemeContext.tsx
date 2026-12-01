'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

interface ThemeContextValue {
  preference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  mounted: boolean;
  setPreference: (pref: ThemePreference) => void;
  cyclePreference: () => void;
  bindUserScope: (userId: string | null) => void;
}

const GLOBAL_PREF_KEY = 'fyalign_theme_pref';
const LEGACY_THEME_KEY = 'fyalign_theme';

function getSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined' || !window.matchMedia) return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function resolveTheme(pref: ThemePreference): ResolvedTheme {
  return pref === 'system' ? getSystemTheme() : pref;
}

function parseSavedPreference(raw: string | null): ThemePreference | null {
  if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
  return null;
}

function applyThemeToDocument(resolved: ResolvedTheme) {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-theme', resolved);
  document.documentElement.style.colorScheme = resolved;
}

const ThemeContext = createContext<ThemeContextValue>({
  preference: 'system',
  resolvedTheme: 'light',
  mounted: false,
  setPreference: () => {},
  cyclePreference: () => {},
  bindUserScope: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>('system');
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>('light');
  const [mounted, setMounted] = useState(false);
  const userIdRef = useRef<string | null>(null);

  // Hidrata preferência inicial sem piscar (sincronizada com script inline do <head>)
  useEffect(() => {
    let initialPref: ThemePreference = 'system';
    try {
      const saved = parseSavedPreference(localStorage.getItem(GLOBAL_PREF_KEY));
      const legacy = parseSavedPreference(localStorage.getItem(LEGACY_THEME_KEY));
      initialPref = saved || legacy || 'system';
    } catch {
      initialPref = 'system';
    }

    const resolved = resolveTheme(initialPref);
    setPreferenceState(initialPref);
    setResolvedTheme(resolved);
    applyThemeToDocument(resolved);
    setMounted(true);
  }, []);

  // Acompanha alterações de aparência do sistema operacional quando preferência = 'system'
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

    const handleSystemChange = () => {
      if (preference !== 'system') return;
      const next = mediaQuery.matches ? 'dark' : 'light';
      setResolvedTheme(next);
      applyThemeToDocument(next);
    };

    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', handleSystemChange);
      return () => mediaQuery.removeEventListener('change', handleSystemChange);
    }

    mediaQuery.addListener(handleSystemChange);
    return () => mediaQuery.removeListener(handleSystemChange);
  }, [preference]);

  const setPreference = useCallback((nextPref: ThemePreference) => {
    const resolved = resolveTheme(nextPref);
    setPreferenceState(nextPref);
    setResolvedTheme(resolved);
    applyThemeToDocument(resolved);

    try {
      localStorage.setItem(GLOBAL_PREF_KEY, nextPref);
      localStorage.setItem(LEGACY_THEME_KEY, resolved);
      if (userIdRef.current) {
        localStorage.setItem(`${GLOBAL_PREF_KEY}:${userIdRef.current}`, nextPref);
      }
    } catch {
      // Ignora restrições de storage em modos privados estritos
    }
  }, []);

  const cyclePreference = useCallback(() => {
    const order: ThemePreference[] = ['light', 'dark', 'system'];
    const idx = order.indexOf(preference);
    const next = order[(idx + 1) % order.length];
    setPreference(next);
  }, [preference, setPreference]);

  // Persiste e restaura preferência individual por usuário autenticado
  const bindUserScope = useCallback((userId: string | null) => {
    userIdRef.current = userId;
    if (!userId) return;
    try {
      const userSaved = parseSavedPreference(localStorage.getItem(`${GLOBAL_PREF_KEY}:${userId}`));
      if (userSaved) {
        const resolved = resolveTheme(userSaved);
        setPreferenceState(userSaved);
        setResolvedTheme(resolved);
        applyThemeToDocument(resolved);
        localStorage.setItem(GLOBAL_PREF_KEY, userSaved);
        localStorage.setItem(LEGACY_THEME_KEY, resolved);
      } else {
        const current = parseSavedPreference(localStorage.getItem(GLOBAL_PREF_KEY)) || 'system';
        localStorage.setItem(`${GLOBAL_PREF_KEY}:${userId}`, current);
      }
    } catch {
      // noop
    }
  }, []);

  return (
    <ThemeContext.Provider
      value={{
        preference,
        resolvedTheme,
        mounted,
        setPreference,
        cyclePreference,
        bindUserScope,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
