'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..','public',p),'utf8');
test('V3 pilot is loaded and targets audited modal owners',()=>{
 const css=read('styles/shared-dialogs.css'),index=read('index.html');
 assert.match(index,/shared-dialogs\.css\?v=20261212-v3-dialog-pilot/);
 const v3=css.slice(css.indexOf('/* V3 pilot:'));
 for(const id of ['#custom-alert-box','#custom-confirm-box','#report-box','#game-issue-dialog','.qy-confirm-dialog','#card-selector-modal'])assert.ok(v3.includes(id),id);
 assert.ok(v3.includes('overflow-y:auto'));
 assert.ok(v3.includes('focus-visible'));
 assert.ok(v3.includes('[data-kind="danger"]'));
 assert.doesNotMatch(v3,/z-index\s*:|position\s*:\s*fixed|display\s*:\s*block/);
});
test('V3 controls remain scoped to settings and vocabulary',()=>{
 const css=read('styles/shared-controls.css').split('/* V3 pilot:')[1];
 assert.ok(css.includes('#page-settings,#page-daily-vocabulary'));
 assert.doesNotMatch(css,/#tactical-combat|#page-battle|#options-container/);
});
