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
