// Without the injected room and battle services this remains an offline preview.
import './manual-rules.js?v=20261129-skill-balance-v2';
import './weapon-presentation.js';
const Manuals=globalThis.QAManuals;
const portrait=gender=>'/assets/story/characters/player-'+(gender==='female'?'female':'male')+'-determined.png';
const mounted=new WeakMap();
const options=Object.freeze({
  visibility:Object.freeze([['private','私人房間'],['public','公開房間'],['friends','好友房間']]),
  battleMode:Object.freeze([['turnBased','回合制'],['realtime','即時制']]),
  powerMode:Object.freeze([['fair','公平切磋'],['free','自由切磋']]),
  mapId:Object.freeze([['courtyard','演武庭（7×7）'],['bamboo','青竹幽徑（9×7）'],['ruins','古陣遺墟（11×9）']]),
  series:Object.freeze([['single','單場決勝'],['bo3','三局兩勝'],['bo5','五局三勝']])
});
export const DEFAULT_SETTINGS=Object.freeze({visibility:'private',battleMode:'turnBased',powerMode:'fair',mapId:'courtyard',series:'single'});
export function previewSettings(input={}){
  return Object.fromEntries(Object.entries(options).map(([key,values])=>{
    const value=Object.hasOwn(input,key)?input[key]:DEFAULT_SETTINGS[key];
    if(!values.some(([id])=>id===value))throw new Error('不支援的切磋設定');
    return [key,value];
  }));
}
const labels=s=>Object.entries(options).map(([key,values])=>values.find(([id])=>id===(s[key]??DEFAULT_SETTINGS[key]))[1]);
const rules=s=>s.battleMode==='turnBased'
  ?'每輪雙方答相同兩題，優先從雙方待答題目緩衝合併隨機抽取；不足時依共同範圍補題。先完成者先行動。答對 +4、答錯 +1；每人行動 30 秒，後手答題倒數 50 秒。'
  :'不用答題；雙方同時行動，初始與上限體力 10，每秒恢復 1 點，單場 180 秒。';
