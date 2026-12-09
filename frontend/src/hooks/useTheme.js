import { useState, useEffect, useCallback } from 'react';

export function getInitialThemeIsDark() {
  if (typeof window === 'undefined') return false;
  const stored = localStorage.getItem('theme');
  if (stored === 'dark') return true;
  if (stored === 'light') return false;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
}

export function applyThemeClass(isDark) {
  if (typeof document === 'undefined') return;
  if (isDark) {
    document.documentElement.classList.add('dark');
  } else {
    document.documentElement.classList.remove('dark');
  }
}

export function initTheme() {
  applyThemeClass(getInitialThemeIsDark());
}

export function useTheme() {
  const [isDark, setIsDark] = useState(getInitialThemeIsDark);

  useEffect(() => {
    applyThemeClass(isDark);
  }, [isDark]);

  useEffect(() => {
    const onThemeChange = () => setIsDark(getInitialThemeIsDark());
    window.addEventListener('setu_theme_changed', onThemeChange);
    window.addEventListener('storage', onThemeChange);
    return () => {
      window.removeEventListener('setu_theme_changed', onThemeChange);
      window.removeEventListener('storage', onThemeChange);
    };
  }, []);

  const toggleTheme = useCallback(() => {
    setIsDark((prev) => {
      const next = !prev;
      localStorage.setItem('theme', next ? 'dark' : 'light');
      applyThemeClass(next);
      window.dispatchEvent(new Event('setu_theme_changed'));
      return next;
    });
  }, []);

  return { isDark, toggleTheme };
}

export default useTheme;

