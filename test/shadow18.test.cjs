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

for(const [n,mode,heat,live,expected] of [
 [1,'wait',0,8,'深水潜伏'],[2,'sacrifice',0,8,'倒钩'],[3,'cover',1,8,'狼踩狼'],[4,'wait',2,8,'伪装失误'],[5,'bluff',0,8,'虚假查验'],[6,'focus',0,5,'末轮冲票']])
test('内应策略 '+expected,()=>{
 const players=Array.from({length:live},(_,id)=>({id,heroId:'cao',alive:true,faction:id<2?'spy':'ally'}));
 const room={players,smartBots:true,difficulty:'hard',day:2,phase:'voting',council:{speeches:heat?[{actor:3,target:heat===1?1:0,stance:1}]:[]}};
 assert.equal(g.feintPlan(room,players[0],{mode}),expected);assert.equal(g.feintPlan(room,players[0],{mode,agreed:true}),undefined);
});

const app=require('node:fs').readFileSync(require('node:path').join(__dirname,'../public/app.js'),'utf8');
const parse=Function(app.slice(app.indexOf('function readCouncil('),app.indexOf('function plainSpeech('))+';return readCouncil')();
const cast=g.ALL_HEROES.map((p,i)=>({...p,heroId:p.id,seat:i+1}));
for(const [phrase,intent] of Object.entries({'我怀疑':'accuse','我相信':'protect','请交代':'probe','一起投':'rally','昨天改票':'expose','我不怀疑':'','我不是内应':'defend','我投':'rally','此人可疑':'accuse','我支持':'protect'}))
test('句式 '+phrase,()=>{for(let j=0;j<500;j++){
 const p=cast[j%16],q=cast[(j+1)%16];
 const x=parse((j%2?'昨天':'今日')+phrase+p.name+(intent==='accuse'?'和'+q.name:'')+'，第'+(j+1)+'次。',cast);
 assert.equal(x.intent,intent);assert.equal(x.target,p.id);if(intent==='accuse')assert.equal(x.peer,q.id);
}});
test('别名与上下文',()=>{
 assert.equal(parse('昨天孟德和仲达互保',cast).peer,'sima');assert.equal(parse('他有鬼',cast,'cao').target,'cao');
});
test('禁言与关联回应',()=>{
 const r=g.beginStory(0),[me,b,c]=r.players;r.phase='discussion';r.council={speeches:[]};
 const say=(words,peer)=>g.action(r,{player:me},{type:'speak',intent:'accuse',target:b.id,peer,words});
 r.muted=[me.id];assert.throws(()=>say('可疑',c.id));r.muted=[];assert.throws(()=>say('可疑',b.id));
 assert.throws(()=>say('甲'.repeat(121),c.id));say('二人昨日互保',c.id);assert.equal(r.council.speeches.length,3);
});

const cases=Function(app.slice(app.indexOf('const warCases='),app.indexOf('function caseStars('))+';return caseProof')();
for(let i=0;i<30;i++)test('残局唯一解 · '+cases(i).title,()=>{
 const x=cases(i);assert.equal(x.answers.length,1);assert(x.options.includes(x.answers[0]));
 assert.equal(new Set(x.options).size,x.options.length);assert(!JSON.stringify(x).includes('undefined'));
 assert(g.ALL_HEROES.some(h=>h.name===x.hero));assert(x.hint&&x.explain);
});

for(let count=2;count<=8;count++)test(count+' 真人混合桌 · 成绩与代管',()=>{
 const r=g.createAutoRoom('房主'),owner=r.players[0],act=(p,type,x={})=>g.action(r,{player:p},{type,...x});
 for(let i=1;i<count;i++)g.addPlayer(r,'将'+i);
 act(owner,'configure',{options:{talk:90,vote:35,effects:'short',level:'hard',watch:true,proxy:true}});
 act(owner,'fillBots');assert.equal(r.players.filter(p=>!p.simulated).length,count);
 assert.equal(r.smartBots,true);assert.equal(r.difficulty,'hard');
 for(const p of r.players.slice(0,count))act(p,'ready',{ready:true});
 const view=()=>g.serialize(r,{player:owner}).players[0].table;
 assert.equal(view().games,0);r.phase='ended';r.winner=owner.faction;
 assert.equal(view().wins,1);assert.equal(view().wins,1);
 act(owner,'reset');assert.deepEqual(view(),{games:1,wins:1,losses:0});
});

const review=Function(app.slice(app.indexOf('function playerReview('),app.indexOf('function reviewCard('))+';return playerReview')();
for(const forced of [true,false])for(const side of ['ally','spy'])for(const exempt of [true,false])
test('复盘指标 · '+[forced,side,exempt].join('/'),()=>{
 const board={players:[{id:'a',faction:side},{id:'b',faction:'ally'}],voteHistory:[{pacts:[{actor:'a',exempt,broken:true}],executed:'b',forced:forced?['a']:[],ballots:[{voter:'a',originalTarget:'b'}]}],recap:{verdicts:[]}};
 const report=review(board,'a',[{intent:'protect',actor:'b',target:'a'}]);
 assert.equal(report.missed.length,+(!forced&&side==='ally'));assert.equal(report.fooled,side==='spy'?1:null);
 assert.equal(report.promises,exempt?'暂无样本':'0 / 1 · 0%');assert.equal(report.voted,forced?'暂无样本':side==='spy'?'1 / 1 · 100%':'0 / 1 · 0%');
});
