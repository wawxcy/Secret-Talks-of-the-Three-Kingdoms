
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
test('推荐阵容避开仅靠反间或单鹰视配三项改票的组合，自选仍然可开局',()=>{
 const ids='diao guan liu lv sima sun zhang zhou'.split(' ');
 assert.equal(g.recommended(ids),false);
 assert.equal(g.recommended(ids.map(h=>h==='sima'?'zhao':h)),false);
 assert(g.recommended('guo liu lv sun zhang zhao zhou zhuge'.split(' ')));
 const r=g.createRoom();g.action(r,{host:true},{type:'lineup',mode:'custom',ids});assert(r.lineup.warning);
});
test('查验稀缺时，盟军关羽在首夜优先保护司马懿',()=>{
 const {room,p}=table();room.smartBots=true;
 p[2].heroId='zhou';p[3].simulated=p[4].simulated=true;
 g.action(room,{host:true},{type:'demoAuto'});
 assert.deepEqual(room.night.skills[p[4].id].targets,[p[3].id]);
 assert(room.night.skills[p[3].id]);
});

test('缺少查验时张飞不会无依据地打断己方调查',()=>{
 const {room,p}=table();room.smartBots=true;p[2].heroId='zhou';p[5].simulated=true;
 g.action(room,{host:true},{type:'demoAuto'});
 assert(!room.night.skills[p[5].id]);assert(room.night.ready[p[5].id]);
});

test('个人记忆区分援护、指控和持续互保，同日重复证词只计一次',()=>{
 const {room,p,view}=table(),[a,b,c,d]=p;
 const line=(x,y,stance)=>({actor:x.id,target:y.id,kind:'discussion',stance,text:'发言'});
 room.councilHistory=[1,2].map(day=>({day,lines:[line(a,b,-1),line(b,a,-1),line(b,a,-1),line(c,a,1)],evidence:[]}));
 const m=g.recollect(room,a);assert.equal(m.get(b.id).help,2);assert.equal(m.get(c.id).against,2);
 assert.equal(g.recollect(room,d).get(b.id).paired,1);
 const response=hero=>{const map=new Map();g.memoryInfluence(room,{...a,heroId:hero},(id,delta)=>map.set(id,delta));return map};
 assert(response('liu').get(b.id)<response('cao').get(b.id));assert(response('zhang').get(c.id)>response('sima').get(c.id));
 assert(!JSON.stringify(view(2)).includes('"paired"'));
});
test('交换未公开阵营和其他人的私密报告，不改变观察者的公开记忆',()=>{
 const {room,p}=table();
 room.councilHistory=[{day:1,lines:[],evidence:[{actor:p[2].id,broken:true}]}];
 const old=g.recollect(room,p[5]);[p[0].faction,p[2].faction]=[p[2].faction,p[0].faction];
 room.botMemory[p[2].id]=[{skill:'guo',spy:true,target:p[3].id}];
 assert.deepEqual(g.recollect(room,p[5]),old);
});

test('内应六种局势仅由同伴、公开发言和自身查验触发',()=>{
 const {room,p,view}=table();room.phase='discussion';
 const plan=()=>g.spyPlan(room,p[0]).mode;
 const say=(i,j)=>room.council.speeches.push({id:'s'+i,actor:p[i].id,target:p[j].id,stance:1,text:'疑'});
 assert.equal(plan(),'wait');assert.equal(g.spyPlan(room,p[2]),null);
 say(2,3);assert.equal(plan(),'duel');p[6].skillUsed=true;assert.equal(plan(),'divide');
 room.botMemory[p[0].id]=[{day:room.day,skill:'sima',target:p[2].id}];assert.equal(plan(),'bluff');
 say(3,1);assert.equal(plan(),'cover');say(4,1);assert.equal(plan(),'sacrifice');
 room.council.votes[p[2].id]=p[0].id;assert.equal(plan(),'sacrifice');
 const line=g.tacticalSpeech(room,p[0]);assert.equal(line.target,p[1].id);
 room.council.speeches.push({...line,actor:p[0].id,mode:plan(),lure:true});
 for(const i of [0,1,2])assert(!/sacrifice|lure|botMemory/.test(JSON.stringify(view(i))));
});
test('内应不会为取信而在四人平局主动牺牲同伴',()=>{
 const {p,room}=table();p.slice(4).forEach(a=>a.alive=false);
 room.council.speeches=p.slice(2,4).map(a=>({actor:a.id,target:p[1].id,stance:1}));
 assert.equal(g.spyPlan(room,p[0]).mode,'cover');
});

