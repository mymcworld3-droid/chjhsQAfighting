// Read-only realm guidance. The server alone authorizes promotions.
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.QARealmGuidance=api;
})(globalThis,()=>{
  const unknown=()=>({kind:'unknown',currentId:null,targetId:null,ready:false,missingTasks:[]});
  const number=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
  function select(snapshot,{uid,owner,fresh=false,promoting=false}={}){
    const g=snapshot?.realmGate;
    if(!uid||uid!==owner||!fresh||!g||typeof g.currentId!=='string'||!g.currentId||
      !number(g.earned)||!number(g.reserve)||!Object.hasOwn(g,'next'))return unknown();
    const common={currentId:g.currentId,earned:g.earned,reserve:g.reserve,ready:false};
    if(g.next===null)return {...common,kind:'max',targetId:null,missingTasks:[],autoPromotion:g.autoPromotion===true};
    const n=g.next;
    if(g.autoPromotion===true&&n&&typeof n.id==='string'&&number(n.score)){
      return {...common,kind:'normal',targetId:n.id,targetRealm:n.realm,targetScore:n.score,full:false,needsSeat:n.needsSeat===true,tasksComplete:true,missingTasks:[],ready:false,autoPromotion:true};
    }
    if(!n||typeof n.id!=='string'||!n.id||!number(n.score)||n.score===0||
      typeof n.ready!=='boolean'||!Array.isArray(n.missingTasks)||!Array.isArray(snapshot.pathRows))return unknown();
    const rows=new Map(snapshot.pathRows.map(q=>[q.id,q]));
    const missingTasks=[];
    for(const m of n.missingTasks){
      const q=rows.get(m?.id);
      if(!q||typeof q.metric!=='string')return unknown();
      missingTasks.push({id:q.id,title:q.title,metric:q.metric,destination:q.destination,current:q.current,target:q.target,locked:q.locked===true});
    }
    const full=g.earned>=n.score, needsSeat=n.needsSeat===true;
    const tasksComplete=!needsSeat&&missingTasks.every(q=>q.metric==='score');
    const ready=n.ready===true&&full&&!missingTasks.length&&!needsSeat;
    // Inconsistent/incomplete data must never enable a promotion.
    if(n.ready&&!ready)return unknown();
    return {...common,kind:promoting?'promoting':ready?'ready':full?'capped':tasksComplete?'tasks-complete':'normal',
      targetId:n.id,targetRealm:n.realm,targetScore:n.score,full,needsSeat,tasksComplete,missingTasks,ready:ready&&!promoting};
  }
  const scope=s=>s?.currentId&&s?.targetId?JSON.stringify([s.currentId,s.targetId]):null;
  const priorities={ready:3,capped:2,task:1};
  function candidates(previous,current){
    const key=scope(current);
    if(!key||current.autoPromotion||current.kind==='unknown'||current.kind==='promoting')return [];
    const out=[];
    const add=(type,taskId)=>out.push({scope:key,type,...(taskId?{taskId}:{}),id:JSON.stringify([key,type,taskId||''])});
    if(current.kind==='ready')add('ready');
    else if(current.kind==='capped')add('capped');
    if(scope(previous)===key){
      const remaining=new Set(current.missingTasks.map(q=>q.id));
      for(const q of previous.missingTasks)
        if(q.metric!=='score'&&!remaining.has(q.id))add('task',q.id);
    }
    return out;
  }
  // Browser-local account-scoped receipts; nothing is written to player data.
  // Pending entries survive reload; only explicit acknowledgement consumes them.
  function ledger({storage}={}){
    const cache=new Map();
    function load(uid){
      if(cache.has(uid))return cache.get(uid);
      let data;
      try{data=JSON.parse(storage?.getItem('qingyun:realm-guidance:v1:'+uid)||'null');}catch(_){}
      const value={previous:data?.previous&&Array.isArray(data.previous.missingTasks)?data.previous:null,seen:new Set(Array.isArray(data?.seen)?data.seen.filter(x=>typeof x==='string'):[]),
        pending:new Map((Array.isArray(data?.pending)?data.pending:[]).filter(x=>x&&typeof x.id==='string'&&typeof x.scope==='string'&&Object.hasOwn(priorities,x.type)).map(x=>[x.id,x]))};
      cache.set(uid,value);return value;
    }
    function save(uid,v){
      try{storage?.setItem('qingyun:realm-guidance:v1:'+uid,JSON.stringify({previous:v.previous,seen:[...v.seen],pending:[...v.pending.values()]}));}catch(_){}
    }
    function update(uid,previous,current){
      if(!uid||current?.kind==='unknown'||current?.kind==='promoting')return;
      const v=load(uid),key=scope(current);
      if(current.autoPromotion){v.pending.clear();v.previous=null;save(uid,v);return;}
      for(const [id,e] of v.pending)
        if(e.scope!==key||(e.type==='ready'&&current.kind!=='ready')||(e.type==='capped'&&!current.full)||
          (e.type==='task'&&current.missingTasks.some(q=>q.id===e.taskId)))v.pending.delete(id);
      for(const e of candidates(previous||v.previous,current))if(!v.seen.has(e.id)&&!v.pending.has(e.id))v.pending.set(e.id,e);
      v.previous={kind:current.kind,currentId:current.currentId,targetId:current.targetId,missingTasks:current.missingTasks.map(q=>({id:q.id,metric:q.metric}))};
      save(uid,v);
    }
    function peek(uid,current,safe=false){
      if(!uid||!safe||current?.autoPromotion||current?.kind==='unknown'||current?.kind==='promoting')return null;
      const key=scope(current);
      const e=[...load(uid).pending.values()].filter(e=>e.scope===key&&
        (e.type!=='ready'||current.kind==='ready')&&(e.type!=='capped'||current.full)&&
        (e.type!=='task'||!current.missingTasks.some(q=>q.id===e.taskId))).sort((a,b)=>priorities[b.type]-priorities[a.type])[0];
      return e?{...e}:null;
    }
    function acknowledge(uid,current,id,safe=false){
      const e=peek(uid,current,safe);
      if(!e||e.id!==id)return false;
      const v=load(uid);
      // One settlement shows only the highest priority pending reminder.
      for(const [k,p] of v.pending)if(p.scope===e.scope&&priorities[p.type]<=priorities[e.type]){
        v.pending.delete(k);v.seen.add(k);
      }
      save(uid,v);return true;
    }
    function mergeSeen(uid,ids){
      if(!uid||!Array.isArray(ids))return;
      const v=load(uid);
      let changed=false;
      for(const id of ids)if(typeof id==='string'&&id.length<=256){if(!v.seen.has(id)){v.seen.add(id);changed=true;}if(v.pending.delete(id))changed=true;}
      if(changed)save(uid,v);
    }
    return Object.freeze({update,peek,acknowledge,mergeSeen});
  }
  // Only actionable rows from the same fresh server snapshot. Do not derive
  // tasks from unlocked UI, reward receipts, or a guessed next realm.
  const routes=Object.freeze({score:'solo',solo:'solo',trialStage:'trial',weaponUpgrade:'weaponTraining',weaponLevelFive:'weaponTraining',weaponDungeonClear:'weaponDungeon'});
  function activeTasks(snapshot,state){
    if(snapshot?.realmGate?.autoPromotion===true||!state||['unknown','promoting'].includes(state.kind)||!Array.isArray(snapshot?.pathRows))return [];
    return snapshot.pathRows.filter(q=>q&&q.locked===false&&q.realmLocked!==true&&q.complete===false&&q.claimed===false&&
      number(q.current)&&number(q.target)&&q.current<q.target&&routes[q.metric]&&routes[q.metric]===q.destination)
      .map(q=>({id:q.id,title:q.title,metric:q.metric,destination:q.destination,stage:q.realmStage,current:q.current,target:q.target}));
  }
  function taskDestinations(tasks){return [...new Set(tasks.map(q=>q.destination))].sort();}
  return Object.freeze({select,candidates,ledger,activeTasks,taskDestinations});
});
