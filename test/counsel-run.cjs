'use strict';
// Reproduce with node test/counsel-run.cjs > test/results-0157.json
const {execFile}=require('node:child_process'),{promisify}=require('node:util'),path=require('node:path');
const fs=require('node:fs'),assert=require('node:assert/strict');
const {presets,modes}=require('./campaign.cjs');
const queue=[],summary=new Map();
function add(label,mode,count,offset,args=[]){
 summary.set(label,{label,mode:mode||'classic',games:0,wins:0,replays:0,isolated:0,events:{},rosters:new Set()});
 for(let i=0;i<count;i++)queue.push({label,mode,args,start:offset+i*12500,n:12500});
}
add('genius','all',8,400001,['genius','isolate']);
add('weather','all',8,500001,['storm']);
add('observe',presets[3],4,250001);
for(const m of modes)add(m||'classic',m,30,1);
let done=0;
const log=process.env.COUNSEL_PROGRESS;
async function run(){
 while(queue.length){
  const {label,mode,start,n,args}=queue.shift();
  const {stdout}=await promisify(execFile)(process.execPath,[path.join(__dirname,'balance.cjs'),n,start,mode,...args],{windowsHide:true,maxBuffer:2048000});
  const a=JSON.parse(stdout),row=summary.get(label);
  for(const l of Object.values(a.levels)){row.games+=l.games;row.wins+=l.ally}
  row.replays+=a.replays;row.isolated+=a.isolated||0;
  for(const [key,x] of Object.entries(a.events||{}))row.events[key]=(row.events[key]||0)+x;
  for(const key of Object.keys(a.rosters))row.rosters.add(key);
  const progress=[++done,label,start,row.games,row.wins].join(' ');
  if(log)fs.appendFileSync(log,progress+'\n');else console.error(progress);
 }
}
Promise.all(Array.from({length:12},run)).then(()=>{
 const out=[...summary.values()].map(r=>({...r,percent:+(r.wins*100/r.games).toFixed(2),rosters:r.rosters.size}));
 assert.equal(out.at(-1).rosters,12870);assert.equal(out[0].isolated,100000);
 assert.equal(Object.keys(out[1].events).length,8);
 assert.equal(out.reduce((s,r)=>s+r.games,0),1750000);
 console.log(JSON.stringify(out,null,2));
}).catch(e=>{console.error(e);process.exitCode=1});
