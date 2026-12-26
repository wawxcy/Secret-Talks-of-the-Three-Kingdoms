'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),g=require('../game.cjs'),fs=require('node:fs');
const app=fs.readFileSync(require.resolve('../public/app.js'),'utf8');
test('12870 套阵容评分只看技能组成且换位不改变评估',()=>{
 const score=Function(app.slice(app.indexOf('function formationScore'),app.indexOf('function formationPanel'))+';return formationScore')();
 let sets=0;
 for(let i=0;i<65536;i++){
  const ids=g.ALL_HEROES.filter((_,n)=>i&(1<<n)).map(h=>h.id);
  if(ids.length!==8)continue;
  const r=score(ids);assert(r.values.every(n=>n>=0&&n<=10));assert(r.stars>0&&r.stars<=5);assert.deepEqual(score(ids.reverse()),r);sets++;
 }
 assert.equal(sets,12870);
});

function table(){
 const r=g.createAutoRoom('首席',true,true),p=r.players;
 g.action(r,{player:p[0]},{type:'ready',ready:true});g.action(r,{player:p[0]},{type:'readCard'});
 p.forEach((x,i)=>x.faction=i>5?'spy':'ally');r.difficulty='genius';return {r,p};
}
const seats=Array.from({length:8},(_,id)=>({id,alive:true,dayHero:true}));
const think=(notes=[],s=seats,b=[])=>g.hypotheses(s,0,notes,b,new Map(),true);
test('七个未知席对应二十一种组合',()=>assert.equal(think().length,21));
test('公开一名内应后每组必须包含该席',()=>assert.equal(think([],seats.map(p=>p.id===3?{...p,alive:false,publicSide:'spy'}:p)).length,6));
test('观星异阵营约束与郭嘉遗计可交叉排除',()=>assert(think([{skill:'zhuge',same:false,pair:[1,2]},{skill:'guo',target:1,spy:false}]).every(x=>x.pair.includes(2)&&!x.pair.includes(1))));
test('鹰视确认日间将行动时锁定，夜技将仍保留可能性',()=>{
 const notes=[{skill:'sima',target:3,acted:true}];assert.equal(think(notes).length,6);
 assert.equal(think(notes,seats.map(p=>({...p,dayHero:false}))).length,21);
});
test('相同投向提高嫌疑，互投保留倒钩可能',()=>{
 const a=think([],seats,[[{voter:1,finalTarget:4},{voter:2,finalTarget:4}]]);assert.deepEqual(a[0].pair,[1,2]);assert.equal(a.length,21);
});
test('更换未公开身份、他人私报、待开选票都不改变本人推断',()=>{
 const {r,p}=table(),view=()=>g.deductions(r,p[0],new Map(),new Map());
 const a=view();assert(a);p[2].faction='spy';p[6].faction='ally';r.botMemory[p[1].id]=[{skill:'guo',target:p[2].id,spy:true}];r.council.votes[p[2].id]=p[1].id;
 assert.deepEqual(a,view());assert(!JSON.stringify(g.serialize(r,{player:p[1]})).includes('"theory"'));
});
test('入门难度关闭组合推演',()=>{const {r,p}=table();r.difficulty='easy';assert.equal(g.deductions(r,p[0],new Map(),new Map()),undefined)});

function day(){
 const {r,p}=table();r.phase='discussion';r.day=2;r.council={votes:{},speeches:[]};r.declarations=[];
 const ask=(key,target=p[1].id)=>g.action(r,{player:p[0]},{type:'interrogate',target,key,text:'伪造'});
 return {r,p,ask};
}
test('跨日立场矛盾依据原文，伪造文本无效',()=>{
 const {r,p,ask}=day(),line={actor:p[1].id,target:p[2].id,kind:'discussion'};
 r.councilHistory=[{day:1,evidence:[],lines:[{...line,day:1,intent:'protect',text:'旧日担保'}]}];
 r.council.speeches=[{...line,day:2,intent:'accuse',text:'现在质疑'}];
 ask('switch');assert.match(r.council.speeches[1].text,/旧日担保.*现在质疑/);assert.doesNotMatch(r.council.speeches[1].text,/伪造/);
});
test('无票簿不能质询票向',()=>assert.throws(()=>day().ask('vote')));
test('禁止质询自己或出局席',()=>{const {p,ask}=day();p[1].alive=false;assert.throws(()=>ask('night'));assert.throws(()=>ask('night',p[0].id))});
test('重复问题和第四次发言拒绝',()=>{const {p,ask}=day();ask('night');assert.throws(()=>ask('night'));ask('pledge');ask('night',p[2].id);assert.throws(()=>ask('pledge',p[3].id))});
test('真人应答权不由陪练替代',()=>{const {r,p,ask}=day();p[1].simulated=false;ask('night');assert.equal(r.council.speeches.length,1)});
test('质询回应只提交公开内容',()=>{const {r,p,ask}=day();ask('pledge');const a=g.serialize(r,{player:p[0]}).council.speeches;assert(a.length>=2);assert(!a.some(x=>'stance' in x||'faction' in x))});

