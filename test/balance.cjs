'use strict';
// node test/balance.cjs [games] [first index] [random | draft | all | mission ID; omit for classic]
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {compileFunction} = require('node:vm');
const total = Number(process.argv[2] || 100000);
const first = Number(process.argv[3] || 1);
const mode=process.argv[4] || '';
const mission=mode.includes('+')?'':['random','all','draft'].includes(mode)?'':mode;
const lineups=[];
if(mode==='all')for(let mask=0;mask<65536;mask++){
  if(mask.toString(2).split('1').length===9)lineups.push(mask);
}
const filename = require.resolve('../game.cjs');
const load = compileFunction(readFileSync(filename,'utf8'), ['module','require','Date'], {filename});
let seed, now, serial;
function randomInt(max) {
  seed = (seed + 0x6d2b79f5) | 0;
  let x = Math.imul(seed ^ (seed >>> 15), seed | 1);
  x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
  return Math.floor(((x ^ (x >>> 14)) >>> 0) * max / 4294967296);
}
// This in-memory fixture needs unique labels only. Never create a server or save a room.
const fixture = {randomInt, randomBytes: () => ({toString: () => 'test-' + ++serial})};
const engine = {exports:{}};
load(engine, name => name === 'node:crypto' ? fixture : require(name), {now: () => now});
const game = engine.exports;
const levels = process.argv.includes('genius')?['genius']:['easy', 'normal', 'hard'];
const app=readFileSync(require.resolve('../public/app.js'),'utf8');
const replay=compileFunction(app.slice(app.indexOf('function branchResult('),app.indexOf('function branchPanel('))+'\nreturn branchResult;')();
const playFork=process.argv[5]==='fork'?compileFunction(readFileSync(require.resolve('../public/replay.js'),'utf8')+'\nreturn replayBattle;')():null;
const stats = {
  diplomacy:{ally:0,turn:0,vouch:0,joint:0,accepted:0,kept:0,broken:0},
  levels:Object.fromEntries(levels.map(id => [id,{games:0,ally:0,player:0,passed:0,playerSpy:0,spyWins:0,earlyDeath:0}])),
  heroes:Object.fromEntries(game.ALL_HEROES.map(h => [h.id,{ally:0,spy:0,allyWins:0,spyWins:0,
    uses:0, hits:0, firstNight:0, firstExile:0}])),
  replays:0,rosters:{},talks:0, changedRounds:0, votes:0, changedVotes:0, nights:0, archives:0
};

// All choices for seat 1 use its serialized view. Never read the opponents' private state.
function rank(view, index) {
  const {you,players} = view;
  const candidates = players.filter(p => p.alive && p.id !== you.id);
  const scores = new Map(candidates.map(p=>[p.id,((index + p.seat * 13) % 17) / 17]));
  const seat = id => players.find(p => p.id === id);
  function add(id, delta) {
    if (scores.has(id)) scores.set(id, scores.get(id) + delta);
  }
  if(['guandu','chibi','wuzhang','hulao'].includes(mission)){
    for(const s of view.council?.speeches||[]){
      if(s.actor!==you.id&&['rally','suspect','accuse'].includes(s.intent))add(s.target,mission==='guandu'?4:1.5);
    }
    for(const s of view.declarations)if(s.kind==='spy')add(s.target,12);
  }
  for (const id of you.wolfTeam) add(id, -200);
  for (const day of view.pastCouncils) for (const c of day.conflicts) add(c.actor, 16);
  for (const record of view.voteHistory) {
    for (const b of record.ballots) {
      if (b.finalTarget && !seat(b.finalTarget).alive) add(b.voter, seat(b.finalTarget).faction === 'spy' ? -22 : 14);
    }
  }
  for (const d of view.declarations) {
    if (d.kind === 'spy') add(d.target, 9);
    if (d.kind === 'ally') add(d.target, -5);
  }
  for (const {meta} of you.messages) {
    if (!meta?.targets) continue;
    const [a,b] = meta.targets;
    if (meta.hero === 'sima' && meta.acted) {
      const daySkill = view.heroes.find(h => h.id === seat(a).heroId).timing !== 'night';
      add(a, daySkill ? 100 : 9);
    }
    if (meta.hero === 'zhuge') {
      for (const [known, other] of [[a,b],[b,a]]) {
        if (seat(known).faction) add(other,(seat(known).faction === 'spy') === meta.same ? 100 : -80);
        else add(other,meta.same ? -8 : 12);
      }
    }
  }
  return candidates.sort((a,b) => scores.get(b.id) - scores.get(a.id)).map(p => p.id);
}

