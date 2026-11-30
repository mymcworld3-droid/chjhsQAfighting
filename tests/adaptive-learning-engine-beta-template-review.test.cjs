'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {prepare}=require('../scripts/prepare-adaptive-beta-template-review.cjs');
const Supply=require('../adaptive-learning-engine-beta-supply.cjs');
test('stage25 offline template worklist separates blind view and expected answers without granting approval',()=>{
 const batch='review-fixture-001',blind=prepare({batch,role:'blind'}),held=prepare({batch,role:'custodian'});
 a.equal(blind.items.length,Supply.templateIds.length);a.equal(held.items.length,6);
 a.deepEqual(blind.items.map(x=>x.sampleHash),held.items.map(x=>x.sampleHash));
 a.equal(new Set(blind.items.map(x=>x.sampleHash)).size,6);
 for(const item of blind.items){
  for(const k of ['answer','solution','seed','templateId','approval','governance'])a.equal(Object.hasOwn(item,k),false);
  a.equal(item.status,'pending-independent-review');
  a.ok(item.scopeCandidates.every(x=>x.status!=='verified'));
 }
 for(const item of held.items){a.ok(item.answer);a.ok(item.solution);a.equal(item.requiredEvidence.length,5);}
 for(const packet of [blind,held]){a.equal(packet.humanOriginal,false);a.equal(packet.usableForDelivery,false);a.equal(packet.usableForGeneration,false);a.equal(packet.releaseApproved,false);}
 a.notDeepEqual(prepare({batch:'review-fixture-002',role:'blind'}).items.map(x=>x.sampleHash),blind.items.map(x=>x.sampleHash));
 a.throws(()=>prepare({batch,role:'approve'}));a.throws(()=>prepare({batch:'../unsafe',role:'blind'}));
});
