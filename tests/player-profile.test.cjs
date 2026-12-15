const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = pathName => fs.readFileSync(path.join(__dirname, '..', pathName), 'utf8');
const source = read('public/cultivation/player-profile.js');
const coreSource = read('public/cultivation/cultivation-training-v4.js');
const legacy = read('public/main-legacy.js');
const main = read('public/main.js');
const style = read('public/styles/player-profile.css');

function profileModule() {
  const from = source.indexOf('  function esc(value) {');
  const to = source.indexOf('  async function openPlayerProfileByUid(uid) {', from);
  assert.ok(from > 0 && to > from);
  const slots = ['本命法寶','護身法寶','佩飾法寶','輔助法寶'];
  const items = {
    sword: {id:'sword',name:'測試仙劍',realm:'元嬰',equipSlot:'本命法寶',effects:[{type:'equip_attack_flat',value:100}]}
  };
  const context = {...require('./helpers/presentations.cjs'),
    QALaunchWeaponSkins: require('../public/cultivation/launch-weapon-skins.js'),
    window: {
      QATrainingAccessRules: require('../public/cultivation/training-access-rules.js'),
      getGoldenCorePublicDetails: c => ({...c, name:'太初回元丹', effect:'每次悟道回元',equipped:true}),
      calculateCombatPower: ({core,equipped,inventory}) => {
        const corePower = core ? 4000+(9-core.grade)*2000 : 0;
        const equipment = equipped['本命法寶']==='sword'&&inventory.sword>0 ? 900:0;
        return {total:600+corePower+equipment,base:600,core:corePower,equipment,items:[]};
      },
      calculateArtifactPower: item => item?.id==='sword'?900:0
    },
    ARTIFACT_EQUIP_SLOTS:slots, getArtifactById: id=>items[id] || null,
    realmForScore: score=>({name:score>=868?'真仙':score>=80?'金丹':'築基'}),
    Number, String, Math, Set, Object
  };
  vm.runInNewContext(read('public/cultivation/profile-avatar.js').replace(/^export /gm, ''), context);
  vm.runInNewContext(source.slice(from,to)+'\nthis.profile={projectProfile,profileMarkup,safeImage,safeFrame,weaponMarkup};', context);
  return context.profile;
}

