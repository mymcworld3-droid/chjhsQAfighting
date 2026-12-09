/* Shared released bow catalog; preserve weapon and skill IDs across revisions. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.QABowCatalog=api;
})(globalThis,()=>{
  'use strict';
  const descriptions=Object.freeze({"bow-cloud-pierce":"直線第三、四、五格依序射出三重箭矢，間隔160毫秒，可穿牆，每個目標至多命中一次。","bow-cloud-retreat":"向前射擊並後撤最多三格；自身不能穿越障礙。","bow-cloud-rain":"指定三至四格，菱形半徑二格內六段箭雨。","bow-mountain-push":"直線九格，命中首名敵人後擊退兩格。","bow-mountain-screen":"三至五格外形成垂直三格箭幕，穿牆且緩速。","bow-mountain-storm":"直線七格，擊退三格並緩速。","bow-volley-first":"直線五格三段連射。","bow-volley-second":"朝前方第三格及其左右相鄰格發射三路箭矢，共五段命中。","bow-volley-ten":"朝前方第四格及其左右相鄰格發射三路箭矢，共十段命中並緩速；下次自身回合弓技體力消耗減一且命中緩速。","bow-star-pull":"直線第三、四、五格依序發射三箭，各目標牽引兩格，不穿牆；僅命中一名敵人時額外增傷。","bow-star-side":"於曼哈頓距離三至四格的空地放置引力星核，與星隕圖騰共用同一星核，可供萬象星隕引爆。","bow-star-core":"選擇自身已布置的引力星核，以星核為中心向四方同時發出寬三格、長六格的衝擊波；每名敵人只受到一次傷害，不消耗星核；僅命中一名敵人時額外增傷。","bow-trap-single":"二至五格布置單格陷阱；施放時直接命中格內敵人，其他敵人首次踩入時受傷並中斷自主移動。持續兩回合，同一敵人不重複受傷。","bow-trap-line":"三至五格布置四格箭陣，持續兩回合；每踏入一格額外消耗一體力，每敵只受一次傷害。","bow-trap-field":"三至六格布置五乘五獵場，持續兩回合；首次自主移動時追射並中斷。","bow-moon-mark":"直線七格，首名敵人受到追月印記兩回合。","bow-moon-guard":"自身方形距離二格警戒，下一次自身回合前反擊一次；有印記者擊退一格。","bow-moon-distance":"直線二至八格，距離越遠傷害越高，消耗追月印記增傷。"});
  const skill=(id,name,kind,cost,range,power,extra={})=>Object.freeze({id,name,kind,cost,range,power,description:descriptions[id],cooldown:0,...extra});
  const bow=(id,name,tierRealm,skills)=>Object.freeze({id,name,tierRealm,school:'bow',weaponType:'bow',description:'以遠程箭術掌握距離、走位與控制。',skills:Object.freeze(skills.map((s,i)=>Object.freeze({...s,manualId:id,moveId:s.id,school:'bow',levelRequired:[1,5,10][i]})))});
  const BOOKS=Object.freeze([
    bow('bow-cloud','穿雲靈弓','煉氣',[
      skill('bow-cloud-pierce','三重箭矢','ray',2,5,0.72,{minRange:3,pierce:true,arrowSequence:true,arrowIntervalMs:160}),
      skill('bow-cloud-retreat','後撤射擊','ray',3,5,1.05,{pierce:true,selfBack:3}),
      skill('bow-cloud-rain','穿雲箭雨','diamond',5,4,1.65,{minRange:3,radius:2,pierce:true,hits:6})]),
    bow('bow-mountain','鎮岳玄弓','煉氣',[
      skill('bow-mountain-push','破岳重箭','ray',2,9,0.66,{firstOnly:true,push:2}),
      skill('bow-mountain-screen','斷行箭幕','crossline',3,5,0.99,{minRange:3,length:3,pierce:true,slow:1}),
      skill('bow-mountain-storm','鎮岳裂風','ray',5,7,1.58,{push:3,slow:1,provisional:true})]),
    bow('bow-volley','萬箭靈弓','築基',[
      skill('bow-volley-first','連珠矢','ray',2,5,0.67,{hits:3,provisional:true}),
      skill('bow-volley-second','分光箭','fan',3,3,1,{hits:5,provisional:true,tipWidth:1}),
      skill('bow-volley-ten','萬箭齊發','fan',5,4,1.67,{hits:10,slow:1,nextTurnBowBuff:true,tipWidth:1})]),
    bow('bow-star','牽星靈弓','金丹',[
      skill('bow-star-pull','引星矢','ray',2,5,0.73,{minRange:3,arrowSequence:true,arrowIntervalMs:160,pull:2,soloBonus:.17}),
      skill('bow-star-side','引力星核','gravity-core',3,4,.8,{minRange:3,radius:3,maxTriggers:5,push:1,maxTargetPower:4,objectType:'core',noMirrorCopy:true}),
      skill('bow-star-core','萬星歸墟','crosswave',5,6,1.6,{width:3,pierce:true,soloBonus:.25})]),
    bow('bow-trap','伏脈玄弓','築基',[
      skill('bow-trap-single','伏靈矢','trap',2,5,0.95,{minRange:2,duration:2,initialPower:.85,triggerPower:.95}),
      skill('bow-trap-line','截脈箭陣','crossline',3,5,1.1,{minRange:3,length:4,duration:2,extraMoveCost:1,zone:'line'}),
      skill('bow-trap-field','天羅獵場','square',5,6,1.8,{minRange:3,radius:2,duration:2,initialPower:.9,triggerPower:.9,zone:'field'})]),
    bow('bow-moon','逐月天弓','金丹',[
      skill('bow-moon-mark','追月矢','ray',2,7,0.82,{firstOnly:true,mark:2}),
      skill('bow-moon-guard','逆月反狩','guard',3,0,1.2,{radius:2,duration:1}),
      skill('bow-moon-distance','天涯逐月','ray',5,8,1.4,{minRange:2,firstOnly:true,distanceBonus:.07,markBonus:.18})])
  ]);
  const BY_SKILL=Object.freeze(Object.fromEntries(BOOKS.flatMap(b=>b.skills.map(s=>[s.id,s]))));
  return Object.freeze({BOOKS,BY_SKILL,RELEASED:true});
});