test('对质引文只使用公开记录，拒绝伪造、越权、重复与超额',()=>{
 const {room,p,act,view}=table();room.phase='discussion';room.smartBots=true;p[2].simulated=true;
 const ref={kind:'speech',day:1,id:'s1',text:'篡改'};
 const cite=(mode,record=ref)=>act(4,'confront',{ref:record,mode});
 assert.throws(()=>cite('why'));assert.throws(()=>cite('why',{kind:'first',day:1,id:p[2].id}));
 room.council.speeches.push({id:'s1',day:1,actor:p[2].id,target:p[1].id,text:'请刘备作证',stance:0});
 cite('why');const publicLine=view(3).council.speeches.at(-2);
 assert.match(publicLine.text,/请刘备作证/);assert(!JSON.stringify(publicLine).includes('篡改'));
 assert.throws(()=>cite('why'));cite('counter');cite('accept');assert.throws(()=>cite('accuse'),/三次/);
});
test('军令状、首投及加投分别引用，强制弃票如实标记',()=>{
 const {room,p,act}=table();room.phase='discussion';room.day=2;room.smartBots=true;p[2].simulated=true;
 const id=p[2].id, day=1;
 room.lastVote={day,ballots:[{voter:id,finalTarget:p[0].id}],revote:{ballots:[{voter:id,finalTarget:null}],forced:[id]}};
 room.declarations=[{actor:id,day,kind:'vote',target:p[0].id}];
 for(const kind of ['first','order','runoff'])act(1,'confront',{mode:'why',ref:{id,kind,day}});
 const words=room.council.speeches.map(x=>x.text).join('');
 assert.match(words,/首投投给曹操/);assert.match(words,/承诺首投曹操/);assert.match(words,/加投未交/);
 assert.match(room.council.speeches.at(-1).text,/加投/);
});

const app=require('node:fs').readFileSync(require.resolve('../public/app.js'),'utf8');
const calculate=require('node:vm').compileFunction(app.slice(app.indexOf('function branchResult('),app.indexOf('function branchPanel('))+'\nreturn branchResult;')();
test('改票分支不改变原票，原样重算与离间、双票、平票、制衡、替死的实际引擎一致',()=>{
 for(let i=0;i<160;i++){
  const {room,p}=table();p[5].heroId='sun';
  room.phase='discussion';g.castSkill(room,p[0]);room.phase='voting';
  p.forEach((a,j)=>g.vote(room,a,i%13===0?null:p[(i*(j+1)+j*j)%5].id));
  g.lockVotes(room);g.castSkill(room,p[7],[p[2].id,p[3].id]);
  if(room.phase==='balance')g.castSkill(room,p[5]);
  while(room.phase==='defense')g.action(room,{host:true},{type:'next'});
  if(room.phase==='revote'){
    const list=room.council.tied;p.forEach((a,j)=>g.vote(room,a,list[(i+j)%list.length]));g.lockVotes(room);
  }
  if(room.phase==='rescue')g.castSkill(room,p[1]);
  room.phase='ended';
  const game=g.serialize(room,{host:true}),copy=JSON.stringify(game);
  const result=calculate(game,1);
  assert.deepEqual(result.first,room.lastVote.counts);
  if(room.lastVote.revote)assert.deepEqual(result.recast,room.lastVote.revote.counts);
  assert.equal(result.executed,room.lastVote.executed);
  const edit={voter:p[2].id,target:null}, changed=calculate(game,1,edit);
  assert.deepEqual(changed,calculate(game,1,edit));assert.equal(JSON.stringify(game),copy);
 }
});
test('未终局不推演，搦战限制和弃票仍生效',()=>{
 const {room,p,view}=table();assert.throws(()=>calculate(view(1),1));
 room.phase='discussion';g.castSkill(room,p[6],[p[2].id]);room.phase='voting';p[7].skillUsed=true;
 p.forEach(a=>g.vote(room,a,null));g.lockVotes(room);room.phase='ended';
 assert.throws(()=>calculate(view(1),1,{voter:p[2].id,target:p[5].id}));
 assert.equal(calculate(view(1),1,{voter:p[2].id,target:p[6].id}).executed,p[6].id);
});

