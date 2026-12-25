'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),g=require('../game.cjs');
function table(){
 const room=g.createRoom();
 for(let i=0;i<8;i++)g.addPlayer(room,'席'+i).lobbyReady=true;
 g.start(room);g.action(room,{host:true},{type:'next'});
 const p=room.players;
 p.forEach((a,i)=>{a.heroId=g.HEROES[i].id;a.faction=i<2?'spy':'ally'});
 const view=i=>g.serialize(room,{host:false,player:p[i]});
 const act=(i,type,extra={})=>g.action(room,{host:false,player:p[i]},{type,...extra});
 return {room,p,view,act};
}
test('选将建议按公开技能计数',()=>{
 const ids='diao guan liu lv sima sun zhang zhou'.split(' ');
 const advice=g.lineupAdvice(ids);assert.equal(advice.info,1);assert.equal(advice.control,3);assert.match(advice.advice,/诸葛亮/);
});
test('单鹰视下相同报告只计一次，隐藏阵营互换无影响',()=>{
 const {room,p}=table();p[2].heroId='zhou';room.phase='discussion';
 const line={actor:p[3].id,source:'sima',stance:1,target:p[0].id};
 room.council.speeches=[line,line];
 const points=()=>{let sum=0;g.intelWeight(room,p[4],(id,n)=>sum+=n);return sum};
 assert.equal(points(),32);p[0].faction='ally';p[5].faction='spy';assert.equal(points(),32);
});
