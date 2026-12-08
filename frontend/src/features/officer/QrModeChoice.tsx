import {useState} from 'react';
import {useConfirm, useToast} from '@/components/feedback';
import {setQrMode, type EventRow, type QrMode} from '@/features/officer/api';

const OPTIONS: Array<[QrMode, string]> = [
  ['STATIC', 'Printed/shared link (lasting)'],
  ['ROTATING', 'On a screen (changes every 30 s)'],
];

/**
 * How members reach check-in for this event: the lasting link (print it, share it) or a code on a screen that changes
 * every 30 seconds, so a shared screenshot soon stops working. Switching to a screen asks first, since it shuts off the
 * lasting link.
 */
export function QrModeChoice({event, onChanged}: {event: Pick<EventRow, 'id' | 'qr_mode'>; onChanged: () => void}) {
  const confirm = useConfirm();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const mode = event.qr_mode ?? 'STATIC';

  async function choose(next: QrMode) {
    if (next === 'ROTATING') {
      const yes = await confirm({
        title: 'Show the QR code on a screen?',
        body: 'Printed QR codes and shared links stop working for this event.',
        confirmLabel: 'Use a screen',
      });
      if (!yes) return;
    }
    setBusy(true);
    try {
      await setQrMode(event.id, next);
      toast.success(next === 'ROTATING' ? 'The QR code now changes every 30 seconds' : 'The lasting link works again');
      onChanged();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <fieldset className="kind-picker qr-mode" disabled={busy}>
      <legend>QR code</legend>
      {OPTIONS.map(([value, label]) => (
        <label key={value} className={mode === value ? 'kind-option selected' : 'kind-option'}>
          <input type="radio" name="qr-mode" value={value} checked={mode === value} onChange={() => void choose(value)} />
          <strong>{label}</strong>
        </label>
      ))}
    </fieldset>
  );
}
