'use strict';
const g=require('../game.cjs'),test=require('node:test'),assert=require('node:assert/strict');
const act=(r,p,type,d={})=>g.action(r,{player:p},{type,...d});
function lobby(n=2){
 const r=g.createAutoRoom('主公',false,true);
 for(let i=1;i<n;i++)g.addPlayer(r,'宾客'+i);
 const [p,q,z]=r.players;return {r,p,q,z,doit:(type,d)=>act(r,p,type,d)};
}
for(const preset of ['beginner','standard','strategy','custom'])for(const n of [2,4,6,8])test('规则预设 '+preset+n,()=>{
 const {r,p,q,doit}=lobby(n);
 assert.throws(()=>act(r,q,'preset',{preset}));doit('preset',{preset});
 const view=g.serialize(r,{player:q});assert.equal(view.preset,preset);assert.equal(view.kits,preset==='strategy');
 if(n<8)doit('fillBots');
 for(const s of r.players)if(!s.simulated)act(r,s,'ready',{ready:true});
 assert.equal(r.phase,'reading');assert.throws(()=>doit('preset',{preset:'custom'}));
 for(const s of r.players)if(!s.simulated)act(r,s,'readCard');
 assert.equal(r.phase,'night');
 if(preset==='beginner')assert.equal(r.difficulty,'easy');
});
for(const type of ['declare','demoDeclare','whisper','propose','answerPact','releasePact','stratagem','scheme','answerScheme'])test('新手局禁用 '+type,()=>{
 const {r,doit}=lobby();doit('preset',{preset:'beginner'});assert.throws(()=>doit(type),/新手局/);
});

for(let n=2;n<=8;n++)for(const accept of [true,false])test('双方确认换座 '+n+accept,()=>{
 const {r,p,q,z,doit}=lobby(n);
 const token=p.token;
 doit('exchange',{id:q.id});const id=r.exchange.id;
 assert.throws(()=>doit('exchangeReply',{id,accept:true}));
 if(z)assert.throws(()=>act(r,z,'exchangeReply',{id,accept:true}));
 act(r,q,'exchangeReply',{id,accept});
 assert.equal(r.players[accept?1:0],p);assert.equal(p.seat,accept?2:1);
 assert.equal(g.authenticate(r,token).player.id,r.ownerId);assert.equal(r.exchange,null);
 assert.throws(()=>act(r,q,'exchangeReply',{id,accept}));
});
test('陪练增减保留房主',()=>{
 const {r,p,q,doit}=lobby();assert.throws(()=>act(r,q,'oneBot'));
 doit('oneBot');assert.equal(r.players.length,3);doit('kick',{playerId:r.players[2].id});
 assert.deepEqual(r.players,[p,q]);
});
test('换座超时不能应允',()=>{
 const {r,q,doit}=lobby();doit('exchange',{id:q.id});r.exchange.until=Date.now()-1;
 assert.throws(()=>act(r,q,'exchangeReply',{id:r.exchange.id,accept:true}));
});
test('临时管理员不能踢人、移交或查看房主身份',()=>{
 const {r,p,q}=lobby(3);p.seenAt=Date.now()-61000;
 g.advanceRequest(r,{player:q});assert.equal(r.steward,q.id);
 assert.throws(()=>act(r,q,'kick',{playerId:p.id}));assert.throws(()=>act(r,q,'handover',{id:q.id}));
 assert(!g.serialize(r,{player:q}).host);g.advanceRequest(r,{player:p});assert.equal(r.steward,null);
});

for(const [mode,sec] of [['quick',[30,60,20,20,10]],['standard',[45,120,35,35,20]],['deep',[75,180,60,60,30]]])
for(const [i,phase] of ['night','discussion','voting','revote','day_result'].entries())test('节奏 '+mode+phase,()=>{
 const {r,p,q,doit}=lobby(8);assert.throws(()=>act(r,q,'rhythm',{mode}));doit('rhythm',{mode});
 for(const a of r.players)act(r,a,'ready',{ready:true});
 for(const a of r.players)act(r,a,'readCard');
 r.phase=phase;
 assert.equal(g.serialize(r,{player:p}).duration,sec[i]);
 assert.throws(()=>doit('rhythm',{mode}));
});
