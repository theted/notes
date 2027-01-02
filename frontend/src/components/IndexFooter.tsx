import React from 'react';
import type { Theme } from '../lib/theme';
import Button from './Button';
import { KeysIcon, LeaveIcon, MoonIcon, SunIcon, SystemIcon } from './icons';

type Props = {
  count: number | undefined;
  theme: Theme;
  onTheme: (theme: Theme) => void;
  onShortcuts: () => void;
  onLogout: () => void;
};

const THEMES: Record<Theme, { icon: typeof SunIcon; name: string; next: Theme }> = {
  system: { icon: SystemIcon, name: 'like the system', next: 'light' },
  light: { icon: SunIcon, name: 'light', next: 'dark' },
  dark: { icon: MoonIcon, name: 'dark', next: 'system' },
};

// Under the list: how many notes there are, and what applies to the whole notebook
const IndexFooter = ({ count, onTheme, onShortcuts, onLogout, ...props }: Props) => {
  const theme = THEMES[props.theme];
  const ThemeIcon = theme.icon;
  return (
    <footer className="flex items-center gap-1 border-t border-cloth-line px-3 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] text-cloth-soft">
      <p className="flex-1 pl-1.5 text-sm">
        {count !== undefined && `${count.toLocaleString('en')} ${count === 1 ? 'note' : 'notes'}`}
      </p>
      <Button
        look="cloth"
        square
        className="max-open:hidden"
        aria-label="Keyboard shortcuts"
        title="Keyboard shortcuts"
        onClick={onShortcuts}
      >
        <KeysIcon />
      </Button>
      <Button
        look="cloth"
        square
        aria-label={`Colours: ${theme.name}. Change`}
        title={`Colours: ${theme.name}`}
        onClick={() => onTheme(theme.next)}
      >
        <ThemeIcon />
      </Button>
      <Button look="cloth" square aria-label="Sign out" title="Sign out" onClick={onLogout}>
        <LeaveIcon />
      </Button>
    </footer>
  );
};

export default IndexFooter;
