'use strict';
// Maintenance only; no production connection or writes in normal CI.
// Run against the OLD-coordinate account snapshot before exposing the new build.
// node scripts/migrate-realm-thresholds.cjs --dry-run
// GAME_DATA_MAINTENANCE=1 node scripts/migrate-realm-thresholds.cjs --apply --confirm-old-curve
const Migration=require('../realm-threshold-migration.cjs');
const {adminProject}=require('../firebase-admin-projects.cjs');
async function main(){
 const args=new Set(process.argv.slice(2)),apply=args.has('--apply');
 if(!args.has('--dry-run')&&!apply)throw Error('Explicit --dry-run or --apply required');
 if(apply&&(args.has('--dry-run')||!args.has('--confirm-old-curve')||process.env.GAME_DATA_MAINTENANCE!=='1'))throw Error('Apply requires maintenance mode, frozen old-coordinate accounts, and explicit confirmation');
 const {db}=adminProject('A');let cursor=null,scanned=0,converted=0;
 for(;;){
  let query=db.collection('users').orderBy('__name__').limit(100);
  if(cursor)query=query.startAfter(cursor);
  const page=await query.get();if(!page.docs.length)break;
  for(const snap of page.docs){
   scanned++;
   if(apply){
    const changed=await db.runTransaction(async tx=>{
     const current=await tx.get(snap.ref);if(!current.exists)return false;
     const p=Migration.patch(current.data());if(!p)return false;
     tx.update(snap.ref,p);return true;
    });if(changed)converted++;
   }else if(Migration.patch(snap.data()))converted++;
  }
  cursor=page.docs.at(-1);
 }
 console.log(JSON.stringify({apply,scanned,converted}));
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
