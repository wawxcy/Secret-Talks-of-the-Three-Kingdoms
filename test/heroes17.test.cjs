'use strict';
const g=require('../game.cjs'),test=require('node:test'),assert=require('node:assert/strict');
function table(mission='',difficulty='normal',setup=()=>{}){
 const r=g.createAutoRoom('主将',true,true),p=r.players,auth={player:p[0]},act=(type,data={})=>g.action(r,auth,{type,...data}),see=()=>g.serialize(r,auth);
 act('practiceSettings',{difficulty,mission});setup(r,act);act('ready',{ready:true});act('readCard');return {r,p,act,see};
}

function scheme(){
 const {r,p,see}=table();p.forEach((x,i)=>{x.faction=i<2?'spy':'ally';x.tempo=0});
 p[0].heroId='sima';r.council.speeches=[];
 const say=(a,b)=>r.council.speeches.push({actor:p[a].id,target:p[b].id,stance:1});
 return {r,p,say,see};
}
for(const [name,lines] of [['苦肉计',[]],['李代桃僵',[[2,0],[3,0]]],['围魏救赵',[[2,1],[4,3]]],['欲擒故纵',[[4,3],[5,3],[2,1]]]]){
 test('公开局势 · '+name,()=>{
  const {r,p,say}=scheme();lines.forEach(x=>say(...x));if(name==='欲擒故纵')p[1].alive=false;
  const before=g.diversion(r,p[0]);assert.equal(before.name,name);
  r.council.votes[p[4].id]=p[0].id;r.botMemory[p[4].id]=[{skill:'guo',spy:true,target:p[0].id}];
  assert.deepEqual(g.diversion(r,p[0]),before);assert.equal(g.diversion(r,p[2]),undefined);
 });
}

test('战术意图仅写入私有评分记录',()=>{
 const {r,p,see}=scheme();r.phase='voting';r.council.votes={};
 const opts=p.map(x=>x.id);g.smartVote(r,p[0],opts);
 const publicView=see();assert(!publicView.council.review);
 assert(!JSON.stringify(publicView).includes('试探同伴以分散关联'));
});
test('同伴阵亡后不再诱使其表态',()=>{
 const {r,p}=scheme();p[1].alive=false;assert.equal(g.diversion(r,p[0]),undefined);
});
