'use strict';
if(process.argv.length!==4||process.argv[2]!=='--live'||process.env.ADAPTIVE_LEARNING_ENGINE_LIVE_SEARCH!=='1'){console.error('Explicit opt-in and source required');process.exit(2);}
const {run}=require('../adaptive-learning-engine-beta-chemistry-oer.cjs');
run({source:process.argv[3]}).then(r=>{console.log(JSON.stringify(r,null,2));if(r.blocker||!r.catalogVerified||!r.individualCandidate)process.exitCode=2;}).catch(()=>{console.error('Chemistry diagnostic unavailable');process.exitCode=2;});
