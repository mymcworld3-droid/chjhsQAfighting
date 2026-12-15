export function createManualReadCache({getUid,fetchState,now=Date.now,ttl=300000}){
 let uid='',value=null,at=0,pending=null,revision=0;
 function owner(){const next=getUid()||'';if(next!==uid){uid=next;value=null;at=0;pending=null;revision++;}return uid;}
 function peek(){return owner()?value:null;}
 function publish(account,state){if(!account||account!==owner()||!Array.isArray(state?.library))return false;revision++;value=state;at=now();pending=null;return true;}
 function invalidate(account){if(account&&account===owner()){revision++;value=null;at=0;pending=null;}}
 function read({force=false}={}){const account=owner();if(!account)return Promise.resolve(null);if(pending)return pending;
  if(!force&&value&&now()-at<ttl)return Promise.resolve(value);
  const token=revision;
  const job=Promise.resolve().then(()=>fetchState(account)).then(state=>{if(owner()!==account)return null;if(token!==revision)return value;if(!Array.isArray(state?.library))throw Error('武器資料不完整');value=state;at=now();return state;}).finally(()=>{if(pending===job)pending=null;});
  pending=job;return job;
 }
 return {peek,publish,invalidate,read};
}
