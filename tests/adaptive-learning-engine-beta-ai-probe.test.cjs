'use strict';
const test=require('node:test');const a=require('node:assert/strict');
const {runProbe,configured,validQuestion}=require('../adaptive-learning-engine-beta-ai-probe.cjs');
const env={ADAPTIVE_BETA_AI_DIAGNOSTIC_APPROVED:'1',ADAPTIVE_BETA_GEMINI_API_KEY:'synthetic-not-a-real-key'};
test('AI probe refuses missing account confirmation or isolated key without network',async()=>{
 const fetcher=()=>a.fail('unexpected network');
 a.equal((await runProbe({env:{},fetcher})).blocker,'account-approval-unconfirmed');
 a.equal((await runProbe({env:{ADAPTIVE_BETA_AI_DIAGNOSTIC_APPROVED:'1'},fetcher})).blocker,'ai-provider-unconfigured');
});
test('synthetic probe makes three bounded calls and withholds generated answer from reviewers',async()=>{
 const requests=[];const question={a:[2,3],b:[4,5],answer:23};
 const fetcher=async(url,opts)=>{
  a.equal(url,'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent');a.equal(opts.redirect,'error');
  const b=JSON.parse(opts.body);requests.push(b);a.equal(b.generationConfig.maxOutputTokens,800);a.equal(b.generationConfig.thinkingConfig.thinkingLevel,'LOW');
  const val=requests.length===1?question:requests.length===2?{answer:23}:{pass:true};
  return new Response(JSON.stringify({usageMetadata:{promptTokenCount:10,candidatesTokenCount:8},candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(val)}]}}]}));
 };
 const r=await runProbe({env,fetcher});a.equal(r.calls,3);a.equal(r.inputTokens,30);a.equal(r.outputTokens,24);a.equal(r.generationVerified,true);a.equal(r.blindSolveVerified,true);a.equal(r.qualityReviewVerified,true);a.equal(r.ageSafetyAcceptance,false);a.equal(r.stage3Approval,false);
 for(const b of requests.slice(1))a.equal(JSON.parse(b.contents[0].parts[0].text).answer,undefined);
});
test('wrong or out-of-scope synthetic generation never proceeds to review',async()=>{
 a.equal(validQuestion({a:[1,2,3],b:[1,2,3],answer:14}),false);
 const r=await runProbe({env,fetcher:async()=>new Response(JSON.stringify({usageMetadata:{promptTokenCount:10,candidatesTokenCount:8},candidates:[{finishReason:'STOP',content:{parts:[{text:'{"a":[1,2],"b":[3,4],"answer":99}'}]}}]}))});
 a.equal(r.calls,1);a.equal(r.blocker,'ai-generation-invalid');a.equal(r.stage3Approval,false);
});

const synthetic={a:[-4,3],b:[2,-5],answer:-23};
const reply=(value,patch={})=>new Response(JSON.stringify({usageMetadata:{promptTokenCount:10,candidatesTokenCount:8},candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(value)}]}}],...patch}));
test('deterministic validation covers signs, zero dot product, range and incorrect answers',()=>{
 const vectors=[];for(let x=-3;x<=3;x++)for(let y=-3;y<=3;y++)if(x||y)vectors.push([x,y]);
 let n=0;for(const x of vectors)for(const y of vectors){
  const expected=x[0]*y[0]+x[1]*y[1];a.equal(validQuestion({a:x,b:y,answer:expected}),true);
  a.equal(validQuestion({a:x,b:y,answer:expected+1}),false);n++;
 }a.equal(n,2304);
 for(const q of [{a:[0,0],b:[1,2],answer:0},{a:[21,1],b:[1,2],answer:23},{a:[1,2],b:[1,2],answer:'5'},{a:[1,2],b:[1,2],answer:5,extra:true}])a.equal(validQuestion(q),false);
});
test('rate limiting and malformed generation fail closed without retries',async()=>{
 for(const [fetcher,blocker] of [[async()=>new Response('',{status:429}),'ai-rate-limited'],[async()=>new Response('not json'),'ai-response-invalid'],[async()=>reply(synthetic,{usageMetadata:{promptTokenCount:10,candidatesTokenCount:801}}),'ai-usage-invalid']]){
  const r=await runProbe({env,fetcher});a.equal(r.calls,1);a.equal(r.blocker,blocker);a.equal(r.generationVerified,false);a.equal(r.stage3Approval,false);
 }
});
test('blind solve and quality review actually overlap and never see the answer',async()=>{
 let calls=0;const pending=[];let bothStarted;const started=new Promise(resolve=>{bothStarted=resolve;});
 const work=runProbe({env,fetcher:async(url,opts)=>{
  calls++;const b=JSON.parse(opts.body);if(calls===1)return reply(synthetic);
  a.equal(JSON.parse(b.contents[0].parts[0].text).answer,undefined);
  return new Promise(resolve=>{pending.push({resolve,role:b.systemInstruction.parts[0].text});if(pending.length===2)bothStarted();});
 }});
 await started;
 a.equal(calls,3);for(const p of pending)p.resolve(reply(p.role.startsWith('Solve')?{answer:-23}:{pass:true}));
 const r=await work;a.equal(r.blindSolveVerified,true);a.equal(r.qualityReviewVerified,true);a.equal(r.stage3Approval,false);a.equal(r.ageSafetyAcceptance,false);
});
test('either review rejecting or returning extra fields blocks acceptance',async()=>{
 for(const [solve,review] of [[{answer:-22},{pass:true}],[{answer:-23},{pass:false}],[{answer:-23,extra:true},{pass:true}],[{answer:-23},{pass:true,extra:true}]]){
  let n=0;const r=await runProbe({env,fetcher:async()=>reply([synthetic,solve,review][n++])});
  a.equal(r.calls,3);a.equal(r.generationVerified,true);a.equal(r.blocker,'ai-review-not-passed');a.equal(r.stage3Approval,false);
 }
});
test('missing or oversized provider responses cannot enter review',async()=>{
 for(const [fetcher,blocker] of [[async()=>new Response('x'.repeat(65537)),'ai-response-too-large'],[async()=>reply(synthetic,{candidates:[{finishReason:'MAX_TOKENS',content:{parts:[{text:JSON.stringify(synthetic)}]}}]}),'ai-incomplete']]){
  const r=await runProbe({env,fetcher});a.equal(r.calls,1);a.equal(r.blocker,blocker);a.equal(r.stage3Approval,false);
 }
});
