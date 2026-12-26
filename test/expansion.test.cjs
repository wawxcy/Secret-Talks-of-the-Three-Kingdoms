'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), g=require('../game.cjs');
const host={host:true}, auth=player=>({player,host:false});
function table(){
  const r=g.createRoom();
  for(let i=0;i<8;i++) g.addPlayer(r,'客'+i).lobbyReady=true;
  return r;
}
function match(){
  const r=table();g.start(r);g.action(r,host,{type:'next'});
  const ids=['zhou','sun','zhao','guo','guan','liu','zhang','diao'];
  r.players.forEach((p,i)=>Object.assign(p,{heroId:ids[i],faction:i<2?'spy':'ally'}));
  r.night.attack={executor:r.players[0].id,target:r.players[5].id};
  return r;
}
const skip=r=>g.action(r,host,{type:'skipSkill'});
test('龙胆代死，守义优先，断喝阻断',()=>{
  for(const side of [null,4,6]){
    const r=match(),p=r.players;
    g.castSkill(r,p[2],[p[5].id]);
    if(side)g.castSkill(r,p[side],[p[side===4?5:2].id]);
    g.resolveNight(r);
    assert.equal(p[2].alive,!!side);assert.equal(p[5].alive,side!==6);
    assert.equal(r.nightHistory[0].escort,side?undefined:p[2].id);
  }
});
test('遗计只有出局郭嘉能给另一存活者送信，旁观者无明文',()=>{
  const r=match(),p=r.players;r.night.attack.target=p[3].id;g.resolveNight(r);
  assert.equal(r.phase,'bequest');assert.throws(()=>g.castSkill(r,p[2],[p[1].id,p[4].id]));
  assert.throws(()=>g.castSkill(r,p[3],[p[1].id,p[1].id]));
  g.castSkill(r,p[3],[p[1].id,p[4].id]);assert.equal(r.phase,'discussion');
  assert.match(g.serialize(r,auth(p[4])).you.messages.at(-1).text,/内应/);
  assert(!JSON.stringify(g.serialize(r,auth(p[5]))).includes('遗计密信'));
});
test('反间秘密提交、断线恢复、终局披露',()=>{
  let r=match();r.phase='discussion';const p=r.players;
  g.castSkill(r,p[0],[p[2].id,p[3].id]);
  const answer=i=>g.action(r,auth(r.players[i]),{type:'suspect',target:p[5].id});
  assert.throws(()=>answer(1));answer(2);assert.throws(()=>answer(2));
  assert.equal(g.serialize(r,auth(p[2])).you.suspicion,p[5].id);
  assert(!JSON.stringify(g.serialize(r,auth(p[1])).inquiry).includes(p[5].id));
  r=JSON.parse(JSON.stringify(r));answer(3);
  assert.equal(r.phase,'discussion');assert.equal(g.serialize(r,auth(r.players[1])).inquiry.same,true);
  r.phase='ended';assert.deepEqual(g.serialize(r,host).recap.extraEvents[0].choices,[p[5].id,p[5].id]);
});
test('反间超时未齐作废且恢复当日军议',()=>{
  const r=match();r.phase='discussion';r.auto=true;
  g.castSkill(r,r.players[0],r.players.slice(2,4).map(p=>p.id));r.phaseStartedAt=0;
  assert(g.tick(r));assert.equal(r.council.inquiry.same,null);assert.equal(r.phase,'discussion');
});
test('离间减票后制衡包含所有次高者，再投不再制衡，最后可替死',()=>{
  const r=match(),p=r.players;r.phase='voting';
  p.forEach((a,i)=>g.vote(r,a,p[[3,3,3,3,4,4,1,1][i]].id));g.lockVotes(r);
  g.castSkill(r,p[7],[p[0].id,p[1].id]);assert.equal(r.phase,'balance');
  assert.deepEqual(r.council.shortlist,[p[1].id,p[3].id,p[4].id]);
  g.castSkill(r,p[1]);assert.equal(r.phase,'revote');assert.equal(g.serialize(r,host).phaseName,'制衡加投');assert.throws(()=>g.vote(r,p[0],p[2].id));
  p.forEach((a,i)=>g.vote(r,a,p[i<5?4:1].id));g.lockVotes(r);
  assert.equal(r.phase,'rescue');g.castSkill(r,p[5]);assert(!p[5].alive && p[4].alive);
});
test('无正次高不制衡，放逐遗计结束后进入白天结算',()=>{
  const r=match(),p=r.players;r.phase='voting';
  p.forEach(a=>g.vote(r,a,p[3].id));g.lockVotes(r);skip(r);assert.equal(r.phase,'rescue');
  skip(r);assert.equal(r.phase,'bequest');skip(r);assert.equal(r.phase,'day_result');
});

