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

for(let n=2;n<=8;n++)for(const accept of [true,false])test('双方确认换座 '+n+accept,()=>{
 const {r,p,q,z,doit}=lobby(n);
 const token=p.token;
 doit('exchange',{id:q.id});const id=r.exchange.id;
 assert.throws(()=>doit('exchangeReply',{id,accept:true}));
 if(z)assert.throws(()=>act(r,z,'exchangeReply',{id,accept:true}));
 act(r,q,'exchangeReply',{id,accept});
 assert.equal(r.players[accept?1:0],p);assert.equal(p.seat,accept?2:1);
 assert.equal(g.authenticate(r,token).player.id,r.ownerId);assert.equal(r.exchange,null);
 assert.throws(()=>act(r,q,'exchangeReply',{id,accept}));
});
test('陪练增减保留房主',()=>{
 const {r,p,q,doit}=lobby();assert.throws(()=>act(r,q,'oneBot'));
 doit('oneBot');assert.equal(r.players.length,3);doit('kick',{playerId:r.players[2].id});
 assert.deepEqual(r.players,[p,q]);
});
test('换座超时不能应允',()=>{
 const {r,q,doit}=lobby();doit('exchange',{id:q.id});r.exchange.until=Date.now()-1;
 assert.throws(()=>act(r,q,'exchangeReply',{id:r.exchange.id,accept:true}));
});
test('临时管理员不能踢人、移交或查看房主身份',()=>{
 const {r,p,q}=lobby(3);p.seenAt=Date.now()-61000;
 g.advanceRequest(r,{player:q});assert.equal(r.steward,q.id);
 assert.throws(()=>act(r,q,'kick',{playerId:p.id}));assert.throws(()=>act(r,q,'handover',{id:q.id}));
 assert(!g.serialize(r,{player:q}).host);g.advanceRequest(r,{player:p});assert.equal(r.steward,null);
});

for(const [mode,sec] of [['quick',[30,60,20,20,10]],['standard',[45,120,35,35,20]],['deep',[75,180,60,60,30]]])
for(const [i,phase] of ['night','discussion','voting','revote','day_result'].entries())test('节奏 '+mode+phase,()=>{
 const {r,p,q,doit}=lobby(8);assert.throws(()=>act(r,q,'rhythm',{mode}));doit('rhythm',{mode});
 for(const a of r.players)act(r,a,'ready',{ready:true});
 for(const a of r.players)act(r,a,'readCard');
 r.phase=phase;
 assert.equal(g.serialize(r,{player:p}).duration,sec[i]);
 assert.throws(()=>doit('rhythm',{mode}));
});

function relationship(i){
 const b={id:'general',heroId:g.ALL_HEROES[i%16].id},peer='guest';
 const day=1+Math.floor(i/16)%5,stance=(i&16)?1:-1,same=!!(i&32),intent=(same?stance:-stance)>0?'accuse':'protect';
 const old={actor:peer,target:b.id,intent,text:'公开'},r={day:day+1,council:{speeches:[]},councilHistory:[{day,lines:[old],evidence:[]}]};
 const speak=()=>g.addressCouncil(r,b,peer,stance,'请再说一遍。');
 const reply=speak();assert(reply.includes('第'+day+'日'));assert.equal(reply.includes('改了口'),!same);
 assert.equal(reply.includes('帮我说过话'),intent==='protect');
 r.whispers=[{from:peer,to:b.id,text:'秘密'}];r.players=[{id:peer,faction:'spy'}];r.botMemory={guest:[{spy:true}]};r.council.votes={guest:b.id};
 assert.equal(speak(),reply);
 r.councilHistory[0].lines[0].target='other';assert.equal(speak(),'请再说一遍。');
}
for(const [i,h] of g.ALL_HEROES.entries())test('回应关系与隐私 '+h.name,()=>{for(let j=0;j<4;j++)relationship(i+16*j)});
if(process.argv.includes('--dialogue'))for(let i=0;i<300000;i++)relationship(i);


