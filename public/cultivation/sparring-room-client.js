// Authenticated transport only; no boot or persistent state.
import {authenticatedMainFetch,getMainUser} from './data/project-repository.js';
export async function requestRoom(action,payload={}){
  const uid=getMainUser()?.uid;
  if(!uid)throw Object.assign(new Error('請先登入'),{status:401});
  const response=await authenticatedMainFetch('/api/sparring/room',{
    method:'POST',body:JSON.stringify({...payload,action})
  });
  const data=await response.json().catch(()=>null);
  if(getMainUser()?.uid!==uid)throw Object.assign(new Error('登入帳號已切換'),{status:401});
  if(!response.ok||data?.ok!==true)throw Object.assign(new Error(data?.error||'切磋房間連線失敗'),{status:response.status});
  return {...data,room:data.room?{...data.room,viewerUid:uid}:null};
}