function play(index) {
  seed = Math.floor((index-1)/3) + 701;
  serial = 0;
  now = 1900000000000;
  const difficulty = levels[(index-1) % levels.length];
  const level = stats.levels[difficulty];
  const room = game.createAutoRoom('演武',true,true);
  const owner = room.players[0];
  const auth = game.authenticate(room,owner.token);
  const send = (type, data={}) => game.action(room,auth,{type,...data});
  const view = () => game.serialize(room,auth);
  send('practiceSettings',{difficulty,mission});
  if(process.argv.includes('kits'))send('kits',{on:true});
  if(process.argv.includes('storm'))send('events',{mode:'storm'});
  if(mode.includes('+'))send('lineup',{mode:'custom',ids:mode.split('+')});
  if(mode==='random'||mode==='draft')send('lineup',{mode});
  if(mode==='all'){
    const mask=lineups[Math.floor((index-1)/3)%lineups.length];
    send('lineup',{mode:'custom',ids:game.ALL_HEROES.filter((_,i)=>mask&(1<<i)).map(h=>h.id)});
  }
  send('ready',{ready:true});
  if(room.phase==='draft')send('pickHero',{hero:view().draft.choices[0]});
  send('readCard');
  let steps = 0,isolated=false;
  while (room.phase !== 'ended') {
    assert.ok(++steps < 110, 'stalled game ' + index);
    const v = view();
    const me = v.you;
    const alive = v.players.find(p => p.id === me.id).alive;
    const ranked = rank(v, Math.floor((index-1)/3));
    const target = ranked[0];
    const allowed = v.phase === 'revote' ? v.council.tied : v.council.duel;
    const preferred = ranked.find(id => !allowed || allowed.includes(id));
    if(v.phase==='intrigue' && v.inquiry.targets.includes(me.id) && !me.suspicion){
      send('suspect',{target});continue;
    } else if(v.phase==='bequest' && me.heroId==='guo'){
      send('skill',{targets:[target,ranked.at(-1)]});continue;
    } else if(v.phase==='balance' && me.heroId==='sun'){
      if(mission==='balance' || v.lastVote.candidate===me.id || me.wolfTeam.includes(v.lastVote.candidate))send('skill');
      else send('skipSkill');
      continue;
    } else if (v.phase === 'night' && alive) {
      if (me.faction === 'spy') {
        send('attack',{attackTarget:target, executor:me.id, expectedAttackRevision:me.attackRevision});
      }
      const skill = v.heroes.find(h => h.id === me.heroId);
      const useSkill = !me.skillUsed && skill.timing === 'night' && (me.heroId!=='xun'||ranked.length>=3);
      const targets = me.heroId === 'guan' ? [me.id] : ranked.slice(0,skill.type==='threeOthers'?3:skill.type === 'twoOthers' ? 2 : 1);
      send('night',{useSkill,targets});
    } else if (v.phase === 'discussion') {
      if(!isolated&&process.argv.includes('isolate')){
        const saved=[seed,serial];
        const observer=room.players.find(p=>p.simulated&&p.alive&&p.faction==='ally');
        const inspect=alter=>{
          const copy=structuredClone(room),bot=copy.players.find(p=>p.id===observer.id);
          copy.phase='voting';
          if(alter){
            const others=copy.players.filter(p=>p.alive&&p!==bot);
            const a=others.find(p=>p.faction==='ally'),b=others.find(p=>p.faction==='spy');
            a.faction='spy';b.faction='ally';
            for(const p of others){
              copy.botMemory[p.id]=[{skill:'guo',target:bot.id,spy:true}];
              copy.council.votes[p.id]=bot.id;
            }
          }
          [seed,serial]=saved;
          const pick=game.smartVote(copy,bot,copy.council.duel||copy.players.filter(p=>p.alive).map(p=>p.id));
          return [pick,copy.council.review.at(-1)];
        };
        assert.deepEqual(inspect(true),inspect(false));[seed,serial]=saved;
        isolated=true;stats.isolated=(stats.isolated||0)+1;
      }
      if (alive) {
        if(me.card&&!me.card.spent&&['watch','veil','press','block','rest'].includes(me.card.key)&&ranked.length>=me.card.info[2])
          send('card',{ids:ranked.slice(0,me.card.info[2])});
        if(!me.skillUsed && me.heroId==='zhou'){send('skill',{targets:ranked.slice(0,2)});continue;}
        if (!me.skillUsed && me.heroId === 'lv' && (v.day > 1 || mission === 'duel'||mission==='hulao')) send('skill',{targets:[target]});
        if(!me.skillUsed&&me.heroId==='huang')send('skill',{targets:[target]});
        if (!me.skillUsed && me.heroId === 'cao') send('skill');
        // Freeze a copy before speaking. Start both ballots at exactly the same RNG position.
        const silent = structuredClone(room);
        if(!mission&&index%4===0){
          const line=v.council.speeches.find(l=>l.actor!==me.id&&v.players.some(p=>p.id===l.actor&&p.alive));
          if(line)send('debate',{id:line.id,move:['audit','press','back'][index%3]});
          const peer=ranked.find(id=>id!==preferred);
          if(preferred&&peer&&!v.council.cards.some(c=>c.key==='block'&&!c.denied&&c.ids[0]===me.id))send('propose',{kind:'joint',peer,target:preferred});
        }
        send('speak',{intent:'rally',target:preferred});
        stats.talks++;
        const before = seed;
        const idBefore = serial;
        game.action(silent,game.authenticate(silent,silent.players[0].token),{type:'fastForward'});
        seed = before;
        serial = idBefore;
        send('fastForward');
        const otherVotes = Object.entries(silent.council.votes);
        const changed = otherVotes.filter(([id,idBefore])=>room.council.votes[id] !== idBefore);
        stats.votes += otherVotes.length;
        stats.changedVotes += changed.length;
        if (changed.length) stats.changedRounds++;
      } else send('fastForward');
      continue;
    } else if (['voting','revote'].includes(v.phase) && alive) {
      send('vote',{target:preferred});
    } else if (v.phase === 'diaochan' && alive && me.heroId === 'diao') {
      const allies=mission!=='chain'?[]:v.council.speeches.filter(x=>x.target===preferred&&ranked.includes(x.actor)).map(x=>x.actor);
      send('skill',{targets:[...new Set([...allies,...ranked])].slice(0,2)});
      continue;
    } else if (v.phase === 'rescue' && alive && me.heroId === 'liu') {
      if (mission==='edict'||me.wolfTeam.includes(v.lastVote.candidate)) send('skill');
      else send('skipSkill');
      continue;
    }
    now += (view().duration + 1) * 1000;
    assert.equal(game.tick(room),true,'timer ' + index + ' ' + v.phase);
  }
  const end = view();
  if(process.argv.includes('kits')){
   assert.equal(new Set(room.players.map(p=>p.card.key)).size,8);
   const seen=new Set();
   for(const v of end.voteHistory)for(const c of v.cards||[]){
    assert(!seen.has(c.actor));seen.add(c.actor);
    const totals=stats.kits??={};totals[c.key]=(totals[c.key]||0)+1;
    if(c.denied){assert(!seen.has(c.denied));seen.add(c.denied);totals.ward=(totals.ward||0)+1}
   }
  }
  if(process.argv.includes('storm')){
   assert(end.omens.length<=2);assert.equal(new Set(end.omens.map(e=>e.key)).size,end.omens.length);
   stats.events??={};
   for(const e of end.omens)stats.events[e.key]=(stats.events[e.key]||0)+1;
  }
  for(const v of end.voteHistory){
    const lines=room.councilHistory.find(d=>d.day===v.day)?.lines||[];
    for(const l of lines.filter(l=>l.intent==='pact'&&l.actor!==owner.id)){
      const kind={'公开担保':'vouch','联合指控':'joint','策反试探':'turn','请求结盟':'ally'}[l.text.split(' · ')[0]];
      assert(kind);stats.diplomacy[kind]++;
      const signed=(v.pacts||[]).filter(r=>r.id===l.id);
      if(signed.length)stats.diplomacy.accepted++;
      for(const r of signed.filter(r=>!r.exempt)){
        assert(v.ballots.some(b=>b.voter===r.actor));
        stats.diplomacy[r.broken?'broken':'kept']++;
      }
    }
  }
  assert.ok(['spy','ally'].includes(end.winner));
  level.games++;
  if (end.winner === 'ally') level.ally++;
  if (end.winner === owner.faction) level.player++;
  if (owner.faction === 'spy') {
    level.playerSpy++;
    if (end.winner === 'spy') level.spyWins++;
  }
  if ((end.recap.nights[0].escort || end.recap.nights[0].target) === owner.id && !end.recap.nights[0].saved) level.earlyDeath++;
  if (end.training.passed) level.passed++;
  if(end.training.campaign){
    const stars=end.training.campaign.stars;
    assert.equal(stars>0,end.training.passed);
    stats.stars??=[0,0,0,0];stats.stars[stars]++;
    assert.notEqual(end.recap.nights[0].target,owner.id);
  }
  stats.nights += end.day;
  stats.archives += end.pastCouncils.length;
  for(const vote of end.voteHistory){
    const calc=replay(end,vote.day);
    assert.deepEqual(calc.first,vote.counts);
    assert.deepEqual(calc.recast,vote.revote?.counts||{});
    assert.equal(calc.executed,vote.executed);
    if(playFork){
      const copy=JSON.stringify(end);
      for(const round of vote.revote?['first','runoff']:['first']){
        const chosen=(round==='first'?vote:vote.revote).ballots[0].voter;
        const alt=replay(end,vote.day,{round,voter:chosen,target:null});
        const result=playFork(end,alt);
        assert.deepEqual(result,playFork(end,alt));
        assert.equal(JSON.stringify(end),copy);
        assert(['ally','spy'].includes(result.winner));
        const skills=result.steps.flatMap(s=>s.actions||[]);
        assert.equal(new Set(skills).size,skills.length);
        stats.forks=(stats.forks||0)+1;
        for(const hero of skills)(stats.fired??={})[hero]=(stats.fired[hero]||0)+1;
      }
    }
    stats.replays++;
  }
  const firstNight = end.recap.nights[0];
  const lineup=end.players.map(p=>p.heroId).sort().join('+');
  const record=stats.rosters[lineup]??={games:0,ally:0};
  record.games++;record.ally+=Number(end.winner==='ally');
  for (const p of end.players) {
    assert.equal(typeof p.skillUsed, 'boolean');
    const h = stats.heroes[p.heroId];
    if(process.argv.includes('tempo')&&p.simulated){
      assert.ok(['沉着','持中','果决'].includes(p.pace));
      const row=(h.tempo??={})[p.pace]??={games:0,speak:0,skill:0};
      row.games++;row.speak+=room.councilHistory.filter(c=>c.lines.some(s=>s.actor===p.id)).length;row.skill+=+p.skillUsed;
    }
    h[p.faction]++;
    if (end.winner === p.faction) h[p.faction + 'Wins']++;
    if (p.skillUsed) h.uses++;
    if (!firstNight.saved && (firstNight.escort || firstNight.target) === p.id) h.firstNight++;
    if (end.voteHistory[0]?.executed === p.id) h.firstExile++;
  }
  if (end.recap.nights.some(n=>n.saved)) stats.heroes.guan.hits++;
  if (end.recap.nights.some(n=>n.skills.some(s=>s.blocked))) stats.heroes.zhang.hits++;
  if(end.recap.nights.some(n=>n.escort))stats.heroes.zhao.hits++;
  if(end.recap.extraEvents.some(e=>e.kind==='guo' && end.players.find(p=>p.id===e.checked).faction==='spy'))stats.heroes.guo.hits++;
  if(end.recap.extraEvents.some(e=>e.kind==='zhou' && e.same!==null))stats.heroes.zhou.hits++;
  if(end.voteHistory.some(v=>v.balance && v.balance.original!==v.candidate))stats.heroes.sun.hits++;
  if (end.voteHistory.some(v=>v.diaochan?.hit)) stats.heroes.diao.hits++;
  send('reset');
  assert.equal(room.councilHistory.length,0);
  assert.equal(room.voteHistory.length,0);
  send('ready',{ready:true});
  if(room.phase==='draft')send('pickHero',{hero:view().draft.choices[0]});
  send('readCard');
  assert.equal(room.phase,'night');
  assert.equal(room.gameNo,2);
}

for (let i=first; i<first+total; i++) play(i);
for (const hero of Object.values(stats.heroes)) {
  assert.ok(hero.ally+hero.spy<=total);
  assert.ok(hero.hits <= hero.uses);
}
assert.equal(Object.values(stats.heroes).reduce((a,h)=>a+h.ally+h.spy,0),total*8);
console.log(JSON.stringify(stats));
