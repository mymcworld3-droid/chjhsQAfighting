'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const B=require('../focused-practice-blueprints.cjs');
const scope=(detail,sub_topics=[])=>({subject:'數學',level:'高中二年級',detail,sub_topics});
const ids=s=>B.scopeBlueprints(s).map(b=>b.id);
test('exact selected scope is a hard boundary, including mixed and unknown scopes',()=>{
  assert.deepEqual(ids(scope('不放回')),['draw-no-replace-same','draw-no-replace-other']);
  assert.deepEqual(ids(scope('放回')),['draw-replace']);
  assert.equal(ids(scope('放回與不放回')).length,3);
  assert.deepEqual(ids(scope('機率',['不放回'])),['draw-no-replace-same','draw-no-replace-other']);
  for(const s of [scope('機率'),scope('不放回與貝氏定理'),scope('放回',['放回','未知']),{...scope('放回'),subject:'物理'},{...scope('放回'),level:'國中二年級'}])assert.deepEqual(ids(s),[]);
});
test('guidance is restricted to the authenticated regular focused route',()=>{
  const ctx={regularSolo:true,adaptiveContext:{user:{gameSettings:{sourceMode:'focused'}},scope:scope('不放回')}};
  const g=B.focusedGuidance(ctx);assert.match(g,/draw-no-replace-same/);assert.doesNotMatch(g,/"id":"draw-replace"/);
  for(const change of [{regularSolo:false},{adaptiveContext:null},{correction:{}},{soloExtension:true},{adaptiveContext:{...ctx.adaptiveContext,user:{gameSettings:{sourceMode:'random'}}}}])assert.equal(B.focusedGuidance({...ctx,...change}),'');
});
test('enumeration independently agrees with closed form in 512 legal structures',()=>{
  let count=0;
  for(let red=1;red<=8;red++)for(let white=1;white<=8;white++)
    for(const first of ['red','white'])for(const target of ['red','white'])for(const replacement of [true,false]){
      const s={red,white,first,target,replacement};
      const v=B.verifyStructure(s,B.BLUEPRINTS.map(b=>b.id));
      assert.deepEqual(v.answer,B.enumerate(s));assert.ok(v.answer.n>=0&&v.answer.n<=v.answer.d);count++;
    }
  assert.equal(count,512);
});
test('known cases, boundary probabilities, and forbidden structure',()=>{
  const s={red:3,white:2,first:'red',target:'red',replacement:false};
  assert.deepEqual(B.solve(s),{n:1,d:2});assert.deepEqual(B.solve({...s,replacement:true}),{n:3,d:5});
  assert.deepEqual(B.solve({...s,red:1}),{n:0,d:1});
  assert.deepEqual(B.solve({...s,red:1,white:1,target:'white'}),{n:1,d:1});
  assert.throws(()=>B.verifyStructure(s,['draw-replace']),/outside/);
  assert.throws(()=>B.solve({...s,red:0}),/invalid/);
  assert.throws(()=>B.solve({...s,replacement:'false'}),/invalid/);
  assert.throws(()=>B.solve({...s,white:1.5}),/invalid/);
});
