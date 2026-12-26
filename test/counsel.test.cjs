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

function table(){
 const r=g.createAutoRoom('首席',true,true),p=r.players;
 g.action(r,{player:p[0]},{type:'ready',ready:true});g.action(r,{player:p[0]},{type:'readCard'});
 p.forEach((x,i)=>x.faction=i>5?'spy':'ally');r.difficulty='genius';return {r,p};
}
const seats=Array.from({length:8},(_,id)=>({id,alive:true,dayHero:true}));
const think=(notes=[],s=seats,b=[])=>g.hypotheses(s,0,notes,b,new Map(),true);
test('七个未知席对应二十一种组合',()=>assert.equal(think().length,21));
test('公开一名内应后每组必须包含该席',()=>assert.equal(think([],seats.map(p=>p.id===3?{...p,alive:false,publicSide:'spy'}:p)).length,6));
test('观星异阵营约束与郭嘉遗计可交叉排除',()=>assert(think([{skill:'zhuge',same:false,pair:[1,2]},{skill:'guo',target:1,spy:false}]).every(x=>x.pair.includes(2)&&!x.pair.includes(1))));
test('鹰视确认日间将行动时锁定，夜技将仍保留可能性',()=>{
 const notes=[{skill:'sima',target:3,acted:true}];assert.equal(think(notes).length,6);
 assert.equal(think(notes,seats.map(p=>({...p,dayHero:false}))).length,21);
});
test('相同投向提高嫌疑，互投保留倒钩可能',()=>{
 const a=think([],seats,[[{voter:1,finalTarget:4},{voter:2,finalTarget:4}]]);assert.deepEqual(a[0].pair,[1,2]);assert.equal(a.length,21);
});
test('更换未公开身份、他人私报、待开选票都不改变本人推断',()=>{
 const {r,p}=table(),view=()=>g.deductions(r,p[0],new Map(),new Map());
 const a=view();assert(a);p[2].faction='spy';p[6].faction='ally';r.botMemory[p[1].id]=[{skill:'guo',target:p[2].id,spy:true}];r.council.votes[p[2].id]=p[1].id;
 assert.deepEqual(a,view());assert(!JSON.stringify(g.serialize(r,{player:p[1]})).includes('"theory"'));
});
test('入门难度关闭组合推演',()=>{const {r,p}=table();r.difficulty='easy';assert.equal(g.deductions(r,p[0],new Map(),new Map()),undefined)});
