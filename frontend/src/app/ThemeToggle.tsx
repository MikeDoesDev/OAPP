import {Moon, Sun} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {useTheme} from '@/lib/theme';

export function ThemeToggle() {
  const [, setTheme, resolved] = useTheme();
  const dark = resolved === 'dark';
  return (
    <Button
      variant="quiet"
      className="theme-toggle icon-button"
      aria-label={dark ? 'Light mode' : 'Dark mode'}
      title={dark ? 'Light mode' : 'Dark mode'}
      onClick={() => setTheme(dark ? 'light' : 'dark')}
    >
      {dark ? <Sun size={19} aria-hidden="true" /> : <Moon size={19} aria-hidden="true" />}
    </Button>
  );
}
