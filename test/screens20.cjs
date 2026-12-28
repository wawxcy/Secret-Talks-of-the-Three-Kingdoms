'use strict';
// Optional local browser suite. Install Playwright and its Chromium build first.
const {chromium} = require('playwright');
const browserOptions={headless:true};
if(process.env.MIYI_CHROMIUM)browserOptions.executablePath=process.env.MIYI_CHROMIUM;
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const url=pathToFileURL(path.resolve(__dirname,'..','试玩入口.html')).href;
async function run(browser,width,height) {
  const p=await browser.newPage({viewport:{width,height},locale:'zh-CN'});
  p.setDefaultTimeout(45000);
  const mission=process.argv.includes('--missions')?({1366:'stars',375:'lone',320:'guard',412:'duel'})[width]:null;
  const errors=[];
  p.on('pageerror',error=>errors.push(error.message));
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,150))});
  const btn=a=>p.locator(`[data-action="${a}"]`).first();
  const click=async a=>{
    if(!['skip-duel','skip-skill-scene'].includes(a))return btn(a).click();
    // A short scene can finish between the visibility check and the click.
    const dialog=p.locator(a==='skip-duel'?'#duel-scene':'#skill-scene');
    try{await btn(a).click({timeout:2600})}
    catch(e){if(e.name!=='TimeoutError'||await dialog.isVisible()||await btn(a).isVisible())throw e}
    await dialog.waitFor({state:'hidden'});
  };
  const pick=(a,index=1)=>p.locator(`[data-field="${a}"]`).selectOption({index});
  const phase=()=>p.locator('.phase-title').evaluate(e=>e.firstChild.textContent.trim());
  const shot=async(name)=>{
    if(await p.evaluate(()=>document.documentElement.scrollWidth > innerWidth+1))errors.push('overflow '+name);
    if([1366,375,320,412].includes(width))await p.screenshot({path:`qa/${mission||width}-${name}.png`});
  };
  try{
    await p.clock.install({time:new Date('2026-12-13T12:00:00+08:00')});
    await p.addInitScript(()=>{
      window.tallies=0;
      new MutationObserver(()=>{
        const rows=document.querySelectorAll('.ledger.revealing .tally-track span');
        if(!rows.length)return;
        const delays=[...rows].map(el=>parseFloat(getComputedStyle(el).animationDelay));
        if(delays.some((value,i)=>i>0&&value<delays[i-1]))throw Error('唱票时间逆序');
        for(const el of rows)if(!el.textContent.includes('→')&&el.textContent!=='暂隐')throw Error('唱票缺失');
        window.tallies++;
      }).observe(document,{childList:true,subtree:true});
    });
    await p.goto(url);
    await shot('start');
    await click('mix');await p.locator('[data-action=pace][data-id='+(width%3?'quick':'normal')+']').click();
    await p.locator('#mix-dialog [data-action=lite]').click();await p.locator('#mix-dialog [data-action=lite]').click();
    await click('close-mix');
    await click('create-practice');
    if(mission)await p.locator('[data-action=mission][data-id='+mission+']').click();
    await shot('lobby');
    await click('ready');
    await click('toggle-secret');
    await shot('read');
    const role=await p.locator('.secret-card').innerText();
    await click('read-card');
    await click('book');
    const tab=k=>p.locator('#intel-book [data-action="book-tab"][data-id='+k+']').click();
    await tab('secret');await click('book-grade');
    assert.equal(await p.locator('.private-grades button').count(),35);
    assert(await p.locator('#intel-book').evaluate(e=>e.scrollWidth<=e.clientWidth+2));
    await p.evaluate(()=>window.dispatchEvent(new Event('blur')));
    assert.equal(await p.locator('#intel-book[open]').count(),0);
    await click('book');await tab('secret');
    assert.equal(await p.locator('.private-grades button[aria-pressed=true]').count(),1);
    await click('book-grade');await click('book-close');await click('cycle-note');
    const note=()=>p.locator('.note-suspect').count();
    const before=await note();
    await p.evaluate(()=>window.dispatchEvent(new Event('blur')));
    const after=await note();
    assert.equal(after,0);
    console.log(width,'marked before/after blur, closed letter',before,after);
    await click('timer');
    await p.clock.fastForward(55000);
    assert.equal(await phase(),'夜间行动');
    await p.reload();
    assert.equal(await p.locator('#clock-label').innerText(),'对局已暂停');
    await click('timer');
    await p.clock.fastForward(48000);
    assert.equal(await p.locator('#clock-label').innerText(),'等候补交');
    await shot('night');
    const phases=[];
    for(let i=0;i<80;i++){
      for(const a of ['skip-duel','skip-skill-scene'])if(await btn(a).isVisible())await click(a);
      const cur=await phase();
      phases.push(cur);
      if(cur==='白天军议') {
        assert.equal(await p.locator('.ring-seat').count(),8);
          assert(await p.locator('.ring-seat').nth(5).evaluate(e=>e.classList.contains('self')));
          if(await btn('propose').count()){
            await p.locator('.ring-seat:not(.self,.dead) [data-action=point]').first().click();
            await p.locator('#point-menu [data-pick=vouch]').click();
            assert(await p.locator('[data-field=pactTarget]').inputValue());await p.locator('[data-field=pactKind]').selectOption('ally');
          }
        if(!phases.slice(0,-1).includes(cur))await p.locator('.round-panel').screenshot({path:'qa/'+width+'-ask.png'});
        if(!phases.slice(0,-1).includes(cur)){
          await click('book-pin');await click('book');await tab('saved');
          assert.equal(await p.locator('#book-content .fact').count(),1);
          await tab('links');await click('book-focus');
          assert.equal(await p.locator('#book-content svg text').count(),8);
          await p.screenshot({path:'qa/book'+width+'.png'});await click('book-close');
        }
        if(!await p.locator('.self.dead').count() && await btn('cite-open').count()){
          await click('cite-open');await click('cite-send');
          await p.locator('.speech-bubble').filter({hasText:'当时有何依据'}).first().waitFor();
        }
        if(await btn('propose').count()){
          await pick('pactPeer',1);await pick('pactTarget',2);await click('propose');await p.locator('.diplomacy .parchment').first().waitFor();console.log(width,'立约通过');
        }
        if(await btn('question').count()){assert(await btn('debate').count());await click('debate');await p.locator('.debate-link').first().waitFor();console.log(width,'舌战通过');await p.locator('.face-off').waitFor();await p.locator('.face-off').screenshot({path:'qa/face'+width+'.png'});await click('lite');assert.equal(await p.locator('.face-off').count(),0);await click('lite')}
        const ask=btn('question');
        if(false && await ask.count()){
          await click('speech-next');
          await ask.click();
          await p.locator('.floor [data-move=press]').click();
          assert.match(await p.locator('.floor').innerText(),/投/);
          await pick('intent',2);
          await pick('speakTarget',1);
          await click('speak');
          await p.locator('.statement').waitFor({state:'hidden'});
          assert.match(await p.locator('.speeches').innerText(),/我愿保/);
          assert.equal(await ask.count(),0);
          assert.ok(await p.locator('.floor').innerText());
        }
        if(!phases.slice(0,-1).includes(cur)){
          await p.locator('.round-panel').screenshot({path:'qa/'+width+'-table.png'});
          await click('switch-board');assert.equal(await p.locator('.board .hero-card').count(),8);await click('switch-board');
        }
      }
      if(cur==='对局结束') break;
      if(cur==='夜间行动' && !(await p.locator('.self.dead').count())) {
        await click('toggle-secret');
        if(await btn('submit-attack').count()){
          await pick('attackTarget');await pick('executor');await click('submit-attack');
        }
        if(i===0)await shot('secret');
        if(i===0 && mission && mission!=='duel'){
          await p.locator('[data-field=useSkill]').check();
          await pick('target1');
          if(mission==='stars')await pick('target2',2);
        }
        await click('submit-night');
        if(await btn('skip-skill-scene').isVisible())await click('skip-skill-scene');
      }else if(cur==='白天军议' || cur==='本轮结算'){
        if(!phases.slice(0,-1).includes(cur))await shot(cur==='白天军议'?'day':'result');
        await click('fast-forward');continue;
      }else if((cur==='投票放逐'||cur==='平票加投') && await btn('submit-vote').count()){
        await pick('voteTarget');
        await click('submit-vote');
        if(!phases.slice(0,-1).includes(cur))await shot('vote');
      }else if(await btn('skip-skill').count()){
        await click('skip-skill');continue;
      }
      await p.clock.fastForward(46000);
      await p.waitForTimeout(20);
    }
    assert.equal(await phase(),'对局结束');
    if(mission)assert.match(await p.locator('.training-goal').innerText(),/挑战成功|挑战未完成/);
    assert.ok(await p.locator('.review').count());
    console.log(width,'唱票刷新',await p.evaluate(()=>window.tallies));
    await shot('ended');console.log(width,'turns',await p.locator('.turning-item').count())
    for(const a of ['skip-duel','skip-skill-scene'])if(await btn(a).isVisible())await click(a);
    assert.equal(await p.locator('.honor').count(),8);
    assert.equal(await p.locator('.unfurled span').count(),8);
    const battleDl=p.waitForEvent('download');await click('battle-save');const pic=await battleDl;
    assert.match(pic.suggestedFilename(),/个人战报\.png/);const f='qa/report'+width+'.png';await pic.saveAs(f);
    const buf=fs.readFileSync(f);assert.equal(buf.readUInt32BE(16),1080);assert.equal(buf.readUInt32BE(20),1440);
    await p.locator('.after-report summary').click();
    assert.equal(await p.locator('.review-metrics>div').count(),4);
    await p.locator('.mind-history>summary').click();
    assert.equal(await p.locator('.mind-history>.brain').count(),7);
    const chosen=p.locator('.brain').filter({has:p.locator('.mind-reason')}).first();
    if(await chosen.count()){
      await chosen.locator('summary').click();
      assert(await chosen.locator('.suspicion.picked').count()>0);
    }else await p.locator('.brain summary').first().click();
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    if(width===375||width===1366)await p.locator('.mind-history').screenshot({path:'qa/review'+width+'.png'});
    await p.locator('.mind-history>summary').click();await p.locator('.after-report summary').click();
    await p.locator('.rating summary').click();assert.equal(await p.locator('.rate-items select').count(),6);
    await p.locator('.rate-items select').last().selectOption('5');await click('rating-save');
    await click('analysis-open');assert.equal(await p.locator('.rhythm-report').count(),1);assert.equal(await p.locator('#analysis-dialog tbody tr').count(),16);
    assert.match(await p.locator('#analysis-dialog').innerText(),/5\.0 \/ 5/);await click('analysis-close');
    const [dl]=await Promise.all([p.waitForEvent('download'),click('report-save')]);
    const report=JSON.parse(fs.readFileSync(await dl.path(),'utf8'));assert.equal(report.lineup.length,8);
    assert.equal(report.version,require('../package.json').version);assert.equal(report.scores[5],5);assert(report.paceStats.tries>0);assert(report.paceStats.repeats<=report.paceStats.lines);assert(!/token|name|练习玩家|内应|chat|note|dealId|message|roomCode/.test(JSON.stringify(report)));
    await p.locator('.rating summary').click();
    await p.locator('.honors summary').filter({hasText:'八将评功'}).click();
    await p.locator('.honor').last().click();
    for(let repeat=0;repeat<2;repeat++){
      await click('career');
      assert.equal(await p.locator('.career-row').count(),1);
      await p.locator('[data-filter=table]').click();
      assert.equal(await p.locator('.career-row').count(),0);
      await p.locator('[data-filter=practice]').click();
      assert.equal(await p.locator('.career-row').count(),1);
      if(!repeat){
       await p.locator('.profile summary').click();
       await p.locator('.rank-line button:enabled').first().click();
       const download=p.waitForEvent('download');await click('save-profile');
       const saved=await download,content=JSON.parse(fs.readFileSync(await saved.path(),'utf8'));
       assert.equal(content.rows.length,1);assert(content.frame);
       assert(!JSON.stringify(content).includes('token'));
       const picker=p.waitForEvent('filechooser');await click('load-profile');
       await (await picker).setFiles({name:'记录.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(content))});
       await p.locator('#toast').filter({hasText:'新增 0 局'}).waitFor();
       assert.equal(await p.locator('.career-row').count(),1);
      }
      await shot('career');
      await click('close-career');
      if(!repeat)await p.reload();
    }
    await click('reset');await p.locator('#confirm-ok').click();
    if(mission)assert.equal(await p.locator('.missions [aria-pressed=true]').getAttribute('data-id'),mission);
    await click('ready');assert.equal(await phase(),'查看身份');
    assert.equal(await p.locator('.secret-card').count(),0);
    await click('home');await click('resume');assert.equal(await phase(),'查看身份');
    assert.deepEqual(errors,[]);
    console.log(width,'ok',role.split('\n').slice(0,2).join(' '), phases.join('→'));
  }catch(e){console.error(width,errors,await p.locator('.phase-title,#toast,.auto-guide,#clock').allTextContents());throw e;}
  finally{await p.close()}
}
(async()=>{
 const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'miyi-screen-'));process.chdir(dir);fs.mkdirSync('qa');console.log('截图目录',dir);
 const browser=await chromium.launch(browserOptions);
 const screens=[[320,568],[360,740],[375,812],[390,844],[412,915],[430,932],[600,960],[768,1024],[1024,768],[1280,720],[1366,800],[1920,1080],[344,882],[820,1180],[1536,864],[568,320],[844,390],[1280,800],[912,1368],[1600,900],[393,852],[414,896],[800,1280],[1440,900],[2560,1440]];
 try{
  const start=Number(process.argv[2]||0);
  assert(Number.isInteger(start)&&start>=0&&start<screens.length);
  const end=process.argv[2]?Math.min(start+4,screens.length):screens.length;
  for(let i=start;i<end;i+=4){
   const results=await Promise.allSettled(screens.slice(i,i+4).map(([w,h])=>run(browser,w,h)));
   for(const r of results)if(r.status==='rejected'){console.error(r.reason);process.exitCode=1}
   if(process.exitCode)break;
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
