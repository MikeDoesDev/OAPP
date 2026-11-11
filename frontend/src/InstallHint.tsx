import {useEffect, useState} from 'react';
import {Share, X} from 'lucide-react';
import {Button} from './components/ui/button';

/** Chrome/Edge/Android event that lets a page show its own install button. */
type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{outcome: 'accepted' | 'dismissed'}>;
};

const DISMISSED_KEY = 'install-hint-dismissed';

export function isStandalone(): boolean {
  const iosStandalone = (navigator as Navigator & {standalone?: boolean}).standalone === true;
  return iosStandalone || (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches);
}

/** iPhone/iPad, including iPadOS which reports itself as a Mac with touch. */
export function isIos(userAgent = navigator.userAgent, platform = navigator.platform, touchPoints = navigator.maxTouchPoints): boolean {
  return /iPhone|iPad|iPod/.test(userAgent) || (platform === 'MacIntel' && touchPoints > 1);
}

/**
 * Suggests adding the app to the home screen. Android/desktop Chrome get a real Install button;
 * iOS has no install API, so it explains Share > Add to Home Screen. Hidden once installed or dismissed.
 */
export function InstallHint() {
  const [dismissed, setDismissed] = useState(() => {
    try { return localStorage.getItem(DISMISSED_KEY) === '1'; } catch { return false; }
  });
  const [installEvent, setInstallEvent] = useState<InstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(isStandalone);

  useEffect(() => {
    const onPrompt = (e: Event) => { e.preventDefault(); setInstallEvent(e as InstallPromptEvent); };
    const onInstalled = () => { setInstalled(true); setInstallEvent(null); };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const ios = isIos();
  if (installed || dismissed || (!installEvent && !ios)) return null;

  function dismiss() {
    setDismissed(true);
    try { localStorage.setItem(DISMISSED_KEY, '1'); } catch { /* private mode: hide for this visit only */ }
  }

  async function install() {
    if (!installEvent) return;
    await installEvent.prompt();
    const choice = await installEvent.userChoice;
    if (choice.outcome === 'accepted') setInstalled(true);
    setInstallEvent(null);
  }

  return (
    <section className="install-hint" aria-label="Install the app">
      <img src="/icon-192.png" alt="" width={44} height={44}/>
      <div className="install-hint-text">
        <strong>Add One Army to your home screen</strong>
        {installEvent ? (
          <span className="small muted">Opens full screen, like an app.</span>
        ) : (
          <span className="small muted">
            Tap <Share size={14} aria-label="Share"/> Share, then <strong>Add to Home Screen</strong>.
          </span>
        )}
      </div>
      {installEvent && <Button onClick={() => void install()}>Install</Button>}
      <Button variant="ghost" aria-label="Dismiss install suggestion" onClick={dismiss}><X size={18}/></Button>
    </section>
  );
}
