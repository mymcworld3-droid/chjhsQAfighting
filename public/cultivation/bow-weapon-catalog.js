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
  const descriptions=Object.freeze({"bow-cloud-pierce":"直線三至五格，可穿越牆壁。","bow-cloud-retreat":"向前射擊並後撤最多三格；自身不能穿越障礙。","bow-cloud-rain":"指定三至四格，菱形半徑二格內六段箭雨。","bow-mountain-push":"直線九格，命中首名敵人後擊退兩格。","bow-mountain-screen":"三至五格外形成垂直三格箭幕，穿牆且緩速。","bow-mountain-storm":"直線七格，擊退三格、緩速並扣一點體力。","bow-volley-first":"直線五格三段連射。","bow-volley-second":"三方向各三格，五段分光箭。","bow-volley-ten":"三方向各三格，十段射擊；緩速及扣一點體力各只結算一次。","bow-star-pull":"直線六格，牽引首名敵人兩格。","bow-star-side":"直線五格，選擇左右橫移敵人兩格。","bow-star-core":"指定三至六格，菱形半徑二格，聚怪後再次引爆。","bow-trap-single":"二至五格布置單格陷阱，持續兩回合；首次踩入時中斷自主移動。","bow-trap-line":"三至五格布置四格箭陣，持續兩回合；每踏入一格額外消耗一體力，每敵只受一次傷害。","bow-trap-field":"三至六格布置五乘五獵場，持續兩回合；首次自主移動時追射並中斷。","bow-moon-mark":"直線七格，首名敵人受到追月印記兩回合。","bow-moon-guard":"自身方形距離二格警戒，下一次自身回合前反擊一次；有印記者擊退一格。","bow-moon-distance":"直線二至八格，距離越遠傷害越高，消耗追月印記增傷。"});
  const skill=(id,name,kind,cost,range,power,extra={})=>Object.freeze({id,name,kind,cost,range,power,description:descriptions[id],cooldown:0,...extra});
  const bow=(id,name,tierRealm,skills)=>Object.freeze({id,name,tierRealm,school:'bow',weaponType:'bow',description:'以遠程箭術掌握距離、走位與控制。',skills:Object.freeze(skills.map((s,i)=>Object.freeze({...s,manualId:id,moveId:s.id,school:'bow',levelRequired:[1,5,10][i]})))});
  const BOOKS=Object.freeze([
    bow('bow-cloud','穿雲靈弓','煉氣',[
      skill('bow-cloud-pierce','穿牆射擊','ray',2,5,.8,{minRange:3,pierce:true}),
      skill('bow-cloud-retreat','後撤射擊','ray',3,5,1.1,{pierce:true,selfBack:3}),
      skill('bow-cloud-rain','穿雲箭雨','diamond',5,4,1.6,{minRange:3,radius:2,pierce:true,hits:6})]),
    bow('bow-mountain','鎮岳玄弓','煉氣',[
      skill('bow-mountain-push','破岳重箭','ray',2,9,.8,{firstOnly:true,push:2}),
      skill('bow-mountain-screen','斷行箭幕','crossline',3,5,1.1,{minRange:3,length:3,pierce:true,slow:1}),
      skill('bow-mountain-storm','鎮岳裂風','ray',5,7,1.6,{push:3,slow:1,staminaLoss:1,provisional:true})]),
    bow('bow-volley','萬箭靈弓','築基',[
      skill('bow-volley-first','連珠矢','ray',2,5,.85,{hits:3,provisional:true}),
      skill('bow-volley-second','分光箭','fan',3,3,1.15,{hits:5,provisional:true}),
      skill('bow-volley-ten','萬箭齊發','fan',5,3,1.75,{hits:10,slow:1,staminaLoss:1})]),
    bow('bow-star','牽星靈弓','築基',[
      skill('bow-star-pull','引星矢','ray',2,6,.8,{firstOnly:true,pull:2}),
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
