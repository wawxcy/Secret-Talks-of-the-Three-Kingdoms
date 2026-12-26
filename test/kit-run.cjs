'use strict';
const assert=require('node:assert/strict'),run=require('node:util').promisify(require('node:child_process').execFile);
const totals={};
Promise.all(Array.from({length:10},async(_,i)=>{
 const {stdout}=await run(process.execPath,[require.resolve('./balance.cjs'),10000,i*10000+1,'all','kits','storm'],{windowsHide:true});
 for(const [key,n] of Object.entries(JSON.parse(stdout).kits))totals[key]=(totals[key]||0)+n;
})).then(()=>{
 assert.ok(Object.keys(totals).length>=6);console.log(totals);
}).catch(e=>{console.error(e.message.slice(-650));process.exitCode=1});
