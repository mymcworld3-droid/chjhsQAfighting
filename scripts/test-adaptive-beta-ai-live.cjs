'use strict';
if(process.argv.slice(2).join(' ')!=='--live'){console.error('Explicit opt-in required');process.exit(2);}
const {runProbe}=require('../adaptive-learning-engine-beta-ai-probe.cjs');
runProbe().then(r=>{console.log(JSON.stringify(r,null,2));if(r.blocker||!r.generationVerified||!r.blindSolveVerified||!r.qualityReviewVerified)process.exitCode=2;}).catch(()=>{console.error('AI diagnostic unavailable');process.exitCode=2;});
