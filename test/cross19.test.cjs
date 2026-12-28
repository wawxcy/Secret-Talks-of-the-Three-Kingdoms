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

const app=require('node:fs').readFileSync(require('node:path').join(__dirname,'../public/app.js'),'utf8');
const read=Function(app.slice(app.indexOf('function readCouncil('),app.indexOf('function plainSpeech('))+';return readCouncil')();
const cast=g.ALL_HEROES.map((p,i)=>({...p,heroId:p.id,seat:i+1}));
function grammar(i){
 const p=cast[i%16],q=cast[(i+1)%16],n=p.name;
 const example=[['我没说'+n+'是内应','否认指控'],['先别投'+n+'，听听他的解释','暂缓放逐'],['如果'+n+'有问题，'+q.name+'也脱不了干系','条件假设'],[n+'，你为什么突然改票','追问票向'],['昨天'+n+'不是说查过他了吗','核对旧话'],['我刚才判断错了，'+n+'更可疑','改口']][Math.floor(i/16)%6];
 const x=read(example[0],cast,null,[{day:1,lines:[{actor:p.id,text:'已核对'}]}],2);
 assert.equal(x.target,p.id);assert.equal(x.nuance,example[1]);assert.equal(x.intent,x.nuance==='改口'?'accuse':'probe');
 if(x.nuance==='核对旧话')assert.match(x.reference,/已核对/);
}
for(let i=0;i<6;i++)test('语义拆分与历史关联 '+i,()=>{for(let j=0;j<16;j++)grammar(i*16+j)});
if(process.argv.includes('--grammar'))for(let i=0;i<100000;i++)grammar(i);
