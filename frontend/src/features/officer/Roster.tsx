import {useState, type FormEvent} from 'react';
import {Button} from '@/components/ui/button';
import {RosterImportPanel} from '@/features/officer/RosterImport';
import {api} from '@/lib/api';
import {useLiveQuery} from '@/lib/useLiveQuery';

/** Officer roster: add members, invitations, join requests, and deactivation. */
export function Roster() {
  const members =
    useLiveQuery<Array<{id: string; email: string; display_name: string; role: string; active: boolean}>>('/api/officer/roster');
  const requests = useLiveQuery<Array<{id: string; email: string; display_name: string}>>('/api/officer/join-requests');
  const invites =
    useLiveQuery<Array<{id: string; email: string | null; expires_at: string; uses: number; max_uses: number; revoked: boolean}>>(
      '/api/officer/invitations',
    );
  const [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false),
    [link, setLink] = useState(''),
    [search, setSearch] = useState('');
  async function action(path: string, body: unknown) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const r = await api.post<{token?: string}>(path, body);
      if (r.token) setLink(location.origin + '/join/' + r.token);
      setMessage('Saved.');
      members.refresh();
      requests.refresh();
      invites.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    void action('/api/officer/roster', {email: f.get('email'), name: f.get('name')});
  }
  function invite(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    void action('/api/officer/invitations', {
      email: f.get('email') || null,
      days: Number(f.get('days')),
      limit: Number(f.get('limit')),
    });
  }
  return (
    <>
      <RosterImportPanel onDone={members.refresh} />
      <section className="panel">
        <h2>Roster and invitations</h2>
        {(error || members.error || requests.error || invites.error) && (
          <p role="alert" className="notice error">
            {error || members.error || requests.error || invites.error}
          </p>
        )}
        {message && <p role="status">{message}</p>}
        <form className="event-form" onSubmit={add}>
          <h3 className="wide">Add a member</h3>
          <label>
            Name
            <input name="name" required maxLength={160} />
          </label>
          <label>
            Google email
            <input name="email" type="email" required maxLength={254} />
          </label>
          <Button disabled={busy}>Add member</Button>
        </form>
        <form className="event-form" onSubmit={invite}>
          <h3 className="wide">Create invitation</h3>
          <p className="wide muted">
            Enter an email for a single-use personal invitation with automatic approval. Leave it blank for a group link requiring
            officer approval. Copy the link now; it is only displayed once.
          </p>
          <label>
            Recipient email (optional)
            <input name="email" type="email" maxLength={254} />
          </label>
          <label>
            Expires in days
            <input name="days" type="number" min={1} max={30} defaultValue={7} required />
          </label>
          <label>
            Maximum group requests
            <input name="limit" type="number" min={1} max={500} defaultValue={50} required />
          </label>
          <Button disabled={busy}>Create invitation</Button>
        </form>
        {link && (
          <label>
            Invitation link
            <input readOnly value={link} onFocus={(e) => e.target.select()} />
          </label>
        )}
        <h3>Pending requests</h3>
        {requests.data?.length === 0 && <p>No pending requests.</p>}
        {requests.data?.map((r) => (
          <p key={r.id}>
            {r.display_name} — {r.email}{' '}
            <Button disabled={busy} onClick={() => void action('/api/officer/join-requests/' + r.id, {approve: true})}>
              Approve
            </Button>{' '}
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => void action('/api/officer/join-requests/' + r.id, {approve: false})}
            >
              Reject
            </Button>
          </p>
        ))}
        <h3>Invitations</h3>
        {invites.data?.map((i) => (
          <p key={i.id}>
            {i.email ?? 'Group invitation'} — {i.uses}/{i.max_uses} used — expires {new Date(i.expires_at).toLocaleString()}{' '}
            {i.revoked ? (
              'Revoked'
            ) : (
              <Button
                disabled={busy}
                variant="outline"
                onClick={() => void action('/api/officer/invitations/' + i.id + '/revoke', {})}
              >
                Revoke
              </Button>
            )}
          </p>
        ))}
        <h3>Members</h3>
        <label>
          Search roster
          <input value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <div className="table-wrap" tabIndex={0} role="region" aria-label="Scrollable table">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {members.data
                ?.filter((m) => (m.display_name + ' ' + m.email).toLowerCase().includes(search.toLowerCase()))
                .map((m) => (
                  <tr key={m.id}>
                    <td>{m.display_name}</td>
                    <td>{m.email}</td>
                    <td>{m.role}</td>
                    <td>
                      {m.active ? 'Active' : 'Inactive'}
                      {m.active && m.role === 'member' && (
                        <Button
                          variant="outline"
                          disabled={busy}
                          onClick={() => {
                            if (confirm('Deactivate ' + m.email + '? Attendance history will be preserved.'))
                              void action('/api/officer/roster/' + m.id + '/deactivate', {});
                          }}
                        >
                          Deactivate
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
