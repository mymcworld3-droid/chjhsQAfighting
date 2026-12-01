'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const [baseRoot,headRoot,baseMeasures,headMeasures]=process.argv.slice(2);
const read=(root,path)=>fs.readFileSync(root+'/'+path,'utf8');
const before=read(baseRoot,'public/index.html'),after=read(headRoot,'public/index.html');
assert.equal(after.replace('20261202-qingshan-v2-stage1','20261201-home-original-restore'),before,'original HTML, DOM IDs, events, shared navigation markup unchanged');
for(const p of ['public/cultivation/home-wireframe.js','public/cultivation/home-trial-ecology.js','public/game-stage.js','public/game-stage-rules.js','public/styles/game-stage.css','public/styles/interface-cleanup.css','public/styles/scene-art-shell.css','public/main.js'])
 assert.equal(read(headRoot,p),read(baseRoot,p),p+' is unchanged');
const old=JSON.parse(fs.readFileSync(baseMeasures,'utf8')).results;
const now=JSON.parse(fs.readFileSync(headMeasures,'utf8')).results;
const failures=[];
function check(condition,message){if(!condition)failures.push(message)}
for(const r of now){
 const name=r.width+'x'+r.height, actions=Object.fromEntries(r.actions.map(a=>[a.action,a]));
 const portrait=r.viewport[0]<r.viewport[1];
 check(r.docWidth<=r.viewport[0]+1,name+' document horizontal overflow');
 check(r.homeScrollWidth<=r.homeWidth+1,name+' home horizontal overflow');
 check(r.actions.length===7&&Object.keys(actions).length===7,name+' exactly seven shortcuts');
 for(const a of r.actions)check(a.w>=44&&a.h>=44,name+' '+a.action+' logical hit area');
 for(const [id,a] of [['trial',r.trial],['free',r.free]])check(a.w>=44&&a.h>=44,name+' '+id+' logical hit area');
 check(actions.learning?.bottom<=actions['demon-domain']?.y,name+' demon below learning');
 check(r.stones?.w>0&&r.stones?.h>0,name+' original spirit stone output visible');
 check(r.portal?.bottom<=r.trial?.y,name+' scene before trial');
 check(r.trial?.bottom<=r.free?.y,name+' trial before free quiz');
 if(portrait){
  check(r.realm?.bottom<=r.portal?.y,name+' realm above scene');
  check(actions.path?.x<r.portal?.x&&actions.quest?.x>=r.portal?.x+r.portal?.w-1,name+' two shortcut flanks');
  check(r.free?.bottom<=r.daily?.y&&r.daily?.bottom<=r.records?.y,name+' supporting content after free quiz');
 }else{
  check(r.realm?.x+r.realm?.w<=r.portal?.x+1&&r.portal?.x+r.portal?.w<=actions.path?.x+1,name+' three columns');
 }
 const b=old.find(x=>x.width===r.width&&x.height===r.height);
 if(b){
  check(JSON.stringify(b.header)===JSON.stringify(r.header),name+' shared header bounds unchanged');
  check(JSON.stringify(b.nav)===JSON.stringify(r.nav),name+' shared navigation bounds unchanged');
  check(b.headerMarkup===r.headerMarkup&&b.navMarkup===r.navMarkup,name+' shared navigation DOM unchanged');
  check(JSON.stringify(b.ids)===JSON.stringify(r.ids),name+' homepage IDs unchanged');
  check(r.trial?.bottom<=r.nav?.y+1&&actions['demon-domain']?.bottom<=r.nav?.y+1,name+' trial and demon visible before nav');
 }
}
console.log(JSON.stringify({checkedViewports:now.length,failures,logicalCanvas:'existing fixed 1280x720 landscape / 360x640 portrait, scaled by stage shell',fixture:'static, no account or server'},null,2));
assert.deepEqual(failures,[]);
