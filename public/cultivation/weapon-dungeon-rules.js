/* Shared, deterministic weapon-dungeon definitions. Rewards are rolled server-side. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.QAWeaponDungeons=api;})(globalThis,()=>{
  'use strict';
  const ID='peak-stone',NAME='尖峰石域',DAILY_TICKETS=3,MAX_TICKETS=5;
  // grid-world ground atlas: zero-based 16 = stone, 13 = desert.
  const STONE_TERRAIN=16,DESERT_TERRAIN=13,WILD_ID='beast-wilds',WILD_NAME='萬獸險域',VINE_ID='vine-forest',VINE_NAME='妖藤密林';
  const DIFFICULTIES=Object.freeze([
    ['foundation','築基',5],['golden','金丹',10],['nascent','元嬰',20],
    ['divine','化神',35],['unity','合體',80],['tribulation','渡劫',110]
  ].map(([id,name,stage],index)=>Object.freeze({id,name,stage,index})));
  // Provisional ranges; damage multipliers retain the previous stone attack.
  // All new rooms receive explicit immutable definitions, old saved rooms keep
  // their existing skill snapshots until the next dungeon is started.
  const PEAK_SKILLS=Object.freeze({
    line:Object.freeze({id:'peak-sword-line',name:'直線劍氣',shape:'line',range:5,power:1,warning:'tracking',animation:'peak-sword-line'}),
    sweep:Object.freeze({id:'peak-sword-sweep',name:'橫掃斬擊',shape:'cone',range:3,power:1,warning:'tracking',animation:'peak-sword-sweep'}),
    thrust:Object.freeze({id:'peak-sword-thrust',name:'穿刺突進',shape:'line',range:3,moveSteps:2,requiresPath:true,power:1,warning:'tracking',animation:'peak-sword-thrust'}),
    rain:Object.freeze({id:'peak-sword-rain',name:'劍雨',shape:'blast',range:4,radius:2,power:1,sight:true,lordOnly:true,warning:'tracking',animation:'peak-sword-rain'})
  });
  const peakSkills=role=>role==='lord'?[PEAK_SKILLS.rain,PEAK_SKILLS.thrust,PEAK_SKILLS.sweep,PEAK_SKILLS.line]:
    role==='spirit'?[PEAK_SKILLS.line,PEAK_SKILLS.sweep]:role==='guard'?[PEAK_SKILLS.thrust,PEAK_SKILLS.line]:[PEAK_SKILLS.sweep,PEAK_SKILLS.thrust];
  const CATALOG=Object.freeze([Object.freeze({id:ID,name:NAME,subtitle:'群峰深處 · 重甲之試',theme:'stone',rewardWeaponType:'sword',
    description:'穿過三重石陣擊敗深處領主即可通關，沿途守衛會持續追擊。',
    traits:['追蹤劍法','重甲靈獸','領主劍雨'],bonus:'圖騰攻擊傷害 +15%',
    tactics:['蓄勢中的劍法會追蹤站位；離開合法攻擊線或射程，或利用障礙物閃避。','成功擊退則會打斷蓄勢，撞牆未位移不算。','領主從開戰起即可攻擊，也能直接受到傷害及擊退，不必先清除守衛。','擊敗領主立即通關，剩餘守衛不必清除。'],totemDamageMultiplier:1.15}),
    Object.freeze({id:WILD_ID,name:WILD_NAME,hidden:false,subtitle:'赤砂荒原 · 群獸之試',theme:'desert',rewardWeaponType:'totem',
      description:'穿越赤砂荒原，擊敗中央領主即可通關。',traits:['鎖定衝撞','方形震波','重型靈獸'],
      bonus:'弦修技能傷害 +15%',tactics:['預告鎖定後不追蹤玩家；側移避開衝撞。','震地一次命中；連環震地逐層擊退，可能再次命中。','成功擊退可打斷；高階重型靈獸可能抵抗部分擊退。','擊敗領主立即通關。'],
      totemDamageMultiplier:1,bowDamageMultiplier:1.15}),
    Object.freeze({id:VINE_ID,name:VINE_NAME,hidden:false,subtitle:'幽深密林 · 合圍之試',theme:'forest',rewardWeaponType:'bow',
      description:'妖藤菁英預判走位並指揮靈獸及妖藤包圍修士，擊敗菁英即可通關。',
      traits:['預判走位','協同包圍','妖藤緩速'],bonus:'無額外流派傷害加成',
      tactics:['綠色藤紋預告格每踏入一格額外消耗一點體力；重疊不疊加。','菁英預警於玩家回合開始時鎖定，不能在玩家移動後改變。','優先打斷或擊敗指揮者以解除後續協同。'],totemDamageMultiplier:1})]);
  // Old rooms retain their saved development-only attack snapshots; no new
  // room uses them. Stage eight will tune the provisional combat values.
  // Stage eight will tune these provisional ranges and collision multiplier.
  const WILD_CHARGE=Object.freeze({
    guard:Object.freeze({id:'wild-charge',name:'蠻獸衝撞',shape:'charge',range:3,power:1,collisionPower:.5,warning:'locked',animation:'wild-charge'}),
    lord:Object.freeze({id:'wild-charge',name:'蠻獸衝撞',shape:'charge',range:4,power:1,collisionPower:.5,warning:'locked',animation:'wild-charge',lordOnly:true})
  });
  const WILD_SHOCK=Object.freeze({
    ground:Object.freeze({id:'wild-shock',name:'震地',shape:'square',range:2,power:.8,push:1,warning:'locked',animation:'wild-shock'}),
    echo:Object.freeze({id:'wild-echo',name:'連環震地',shape:'square',range:4,rings:4,power:.45,push:1,warning:'locked',animation:'wild-echo',lordOnly:true})
  });
  function wildSkills(role,index){
    const charge={...WILD_CHARGE[role==='lord'?'lord':'guard'],range:WILD_CHARGE[role==='lord'?'lord':'guard'].range+Math.floor(index/2)};
    const shock={...WILD_SHOCK.ground,power:.8+index*.03};
    const echo={...WILD_SHOCK.echo,power:.45+index*.03};
    if(role==='lord')return [charge,shock,echo];
    if(role==='charge')return [charge];
    return index>=4?[shock,charge]:[shock];
  }
  const wildResistance=(role,index)=>role==='lord'&&index>=3?(index>=5?2:3):role==='shock'&&index>=4?(index>=5?3:4):0;
  const WEAPON_REALMS=Object.freeze(['煉氣',...DIFFICULTIES.map(d=>d.name),'真仙']);
  // The drop ladder follows the six dungeon difficulties, with 煉氣 below 築基.
  const lowerRealm=realm=>WEAPON_REALMS[WEAPON_REALMS.indexOf(realm)-1]||null;
  const DROP_RATES=Object.freeze({current:30,lower:20,none:50});
  function dropOdds(realm,pools){
    const lower=lowerRealm(realm),currentPool=pools?.[realm],lowerPool=pools?.[lower];
    const known=Array.isArray(currentPool)&&Array.isArray(lowerPool);
    const current=known&&!currentPool.length?0:DROP_RATES.current,previous=known&&!lowerPool.length?0:DROP_RATES.lower;
    return {known,current,lower:previous,none:100-current-previous};
  }
  const day=now=>Math.floor((Number(now)+8*3600000)/86400000);
  function progress(raw,now=Date.now()){
    const today=day(now),previous=Number.isSafeInteger(raw?.grantDay)?raw.grantDay:today-1;
    const saved=Math.max(0,Math.trunc(Number(raw?.tickets)||0));
    const elapsed=Math.max(0,today-previous);
    return {version:1,tickets:Math.max(saved,Math.min(MAX_TICKETS,saved+Math.min(2,elapsed)*DAILY_TICKETS)),
      grantDay:Math.max(today,previous),unlocked:Math.max(0,Math.min(5,Math.trunc(Number(raw?.unlocked)||0))),
      clears:Array.from({length:6},(_,i)=>Math.max(0,Math.trunc(Number(raw?.clears?.[i])||0))),
      ...(raw?.byDungeon?{byDungeon:Object.fromEntries(CATALOG.filter(d=>d.id!==ID).map(d=>[d.id,progressFor(raw,d.id)]))}:{})};
  }
  function progressFor(p,id){
    if(id===ID)return {unlocked:p.unlocked,clears:p.clears};
    const raw=p.byDungeon?.[id];
    return {unlocked:Math.max(0,Math.min(5,Math.trunc(Number(raw?.unlocked)||0))),
      clears:Array.from({length:6},(_,i)=>Math.max(0,Math.trunc(Number(raw?.clears?.[i])||0)))};
  }
  function recordClear(p,id,index){
    const next=progressFor(p,id);
    next.clears[index]++;next.unlocked=Math.max(next.unlocked,Math.min(5,index+1));
    if(id===ID)Object.assign(p,next);else p.byDungeon={...p.byDungeon,[id]:next};
    return next;
  }
  const WILD_UNLOCK_MESSAGE='先通關尖峰石域一次，即可解鎖萬獸險域';
  const VINE_UNLOCK_MESSAGE='先通關萬獸險域一次，即可解鎖妖藤密林';
  const dungeonLocked=(p,id)=>id===WILD_ID?!p?.clears?.some(value=>Number(value)>0):id===VINE_ID?!progressFor(p||{},WILD_ID).clears.some(value=>value>0):false;
  const unlockMessage=id=>id===VINE_ID?VINE_UNLOCK_MESSAGE:WILD_UNLOCK_MESSAGE;
  function catalog(p,{allowHidden=false}={}){
    return CATALOG.filter(entry=>!entry.hidden||allowHidden===true).map(entry=>{const current=progressFor(p,entry.id);
      const locked=dungeonLocked(p,entry.id);
      return {...entry,...current,locked,unlockMessage:locked?unlockMessage(entry.id):null,difficulties:DIFFICULTIES.map(d=>({...d,locked:locked||d.index>current.unlocked,nextRealm:lowerRealm(d.name),lowerRealm:lowerRealm(d.name)}))};});
  }
  function selection(input,{allowHidden=false}={}){
    const entry=CATALOG.find(d=>d.id===input?.dungeonId&&(!d.hidden||allowHidden===true));
    if(!entry)throw Object.assign(Error('武器副本不存在'),{status:400});
    const difficulty=input.difficulty;
    if(!Number.isInteger(difficulty)||difficulty<0||difficulty>=6)throw Object.assign(Error('副本難度無效'),{status:400});
    return {id:entry.id,name:entry.name,difficulty,realm:DIFFICULTIES[difficulty].name,stage:DIFFICULTIES[difficulty].stage,
      nextRealm:lowerRealm(DIFFICULTIES[difficulty].name),lowerRealm:lowerRealm(DIFFICULTIES[difficulty].name),totemDamageMultiplier:entry.totemDamageMultiplier,...(entry.bowDamageMultiplier?{bowDamageMultiplier:entry.bowDamageMultiplier}:{})};
  }
  function wildLayout(seed,index,definition){
    const width=11,height=15;
    let h=0;for(const ch of String(seed))h=(Math.imul(h,31)+ch.charCodeAt(0))>>>0;
    const mirror=x=>h%2?width-1-x:x;
    const spawn={x:5,y:13},blocks=[];
    const rock=(x,y)=>blocks.push({x:mirror(x),y,kind:'rock'});
    for(let y=0;y<height;y++)for(let x=0;x<width;x++)if(x===0||x===width-1||y===0||y===height-1)rock(x,y);
    // Open central arena; obstacles stay at the flanks and off the spawn exits.
    for(const [x,y] of [[2,3],[2,4],[8,3],[8,4],[1,7],[9,7],[2,11],[8,11]])rock(x,y);
    const variants=[[[1,9],[9,10]],[[2,1],[8,2]],[[1,5],[9,9]]];
    for(const [x,y] of variants[(h>>>1)%3])rock(x,y);
    const lordY=6-((h>>>3)%2);
    const enemies=[{x:h%2?width-2-5:5,y:lordY,species:8,name:WILD_NAME+'領主',boss:true,bossKind:'rock',weaponDungeonLord:true,
      dungeonRole:'lord',dungeonAiVersion:1,dungeonResistanceEvery:wildResistance('lord',index),dungeonSkills:wildSkills('lord',index),hpFactor:7+index*1.2,attackFactor:1+index*.12,moveSteps:1,level:definition.stage}];
    for(const [x,y,role] of [[3,5,'charge'],[8,6,'shock'],[2,9,'shock'],[8,9,'charge'],[3,12,'charge'],[7,12,'shock']]){
      const charge=role==='charge';
      enemies.push({x:mirror(x),y,species:charge?1:8,name:charge?'赤鬃蠻豬':'裂地蠻牛',
        dungeonRole:role,dungeonAiVersion:1,dungeonResistanceEvery:wildResistance(role,index),dungeonSkills:wildSkills(role,index),hpFactor:2.5+index*.35,attackFactor:.65+index*.09,moveSteps:1,level:definition.stage});
    }
    const occupied=new Set([spawn.x+','+spawn.y,...enemies.flatMap(a=>Array.from({length:a.boss?4:1},(_,i)=>(a.x+(a.boss?i%2:0))+','+(a.y+(a.boss?Math.floor(i/2):0))))]);
    return {id:WILD_ID,map:WILD_ID,seed,stage:definition.stage,layoutVersion:4,title:WILD_NAME+' · '+definition.realm,
      width,height,terrain:DESERT_TERRAIN,biome:'desert',mode:'elimination',variant:'locked-beasts',structure:'open-red-sand',
      attempt:0,layoutHash:WILD_ID+':v1:'+index+':'+h.toString(16),blocks:blocks.filter(p=>!occupied.has(p.x+','+p.y)),
      ground:Array(width*height).fill(DESERT_TERRAIN),spawn,enemies,objective:{type:'boss',bossUid:'monster-0',completed:false},weaponDungeon:definition};
  }
  // Stage-five calibration: HP and damage scale from trusted base attack,
  // not equipped attack. Each role has its own curve. New rooms snapshot it.
  const VINE_BALANCE=Object.freeze([
    [5.8,.78,6,1.8,.45,4,1.7,.52,3,3,8,1],
    [7.2,.95,6,2.1,.52,4,2.0,.62,3,3,10,1],
    [9.0,1.15,7,2.5,.65,5,2.4,.76,3,4,12,2],
    [11.5,1.40,7,3.0,.80,5,2.9,.94,4,4,14,2],
    [14.5,1.65,8,3.6,.95,6,3.5,1.12,4,5,16,3],
    [18.0,1.95,8,4.3,1.10,6,4.2,1.30,5,6,18,3]
  ].map(([bossHp,bossAtk,bossRange,rootHp,rootAtk,rootRange,wolfHp,wolfAtk,wolfRange,maxAttacks,maxDanger,predict],index)=>Object.freeze({
    version:3,index,bossHp,bossAtk,bossRange,rootHp,rootAtk,rootRange,wolfHp,wolfAtk,wolfRange,maxAttacks,maxDanger,predict,escapeBudget:2,
    bossPower:1,rootPower:.65,wolfPower:.8
  })));
  function vineLayout(seed,index,definition){
    const balance=VINE_BALANCE[index];
    const width=11,height=15,terrain=0;
    let h=0;for(const ch of String(seed))h=(Math.imul(h,31)+ch.charCodeAt(0))>>>0;
    const mirror=x=>h%2?width-1-x:x,spawn={x:5,y:13},blocks=[];
    for(let y=0;y<height;y++)for(let x=0;x<width;x++)if(x===0||x===width-1||y===0||y===height-1)blocks.push({x,y,kind:'tree'});
    for(const [x,y] of [[2,3],[8,3],[2,7],[8,7],[1,10],[9,10]])blocks.push({x:mirror(x),y,kind:'tree'});
    const skill=(id,name,range,radius,power)=>({id,name,shape:'blast',range,radius,power,sight:false,warning:'locked',animation:id,slow:true});
    const enemies=[{x:h%2?width-2-5:5,y:5,species:5,name:'妖藤菁英',boss:true,bossKind:'vine',weaponDungeonLord:true,dungeonRole:'vine-elite',
      dungeonSkills:[skill('vine-command','天羅合圍',balance.bossRange,1,balance.bossPower)],hpFactor:balance.bossHp,attackFactor:balance.bossAtk,moveSteps:1,level:definition.stage}];
    for(const [x,y,role] of [[3,5,'vine'],[8,6,'vine'],[2,9,'vine'],[7,9,'flanker'],[3,12,'flanker'],[7,12,'flanker']]){
      enemies.push({x:mirror(x),y,species:role==='vine'?5:2,name:role==='vine'?'纏根妖藤':'竹林靈狼',
        dungeonRole:role,dungeonSkills:[role==='vine'?skill('vine-root','纏根封路',balance.rootRange,1,balance.rootPower):skill('vine-flank','側翼突襲',balance.wolfRange,0,balance.wolfPower)],
        hpFactor:role==='vine'?balance.rootHp:balance.wolfHp,attackFactor:role==='vine'?balance.rootAtk:balance.wolfAtk,moveSteps:1,level:definition.stage});
    }
    const occupied=new Set([spawn.x+','+spawn.y,...enemies.flatMap(a=>Array.from({length:a.boss?4:1},(_,i)=>(a.x+(a.boss?i%2:0))+','+(a.y+(a.boss?Math.floor(i/2):0))))]);
    return {id:VINE_ID,map:VINE_ID,seed,stage:definition.stage,layoutVersion:4,title:VINE_NAME+' · '+definition.realm,
      width,height,terrain,biome:'forest',mode:'elimination',variant:'vine-encirclement',structure:'forest-crossroads',attempt:0,
      layoutHash:VINE_ID+':v3:'+index+':'+h.toString(16),blocks:blocks.filter(p=>!occupied.has(p.x+','+p.y)),ground:Array(width*height).fill(terrain),
      spawn,enemies,objective:{type:'boss',bossUid:'monster-0',completed:false},weaponDungeon:{...definition,vineBalance:{...balance}}};
  }
  function layout(seed,index,dungeonId=ID){
    // Internal room construction must support hidden saved rooms. Public entry
    // is checked separately by the authenticated server start endpoint.
    // Festival layout is available only to the dedicated authenticated entry;
    // it is deliberately absent from the ordinary catalog/drop ladder.
    if(dungeonId==='ancestral-hall'){
      if(![0,1,3].includes(index))throw Error('青雲祖庭難度無效');
      const base=layout(seed,index,ID),width=9,height=9,definition=DIFFICULTIES[index];
      const boss={...base.enemies.find(e=>e.weaponDungeonLord),x:4,y:1,name:'祖庭領主・守山'};
      const spirit={...base.enemies.find(e=>e.name==='尖峰石靈'),x:3,y:4,name:'祖庭劍靈'};
      return {...base,id:dungeonId,map:dungeonId,title:'青雲祖庭 · '+definition.name,width,height,
        variant:'ancestral-hall',structure:'ancestral-court',layoutHash:'ancestral-hall:v2:'+index+':'+seed,
        ground:Array(width*height).fill(STONE_TERRAIN),blocks:[[1,3],[7,3],[1,6],[7,6]].map(([x,y])=>({x,y,kind:'rock'})),
        spawn:{x:4,y:7},enemies:[boss,spirit],weaponDungeon:{id:dungeonId,name:'青雲祖庭',difficulty:index,realm:definition.name,stage:definition.stage,totemDamageMultiplier:1}};
    }
    const definition=selection({dungeonId,difficulty:index},{allowHidden:true});
    if(dungeonId===WILD_ID)return wildLayout(seed,index,definition);
    if(dungeonId===VINE_ID)return vineLayout(seed,index,definition);
    const width=11,height=15;
    let h=0;for(const c of String(seed))h=(Math.imul(h,31)+c.charCodeAt(0))>>>0;
    const blocks=[];
    for(let y=0;y<height;y++)for(let x=0;x<width;x++)if(x===0||x===width-1||y===0||y===height-1)blocks.push({x,y});
    // Compact v3: three staggered stone gates, open centre and lord arena.
    // Saved v2 rooms retain their serialized board; only new layouts shrink.
    const mirror=x=>h%2?width-1-x:x,stone=(x,y)=>blocks.push({x:mirror(x),y});
    for(const [x,y] of [[2,11],[3,11],[7,11],[8,11],[2,8],[3,8],[8,7],[9,7],
      [2,5],[3,5],[7,4],[8,4],[2,3],[8,3]])stone(x,y);
    if(h%3===0){stone(1,10);stone(9,9);}
    else if(h%3===1){stone(2,12);stone(8,12);}
    else {stone(1,6);stone(9,5);}
    const enemies=[{x:5,y:1,species:8,name:'尖峰石域領主',boss:true,bossKind:'rock',weaponDungeonLord:true,
      trackingAttack:true,dungeonSkills:peakSkills('lord'),hpFactor:7+index*1.2,attackFactor:1+index*.12,moveSteps:1,level:definition.stage}];
    for(let row=0;row<3;row++)for(const x of [3,7])enemies.push({x,y:10-row*3,species:row%2?9:8,
      name:row%2?'尖峰石靈':'重甲巖獸',trackingAttack:true,dungeonSkills:peakSkills(row%2?'spirit':'heavy'),hpFactor:2.5+index*.35,attackFactor:.65+index*.09,moveSteps:1,level:definition.stage});
    for(let i=0;i<Math.floor(index/2);i++)enemies.push({x:mirror(i?9:1),y:i?5:8,species:8,name:'石域守衛',trackingAttack:true,dungeonSkills:peakSkills('guard'),
      hpFactor:2.5+index*.35,attackFactor:.65+index*.09,moveSteps:1,level:definition.stage});
    const occupied=new Set(enemies.flatMap(a=>Array.from({length:a.boss?4:1},(_,i)=>(a.x+(a.boss?i%2:0))+','+(a.y+(a.boss?Math.floor(i/2):0)))));
    const safeBlocks=blocks.filter(p=>!occupied.has(p.x+','+p.y));
    return {id:'peak-stone',map:'peak-stone',seed,stage:definition.stage,layoutVersion:4,title:NAME+' · '+definition.realm,
      width,height,terrain:STONE_TERRAIN,biome:'mountain',mode:'elimination',variant:'tracking-stone',structure:'three-stone-gates',
      attempt:0,layoutHash:'peak-stone:v3:'+index+':'+h.toString(16),
      blocks:safeBlocks.map(p=>({...p,kind:'rock'})),ground:Array(width*height).fill(STONE_TERRAIN),spawn:{x:5,y:13},enemies,objective:{type:'boss',bossUid:'monster-0',completed:false},weaponDungeon:definition};
  }
  function restoreTerrain(room){
    if(!room?.weaponDungeon||(room.weaponDungeon.id||ID)!==ID)return room;
    if(room.terrain===13)room.terrain=STONE_TERRAIN;
    if(Array.isArray(room.ground)&&room.ground.includes(13))room.ground=room.ground.map(t=>t===13?STONE_TERRAIN:t);
    return room;
  }
  return Object.freeze({ID,NAME,DAILY_TICKETS,MAX_TICKETS,STONE_TERRAIN,DESERT_TERRAIN,WILD_ID,WILD_NAME,VINE_ID,VINE_NAME,VINE_UNLOCK_MESSAGE,unlockMessage,VINE_BALANCE,PEAK_SKILLS,WILD_CHARGE,WILD_SHOCK,wildSkills,wildResistance,restoreTerrain,DIFFICULTIES,WEAPON_REALMS,CATALOG,lowerRealm,DROP_RATES,dropOdds,day,progress,progressFor,recordClear,dungeonLocked,WILD_UNLOCK_MESSAGE,catalog,selection,layout});
});
