'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const source=fs.readFileSync(path.join(__dirname,'../public/cultivation/manual-hero-view.js'),'utf8');
const strip=s=>s.replace(/^import\s+.*;\s*$/gm,'')
  .replaceAll('export function ','function ');
const auxiliary=['manual-visual-progression.js','manual-anticipation.js','manual-skill-detail-view.js']
  .map(name=>strip(fs.readFileSync(path.join(__dirname,'../public/cultivation',name),'utf8')));
const resource=fs.readFileSync(path.join(__dirname,'../public/cultivation/spirit-stone-ui.js'),'utf8');
const stoneCostMarkup=vm.runInNewContext(resource.replace(/^export /gm,'')+'\nstoneCostMarkup');
const render=vm.runInNewContext([...auxiliary,strip(source),'renderManualHero'].join('\n'),
  {...require('./helpers/presentations.cjs'),stoneCostMarkup,QAManuals:require('../public/cultivation/manual-rules.js')}, {filename:'manual-hero-view.js'});
const esc=value=>String(value).replace(/[&<>"']/g,c=>({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
})[c]);
const helpers={
  esc,
  label:school=>school==='sword'?'劍修':'體修',
  bookArt:id=>'/assets/books/'+id+'.png',
  skillArt:skill=>'/assets/skills/'+skill.id+'.png'
};
const threeSkills=()=>[
  {id:'first',name:'直拳',level:1,levelRequired:1,cost:2,mastered:true,realmReady:true,unlocked:true,realmName:'煉氣'},
  {id:'second',name:'突進震拳',level:1,levelRequired:5,cost:3,mastered:false,realmReady:true,unlocked:false,realmName:'築基'},
  {id:'third',name:'崩山拳',level:1,levelRequired:10,cost:3,mastered:false,realmReady:false,unlocked:false,realmName:'金丹'}
];
const makeBook=(id='body-rock',overrides={})=>({
  id,name:'玄嶽鍛體訣',school:'body',owned:true,level:4,progress:72,
  expInLevel:72,expToNext:100,skills:threeSkills(),
  upgrade:{targetLevel:5,gold:56},...overrides
});
const draw=(library,selectedBookId='',overrides={})=>
  render({library,school:'body',gold:100,...overrides},selectedBookId,helpers);

test('empty view points to the first trial reward without offering a school choice',()=>{
  const view=draw([]);
  assert.equal(view.bookId,'');
  assert.doesNotMatch(view.html,/data-manual-school|選擇修行流派/);
  assert.match(view.html,/通過問道試煉首關即可取得入門武器/);
  const returning=draw([],undefined,{trialStage:3});
  assert.match(returning.html,/繼續問道試煉，有機會取得武器/);
  assert.match(returning.html,/data-manual-start-trial>前往問道試煉<\/button>/);
});

test('show owned manuals in collection order without preferring the old school',()=>{
  const sword=makeBook('sword-wind',{name:'流風劍訣',school:'sword'});
  const body=makeBook();
  const hidden=makeBook('body-secret',{name:'尚未得到的功法',owned:false});
  const view=draw([sword,hidden,body]);
  assert.equal(view.bookId,'sword-wind');
  assert.doesNotMatch(view.html,/尚未得到的功法/);
  assert.doesNotMatch(view.html,/data-feature-book=/);
  assert.match(view.html,/流風劍訣/);
  const switched=draw([sword,body],'body-rock');
  assert.equal(switched.bookId,'body-rock');
  assert.match(switched.html,/玄嶽鍛體訣/);
  assert.doesNotMatch(switched.html,/data-manual-school|選擇修行流派/);
  assert.doesNotMatch(switched.html,/manual-hero-roster/);
});

test('show level, XP, next mastery milestone and three original skills',()=>{
  const view=draw([makeBook()]);
  assert.match(view.html,/Lv. 4/);
  assert.match(view.html,/72 \/ 100 EXP/);
  assert.doesNotMatch(view.html,/class="manual-hero-goal"/);
  assert.doesNotMatch(view.html,/class="manual-anticipation"/);
  assert.match(view.html,/功法 Lv. 5/);
  assert.equal((view.html.match(/data-manual-jump-skill=/g)||[]).length,3);
  assert.doesNotMatch(view.html,/金丹境|修士境界/);
  assert.match(view.html,/data-manual-upgrade="body-rock"/);
});

