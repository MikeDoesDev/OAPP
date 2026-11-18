import {useSession} from '@/app/session';
import {useState, type FormEvent} from 'react';
import {Link2, UserPlus} from 'lucide-react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {Sheet} from '@/components/Dialog';
import {useConfirm, useToast} from '@/components/feedback';
import {Badge, DataTable, Field, Section, SkeletonRows} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {officerPaths, type Invitation, type JoinRequest, type RosterMember} from '@/features/officer/api';
import {RosterImportPanel} from '@/features/officer/RosterImport';
import {api} from '@/lib/api';
import {formatTime} from '@/lib/format';
import {useLiveQuery} from '@/lib/useLiveQuery';

type Panel = 'add' | 'invite' | null;

/** Officer roster: who can sign in, join requests, invitations, and deactivation. Sign-in alone is never membership. */
export function Roster() {
  const {perms} = useSession();
  const manage = perms.can('roster');
  const members = useLiveQuery<RosterMember[]>(officerPaths.roster);
  const requests = useLiveQuery<JoinRequest[]>(officerPaths.joinRequests);
  const invites = useLiveQuery<Invitation[]>(officerPaths.invitations);
  const confirm = useConfirm();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [link, setLink] = useState('');
  const [search, setSearch] = useState('');

  const loadError = members.error || requests.error || invites.error;
  const all = Array.isArray(members.data) ? members.data : [];
  const shown = all.filter((m) => (m.display_name + ' ' + m.email).toLowerCase().includes(search.trim().toLowerCase()));
  const pending = Array.isArray(requests.data) ? requests.data : [];
  const invitations = Array.isArray(invites.data) ? invites.data : [];
  const activeCount = all.filter((m) => m.active).length;

  function refreshAll() {
    members.refresh();
    requests.refresh();
    invites.refresh();
  }

  /** Runs a roster change and reports it. Returns the server's answer, or null after showing the error. */
  async function act<T>(path: string, body: unknown, success: string): Promise<T | null> {
    setBusy(true);
    try {
      const result = await api.post<T>(path, body);
      toast.success(success);
      refreshAll();
      return result;
    } catch (e) {
      toast.error((e as Error).message);
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function deactivate(m: RosterMember) {
    const yes = await confirm({
      title: `Deactivate ${m.display_name}?`,
      body: `${m.email} will no longer be able to sign in or check in. Their attendance history and points are preserved.`,
      confirmLabel: 'Deactivate',
      tone: 'danger',
    });
    if (yes) await act(`/api/officer/roster/${m.id}/deactivate`, {}, 'Deactivated');
  }

  async function revoke(i: Invitation) {
    const yes = await confirm({
      title: 'Revoke this invitation?',
      body: 'The link stops working immediately. People who already joined are not affected.',
      confirmLabel: 'Revoke',
      tone: 'danger',
    });
    if (yes) await act(`/api/officer/invitations/${i.id}/revoke`, {}, 'Revoked');
  }

  return (
    <>
      {loadError && <ErrorMessage message={loadError} />}

      {pending.length > 0 && (
        <Section title="Requests to join" action={<Badge tone="warning">{pending.length} waiting</Badge>}>
          <p className="muted small">These people used a group invitation link. Approve only names you recognize.</p>
          <ul className="entry-log queue">
            {pending.map((r) => (
              <li key={r.id}>
                <div className="request-head">
                  <strong>{r.display_name}</strong>
                  <span className="muted small">{r.email}</span>
                </div>
                <div className="button-row decision-row">
                  <Button disabled={busy || !manage} onClick={() => void act('/api/officer/join-requests/' + r.id, {approve: true}, `Approved: ${r.display_name}`)}>
                    Approve
                  </Button>
                  <Button variant="outline" disabled={busy} onClick={() => void act('/api/officer/join-requests/' + r.id, {approve: false}, `Rejected: ${r.display_name}`)}>
                    Reject
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <section className="panel" aria-labelledby="roster-members">
        <div className="section-heading">
          <h2 id="roster-members">Members</h2>
          {!manage && <p className="muted small">Your position doesn't include managing the roster.</p>}
          <div className="button-row">
            <Button disabled={!manage} onClick={() => setPanel('add')}>
              <UserPlus size={17} aria-hidden="true" />
              Add member
            </Button>
            <Button variant="outline" disabled={!manage} onClick={() => setPanel('invite')}>
              <Link2 size={17} aria-hidden="true" />
              Create invitation
            </Button>
          </div>
        </div>
        <div className="filter-row">
          <label>
            Search roster
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name or email" />
          </label>
        </div>
        {!members.data && !members.error && <SkeletonRows count={4} label="Loading roster" />}
        {members.data && (
          <>
            <p className="muted small result-count" aria-live="polite">
              {search.trim() ? `${shown.length} of ${all.length} people` : `${activeCount} active of ${all.length} on the roster`}
            </p>
            <DataTable
              label="Roster"
              rows={shown}
              rowKey={(m) => m.id}
              empty={<p className="muted">{all.length === 0 ? 'No one is on the roster yet. Add a member or import a spreadsheet.' : 'No one matches that search.'}</p>}
              columns={[
                {header: 'Name', primary: true, cell: (m) => m.display_name},
                {header: 'Email', cell: (m) => <span className="break">{m.email}</span>},
                {header: 'Role', cell: (m) => <Badge tone={m.role === 'officer' ? 'brand' : 'neutral'}>{m.role === 'officer' ? 'Officer' : 'Member'}</Badge>},
                {header: 'Status', cell: (m) => <Badge tone={m.active ? 'success' : 'neutral'}>{m.active ? 'Active' : 'Inactive'}</Badge>},
                {
                  header: 'Actions',
                  actions: true,
                  cell: (m) =>
                    manage && m.active && m.role === 'member' ? (
                      <Button variant="outline" disabled={busy} onClick={() => void deactivate(m)}>
                        Deactivate
                      </Button>
                    ) : null,
                },
              ]}
            />
          </>
        )}
      </section>

      {manage && <RosterImportPanel onDone={members.refresh} />}

      <Section title="Invitations">
        <p className="muted small">A personal invitation (with an email) adds that person automatically. A group link lets people request to join, and an officer approves each one.</p>
        {link && (
          <div className="invite-link">
            <Field label="New invitation link" hint="Copy it now. For security it is shown only once.">
              <input readOnly value={link} onFocus={(e) => e.target.select()} />
            </Field>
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
          </div>
        )}
        <DataTable
          label="Invitations"
          rows={invitations}
          rowKey={(i) => i.id}
          empty={<p className="muted">No invitations yet.</p>}
          columns={[
            {header: 'For', primary: true, cell: (i) => i.email ?? 'Group invitation'},
            {header: 'Used', cell: (i) => `${i.uses} of ${i.max_uses}`},
            {header: 'Expires', cell: (i) => formatTime(i.expires_at)},
            {
              header: 'Status',
              cell: (i) => {
                const expired = new Date(i.expires_at) < new Date();
                return <Badge tone={i.revoked || expired ? 'neutral' : 'success'}>{i.revoked ? 'Revoked' : expired ? 'Expired' : 'Active'}</Badge>;
              },
            },
            {
              header: 'Actions',
              actions: true,
              cell: (i) =>
                !i.revoked && new Date(i.expires_at) >= new Date() ? (
                  <Button variant="outline" disabled={busy} onClick={() => void revoke(i)}>
                    Revoke
                  </Button>
                ) : null,
            },
          ]}
        />
      </Section>

      {panel === 'add' && (
        <AddMemberSheet
          busy={busy}
          onClose={() => setPanel(null)}
          onSubmit={async (name, email) => {
            if (await act('/api/officer/roster', {name, email}, `Added ${name}`)) setPanel(null);
          }}
        />
      )}
      {panel === 'invite' && (
        <InviteSheet
          busy={busy}
          onClose={() => setPanel(null)}
          onSubmit={async (body) => {
            const result = await act<{token?: string}>('/api/officer/invitations', body, 'Invitation created');
            if (result) {
              if (result.token) setLink(location.origin + '/join/' + result.token);
              setPanel(null);
            }
          }}
        />
      )}
    </>
  );
}

function AddMemberSheet({busy, onClose, onSubmit}: {busy: boolean; onClose: () => void; onSubmit: (name: string, email: string) => void}) {
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    onSubmit(String(f.get('name')).trim(), String(f.get('email')).trim());
  }
  return (
    <Sheet open onClose={onClose} title="Add a member" description="They can sign in right away with this Google account. Everyone is added as a member.">
      <form className="form-stack" onSubmit={submit}>
        <Field label="Name">
          <input name="name" required maxLength={160} autoComplete="off" />
        </Field>
        <Field label="Google email" hint="The address they use to sign in with Google.">
          <input name="email" type="email" required maxLength={254} autoComplete="off" />
        </Field>
        <footer className="modal-foot">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy}>Add member</Button>
        </footer>
      </form>
    </Sheet>
  );
}

function InviteSheet({busy, onClose, onSubmit}: {busy: boolean; onClose: () => void; onSubmit: (body: {email: string | null; days: number; limit: number}) => void}) {
  const [email, setEmail] = useState('');
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    onSubmit({email: email.trim() || null, days: Number(f.get('days')), limit: email.trim() ? 1 : Number(f.get('limit'))});
  }
  return (
    <Sheet open onClose={onClose} title="Create invitation" description="The link is displayed once after you create it.">
      <form className="form-stack" onSubmit={submit}>
        <Field label="Recipient email" optional hint="With an email: a single-use invitation with automatic approval. Blank: a group link, and an officer approves each request.">
          <input name="email" type="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />
        </Field>
        <Field label="Expires in days">
          <input name="days" type="number" min={1} max={30} defaultValue={7} required />
        </Field>
        {!email.trim() && (
          <Field label="Maximum group requests">
            <input name="limit" type="number" min={1} max={500} defaultValue={50} required />
          </Field>
        )}
        <footer className="modal-foot">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy}>Create invitation</Button>
        </footer>
      </form>
    </Sheet>
  );
}
