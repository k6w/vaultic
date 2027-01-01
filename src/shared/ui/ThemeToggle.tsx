import { MoonIcon, SunIcon } from '@heroicons/react/16/solid';
import { useTheme } from '@hooks/useTheme';
import { IconButton } from './Button';

export function ThemeToggle() {
  const { resolvedTheme, toggleTheme } = useTheme();
  const dark = resolvedTheme === 'dark';

  return (
    <IconButton
      label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      size="sm"
      onClick={toggleTheme}
    >
      {dark ? <SunIcon width={19} height={19} /> : <MoonIcon width={19} height={19} />}
    </IconButton>
  );
}