test('upgrade always uses the server price and disables on insufficient gold',()=>{
  const view=draw([makeBook()],undefined,{gold:5});
  assert.match(view.html,/56 靈石/);
  assert.match(view.html,/<button[^>]*data-manual-upgrade=[^>]*disabled[^>]*title="[^"]*靈石不足[^"]*"/);
});

test('max-level and fully unlocked books show completion without a fabricated upgrade',()=>{
  const skills=threeSkills().map(skill=>({...skill,unlocked:true,mastered:true,realmReady:true}));
  const view=draw([makeBook('body-rock',{
    level:20,progress:100,expInLevel:0,expToNext:0,skills,upgrade:null
  })]);
  assert.match(view.html,/靈紋完整/);
  assert.doesNotMatch(view.html,/最高等級/);
  assert.doesNotMatch(view.html,/class="manual-hero-goal"/);
  assert.match(view.html,/aria-valuenow="100"/);
  assert.doesNotMatch(view.html,/data-manual-upgrade=/);
});

test('untrusted book and skill display strings are escaped',()=>{
  const book=makeBook('body-rock',{
    name:'<img src=x onerror=alert(1)>',
    skills:threeSkills().map((skill,i)=>i?skill:{...skill,name:'<b>假技能</b>'})
  });
  const view=draw([book]);
  assert.doesNotMatch(view.html,/<img src=x onerror=alert\(1\)>/);
  assert.match(view.html,/&lt;img src=x/);
  assert.match(view.html,/&lt;b&gt;假技能&lt;\/b&gt;/);
});

