// Presentation only: no writes, rewards, or additional network requests.
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./answer-cultivation-bonus.js'));
  else root.QAQuizInsight=factory(root.QAAnswerCultivationBonus);
})(globalThis, rules=>{
  'use strict';
  function project(uid,player){
    if(!uid||!player?.stats||(player.uid&&player.uid!==uid))return null;
    const {progress,remaining}=rules.normalize(player.stats.answerCultivationV1);
    const burning=remaining>0;
    return {burning,lit:burning?rules.COUNT:progress,value:burning?remaining:progress,
      unit:burning?'題':'/ '+rules.COUNT,
      status:burning?'頓悟 · 修為額外 +100%':'靈紋蓄能',
      accessible:burning?'頓悟中，剩餘 '+remaining+' 道正確作答，額外增加 100% 修為':'悟道值 '+progress+' / '+rules.COUNT};
  }
  function paint(host,view){
    if(!view){
      host.hidden=true;delete host.dataset.insightMode;delete host.dataset.insightKey;
      return;
    }
    const key=[view.burning,view.lit,view.value].join(':');
    if(host.dataset.insightKey===key&&!host.hidden)return;
    host.dataset.insightMode=view.burning?'burning':'charging';
    host.dataset.insightKey=key;
    const seals=host.querySelector('.qy-insight-seals');
    if(seals.children.length!==rules.COUNT){
      seals.replaceChildren(...Array.from({length:rules.COUNT},()=>{
        const gem=host.ownerDocument.createElement('i');gem.className='qy-insight-seal';return gem;
      }));
    }
    Array.from(seals.children).forEach((gem,i)=>gem.classList.toggle('is-lit',i<view.lit));
    const track=host.querySelector('.qy-insight-track');
    track.setAttribute('aria-valuenow',String(view.lit));
    track.setAttribute('aria-valuetext',view.accessible);
    host.querySelector('[data-insight-status]').textContent=view.status;
    host.querySelector('[data-insight-value]').textContent=view.value;
    host.querySelector('[data-insight-unit]').textContent=view.unit;
    host.hidden=false;
  }
  let installed=false;
  function install({getUid,getPlayer}){
    if(installed)return;installed=true;
    const init=()=>{
      const host=document.getElementById('quiz-insight'),page=document.getElementById('page-quiz'),container=document.getElementById('quiz-container');
      if(!host||!page||!container)return;
      let owner='';
      const sync=()=>{
        const uid=getUid()||'';
        if(owner!==uid){paint(host,null);owner=uid;}
        const active=page.classList.contains('active-page')&&!page.classList.contains('hidden')&&!container.classList.contains('hidden');
        if(!active||!uid){paint(host,null);return;}
        paint(host,project(uid,getPlayer()));
        host.dataset.insightPaused=String(document.hidden);
      };
      // Both solo and the shared PvE question page emit stats-updated only
      // after applying the authoritative settlement to the signed-in account.
      for(const event of ['xiuxian:stats-updated','xiuxian:user-data-ready','xiuxian:user-ready','pageshow','focus'])window.addEventListener(event,sync);
      const observer=new MutationObserver(sync);
      for(const element of [page,container])observer.observe(element,{attributes:true,attributeFilter:['class']});
      document.addEventListener('visibilitychange',sync);
      sync();
    };
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
  }
  return Object.freeze({project,paint,install});
});
