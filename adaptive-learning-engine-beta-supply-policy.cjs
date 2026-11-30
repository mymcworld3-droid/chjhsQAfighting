'use strict';
// Stage 3B policy primitives only. No network, persistence, model calls or release switch.
const APPROVED_ORIGINS = new Set(['independently-licensed-example','owner-authored-example']);
function referenceEligible(record) {
  // Rights decision must come from a trusted server-side authorization process.
  // This helper is not a rights verifier or a route; never trust client records.
  return Boolean(record && APPROVED_ORIGINS.has(record.origin) &&
    record.rightsStatus === 'verified' && record.allowAnalysis === true &&
    record.allowGeneration === true && record.allowSharedReuse === true &&
    record.revoked === false && typeof record.rightsEvidenceId === 'string' &&
    record.rightsEvidenceId.trim().length > 0);
}
function integer(value, name, max=1000000) {
  if (!Number.isSafeInteger(value) || value < 0 || value > max) throw new RangeError(name);
  return value;
}
function positive(value,name) {
  if (!Number.isFinite(value) || value <= 0 || value > 3600000) throw new RangeError(name);
  return value;
}
function planSupply({ready,inFlight,answerMs,prepareMs,globalSlots,remainingCalls,searchSlots=0,remainingSearchCalls=0,needsReference=false,searchInFlight=false}={}) {
  integer(ready,'ready',10); integer(inFlight,'inFlight',10);
  integer(globalSlots,'globalSlots'); integer(remainingCalls,'remainingCalls');
  integer(searchSlots,'searchSlots'); integer(remainingSearchCalls,'remainingSearchCalls');
  if(typeof needsReference!=='boolean'||typeof searchInFlight!=='boolean') throw new TypeError('search flags');
  positive(answerMs,'answerMs'); positive(prepareMs,'prepareMs');
  if(ready+inFlight>10) throw new RangeError('queue capacity');
  const ratio=prepareMs/answerMs;
  const target=Math.min(10,Math.max(5,Math.ceil(ratio)+4));
  const concurrency=Math.min(3,Math.max(1,Math.ceil(ratio)+1));
  // Each generated question reserves one generation and two independent reviews.
  // Retries and provider-specific costs require separate reservation in durable scheduler.
  const slots=Math.max(0,Math.min(concurrency-inFlight,globalSlots,Math.floor(remainingCalls/3),target-ready-inFlight,10-ready-inFlight));
  return Object.freeze({target,concurrency,generate:slots,reserveCalls:slots*3,
    priority:ready===0?'first':ready<4?'urgent':'normal',
    search:needsReference&&!searchInFlight&&searchSlots>0&&remainingSearchCalls>0?1:0});
}
module.exports={referenceEligible,planSupply};