test('clicking one skill reveals a single authoritative detail with equipment and upgrade',()=>{
  const book=makeBook('body-rock');
  book.skills[0].upgrade={targetLevel:2,gold:20};
  const view=render({library:[book],school:'body',gold:50},'body-rock',{
    ...helpers,selectedSkillId:'first',equipped:[],
    moveIdOf:id=>id,
    descriptionWithDamage:(_,skill)=>skill.name+' 的傷害說明'
  });
  assert.match(view.html,/data-manual-skill="first"/);
  assert.match(view.html,/data-manual-equip="first"/);
  assert.doesNotMatch(view.html,/data-skill-upgrade=/);
  assert.match(view.html,/data-manual-close-skill/);
  assert.match(view.html,/aria-expanded="true"/);
  assert.match(view.html,/直拳 的傷害說明/);
  assert.equal((view.html.match(/class="manual-focus-skill /g)||[]).length,1);
  const closed=draw([book]).html;
  assert.doesNotMatch(closed,/data-manual-equip="first"/);
  assert.doesNotMatch(closed,/data-skill-upgrade="first"/);
});

test('a locked technique remains inspectable without an equipment or upgrade button',()=>{
  const book=makeBook();
  const view=render({library:[book],school:'body',gold:500},book.id,{
    ...helpers,selectedSkillId:'second',moveIdOf:id=>id,
    descriptionWithDamage:()=> '招式說明'
  });
  assert.match(view.html,/data-manual-skill="second"/);
  assert.match(view.html,/尚需 功法 Lv. 5/);
  assert.doesNotMatch(view.html,/data-manual-equip="second"/);
  assert.doesNotMatch(view.html,/data-skill-upgrade="second"/);
});

test('Lv10 is a third-technique milestone, not max level; Lv20 is the new cap',()=>{
  const book=makeBook('body-rock',{
    level:10,progress:35,expInLevel:84,expToNext:220,
    upgrade:null,tierRealm:'元嬰'
  });
  const mid=draw([book]);
  assert.match(mid.html,/Lv. 10/);
  assert.doesNotMatch(mid.html,/Lv. 10 \/ 20|升至 Lv. 11|data-manual-upgrade/);
  assert.match(mid.html,/Lv.10 後需以武器技能擊殺靈獸累積 EXP/);
  assert.match(mid.html,/元嬰功法/);
  assert.match(mid.html,/manual-hero-tier-badge is-tier-nascent/);
  assert.match(mid.html,/技能傷害 \+12\.92%/);
  assert.doesNotMatch(mid.html,/功法已達最高等級/);
  const end=draw([makeBook('body-rock',{level:20,upgrade:null,progress:100})]);
  assert.match(end.html,/Lv. 20/);
  assert.doesNotMatch(end.html,/Lv. 20 \/ 20|最高等級/);
  assert.match(end.html,/靈紋完整/);
});

test('weapon skill growth is displayed and stale collection attack is hidden',()=>{
  const book=makeBook('body-rock',{level:8,tierRealm:'築基'});
  const view=draw([book],book.id,{attackBonus:28});
  assert.match(view.html,/築基功法/);
  assert.match(view.html,/技能傷害 \+8\.37%/);
  assert.doesNotMatch(view.html,/本功法攻擊|已獲功法合計/);
});

test('Lv14 shows one uncluttered level, and never offers paid upgrading or extra nodes',()=>{
  const html=draw([makeBook('body-rock',{
    level:14,expInLevel:30,expToNext:320,progress:10,upgrade:null
  })]).html;
  assert.match(html,/class="manual-hero-mastery-level">Lv. 14<\/span>/);
  assert.doesNotMatch(html,/Lv. 14 \/ 20|最高等級|data-manual-upgrade/);
  assert.equal((html.match(/class="manual-growth-mark /g)||[]).length,10);
  assert.equal((html.match(/is-milestone-(1|5|10)/g)||[]).length,3);
  assert.match(html,/style="width:100\.00%"/);
  assert.match(html,/Lv.10 後需以武器技能擊殺靈獸累積 EXP/);
});

test('weapon mastery and skill details share one exclusive slot below skills',()=>{
  const book=makeBook();
  book.skills[0].upgrade={targetLevel:2,gold:20};
  const state={library:[book],school:'body',gold:100,weaponIds:[book.id]};
  const drawSkill=id=>render(state,book.id,{...helpers,selectedSkillId:id,moveIdOf:x=>x}).html;
  const initial=drawSkill(null);
  assert.match(initial,/data-manual-detail-mode="mastery"><div class="manual-hero-details">/);
  assert(initial.indexOf('manual-hero-path-grid')<initial.indexOf('修煉熟練度'));
  assert.equal((initial.match(/修煉熟練度/g)||[]).length,1);
  assert.doesNotMatch(initial,/class="manual-focus-skill /);
  assert.match(initial,/data-manual-upgrade="body-rock"/);
  assert.doesNotMatch(initial,/aria-expanded="true"/);
  const skill=drawSkill('first');
  assert.match(skill,/data-manual-detail-mode="skill"><section class="manual-focus-skill /);
  assert.doesNotMatch(skill,/修煉熟練度/);
  assert.equal((skill.match(/data-manual-upgrade="body-rock"/g)||[]).length,1);
  assert(skill.indexOf('manual-hero-upgrade-primary')<skill.indexOf('manual-hero-path-grid'));
  assert.doesNotMatch(skill,/data-skill-upgrade=/);
  assert.match(skill,/data-manual-close-skill/);
  assert.match(skill,/data-manual-jump-skill="first" aria-expanded="true"/);
  const locked=drawSkill('second');
  assert.match(locked,/data-manual-detail-mode="skill"/);
  assert.match(locked,/data-manual-skill="second"/);
  assert.doesNotMatch(locked,/修煉熟練度|data-skill-upgrade=/);
  assert.equal((locked.match(/data-manual-upgrade="body-rock"/g)||[]).length,1);
  assert.equal(drawSkill(null),initial);
  assert.equal(drawSkill('stale-id'),initial);
});

test('polished weapon training separates account totals, weapon attributes and mastery',()=>{
  const book=makeBook('body-rock',{level:20,upgrade:null,equipmentStats:{attack:160,maxHp:60},
    skills:threeSkills().map(s=>({...s,mastered:true,unlocked:true}))});
  const state={library:[book],school:'body',gold:100,weaponIds:[book.id],battleMaxHp:1786};
  const html=render(state,book.id,{...helpers,attack:465}).html;
  assert.match(html,/當前裝備總屬性/);
  assert(html.indexOf('當前裝備總屬性')<html.indexOf('武器招式'));
  assert.match(html,/<b>465<\/b><span>總攻擊力/);
  assert.match(html,/<b>1,786<\/b><span>總生命值/);
  assert.match(html,/<b>\+160<\/b><span>攻擊加成/);
  assert.match(html,/<b>\+60<\/b><span>生命加成/);
  assert.match(html,/<b>\+50%<\/b><span>技能傷害/);
  assert.match(html,/修煉圓滿/);
  assert.match(html,/熟練度已達上限/);
  assert.match(html,/永久修為加成 · 已啟用/);
  assert.ok(html.includes('<b>+100%</b>'));
  assert.match(html,/三式皆已領悟/);
  assert.match(html,/已領悟 3 \/ 3/);
  assert.doesNotMatch(html,/隨武器 Lv\.|Lv\.20 \+50%/);
});
test('polished weapon training preserves locked skills and incomplete mastery',()=>{
  const book=makeBook('body-rock',{equipmentStats:{attack:100,maxHp:25}});
  const html=render({library:[book],school:'body',gold:5,weaponIds:[],battleMaxHp:0},book.id,helpers).html;
  assert.match(html,/未裝備 · 裝備後生效/);
  assert.match(html,/72 \/ 100 EXP/);
  assert.match(html,/aria-valuenow="72"/);
  assert.match(html,/永久修為加成 · Lv\. 20 啟用/);
  assert.ok(html.includes('<b>+100%</b>'));
  assert.match(html,/已領悟 1 \/ 3/);
  assert.match(html,/Lv\. 5 解鎖/);
  assert.match(html,/data-manual-upgrade="body-rock"\s+disabled/);
  assert.equal((html.match(/data-manual-jump-skill=/g)||[]).length,3);
  const css=fs.readFileSync(path.join(__dirname,'../public/styles/manual-training-layout.css'),'utf8');
  assert.match(css,/manual-polish-stat-grid--two\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)\}/);
  assert.match(css,/manual-hero-main\{display:flex;grid-row:1;gap:10px\}/);
});

test('native weapon upgrade is shown once directly under the carousel, independent of selected skill',()=>{
 const book=makeBook('body-rock',{weaponType:'totem',tierRealm:'煉氣'});
 const state={library:[book],weaponIds:[book.id,null],gold:100};
 const options={...helpers,totalExpForLevel:require('../public/cultivation/manual-rules.js').totalExpForLevel};
 for(const selectedSkillId of [null,'first']){
  const html=render(state,book.id,{...options,selectedSkillId}).html;
  assert.equal((html.match(/data-manual-upgrade=/g)||[]).length,1);
  assert.ok(html.indexOf('manual-native-carousel')<html.indexOf('manual-hero-upgrade-primary'));
  assert.ok(html.indexOf('manual-hero-upgrade-primary')<html.indexOf('manual-hero-path'));
 }
 const low=render({...state,gold:0},book.id,options).html;
 assert.match(low,/data-manual-upgrade="body-rock"[^>]*disabled/);
 assert.match(low,/data-manual-upgrade-help="body-rock"/);
 const page=fs.readFileSync(path.join(__dirname,'../public/cultivation/manual-training-page.js'),'utf8');
 assert.doesNotMatch(page,/quickUpgradeMarkup|data-manual-quick-upgrade/);
});

test('weapon appearances are integrated beside the native weapon rather than a separate full-width panel',()=>{
 const page=fs.readFileSync(path.join(__dirname,'../public/cultivation/manual-training-page.js'),'utf8');
 const launch=fs.readFileSync(path.join(__dirname,'../public/cultivation/launch-celebration.js'),'utf8');
 assert.match(page,/skinMarkup:book=>trainingDialogOpen/);
 assert.match(source,/skinMarkup\(book\)/);
 assert.doesNotMatch(launch,/skill-simulator\.html|預覽特效/);
 assert.match(launch,/launch-skin-options/);
 assert.match(launch,/launch-wardrobe-grid/);
});
