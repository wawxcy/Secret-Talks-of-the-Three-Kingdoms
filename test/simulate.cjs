'use strict';
// node test/simulate.cjs [局数] [起始局号]，例如 node test/simulate.cjs 1 17。
const assert = require('node:assert/strict');

function random(seed) {
  // 每局的编号相邻，先混合种子，避免前几次抽签集中在同一席位。
  for (let i = 0; i < 6; i++) seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function play(game, index, stats) {
  // 声明使用独立随机序列，方便用相同的牌局和行动对照两个版本。
  const roll = random(index), claim = random(index ^ 0x193);
  const pick = (list, rng = roll) => list[Math.floor(rng() * list.length)];
  const room = game.createRoom();
  for (let i = 1; i <= 8; i++) game.addPlayer(room, `座次${i}`);
  const ids = room.players.map(p => p.id);
  const living = () => room.players.filter(p => p.alive);
  const hero = id => living().find(p => p.heroId === id && !p.skillUsed);
  const other = p => living().filter(q => p !== q);
  const pair = p => {
    const first = pick(other(p));
    return [first.id, pick(other(p).filter(q => q !== first)).id];
  };
  const auth = p => ({host: !p, player: p});
  const act = (p, type, data = {}) => game.action(room, auth(p), {type, ...data});
  const next = (force = false) => act(null, 'next', {force});
  const deal = () => {
    for (const p of room.players) act(p, 'ready', {ready: true});
    act(null, 'start');
    assert.equal(room.phase, 'reading');
    assert.equal(new Set(room.players.map(p => p.heroId)).size, 8);
    assert.equal(room.players.filter(p => p.faction === 'spy').length, 2);
  };
  deal();
  const modern = !['0.2', '0.3'].includes(room.rulesVersion);
  const nights = [], declarations = new Map();
  // 发牌本身由游戏完成并检查，随后在内存里布置可重放的武将和阵营分配。
  const heroes = game.HEROES.map(h => h.id), spies = pair(null);
  for (const p of room.players) {
    p.heroId = heroes.splice(Math.floor(roll() * heroes.length), 1)[0];
    p.faction = spies.includes(p.id) ? 'spy' : 'ally';
  }

  function checkTable() {
    const left = living(), spy = left.filter(p => p.faction === 'spy').length;
    const winner = !spy ? 'ally' : spy * 2 >= left.length ? 'spy' : null;
    assert.equal(room.winner, winner);
    assert.equal(room.phase === 'ended', !!winner);
    for (const p of room.players) {
      const view = game.serialize(room, auth(p));
      if (!winner) {
        assert(!view.recap && !view.nightHistory, '终局前泄露复盘');
        assert(view.players.every(q => !q.alive || q.faction === null));
      } else {
        assert(view.players.every((q, i) => q.faction === room.players[i].faction));
        if (!modern) continue;
        assert.equal(view.recap.nights.length, nights.length);
        assert.equal(view.recap.verdicts.length, declarations.size);
        assert.equal(new Set(view.recap.verdicts.map(v => v.actor)).size, declarations.size);
        for (const v of view.recap.verdicts) {
          const expected = declarations.get(v.actor);
          for (const key of Object.keys(expected)) assert.equal(v[key], expected[key], `军令状 ${v.kind} · ${key}`);
        }
        for (const [i, record] of view.recap.nights.entries()) {
          const {day, executor, target, saved, skills, blocked} = nights[i];
          assert.deepEqual([record.day, record.executor, record.target, record.saved], [day, executor, target, saved]);
          assert.equal(record.skills.length, skills.size);
          assert.equal(new Set(record.skills.map(s => s.actor)).size, skills.size);
          for (const s of record.skills) {
            assert.deepEqual(s.targets, skills.get(s.actor));
            assert.equal(s.blocked, s.actor === blocked);
          }
        }
      }
    }
  }

  function night() {
    assert.equal(room.phase, 'night');
    assert(room.day <= 7, '超过六次盟军损失和一次守义');
    const team = living().filter(p => p.faction === 'spy');
    const executor = pick(team).id, target = pick(living().filter(p => p.faction === 'ally'));
    act(pick(team), 'attack', {executor, attackTarget: target.id, expectedAttackRevision: 0});
    const skills = new Map();
    const guard = hero('guan'), block = hero('zhang');
    for (const p of living()) {
      const h = game.HEROES.find(h => h.id === p.heroId);
      if (h.timing === 'night' && !p.skillUsed && roll() < 0.6) {
        const targets = h.type === 'twoOthers' ? pair(p) : [p === guard ? pick(living()).id : pick(other(p)).id];
        skills.set(p.id, targets);
      }
      act(p, 'night', {useSkill: skills.has(p.id), targets: skills.get(p.id)});
    }
    const blocked = skills.get(block?.id)?.[0];
    const saved = !!guard && skills.get(guard.id)?.[0] === target.id && blocked !== guard.id;
    nights.push({day: room.day, executor, target: target.id, saved, skills, blocked});
    stats.skills += skills.size;
    checkTable();
    next();
    assert.equal(target.alive, saved);
    checkTable();
  }

  function declare() {
    const {day} = room, {executor, skills} = nights.at(-1);
    for (const p of living()) {
      if (declarations.has(p.id) || claim() > 0.5) continue;
      const kind = pick(['vote', 'abstain', 'ally', 'spy', 'acted', 'idle'], claim);
      const subject = pick(kind === 'vote' ? living() : other(p), claim);
      const target = kind === 'abstain' ? null : subject.id;
      act(p, 'declare', {kind, target});
      const entry = {day, kind, target};
      if (!['vote', 'abstain'].includes(kind)) {
        const activity = executor === target || skills.has(target) ? 'acted' : 'idle';
        entry.actual = ['ally', 'spy'].includes(kind) ? subject.faction : activity;
        entry.match = entry.actual === kind;
      }
      declarations.set(p.id, entry);
    }
  }

  function ballot(runoff) {
    const {duel, tied} = room.council, seats = living();
    const options = runoff ? tied : duel || seats.map(p => p.id);
    // 定期制造两票并列、全弃票、漏投，也保留自由投票与锁票前改票。
    const mode = Math.floor(roll() * 8);
    for (const [i, p] of seats.entries()) {
      const forced = mode === 2 && i === 0;
      let target = null;
      if (mode === 0) target = i < 2 ? options[i] : null;
      else if (mode !== 1 && !forced && roll() >= 0.1) target = pick(options);
      if (!forced) {
        if (roll() < 0.2) act(p, 'vote', {target: pick(options)});
        act(p, 'vote', {target});
      }
      const entry = declarations.get(p.id);
      if (runoff || entry?.day !== room.day || !['vote', 'abstain'].includes(entry.kind)) continue;
      entry.actual = target;
      if (forced) entry.reason = 'forced';
      else if (duel && entry.target && !duel.includes(entry.target)) entry.reason = 'duel';
      entry.match = entry.reason ? null : entry.target === target;
    }
    checkTable();
    next(mode === 2);
  }

  while (room.phase !== 'ended') {
    next();
    night();
    if (room.phase === 'ended') break;
    assert.equal(room.phase, 'discussion');
    if (modern) declare();
    const cao = hero('cao'), lv = hero('lv');
    if (cao && roll() < 0.5) act(cao, 'skill');
    if (lv && roll() < 0.5) act(lv, 'skill', {targets: [pick(other(lv)).id]});
    checkTable();
    next();
    ballot(false);
    if (room.phase === 'diaochan') {
      const diao = hero('diao');
      if (roll() < 0.6) act(diao, 'skill', {targets: pair(diao)});
      else act(diao, 'skipSkill');
    }
    if (room.phase === 'defense') {
      for (const speaker of room.council.tied) {
        assert.equal(room.council.speaker, speaker);
        next();
      }
      assert.equal(room.phase, 'revote');
      stats.runoffs++;
      ballot(true);
      assert(room.lastVote.revote.ballots.every(v => v.weight === 1));
    }
    if (room.phase === 'rescue') {
      const liu = hero('liu');
      if (roll() < 0.35) {
        act(liu, 'skill');
        assert(!liu.alive && room.lastVote.saved === room.lastVote.candidate);
        stats.rescues++;
      } else act(liu, 'skipSkill');
    }
    assert(['day_result', 'ended'].includes(room.phase));
    checkTable();
  }
  stats[room.winner]++;
  stats.nights += nights.length;
  stats.declarations += declarations.size;
  act(null, 'reset');
  assert.equal(room.phase, 'lobby');
  assert.deepEqual(room.players.map(p => p.id), ids);
  assert(room.players.every(p => !p.lobbyReady && !p.skillUsed && !p.faction && !p.messages.length));
  deal();
  assert.equal(room.gameNo, 2);
  const fresh = game.serialize(room, auth(room.players[0]));
  assert(!fresh.recap && !fresh.voteHistory.length && !fresh.declarations?.length);
}

function simulate(game, count = 100, start = 1) {
  assert([count, start, start + count].every(n => Number.isSafeInteger(n) && n > 0), '局数和起始局号须为正整数');
  const stats = {ally: 0, spy: 0, nights: 0, skills: 0, runoffs: 0, rescues: 0, declarations: 0};
  for (let index = start; index < start + count; index++) {
    try { play(game, index, stats); }
    catch (error) {
      console.error(`第 ${index} 局失败，重放请运行 node test/simulate.cjs 1 ${index}`);
      throw error;
    }
  }
  console.log(`模拟 ${count} 局并原席重开通过（${start}–${start + count - 1}）｜盟军胜 ${stats.ally}，内应胜 ${stats.spy}，共 ${stats.nights} 夜，夜间技能 ${stats.skills} 次，加投 ${stats.runoffs} 次，替死 ${stats.rescues} 次，军令状 ${stats.declarations} 份`);
}
module.exports = simulate;
if (require.main === module) simulate(require('../game.cjs'), ...process.argv.slice(2).map(Number));
