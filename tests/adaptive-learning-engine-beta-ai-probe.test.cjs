'use strict';
const test=require('node:test');const a=require('node:assert/strict');
const {runProbe,configured,validQuestion}=require('../adaptive-learning-engine-beta-ai-probe.cjs');
const env={ADAPTIVE_BETA_AI_DIAGNOSTIC_APPROVED:'1',ADAPTIVE_BETA_OPENAI_API_KEY:'synthetic-not-a-real-key'};
test('AI probe refuses missing account confirmation or isolated key without network',async()=>{
 const fetcher=()=>a.fail('unexpected network');
 a.equal((await runProbe({env:{},fetcher})).blocker,'account-approval-unconfirmed');
 a.equal((await runProbe({env:{ADAPTIVE_BETA_AI_DIAGNOSTIC_APPROVED:'1'},fetcher})).blocker,'ai-provider-unconfigured');
});
test('synthetic probe makes three bounded calls and withholds generated answer from reviewers',async()=>{
 const requests=[];const question={a:[2,3],b:[4,5],answer:23};
 const fetcher=async(url,opts)=>{
  a.equal(url,'https://api.openai.com/v1/chat/completions');a.equal(opts.redirect,'error');
  const b=JSON.parse(opts.body);requests.push(b);a.equal(b.store,false);a.equal(b.max_completion_tokens,800);
  const val=requests.length===1?question:requests.length===2?{answer:23}:{pass:true};
  return new Response(JSON.stringify({usage:{prompt_tokens:10,completion_tokens:8},choices:[{finish_reason:'stop',message:{content:JSON.stringify(val)}}]}));
 };
 const r=await runProbe({env,fetcher});a.equal(r.calls,3);a.equal(r.inputTokens,30);a.equal(r.outputTokens,24);a.equal(r.generationVerified,true);a.equal(r.blindSolveVerified,true);a.equal(r.qualityReviewVerified,true);a.equal(r.ageSafetyAcceptance,false);a.equal(r.stage3Approval,false);
 for(const b of requests.slice(1))a.equal(JSON.parse(b.messages[1].content).answer,undefined);
});
test('wrong or out-of-scope synthetic generation never proceeds to review',async()=>{
 a.equal(validQuestion({a:[1,2,3],b:[1,2,3],answer:14}),false);
 const r=await runProbe({env,fetcher:async()=>new Response(JSON.stringify({usage:{prompt_tokens:10,completion_tokens:8},choices:[{finish_reason:'stop',message:{content:'{"a":[1,2],"b":[3,4],"answer":99}'}}]}))});
 a.equal(r.calls,1);a.equal(r.blocker,'ai-generation-invalid');a.equal(r.stage3Approval,false);
});
