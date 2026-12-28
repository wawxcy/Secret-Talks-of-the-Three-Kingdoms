'use strict';
// Separate non-practice rooms. All eight seats are scripted; no network or user saves.
const assert=require('node:assert/strict'),path=require.resolve('../game.cjs');
const mod={exports:{}};
let now=1900000000000;
require('node:vm').compileFunction(require('node:fs').readFileSync(path,'utf8')+'\nmodule.exports.beginNight=beginNight;',['module','require','Date'])(mod,require,{now:()=>now});
const g=mod.exports,count=Number(process.argv[2]||100);
for(let i=0;i<count;i++){
 const r=g.createAutoRoom('主',false,true);
 for(let k=1;k<8;k++)g.addPlayer(r,'席'+k);
 const tokens=r.players.map(p=>p.token);
 for(const p of r.players)p.simulated=true;
 r.lineup={mode:i%2?'random':'classic'};
 g.start(r);const deal=r.dealId;
 g.beginNight(r);
 for(let turn=0;turn<120&&r.phase!=='ended';turn++){now+=250000;g.tick(r)}
 assert.equal(r.phase,'ended');
 r.players[0].simulated=false;
 const owner=()=>g.authenticate(r,tokens[0]);
 g.action(r,owner(),{type:'reset'});
 assert.equal(r.phase,'lobby');assert.equal(r.dealId,null);assert.equal(r.winner,null);
 assert.deepEqual(r.players.map(p=>p.token),tokens);
 for(const p of r.players){assert(!p.heroId&&!p.faction);assert(!p.messages?.length)}
 for(const k of ['whispers','chat','voteHistory','councilHistory','nightHistory'])assert.equal(r[k].length,0);
 g.action(r,owner(),{type:'ready',ready:true});
 assert.equal(r.phase,'reading');assert.equal(r.gameNo,2);assert.notEqual(r.dealId,deal);
 assert.equal(r.players.filter(p=>p.faction==='spy').length,2);
 const state=g.serialize(r,owner());
 assert(!state.players.some(p=>p.id!==r.ownerId&&p.faction));
 if((i+1)%10000===0)console.log(i+1,'通过');
}
console.log('房间创建、终局、原席重开与身份隔离',count);
