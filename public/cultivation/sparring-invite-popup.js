// Independent of the current game page; only active for an authorized account.
import {getMainUser} from './data/project-repository.js';
const validInvite=i=>i?.direction==='incoming'&&typeof i.id==='string'&&/^[a-f0-9]{64}$/.test(i.id)&&Number.isFinite(i.expiresAtMs)&&i.expiresAtMs>Date.now();
export function mountInvitePopup(doc,{requestRoom,currentUid,respondInvite,onInvites=()=>{},subscribeChanges=null,WebSocketImpl=doc.defaultView.WebSocket,getToken=()=>getMainUser()?.getIdToken()}){
  const win=doc.defaultView,uid=currentUid();
  if(!uid||(!WebSocketImpl&&!subscribeChanges))return ()=>{};
  const style=doc.createElement('link');style.rel='stylesheet';style.href='/styles/sparring-invite-popup.css?v=20261202-online-ws-v5';doc.head.append(style);
  const dialog=doc.createElement('dialog');dialog.id='sp-invite-popup';dialog.setAttribute('aria-labelledby','sp-invite-popup-title');
  dialog.innerHTML='<header><span class="sp-invite-eyebrow">青雲問道 · 以武會友</span><h2 id="sp-invite-popup-title">切磋邀請</h2></header><p data-invite-name></p><p data-invite-settings></p><p data-invite-time></p><p data-invite-error role="status" aria-live="polite"></p><div class="sp-invite-actions"><button type="button" data-invite="decline">拒絕</button><button type="button" data-invite="accept">接受切磋</button></div><button type="button" data-invite="later">稍後處理</button>';
  doc.body.append(dialog);
  const $=s=>dialog.querySelector(s);
  let stopped=false,socket=null,retry=null,handshake=null,delay=1000,epoch=0,request=null,queued=false,refreshTimer=null,countdown=null,active=null,items=[],busy=false,blocked=false,healthy=false;
  const dismissed=new Set();
  const same=()=>!stopped&&currentUid()===uid;
  function closeDialog(){clearTimeout(countdown);countdown=null;if(dialog.open)dialog.close();active=null;}
  function buttons(){for(const button of dialog.querySelectorAll('button'))button.disabled=busy;}
  function render(){
    if(!same()||doc.hidden||busy)return;
    items=items.filter(validInvite);
    const next=items.find(i=>!dismissed.has(i.id));
    if(!next){closeDialog();return;}
    if(active?.id!==next.id){active=next;$('[data-invite-error]').textContent='';}
    $('[data-invite-name]').textContent=(String(next.peerName||'道友').slice(0,64))+' 邀請你切磋';
    const settings=next.settings||{};
    $('[data-invite-settings]').textContent=[settings.battleMode==='realtime'?'即時制':'回合制',settings.powerMode==='free'?'自由切磋':'公平切磋',({courtyard:'演武庭',bamboo:'青竹幽徑',ruins:'古陣遺墟'})[settings.mapId]||''].filter(Boolean).join(' · ');
    $('[data-invite-time]').textContent='剩餘 '+Math.max(0,Math.ceil((next.expiresAtMs-Date.now())/1000))+' 秒';
    if(!dialog.open)dialog.showModal();
    clearTimeout(countdown);countdown=setTimeout(render,1000);
  }
  function scheduleRefresh(){
    if(!same()||doc.hidden)return;
    if(request){queued=true;return;}
    if(refreshTimer!==null)return;
    refreshTimer=setTimeout(()=>{refreshTimer=null;void refresh();},200);
  }
  async function refresh(){
    if(!same()||doc.hidden||request)return;
    const controller=new AbortController();request=controller;
    try{
      const data=await requestRoom('list-invites',{},controller.signal);
      if(!same()||controller.signal.aborted||request!==controller)return;
      const all=Array.isArray(data.invites)?data.invites:[];
      items=all.filter(validInvite);onInvites(all);
      // Never reopen a locally dismissed or successfully resolved invitation.
      for(const id of dismissed)if(!all.some(i=>i.id===id))dismissed.delete(id);
      render();
    }catch(_){/* socket reconnect or foreground resume will reconcile */}
    finally{if(request===controller){request=null;if(queued){queued=false;scheduleRefresh();}}}
  }
  function suspend(){epoch++;clearTimeout(retry);clearTimeout(handshake);clearTimeout(refreshTimer);refreshTimer=null;retry=null;handshake=null;request?.abort();request=null;queued=false;const old=socket;socket=null;old?.close();healthy=false;closeDialog();}
  function reconnect(){
    if(!same()||doc.hidden||blocked||retry!==null)return;
    retry=setTimeout(()=>{retry=null;void connect();},delay);delay=Math.min(30000,delay*2);
  }
  async function connect(){
    if(subscribeChanges)return;
    if(!same()||doc.hidden||blocked||socket)return;
    const tokenEpoch=++epoch;
    try{
      const token=await getToken();
      if(!same()||doc.hidden||epoch!==tokenEpoch||!token)return;
      const url=new URL('/api/sparring/invites/ws',win.location.href);
      url.protocol=url.protocol==='https:'?'wss:':'ws:';
      const ws=new WebSocketImpl(url.href);socket=ws;healthy=false;
      handshake=setTimeout(()=>ws.close(),15000);
      ws.onopen=()=>{if(socket!==ws||!same())return ws.close();ws.send(JSON.stringify({type:'auth',token}));};
      ws.onmessage=event=>{
        if(socket!==ws||!same()||doc.hidden)return;
        try{const data=JSON.parse(event.data);if(data.type==='ready'){clearTimeout(handshake);healthy=true;delay=1000;scheduleRefresh();}else if(data.type==='changed')scheduleRefresh();}catch(_){}
      };
      ws.onclose=event=>{if(socket!==ws)return;socket=null;clearTimeout(handshake);healthy=false;if([4401,4403,4400].includes(event.code))blocked=true;reconnect();};
      ws.onerror=()=>ws.close();
    }catch(_){if(epoch===tokenEpoch)reconnect();}
  }
  async function answer(action){
    if(!same()||!active||busy)return;
    const invite=active;busy=true;buttons();$('[data-invite-error]').textContent='';
    try{
      await respondInvite(action,invite.id);
      if(!same())return;
      dismissed.add(invite.id);items=items.filter(i=>i.id!==invite.id);closeDialog();scheduleRefresh();
    }catch(error){if(same())$('[data-invite-error]').textContent=error?.message||'操作失敗，請重試';}
    finally{busy=false;buttons();if(same())render();}
  }
  function later(){if(busy)return;if(active)dismissed.add(active.id);closeDialog();render();}
  dialog.addEventListener('cancel',event=>{event.preventDefault();later();});
  dialog.addEventListener('click',event=>{const action=event.target.closest?.('button')?.dataset.invite;if(action==='later')later();else if(action==='accept'||action==='decline')void answer(action);});
  const visibility=()=>{if(doc.hidden)suspend();else if(same()){blocked=false;void connect();scheduleRefresh();}};
  const auth=()=>{if(!same())destroy();};
  const resume=()=>{if(same()&&!doc.hidden){blocked=false;void connect();scheduleRefresh();}};
  const legacyHint=()=>{if(!healthy)scheduleRefresh();};
  function destroy(){if(stopped)return;stopped=true;stopChanges?.();suspend();doc.removeEventListener('visibilitychange',visibility);win.removeEventListener('pagehide',suspend);win.removeEventListener('pageshow',resume);win.removeEventListener('xiuxian:sparring-auth-changed',auth);win.removeEventListener('xiuxian:user-data-ready',auth);win.removeEventListener('xiuxian:sparring-invite',legacyHint);dialog.remove();style.remove();}
  doc.addEventListener('visibilitychange',visibility);win.addEventListener('pagehide',suspend);win.addEventListener('pageshow',resume);win.addEventListener('xiuxian:sparring-auth-changed',auth);win.addEventListener('xiuxian:user-data-ready',auth);win.addEventListener('xiuxian:sparring-invite',legacyHint);
  const stopChanges=subscribeChanges?.(packet=>{if(packet?.error)return;healthy=true;scheduleRefresh();});
  void connect();scheduleRefresh();return destroy;
}
