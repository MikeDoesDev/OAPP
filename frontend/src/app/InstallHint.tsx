import {useEffect, useState} from 'react';
import {Share, X} from 'lucide-react';
import {Button} from '@/components/ui/button';

/** Chrome/Edge/Android event that lets a page show its own install button. */
type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{outcome: 'accepted' | 'dismissed'}>;
};

const DISMISSED_KEY = 'install-hint-dismissed';
/** The day this device first opened the app (YYYY-MM-DD, local). */
const FIRST_OPENED_KEY = 'first-opened';

/**
 * Show value first, ask later (mobile-ux-plan item 14): the install suggestion waits until someone comes back on a
 * later day, so a first-time visitor sees their points, not a request. Private mode never counts as returning.
 */
function returningVisitor(): boolean {
  try {
    const today = new Date().toLocaleDateString('en-CA');
    const first = localStorage.getItem(FIRST_OPENED_KEY);
    if (!first) {
      localStorage.setItem(FIRST_OPENED_KEY, today);
      return false;
    }
    return first < today;
  } catch {
    return false;
  }
}

export function isStandalone(): boolean {
  const iosStandalone = (navigator as Navigator & {standalone?: boolean}).standalone === true;
  return iosStandalone || (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches);
}

/** iPhone/iPad, including iPadOS which reports itself as a Mac with touch. */
export function isIos(userAgent = navigator.userAgent, platform = navigator.platform, touchPoints = navigator.maxTouchPoints): boolean {
  return /iPhone|iPad|iPod/.test(userAgent) || (platform === 'MacIntel' && touchPoints > 1);
}

// The browser fires beforeinstallprompt once per page load, so keep it in one shared place.
let pending: InstallPromptEvent | null = null;
let installedNow = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach(fn => fn());
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); pending = e as InstallPromptEvent; notify(); });
  window.addEventListener('appinstalled', () => { installedNow = true; pending = null; notify(); });
}

/** Install state shared by the progress-page suggestion and the Me tab. */
export function useInstall() {
  const [, setVersion] = useState(0);
  useEffect(() => {
    const update = () => setVersion(v => v + 1);
    listeners.add(update);
    return () => { listeners.delete(update); };
  }, []);

  async function install() {
    const event = pending;
    if (!event) return;
    await event.prompt();
    const choice = await event.userChoice;
    if (choice.outcome === 'accepted') installedNow = true;
    pending = null;
    notify();
  }

  return {installed: installedNow || isStandalone(), canPrompt: pending !== null, ios: isIos(), install};
}

/** "Tap Share, then Add to Home Screen" with the Share icon inline. */
export function IosInstallSteps() {
  return <span className="install-steps">Tap <Share size={14} aria-label="Share"/> Share, then <strong>Add to Home Screen</strong>.</span>;
}

/**
 * Suggests adding the app to the home screen. Android/desktop Chrome get a real Install button;
 * iOS has no install API, so it explains Share > Add to Home Screen. Hidden once installed or dismissed.
 */
export function InstallHint() {
  const {installed, canPrompt, ios, install} = useInstall();
  const [dismissed, setDismissed] = useState(() => {
    try { return localStorage.getItem(DISMISSED_KEY) === '1'; } catch { return false; }
  });
  const [returning] = useState(returningVisitor);
  if (installed || dismissed || !returning || (!canPrompt && !ios)) return null;

  function dismiss() {
    setDismissed(true);
    try { localStorage.setItem(DISMISSED_KEY, '1'); } catch { /* private mode: hide for this visit only */ }
  }

  return (
    <section className="install-hint" aria-label="Install the app">
      <img src="/icon-192.png" alt="" width={44} height={44}/>
      <div className="install-hint-text">
        <strong>Add One Army to your home screen</strong>
        <span className="small muted">{canPrompt ? 'Opens full screen, like an app.' : <IosInstallSteps/>}</span>
      </div>
      {canPrompt && <Button onClick={() => void install()}>Install</Button>}
      <Button variant="quiet" aria-label="Dismiss install suggestion" onClick={dismiss}><X size={18}/></Button>
    </section>
  );
}
