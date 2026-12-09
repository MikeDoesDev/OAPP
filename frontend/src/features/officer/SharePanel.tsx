import {useState, type ReactNode} from 'react';
import {Download, MonitorUp, QrCode} from 'lucide-react';
import {useConfirm, useToast} from '@/components/feedback';
import {Field} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {officerPaths, qrFileName, replaceEventShare, shareEvent, type EventRow} from '@/features/officer/api';
import {formatTime} from '@/lib/format';
import {Link} from '@/lib/router';

/**
 * Show link and QR for one check-in event (officers only), with Copy, Download and Replace. Renders a button row (the
 * Show button first, then `children`) and, once opened, the link and QR below it. Used on the officer event page and,
 * through Officer tools, on the member event page. An event whose QR code is on a screen (ROTATING) has no lasting
 * link to show, so its first button opens the display screen instead.
 */
export function SharePanel({event, manage, children}: {event: Pick<EventRow, 'id' | 'title' | 'opens_at' | 'closes_at' | 'qr_mode'>; manage: boolean; children?: ReactNode}) {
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
        {event.qr_mode === 'ROTATING' ? (
          <Button asChild>
            <Link to={`/officer/events/${event.id}/display`}>
              <MonitorUp size={17} aria-hidden="true" />
              Open display screen
            </Link>
          </Button>
        ) : (
          <Button disabled={busy} onClick={() => void run(async () => setShare((await shareEvent(event.id)).token), 'Check-in link ready')}>
            <QrCode size={17} aria-hidden="true" />
            Show link and QR
          </Button>
        )}
        {children}
      </div>
      {share && event.qr_mode !== 'ROTATING' && (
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
                variant="secondary"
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
              <Button variant="secondary" asChild>
                <a href={officerPaths.qr(event.id, qrVersion)} download={qrFileName(event.title)}>
                  <Download size={16} aria-hidden="true" />
                  Download QR
                </a>
              </Button>
              {manage && (
                <Button variant="quiet" onClick={() => void replaceShare()}>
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
