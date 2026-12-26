'use strict';
const g=require('../game.cjs'),test=require('node:test'),assert=require('node:assert/strict');
function table(mission='',difficulty='normal',setup=()=>{}){
 const r=g.createAutoRoom('主将',true,true),p=r.players,auth={player:p[0]},act=(type,data={})=>g.action(r,auth,{type,...data}),see=()=>g.serialize(r,auth);
 act('practiceSettings',{difficulty,mission});setup(r,act);act('ready',{ready:true});act('readCard');return {r,p,act,see};
}

function scheme(){
 const {r,p,see}=table();p.forEach((x,i)=>{x.faction=i<2?'spy':'ally';x.tempo=0});
 p[0].heroId='sima';r.council.speeches=[];
 const say=(a,b)=>r.council.speeches.push({actor:p[a].id,target:p[b].id,stance:1});
 return {r,p,say,see};
}
for(const [name,lines] of [['苦肉计',[]],['李代桃僵',[[2,0],[3,0]]],['围魏救赵',[[2,1],[4,3]]],['欲擒故纵',[[4,3],[5,3],[2,1]]]]){
 test('公开局势 · '+name,()=>{
  const {r,p,say}=scheme();lines.forEach(x=>say(...x));if(name==='欲擒故纵')p[1].alive=false;
  const before=g.diversion(r,p[0]);assert.equal(before.name,name);
  r.council.votes[p[4].id]=p[0].id;r.botMemory[p[4].id]=[{skill:'guo',spy:true,target:p[0].id}];
  assert.deepEqual(g.diversion(r,p[0]),before);assert.equal(g.diversion(r,p[2]),undefined);
 });
}

test('战术意图仅写入私有评分记录',()=>{
 const {r,p,see}=scheme();r.phase='voting';r.council.votes={};
 const opts=p.map(x=>x.id);g.smartVote(r,p[0],opts);
 const publicView=see();assert(!publicView.council.review);
 assert(!JSON.stringify(publicView).includes('试探同伴以分散关联'));
});
test('同伴阵亡后不再诱使其表态',()=>{
 const {r,p}=scheme();p[1].alive=false;assert.equal(g.diversion(r,p[0]),undefined);
});

function newTable(){
 const {p,r,see}=table();r.smartBots=false;
 ['xiang','xun','jia','huang','lv','zhang','guan','sima'].forEach((h,i)=>Object.assign(p[i],{heroId:h,alive:true,simulated:false,faction:i>=6?'spy':'ally',skillUsed:false,messages:[]}));
 r.night.skills={};r.night.attack={executor:p[7].id,target:p[0].id};r.botMemory={};r.declarations=[];
 const cast=(i,...ids)=>g.castSkill(r,p[i],ids.map(n=>p[n].id));
 return {r,p,see,cast};
}
for(const flag of ['无保护','守义','龙胆','断喝','毒计','鹰视被遮蔽','毒计被断喝','无行动'])test('夜间顺序 '+flag,()=>{
 const {r,p,cast}=newTable();cast(0,flag==='无行动'?3:7);cast(1,3,4,7);
 if(flag==='龙胆')p[6].heroId='zhao';
 if(['龙胆','守义'].includes(flag))cast(6,0);
 if(flag==='断喝')cast(5,0);
 if(flag==='毒计'||flag==='毒计被断喝')cast(2,7);
 if(flag==='毒计被断喝')cast(5,2);
 if(flag==='鹰视被遮蔽'){cast(7,3);cast(2,3)}
 g.resolveNight(r);const reveal=r.logs.find(x=>x.text.includes('临终发动'));
 assert.equal(!!reveal,!['龙胆','守义','断喝'].includes(flag));
 if(reveal)assert(reveal.text.endsWith(flag==='毒计'?'情报受阻':flag==='无行动'?'无行动':'有行动'));
 const note=p[1].messages.at(-1).text;
 assert(note.includes(['毒计','鹰视被遮蔽'].includes(flag)?'情报受阻':'至少一名内应'));
 if(flag==='鹰视被遮蔽')assert(p[7].messages.at(-1).text.includes('情报受阻'));
});
for(const ids of [[1,2,3],[2,2,3],[3,4],[2,3,4,5]])test('王佐目标校验 '+ids,()=>{
 const {cast}=newTable();assert.throws(()=>cast(1,...ids));
});
test('王佐全清仅本人可知',()=>{
 const {r,p,cast,see}=newTable();cast(1,2,3,4);g.resolveNight(r);
 assert(p[1].messages[0].text.includes('均为盟军'));assert(!JSON.stringify(see()).includes('均为盟军'));
});
for(const [first,unlock] of [[1,true],[4,false],[0,false],[null,false]])test('定军与搦战 '+first,()=>{
 const {r,p,cast,see}=newTable();r.phase='discussion';cast(3,2);
 const vote=n=>g.vote(r,p[2],p[n]?.id||null);
 vote(first);assert.throws(()=>vote(4));assert(!see().council.votes);
 cast(4,0);assert.equal(p[2].id in r.council.votes,!unlock);if(unlock)vote(4);
 assert.throws(()=>vote(0));r.phase='revote';r.council.tied=[p[0].id,p[4].id];r.council.votes={};vote(0);vote(4);
});

