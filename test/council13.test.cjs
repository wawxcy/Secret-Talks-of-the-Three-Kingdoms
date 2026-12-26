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
test('十二将性格、阵营修正与图鉴相符',()=>{
 const styles=new Set(),fs=require('node:fs');
 const src=fs.readFileSync(require.resolve('../public/app.js'),'utf8');
 for(const h of g.ALL_HEROES){
 const a=g.disposition(h.id,'ally'),b=g.disposition(h.id,'spy');
 styles.add(a.style);assert(src.includes(a.style));assert.equal(a.deceit,0);assert.ok(b.deceit>0&&b.trust<=a.trust);
 for(const k of ['trust','vigilance','attack','risk','grudge','deceit'])assert.ok(b[k]>=1&&b[k]<=5);
 }
 assert.equal(styles.size,12);
});
test('变更阵营只影响本人决策，不公开伪装数值',()=>{
 const {p,view}=table();const before=view(4).players;p[0].faction='ally';p[6].faction='spy';
 assert.deepEqual(view(4).players,before);assert(!JSON.stringify(view(4)).includes('deceit'));
});
test('舌战三轮有原文、被问者和旁证者，拒绝假证、重复与越权',()=>{
 const {room,p,act,view}=table();room.phase='discussion';room.smartBots=true;
 for(const i of [2,3,4,5])p[i].simulated=true;
 const root={id:'root',day:1,actor:p[2].id,target:p[7].id,text:'我怀疑貂蝉。',stance:1};
 room.council.speeches=[root];
 const send=move=>act(1,'debate',{id:'root',move});
 assert.throws(()=>act(1,'debate',{id:'private',move:'press'}));send('press');assert.throws(()=>send('press'));
 send('back');send('audit');assert.throws(()=>act(0,'debate',{id:'root',move:'audit'}));
 const lines=view(1).council.speeches.slice(1);
 assert.equal(lines.length,10);assert.equal(lines.at(-1).round,3);
 assert.deepEqual(lines,view(6).council.speeches.slice(1));assert(!JSON.stringify(lines).includes('stance'));
});
