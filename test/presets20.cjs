'use strict';
// Fixed seeds and a virtual clock. The same random stream starts each of three preset runs.
const assert=require('node:assert/strict'),path=require.resolve('../game.cjs'),mod={exports:{}};
let now,seed,n;
const rng={
 randomInt(max){
  seed=seed+0x6d2b79f5|0;
  let x=Math.imul(seed^seed>>>15,seed|1);
  x^=x+Math.imul(x^x>>>7,x|61);
  return Math.floor(((x^x>>>14)>>>0)*max/4294967296);
 },
 randomBytes:()=>({toString:()=> 'test-'+ ++n})
};
require('node:vm').compileFunction(require('node:fs').readFileSync(path,'utf8')+'\nmodule.exports.beginNight=beginNight;',['module','require','Date'])(mod,k=>k==='node:crypto'?rng:require(k),{now:()=>now});
const g=mod.exports,count=Number(process.argv[2]||10000);
assert(Number.isInteger(count)&&count>0);
for(const preset of ['beginner','standard','strategy']){
 let ally=0,days=0;
 for(let i=0;i<count;i++){
  now=1900000000000;seed=27000001+i;n=0;
  const r=g.createAutoRoom('演武',true,true),player=r.players[0];
  g.action(r,{player},{type:'preset',preset});
  g.action(r,{player},{type:'rhythm',mode:['quick','standard','deep'][i%3]});
  player.simulated=true;
  g.start(r);g.beginNight(r);
  for(let j=0;j<120&&r.phase!=='ended';j++){
   now+=250000;assert(g.tick(r));
   if(preset==='beginner'){
    assert.equal(r.council?.pacts?.length||0,0);
    assert.equal(r.whispers.length,0);
    assert(!r.scheme);
   }
  }
  assert.equal(r.phase,'ended');assert.equal(r.kits,preset==='strategy');
  assert.equal(r.omens.length>0,preset==='strategy');
  ally+=+(r.winner==='ally');days+=r.day;
 }
 console.log(JSON.stringify({preset,games:count,ally,days,allyPct:+(100*ally/count).toFixed(2)}));
}
