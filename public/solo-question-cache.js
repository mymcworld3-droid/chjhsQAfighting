// 單人練習待答題庫：保留目前帳號／範圍的待答題，並保留最近已看過題目用於去重。
// v2 仍沿用原本 localStorage key，會自動相容 v1 資料。
export const SOLO_QUESTION_CACHE_KEY = 'xiuxian:solo-unanswered:v1';
const HISTORY_LIMIT = 80;
const readingId=item=>item?.soloProof||!item?.data?(/^reading:[a-f0-9]{24}:[123]$/.test(String(item?.meta?.template_id||item?.template_id||''))?String(item?.meta?.template_id||item?.template_id):''):'';

function normalizedFingerprint(value, ignoreNumbers = false) {
  let text = String(value ?? '').toLowerCase()
    .replace(/\\[a-z]+/g, ' ')
    .replace(/[{}$^_=+×÷*\/\\]/g, ' ')
    .replace(/[，。！？；：、,.!?;:「」『』（）()\[\]<>]/g, '')
    .replace(/\s+/g, '');
  if (ignoreNumbers) {
    text = text
      .replace(/[-+]?\d+(?:\.\d+)?/g, '#')
      .replace(/[一二三四五六七八九十百千萬億兩〇零]+/g, '#');
  }
  return text;
}

function structuralSimilarity(a, b) {
  const A = normalizedFingerprint(a, true);
  const B = normalizedFingerprint(b, true);
  if (A.length < 12 || B.length < 12) return 0;
  if (A === B) return 1;

  const grams = (text) => {
    const set = new Set();
    for (let i = 0; i <= text.length - 3; i++) set.add(text.slice(i, i + 3));
    return set;
  };
  const left = grams(A);
  const right = grams(B);
  if (!left.size || !right.size) return 0;
  let overlap = 0;
  for (const gram of left) if (right.has(gram)) overlap++;
  return (2 * overlap) / (left.size + right.size);
}

function structuralDuplicate(a, b) {
  if (!a || !b) return false;
  const exactA = normalizedFingerprint(a);
  const exactB = normalizedFingerprint(b);
  if (exactA && exactA === exactB) return true;
  return structuralSimilarity(a, b) >= 0.80;
}

function compactMeta(item) {
  const q = item?.data?.q || item?.q || item?.question || '';
  return {
    // This is only duplicate-detection metadata, not the saved question.
    q: String(globalThis.QAQuestionVisualEngine?.plainText(q)??q).slice(0, 500),
    bankQuestionId: String(item?.bankQuestionId || '').slice(0, 160),
    concept_id: String(item?.meta?.concept_id || item?.concept_id || '').slice(0, 100),
    template_id: String(item?.meta?.template_id || item?.template_id || '').slice(0, 120),
    question_form: String(item?.meta?.question_form || item?.question_form || '').slice(0, 60),
    cognitive_level: Math.max(1, Math.min(5, Number(item?.meta?.cognitive_level || item?.cognitive_level) || 1)),
    reasoning_steps: Math.max(1, Math.min(6, Number(item?.meta?.reasoning_steps || item?.reasoning_steps) || 1))
  };
}


// Local presentation accounting is a scheduling hint, never a mastery record.
// A resumed active question is counted once, not once per render.
const englishTracks=['lesson-outline','application'],chineseTracks=['chinese-core','chinese-extension','chinese-pronunciation','chinese-character-form'];
const languageTracks=[...englishTracks,...chineseTracks];
function languageObservation(item){
  const m=item?.adaptive;
  if(!item?.soloProof||item?.recoveryOrigin||item?.extendedPractice||
    item?.sourceMode!=='focused'||!(m?.subject==='英文'?englishTracks:m?.subject==='國文'?chineseTracks:[]).includes(m?.languageTrack)||m.languagePolicyVersion!=='focused-language-outline-v1'||
    !languageTracks.includes(m.languageTrack)||!/^[a-f0-9]{24}$/.test(String(m.scopeId||''))||
    !/^[A-Za-z0-9_-]{8,80}$/.test(String(m.questionId||'')))return null;
  return {id:m.questionId,scopeId:m.scopeId,track:m.languageTrack};
}
function validLanguageObservation(x){
  return x&&/^[A-Za-z0-9_-]{8,80}$/.test(String(x.id||''))&&/^[a-f0-9]{24}$/.test(String(x.scopeId||''))&&languageTracks.includes(x.track);
}

