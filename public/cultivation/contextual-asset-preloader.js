/* Network warmup policy: only visible/currently equipped resources.
 * This UMD policy runs in the browser and in deterministic Node tests.
 * Nothing is requested merely by importing this file.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.QAContextualAssets=api;
})(typeof globalThis!=='undefined'?globalThis:null,function(){
  'use strict';
  const WORLD=Object.freeze({
    ground:'/assets/world-map/ai/ground-atlas.webp',
    props:'/assets/world-map/ai/props-atlas.webp',
    monsters:'/assets/world-map/ai/creatures-atlas.webp',
    male:'/assets/world-map/players/player-male.webp',
    female:'/assets/world-map/players/player-female.webp',
    seals:'/assets/seals/seal-atlas.webp',
    guardian:'/assets/shrines/guardian-atlas.webp'
  });
  const WEAPONS=new Set(['sword-wind','sword-flight','sword-sky',
    'body-rock','body-dragon','body-tiger']);
  const DRAFTS=new Set(["sword-prism","body-bell","sword-weave","body-mirror","sword-time","body-gravity","bow-cloud","bow-mountain","bow-volley","bow-star","bow-trap","bow-moon","sword-qingyun-founder"]);
  const known=id=>WEAPONS.has(id)||DRAFTS.has(id);
  const unique=urls=>[...new Set(urls.filter(x=>typeof x==='string'&&
    /^\/(?:assets\/|styles\/)/.test(x)))];
  function weaponImages(ids){
    return unique((Array.isArray(ids)?ids:[]).slice(0,3)
      .filter(known).map(id=>id==='sword-qingyun-founder'?'/assets/launch-celebration/founder-sword.webp':'/assets/weapons/'+id+'-hd.webp'));
  }
  function genders(people){
    const found=new Set();
    for(const person of people||[]){
      if(!person||person.bot)continue;
      found.add(person.gender==='female'?'female':'male');
    }
    return [...found].map(gender=>WORLD[gender]);
  }
  function trialImages(state,uid){
    if(state?.status!=='active'||!Array.isArray(state.actors))return [];
    const hero=state.actors.find(actor=>actor?.uid===uid&&!actor.bot);
    return unique([
      WORLD.ground,WORLD.props,WORLD.monsters,
      ...genders(state.actors),
      ...(state.objective?.type==='sealing'?[WORLD.seals]:[]),
      ...(state.objective?.type==='defense'?[WORLD.guardian]:[]),
      ...weaponImages(hero?.manualWeaponIds)
    ]);
  }
  function dungeonImages(room,uid){
    if(room?.status!=='assembled'||!room.members?.[uid])return [];
    const members=Object.values(room.members);
    return unique([WORLD.ground,WORLD.monsters,...genders(members),
      ...weaponImages(room.members[uid]?.dungeonWeaponIds)]);
  }
  function manualImages(state){
    // The library renders only owned weapons. Do not fetch unowned artwork,
    // rare drops, or images for unrelated battle modes.
    return weaponImages((state?.library||[]).filter(book=>book.owned)
      .map(book=>book.id).slice(0,3));
  }
  function chosenSkills(weaponId,byBook,skillArt){
    if(!known(weaponId)||typeof skillArt!=='function')return [];
    const skills=byBook?.[weaponId]?.skills||[];
    return unique(skills.map(skill=>skillArt(skill)).filter(Boolean));
  }
  // Global, not per-call, concurrency. Only static same-origin asset paths.
  const MAX_ACTIVE=2,MAX_ENTRIES=32,MAX_PIXELS=12000000,MAX_PENDING=48;
  const ready=new Map(),pending=new Map(),failedAt=new Map(),queue=[];
  let active=0,pixels=0;
  function trim(){
    while(ready.size>MAX_ENTRIES||pixels>MAX_PIXELS){
      const key=ready.keys().next().value,entry=ready.get(key);
      pixels-=entry.pixels;ready.delete(key);
    }
    while(failedAt.size>64)failedAt.delete(failedAt.keys().next().value);
  }
  function getImage(src){
    const entry=ready.get(src);if(!entry)return null;
    ready.delete(src);ready.set(src,entry);return entry.image;
  }
  function releaseDecoded(){ready.clear();pixels=0;}
  function pump(){
    while(active<MAX_ACTIVE&&queue.length){
      const job=queue.shift();
      if(![...job.consumers].some(s=>!s?.aborted)){pending.delete(job.src);job.resolve(false);continue;}
      active++;const image=new Image();let finished=false,decoding=false;
      const done=ok=>{if(finished)return;finished=true;clearTimeout(timeout);
        image.onload=null;image.onerror=null;pending.delete(job.src);active--;
        if(ok&&!(typeof document!=='undefined'&&document.hidden)){
          const size=Math.max(1,image.naturalWidth||0)*Math.max(1,image.naturalHeight||image.naturalWidth||0);
          ready.set(job.src,{image,pixels:size});pixels+=size;failedAt.delete(job.src);
        }else if(!ok){failedAt.set(job.src,Date.now());if(!image.complete)image.removeAttribute?.('src');}
        trim();job.resolve(ok);pump();
      };
      const timeout=setTimeout(()=>done(!!(image.complete&&image.naturalWidth)),4500);
      image.decoding='async';image.fetchPriority=job.priority?'high':'low';
      const decode=()=>{if(decoding||finished)return;decoding=true;Promise.resolve().then(()=>image.decode?.()).then(()=>done(!!image.naturalWidth),()=>done(!!image.naturalWidth));};
      image.onload=decode;image.onerror=()=>done(false);image.src=job.src;
      if(image.complete&&image.naturalWidth)decode();
    }
  }
  function warmImage(src,{signal,priority=false}={}){
    if(!unique([src]).length||signal?.aborted||typeof Image!=='function')return Promise.resolve(false);
    if(getImage(src))return Promise.resolve(true);
    if(pending.has(src)){const job=pending.get(src);job.consumers.add(signal);if(priority){job.priority=true;const i=queue.indexOf(job);if(i>0)queue.unshift(...queue.splice(i,1));}return job.promise;}
    if(failedAt.has(src)&&Date.now()-failedAt.get(src)<30000)return Promise.resolve(false);
    if(pending.size>=MAX_PENDING)return Promise.resolve(false);
    let resolve;const promise=new Promise(r=>resolve=r);
    const job={src,promise,resolve,priority,consumers:new Set([signal])};pending.set(src,job);
    if(priority)queue.unshift(job);else queue.push(job);pump();return promise;
  }
  async function warmImages(urls,{signal,max=8,priority=false}={}){
    const selected=unique(Array.isArray(urls)?urls:[]).slice(0,Math.max(0,Math.min(12,max)));
    if(signal?.aborted)return [];
    // Each caller submits at most two jobs at once, with a shared global cap.
    let cursor=0;const results=[];
    await Promise.all(Array.from({length:Math.min(2,selected.length)},async()=>{
      while(cursor<selected.length&&!signal?.aborted){const index=cursor++,src=selected[index];results[index]={src,ok:await warmImage(src,{signal,priority})};}
    }));
    return results.filter(Boolean);
  }
  const diagnostics=()=>({active,pending:pending.size,decoded:ready.size,pixels});
  if(typeof document!=='undefined')document.addEventListener('visibilitychange',()=>{if(document.hidden)releaseDecoded();});
  return Object.freeze({WORLD,weaponImages,trialImages,dungeonImages,manualImages,chosenSkills,warmImage,warmImages,getImage,releaseDecoded,diagnostics});
});
