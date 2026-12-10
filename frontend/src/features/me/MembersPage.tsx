import {lazy, Suspense, useEffect, useMemo, useState} from 'react';
import {List, Map as MapIcon, Search, Users} from 'lucide-react';
import {Badge, EmptyState, PageHeader, Segmented, SkeletonRows} from '@/components/kit';
import {useLiveQuery,ONCE} from '@/lib/useLiveQuery';
import {Link, navigate} from '@/lib/router';
import {useStored} from '@/lib/stored';
import {ccLabel, MemberSummary, roleBadges, type DirectoryEntry, type MemberProfile} from '@/features/me/Profile';
import {ProfileView} from '@/features/me/ProfileView';
import {ProfileGlance} from '@/features/group/SemesterGlance';
import {accentStyle} from '@/features/me/accents';

/** Loaded only when someone opens the map, so the boundary data never slows the rest of the app. */
const AlumniMap = lazy(() => import('@/features/me/AlumniMap'));

/** "24 members · 9 alumni" */
function peopleCount(members: DirectoryEntry[]): string {
  const alumni = members.filter(m => m.alumnus).length;
  const current = members.length - alumni;
  return [current ? `${current} ${current === 1 ? 'member' : 'members'}` : '', alumni ? `${alumni} ${alumni === 1 ? 'alumnus' : 'alumni'}` : ''].filter(Boolean).join(' · ');
}

