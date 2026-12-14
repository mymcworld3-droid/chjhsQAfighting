// 教材範圍選擇器；版本／冊次按年級科目延遲載入，保留舊 focusedUnits。
import './curriculum-range-rules.js';
import './reading-scope.js';
(function(){
'use strict';
const files={國文:'國文/chinese.json',英文:'英文/english.json',數學:'數學/math.json',生物:'生物理化/science.json',物理:'生物理化/science.json',化學:'生物理化/science.json',地球科學:'生物理化/science.json',歷史:'歷史/history.json',地理:'地理/geogrophy.json',公民:'公民/civics.json'};
const grades=['國小一年級','國小二年級','國小三年級','國小四年級','國小五年級','國小六年級','國中一年級','國中二年級','國中三年級','高中一年級','高中二年級','高中三年級'];
const highSubjectList=g=>{
 const math=g==='高中一年級'?['數學']:g==='高中二年級'?['數學A','數學B']:['數學甲','數學乙'];
 return ['國文','英文',...math,'物理','化學','生物','地球科學','歷史','地理','公民'];
};
const elementarySubjectList=g=>{
 const lower=/^國小[一二]年級$/.test(g);
 return lower?['國語','數學','生活','健康與體育','本土語文']:
 ['國語','英文','數學','自然科學','社會','藝術','綜合活動','健康與體育','本土語文'];
};
const subjectOptions=g=>g.startsWith('國小')?elementarySubjectList(g):g.startsWith('高中')?highSubjectList(g):Object.keys(files).filter(s=>!['生物','物理','化學','地球科學'].includes(s)||(g==='國中一年級'?s==='生物':g==='國中二年級'?['物理','化學'].includes(s):['物理','地球科學'].includes(s)));
const el=id=>document.getElementById(id), memo=new Map();
const AUTO_TERM='全學年',AUTO_EDITION='自動整合';
let grade='國中一年級',subject='數學',term=AUTO_TERM,edition=AUTO_EDITION,units=[],serial=0;
let termFilter='all',catalogue=null,seniorEvidence=null;
const draft=new Set();
function updateDraft(){const n=el('cs-draft-count');if(n)n.textContent=String(new Set([...draft].map(k=>k.split(':')[1])).size);window.dispatchEvent(new CustomEvent('curriculum:scope-draft-change',{detail:{count:draft.size}}));}
function choices(id,options,selected,placeholder){const node=el(id);node.replaceChildren();const blank=document.createElement('option');blank.value='';blank.textContent=placeholder;node.append(blank);options.forEach(v=>{const o=document.createElement('option');o.value=v;o.textContent=v;node.append(o);});node.value=options.includes(selected)?selected:(options[0]||'');node.disabled=!options.length;return node.value;}
function status(s){el('cs-message').textContent=s;el('solo-unit-hint').textContent=s;}
function init(){const parent=el('solo-unit-selectors-container');if(!parent)return false;if(el('cs-scope'))return true;
const css=document.createElement('style');css.textContent='.cs-scope{display:grid;gap:9px;color:#e4d2af;font-size:12px}.cs-fields{display:grid;grid-template-columns:1fr 1fr;gap:8px}.cs-scope select,.cs-scope input:not([type=checkbox]){width:100%;min-width:0;min-height:38px;padding:7px;border:1px solid #76613d;border-radius:8px;background:#15120e;color:#eee0c0}.cs-scope button{padding:7px 10px;border:1px solid #8a7046;border-radius:8px;background:#2e2415;color:#f0d69e}.cs-scope button:disabled{opacity:.4}.cs-units{max-height:360px;overflow:auto;display:grid;gap:7px}.cs-unit{padding:9px;border:1px solid #695535;border-radius:9px}.cs-unit summary{display:flex;align-items:center;gap:8px;cursor:pointer}.cs-unit summary b{flex:1}.cs-card-term{flex:0 0 auto;padding:2px 6px;border:1px solid rgba(201,164,83,.42);border-radius:999px;color:#d9bd7e;font-size:9px;font-weight:800}.cs-unit label{display:flex;gap:8px;padding:6px 0;font-size:11px}.cs-unit input{flex:0 0 16px;accent-color:#c9a453}.cs-note{font-size:10px;color:#b8a987;line-height:1.6}@media(max-width:450px){.cs-fields{grid-template-columns:1fr}.cs-units{max-height:280px}}';document.head.append(css);
parent.innerHTML='<div class="cs-scope" id="cs-scope"><p class="cs-note">選擇年級與科目後，可依教材版本及學期篩選章節，或沿用全學年整理。</p><div class="cs-fields"><label>年級<select id="cs-grade"></select></label><label>科目<select id="cs-subject"></select></label><label class="cs-catalog-field">教材版本<select id="cs-edition"></select></label><label class="cs-catalog-field">學期／冊次<select id="cs-term"></select></label></div><label class="cs-search-field">搜尋章名或考點<input id="cs-search" placeholder="例如：方程式" maxlength="60"></label><div class="cs-tools"><span class="cs-tools-caption">已選 <span id="cs-draft-count">0</span> 個章節</span><div class="cs-tools-actions"><button type="button" id="cs-all">全選目前章節</button><button type="button" id="cs-clear">清除勾選</button></div></div><div id="cs-units" class="cs-units"></div><p id="cs-message" role="status" class="cs-note"></p><p class="cs-note">複習整理保留原有範圍；尚未完成查證及參考題審核的正式版本會標示為待開放。</p></div>';
choices('cs-grade',grades,grade,'選年級');subject=choices('cs-subject',subjectOptions(grade),subject,'選科目');
el('cs-grade').onchange=e=>{grade=e.target.value;subject=subjectOptions(grade).includes(subject)?subject:subjectOptions(grade)[0];term=AUTO_TERM;edition=AUTO_EDITION;resetFilters();void render();};
el('cs-subject').onchange=e=>{subject=e.target.value;term=AUTO_TERM;edition=AUTO_EDITION;resetFilters();void render();};
el('cs-edition').onchange=e=>{edition=e.target.value;term=AUTO_TERM;resetFilters();void render();};
el('cs-term').onchange=e=>{term=e.target.value;resetFilters();void render();};
el('cs-search').oninput=()=>display();
el('cs-all').onclick=selectAllCurrentChapters;
el('cs-clear').onclick=clearCurrentSelection;
el('cs-all').textContent='選取畫面章節';el('cs-clear').textContent='清除此科';
el('cs-search').placeholder='輸入章名或關鍵字';
return true;}
function canonicalSubject(){return /^數學(?:A|B|甲|乙)$/.test(subject)?'數學':subject==='國語'?'國文':subject;}
const seniorLanguage=()=>window.QAReadingScope.seniorLanguage(subject,grade);
const readingSubject=()=>seniorLanguage()&&edition!==AUTO_EDITION?'':window.QAReadingScope.subject(subject);
function currentPath(){if(readingSubject())return window.QAReadingScope.unit(subject,grade).path;const year=['七','八','九'][grades.indexOf(grade)-6];
 if(edition!==AUTO_EDITION||term!==AUTO_TERM)return [canonicalSubject(),grade,term,edition,subject].join('/');
 return (grade.startsWith('高中')||grade.startsWith('國小'))?[canonicalSubject(),grade,AUTO_TERM,subject].join('/'):[subject,year+'年級全學年'].join('/');}
function detailFor(u){if(readingSubject())return window.QAReadingScope.TOPIC;return (u?.term?u.term+' · ':'')+(u?.unit||'');}
function metadataFor(u,topics){
 if(!u.book||edition===AUTO_EDITION&&term===AUTO_TERM)return {};
 return {curriculum:{bookId:u.book.bookId,edition:u.book.edition,term:u.book.term,schoolYear:u.book.schoolYear,
 conceptIds:[...new Set(u.concepts.filter(c=>topics.includes(c.name)).map(c=>c.conceptId).filter(Boolean))].slice(0,24)}};
}
function stableTextbookPath(u){return [canonicalSubject(),grade,u.book.term,editionKey(u.book),subject].join('/');}
function textbookItem(u,topics){return {path:stableTextbookPath(u),detail:detailFor(u),sub_topics:topics,...metadataFor(u,topics)};}
function chapterItem(i){const u=units[i];return u?(seniorLanguage()&&u.book&&!readingSubject()?textbookItem(u,u.details.slice(0,24)):{path:currentPath(),detail:detailFor(u),sub_topics:u.details.slice(0,24),...metadataFor(u,u.details)}):null;}
function topicItem(i,j){const u=units[i],topic=u?.details?.[j];return u&&topic?{path:currentPath(),detail:(detailFor(u)+'－'+topic).slice(0,100),sub_topics:[topic],...metadataFor(u,[topic])}:null;}
function itemKey(item){return JSON.stringify([item?.path||'',item?.detail||'',Array.isArray(item?.sub_topics)?item.sub_topics:[],...(item?.curriculum?[window.CurriculumRangeRules.curriculumMetadata(item.curriculum)]:[])]);}
function selectedUnits(){if(!Array.isArray(window.soloSelectedUnits))window.soloSelectedUnits=[];window.soloSelectedUnits=window.QAReadingScope.normalizeFocusedUnits(window.soloSelectedUnits.filter(u=>String(u?.path||'').split('/')[0]!=='資訊科技'),el('set-level')?.value);return window.soloSelectedUnits;}
function sameTextbookLesson(item,u){return !!u.book&&item?.curriculum?.bookId===u.book.bookId&&item.curriculum.edition===u.book.edition&&item.curriculum.term===u.book.term&&(item.detail===detailFor(u)||String(item.detail||'').startsWith(detailFor(u)+'－'))&&item.sub_topics?.every(t=>u.details.includes(t));}
function selectedTextbookTopics(u,list){return new Set(list.filter(item=>sameTextbookLesson(item,u)).flatMap(item=>item.sub_topics));}
function syncDraftFromSelection(){draft.clear();const list=selectedUnits(),keys=new Set(list.map(itemKey));units.forEach((u,i)=>{if(seniorLanguage()&&u.book&&!readingSubject()){const selected=selectedTextbookTopics(u,list);if(u.details.length&&u.details.every(t=>selected.has(t)))draft.add('c:'+i);else u.details.forEach((t,j)=>{if(selected.has(t))draft.add('t:'+i+':'+j);});return;}const chapter=chapterItem(i);if(chapter&&keys.has(itemKey(chapter))){draft.add('c:'+i);return;}u.details.forEach((_,j)=>{const topic=topicItem(i,j);if(topic&&keys.has(itemKey(topic)))draft.add('t:'+i+':'+j);});});updateDraft();}
function applyVisibleSelectionState(){syncDraftFromSelection();el('cs-units')?.querySelectorAll('.cs-chapter').forEach(box=>{const i=box.dataset.i;box.checked=draft.has('c:'+i);box.indeterminate=!box.checked&&units[i]?.details.some((_,j)=>draft.has('t:'+i+':'+j));});el('cs-units')?.querySelectorAll('.cs-topic').forEach(box=>{const i=box.dataset.i,j=box.dataset.j,chapterSelected=draft.has('c:'+i);box.checked=chapterSelected||draft.has('t:'+i+':'+j);box.disabled=chapterSelected&&!(seniorLanguage()&&units[i]?.book&&!readingSubject());});}
function notifySelectionList(){if(typeof window.renderSelectedUnitsList==='function')window.renderSelectedUnitsList();else showList();}
function setSeniorTopics(u,topics){const list=selectedUnits(),other=list.filter(x=>!sameTextbookLesson(x,u));if(topics.length&&other.length>=24){status('最多只能選 24 個範圍，請先移除其他項目。');applyVisibleSelectionState();return;}window.soloSelectedUnits=topics.length?[...other,textbookItem(u,topics)]:other;notifySelectionList();status(topics.length?'已更新本課考點，儲存後依新版演算法練習。':'已移除本課範圍。');applyVisibleSelectionState();}
function setChapterSelection(i,checked){const item=chapterItem(i);if(!item)return;if(seniorLanguage()&&units[i].book&&!readingSubject()){setSeniorTopics(units[i],checked?units[i].details.slice(0,24):[]);return;}const base=detailFor(units[i]),path=item.path;let list=selectedUnits().filter(u=>!(u.path===path&&(u.detail===base||String(u.detail||'').startsWith(base+'－'))));
if(checked){if(list.length>=24){window.soloSelectedUnits=list;notifySelectionList();status('最多只能選 24 個範圍，請先移除其他項目。');applyVisibleSelectionState();return;}list.push(item);}
window.soloSelectedUnits=list;notifySelectionList();status(checked?'已自動加入整章，記得儲存出題範圍。':'已從已選範圍移除整章。');applyVisibleSelectionState();}
function setTopicSelection(i,j,checked){const item=topicItem(i,j);if(!item)return;if(seniorLanguage()&&units[i].book&&!readingSubject()){const u=units[i],selected=selectedTextbookTopics(u,selectedUnits());if(checked)selected.add(u.details[j]);else selected.delete(u.details[j]);setSeniorTopics(u,u.details.filter(t=>selected.has(t)).slice(0,24));return;}const key=itemKey(item);let list=selectedUnits().filter(u=>itemKey(u)!==key);
if(checked){if(list.length>=24){window.soloSelectedUnits=list;notifySelectionList();status('最多只能選 24 個範圍，請先移除其他項目。');applyVisibleSelectionState();return;}list.push(item);}
window.soloSelectedUnits=list;notifySelectionList();status(checked?'已自動加入考點，記得儲存出題範圍。':'已從已選範圍移除考點。');applyVisibleSelectionState();}
function visibleUnitIndices(){const q=(el('cs-search')?.value||'').trim().toLowerCase();return units.flatMap((u,i)=>(termFilter==='all'||u.term===termFilter)&&(!q||(u.term+' '+u.unit+' '+u.details.join(' ')).toLowerCase().includes(q))?[i]:[]);}
function resetFilters(){termFilter='all';if(el('cs-search'))el('cs-search').value='';}
function selectAllCurrentChapters(){const indices=visibleUnitIndices();if(seniorLanguage()&&!readingSubject()){const list=selectedUnits(),next=list.slice();let added=0;for(const i of indices){const u=units[i],old=next.filter(x=>sameTextbookLesson(x,u));if(next.length-old.length>=24)continue;for(const x of old)next.splice(next.indexOf(x),1);next.push(chapterItem(i));added++;}window.soloSelectedUnits=next;notifySelectionList();status('已選取 '+added+' / '+indices.length+' 課，記得儲存。');applyVisibleSelectionState();return;}const path=currentPath(),bases=indices.map(i=>detailFor(units[i])),other=selectedUnits().filter(u=>!(u.path===path&&bases.some(base=>u.detail===base||String(u.detail||'').startsWith(base+'－')))),capacity=Math.max(0,24-other.length),items=indices.map(i=>chapterItem(i)).filter(Boolean).slice(0,capacity);window.soloSelectedUnits=[...other,...items];notifySelectionList();status(items.length===indices.length?'畫面中的章節已加入，按下方儲存即可。':'已加入 '+items.length+' 個章節；已達 24 個範圍上限。');applyVisibleSelectionState();}
function clearCurrentSelection(){const path=currentPath(),before=selectedUnits().length;window.soloSelectedUnits=selectedUnits().filter(u=>seniorLanguage()&&!readingSubject()?!units.some(v=>sameTextbookLesson(u,v)):u.path!==path);notifySelectionList();status(before===window.soloSelectedUnits.length?'目前科目沒有已選範圍。':'已清除目前科目的勾選範圍。');applyVisibleSelectionState();}
function display(){const host=el('cs-units');if(!host)return;syncDraftFromSelection();host.replaceChildren();const indices=visibleUnitIndices();const scoped=seniorLanguage()&&!readingSubject();host.classList.toggle('cs-senior-lessons',scoped);
indices.forEach(i=>{const u=units[i],group=document.createElement('article');group.className='cs-unit';const summary=document.createElement('label');summary.className='cs-chapter-pick';
const c=document.createElement('input');c.type='checkbox';c.className='cs-chapter';c.dataset.i=i;c.checked=draft.has('c:'+i);c.setAttribute('aria-label','選取整章：'+u.term+' '+u.unit);
c.indeterminate=!c.checked&&u.details.some((_,j)=>draft.has('t:'+i+':'+j));c.addEventListener('change',()=>setChapterSelection(i,c.checked));
const termBadge=document.createElement('span');termBadge.className='cs-card-term';termBadge.textContent=readingSubject()?'依年級':u.term==='第一學期'?'上學期':u.term==='第二學期'?'下學期':u.term;
const label=document.createElement('b');label.textContent=u.unit;summary.append(c,label,termBadge);group.append(summary);if(scoped&&term!==AUTO_TERM)termBadge.hidden=true;
if(scoped&&u.book){const ev=seniorEvidence,original=subject==='國文'?ev?.originalChinese?.includes(u.unit.replace(/^第[一二三四五六七八九十\d]+[課回]\s*/u,'').trim()):ev?.originalEnglish?.some(x=>x[0]===u.book.bookId&&x[1]===u.unit),lex=ev?.english?.find(x=>x.bookId===u.book.bookId&&x.unit===u.unit);const labels=[original?'原作':'',lex?.lexical?'字詞':'',lex?.grammar?'句型':'',ev?.contextChinese?.some(x=>x[0]===u.book.bookId&&x[1]===u.unit)?'經典背景':'',ev?.workChinese?.some(x=>x[0]===u.book.bookId&&x[1]===u.unit)?'作品背景':''].filter(Boolean);const note=document.createElement('span');note.className='cs-evidence-label';note.textContent=ev?(labels.length?labels.join('、')+'參考':'僅目次'):'依據待載入';note.dataset.hasEvidence=String(labels.length>0);group.append(note);}
if(u.book?.scopeSelectionStatus==='historical-civics-crosswalk'){
 const note=document.createElement('p');note.className='cs-note cs-source-note';note.textContent='早期課程對照 · 學年度與原檔待核';group.append(note);
}
if(u.book?.scopeSelectionStatus==='nani-filename-index'){
 const note=document.createElement('p');note.className='cs-note cs-source-note';note.textContent='第三方課名搜尋索引 · 整理考點 · 正式課本待核';group.append(note);
}
if(!scoped&&u.book?.scopeSelectionStatus==='nani-companion-index'){
 const note=document.createElement('p');note.className='cs-note cs-source-note';note.textContent=u.book.bookId==='nani-108-chinese-3'&&u.unit.startsWith('自學')?'第三方課名搜尋索引 · 正式課本待核':'南一評量目次 · 整理考點 · 正式課本待核';group.append(note);
}
if(!scoped&&['publisher-language-outline','language-index-v2'].includes(u.book?.scopeSelectionStatus)){
 const note=document.createElement('p');note.className='cs-note cs-source-note';note.textContent='出版社公開目次 · 細項為整理考點 · 學年度未標示';group.append(note);
}
if(u.book?.scopeSelectionStatus==='school-curriculum-earth-outline'){
 const note=document.createElement('p');note.className='cs-note cs-source-note';note.textContent='部定課程通用觀念 · 非出版社正式章節';group.append(note);
}
if(u.book?.scopeSelectionStatus==='publisher-companion-science'){
 const note=document.createElement('p');note.className='cs-note cs-source-note';note.textContent='出版社講義目次 · 細項為整理觀念 · 非正式課本';group.append(note);
}
if(u.book?.scopeSelectionStatus==='publisher-chapter-outline'){
 const note=document.createElement('p');note.className='cs-note cs-source-note';note.textContent='出版社章名 · 細項為整理觀念 · 學年度未標示';group.append(note);
}
if(['social-crosswalk-transcription','geography-crosswalk-transcription','civics-crosswalk-transcription','elective-social-crosswalk-transcription'].includes(u.book?.scopeSelectionStatus)){
 const note=document.createElement('p');note.className='cs-note cs-source-note';note.textContent='114學年度課程對照 · 原檔待核';group.append(note);
}
if(u.book?.scopeSelectionStatus==='grade12-crosswalk-transcription'){
 const note=document.createElement('p');note.className='cs-note cs-source-note';note.textContent='114學年度課程對照 · 原檔待核';group.append(note);
}
if(u.book?.scopeSelectionStatus==='elective-crosswalk-transcription'){
 const note=document.createElement('p');note.className='cs-note cs-source-note';note.textContent=u.book.schoolYear+'學年度課程對照 · 原檔待核';group.append(note);
}
if(u.book?.scopeSelectionStatus==='source-reviewed-crosswalk'){
 const note=document.createElement('p');note.className='cs-note cs-source-note';note.textContent='114學年度課程對照 · 原檔待核';group.append(note);
}
if(u.book?.scopeSelectionStatus==='verified-crosswalk'){
 const note=document.createElement('p');note.className='cs-note cs-source-note';note.textContent='課程對照資料 · '+u.book.schoolYear+'學年度';group.append(note);
}
const topics=document.createElement('details');topics.className='cs-topic-picker';const hint=document.createElement('summary');hint.textContent=scoped?'考點（'+u.details.length+'）':'只練部分考點（'+u.details.length+'）';topics.append(hint);
u.details.forEach((t,j)=>{const row=document.createElement('label'),box=document.createElement('input'),chapterSelected=draft.has('c:'+i);box.type='checkbox';box.className='cs-topic';box.dataset.i=i;box.dataset.j=j;box.checked=chapterSelected||draft.has('t:'+i+':'+j);box.disabled=chapterSelected&&!(seniorLanguage()&&u.book&&!readingSubject());box.addEventListener('change',()=>setTopicSelection(i,j,box.checked));
const name=document.createElement('span');name.textContent=t;row.append(box,name);topics.append(row);});if(u.details.length)group.append(topics);host.append(group);});
el('cs-all').disabled=!indices.length;updateDraft();
if(!indices.length){const empty=document.createElement('div');empty.className='cs-search-empty';const text=document.createElement('p');text.textContent=units.length?'沒有符合的章節，試試其他關鍵字或學期。':'這個科目尚無章節目錄，可自行輸入範圍。';const button=document.createElement('button');button.type='button';button.textContent='自行輸入範圍';button.onclick=()=>window.openCustomCurriculumRange?.(el('cs-search').value.trim());empty.append(text,button);host.append(empty);}
status(readingSubject()?(seniorLanguage()?'閱讀理解練習不限定課本。段考複習請選出版社。':'國文與英文只需選年級，閱讀文章與三題題組，不限出版社、冊次或章節。'):indices.length?(scoped?'共 '+indices.length+' 課 · 勾選課名或展開考點。':'顯示 '+indices.length+' 章，點章名可選取整章。'):'未找到符合的章節。');}
async function loadCatalogue(g,s){
 const file='curriculum-data/'+encodeURIComponent(g)+'/'+encodeURIComponent(s)+'.json?v=20261126-curriculum-v3';
 if(!memo.has(file))memo.set(file,fetch('/'+file).then(r=>{if(!r.ok)throw Error(r.status);return r.json();}).then(async base=>{
   if(g==='高中三年級'&&['物理','化學'].includes(s)){
     const source=await loadCatalogue('高中二年級',s);
     const shared=source.books.filter(b=>b.publisher&&b.courseType==='elective'&&b.schedulePolicy==='school-defined'&&window.CurriculumRangeRules.selectableBook(b));
     return {...base,books:[...base.books,...shared.filter(b=>!base.books.some(x=>x.bookId===b.bookId))]};
   }
   const required=g==='高中一年級'&&['數學','物理','化學','生物','地球科學'].includes(s);
   const elective=['高中二年級','高中三年級'].includes(g)&&['生物','地球科學'].includes(s);
   const seniorMath=g==='高中三年級'&&['數學甲','數學乙'].includes(s);
   const social=['高中一年級','高中二年級'].includes(g)&&s==='歷史';
   const geography=['高中一年級','高中二年級'].includes(g)&&s==='地理';
   const civics=['高中一年級','高中二年級'].includes(g)&&s==='公民';
   const electiveSocial=g==='高中三年級'&&['歷史','地理','公民'].includes(s);
   const language=['高中一年級','高中二年級','高中三年級'].includes(g)&&['國文','英文'].includes(s);
   if(!required&&!elective&&!seniorMath&&!social&&!geography&&!civics&&!electiveSocial&&!language)return base;
   const supplementFile=required?'curriculum-supplements/grade10.json?v=20261126-batch5':seniorMath?'curriculum-supplements/grade12-math.json?v=20261126-batch7':social?'curriculum-supplements/history.json?v=20261126-batch8a':geography?'curriculum-supplements/geography.json?v=20261126-batch8b':civics?'curriculum-supplements/civics.json?v=20261126-batch12':electiveSocial?'curriculum-supplements/elective-social.json?v=20261126-batch8d':language?'curriculum-supplements/language.json?v=20261126-batch9f':'curriculum-supplements/elective-science.json?v=20261126-batch14';
   if(!memo.has(supplementFile))memo.set(supplementFile,fetch('/'+supplementFile).then(r=>{if(!r.ok)throw Error(r.status);return r.json();}).catch(e=>{memo.delete(supplementFile);throw e;}));
   const supplemental=await memo.get(supplementFile);
   let additional=[];
   if(language&&s==='國文'){
     const p='curriculum-supplements/nani-chinese.json?v=20261126-batch13';
     if(!memo.has(p))memo.set(p,fetch('/'+p).then(r=>{if(!r.ok)throw Error(r.status);return r.json();}).catch(e=>{memo.delete(p);throw e;}));
     additional=(await memo.get(p)).books.filter(b=>b.grade===g&&b.subject===s);
   }
   return {...base,books:[...base.books,...additional,...supplemental.books.filter(b=>b.subject===s&&(required||seniorMath||social||geography||civics||electiveSocial||language?b.grade===g:b.eligibleGrades?.includes(g))).map(b=>({...b,grade:g}))]};
 }).catch(e=>{memo.delete(file);throw e;}));
 return memo.get(file);
}
const editionKey=b=>b.schoolYear?b.edition+' · '+b.schoolYear+'學年度':b.edition;
const selectableBook=window.CurriculumRangeRules.selectableBook;
function catalogOptions(){
 const node=el('cs-edition'),books=catalogue?.books||[],versions=[...new Set(books.map(editionKey))];
 edition=choices('cs-edition',[AUTO_EDITION,...versions],edition,'選版本');
 if(seniorLanguage()){const option=[...node.options].find(o=>o.value===AUTO_EDITION);if(option)option.textContent='閱讀理解（不限教材）';}
 for(const option of node.options){
  if(!option.value||option.value===AUTO_EDITION)continue;
  const records=books.filter(b=>editionKey(b)===option.value),available=records.some(selectableBook);
  option.disabled=!available;
  if(!available)option.textContent+='（待開放）';
  else if(records.every(b=>b.verificationStatus==='unverified'))option.textContent+='（既有整理）';
  else if(records.every(b=>b.scopeSelectionStatus==='school-curriculum-earth-outline'))option.textContent+='（學校公開課程・整理觀念）';
  else if(records.every(b=>b.scopeSelectionStatus==='publisher-companion-science'))option.textContent+='（講義・整理觀念）';
  else if(records.every(b=>b.scopeSelectionStatus==='publisher-chapter-outline'))option.textContent+='（章名・整理觀念）';
  else if(records.every(b=>['social-crosswalk-transcription','geography-crosswalk-transcription','civics-crosswalk-transcription','elective-social-crosswalk-transcription'].includes(b.scopeSelectionStatus)))option.textContent+='（課程對照・原檔待核）';
  else if(records.every(b=>b.scopeSelectionStatus==='grade12-crosswalk-transcription'))option.textContent+='（課程對照・原檔待核）';
  else if(records.every(b=>b.scopeSelectionStatus==='elective-crosswalk-transcription'))option.textContent+='（課程對照・原檔待核）';
  else if(records.every(b=>b.scopeSelectionStatus==='source-reviewed-crosswalk'))option.textContent+='（課程對照・原檔待核）';
  else if(records.every(b=>b.scopeSelectionStatus==='verified-crosswalk'))option.textContent+='（課程對照）';
  else if(records.some(b=>b.scopeSelectionStatus==='verified-crosswalk'))option.textContent+='（含課程對照）';
  else if(records.every(b=>b.scopeSelectionStatus==='historical-civics-crosswalk'))option.textContent+='（早期課程對照・年份未標示）';
  else if(records.every(b=>b.scopeSelectionStatus==='nani-filename-index'))option.textContent+='（第三方課名索引・正式版待核）';
  else if(records.every(b=>b.scopeSelectionStatus==='nani-companion-index'))option.textContent+='（評量目次・整理考點）';
  else if(records.every(b=>['publisher-language-outline','language-index-v2'].includes(b.scopeSelectionStatus)))option.textContent+='（公開目次・整理考點）';
  else if(records.every(b=>b.schoolYear==null)&&records.some(b=>b.scopeSelectionStatus==='verified-toc'))option.textContent+='（學年度未標示）';
 }
 if(node.selectedOptions[0]?.disabled){edition=AUTO_EDITION;node.value=edition;}
 const available=books.filter(b=>(edition===AUTO_EDITION?b.legacyVisible:editionKey(b)===edition)&&selectableBook(b));
 term=choices('cs-term',[AUTO_TERM,...new Set(available.map(b=>b.term))],term,'選學期／冊次');
 for(const option of el('cs-term').options){
  if(option.value===AUTO_TERM&&edition!==AUTO_EDITION)option.textContent='全部冊次（自行勾選）';
  else {const book=available.find(b=>b.term===option.value);if(book?.bookLabel)option.textContent=book.term+' · '+book.bookLabel;}
 }
 return available;
}
async function render(){if(!init())return;const n=++serial;draft.clear();el('cs-grade').value=grade;subject=choices('cs-subject',subjectOptions(grade),subject,'選科目');units=[];el('cs-units').replaceChildren();el('cs-units').setAttribute('aria-busy','true');el('cs-all').disabled=true;el('cs-edition').disabled=true;el('cs-term').disabled=true;
 const isReading=!!readingSubject()&&!seniorLanguage();
 for(const field of el('cs-scope').querySelectorAll('.cs-catalog-field,.cs-search-field')){field.hidden=isReading;field.style.display=isReading?'none':'';}
 el('cs-all').textContent=isReading?'選取閱讀理解':'選取畫面章節';
 if(isReading){term=AUTO_TERM;edition=AUTO_EDITION;catalogue=null;units=[{unit:'閱讀理解',term:'',details:[]}];el('cs-units').setAttribute('aria-busy','false');display();window.dispatchEvent(new CustomEvent('curriculum:options-ready',{detail:{grade,subject,term,edition,available:1}}));return;}
 status('正在載入教材章節…');try{
 const loaded=await loadCatalogue(grade,subject);if(n!==serial)return;catalogue=loaded;
 if(seniorLanguage()){const key='curriculum-supplements/senior-language-evidence-status.json?v='+window.QAReadingScope.TEXTBOOK_VERSION;if(!memo.has(key))memo.set(key,fetch('/'+key).then(r=>{if(!r.ok)throw Error(r.status);return r.json();}).catch(()=>{memo.delete(key);return null;}));const evidence=await memo.get(key);if(n!==serial)return;seniorEvidence=evidence;}
 const available=catalogOptions();
 if(seniorLanguage()&&edition===AUTO_EDITION){term=AUTO_TERM;el('cs-term').value=AUTO_TERM;el('cs-term').disabled=true;el('cs-all').textContent='選取閱讀理解';units=[{unit:'閱讀理解',term:'',details:[]}];}
 else units=available.filter(b=>term===AUTO_TERM||b.term===term).flatMap(book=>book.units.map(u=>({...u,term:book.term,book})));
 // Legacy English grammar/themes are multiple catalog records; each remains an outline.
 el('cs-units').setAttribute('aria-busy','false');display();
 window.dispatchEvent(new CustomEvent('curriculum:options-ready',{detail:{grade,subject,term,edition,available:units.length}}));
 }catch(e){if(n!==serial)return;catalogue=null;el('cs-units').setAttribute('aria-busy','false');display();status('章節讀取失敗，請切換科目重試，或自行輸入範圍。');window.dispatchEvent(new CustomEvent('curriculum:options-ready',{detail:{grade,subject,term,edition,available:0,error:true}}));console.error('[Curriculum]',e);}}
function addList(items){const existing=selectedUnits(),keys=new Set(existing.map(itemKey));let added=0;
for(const item of items){const k=itemKey(item);if(keys.has(k))continue;if(existing.length>=24)break;existing.push(item);keys.add(k);added++;}
window.soloSelectedUnits=existing;notifySelectionList();status(added?'已加入 '+added+' 個範圍，請按「儲存出題範圍」。':'已存在，或達 24 個上限。');applyVisibleSelectionState();}
function addChecked(){applyVisibleSelectionState();status('章節與考點在勾選時就會自動加入，不需要再按「加入」。');}
function addFocusedCustom(value){if(window.QAReadingScope.seniorLanguage(subject,grade))return{ok:false,message:'高一、高二國英文請選擇已建立的教材版本與考點，或選不限教材的閱讀理解。'};if(readingSubject())return{ok:false,message:'國文及英文依年級閱讀，不需要自訂課本章節。'};const parsed=window.CurriculumRangeRules.parseChapters(value);
if(!parsed.ok)return parsed;
if(!grades.includes(grade)||!subjectOptions(grade).includes(subject))return{ok:false,message:'請先選擇有效的年級與科目。'};
const path=[canonicalSubject(),grade,'自訂',subject].join('/');
const items=parsed.details.map(detail=>({path,detail,sub_topics:[]}));
const result=window.CurriculumRangeRules.mergeSelection(selectedUnits(),items);
if(!result.ok)return result;
if(!result.added)return{ok:false,message:'這些自訂範圍已在修習卷內。'};
window.soloSelectedUnits=result.units;notifySelectionList();
return{ok:true,added:result.added,message:'已加入 '+result.added+' 個自訂範圍，請儲存出題範圍。'};}
function organizeSelected(){const result=window.CurriculumRangeRules.organizeSelection(selectedUnits());
if(!result.ok)return result;
window.soloSelectedUnits=result.units;notifySelectionList();
return{ok:true,message:result.changed?'已重新整理：拆開 '+result.split+' 項自訂範圍，移除 '+result.duplicates+' 項重複。請儲存出題範圍。':'清單已整理，沒有待拆分或重複的項目。'};}
function importSelection(value){const parsed=window.CurriculumRangeRules.readSharedSelection(value);
if(!parsed.ok)return parsed;
const result=window.CurriculumRangeRules.mergeSelection(selectedUnits(),parsed.units);
if(!result.ok)return result;
window.soloSelectedUnits=result.units;
const mode=el('set-source-mode');if(mode){mode.value='focused';window.toggleSourceMode?.();mode.dispatchEvent(new Event('change',{bubbles:true}));}
notifySelectionList();
return{ok:true,message:result.added?'已匯入 '+result.added+' 個範圍，請儲存出題範圍。':'分享內容已在清單內，沒有重複加入。'};}
function displayUnits(){return el('set-source-mode')?.value==='focused'?selectedUnits():[];}
function removeSelectedAt(i){if(!Number.isInteger(i)||i<0||i>=displayUnits().length)return;window.soloSelectedUnits.splice(i,1);notifySelectionList();applyVisibleSelectionState();}
function showList(){const host=el('solo-selected-units-list');if(!host)return;host.replaceChildren();const items=displayUnits();const p=document.createElement('p');p.className='cs-note cs-cart-count';p.textContent='已選 '+items.length+' / 24 項';host.append(p);items.forEach((u,i)=>{const row=document.createElement('div');row.className='cs-unit cs-selected-row';const label=document.createElement('div');label.className='cs-selected-copy';const title=document.createElement('strong');title.textContent=String(u.detail||'全部').replace(/^第一學期 · |^第二學期 · /,'');const meta=document.createElement('small'),parts=String(u.path||'').split('/');meta.textContent=[parts[1],/^數學[AB甲乙]$/.test(parts.at(-1))?parts.at(-1):parts[0],u.curriculum?.edition,u.curriculum?.term||(!u.curriculum&&parts[2]&&parts[2]!=='自訂'?parts[2]:'')].filter(Boolean).join(' · ');label.append(title,meta);if(window.QAReadingScope.isSeniorTextbookUnit(u)){const points=document.createElement('details');points.className='cs-selected-points';const s=document.createElement('summary');s.textContent=u.sub_topics.length+' 項考點';points.append(s);const list=document.createElement('ul');for(const t of u.sub_topics){const li=document.createElement('li');li.textContent=t;list.append(li);}points.append(list);label.append(points);}const del=document.createElement('button');del.type='button';del.textContent='移除';del.setAttribute('aria-label','移除 '+title.textContent);del.onclick=()=>removeSelectedAt(i);row.append(label,del);host.append(row);});applyVisibleSelectionState();}
window.renderSoloUnitSelectors=async()=>{const x=el('set-level')?.value;if(!el('cs-scope')){if(grades.includes(x))grade=x;else if(x==='國小中年級')grade='國小三年級';else if(x==='國小高年級')grade='國小五年級';else if(x==='高中職')grade='高中一年級';}await render();};
window.getCurriculumTermFilter=()=>termFilter;
window.filterCurriculumTerm=value=>{termFilter=['第一學期','第二學期'].includes(value)?value:'all';display();};
window.restoreCurriculumContext=()=>{
 const saved=selectedUnits().at(-1),parts=String(saved?.path||'').split('/');
 const junior=/([七八九])年級/.exec(saved?.path||'');
 const fromSelection=parts.find(p=>grades.includes(p))||(junior?grades[6+['七','八','九'].indexOf(junior[1])]:null);
 const profile=el('set-level')?.value,aliases={'國小中年級':'國小三年級','國小高年級':'國小五年級','高中職':'高中一年級'};
 grade=fromSelection||(grades.includes(profile)?profile:aliases[profile])||grade;
 const available=subjectOptions(grade),savedSubject=[...parts].reverse().find(p=>available.includes(p))||(parts[0]==='國文'&&grade.startsWith('國小')?'國語':parts[0]);
 subject=available.includes(savedSubject)?savedSubject:available.includes(subject)?subject:available[0];
 edition=saved?.curriculum?.schoolYear?saved.curriculum.edition+' · '+saved.curriculum.schoolYear+'學年度':saved?.curriculum?.edition||AUTO_EDITION;term=saved?.curriculum?.term||AUTO_TERM;resetFilters();void render();
};
window.addCurrentUnitToSelection=addChecked;window.renderSelectedUnitsList=showList;
window.addCustomCurriculumRange=addFocusedCustom;
window.organizeCustomCurriculumRanges=organizeSelected;
window.shareCustomCurriculumRanges=()=>window.CurriculumRangeRules.shareSelection(displayUnits());
window.importCustomCurriculumRanges=importSelection;
window.removeSelectedUnit=i=>removeSelectedAt(Number(i));
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>void render(),{once:true});else void render();
})();