const app20=require('node:fs').readFileSync(require('node:path').join(__dirname,'../public/app.js'),'utf8');
function ui20(names,context={}){
 const src=names.map(n=>{const i=app20.indexOf('function '+n+'(');assert(i>=0);return app20.slice(i,app20.indexOf('\n}',i)+2)}).join('\n');
 return Function(...Object.keys(context),src+'\nreturn {'+names.join(',')+'}')( ...Object.values(context));
}
const {callOrder,pactChange}=ui20(['decidingBallots','callOrder','pactChange']);
const single={counts:{b:2,c:1},ballots:[{voter:'a',finalTarget:'b'},{voter:'b',finalTarget:'c'},{voter:'c',finalTarget:'b'}]};
test('关键票停顿且末票后才宣判',()=>assert.deepEqual(callOrder(single),{times:[0,460,640],end:1100}));
test('快速唱票不延长关键票',()=>assert.equal(callOrder(single,'quick').end,255));
test('大雾不以停顿暴露票向',()=>assert.equal(callOrder({...single,fog:true}).end,540));
test('隐藏单票也不暗示结果',()=>assert.equal(callOrder({...single,ballots:[{masked:true},...single.ballots]}).end,720));
test('唱票跳过空记录',()=>assert.equal(callOrder(null).end,0));
const pact={id:'a',status:'sealed'},pledged={day:1,dealId:'x',council:{pacts:[pact]}},before={day:1,dealId:'x'},broken={...pledged,lastVote:{pacts:[{id:'a',actor:'q',broken:true}]}};
test('签约只播一次',()=>{assert.equal(pactChange(before,pledged),'pledge20');assert.equal(pactChange(pledged,pledged),'')});
test('背约只播一次',()=>{assert.equal(pactChange(pledged,broken),'betray20');assert.equal(pactChange(broken,broken),'')});
test('观战与跨局不播报',()=>{for(const f of [{spectator:true},{day:2},{dealId:'y'}])assert.equal(pactChange(before,{...broken,...f}),'')});
test('配音来源拒绝外链、非音频或超长内容',()=>{
 for(const v of [{src:'https://example.invalid/a.mp3',ms:400},{src:'data:text/html;base64,YQ==',ms:300},{src:'data:audio/mpeg;base64,YQ==',ms:5001}]){
 const {pactAudio}=ui20(['pactAudio'],{localStorage:{getItem:()=>JSON.stringify(v)}});assert.equal(pactAudio('pledge20'),null)}
});
test('分轨静音和增益上限',()=>{for(const v of [0,.6,1]){const {voiceLevel}=ui20(['voiceLevel'],{volume:()=>v});assert(voiceLevel('huang')<=1);assert(voiceLevel('guo')<=v);assert(voiceLevel('huang')>=v)}});
test('收起密信不保留技能目标高亮',()=>{for(const shown of [true,false]){const {markedNight}=ui20(['markedNight'],{state:{phase:'night'},currentForm:()=>({useSkill:true,target1:'a',attackTarget:'b'}),secretReveal:shown,hostReveal:false});assert.equal(markedNight('a'),shown);assert.equal(markedNight('b'),shown)}});


