// One audio context, one foreground cue, no playback backlog.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else if (!root.QAGameAudio) {
    root.QAGameAudio = api.createAudioManager(root);
    root.QAGameAudio.install();
  }
})(globalThis, function () {
  'use strict';
  const SOUNDS = Object.freeze({
    'ui-click': { priority: 10, group: 'ui', cooldown: 90, max: .20, gain: .50 },
    'cloud-whoosh': { priority: 25, group: 'transition', cooldown: 450, max: .8, gain: .45 },
    'answer-correct': { priority: 65, group: 'answer', cooldown: 350, max: .7, gain: .65 },
    'answer-wrong': { priority: 65, group: 'answer', cooldown: 350, max: .5, gain: .60 },
    'combat-impact': { priority: 40, group: 'combat', cooldown: 180, max: .5, gain: .70 },
    'prism-sword': { priority: 40, group: 'combat', cooldown: 85, max: .16, gain: .60 },
    'prism-crystal': { priority: 40, group: 'combat', cooldown: 85, max: .17, gain: .58 },
    'prism-split': { priority: 40, group: 'combat', cooldown: 85, max: .18, gain: .58 },
    'bell-wave': { priority: 40, group: 'combat', cooldown: 85, max: .15, gain: .62 },
    'weave-thread': { priority: 40, group: 'combat', cooldown: 85, max: .17, gain: .60 },
    'weave-domain': { priority: 40, group: 'combat', cooldown: 85, max: .22, gain: .58 },
    'spirit-pulse': { priority: 50, group: 'spirit', cooldown: 650, max: 1, gain: .60 },
    'reward-chime': { priority: 80, group: 'reward', cooldown: 900, max: .9, gain: .65 },
    'grand-reveal': { priority: 100, group: 'reveal', cooldown: 2000, max: 1.8, gain: .70 }
  });
  // Only cues expected during ordinary navigation/quiz are preloaded at
  // startup. Battle, spirit and rare reward audio are warmed on their
  // specific page or loaded when genuinely played.
  const DEFAULT_AUDIO_WARMUP = Object.freeze([
    'ui-click','cloud-whoosh','answer-correct','answer-wrong'
  ]);
  const SETTINGS_KEY = 'qa-game-sfx-v1';
  const MUSIC_ID = 'title-bgm';
  const MUSIC_GAIN = .62;
  const LOADING_MUSIC_GAIN = MUSIC_GAIN * .25;
  const FRESH_MS = 200;
  const FADE_SECONDS = .018;
  const clamp = (value, min, max, fallback) => Number.isFinite(Number(value))
    ? Math.min(max, Math.max(min, Number(value))) : fallback;

  function createAudioManager(env) {
    const doc = env.document;
    const now = () => env.performance?.now?.() ?? Date.now();
    const later = (fn, ms) => env.setTimeout(fn, ms);
    const cancel = timer => env.clearTimeout(timer);
    const raw = new Map(), buffers = new Map(), decoding = new Map(), failedAt = new Map();
    const lastPlayed = new Map(), groups = new Map(), seen = new Map(), voices = new Set();
    const listeners = [];
    let context = null, master = null, compressor = null, unlocked = false;
    let current = null, fading = null, pending = null, flushTimer = null, epoch = 0;
    let installed = false, disposed = false, localPreference = false;
    // Scene cues and music have their own gains on the shared master.
    let musicPhase = 'idle', musicVoice = null, musicPending = false;
    let titleReady = false, titleRevealed = false, titleEpoch = 0, cloudEpoch = 0;
    let titleReveal = null, titleCloud = null, revealPending = false;
    const sceneIds = ['title-reveal', 'title-cloud'];

    function stopSceneVoice(voice, fade = 0) {
      if (!voice) return;
      try {
        const t = context.currentTime;
        if (fade > 0) {
          voice.gain.gain.cancelScheduledValues(t);
          voice.gain.gain.setValueAtTime(voice.gain.gain.value, t);
          voice.gain.gain.linearRampToValueAtTime(0, t + fade);
          voice.source.stop(t + fade);
        } else {
          voice.source.stop();
          voice.source.disconnect();
          voice.gain.disconnect();
        }
      } catch (_) {}
    }
    function stopTitleReveal(fade = 0) {
      titleEpoch++;
      revealPending = false;
      stopSceneVoice(titleReveal, fade);
      titleReveal = null;
    }
    function stopTitleCloud(fade=0){
      cloudEpoch++;stopSceneVoice(titleCloud,fade);titleCloud=null;
    }
    function stopMusic() {
      stopSceneVoice(musicVoice);
      musicVoice = null;
    }
    function preloadMusic() {
      if (!disposed && preferences().enabled && settings.volume > 0 && !buffers.has(MUSIC_ID)) {
        void loadRaw(MUSIC_ID);
      }
    }
    function musicGain() {
      return musicPhase === 'loading' ? LOADING_MUSIC_GAIN : MUSIC_GAIN;
    }
    function setMusicPhase(phase) {
      if (phase === musicPhase) return;
      const previous = musicPhase;
      musicPhase = phase;
      if (phase === 'title') {
        titleReady = false;
        titleRevealed = false;
      } else if (previous === 'title') {
        stopTitleReveal(phase === 'loading' ? .20 : 0);
        raw.delete('title-reveal');
        buffers.delete('title-reveal');
      }
      if (phase === 'idle') {
        stopMusic();
        stopTitleCloud();
        return;
      }
      if (musicVoice) {
        musicVoice.gain.gain.setTargetAtTime(musicGain(), context.currentTime, phase === 'loading' ? .05 : .16);
      }
      preloadMusic();
      maybeStartMusic();
    }
    function startSceneBuffer(buffer,gainValue,limit){
      if(!buffer||!context)return null;
      try{
        const source=context.createBufferSource(),gain=context.createGain(),t=context.currentTime;
        const length=Math.min(buffer.duration,limit);
        if(!(length>0))return null;
        source.buffer=buffer;
        gain.gain.setValueAtTime(0,t);
        gain.gain.linearRampToValueAtTime(gainValue,t+Math.min(.10,length/3));
        gain.gain.setValueAtTime(gainValue,Math.max(t+.10,t+length-.25));
        gain.gain.linearRampToValueAtTime(0,t+length);
        source.connect(gain);gain.connect(master);
        const voice={source,gain};
        source.onended=()=>{try{source.disconnect();gain.disconnect();}catch(_){}if(titleReveal===voice)titleReveal=null;if(titleCloud===voice)titleCloud=null;};
        source.start(t,0,length);return voice;
      }catch(_){return null;}
    }
    function canPlayMusic() {
      return musicPhase !== 'idle' && allowed() && unlocked && context?.state === 'running';
    }
    function maybeStartMusic() {
      if (musicVoice || musicPending || !canPlayMusic()) return;
      musicPending = true;
      void loadBuffer(MUSIC_ID).then(buffer => {
        musicPending = false;
        if (!buffer) return;
        raw.delete(MUSIC_ID);
        if (!canPlayMusic()) return;
        try {
          const source = context.createBufferSource();
          const gain = context.createGain();
          source.buffer = buffer;
          source.loop = true;
          gain.gain.value = musicGain();
          source.connect(gain);
          gain.connect(master);
          source.start();
          musicVoice = { source, gain };
        } catch (_) {}
      });
    }
    function maybeStartTitleReveal(){
      if(musicPhase!=='title'||!titleReady||!allowed()||!unlocked||context?.state!=='running')return;
      if(titleRevealed||revealPending)return;
      revealPending=true;const token=titleEpoch;
      void loadBuffer('title-reveal').then(buffer=>{
        if(token!==titleEpoch){if(musicPhase!=='title'){raw.delete('title-reveal');buffers.delete('title-reveal');}return;}
        revealPending=false;
        if(musicPhase!=='title'||!allowed()||!unlocked||context?.state!=='running')return;
        if(buffer){titleReveal=startSceneBuffer(buffer,.78,13.04);titleRevealed=!!titleReveal;}
      });
    }
    function playTitleCloud(){
      stop();
      if(!allowed()||!unlocked||context?.state!=='running')return;
      const token=++cloudEpoch,requested=now();
      void loadBuffer('title-cloud').then(buffer=>{
        if(token!==cloudEpoch||!allowed()||!unlocked||context?.state!=='running'||now()-requested>900)return;
        titleCloud=startSceneBuffer(buffer,.85,4.8);
        if(!titleCloud)play('cloud-whoosh');
      });
    }
    let settings = { enabled: true, volume: .35 };
    const counts = { played: 0, dropped: 0, peakVoices: 0 };
    try {
      const saved = JSON.parse(env.localStorage?.getItem(SETTINGS_KEY) || 'null');
      if (saved && typeof saved.enabled === 'boolean') {
        settings = { enabled: saved.enabled, volume: clamp(saved.volume, 0, 1, .35) };
        localPreference = true;
      }
    } catch (_) {}
    function preferences() {
      const remote = env.getCurrentUserData?.()?.gameSettings;
      return { enabled: localPreference ? settings.enabled : remote?.soundEnabled !== false,
        volume: settings.volume };
    }
    const allowed = () => !disposed && !doc?.hidden && preferences().enabled && settings.volume > 0;
    const drop = () => { counts.dropped++; return false; };
    function release(voice) {
      if (!voice || !voices.has(voice)) return;
      voices.delete(voice); cancel(voice.timer);
      try { voice.source.disconnect(); voice.gain.disconnect(); } catch (_) {}
      if (current === voice) current = null;
      if (fading === voice) fading = null;
    }
    function halt(voice) {
      if (!voice) return;
      try { voice.source.stop(); } catch (_) {}
      release(voice);
    }
    function stop() {
      epoch++; pending = null; cancel(flushTimer); flushTimer = null;
      [...voices].forEach(halt); current = fading = null;
      stopTitleReveal();stopTitleCloud();
    }
    function ensureContext() {
      if (context) return context;
      const Audio = env.AudioContext || env.webkitAudioContext;
      if (!Audio) return null;
      try {
        context = new Audio();
        master = context.createGain(); master.gain.value = settings.volume;
        if (context.createDynamicsCompressor) {
          compressor = context.createDynamicsCompressor();
          compressor.threshold.value = -12; compressor.knee.value = 18;
          compressor.ratio.value = 6; compressor.attack.value = .003; compressor.release.value = .12;
          master.connect(compressor); compressor.connect(context.destination);
        } else master.connect(context.destination);
        return context;
      } catch (_) { return null; }
    }
    async function loadRaw(id) {
      if (raw.has(id)) return raw.get(id);
      if (failedAt.has(id) && now() - failedAt.get(id) < 30000) return null;
      const promise = (async () => {
        let timeout, controller;
        try {
          if (env.AbortController) {
            controller = new env.AbortController(); timeout = later(() => controller.abort(), 10000);
          }
          const response = await env.fetch('assets/audio/' + id + '.mp3',
            controller ? { signal: controller.signal } : {});
          if (!response.ok) throw new Error('Unavailable sound');
          const bytes = await response.arrayBuffer(); failedAt.delete(id); return bytes;
        } catch (_) { failedAt.set(id, now()); raw.delete(id); return null; }
        finally { if (timeout) cancel(timeout); }
      })();
      raw.set(id, promise); return promise;
    }
    async function loadBuffer(id) {
      if (buffers.has(id)) return buffers.get(id);
      if (!context) return null;
      if (!decoding.has(id)) {
        const promise = (async () => {
          try {
            const bytes = await loadRaw(id);
            if (!bytes || disposed) return null;
            const buffer = await context.decodeAudioData(bytes.slice(0));
            buffers.set(id, buffer); return buffer;
          } catch (_) { failedAt.set(id, now()); return null; }
          finally { decoding.delete(id); }
        })();
        decoding.set(id, promise);
      }
      return decoding.get(id);
    }
    function preload(ids=DEFAULT_AUDIO_WARMUP) {
      if (disposed || !preferences().enabled || !env.fetch) return Promise.resolve([]);
      const selected=[...new Set((Array.isArray(ids)?ids:DEFAULT_AUDIO_WARMUP)
        .filter(id=>Object.prototype.hasOwnProperty.call(SOUNDS,id)))];
      return Promise.allSettled(selected.map(id=>context?loadBuffer(id):loadRaw(id)));
    }
    async function unlock() {
      if (!allowed() || !ensureContext()) return false;
      try {
        if (context.state !== 'running') await context.resume();
        unlocked = context.state === 'running';
        if (unlocked) {
          void preload();
          maybeStartMusic();
          maybeStartTitleReveal();
        }
        return unlocked;
      } catch (_) { unlocked = false; return false; }
    }
    function admissible(cue) {
      if (!allowed() || !unlocked || context?.state !== 'running') return false;
      if (cue.key && seen.has(cue.key)) return false;
      if (now() - (lastPlayed.get(cue.id) ?? -Infinity) < cue.definition.cooldown ||
          now() - (groups.get(cue.definition.group) ?? -Infinity) < cue.definition.cooldown) return false;
      return !current || cue.priority >= current.priority;
    }
    function start(cue, buffer) {
      if (!admissible(cue) || cue.epoch !== epoch || now() - cue.at > FRESH_MS) return drop();
      let voice;
      try {
        // A preemption finishes its 18 ms fade before the new voice becomes audible.
        // At most one outgoing source may exist, even during rapid equal-priority hits.
        halt(fading);
        const time = context.currentTime;
        let startAt = time;
        if (current) {
          const old = current; current = null; fading = old;
          old.gain.gain.cancelScheduledValues(time);
          old.gain.gain.setValueAtTime(old.gain.gain.value, time);
          old.gain.gain.linearRampToValueAtTime(0, time + FADE_SECONDS);
          old.source.stop(time + FADE_SECONDS); startAt += FADE_SECONDS;
        }
        const source = context.createBufferSource(), gain = context.createGain();
        const rate = clamp(cue.rate, .7, 1.4, 1);
        const length = Math.min(buffer.duration, cue.definition.max);
        source.buffer = buffer; source.playbackRate.value = rate;
        gain.gain.setValueAtTime(0, startAt);
        gain.gain.linearRampToValueAtTime(cue.definition.gain * clamp(cue.volume, 0, 1, 1), startAt + .005);
        const endAt = startAt + length / rate;
        gain.gain.setValueAtTime(cue.definition.gain * clamp(cue.volume, 0, 1, 1), Math.max(startAt + .005, endAt - .025));
        gain.gain.linearRampToValueAtTime(0, endAt);
        source.connect(gain); gain.connect(master);
        voice = { source, gain, priority: cue.priority, id: cue.id, timer: null };
        voices.add(voice); current = voice;
        source.onended = () => release(voice);
        source.start(startAt, 0, length);
        voice.timer = later(() => halt(voice), (length / rate + FADE_SECONDS + .1) * 1000);
        lastPlayed.set(cue.id, now()); groups.set(cue.definition.group, now());
        if (cue.key) { seen.set(cue.key, now()); if (seen.size > 512) seen.delete(seen.keys().next().value); }
        counts.played++; counts.peakVoices = Math.max(counts.peakVoices, voices.size); return true;
      } catch (_) { halt(voice); return drop(); }
    }
    async function flush(cue) {
      const buffer = await loadBuffer(cue.id);
      if (pending !== cue) return;
      pending = null; flushTimer = null;
      if (!buffer) { drop(); return; }
      start(cue, buffer);
    }
    function play(id, options = {}) {
      const definition = SOUNDS[id];
      if (!definition) return drop();
      const cue = { ...options, id, definition, epoch, at: now(),
        priority: clamp(options.priority, 0, definition.priority, definition.priority) };
      if (pending && now() - pending.at > FRESH_MS) pending = null;
      if (!admissible(cue) || pending && pending.priority > cue.priority) return drop();
      // One short coalescing slot, never a queue. A result supersedes its click.
      pending = cue; cancel(flushTimer);
      flushTimer = later(() => { void flush(cue); }, 18);
      return true;
    }
    function answer(correct, key) { return play(correct ? 'answer-correct' : 'answer-wrong', { key }); }
    function transition() { stop(); return play('cloud-whoosh'); }
    function syncControls() {
      const panel = doc?.getElementById('game-audio-settings'); if (!panel) return;
      const p = preferences(), toggle = panel.querySelector('[data-sfx-toggle]');
      toggle.setAttribute('aria-checked', String(p.enabled)); toggle.textContent = p.enabled ? '開啟' : '關閉';
      panel.querySelector('input').value = String(Math.round(settings.volume * 100));
      panel.querySelector('output').textContent = Math.round(settings.volume * 100) + '%';
      panel.querySelector('[data-sfx-preview]').disabled = !p.enabled || settings.volume === 0;
    }
    function setPreferences(next = {}) {
      settings = { enabled: typeof next.enabled === 'boolean' ? next.enabled : preferences().enabled,
        volume: clamp(next.volume ?? settings.volume, 0, 1, settings.volume) };
      localPreference = true;
      try { env.localStorage?.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (_) {}
      if (!settings.enabled || settings.volume === 0) {
        stop();
        stopMusic();
      } else {
        preloadMusic();
        maybeStartMusic();
        maybeStartTitleReveal();
      }
      if (master) master.gain.setTargetAtTime(settings.volume, context.currentTime, .01);
      syncControls(); return preferences();
    }
    function listen(target, name, fn, options) {
      target?.addEventListener?.(name, fn, options);
      listeners.push(() => target?.removeEventListener?.(name, fn, options));
    }
    function mount() {
      const page = doc?.getElementById('page-settings');
      if (!page || doc.getElementById('game-audio-settings')) return;
      const link = doc.createElement('link'); link.rel = 'stylesheet'; link.href = 'styles/game-audio.css?v=20261229-settings-heading'; doc.head.appendChild(link);
      const panel = doc.createElement('section'); panel.id = 'game-audio-settings'; panel.className = 'glass-panel game-audio-settings';
      panel.setAttribute('aria-label', '音效設定');
      panel.innerHTML = '<div><h3>音效</h3><p>答題、戰鬥與獎勵提示音</p></div><button type="button" role="switch" aria-label="遊戲音效" data-sfx-toggle></button><label for="game-sfx-volume">音量 <output for="game-sfx-volume"></output><input id="game-sfx-volume" type="range" min="0" max="100" step="1"></label><button type="button" data-sfx-preview>試聽</button>';
      // Keep settings controls outside the page-heading's visual/accessibility wrapper.
      const heading = page.querySelector('.settings-heading') || page.querySelector('h2');
      if (heading) heading.after(panel); else page.prepend(panel);
      panel.querySelector('[data-sfx-toggle]').addEventListener('click', () => {
        setPreferences({ enabled: !preferences().enabled }); void unlock();
      });
      panel.querySelector('input').addEventListener('input', event => setPreferences({ volume: Number(event.target.value) / 100 }));
      panel.querySelector('[data-sfx-preview]').addEventListener('click', () => {
        void unlock().then(ok => { if (ok) play('reward-chime', { priority: 35 }); });
      });
      syncControls();
    }
    function install() {
      if (installed || !doc) return; installed = true;
      const playerReady=()=>!!env.getCurrentUserData?.()?.stats;
      const canUnlock = () => musicPhase !== 'idle' || playerReady();
      listen(doc, 'pointerdown', event => {
        if (canUnlock() && event.isTrusted && event.button === 0) void unlock();
      }, { capture: true, passive: true });
      listen(doc, 'keydown', event => {
        if (canUnlock() && event.isTrusted && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey)
          void unlock();
      }, true);
      listen(doc, 'click', event => {
        if (!event.isTrusted || event.defaultPrevented) return;
        if (musicPhase !== 'idle' && !unlocked) void unlock();
        const button = event.target.closest?.('button,a[href],[role="button"]');
        if (!button || button.disabled || button.getAttribute('aria-disabled') === 'true' || button.closest('#game-audio-settings')) return;
        play('ui-click');
      }, true);
      listen(doc, 'visibilitychange', () => {
        if (!doc.hidden) return;
        stop(); stopMusic(); unlocked = false;
        try { void context?.suspend?.()?.catch(() => {}); } catch (_) {}
      });
      listen(env, 'pagehide', () => { stop(); stopMusic(); unlocked = false; });
      listen(env, 'xiuxian:user-data-ready', () => {
        stop();seen.clear();lastPlayed.clear();groups.clear();syncControls();
        if (!allowed()) stopMusic();
        if(musicPhase!=='idle'&&preferences().enabled){void Promise.allSettled((musicPhase==='title'?sceneIds:['title-cloud']).map(id=>context?loadBuffer(id):loadRaw(id)));}
        if(musicPhase==='title'){titleReady=true;maybeStartTitleReveal();}
        // Only a signed-in player's actual audio preferences justify requests.
        if(preferences().enabled)void preload();
      });
      listen(env, 'xiuxian:friend-request', () => play('reward-chime', { priority: 30, volume: .6 }));
      listen(env, 'xiuxian:features-ready', mount);
      if (doc.readyState === 'loading') listen(doc, 'DOMContentLoaded', mount, { once: true }); else mount();
      // Download the music on page startup, even before a gesture can unlock audio.
      preloadMusic();
      setMusicPhase(env.getGameEntryMusicPhase?.() ?? 'idle');
      if (musicPhase === 'title' && playerReady()) {
        titleReady = true;
        if (preferences().enabled) void Promise.allSettled(sceneIds.map(loadRaw));
      }
    }
    function diagnostics() {
      return { ...counts, contextState: context?.state || 'locked', active: current?.id || null,
        voices: voices.size, pending: pending?.id || null, decoded: buffers.size, failed: [...failedAt.keys()],
        settings: preferences(), unlocked, musicPhase, musicPlaying: !!musicVoice,
        titleReady, titleReveal: !!titleReveal, titleCloud: !!titleCloud };
    }
    function dispose() {
      stop(); stopMusic(); disposed = true; listeners.splice(0).forEach(remove => remove());
      try { void context?.close?.()?.catch(() => {}); } catch (_) {}
    }
    return Object.freeze({ play, answer, transition, stop, unlock, preload, preferences, setPreferences, diagnostics, install, dispose, setMusicPhase, playTitleCloud, stopTitleCloud });
  }
  return Object.freeze({ SOUNDS, createAudioManager });
});
