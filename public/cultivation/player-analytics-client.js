// Anonymous arrival is recorded before sign-in; retained players are tracked
// against verified Firebase UID. These events do not include questions or PII.
import { getApp } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js';
import { getAuth, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js';

(function () {
  'use strict';
  const EVENTS = new Set(['question_started', 'answer_completed', 'social_participated', 'question_load_failed', 'app_load_success', 'app_load_failed']);
  const MODES = new Set(['solo', 'raid', 'duel', 'meditation', 'other']);
  const once = new Set();
  let initialVisit = null;
  let authSubscribed = false;
  let tries = 0;
  let subscribedAuth = null;

  function key() {
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 16);
  }
  function user() {
    try { return getAuth(getApp()).currentUser; } catch (_) { return null; }
  }
  async function send(path, data, token = '') {
    if(window.analyticsAccountDeletionPending)return {ok:false};
    const response = await fetch(path, {
      method: 'POST', credentials: 'same-origin', cache: 'no-store',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: JSON.stringify(data)
    });
    if (!response.ok) throw new Error('Analytics request failed: ' + response.status);
    return response.json();
  }
  function visit(token = '') {
    return send('/api/analytics/visit', {}, token).catch(() => null);
  }
  // Sequential requests guarantee the server-set HttpOnly anonymous cookie
  // survives the transition into Firebase anonymous or Google sign-in.
  initialVisit = visit();
  function installAuthObserver() {
    if (authSubscribed) return;
    try {
      const auth = getAuth(getApp());
      onAuthStateChanged(auth, async loggedIn => {
        if (!loggedIn) return;
        const uid = loggedIn.uid;
        await initialVisit;
        if (auth.currentUser?.uid !== uid) return;
        try {
          const token = await loggedIn.getIdToken();
          if (auth.currentUser?.uid === uid) await visit(token);
        } catch (_) { /* Analytics never blocks login. */ }
      });
      authSubscribed = true;
      subscribedAuth = auth;
    } catch (_) {
      if (++tries < 35) setTimeout(installAuthObserver, 400);
    }
  }
  installAuthObserver();
  function deviceSample(){
    const ua=navigator.userAgent||'',safari=/Safari\//.test(ua)&&!/Chrome|Chromium|CriOS|FxiOS|EdgiOS|OPiOS|Android/.test(ua);
    const mobile=/Android|iPhone|iPad|iPod/.test(ua)||(navigator.maxTouchPoints>1&&/Macintosh/.test(ua));
    return {browser:safari?'safari':'other',kind:mobile?'mobile':'desktop',loadMs:Math.min(120000,Math.round(performance.now()))};
  }
  window.addEventListener('xiuxian:features-ready', () => {
    void window.trackPlayerAnalytics?.('app_load_success', { mode:'other' });
  });
  window.addEventListener('xiuxian:features-failed', () => {
    void window.trackPlayerAnalytics?.('app_load_failed', { mode:'other' });
  });

  // Activity sampling: never count a hidden tab or time spent idle.
  // The server deduplicates simultaneous tabs; no background polling when idle.
  let lastInput = 0, lastPulse = 0, pulsePending = false;
  function activity() {
    if (document.visibilityState !== 'visible' || !document.getElementById('page-admin')?.classList.contains('hidden') && document.getElementById('page-admin')) return;
    lastInput = Date.now();
    void pulse();
  }
  async function pulse() {
    const now = Date.now(), current = user();
    if (!current || pulsePending || document.visibilityState !== 'visible' || (document.getElementById('page-admin')&&!document.getElementById('page-admin').classList.contains('hidden')) ||
        now-lastInput > 75000 || now-lastPulse < 60000) return;
    pulsePending = true;
    lastPulse = now;
    try {
      const token = await current.getIdToken();
      if (user()?.uid === current.uid && document.visibilityState === 'visible')
        await send('/api/analytics/presence', {}, token);
    } catch (_) { /* best effort; never blocks gameplay */ }
    finally { pulsePending = false; }
  }
  for (const event of ['pointerdown','keydown','touchstart','wheel']) {
    window.addEventListener(event, activity, { passive:true });
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') lastInput = 0; });
  setInterval(() => { if (document.visibilityState === 'visible') void pulse(); }, 15000);

  // Authenticated, best-effort UI telemetry; no task text, UID, score or time sent.
  window.trackRealmReminderAnalytics=async(owner,event,action)=>{
    const current=user();
    if(!current||current.uid!==owner||window.analyticsAccountDeletionPending||!event)return false;
    try{
      const token=await current.getIdToken();
      if(user()?.uid!==owner||window.analyticsAccountDeletionPending)return false;
      const result=await send('/api/analytics/realm-reminder',{target:event.target,type:event.type,taskId:event.taskId||'',action},token);
      return result?.accepted===true;
    }catch(_){return false;}
  };
  window.newPlayerAnalyticsEventId = key;
  window.trackPlayerAnalytics = async function (type, options = {}) {
    if (!EVENTS.has(type)) return false;
    const mode = MODES.has(options.mode) ? options.mode : 'other';
    const id = String(options.eventId || key());
    if (!/^[A-Za-z0-9_-]{8,100}$/.test(id)) return false;
    const current = user();
    if (!current) return false;
    const dedup = current.uid + ':' + id;
    if (once.has(dedup)) return true;
    const device=['app_load_success','app_load_failed'].includes(type)?deviceSample():null;
    once.add(dedup);
    if (once.size > 2048) once.delete(once.values().next().value);
    try {
      await initialVisit;
      const token = await current.getIdToken();
      if (user()?.uid !== current.uid) return false;
      await send('/api/analytics/event', { type, mode, eventId: id,...(device?{device}:{}) }, token);
      return true;
    } catch (_) {
      once.delete(dedup); // retry with the SAME event ID is safe on the backend.
      return false;
    }
  };
})();
