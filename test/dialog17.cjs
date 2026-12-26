'use strict';
const g=require('../game.cjs'),assert=require('node:assert/strict');
const r=g.createAutoRoom('主将',true,true),[a,b,c]=r.players;
Object.assign(r,{day:2,phase:'discussion',council:{speeches:[]},councilHistory:[]});
a.heroId='cao';c.heroId='guan';
const moods=new Set();
for(let i=0;i<100000;i++){
 b.heroId=g.ALL_HEROES[i%16].id;
 const move=['back','press','proof','withdraw','audit'][Math.floor(i/16)%5];
 const turn={target:b.id,actor:a.id,intent:'debate',topic:'A',position:move};
 r.council.speeches=[...([0,1].includes(Math.floor(i/80)%3)?[]:[{...turn,position:'press'}]),turn];
 const target=[b.id,null,c.id][Math.floor(i/240)%3];
 r.lastVote={day:1,ballots:[{voter:a.id,originalTarget:target,finalTarget:target}],forced:i%7?[]:[a.id]};
 const broken=i%11===0;
 r.councilHistory=[{day:1,evidence:broken?[{actor:a.id,broken:true,fact:'昨日背约。'}]:[]}];
 const result=g.reaction(r,b,turn);moods.add(result.mood);
 const name=g.ALL_HEROES.find(x=>x.id===(target===b.id?b:c).heroId).name;
 assert.equal(result.evidence,broken?'昨日背约。':i%7?'第1日首投'+(target?'投给'+name:'弃票'):'');
 b.faction=b.faction==='spy'?'ally':'spy';r.council.votes={[a.id]:b.id};r.botMemory={[b.id]:[{text:'密令'}]};
 assert.deepEqual(g.reaction(r,b,turn),result);
}
assert.equal(moods.size,6);console.log('十万次公开证据复核通过',...moods);
