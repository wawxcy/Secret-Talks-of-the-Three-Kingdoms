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
