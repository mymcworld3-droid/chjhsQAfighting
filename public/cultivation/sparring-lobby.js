// A1: private UI preview. No boot side effects, identity reads, network,
// persistent state, real room creation, matchmaking or invitation delivery.
const mounted=new WeakMap();
const options=Object.freeze({
  visibility:Object.freeze([['private','私人房間'],['public','公開房間'],['friends','好友房間']]),
  battleMode:Object.freeze([['turnBased','回合制'],['realtime','即時制']]),
  powerMode:Object.freeze([['fair','公平切磋'],['free','自由切磋']]),
  mapId:Object.freeze([['courtyard','演武庭（7×7）'],['bamboo','青竹幽徑（9×7）'],['ruins','古陣遺墟（11×9）']])
});
export const DEFAULT_SETTINGS=Object.freeze({visibility:'private',battleMode:'turnBased',powerMode:'fair',mapId:'courtyard'});
export function previewSettings(input={}){
  return Object.fromEntries(Object.entries(options).map(([key,values])=>{
    const value=Object.hasOwn(input,key)?input[key]:DEFAULT_SETTINGS[key];
    if(!values.some(([id])=>id===value))throw new Error('不支援的切磋設定');
    return [key,value];
  }));
}
const labels=s=>Object.entries(options).map(([key,values])=>values.find(([id])=>id===s[key])[1]);
const rules=s=>s.battleMode==='turnBased'
  ?'雙方同時各答兩題；先完成者先行動。答對 +4、答錯 +1；每人行動 30 秒，後手答題倒數 50 秒。'
  :'不用答題；雙方同時行動，初始與上限體力 10，每秒恢復 1 點，單場 180 秒。';
