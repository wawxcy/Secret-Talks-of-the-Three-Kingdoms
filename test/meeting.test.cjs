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