test('12870 种自选阵容均可发牌，非法或越权改阵容拒绝',()=>{
  const r=table();let count=0;
  const pick=ids=>g.action(r,host,{type:'lineup',mode:'custom',ids});
  assert.throws(()=>pick(Array(8).fill('liu')));
  assert.throws(()=>g.action(r,auth(r.players[0]),{type:'lineup',mode:'draft'}));
  for(let mask=0;mask<65536;mask++){
    const ids=g.ALL_HEROES.filter((_,i)=>mask&(1<<i)).map(h=>h.id);if(ids.length!==8)continue;
    pick(ids);r.players.forEach(p=>p.lobbyReady=true);g.start(r);
    assert.deepEqual(new Set(r.players.map(p=>p.heroId)),new Set(ids));
    g.action(r,host,{type:'reset'});count++;
  }
  assert.equal(count,12870);
});
test('轮选候选仅当事人和主持人可见，最后才分阵营，撤销可还原',()=>{
  const r=table();r.lineup={mode:'draft'};g.start(r);
  for(let i=0;i<8;i++){
    const a=auth(r.players[i]),b=auth(r.players[(i+1)%8]),choices=g.serialize(r,a).draft.choices;
    assert.equal(new Set(choices).size,3);assert.deepEqual(g.serialize(r,b).draft.choices,[]);
    assert(r.players.every(p=>!p.faction));const act={type:'pickHero',hero:choices[0]};
    assert.throws(()=>g.action(r,b,act));g.action(r,a,act);
  }
  assert.equal(new Set(r.players.map(p=>p.heroId)).size,8);assert.equal(r.players.filter(p=>p.faction==='spy').length,2);
  g.action(r,host,{type:'undo'});assert.equal(r.draft.picked.length,7);assert(r.players.every(p=>!p.faction));
});
test('随机阵容满足约束，自动主持超时与演示席自动选将',()=>{
  for(let i=0;i<100;i++){
    const r=table();r.lineup={mode:'random'};g.start(r);assert(g.recommended(r.players.map(p=>p.heroId)));
  }
  const r=table();r.auto=true;r.lineup={mode:'draft'};r.players.slice(1).forEach(p=>p.simulated=true);
  g.start(r);r.phaseStartedAt=0;g.tick(r);assert.equal(r.phase,'reading');
});

test('智能郭嘉托付密信，仅收信演示席新增记忆',()=>{
  const r=match(),p=r.players;r.night.attack.target=p[3].id;
  r.players.forEach(a=>a.simulated=true);r.auto=r.smartBots=true;g.resolveNight(r);
  assert.equal(r.phase,'bequest');r.phaseStartedAt=0;g.tick(r);
  const letter=r.extraEvents.find(e=>e.kind==='guo');assert(letter);
  const learned=p.filter(a=>r.botMemory[a.id]?.some(n=>n.skill==='guo'));
  assert.deepEqual(learned.map(a=>a.id),[letter.recipient]);
  for(const a of p)assert(!JSON.stringify(g.serialize(r,auth(a))).includes('botMemory'));
});
test('智能孙权救同伴，真人孙权超时不被代操作',()=>{
  for(const simulated of [true,false]){
    const r=match(),p=r.players;r.phase='voting';p[1].simulated=simulated;
    p.forEach((a,i)=>g.vote(r,a,p[i<5?0:4].id));g.lockVotes(r);skip(r);
    r.auto=r.smartBots=true;r.phaseStartedAt=0;g.tick(r);
    assert.equal(r.phase,simulated?'revote':'rescue');assert.equal(p[1].skillUsed,simulated);
  }
});
test('反间自动密选只记录自己的选择，结果不含选票',()=>{
  const r=match(),p=r.players;r.phase='discussion';r.auto=r.smartBots=true;
  p[2].simulated=p[3].simulated=true;g.castSkill(r,p[0],[p[2].id,p[3].id]);
  const answers=r.intrigue.answers;r.phaseStartedAt=0;g.tick(r);
  for(const a of p.slice(2,4))assert.equal(r.botMemory[a.id].at(-1).target,answers[a.id]);
  assert.deepEqual(Object.keys(g.serialize(r,auth(p[0])).inquiry).sort(),['actor','same','targets']);
});

