'use strict';
// Manual, isolated synthetic API smoke test. Never accepts user/source inputs.
// No production routes, no model fallback or automatic spend.
const MODEL='gemini-3.1-flash-lite';
const ENDPOINT='https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent';
const fail=code=>{throw Object.assign(Error(code),{code});};
function configured(env){
  if(env.ADAPTIVE_BETA_AI_DIAGNOSTIC_APPROVED!=='1')return 'account-approval-unconfirmed';
  const k=env.ADAPTIVE_BETA_GEMINI_API_KEY;
  if(typeof k!=='string'||k.length<16||k.length>512||/\s/.test(k))return 'ai-provider-unconfigured';
  return null;
}
const integer=v=>Number.isSafeInteger(v)&&Math.abs(v)<=20;
const exactKey=(v,key)=>Boolean(v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===1&&Object.hasOwn(v,key));
function validQuestion(q){
  return q&&Object.keys(q).sort().join(',')==='a,answer,b'&&[q.a,q.b].every(v=>Array.isArray(v)&&v.length===2&&v.every(integer)&&v.some(x=>x!==0))&&Number.isSafeInteger(q.answer)&&q.answer===q.a[0]*q.b[0]+q.a[1]*q.b[1];
}
async function boundedJSON(res){
  if(!res.body||!res.ok)fail(res.status===429?'ai-rate-limited':'ai-provider-http-error');
  const reader=res.body.getReader();let n=0;const parts=[];
  try{while(true){const x=await reader.read();if(x.done)break;n+=x.value.byteLength;if(n>65536){await reader.cancel();fail('ai-response-too-large');}parts.push(Buffer.from(x.value));}}
  finally{reader.releaseLock();}
  try{return JSON.parse(Buffer.concat(parts,n).toString('utf8'));}catch{fail('ai-response-invalid');}
}
async function runProbe({env=process.env,fetcher=fetch,now=Date.now}={}){
  const report={provider:'gemini-api',model:MODEL,kind:'synthetic-only',calls:0,inputTokens:0,outputTokens:0,generationVerified:false,blindSolveVerified:false,qualityReviewVerified:false,ageSafetyAcceptance:false,stage3Approval:false};
  const start=now(),block=configured(env);
  if(block)return {...report,blocker:block,totalMs:now()-start};
  async function call(system,user){
    report.calls++;
    const t=now();
    let res;try{res=await fetcher(ENDPOINT,{method:'POST',redirect:'error',signal:AbortSignal.timeout(30000),headers:{'Content-Type':'application/json','x-goog-api-key':env.ADAPTIVE_BETA_GEMINI_API_KEY},body:JSON.stringify({systemInstruction:{parts:[{text:system}]},contents:[{role:'user',parts:[{text:user}]}],generationConfig:{maxOutputTokens:800,thinkingConfig:{thinkingLevel:'LOW'},responseMimeType:'application/json'}})});}catch{fail('ai-network-error');}
    const d=await boundedJSON(res);
    const u=d.usageMetadata||{}, output=(u.candidatesTokenCount??0)+(u.thoughtsTokenCount??0);if(!Number.isSafeInteger(u.promptTokenCount)||u.promptTokenCount<0||!Number.isSafeInteger(output)||output<0||output>800)fail('ai-usage-invalid');
    report.inputTokens+=u.promptTokenCount;report.outputTokens+=output;
    const c=d.candidates?.[0], content=(c?.content?.parts||[]).filter(p=>!p.thought&&typeof p.text==='string').map(p=>p.text).join('');if(c?.finishReason!=='STOP'||!content)fail('ai-incomplete');
    let value;try{value=JSON.parse(content);}catch{fail('ai-response-invalid');}
    return {value,ms:now()-t};
  }
  try{
    const g=await call('Return only a JSON object. This is an adult developer synthetic algebra test, not an actual learner or reference.','Generate an original plane dot product exercise represented only by keys a, b (each exactly two integer coordinates -20..20, nonzero vectors) and answer (their integer dot product).');
    if(!validQuestion(g.value))fail('ai-generation-invalid');
    report.generationVerified=true;report.generationMs=g.ms;
    // Independent requests: no previous transcript, generated answer, or user data.
    const prompt=JSON.stringify({a:g.value.a,b:g.value.b,task:'compute the two-dimensional dot product'});
    const [s,q]=await Promise.allSettled([
      call('Solve independently. Return only JSON with key answer, an integer.',prompt),
      call('Review if the exercise has complete premises, a unique answer and no content beyond basic 2D dot product. Return only JSON with key pass, a boolean.',prompt)
    ]);
    if(s.status==='fulfilled'){report.blindSolveVerified=exactKey(s.value.value,'answer')&&Number.isSafeInteger(s.value.value.answer)&&s.value.value.answer===g.value.answer;report.blindSolveMs=s.value.ms;}
    if(q.status==='fulfilled'){report.qualityReviewVerified=exactKey(q.value.value,'pass')&&q.value.value.pass===true;report.qualityReviewMs=q.value.ms;}
    if(!report.blindSolveVerified||!report.qualityReviewVerified)report.blocker='ai-review-not-passed';
  }catch(e){report.blocker=typeof e?.code==='string'&&/^ai-[a-z-]+$/.test(e.code)?e.code:'ai-probe-error';}
  report.totalMs=now()-start;return report;
}
module.exports={runProbe,configured,validQuestion};
