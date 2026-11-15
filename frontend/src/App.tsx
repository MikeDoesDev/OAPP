import {Leadership} from './Leadership';
import {Join} from './Roster';
import {useEffect,useState,type FormEvent} from 'react';
import {CalendarDays,Check,ChevronRight,ClipboardList,LogOut,Moon,Plus,ShieldCheck,Sun,UserCog,UserRound,Users,Contact,type LucideIcon} from 'lucide-react';
import {TabBar,type Tab} from './TabBar';
import {InstallHint} from './InstallHint';
import {PaceBadge,PaceBar,PaceDetail,shortDay,type Standing} from './Pace';
import {useTheme} from './theme';
import {MePage} from './Me';
import {EventsPage} from './Events';
import {PointRequestPanel} from './PointRequests';
import {MembersPage} from './Profile';
import {Button} from './components/ui/button';
import {api,ApiError} from './api';
import {OfficerPortal,ChangeHistory} from './OfficerPortal';
import {useLiveQuery} from './useLiveQuery';
type Member={id:string;displayName:string;role:'member'|'officer'};
type Semester={id:string;name:string};
type EventRecord={id:string;title:string;category:string;points:number;opens_at:string;closes_at:string;closed:boolean;password_required?:boolean};
type Progress={categories:Record<string,Standing>;semester?:{startsOn:string|null;endsOn:string|null};eligibility:string};
type History={id:string;title:string;category:string;awarded_points:number;recorded_at:string;revoked:boolean;source:string;reason?:string};
type Page='progress'|'events'|'history'|'officer'|'group'|'members'|'me';
const formatTime=(value:string)=>new Intl.DateTimeFormat('en-US',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Chicago'}).format(new Date(value));
function ErrorMessage({message}:{message:string}) {return <p className="notice error" role="alert">{message}</p>}
function ThemeToggle(){
 const [,setTheme,resolved]=useTheme();const dark=resolved==='dark';
 return <Button variant="ghost" className="theme-toggle icon-button" aria-label={dark?'Light mode':'Dark mode'} title={dark?'Light mode':'Dark mode'} onClick={()=>setTheme(dark?'light':'dark')}>{dark?<Sun size={19} aria-hidden="true"/>:<Moon size={19} aria-hidden="true"/>}</Button>;
}
export function App(){
 const joinToken=location.pathname.startsWith("/join/")?location.pathname.split("/")[2]:null;
 return joinToken?<Join token={joinToken}/>:<MemberApp/>;
}
function MemberApp(){
 const [member,setMember]=useState<Member|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const [semesters,setSemesters]=useState<Semester[]>([]),[semester,setSemester]=useState(''),[page,setPage]=useState<Page>('progress');
 const navigation:Array<[Page,string,LucideIcon]>=[['progress','My progress',ShieldCheck],['events','Events',CalendarDays],['history','My attendance',ClipboardList],['group','My Group',Users],['members','Members',Contact],['me','Me',UserRound]];
 const token=window.location.pathname.startsWith('/check-in/')?window.location.pathname.split('/')[2]:null;
 useEffect(()=>{let live=true; Promise.all([api.get<Member>('/api/me'),api.get<Semester[]>('/api/semesters')]).then(([m,s])=>{if(live){setMember(m);setSemesters(s);setSemester(s[0]?.id??'')}}).catch(e=>{if(live&&!(e instanceof ApiError&&e.status===401))setError(e.message)}).finally(()=>{if(live)setLoading(false)});return()=>{live=false}},[]);
 const tabs:Tab<Page>[]=[{id:'progress',label:'Progress',name:'My progress',Icon:ShieldCheck},{id:'events',label:'Events',name:'Events',Icon:CalendarDays},{id:'group',label:'Group',name:'My Group',Icon:Users},...(member?.role==='officer'?[{id:'officer' as Page,label:'Officer',name:'Officer Portal',Icon:UserCog}]:[]),{id:'me',label:'Me',name:'Me',Icon:UserRound}];
 async function logout(){try{await api.post('/logout',{});window.location.assign('/')}catch(e){setError((e as Error).message)}}
 if(loading)return <main className="entry"><p role="status">Loading your membership…</p></main>;
 if(!member)return <main className="entry"><ThemeToggle/><div className="entry-card"><img className="brand-mark" src="/oa-mark.png" width={46} height={46} alt="One Army"/><p className="eyebrow">One Army · Texas Aggie Men United</p><h1>Your attendance.<br/>Your progress.</h1><p>One place to check in, track your points, and see what’s left this semester.</p>{error&&<ErrorMessage message={error}/>}<Button asChild><a href={'/sign-in'+(token?'?next='+encodeURIComponent('/check-in/'+token):'')}>Continue with Google <ChevronRight size={18}/></a></Button><p className="muted small">Use the Google account on your organization’s roster.</p></div></main>;
 return <div className="app-shell"><aside className="sidebar"><a className="brand" href="/"><img className="brand-mark" src="/oa-mark.png" width={46} height={46} alt=""/><span>One Army<br/><strong>Points</strong></span></a><nav aria-label="Main navigation">{navigation.map(([id,label,Icon])=><button key={id} className={page===id&&!token?'nav-link active':'nav-link'} onClick={()=>{if(token)window.location.assign('/');else setPage(id as Page)}} aria-current={page===id&&!token?'page':undefined}><Icon size={19}/>{label}</button>)}</nav>{member.role==='officer'&&<nav className="officer-navigation" aria-label="Officer navigation"><button className={page==='officer'?'nav-link active':'nav-link'} onClick={()=>{if(token)window.location.assign('/');else setPage('officer')}} aria-current={page==='officer'?'page':undefined}><Users size={19}/>Officer Portal</button></nav>}<div className="sidebar-footer"><p><strong>{member.displayName}</strong><span className="muted">{member.role==='officer'?'Officer account':'Member account'}</span></p><Button variant="ghost" onClick={logout}><LogOut size={17}/>Sign out</Button></div></aside>
 <main className="main"><header className="topbar"><label className="semester-label"><span className="semester-word">Semester</span><select value={semester} onChange={e=>setSemester(e.target.value)}>{semesters.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label><ThemeToggle/><Button className="mobile-signout" variant="ghost" onClick={logout}><LogOut size={17}/>Sign out</Button></header>{error&&<ErrorMessage message={error}/>}{!token&&page==='progress'&&<InstallHint/>}{token?<CheckIn token={token}/>:page==='me'?<MePage semester={semester||null} semesterName={semesters.find(s=>s.id===semester)?.name} onSignOut={logout} onOpenMembers={()=>{setPage('members');window.scrollTo(0,0)}}/>:page==='members'?<MembersPage/>:!semester?<section className="panel"><h1>No semester configured</h1><p>An officer needs to set up the current semester before attendance can be tracked.</p></section>:page==='events'?<EventsPage semester={semester} openHistory={()=>{setPage('history');window.scrollTo(0,0)}}/>:page==='group'?<Leadership key={semester} semester={semester}/>:page==='progress'?<ProgressPage semester={semester} name={member.displayName}/>:page==='history'?<HistoryPage semester={semester}/>:member.role==='officer'?<OfficerPortal key={semester} semester={semester}/>:<ProgressPage semester={semester} name={member.displayName}/>}<footer className="page-footer">Times shown in Central Time. Attendance credit is confirmed by the server.</footer></main><TabBar tabs={tabs} active={token?null:page==='history'?'events':page==='members'?'me':page} onSelect={id=>{if(token)window.location.assign('/');else{setPage(id);window.scrollTo(0,0)}}}/></div>;
}
function ProgressPage({semester,name}:{semester:string;name:string}){
 const {data,error}=useLiveQuery<Progress>('/api/me/progress?semesterId='+semester);
 const daysLeft=data?Object.values(data.categories)[0]?.pace?.daysLeft:undefined;
 return <>
  <section className="scoreboard" aria-labelledby="progress-title">
   <div className="scoreboard-head">
    <h1 id="progress-title">Keep showing up, {name.split(' ')[0]}.</h1>
    {data?.semester?.endsOn
     ?<p className="semester-due"><CalendarDays size={16} aria-hidden="true"/>Semester ends {shortDay(data.semester.endsOn)}{daysLeft===undefined?'':daysLeft===0?' · last day':` · ${daysLeft} ${daysLeft===1?'day':'days'} left`}</p>
     :<p className="semester-due">Every event moves you closer.</p>}
   </div>
   {!data?<p role="status" className="scoreboard-loading">Loading your points…</p>:
    <div className="progress-grid" aria-label="Category progress">
     {['Service','Brotherhood','Leadership'].map(category=>{const p=data.categories[category];if(!p)return null;return(
      <article className={'progress-card'+(p.remaining===0?' complete':'')} key={category}>
       <div className="card-top"><h2>{category}</h2>{p.remaining===0?<span className="status success"><Check size={14} aria-hidden="true"/>Complete</span>:<PaceBadge pace={p.pace}/>}</div>
       <div className="point-number">{p.earned}<span>of {p.required} points</span></div>
       <PaceBar standing={p} label={category+' points'}/>
       <PaceDetail standing={p}/>
      </article>)})}
    </div>}
  </section>
  {error&&<ErrorMessage message={error}/>}
  {data&&<>
   <section className="panel gd-panel" aria-labelledby="gd-title">
    <div className="gd-text"><h2 id="gd-title">Gladiator Dash</h2><p className="muted small">Tracked by officers for now, separately from event points. Ask an officer for your official standing.</p></div>
    <ul className="gd-list" aria-label="Gladiator Dash requirements"><li>5 calls</li><li>Sponsorship Blitz</li><li>3 qualifying activities</li></ul>
   </section>
   <PointRequestPanel semester={semester}/>
  </>}
 </>;
}
function HistoryPage({semester}:{semester:string}){
 const live=useLiveQuery<History[]>('/api/me/attendance?semesterId='+semester);
 const changes=useLiveQuery<Array<{id:string;action:string;category:string;delta:number;reason:string;created_at:string}>>('/api/me/changes?semesterId='+semester);
 const rows=live.data;
 return <><div className="page-heading"><div><h1>My attendance</h1><p className="muted">Your attendance and any corrections affecting your points. Refreshes every 5 seconds.</p></div></div>{live.error&&<ErrorMessage message={live.error}/>} {rows===null?<p role="status">Loading attendance.</p>:<section className="panel">{rows.length===0?<div className="empty"><ClipboardList size={32}/><h2>Your first event starts here</h2><p className="muted">Scan the QR code at an event and confirm your attendance. Accepted credit will appear here.</p></div>:<div className="table-wrap" tabIndex={0} role="region" aria-label="Scrollable table"><table><thead><tr><th>Event</th><th>Category</th><th>Recorded at</th><th>Points</th><th>Status</th></tr></thead><tbody>{rows.map(r=><tr key={r.id}><td><strong>{r.title}</strong>{r.reason&&<div className="small muted">{r.reason}</div>}</td><td>{r.category}</td><td>{formatTime(r.recorded_at)}<div className="small muted">{r.source==='officer'?'Officer-added':'Member check-in'}</div></td><td>{r.revoked?0:r.awarded_points}</td><td>{r.revoked?'Revoked':'Valid'}</td></tr>)}</tbody></table></div>}</section>}<section className="panel"><h2>Semester recap</h2>{rows&&<p>You attended <strong>{rows.filter(r=>!r.revoked).length} events</strong> and received <strong>{rows.filter(r=>!r.revoked).reduce((n,r)=>n+r.awarded_points,0)} event points</strong> this semester. Category adjustments are shown below and are included in My progress.</p>}<h2>Point corrections</h2>{changes.error&&<ErrorMessage message={changes.error}/>} {changes.data?<ChangeHistory changes={changes.data}/>:<p role="status">Loading corrections.</p>}</section></>;
}
function CheckIn({token}:{token:string}){
 const [celebrate,setCelebrate]=useState(false);
 const [event,setEvent]=useState<EventRecord|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[status,setStatus]=useState(''),[password,setPassword]=useState('');
 useEffect(()=>{let live=true;api.get<EventRecord>('/api/check-ins/'+encodeURIComponent(token)).then(e=>{if(live)setEvent(e)}).catch(e=>{if(live)setError(e.message)});return()=>{live=false}},[token]);
 async function submit(){setBusy(true);setError('');try{const r=await api.post<{status:string}>('/api/check-ins/'+encodeURIComponent(token),{password});setStatus(r.status);if(r.status==='ACCEPTED'&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches){setCelebrate(true);window.setTimeout(()=>setCelebrate(false),2500)}}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 return <section className="panel check-in">{celebrate&&<div className="confetti" aria-hidden="true">{Array.from({length:40},(_,i)=><i key={i} style={{left:`${(i*37)%100}%`,animationDelay:`${(i%7)*.08}s`,background:["#edb544","#4da6df","#52bf8b"][i%3]}}/>)}</div>}<CalendarDays size={36}/><p className="eyebrow">Event check-in</p><h1>{event?.title??'Check in to your event'}</h1>{event&&<><span className="status">{event.category} · {event.points} {event.points===1?'point':'points'}</span><p className="muted">Check-in closes {formatTime(event.closes_at)}.</p></>}{error&&<ErrorMessage message={error}/>}<div role="status">{status&&<p className="notice success">{status==='ACCEPTED'?'You’re checked in. Your points have been recorded.':'You’re already checked in. No duplicate points were added.'}</p>}</div>{event?.password_required&&!status&&<label className="check-in-password">Event password<input type="password" autoComplete="off" value={password} onChange={e=>setPassword(e.target.value)} maxLength={72}/></label>}{event&&!status&&<Button disabled={busy||event.closed} onClick={submit}>{busy?'Recording attendance…':event.closed?'Check-in closed':'Confirm my attendance'}</Button>}<p className="muted small">Only confirm if you are attending this event.</p><a href="/">Back to my progress</a></section>;
}
