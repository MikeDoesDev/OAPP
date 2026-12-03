import {useState, type ReactNode} from 'react';
import {Download, QrCode} from 'lucide-react';
import {useConfirm, useToast} from '@/components/feedback';
import {Field} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {officerPaths, qrFileName, replaceEventShare, shareEvent, type EventRow} from '@/features/officer/api';
import {formatTime} from '@/lib/format';

/**
 * Show link and QR for one check-in event (officers only), with Copy, Download and Replace. Renders a button row (the
 * Show button first, then `children`) and, once opened, the link and QR below it. Used on the officer event page and,
 * through Officer tools, on the member event page.
 */
export function SharePanel({event, manage, children}: {event: Pick<EventRow, 'id' | 'title' | 'opens_at' | 'closes_at'>; manage: boolean; children?: ReactNode}) {
  const confirm = useConfirm();
  const toast = useToast();
  const [share, setShare] = useState('');
  const [qrVersion, setQrVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const link = share ? location.origin + '/check-in/' + share : '';

  async function run(action: () => Promise<void>, success: string) {
    setBusy(true);
    try {
      await action();
      toast.success(success);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function replaceShare() {
    const yes = await confirm({
      title: 'Replace the check-in link?',
      body: 'The current link and every QR code printed or downloaded from it stop working right away. Members will need the new one.',
      confirmLabel: 'Replace link',
      tone: 'danger',
    });
    if (!yes) return;
    await run(async () => {
      setShare((await replaceEventShare(event.id)).token);
      setQrVersion((v) => v + 1);
    }, 'New link ready. The old link no longer works.');
  }

  return (
    <>
      <div className="button-row">
        <Button disabled={busy} onClick={() => void run(async () => setShare((await shareEvent(event.id)).token), 'Check-in link ready')}>
          <QrCode size={17} aria-hidden="true" />
          Show link and QR
        </Button>
        {children}
      </div>
      {share && (
        <div className="qr-panel share-panel">
          <div className="form-stack">
            <Field
              label="Check-in link"
              hint={`This link stays the same. Check-in opens ${formatTime(event.opens_at)} and closes ${formatTime(event.closes_at)}; passwords still apply.`}
            >
              <input readOnly value={link} onFocus={(e) => e.target.select()} />
            </Field>
            <div className="button-row">
              <Button
                variant="outline"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(link);
                    toast.success('Link copied');
                  } catch {
                    toast.error('Could not copy. Select the link and copy it by hand.');
                  }
                }}
              >
                Copy link
              </Button>
              <Button variant="outline" asChild>
                <a href={officerPaths.qr(event.id, qrVersion)} download={qrFileName(event.title)}>
                  <Download size={16} aria-hidden="true" />
                  Download QR
                </a>
              </Button>
              {manage && (
                <Button variant="ghost" onClick={() => void replaceShare()}>
                  Replace link
                </Button>
              )}
            </div>
          </div>
          <img width={200} height={200} src={officerPaths.qr(event.id, qrVersion)} alt="Event check-in QR" />
        </div>
      )}
    </>
  );
}
