'use strict';
const {execFile}=require('node:child_process'),{promisify}=require('node:util'),path=require('node:path');
const {presets,modes}=require('./campaign.cjs');
const scale=Number(process.argv[2]||1);
async function groups(list,n,parts,first) {
 const rows=await Promise.all(list.map(async mode=>{
 const data=await Promise.all(Array.from({length:parts},async(_,i)=>JSON.parse((await promisify(execFile)(process.execPath,[path.join(__dirname,'balance.cjs'),n/parts,first+i*n/parts,mode],{windowsHide:true,maxBuffer:1024*1024})).stdout)));
 const sum=f=>data.reduce((s,r)=>s+f(r),0);
 const wins=sum(r=>Object.values(r.levels).reduce((a,v)=>a+v.ally,0));
 const unique=new Set(data.flatMap(r=>Object.keys(r.rosters))).size;
 if(mode==='all'&&unique!==12870)throw Error('missing roster');
 return {mode:mode||'classic',games:n,wins,percent:+(100*wins/n).toFixed(2),rosters:unique,replays:sum(r=>r.replays)};
 }));
 return rows;
}
(async()=>{const fixed=await groups(presets,scale===1?10000:9000,2,75001);
console.error(fixed.map(r=>r.percent));
const broad=await groups(modes,scale===1?12500:250000,2,1);
console.log(JSON.stringify({fixed,broad},null,2));})().catch(e=>{console.error(e);process.exitCode=1});
