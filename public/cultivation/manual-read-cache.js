import {getMainUser,authenticatedMainFetch} from './data/project-repository.js';
import {createManualReadCache} from './manual-read-cache.mjs?v=20261215-d1-six-v1';
const cache=createManualReadCache({getUid:()=>getMainUser()?.uid,fetchState:async()=>{const res=await authenticatedMainFetch('/api/tactical/manuals'),body=await res.json();if(!res.ok||!body.ok)throw Error(body.error||'武器資料同步失敗');return body.state;}});
export const peekManualState=cache.peek;
export const readManualState=cache.read;
export const invalidateManualState=cache.invalidate;
export function publishManualState(uid,state){if(cache.publish(uid,state)){window.dispatchEvent(new CustomEvent('xiuxian:manual-cache-updated',{detail:{uid,state}}));return true;}return false;}
