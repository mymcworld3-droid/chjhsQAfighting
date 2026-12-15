'use strict';
// Existing catalogue entries are scope guidance, NOT verified full textbook text.
const VERSION='focused-language-outline-v1';
const PublicEvidence=require('./focused-language-evidence.cjs');
const EnglishEvidence=require('./focused-english-evidence.cjs');
const OriginalTheme=require('./focused-english-original-theme.cjs');
const ChineseSupplement=require('./focused-chinese-supplements.cjs');
const ChineseLexical=require('./focused-chinese-lexical.cjs');
const TRACKS=['lesson-outline','application',...ChineseSupplement.TRACKS];
const scopeId=s=>/^[a-f0-9]{24}$/.test(String(s||''));
const validId=s=>/^[a-zA-Z0-9_-]{8,80}$/.test(String(s||''));
function describe(scope,Catalog){
  if(!['國文','國語','英文'].includes(scope?.subject))return null;
  const subject=scope.subject==='國語'?'國文':scope.subject;
  if(!scope.curriculum)return {subject,basis:'scope-only',lesson:'',selected:[],balanced:false};
  const book=Catalog.validateScope(scope,scope.subject,scope.level);
  if(!book)return {subject,basis:'scope-only',lesson:'',selected:[],balanced:false};
  const selected=scope.sub_topics||[];
  const matches=book.units.filter(u=>selected.every(s=>u.details.includes(s)));
  const detail=String(scope.detail||scope.topic||'');
  const named=matches.filter(u=>[u.unit,...(book.term?[book.term+' · '+u.unit]:[])].some(title=>detail===title||selected.some(s=>detail===(title+'－'+s).slice(0,100))));
  // Older unlabelled scopes may use a unique facet; a named senior textbook
  // scope must agree with the actual lesson, not just a repeated facet label.
  const strict=['高中一年級','高中二年級'].includes(scope.level)&&!!book.term;
  const unit=named.length===1?named[0]:!strict&&matches.length===1?matches[0]:null;
  if(!unit)return {subject,basis:'scope-only',lesson:'',selected:[],balanced:false};
  // Do not impose a lesson quota on grammar-only or generic review selections.
  const lessonLike=/^(?:L\s*\d+|Lesson\s+\d+|Unit\s+\d+|第[一二三四五六七八九十\d]+課|課文[:：])/i.test(unit.unit)||
    selected.some(s=>/^(?:課文[:：]|L\d+\s|Lesson\s+\d+)/i.test(s));
  const hasLessonPoint=selected.some(s=>/(課文|主題|字彙|單字|片語|搭配|語境)/.test(s));
  const evidence=PublicEvidence.lookup({subject,level:scope.level,bookId:book.bookId,unit:unit.unit});
  const classicalContext=PublicEvidence.lookupContext({subject,level:scope.level,bookId:book.bookId,unit:unit.unit});
  const englishEvidence=EnglishEvidence.lookup({subject,level:scope.level,bookId:book.bookId,unit:unit.unit,selected});
  const originalTheme=OriginalTheme.lookup({subject,level:scope.level,bookId:book.bookId,unit:unit.unit,selected});
  const chineseSupplement=ChineseSupplement.lookup({subject,level:scope.level,bookId:book.bookId,unit:unit.unit,selected,preferLessonWords:true,includeAllWords:true});
  return {subject,basis:'catalog-outline',...(chineseSupplement?{chineseSupplement}:{}),...(originalTheme?{originalTheme}:{}),bookId:book.bookId,edition:book.edition,lesson:unit.unit,...(evidence?{publicOriginal:evidence}:{}),...(englishEvidence?{englishEvidence}:{}),...(classicalContext?{classicalContext}:{}),
    selected:selected.map(name=>{const c=unit.concepts?.find(x=>x.name===name);return {name,allowed:(c?.allowedContent||[]).slice(0,8),excluded:(c?.excludedContent||[]).slice(0,8)};}),
    balanced:subject==='英文'&&lessonLike&&hasLessonPoint};
}
function normalize(items,id,limit){
  if(!scopeId(id))return [];
  const out=[],seen=new Set();
  for(const x of (Array.isArray(items)?items:[]).slice(-80).reverse()){
    if(x?.scopeId!==id||!validId(x.id)||!TRACKS.includes(x.track)||seen.has(x.id))continue;
    seen.add(x.id);out.unshift({id:x.id,track:x.track});if(out.length>=limit)break;
  }
  return out;
}
function selectTrack({scope,presented,pending,slot=0,enabled=true}={}){
  if(!enabled||!scope)return '';
  if(scope.subject==='國文'){
    const past=normalize(presented,scope.scopeId,20).filter(x=>ChineseSupplement.TRACKS.includes(x.track)),seen=new Set(past.map(x=>x.id));
    const waiting=normalize(pending,scope.scopeId,10).filter(x=>ChineseSupplement.TRACKS.includes(x.track)&&!seen.has(x.id));
    const offset=Number.isInteger(slot)&&slot>=0&&slot<3?slot:0;
    return ChineseSupplement.select(scope,[...past,...waiting],offset);
  }
  if(!scope.balanced)return '';
  const past=normalize(presented,scope.scopeId,20),seen=new Set(past.map(x=>x.id));
  const waiting=normalize(pending,scope.scopeId,10).filter(x=>!seen.has(x.id));
  let lesson=0,application=0;
  for(const x of [...past,...waiting]){if(x.track==='lesson-outline')lesson++;else if(x.track==='application')application++;}
  // Slots are bounded scheduling hints; concurrent requests with the same
  // snapshot reserve alternating intentions, without claiming an exact quota.
  const offset=Number.isInteger(slot)&&slot>=0&&slot<3?slot:0;
  let choice='';
  for(let i=0;i<=offset;i++){
    choice=lesson<=application?'lesson-outline':'application';
    if(choice==='lesson-outline')lesson++;else application++;
  }
  return choice;
}
function instruction(context,track=''){
  if(!context)return '';
  const projected={...context};delete projected.chineseSupplement;delete projected.chineseLexical;if(track==='lesson-outline')delete projected.originalTheme;
  const supplement=ChineseSupplement.project(context.chineseSupplement,track);if(supplement)projected.chineseSupplement=supplement;
  const base=['[指定語文教材依據]',JSON.stringify(projected),
    '以上僅為已選範圍與既有教材索引資料，不是完整課文、正式單字表、片語表、指定文法表或原始注釋。只使用已明示的資料，不可假造教材原句、情節、字詞出處或版本事實。使用自編材料時須清楚標示，不得冒充課文。不可因缺資料擴張學生所選細項。'];
  if(context.publicOriginal)base.push('另附公版原作參考（非出版社課本版本、注釋或單字表）。只可使用 publicOriginal 明列的摘句及事實，或本題 chineseSupplement.dictionary 明列且有 textSource 的公版摘句；引用原作須逐字符合摘句，題幹提供作答所需摘句。組合選文的 components 必須各自對應作者、原作及摘句，不得交叉歸屬。variantNote 記錄異文，未核實出版社版本時不得以異文差異作唯一判分依據。其餘以自足自編素材呈現。不得聲稱已核對課本改寫或官方詞表。英文 vocabulary 是原作相關補充詞彙，不是正式課本單字表；僅在已選字彙或語用細項適用，不能擴大學習範圍。');
  if(context.publicOriginal?.lexicalNotes)base.push('lexicalNotes 為以所列原作摘句自編的字義、句法解析，不是出版社注釋。僅於所選字詞或句法考點相符時使用，題幹須提供對應摘句。translation 是依摘句自編的參考譯意，focus 是練習分類；譯意相同的其他表達不得僅因用字不同判錯。');
  if(context.classicalContext)base.push('classicalContext 僅為文體、經典背景或公開作品背景，未核實教材選文。只可使用明列的通用考點、作品事實與自足自編素材，不得假造課文、作者原話或指定篇目。');
  if(context.classicalContext?.evidenceBasis)base.push('evidenceBasis 表示背景資料的來源層級。publisher-metadata 或 work-metadata 只核對題名、作者或目錄分類；indirect-index 或 legacy-unverified 代表間接索引或篇目及背景未確認，只能用自編材料，不得把候選作者、篇目、情節、譯本當作已核實教材，其 notes 中的自編考點不是原文事實；publisher-description、educational-work-context、academic-work-context、partial-work-context 或 original-collection-context 也不等於教材全文。沒有明示的具體事實或引文，不得以記憶補造；自編題幹須包含全部必要資訊。');
  if(context.subject==='國文')base.push('若有指定課文，題目須實質連結已列的課名、文體、主題、字詞或觀念，不得僅用無關自編閱讀取代。若索引沒有可確認原文，不能問須靠未提供原文才能作答的問題；可使用上述公版原作已提供摘句（若有），或自足原創例句及相關主題，清楚說明依據。');
  if(context.englishEvidence){base.push('englishEvidence 是同冊同課名公開學習資源核對的部分常用字詞與教師句型參考，不是完整或最新版出版社詞表；originalPractice 是自編練習方向。不可引用來源例句、課文或現代講義。僅在指定主要觀念及細項相符時使用。若本次為課程相關字彙練習且 words/phrases 可用，優先以其中至少一個實質考點設計新語境；文法練習僅以 grammar 欄已提供的教師參考句型作為分課參考（若 verificationMethod 為公開搜尋索引交叉佐證，不能宣稱已直接讀取教師講義或核實出版社指定文法；originalPractice 是自編例句與解析），不將詞彙延伸方向冒稱指定文法。未列字詞不得聲稱是已核對課本單字。');}
  if(context.originalTheme&&track!=='lesson-outline')base.push('originalTheme 是依課名自編的應用字詞與文法方向，只在已選細項相符時使用；不是指定詞表或句型，不能視為教材核實證據。');
  if(context.subject==='國文'&&ChineseSupplement.guide(track))base.push(ChineseSupplement.guide(track));
  if(supplement?.dictionary?.some(w=>w.evidenceTier==='public-original-excerpt'))base.push('本題可選指定課文公版原句、課文相關詞彙或已綁定的主題延伸詞，優先考近期未使用的詞。若字詞資料的 quote 不在 publicOriginal.excerpts，仍可引用該字詞資料中經另行核對的 quote，不得延伸引用未提供的段落。若選擇 evidenceTier 為 public-original-excerpt 的詞，題幹須標明「公版原作」及 title；字音完整引用 quote 並標示考查字，字形只以單一空格替代 quote 中的 word，保留其餘文字及標點。不得宣稱是已核實的出版社原句或注釋。');
  if(supplement?.dictionary?.some(w=>w.referenceKind==='modern-lesson-vocabulary'))base.push('現代文 referenceKind 詞條僅可用自編語境，標示「課文相關詞彙」與 title，不得引用或重建課文原句，不得標示公版原作。考查字音依 sound 及指定干擾音。');
  if(track==='chinese-core'&&context.chineseLexical)base.push(ChineseLexical.instruction(context.chineseLexical));
  if(track==='lesson-outline')base.push('本題為課程索引相關練習：正解須實質考查上述已明示的課程主題、字彙搭配、片語或句型考點；不能只在題幹貼課名、加入不相關主題背景或宣稱未核實的教材詞表。仍保留指定主要觀念與選定範圍。');
  if(track==='application')base.push('本題為範圍內語言遷移練習：以新的自然語境、詞義辨析、文法或應用測驗指定學習目的，不依賴未提供課文原文或指定詞表；不是超出選定細項的自由出題。');
  return '\n'+base.join('\n');
}
function reviewInstruction(context,track){
  if(!context)return '';
  return instruction(context,track)+'\n獨立審核：核對實際考查內容，而非只看課名或模型聲稱的相關性；未提供的教材原文、原始單字表、作者觀點、指定句型不得被視為已確認。如果依賴這類未提供資料、偏離已選細項、只貼課名或題意不自足，approved=false。';
}
function attach(meta,track){
  if(!meta||!TRACKS.includes(track))return meta;
  return {...meta,languageTrack:track,languagePolicyVersion:VERSION};
}
function supplyVersion(context){return VERSION+(context?.publicOriginal?':'+context.publicOriginal.revision:'')+(context?.englishEvidence?':'+context.englishEvidence.revision:'')+(context?.classicalContext?':'+context.classicalContext.revision+':context':'')+(context?.originalTheme?':'+context.originalTheme.revision:'')+(context?.chineseSupplement?':'+context.chineseSupplement.revision:'');}
module.exports={VERSION,TRACKS,candidateIssue:(raw,scope,track)=>ChineseSupplement.candidateIssue(raw,scope,track)||ChineseLexical.candidateIssue(raw,scope?.chineseLexical,track),lexicalLookup:ChineseLexical.lookup,compatibleChineseTargets:ChineseSupplement.compatibleTargets,supplyVersion,describe,normalize,selectTrack,instruction,reviewInstruction,attach};
