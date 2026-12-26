'use strict';
const g=require('../game.cjs'),test=require('node:test'),assert=require('node:assert/strict');
function table(mission='',difficulty='normal',setup=()=>{}){
 const r=g.createAutoRoom('主将',true,true),p=r.players,auth={player:p[0]},act=(type,data={})=>g.action(r,auth,{type,...data}),see=()=>g.serialize(r,auth);
 act('practiceSettings',{difficulty,mission});setup(r,act);act('ready',{ready:true});act('readCard');return {r,p,act,see};
}
for(const [i,m] of ['lettertrap','edict','hulao','gaoping','chain','guandu','chibi','wuzhang'].entries())test('战役路线与不泄密进度 '+m,()=>{
 const {r,p,see}=table(m),v=see().training;
 assert.equal(v.challenges.find(x=>x.id===m).order,i+1);assert.ok(v.progress);assert.equal(v.campaign,null);
 for(const x of p.slice(1))x.faction='spy';
 assert.equal(see().training.progress,v.progress);
});

for(const h of g.ALL_HEROES)test(h.name+' 本局性情有界，身份不改变节奏',()=>{
 const sample=(tempo,faction='ally')=>g.nature({heroId:h.id,tempo,faction});
 assert.ok(sample(-1).eagerness<sample(1).eagerness);
 for(const t of [-1,0,1]){
  const a=sample(t);assert.equal(a.deceit,0);assert.equal(a.pace,sample(t,'spy').pace);
  for(const key of ['trust','risk','attack','vigilance'])assert.ok(a[key]>=1&&a[key]<=5);
 }
});
test('性情终局披露且重连不变',()=>{
 const {r,see}=table();assert.ok(see().players.every(p=>!p.pace));
 for(const p of r.players)assert.deepEqual(g.nature(p),g.nature(JSON.parse(JSON.stringify(p))));
 r.phase='ended';r.winner='ally';assert.equal(see().players.filter(p=>p.pace).length,7);
});

for(const [label,day,side,expected] of [['首日',1,'spy',false],['残局',2,'spy',true],['盟军',2,'ally',false]])test('共保反向试探 '+label,()=>{
 const {r,p}=table();r.day=day;Object.assign(p[1],{heroId:'sima',faction:side,tempo:0});
 assert.equal(!!g.ruse(r,p[1],{peer:p[1].id,actor:p[0].id,target:p[2].id,kind:'ally'}),expected);
});
test('试探不读取旁人未公开情报',()=>{
 const {r,p}=table();const pact={peer:p[1].id,actor:p[0].id,target:p[2].id,kind:'ally'};
 const before=g.ruse(r,p[1],pact);p[0].faction='spy';p[2].faction='ally';p[2].messages.push('私信');
 assert.deepEqual(g.ruse(r,p[1],pact),before);
});

