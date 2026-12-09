'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const B=require('../public/cultivation/answer-cultivation-bonus.js');
const M=require('../public/cultivation/manual-rules.js');
test('per-owned max weapon, not copies or equipped slots',()=>{
 const raw={books:{'sword-wind':{exp:M.MAX_EXP},'body-rock':{exp:M.MAX_EXP},'unknown':{exp:M.MAX_EXP}},weaponIds:[null,null]};
 assert.equal(B.maxedWeapons(raw,M),2);
});
test('integer carry, no rounding loss and no activation on tenth answer',()=>{
 let state,total=0;
 for(let i=0;i<10;i++){const r=B.award(state,1,true,1);state=r.state;total+=r.gain;assert.equal(r.active,false);assert.equal(r.triggered,i===9);}
 assert.equal(total,20);assert.equal(state.remaining,3);assert.equal(state.carry,0);
 const wrong=B.award(state,0,false,1);assert.deepEqual(wrong.state,state);
 for(let i=0;i<3;i++){const r=B.award(state,1,true,1);state=r.state;assert.equal(r.gain,3);assert.equal(r.active,true);}
 assert.equal(state.remaining,0);assert.equal(state.carry,0);
 const next=B.award(state,1,true,1);assert.equal(next.gain,2);assert.equal(next.state.progress,1);assert.equal(next.state.carry,0);
});
test('bonuses add rather than multiply and saved remainder is preserved',()=>{
 const a=B.award({carry:90,remaining:1},2,true,2);
 assert.equal(a.gain,8);assert.equal(a.state.carry,90);assert.equal(a.weaponPercent,200);assert.equal(a.state.remaining,0);
 assert.equal(B.normalize({carry:999,remaining:9,progress:9}).carry,99);
});

test('six mastered weapons grant 600% and enlightenment adds another 100%',()=>{
 const raw={books:Object.fromEntries(M.BOOKS.filter(book=>!book.release&&book.school!=='bow').map(book=>[book.id,{exp:M.MAX_EXP}])),weaponIds:[null,null]};
 const count=B.maxedWeapons(raw,M);
 assert.equal(count,6);assert.equal(B.PER_WEAPON,100);
 assert.equal(M.publicState(raw).cultivationBonusPercent,600);
 assert.equal(B.award(null,10,true,count).gain,70);
 assert.equal(B.award({remaining:3},10,true,count).gain,80);
});

test('all released mastered weapons grant 100 percent per distinct weapon',()=>{
 const raw={books:Object.fromEntries(M.BOOKS.map(book=>[book.id,{exp:M.MAX_EXP}]))};
 const count=(M.RELEASE_NEW_WEAPONS?12:6)+(M.RELEASE_BOW_WEAPONS?6:0);
 assert.equal(B.maxedWeapons(raw,M),count);assert.equal(M.publicState(raw).cultivationBonusPercent,100*count);
 assert.equal(B.award(null,10,true,count).gain,10+10*count);
});
