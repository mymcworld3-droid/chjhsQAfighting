#!/usr/bin/env node
'use strict';
// Independent custodian supplies a signed envelope; no key generation or signing.
// Dry run is default. Apply requires separate explicit invocation and D1 A.
const fs=require('node:fs');
const {productionRegistry}=require('../adaptive-learning-engine-beta-trusted-registry.cjs');
async function main(){
 const [file,flag,...extra]=process.argv.slice(2);
 if(!file||extra.length||flag!==undefined&&flag!=='--apply'||fs.statSync(file).size>1500000)throw Error('invalid arguments');
 const r=productionRegistry();if(!r)throw Error('trusted registry not configured');
 const result=await r.importPacket(JSON.parse(fs.readFileSync(file,'utf8')),{apply:flag==='--apply'});
 console.log(JSON.stringify(result));
}
if(require.main===module)main().catch(()=>{console.error('Trusted import denied or unavailable; no approval generated.');process.exitCode=2;});
