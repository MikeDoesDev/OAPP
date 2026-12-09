import {useEffect, useState, type FormEvent} from 'react';
import {Sheet} from '@/components/Dialog';
import {ErrorMessage} from '@/components/ErrorMessage';
import {useToast} from '@/components/feedback';
import {Field} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {PayoutFields} from '@/features/finance/PayoutFields';
import {financePaths, parseDollars, submitReimbursement, uploadReceipt, type PayoutMethod, type SavedPayout} from '@/features/finance/api';
import {todayCentral} from '@/lib/format';
import {CALM, useLiveQuery} from '@/lib/useLiveQuery';

/**
 * The request form (F2). The member's name comes from their account and the date defaults to today. The saved
 * Venmo or Zelle is filled in (F3). Limits match the server: Reimbursements.submit and Payouts.normalize.
 */
export function ReimbursementSheet({onClose, onSent}: {onClose: () => void; onSent: () => void}) {
  const toast = useToast();
  const saved = useLiveQuery<SavedPayout>(financePaths.payout, CALM);
  const today = todayCentral();
  const [method, setMethod] = useState<PayoutMethod>('VENMO');
  const [handle, setHandle] = useState('');
  const [save, setSave] = useState(true);
  const [prefilled, setPrefilled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Fill in the saved method once, unless the member has already started typing.
  useEffect(() => {
    if (prefilled || !saved.data) return;
    const {method: m, handle: h} = saved.data;
    if (m && h && !handle) {
      setMethod(m);
      setHandle(h);
    }
    setPrefilled(true);
  }, [saved.data, prefilled, handle]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const purpose = String(f.get('purpose') ?? '').trim();
    const cents = parseDollars(String(f.get('amount') ?? ''));
    const spentOn = String(f.get('spentOn') ?? '') || today;
    const photo = f.get('receipt');
    const receipt = photo instanceof File && photo.size > 0 ? photo : null;
    if (purpose.length < 3) return setError('Say what it was for.');
    if (cents === null || cents < 1) return setError('Enter an amount like 12.50.');
    if (!handle.trim()) return setError(method === 'VENMO' ? 'Enter your Venmo username.' : 'Enter the phone or email your Zelle uses.');
    setBusy(true);
    setError('');
    try {
      const created = await submitReimbursement({purpose, amountCents: cents, spentOn, payoutMethod: method, payoutHandle: handle.trim(), savePayout: save});
      let receiptNote = '';
      if (receipt) {
        try {
          await uploadReceipt(created.id, receipt);
        } catch (err) {
          receiptNote = ` The receipt wasn't added: ${(err as Error).message}`;
        }
      }
      if (receiptNote) toast.error('Request sent.' + receiptNote);
      else toast.success('Request sent. The Treasurer will look at it.');
      onSent();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open onClose={onClose} title="Request a reimbursement" description="For something you paid for on the organization's behalf.">
      {/* noValidate: the form checks itself, so problems are explained in words rather than browser bubbles. */}
      <form className="form-stack" onSubmit={submit} noValidate>
        <Field label="What was it for?">
          <input name="purpose" required minLength={3} maxLength={200} autoComplete="off" />
        </Field>
        <Field label="Total" hint="The amount on the receipt.">
          <input name="amount" required inputMode="decimal" autoComplete="off" placeholder="0.00" />
        </Field>
        <Field label="Date of purchase">
          <input name="spentOn" type="date" required defaultValue={today} max={today} />
        </Field>
        <Field label="Receipt photo" optional hint="Only you and the people who review reimbursements see it.">
          <input name="receipt" type="file" accept="image/jpeg,image/png" />
        </Field>
        <PayoutFields
          method={method}
          handle={handle}
          onMethod={(m) => {
            if (m === method) return;
            setMethod(m);
            setHandle(saved.data?.method === m ? (saved.data.handle ?? '') : '');
          }}
          onHandle={setHandle}
        />
        <label className="finance-check">
          <input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} />
          Save this for next time
        </label>
        {error && <ErrorMessage message={error} />}
        <footer className="modal-foot">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy}>{busy ? 'Sending…' : 'Send request'}</Button>
        </footer>
      </form>
    </Sheet>
  );
}
