'use strict';
// Read-only admin analytics projections. Do not return email, answers, tokens or raw user profiles.
const {PATH_REALMS,attainedPathScore}=require('./public/cultivation/quest-rules.js');
const DAY=86400000, OFFSET=28800000;
const dayOf=ms=>new Date(ms+OFFSET).toISOString().slice(0,10);
const shift=(day,n)=>new Date(Date.parse(day+'T00:00:00Z')+n*DAY).toISOString().slice(0,10);
const msOf=x=>x?.toMillis?.()??x?.toDate?.()?.getTime?.()??(x?new Date(x).getTime():0);
const num=x=>Math.max(0,Number(x)||0);
const percent=(a,b)=>b?Math.round(1000*a/b)/10:null;
const uidOk=x=>typeof x==='string'&&/^[^/\x00-\x1f\x7f]{1,128}$/.test(x)&&!['.','..'].includes(x);
const realm=u=>u?.stats?PATH_REALMS.find(x=>x.score===attainedPathScore(u.stats))?.name||'未知':'未建立修為';
const labels={high:'高活躍',regular:'一般活躍',light:'輕度活躍',risk:'潛在流失',dormant:'沉睡',unknown:'尚無追蹤'};
function activity(profile,rows,today){
  const observed=[...new Set([...(profile?.seenDays||[]),profile?.lastDay,...rows.map(r=>r.day)].filter(x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&x<=today))].sort();
  const last=observed.at(-1)||null,active7=observed.filter(d=>d>=shift(today,-6)).length;
  const active30=observed.filter(d=>d>=shift(today,-29)).length;
  const inactive=last?Math.round((Date.parse(today)-Date.parse(last))/DAY):null;
  const classification=inactive===null?'unknown':inactive>=14?'dormant':inactive>=7?'risk':active7>=5?'high':active7>=2?'regular':'light';
  // A return after >=14 full inactive calendar days, in the last seven days.
  const returns=observed.filter((d,i)=>i>0&&d>=shift(today,-6)&&(Date.parse(d)-Date.parse(observed[i-1]))/DAY>=15);
  return {lastDay:last,active7,active30,inactive,classification,returning:returns.length>0,returnDays:returns,
    newPlayer:!!profile?.cohortEligible&&profile.firstDay>=shift(today,-6)&&profile.firstDay<=today};
}
function groupRows(rows){const map=new Map();for(const r of rows){if(!uidOk(r.uid))continue;if(!map.has(r.uid))map.set(r.uid,[]);map.get(r.uid).push(r);}return map;}
function playerRows({accounts,profiles,days,today}){
  const p=new Map(profiles.map(x=>[x.uid,x])),d=groupRows(days);
  return accounts.filter(u=>uidOk(u.uid)).map(u=>{
    const rows=d.get(u.uid)||[],profile=p.get(u.uid),a=activity(profile,rows,today),recent=rows.filter(r=>r.day>=shift(today,-29)&&r.day<=today);
    const sampled=recent.filter(r=>num(r.presenceAtMs)>0);
    return {uid:u.uid,name:typeof u.displayName==='string'?u.displayName.slice(0,80):'未命名修士',realm:realm(u),...a,
      seconds30:sampled.length?sampled.reduce((n,r)=>n+num(r.presenceSeconds),0):null,
      firstDay:profile?.cohortEligible?profile.firstDay:null};
  }).sort((a,b)=>(b.lastDay||'').localeCompare(a.lastDay||'')||a.uid.localeCompare(b.uid));
}
function queryPlayers(rows,input){
  const q=String(input.search||'').trim().toLocaleLowerCase().slice(0,100);
  const filtered=rows.filter(r=>(!q||r.name.toLocaleLowerCase().includes(q)||r.uid.toLocaleLowerCase().includes(q))&&
    (!input.realm||r.realm===input.realm)&&(!input.status||r.classification===input.status)&&
    (!input.returning||r.returning)&&(!input.newOnly||r.newPlayer));
  const page=Math.min(Math.floor(num(input.page)),Math.max(0,Math.ceil(filtered.length/25)-1));
  return {rows:filtered.slice(page*25,page*25+25),total:filtered.length,page,realms:[...new Set(rows.map(r=>r.realm))]};
}
function heatmap(days){
  const cells=Array.from({length:7},()=>Array(24).fill(0));
  let sampledDays=0;
  for(const r of days){
    if(!Array.isArray(r.presenceHours)||r.presenceHours.length!==24)continue;
    const date=new Date(r.day+'T00:00:00Z'),weekday=(date.getUTCDay()+6)%7;
    if(!Number.isInteger(weekday))continue;
    sampledDays++;
    r.presenceHours.forEach((x,h)=>{cells[weekday][h]+=num(x);});
  }
  return {cells,sampledDays};
}
// Only sampled intervals, never reconstruct historical hours from the last login.
function addHours(previous,ms,seconds){
  const hours=Array.from({length:24},(_,i)=>num(previous?.[i]));
  const end=ms+OFFSET,start=end-seconds*1000;
  let cursor=start;
  while(cursor<end){const boundary=(Math.floor(cursor/3600000)+1)*3600000,next=Math.min(boundary,end);
    hours[Math.floor(cursor/3600000)%24]+=(next-cursor)/1000;cursor=next;}
  return hours;
}
function funnel(profiles,today,range){
  // Cohort consists only of accounts observed on their creation day, all with >=7 complete days.
  const eligible=profiles.filter(p=>p.cohortEligible===true&&p.firstDay>=shift(today,-range-7)&&p.firstDay<=shift(today,-8));
  const started=eligible.filter(p=>{const t=msOf(p.firstQuestionAt);return t>0&&dayOf(t)<=shift(p.firstDay,6)&&dayOf(t)>=p.firstDay;});
  const three=started.filter(p=>{const first=msOf(p.firstQuestionAt),third=msOf(p.firstThreeAt);return third>=first&&third<=first+DAY&&dayOf(third)<=shift(p.firstDay,7);});
  const returned=three.filter(p=>(p.seenDays||[]).includes(shift(p.firstDay,7)));
  return {eligible:eligible.length,steps:[{label:'註冊當日已有追蹤',count:eligible.length},{label:'前7日開始首題',count:started.length},{label:'首題後24小時完成三題',count:three.length},{label:'第7日回訪（且完成前述步驟）',count:returned.length}]};
}
function summary(profiles,days,today,range){
  const groups=groupRows(days),counts=Object.fromEntries(Object.keys(labels).map(k=>[k,0]));
  let returning=0,newPlayers=0;
  for(const p of profiles){const a=activity(p,groups.get(p.uid)||[],today);counts[a.classification]++;returning+=Number(a.returning);newPlayers+=Number(a.newPlayer);}
  return {classification:counts,returning,newPlayers,tracked:profiles.length,heatmap:heatmap(days.filter(d=>d.day>=shift(today,1-range)&&d.day<=today)),funnel:funnel(profiles,today,range)};
}
function details({user,profile,days,events,now,range,truncated,invalidHashes=new Set()}){
  const today=dayOf(now),start=shift(today,1-range);
  const rows=days.filter(d=>d.day>=start&&d.day<=today),byDay=new Map(rows.map(r=>[r.day,r]));
  const relevant=events.filter(e=>e.day>=start&&e.day<=today);
  const answers=relevant.filter(e=>e.type==='verified_answer'&&typeof e.correct==='boolean'),battles=relevant.filter(e=>['verified_battle','battle_completed'].includes(e.type));
  const sampled=rows.filter(d=>num(d.presenceAtMs)>0);
  return {learning:require('./learning-analytics.cjs').summarize(relevant,{individual:true,invalidHashes}),name:typeof user.displayName==='string'?user.displayName.slice(0,80):'未命名修士',realm:realm(user),...activity(profile,days,today),
    from:start,to:today,seconds:sampled.length?sampled.reduce((n,d)=>n+num(d.presenceSeconds),0):null,
    legacyAnswers:rows.reduce((n,d)=>n+num(d.answers),0),verifiedAnswers:answers.length,accuracy:percent(answers.filter(e=>e.correct).length,answers.length),
    battles:battles.length,wins:battles.filter(e=>e.outcome==='win').length,dungeonStarts:relevant.filter(e=>e.type==='dungeon_started').length,dungeonExits:relevant.filter(e=>e.type==='dungeon_exit').length,
    daily:Array.from({length:range},(_,i)=>{const day=shift(start,i),r=byDay.get(day);return {day,seconds:num(r?.presenceAtMs)>0?num(r.presenceSeconds):null,legacyAnswers:r?num(r.answers):null};}),
    heatmap:heatmap(rows),truncated,
    timeline:relevant.filter(e=>['question_started','answer_completed','social_participated','question_load_failed','app_load_success','app_load_failed','verified_answer','verified_battle','battle_completed','mode_enter','mode_exit','dungeon_started','dungeon_exit'].includes(e.type)).sort((a,b)=>msOf(b.at)-msOf(a.at)).slice(0,100).map(e=>({day:e.day,at:msOf(e.at)||null,type:e.type,mode:e.mode,...(['start','left','disbanded','cancelled'].includes(e.phase)?{phase:e.phase}:{}),...(typeof e.correct==='boolean'&&e.type==='verified_answer'?{correct:e.correct}:{}),...(['win','loss','draw'].includes(e.outcome)?{outcome:e.outcome}:{})}))};
}
module.exports={dayOf,shift,uidOk,labels,activity,playerRows,queryPlayers,heatmap,addHours,funnel,summary,details};
