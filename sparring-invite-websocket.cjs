'use strict';
// Authenticated, read-only invalidation socket. The durable invitation API
// remains the sole authority for listing and changing invitations.
const {WebSocketServer,WebSocket}=require('ws');
const {verifyMainIdentity}=require('./raid-question-ticket.cjs');
const {playerRepository}=require('./server-repositories.cjs');
const {policy,ACTIVE}=require('./sparring-release-policy.cjs');
const {COLLECTIONS}=require('./sparring-room-service.cjs');
const {createRpc}=require('./sparring-websocket-rpc.cjs');
const PATH='/api/sparring/invites/ws';
function validOrigin(req){
  try{const origin=new URL(req.headers.origin);return ['https:','http:'].includes(origin.protocol)&&origin.host===req.headers.host;}
  catch(_){return false;}
}
function attach(server,{enabled=ACTIVE.enabled,resolveA=()=>playerRepository.resolve(),verify=token=>verifyMainIdentity({get:()=> 'Bearer '+token},{resolveA}),guard=(db,uid)=>policy.guard(db,uid),maintenance=()=>process.env.GAME_DATA_MAINTENANCE==='1',hub=null,generateQuestion=null,rpcFactory=createRpc}={}){
  const wss=new WebSocketServer({noServer:true,maxPayload:8192,perMessageDeflate:false});
  const counts=new Map();
  const upgrade=(req,socket,head)=>{
    if(req.url!==PATH){socket.destroy();return;}
    if(!enabled||maintenance()||!validOrigin(req)||wss.clients.size>=1000){socket.destroy();return;}
    wss.handleUpgrade(req,socket,head,ws=>wss.emit('connection',ws));
  };
  server.on('upgrade',upgrade);
  wss.on('connection',ws=>{
    let uid='',unsub=null,closed=false,started=false,alive=true,rpc=null,inflight=0,windowAt=Date.now(),requests=0;
    const ids=new Set();
    const finish=()=>{if(closed)return;closed=true;clearTimeout(authTimer);clearTimeout(lifetime);rpc?.stop();unsub?.();if(uid){const n=(counts.get(uid)||1)-1;if(n)counts.set(uid,n);else counts.delete(uid);}};
    const end=(code)=>{finish();ws.close(code);};
    const authTimer=setTimeout(()=>end(4401),10000);
    const lifetime=setTimeout(()=>end(4000),25*60*1000);
    authTimer.unref?.();lifetime.unref?.();
    ws.on('close',finish);ws.on('error',()=>{finish();ws.terminate();});
    ws.on('pong',()=>{alive=true;});
    ws.checkAlive=()=>{if(!alive||maintenance()){finish();ws.terminate();return;}alive=false;ws.ping();};
    const send=packet=>{if(!closed&&ws.readyState===WebSocket.OPEN){if(ws.bufferedAmount>1048576){end(1013);return;}ws.send(JSON.stringify(packet));}};
    const hint=()=>send({type:'changed'});
    ws.on('message',async(raw,binary)=>{
      if(binary){end(4400);return;}
      if(started){
        if(!rpc){end(4400);return;}
        let packet;try{packet=JSON.parse(raw.toString());}catch(_){end(4400);return;}
        if(packet?.type!=='request'||typeof packet.id!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(packet.id)||typeof packet.method!=='string'||packet.method.length>40||Object.keys(packet).some(k=>!['type','id','method','body'].includes(k))||ids.has(packet.id)){end(4400);return;}
        if(maintenance()){end(1013);return;}
        const now=Date.now();if(now-windowAt>=60000){windowAt=now;requests=0;}
        if(++requests>360||inflight>=8){send({type:'response',id:packet.id,ok:false,status:429,error:'切磋操作過於頻繁'});return;}
        ids.add(packet.id);inflight++;
        try{const data=await rpc.dispatch(packet.method,packet.body);send({type:'response',id:packet.id,ok:true,data});}
        catch(error){const status=Number.isInteger(error?.status)&&error.status>=400&&error.status<500?error.status:503;send({type:'response',id:packet.id,ok:false,status,error:status===503?'切磋服務暫時無法使用':error.message});}
        finally{ids.delete(packet.id);inflight--;}
        return;
      }
      started=true;
      try{
        const packet=JSON.parse(raw.toString());
        if(packet?.type!=='auth'||typeof packet.token!=='string'||!/^[A-Za-z0-9_.-]+$/.test(packet.token)||Object.keys(packet).length!==2){end(4400);return;}
        const verified=await verify(packet.token);
        if(closed||ws.readyState!==WebSocket.OPEN)return;
        if(typeof verified!=='string'||!verified||/[\/\x00-\x20]/.test(verified)){end(4401);return;}
        const db=resolveA().db;guard(db,verified);
        if((counts.get(verified)||0)>=3){end(4429);return;}
        uid=verified;counts.set(uid,(counts.get(uid)||0)+1);
        clearTimeout(authTimer);
        rpc=rpcFactory({db,uid,send,hub,guard,generateQuestion:generateQuestion?body=>generateQuestion(body,packet.token):null});
        // D1's shared document watcher publishes local commits immediately and
        // detects changes on other instances using its existing batched polling.
        unsub=db.collection(COLLECTIONS.inviteIndex).doc(uid).onSnapshot(hint,()=>end(1013));
        if(closed){unsub?.();unsub=null;return;}
        ws.send('{"type":"ready"}');
      }catch(error){if(!closed)end(error?.status===403?4403:error?.status===401?4401:1013);}
    });
  });
  const heartbeat=setInterval(()=>{for(const ws of wss.clients)try{ws.checkAlive?.();}catch(_){ws.terminate();}},25000);heartbeat.unref?.();
  const stop=()=>{clearInterval(heartbeat);server.removeListener('upgrade',upgrade);for(const ws of wss.clients)ws.terminate();wss.close();};
  server.once('close',stop);
  return {stop,wss};
}
module.exports={attach,validOrigin,PATH};
