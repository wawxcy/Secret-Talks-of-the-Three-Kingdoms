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
 const p=cast[i%16],q=cast[(i%16+1+Math.floor(i/96)%15)%16];
 const lineup=[p,q,...cast.filter(h=>h!==p&&h!==q).slice(0,6)];
 const lead=Math.floor(i/1440)%8;
 const seats=lineup.map((h,j)=>({...h,seat:(lead+j)%8+1}));
 const n=Math.floor(i/11520)%2?p.name:(lead+1)+(i%2?'号':'席');
 const example=[['我没说'+n+'是内应','否认指控'],['先别投'+n+'，听听他的解释','暂缓放逐'],['如果'+n+'有问题，'+q.name+'也脱不了干系','条件假设'],[n+'，你为什么突然改票','追问票向'],['昨天'+n+'不是说查过他了吗','核对旧话'],['我刚才判断错了，'+n+'更可疑','改口']][Math.floor(i/16)%6];
 const prefix=['诸位，','请听我说。','先听我一言，','等等！','主公，'][Math.floor(i/23040)%5];
 const x=read(prefix+example[0],seats,null,[{day:1,lines:[{actor:p.id,text:'已核对'}]}],2);
 assert.equal(x.target,p.id);assert.equal(x.nuance,example[1]);assert.equal(x.intent,x.nuance==='改口'?'accuse':'probe');
 if(x.nuance==='核对旧话')assert.match(x.reference,/已核对/);
}
for(let i=0;i<6;i++)test('语义拆分与历史关联 '+i,()=>{for(let j=0;j<16;j++)grammar(i*16+j)});
if(process.argv.includes('--grammar'))for(let i=0;i<100000;i++)grammar(i);

function desk(){
 const r=g.beginStory(0),[p,q,z]=r.players;
 r.phase='discussion';r.council={speeches:[],pacts:[],votes:{}};q.simulated=false;
 const send=(a,mode,more={})=>g.action(r,{player:a},{type:'whisper',mode,id:r.whispers?.at(-1)?.id,...more});
 return {r,p,q,z,send};
}
function sealed(i){
 const {r,p,q,z,send}=desk();z.simulated=false;
 send(p,'invite',{target:q.id});send(q,'yes');
 const text='只说给你听'+i;
 send(p,'talk',{text,index:0});
 assert.equal(g.privateTalks(r,z).length,0);assert.equal(g.privateTalks(r,null).length,0);
 assert.equal(g.privateTalks(r,q)[0].lines[0].text,text);
 if(i%4===0){r.phase='ended';assert.equal(g.privateTalks(r,z).length,1)}
}
if(process.argv.includes('--sealed'))for(let i=0;i<(process.argv.includes('--double')?200000:100000);i++)sealed(i);
for(const h of g.ALL_HEROES)test('密谈边界 '+h.name,()=>{
 const {r,p,q,z,send}=desk();q.heroId=h.id;z.simulated=false;
 send(p,'invite',{target:q.id});
 assert.throws(()=>send(z,'yes'));assert.throws(()=>send(p,'yes'));
 send(q,'yes');assert.throws(()=>send(p,'invite',{target:z.id}));
 for(let i=0;i<6;i++){
  const who=i%2?q:p;send(who,'talk',{text:'私密文本',index:i});assert.throws(()=>send(who,'talk',{text:'重复',index:i}));
 }
 assert.throws(()=>send(p,'talk',{text:'第七句',index:6}));
 assert(!JSON.stringify(g.serialize(r,{player:z})).includes('私密文本'));
 assert(JSON.stringify(g.serialize(r,{player:q})).includes('私密文本'));
 assert(!JSON.stringify(g.serialize(r,{spectator:true})).includes('私密文本'));
 r.phase='ended';assert.equal(g.privateTalks(r,z)[0].lines.length,6);
});
test('密谈婉拒及过期',()=>{
 const {r,p,q,send}=desk();send(p,'invite',{target:q.id});send(q,'no');assert.throws(()=>send(q,'yes'));
 r.day++;assert.throws(()=>send(p,'talk',{text:'昨天',index:0}));
});

