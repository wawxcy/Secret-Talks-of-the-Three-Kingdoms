'use strict';
// Cross-check the regular practice driver independently of the all-bot experiment.
const run=require('node:util').promisify(require('node:child_process').execFile);
const assert=require('node:assert/strict');
Promise.all(['','random','draft','all'].map(async mode=>{
 const entries=await Promise.all([[],['kits','storm']].map(async args=>{
  const {stdout}=await run(process.execPath,[require.resolve('./balance.cjs'),12500,1,mode,...args],{windowsHide:true});
  const s=JSON.parse(stdout),rows=Object.values(s.levels),wins=rows.reduce((a,b)=>a+b.ally,0);
  assert.equal(rows.reduce((a,b)=>a+b.games,0),12500);
  return {kits:!!args.length,storm:!!args.length,wins,games:12500,pct:+(wins/125).toFixed(2)};
 }));
 return {mode:mode||'classic',entries};
})).then(a=>console.log(JSON.stringify(a,null,2))).catch(e=>{console.error(e.message.slice(-600));process.exitCode=1});
