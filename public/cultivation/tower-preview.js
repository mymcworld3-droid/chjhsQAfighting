import {authenticatedMainFetch,getMainUser} from './data/project-repository.js';
import {createTowerPreviewCache} from './tower-preview-cache.mjs?v=20261215-tower-preload-v1';
const getUid=()=>getMainUser()?.uid||'';
const cache=createTowerPreviewCache({
  getUid,
  async fetchPreview(uid){
    if(uid!==getUid())return null;
    const res=await authenticatedMainFetch('/api/tactical/tower'),data=await res.json();
    if(!res.ok||!data.state?.progress)throw Error(data.error||'無法取得樓層資料');
    return data.state;
  },
  onChange(uid,value){window.dispatchEvent(new CustomEvent('xiuxian:tower-preview-updated',{detail:{uid,value}}));}
});
export const peekTowerPreview=cache.peek;
export const readTowerPreview=cache.read;
export const invalidateTowerPreview=cache.invalidate;
export const preloadTowerPreview=()=>cache.read({background:true}).catch(()=>null);
export function acceptTowerBattle(uid,state){
  if(!uid||uid!==getUid()||state?.mode!=='pve'||state.weaponDungeon||state.launchDungeon||state.demonDomain||state.moyuanQuizOnly||!state.trial)return false;
  const previous=cache.peek();
  const progress=state.towerProgress||state.progress?.tacticalTrialV1||previous?.progress;
  // A new or resumed room has an authoritative frontier in its start response.
  // Do not derive progress from a replay's selected floor.
  if(!progress?.seed||progress.seed!==state.trial.seed)return false;
  if(previous?.progress?.seed===progress.seed&&previous.progress.best>progress.best)return false;
  const active=state.status==='active'?{floor:state.trial.stage,layoutVersion:state.trial.layoutVersion??0,restart:false,terrain:state.terrain,title:state.trial.title,kind:state.trial.mode??state.objective?.type,map:state.map}:null;
  // A finished response without a progress patch is a replay, failure or leave.
  // A first-clear response always includes the server's next campaign.
  if(state.nextStage!=null&&!state.towerProgress&&!state.progress?.tacticalTrialV1&&state.nextStage>progress.stage){cache.invalidate(uid);return false;}
  return cache.publish(uid,{progress,active});
}
for(const event of ['xiuxian:user-ready','xiuxian:user-data-ready']){
  window.addEventListener(event,()=>{void preloadTowerPreview();});
}
