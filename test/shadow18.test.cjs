'use strict';
const g=require('../game.cjs'),assert=require('node:assert/strict'),test=require('node:test');
function check(i){
 const bot={heroId:g.ALL_HEROES[i%16].id,id:'a',faction:'ally'},target={id:'b',alive:true,faction:'spy'},dead={id:'c',alive:false,faction:i%3?'ally':'spy'};
 const room={players:[bot,target,dead],day:2,lastVote:{day:1,executed:'c',ballots:[{voter:'b',finalTarget:'c'}],forced:i%5?[]:['b'],pacts:i%7?[]:[{actor:'b',broken:true}]}};
 const lines=[{actor:'b',target:'a',stance:1},{actor:'b',target:'a',stance:i%2?1:-1}];
 const run=()=>g.scrutiny(room,bot,new Map([['b',i%11?0:-500]]),lines);
 const before=run();target.faction='ally';room.council={votes:{b:'a'}};room.botMemory={b:[{spy:true}]};
 assert.deepEqual(run(),before);
 assert.equal(before.some(x=>x.reasons.some(s=>s.includes('相反'))),i%2===0);
 if(!(i%11)&&before.length)assert.equal(before[0].delta,0);
}
for(let i=0;i<16;i++)test('推理档案隔离 · '+g.ALL_HEROES[i].name,()=>check(i));
if(process.argv.includes('--stress')){for(let i=0;i<200000;i++)check(i);console.log('200000 次隔离与修正通过')}
