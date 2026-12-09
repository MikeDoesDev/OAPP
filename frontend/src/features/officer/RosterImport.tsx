import {useState} from 'react';
import {Upload} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {api} from '@/lib/api';

type Line = {line: number; name: string | null; email: string | null; note?: string};
type Result = {dryRun: boolean; toAdd: Line[]; alreadyOnRoster: Line[]; problems: Line[]; added: number};

/** Officer bulk import: paste from Google Sheets (or "Name, email" lines), preview, then add everyone at once. */
export function RosterImportPanel({onDone}: {onDone: () => void}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [preview, setPreview] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function run(dryRun: boolean) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await api.post<Result>('/api/officer/roster/import', {text, dryRun});
      if (dryRun) {
        setPreview(result);
      } else {
        setMessage(`Added ${result.added} ${result.added === 1 ? 'member' : 'members'} to the roster.`);
        setPreview(null);
        setText('');
        onDone();
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel" aria-labelledby="roster-import">
      <div className="section-heading">
        <div>
          <h2 id="roster-import">Import members</h2>
          <p className="muted small">Paste names and emails from a spreadsheet to add many members at once. Everyone is added as a member.</p>
        </div>
        {!open && <Button variant="secondary" onClick={() => setOpen(true)}><Upload size={17}/>Import from a spreadsheet</Button>}
      </div>
      {open && (
        <>
          <label className="stacked-label">Paste rows (Name and Email columns, or one "Name, email" per line)
            <textarea rows={8} value={text} onChange={e => { setText(e.target.value); setPreview(null); }}
              placeholder={'Name\tEmail\nBen Hardy\tben@tamu.edu\nCole Acker\tcole@tamu.edu'} spellCheck={false}/>
          </label>
          <div className="profile-actions">
            <Button variant="secondary" disabled={busy || !text.trim()} onClick={() => void run(true)}>Preview</Button>
            {preview && preview.toAdd.length > 0 && (
              <Button disabled={busy} onClick={() => void run(false)}>Add {preview.toAdd.length} {preview.toAdd.length === 1 ? 'member' : 'members'}</Button>
            )}
            <Button variant="quiet" onClick={() => { setOpen(false); setPreview(null); }}>Close</Button>
          </div>
        </>
      )}
      {error && <p className="notice error" role="alert">{error}</p>}
      {message && <p className="notice success" role="status">{message}</p>}
      {preview && (
        <div className="import-preview" aria-live="polite">
          <p><strong>{preview.toAdd.length}</strong> to add · <strong>{preview.alreadyOnRoster.length}</strong> already on the roster · <strong>{preview.problems.length}</strong> with problems</p>
          {preview.toAdd.length > 0 && <ImportList title="Will be added" rows={preview.toAdd}/>}
          {preview.problems.length > 0 && <ImportList title="Fix these lines and preview again" rows={preview.problems} showNote/>}
          {preview.alreadyOnRoster.length > 0 && <ImportList title="Already on the roster (skipped)" rows={preview.alreadyOnRoster}/>}
        </div>
      )}
    </section>
  );
}

function ImportList({title, rows, showNote = false}: {title: string; rows: Line[]; showNote?: boolean}) {
  return (
    <details open={showNote}>
      <summary>{title} ({rows.length})</summary>
      <div className="table-wrap" tabIndex={0} role="region" aria-label={title}>
        <table>
          <thead><tr><th>Line</th><th>Name</th><th>Email</th>{showNote && <th>Problem</th>}</tr></thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.line + (r.email ?? '')}><td>{r.line}</td><td>{r.name ?? '—'}</td><td>{r.email ?? '—'}</td>{showNote && <td>{r.note}</td>}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
