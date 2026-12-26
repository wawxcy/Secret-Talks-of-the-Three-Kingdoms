
'use strict';
// Run explicitly with node test/campaign.cjs. Only fixture processes, no real rooms or network.
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const path=require('node:path');
const assert=require('node:assert/strict');
const presets=[
 'guo+liu+lv+sun+zhang+zhao+zhou+zhuge',
 'diao+guan+guo+sun+zhang+zhao+zhou+zhuge',
 'cao+guo+liu+lv+sima+sun+zhao+zhou',
 'diao+guan+liu+lv+sima+sun+zhang+zhou',
 'cao+guo+sima+sun+zhang+zhao+zhou+zhuge'
];
const modes=['','random','draft','all'];
async function run(n,start,mode){
 const {stdout}=await promisify(execFile)(process.execPath,[path.join(__dirname,'balance.cjs'),n,start,mode],{windowsHide:true,maxBuffer:1024*1024});
 return JSON.parse(stdout);
}
function summarize(mode,parts){
 const roster=new Set(), levels={};
 let games=0,wins=0,replays=0,nights=0;
 for(const part of parts){
   replays+=part.replays;nights+=part.nights;
   for(const rosterName of Object.keys(part.rosters))roster.add(rosterName);
   for(const [key,val] of Object.entries(part.levels)){
     games+=val.games;wins+=val.ally;
     const row=levels[key]??={games:0,ally:0,player:0};
     for(const field of Object.keys(row))row[field]+=val[field];
   }
 }
 assert.equal(games,presets.includes(mode)?9000:125000);
 if(mode==='all')assert.equal(roster.size,12870);
 return {mode:mode||'classic',games,allyWins:wins,allyPercent:Number((100*wins/games).toFixed(2)),rosters:roster.size,replays,nights,levels};
}
async function main(){
 const groups=await Promise.all(modes.map(async mode=>summarize(mode,await Promise.all([1,62501].map(first=>run(62500,first,mode))))));
 const fixed=await Promise.all(presets.map(async mode=>summarize(mode,[await run(9000,75001,mode)])));
 console.log(JSON.stringify({groups,fixed},null,2));
}
if(require.main===module)main().catch(error=>{console.error(error);process.exitCode=1;});
module.exports={summarize,modes,presets};
