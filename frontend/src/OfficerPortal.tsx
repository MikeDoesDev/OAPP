import {Roster} from './Roster';
import {useRef,useState,type FormEvent} from 'react';
import {Plus,ArrowLeft,Users} from 'lucide-react';
import {Button} from './components/ui/button';
import {api} from './api';
import {useLiveQuery,LIVE,ONCE} from './useLiveQuery';
import {paceLabel,shortDay,type PaceStatus} from './Pace';
import {PointRequestQueue,type QueueRequest} from './OfficerRequests';
type EventRow={id:string;semester_id:string;title:string;category:string;points:number;opens_at:string;closes_at:string;closed:boolean;password_required:boolean;attendee_count:number;mandatory?:boolean;location?:string|null};
type MemberRow={id:string;display_name:string;email:string;active:boolean;service:number;brotherhood:number;leadership:number;unexcused?:number;service_pace?:PaceStatus;brotherhood_pace?:PaceStatus;leadership_pace?:PaceStatus};
type Attendance={id:string;member_id?:string;display_name?:string;email?:string;title?:string;recorded_at:string;awarded_points:number;category:string;source:string;revoked:boolean;reason?:string};
type Change={id:string;action:string;category:string;delta:number;reason:string;created_at:string;officer_name?:string};
type MemberDetail={member:MemberRow;progress:{categories:Record<string,{earned:number;required:number;remaining:number}>};attendance:Attendance[];changes:Change[]};
const time=(date:string)=>new Intl.DateTimeFormat('en-US',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Chicago'}).format(new Date(date));
function exportRows(name:string,rows:Record<string,unknown>[]){
 const keys=Array.from(new Set(rows.flatMap(Object.keys)));
 const cell=(v:unknown)=>'"'+String(v??'').replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"';
 const blob=new Blob(['\ufeff'+[keys.map(cell).join(','),...rows.map(r=>keys.map(k=>cell(r[k])).join(','))].join('\r\n')],{type:'text/csv;charset=utf-8'});
 const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function LiveStatus({error,updatedAt}:{error:string;updatedAt:Date|null}){return <div className="live-status" role="status">{error?<p className="notice error">Updates paused or delayed: {error} Last successful results may be outdated.</p>:<span className="muted small">{updatedAt?'Updated '+updatedAt.toLocaleTimeString()+'. Refreshes every 5 seconds.':'Loading current records…'}</span>}</div>}
function useCorrections(){
 const last=useRef<{key:string;id:string}|null>(null);
 return async(path:string,payload:Record<string,unknown>)=>{
  const key=path+JSON.stringify(payload);
  if(last.current?.key!==key)last.current={key,id:crypto.randomUUID()};
  const result=await api.post(path,{...payload,requestId:last.current!.id});last.current=null;return result;
 };
}
type OfficerTab='events'|'members'|'roster'|'absences'|'requests'|'semester';
export function OfficerPortal({semester}:{semester:string}){
 const absenceQueue=useLiveQuery<AbsenceRow[]>('/api/officer/absences?semesterId='+semester);const absenceRows=Array.isArray(absenceQueue.data)?absenceQueue.data:null;const pendingAbsences=(absenceRows??[]).filter(r=>r.status==='PENDING').length;
 const requestQueue=useLiveQuery<QueueRequest[]>('/api/officer/point-requests?semesterId='+semester);const requestRows=Array.isArray(requestQueue.data)?requestQueue.data:null;const pendingRequests=(requestRows??[]).filter(r=>r.status==='PENDING').length;
 const [tab,setTab]=useState<OfficerTab>('events'),[event,setEvent]=useState<string|null>(null),[member,setMember]=useState<string|null>(null);
 const tabs:Array<[OfficerTab,string,number]>=[['events','Events',0],['members','Member points',0],['roster','Roster',0],['absences','Absences',pendingAbsences],['requests','Requests',pendingRequests],['semester','Semester',0]];
 function open(id:OfficerTab){setTab(id);if(id==='events')setEvent(null);if(id==='members')setMember(null)}
 return <>
  <div className="page-heading"><div><h1>Officer Portal</h1><p className="muted">Manage events, watch attendance, and review member points.</p></div></div>
  {tab!=='semester'&&<SemesterDates semester={semester} onlyWhenMissing/>}
  <div className="portal-tabs" role="group" aria-label="Officer sections">
   {tabs.map(([id,label,count])=>(
    <button key={id} type="button" className={'portal-tab'+(tab===id?' active':'')} aria-pressed={tab===id} onClick={()=>open(id)}>
     {label}{count>0&&<span className="count">{count}</span>}
    </button>))}
  </div>
  {tab==='semester'?<div className="semester-tab"><SemesterDates semester={semester}/><LeadershipAppointment semester={semester}/><SemesterCreator/></div>
  :tab==='requests'?<PointRequestQueue rows={requestRows} error={requestQueue.error} refresh={requestQueue.refresh}/>
  :tab==='absences'?<AbsenceQueue rows={absenceRows} error={absenceQueue.error} refresh={absenceQueue.refresh}/>
  :tab==='roster'?<Roster/>
  :tab==='events'?(event?<EventAttendance key={semester+event} id={event} semester={semester} back={()=>setEvent(null)}/>:<EventManager key={semester} semester={semester} select={setEvent}/>)
  :member?<MemberPoints key={semester+member} id={member} semester={semester} back={()=>setMember(null)}/>:<MemberList key={semester} semester={semester} select={setMember}/>}
 </>;
}
function EventManager({semester,select}:{semester:string;select:(id:string)=>void}){
 const live=useLiveQuery<EventRow[]>('/api/officer/events?semesterId='+semester, LIVE);
 const [show,setShow]=useState(false),[protect,setProtect]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[search,setSearch]=useState(''),[filter,setFilter]=useState('all'),[created,setCreated]=useState<{id:string;token:string}|null>(null),[copied,setCopied]=useState(false);
 async function create(e:FormEvent<HTMLFormElement>){
  e.preventDefault();const f=new FormData(e.currentTarget);setBusy(true);setError('');
  try{const result=await api.post<{id:string;token:string}>('/api/officer/events',{title:f.get('title'),semesterId:semester,category:f.get('category'),points:Number(f.get('points')),opensAt:new Date(String(f.get('opensAt'))).toISOString(),closesAt:new Date(String(f.get('closesAt'))).toISOString(),password:protect?String(f.get('password')):null,mandatory:f.get('mandatory')==='on',location:String(f.get('location')??'').trim()||null});setCreated(result);setCopied(false);setShow(false);live.refresh()}
  catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 const rows=(live.data??[]).filter(e=>e.title.toLowerCase().includes(search.toLowerCase())).filter(e=>filter==='all'||(filter==='past'?(e.closed||new Date(e.closes_at)<=new Date()):!e.closed&&new Date(e.closes_at)>new Date()));
 return <><div className="section-heading"><h2>Events</h2><Button onClick={()=>setShow(!show)}><Plus size={18}/>{show?'Hide form':'Create event'}</Button></div>{error&&<p className="notice error" role="alert">{error}</p>}{show&&<section className="panel"><h2>Create an event</h2><form className="event-form" onSubmit={create}><label className="wide">Event name<input name="title" required maxLength={160}/></label><label>Category<select name="category"><option>Service</option><option>Brotherhood</option><option>Leadership</option></select></label><label>Points<input name="points" type="number" min={0} max={1000} step={1} defaultValue={1} required/></label><label>Check-in opens<input name="opensAt" type="datetime-local" required/></label><label>Check-in closes<input name="closesAt" type="datetime-local" required/></label><label>Location (optional)<input name="location" maxLength={120} placeholder="e.g. Rudder Plaza"/></label><label className="checkbox-label"><input type="checkbox" name="mandatory"/>Mandatory event<span className="small muted">Members who don't attend see it as missed.</span></label><label className="wide checkbox-label"><input type="checkbox" checked={protect} onChange={e=>setProtect(e.target.checked)}/>Require check-in password</label>{protect&&<label className="wide">Event password<input name="password" type="password" minLength={4} maxLength={72} autoComplete="new-password" required/><span className="muted small">Announce this at the event. It will not be included in the QR code.</span></label>}<p className="muted small wide">Enter times in your device’s local timezone. Saved times display in Central Time.</p><Button disabled={busy}>{busy?'Creating event…':'Create event and QR'}</Button></form></section>}{created&&<section className="panel qr-panel"><div><h2>Your event is ready</h2><p>You can retrieve a reusable link and QR later from View attendance.</p><Button variant="outline" onClick={async()=>{try{await navigator.clipboard.writeText(location.origin+'/check-in/'+created.token);setCopied(true)}catch{setError('Could not copy. Download the QR instead.')}}}>{copied?'Link copied':'Copy check-in link'}</Button> <a href={'/api/officer/qr/'+created.token} download="event-check-in.png">Download QR code</a><p><Button variant="ghost" onClick={()=>select(created.id)}>View live attendance</Button></p></div><img src={'/api/officer/qr/'+created.token} width={180} height={180} alt="Event check-in QR code"/></section>}<section className="panel"><label className="filter-label">Search events<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Event name"/></label><label className="filter-label">Show events<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All events</option><option value="current">Upcoming / open</option><option value="past">Past / closed</option></select></label><LiveStatus {...live}/>{live.data&&rows.length===0?<p className="muted">No events match this filter.</p>:<div className="table-wrap" tabIndex={0} role="region" aria-label="Scrollable table"><table><thead><tr><th>Event</th><th>Category</th><th>Points</th><th>Attendees</th><th>Status</th><th>Actions</th></tr></thead><tbody>{rows.map(e=><tr key={e.id}><td><strong>{e.title}</strong>{e.password_required&&<div className="small muted">Password protected</div>}</td><td>{e.category}</td><td>{e.points}</td><td>{e.attendee_count}</td><td>{e.closed?'Closed':new Date(e.closes_at)<=new Date()?'Window ended':new Date(e.opens_at)>new Date()?'Upcoming':'Open'}</td><td><Button variant="outline" onClick={()=>select(e.id)}>View attendance</Button></td></tr>)}</tbody></table></div>}</section></>;
}
function EventAttendance({id,semester,back}:{id:string;semester:string;back:()=>void}){
 const [share,setShare]=useState('');
 const live=useLiveQuery<{event:EventRow;attendance:Attendance[];validCount:number}>('/api/officer/events/'+id+'/attendance', LIVE);
 const members=useLiveQuery<MemberRow[]>('/api/officer/members?semesterId='+semester);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[password,setPassword]=useState(''),[showPassword,setShowPassword]=useState(false);
 const [correction,setCorrection]=useState<Attendance|null>(null),[reason,setReason]=useState('');const correct=useCorrections();
 function balance(memberId:string|undefined,category:string){const m=members.data?.find(m=>m.id===memberId);return m?Number(m[category.toLowerCase() as 'service'|'brotherhood'|'leadership']):null}
 async function mutation(action:()=>Promise<unknown>,success:string){setBusy(true);setError('');setMessage('');try{await action();setMessage(success);live.refresh();members.refresh();return true}catch(e){setError((e as Error).message);return false}finally{setBusy(false)}}
 async function add(e:FormEvent<HTMLFormElement>){e.preventDefault();const form=e.currentTarget,f=new FormData(form);const memberId=String(f.get('memberId'));const name=members.data?.find(m=>m.id===memberId)?.display_name??'this member';const category=live.data!.event.category,points=live.data!.event.points,before=balance(memberId,category);if(!window.confirm(`Add ${name} to this event? ${category} points: ${before??'?'} → ${before===null?'?':before+points} (+${points}).`))return;const success=await mutation(()=>correct('/api/officer/events/'+id+'/attendance',{memberId,semesterId:semester,reason:f.get('reason')}),'Missed attendance added.');if(success)form.reset()}
 const data=live.data;
 return <><Button variant="ghost" onClick={back}><ArrowLeft size={17}/>Back to events</Button>{error&&<p className="notice error" role="alert">{error}</p>}{message&&<p className="notice success" role="status">{message}</p>}<LiveStatus {...live}/>{data&&<><section className="panel"><div className="section-heading"><div><h2>{data.event.title}</h2><p>{data.validCount} valid attendees · {data.event.category} · {data.event.points} points each</p><p className="muted small">{time(data.event.opens_at)} — {time(data.event.closes_at)} · {data.event.closed?'Closed':'Check-in window applies'}</p><EventMemberDetails event={data.event} onSaved={live.refresh}/></div>{!data.event.closed&&<Button variant="outline" disabled={busy} onClick={()=>{if(window.confirm('Close check-in for this event?'))void mutation(()=>api.post('/api/officer/events/'+id+'/close',{}),'Check-in closed.')}}>Close check-in</Button>}</div><Button variant="outline" disabled={busy} onClick={()=>void mutation(async()=>{const r=await api.post<{token:string}>('/api/officer/events/'+id+'/share',{});setShare(r.token)},'Check-in link ready.')}>Show link and QR</Button>{share&&<section className="qr-panel"><div><label>Check-in link<input readOnly value={location.origin+'/check-in/'+share} onFocus={e=>e.target.select()}/></label><Button variant="outline" onClick={()=>void mutation(()=>navigator.clipboard.writeText(location.origin+'/check-in/'+share),'Link copied.')}>Copy link</Button> <a href={'/api/officer/qr/'+share} download="event-qr.png">Download QR</a><p className="muted small">This link stays the same. Check-in windows and passwords still apply.</p></div><img width={200} height={200} src={'/api/officer/qr/'+share} alt="Event check-in QR"/></section>}<Button variant="outline" onClick={()=>setShowPassword(!showPassword)}>Change event password</Button>{showPassword&&<form className="correction-form" onSubmit={async e=>{e.preventDefault();if(!window.confirm(password?'Replace this event’s password?':'Remove password protection from this event?'))return;const success=await mutation(()=>api.post('/api/officer/events/'+id+'/password',{password:password||null}),'Password settings updated.');if(success){setPassword('');setShowPassword(false)}}}><label>New password<input type="password" autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} minLength={4} maxLength={72}/><span className="small muted">Leave blank to remove password protection. Existing passwords are never displayed.</span></label><Button disabled={busy}>Save password settings</Button></form>}</section><section className="panel"><h2>Attendance</h2><Button variant="outline" onClick={()=>exportRows('attendance',data.attendance)}>Export attendance CSV</Button>{data.attendance.length===0?<p className="muted">No check-ins yet. New accepted check-ins appear here automatically.</p>:<div className="table-wrap" tabIndex={0} role="region" aria-label="Scrollable table"><table><thead><tr><th>Member</th><th>Recorded at</th><th>Points</th><th>Entry type</th><th>Status</th><th>Actions</th></tr></thead><tbody>{data.attendance.map(a=><tr key={a.id}><td><strong>{a.display_name}</strong><div className="small muted">{a.email}</div>{a.reason&&<div className="small muted">{a.reason}</div>}</td><td>{time(a.recorded_at)}</td><td>{a.revoked?0:a.awarded_points}<span className="small muted"> / {a.awarded_points} awarded</span></td><td>{a.source==='officer'?'Officer-added':'Member check-in'}</td><td>{a.revoked?'Revoked':'Valid'}</td><td><Button variant="outline" disabled={busy} onClick={()=>{setCorrection(a);setReason('')}}>{a.revoked?'Restore credit':'Revoke credit'}</Button></td></tr>)}</tbody></table></div>}{correction&&<form className="correction-form" onSubmit={async e=>{e.preventDefault();if(!window.confirm(`${correction.revoked?'Restore':'Remove'} ${correction.awarded_points} ${correction.category} points for ${correction.display_name}?`))return;const success=await mutation(()=>correct('/api/officer/attendance/'+correction.id+'/status',{revoked:!correction.revoked,reason}),'Attendance corrected.');if(success)setCorrection(null)}}><h3>{correction.revoked?'Restore':'Revoke'} attendance: {correction.display_name}</h3><p className="muted">Change: {correction.revoked?'+':'−'}{correction.awarded_points} {correction.category} points. The original record will be preserved.</p><label>Reason<textarea required maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/></label><div><Button disabled={busy}>Confirm correction</Button> <Button type="button" variant="ghost" onClick={()=>setCorrection(null)}>Cancel</Button></div></form>}</section><section className="panel"><h2>Add missed attendance</h2><p className="muted small">Use when someone attended but could not check in. The timestamp will show when you added the record.</p><form className="correction-form" onSubmit={add}><label>Member<select name="memberId" required defaultValue=""><option value="" disabled>Select a member</option>{(members.data??[]).filter(m=>m.active).map(m=><option key={m.id} value={m.id}>{m.display_name} ({m.email})</option>)}</select></label><label>Reason<textarea name="reason" required maxLength={500}/></label><Button disabled={busy||!members.data}>Add attendance (+{data.event.points} {data.event.category})</Button></form></section></>}</>;
}
function MemberList({semester,select}:{semester:string;select:(id:string)=>void}){
 const live=useLiveQuery<MemberRow[]>('/api/officer/members?semesterId='+semester);const [search,setSearch]=useState(''),[filter,setFilter]=useState('all');
 const rows=(live.data??[]).filter(m=>(m.display_name+' '+m.email).toLowerCase().includes(search.toLowerCase())&&(filter==='all'||filter==='Service'&&m.service<6||filter==='Brotherhood'&&m.brotherhood<3||filter==='Leadership'&&m.leadership<4||filter==='at-risk'&&paces(m).includes('AT_RISK')||filter==='behind'&&paces(m).some(s=>s==='AT_RISK'||s==='BEHIND')||filter==='unexcused'&&(m.unexcused??0)>0));
 return <section className="panel"><div className="section-heading"><h2>Member points</h2><Button variant="outline" onClick={()=>exportRows('member-points',rows)}>Export displayed totals</Button><Users size={20}/></div><div className="filter-row"><label>Search members<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Name or email"/></label><label>Missing requirement<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All members</option><option>Service</option><option>Brotherhood</option><option>Leadership</option><option value="behind">Behind or at risk (pace)</option><option value="at-risk">At risk (pace)</option><option value="unexcused">Has unexcused absences</option></select></label></div><LiveStatus {...live}/><div className="table-wrap" tabIndex={0} role="region" aria-label="Scrollable table"><table><thead><tr><th>Member</th><th>Service</th><th>Brotherhood</th><th>Leadership</th><th>Unexcused</th><th>Actions</th></tr></thead><tbody>{rows.map(m=><tr key={m.id}><td><strong>{m.display_name}</strong><div className="small muted">{m.email}{!m.active?' · Inactive':''}</div></td><td>{m.service} / 6<PaceFlag status={m.service_pace}/></td><td>{m.brotherhood} / 3<PaceFlag status={m.brotherhood_pace}/></td><td>{m.leadership} / 4<PaceFlag status={m.leadership_pace}/></td><td>{m.unexcused??0}</td><td><Button variant="outline" onClick={()=>select(m.id)}>View / adjust</Button></td></tr>)}</tbody></table></div>{live.data&&rows.length===0&&<p className="muted">No members match these filters.</p>}</section>;
}
function MemberPoints({id,semester,back}:{id:string;semester:string;back:()=>void}){
 const live=useLiveQuery<MemberDetail>('/api/officer/members/'+id+'?semesterId='+semester);const [category,setCategory]=useState('Service'),[delta,setDelta]=useState(''),[reason,setReason]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');const correct=useCorrections();
 const before=live.data?.progress.categories[category].earned??0;const amount=Number(delta);const after=before+amount;
 async function submit(e:FormEvent){e.preventDefault();if(!window.confirm(`Change ${live.data?.member.display_name}'s ${category} points from ${before} to ${after}?`))return;setBusy(true);setError('');setMessage('');try{await correct('/api/officer/adjustments',{memberId:id,semesterId:semester,category,delta:amount,reason});setDelta('');setReason('');setMessage('Point adjustment saved.');live.refresh()}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 return <><Button variant="ghost" onClick={back}><ArrowLeft size={17}/>Back to member points</Button><LiveStatus {...live}/>{error&&<p className="notice error" role="alert">{error}</p>}{message&&<p className="notice success" role="status">{message}</p>}{live.data&&<><section className="panel"><h2>{live.data.member.display_name}</h2><p className="muted">{live.data.member.email}</p><div className="member-summary">{Object.entries(live.data.progress.categories).map(([name,p])=><p key={name}><strong>{name}</strong> {p.earned} / {p.required}</p>)}</div><form className="correction-form" onSubmit={submit}><h3>Adjust category points</h3><p className="muted small">For a specific missed or incorrect event, use its attendance view instead.</p><label>Category<select value={category} onChange={e=>setCategory(e.target.value)}><option>Service</option><option>Brotherhood</option><option>Leadership</option></select></label><label>Point change<input type="number" min={-1000} max={1000} step={1} value={delta} onChange={e=>setDelta(e.target.value)} placeholder="e.g. 2 or -1" required/></label><p>Before: <strong>{before}</strong> → After: <strong>{after}</strong> {category} points</p><label>Reason<textarea required maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/></label><Button disabled={busy||!delta||amount===0||after<0}>{busy?'Saving correction…':'Confirm point adjustment'}</Button></form></section><section className="panel"><h2>Attendance history</h2><div className="table-wrap" tabIndex={0} role="region" aria-label="Scrollable table"><table><thead><tr><th>Event</th><th>Category</th><th>Recorded at</th><th>Points</th><th>Status</th></tr></thead><tbody>{live.data.attendance.map(a=><tr key={a.id}><td>{a.title}</td><td>{a.category}</td><td>{time(a.recorded_at)}<div className="small muted">{a.source==='officer'?'Officer-added':'Member check-in'}</div></td><td>{a.revoked?0:a.awarded_points}</td><td>{a.revoked?'Revoked':'Valid'}</td></tr>)}</tbody></table></div>{live.data.attendance.length===0&&<p className="muted">No attendance recorded.</p>}</section><section className="panel"><h2>Correction history</h2><ChangeHistory changes={live.data.changes}/></section></>}</>;
}
export function ChangeHistory({changes}:{changes:Change[]}){return changes.length===0?<p className="muted">No corrections recorded.</p>:<div className="table-wrap" tabIndex={0} role="region" aria-label="Scrollable table"><table><thead><tr><th>Action</th><th>Category</th><th>Change</th><th>Reason</th><th>Recorded at</th><th>Officer</th></tr></thead><tbody>{changes.map(c=><tr key={c.id}><td>{c.action.toLowerCase().replaceAll('_',' ')}</td><td>{c.category}</td><td>{c.delta>0?'+':''}{c.delta}</td><td className="reason-cell">{c.reason}</td><td>{time(c.created_at)}</td><td>{c.officer_name??'Officer'}</td></tr>)}</tbody></table></div>}

function SemesterCreator(){
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();const f=new FormData(e.currentTarget);setBusy(true);setError('');try{await api.post('/api/officer/semesters',{name:f.get('name'),academicYear:f.get('year'),startsOn:f.get('start'),endsOn:f.get('end')});location.reload()}catch(e){setError((e as Error).message);setBusy(false)}}
 return <section className="panel"><Button variant="outline" onClick={()=>setOpen(!open)}>Create semester</Button>{open&&<form className="event-form" onSubmit={submit}><p className="muted wide">New semesters start with zero points. Previous records remain available in the semester selector. Current organization members remain on the roster.</p><label>Semester name<input name="name" required maxLength={80} placeholder="Spring 2027"/></label><label>Academic year<input name="year" required maxLength={30} placeholder="2026–2027"/></label><label>Starts<input name="start" type="date" required/></label><label>Ends<input name="end" type="date" required/></label>{error&&<p role="alert">{error}</p>}<Button disabled={busy}>Create semester</Button></form>}</section>
}

type Appointee={member_id:string;display_name:string;email:string;appointed_at:string;appointed_by_name:string|null};

/** Existing officers appoint and revoke the semester's Leadership Officer(s). Appointment never unlocks group goals. */
function LeadershipAppointment({semester}:{semester:string}){
  const roster=useLiveQuery<Array<{id:string;display_name:string;active:boolean}>>('/api/officer/roster', ONCE);
  const appointees=useLiveQuery<Appointee[]>('/api/leadership/'+semester+'/officers', ONCE);
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const list=Array.isArray(appointees.data)?appointees.data:[];

  async function run(action:()=>Promise<unknown>,success:string){
    setBusy(true);setMessage('');
    try{await action();setMessage(success);appointees.refresh()}
    catch(e){setMessage((e as Error).message)}
    finally{setBusy(false)}
  }

  return (
    <details className="panel">
      <summary>Leadership Officers for this semester ({list.length})</summary>
      {appointees.error&&<p className="notice error" role="alert">{appointees.error}</p>}
      {appointees.data&&list.length===0&&<p className="muted">No Leadership Officer yet.</p>}
      <ul className="entry-log">
        {list.map(a=>(
          <li key={a.member_id}>
            <strong>{a.display_name}</strong> <span className="small muted">{a.email} · appointed {new Date(a.appointed_at).toLocaleDateString()}{a.appointed_by_name?' by '+a.appointed_by_name:''}</span>{' '}
            <Button variant="outline" disabled={busy} onClick={()=>{
              if(confirm(`Remove ${a.display_name}'s Leadership Officer access for this semester? Their own group membership is unchanged.`))
                void run(()=>api.post('/api/leadership/'+semester+'/officers/'+a.member_id+'/revoke',{}),'Leadership access removed.');
            }}>Revoke</Button>
          </li>
        ))}
      </ul>
      <form className="event-form" onSubmit={e=>{
        e.preventDefault();
        if(!confirm('Grant leadership management for this semester? This does not grant access to other groups’ goals.'))return;
        const memberId=new FormData(e.currentTarget).get('member');
        void run(()=>api.post('/api/leadership/'+semester+'/appoint',{memberId}),'Leadership access assigned. They can open My Group > Leadership Portal.');
      }}>
        <label>Member<select required name="member">{roster.data?.filter(m=>m.active&&!list.some(a=>a.member_id===m.id)).map(m=><option key={m.id} value={m.id}>{m.display_name}</option>)}</select></label>
        <Button disabled={busy}>Assign leadership access</Button>
      </form>
      {message&&<p role="status">{message}</p>}
    </details>
  );
}

const paces=(m:MemberRow)=>[m.service_pace,m.brotherhood_pace,m.leadership_pace];

/** Small pace label under an officer table total; only shown when someone needs attention. */
function PaceFlag({status}:{status?:PaceStatus}){
  if(status!=='AT_RISK'&&status!=='BEHIND')return null;
  return <div className={'pace-flag '+(status==='AT_RISK'?'danger':'warning')}>{paceLabel(status)}</div>;
}

type SemesterRow={id:string;name:string;starts_on:string|null;ends_on:string|null};

/** Pace needs semester dates. Lets officers set or correct them for the selected semester. */
function SemesterDates({semester,onlyWhenMissing=false}:{semester:string;onlyWhenMissing?:boolean}){
  const list=useLiveQuery<SemesterRow[]>('/api/semesters', ONCE);
  const current=list.data?.find(s=>s.id===semester);
  const [editing,setEditing]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  if(!current)return null;
  const missing=!current.starts_on||!current.ends_on;
  if(onlyWhenMissing&&!missing)return null;

  async function save(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    const f=new FormData(e.currentTarget);
    setBusy(true);setError('');
    try{
      await api.post('/api/officer/semesters/'+semester+'/dates',{startsOn:f.get('start'),endsOn:f.get('end')});
      setEditing(false);list.refresh();
    }catch(err){setError((err as Error).message)}
    finally{setBusy(false)}
  }

  return (
    <section className={'panel semester-dates'+(missing?' needs-attention':'')} aria-label="Semester dates">
      {missing?(
        <p><strong>{current.name} has no start and end dates.</strong> Members can't see whether they're on pace until they're set.</p>
      ):(
        <p><strong>{current.name}:</strong> {shortDay(current.starts_on!)} – {shortDay(current.ends_on!)}. Pace on every member's progress uses these dates.</p>
      )}
      {(missing||editing)?(
        <form className="event-form" onSubmit={save}>
          <label>Starts<input name="start" type="date" required defaultValue={current.starts_on??''}/></label>
          <label>Ends<input name="end" type="date" required defaultValue={current.ends_on??''}/></label>
          <Button disabled={busy}>Save semester dates</Button>
          {error&&<p className="notice error" role="alert">{error}</p>}
        </form>
      ):<Button variant="outline" onClick={()=>setEditing(true)}>Change dates</Button>}
    </section>
  );
}

/** Member-facing details for an event: mandatory flag and location. Points, category and times stay as created. */
function EventMemberDetails({event,onSaved}:{event:EventRow;onSaved:()=>void}){
  const [editing,setEditing]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  async function save(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    const f=new FormData(e.currentTarget);
    setBusy(true);setError('');
    try{
      await api.post('/api/officer/events/'+event.id+'/details',{mandatory:f.get('mandatory')==='on',location:String(f.get('location')??'').trim()||null});
      setEditing(false);onSaved();
    }catch(err){setError((err as Error).message)}
    finally{setBusy(false)}
  }
  return (
    <div className="event-member-details">
      <p className="small">
        <span className={'status'+(event.mandatory?' mandatory':'')}>{event.mandatory?'Mandatory':'Optional'}</span>
        {event.location&&<span className="muted"> · {event.location}</span>}
        {' '}<Button variant="ghost" onClick={()=>setEditing(!editing)}>{editing?'Cancel':'Edit mandatory / location'}</Button>
      </p>
      {editing&&(
        <form className="event-form" onSubmit={save}>
          <label>Location (optional)<input name="location" maxLength={120} defaultValue={event.location??''}/></label>
          <label className="checkbox-label"><input type="checkbox" name="mandatory" defaultChecked={!!event.mandatory}/>Mandatory event</label>
          <Button disabled={busy}>Save event details</Button>
          {error&&<p className="notice error" role="alert">{error}</p>}
        </form>
      )}
    </div>
  );
}

type AbsenceRow={id:string;title:string;opens_at:string;reason:string;status:'PENDING'|'APPROVED'|'DENIED';submitted_at:string;decided_at:string|null;decision_note:string|null;decided_by_name:string|null;member_name:string;member_email:string;attended:boolean};

/** Officer review of excused-absence requests: pending first, then decisions from the last 30 days. */
function AbsenceQueue({rows,error,refresh}:{rows:AbsenceRow[]|null;error:string;refresh:()=>void}){
  const [denying,setDenying]=useState<string|null>(null);
  const [note,setNote]=useState('');
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [actionError,setActionError]=useState('');
  const pending=(rows??[]).filter(r=>r.status==='PENDING');
  const decided=(rows??[]).filter(r=>r.status!=='PENDING');

  async function decide(r:AbsenceRow,approve:boolean){
    setBusy(true);setActionError('');setMessage('');
    try{
      await api.post('/api/officer/absences/'+r.id+'/decide',{approve,note:approve?null:note});
      setMessage(`${approve?'Approved':'Denied'}: ${r.member_name}, ${r.title}.`);
      setDenying(null);setNote('');refresh();
    }catch(err){setActionError((err as Error).message)}
    finally{setBusy(false)}
  }

  return (
    <section className="panel" aria-labelledby="absence-queue">
      <div className="section-heading"><h2 id="absence-queue">Excused absence requests</h2></div>
      <p className="muted small">Approving keeps a missed mandatory event from counting against the member. It never adds points.</p>
      {(error||actionError)&&<p className="notice error" role="alert">{error||actionError}</p>}
      {message&&<p className="notice success" role="status">{message}</p>}
      {rows&&pending.length===0&&<p className="muted">No pending requests.</p>}
      <ul className="entry-log">
        {pending.map(r=>(
          <li key={r.id}>
            <div className="request-head"><strong>{r.member_name}</strong><span className="muted small">{r.member_email}</span></div>
            <div><strong>{r.title}</strong> <span className="muted small">· {time(r.opens_at)} · requested {time(r.submitted_at)}</span></div>
            <p className="small">{r.reason}</p>
            {r.attended&&<p className="notice small">This member has attendance for the event, so it already counts as attended.</p>}
            {denying===r.id?(
              <form className="correction-form" onSubmit={e=>{e.preventDefault();void decide(r,false)}}>
                <label>Reason for denying (shown to the member)<textarea required maxLength={500} value={note} onChange={e=>setNote(e.target.value)}/></label>
                <div><Button disabled={busy}>Deny request</Button> <Button type="button" variant="ghost" onClick={()=>setDenying(null)}>Cancel</Button></div>
              </form>
            ):(
              <div><Button disabled={busy} onClick={()=>void decide(r,true)}>Approve</Button> <Button variant="outline" disabled={busy} onClick={()=>{setDenying(r.id);setNote('')}}>Deny</Button></div>
            )}
          </li>
        ))}
      </ul>
      {decided.length>0&&(
        <details>
          <summary>Recent decisions ({decided.length})</summary>
          <ul className="entry-log">
            {decided.map(r=>(
              <li key={r.id}>
                <div className="request-head"><strong>{r.member_name}</strong><span className="muted small">{r.title} · {time(r.opens_at)}</span><span className={'status '+(r.status==='APPROVED'?'success':'danger')}>{r.status==='APPROVED'?'Approved':'Denied'}</span></div>
                <div className="small">{r.reason}</div>
                <div className="small muted">{r.decided_by_name}{r.decision_note?`: ${r.decision_note}`:''}</div>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

