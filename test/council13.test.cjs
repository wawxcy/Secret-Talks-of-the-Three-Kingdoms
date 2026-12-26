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
test('四种盟约允许拒绝、背约和强制改投免评',()=>{
 for(const kind of ['ally','joint','turn','vouch']){
 const {room,p,act,view}=table();room.phase='discussion';
 const peer=p[3].id,target=p[4].id;
 act(2,'propose',{kind,peer,target});const id=view(0).council.pacts[0].id;
 assert.throws(()=>act(2,'propose',{kind,peer,target}));
 assert.throws(()=>act(0,'answerPact',{id,accept:true}));
 if(kind!=='vouch')act(3,'answerPact',{id,accept:true});
 assert.throws(()=>act(3,'answerPact',{id,accept:true}));
 const positive=['turn','joint'].includes(kind);
 const vote={ballots:[{voter:p[2].id,originalTarget:positive?null:target},{voter:peer,originalTarget:positive?target:null}]};
 const audit=g.auditPacts(room,vote);assert(audit[0].broken);if(audit[1])assert(!audit[1].broken);
 assert(g.auditPacts(room,{...vote,forced:[p[2].id]})[0].exempt);
 if(positive)assert(g.auditPacts(room,{...vote,duel:[p[0].id,peer]})[0].exempt);
 }
});
test('盟约拒绝不绑定，陪练自动回应，原始票不被写入',()=>{
 const {room,p,act,view}=table();room.phase='discussion';p[5].simulated=true;
 const send=(i,j)=>act(i,'propose',{kind:'joint',peer:p[j].id,target:p[7].id});
 send(0,1);act(1,'answerPact',{id:room.council.pacts[0].id,accept:false});send(2,5);
 assert.equal(view(3).council.pacts[0].status,'refused');assert.notEqual(view(1).council.pacts[1].status,'pending');
 assert.deepEqual(room.council.votes,{});assert.throws(()=>send(6,7));
});
for(const [mission,id] of Object.entries({hulao:'lv',guandu:'cao',chibi:'zhou',wuzhang:'zhuge'})){
 test(mission+' 固定武将、隐藏敌人、重开与零星结算',()=>{
 const r=g.createAutoRoom('单人',true,true),p=r.players[0],auth=g.authenticate(r,p.token);
 const send=(type,d={})=>g.action(r,auth,{type,...d});
 send('practiceSettings',{difficulty:'normal',mission});send('ready',{ready:true});
 const roster=r.players.map(x=>x.heroId);assert.equal(p.heroId,id);assert.equal(p.faction,'ally');assert.equal(new Set(roster).size,8);
 assert.equal(r.players.filter(x=>x.alive).length,mission==='wuzhang'?6:8);
 assert(g.serialize(r,auth).players.every(x=>!x.alive||!x.faction));assert.equal(g.campaignScore(r),null);
 r.phase='ended';r.winner='spy';assert.equal(g.campaignScore(r).stars,0);send('reset');send('ready',{ready:true});assert.deepEqual(r.players.map(x=>x.heroId),roster);
 });
}
test('战术记录仅在终局复盘公开，私有分数不会随发言发送',()=>{
 const {room,p,view}=table();
 room.council.review=[{day:1,plan:'sacrifice',actor:p[0].id,focus:p[1].id,assess:[[p[2].id,7,8]]}];
 room.phase='discussion';
 assert(!JSON.stringify(view(4)).includes('sacrifice'));room.phase='ended';room.winner='ally';
 assert.equal(view(4).recap.tactics[0].plan,'sacrifice');
});
test('全技能推演拒绝未结束的对局',()=>{
 const fs=require('node:fs'),vm=require('node:vm');
 const play=vm.compileFunction(fs.readFileSync(require.resolve('../public/replay.js'),'utf8')+'\nreturn replayBattle;')();
 assert.throws(()=>play({phase:'discussion'},{fork:{day:1}}),/终局/);
});
test('终局核对观星、鹰视和遗计谎报，排除转述与引用',()=>{
 const src=require('node:fs').readFileSync(require.resolve('../public/app.js'),'utf8');
 const check=require('node:vm').compileFunction(src.slice(src.indexOf('function misleadingReports('),src.indexOf('function afterAction('))+';return misleadingReports')();
 const {p}=table();p.forEach(a=>a.simulated=true);
 const [a,b,c,d]=p.map(a=>a.id);
 const n={day:1,executor:b,skills:[{actor:c,targets:[a,b]},{actor:d,targets:[b]}]};
 const lines=[{actor:c,text:'我昨夜观星，甲和乙阵营不同。'},{actor:d,text:'我用鹰视盯了乙，昨夜他没有行动。'},
 {actor:a,target:b,text:'我收到一封遗计密信。乙是盟军。'}];
 const events=[{day:1,kind:'guo',checked:b,recipient:a}];
 assert.equal(check(n,lines,p,events).length,3);
 assert.deepEqual(check(n,lines.map(l=>({...l,citation:{}})),p,events),[]);
});
