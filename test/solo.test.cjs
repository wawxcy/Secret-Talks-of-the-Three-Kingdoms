'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {webcrypto: crypto} = require('node:crypto');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {Script} = require('node:vm');
const source = file => readFileSync(join(__dirname, '..', file), 'utf8');

// Reload the actual offline engine and adapter with only this tab's storage.
async function tab() {
  const {webEngine} = await import('../online/scripts/engine.mjs');
  const script = new Script(`const game = ${webEngine(source('game.cjs'))};\n${source('scripts/solo-client.js')}\nroomClient`);
  const data = new Map();
  const storage = {getItem: k => data.get(k), setItem: (k,v) => data.set(k,v), removeItem: k => data.delete(k)};
  let now = Date.now();
  const reload = () => script.runInNewContext({sessionStorage: storage, location: {pathname: '/solo.html'},
    VERSION: require('../package.json').version, crypto, structuredClone, Date: {now: () => now}});
  return {storage, reload, elapse: seconds => { now += 1000 * seconds; }};
}

async function challenge(client) {
  const host = await client.create('演示主持', true);
  client.remember(host);
  const act = data => client.action(host, data, client.step(client.read(host)));
  const day = await act({type: 'demoDuel'});
  const hero = id => day.players.find(p => p.heroId === id).id;
  const duel = await act({type: 'skill', actAs: hero('lv'), targets: [hero('guan')]});
  assert.deepEqual(duel.council.duel, [hero('lv'), hero('guan')]);
  return {host, duel, act};
}

test('离线搦战刷新后仍可回首页恢复，撤销后再刷新保留军议并恢复吕布技能', async () => {
  const {reload} = await tab();
  const {host, duel} = await challenge(reload());
  const active = reload();
  assert.equal(active.current().token, host.token);
  assert.equal(active.read(host).council.duelId, duel.council.duelId);
  active.remember(null);
  const home = reload();
  assert.equal(home.current(), null);
  const [saved] = home.saved();
  home.remember(saved);
  await home.action(saved, {type: 'undo'}, home.step(home.read(saved)));
  const day = reload().read(host);
  assert.equal(day.phase, 'discussion');
  assert.equal(day.council.duel, null);
  assert.equal(day.players.find(p => p.heroId === 'lv').skillUsed, false);
});

test('禁用存储仍能在内存中搦战和锁票，存储写满不会恢复过期进度', async () => {
  const {storage, reload} = await tab();
  const unavailable = () => { throw Error('storage unavailable'); };
  const first = await challenge(reload());
  storage.setItem = unavailable;
  await first.act({type: 'next'});
  assert.equal(reload().saved().length, 0);
  storage.getItem = storage.removeItem = unavailable;
  const {act, duel} = await challenge(reload());
  await act({type: 'next'});
  const voted = await act({type: 'demoAuto'});
  assert.equal(Object.keys(voted.host.votes).length, 7);
  assert.ok(Object.values(voted.host.votes).every(id => duel.council.duel.includes(id)));
  assert.equal((await act({type: 'next'})).phase, 'diaochan');
});

test('离线仅限主持人和八个演示席，移席失败、迟到操作与修改返回值都不改变存档', async () => {
  const {reload} = await tab();
  const client = reload();
  const host = await client.create('演示主持', true);
  const lobby = client.read(host), step = client.step(lobby);
  await assert.rejects(client.create('真人主持', false), {status: 403});
  await assert.rejects(client.join(host.code, '玩家'), {status: 403});
  await assert.rejects(client.action({...host, kind: 'player'}, {type: 'start'}, step), {status: 403});
  await assert.rejects(client.action(host, {type: 'kick', playerId: lobby.players[0].id}, step), {status: 403});
  assert.deepEqual(client.read(host), lobby);
  const day = await client.action(host, {type: 'demoDuel'}, step);
  await assert.rejects(client.action(host, {type: 'next'}, step), {status: 409});
  const snapshot = structuredClone(day);
  day.players.length = 0;
  day.host.night.attack = null;
  assert.deepEqual(client.read(host), snapshot);
  assert.deepEqual(reload().read(host), snapshot);
});

