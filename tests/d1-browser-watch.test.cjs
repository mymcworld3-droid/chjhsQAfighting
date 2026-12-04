'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createFixture}=require('./helpers/sparring-flow-fixture.cjs');
test('one authenticated stream carries multiple namespaces, isolates denied targets and releases all watchers',{timeout:10000},async()=>{
  const f=await createFixture(),controller=new AbortController();
  await new Promise(resolve=>f.server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+f.server.address().port;
  const target=(role,path)=>({role,path,kind:'doc',constraints:[]});
  try{
    await f.stores.BD.doc('playerProfiles/u1').set({uid:'u1',progress:1});
    await f.db.doc('sparringMatches/private').set({answerIndex:2,seatId:'secret'});
    const response=await fetch(base+'/api/data',{method:'POST',signal:controller.signal,headers:{'Content-Type':'application/json',Authorization:'Bearer u1'},body:JSON.stringify({action:'watch-many',watches:[
      {id:'own',target:target('A','users/u1')},{id:'peer',target:target('A','users/u2')},
      {id:'progress',target:target('BD','playerProfiles/u1')},{id:'denied',target:target('A','sparringMatches/private')},
      {id:'missing',target:target('A','privateCollection/missing')}
    ]})});
    assert.equal(response.status,200);assert.match(response.headers.get('content-type'),/event-stream/);
    const reader=response.body.getReader(),decoder=new TextDecoder(),packets=[];let buffer='';
    async function until(predicate){
      while(!predicate()){
        const {value,done}=await reader.read();assert.equal(done,false);buffer+=decoder.decode(value,{stream:true});
        let end;while((end=buffer.indexOf('\n\n'))>=0){const block=buffer.slice(0,end);buffer=buffer.slice(end+2);if(block.startsWith('data: '))packets.push(JSON.parse(block.slice(6)));}
      }
    }
    await until(()=>new Set(packets.map(p=>p.id)).size===5);
    assert.equal(packets.find(p=>p.id==='own').result.data.gameSettings.sourceMode,'focused');
    assert.equal(packets.find(p=>p.id==='peer').result.data.gameSettings,undefined);
    assert.equal(packets.find(p=>p.id==='progress').result.data.progress,1);
    for(const id of ['denied','missing'])assert.deepEqual(packets.find(p=>p.id===id),{id,error:'資料監聽無法使用',code:'permission-denied'});
    assert.doesNotMatch(JSON.stringify(packets),/answerIndex|secret/);
    await f.stores.BD.doc('playerProfiles/u1').update({progress:2});
    await until(()=>packets.some(p=>p.id==='progress'&&p.result?.data.progress===2));
    assert.ok(f.db.watchers.size>0);controller.abort();
    await new Promise(resolve=>setTimeout(resolve,30));
    assert.equal(f.db.watchers.size,0);assert.equal(f.stores.BD.watchers.size,0);
    for(const watches of [[],Array.from({length:65},(_,i)=>({id:'w'+i,target:target('A','users/u1')})),[{id:'same',target:target('A','users/u1')},{id:'same',target:target('A','users/u1')}]] ){
      const invalid=await fetch(base+'/api/data',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer u1'},body:JSON.stringify({action:'watch-many',watches})});assert.equal(invalid.status,400);
    }
  }finally{controller.abort();await f.close();}
});
