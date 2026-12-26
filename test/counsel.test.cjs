'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),g=require('../game.cjs'),fs=require('node:fs');
const app=fs.readFileSync(require.resolve('../public/app.js'),'utf8');
test('495 套阵容评分只看技能组成且换位不改变评估',()=>{
 const score=Function(app.slice(app.indexOf('function formationScore'),app.indexOf('function formationPanel'))+';return formationScore')();
 let sets=0;
 for(let i=0;i<4096;i++){
  const ids=g.ALL_HEROES.filter((_,n)=>i&(1<<n)).map(h=>h.id);
  if(ids.length!==8)continue;
  const r=score(ids);assert(r.values.every(n=>n>=0&&n<=10));assert(r.stars>0&&r.stars<=5);assert.deepEqual(score(ids.reverse()),r);sets++;
 }
 assert.equal(sets,495);
});
