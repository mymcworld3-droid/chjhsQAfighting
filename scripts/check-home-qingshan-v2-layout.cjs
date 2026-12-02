'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const [baseRoot,headRoot,baseMeasures,headMeasures]=process.argv.slice(2);
const read=(root,path)=>fs.readFileSync(root+'/'+path,'utf8');
const before=read(baseRoot,'public/index.html');let after=read(headRoot,'public/index.html');
for(const [original,decorated] of [["<span id=\"quest-spotlight-title\" class=\"quest-spotlight-title\">查看今日任務</span>","<span id=\"quest-spotlight-title\" class=\"quest-spotlight-title\">查看今日任務</span>\n                        <progress class=\"home-v2-quest-meter\" max=\"1\" value=\"0\" hidden aria-hidden=\"true\"></progress>"],["<span>閉關</span><b class=\"home-wireframe-alert\"","<span>閉關</span><small class=\"home-v2-activity-sub\" aria-hidden=\"true\">靜心聚氣</small><b class=\"home-wireframe-alert\""],["<span>學習</span></button>","<span>學習</span><small class=\"home-v2-activity-sub\" aria-hidden=\"true\">研習天地之理</small></button>"],["<span>魔域</span></button>","<span>魔域</span><small class=\"home-v2-activity-sub\" aria-hidden=\"true\">踏入凶險之境</small></button>"]])after=after.replace(decorated,original);
after=after.replace("<script>/* Home only: read the existing stage scale before loading art. */\n(function(){var h=document.getElementById('page-home');if(!h)return;try{var s=window.parent.QAGameStage.getState(),w=window.parent.innerWidth;if(s&&s.scale>0){h.style.setProperty('--home-v2-hit',Math.ceil(44/s.scale)+'px');h.dataset.homeV2Compact=String(s.mode==='landscape'&&(w<=899||s.scale<.58));h.dataset.homeV2Narrow=String(w<=899);}}catch(_){}})();</script>",'').replace("<script>(function(){var h=document.getElementById('page-home'),im=document.getElementById('home-trial-ecology-image');if(!im)return;var compact=h.dataset.homeV2Compact==='true',portrait=window.innerWidth<window.innerHeight;var small='assets/home-v2/portal-bamboo-320.webp',large='assets/home-v2/portal-bamboo.webp';if(!compact){im.sizes=portrait?'220px':'360px';im.srcset=small+' 320w, '+large+' 640w';}im.src=small;})();</script>",'').replace('data-home-v2-initial-art="bamboo"',"src=\"assets/home-v2/portal-bamboo-320.webp\"\n                             srcset=\"assets/home-v2/portal-bamboo-320.webp 320w, assets/home-v2/portal-bamboo.webp 640w\"\n                             sizes=\"(orientation: portrait) 220px, 360px\"").replace('<span class="home-v2-cta-glow" aria-hidden="true"></span>','');
after=after.replace('alt="問道試煉場地預覽" decoding="async" loading="eager" fetchpriority="high"','alt="問道試煉場地預覽" decoding="async" loading="lazy"');
const oldPortal="<div class=\"home-realm-disc\" data-ecology=\"bamboo\">\n                        <img id=\"home-trial-ecology-image\" src=\"assets/story/backgrounds/story-bg-06-bamboo-dream.png\"\n                             alt=\"問道試煉場地預覽\" decoding=\"async\" loading=\"eager\">\n                        <span id=\"home-trial-ecology-name\" class=\"home-ecology-name\">問道試煉</span>\n                    </div>",newPortal="<div class=\"home-realm-disc\" data-ecology=\"preview\" data-image-state=\"ready\">\n                        <div class=\"home-v2-scene-mask\">\n                        <img id=\"home-trial-ecology-image\" src=\"assets/home-v2/portal-bamboo-320.webp\"\n                             srcset=\"assets/home-v2/portal-bamboo-320.webp 320w, assets/home-v2/portal-bamboo.webp 640w\"\n                             sizes=\"(orientation: portrait) 220px, 360px\" width=\"640\" height=\"640\"\n                             alt=\"問道試煉場地預覽\" decoding=\"async\" loading=\"lazy\">\n                        <span id=\"home-trial-ecology-name\" class=\"home-ecology-name\">問道試煉</span>\n                        </div>\n                        <span class=\"home-v2-portal-ring\" aria-hidden=\"true\"></span>\n                    </div>";
assert.equal(after.replace('20261202-qingshan-v2-stage4','20261201-home-original-restore').replace('\n            <div class="home-v2-background" aria-hidden="true"><span class="home-v2-mist"></span></div>','').replace(newPortal,oldPortal),before,'only approved decorative additions, original HTML and navigation unchanged');
for(const p of ['public/game-stage.js','public/game-stage-rules.js','public/styles/game-stage.css','public/styles/interface-cleanup.css','public/styles/scene-art-shell.css','public/main.js'])
 assert.equal(read(headRoot,p),read(baseRoot,p),p+' is unchanged');
