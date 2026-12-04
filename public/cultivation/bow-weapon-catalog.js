/* Unreleased bow catalog. Do not add to QAManuals.BOOKS before both combat
 * adapters, authoritative movement hooks, inventory, preview and FX are ready.
 * Powers are fractions of the current total attack; costs are provisional.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.QABowCatalog=api;
})(globalThis,()=>{
  'use strict';
  const skill=(id,name,kind,cost,range,power,extra={})=>Object.freeze({id,name,kind,cost,range,power,cooldown:0,...extra});
  const bow=(id,name,tierRealm,skills)=>Object.freeze({id,name,tierRealm,school:'bow',weaponType:'bow',skills:Object.freeze(skills.map((s,i)=>Object.freeze({...s,manualId:id,moveId:s.id,school:'bow',levelRequired:[1,5,10][i]})))});
  const BOOKS=Object.freeze([
    bow('bow-cloud','穿雲靈弓','煉氣',[
      skill('bow-cloud-pierce','三重箭矢','ray',2,5,.8,{minRange:3,pierce:true,arrowSequence:true,arrowIntervalMs:160}),
      skill('bow-cloud-retreat','後撤射擊','ray',3,5,1.1,{pierce:true,selfBack:3}),
      skill('bow-cloud-rain','穿雲箭雨','diamond',5,4,1.6,{minRange:3,radius:2,pierce:true,hits:6})]),
    bow('bow-mountain','鎮岳玄弓','煉氣',[
      skill('bow-mountain-push','破岳重箭','ray',2,9,.8,{firstOnly:true,push:2}),
      skill('bow-mountain-screen','斷行箭幕','crossline',3,5,1.1,{minRange:3,length:3,pierce:true,slow:1}),
      skill('bow-mountain-storm','鎮岳裂風','ray',5,7,1.6,{push:3,slow:1,provisional:true})]),
    bow('bow-volley','萬箭靈弓','築基',[
      skill('bow-volley-first','連珠矢','ray',2,5,.85,{hits:3,provisional:true}),
      skill('bow-volley-second','分光箭','fan',3,3,1.15,{hits:5,provisional:true,tipWidth:1}),
      skill('bow-volley-ten','萬箭齊發','fan',5,4,1.75,{hits:10,slow:1,nextTurnBowBuff:true,tipWidth:1})]),
    bow('bow-star','牽星靈弓','築基',[
      skill('bow-star-pull','引星矢','ray',2,5,.8,{minRange:3,arrowSequence:true,arrowIntervalMs:160,pull:2}),
      skill('bow-star-side','移星換軌','ray',3,5,1.1,{firstOnly:true,side:2}),
      skill('bow-star-core','萬星歸墟','diamond',5,6,1.6,{minRange:3,radius:2,pierce:true,initialPower:.6,finalPower:1,groupPull:2})]),
    bow('bow-trap','伏脈玄弓','金丹',[
      skill('bow-trap-single','伏靈矢','trap',2,5,.85,{minRange:2,duration:2}),
      skill('bow-trap-line','截脈箭陣','crossline',3,5,1.15,{minRange:3,length:4,duration:2,extraMoveCost:1,zone:'line'}),
      skill('bow-trap-field','天羅獵場','square',5,6,1.75,{minRange:3,radius:2,duration:2,initialPower:.75,triggerPower:1,zone:'field'})]),
    bow('bow-moon','逐月天弓','金丹',[
      skill('bow-moon-mark','追月矢','ray',2,7,.9,{firstOnly:true,mark:2}),
      skill('bow-moon-guard','逆月反狩','guard',3,0,1.2,{radius:2,duration:1}),
      skill('bow-moon-distance','天涯逐月','ray',5,8,1.25,{minRange:2,firstOnly:true,distanceBonus:.1,markBonus:.25})])
  ]);
  const BY_SKILL=Object.freeze(Object.fromEntries(BOOKS.flatMap(b=>b.skills.map(s=>[s.id,s]))));
  return Object.freeze({BOOKS,BY_SKILL,RELEASED:false});
});