test('离线自动练习只恢复房主自己的玩家席，暂停后继续，迟交行动先结算再报过期', async () => {
  const {reload, elapse} = await tab();
  const client = reload();
  await assert.rejects(client.createAuto('玩家'), {status: 403});
  const seat = await client.createAuto('玩家', true);
  assert.equal(seat.kind, 'player');
  client.remember(seat);
  let view = client.read(seat);
  const act = async data => { view = await client.action(seat, data, client.step(view)); };
  assert.equal(view.ownerId, seat.playerId);
  assert.equal(view.players.filter(p => p.simulated).length, 7);
  await act({type: 'ready', ready: true});
  assert.equal(view.phase, 'reading');
  assert.equal(view.host, null);
  assert.ok(view.players.every(p => p.faction === null));
  await assert.rejects(act({type: 'next'}), {status: 403});
  await act({type: 'readCard'});
  await act({type: 'timer', mode: 'pause'});
  elapse(60);
  await act({type: 'timer', mode: 'pause'});
  await act({type: 'night', useSkill: false});
  if (view.you.faction === 'spy' && !view.you.attack) {
    const target = view.players.find(p => !view.you.wolfTeam.includes(p.id));
    await act({type: 'attack', attackTarget: target.id, executor: seat.playerId, expectedAttackRevision: view.you.attackRevision});
  }
  assert.equal(view.autoCollected, true);
  elapse(view.duration + 1);
  await assert.rejects(act({type: 'timer', mode: 'restart'}), {status: 409});
  const resumed = reload();
  const day = resumed.read(resumed.current());
  assert.equal(day.phase, 'discussion');
  assert.equal(day.you.id, seat.playerId);
  assert.equal(day.version, view.version + 1);
  elapse(day.duration + 1);
  const voting = resumed.read(seat);
  assert.equal(voting.phase, 'voting');
  assert.equal(reload().read(seat).version, voting.version);
});

test('重演替换决策、刷新和返回均隔离原局',async()=>{
 const count=Number(process.env.REWIND_COUNT||2);
 const {reload,elapse}=await tab();
 let client=reload();
 const seat=await client.createAuto('推演',true);client.remember(seat);
 let v=client.read(seat);
 const act=async(type,d={})=>v=await client.action(seat,{type,...d},client.step(v));
 await act('ready',{ready:true});await act('readCard');
 await assert.rejects(act('rewind',{index:0}));
 async function finish(){
  for(let i=0;i<100&&v.phase!=='ended';i++){
   const me=v.you,alive=v.players.filter(p=>p.alive),here=alive.some(p=>p.id===me.id);
   if(v.phase==='night'&&here){
     if(me.faction==='spy')await act('attack',{attackTarget:alive.find(p=>!me.wolfTeam.includes(p.id)).id,executor:me.id,expectedAttackRevision:me.attackRevision});
     await act('night',{useSkill:false});
   }
   if(['voting','revote'].includes(v.phase)&&here)await act('vote',{target:(v.phase==='revote'?v.council.tied:v.council.duel||alive.map(p=>p.id))[0]});
   elapse(v.duration+3);v=client.read(seat);
  }
  assert.equal(v.phase,'ended');
 }
 await finish();
 const initial=JSON.stringify(v.voteHistory),id=v.dealId;
 await assert.rejects(act('rewind',{index:999}));
 for(let i=0;i<count;i++){
  await act('rewind',{index:i%v.origin.nodes.length});assert(v.branching);
  assert.notEqual(v.dealId,id);assert.equal(v.winner,null);
  if(i===0){client=reload();v=client.read(seat);assert(v.branching);await finish();assert(v.branching)}
  await act('rewind',{index:-1});
  assert.equal(v.dealId,id);assert.equal(JSON.stringify(v.voteHistory),initial);assert(!v.branching);
 }
});