for(const kind of ['report','frame','feign','cut','shield','bait'])for(const faction of ['ally','spy'])test('口供与真实记录分离 '+kind+faction,()=>{
 const {r,p,q}=desk();r.day=2;p.faction=faction;r.lastVote={day:1,ballots:[{voter:q.id,originalTarget:p.id,finalTarget:p.id}],forced:[]};
 const act=()=>g.action(r,{player:p},{type:'stratagem',target:q.id,kind,quote:'伪造票据'});
 const backup=JSON.stringify(r.lastVote);act();
 const root=r.council.speeches[0];assert.match(root.text,/待核口供/);assert(!root.text.includes('伪造票据'));
 assert.equal(JSON.stringify(r.lastVote),backup);assert.throws(act);
 if(kind==='frame')assert.match(root.text,/第1日首投/);
});
test('禁言、首日和伪造引用均无法发布嫁祸',()=>{
 const {r,p,q}=desk();const act=kind=>g.action(r,{player:p},{type:'stratagem',target:q.id,kind});
 assert.throws(()=>act('frame'));assert.throws(()=>act('__proto__'));r.muted=[p.id];assert.throws(()=>act('report'));
});

for(const h of g.ALL_HEROES)test('纵横六变与密使 '+h.name,()=>{
 const r=g.createAutoRoom('演练',true,true);g.eventsConfig(r,'tides');
 assert.deepEqual(r.events.keys,['fog','drums','messenger','urgent','beacon','renew']);
 g.eventsConfig(r,'classic');assert.equal(r.events.keys.length,0);
 const x=desk();x.q.heroId=h.id;x.r.weather={key:'messenger'};
 for(const target of [x.q.id,x.z.id])x.send(x.p,'invite',{target});
 assert.throws(()=>x.send(x.p,'invite',{target:x.q.id}));
});
for(const answer of ['yes','no'])test('双方解约 '+answer,()=>{
 const {r,p,q,z}=desk();z.simulated=false;r.weather={key:'renew'};
 const pact={id:'a',actor:p.id,peer:q.id,target:z.id,kind:'joint',status:'sealed'};r.council.pacts=[pact];
 const act=(a,answer)=>g.action(r,{player:a},{type:'releasePact',answer,id:'a'});
 assert.throws(()=>act(z,'ask'));act(p,'ask');assert.throws(()=>act(p,'yes'));act(q,answer);
 assert.equal(pact.status,answer==='yes'?'released':'sealed');assert.throws(()=>act(q,'yes'));
});
test('烽火连营首次质询免费',()=>{
 const {r,p,q}=desk();r.weather={key:'beacon'};
 r.council.speeches=Array.from({length:3},()=>({actor:p.id,intent:'probe'}));
 const ask=key=>g.action(r,{player:p},{type:'interrogate',key,target:q.id});
 ask('night');assert(r.council.speeches.at(-1).freeQuestion);assert.throws(()=>ask('pledge'));
});

const portrait=Function("const lite=false;"+app.slice(app.indexOf('const faceOrder='),app.indexOf('function spotlight('))+';return expression')();
for(const h of g.ALL_HEROES)test('三组神态对应 '+h.name,()=>{
 const poses=['愤怒','冷笑','惊讶'].map(k=>portrait(h.id,k));
 assert(poses.every(x=>x.includes('mood-face')));assert.equal(new Set(poses).size,3);
});
const decisive=Function(app.slice(app.indexOf('function decidingBallots('),app.indexOf('function rulesPanel('))+';return decidingBallots')();
test('关键票按票重计算并保护隐藏投票',()=>{
 const r={counts:{a:4,b:2},ballots:[{finalTarget:'a',weight:2,voter:'d'},{finalTarget:'a',weight:1,voter:'c'}]};
 assert.deepEqual([...decisive(r)],['d']);r.fog=true;assert.equal(decisive(r).size,0);r.fog=false;
 r.ballots[0].masked=true;assert.equal(decisive(r).size,0);
});
