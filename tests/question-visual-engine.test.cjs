'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const E=require('../public/cultivation/question-visual-engine.js');
const plot={type:'plot',x:[-2,2],y:[-2,4],layers:[{type:'function',expr:['^','x',2]}]};
test('safe expression and domain',()=>{assert.equal(E.compile(['+', ['^','x',2],1])(3),10);assert.match(E.render(plot),/<path d=/);assert.equal(E.inspect({...plot,x:[1,1]}).valid,false)});
test('reject arbitrary code and excessive samples',()=>{for(const expr of [['constructor','x'],'window',['sin','x',2]])assert.equal(E.inspect({...plot,layers:[{type:'function',expr}]}).valid,false);assert.equal(E.inspect({...plot,layers:[{type:'function',expr:'x',samples:10000}]}).valid,false)});
test('escape labels and validate rectangular tables',()=>{const html=E.render({type:'table',headers:['<script>'],rows:[[1]]});assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<script>/);assert.equal(E.inspect({type:'table',headers:['A'],rows:[[1,2]]}).valid,false)});
test('general geometry, scatter, bars and parametric functions',()=>{assert.equal(E.inspect({...plot,layers:[{type:'parametric',domain:[0,6.28],xExpr:['cos','t'],yExpr:['sin','t']},{type:'arrow',from:[0,0],to:[1,2]},{type:'polygon',points:[[0,0],[1,1],[1,0]]},{type:'ellipse',center:[0,0],radii:[1,1]},{type:'scatter',points:[[1,1]]},{type:'bars',points:[[0,1]]}]}).valid,true)});

const base={type:'plot',x:[-2,2],y:[-2,2]};
const ellipseSpec={...base,layers:[{type:'ellipse',center:[0,0],radii:[1,1]}]};
const radii=s=>E.render(s).match(/<ellipse[^>]*rx="([^"]+)" ry="([^"]+)"/).slice(1).map(Number);
const commands=html=>[...(html.match(/<path d="([^"]+)"/)?.[1]||'').matchAll(/([ML])(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g)].map(x=>[x[1],+x[2],+x[3]]);
const fp=(expr,extra={},spec={})=>E.render({...base,...spec,layers:[{type:'function',expr,samples:16,...extra}]});
test('metric geometry preserves circles with equal or unequal axis ranges and supports independent chart axes',()=>{for(const s of [ellipseSpec,{...ellipseSpec,x:[-4,4]}])assert.equal(...radii(s));assert.notEqual(...radii({...ellipseSpec,aspect:'independent'}));assert.equal(E.inspect({...ellipseSpec,aspect:'stretch'}).valid,false)});
test('floor and ceil never acquire fictitious diagonal connectors',()=>{for(const op of ['floor','ceil']){const c=commands(fp([op,'x']));assert.ok(c.length>0);assert.ok(c.every((v,i)=>v[0]!=='L'||v[2]===c[i-1][2]))}});
test('poles and explicit breaks separate paths while smooth functions remain connected',()=>{const segments=html=>commands(html).filter(v=>v[0]==='M').length;assert.ok(segments(fp(['/',1,['-','x',.13]],{},{y:[-20,20]}))>=2);assert.ok(segments(fp(['tan','x'],{},{y:[-10,10]}))>=3);assert.equal(segments(fp(['^','x',2],{},{y:[0,4]})),1);assert.ok(segments(fp('x',{breaks:[0]}))>=2)});
test('explicit open and closed endpoints are visible even at the plot boundary',()=>{const html=fp('x',{endpoints:['open','closed']});assert.match(html,/data-qy-point="open"/);assert.match(html,/data-qy-point="closed"/);assert.match(fp(['floor','x']),/data-qy-point="closed"/);assert.match(E.render({...base,layers:[{type:'point',at:[2,2],kind:'open'}]}),/data-qy-point="open"/);assert.equal(E.inspect({...base,layers:[{type:'function',expr:'x',endpoints:['yes','none']}]}).valid,false);assert.equal(E.inspect({...base,layers:[{type:'function',expr:'x',breaks:[1,0]}]}).valid,false)});
test('zero vectors have no false arrow direction and close numeric ticks remain distinct',()=>{assert.doesNotMatch(E.render({...base,layers:[{type:'arrow',from:[0,0],to:[0,0]}]}),/<path/);assert.match(E.render({...base,x:[100000,100001],layers:[{type:'function',expr:0}]}),/100000\.2/)});
