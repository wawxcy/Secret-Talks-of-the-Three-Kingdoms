'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const g = require('../game.cjs');

const seat = (r, i = 0) => g.authenticate(r, r.players[i].token);
const view = (r, i) => g.serialize(r, seat(r, i));
const send = (r, i, type, data = {}) => g.action(r, seat(r, i), {type, ...data});
const ready = (r, i) => send(r, i, 'ready', {ready:true});
const vote = (r, i, target) => send(r, i, 'vote', {target:target == null ? null : r.players[target].id});
const attack = (r, target) => send(r, 0, 'attack', {
  attackTarget: r.players[target].id, executor:r.players[0].id,
  expectedAttackRevision:r.night.attackRevision
});
const advance = r => send(r, 0, 'fastForward');
const timer = (r, mode) => send(r, 0, 'timer', {mode});
function request(r, type, data) {
  const {gameNo, day, phase, stepId} = r;
  return {requestId:randomUUID(), expected:{gameNo, day, phase, stepId}, type, ...data};
}
function clock(t) {
  let now = 1_800_000_000_000;
  t.mock.method(Date, 'now', () => now);
  return ms => { now += ms; };
}
function table(humans = 8, practice = humans === 1) {
  const r = g.createAutoRoom('甲', practice);
  for (let i=1; i<humans; i++) g.addPlayer(r, `玩家${i}`);
  if (r.players.length < 8) send(r, 0, 'fillBots');
  for (let i=0; i<humans; i++) ready(r, i);
  // Same cast every time. The room owner and the last seat are spies.
  r.players.forEach((p, i) => {
    p.heroId = g.HEROES[i].id;
    p.faction = i === 0 || i === 7 ? 'spy' : 'ally';
  });
  return r;
}
function openNight(r) {
  for (const [i,p] of r.players.entries()) if (!p.simulated) send(r, i, 'readCard');
}
function startCouncil(r, wait) {
  openNight(r);
  attack(r,3);
  for (const [i,p] of r.players.entries()) if (!p.simulated) send(r, i, 'night');
  wait(5000);
  assert(g.tick(r));
  assert.equal(r.phase, 'discussion');
}

test('自动主持房主只拿普通玩家席位，准备阶段可补位和移除其他人，不能代操作或强开', () => {
  const r = g.createAutoRoom('  房主甲  ');
  const owner = g.creatorSeat(r);
  assert.equal(owner.name, '房主甲');
  assert.equal(owner.kind, 'player');
  assert.equal(owner.playerId, r.ownerId);
  assert.equal(g.authenticate(r, owner.token).host, false);
  assert.equal(view(r).host, null);
  assert.throws(() => g.serialize(r, {host:true,player:null}), {status:403});
  assert.throws(() => g.action(r, {host:true,player:null}, {type:'start'}), {status:403});
  const other = g.addPlayer(r, '演示玩家 3');
  assert.throws(() => send(r, 1, 'fillBots'), {status:403});
  assert.throws(() => send(r, 1, 'kick', {playerId:r.ownerId}), {status:403});
  assert.throws(() => send(r, 0, 'kick', {playerId:r.ownerId}));
  send(r, 0, 'fillBots');
  assert.equal(new Set(r.players.map(p => p.name)).size, 8);
  for (const type of ['start','demoFill','demoDuel','demoAuto','demoDeclare','undo','next']) {
    assert.throws(() => send(r, 0, type), {status:403});
  }
  assert.throws(() => send(r, 0, 'ready', {ready:true,actAs:other.id}), {status:403});
  assert.throws(() => send(r, 0, 'reset'));
  assert.throws(() => timer(r, 'pause'));
  ready(r,0);
  assert.equal(r.phase,'lobby');
  send(r, 0, 'kick', {playerId:other.id});
  assert.throws(() => g.authenticate(r, other.token), {status:401});
  assert.equal(r.phase,'lobby');
  send(r, 0, 'fillBots');
  assert.equal(r.phase,'reading');
  assert.equal(view(r).players.filter(p=>p.readCard).length,7);
  assert(view(r).players.every(p => !p.faction));
  assert.equal(view(r).isHost,false);
  assert.equal(view(r).host,null);
  assert.equal(new Set(r.players.map(p=>p.heroId)).size,8);
  assert.equal(r.players.filter(p=>p.faction==='spy').length,2);
  assert(!JSON.stringify(view(r)).includes(owner.token));
});

