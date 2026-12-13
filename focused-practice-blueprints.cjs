'use strict';
// Phase 1: original structural blueprints, not human reference questions.
// Only explicit, authenticated focused scopes opt into generation guidance.
const BLUEPRINTS=Object.freeze([
  Object.freeze({id:'draw-replace',replacement:true,relation:'any',concept:'放回後母體不變',change:'是否放回',prerequisites:['古典機率','分數']}),
  Object.freeze({id:'draw-no-replace-same',replacement:false,relation:'same',concept:'不放回且所求顏色與已知相同',change:'已知與所求顏色關係',prerequisites:['古典機率','分數']}),
  Object.freeze({id:'draw-no-replace-other',replacement:false,relation:'other',concept:'不放回且所求顏色與已知不同',change:'已知與所求顏色關係',prerequisites:['古典機率','分數']})
]);
const VERSION='probability-draw-v1';
const aliases=new Map([
  ['放回',[BLUEPRINTS[0]]],['放回抽取',[BLUEPRINTS[0]]],['放回抽球',[BLUEPRINTS[0]]],
  ['不放回',BLUEPRINTS.slice(1)],['不放回抽取',BLUEPRINTS.slice(1)],['不放回抽球',BLUEPRINTS.slice(1)],
  ['放回與不放回',BLUEPRINTS],['放回及不放回',BLUEPRINTS],['放回／不放回',BLUEPRINTS],['放回/不放回',BLUEPRINTS]
]);
function scopeBlueprints(scope){
  if(scope?.subject!=='數學'||!/^高中[一二三]年級$/.test(scope.level))return [];
  const names=Array.isArray(scope.sub_topics)&&scope.sub_topics.length?scope.sub_topics:[scope.detail];
  if(!names.length||names.some(x=>typeof x!=='string'||!aliases.has(x.trim())))return [];
  return BLUEPRINTS.filter(b=>names.some(x=>aliases.get(x.trim()).includes(b)));
}
function focusedGuidance({regularSolo,adaptiveContext,correction,soloExtension}={}){
  if(regularSolo!==true||!adaptiveContext||adaptiveContext.user?.gameSettings?.sourceMode!=='focused'||correction||soloExtension)return '';
  const allowed=scopeBlueprints(adaptiveContext.scope);
  if(!allowed.length)return '';
  return '\n[專注練習題型藍圖 '+VERSION+']\n'+JSON.stringify(allowed.map(({id,concept,replacement,relation,prerequisites})=>({id,concept,replacement,relation,prerequisites})))+
    '\n本表是原創題型結構指引，不是教材已人工核對的證據。只有符合已分派細觀念、考法、難度及個人排除規則的藍圖才可使用；不得擴張到其他抽取方式、貝氏定理或獨立事件的額外考法。若使用這類抽球題，明示等可能抽取、首抽已知顏色、是否放回及次抽所求顏色。放回時保留總數與目標數；不放回時總數減一，只有首抽與所求顏色相同才將目標數減一。不可把此指引當作已完成獨立答案驗證。';
}
function gcd(a,b){while(b){[a,b]=[b,a%b];}return a;}
function fraction(n,d){const g=gcd(n,d);return {n:n/g,d:d/g};}
function validateStructure(s){
  if(!s||!Number.isInteger(s.red)||!Number.isInteger(s.white)||s.red<1||s.white<1||s.red>20||s.white>20||
    !['red','white'].includes(s.first)||!['red','white'].includes(s.target)||typeof s.replacement!=='boolean')throw Error('invalid draw structure');
  return s;
}
function blueprintFor(s){
  validateStructure(s);
  return BLUEPRINTS[s.replacement?0:s.first===s.target?1:2];
}
// Closed-form computation and independent enumeration of distinguishable balls.
// No LLM, network, student data or floating-point equality involved.
function solve(s){
  validateStructure(s);
  return fraction(s[s.target]-(!s.replacement&&s.first===s.target?1:0),s.red+s.white-(s.replacement?0:1));
}
function enumerate(s){
  validateStructure(s);
  const population=[...Array(s.red).fill('red'),...Array(s.white).fill('white')];
  let total=0,success=0;
  for(let i=0;i<population.length;i++){
    if(population[i]!==s.first)continue;
    for(let j=0;j<population.length;j++){
      if(!s.replacement&&i===j)continue;
      total++;if(population[j]===s.target)success++;
    }
  }
  return fraction(success,total);
}
function verifyStructure(s,allowedIds){
  const blueprint=blueprintFor(s);
  if(!Array.isArray(allowedIds)||!allowedIds.includes(blueprint.id))throw Error('blueprint outside selected scope');
  const a=solve(s),b=enumerate(s);
  if(a.n!==b.n||a.d!==b.d)throw Error('independent calculation mismatch');
  return {version:VERSION,blueprintId:blueprint.id,answer:a};
}
module.exports={VERSION,BLUEPRINTS,scopeBlueprints,focusedGuidance,blueprintFor,solve,enumerate,verifyStructure};
