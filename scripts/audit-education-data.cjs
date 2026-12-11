#!/usr/bin/env node
'use strict';
// Read only tracked source files; no environment, database, question bodies or user data.
const {execFileSync}=require('node:child_process'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
const names=execFileSync('git',['ls-files','-z'],{cwd:root,encoding:'utf8'}).split('\0').filter(Boolean);
const collections=new Map(),routes=new Map(),dynamic=[],writers=[];
const put=(map,key,ref)=>{if(!map.has(key))map.set(key,[]);map.get(key).push(ref);};
for(const file of names){
 if(!/\.(?:cjs|mjs|js|sql)$/.test(file)||/^(?:tests|scripts|vendor|public\/(?:assets|curriculum-data|vendor)|node_modules|question-references)\//.test(file))continue;
 const lines=fs.readFileSync(path.join(root,file),'utf8').split('\n');
 lines.forEach((line,i)=>{
  const ref=file+':'+(i+1);
  for(const m of line.matchAll(/\b(collection|doc)\(\s*(['"])([A-Za-z][A-Za-z0-9_-]*)(?:\/[^'"]*)?\2/g))put(collections,m[3],ref);
  for(const m of line.matchAll(/\b(?:app|router)\.(get|post|put|patch|delete)\(\s*['"](\/api\/[A-Za-z0-9_/-]+)['"]/g))put(routes,m[1].toUpperCase()+' '+m[2],ref);
  if(/\b(?:collection|doc)\(\s*(?!['"])[\w$\x60]/.test(line))dynamic.push(ref);
  if(/\b(?:writeVerifiedSample|recordEvent|recordPresence|recordOperational|prepareVerifiedBattle|prepareActivity|prepareMilestones|observe)\s*\(/.test(line))writers.push(ref);
 });
}
const sorted=m=>Object.fromEntries([...m].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,[...new Set(v)]]));
console.log(JSON.stringify({schemaVersion:1,commit:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),limitations:['Static literal discovery only; dynamic/template names and indirect repository access need manual verification.','Collection names are not production counts or proof of active routes.','No runtime SQL or player records read.'],collections:sorted(collections),routes:sorted(routes),dynamicReferences:[...new Set(dynamic)],analyticsWriterReferences:[...new Set(writers)]},null,2));