function plot(){
 const {r,p}=table();p[6].simulated=false;p[7].simulated=false;
 const send=(i,mode,target=p[2].id)=>g.action(r,{player:p[i]},{type:'scheme',mode,target,previous:r.scheme?.id});
 const reply=(i,accept,id=r.scheme.id)=>g.action(r,{player:p[i]},{type:'answerScheme',id,accept});
 return {r,p,send,reply};
}
test('内应提案不进入盟军、旁观与主持视图',()=>{
 const {r,p,send}=plot();send(6,'focus');
 for(const auth of [{player:p[0]},{spectator:true}])assert(!JSON.stringify(g.serialize(r,auth)).includes(r.scheme.id));
 r.auto=false;assert(!JSON.stringify(g.serialize(r,{host:true})).includes(r.scheme.id));
});
test('拒绝盟军、死者、白天和无效策略',()=>{
 const {r,p,send}=plot();assert.throws(()=>send(0,'wait'));assert.throws(()=>send(6,'x'));p[6].alive=false;assert.throws(()=>send(6,'wait'));p[6].alive=true;r.phase='discussion';assert.throws(()=>send(6,'wait'));
});
test('更改计划使旧答复失效，只有同伴能同意',()=>{
 const {r,send,reply}=plot();send(6,'wait');const old=r.scheme.id;send(6,'focus');assert.throws(()=>reply(7,true,old));assert.throws(()=>reply(6,true));reply(7,true);assert.equal(r.scheme.status,'accepted');
});
test('两名内应分开指认，不修改暗杀目标',()=>{
 const {r,p,send,reply}=plot();const original=structuredClone(r.night.attack);send(6,'split');reply(7,true);assert.notEqual(g.spyPlan(r,p[6]).target,g.spyPlan(r,p[7]).target);
 assert.deepEqual(r.night.attack,original);
});
test('孤狼不能继续向死者发起密谋',()=>{const {p,send}=plot();p[7].alive=false;assert.throws(()=>send(6,'wait'))});
test('陪练考虑风险，允许反提和拒绝',()=>{
 const {p,r,send,reply}=plot();p[7].simulated=true;p[7].heroId='sima';send(6,'sacrifice');assert.equal(r.scheme.status,'refused');
 send(6,'focus');assert(r.scheme.counter);reply(6,true);assert.equal(g.spyPlan(r,p[7]).mode,'wait');
});
test('借刀杀人需吕布尚未发动且指定他人',()=>{const {p,send}=plot();p.find(x=>x.heroId==='lv').skillUsed=true;assert.throws(()=>send(6,'duel'))});