test('大厅和读牌不倒计时，等待所有真人读牌，重复回执不重复开夜，真人内应与演示席分工', t => {
  const wait = clock(t);
  const r = table(2);
  wait(600_000);
  send(r, 0, 'readCard');
  assert.equal(g.tick(r),false);
  assert.equal(view(r).duration,0);
  assert.equal(view(r).players.filter(p=>p.readCard).length,7);
  const lastRead = request(r, 'readCard');
  g.advanceRequest(r, seat(r,1), lastRead);
  assert.equal(r.phase,'night');
  assert.equal(view(r).duration,45);
  assert.equal(view(r).serverNow,r.phaseStartedAt);
  assert.equal(view(r).players.filter(p=>p.ready).length,6);
  assert.equal(view(r).you.attack,null);
  assert.deepEqual(g.advanceRequest(r, seat(r,1), lastRead), {skip:true});
  send(r, 0, 'night');
  send(r, 1, 'night');
  wait(46_000);
  assert.equal(g.tick(r),false);
  assert.equal(r.night.attack,null);
  assert.equal(view(r).autoCollected,false);
  attack(r,3);
  assert.equal(view(r).autoCollected,true);
  assert.equal(view(r).duration,5);
  assert.equal(view(r,1).you.attack,null);
  assert.equal(view(r,1).you.attackRevision,null);
  wait(4900);
  attack(r,2);
  assert.equal(g.tick(r),false);
  wait(100);
  assert.equal(g.tick(r),true);
  assert.equal(r.phase,'discussion');
  assert.equal(view(r).duration,220);
  assert.equal(r.players[2].alive,false);
  assert.equal(r.players[3].alive,true);
  assert.equal(r.nightHistory.length,1);
});

test('只缺个人确认时等到补交，临近截止收齐不延长，暂停后恢复保留剩余时间', t => {
  const wait = clock(t);
  const r = table(2);
  openNight(r);
  attack(r, 3);
  send(r, 0, 'night');
  wait(44_000);
  assert.throws(() => send(r, 1, 'timer', {mode:'pause'}), {status:403});
  assert.throws(() => advance(r));
  timer(r,'pause');
  assert.throws(() => send(r, 1, 'night'), /暂停/);
  wait(3_600_000);
  assert.equal(g.tick(r),false);
  timer(r,'pause');
  send(r, 1, 'night');
  assert.equal(view(r).phaseStartedAt + view(r).duration * 1000 - view(r).serverNow,1000);
  wait(999);
  assert.equal(g.tick(r),false);
  wait(1);
  assert(g.tick(r));
  assert.throws(() => send(r, 1, 'fastForward'), {status:403});
  timer(r,'pause');
  assert.throws(() => advance(r), /暂停/);
  timer(r,'restart');
  wait(219_999);
  assert.equal(g.tick(r),false);
  wait(1);
  assert(g.tick(r));
  assert.equal(r.phase,'voting');
  assert.equal(view(r).duration,35);
  wait(120_000);
  assert.equal(g.tick(r),false);
  assert.equal(view(r).players.filter(p=>p.voted).length,5);
  vote(r, 0, null);
  wait(10_000);
  assert.equal(g.tick(r),false);
  vote(r, 1, 0);
  wait(4999);
  vote(r, 1, 1);
  wait(1);
  assert(g.tick(r));
  assert.equal(r.phase,'diaochan');
  assert.equal(r.council.votes[r.players[1].id], r.players[1].id);
  assert.equal(view(r).lastVote,null);
});

