import {useCallback,useEffect,useRef,useState} from 'react';
import {api,ApiError} from './api';
export function useLiveQuery<T>(path:string|null){
 const [data,setData]=useState<T|null>(null),[error,setError]=useState(''),[updatedAt,setUpdatedAt]=useState<Date|null>(null),[revision,setRevision]=useState(0);
 const refresh=useCallback(()=>setRevision(r=>r+1),[]);
 // Keep showing the last data during a manual refresh; only clear it when the query itself changes.
 const lastPath=useRef(path);
 useEffect(()=>{
  let live=true,busy=false,denied=false;
  if(lastPath.current!==path){lastPath.current=path;setData(null);setError('');setUpdatedAt(null)}
  async function load(){
   if(!path||busy||denied||document.hidden)return;
   busy=true;
   try{const result=await api.get<T>(path);if(live){setData(result);setError('');setUpdatedAt(new Date())}}
   catch(e){if(live){setError((e as Error).message);if(e instanceof ApiError&&(e.status===401||e.status===403)){setData(null);denied=true}}}
   finally{busy=false}
  }
  void load();const timer=window.setInterval(()=>void load(),5000);
  const visible=()=>{if(!document.hidden)void load()};document.addEventListener('visibilitychange',visible);
  return()=>{live=false;clearInterval(timer);document.removeEventListener('visibilitychange',visible)};
 },[path,revision]);
 return {data,error,updatedAt,refresh};
}