/** Member directory: search, filter by CC class, open a profile. */
export function MembersPage({selected}: {selected: string | null}) {
  const list = useLiveQuery<DirectoryEntry[]>('/api/members', ONCE);
  const [query, setQuery] = useState('');
  // Filters are remembered on this device (mobile-ux-plan item 13); the search text isn't, so an old search never
  // hides people by surprise.
  const [cc, setCc] = useStored<number | 'all'>('people.cc', 'all');
  const [position, setPosition] = useStored<string>('people.position', '');
  const [major, setMajor] = useStored<string>('people.major', '');
  const [group, setGroup] = useStored<'all' | 'members' | 'alumni'>('people.who', 'all');
  const [industry, setIndustry] = useStored<string>('people.industry', '');
  const [openTo, setOpenTo] = useStored<boolean>('people.open-to', false);
  // The map is part of the address (?view=map), so a refresh or Back keeps it.
  const [view, setView] = useState<'list' | 'map'>(() => (new URLSearchParams(window.location.search).get('view') === 'map' ? 'map' : 'list'));
  const showView = (v: 'list' | 'map') => {
    setView(v);
    navigate('/members' + (v === 'map' ? '?view=map' : ''), {replace: true, keepScroll: true});
  };
  const members = Array.isArray(list.data) ? list.data : [];
  const classes = useMemo(() => [...new Set(members.map(m => m.cc_year).filter((y): y is number => y !== null))].sort((a, b) => a - b), [members]);
  const positionsOf = (m: DirectoryEntry) => (m.positions ?? '').split(',').map(p => p.trim()).filter(Boolean);
  const positions = useMemo(() => [...new Set(members.flatMap(positionsOf))].sort(), [members]);
  const industries = useMemo(() => [...new Set(members.map(m => m.industry).filter((v): v is string => !!v))].sort(), [members]);
  const hasAlumni = members.some(m => m.alumnus);
  const majors = useMemo(() => [...new Set(members.map(m => m.major?.trim()).filter((v): v is string => !!v))].sort((a, b) => a.localeCompare(b)), [members]);
  // A remembered choice that no longer exists (a position nobody holds now, a class that graduated) is dropped.
  const loaded = members.length > 0;
  useEffect(() => {
    if (!loaded) return;
    if (cc !== 'all' && !classes.includes(cc)) setCc('all');
    if (position && position !== 'any' && !positions.includes(position)) setPosition('');
    if (major && !majors.includes(major)) setMajor('');
    if (industry && !industries.includes(industry)) setIndustry('');
  }, [loaded, classes, positions, majors, industries, cc, position, major, industry, setCc, setPosition, setMajor, setIndustry]);
  const needle = query.trim().toLocaleLowerCase();
  const shown = members.filter(m =>
    (cc === 'all' || m.cc_year === cc)
    && (!position || (position === 'any' ? positionsOf(m).length > 0 || m.role === 'officer' : positionsOf(m).includes(position)))
    && (!major || m.major?.trim() === major)
    && (group === 'all' || (group === 'alumni') === !!m.alumnus)
    && (!industry || m.industry === industry)
    && (!openTo || !!m.mentoring || !!m.career_questions)
    && (m.display_name + ' ' + (m.major ?? '') + ' ' + (m.positions ?? '') + ' ' + (m.employer ?? '') + ' ' + (m.job_title ?? '') + ' ' + (m.metro_name ?? '')).toLocaleLowerCase().includes(needle));
  const filtered = needle !== '' || cc !== 'all' || position !== '' || major !== '' || group !== 'all' || industry !== '' || openTo;

  if (selected) return <MemberDetail id={selected}/>;

  return (
    <>
      <PageHeader title="People" description={members.length ? peopleCount(members) : 'Everyone on the roster.'} back={{to: '/me', label: 'Me'}}/>
      {list.error && <p className="notice error" role="alert">{list.error}</p>}
      <section className="panel">
        <label className="search-label"><Search size={16} aria-hidden="true"/><span className="sr-only">Search members</span>
          <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search by name, major, position, employer or city"/>
        </label>
        {hasAlumni && (
          <div className="view-switch">
            <Segmented
              label="Show"
              value={view}
              onChange={(v) => showView(v as 'list' | 'map')}
              options={[{value: 'list', label: 'List', Icon: List}, {value: 'map', label: 'Alumni map', Icon: MapIcon}]}
            />
          </div>
        )}
        {(positions.length > 0 || majors.length > 0 || hasAlumni) && (
          <div className="filter-row people-filters">
            {hasAlumni && view === 'list' && (
              <label>
                Who
                <select value={group} onChange={e => setGroup(e.target.value as typeof group)}>
                  <option value="all">Everyone</option>
                  <option value="members">Current members</option>
                  <option value="alumni">Alumni</option>
                </select>
              </label>
            )}
            {industries.length > 0 && (
              <label>
                Industry
                <select value={industry} onChange={e => setIndustry(e.target.value)}>
                  <option value="">Any industry</option>
                  {industries.map(i => <option key={i} value={i}>{i}</option>)}
                </select>
              </label>
            )}
            {positions.length > 0 && view === 'list' && (
              <label>
                Position
                <select value={position} onChange={e => setPosition(e.target.value)}>
                  <option value="">Everyone</option>
                  <option value="any">Any officer position</option>
                  {positions.map(p => <option key={p} value={p}>{p}</option>)}
                </select>
              </label>
            )}
            {majors.length > 0 && view === 'list' && (
              <label>
                Major
                <select value={major} onChange={e => setMajor(e.target.value)}>
                  <option value="">Any major</option>
                  {majors.map(m => <option key={m} value={m}>{m}</option>)}
                </select>
              </label>
            )}
            {view === 'list' && members.some(m => m.mentoring || m.career_questions) && (
              <label className="checkbox-label">
                <input type="checkbox" checked={openTo} onChange={e => setOpenTo(e.target.checked)}/>
                Open to mentoring or career questions
              </label>
            )}
          </div>
        )}
        {view === 'map' && hasAlumni && (
          <Suspense fallback={<SkeletonRows count={3} label="Loading the alumni map"/>}>
            <AlumniMap industry={industry}/>
          </Suspense>
        )}
        {classes.length > 0 && view === 'list' && (
          <div className="chip-row" role="group" aria-label="Filter by CC class">
            <button type="button" className={cc === 'all' ? 'chip active' : 'chip'} aria-pressed={cc === 'all'} onClick={() => setCc('all')}>All</button>
            {classes.map(y => (
              <button key={y} type="button" className={cc === y ? 'chip active' : 'chip'} aria-pressed={cc === y} onClick={() => setCc(y)}>{ccLabel(y)}</button>
            ))}
          </div>
        )}
        {!list.data && !list.error && <SkeletonRows count={5} label="Loading members"/>}
        {view === 'list' && list.data && filtered && (
          <p className="muted small" role="status">
            {shown.length} {shown.length === 1 ? 'person' : 'people'} match.{' '}
            <button type="button" className="link-button" onClick={() => { setQuery(''); setCc('all'); setPosition(''); setMajor(''); setGroup('all'); setIndustry(''); setOpenTo(false); }}>Clear filters</button>
          </p>
        )}
        {view === 'list' && list.data && shown.length === 0 && (
          <EmptyState icon={Users} title={members.length === 0 ? 'No members yet' : 'No members match'}>
            {members.length === 0 ? 'Members appear here once officers add them to the roster.' : 'Try a different name, or clear a filter.'}
          </EmptyState>
        )}
        {view === 'list' && <ul className="member-list">
          {shown.map(m => (
            <li key={m.id}>
              <Link className="member-row accented" style={accentStyle(m.accent)} to={'/members/' + m.id}>
                <MemberSummary member={m}/>
                <PeopleBadges member={m}/>
              </Link>
            </li>
          ))}
        </ul>}
      </section>
    </>
  );
}

/** A People card's role badges: positions, group and CC class, the same as on the profile. Part of the link's name. */
function PeopleBadges({member}: {member: DirectoryEntry}) {
  const badges = roleBadges(member);
  if (badges.length === 0) return null;
  return (
    <span className="role-chips">
      {badges.map((b) => <Badge key={b.label} tone={b.tone}>{b.label}</Badge>)}
    </span>
  );
}

function MemberDetail({id}: {id: string}) {
  const profile = useLiveQuery<MemberProfile>('/api/members/' + id, ONCE);
  return (
    <>
      <PageHeader title="Member profile" back={{to: '/members', label: 'All members'}}/>
      {profile.error && <p className="notice error" role="alert">{profile.error}</p>}
      {!profile.data && !profile.error && <SkeletonRows count={2} label="Loading profile"/>}
      {profile.data && (
        <section className="panel" aria-label={profile.data.display_name}>
          <ProfileView profile={profile.data}/>
          <ProfileGlance member={id} name={profile.data.display_name} self={!!profile.data.self}/>
        </section>
      )}
    </>
  );
}