const {battleSummary}=ui20(['reviewAllowed','decidingBallots','battleSummary'],{galleryHeroes:g.ALL_HEROES});
function reportTable(){
 const players=g.ALL_HEROES.slice(0,8).map((h,i)=>({id:'p'+i,faction:i<6?'ally':'spy',heroId:h.id,alive:true,name:'私人昵称'}));
 const s={players,day:2,phase:'ended',dealId:'私人局号',you:players[0],winner:'ally',voteHistory:[],recap:{verdicts:[],nights:[]}};
 const b={voter:'p0',originalTarget:'p6',finalTarget:'p6',weight:1};
 const v={day:1,ballots:[b],counts:{p6:2,p4:1},executed:'p6'};s.voteHistory=[v];
 return {s,b,v,me:s.you,has:k=>battleSummary(s).titles.some(x=>x.title===k)};
}
test('战报只对终局本人开放',()=>{for(const f of [{phase:'night'},{branching:true},{spectator:true},{isHost:true},{you:null}])assert.equal(battleSummary({...reportTable().s,...f}),null)});
test('神机妙算至少两次判断均对',()=>{const {s,has}=reportTable();for(const n of [1,2,3]){s.recap.verdicts.push({actor:'p0',kind:'ally',match:n<3});assert.equal(has('神机妙算'),n===2)}});
test('瞒天过海须获盟军公开背书',()=>{const {s,has}=reportTable();s.you=s.players[6];s.winner='spy';s.recap.verdicts=[{actor:'p7',kind:'ally',target:'p6'}];assert(!has('瞒天过海'));s.recap.verdicts[0].actor='p0';assert(has('瞒天过海'))});
test('绝地翻盘排除制衡重投',()=>{const {v,has}=reportTable();v.counts.p0=2;v.revote={ballots:[]};assert(has('绝地翻盘'));v.balance={};assert(!has('绝地翻盘'))});
test('一票定江山排除挟令、代填与换票',()=>{const {v,b,has}=reportTable();assert(has('一票定江山'));b.weight=2;assert(!has('一票定江山'));b.weight=1;v.forced=['p0'];assert(!has('一票定江山'));v.forced=[];b.originalTarget='p3';assert(!has('一票定江山'))});
test('义薄云天只认同阵营救援',()=>{const {s,me,has}=reportTable();me.heroId='guan';s.recap.nights=[{day:1,saved:true,target:'p5',skills:[{actor:me.id}]}];assert(has('义薄云天'));s.recap.nights[0].target='p6';assert(!has('义薄云天'))});
test('借刀杀人需要同日公开指控与盟军票',()=>{const {s,v,has}=reportTable();s.you=s.players[7];v.executed='p1';s.pastCouncils=[{day:1,lines:[{actor:'p7',target:'p1',intent:'accuse'}]}];assert(!has('借刀杀人'));v.ballots[0].finalTarget='p1';assert(has('借刀杀人'))});
test('反目成仇排除免评',()=>{const {v,has}=reportTable();v.pacts=[{actor:'p0',broken:true}];assert(has('反目成仇'));v.pacts[0].exempt=true;assert(!has('反目成仇'))});
test('孤胆英雄以终局存活人数为准',()=>{const {s,has}=reportTable();s.you=s.players[7];s.winner='spy';assert(!has('孤胆英雄'));s.players[6].alive=false;assert(has('孤胆英雄'))});
test('战报不含昵称、房间及私密文本',()=>{const {s}=reportTable();s.whispers=['私人内容'];assert(!JSON.stringify(battleSummary(s)).includes('私人'))});
test('战报弃票零分，满分一百',()=>{const {s,b}=reportTable();s.you.skillUsed=true;assert.equal(battleSummary(s).score,100);b.originalTarget=null;assert.equal(battleSummary(s).score,70)});
if(process.argv.includes('--cards'))test('万局核对战报',()=>{
 const file=require.resolve('../game.cjs'),mod={exports:{}};
 let now=1900000000000;
 require('node:vm').compileFunction(require('node:fs').readFileSync(file,'utf8')+'\nmodule.exports.beginNight=beginNight;', ['module','require','Date'])(mod,require,{now:()=>now});
 const rules=mod.exports;
 for(let i=0;i<10000;i++){
  const r=rules.createAutoRoom('私人昵称',true,true);r.players[0].simulated=true;r.kits=i%2===0;
  r.lineup={mode:i%3?'random':'classic'};rules.start(r);rules.beginNight(r);
  for(let t=0;t<120&&r.phase!=='ended';t++){now+=250000;rules.tick(r)}
  const player=r.players[i%8],s=rules.serialize(r,{player}),card=battleSummary(s);
  assert(card&&card.score<=100&&card.score>=0);assert.equal(card.won,r.winner===player.faction);
  assert.equal(card.hero,player.heroId);assert(!JSON.stringify(card).includes('私人'));
  const entries=s.voteHistory.flatMap(v=>[v,v.revote]).filter(x=>x&&!x.forced?.includes(player.id)).flatMap(x=>x.ballots).filter(x=>x.voter===player.id&&x.originalTarget);
  assert.equal(card.count,entries.length);assert.equal(card.hits,entries.filter(x=>r.players.find(p=>p.id===x.originalTarget).faction!==player.faction).length);
 }
});


const {observePace,repeatedSpeech,sanitizedReport}=ui20(['observePace','repeatedSpeech','sanitizedReport'],{galleryHeroes:g.ALL_HEROES});
for(const phase of ['voting','night','revote','discussion','defense'])test('补交等待估算 '+phase,()=>{
 const c={ms:{},waitMs:0},s={auto:true,phase,phaseStartedAt:11000,serverNow:13000,duration:20};
 observePace(c,s,2000);observePace(c,{...s,serverNow:33000,timerPausedAt:33000},22000);
 observePace(c,{...s,serverNow:43000,timerPausedMs:10000},32000);
 observePace(c,{...s,autoCollected:true,serverNow:45000},34000);observePace(c,{phase:'ended'},38000);
 assert.equal(c.ms[phase],26000);assert.equal(c.waitMs,['voting','night','revote'].includes(phase)?4000:0);
});
test('发言重复只按同一陪练的不同公开记录统计',()=>{
 const lines=['进！','进。','进','进','  '].map((text,i)=>({actor:['a','a','b','c','a'][i],id:'s'+i,text}));
 const sample={players:[{id:'a',simulated:true},{id:'b',simulated:true},{id:'c'}],pastCouncils:[{lines}],council:{speeches:lines},whispers:lines};
 assert.deepEqual(repeatedSpeech(sample),{lines:3,repeats:1});
});
test('诊断拒绝写入自由文本、负数与异常计数',()=>{
 const data=sanitizedReport({paceStats:{wait:-1,tries:3,rejected:4,lines:'私聊',repeats:9,key:'记录'}});
 assert.deepEqual(data.paceStats,{wait:0,tries:3,rejected:3,lines:0,repeats:0});
 assert.deepEqual(sanitizedReport(data),data);
});
test('往期存档不记作零时长样本',()=>assert.equal(sanitizedReport({version:'0.19.7'}).paceStats,null));
