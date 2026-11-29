'use strict';
// Discovery-only lexical screening; never a human approval or a scope proof.
// Raw public section text stays in memory; only bounded hashes/locators leave.
const {createHash}=require('node:crypto');
const hash=s=>createHash('sha256').update(s).digest('hex');
const rules=Object.freeze({
  'plane-dot-zh':{core:/內積|内积|數量積|数量积|點積|点积|垂直|夾角|夹角|投影/u,positive:/平面|二維|二维|二元|兩個坐標|两个坐标|[（(]\s*[-\w數数]+\s*[,，]\s*[-\w數数]+\s*[）)]/u,deny:/三維|三维|空間向量|空间向量|高維|高维|叉積|叉积|外積|外积|線性代數|线性代数|微積分|微积分/u},
  'gravity-zh':{core:/萬有引力|万有引力|重力加速度|克[卜普]勒|開普勒|开普勒|公[轉转]周期|公[轉转]週期/u,positive:/行星|[恆恒]星|地球|[衛卫]星|太陽|太阳|質量|质量/u,deny:/變軌|变轨|霍曼|相[對对][論论]|微[積积]分|逃逸|雙曲|双曲|拉格朗日/u},
  'kinetics-en':{core:/rate (?:law|equation|constant|of reaction)|reaction (?:rate|order)|order of (?:the )?reaction|initial rate/i,positive:/concentrat|reactant|reaction|experiment/i,deny:/integrated rate|differential equation|calculus|Arrhenius|Michaelis|enzyme|steady.state|activation energy|half.life|logarithm|\bln\b/i},
  'kinetics-zh':{core:/反[應应]速率|速率[式方程]|反[應应][級级]數|反[應应][級级]数|初速率|速率常[數数]/u,positive:/濃度|浓度|反[應应]物|實驗|实验/u,deny:/積分速率|积分速率|微分方程|阿瑞尼士|阿伦尼乌斯|酵素|酶|活化能|半衰期|對數|对数/u}
});
const task=/[?？]|求(?:出|得|其|下列|此|該|该|[a-zA-Z])|[計计]算|[判证證]明|推[導导]|解[釋释]|[試试]求|何者|多少|[選选]出|\b(?:calculate|determine|find|explain|derive|what|which|how|show|state)\b/iu;
const exampleHeading=/例[題题]|範例|示例|[習习][題题]|[練练][習习]|examples?|exercises?|practice questions?|problems?/iu;
const label=/^\s*(?:'{2,3})?(?:(?:相關|相关)?例[題题]|範例|示例|[習习][題题]|[練练][習习]|(?:worked\s+)?example|exercise|question|problem)\s*([0-9一二三四五六七八九十]{0,4})\s*(?:'{2,3})?\s*[:：.、)]?\s*/iu;
const numbering=/^\s*(?:#(?![#*:;])\s*|[0-9]{1,3}[.、)]\s+)/u;
const solution=/\b(?:answer|solution|worked solution)\s*[:：]|(?:[參参]考答案|答案|解析|解答|[詳详]解|解)\s*[:：]/iu;
const external=/\[\[(?:file|image|文件|檔案|档案|图像|圖像):|<gallery|<ref\b|\b(?:figure|diagram|graph|table)\s+(?:above|below|shown|[0-9])|如[圖图]|下[圖图]|上[圖图]|附[圖图]|[圖图]中|下表|上表|\{\{|https?:\/\//iu;
function screen(key,text){
  const r=rules[key];if(!r||typeof text!=='string'||text.length>1800)return 'unsupported';
  if(external.test(text))return 'external-or-complex-material';
  if(r.deny.test(text))return 'out-of-scope-signal';
  if(!r.core.test(text)||!r.positive.test(text))return 'insufficient-concept-evidence';
  if(text.trim().length<12||!task.test(text))return 'incomplete-task-signal';
  return 'candidate';
}
function extractCandidates(key,raw,heading=''){
  if(!rules[key]||typeof raw!=='string'||raw.length>100000)return [];
  const lines=raw.split(/\r?\n/),out=[];
  let inExercise=exampleHeading.test(heading);
  for(let i=0;i<lines.length&&out.length<12;i++){
    const line=lines[i];const h=/^\s*={2,6}\s*(.*?)\s*={2,6}\s*$/.exec(line);
    if(h){inExercise=exampleHeading.test(h[1]);continue;}
    const explicit=label.exec(line),numbered=inExercise&&numbering.exec(line);
    if(!explicit&&!numbered)continue;
    let stem=line.slice((explicit||numbered)[0].length).trim();
    // Handle marker-only or short title with a following line, but never
    // merge arbitrary adjacent questions or solution sections.
    if(stem.length<12&&i+1<lines.length){
      const next=lines[i+1].trim();
      if(next&&!label.test(next)&&!numbering.test(next)&&!/^=/.test(next)&&!solution.test(next))stem=(stem+' '+next).trim();
    }
    const stop=stem.search(solution);if(stop>=0)stem=stem.slice(0,stop).trim();
    const status=screen(key,stem);
    if(status!=='candidate')continue;
    out.push(Object.freeze({locator:'line:'+String(i+1),questionHash:hash(stem),characterCount:stem.length,
      scopeStatus:'candidate-unverified',humanProvenanceStatus:'unverified',rightsStatus:'unknown',approved:false}));
  }
  return out;
}
// Only call with evidence from a trusted, human-reviewed server registry.
// This verifies binding/required fields, not the truth of the human signature.
function verifyEvidence(candidate,evidence){
  if(!candidate||!evidence||typeof candidate!=='object'||typeof evidence!=='object')return false;
  if(!['plane-dot-zh','gravity-zh','kinetics-en','kinetics-zh'].includes(candidate.key))return false;
  if(!['zh.wikibooks.org','en.wikibooks.org'].includes(candidate.host)||!Number.isSafeInteger(candidate.pageId)||candidate.pageId<1||!Number.isSafeInteger(candidate.revisionId)||candidate.revisionId<1||!/^line:[1-9]\d{0,5}$/.test(candidate.locator)||!/^[a-f0-9]{64}$/.test(candidate.questionHash)||!/^[a-f0-9]{64}$/.test(candidate.sectionHash)||!/^[1-9]\d{0,3}$/.test(candidate.section))return false;
  for(const k of ['key','host','pageId','revisionId','section','sectionHash','locator','questionHash'])if(candidate[k]!==evidence[k])return false;
  const source='https://'+candidate.host+'/?oldid='+candidate.revisionId;
  if(evidence.sourceURL!==source||candidate.sourceURL!==source||evidence.status!=='approved'||evidence.method!=='human-original-source-comparison'||evidence.authorship!=='human-original'||evidence.scopeVerified!==true||evidence.originalTextMatched!==true||evidence.answerVerified!==true||evidence.rightsVerified!==true||evidence.allowAnalysis!==true||evidence.allowGeneration!==true||evidence.allowSharedReuse!==true||evidence.revoked!==false||evidence.thirdPartyChecked!==true||evidence.attributionReady!==true)return false;
  if(!['CC-BY-SA-4.0','CC-BY-4.0','CC0-1.0','explicit-permission','public-domain'].includes(evidence.license))return false;
  if(evidence.license==='CC-BY-SA-4.0'&&evidence.shareAlikePlanVerified!==true)return false;
  if(!['reviewer','reviewEvidence','rightsEvidence','authorOrInstitution','attribution'].every(k=>typeof evidence[k]==='string'&&evidence[k].trim().length>0&&evidence[k].length<=2000))return false;
  return typeof evidence.reviewedAt==='string'&&Number.isFinite(Date.parse(evidence.reviewedAt));
}
module.exports={screen,extractCandidates,verifyEvidence};
