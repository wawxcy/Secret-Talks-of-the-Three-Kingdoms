'use strict';
const game=require('../game.cjs'),assert=require('node:assert/strict');
function play(r){
 const owner=r.players[0],act=(type,data={})=>game.action(r,{player:owner},{type,...data});
 act('readCard');
 for(let i=0;i<110&&r.phase!=='ended';i++){
  const live=r.players.filter(x=>x.alive);
  if(r.phase==='night'&&owner.alive){
   if(owner.faction==='spy')act('attack',{attackTarget:live.find(x=>x.faction==='ally').id,executor:owner.id,expectedAttackRevision:r.night.attackRevision});
   act('night',{useSkill:false});
  }
  if(['voting','revote'].includes(r.phase)&&owner.alive){
   const ids=r.phase==='revote'?r.council.tied:r.council.duel||live.map(p=>p.id);
   act('vote',{target:ids.find(x=>x!==owner.id)||ids[0]});
  }
  r.phaseStartedAt=1;assert(game.tick(r),r.phase);
 }
 assert.equal(r.phase,'ended');assert(['spy','ally'].includes(r.winner));
}
if(require.main===module){
 const stages=[0,0,0,0,0],n=Number(process.argv[2]||5000);let wins=0;
 for(let i=0;i<n;i++){
  const r=game.createAutoRoom('主将',true,true),hero=game.ALL_HEROES[i%12].id;
  game.expedition(r,hero);
  for(let j=0;j<10;j++){
   const m=r.expedition;
   assert.equal(r.players[0].heroId,hero);stages[m.stage-1]++;play(r);
   assert.equal(m.victory,r.winner===r.players[0].faction);
   if(m.victory&&m.stage===5){wins++;break}
   if(!m.victory&&!m.lives)break;
   game.expedition(r,null,m.victory?m.offers[i%3]:'again');
  }
 }
 console.log({n,stages,wins});
}
module.exports=play;
