'use strict';
// node test/million.cjs > test/results-0137.json
const {execFile}=require('node:child_process'),{promisify}=require('node:util'),path=require('node:path');
const {presets,modes}=require('./campaign.cjs');
const queue=[],summary=new Map();
for(const mode of modes.concat(presets)){
 const fixed=presets.includes(mode);
 summary.set(mode,{mode:mode||'classic',games:0,wins:0,replays:0,rosters:new Set()});
 for(let i=0;i<(fixed?1:20);i++)queue.push([mode,fixed?75001:i*12500+1,fixed?9000:12500]);
}
let done=0;
async function worker(){
 while(queue.length){
  const [mode,start,n]=queue.shift();
  const {stdout}=await promisify(execFile)(process.execPath,[path.join(__dirname,'balance.cjs'),n,start,mode],{windowsHide:true,maxBuffer:2048000});
  const data=JSON.parse(stdout),row=summary.get(mode);
  for(const l of Object.values(data.levels)){row.games+=l.games;row.wins+=l.ally}
  row.replays+=data.replays;
  for(const key of Object.keys(data.rosters))row.rosters.add(key);
  console.error(++done,mode||'classic',start,n,row.games,row.wins);
 }
}
Promise.all(Array.from({length:10},worker)).then(()=>{
 const out=[...summary.values()].map(r=>({...r,percent:+(r.wins*100/r.games).toFixed(2),rosters:r.rosters.size}));
 if(out[3].rosters!==495||out.reduce((s,r)=>s+r.games,0)!==1045000)throw Error('coverage');
 console.log(JSON.stringify(out,null,2));
}).catch(e=>{console.error(e);process.exitCode=1});
