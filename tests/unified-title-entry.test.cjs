'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const main = read('public/main-legacy.js'), title = read('public/cultivation/title-screen/title-screen.js');
const html = read('public/index.html'), first = read('public/cultivation/first-visit.js');
test('the title scene is mounted before the auth core and the original enter button is retained', () => {
  assert.ok(html.indexOf('window.QAInitialTitle = mountUnifiedTitleScreen') < html.indexOf('src="main.js?v='));
  assert.match(title, /data-title-enter hidden><span>踏入青雲<\/span>/);
  assert.match(title, /data-title-login hidden/);
  assert.match(title, /data-title-guest hidden/);
  assert.match(first, /if \(!integratedTitle\) welcome\(\)/);
  assert.match(main, /handleFirstVisitSignedOut\?\.\(\{ integratedTitle: true \}\)/);
});
test('auth transitions reuse one scene, never grant entry before explicit click, and cancel stale permissions', async () => {
  const calls = [], screen = {setAuthState(user){calls.push(['auth',user?.uid||null]);},destroy(){calls.push(['destroy']);}};
  const context = vm.createContext({
    auth:{currentUser:null}, window:{QAInitialTitle:screen,QAGameAudio:{setMusicPhase:p=>calls.push(['audio',p])}},
    document:{getElementById:()=>null}, GAME_TITLE_VERSION:'test', hideGameStartupGate(){},
    mountUnifiedTitleScreen(){throw Error('must reuse initial scene');}
  });
  const start = main.indexOf('let gameTitleEntry = null;');
  const end = main.indexOf('function ensureGameStartupGateStyle()',start);
  vm.runInContext(main.slice(start,end),context);
  vm.runInContext('showSignedOutTitle()',context);
  const a = {uid:'one'}, b = {uid:'two'};
  context.auth.currentUser = a; context.person=a;
  const entry=vm.runInContext('beginGameTitleEntry(person)',context);
  assert.equal(entry.screen,screen); assert.equal(entry.requested,undefined);
  let settled=false; entry.permission.then(()=>{settled=true;}); await Promise.resolve(); assert.equal(settled,false);
  context.auth.currentUser=b; context.person=b;
  const next=vm.runInContext('beginGameTitleEntry(person)',context);
  assert.equal(await entry.permission,false); assert.equal(next.screen,screen);
  next.ready=true;context.window.QATitleEntryActions.enter();assert.equal(await next.permission,true);
  context.auth.currentUser=null;vm.runInContext('showSignedOutTitle()',context);
  assert.equal(calls.some(c=>c[0]==='destroy'),false);
  assert.deepEqual(calls.filter(c=>c[0]==='auth').map(c=>c[1]),[null,'one','two',null]);
});
test('authentication uses the existing verified guest and Google handlers, not an alternative data path', () => {
  assert.match(main,/login: \(\) => window\.googleLogin\(\{ fromTitle: true \}\)/);
  assert.match(main,/guest: \(\) => window\.startFirstVisitGuest\(\)/);
  assert.match(main,/if \(!await entry\.permission \|\| !isCurrentGameEntry\(entry\)\) return;/);
  assert.match(title,/if \(entering \|\| !authUser \|\| authPending\) return;/);
  assert.match(title,/generation === authGeneration/);
});