function tricks(key){
 const a=table('','normal',(_,send)=>send('kits',{on:true}));
 a.r.phase='discussion';a.r.council={speeches:[],votes:{},pacts:[]};
 a.p.forEach((x,i)=>x.card={key:i?'rest':key,spent:0});return a;
}
for(const [key,[title,,n]] of Object.entries(g.CARDS))test('锦囊 '+title+' 使用资格与次数',()=>{
 const {p,r,act,see}=tricks(key);
 if(key==='ward'){assert.throws(()=>act('card'));return}
 if(key==='reply')r.council.speeches.push({intent:'interrogate',actor:p[1].id,target:p[0].id});
 if(key==='feint')r.declarations.push({kind:'vote',day:r.day,actor:p[0].id,target:p[1].id});
 const ids=p.slice(1,1+n).map(x=>x.id);
 act('card',{ids});assert.equal(see().you.card.spent,r.day);
 assert.throws(()=>act('card',{ids}));assert.equal(r.council.cards.length,1);
});
test('经典与战役不发锦囊',()=>{
 for(const m of ['','chibi'])assert.equal(table(m).see().you.card,undefined);
});
test('一人一张，观众不知手牌',()=>{
 const {r,p}=table('','normal',(_,send)=>send('kits',{on:true}));
 assert.equal(new Set(p.map(x=>x.card.key)).size,8);
 assert(!JSON.stringify(g.serialize(r,{spectator:true})).includes('"spent"'));
});
for(const key of ['press','block','watch'])test(key+' 无懈只结算一次',()=>{
 const {r,p,act}=tricks(key);p[1].card.key='ward';act('card',{ids:p.slice(1,g.CARDS[key][2]+1).map(x=>x.id)});
 assert.equal(r.council.cards[0].denied,p[1].id);assert.equal(p[1].card.spent,r.day);assert(!r.council.speeches.length);
});
test('无效目标不耗牌',()=>{
 const {p,act}=tricks('watch');assert.throws(()=>act('card',{ids:[p[2].id,p[2].id]}));assert.equal(p[0].card.spent,0);
});
test('大雾覆盖瞒天过海，次日还原原票',()=>{
 const {p,r,act}=tricks('veil');act('card');r.lastVote={day:r.day,cards:r.council.cards,ballots:[{voter:p[0].id,originalTarget:p[1].id}],forced:[]};
 assert(g.voteHistory(r)[0].ballots[0].masked);r.weather={key:'fog'};assert(!g.voteHistory(r)[0].ballots.length);
 r.day++;assert.equal(g.voteHistory(r)[0].ballots[0].originalTarget,p[1].id);
});
test('额外发言与秉烛夜谈叠加仅限本人',()=>{
 const {p,r,act,see}=tricks('rest');r.weather={key:'candle'};act('card');assert.equal(see().turnLimit,5);assert.equal(g.serialize(r,{player:p[1]}).turnLimit,4);
});

test('釜底抽薪阻止新提案，保留已签约定',()=>{
 const {p,r,act}=tricks('block');p[1].simulated=false;
 r.council.pacts.push({actor:p[1].id,status:'sealed'});act('card',{ids:[p[1].id]});
 assert.throws(()=>g.action(r,{player:p[1]},{type:'propose',kind:'vouch',target:p[3].id}),/釜底抽薪/);
 assert.equal(r.council.pacts[0].status,'sealed');
});

for(const h of g.ALL_HEROES)test('征战点将 '+h.name,()=>{
 const r=g.createAutoRoom('一',true,true);g.expedition(r,h.id);
 assert.equal(r.players[0].heroId,h.id);assert.equal(new Set(r.players.map(p=>p.heroId)).size,8);
 assert.equal(r.phase,'reading');assert.equal(r.difficulty,'normal');assert(!r.players.some(x=>x.card));
});
test('征战五关、重试、锦囊挑选、预报与退出隔离',()=>{
 const r=g.createAutoRoom('一',true,true),p=r.players[0],act=(type,data={})=>g.action(r,{player:p},{type,...data});
 act('march',{hero:'lv'});assert.throws(()=>act('march',{hero:'cao'}));
 function finish(win){r.winner=win?p.faction:(p.faction==='ally'?'spy':'ally');r.phase='ended';g.award(r)}
 for(const k of ['retry','forecast','swap','extra']){
  finish(true);assert.equal(new Set(r.expedition.offers).size,3);
  r.expedition.offers[0]=k;act('march',{reward:k});
  if(k==='retry'){finish(false);act('march',{reward:'again'});assert.equal(r.expedition.stage,2);assert.equal(r.expedition.lives,0)}
  if(k==='forecast'){act('readCard');assert.equal(r.weather.key,r.expedition.forecast)}
  if(k==='swap'){const key=r.expedition.alternate;act('swapKit');assert.equal(p.card.key,key);assert.equal(new Set(r.players.map(x=>x.card.key)).size,8);assert.throws(()=>act('swapKit'))}
 }
 assert.equal(r.difficulty,'genius');finish(true);assert(!r.expedition.offers.length);act('reset');assert(!r.kits&&!r.expedition&&!p.card);
});
test('多人不能请求征战增益',()=>{
 const r=g.createAutoRoom('一',false,true);assert.throws(()=>g.expedition(r,'lv'));
});