const old=JSON.parse(fs.readFileSync(baseMeasures,'utf8')).results;
const now=JSON.parse(fs.readFileSync(headMeasures,'utf8')).results;
const failures=[];
const lum=rgb=>rgb.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
const rgb=s=>String(s).match(/[\d.]+/g)?.slice(0,3).map(Number)||[];
const ratio=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
const contrast=[];
function check(condition,message){if(!condition)failures.push(message)}
for(const r of now){
 const name=r.width+'x'+r.height, actions=Object.fromEntries(r.actions.map(a=>[a.action,a]));
 const portrait=r.viewport[0]<r.viewport[1];
 check(r.docWidth<=r.viewport[0]+1,name+' document horizontal overflow');
 check(r.homeScrollWidth<=r.homeWidth+1,name+' home horizontal overflow');
 check(r.stage2Art?.loaded,name+' approved portal image loaded');
 check(r.stage2Art?.background?.includes(portrait?'sect-portrait':'sect-landscape'),name+' correct direction background');
 check(r.stage2Art?.ring?.includes('portal-ring.svg'),name+' approved ring');
 check(r.stage2Art?.assets?.some(x=>x.includes(portrait?'sect-portrait':'sect-landscape')),name+' direction background requested');
 check(r.stage2Art?.assets?.some(x=>x.includes('portal-ring.svg')),name+' ring requested');
 check(r.stage2Art?.assets?.every(x=>!x.includes(portrait?'sect-landscape':'sect-portrait')),name+' no opposite direction background requested');
 check(r.stage2Art?.decorative,name+' decorative layers do not intercept pointer');
 check(r.stage2Art?.assets?.every(x=>!/portal-(desert|snow|water|ruins)/.test(x)),name+' no inactive terrain loaded');
 check(r.stage3Skin?.activityArt?.length===3&&r.stage3Skin.activityArt.every(x=>x.includes('/assets/home-v2/action-')),name+' approved activity art');
 check(r.stage3Skin?.badge?.includes('badge-02.svg'),name+' approved fixture badge');
 check(r.stage3Skin?.meterVisible,name+' structured fixture progress visible');
 check(r.stage3Skin?.diamondDisplay?.length===4&&r.stage3Skin.diamondDisplay.every(x=>portrait?x==='none':x==='block'),name+' correct diamond visibility');
 check(r.stage3Skin?.ctaLayers?.every(x=>x==='block'),name+' both CTA decorative layers rendered');
 const scale=r.shellState.scale;
 const cr={name,realm:ratio(rgb(r.stage4.realmText),[59,52,42]),muted:ratio(rgb(r.stage4.mutedText),[59,52,42]),free:ratio(rgb(r.stage4.freeText),[51,49,46]),cta:ratio(rgb(r.stage4.ctaText),[167,132,80])};contrast.push(cr);
 for(const [key,v] of Object.entries(cr))if(key!=='name')check(v>=4.5,name+' conservative palette contrast '+key+' '+v);
 const physical=[...r.actions,r.trial,r.free];
 for(const a of physical)check(a.w*scale>=43.5&&a.h*scale>=43.5,name+' scaled 44px target '+(a.action||'trial/free'));
 const art=r.stage3Skin.resources.reduce((s,a)=>s+a.bytes,0);
 if(r.stage4.cls!==null)check(r.stage4.cls<=.1,name+' CLS '+r.stage4.cls);
 check(art<=(r.width<=899?300000:450000),name+' first-screen art budget '+art);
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
  if((r.width===1280&&r.height===720)||(r.width===390&&r.height===844))check(r.trial?.bottom<=r.nav?.y+1&&actions['demon-domain']?.bottom<=r.nav?.y+1,name+' trial and demon visible before nav');
 }
}
console.log(JSON.stringify({checkedViewports:now.length,failures,contrast,cls:now.map(r=>({width:r.width,height:r.height,cls:r.stage4.cls})),logicalCanvas:'existing fixed 1280x720 landscape / 360x640 portrait, scaled by stage shell',fixture:'static, no account or server'},null,2));
assert.deepEqual(failures,[]);
