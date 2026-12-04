// Shared authenticated WebSocket for all live sparring features. No automatic
// mutation replay: callers keep their existing operation receipts and retries.
import {getMainUser} from './data/project-repository.js';
import {gameRealtimeEnabled} from '../data-store.js';
const uid=()=>getMainUser()?.uid||'';
const failure=(message,status=503)=>Object.assign(Error(message),{status});
let enabledUid='',sparringUid='',blockedUid='',socket=null,opening=null,retry=null,delay=1000,serial=0;
const pending=new Map(),listeners=new Map(),readyListeners=new Set();
let ready=false,gameStatus={online:false,singleWriter:false};
const transportEnabled=()=>!!enabledUid&&enabledUid===uid();
export function socketEnabled(){return transportEnabled()&&sparringUid===uid();}
function emit(channel,data){for(const callback of listeners.get(channel)||[])try{callback(data);}catch(_){}}
function disconnect(reason=failure('切磋連線中斷')){
  clearTimeout(retry);retry=null;
  const old=socket;socket=null;ready=false;opening=null;
  gameStatus={online:false,singleWriter:false};emit('game-status',gameStatus);
  if(old)try{old.close();}catch(_){}
  for(const p of [...pending.values()])p.finish(reason);
}
function activate(next){
  if(next===enabledUid)return;
  disconnect();
  // Destroy subscriptions from the former account before authorizing another.
  for(const stop of [...activeWatches.values()])stop();
  listeners.clear();readyListeners.clear();
  enabledUid=next;sparringUid='';blockedUid='';delay=1000;
}
export function configureSocket(enabled){
  if(enabled){activate(uid());sparringUid=uid();}
  else {sparringUid='';if(!gameRealtimeEnabled)activate('');}
}
function retryConnect(){
  if(retry!==null||!transportEnabled()||blockedUid===enabledUid||document.hidden||(!listeners.size&&!readyListeners.size))return;
  retry=setTimeout(()=>{retry=null;void connect().catch(()=>{});},delay);delay=Math.min(30000,delay*2);
}
function connect(){
  if(!transportEnabled())return Promise.reject(failure('切磋連線未啟用',401));
  if(blockedUid===enabledUid)return Promise.reject(failure('切磋身分驗證失敗',403));
  if(document.hidden)return Promise.reject(failure('切磋頁面已暫停'));
  if(ready&&socket?.readyState===WebSocket.OPEN)return Promise.resolve(socket);
  if(opening)return opening;
  const account=enabledUid;
  const task=new Promise((resolve,reject)=>{
    let ws=null,settled=false;
    const timer=setTimeout(()=>{if(ws&&socket===ws)disconnect();finish(failure('切磋連線逾時'));},12000);
    function finish(error){if(settled)return;settled=true;clearTimeout(timer);error?reject(error):resolve(ws);}
    Promise.resolve().then(()=>getMainUser()?.getIdToken()).then(token=>{
      if(settled||!token||account!==enabledUid||account!==uid()||document.hidden||opening!==task)throw failure('登入帳號已切換',401);
      const url=new URL('/api/sparring/invites/ws',location.href);url.protocol=url.protocol==='https:'?'wss:':'ws:';
      ws=new WebSocket(url.href);socket=ws;
      ws.onopen=()=>{if(socket!==ws||!transportEnabled())return ws.close();ws.send(JSON.stringify({type:'auth',token,...(gameRealtimeEnabled?{scope:'game'}:{})}));};
      ws.onmessage=event=>{
        if(socket!==ws||!transportEnabled())return;
        let packet;try{packet=JSON.parse(event.data);}catch(_){return;}
        if(packet.type==='ready'&&!ready){
          ready=true;delay=1000;finish();
          if(packet.game===true){gameStatus={online:true,singleWriter:packet.singleWriter===true};emit('game-status',gameStatus);}
          for(const fn of [...readyListeners])try{fn();}catch(_){}
          emit('invites',{type:'ready'});return;
        }
        if(!ready)return;
        if(packet.type==='changed'){emit('invites',packet);return;}
        if(packet.type==='event'){emit(packet.channel,packet);return;}
        if(packet.type==='response'){const p=pending.get(packet.id);if(p)p.finish(packet.ok===true?null:failure(packet.error||'切磋操作失敗',packet.status||503),packet.data);}
      };
      ws.onclose=event=>{
        if(socket!==ws){finish(failure('切磋連線已關閉'));return;}
        const terminal=[4401,4403,4400].includes(event.code);
        const error=failure(terminal?'切磋身分驗證失敗':'切磋連線中斷',terminal?403:503);
        if(terminal)blockedUid=account;
        finish(error);disconnect(error);
        if(!terminal)retryConnect();else for(const channel of [...listeners.keys()])emit(channel,{status:403,error:error.message});
      };
      ws.onerror=()=>ws.close();
    }).catch(error=>finish(error));
  });
  opening=task;
  task.catch(()=>{if(account===enabledUid)retryConnect();}).finally(()=>{if(opening===task)opening=null;});
  return task;
}
export async function socketRequest(method,body={},signal,timeout=8000){
  if(!socketEnabled())throw failure('切磋功能未開放',403);
  if(signal?.aborted)throw failure('切磋操作已取消');
  const account=enabledUid;
  const ws=await connect();
  if(signal?.aborted||account!==uid()||socket!==ws||!ready)throw failure('切磋操作已取消');
  if(pending.size>=16)throw failure('切磋操作過於頻繁',429);
  return new Promise((resolve,reject)=>{
    const id='r'+(++serial),cancel=()=>finish(failure('切磋操作已取消'));
    let timer;
    function finish(error,data){if(!pending.delete(id))return;clearTimeout(timer);signal?.removeEventListener('abort',cancel);error?reject(error):resolve(data);}
    pending.set(id,{finish});timer=setTimeout(()=>finish(failure('切磋操作回應逾時')),timeout);
    signal?.addEventListener('abort',cancel,{once:true});
    try{ws.send(JSON.stringify({type:'request',id,method,body}));}catch(error){finish(error);}
  });
}
function listen(channel,callback){
  let set=listeners.get(channel);if(!set){set=new Set();listeners.set(channel,set);}set.add(callback);
  return ()=>{set.delete(callback);if(!set.size&&listeners.get(channel)===set)listeners.delete(channel);};
}
export function subscribeInviteChanges(callback){
  const account=enabledUid;let stopped=false;
  const stop=listen('invites',callback);void connect().then(()=>{if(!stopped&&account===uid()&&socketEnabled())callback({type:'ready'});}).catch(()=>{});
  return ()=>{stopped=true;stop();};
}
const activeWatches=new Map();
function subscribe(channel,body,onData,onError){
  const old=activeWatches.get(channel);old?.();
  let stopped=false,controller=null,revision=-1,watchRetry=null,watchDelay=1000;
  const deliver=packet=>{
    if(stopped||!socketEnabled())return;
    if(packet.error){const error=failure(packet.error,packet.status);onError?.(error);if(error.status>=500)retryWatch();return;}
    if(channel==='room'){
      const room=packet.room;if(!room||room.id!==body.roomId||room.seatId!==body.seatId||!Number.isSafeInteger(room.revision)||room.revision<=revision)return;
      revision=room.revision;onData({...room,viewerUid:uid()});
    }else if(packet.matchId===body.matchId&&packet.seatId===body.seatId)onData();
  };
  const off=listen(channel,deliver);
  function retryWatch(){
    if(stopped||watchRetry!==null||!socketEnabled())return;
    watchRetry=setTimeout(()=>{watchRetry=null;if(ready)start();},watchDelay);watchDelay=Math.min(30000,watchDelay*2);
  }
  const start=()=>{
    if(stopped||!socketEnabled())return;
    clearTimeout(watchRetry);watchRetry=null;controller?.abort();const request=new AbortController();controller=request;
    socketRequest('watch-'+channel,body,request.signal).then(result=>{
      if(stopped||request.signal.aborted)return;
      watchDelay=1000;
      if(channel==='room')deliver({room:result.room});else onData(result.state);
    }).catch(error=>{if(!stopped&&!request.signal.aborted){onError?.(error);if(error.status>=500||error.status===429)retryWatch();}});
  };
  readyListeners.add(start);
  const stop=()=>{
    if(stopped)return;stopped=true;clearTimeout(watchRetry);controller?.abort();off();readyListeners.delete(start);
    if(activeWatches.get(channel)===stop){activeWatches.delete(channel);if(ready&&socketEnabled())void socketRequest('unwatch',{channel}).catch(()=>{});}
  };
  activeWatches.set(channel,stop);
  if(ready)start();else void connect().catch(()=>{});
  return stop;
}
export const watchRoom=(room,onData,onError)=>subscribe('room',{roomId:room.id,seatId:room.seatId},onData,onError);
export const watchMatch=(input,onData,onError)=>subscribe('match',input,onData,onError);
export function subscribeGameEvents(channel,onEvent,onStatus=()=>{}){
  if(!gameRealtimeEnabled||!uid()||!['friend-chat','friend-requests'].includes(channel))return ()=>{};
  activate(uid());const account=uid();
  const off=listen(channel,packet=>{if(account===uid()&&transportEnabled())onEvent(packet);});
  const offStatus=listen('game-status',status=>{if(account===uid())onStatus(status);});
  onStatus(gameStatus);void connect().catch(()=>{});
  return ()=>{off();offStatus();};
}
function accountChanged(){if(enabledUid&&uid()!==enabledUid)activate('');}
window.addEventListener('xiuxian:sparring-auth-changed',accountChanged);
window.addEventListener('xiuxian:user-data-ready',accountChanged);
document.addEventListener('visibilitychange',()=>{if(document.hidden)disconnect();else if(transportEnabled()&&(listeners.size||readyListeners.size))void connect().catch(()=>{});});
window.addEventListener('pagehide',()=>disconnect());
window.addEventListener('pageshow',()=>{if(transportEnabled()&&(listeners.size||readyListeners.size))void connect().catch(()=>{});});
window.addEventListener('online',()=>{if(transportEnabled()&&!document.hidden)void connect().catch(()=>{});});
