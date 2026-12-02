// Authenticated transport only; no boot or persistent state.
import {authenticatedMainFetch,getMainUser} from './data/project-repository.js';
import {readRoomEvents} from './data/room-event-stream.js';
import {configureSocket,socketEnabled,socketRequest,watchRoom,subscribeInviteChanges as listenInviteChanges} from './sparring-socket.js';
export function subscribeInviteChanges(callback){return listenInviteChanges(callback);}
export const currentSparringUid=()=>getMainUser()?.uid||'';
export async function sparringCapabilities(signal){
  const uid=currentSparringUid();if(!uid)return null;
  const response=await authenticatedMainFetch('/api/sparring/capabilities',{signal});
  const data=await response.json();
  const capability=response.ok&&uid===currentSparringUid()&&data?.enabled===true&&typeof data?.pilot==='boolean'&&JSON.stringify(data.powerModes)==='["fair"]'?{uid,pilot:data.pilot,fairOnly:true,websocket:data.websocket===true}:null;
  if(typeof configureSocket==='function'&&uid===currentSparringUid())configureSocket(capability?.websocket===true);
  return capability;
}
export async function requestRoom(action,payload={},signal){
  const uid=getMainUser()?.uid;
  if(!uid)throw Object.assign(new Error('請先登入'),{status:401});
  if(action!=='list-history'&&typeof socketEnabled==='function'&&socketEnabled()){
    const data=await socketRequest('room',{...payload,action},signal);
    if(currentSparringUid()!==uid)throw Object.assign(Error('登入帳號已切換'),{status:401});
    return {...data,room:data.room?{...data.room,viewerUid:uid}:null};
  }
  const response=await authenticatedMainFetch('/api/sparring/room',{
    method:'POST',body:JSON.stringify({...payload,action}),signal
  });
  const data=await response.json().catch(()=>null);
  if(getMainUser()?.uid!==uid)throw Object.assign(new Error('登入帳號已切換'),{status:401});
  if(!response.ok||data?.ok!==true)throw Object.assign(new Error(data?.error||'切磋房間連線失敗'),{status:response.status});
  return {...data,room:data.room?{...data.room,viewerUid:uid}:null};
}

export function subscribeRoom(room,onRoom,onError,onEnded){
  const uid=currentSparringUid(),id=room.id,seatId=room.seatId;
  if(!uid||room.viewerUid!==uid)throw Object.assign(Error('登入帳號已切換'),{status:401});
  if(typeof socketEnabled==='function'&&socketEnabled()){
    let stop=()=>{};stop=watchRoom(room,onRoom,error=>{if([401,403,404,410].includes(error.status)){stop();onEnded?.(error);}else onError?.(error);});return stop;
  }
  let stopped=false,controller=null,timer=null,delay=1000,failures=0,last=-1;
  const stop=()=>{stopped=true;clearTimeout(timer);controller?.abort();};
  async function connect(){
    if(stopped)return;
    if(currentSparringUid()!==uid){stop();return;}
    const current=new AbortController();controller=current;
    let watchdog=setTimeout(()=>current.abort(),10000),received=false;const began=Date.now();
    const progress=()=>{if(currentSparringUid()!==uid){stop();return;}clearTimeout(watchdog);watchdog=setTimeout(()=>current.abort(),35000);};
    try{
      const response=await authenticatedMainFetch('/api/sparring/stream',{method:'POST',body:JSON.stringify({roomId:id,seatId}),signal:current.signal});
      await readRoomEvents(response,packet=>{
        if(stopped||currentSparringUid()!==uid){stop();return;}
        const next=packet?.room;
        if(!next||next.id!==id||next.seatId!==seatId||!Number.isSafeInteger(next.revision))return;
        received=true;
        if(next.revision<=last)return;last=next.revision;failures=0;delay=1000;
        onRoom({...next,viewerUid:uid});
      },current.signal,progress);
      if(!received&&!current.signal.aborted)throw Error('切磋房間未收到資料');
      if(received&&Date.now()-began<15000&&!current.signal.aborted)throw Error('切磋房間連線提前結束');
      if(received&&Date.now()-began>=15000){failures=0;delay=1000;}
      if(current.signal.aborted&&!stopped)throw Error('切磋房間連線逾時');
    }catch(error){
      if(stopped||currentSparringUid()!==uid){stop();return;}
      if([401,403,404,410].includes(error?.status)){stop();onEnded?.(error);return;}
      if(++failures===3)onError?.(Error('切磋房間連線異常，請確認網路'));
    }finally{
      clearTimeout(watchdog);current.abort();if(controller===current)controller=null;
      if(!stopped&&currentSparringUid()===uid){
        timer=setTimeout(connect,delay);delay=Math.min(30000,delay*2);
      }
    }
  }
  void connect();return stop;
}
