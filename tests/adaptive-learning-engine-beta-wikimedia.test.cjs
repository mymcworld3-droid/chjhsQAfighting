'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const {createProvider}=require('../adaptive-learning-engine-beta-wikimedia.cjs');
const json=(body,status=200)=>({status,headers:{'content-type':'application/json'},bytes:Buffer.from(JSON.stringify(body))});
const search={query:{search:[{ns:0,pageid:7,title:'Vectors'},{ns:1,pageid:8,title:'Talk'},{ns:0,pageid:7,title:'duplicate'}]}};
const section={parse:{pageid:7,revid:19,sections:[{index:'1',line:'Dot product examples'},{index:'T-1',line:'Template'},{index:'0',line:'Lead'}]}};
const content={parse:{pageid:7,revid:19,wikitext:'Dot product example fixture; not a real reference.'}};
const opts={pause:async()=>{},now:()=>100};
test('search fixed endpoint, no raw player input, metadata only',async()=>{
 let url;const p=createProvider({...opts,transport:async(u,o)=>{url=u;assert.deepEqual(o.headers,{Accept:'application/json'});return json(search);}});
 await assert.rejects(p.search('my private scope'),e=>e.code==='unknown-public-concept');
 const r=await p.search('plane-dot-en');assert.equal(url.hostname,'en.wikibooks.org');assert.equal(url.pathname,'/w/api.php');assert.equal(url.searchParams.get('list'),'search');assert.equal(r.hits.length,1);assert.equal(r.hits[0].rightsStatus,'unknown');assert.equal(p.usage().calls,1);
});
test('section is bound to discovered page and revision, no raw content returned',async()=>{
 const seen=[];const p=createProvider({...opts,transport:async(u)=>{seen.push(u);return json(seen.length===1?search:seen.length===2?section:content);}});
 await assert.rejects(p.listSections('plane-dot-en',7),e=>e.code==='undiscovered-page');
 await p.search('plane-dot-en');const list=await p.listSections('plane-dot-en',7);assert.equal(list.length,1);
 await assert.rejects(p.inspectSection('plane-dot-en',7,'2'),e=>e.code==='undiscovered-section');
 const x=await p.inspectSection('plane-dot-en',7,'1');assert.equal(seen[2].searchParams.get('oldid'),'19');assert.equal(seen[2].searchParams.get('section'),'1');assert.equal(x.exampleSignal,true);assert.equal(x.sectionHash.length,64);assert.equal(x.stage3Approval,false);assert.equal(x.wikitext,undefined);assert.equal(x.rightsStatus,'unknown');
});
test('mismatched revision rejected',async()=>{let i=0;const p=createProvider({...opts,transport:async()=>json([search,section,{parse:{...content.parse,revid:20}}][i++])});await p.search('plane-dot-en');await p.listSections('plane-dot-en',7);await assert.rejects(p.inspectSection('plane-dot-en',7,'1'),e=>e.code==='provider-invalid-response');});
test('rate limit and maxlag stop further calls, no retries',async()=>{for(const res of [json({},429),json({error:{code:'maxlag'}})]){const p=createProvider({...opts,transport:async()=>res});await assert.rejects(p.search('plane-dot-en'));await assert.rejects(p.search('plane-dot-en'),e=>e.code==='diagnostic-budget-exhausted');assert.equal(p.usage().calls,1);}});
test('bounded budget, no fallback after exhausted quota',async()=>{const p=createProvider({...opts,maxCalls:1,transport:async()=>json(search)});await p.search('plane-dot-en');await assert.rejects(p.listSections('plane-dot-en',7),e=>e.code==='diagnostic-budget-exhausted');});