export function createSoloQuestionCache(storage) {
  let uid = '';
  let scope = '';
  let active = null;
  let queue = [];
  let history = [];
  let languagePresented = [];
  let persistent = true;
  let practiceGroup = null;
  const validGroup = g => g && typeof g.key === 'string' && g.key.length > 0 && Number.isInteger(g.answered) && g.answered >= 0 && g.answered <= 5 && Number.isSafeInteger(g.number) && g.number > 0;

  function validQuestion(item) {
    const q = item?.data;
    return item && typeof item === 'object' &&
      typeof q?.q === 'string' && q.q.length > 0 &&
      Array.isArray(q.opts) && q.opts.length >= 2 &&
      !globalThis.QAQuestionVisualEngine?.answerIssue(q.q,q.opts) &&
      globalThis.QAQuestionVisualEngine?.inspectInline(q.exp).valid!==false &&
      [q.q,...q.opts,q.exp].every(v=>globalThis.QAMathGuard?.inspectQuestionField?.(globalThis.QAQuestionVisualEngine?.plainText(v)??v).valid!==false) &&
      Number.isInteger(q.ans) && q.ans >= 0 && q.ans < q.opts.length &&
      (!item.soloProof || !globalThis.QAAnswerConclusion?.choiceAnswerMismatch(
        q.opts[q.ans], q.opts.filter((_, index) => index !== q.ans),
        globalThis.QAQuestionVisualEngine?.plainText(q.exp) ?? q.exp)) &&
      typeof item.rank === 'string' && typeof item.badge === 'string';
  }

  function validHistory(item) {
    return item && typeof item === 'object' && typeof item.q === 'string' && item.q.trim().length > 0;
  }

  function safeRead() {
    try {
      const raw = storage?.getItem(SOLO_QUESTION_CACHE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      persistent = false;
      return null;
    }
  }

  function save() {
    if (!uid || !scope) return;
    try {
      storage?.setItem(SOLO_QUESTION_CACHE_KEY, JSON.stringify({
        version: 2, uid, scope, active, queue, history: history.slice(-HISTORY_LIMIT), languagePresented:languagePresented.slice(-HISTORY_LIMIT), practiceGroup
      }));
      persistent = !!storage;
    } catch (_) {
      persistent = false;
    }
  }

  function activate(nextUid, nextScope) {
    const identity = String(nextUid || '');
    const range = String(nextScope || '');
    if (!identity || !range) {
      uid = '';
      scope = '';
      active = null;
      queue = [];
      history = [];
      languagePresented = [];
      practiceGroup = null;
      return false;
    }
    if (uid === identity && scope === range) return true;

    const stored = safeRead();
    uid = identity;
    scope = range;
    if ((stored?.version === 1 || stored?.version === 2) && stored.uid === uid && stored.scope === scope) {
      active = validQuestion(stored.active) ? stored.active : null;
      queue = Array.isArray(stored.queue) ? stored.queue.filter(validQuestion) : [];
      history = stored.version === 2 && Array.isArray(stored.history)
        ? stored.history.filter(validHistory).slice(-HISTORY_LIMIT)
        : [];
      languagePresented=Array.isArray(stored.languagePresented)?stored.languagePresented.filter(validLanguageObservation).slice(-HISTORY_LIMIT):[];
      practiceGroup=validGroup(stored.practiceGroup)?stored.practiceGroup:null;
    } else {
      // 只保存目前作用中的帳號／範圍，切換範圍時不沿用舊範圍歷史。
      active = null;
      queue = [];
      history = [];
      languagePresented = [];
      // Reporting an out-of-range question updates only the exclusion revision.
      // Keep group progress; discard old questions so the new rule takes effect.
      practiceGroup = null;
      if (stored?.uid===uid && validGroup(stored.practiceGroup)) {
        try {
          const previous=JSON.parse(stored.scope), current=JSON.parse(scope);
          delete previous.exclusionRevision; delete current.exclusionRevision;
          if (JSON.stringify(previous)===JSON.stringify(current)) practiceGroup=stored.practiceGroup;
        } catch (_) { /* non-JSON scopes are not migrated */ }
      }
    }
    save();
    return true;
  }

  function markLanguagePresented(item){
    if(!uid||!scope||active!==item)return false;
    const observation=languageObservation(item);
    if(!observation||languagePresented.some(x=>x.scopeId===observation.scopeId&&x.id===observation.id))return false;
    languagePresented=[...languagePresented,observation].slice(-HISTORY_LIMIT);save();return true;
  }
  function languageContext(){
    return {focusedLanguagePresented:languagePresented.map(x=>({...x})),focusedLanguagePending:[active,...queue].map(languageObservation).filter(Boolean).slice(0,10)};
  }
  function getActive() { return active; }
  function getQueue() { return queue.slice(); }
  function getHistory() { return history.slice(); }
  function pendingCount() { return queue.length + (active ? 1 : 0); }
  function isPersistent() { return persistent; }
  function isCurrent(checkUid, checkScope) {
    return uid === checkUid && scope === checkScope && !!uid;
  }

  function isDuplicate(question) {
    if (!validQuestion(question)) return true;
    // A reading passage can contain several distinct blanks or subquestions.
    // Their official source IDs distinguish them even when most text is shared.
    if (question.bankQuestionId) {
      return [active, ...queue].some(old => old?.bankQuestionId === question.bankQuestionId);
    }
    const text = question.data.q;
    const read=readingId(question);
    if(read)return [active,...queue,...history].some(old=>readingId(old)===read||normalizedFingerprint(old?.data?.q||old?.q)===normalizedFingerprint(text));
    const candidates = [
      active?.data?.q,
      ...queue.map(item => item?.data?.q),
      ...history.map(item => item?.q)
    ].filter(Boolean);
    return candidates.some(old => structuralDuplicate(text, old));
  }

  function append(question) {
    if (!uid || !scope || !validQuestion(question) || isDuplicate(question)) return false;
    queue.push(question);
    save();
    return true;
  }

  function takeNext(preferred = () => false) {
    if (active) return active;
    // 訂正題生成後仍追加在隊尾；取下一題時優先選已完成的訂正題。
    // 目前正在作答的 active 永遠不被中途替換。
    const correction = queue.findIndex(item => !!item.recoveryOrigin);
    const index = correction >= 0 ? correction : queue.findIndex(preferred);
    active = queue.splice(Math.max(0, index), 1)[0] || null;
    save();
    return active;
  }

  // Strict draw for five-question free practice only. Never fall back to an
  // unrelated question, and preserve any parked PvE/other-range question.
  function takeMatching(matches) {
    if (active && matches(active)) return active;
    const correction = queue.findIndex(q => q.recoveryOrigin && matches(q));
    const index = correction >= 0 ? correction : queue.findIndex(matches);
    if (index < 0) return null;
    const next = queue.splice(index, 1)[0];
    if (active) queue.unshift(active);
    active = next;
    save();
    return active;
  }

  function getPracticeGroup() { return practiceGroup ? {...practiceGroup} : null; }
  function beginPracticeGroup(key) {
    if (!uid || !scope || typeof key !== 'string' || !key) return null;
    if (practiceGroup?.key === key && practiceGroup.answered < 5) return getPracticeGroup();
    practiceGroup = {key, answered: 0, number: (practiceGroup?.number || 0) + 1};
    save();
    return getPracticeGroup();
  }
  function countPracticeAnswer(key) {
    if (!practiceGroup || practiceGroup.key !== key || practiceGroup.answered >= 5) return false;
    practiceGroup.answered++;
    save();
    return true;
  }

  function setActive(question) {
    if (!uid || !scope || !validQuestion(question) || isDuplicate(question)) return false;
    active = question;
    save();
    return true;
  }

  function persistActive(question) {
    // Assistance belongs to this exact unanswered object; never replace it with
    // another question or pass through the duplicate-question insertion path.
    if (!uid || !scope || active !== question || !validQuestion(question)) return false;
    save();
    return true;
  }

  function remember(question) {
    const item = compactMeta(question);
    if (!item.q) return false;

    // 同一道或只換數字的題目只保留最近一次，避免歷史被同型題灌滿。
    const read=readingId(item);
    history = history.filter(old => item.bankQuestionId
      ? old.bankQuestionId !== item.bankQuestionId : read ? readingId(old)!==read : !structuralDuplicate(old.q, item.q));
    history.push(item);
    history = history.slice(-HISTORY_LIMIT);
    save();
    return true;
  }

  function discardUnverified() {
    // Cached AI questions from older builds have no server receipt. Keep the
    // ordinary history and all file-bank questions, which the server can verify.
    const usable = item => !!(item?.soloProof || item?.bankQuestionId);
    if (active && !usable(active)) active = null;
    queue = queue.filter(usable);
    save();
  }

  function discardLegacyDiagnostics(policyVersion) {
    const retained = queue.filter(item => {
      const meta = item.adaptive;
      return !meta || item.recoveryOrigin || meta.role !== 'diagnostic' ||
        meta.difficulty !== 'easy' || Number(meta.policyVersion) >= policyVersion;
    });
    if (retained.length === queue.length) return;
    queue = retained;
    save();
  }

  function consumeActive({ remember: shouldRemember = false } = {}) {
    if (!active) return false;
    if (shouldRemember) remember(active);
    active = null;
    save();
    return true;
  }

  return {
    activate, getActive, getQueue, getHistory, markLanguagePresented, languageContext, pendingCount, isPersistent,
    isCurrent, isDuplicate, append, takeNext, takeMatching, getPracticeGroup, beginPracticeGroup, countPracticeAnswer, setActive, persistActive, remember, consumeActive, discardUnverified, discardLegacyDiagnostics
  };
}
