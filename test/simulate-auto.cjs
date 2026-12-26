'use strict';
// node test/simulate-auto.cjs [局数] [起始局号]，例如 node test/simulate-auto.cjs 1 17。
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {compileFunction} = require('node:vm');
const crypto = require('node:crypto');

// 在引擎自己的作用域内固定抽签、演示席选择和时钟，保留实际发牌流程及随机席位 ID。
const filename = require.resolve('../game.cjs');
const loadEngine = compileFunction(readFileSync(filename, 'utf8'), ['module', 'require', 'Date'], {filename});
function random(seed) {
  return max => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return Math.floor(((t ^ (t >>> 14)) >>> 0) * max / 4294967296);
  };
}

function play(index, stats, multiplayer) {
  let now = 1800000000000;
  const engine = {exports: {}}, roll = random(index ^ 0x501);
  const rng = {randomInt: random(index), randomBytes: crypto.randomBytes};
  loadEngine(engine, name => name === 'node:crypto' ? rng : require(name), {now: () => now});
  const game = engine.exports;
  const humans = multiplayer ? [2,4,8][(index-1)%3] : [1, 2, 4, 8][(index - 1) % 4];
  let room = game.createAutoRoom('玩家1', humans === 1);
  const owner = room.players[0];
  const auth = p => game.authenticate(room, p.token);
  const act = (p, type, data = {}) => game.action(room, auth(p), {type, ...data});
  const view = (p = owner) => game.serialize(room, auth(p));
  for (let i = 2; i <= humans; i++) game.addPlayer(room, `玩家${i}`);
  if (humans === 1) assert.equal(room.players.length, 8);
  else if (humans < 8) act(owner, 'fillBots');
  const users = room.players.filter(p => !p.simulated);
  assert.equal(users.length, humans);
  assert.equal(room.players.length, 8);
  const roster = players => players.map(p => [p.id, p.seat, p.name, p.simulated]);
  const seats = roster(room.players);
  const living = () => room.players.filter(p => p.alive);
  const active = () => living().filter(p => !p.simulated);
  const pick = list => list[roll(list.length)];
  const other = p => pick(living().filter(q => q.id !== p.id));

  function check(gameNo) {
    assert.equal(room.gameNo, gameNo);
    assert.equal(room.ownerId, owner.id);
    assert.deepEqual(roster(room.players), seats);
    const spies = living().filter(p => p.faction === 'spy').length;
    const winner = room.phase === 'lobby' ? null : !spies ? 'ally' : spies * 2 >= living().length ? 'spy' : null;
    assert.equal(room.winner, winner);
    assert.equal(room.phase === 'ended', !!winner);
    for (const p of users) {
      const v = view(p);
      assert.equal(v.you.id, p.id);
      assert.equal(v.ownerId, owner.id);
      assert.equal(v.host, null);
      assert.equal(v.serverNow, now);
      assert.deepEqual([v.gameNo, v.day, v.phase, v.stepId], [gameNo, room.day, room.phase, room.stepId]);
      assert.deepEqual(roster(v.players), seats);
      assert.equal(v.winner, winner);
      if (winner) {
        assert.equal(v.recap.nights.length, v.day);
        assert.deepEqual(v.players.map(q => q.faction), room.players.map(q => q.faction));
      } else {
        assert.equal(v.recap, null);
        assert(v.players.every(q => !q.alive || q.faction === null));
      }
    }
  }

  function wait(ms) {
    const step = room.stepId;
    now += ms;
    assert.equal(game.tick(room), false, `${room.phase} 不应提前结算`);
    assert.equal(room.stepId, step);
  }
  function advance() {
    const v = view();
    const ms = v.phaseStartedAt + v.timerPausedMs + v.duration * 1000 - now;
    assert(ms > 0, `${v.phase} 没有有效的剩余时间`);
    wait(ms - 1);
    now++;
    assert.equal(game.tick(room), true, `${v.phase} 到期应自动推进`);
    assert.notEqual(room.stepId, v.stepId);
    wait(0);
  }
  function open(gameNo) {
    assert.equal(room.phase, 'lobby');
    check(gameNo - 1);
    for (const p of users) {
      assert.equal(room.phase, 'lobby');
      act(p, 'ready', {ready: true});
    }
    assert.equal(room.phase, 'reading');
    assert.equal(new Set(room.players.map(p => p.heroId)).size, 8);
    assert.equal(room.players.filter(p => p.faction === 'spy').length, 2);
    check(gameNo);
    for (const p of users) {
      assert.equal(room.phase, 'reading');
      if (p === users.at(-1)) wait(120000);
      act(p, 'readCard');
    }
    assert.equal(room.phase, 'night');
    assert.equal(room.day, 1);
  }

  function late() {
    // 断线跨过原倒计时，存档恢复后仍应保留已交内容和缺交者的空位。
    const snapshot = view();
    assert.equal(snapshot.autoCollected, false);
    wait(120000);
    room = JSON.parse(JSON.stringify(room));
    wait(30000);
    assert.deepEqual(view(), {...snapshot, serverNow: now});
  }
  function lock() {
    const v = view();
    assert(v.autoCollected);
    assert.equal(v.duration, humans === 1 ? 3 : 5);
    assert.equal(v.phaseStartedAt, now);
    if (room.phase === 'night' && room.day === 1) {
      wait(1000);
      act(owner, 'timer', {mode: 'pause'});
      wait(90000);
      assert.throws(() => act(owner, 'night', {useSkill: false}), /暂停/);
      room = JSON.parse(JSON.stringify(room));
      act(owner, 'timer', {mode: 'pause'});
      assert.equal(view().timerPausedMs, 90000);
      stats.pauses++;
    }
    advance();
  }

  function night() {
    stats.nights++;
    const people = active(), spy = people.find(p => p.faction === 'spy');
    assert.equal(!!room.night.attack, !spy, '有真人内应时演示席应等待团队选择');
    for (const p of people) {
      if (room.day === 1 && p === people.at(-1)) {
        late();
        assert(!room.night.ready[p.id]);
        stats.nightWaits++;
      }
      const guard = p.heroId === 'guan' && !p.skillUsed && roll(2) === 0;
      act(p, 'night', {useSkill: guard, targets: guard ? [pick(living()).id] : []});
    }
    if (spy) {
      if (room.day === 1) {
        late();
        assert.equal(room.night.attack, null);
        stats.teamWaits++;
      }
      const ally = pick(living().filter(p => p.faction === 'ally'));
      act(spy, 'attack', {attackTarget: ally.id, executor: spy.id, expectedAttackRevision: view(spy).you.attackRevision});
    }
    lock();
    assert(['discussion', 'ended'].includes(room.phase));
  }

  function vote() {
    const people = active(), runoff = room.phase === 'revote';
    const options = runoff ? room.council.tied : room.council.duel || living().map(p => p.id);
    const expected = new Map();
    for (const p of people) {
      if (p === people.at(-1) && (room.day === 1 || runoff)) {
        late();
        assert(!(p.id in room.council.votes), '迟交不能视作弃票');
        stats.voteWaits++;
      }
      const target = roll(6) ? pick(options) : null;
      act(p, 'vote', {target});
      expected.set(p.id, target);
    }
    const voters = living();
    for (const p of voters) {
      const choice = room.council.votes[p.id];
      if (p.simulated) assert(options.includes(choice));
      else assert.equal(choice, expected.get(p.id));
    }
    lock();
    if (room.phase === 'diaochan') advance();
    const result = runoff ? room.lastVote.revote : room.lastVote;
    assert.deepEqual(result.forced, []);
    assert.equal(result.ballots.length, voters.length);
    for (const b of result.ballots) {
      if (expected.has(b.voter)) assert.equal(b.originalTarget, expected.get(b.voter));
      if (runoff) assert.equal(b.weight, 1);
    }
    if (runoff) stats.runoffs++;
  }

  open(1);
  const deal = room.dealId;
  for (let step = 0; room.phase !== 'ended'; step++) {
    assert(step < 110 && room.day <= 7, `对局停在第 ${room.day} 日 ${room.phase}`);
    check(1);
    switch (room.phase) {
      case 'night': night(); break;
      case 'discussion': {
        const lv = active().find(p => p.heroId === 'lv' && !p.skillUsed);
        if (lv) act(lv, 'skill', {targets: [other(lv).id]});
        if (roll(3)) advance();
        else act(owner, 'fastForward');
        assert.equal(room.phase, 'voting');
        break;
      }
      case 'voting': case 'revote': vote(); break;
      case 'defense': case 'rescue': case 'day_result': advance(); break;
      default: assert.fail(`意外阶段 ${room.phase}`);
    }
  }
  check(1);
  stats[room.winner]++;
  wait(120000);
  act(owner, 'reset');
  assert(room.players.every(p => p.alive && !p.readCard && !p.faction && !p.skillUsed && !p.messages.length));
  assert.equal(view().voteHistory.length, 0);
  open(2);
  assert.notEqual(room.dealId, deal);
  check(2);
}

function simulate(count = 100, start = 1, multiplayer = false) {
  assert([count, start, count + start].every(n => Number.isSafeInteger(n) && n > 0), '局数和起始局号须为正整数');
  const stats = {ally: 0, spy: 0, nights: 0, pauses: 0, nightWaits: 0, teamWaits: 0, voteWaits: 0, runoffs: 0};
  for (let index = start; index < start + count; index++) {
    try { play(index, stats, multiplayer); }
    catch (error) {
      console.error(`第 ${index} 局失败，重放请运行 node test/simulate-auto.cjs 1 ${index}${multiplayer?" 1":""}`);
      throw error;
    }
  }
  console.log(`自动主持 ${count} 局并原席重开通过（${start}–${start + count - 1}）｜盟军胜 ${stats.ally}，内应胜 ${stats.spy}，共 ${stats.nights} 夜，暂停恢复 ${stats.pauses} 次，等待个人行动 ${stats.nightWaits} 次、团队选择 ${stats.teamWaits} 次、补票 ${stats.voteWaits} 次，加投 ${stats.runoffs} 次`);
}
module.exports = simulate;
if (require.main === module) simulate(...process.argv.slice(2).map(Number));
