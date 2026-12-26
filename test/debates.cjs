'use strict';
const g=require('../game.cjs'),assert=require('node:assert/strict');
const room=g.createRoom();
for(let i=0;i<8;i++)g.addPlayer(room,'席'+i).lobbyReady=true;
g.start(room);g.action(room,{host:true},{type:'next'});room.phase='discussion';room.smartBots=true;
const [player,...bots]=room.players;bots.forEach(b=>b.simulated=true);
for(let i=0;i<10000;i++){
 bots.forEach((b,k)=>b.heroId=g.ALL_HEROES[(i+k)%12].id);
 const root={id:'r'+i,actor:bots[0].id,day:1,target:player.id,stance:1,text:'今日有疑'};
 room.council.speeches=[root];
 for(const move of ['back','audit','press'])g.action(room,{player,host:false},{type:'debate',id:root.id,move});
 const replies=room.council.speeches.filter(l=>l.respondsTo);
 assert.equal(replies.length,7);assert.equal(new Set(replies.map(l=>l.text)).size,7);
 for(const l of replies){
 assert.equal(l.topic,root.id);assert(!/undefined|NaN/.test(l.text));
 assert(room.council.speeches.some(t=>t.id===l.respondsTo&&t.round===l.round));}
}
console.log('10000 个议题，30000 轮，70000 条回应通过');