test('事件默认关闭，自选拒绝空项和重复项',()=>{
 const r=g.createRoom();assert.throws(()=>g.eventsConfig(r,'custom',[]));assert.throws(()=>g.eventsConfig(r,'custom',['fog','fog']));
 assert.throws(()=>g.eventsConfig(r,'custom',['fake']));g.eventsConfig(r,'classic');g.drawWeather(r);assert.equal(r.weather,null);
});
test('同一局最多两次，事件不重复',()=>{
 const r=g.createRoom();g.eventsConfig(r,'storm');r.omens=[];for(let i=1;i<9;i++){r.day=i;g.drawWeather(r)}
 assert.equal(r.omens.length,2);assert.notEqual(r.omens[0].key,r.omens[1].key);
});
test('流言只能引用完整的历史原话',()=>{
 const r=g.createRoom();r.omens=[];g.eventsConfig(r,'custom',['rumor']);g.drawWeather(r);assert.equal(r.weather,null);
 r.councilHistory=[{lines:[{actor:'A',text:'原言',day:1,kind:'discussion'}]}];g.drawWeather(r);assert.equal(r.weather.quote.text,'原言');
});
test('大雾封存实名和离间、盟约明细，跨日恢复',()=>{
 const {r,p}=day();r.weather={key:'fog'};r.phase='day_result';r.lastVote={day:2,ballots:[{voter:p[0].id,finalTarget:p[3].id}],forced:[],diaochan:{targets:['测试密文']},pacts:[{id:'密约'}],counts:{[p[3].id]:1}};
 const s=()=>g.serialize(r,{player:p[2]});
 assert.equal(s().lastVote.ballots.length,0);assert.equal(s().voteHistory[0].counts[p[3].id],1);assert.doesNotMatch(JSON.stringify(s()),/测试密文|密约/);
 r.day++;assert.equal(s().lastVote.ballots.length,1);
});
test('秉烛夜谈允许第四次，仍限制第五次',()=>{
 const {r,p,ask}=day();r.weather={key:'candle'};for(let i=1;i<=4;i++)ask('night',p[i].id);assert.throws(()=>ask('night',p[5].id));
});
test('群雄会盟限两约',()=>{
 const {r,p}=day();r.weather={key:'league'};const send=i=>g.action(r,{player:p[0]},{type:'propose',kind:'vouch',target:p[i].id});
 send(1);send(2);assert.throws(()=>send(3));
});
test('急令和神速独立缩短本阶段时间',()=>{
 const {r,p}=day();const sec=()=>g.serialize(r,{player:p[0]}).duration;
 const t=sec();r.weather={key:'urgent'};assert.equal(sec(),Math.ceil(t*2/3));
 r.phase='rescue';const u=sec();r.weather={key:'fast'};assert.equal(sec(),Math.ceil(u/2));
});
test('战鼓同票第二轮自辩后正常进入加投',()=>{
 const {r,p}=day();r.auto=false;r.phase='defense';r.weather={key:'drums'};r.council.tied=[p[1].id,p[2].id];r.council.speaker=p[1].id;
 for(let i=0;i<4;i++){assert.equal(r.phase,'defense');g.action(r,{host:true},{type:'next'})}assert.equal(r.phase,'revote');
});

for(const [id,hero,side] of [['edict','liu','ally'],['chain','diao','spy'],['lettertrap','zhou','spy'],['gaoping','sima','spy']])test('剧情发牌与身份保密 · '+id,()=>{
 const r=g.createAutoRoom('甲',true,true),player=r.players[0],auth={player};
 g.action(r,auth,{type:'practiceSettings',mission:id,difficulty:'normal'});g.action(r,auth,{type:'ready',ready:true});
 assert.equal(player.heroId,hero);assert.equal(player.faction,side);assert.equal(new Set(r.players.map(p=>p.heroId)).size,8);
 assert.equal(r.players.filter(p=>p.faction==='spy').length,2);assert(g.serialize(r,auth).players.every(p=>p.faction===null));
});
test('北京时间跨日轮换，八天覆盖八场',()=>{
 const t=Date.UTC(2026,11,1,16);assert.notDeepEqual(g.dailyChallenge(t-1),g.dailyChallenge(t));
 assert.deepEqual(g.dailyChallenge(t),g.dailyChallenge(t+86000000));
 assert.equal(new Set(Array.from({length:8},(_,i)=>g.dailyChallenge(t+i*86400000).mission)).size,8);
});
test('每日设置可重复进入，切回练习解除日期绑定',()=>{
 const r=g.createAutoRoom('甲',true,true),auth={player:r.players[0]};
 g.action(r,auth,{type:'daily'});assert.deepEqual(r.daily,g.dailyChallenge());assert.equal(r.mission,r.daily.mission);
 g.action(r,auth,{type:'practiceSettings',mission:'',difficulty:'normal'});assert.equal(r.daily,null);
});
test('多人桌禁止进入单人挑战',()=>{
 const r=g.createAutoRoom('甲');assert.throws(()=>g.action(r,{player:r.players[0]},{type:'daily'}));
});
test('日期变更后不得沿用旧的今日成绩标记',()=>{
 const r=g.createAutoRoom('甲',true,true);g.action(r,{player:r.players[0]},{type:'daily'});r.daily.day--;
 assert.throws(()=>g.action(r,{player:r.players[0]},{type:'ready',ready:true}),/跨日/);
});