test('四个新挑战逐一判定，重开不残留武将或通关结果',()=>{
 for(const [mission,hero] of Object.entries({escort:'zhao',inquiry:'zhou',letter:'guo',balance:'sun'})){
  const r=g.createAutoRoom('主',true,true),p=r.players[0],a=auth(p);
  const send=(type,data={})=>g.action(r,a,{type,...data});
  send('practiceSettings',{difficulty:'normal',mission});send('ready',{ready:true});
  assert.equal(p.heroId,hero);assert.equal(p.faction,'ally');assert.equal(new Set(r.players.map(x=>x.heroId)).size,8);
  const spy=r.players.find(x=>x.faction==='spy').id;
  r.phase='ended';r.winner='ally';assert.equal(g.serialize(r,a).training.passed,false);
  r.lastVote={day:1,ballots:[{voter:p.id,finalTarget:spy}],executed:spy,candidate:spy};
  if(hero==='zhao')r.nightHistory=[{day:1,escort:p.id,skills:[]}];
  if(hero==='zhou')r.extraEvents=[{kind:'zhou',day:1,actor:p.id,same:false}];
  if(hero==='guo')r.extraEvents=[{kind:'guo',day:1,actor:p.id,checked:spy}];
  if(hero==='sun')r.lastVote.balance={actor:p.id,original:p.id};
  assert.equal(g.serialize(r,a).training.passed,true);
  send('reset');assert.equal(g.serialize(r,a).training.passed,null);assert(!p.heroId);
 }
});

test('成就去重、跨 200 局保留、重载与撤销恢复',()=>{
  const app=require('node:fs').readFileSync(require.resolve('../public/app.js'),'utf8');
  const logic=require('node:vm').compileFunction(app.slice(app.indexOf('const careerKey ='),app.indexOf('function showCareer('))+
    '\nreturn {logCareer,medalPanel,careerRows}', ['window','galleryHeroes','evaluateSeat']);
  const data=new Map(), win={localStorage:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)}};
  const open=()=>logic(win,g.ALL_HEROES,()=>({title:'练习',hit:true}));
  const me={id:'a',heroId:'lv',faction:'ally'},enemy={id:'b',faction:'spy'};
  const vote={duel:['a','b'],ballots:[{voter:'a',finalTarget:'b'}],executed:'b'};
  const end={dealId:'first',stepId:'one',phase:'ended',you:me,players:[me,enemy],heroes:g.ALL_HEROES,
    voteHistory:[vote,vote],winner:'ally',recap:{verdicts:[{actor:'a',match:true}]}};
  let ui=open();ui.logCareer(null,end);ui.logCareer(null,end);
  assert.equal(ui.careerRows().length,1);assert.match(ui.medalPanel(),/已达成 · 无双飞将/);
  ui.logCareer(end,{...end,phase:'voting'});assert.equal(ui.careerRows().length,0);
  assert.doesNotMatch(ui.medalPanel(),/已达成 · 无双飞将/);ui.logCareer(null,end);
  for(let i=0;i<210;i++){
    me.heroId=g.ALL_HEROES[Math.min(i,11)].id;
    ui.logCareer(null,{...end,dealId:'test'+i,voteHistory:[],recap:{verdicts:[]}});
  }
  ui=open();assert.equal(ui.careerRows().length,200);
  for(const n of ['火眼金睛','一诺千金','无双飞将','十二将通晓'])assert(ui.medalPanel().includes('已达成 · '+n));
});
