'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),g=require('../game.cjs');
const app=require('node:fs').readFileSync(require.resolve('../public/app.js'),'utf8');
test('教学使用独立编排的八席，不调用房间和战绩接口',()=>{
 const body=app.slice(app.indexOf('function teach(step)'),app.lastIndexOf("if(!dialog.open)dialog.showModal()"));
 assert(body.includes('zhuge'));assert.doesNotMatch(body,/roomClient|localStorage|sessionStorage|logCareer/);
});

function table(){
 const r=g.createRoom();for(let i=0;i<8;i++)g.addPlayer(r,'席'+i).lobbyReady=true;
 g.start(r);g.action(r,{host:true},{type:'next'});const p=r.players;
 p.forEach((x,i)=>x.faction=i<2?'spy':'ally');
 const see=i=>g.serialize(r,{host:false,player:p[i]});
 const act=(i,data)=>g.action(r,{host:false,player:p[i]},data);
 return {r,p,see,act};
}
test('内应、遗言、出局频道互相隔离且引用只限同频道',()=>{
 const {r,p,see,act}=table();const talk=(i,channel,text,ref)=>act(i,{type:'chat',channel,text,ref});
 talk(0,'spy','密谈甲');const id=see(1).chat.messages[0].id;
 assert(!JSON.stringify(see(2)).includes('密谈甲'));assert.throws(()=>talk(2,'spy','假冒'));
 p[3].alive=false;p[3].farewell=Date.now()+15000;talk(3,'farewell','临别');assert.equal(see(4).chat.messages.length,1);
 assert(!see(3).chat.modes.includes('farewell'));p[3].lastChat=0;talk(3,'gallery','观战');
 assert(!JSON.stringify(see(0)).includes('观战'));r.phase='discussion';
 assert.throws(()=>talk(2,'open','引用',id));assert(!JSON.stringify(see(1)).includes('密谈甲'));
 talk(2,'open','你好');assert.throws(()=>talk(2,'open','重发'));assert.throws(()=>talk(4,'open','x'.repeat(161)));
 g.action(r,{host:true},{type:'muteSeat',target:p[4].id,on:true});assert.throws(()=>talk(4,'open','禁言'));
});

const opt={talk:90,vote:20,level:'normal',effects:'short',watch:true,ordered:true,proxy:true};
test('口令、移交、离席及旁观权限',async()=>{
 const r=g.createAutoRoom('甲'),a=r.players[0],b=g.addPlayer(r,'乙');
 const act=(player,type,extra)=>g.action(r,{player},{type,...extra});
 await g.roomPassword(r,'密令四字',true);await assert.rejects(g.roomPassword(r,'其他口令'));await g.roomPassword(r,'密令四字');
 assert.throws(()=>g.observer(r));assert.throws(()=>act(b,'configure',{options:opt}));
 act(a,'configure',{options:opt});const key=g.observer(r).token;
 const who=g.authenticate(r,key);assert.throws(()=>g.action(r,who,{type:'ready',ready:true}));
 const s=g.serialize(r,who);assert.equal(s.you,null);assert.equal(s.host,null);
 for(const secret of [key,a.token,r.lock.salt,r.lock.proof,'密令四字'])assert(!JSON.stringify(s).includes(secret));
 act(a,'handover',{id:b.id});assert.equal(r.ownerId,b.id);
 act(a,'depart');assert.equal(b.seat,1);assert.throws(()=>g.authenticate(r,a.token));
 act(b,'configure',{options:{...opt,watch:false}});assert.throws(()=>g.authenticate(r,key));
});
test('顺序发言、观战保密与掉线接管再回席',()=>{
 const {r,p,act}=table();r.auto=true;r.options=opt;r.ownerId=p[0].id;r.watchKey='临时令';
 act(0,{type:'chat',channel:'spy',text:'秘密消息'});
 const v=g.serialize(r,g.authenticate(r,r.watchKey));assert(v.players.every(x=>!x.faction));assert(!JSON.stringify(v).includes('秘密消息'));
 r.phase='discussion';r.phaseStartedAt=Date.now();r.council={votes:{}};assert.equal(g.floorSeat(r),p[0].id);
 assert.throws(()=>act(1,{type:'chat',channel:'open',text:'抢先'}));
 r.phase='voting';p[0].seenAt=Date.now()-61000;g.presence(r,{player:p[1]});
 assert(p[0].proxy);const vote=r.council.votes[p[0].id];assert(vote);
 g.presence(r,g.authenticate(r,p[0].token));assert(!p[0].simulated);assert.equal(r.council.votes[p[0].id],vote);
});

test('主动邀约只由陪练发起，不与自己订约，玩家能拒绝',()=>{
 const {r,p,act,see}=table();r.phase='discussion';r.day=2;r.council={speeches:[],votes:{}};
 p[3].simulated=true;
 for(let n=0;n<150&&!r.council.pacts?.length;n++)g.initiative(r,[p[3]]);
 const pact=see(4).council.pacts[0];assert.equal(pact.actor,p[3].id);assert.notEqual(pact.actor,pact.target);
 if(pact.peer){
  assert.equal(new Set([pact.peer,pact.actor,pact.target]).size,3);
  const i=p.findIndex(x=>x.id===pact.peer);act(i,{type:'answerPact',id:pact.id,accept:false});
  assert.equal(pact.status,'refused');
 }
 assert(!JSON.stringify(see(4).council).includes('faction'));
 g.initiative(r,[p[3]]);assert.equal(r.council.pacts.length,1);
});

test('导入旧数组、熟练度五阶、二十成就、重入去重与坏档回滚',()=>{
 const logic=require('node:vm').compileFunction(app.slice(app.indexOf('const careerKey ='),app.indexOf('function showCareer('))+
  '\nreturn {mastery,mergeProfile,packageProfile,medals,medalPanel,careerRows}', ['window','galleryHeroes']);
 const open=()=>{const store=new Map();return logic({localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)}},g.ALL_HEROES)};
 const ui=open(),rows=Array.from({length:212},(_,i)=>({key:'k'+i,hero:'曹操',won:true,used:true,mode:'practice',faction:i%2?'ally':'spy',at:1000-i,title:'<img>'}));
 assert.equal(Object.keys(ui.medals).length,20);
 assert.equal(ui.mastery('曹操').rank,0);
 for(const [n,k] of [[2,1],[7,2],[14,3],[28,4]])assert.equal(ui.mastery('曹操',rows.slice(0,n)).rank,k);
 assert.equal(ui.mergeProfile(rows),212);assert.equal(ui.careerRows().length,200);
 const data=ui.packageProfile(),copy=open();assert.equal(copy.mergeProfile(data),212);assert.equal(copy.mergeProfile(data),0);
 assert.equal(copy.mastery('曹操').xp,212*13);assert.match(copy.medalPanel(),/已达成 · 文武双全/);
 assert.throws(()=>copy.mergeProfile([{...rows[0],hero:'<img>'}]));assert.equal(copy.mastery('曹操').n,212);
});