test('ranking, friends and chat avatars and names open the same UID-backed read-only profile', () => {
  assert.match(legacy,/data-xiuxian-profile="\$\{escapeHtml\(record\.id\)\}"/);
  assert.match(legacy,/data-xiuxian-profile="\$\{escapeHtml\(d\.id\)\}"/);
  assert.match(legacy,/const chatProfile = msg\.uid \?/);
  assert.match(legacy,/class="xpp-profile-trigger" \$\{chatProfile\}/);
  assert.match(source, /document\.addEventListener\('click'/);
  assert.match(source, /openPlayerProfileByUid\(button\.dataset\.xiuxianProfile/);
  assert.match(source, /getDoc\(doc\(getFirestore\(getApp\(\)\), 'users', uid\)\)/);
  assert.match(source, /\+\+requestToken/);
  assert.match(main,/cultivation\/combat-power\.js'[\s\S]*cultivation\/player-profile\.js'/);
});

test('remote profiles expose current combat and accuracy without retired core or equipment data', () => {
  const {projectProfile, profileMarkup} = profileModule();
  const raw = {displayName:'道友',equipped:{avatar:'assets/avatar.png'},
    stats:{totalScore:97,totalCorrect:7,totalAnswered:10,attack:200,maxHp:1000},
    cultivationTraining:{core:{type:'sword',grade:1},equippedCore:{type:'taichu',grade:3}},
    artifactSystem:{equipped:{'本命法寶':'sword'},inventory:{sword:1}}};
  const before=structuredClone(raw),p=projectProfile('other-user',raw,false);
  assert.equal(p.name,'道友');assert.equal(p.accuracy,'70.0%');
  assert.equal(p.combat.attack,200);assert.equal(p.combat.maxHp,1100);
  for(const key of ['core','power','slots'])assert.equal(Object.hasOwn(p,key),false,key);
  const html=profileMarkup(p);
  assert.match(html,/70\.0%/);assert.match(html,/1,100/);assert.match(html,/攻擊力/);
  assert.doesNotMatch(html,/太初回元丹|測試仙劍|戰力|尚未裝備/);
  assert.deepEqual(raw,before,'viewing a public profile must not mutate account data');
});

test('profiles with no answers show an accurate empty state and base combat defaults', () => {
  const {projectProfile,profileMarkup}=profileModule();
  const p=projectProfile('uid',{stats:{totalScore:15,totalAnswered:0,totalCorrect:0}},false);
  assert.equal(p.accuracy,'尚無紀錄');assert.equal(p.combat.attack,200);assert.equal(p.combat.maxHp,1000);
  assert.match(profileMarkup(p),/尚無紀錄/);
  assert.doesNotMatch(profileMarkup(p),/本命金丹|法寶|戰力/);
});

test('player-generated names and effect text are escaped and private fields are not rendered', () => {
  const {projectProfile,profileMarkup,safeImage}=profileModule();
  const profile=projectProfile('other',{
    displayName:'<img src=x onerror=alert(1)>',
    email:'secret@example.com',
    friendCode:'SUPERSECRET',
    profile:{privateThing:'PRIVATESECRET'},
    equipped:{avatar:'javascript:alert(1)'},
    stats:{totalAnswered:1,totalCorrect:999,totalScore:900}
  },false);
  const html=profileMarkup(profile);
  assert.equal(profile.accuracy,'100.0%');
  assert.equal(profile.realm,'半仙');
  assert.match(html,/&lt;img/);
  assert.doesNotMatch(html,/<img src=x|secret@example|SUPERSECRET|PRIVATESECRET/);
  assert.equal(profile.avatar,'');
  assert.equal(safeImage('https://example.com/a.png'),'https://example.com/a.png');
  assert.equal(safeImage('data:text/html,x'),'');
  assert.equal(safeImage('//example.com/a.png'),'');
  assert.equal(safeImage('assets/a.png'),'assets/a.png');
  assert.match(source,/uid\.includes\('\/'\)/);
});

test('responsive dialog supports keyboard Escape, close button, loading and error feedback', () => {
  assert.match(source,/aria-modal="true"/);
  assert.match(source,/正在讀取修士資料/);
  assert.match(source,/無法讀取修士資料/);
  assert.match(source,/if \(event\.key === 'Escape'/);
  assert.match(style,/\.xpp-equipment\{display:grid/);
  assert.match(style,/@media\(max-width:500px\)/);
  assert.match(coreSource,/window\.getGoldenCorePublicDetails = function/);
});

test('equipped weapon slots show only supplied public weapons and a clear empty slot',()=>{
 const {weaponMarkup,safeFrame,projectProfile,profileMarkup}=profileModule();
 const result=weaponMarkup([{id:'sword-wind',name:'流風靈劍',tierRealm:'煉氣',level:20,refinement:2,skin:'qingyun-liuguang'},null]);
 assert.match(result,/流風靈劍/);assert.match(result,/Lv\. 20/);assert.match(result,/2 星/);
 assert.match(result,/skin-liuguang\.webp/);assert.match(result,/尚未裝備/);
 const incompatible=weaponMarkup([{id:'sword-prism',name:'折光靈劍',skin:'qingyun-liuguang'}]);
 assert.match(incompatible,/sword-prism-hd\.webp/);
 assert.doesNotMatch(incompatible,/skin-liuguang/);
 assert.equal((result.match(/class="xpp-equip /g)||[]).length,2);
 assert.equal(safeFrame('frame-gold'),'frame-gold');assert.equal(safeFrame('/assets/frame.png'),'/assets/frame.png');
 assert.equal(safeFrame('javascript:alert(1)'),'');
 const p=projectProfile('uid',{equipped:{frame:'frame-gold'}});
 assert.equal(p.frame,'frame-gold');assert.match(profileMarkup(p),/目前裝備武器/);
 assert.match(source,/includeEquipment:true/);
 assert.match(source,/skipFrame:true/);
});

test('normal profile fetch combines public character and equipment in one request',()=>{assert.match(source,/includeEquipment:true,includeProfile:true/);assert.match(source,/projectProfile\(uid,combined\.profile,self\)/);});
