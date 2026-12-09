import {useSession} from '@/app/session';
import {useState, type FormEvent} from 'react';
import {Link2, UserPlus} from 'lucide-react';
import {ErrorMessage} from '@/components/ErrorMessage';
import {Sheet} from '@/components/Dialog';
import {useConfirm, useToast} from '@/components/feedback';
import {Badge, DataTable, Field, Section, SkeletonRows} from '@/components/kit';
import {Button} from '@/components/ui/button';
import {officerPaths, type Invitation, type InvitationLink, type JoinRequest, type RosterMember} from '@/features/officer/api';
import {RosterImportPanel} from '@/features/officer/RosterImport';
import {GraduatesSection} from '@/features/officer/Graduates';
import {api} from '@/lib/api';
import {addDays, calendarDay, formatTime, todayCentral} from '@/lib/format';
import {ACTIVE, CALM, useLiveQuery} from '@/lib/useLiveQuery';

type Panel = 'add' | 'invite' | null;

/** Officer roster: who can sign in, join requests, invitations, and deactivation. Sign-in alone is never membership. */
export function Roster() {
  const {perms} = useSession();
  const manage = perms.can('roster');
  const members = useLiveQuery<RosterMember[]>(officerPaths.roster, CALM);
  const requests = useLiveQuery<JoinRequest[]>(officerPaths.joinRequests, ACTIVE);
  const invites = useLiveQuery<Invitation[]>(officerPaths.invitations, CALM);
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

  /** Puts the link on screen, then tries the clipboard (phones can refuse after a network call; the field stays). */
  async function showLink(result: InvitationLink | null, copiedMessage: string) {
    if (!result) return;
    const url = location.origin + result.path;
    setLink(url);
    try {
      await navigator.clipboard.writeText(url);
      toast.success(copiedMessage);
    } catch {
      toast.success('Link ready below. Select it to copy it.');
    }
  }

  async function copy(i: Invitation) {
    await showLink(await act<InvitationLink>(`/api/officer/invitations/${i.id}/link`, {}, 'Link ready'), 'Link copied');
  }

  async function replace(i: Invitation) {
    const yes = await confirm({
      title: 'Replace this invitation link?',
      body:
        i.link_kind === 'legacy'
          ? "This link was shown only once, so it can't be copied again. Replacing it gives a new link you can copy any time; the old link stops working right away."
          : 'The current link stops working right away. Anyone who has it will need the new one. People who already joined are not affected.',
      confirmLabel: 'Replace link',
      tone: 'danger',
    });
    if (yes) await showLink(await act<InvitationLink>(`/api/officer/invitations/${i.id}/replace`, {}, 'New link ready'), 'New link copied');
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
                  <Button variant="secondary" disabled={busy} onClick={() => void act('/api/officer/join-requests/' + r.id, {approve: false}, `Rejected: ${r.display_name}`)}>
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
            <Button variant="secondary" disabled={!manage} onClick={() => setPanel('invite')}>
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
                      <Button variant="secondary" disabled={busy} onClick={() => void deactivate(m)}>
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
        <p className="muted small">
          A personal invitation (with an email) adds that person automatically and lasts 14 days. A group link lets people ask to join until
          its end date; an officer approves each one, and only approved members count toward its limit.
        </p>
        {link && (
          <div className="invite-link">
            <Field label="Invitation link" hint="You can copy it again any time from the list below.">
              <input readOnly value={link} onFocus={(e) => e.target.select()} />
            </Field>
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
          </div>
        )}
        <DataTable
          label="Invitations"
          rows={invitations}
          rowKey={(i) => i.id}
          empty={<p className="muted">No invitations yet.</p>}
          columns={[
            {header: 'For', primary: true, cell: (i) => i.email ?? 'Group link'},
            {
              header: 'Joined',
              cell: (i) =>
                i.kind === 'personal'
                  ? i.uses > 0 ? 'Joined' : 'Not yet'
                  : `${i.uses} of ${i.max_uses}${i.pending > 0 ? ` · ${i.pending} waiting` : ''}`,
            },
            {header: 'Works until', cell: (i) => formatTime(i.expires_at)},
            {header: 'Status', cell: (i) => <InvitationState invitation={i} />},
            {header: 'Created by', cell: (i) => i.created_by_name ?? '—'},
            {
              header: 'Actions',
              actions: true,
              cell: (i) =>
                manage && i.state === 'active' ? (
                  <div className="button-row">
                    {i.link_kind === 'signed' && (
                      <Button variant="secondary" disabled={busy} aria-label={`Copy link: ${i.email ?? 'group link'}`} onClick={() => void copy(i)}>
                        Copy link
                      </Button>
                    )}
                    <Button variant="secondary" disabled={busy} aria-label={`Replace link: ${i.email ?? 'group link'}`} onClick={() => void replace(i)}>
                      Replace link
                    </Button>
                    <Button variant="quiet" disabled={busy} aria-label={`Revoke: ${i.email ?? 'group link'}`} onClick={() => void revoke(i)}>
                      Revoke
                    </Button>
                  </div>
                ) : null,
            },
          ]}
        />
      </Section>

      <GraduatesSection />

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
            const result = await act<InvitationLink>('/api/officer/invitations', body, 'Invitation created');
            if (result) {
              setLink(location.origin + result.path);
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
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy}>Add member</Button>
        </footer>
      </form>
    </Sheet>
  );
}

