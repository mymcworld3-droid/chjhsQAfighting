'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {PNG}=require('pngjs');
const [baseline,candidate,out]=process.argv.slice(2);
fs.mkdirSync(out,{recursive:true});
const files=fs.readdirSync(baseline).filter(n=>/^\d+x\d+\.png$/.test(n)).sort();
assert.equal(files.length,9,'all nine original screenshots');
const report=[];
for(const name of files){
 const a=PNG.sync.read(fs.readFileSync(path.join(baseline,name))),b=PNG.sync.read(fs.readFileSync(path.join(candidate,name)));
 assert.equal(a.width,b.width);assert.equal(a.height,b.height);
 const pair=new PNG({width:a.width*2,height:a.height}),delta=new PNG({width:a.width,height:a.height});
 PNG.bitblt(a,pair,0,0,a.width,a.height,0,0);PNG.bitblt(b,pair,0,0,b.width,b.height,a.width,0);
 let changed=0,total=0;
 for(let i=0;i<a.data.length;i+=4){
   const d=Math.max(...[0,1,2].map(k=>Math.abs(a.data[i+k]-b.data[i+k])));total+=d;if(d>10)changed++;
   delta.data[i]=d;delta.data[i+1]=d;delta.data[i+2]=d;delta.data[i+3]=255;
 }
 fs.writeFileSync(path.join(out,'pair-'+name),PNG.sync.write(pair));
 fs.writeFileSync(path.join(out,'diff-'+name),PNG.sync.write(delta));
 report.push({name,changedAbove10:changed/(a.width*a.height),meanMaxChannelDifference:total/(a.width*a.height)});
}
fs.writeFileSync(path.join(out,'pixel-diff.json'),JSON.stringify({note:'left baseline, right candidate; grayscale absolute RGB max delta; intentional design changes are not defects',report},null,2));
console.log(JSON.stringify(report));
