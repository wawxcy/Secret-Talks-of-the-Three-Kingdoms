'use strict';
const g=require('../game.cjs'),assert=require('node:assert/strict'),test=require('node:test');
function check(i){
 const players=[0,1,2].map((id,j)=>({id:'p'+id,heroId:g.ALL_HEROES[(i+j)%16].id,alive:true,faction:'ally'}));
 const [a,b,c]=players,ballot={voter:b.id,originalTarget:c.id,masked:i%5===0};
 const r={players,day:2,lastVote:{day:1,ballots:[ballot],forced:i%7?[]:[b.id]},councilHistory:[{day:1,lines:[{actor:b.id,target:c.id,stance:-1}]}]};
 const lines=[...r.councilHistory[0].lines];
 const res=g.crossCheck(r,a,lines);
 assert.equal(res.length,Number(!!(i%5&&i%7)));
 b.faction=c.faction='spy';r.council={votes:{p1:'p2'}};r.botMemory={p1:[{skill:'guo',target:'p2'}]};
 assert.deepEqual(g.crossCheck(r,a,lines),res);
 c.alive=false;c.faction='ally';ballot.voter=a.id;ballot.masked=false;
 r.councilHistory[0].lines=[{actor:a.id,target:c.id,stance:1}];
 assert.match(g.crossCheck(r,a)[0].reason,/收回/);
 a.faction='spy';assert.match(g.crossCheck(r,a,[{actor:b.id,target:a.id,stance:1}])[0].reason,/1人质疑/);
}
for(let i=0;i<16;i++)test('推理修正与隐藏信息隔离 '+g.ALL_HEROES[i].name,()=>check(i+1));
if(process.argv.includes('--chains'))for(let i=0;i<200000;i++)check(i);