for(const id of ['xiang','xun','huang','jia']) test('群英演出与联机资源一致 '+id,()=>{
 const fs=require('node:fs'),read=key=>fs.readFileSync(require('node:path').join(__dirname,'..',key));
 for(const key of ['heroes/'+id+'.webp','audio/voices/'+id+'.mp3','faces3.webp']){
   const data=read('public/'+key);assert.ok(data.length>8000);assert.deepEqual(data,read('online/public/'+key));
 }
 assert.match(read('public/styles.css').toString(),new RegExp('theme-'+id));
});

for(const h of g.ALL_HEROES)test(h.name+' 对质只引用已公开事实',()=>{
 const {r,p}=table(),[a,b]=p;b.heroId=h.id;
 const turn={target:b.id,actor:a.id,position:'back',intent:'debate',topic:'first'};
 r.council.speeches=[turn];
 assert.equal(g.reaction(r,b,turn).mood,'信任');r.council.speeches.unshift({...turn,position:'press'});
 assert.equal(g.reaction(r,b,turn).mood,'得意');
 const res=g.reaction(r,b,{...turn,position:'proof'});
 assert(['慌乱','愤怒'].includes(res.mood));assert.equal(res.evidence,'');
});

for(const [i,row] of g.chronicles.entries())test('天下大势 · '+row[0],()=>{
 const r=g.beginStory(i,'clue'),p=r.players[0];
 assert.equal(p.heroId,row[1]);assert.equal(p.faction,i===7?'spy':'ally');
 assert(p.messages.some(x=>x.text.includes('前关密报')));
 assert.deepEqual(g.storyView(r),{i,gift:'clue'});
 require('./conquest.cjs')(r);assert.equal(g.storyView(r).won,p.faction===r.winner);
});
test('三英战吕布首夜与叫阵',()=>{
 const r=g.beginStory(2),p=r.players[0],act=(type,d)=>g.action(r,{player:p},{type,...d});
 act('readCard');act('night',{useSkill:true,targets:[r.players.find(p=>p.heroId==='liu').id]});
 r.phaseStartedAt=1;g.tick(r);assert(r.nightHistory[0].saved);assert(r.council.duel.includes(p.id));
});
test('桃园结义 · 关张赴约',()=>{
 const r=g.beginStory(0),p=r.players[0],act=(type,d)=>g.action(r,{player:p},{type,...d});
 act('readCard');act('night',{useSkill:false});r.phaseStartedAt=1;g.tick(r);
 act('propose',{kind:'ally',peer:r.players.find(p=>p.heroId==='guan').id,target:r.players.find(p=>p.heroId==='zhang').id});
 assert(r.story.pact);
});

const app17=require('node:fs').readFileSync(require('node:path').join(__dirname,'../public/app.js'),'utf8');
const report17=Function('galleryHeroes',app17.slice(app17.indexOf('function sanitizedReport('),app17.indexOf('function reviewSnapshot('))+';return sanitizedReport')(g.ALL_HEROES);
for(const key of ['nickname','sent','token','private','notes','chat','room','hostToken','inviteKey','password','attack','faction','messages'])
 test('诊断导出剔除 '+key,()=>{
  const secret='绝密测试-'+key;
  const v=report17({[key]:secret,hero:'xun',version:secret,kit:secret,lineup:['xiang',secret],mode:secret,
   votes:[{day:1,[key]:secret,ballots:[['xun','liu',1,secret],[secret,secret,secret]]}],
   skills:[{hero:'xiang',[key]:secret,phase:secret}],seconds:{night:21,[key]:secret},errors:[secret,'network'],scores:[4,secret]});
  assert(!JSON.stringify(v).includes(secret));assert.deepEqual(v.lineup,['xiang']);assert.equal(v.seconds.night,21);
  assert.equal(v.votes[0].ballots[0][1],'liu');assert.deepEqual(v.errors,['network']);assert.deepEqual(report17(v),v);
 });
