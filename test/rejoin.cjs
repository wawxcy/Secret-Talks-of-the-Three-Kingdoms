'use strict';
// Deterministic absence windows. Use only transient rooms with synthetic participants.
const assert=require('node:assert/strict'),game=require('../game.cjs');
const count=Number(process.argv[2]||1000);
for(let i=0;i<count;i++){
 let r=game.createAutoRoom('房主',false,true);
 for(let j=1;j<8;j++)game.addPlayer(r,'将'+j);
 const as=(p,type,x={})=>game.action(r,game.authenticate(r,p.token),{type,...x});
 as(r.players[0],'configure',{options:{talk:90,vote:35,watch:false,level:'normal',effects:'short',proxy:true}});
 for(const p of r.players)as(p,'ready',{ready:true});
 const index=i%8,token=r.players[index].token,phase=['reading','night','voting'][i%3];
 for(const p of r.players)if(phase!=='reading'||p.token!==token)as(p,'readCard');
 if(phase==='voting'){
  const spy=r.players.find(p=>p.faction==='spy'),target=r.players.find(p=>p.faction==='ally'&&p.token!==token);
  as(spy,'attack',{attackTarget:target.id,executor:spy.id,expectedAttackRevision:0});
  for(const p of r.players)as(p,'night',{useSkill:false});
  r.phaseStartedAt-=6000;assert(game.tick(r));as(r.players[0],'fastForward');
  for(const p of r.players.filter(p=>p.alive&&p.token!==token))as(p,'vote',{target:spy.id});
 }
 assert.equal(r.phase,phase);
 const other=game.authenticate(r,r.players[(index+1)%8].token);
 r.players[index].seenAt=Date.now()-55000;
 game.advanceRequest(r,other);assert(!r.players[index].proxy);
 r.players[index].seenAt=Date.now()-61000;
 game.advanceRequest(r,other);assert(r.players[index].proxy);
 const id=r.players[index].id;
 if(phase==='reading')assert.equal(r.phase,'night');
 if(phase==='night')assert(r.night.ready[id]);
 const choice=r.council.votes[id];if(phase==='voting')assert(choice);
 r=JSON.parse(JSON.stringify(r));const auth=game.authenticate(r,token);
 game.advanceRequest(r,auth);assert(!auth.player.simulated&&!auth.player.proxy);
 assert.equal(game.serialize(r,auth).you.id,id);
 if(phase==='voting')assert.equal(r.council.votes[id],choice);
}
console.log(count,'次接管、持久化后恢复原席及已交票核对通过');
