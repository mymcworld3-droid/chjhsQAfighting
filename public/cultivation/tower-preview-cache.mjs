// Account-scoped, in-memory read model. Never authorizes battles or rewards.
export function createTowerPreviewCache({getUid,fetchPreview,now=Date.now,onChange=()=>{},ttl=300000,retryDelay=30000}){
  let owner='',value=null,pending=null,version=0,updatedAt=-Infinity,attemptAt=-Infinity,lastError=null;
  function account(){
    const uid=getUid()||'';
    if(uid!==owner){owner=uid;value=null;pending=null;version++;updatedAt=attemptAt=-Infinity;lastError=null;}
    return uid;
  }
  const peek=()=>account()?value:null;
  function publish(uid,next){
    if(!uid||uid!==account()||!next?.progress?.seed)return false;
    version++;pending=null;value=next;updatedAt=now();lastError=null;onChange(uid,value);return true;
  }
  function invalidate(uid){
    if(!uid||uid!==account())return;
    version++;pending=null;value=null;updatedAt=attemptAt=-Infinity;lastError=null;
  }
  function read({refresh=false,background=false}={}){
    const uid=account();if(!uid)return Promise.resolve(null);
    if(pending)return pending;
    if(value&&(!refresh||now()-updatedAt<ttl))return Promise.resolve(value);
    if(background&&attemptAt!==-Infinity)return Promise.resolve(value);
    if(now()-attemptAt<retryDelay)return value?Promise.resolve(value):Promise.reject(lastError||Error('請稍後再同步問道塔'));
    attemptAt=now();const token=version;
    const task=Promise.resolve().then(()=>fetchPreview(uid)).then(next=>{
      if(account()!==uid)return null;
      if(token!==version)return value;
      if(!next?.progress?.seed)throw Error('樓層資料不完整');
      value=next;updatedAt=now();lastError=null;onChange(uid,value);return value;
    }).catch(err=>{
      if(account()!==uid)return null;
      if(token!==version)return value;
      lastError=err;throw err;
    }).finally(()=>{if(pending===task)pending=null;});
    pending=task;return task;
  }
  return {peek,read,publish,invalidate};
}