const tabs={lobby:'切磋大廳',friends:'好友',history:'對戰紀錄'};
const fieldNames={visibility:'房間類型',battleMode:'戰鬥方式',powerMode:'戰力設定',mapId:'戰場',series:'賽制'};
export function mountSparringPreview(doc,{roomService=null,subscribeRoom=null,currentUid=null,openBattle=null,pilot=false,fairOnly=pilot,invitePopup=null}={}){
  if(!doc?.defaultView)return null;
  if(mounted.has(doc))return mounted.get(doc);
  const target=doc.querySelector('#page-gameplay .gameplay-entries');
  if(!target)return null;
  const win=doc.defaultView;
  const link=doc.createElement('link');link.rel='stylesheet';link.id='sparring-preview-style';
  link.href='/styles/sparring-lobby.css?v=20261210-room-weapon-art';doc.head.append(link);
  const entry=doc.createElement('button');entry.type='button';entry.id='gameplay-sparring-entry';
  entry.className='gameplay-dungeon-entry';entry.setAttribute('aria-expanded','false');
  entry.setAttribute('aria-controls','sparring-lobby');
  entry.innerHTML='<i class="fa-solid fa-chess-knight" aria-hidden="true"></i><span><strong>玩家切磋</strong><small>雙人對戰 · 武器與戰術練習</small></span><i class="fa-solid fa-chevron-right" aria-hidden="true"></i>';
  const launcher=target.querySelector('#gameplay-sparring-entry[data-sp-launcher]');
  if(launcher)launcher.replaceWith(entry);else target.append(entry);
  const shell=target.closest('.gameplay-shell')||target.parentElement;
  const root=doc.createElement('section');root.id='sparring-lobby';root.hidden=true;
  root.setAttribute('aria-labelledby','sparring-lobby-title');
  root.innerHTML=`<header class="sp-header"><div class="sp-heading"><h2 id="sparring-lobby-title">玩家切磋</h2><p class="sp-preview">開發預覽 · 尚未開放連線對戰</p></div><button type="button" data-sp="close" data-sect-back-source="portrait" aria-label="返回歷練"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg>返回</button></header>
    <nav class="sp-tabs" aria-label="切磋分頁">${Object.entries(tabs).map(([id,label])=>'<button type="button" data-sp-tab="'+id+'" aria-pressed="'+(id==='lobby')+'">'+label+'</button>').join('')}</nav>
    <div class="sp-content">
      <section data-sp-view="lobby"><div class="sp-lobby-grid">
        <div class="sp-lobby-tools">
          <section class="sp-card sp-match-card">
            <div class="sp-duel-banner">
              <svg class="sp-banner-sigil" viewBox="0 0 104 104" fill="none" aria-hidden="true">
                <circle cx="52" cy="52" r="46" stroke="currentColor" opacity=".45"/><circle cx="52" cy="52" r="37" stroke="currentColor" stroke-dasharray="2 5" opacity=".7"/>
                <path d="M52 3 101 52 52 101 3 52Z" stroke="currentColor" opacity=".35"/>
                <path d="m19 17 15 5 42 42-9 9-42-42-6-14Zm66 0-15 5-42 42 9 9 42-42 6-14Z" fill="currentColor" fill-opacity=".17" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
                <path d="m62 78 16-16m-8 8 12 12m-40-4L26 62m8 8L22 82" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
                <path d="M52 9v8m0 70v8M9 52h8m70 0h8" stroke="currentColor" stroke-width="2"/>
              </svg>
              <div class="sp-banner-copy"><span class="sp-banner-kicker">一對一 · 演武場</span><h3>以武會友</h3><p>御劍交鋒，論道見真章。</p></div>
            </div>
            <h3 class="sp-section-title">開始切磋</h3>
            <div data-sp-match-filters hidden><label>戰鬥方式<select data-sp-quick-mode><option value="turnBased">回合制</option><option value="realtime">即時制</option></select></label><label>戰力設定<select data-sp-quick-power><option value="fair">公平切磋</option><option value="free">自由切磋</option></select></label></div>
            <button type="button" class="sp-action-main" data-sp="quick"><i class="fa-solid fa-bolt" aria-hidden="true"></i><span><strong>快速切磋</strong><small>尋找對手 · 即刻交鋒</small></span><i class="fa-solid fa-chevron-right" aria-hidden="true"></i></button>
            <button type="button" class="sp-primary sp-action-main" data-sp="create"><i class="fa-solid fa-plus" aria-hidden="true"></i><span><strong>建立房間</strong><small>自訂戰場與規則</small></span><i class="fa-solid fa-chevron-right" aria-hidden="true"></i></button>
            <button type="button" data-sp="refresh" hidden><i class="fa-solid fa-rotate-right" aria-hidden="true"></i> 我的房間</button>
          </section>
        </div>
        <div class="sp-room-tools">
          <section class="sp-card sp-public-card"><div class="sp-card-head"><h3>公開房間</h3><button type="button" data-sp="list-public" aria-label="查看公開房間" hidden><i class="fa-solid fa-rotate-right" aria-hidden="true"></i> 更新</button></div><div data-sp-public><p>公開房間尚未接入；本預覽不顯示虛構玩家或房間。</p></div></section>
          <section class="sp-card sp-join-card"><h3>加入指定房間</h3><form data-sp-join><label for="sp-code">房間代碼</label><div class="sp-code"><input id="sp-code" maxlength="32" autocomplete="off" spellcheck="false" placeholder="輸入 16 位房間代碼"><button type="submit">加入</button></div></form></section>
        </div>
      </div></section>
      <section data-sp-view="friends" hidden><h3>好友切磋</h3><p data-sp-peer></p><p data-sp-friend-hint>好友邀請將在第 3 階段接入，目前不會發送通知。</p><button type="button" data-sp="invite-peer" hidden>邀請此好友</button><section class="sp-card"><div class="sp-card-head"><h3><i class="fa-solid fa-user-group" aria-hidden="true"></i>好友名單</h3><button type="button" data-sp="list-friends" hidden>查看好友</button></div><div data-sp-friends></div></section><section class="sp-card"><div class="sp-card-head"><h3><i class="fa-solid fa-envelope" aria-hidden="true"></i>切磋邀請</h3><button type="button" data-sp="list-invites" hidden>查看切磋邀請</button></div><div data-sp-invites></div></section></section>
      <section data-sp-view="history" hidden><h3>對戰紀錄</h3><p>切磋不影響正式鬥法排名或永久獎勵。</p><div data-sp-history></div><div class="sp-actions"><button type="button" data-sp="history-refresh" hidden>重新整理</button><button type="button" data-sp="history-more" hidden>載入更多</button></div></section>
      <section data-sp-view="create" hidden><h3 data-sp-settings-title>房間設定</h3><form data-sp-settings>
      ${Object.entries(options).map(([key,values])=>'<label>'+fieldNames[key]+'<select name="'+key+'">'+values.map(([id,label])=>'<option value="'+id+'">'+label+'</option>').join('')+'</select></label>').join('')}
      <p>1v1 · 免費 · 無永久資源獎勵</p><p data-sp-rules></p>
      <div class="sp-actions"><button type="button" data-sp="back">返回大廳</button><button type="submit" class="sp-primary">確認設定預覽</button></div></form></section>
      <section data-sp-view="room" hidden>
        <div class="sp-room-heading"><h3 data-sp-room-title>私人切磋房間</h3><span class="sp-room-count">參戰成員 <b data-sp-count></b></span></div>
        <section class="sp-room-info" aria-label="房間資訊">
          <div class="sp-room-identity"><small>房間代碼</small><strong data-sp-room-code></strong><small data-sp-room-expiry></small></div>
          <p data-sp-room-settings></p>
        </section>
        <div class="sp-actions sp-room-primary">
          <button type="button" data-sp="ready" hidden>準備</button>
          <button type="button" class="sp-primary" data-sp="start" hidden>開始切磋</button>
          <button type="button" class="sp-primary" data-sp="battle-preview" hidden>戰場介面預覽</button>
          <button type="button" class="sp-primary" data-sp="room-friends" hidden>邀請好友</button>
          <button type="button" class="sp-primary" data-sp="rematch-offer" hidden>邀請再戰</button>
          <button type="button" class="sp-primary" data-sp="rematch-accept" hidden>同意再戰</button>
          <button type="button" data-sp="rematch-decline" hidden>拒絕</button>
          <button type="button" data-sp="rematch-cancel" hidden>取消邀請</button>
        </div>
        <section class="sp-room-arena" aria-label="參戰成員">
          <div data-sp-members></div>
          <p data-sp-room-phase>目前僅集結隊伍，尚未開放戰鬥。</p>
        </section>
        <div class="sp-actions sp-room-secondary">
          <button type="button" data-sp="edit-settings" hidden><i class="fa-solid fa-sliders" aria-hidden="true"></i> 修改設定</button>
          <button type="button" data-sp="refresh-room"><i class="fa-solid fa-rotate-right" aria-hidden="true"></i> 重新整理</button>
          <button type="button" data-sp="leave">退出房間</button>
        </div>
      </section>
    </div><footer class="sp-notice" role="status" aria-live="polite" hidden></footer><button type="button" data-sp="retry" hidden>重試上次操作</button>`;
  shell.append(root);
  const isOpen=()=>!root.hidden;
  let previousPressed=[];
  const $=selector=>root.querySelector(selector), notice=$('.sp-notice'), form=$('[data-sp-settings]');
  if(fairOnly){
    $('.sp-preview').textContent=pilot?'受限測試 · 目前開放公平切磋':'1v1 · 目前開放公平切磋';
    for(const select of [form.elements.namedItem('powerMode'),$('[data-sp-quick-power]')]){
      const free=select.querySelector('option[value="free"]');if(free)free.disabled=true;
      select.value='fair';
    }
  }
  let focusBefore=null,room=null,pending=null,busy=false,generation=0,peerUid='',inviteDirty=false,editing=null;
  const reads=new Set(['status','list-public','list-friends','list-invites']);
  const connected=typeof roomService==='function', liveSync=connected&&typeof subscribeRoom==='function'&&typeof currentUid==='function';
  let owner=liveSync?currentUid():'',streamStop=null,streamKey='',streamEpoch=0,restoreAbort=null,restoreEpoch=0,restoreAgain=false;
  const retired=new Set();let inviteRequest=null,inviteQueued=false;
  let historyRequest=null,historyCursor=null,historyRows=[],rematchTimer=null;
  function clearHistory(){historyRequest?.abort();historyRequest=null;historyCursor=null;historyRows=[];$('[data-sp-history]').replaceChildren();$('[data-sp="history-more"]').hidden=true;}
  function renderHistory(){
    const list=$('[data-sp-history]');list.replaceChildren();
    if(!historyRows.length){list.textContent='目前沒有已結算的切磋紀錄。';return;}
    for(const entry of historyRows){
      const item=doc.createElement('article');item.className='sp-card sp-history-card';
      const heading=doc.createElement('h4'),result=doc.createElement('strong'),peer=doc.createElement('span');
      result.dataset.spOutcome=entry.outcome;result.textContent=({win:'勝利',loss:'落敗',draw:'平手'})[entry.outcome]||'未知';peer.textContent='對手：'+entry.opponentName;heading.append(result,peer);
      const meta=doc.createElement('p');meta.textContent=['battleMode','powerMode','mapId'].map(key=>options[key].find(([id])=>id===entry[key])?.[1]||'').join(' · ');
      const time=doc.createElement('small'),seconds=Math.floor(entry.durationMs/1000);time.textContent=new Date(entry.finishedAtMs).toLocaleString('zh-TW')+' · '+Math.floor(seconds/60)+' 分 '+seconds%60+' 秒';
      item.append(heading,meta,time);list.append(item);
    }
  }
  async function loadHistory(more=false){
    if(!connected||!isOpen()||!sameOwner()||more&&(!historyCursor||historyRequest))return;
    if(!more)clearHistory();
    const controller=new AbortController(),token=generation,account=owner;historyRequest=controller;
    try{
      const result=await roomService('list-history',{limit:20,...(more?{cursor:historyCursor}:{})},controller.signal);
      if(historyRequest!==controller||controller.signal.aborted||token!==generation||!sameOwner()||account!==owner||!isOpen())return;
      const seen=new Set(historyRows.map(e=>e.receiptId));for(const e of result.history||[])if(!seen.has(e.receiptId)){historyRows.push(e);seen.add(e.receiptId);}
      historyCursor=result.nextCursor||null;renderHistory();$('[data-sp="history-more"]').hidden=!historyCursor;
    }catch(error){if(historyRequest===controller&&!controller.signal.aborted&&isOpen()&&sameOwner())announce(error.message||'切磋紀錄讀取失敗');}
    finally{if(historyRequest===controller)historyRequest=null;}
  }
  const key=r=>r?r.id+':'+r.seatId:'';
  function stopStream(){streamEpoch++;streamStop?.();streamStop=null;streamKey='';}
  function stopRestore(){restoreEpoch++;restoreAbort?.abort();restoreAbort=null;}
  function stopSync(){clearTimeout(rematchTimer);rematchTimer=null;stopStream();stopRestore();inviteRequest?.abort();inviteRequest=null;inviteQueued=false;clearHistory();}
  function sameOwner(){if(!liveSync||currentUid()===owner)return true;reset();owner=currentUid();return false;}
  function syncStream(){
    if(!liveSync||!isOpen()||doc.hidden||!room||!owner||!sameOwner()){stopStream();return;}
    const k=key(room);if(k===streamKey)return;
    stopStream();streamKey=k;const epoch=streamEpoch;
    try{streamStop=subscribeRoom(room,next=>{
      if(epoch!==streamEpoch||!sameOwner()||!isOpen()||key(room)!==k||key(next)!==k||next.revision<=room.revision)return;
      stopRestore();renderRoom(next,true);
    },error=>{if(epoch===streamEpoch&&sameOwner()&&isOpen())announce(error.message);},error=>{
      if(epoch!==streamEpoch||!sameOwner())return;
      retired.add(k);stopSync();renderRoom(null,true);
      if(error.status===401||error.status===403){announce(error.message);return;}
      if(busy)restoreAgain=true;else void restore();
    });}catch(error){stopStream();if(isOpen())announce(error.message);}
  }
  async function restore(){
    if(!liveSync||!isOpen()||doc.hidden||!sameOwner()||!owner)return;
    if(busy){restoreAgain=true;return;}
    stopRestore();const epoch=restoreEpoch,token=generation,controller=new AbortController();restoreAbort=controller;
    const prior=room;
    try{
      const result=await roomService('status',{},controller.signal);
      if(epoch!==restoreEpoch||token!==generation||!sameOwner()||!isOpen()||doc.hidden)return;
      const next=result.room||null;
      if(next&&next.viewerUid!==owner)return;
      if(prior&&!next)retired.add(key(prior));
      renderRoom(next,true);syncStream();
    }catch(error){if(epoch===restoreEpoch&&token===generation&&sameOwner()&&isOpen()&&!controller.signal.aborted)announce(error.message||'切磋房間恢復失敗');}
    finally{if(restoreAbort===controller)restoreAbort=null;}
  }
  if(connected){
    $('[data-sp="refresh"]').hidden=false;$('[data-sp="history-refresh"]').hidden=false;
    for(const key of ['list-public','list-friends','list-invites','room-friends'])$('[data-sp="'+key+'"]').hidden=false;
    $('[data-sp-match-filters]').hidden=false;
    $('[data-sp-public]').textContent='點擊更新，查看可加入的房間。';
    $('[data-sp-friend-hint]').textContent='先建立或加入房間；僅房主可邀請好友。';
    form.querySelector('button[type="submit"]').textContent='建立房間';
  }
  function announce(text=''){notice.textContent=text;notice.hidden=!text;}
  function values(){return previewSettings(Object.fromEntries(Object.keys(options).map(k=>[k,form.elements.namedItem(k).value])));}
  function updateRules(){$('[data-sp-rules]').textContent=rules(values());}
  function settingsForm(edit=false){
    editing=edit&&room?{roomId:room.id,seatId:room.seatId,expectedRevision:room.revision,settings:{...room.settings}}:null;
    form.reset();const v=form.elements.namedItem('visibility');v.disabled=!!editing;
    if(editing)for(const [key,value] of Object.entries({...room.settings,visibility:room.visibility}))if(form.elements.namedItem(key))form.elements.namedItem(key).value=value;
    $('[data-sp-settings-title]').textContent=editing?'修改房間設定':'房間設定';
    form.querySelector('button[type="submit"]').textContent=editing?'儲存設定':connected?'建立房間':'確認設定預覽';
    show('create');updateRules();
  }
  function show(view,moveFocus=true){
    if(view==='room'&&!room)view='lobby';
    const selected=$('[data-sp-view="'+view+'"]'),changed=selected.hidden;
    for(const section of root.querySelectorAll('[data-sp-view]'))section.hidden=section!==selected;
    if(changed)$('.sp-content').scrollTop=0;
    for(const button of root.querySelectorAll('[data-sp-tab]'))button.setAttribute('aria-pressed',String(button.dataset.spTab===(['create','room'].includes(view)?'lobby':view)));
    announce();
    if(moveFocus){
      (selected.querySelector('button,select,input')||$('[data-sp-tab="'+view+'"]'))?.focus({preventScroll:changed});
    }
  }
  const battleReady=r=>r?.matchId&&r.powerCaptured&&['turnBased','realtime'].includes(r.settings?.battleMode);
  let entering=false;
  async function enterBattle(){
    if(entering||!isOpen()||!sameOwner()||typeof openBattle!=='function'||!battleReady(room))return;
    const target=room,token=generation;
    const input={matchId:target.matchId,seatId:target.seatId,...(target.settings.battleMode==='realtime'?{battleMode:'realtime'}:{})};
    entering=true;close();
    let ok=false;
    try{ok=(await openBattle(input))!==false;}catch(_){}
    finally{entering=false;}
    if(!ok&&token===generation&&sameOwner()&&room?.matchId===target.matchId&&doc.getElementById('page-gameplay')?.classList.contains('active-page')){
      open();announce('無法進入戰場，請按「進入切磋戰場」重試。');
    }
  }
  function renderRoom(next,background=false){
    if(liveSync&&next&&(next.viewerUid!==owner||retired.has(key(next))))return;
    const prior=room,same=key(prior)===key(next);
    if(next&&same&&next.revision<prior.revision){if(background)return;next=prior;}
    if(background&&next&&same&&next.revision===prior.revision&&next.rematch?.id===prior.rematch?.id)return;
    if(liveSync&&!same){stopStream();if(prior)retired.add(key(prior));}
    room=next;clearTimeout(rematchTimer);rematchTimer=null;
    if(!isOpen())return;
    if(room?.rematch){const captured=room.rematch.id;rematchTimer=setTimeout(()=>{if(isOpen()&&room?.rematch?.id===captured)renderRoom({...room,rematch:null},true);},Math.max(0,Math.min(30000,room.rematch.remainingMs||0)));}
    if(!room){if(prior||!background){editing=null;show('lobby');}updateBusy();return;}
    $('[data-sp-room-title]').textContent=({private:'私人',public:'公開',friends:'好友'}[room.visibility]||'')+'切磋房間';
    $('[data-sp-room-code]').textContent=room.code;
    $('[data-sp-count]').textContent=room.members.length+'/2';
    $('[data-sp-room-settings]').textContent=labels({...room.settings,visibility:room.visibility}).join(' · ');
    $('[data-sp-room-expiry]').textContent='有效期限：'+new Date(room.expiresAtMs).toLocaleString('zh-TW');
    const list=$('[data-sp-members]');list.replaceChildren();
    // The viewer is always on the left; empty seats are explicitly marked,
    // never represented as another player or a ready state.
    const members=[...room.members].sort((a,b)=>Number(b.uid===room.viewerUid)-Number(a.uid===room.viewerUid));
    for(const member of members){
      const line=doc.createElement('p');line.className='sp-duelist';line.dataset.ready=String(member.ready);
      line.dataset.self=String(member.uid===room.viewerUid);
      const avatar=doc.createElement('span');avatar.className='sp-duelist-emblem';avatar.setAttribute('aria-hidden','true');
      avatar.innerHTML='<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M24 3 45 24 24 45 3 24Z"/><path d="m15 33 17-17 3-7-7 3-17 17m6-2 6 6m-9 1 4 4"/></svg>';
      const name=doc.createElement('strong');name.textContent=(member.uid===room.hostUid?'房主':'訪客')+(member.uid===room.viewerUid?'（我方）':'');
      const status=doc.createElement('span');status.className='sp-duelist-status';status.textContent=member.ready?'已準備':'未準備';
      if(member.appearance){
        const figure=doc.createElement('img');figure.className='sp-duelist-portrait';figure.alt='';
        figure.src=portrait(member.appearance.gender);figure.decoding='async';
        figure.addEventListener('error',()=>figure.replaceWith(avatar),{once:true});
        line.append(figure);
      }else line.append(avatar);
      line.append(name,status);
      const gear=doc.createElement('span');gear.className='sp-duelist-gear';
      const ids=Array.isArray(member.appearance?.weaponIds)?member.appearance.weaponIds.slice(0,2):[];
      for(const id of ids){
        if(typeof id!=='string'||!Object.hasOwn(Manuals.BY_BOOK,id))continue;
        const item=doc.createElement('span');item.className='sp-duelist-weapon';
        const art=globalThis.QAWeaponPresentation.art(id);
        if(art){
          const icon=doc.createElement('img');icon.src=art;icon.alt='';icon.decoding='async';
          icon.addEventListener('error',()=>icon.remove(),{once:true});
          item.append(icon);
        }
        const title=doc.createElement('span');title.textContent=Manuals.BY_BOOK[id].name;item.append(title);gear.append(item);
      }
      if(!gear.children.length)gear.textContent=member.appearance?'未裝備武器':'武器資料尚未同步';
      line.append(gear);list.append(line);
    }
    if(members.length===1){
      const empty=doc.createElement('div');empty.className='sp-duelist sp-duelist-empty';
      empty.innerHTML='<span class="sp-duelist-emblem" aria-hidden="true">+</span><strong>等待對手</strong><span class="sp-duelist-status">尚未加入</span>';
      list.append(empty);
    }
    const reserved=!!room.matchId;
    $('[data-sp-room-phase]').textContent=reserved?(room.powerCaptured?(fairOnly?'雙方戰力已鎖定，可以進入切磋戰場。':'場次已建立，雙方戰力已鎖定；尚未開放實戰。'):'場次已建立（待戰力快照與戰鬥引擎接入），尚未開放實戰。'):room.status==='ready'?'雙方已準備，等待房主開始。':room.members.length<2?'等待對手加入房間。':'雙方準備後即可開始；修改設定會取消準備。';
    if(room.status==='finished'){
      const series=room.series,o=room.rematch;
      $('[data-sp-room-phase]').textContent='本場已結算。'+(series&&series.maxGames>1?' 系列賽 '+series.selfWins+' : '+series.opponentWins+'（'+series.played+'/'+series.maxGames+' 局）'+(series.complete?' · 系列賽結束：'+({win:'勝利',loss:'落敗',draw:'平手'}[series.winner]||''):''):'')+
        (o?(o.offeredBySelf?' · 等待對手同意':' · 對手邀請再戰')+'（30 秒內有效）':'');
    }
    $('[data-sp="battle-preview"]').textContent=room.status==='finished'?'查看切磋結果':'進入切磋戰場';
    $('[data-sp="leave"]').textContent=room.status==='finished'?'返回大廳':reserved?'取消場次並退出':'退出房間';
    if(!background||!same||room.matchId&&!prior?.matchId){editing=null;show('room');}
    updateBusy();syncStream();
    // A waiting seat follows the authoritative start event once. Restored
    // matches and finished series keep their existing manual entry controls.
    if(same&&prior&&!prior.matchId&&room.status==='active'&&battleReady(room)&&!doc.hidden)void enterBattle();
  }
  function row(container,text,actions){
    const line=doc.createElement('div');line.className='sp-discovery-row';
    const label=doc.createElement('p');label.textContent=text;line.append(label);
    for(const [title,action,key,value] of actions){
      const button=doc.createElement('button');button.type='button';button.textContent=title;
      button.dataset.sp=action;button.dataset[key]=value;button.dataset.spMutation='true';line.append(button);
    }
    container.append(line);
  }
  function renderPublic(rooms){
    const container=$('[data-sp-public]');container.replaceChildren();
    if(!rooms.length)container.textContent='目前沒有可加入的公開房間。';
    for(const r of rooms)row(container,labels({...r.settings,visibility:'public'}).join(' · ')+' · '+r.memberCount+'/2',[['加入','join-public','roomId',r.id]]);
  }
  function renderFriends(friends){
    const container=$('[data-sp-friends]');container.replaceChildren();
    if(!friends.length)container.textContent='目前沒有可邀請的好友。';
    for(const f of friends)row(container,f.name,[['邀請','invite-friend','peerUid',f.uid]]);
  }
  function renderInvites(invites){
    const container=$('[data-sp-invites]');container.replaceChildren();entry.removeAttribute('data-sp-unread');
    if(!invites.length)container.textContent='目前沒有待處理的切磋邀請。';
    for(const i of invites){
      const incoming=i.direction==='incoming';
      row(container,(incoming?'來自 ':'已邀請 ')+i.peerName+' · '+labels({...i.settings,visibility:'private'}).slice(1).join(' · '),
        incoming?[['接受','accept','inviteId',i.id],['拒絕','decline','inviteId',i.id]]:[['撤銷','revoke','inviteId',i.id]]);
    }
  }
  function invite(uid){
    if(!room||room.matchId||room.viewerUid!==room.hostUid||room.members.length!==1){announce('請先建立尚未滿員的房間，再邀請好友。');return;}
    void send('invite',{roomId:room.id,targetUid:uid});
  }
  function updateBusy(){
    for(const button of root.querySelectorAll('[data-sp="create"],[data-sp="refresh"],[data-sp="refresh-room"],[data-sp="leave"],[data-sp="quick"],[data-sp="list-public"],[data-sp="list-invites"],[data-sp="list-friends"],[data-sp="invite-peer"],[data-sp-mutation], [data-sp-join] button,[data-sp-settings] button[type="submit"]'))button.disabled=busy;
    const host=!!room&&room.viewerUid===room.hostUid, reserved=!!room?.matchId, both=room?.members.length===2;
    const me=room?.members.find(m=>m.uid===room.viewerUid);
    const edit=$('[data-sp="edit-settings"]'),ready=$('[data-sp="ready"]'),start=$('[data-sp="start"]'),inviteButton=$('[data-sp="room-friends"]');
    edit.hidden=!connected||!host||reserved;edit.disabled=busy||!host||reserved;
    ready.hidden=!connected||!room||reserved;ready.disabled=busy||!both||reserved;
    ready.textContent=me?.ready?'取消準備':'準備';
    start.hidden=!connected||!host||reserved;start.disabled=busy||room?.status!=='ready'||!both||!room.members.every(m=>m.ready);
    $('[data-sp="battle-preview"]').hidden=typeof openBattle!=='function'||!reserved||!room.powerCaptured||!['turnBased','realtime'].includes(room.settings.battleMode);
    inviteButton.hidden=!connected||!host||reserved||both;inviteButton.disabled=busy;
    const rematch=room?.rematch||null;
    for(const action of ['offer','accept','decline','cancel']){const button=$('[data-sp="rematch-'+action+'"]');button.hidden=!connected||!room?.canRematch||!(action==='offer'?!rematch:action==='cancel'?rematch?.offeredBySelf:rematch&&!rematch.offeredBySelf);button.disabled=busy;}
    // Invite is the primary action until another player joins.
    // Keep the actual ready/start controls and their server-authorized states.
    const primary=$('.sp-room-primary');
    primary.dataset.waiting=String(!!room&&!reserved&&!both);
    ready.classList.toggle('sp-primary',!host);
    $('[data-sp="retry"]').hidden=!pending;
    $('[data-sp="retry"]').disabled=busy;
  }
  async function send(action,payload={}){
    if(!connected||busy||!sameOwner())return;
    if(action==='status'&&liveSync){void restore();return;}
    if(!reads.has(action)&&pending){
      announce('上次操作尚未確認，請先重試。');return;
    }
    if(!reads.has(action)){
      const operationId=win.crypto.randomUUID();
      pending={action,payload:{...payload,operationId}};
    }
    return execute(reads.has(action)?{action,payload}:pending);
  }
  async function execute(request){
    if(!connected||busy||!request)return;
    const token=generation;if(liveSync&&!sameOwner())return;
    if(liveSync&&!reads.has(request.action)){stopRestore();if(inviteRequest){inviteRequest.abort();inviteRequest=null;inviteQueued=false;inviteDirty=true;}}
    busy=true;updateBusy();
    try{
      if(room?.settings?.battleMode==='turnBased'&&
        (request.action==='ready'&&request.payload.ready||['start','rematch-offer','rematch-accept'].includes(request.action))){
        // HTTP carries full signed receipts; do not put these into the small
        // WebSocket room RPC. A failed upload must not lock the lobby.
        try{await win.QASoloQuestionQueue?.publishSparringBuffer?.(request.payload.roomId,request.payload.seatId);}catch(_){}
        if(token!==generation||!sameOwner())return;
      }
      const result=await roomService(request.action,request.payload);
      if(token!==generation||!sameOwner())return;
      if(request===pending)pending=null;
      if(request.action==='list-public')renderPublic(result.rooms||[]);
      else if(request.action==='list-friends')renderFriends(result.friends||[]);
      else if(request.action==='list-invites')renderInvites(result.invites||[]);
      else if(['invite','decline','revoke'].includes(request.action)){
        if(isOpen())announce(request.action==='invite'?'切磋邀請已送出':request.action==='decline'?'已拒絕邀請':'已撤銷邀請');
        inviteDirty=true;
      }else{
        const next=result.room||null;
        if(liveSync&&result.replayed&&!next&&request.action!=='leave'){restoreAgain=true;}
        else renderRoom(next);
        if(request.action==='accept')inviteDirty=true;
      }
      return {ok:true,result};
    }catch(error){
      if(token!==generation||!sameOwner())return;
      if(request===pending&&Number(error?.status)>=400&&Number(error?.status)<500)pending=null;
      if(liveSync&&error?.status===409)restoreAgain=true;
      if(isOpen())announce(error?.message||'切磋房間連線失敗');
      return {ok:false,error};
    }finally{
      if(token===generation){busy=false;updateBusy();if(restoreAgain&&isOpen()){restoreAgain=false;void restore();}if(inviteDirty&&isOpen()){inviteDirty=false;if(liveSync)void refreshInvitesQuiet();else void send('list-invites');}}
    }
  }
  function open(view='lobby',peerName='',targetUid=''){
    if(!isOpen()){
      win.dispatchEvent(new win.CustomEvent('xiuxian:sparring-menu-opened'));
      if(liveSync&&!sameOwner())owner=currentUid();
      focusBefore=doc.activeElement;
      peerUid=targetUid;$('[data-sp="invite-peer"]').hidden=!connected||!peerUid;
      $('[data-sp-peer]').textContent=peerName?'邀請對象：'+peerName:'';
      form.reset();$('[data-sp-join]').reset();updateRules();show(view,false);
      previousPressed=[...target.querySelectorAll('button[aria-pressed]')].filter(b=>b!==entry).map(b=>[b,b.getAttribute('aria-pressed')]);
      for(const [b] of previousPressed)b.setAttribute('aria-pressed','false');
      shell.dataset.sparringActive='true';root.hidden=false;entry.setAttribute('aria-expanded','true');entry.setAttribute('aria-pressed','true');
      const page=doc.getElementById('page-gameplay');if(page)page.scrollTop=0;
      // V3 exposes the global Back; keep keyboard focus on a visible tab.
      (doc.body.classList.contains('sect-v3-ready')?$('[data-sp-tab="'+(['create','room'].includes(view)?'lobby':view)+'"]'):$('[data-sp="close"]'))?.focus({preventScroll:true});
      if(connected){if(room&&view==='lobby')renderRoom(room);if(liveSync){void restore();syncStream();}else if(view==='lobby')void send('status');if(view==='friends')void send('list-invites');if(view==='history')void loadHistory();updateBusy();}
    }
  }
  function close(){
    if(!isOpen())return;
    root.hidden=true;delete shell.dataset.sparringActive;entry.setAttribute('aria-expanded','false');entry.removeAttribute('aria-pressed');
    for(const [b,value] of previousPressed)if(b.isConnected)b.setAttribute('aria-pressed',value);previousPressed=[];
    resetView();
  }
  const onCategoryClick=event=>{const button=event.target.closest?.('button');if(isOpen()&&button&&button!==entry&&target.contains(button))close();};
  doc.addEventListener('click',onCategoryClick,true);
  // Disabling the focused Ready button during a live update may return focus
  // to body. Escape must still dismiss the active inline lobby in that case,
  // without stealing Escape from another focused control or open dialog.
  const onEscape=event=>{
    if(!isOpen()||event.key!=='Escape'||event.defaultPrevented||doc.querySelector('dialog[open]'))return;
    const focus=doc.activeElement;
    if(root.contains(focus)||!focus||focus===doc.body||focus===doc.documentElement){event.preventDefault();close();}
  };
  doc.addEventListener('keydown',onEscape);
  entry.addEventListener('click',()=>open());
  const returnLobby=event=>{if(!event.detail?.keepRoom)renderRoom(null);const page=doc.getElementById('page-gameplay');if(page&&!page.classList.contains('active-page'))win.switchToPage?.('page-gameplay');open();};
  win.addEventListener('xiuxian:sparring-return-lobby',returnLobby);
  function resetView(){stopSync();restoreAgain=false;editing=null;form.elements.namedItem('visibility').disabled=false;peerUid='';$('[data-sp="invite-peer"]').hidden=true;announce();$('[data-sp-peer]').textContent='';form.reset();$('[data-sp-join]').reset();show('lobby',false);if(focusBefore?.isConnected)focusBefore.focus({preventScroll:true});focusBefore=null;}
  root.addEventListener('click',event=>{
    const button=event.target.closest('button');if(!button||!root.contains(button))return;
    if(button.dataset.spTab){if(button.dataset.spTab==='lobby'&&room)renderRoom(room);else show(button.dataset.spTab);if(connected&&button.dataset.spTab==='friends')void send('list-invites');if(connected&&button.dataset.spTab==='history')void loadHistory();return;}
    switch(button.dataset.sp){
      case 'close':close();break;
      case 'history-refresh':void loadHistory();break;
      case 'history-more':void loadHistory(true);break;
      case 'create':if(room){renderRoom(room);break;}settingsForm();break;
      case 'edit-settings':if(room&&room.viewerUid===room.hostUid&&!room.matchId)settingsForm(true);break;
      case 'ready':if(room&&!room.matchId){const me=room.members.find(m=>m.uid===room.viewerUid);if(me)void send('ready',{roomId:room.id,seatId:room.seatId,settingsVersion:room.settingsVersion,readyVersion:room.readyVersion,ready:!me.ready});}break;
      case 'start':if(room&&room.viewerUid===room.hostUid&&room.status==='ready'&&!room.matchId)void send('start',{roomId:room.id,seatId:room.seatId,expectedRevision:room.revision});break;
      case 'battle-preview':void enterBattle();break;
      case 'rematch-offer':case 'rematch-accept':case 'rematch-decline':case 'rematch-cancel':if(room?.canRematch){const action=button.dataset.sp;void send(action,{roomId:room.id,seatId:room.seatId,matchId:room.matchId,...(action==='rematch-offer'?{expectedRevision:room.revision}:{offerId:room.rematch?.id})});}break;
      case 'refresh':case 'refresh-room':void send('status');break;
      case 'leave':if(room)void send('leave',{roomId:room.id,seatId:room.seatId});break;
      case 'retry':void execute(pending);break;
      case 'back':if(editing&&room)renderRoom(room);else show('lobby');break;
      case 'quick':if(connected){void send('quick',{settings:{battleMode:$('[data-sp-quick-mode]').value,powerMode:$('[data-sp-quick-power]').value}});break;}announce('快速切磋尚未開放，不會開始配對。');break;
      case 'list-public':case 'list-friends':case 'list-invites':void send(button.dataset.sp);break;
      case 'join-public':void send('join-public',{roomId:button.dataset.roomId});break;
      case 'room-friends':show('friends');void send('list-friends');break;
      case 'invite-peer':invite(peerUid);break;
      case 'invite-friend':invite(button.dataset.peerUid);break;
      case 'accept':case 'decline':case 'revoke':void send(button.dataset.sp,{inviteId:button.dataset.inviteId});break;
    }
  });
  form.addEventListener('change',updateRules);
  form.addEventListener('submit',event=>{event.preventDefault();const {visibility,...settings}=values();if(connected){if(editing){const {settings:original,...base}=editing;void send('set-settings',{...base,settings:{...original,...settings}});}else void send('create',{visibility,settings});return;}announce('設定預覽：'+labels(values()).join(' · ')+'。尚未建立房間。');});
  $('[data-sp-join]').addEventListener('submit',event=>{event.preventDefault();const code=$('#sp-code').value.trim();if(connected){if(!/^[a-fA-F0-9]{16}$/.test(code)){announce('請輸入16位房間代碼');return;}void send('join',{code});return;}announce(code?'房間代碼服務尚未開放，不會加入房間。':'請輸入房間代碼。');});
  const friendEntries=new Set();
  function friend(event){
    const {container,uid,name,closeProfile}=event.detail||{};
    if(!container?.isConnected||container.ownerDocument!==doc||typeof uid!=='string'||!uid||container.querySelector('[data-sp-friend-entry]'))return;
    const button=doc.createElement('button');button.type='button';button.className='friend-request-action sp-friend-entry';button.dataset.spFriendEntry='true';button.textContent='邀請切磋';
    button.addEventListener('click',()=>{closeProfile?.();if(isOpen())close();win.switchToPage?.('page-gameplay');open('friends',typeof name==='string'?name.slice(0,64):'道友',uid);});
    container.append(button);friendEntries.add(button);
    for(const item of friendEntries)if(!item.isConnected)friendEntries.delete(item);
  }
  win.addEventListener('xiuxian:sparring-friend-profile',friend);
  async function refreshInvitesQuiet(){
    if(!isOpen()||!sameOwner())return;
    if(busy){inviteDirty=true;return;}
    if(inviteRequest){inviteQueued=true;return;}
    const token=generation,controller=new AbortController();inviteRequest=controller;
    try{const result=await roomService('list-invites',{},controller.signal);if(token===generation&&sameOwner()&&isOpen()&&!controller.signal.aborted)renderInvites(result.invites||[]);}
    catch(error){if(token===generation&&sameOwner()&&isOpen()&&!controller.signal.aborted)announce(error.message||'切磋邀請讀取失敗');}
    finally{if(inviteRequest===controller){inviteRequest=null;if(inviteQueued){inviteQueued=false;void refreshInvitesQuiet();}}}
  }
  const onInvite=()=>{if(!connected||!sameOwner())return;entry.setAttribute('data-sp-unread','true');if(isOpen()){if(liveSync)void refreshInvitesQuiet();else if(busy)inviteDirty=true;else void send('list-invites');}};
  win.addEventListener('xiuxian:sparring-invite',onInvite);
  function reset(){generation++;stopSync();retired.clear();restoreAgain=false;if(liveSync)owner=currentUid();room=null;editing=null;pending=null;busy=false;peerUid='';inviteDirty=false;entry.removeAttribute('data-sp-unread');$('[data-sp="invite-peer"]').hidden=true;for(const key of ['public','friends','invites'])$('[data-sp-'+key+']').replaceChildren();updateBusy();$('[data-sp-room-code]').textContent='';$('[data-sp-members]').replaceChildren();$('[data-sp-room-settings]').textContent='';$('[data-sp-room-expiry]').textContent='';$('[data-sp-count]').textContent='';close();form.reset();$('[data-sp-join]').reset();$('[data-sp-peer]').textContent='';for(const item of friendEntries)item.remove();friendEntries.clear();}
  const pageSwitch=event=>{if(event.detail?.pageId&&event.detail.pageId!=='page-gameplay')close();};
  win.addEventListener('xiuxian:page-switched',pageSwitch);
  win.addEventListener('xiuxian:tower-menu-opened',close);
  win.addEventListener('xiuxian:user-data-ready',reset);
  const authChanged=()=>{if(liveSync&&currentUid()!==owner)reset();};
  win.addEventListener('xiuxian:sparring-auth-changed',authChanged);
  const visibility=()=>{if(doc.hidden)stopSync();else if(isOpen()&&sameOwner()){void restore();syncStream();}};
  const pageHide=()=>stopSync();
  const pageShow=()=>{if(isOpen()&&sameOwner()){void restore();syncStream();}};
  doc.addEventListener('visibilitychange',visibility);win.addEventListener('pagehide',pageHide);win.addEventListener('pageshow',pageShow);
  async function respondInvite(action,inviteId){
    if(!connected||!sameOwner()||!['accept','decline'].includes(action))throw Error('切磋邀請暫時無法處理');
    if(busy)throw Error('正在處理其他切磋操作，請稍後重試');
    if(pending&&(pending.action!==action||pending.payload.inviteId!==inviteId))throw Error('請先完成上次切磋操作');
    const response=await (pending?execute(pending):send(action,{inviteId}));
    if(!response?.ok)throw response?.error||Error('切磋邀請操作未完成');
    if(action==='accept'){
      if(!response.result?.room)throw Error('切磋房間已失效，請重新查看邀請');
      const page=doc.getElementById('page-gameplay');
      if(page&&!page.classList.contains('active-page'))win.switchToPage?.('page-gameplay');
      open();if(room)renderRoom(room);
    }
  }
  let stopPopup=()=>{};
  if(connected&&liveSync&&typeof invitePopup==='function'){
    try{stopPopup=invitePopup(doc,{requestRoom:roomService,currentUid,respondInvite,onInvites:invites=>{
      if(!sameOwner())return;
      renderInvites(invites);
      if(!isOpen()&&invites.some(i=>i.direction==='incoming'))entry.setAttribute('data-sp-unread','true');
    }});}catch(_){}
  }
  const controller={entry,root,open,close,destroy(){stopPopup();reset();doc.removeEventListener('click',onCategoryClick,true);doc.removeEventListener('keydown',onEscape);win.removeEventListener('xiuxian:sparring-return-lobby',returnLobby);doc.removeEventListener('visibilitychange',visibility);win.removeEventListener('pagehide',pageHide);win.removeEventListener('pageshow',pageShow);win.removeEventListener('xiuxian:sparring-friend-profile',friend);win.removeEventListener('xiuxian:sparring-invite',onInvite);win.removeEventListener('xiuxian:page-switched',pageSwitch);win.removeEventListener('xiuxian:tower-menu-opened',close);win.removeEventListener('xiuxian:user-data-ready',reset);win.removeEventListener('xiuxian:sparring-auth-changed',authChanged);root.remove();if(launcher&&entry.isConnected)entry.replaceWith(launcher);else entry.remove();link.remove();mounted.delete(doc);}};
  mounted.set(doc,controller);return controller;
}
