'use strict';
// Optional local browser suite. Install Playwright and its Chromium build first.
const {chromium} = require('playwright');
const browserOptions={headless:true};
if(process.env.MIYI_CHROMIUM)browserOptions.executablePath=process.env.MIYI_CHROMIUM;
const assert = require('node:assert/strict');
const {once} = require('node:events');
const {mkdtempSync,existsSync,unlinkSync,rmdirSync} = require('node:fs');
const {join} = require('node:path');
const {tmpdir} = require('node:os');
const action = (page, name) => page.locator(`[data-action="${name}"]`);
const click = (page, name) => action(page,name).first().click();
const phase = (page, text) => page.locator('.phase-title').filter({hasText:text}).waitFor({timeout:12000});
async function main(){const short=process.argv.includes('--short');
  const dir=mkdtempSync(join(tmpdir(),'miyi-v19-qa-'));
  process.env.PORT='0';
  process.env.SANGUO_DATA_DIR=dir;
  const start=Date.now;let offset=0;Date.now=()=>start()+offset;
  const server=require('../server.cjs');
  let browser;
  const pages=[], issues=[];
  const each=fn=>Promise.all(pages.map(fn));
  async function tab(width,height){
    const p=await browser.newPage({viewport:{width,height},locale:'zh-CN'});
    pages.push(p);
    p.setDefaultTimeout(40000);
    p.on('pageerror',e=>issues.push(e.message));
    p.on('response',r=>{if(r.status()>=400)issues.push(`${r.status()} ${new URL(r.url()).pathname}`)});
    return p;
  }
  try{
    if(!server.listening) await once(server,'listening');
    assert.equal(server.address().address,'127.0.0.1');
    const base=`http://127.0.0.1:${server.address().port}`;
    browser=await chromium.launch(browserOptions);
    const owner=await tab(1366,800);
    const view=p=>p.evaluate(()=>roomClient.read(roomClient.current()));
    const send=(p,data)=>p.evaluate(async data=>{const seat=roomClient.current(),current=await roomClient.read(seat);const next=await roomClient.action(seat,data,roomClient.step(current));receive(next);return next.phase},data);
    await owner.goto(base);await click(owner,'tab-auto');
    await owner.fill('#auto-form [name=name]','主公');await owner.click('#auto-form button');await phase(owner,'会盟准备');
    await send(owner,{type:'configure',options:{talk:90,vote:35,watch:true,level:'normal',effects:short?'short':'full',proxy:false}});
    await click(owner,'kits');await owner.locator('[data-action=kits]').filter({hasText:'关闭'}).waitFor();
    const invite=await owner.locator('.network-links').first().innerText();
    for(let i=1;i<8;i++)await tab(i%2?375:1024,i%2?812:768);
    await Promise.all(pages.slice(1).map(async (p,i)=>{
     await p.goto(invite);await p.fill('#join-form [name=name]','宾客'+(i+1));await p.click('#join-form button');await phase(p,'会盟准备');
    }));
    const viewer=await browser.newPage({viewport:{width:390,height:844}});viewer.setDefaultTimeout(18000);
    viewer.on('pageerror',e=>issues.push(e.message));
    await viewer.goto(invite);await viewer.fill('#join-form [name=name]','观战员');await viewer.check('#join-form [name=watch]');await viewer.click('#join-form button');await viewer.locator('.watch').waitFor();
    await each(p=>click(p,'ready'));await each(p=>phase(p,'查看身份'));
    const watched=await view(viewer);assert(watched.spectator&&!watched.you&&!watched.host);assert(watched.players.every(p=>p.faction===null));assert(!JSON.stringify(watched).includes('"spent":'));
    let views=await each(view);const ids=views.map(v=>v.you.id);
    assert.equal(new Set(ids).size,8);
    assert.equal(new Set(views.map(v=>v.you.card.key)).size,8);
    for(const v of views)assert.equal((JSON.stringify(v).match(/"spent":/g)||[]).length,1);
    assert(views.every(v=>v.host===null&&v.players.every(p=>p.faction===null)&&v.you.wolfTeam.length===(v.you.faction==='spy'?2:0)));
    await each(p=>click(p,'toggle-secret'));await each(p=>click(p,'read-card'));
    await each(p=>phase(p,'夜间行动'));
    const read=()=>view(owner);
    const seat=id=>pages[ids.indexOf(id)];
    const spies=views.filter(v=>v.you.faction==='spy').map(v=>v.you.id);
    await click(seat(spies[0]),'toggle-secret');
    await seat(spies[0]).selectOption('#scheme-mode','focus');await click(seat(spies[0]),'scheme');
    await click(seat(spies[1]),'toggle-secret');await seat(spies[1]).locator('[data-action=answerScheme][data-answer=yes]').click();
    const a=(await view(seat(spies[0]))).you.scheme;assert.equal(a.status,'accepted');
    assert((await each(view)).every(v=>JSON.stringify(v).includes(a.id)===spies.includes(v.you.id)));
    await send(seat(spies[0]),{type:'chat',channel:'spy',text:'暗号戊申'});
    views=await each(view);assert(views.every(v=>JSON.stringify(v).includes('暗号戊申')===spies.includes(v.you.id)));
    assert(!JSON.stringify(await view(viewer)).includes('暗号戊申'));await pages[2].reload();await phase(pages[2],'夜间行动');assert.equal((await view(pages[2])).you.id,ids[2]);
    const observer=viewer;let matched=0;
    for(let i=0;i<36;i++){
     const v=await read();if(v.phase==='ended')break;
     const active=v.players.filter(p=>p.alive).map(p=>p.id);
     const spy=active.find(id=>spies.includes(id));
     if(v.phase==='night'){
      await send(seat(spy),{type:'attack',attackTarget:active.find(id=>!spies.includes(id)),executor:spy,expectedAttackRevision:0});
      await Promise.all(active.map(id=>send(seat(id),{type:'night',useSkill:false})));offset+=6100;
     }else if(v.phase==='discussion'||v.phase==='day_result'){
      if(v.phase==='discussion'&&v.day===1){
        const [a,b]=active;
        const talk=(id,mode,data={})=>send(seat(id),{type:'whisper',mode,...data});
        await talk(a,'invite',{target:b});
        const invite=(await view(seat(b))).whispers.at(-1);
        await talk(b,'yes',{id:invite.id});
        await talk(a,'talk',{id:invite.id,index:0,text:'城北暗哨'});
        const fresh=await each(view);
        assert(fresh.every(v=>JSON.stringify(v).includes('城北暗哨')===[a,b].includes(v.you.id)));
        assert(!(await view(observer)).whispers.length);
        assert.equal(await observer.locator('.whisper-line').count(),0);
        await seat(b).reload();await phase(seat(b),'白天军议');
        assert.equal((await view(seat(b))).whispers[0].lines[0].text,'城北暗哨');
        await talk(b,'talk',{id:invite.id,index:1,text:'知晓'});
        console.log('密谈刷新、双向回复与6席加观战隔离通过');
        const viewer=views.find(x=>active.includes(x.you.id)&&['rest','veil'].includes(x.you.card.key));
        const p=seat(viewer.you.id);await phase(p,'白天军议');
        const face=p.locator('.ring-seat .seat-face').first();
        await face.hover();assert.notEqual(await face.evaluate(el=>getComputedStyle(el).backgroundImage),'none');
        await p.locator('.kit summary').click();
        await p.evaluate(()=>window.dispatchEvent(new Event('blur')));assert.equal(await p.locator('details.kit[open]').count(),0);
        await p.locator('.kit summary').click();

        await click(p,'card');
        await p.locator('.kit').waitFor({state:'hidden'});if(short)assert.equal(await p.locator('.bamboo-strip').count(),0);else await p.locator('.bamboo-strip').waitFor({timeout:3500});
        assert((await view(p)).you.card.spent);
        const q=views.find(x=>active.includes(x.you.id)&&x.you.card.key==='watch');
        if(q){
          const page=seat(q.you.id);await phase(page,'白天军议');await page.locator('.kit summary').click();
          await page.locator('.kit-choice').nth(0).selectOption({index:1});await page.locator('.kit-choice').nth(1).selectOption({index:2});await click(page,'card');
          await page.locator('.kit').waitFor({state:'hidden'});assert((await view(page)).you.card.spent);
        }
      }
      await send(owner,{type:'fastForward'});
     }else if(v.phase==='voting'){
      await Promise.all(active.map(id=>send(seat(id),{type:'vote',target:spy})));
      const all=await each(view);
      assert(all.every(a=>a.you.vote===spy||!active.includes(a.you.id)));
      assert(all.every(a=>!a.council.votes&&!a.host));matched++;offset+=6100;
     }else offset+=(v.duration+1)*1000;
    }
    views=await each(view);
    assert.equal((await view(viewer)).phase,'ended');await viewer.locator('.watch-ledger').waitFor();assert.equal(await viewer.locator('.league>div').count(),8);assert.equal(matched,2);assert(views.every(v=>v.phase==='ended'&&v.winner==='ally'));
    for(const v of views)assert.deepEqual(v.voteHistory,views[0].voteHistory);
    await viewer.locator('.secret-talk summary').click();
    await viewer.locator('.whisper-line').filter({hasText:'城北暗哨'}).waitFor();
    assert((await each(view)).every(x=>x.whispers[0].lines.length===2));
    await send(owner,{type:'reset'});await each(p=>send(p,{type:'ready',ready:true}));
    views=await each(view);assert(views.every((v,i)=>v.phase==='reading'&&v.gameNo===2&&ids[i]===v.you.id&&v.players[i].table.games===1&&!v.chat.messages.length&&!v.whispers.length));
    await each(p=>phase(p,'查看身份'));assert.deepEqual(issues,[]);
    console.log('8 independent browser sessions + spectator passed: channel isolation, reload, ballots, terminal ledger, rematch');
  }finally{
    if(browser)await browser.close();
    await new Promise(resolve=>server.close(resolve));
    Date.now=start;
    for(const file of ['rooms.json','rooms.json.tmp']){
      const path=join(dir,file);
      if(existsSync(path))unlinkSync(path);
    }
    rmdirSync(dir);
  }
}
main().catch(e=>{console.error(e);process.exitCode=1});
