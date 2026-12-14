/* Subject-neutral, data-only question visuals. No eval, HTML or external resources. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.QAQuestionVisualEngine=api;})(globalThis,function factory(){
'use strict';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fail=m=>{throw new Error('Invalid question visual: '+m)};
const num=v=>{if(typeof v!=='number'||!Number.isFinite(v)||Math.abs(v)>1e12)fail('number');return v};
const label=v=>{if(typeof v!=='string'||v.length>180||/[\u0000-\u001f]/.test(v))fail('label');return v};
const arr=(v,min,max)=>{if(!Array.isArray(v)||v.length<min||v.length>max)fail('array length');return v};
const pair=v=>arr(v,2,2).map(num);
const range=v=>{const [a,b]=pair(v);if(b-a<1e-9||b-a>1e12)fail('range');return [a,b]};
const colors=['#609ac8','#d4a354','#79ad91','#bc91c9','#d47e79','#a7b8c8'];
const ink=v=>{if(v===undefined)return colors[0];if(!Number.isInteger(v)||v<0||v>=colors.length)fail('color');return colors[v]};
const ops={'+':(a,b)=>a+b,'-':(a,b)=>a-b,'*':(a,b)=>a*b,'/':(a,b)=>a/b,'^':(a,b)=>a**b,min:Math.min,max:Math.max,sin:Math.sin,cos:Math.cos,tan:Math.tan,asin:Math.asin,acos:Math.acos,atan:Math.atan,exp:Math.exp,ln:Math.log,log10:Math.log10,sqrt:Math.sqrt,abs:Math.abs,neg:a=>-a,floor:Math.floor,ceil:Math.ceil};
const unary=new Set(['sin','cos','tan','asin','acos','atan','exp','ln','log10','sqrt','abs','neg','floor','ceil']);
function compile(expr, variable='x'){
 let count=0;
 function visit(e,d){
  if(++count>96||d>16)fail('expression complexity');
  if(typeof e==='number'){const n=num(e);return ()=>n}
  if(e===variable)return x=>x;
  if(e==='pi')return ()=>Math.PI;
  if(e==='e')return ()=>Math.E;
  if(!Array.isArray(e)||!Object.hasOwn(ops,e[0])||e.length!==(unary.has(e[0])?2:3))fail('expression operator');
  const op=e[0],f=ops[op],args=e.slice(1).map(a=>visit(a,d+1));
  return (x,trace)=>{
   const v=args.map(g=>g(x,trace));
   if(trace){
    if(op==='floor'||op==='ceil')trace.push(f(...v));
    if(op==='/')trace.push(Math.sign(v[1]));
    if(op==='tan')trace.push(Math.floor(v[0]/Math.PI+.5));
   }
   if(op==='tan'&&Math.abs(Math.cos(v[0]))<1e-14)return NaN;
   return f(...v);
  };
 }
 return visit(expr,0);
}
function render(spec){
 if(!spec||typeof spec!=='object'||Array.isArray(spec))fail('object');
 if(JSON.stringify(spec).length>24000)fail('size');
 if(spec.type==='table'){
  const head=arr(spec.headers,1,12).map(label), rows=arr(spec.rows,1,80);
  const cell=v=>typeof v==='number'?esc(num(v)):esc(label(v));
  const body=rows.map(r=>'<tr>'+arr(r,head.length,head.length).map(v=>'<td>'+cell(v)+'</td>').join('')+'</tr>').join('');
  return '<span class="qy-visual qy-visual-table" style="display:block;max-width:100%;overflow-x:auto"><table style="border-collapse:collapse"><caption>'+esc(label(spec.title??''))+'</caption><thead><tr>'+head.map(v=>'<th scope="col">'+esc(v)+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table></span>';
 }
 if(spec.type!=='plot')fail('type');
 const [xmin,xmax]=range(spec.x),[ymin,ymax]=range(spec.y);
 const W=640,H=400;
 const layers=arr(spec.layers,1,40);
 let L=82,R=602,T=38,B=334;
 if(spec.aspect!==undefined&&!['equal','independent'].includes(spec.aspect))fail('aspect');
 // Geometry defaults to metric axes; scientific charts retain separate scales.
 const equal=spec.aspect==='equal'||(spec.aspect===undefined&&layers.some(o=>['ellipse','polygon','arrow','segment','parametric'].includes(o?.type)));
 if(equal){
  const scale=Math.min((R-L)/(xmax-xmin),(B-T)/(ymax-ymin));
  const w=(xmax-xmin)*scale,h=(ymax-ymin)*scale;
  if(w<2||h<2)fail('equal aspect too narrow; choose suitable ranges or independent axes');
  L+=(R-L-w)/2;R=L+w;T+=(B-T-h)/2;B=T+h;
 }
 const sx=(R-L)/(xmax-xmin),sy=(B-T)/(ymax-ymin);
 const X=x=>L+(x-xmin)*sx,Y=y=>B-(y-ymin)*sy;
 const cap=n=>Math.max(-1e5,Math.min(1e5,n));
 const f=n=>{if(!Number.isFinite(n))fail('coordinate overflow');return String(Math.round(cap(n)*100)/100)};
 const P=p=>{const [x,y]=pair(p);return [f(X(x)),f(Y(y))]};
 const text=(x,y,s,anchor='middle')=>'<text x="'+f(x)+'" y="'+f(y)+'" text-anchor="'+anchor+'" fill="currentColor" font-size="16">'+esc(label(s))+'</text>';
 const line=(a,b,c,d,extra='')=>'<line x1="'+f(a)+'" y1="'+f(b)+'" x2="'+f(c)+'" y2="'+f(d)+'" '+extra+'/>';
 let grid='',body='',labels='',markers='';
 const tickText=(v,step)=>{const precision=Math.min(16,Math.max(4,Math.ceil(Math.log10(Math.max(Math.abs(v),step)/step))+2));return String(Number(v.toPrecision(precision)))};
 const point=(x,y,kind,c)=>{if(!['open','closed'].includes(kind))fail('point kind');if(x<xmin||x>xmax||y<ymin||y>ymax)return '';return '<circle data-qy-point="'+kind+'" cx="'+f(X(x))+'" cy="'+f(Y(y))+'" r="4.5" fill="'+(kind==='open'?'var(--qy-visual-point-background, #192820)':c)+'" stroke="'+c+'" stroke-width="2"/>';};
 if(spec.axes!==false){
  const ticks=spec.ticks===undefined?5:spec.ticks;if(!Number.isInteger(ticks)||ticks<2||ticks>10)fail('ticks');
  for(let i=0;i<=ticks;i++){
   const x=xmin+(xmax-xmin)*i/ticks,y=ymin+(ymax-ymin)*i/ticks;
   grid+=line(X(x),T,X(x),B,'stroke="currentColor" opacity=".16"')+line(L,Y(y),R,Y(y),'stroke="currentColor" opacity=".16"');
   labels+=text(X(x),B+23,tickText(x,(xmax-xmin)/ticks))+text(L-9,Y(y)+5,tickText(y,(ymax-ymin)/ticks),'end');
  }
  grid+='<rect x="'+L+'" y="'+T+'" width="'+(R-L)+'" height="'+(B-T)+'" fill="none" stroke="currentColor"/>';
  if(xmin<0&&xmax>0)grid+=line(X(0),T,X(0),B,'stroke="currentColor" opacity=".65"');
  if(ymin<0&&ymax>0)grid+=line(L,Y(0),R,Y(0),'stroke="currentColor" opacity=".65"');
  labels+=text((L+R)/2,385,spec.xLabel??'')+text(L,23,spec.yLabel??'','start');
 }
 let budget=0,evaluations=0;
 for(const o of layers){
  if(!o||typeof o!=='object')fail('layer');
  const c=ink(o.color),dash=o.dashed===true?' stroke-dasharray="7 5"':'',style=' stroke="'+c+'" stroke-width="2.5"'+dash+' fill="none" stroke-linejoin="round"';
  if(o.type==='function'||o.type==='parametric'){
   const [a,b]=range(o.domain??spec.x),n=o.samples??240;
   if(!Number.isInteger(n)||n<16||n>800||(budget+=n)>6400)fail('sample budget');
   const fx=o.type==='function'?(x=>x):compile(o.xExpr,'t'),fy=compile(o.expr??o.yExpr,o.type==='function'?'x':'t');
   const ends=o.endpoints===undefined?['none','none']:arr(o.endpoints,2,2);
   if(ends.some(v=>!['none','open','closed'].includes(v)))fail('endpoints');
   const breaks=o.breaks===undefined?[]:arr(o.breaks,0,32).map(num);
   if(breaks.some((v,i)=>v<=a||v>=b||(i>0&&v<=breaks[i-1])))fail('breaks');
   const get=t=>{
    if(++evaluations>100000)fail('adaptive sample budget');
    const trace=[],x=fx(t,trace),y=fy(t,trace);
    if(!Number.isFinite(x)||!Number.isFinite(y)||Math.abs(x)>1e12||Math.abs(y)>1e12)return null;
    return {x,y,px:X(x),py:Y(y),trace:trace.join(',')};
   };
   // Clip accepted segments before rounding, preserving their slope.
   const clip=(u,v)=>{
    let t0=0,t1=1;const dx=v.px-u.px,dy=v.py-u.py;
    for(const [p,q] of [[-dx,u.px-L],[dx,R-u.px],[-dy,u.py-T],[dy,B-u.py]]){
     if(p===0){if(q<0)return null;continue}
     const t=q/p;if(p<0)t0=Math.max(t0,t);else t1=Math.min(t1,t);
     if(t0>t1)return null;
    }
    return [[u.px+dx*t0,u.py+dy*t0],[u.px+dx*t1,u.py+dy*t1]].map(p=>p.map(f).join(' '));
   };
   let d='',last=null,finiteCount=0;
   const draw=(u,v)=>{const c=clip(u,v);if(!c){last=null;return}const [start,end]=c;if(start===end)return;d+=(last===start?'':'M'+start+' ')+'L'+end+' ';last=end;};
   const bounded=(v,lo,hi)=>Math.max(lo-4*H,Math.min(hi+4*H,v));
   const error=(u,m,v)=>Math.max(Math.abs(bounded(m.px,L,R)-(bounded(u.px,L,R)+bounded(v.px,L,R))/2),Math.abs(bounded(m.py,T,B)-(bounded(u.py,T,B)+bounded(v.py,T,B))/2));
   function refine(t0,u,t1,v,depth){
    const tm=(t0+t1)/2;if(tm===t0||tm===t1){last=null;return}
    const m=get(tm);
    if(!u&&!m&&!v){last=null;return}
    const continuous=u&&m&&v&&u.trace===m.trace&&m.trace===v.trace;
    if(continuous&&error(u,m,v)<=.7){draw(u,m);draw(m,v);return}
    if(depth>=12){last=null;return}
    refine(t0,u,tm,m,depth+1);refine(tm,m,t1,v,depth+1);
   }
   const cuts=[a,...breaks,b];
   for(let j=0;j<cuts.length-1;j++){
    const lo=cuts[j],hi=cuts[j+1],eps=(hi-lo)*1e-10;
    const start=lo+((j>0||(j===0&&ends[0]==='open'))?eps:0),finish=hi-((j<cuts.length-2||(j===cuts.length-2&&ends[1]==='open'))?eps:0);
    const count=Math.max(2,Math.ceil(n*(hi-lo)/(b-a)));
    last=null;let t0=start,u=get(start);if(u)finiteCount++;
    for(let i=1;i<=count;i++){
     const t1=i===count?finish:start+(finish-start)*i/count,v=get(t1);if(v)finiteCount++;
     refine(t0,u,t1,v,0);t0=t1;u=v;
    }
   }
   if(!finiteCount)fail('no finite samples');
   if(d)body+='<path d="'+d.trim()+'"'+style+'/>';
   for(let i=0;i<2;i++){
    const t=i?b:a,exact=get(t),near=get(t+(i?-1:1)*(b-a)*1e-9);
    if(ends[i]==='none'){
     if(exact&&near&&exact.trace!==near.trace&&Math.hypot(exact.px-near.px,exact.py-near.py)>.7)markers+=point(exact.x,exact.y,'closed',c);
     continue;
    }
    // Open endpoints use the one-sided value rather than the excluded jump.
    const v=ends[i]==='open'?near:exact;
    if(!v)fail('endpoint undefined; use explicit point for a finite limit');
    if(ends[i]==='open'&&exact&&near&&exact.trace===near.trace&&Math.hypot(exact.px-near.px,exact.py-near.py)<.02)markers+=point(exact.x,exact.y,ends[i],c);
    else markers+=point(v.x,v.y,ends[i],c);
   }
  }else if(['polyline','polygon','scatter','bars'].includes(o.type)){
   const pts=arr(o.points,o.type==='polygon'?3:o.type==='polyline'?2:1,400);
   if((budget+=pts.length)>6400)fail('point budget');
   if(o.type==='scatter')body+=pts.map(p=>{const [x,y]=P(p);return '<circle cx="'+x+'" cy="'+y+'" r="4" fill="'+c+'"/>'}).join('');
   else if(o.type==='bars'){
    const width=num(o.width??(xmax-xmin)/30),base=num(o.base??0);if(width<=0)fail('bar width');
    body+=pts.map(p=>{const [x,y]=pair(p);return '<rect x="'+f(X(x-width/2))+'" y="'+f(Math.min(Y(base),Y(y)))+'" width="'+f(width/(xmax-xmin)*(R-L))+'" height="'+f(Math.abs(Y(y)-Y(base)))+'" fill="'+c+'" fill-opacity=".75"/>'}).join('');
   }else body+='<'+o.type+' points="'+pts.map(p=>P(p).join(',')).join(' ')+'"'+style+(o.type==='polygon'?' fill-opacity=".2"':'')+'/>';
  }else if(o.type==='segment'||o.type==='arrow'){
   const [x1,y1]=P(o.from).map(Number),[x2,y2]=P(o.to).map(Number);body+=line(x1,y1,x2,y2,'stroke="'+c+'" stroke-width="2.5"'+dash);
   if(o.type==='arrow'&&(x1!==x2||y1!==y2)){const a=Math.atan2(y2-y1,x2-x1);body+='<path d="M'+f(x2-12*Math.cos(a-.45))+' '+f(y2-12*Math.sin(a-.45))+' L'+f(x2)+' '+f(y2)+' L'+f(x2-12*Math.cos(a+.45))+' '+f(y2-12*Math.sin(a+.45))+'"'+style+'/>'}
  }else if(o.type==='ellipse'){
   const [x,y]=P(o.center),[rx,ry]=pair(o.radii);if(rx<=0||ry<=0)fail('radius');body+='<ellipse cx="'+x+'" cy="'+y+'" rx="'+f(rx/(xmax-xmin)*(R-L))+'" ry="'+f(ry/(ymax-ymin)*(B-T))+'"'+style+'/>';
  }else if(o.type==='point'){const [x,y]=pair(o.at);markers+=point(x,y,o.kind??'closed',c)}
  else if(o.type==='text'){const [x,y]=P(o.at).map(Number);body+=text(x,y,o.text)}
  else fail('layer type');
 }
 // Nested viewport clips graphical primitives without global IDs or cross-question collisions.
 return '<span class="qy-visual" style="display:block;width:100%;max-width:640px;margin:8px auto"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400" role="img" aria-label="'+esc(label(spec.title??'題目圖形'))+'" style="display:block;width:100%;height:auto;color:inherit"><title>'+esc(label(spec.title??'題目圖形'))+'</title>'+grid+'<svg x="'+L+'" y="'+T+'" width="'+(R-L)+'" height="'+(B-T)+'" viewBox="'+L+' '+T+' '+(R-L)+' '+(B-T)+'" overflow="hidden">'+body+'</svg>'+labels+markers+'</svg></span>';
}
function inspect(spec){try{render(spec);return {valid:true}}catch(e){return {valid:false,reason:String(e.message)}}}
function inlineAPI(render,inspect){
 const MAX_FIELD=12000,MAX_QUESTION=36000;
 const OPEN='[[QYVISUAL:',END=':QYVISUAL]]';
 const hasMarker=value=>/\[\[QYVISUAL|QYVISUAL\]\]/.test(value);
 const visibleMarkers=value=>{
   if(!value.includes('`')||!hasMarker(value))return value;
   const text=typeof module==='object'&&module.exports ? require('./question-text.js') : globalThis.QAQuestionText;
   return text?.mapCode(value,prose=>prose,raw=>raw.replace(/[^\r\n]/g,' '))??value;
 };
 const has=value=>typeof value==='string'&&hasMarker(visibleMarkers(value));
 function parse(value){
   const s=String(value??''), visible=visibleMarkers(s);if(!hasMarker(visible))return [{type:'text',text:s}];
   if(s.length>MAX_FIELD)throw Error('圖文欄位過長');
   let at=0,blocks=0;const out=[];
   function plain(end){if(hasMarker(visible.slice(at,end)))throw Error('圖表標記不完整');if(end>at)out.push({type:'text',text:s.slice(at,end)})}
   while(at<s.length){
     const i=visible.indexOf(OPEN,at);
     if(i<0){plain(s.length);break}
     plain(i);const j=visible.indexOf(END,i+OPEN.length);
     if(j<0||++blocks>4)throw Error('圖表區塊不完整或過多');
     const raw=s.slice(i+OPEN.length,j);
     if(raw.length>10000||has(raw)||/[\r\n]/.test(raw))throw Error('圖表 JSON 必須為單行且長度受限');
     let spec;try{spec=JSON.parse(raw)}catch(_){throw Error('圖表 JSON 格式錯誤')}
     const result=inspect(spec);if(!result.valid)throw Error('圖表資料無效：'+result.reason);
     out.push({type:'visual',spec,raw:s.slice(i,j+END.length)});at=j+END.length;
   }
   if(!blocks)throw Error('圖表標記不完整');return out;
 }
 const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])).replace(/\n/g,'<br>');
 function inspectInline(value,max=MAX_FIELD){
   if(!has(value))return {valid:true,count:0,plots:0};
   try{if(value.length>max)throw Error('圖文欄位超過相容長度');const blocks=parse(value).filter(p=>p.type==='visual');return {valid:true,count:blocks.length,plots:blocks.filter(p=>p.spec.type==='plot').length}}
   catch(e){return {valid:false,count:0,plots:0,reason:String(e.message)}}
 }
 function renderInline(value,rich=escape){
   if(!has(value))return null;
   try{return parse(value).map(p=>p.type==='text'?rich(p.text):render(p.spec)).join('')}
   catch(_){return '<span class="qy-visual-invalid" role="alert" data-qy-invalid-visual>圖表資料不完整，請回報或重新取得題目。</span>'}
 }
 function plainText(value){if(!has(value))return String(value??'');try{return parse(value).map(p=>p.type==='text'?p.text:' [圖表] ').join('')}catch(_){return String(value??'')}}
 function mapText(value,fn){if(!has(value))return fn(value);try{return parse(value).map(p=>p.type==='text'?fn(p.text):p.raw).join('')}catch(_){return value}}
 function questionIssue(q){
   const entries=[q?.q,q?.correct,...(Array.isArray(q?.wrong)?q.wrong:[]),q?.exp];
   if(entries.filter(has).reduce((n,v)=>n+v.length,0)>MAX_QUESTION)return '整題圖文資料過長';
   for(const v of entries){const result=inspectInline(v);if(!result.valid)return result.reason}return '';
 }
 function hasQuestion(q){return [q?.q,q?.correct,...(Array.isArray(q?.wrong)?q.wrong:[]),q?.exp].some(has)}
 function transportText(value,legacyMax=MAX_FIELD){
   const s=String(value??'').trim();
   if(!has(s))return s.slice(0,legacyMax);
   if(s.length>MAX_FIELD)throw Error('圖文欄位超過安全長度，請重新產生完整題目');
   return s;
 }
 function fieldFits(value,legacyMax){return has(value)?inspectInline(value).valid:String(value??'').trim().length<=legacyMax}
 function answerIssue(stem,options){return [stem,...(Array.isArray(options)?options:[])].map(v=>inspectInline(v)).find(x=>!x.valid)?.reason||''}
 return {MAX_FIELD,MAX_QUESTION,has,parse,inspectInline,renderInline,plainText,mapText,questionIssue,hasQuestion,transportText,fieldFits,answerIssue};
}
return Object.freeze({compile,render,inspect,...inlineAPI(render,inspect)});
});