function InviteSheet({busy, onClose, onSubmit}: {busy: boolean; onClose: () => void; onSubmit: (body: {email: string | null; endsOn: string | null; limit: number; asAlumnus?: boolean}) => void}) {
  const [email, setEmail] = useState('');
  const [asAlumnus, setAsAlumnus] = useState(false);
  const today = todayCentral();
  const personal = email.trim() !== '';
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    onSubmit(personal ? {email: email.trim(), endsOn: null, limit: 1, asAlumnus} : {email: null, endsOn: String(f.get('endsOn')), limit: Number(f.get('limit'))});
  }
  return (
    <Sheet open onClose={onClose} title="Create invitation" description="You can copy the link again later from the Invitations list.">
      <form className="form-stack" onSubmit={submit}>
        <Field label="Recipient email" optional hint="With an email: one person, added automatically, works for 14 days. Blank: a group link, and an officer approves each request.">
          <input name="email" type="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />
        </Field>
        {personal ? (
          <>
            <p className="muted small">This invitation works until {calendarDay(addDays(today, 14), {month: 'long', day: 'numeric'})}.</p>
            <label className="checkbox-label">
              <input type="checkbox" checked={asAlumnus} onChange={(e) => setAsAlumnus(e.target.checked)} />
              Invite as an alumnus (directory, map and their own profile only)
            </label>
          </>
        ) : (
          <>
            <Field label="Link works until" hint="The last day people can use it (Central Time). You can revoke it sooner.">
              <input name="endsOn" type="date" min={addDays(today, 1)} max={addDays(today, 180)} defaultValue={addDays(today, 14)} required />
            </Field>
            <Field label="Member limit" hint="Only approved members count. Declined requests don't use it up.">
              <input name="limit" type="number" min={1} max={500} defaultValue={50} required />
            </Field>
          </>
        )}
        <footer className="modal-foot">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy}>Create invitation</Button>
        </footer>
      </form>
    </Sheet>
  );
}

function InvitationState({invitation: i}: {invitation: Invitation}) {
  if (i.state === 'revoked') return <Badge tone="neutral">Revoked</Badge>;
  if (i.state === 'expired') return <Badge tone="neutral">Expired</Badge>;
  if (i.state === 'exhausted') return <Badge tone="neutral">{i.kind === 'personal' ? 'Used' : 'Full'}</Badge>;
  return (
    <>
      <Badge tone="success">Active</Badge>
      {i.link_kind === 'legacy' && <span className="muted small"> Shown once: replace it to copy</span>}
    </>
  );
}
