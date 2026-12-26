'use strict';
const assert=require('node:assert/strict'),run=require('node:util').promisify(require('node:child_process').execFile);
const totals={};
Promise.all(Array.from({length:10},async(_,i)=>{
 const {stdout}=await run(process.execPath,[require.resolve('./balance.cjs'),10000,i*10000+1,'all','tempo'],{windowsHide:true});
 for(const [name,h] of Object.entries(JSON.parse(stdout).heroes))for(const [speed,a] of Object.entries(h.tempo)){
  const row=totals[name+' '+speed]??={games:0,speak:0,skill:0};
  for(const k of Object.keys(row))row[k]+=a[k];
 }
})).then(()=>{
 assert.equal(Object.keys(totals).length,48);
 assert.equal(Object.values(totals).reduce((s,a)=>s+a.games,0),700000);
 console.log(JSON.stringify(totals,null,2));
}).catch(e=>{console.error(e.message.slice(-650));process.exitCode=1});
