import {Field} from '@/components/kit';
import type {PayoutMethod} from '@/features/finance/api';

const METHODS: Array<[PayoutMethod, string]> = [['VENMO', 'Venmo'], ['ZELLE', 'Zelle']];

/** Venmo or Zelle, and where to send it. Controlled; the server normalizes and checks (Payouts.normalize). */
export function PayoutFields({method, handle, onMethod, onHandle}: {
  method: PayoutMethod;
  handle: string;
  onMethod: (m: PayoutMethod) => void;
  onHandle: (h: string) => void;
}) {
  return (
    <>
      <fieldset className="kind-picker payout-picker">
        <legend>Pay me by</legend>
        {METHODS.map(([value, label]) => (
          <label key={value} className={method === value ? 'kind-option selected' : 'kind-option'}>
            <input type="radio" name="payoutMethod" value={value} checked={method === value} onChange={() => onMethod(value)} />
            <strong>{label}</strong>
          </label>
        ))}
      </fieldset>
      {method === 'VENMO' ? (
        <Field label="Venmo username" hint="With or without the @.">
          <input value={handle} onChange={(e) => onHandle(e.target.value)} required maxLength={31} autoComplete="off" autoCapitalize="off" spellCheck={false} />
        </Field>
      ) : (
        <Field label="Zelle phone or email" hint="The one your bank uses for Zelle.">
          <input value={handle} onChange={(e) => onHandle(e.target.value)} required maxLength={254} autoComplete="off" autoCapitalize="off" spellCheck={false} />
        </Field>
      )}
    </>
  );
}