test('超时旧请求只推进一个步骤，已成功请求重试不报过期，禁止提前跳过其他玩家的技能', t => {
  const wait = clock(t);
  const r = table();
  startCouncil(r, wait);
  const order = request(r, 'declare', {kind:'abstain'});
  g.advanceRequest(r,seat(r),order);
  wait(7200_000);
  assert.deepEqual(g.advanceRequest(r,seat(r),order),{late:false});
  assert.equal(r.phase,'voting');
  assert.equal(view(r).serverNow,r.phaseStartedAt);
  assert.equal(view(r).declarations.length,1);
  const oldVote = request(r,'vote',{target:r.players[4].id});
  for (const [i,p] of r.players.entries()) if (p.alive) vote(r,i,6);
  wait(5000);
  assert.deepEqual(g.advanceRequest(r,seat(r),oldVote),{late:true});
  assert.equal(r.phase,'diaochan');
  assert.equal(view(r).duration,20);
  assert.throws(() => send(r,0,'skipSkill'),{status:403});
  assert.throws(() => advance(r));
  wait(7200_000);
  assert(g.tick(r));
  assert.equal(r.phase,'rescue');
  assert.equal(view(r).duration,20);
  assert.equal(g.tick(r),false);
  assert.equal(r.players[7].skillUsed,false);
  assert.equal(r.lastVote.candidate, r.players[6].id);
  wait(20_000);
  assert(g.tick(r));
  assert.equal(r.phase,'day_result');
  assert.equal(view(r).duration,30);
  assert.equal(r.players[1].skillUsed,false);
  assert.equal(r.lastVote.executed,r.players[6].id);
  advance(r);
  assert.equal(r.phase,'night');
  assert.equal(r.day,2);
  assert.equal(r.night.attack,null);
});

test('七人首投、离间、自辩、加投、共患难可自动衔接，未交加投必须等待且不补弃票', t => {
  const wait = clock(t);
  const r = table();
  startCouncil(r,wait);
  const ids = r.players.map(p=>p.id);
  send(r,0,'skill');
  send(r,6,'skill',{targets:[ids[4]]});
  advance(r);
  for (const i of [0,1,2,4,5,6,7]) vote(r,i,i < 3 ? 4 : i === 7 ? null : 6);
  wait(5000);
  assert(g.tick(r));
  send(r,7,'skill',{targets:[ids[0],ids[1]]});
  assert.deepEqual(view(r).lastVote.counts, {[ids[4]]:3, [ids[6]]:3});
  for (const i of [4,6]) {
    assert.equal(r.phase,'defense');
    assert.equal(view(r).council.speaker, ids[i]);
    assert.equal(view(r).duration,20);
    wait(20_000);
    assert(g.tick(r));
  }
  assert.equal(r.phase,'revote');
  assert.throws(() => vote(r,0,1),/并列/);
  for (const i of [0,1,2,4,5,6]) vote(r, i, i<5 ? 6 : 4);
  wait(36_000);
  assert.equal(g.tick(r),false);
  vote(r,7,4);
  wait(5000);
  assert(g.tick(r));
  assert.equal(r.phase,'rescue');
  assert.deepEqual(r.lastVote.revote.forced,[]);
  assert.deepEqual(r.lastVote.revote.counts, {[ids[6]]:4, [ids[4]]:3});
  send(r,1,'skill');
  assert.equal(r.phase,'day_result');
  assert.equal(r.lastVote.saved,ids[6]);
  assert.equal(r.lastVote.executed,ids[1]);
  wait(30_000);
  assert(g.tick(r));
  assert.equal(r.phase,'night');
  assert.equal(r.day,2);
});

