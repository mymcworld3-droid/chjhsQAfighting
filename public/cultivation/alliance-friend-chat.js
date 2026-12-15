import './community-presentation.js';
import {socialFeedKind} from './social-feed.js';
import {subscribeGameEvents} from './sparring-socket.js';
import { collection, query, orderBy, limit, onSnapshot } from '../data-store.js';
import { getProjectServices, getMainUser, authenticatedMainFetch } from './data/project-repository.js';

const state = {
  uid: '', conversations: new Map(), peer: '', messages: [], lastMessageId: '', hasMore:false,
  timer: null, polling: false, loading: false, sending: false,
  liveStop:null,live:false,singleWriter:false,lastPollAt:0,queued:false,
  friendCount: null, friendSignature: '', failures: 0, retryAt: 0,
  globalUnsub: null, globalListenGeneration: 0, globalLatest: '', globalUnread: false,
  scopeLatest: '', scopeUnread: false
};
const $ = id => document.getElementById(id);
const currentUid = () => getMainUser()?.uid || '';
const validUid = uid => typeof uid === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(uid);
function showBadge(id, active, count) {
  const el = $(id);
  if (!el) return;
  el.hidden = !active;
  if (count != null) el.textContent = count > 99 ? '99+' : String(count || '');
}
function updateBadges() {
  const total = [...state.conversations.values()].reduce((sum, x) => sum + (x.unread || 0), 0);
  showBadge('alliance-chat-nav-unread', total > 0);
  showBadge('alliance-chat-title-unread', total > 0, total);
  showBadge('alliance-friend-unread', total > 0, total);
  showBadge('alliance-scope-unread', state.scopeUnread);
  showBadge('alliance-global-unread', state.globalUnread); // NEVER light navigation for global chat.
  document.querySelectorAll('[data-friend-chat-unread]').forEach(el => {
    const count = state.conversations.get(el.dataset.friendChatUnread)?.unread || 0;
    el.hidden = !count; el.textContent = count > 99 ? '99+' : String(count || '');
  });
}
function ensureModal() {
  if (!$('alliance-chat-css')) {
    const css = document.createElement('link');
    css.id = 'alliance-chat-css'; css.rel = 'stylesheet'; css.href = '/styles/alliance-chat.css';
    document.head.append(css);
  }
  if ($('alliance-chat-layer')) return;
  const root = document.createElement('div');
  root.id = 'alliance-chat-layer'; root.hidden = true;
  root.innerHTML = `<section class="alliance-chat-dialog" role="dialog" aria-modal="true" aria-labelledby="alliance-chat-title">
    <header class="alliance-chat-header"><div><small>仙盟 · 好友私訊</small><h3 id="alliance-chat-title">道友</h3></div>
      <button type="button" id="alliance-chat-close" aria-label="關閉私訊">×</button></header>
    <button type="button" id="alliance-chat-older" hidden>載入較早訊息</button><div id="alliance-chat-messages" class="alliance-chat-messages" role="log" aria-live="polite"></div>
    <p id="alliance-chat-error" class="alliance-chat-error" hidden role="alert"></p>
    <form id="alliance-chat-form" class="alliance-chat-form" data-qy-chat-composer>
      <input id="alliance-chat-input" placeholder="傳送訊息給好友…" autocomplete="off" maxlength="400" required aria-label="私訊內容">
      <button id="alliance-chat-send" type="submit" aria-label="傳送">➤</button>
    </form><small class="alliance-chat-footnote">僅雙方好友可閱讀 · 預設最近 60 則，可載入較早訊息</small>
  </section>`;
  root.addEventListener('click', e => { if (e.target === root) close(); });
  root.querySelector('#alliance-chat-close').addEventListener('click', close);
  root.querySelector('#alliance-chat-older').addEventListener('click',()=>void loadThread({older:true}));
  root.querySelector('#alliance-chat-form').addEventListener('submit', send);
  document.body.append(root);
}
function reportError(message = '') {
  const node = $('alliance-chat-error');
  if (!node) return;
  node.hidden = !message; node.textContent = message;
}
async function request(action, payload = {}) {
  const response = await authenticatedMainFetch('/api/alliance-chat/' + action, {
    method: 'POST', body: JSON.stringify(payload)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.ok) throw Object.assign(Error(data.error || '私訊服務暫時無法使用'),{status:response.status});
  return data;
}
function render({preserve=false}={}) {
  const list = $('alliance-chat-messages');
  if (!list) return;
  const previousHeight=list.scrollHeight,previousTop=list.scrollTop;
  if($('alliance-chat-older'))$('alliance-chat-older').hidden=!state.hasMore;
  list.replaceChildren();
  if (!state.messages.length) {
    const empty = document.createElement('p');
    empty.className = 'alliance-chat-empty'; empty.textContent = '還沒有訊息，先向好友打聲招呼吧。';
    list.append(empty); return;
  }
  const fragment = document.createDocumentFragment();
  for (const item of state.messages) {
    const bubble = document.createElement('div');
    bubble.className = 'alliance-chat-bubble' + (item.senderUid === state.uid ? ' mine' : '');
    const text = document.createElement('p');
    text.textContent = item.text || ''; // Message content is NEVER HTML.
    const time = document.createElement('time');
    time.textContent = globalThis.QACommunityPresentation.messageTime(item.sentAt);
    bubble.append(text, time); globalThis.QACommunityPresentation.decorateMessage(bubble,{mine:item.senderUid===state.uid,time:item.sentAt}); fragment.append(bubble);
  }
  list.append(fragment); list.scrollTop=preserve?Math.max(0,list.scrollHeight-previousHeight+previousTop):list.scrollHeight;
}
function close() {
  if ($('alliance-chat-layer')) $('alliance-chat-layer').hidden = true;
  state.peer = ''; state.messages = []; state.lastMessageId = '';state.hasMore=false;
  reportError();
}
async function loadThread({older=false}={}) {
  const uid = state.uid, peerUid = state.peer;
  if (!uid || !peerUid || currentUid() !== uid || state.loading) return;
  state.loading = true;
  try {
    const last=state.messages.find(item=>item.id===state.lastMessageId),first=state.messages[0];
    if(older&&!first)return;
    const data = await request('thread',{peerUid,...(older?{before:first.sentAt}:last?{cursor:{id:last.id,sentAt:last.sentAt}}:{})});
    if (state.uid !== uid || state.peer !== peerUid || currentUid() !== uid) return;
    const incoming=data.messages||[];
    if(data.incremental||data.older){const merged=new Map(state.messages.map(x=>[x.id,x]));incoming.forEach(x=>merged.set(x.id,x));state.messages=[...merged.values()].sort((a,b)=>a.sentAt-b.sentAt||a.id.localeCompare(b.id));if(state.messages.length>240)state.messages=data.older?state.messages.slice(0,240):state.messages.slice(-240);}
    else state.messages=incoming;
    if(data.older)state.hasMore=!!data.hasMore&&incoming.some(x=>x.sentAt<first.sentAt)&&state.messages.length<240;
    else if(!data.incremental)state.hasMore=!!data.hasMore;
    if(!data.older)state.lastMessageId=data.lastMessageId||'';
    $('alliance-chat-title').textContent = data.peerName || '道友';
    render({preserve:!!data.older}); reportError();
    if (!data.older&&state.lastMessageId&&(!state.conversations.has(peerUid)||state.conversations.get(peerUid)?.unread>0)) {
      const seen = await request('read', { peerUid, lastMessageId: state.lastMessageId });
      if (seen.cleared && state.peer === peerUid && state.uid === uid) {
        const row = state.conversations.get(peerUid);
        if (row) row.unread = 0;
        updateBadges();
      }
    }
  } catch (error) { if(state.uid===uid&&state.peer===peerUid){if(error.status===403){state.messages=[];state.lastMessageId='';state.hasMore=false;render();}reportError(error.message);} }
  finally { state.loading = false; }
}
function open(peerUid, name) {
  if (!validUid(peerUid) || !currentUid() || peerUid === currentUid()) return;
  ensureModal(); state.peer = peerUid; state.messages = []; state.lastMessageId = '';state.hasMore=false;
  $('alliance-chat-title').textContent = String(name || state.conversations.get(peerUid)?.name || '道友').slice(0, 35);
  $('alliance-chat-layer').hidden = false;
  render(); reportError();
  $('alliance-chat-input').focus();
  void loadThread();
  void poll({ force: true });
}
async function send(event) {
  event.preventDefault();
  const input = $('alliance-chat-input'), sendButton = $('alliance-chat-send');
  const text = String(input.value || '').trim(), uid = state.uid, peer = state.peer;
  if (!text || !uid || !peer || currentUid() !== uid || state.sending) return;
  state.sending = true; sendButton.disabled = true;
  try {
    await request('send', { peerUid: peer, text });
    if (state.uid === uid && state.peer === peer) {
      input.value = ''; await loadThread(); await poll();
    }
  } catch (error) { reportError(error.message); }
  finally { state.sending = false; sendButton.disabled = false; }
}
function stopGlobalListener() {
  state.globalListenGeneration++;
  if (state.globalUnsub) { state.globalUnsub(); state.globalUnsub = null; }
}
function reset(uid) {
  state.liveStop?.();state.liveStop=null;state.live=false;state.singleWriter=false;state.lastPollAt=0;state.queued=false;
  close(); state.uid = uid; state.conversations.clear();
  state.friendCount = null; state.friendSignature = ''; state.failures = 0; state.retryAt = 0;
  stopGlobalListener();
  state.globalLatest = ''; state.globalUnread = false;
  state.scopeLatest = ''; state.scopeUnread = false; updateBadges();
}
async function poll({ force = false } = {}) {
  const uid = currentUid();
  if (!uid) { if (state.uid) reset(''); return; }
  if (uid !== state.uid) reset(uid);
  if (document.visibilityState === 'hidden') return;
  if(state.polling){if(force)state.queued=true;return;}
  if (Date.now() < state.retryAt) return;
  const profile = window.getCurrentUserData?.();
  const signature = JSON.stringify(profile && (!profile.uid || profile.uid === uid) ? profile.friends || [] : []);
  // Confirm once with the server. Resume on friend changes, explicit opening,
  // social-page entry or foregrounding, including friends added on another device.
  if (!force && state.friendCount === 0 && state.friendSignature === signature) return;
  state.polling = true;state.lastPollAt=Date.now();
  try {
    const data = await request('inbox');
    if (uid !== currentUid()) return;
    state.friendCount = Number.isInteger(data.friendCount) ? data.friendCount : null;
    state.friendSignature = signature; state.failures = 0; state.retryAt = 0;
    state.conversations = new Map((data.conversations || [])
      .filter(row => validUid(row.peerUid)).map(row => [row.peerUid, row]));
    updateBadges();
    const active = state.conversations.get(state.peer);
    // Inbox still checks reciprocal friendship on every poll. Only reload the
    // open message history when it changed or unread messages need marking.
    if (state.peer && !state.loading && (!active || !active.lastMessageId ||
      active.lastMessageId !== state.lastMessageId || active.unread > 0)) await loadThread();
  } catch (error) {
    if (uid !== currentUid()) return;
    state.retryAt = Date.now() + Math.min(300000, 12000 * 2 ** Math.min(state.failures++, 5));
    console.warn('[Friend chat] inbox unavailable:', error.message);
  } finally { state.polling = false;if(state.queued){state.queued=false;if(currentUid()===state.uid)void poll({force:true});} }
}
const publicChannels = {
  chat: { latest: 'globalLatest', unread: 'globalUnread', storage: 'xiuxian-global-chat-seen:' },
  shares: { latest: 'scopeLatest', unread: 'scopeUnread', storage: 'xiuxian-scope-shares-seen:' }
};
function publicChannelVisible(kind) {
  return !!$('page-social')?.classList.contains('active-page') && $('section-' + kind)?.classList.contains('hidden') === false;
}
function ackPublicChannel(kind) {
  const channel = publicChannels[kind];
  state[channel.unread] = false;
  if (state.uid && state[channel.latest]) {
    try { localStorage.setItem(channel.storage + state.uid, state[channel.latest]); }
    catch (_) {}
  }
  updateBadges();
}
const ackGlobalChat = () => ackPublicChannel('chat');
const ackScopeShares = () => ackPublicChannel('shares');

function updatePublicChannel(kind, latest, uid) {
  if (!latest) return;
  const channel = publicChannels[kind];
  const key = channel.storage + uid;
  let seen = '';
  try { seen = localStorage.getItem(key) || ''; } catch (_) {}
  if (!seen) {
    // First visit treats existing messages as seen.
    seen = latest.id;
    try { localStorage.setItem(key, seen); } catch (_) {}
  }
  state[channel.latest] = latest.id;
  if (publicChannelVisible(kind) || latest.data()?.uid === uid) ackPublicChannel(kind);
  else state[channel.unread] = latest.id !== seen;
}
async function listenGlobal() {
  const uid = state.uid;
  if (!uid || state.globalUnsub || document.visibilityState === 'hidden'||!$('page-social')?.classList.contains('active-page')) return;
  const generation = ++state.globalListenGeneration;
  try {
    const { db } = await getProjectServices('A', { authenticateSecondary: false });
    if (state.uid !== uid || generation !== state.globalListenGeneration || document.visibilityState === 'hidden'||!$('page-social')?.classList.contains('active-page')) return;
    state.globalUnsub = onSnapshot(query(collection(db, 'global_chat'),
      orderBy('timestamp', 'desc'), limit(25)), snap => {
      if (uid !== state.uid || generation !== state.globalListenGeneration || document.visibilityState === 'hidden') return;
      for (const kind of ['chat', 'shares']) {
        updatePublicChannel(kind, snap.docs.find(row => socialFeedKind(row.data()) === kind), uid);
      }
      updateBadges();
    }, err => {
      if (generation !== state.globalListenGeneration) return;
      stopGlobalListener();
      console.warn('[Friend chat] public badge unavailable', err.message);
    });
  } catch (err) { console.warn('[Friend chat] public listener unavailable', err.message); }
}
function start() {
  const uid = currentUid();
  if (!uid || !$('page-social') || document.visibilityState === 'hidden') return;
  if (uid !== state.uid) reset(uid);
  ensureModal();
  if (!state.liveStop&&typeof subscribeGameEvents==='function')state.liveStop=subscribeGameEvents('friend-chat',()=>void poll({force:true}),status=>{
    const becameLive=status.online&&!state.live;state.live=status.online;state.singleWriter=status.singleWriter;
    if(becameLive&&Date.now()-state.lastPollAt>1000)void poll({force:true});
  });
  if (!state.timer) state.timer = setInterval(() => {
    // Same-process post-commit events are instant. Keep 12s fallback for
    // disconnected/multi-writer deployments; single-writer safety check 60s.
    const social=!!$('page-social')?.classList.contains('active-page')||!!state.peer;
    const interval=state.live&&state.singleWriter?60000:social?12000:60000;
    if(Date.now()-state.lastPollAt<interval)return;
    void poll();
  }, 12000);
  if(!state.lastPollAt||Date.now()-state.lastPollAt>=1000)void poll({force:true});void listenGlobal();
}
window.addEventListener('xiuxian:page-switched',event=>{if(event.detail?.pageId==='page-social'){void poll({force:true});void listenGlobal();}else stopGlobalListener();});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    stopGlobalListener();
  } else if (state.uid) {
    void poll({ force: true });
    void listenGlobal();
  }
});
window.addEventListener('pagehide', stopGlobalListener);
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && $('alliance-chat-layer') && !$('alliance-chat-layer').hidden) close();
});
window.addEventListener('xiuxian:user-ready', start);
window.addEventListener('xiuxian:features-ready', start);
window.QAFriendChat = Object.freeze({ start, poll, open, close, updateBadges, ackGlobalChat, ackScopeShares,
  unreadFor: peer => state.conversations.get(peer)?.unread || 0 });
if (currentUid() && $('page-social')) start();