test('跨日对质只引用当日军令状和首投，搦战造成的被迫转投免评',()=>{
 const {room,p,act,view}=table(),bot=p[2];bot.simulated=true;room.smartBots=true;room.phase='discussion';room.day=2;
 const ref={kind:'order',day:1,id:bot.id};
 room.declarations=[{day:1,actor:bot.id,kind:'vote',target:p[3].id}];
 room.lastVote={day:1,duel:[p[6].id,p[4].id],ballots:[{voter:bot.id,originalTarget:p[4].id,finalTarget:p[4].id}]};
 act(0,'confront',{mode:'why',ref});
 assert.match(view(4).council.speeches.at(-1).text,/搦战只准投吕布、关羽/);
 assert.throws(()=>act(0,'confront',{mode:'why',ref:{...ref,day:2}}));
});
test('所有存活席看到同一对质原文，未公开的票和私信不能被引用',()=>{
 const {room,p,act,view}=table();room.phase='discussion';room.smartBots=true;p[2].simulated=true;
 p[2].messages.push({id:'private',day:1,text:'密信甲'});
 room.council.votes[p[2].id]=p[4].id;
 assert.throws(()=>act(1,'confront',{mode:'why',ref:{kind:'speech',day:1,id:'private'}}));
 assert.throws(()=>act(1,'confront',{mode:'why',ref:{kind:'first',day:1,id:p[2].id}}));
 room.council.speeches=[{id:'visible',actor:p[2].id,target:p[5].id,day:1,text:'我怀疑张飞。',source:'private',stance:1}];
 act(1,'confront',{mode:'why',ref:{kind:'speech',day:1,id:'visible'}});
 const lines=view(0).council.speeches;
 for(const i of p.keys()){
   const council=view(i).council;assert.deepEqual(council.speeches,lines);
   assert(!/private|密信甲|botMemory|citeKey|stance/.test(JSON.stringify(council)));
 }
});
test('同一局每一张首投和加投原样输入，均复现制衡后的结果',()=>{
 const {room,p}=table();room.phase='voting';p[5].heroId='sun';p[7].skillUsed=true;
 for(let i=0;i<8;i++)g.vote(room,p[i],p[i<5?2:3].id);
 g.lockVotes(room);g.castSkill(room,p[5]);
 for(let i=0;i<8;i++)g.vote(room,p[i],p[i<5?3:2].id);
 g.lockVotes(room);g.castSkill(room,p[1]);room.phase='ended';
 const game=g.serialize(room,{host:true}),v=game.lastVote,orig=calculate(game,1);
 for(const round of ['first','runoff'])for(const b of (round==='first'?v:v.revote).ballots){
  assert.deepEqual(calculate(game,1,{round,voter:b.voter,target:b.originalTarget}),orig);
 }
 assert.equal(orig.executed,p[1].id);
 assert.throws(()=>calculate(game,1,{round:'runoff',voter:p[0].id,target:p[0].id}));
});

test('两套预设与两组待观察阵容分开标记，手动选择不受限制',()=>{
 const r=g.createRoom();
 for(const [str,watch] of [
  ['diao guan guo sun zhang zhao zhou zhuge',false],
  ['guo liu lv sun zhang zhao zhou zhuge',false],
  ['cao guo liu lv sima sun zhao zhou',true],
  ['diao guan liu lv sima sun zhang zhou',true]
 ]){
   const ids=str.split(' ');
   g.action(r,{host:true},{type:'lineup',mode:'custom',ids});
   assert.equal(r.lineup.watch,watch);
   assert.deepEqual(r.lineup.ids,ids);
 }
});
