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