test('单真人桌加快演示席，真人自辩和技能窗口仍留 20 秒', t => {
  const wait = clock(t);
  const r = table(1, false);
  // Make the human Diao Chan. Tie her with Guan Yu to exercise both defense clocks.
  r.players[0].heroId='diao';
  r.players[7].heroId='cao';
  startCouncil(r,wait);
  assert.equal(view(r).practice, false);
  assert.equal(view(r).duration, 30);
  wait(30_000);
  assert(g.tick(r));
  assert.equal(view(r).players.filter(p=>p.voted).length,6);
  const a=r.players[0].id, b=r.players[4].id;
  for (const i of [1,2,4,5,6,7]) r.council.votes[r.players[i].id] = i < 5 ? a : b;
  vote(r,0,null);
  assert.equal(view(r).duration,3);
  wait(3000);
  assert(g.tick(r));
  assert.equal(view(r).duration,20);
  send(r,0,'skipSkill');
  assert.equal(r.phase,'defense');
  assert.equal(view(r).duration,20);
  wait(20_000);
  assert(g.tick(r));
  assert.equal(view(r).duration,3);
  wait(3000);
  assert(g.tick(r));
  assert.equal(r.phase,'revote');
  const botVotes = Object.values(r.council.votes);
  assert.equal(botVotes.length,6);
  assert(botVotes.every(id => id===a || id===b));
  vote(r,0,4);
  wait(3000);
  assert(g.tick(r));
  assert.equal(r.phase,'rescue');
  assert.equal(view(r).duration,3);
  wait(3000);
  assert(g.tick(r));
  assert.equal(r.phase,'day_result');
  assert.equal(view(r).duration,6);
});

test('练习局真人首夜出局后自动观战至终局，保存恢复不改演示票，原席重开可重新准备', t => {
  const wait = clock(t);
  let r = table(1);
  r.players[0].faction='ally';
  r.players[2].faction='spy';
  openNight(r);
  assert.equal(view(r).practice,true);
  assert.equal(view(r).you.attack,null);
  assert.equal(r.night.attackRevision,1);
  assert(r.players.some(p=>p.id===r.night.attack.executor && p.simulated));
  r.night.attack.target=r.players[0].id;
  wait(60_000);
  assert.equal(g.tick(r),false);
  send(r,0,'night');
  assert.equal(view(r).duration,3);
  wait(3000);
  assert(g.tick(r));
  assert.equal(r.players[0].alive,false);
  assert.equal(view(r).host,null);
  assert.throws(() => send(r,0,'reset'));
  advance(r);
  assert.equal(r.phase,'voting');
  assert.equal(view(r).duration,3);
  const votes = r.council.votes;
  r=JSON.parse(JSON.stringify(r));
  assert.equal(g.tick(r),false);
  assert.deepEqual(r.council.votes, votes);
  for(let i=0; i<100 && r.phase!=='ended'; i++) {
    const expected = {night:3,discussion:30,voting:3,diaochan:3,rescue:3,defense:3,revote:3,day_result:6};
    assert.equal(view(r).duration,expected[r.phase]);
    wait(300_000);
    assert(g.tick(r), r.phase);
    assert.equal(g.tick(r),false);
  }
  assert.equal(r.phase,'ended');
  assert.equal(view(r).recap.nights.length,r.day);
  const seats=r.players.map(p=>p.id);
  send(r,0,'reset');
  assert.equal(r.phase,'lobby');
  assert.deepEqual(r.players.map(p=>p.id),seats);
  assert.equal(view(r).players.filter(p=>p.ready).length,7);
  assert.equal(view(r).players.filter(p=>p.readCard).length,0);
  assert.equal(view(r).recap,null);
  assert.throws(() => send(r,0,'kick',{playerId:r.players[1].id}));
  ready(r,0);
  assert.equal(r.phase,'reading');
  assert.equal(r.gameNo,2);
  assert.equal(view(r).you.id,r.ownerId);
});

test('人工房恢复后继续由主持人推进，旧存档计时结束不会自行结算', t => {
  const wait = clock(t);
  const r = g.createRoom();
  const host = g.authenticate(r,g.creatorSeat(r).token);
  for (const type of ['demoFill','start','next','demoAuto']) g.action(r,host,{type});
  wait(900_000);
  assert.deepEqual(g.advanceRequest(r,host),{skip:true});
  assert.equal(r.phase,'night');
  assert.equal(g.serialize(r,host).isHost,true);
  g.action(r,host,{type:'next'});
  assert.equal(r.phase,'discussion');
});
