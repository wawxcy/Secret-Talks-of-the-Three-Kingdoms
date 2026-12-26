'use strict';
// 8 synthetic seats per game. Deterministic test-only RNG and virtual clock. No networking.
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
const assert=require('node:assert/strict');
const modes=['classic','random','draft','all'];
const batch=5000;
if(isMainThread){
 const n=Number(process.argv[2]||2000000);
 assert(Number.isInteger(n/(4*batch)));
 const rows=modes.map(mode=>({mode,games:0,ally:0,days:0,kits:0,weather:0,rosters:new Set()}));
 let next=0,done=0;
 const workers=Math.min(12,n/batch);
 Promise.all(Array.from({length:workers},()=>new Promise((resolve,reject)=>{
  const w=new Worker(__filename,{workerData:{batch}});
  const assign=()=>{if(next*batch>=n)w.postMessage(null);else w.postMessage(next++)};
  w.on('message',x=>{
   const r=rows[x.mode];
   for(const field of ['games','ally','days','kits','weather'])r[field]+=x[field];
   for(const key of x.rosters)r.rosters.add(key);
   done+=x.games;if(done%50000===0)console.error(done);
   assign();
  });
  w.on('error',reject);w.on('exit',code=>code?reject(Error('worker '+code)):resolve());assign();
 }))).then(()=>{
  assert.equal(done,n);assert.equal(rows[3].rosters.size,495);
  console.log(JSON.stringify(rows.map(x=>({...x,rosters:x.rosters.size,allyPct:+(100*x.ally/x.games).toFixed(2)})),null,2));
 }).catch(e=>{console.error(e);process.exitCode=1});
}else{
 const path=require.resolve('../game.cjs');
 const src=require('node:fs').readFileSync(path,'utf8');
 const mod={exports:{}};
 let seed=0,serial=0,now=1900000000000;
 const rng={randomInt(max){
   seed=seed+0x6d2b79f5|0;
   let x=Math.imul(seed^seed>>>15,seed|1);
   x^=x+Math.imul(x^x>>>7,x|61);
   return Math.floor(((x^x>>>14)>>>0)*max/4294967296);
 },randomBytes:()=>({toString:()=> 'test-'+ ++serial})};
 require('node:vm').compileFunction(src+'\nmodule.exports.beginNight=beginNight;', ['module','require','Date'],{filename:path})(mod,k=>k==='node:crypto'?rng:require(k),{now:()=>now});
 const g=mod.exports;
 const combos=[];
 for(let mask=0;mask<4096;mask++){
  const ids=g.ALL_HEROES.filter((h,i)=>mask&(1<<i)).map(h=>h.id);
  if(ids.length===8)combos.push(ids);
 }
 parentPort.on('message',id=>{
  if(id===null){parentPort.close();return}
  const mode=id%4,r={mode,games:0,ally:0,days:0,kits:0,weather:0,rosters:new Set()};
  for(let j=0;j<workerData.batch;j++){
   const i=Math.floor(id/4)*batch+j;
   seed=i*4+mode+71;serial=0;now=1900000000000;
   const a=g.createAutoRoom('演武',true,true);
   a.players[0].simulated=true;
   a.difficulty=['easy','normal','hard','genius'][i%4];
   if(mode)a.lineup={mode:mode===3?'custom':modes[mode],ids:combos[i%495]};
   a.kits=i%8>=4;
   if(i%16>=8)g.eventsConfig(a,'storm');
   g.start(a);g.beginNight(a);
   for(let k=0;k<120&&a.phase!=='ended';k++){now+=250000;assert(g.tick(a),'stalled '+a.phase)}
   assert.equal(a.phase,'ended');assert.equal(new Set(a.players.map(p=>p.heroId)).size,8);
   const live=a.players.filter(p=>p.alive),spies=live.filter(p=>p.faction==='spy').length;
   assert(spies===0||2*spies>=live.length);assert.equal(a.winner,spies?'spy':'ally');
   r.games++;r.ally+=Number(!spies);r.kits+=+a.kits;r.weather+=+!!a.events;r.days+=a.day;
   r.rosters.add(a.players.map(p=>p.heroId).sort().join('+'));
  }
  parentPort.postMessage(r);
 });
}
