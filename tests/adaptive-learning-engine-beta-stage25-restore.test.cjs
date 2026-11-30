'use strict';
// Isolated synthetic backup/restore, never copies production data.
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {DatabaseSync,backup}=require('node:sqlite');
const {setup}=require('./helpers/d1-db.cjs');
const {D1Store}=require('../d1-store.cjs');
const Store=require('../adaptive-learning-engine-beta-store.cjs');
const verify=async req=>req.uid;
const scope=ownerId=>({schemaVersion:1,createdAt:1,ownerId,scopeId:'scope1',revision:1,confirmedConceptIds:['c1'],conceptVersions:[{conceptId:'c1',revision:1}],assessmentModes:['application'],personalExclusions:[],editionIds:['ed1'],resolutionStatus:'confirmed',rawInput:'synthetic',locale:'zh-TW'});
test('stage25 isolated SQLite backup restore preserves legacy records and reapplies current deletion fences before access',async()=>{
 const {sql,db}=setup(),dir=fs.mkdtempSync(path.join(os.tmpdir(),'beta-restore-')),file=path.join(dir,'fixture.sqlite');let restored;
 try{
  for(const owner of ['u1','u2']){await db.doc('users/'+owner).set({uid:owner,stats:{gold:10}});const s=await Store.createStore({db,verify}).forRequest({uid:owner});await s.append('scope',scope(owner));}
  await backup(sql,file);
  let complete=false;for(let i=0;i<10&&!complete;i++)complete=(await Store.purgeOwnerBatch(db,'u1')).complete;
  a.equal(complete,true);
  const fences=await db.collection('adaptiveEngineBetaV1_deletionFence').get();a.equal(fences.size,1);
  restored=new DatabaseSync(file);
  const gateway=async statements=>{restored.exec('BEGIN');try{const result=statements.map(({sql,params=[]})=>({success:true,results:restored.prepare(sql).all(...params)}));restored.exec('COMMIT');return result;}catch(e){restored.exec('ROLLBACK');if(/CHECK constraint/.test(e.message))e.code='aborted';throw e;}};
  const recovered=new D1Store('A',{gateway,pollMs:50});
  // Before opening restored service, preserve post-backup deletion fences.
  // Never trust the older snapshot's absence of a fence.
  for(const fence of fences.docs)await recovered.doc(fence.ref.path).set(fence.data());
  const s=await Store.createStore({db:recovered,verify}).forRequest({uid:'u1'}),other=await Store.createStore({db:recovered,verify}).forRequest({uid:'u2'});
  await a.rejects(s.read('scope','scope1'),e=>e.status===403);
  a.equal((await other.read('scope','scope1')).ownerId,'u2');
  complete=false;for(let i=0;i<10&&!complete;i++)complete=(await Store.purgeOwnerBatch(recovered,'u1')).complete;
  a.equal(complete,true);
  for(const col of Store.PRIVATE_COLLECTIONS)a.equal((await recovered.collection(col).where('ownerId','==','u1').get()).size,0);
  a.equal((await recovered.doc('users/u2').get()).data().stats.gold,10);
  a.equal(restored.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
 }finally{restored?.close();sql.close();fs.rmSync(dir,{recursive:true,force:true});}
});
