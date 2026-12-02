'use strict';
// Private invalidation hints, not message content, not a durable queue.
function createEvents(){
  const listeners=new Map();
  function subscribe(uid,send){
    let set=listeners.get(uid);if(!set){set=new Set();listeners.set(uid,set);}set.add(send);
    return ()=>{set.delete(send);if(!set.size&&listeners.get(uid)===set)listeners.delete(uid);};
  }
  function publish(uid,channel){
    if(!['friend-chat','friend-requests'].includes(channel))return;
    for(const send of [...(listeners.get(uid)||[])])try{send({type:'event',channel});}catch(_){}
  }
  return {subscribe,publish};
}
module.exports={createEvents,events:createEvents()};