const tabs={lobby:'切磋大廳',friends:'好友',history:'對戰紀錄'};
const fieldNames={visibility:'房間類型',battleMode:'戰鬥方式',powerMode:'戰力設定',mapId:'戰場'};
export function mountSparringPreview(doc){
  if(!doc?.defaultView)return null;
  if(mounted.has(doc))return mounted.get(doc);
  const target=doc.querySelector('#page-gameplay .gameplay-entries');
  if(!target)return null;
  const win=doc.defaultView;
  const link=doc.createElement('link');link.rel='stylesheet';link.id='sparring-preview-style';
  link.href='/styles/sparring-lobby.css?v=20261201-a1';doc.head.append(link);
  const entry=doc.createElement('button');entry.type='button';entry.id='gameplay-sparring-entry';
  entry.className='gameplay-dungeon-entry';entry.setAttribute('aria-haspopup','dialog');
  entry.setAttribute('aria-controls','sparring-lobby');
  entry.innerHTML='<i class="fa-solid fa-chess-knight" aria-hidden="true"></i><span><strong>玩家切磋</strong><small>雙人對戰 · 武器與戰術練習</small></span><i class="fa-solid fa-chevron-right" aria-hidden="true"></i>';
  target.append(entry);
  const root=doc.createElement('dialog');root.id='sparring-lobby';
  root.setAttribute('aria-labelledby','sparring-lobby-title');
  root.innerHTML=`<header class="sp-header"><div><small>青雲問道 · 以武會友</small><h2 id="sparring-lobby-title">玩家切磋</h2></div><button type="button" data-sp="close" aria-label="收起玩家切磋">×</button></header>
    <p class="sp-preview">開發預覽 · 尚未開放連線對戰</p>
    <nav class="sp-tabs" aria-label="切磋分頁">${Object.entries(tabs).map(([id,label])=>'<button type="button" data-sp-tab="'+id+'" aria-pressed="'+(id==='lobby')+'">'+label+'</button>').join('')}</nav>
    <div class="sp-content">
      <section data-sp-view="lobby"><div class="sp-actions"><button type="button" class="sp-primary" data-sp="create">建立房間</button><button type="button" data-sp="quick">快速切磋</button></div>
      <form data-sp-join><label for="sp-code">房間代碼</label><div class="sp-code"><input id="sp-code" maxlength="32" autocomplete="off" spellcheck="false" placeholder="輸入房間代碼"><button type="submit">加入</button></div></form>
      <section class="sp-card"><h3>公開房間</h3><p>公開房間尚未接入；本預覽不顯示虛構玩家或房間。</p></section></section>
      <section data-sp-view="friends" hidden><h3>好友切磋</h3><p data-sp-peer></p><p>好友邀請將在第 3 階段接入，目前不會發送通知。</p></section>
      <section data-sp-view="history" hidden><h3>對戰紀錄</h3><p>尚未接入戰績服務；切磋不影響正式鬥法排名。</p></section>
      <section data-sp-view="create" hidden><h3>房間設定</h3><form data-sp-settings>
      ${Object.entries(options).map(([key,values])=>'<label>'+fieldNames[key]+'<select name="'+key+'">'+values.map(([id,label])=>'<option value="'+id+'">'+label+'</option>').join('')+'</select></label>').join('')}
      <p>1v1 · 單場決勝 · 免費 · 無永久資源獎勵</p><p data-sp-rules></p>
      <div class="sp-actions"><button type="button" data-sp="back">返回大廳</button><button type="submit" class="sp-primary">確認設定預覽</button></div></form></section>
    </div><footer class="sp-notice" role="status" aria-live="polite" hidden></footer>`;
  doc.body.append(root);
  const $=selector=>root.querySelector(selector), notice=$('.sp-notice'), form=$('[data-sp-settings]');
  let focusBefore=null;
  function announce(text=''){notice.textContent=text;notice.hidden=!text;}
  function values(){return previewSettings(Object.fromEntries(Object.keys(options).map(k=>[k,form.elements.namedItem(k).value])));}
  function updateRules(){$('[data-sp-rules]').textContent=rules(values());}
  function show(view,moveFocus=true){
    for(const section of root.querySelectorAll('[data-sp-view]'))section.hidden=section.dataset.spView!==view;
    for(const button of root.querySelectorAll('[data-sp-tab]'))button.setAttribute('aria-pressed',String(button.dataset.spTab===(view==='create'?'lobby':view)));
    announce();
    if(moveFocus){
      const selected=$('[data-sp-view="'+view+'"]');
      (selected.querySelector('button,select,input')||$('[data-sp-tab="'+view+'"]'))?.focus();
    }
  }
  function open(view='lobby',peerName=''){
    if(!root.open){
      focusBefore=doc.activeElement;
      $('[data-sp-peer]').textContent=peerName?'邀請對象：'+peerName:'';
      form.reset();$('[data-sp-join]').reset();updateRules();show(view,false);root.showModal();
      $('[data-sp="close"]').focus();
    }
  }
  function close(){if(root.open)root.close();}
  entry.addEventListener('click',()=>open());
  root.addEventListener('close',()=>{announce();$('[data-sp-peer]').textContent='';form.reset();$('[data-sp-join]').reset();show('lobby',false);if(focusBefore?.isConnected)focusBefore.focus({preventScroll:true});focusBefore=null;});
  root.addEventListener('click',event=>{
    const button=event.target.closest('button');if(!button||!root.contains(button))return;
    if(button.dataset.spTab){show(button.dataset.spTab);return;}
    switch(button.dataset.sp){
      case 'close':close();break;
      case 'create':show('create');updateRules();break;
      case 'back':show('lobby');break;
      case 'quick':announce('快速切磋尚未開放，不會開始配對。');break;
    }
  });
  form.addEventListener('change',updateRules);
  form.addEventListener('submit',event=>{event.preventDefault();announce('設定預覽：'+labels(values()).join(' · ')+'。尚未建立房間。');});
  $('[data-sp-join]').addEventListener('submit',event=>{event.preventDefault();announce($('input').value.trim()?'房間代碼服務尚未開放，不會加入房間。':'請輸入房間代碼。');});
  const friendEntries=new Set();
  function friend(event){
    const {container,uid,name,closeProfile}=event.detail||{};
    if(!container?.isConnected||container.ownerDocument!==doc||typeof uid!=='string'||!uid||container.querySelector('[data-sp-friend-entry]'))return;
    const button=doc.createElement('button');button.type='button';button.className='friend-request-action sp-friend-entry';button.dataset.spFriendEntry='true';button.textContent='邀請切磋';
    button.addEventListener('click',()=>{closeProfile?.();open('friends',typeof name==='string'?name.slice(0,64):'道友');});
    container.append(button);friendEntries.add(button);
    for(const item of friendEntries)if(!item.isConnected)friendEntries.delete(item);
  }
  win.addEventListener('xiuxian:sparring-friend-profile',friend);
  function reset(){close();form.reset();$('[data-sp-join]').reset();$('[data-sp-peer]').textContent='';for(const item of friendEntries)item.remove();friendEntries.clear();}
  const pageSwitch=event=>{if(event.detail?.pageId&&event.detail.pageId!=='page-gameplay')close();};
  win.addEventListener('xiuxian:page-switched',pageSwitch);
  win.addEventListener('xiuxian:user-data-ready',reset);
  const controller={entry,root,open,close,destroy(){reset();win.removeEventListener('xiuxian:sparring-friend-profile',friend);win.removeEventListener('xiuxian:page-switched',pageSwitch);win.removeEventListener('xiuxian:user-data-ready',reset);root.remove();entry.remove();link.remove();mounted.delete(doc);}};
  mounted.set(doc,controller);return controller;
}
