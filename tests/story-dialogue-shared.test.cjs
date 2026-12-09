const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
test('main story and stage two share dialogue presentation without sharing progression',async()=>{
 const source=read('public/cultivation/story/story-dialogue.js');
 const m=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
 const regular=m.storyDialogueMarkup({speaker:'玩家',text:'<test>',index:2,total:3,allowLater:true});
 const ambush=m.storyDialogueMarkup({speaker:'？？',text:'太慢了。',index:2,total:3});
 for(const markup of [regular,ambush]){assert.match(markup,/class="story-dialogue"/);assert.match(markup,/class="story-next"/);assert.match(markup,/width:67%/);}
 assert.match(regular,/&lt;test&gt;/);assert.match(regular,/story-later/);assert.doesNotMatch(ambush,/story-later/);
 assert.match(m.storyDialogueStyles('#story-modal'),/#story-modal \.story-dialogue/);
 assert.match(m.storySpeechMarkup('？？','想跑？'),/想跑？/);
 for(const p of ['public/cultivation/story/story-engine.js','public/cultivation/stage2-simulator.js']){const src=read(p);assert.match(src,/story-dialogue\.js/);assert.match(src,/storyDialogueMarkup\(/);assert.match(src,/storyDialogueStyles\(/);}
});
