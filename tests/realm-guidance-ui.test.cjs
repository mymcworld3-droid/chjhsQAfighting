const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const code=fs.readFileSync(require.resolve('../public/cultivation/xiuxian-live-sync.js'),'utf8');
function fixture(){
 const nodes=new Map(),handlers=new Map(),events=new Map();
 for(const id of ['xiuxian-score','xiuxian-realm','xiuxian-sub','xiuxian-progress','xiuxian-next','xiuxian-progress-label','xiuxian-panel']){
  const attrs=new Map();nodes.set(id,{style:{},dataset:{},textContent:'',attrs,setAttribute:(k,v)=>attrs.set(k,v),removeAttribute:k=>attrs.delete(k),addEventListener:(k,v)=>handlers.set(k,v)});
 }
 let state={kind:'normal'},blocked=false,opened=0;
 const window={limitImmortalRank:i=>Math.min(i,15),getCurrentUserData:()=>({stats:{totalScore:19}}),getRealmPromotionGuidance:()=>state,openCultivationPathQuests:()=>opened++,addEventListener:(k,v)=>events.set(k,v)};
 vm.runInNewContext(code,{window,document:{readyState:'complete',getElementById:id=>nodes.get(id),querySelector:()=>blocked?{}:null},WeakSet});
 return {nodes,handlers,window,state:s=>{state=s;events.get('xiuxian:realm-guidance-updated')()},block:b=>blocked=b,opened:()=>opened};
}
test('confirmed capped and ready states reuse progress row without changing effective realm',()=>{
 const h=fixture(),n=h.nodes;assert.equal(n.get('xiuxian-next').textContent,'1 修為');
 h.state({kind:'capped',targetRealm:'築基'});assert.equal(n.get('xiuxian-progress').style.width,'100%');assert.equal(n.get('xiuxian-progress-label').textContent,'修為滿溢');assert.equal(n.get('xiuxian-next').textContent,'查看仙道任務 ›');
 assert.equal(n.get('xiuxian-realm').textContent,'煉氣');assert.equal(n.get('xiuxian-score').textContent,'19 修為');
 h.state({kind:'ready',targetRealm:'築基'});assert.equal(n.get('xiuxian-next').textContent,'晉升築基 ›');
 h.window.refreshXiuxianLiveSync(19);assert.equal(n.get('xiuxian-next').textContent,'晉升築基 ›');
 h.state({kind:'unknown'});assert.equal(n.get('xiuxian-next').attrs.has('role'),false);assert.equal(n.get('xiuxian-next').textContent,'1 修為');
});
test('shortcut supports keyboard and click but rechecks authority and refuses story or combat',()=>{
 const h=fixture();h.state({kind:'capped',needsSeat:true});assert.equal(h.nodes.get('xiuxian-next').textContent,'查看仙位條件 ›');
 const click={type:'click',preventDefault(){}},key={type:'keydown',key:'Enter',preventDefault(){}};
 h.handlers.get('click')(click);h.handlers.get('keydown')(key);assert.equal(h.opened(),2);
 h.block(true);h.handlers.get('click')(click);assert.equal(h.opened(),2);
 h.window.refreshXiuxianLiveSync(19);assert.equal(h.nodes.get('xiuxian-next').attrs.has('tabindex'),false);
 h.block(false);h.state({kind:'unknown'});h.handlers.get('keydown')(key);assert.equal(h.opened(),2);
});
