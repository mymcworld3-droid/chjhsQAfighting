'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const dir=process.argv[2];
function parse(name){
 const tap=fs.readFileSync(path.join(dir,name+'.tap'),'utf8'),exit=Number(fs.readFileSync(path.join(dir,name+'.exit'),'utf8'));
 const counts=Object.fromEntries([...tap.matchAll(/^# (tests|pass|fail|cancelled|skipped|todo) (\d+)$/gm)].map(m=>[m[1],Number(m[2])]));
 const failures=[...tap.matchAll(/^not ok \d+ - (.+)$/gm)].map(m=>m[1].trim());
 assert.ok(counts.tests>0&&Number.isInteger(counts.fail),name+' full TAP summary required');
 assert.equal(counts.fail,failures.length,name+' failure count matches named failures');
 assert.equal(counts.cancelled,0,name+' no cancelled tests');
 assert.equal(exit,counts.fail?1:0,name+' expected exit status');
 return {counts,failures,exit};
}
const baseline=parse('baseline'),candidate=parse('candidate');
const newFailures=candidate.failures.filter(n=>!baseline.failures.includes(n));
const resolved=baseline.failures.filter(n=>!candidate.failures.includes(n));
const report={baseline,candidate,newFailures,resolved,gate:'no new failures; existing failures remain failures, not skipped or rewritten'};
fs.writeFileSync(path.join(dir,'comparison.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));
assert.ok(candidate.counts.tests>=baseline.counts.tests,'no net loss of tests');
assert.equal(candidate.counts.skipped,baseline.counts.skipped,'no new skips');
assert.deepEqual(newFailures,[],'new regressions must be repaired');
