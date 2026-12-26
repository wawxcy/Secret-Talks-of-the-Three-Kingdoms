'use strict';
const g=require('../game.cjs'),assert=require('node:assert/strict'),play=require('./conquest.cjs');
const {Worker,isMainThread,workerData,parentPort}=require('node:worker_threads');
if(isMainThread){
 const n=Number(process.argv[2]||5000);
 Promise.all(g.chronicles.map((row,i)=>new Promise((resolve,reject)=>{
 const w=new Worker(__filename,{workerData:{i,n}});w.on('error',reject);w.on('message',resolve)
 }))).then(console.log);
}else{
 const {i,n}=workerData;let wins=0;
 for(let j=0;j<n;j++){
  const r=g.beginStory(i,['voice','clue',''][j%3]);assert.equal(r.players[0].heroId,g.chronicles[i][1]);
  assert.equal(r.players.filter(p=>p.faction==='spy').length,2);assert.equal(new Set(r.players.map(p=>p.heroId)).size,8);
  play(r);const end=g.storyView(r);assert.equal(end.cleared,end.task||end.won);wins+=+end.won;
 }
 assert(wins>0);parentPort.postMessage({i,n,wins});
}
