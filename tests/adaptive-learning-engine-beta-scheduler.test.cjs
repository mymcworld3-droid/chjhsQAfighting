'use strict';
const test=require('node:test'),a=require('node:assert/strict'),P=require('../adaptive-learning-engine-beta-scheduler.cjs');
const graph='a'.repeat(64),binding='b'.repeat(64);
const target=(i,modes=['calculate','explain'])=>({conceptId:'c'+i,revision:1,graphHash:graph,modes});
function candidate(ids,mode='calculate',difficulty=2,questionType='single',route='original'){
 return {id:[ids.join('-'),mode,difficulty,questionType,route].join(':'),links:ids.map(i=>({conceptId:'c'+i,revision:1,graphHash:graph})),primaryConceptId:'c'+ids[0],assessmentMode:mode,difficulty,questionType,prerequisiteConceptIds:[],integrationVerified:ids.length>1,route};
}
function fixture(n=4,{multi=true,missing=[],metrics=true}={}){
 const targets=Array.from({length:n},(_,i)=>target(i)),candidates=[];
 for(let i=0;i<n;i++)if(!missing.includes(i))for(const mode of targets[i].modes)for(const d of [1,2,3,4,5])candidates.push(candidate([i],mode,d,mode==='calculate'?'numeric':'single'));
 if(multi)for(let i=0;i<n-1;i++)if(!missing.includes(i)&&!missing.includes(i+1))candidates.push(candidate([i,i+1],'explain',4,'multiple'));
 return {binding,targets,candidates,metrics:metrics?targets.map(t=>({conceptId:t.conceptId,conceptRevision:1,mastery:.65,confidence:.8,dueAt:1})):[]};
}
const step=(ctx,state,at=100000,extra={})=>{
 const x=P.reserve(ctx,state,{now:at,...extra}),p=x.plan.selection;a.ok(p);
 const event={binding,sequence:p.sequence,at};
 let s=P.observe(x.state,{...event,kind:'presented'});
 s=P.observe(s,{...event,kind:'answered',results:p.conceptIds.map(conceptId=>({conceptId,correct:true}))});
 return {state:s,p,plan:x.plan};
};
test('stage13 2000 valid answers track rolling 40/30/20/10 with all roles feasible',()=>{
 const ctx=fixture();let s=P.newState(ctx),roles={coverage:0,weakness:0,challenge:0,review:0};
 for(let i=0;i<2000;i++){const x=step(ctx,s,100000+i);s=x.state;if(i>=100)roles[x.p.role]++;}
 for(const [k,w] of Object.entries({coverage:.4,weakness:.3,challenge:.2,review:.1}))a.ok(Math.abs(roles[k]/1900-w)<.045,JSON.stringify(roles));
 a.equal(s.validAnswers,2000);a.ok(Object.values(s.rows).every(x=>x.attemptedCount>0&&x.correctCount===x.attemptedCount));
});
test('stage13 long-run earliest-deadline coverage with sparse inventory, blocked concept never scheduled',()=>{
 const ctx=fixture(20,{multi:false,missing:[19]});ctx.metrics=ctx.metrics.map((x,i)=>({...x,mastery:i===0?.1:.9,dueAt:i===0?1:null}));
 let s=P.newState(ctx);const last=new Map();let largest=0;
 for(let i=1;i<=1200;i++){const x=step(ctx,s,100000+i,{profile:'weakness'});s=x.state;const id=x.p.conceptIds[0];a.notEqual(id,'c19');largest=Math.max(largest,i-(last.get(id)??0));last.set(id,i);a.equal(x.plan.coverageWindow,38);a.deepEqual(x.plan.blocked,[{conceptId:'c19',reason:'no-compatible-supply',searchPriority:'high'}]);}
 a.equal(last.size,19);a.ok(largest<=38,'max gap '+largest);for(const t of last.values())a.ok(1200-t<=38);a.equal(s.rows.c19.attemptedCount,0);
});
test('stage13 exposure, pending, skip, invalid, duplicate and per-concept answer are distinct',()=>{
 const ctx=fixture(2,{multi:false});let s=P.newState(ctx);const x=P.reserve(ctx,s,{now:5}),p=x.plan.selection;
 a.equal(x.state.validAnswers,0);a.equal(x.state.rows[p.primaryConceptId].presentedCount,0);
 a.throws(()=>P.observe(x.state,{binding,sequence:p.sequence,kind:'answered',at:5,results:[]}),/scheduler-not-presented/);
 s=P.observe(x.state,{binding,sequence:p.sequence,kind:'presented',at:5});a.equal(s.rows[p.primaryConceptId].presentedCount,1);
 a.equal(P.observe(s,{binding,sequence:p.sequence,kind:'presented',at:5}),s);
 s=P.observe(s,{binding,sequence:p.sequence,kind:'skipped',at:6});a.equal(s.validAnswers,0);a.equal(s.rows[p.primaryConceptId].attemptedCount,0);
 a.equal(P.observe(s,{binding,sequence:p.sequence,kind:'skipped',at:6}),s);
 const y=P.reserve(ctx,s,{now:7});s=P.observe(y.state,{binding,sequence:y.plan.selection.sequence,kind:'presented',at:7});s=P.observe(s,{binding,sequence:y.plan.selection.sequence,kind:'invalid',at:8});a.equal(s.validAnswers,0);
 a.throws(()=>P.plan({...ctx,binding:'c'.repeat(64)},s),/stale-scheduler-state/);
});
test('stage13 cross-concept plans require exact verified links and per-target results, prerequisites do not count',()=>{
 const ctx=fixture(3,{multi:false});const good={...candidate([0,1]),prerequisiteConceptIds:['c2']};
 ctx.candidates=[good,{...candidate([1,2]),integrationVerified:false},{...candidate([0,3]),id:'outside'},{...candidate([0]),id:'stale',links:[{conceptId:'c0',revision:2,graphHash:graph}]},{...candidate([0]),id:'bad-prerequisite',prerequisiteConceptIds:['outside']},{...candidate([0],'space'),id:'wrong-mode'}];
 let s=P.newState(ctx);const x=P.reserve(ctx,s,{now:1});a.equal(x.plan.selection.candidateId,good.id);a.deepEqual(x.plan.selection.conceptIds,['c0','c1']);
 const e={binding,sequence:x.plan.selection.sequence,at:1};s=P.observe(x.state,{...e,kind:'presented'});
 a.throws(()=>P.observe(s,{...e,kind:'answered',results:[{conceptId:'c0',correct:true}]}),/invalid-concept-answer-evidence/);
 s=P.observe(s,{...e,kind:'answered',results:[{conceptId:'c0',correct:true},{conceptId:'c1',correct:false}]});
 a.equal(s.validAnswers,1);a.equal(s.rows.c0.correctCount,1);a.equal(s.rows.c1.correctCount,0);a.equal(s.rows.c2.presentedCount,0);a.equal(s.rows.c2.attemptedCount,0);
});
test('stage13 assessment mode/type rotation and manual difficulty restriction',()=>{
 const ctx=fixture(1,{multi:false,metrics:false});let s=P.newState(ctx);
 for(let i=0;i<120;i++){const x=step(ctx,s,i,{difficultyMin:3,difficultyMax:3});a.equal(x.p.difficulty,3);s=x.state;}
 a.equal(s.rows.c0.modeCounts.calculate,60);a.equal(s.rows.c0.modeCounts.explain,60);
 a.equal(s.rows.c0.typeCounts.numeric,60);a.equal(s.rows.c0.typeCounts.single,60);
 a.equal(P.plan({...ctx,candidates:[]},s).status,'no-supply');
});
test('stage13 reservations respect capacity, do not reserve the same ready item twice, and cancelled work releases capacity',()=>{
 const ctx=fixture(1,{multi:false});ctx.candidates=[candidate([0],'calculate',2,'numeric','verified-pool')];
 let x=P.reserve(ctx,P.newState(ctx),{now:1});a.equal(P.plan(ctx,x.state,{now:1}).status,'no-supply');
 let s=P.observe(x.state,{binding,sequence:x.plan.selection.sequence,kind:'cancelled',at:2});a.equal(P.plan(ctx,s,{now:2}).status,'planned');
 ctx.candidates=[candidate([0])];for(let i=0;i<10;i++)s=P.reserve(ctx,s,{now:3}).state;
 a.equal(s.active.length,10);a.equal(P.plan(ctx,s,{now:3}).status,'capacity');a.equal(s.validAnswers,0);a.equal(s.rows.c0.presentedCount,0);
});
test('stage13 weak and due roles redistribute without inventing unavailable challenges or stale mastery',()=>{
 const ctx=fixture(2,{multi:false,metrics:false});let s=P.newState(ctx);
 for(let i=0;i<10;i++){const x=step(ctx,s,i);s=x.state;a.equal(x.p.role,'coverage');}
 ctx.metrics=[{conceptId:'c0',conceptRevision:1,mastery:.2,confidence:.9,dueAt:1},{conceptId:'c1',conceptRevision:2,mastery:0,confidence:1,dueAt:1}];
 const x=P.plan(ctx,s,{now:100});a.equal(x.quota.challenge,0);a.ok(x.quota.weakness>0&&x.quota.review>0);a.ok(Math.abs(Object.values(x.quota).reduce((a,b)=>a+b,0)-1)<1e-12);
});
test('stage13 server adapter rejects foreign or stale scope before reading inventory',async()=>{
 let reads=0;const run=P.createScheduler({loadSupply:async()=>{reads++;return [];},loadState:async()=>null,loadMetrics:async()=>[]});
 const session={read:async()=>({ownerId:'other',scopeId:'scope1',revision:1})};
 await a.rejects(run(session,'u1',{scopeId:'scope1',scopeRevision:1}),e=>e.code==='stale-scope-revision');
 a.equal(reads,0);
});
