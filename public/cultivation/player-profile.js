import './community-presentation.js';
import { getApp } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js';
import { getFirestore, doc, getDoc } from '../data-store.js';
import { realmForScore } from './artifact-catalog.js';
import './training-access-rules.js';
import { resolvePlayerAvatar } from './profile-avatar.js';
import { authenticatedMainFetch } from './data/project-repository.js';
import './weapon-presentation.js';
import './launch-weapon-skins.js';

// Shared public-facing player card for ranking, friends and global chat.
// Fetch only the selected users/{uid} document; never render email, friend code,
// private profile fields, recipe knowledge or account controls.
(function () {
  'use strict';
  const MODAL_ID = 'xiuxian-player-profile';
  let requestToken = 0;
  let previousFocus = null;
  let profileOwner='';const profileCache=new Map();
  function clearProfileCache(){profileCache.clear();profileOwner=getAuth(getApp()).currentUser?.uid||'';}
  window.addEventListener('xiuxian:celebration-appearance',clearProfileCache);
  window.addEventListener('xiuxian:manual-loadout-updated',clearProfileCache);
  window.addEventListener('xiuxian:manual-growth-updated',clearProfileCache);

  function esc(value) {
    return String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#039;');
  }
  const number = (value) => Math.max(0, Number.isFinite(Number(value)) ? Number(value) : 0);
  const fmt = (value) => Math.round(number(value)).toLocaleString('zh-TW');

  function safeImage(raw) {
    const url = typeof raw === 'string' ? raw.trim().slice(0, 2048) : '';
    if (/^https?:\/\/[^\s"'<>]+$/i.test(url)) return url;
    if (/^(?:assets\/|images\/|img\/)[a-z0-9/_\-.%]+$/i.test(url)) return url;
    return '';
  }

  function safeFrame(raw) {
    if(typeof raw!=='string')return '';
    const value=raw.trim();
    if(/^frame-[a-z0-9_-]{1,60}$/i.test(value))return value;
    if(/^\/assets\/[a-z0-9/_\-.%]+$/i.test(value))return value;
    return safeImage(value);
  }
  const SKIN_ART={
    'qingyun-liuguang':'/assets/launch-celebration/skin-liuguang.webp',
    'qingyun-zhenyue':'/assets/launch-celebration/skin-zhenyue.webp',
    'qingyun-zhuxing':'/assets/launch-celebration/skin-zhuxing.webp'
  };
  function weaponMarkup(weapons) {
    return [0,1].map(index=>{
      const w=weapons?.[index];
      if(!w)return '<div class="xpp-equip xpp-weapon-empty"><span>武器 '+(index+1)+'</span><strong class="xpp-empty">尚未裝備</strong></div>';
      const original=globalThis.QAWeaponPresentation?.art(w.id)||'';
      const image=globalThis.QALaunchWeaponSkins.allowsWeapon(w.skin,w.id)?SKIN_ART[w.skin]:original;
      const stars=Math.max(0,Math.min(10,Math.floor(number(w.refinement))));
      return '<div class="xpp-equip xpp-weapon"><div class="xpp-weapon-art">'+
        (image?'<img src="'+esc(image)+'" data-xpp-original="'+esc(original)+'" alt="" decoding="async">':'')+
        '</div><div class="xpp-weapon-info"><span>武器 '+(index+1)+'</span><strong>'+esc(w.name)+'</strong>'+
        '<div class="xpp-weapon-meta"><span class="qy-realm-badge" data-qy-realm-kind="weapon">'+esc(w.tierRealm)+'</span><b>Lv. '+fmt(w.level)+'</b></div>'+
        (stars?'<small class="xpp-weapon-stars" aria-label="精煉 '+stars+' 星">★ '+stars+' 星</small>':'')+
        '</div></div>';
    }).join('');
  }
  function paintFrame(body,frame,limited){
    const avatar=body.querySelector('.xpp-avatar');
    if(!avatar)return;
    const old=avatar.dataset.xppFrameClass;
    if(old)avatar.classList.remove(old);
    delete avatar.dataset.xppFrameClass;
    avatar.querySelector('.xpp-standard-frame')?.remove();
    if(limited||!frame)return;
    if(/^frame-[a-z0-9_-]{1,60}$/i.test(frame)){
      avatar.classList.add(frame);avatar.dataset.xppFrameClass=frame;return;
    }
    const layer=document.createElement('span');layer.className='xpp-standard-frame';
    const img=document.createElement('img');img.alt='';img.src=frame;
    img.addEventListener('error',()=>layer.remove(),{once:true});
    layer.append(img);avatar.append(layer);
  }
  // Public player cards expose only current character and learning data.
  // Old core/soul/artifact inventories are deliberately not projected.
  function projectProfile(uid, data, self = false) {
    const stats = data?.stats || {};
    const score = number(stats.totalScore);
    const answered = number(stats.totalAnswered);
    const correct = Math.min(answered, number(stats.totalCorrect));
    const realm = realmForScore(score)?.name || '凡人';
    const live = self ? window.getCombatStats?.() : null;
    const attack = number(live?.attack ?? stats.attack ?? 200);
    const maxHp = Math.max(1, number(live?.maxHp ?? (
      (Number(stats.maxHp) || 1000) + (Number.isFinite(data?.publicHpBonus)?data.publicHpBonus:(window.QATrainingAccessRules?.hpBonus(data) || 0))
    )));
    return {
      uid, name: String(data?.displayName || '無名修士'),
      avatar: safeImage(resolvePlayerAvatar(data)), frame:safeFrame(data?.equipped?.frame),
      realm: realm === '真仙' ? '半仙' : realm,
      score, combat: { attack, maxHp },
      answered, correct,
      accuracy: answered ? (correct / answered * 100).toFixed(1) + '%' : '尚無紀錄'
    };
  }

  function profileMarkup(profile) {
    return '<div class="xpp-hero">' +
      '<div class="xpp-avatar"><img data-xpp-avatar alt="玩家頭像" hidden><i class="fa-solid fa-user"></i></div>' +
      '<div class="xpp-identity" data-qy-player><h2>' + globalThis.QACommunityPresentation.identityMarkup({name:profile.name}) +
      '</h2><p><span class="qy-realm-badge" data-qy-realm-kind="character">' + esc(profile.realm) + '</span> · 修為 ' + fmt(profile.score) + '</p></div></div>' +
      '<div class="xpp-stats"><div><span>答對率</span><b>' + esc(profile.accuracy) +
      '</b></div><div><span>累計答對</span><b>' + fmt(profile.correct) +
      '</b></div><div><span>累計答題</span><b>' + fmt(profile.answered) + '</b></div></div>' +
      '<section class="xpp-section"><h3>角色戰鬥數值</h3><div class="xpp-stats">' +
      '<div><span>攻擊力</span><b>' + fmt(profile.combat.attack) + '</b></div>' +
      '<div><span>生命上限</span><b>' + fmt(profile.combat.maxHp) + '</b></div>' +
      '</div></section>'+
      '<section class="xpp-section xpp-weapon-section"><h3>目前裝備武器</h3><div class="xpp-equipment" data-xpp-weapons aria-live="polite"><p class="xpp-loading xpp-equipment-loading">正在讀取武器…</p></div></section>';
  }

  function close() {
    requestToken++;
    document.getElementById(MODAL_ID)?.remove();
    if (previousFocus?.isConnected) previousFocus.focus();
    previousFocus = null;
  }

  function overlay() {
    document.getElementById(MODAL_ID)?.remove();
    const root = document.createElement('div');
    root.id = MODAL_ID;
    root.className = 'xpp-backdrop';
    root.innerHTML = '<div class="xpp-dialog" role="dialog" aria-modal="true" aria-label="修士資料">' +
      '<div class="xpp-header"><span>道友名錄 · 修士資料</span><button type="button" class="xpp-close" aria-label="關閉修士資料"><i class="fa-solid fa-xmark"></i></button></div>' +
      '<div class="xpp-body" aria-live="polite"><p class="xpp-loading">正在讀取修士資料…</p></div></div>';
    root.querySelector('.xpp-close').addEventListener('click', close);
    root.addEventListener('click', (event) => { if (event.target === root) close(); });
    document.body.appendChild(root);
    root.querySelector('.xpp-close')?.focus();
    return root;
  }

  async function openPlayerProfileByUid(uid) {
    // Firestore doc IDs cannot contain a slash; reject unknown/invalid identifiers.
    if (typeof uid !== 'string' || !uid || uid.length > 128 || uid.includes('/')) return;
    previousFocus = document.activeElement?.closest?.('[data-xiuxian-profile]') || null;
    const token = ++requestToken;
    const root = overlay();
    const body = root.querySelector('.xpp-body');
    try {
      const user = getAuth(getApp()).currentUser;
      if (!user) throw new Error('請先登入才能查看修士資料。');
      const self = user.uid === uid;
      if(profileOwner!==user.uid)clearProfileCache();
      let entry=profileCache.get(uid);
      if(!entry||!entry.pending&&(Date.now()-entry.at>=60000||self)){
        const pending=authenticatedMainFetch('/api/launch-celebration/profile',{method:'POST',body:JSON.stringify({uid,includeEquipment:true,includeProfile:true})}).then(async response=>{
          const data=await response.json();if(!response.ok||!data.ok||!data.profile)throw Error(data.error||'修士資料暫時無法讀取');return data;
        });
        entry={at:Date.now(),pending};profileCache.set(uid,entry);
        const current=entry;
        pending.then(data=>{if(profileCache.get(uid)===current){current.data=data;current.pending=null;}},()=>{if(profileCache.get(uid)===current)profileCache.delete(uid);});
        while(profileCache.size>100)profileCache.delete(profileCache.keys().next().value);
      }
      let combined;
      try{combined=entry.data||await entry.pending;}catch(error){
        if(token!==requestToken||getAuth(getApp()).currentUser?.uid!==user.uid)return;
        const snap=await getDoc(doc(getFirestore(getApp()), 'users', uid));
        if(!snap.exists())throw error;
        combined={ok:false,profile:snap.data()};
      }
      if(token!==requestToken||getAuth(getApp()).currentUser?.uid!==user.uid)return;
      const profile=projectProfile(uid,combined.profile,self);
      body.innerHTML = profileMarkup(profile);
      paintFrame(body,profile.frame,false);
      // Read only the two equipped weapon slots and public cosmetic choices.
      // Failure of optional equipment must not hide the base player profile.
      void (async()=>{
        const target=body.querySelector('[data-xpp-weapons]');
        try{
          const data=combined;
          if(token!==requestToken||getAuth(getApp()).currentUser?.uid!==user.uid)return;
          if(!data.ok||!Array.isArray(data.weapons))throw Error('裝備讀取失敗');
          window.QALaunchCelebration?.rememberPublicTitle(uid,data.selected?.title);
          target.innerHTML=weaponMarkup(data.weapons);
          target.querySelectorAll('img[data-xpp-original]').forEach(img=>img.addEventListener('error',()=>{
            const original=img.dataset.xppOriginal;
            if(original&&img.getAttribute('src')!==original)img.src=original;else img.hidden=true;
          }));
          // Use a single frame layer: celebration selection takes precedence.
          if(data.selected?.frame==='qingyun-first-light'){
            paintFrame(body,'',true);
            const avatar=body.querySelector('.xpp-avatar');
            avatar.classList.add('launch-frame-holder');
            const layer=document.createElement('span');layer.className='launch-profile-frame';layer.setAttribute('aria-hidden','true');
            const image=document.createElement('img');image.alt='';image.src='/assets/launch-celebration/frame-first-light.png';
            image.addEventListener('error',()=>{
              if(token!==requestToken)return;
              layer.remove();avatar.classList.remove('launch-frame-holder');paintFrame(body,profile.frame,false);
            },{once:true});
            layer.append(image);avatar.append(layer);
          }
          await window.QALaunchCelebration?.decorateProfile(body,uid,self,()=>token===requestToken&&getAuth(getApp()).currentUser?.uid===user.uid,data,{skipFrame:true});
        }catch(_){
          if(token===requestToken&&getAuth(getApp()).currentUser?.uid===user.uid){
            target.innerHTML='<p class="xpp-loading xpp-equipment-loading">暫時無法讀取武器裝備</p>';
            void window.QALaunchCelebration?.decorateProfile(body,uid,self,()=>token===requestToken);
          }
        }
      })();
      if (!self) {
        const add = document.createElement('button');
        add.type = 'button'; add.className = 'friend-request-action';
        const alreadyFriend = window.getCurrentUserData?.()?.friends?.includes(uid);
        add.textContent = alreadyFriend ? '已是好友' : '邀請成為好友';
        add.disabled = Boolean(alreadyFriend);
        add.addEventListener('click', async () => {
          add.disabled = true;
          try {
            if (!window.QAFriendRequests) { add.textContent = '功能載入中，請稍後重試'; return; }
            if (await window.QAFriendRequests.send(uid)) add.textContent = '已發送好友邀請';
          } finally { add.disabled = false; }
        });
        body.appendChild(add);
        // Optional presentation hook; no invitation is sent here.
        if (alreadyFriend) window.dispatchEvent(new CustomEvent('xiuxian:sparring-friend-profile', {
          detail: { container: body, uid, name: profile.name, closeProfile: close }
        }));
      }
      const image = body.querySelector('[data-xpp-avatar]');
      if (image && profile.avatar) {
        image.onload = () => { image.hidden = false; image.nextElementSibling.hidden = true; };
        image.onerror = () => { image.hidden = true; image.nextElementSibling.hidden = false; };
        image.src = profile.avatar;
      }
    } catch (error) {
      if (token !== requestToken) return;
      console.warn('[Player profile] fetch failed:', error);
      body.innerHTML = '<p class="xpp-loading">無法讀取修士資料，請檢查網路或存取權限後重試。</p>';
    }
  }

  window.openPlayerProfileByUid = openPlayerProfileByUid;
  window.projectXiuxianPublicProfile = projectProfile;

  function boot() {
    if (!document.getElementById('xiuxian-player-profile-style')) {
      const link = document.createElement('link');
      link.id = 'xiuxian-player-profile-style';
      link.rel = 'stylesheet';
      link.href = 'styles/player-profile.css?v=20261210-equipped-profile';
      document.head.appendChild(link);
    }
    document.addEventListener('click', (event) => {
      const button = event.target.closest?.('[data-xiuxian-profile]');
      if (!button) return;
      event.preventDefault();
      void openPlayerProfileByUid(button.dataset.xiuxianProfile || '');
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && document.getElementById(MODAL_ID)) close();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})();
