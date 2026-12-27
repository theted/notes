import { useCallback, useState } from 'react';

// 'system' follows the device. The first paint is handled by public/theme.js.
export type Theme = 'system' | 'light' | 'dark';
const KEY = 'notes-theme';

const readTheme = (): Theme => {
  try {
    const theme = localStorage.getItem(KEY);
    return theme === 'light' || theme === 'dark' ? theme : 'system';
  } catch {
    return 'system';
  }
};

export const useTheme = (): [Theme, (theme: Theme) => void] => {
  const [theme, setTheme] = useState(readTheme);
  const choose = useCallback((next: Theme) => {
    setTheme(next);
    if (next === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = next;
    try {
      if (next === 'system') localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, next);
    } catch {
      // Lasts until the page is closed, then
    }
  }, []);
  return [theme, choose];
};
