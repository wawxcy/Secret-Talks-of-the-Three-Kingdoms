'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const g = require('../game.cjs');

const seat = (r, i = 0) => g.authenticate(r, r.players[i].token);
const view = (r, i = 0) => g.serialize(r, seat(r, i));
const send = (r, i, type, data = {}) => g.action(r, seat(r, i), {type, ...data});

function clock(t) {
  let now = 1_850_000_000_000;
  t.mock.method(Date, 'now', () => now);
  return ms => { now += ms; };
}

test('自动房房主可在准备阶段切换演示席策略，非房主或开局后不可切换', () => {
  const r = g.createAutoRoom('房主甲', false, true);
  const guest = g.addPlayer(r, '来客乙');
  assert.equal(view(r, 0).smartBots, true);
  assert.throws(() => send(r, 1, 'botMode', {smartBots: false}), {status: 403});
  send(r, 0, 'botMode', {smartBots: false});
  assert.equal(view(r, 0).smartBots, false);
  send(r, 0, 'botMode', {smartBots: true});
  assert.equal(view(r, 0).smartBots, true);
  send(r, 0, 'fillBots');
  send(r, 0, 'ready', {ready: true});
  send(r, 1, 'ready', {ready: true});
  assert.equal(r.phase, 'reading');
  assert.throws(() => send(r, 0, 'botMode', {smartBots: false}));
  assert.ok(guest.id);
});

test('智能演示席绝不泄露 botMemory，且司马懿查出白天将暗杀后会锁定怀疑并立状', t => {
  const wait = clock(t);
  const r = g.createAutoRoom('练习玩家', true, true);
  send(r, 0, 'ready', {ready: true});
  assert.equal(r.phase, 'reading');
  // 固定排座：0号练习玩家(曹操,内应), 1号刘备(盟军), 2号诸葛亮(盟军), 3号司马懿(盟军), 4号关羽(盟军), 5号张飞(盟军), 6号吕布(盟军), 7号貂蝉(内应)
  r.players.forEach((p, i) => {
    p.heroId = g.HEROES[i].id;
    p.faction = (i === 0 || i === 7) ? 'spy' : 'ally';
  });
  send(r, 0, 'readCard');
  assert.equal(r.phase, 'night');
  // 强行安排司马懿(3号)本夜鹰视 0号(曹操, 白天将)
  r.night.skills[r.players[3].id] = {targets: [r.players[0].id]};
  r.night.ready[r.players[3].id] = true;
  // 0号内应亲自执行暗杀 6号吕布，同时取消关羽可能保护6号的影响
  delete r.night.skills[r.players[4].id];
  send(r, 0, 'attack', {attackTarget: r.players[6].id, executor: r.players[0].id, expectedAttackRevision: r.night.attackRevision});
  send(r, 0, 'night', {useSkill: false});
  wait(4000);
  assert.equal(g.tick(r), true);
  assert.equal(r.phase, 'discussion');
  // 确认 serialize 不暴露 botMemory
  const serialized = JSON.stringify(view(r, 0));
  assert.equal(serialized.includes('botMemory'), false);
  // 司马懿记住了 0号昨夜有行动
  const simaId = r.players[3].id;
  assert.ok(r.botMemory[simaId]?.some(m => m.skill === 'sima' && m.target === r.players[0].id && m.acted === true));
  // 推进到投票，检查司马懿把票精准投给白天行动的 0号曹操（而非胡乱投人）
  send(r, 0, 'fastForward');
  assert.equal(r.phase, 'voting');
  assert.equal(r.council.votes[simaId], r.players[0].id);
  // 7号内应貂蝉绝不投同伴 0号曹操
  assert.notEqual(r.council.votes[r.players[7].id], r.players[0].id);
});

test('智能演示席刘备在同伴濒临放逐时可发动共患难，貂蝉窗口可主动发动离间', t => {
  const wait = clock(t);
  let rescued = 0, discorded = 0;
  for (let attempt = 0; attempt < 15 && (!rescued || !discorded); attempt++) {
    const r = g.createAutoRoom('练习玩家', true, true);
    send(r, 0, 'ready', {ready: true});
    r.players.forEach((p, i) => {
      p.heroId = g.HEROES[i].id;
      // 1号刘备(演示席) 与 2号诸葛亮(演示席) 同为内应；7号貂蝉(演示席) 为盟军
      p.faction = (i === 1 || i === 2) ? 'spy' : 'ally';
    });
    send(r, 0, 'readCard');
    r.night.attack = {target: r.players[6].id, executor: r.players[2].id, by: r.players[2].id};
    delete r.night.skills[r.players[4].id];
    send(r, 0, 'night', {useSkill: false});
    wait(4000);
    g.tick(r);
    // 跳过军议进投票，强行全桌集火 2号(刘备的内应同伴)
    send(r, 0, 'fastForward');
    for (const p of r.players) if (p.alive) r.council.votes[p.id] = r.players[2].id;
    send(r, 0, 'vote', {target: r.players[2].id});
    wait(4000);
    g.tick(r);
    if (r.phase === 'diaochan') {
      wait(4000);
      g.tick(r);
      if (r.lastVote?.diaochan) discorded++;
    }
    if (r.phase === 'rescue') {
      wait(4000);
      g.tick(r);
      if (r.lastVote?.saved === r.players[2].id && r.lastVote?.executed === r.players[1].id) rescued++;
    }
  }
  assert.ok(discorded > 0, '智能演示席貂蝉应能在窗口期主动发动离间');
  assert.ok(rescued > 0, '智能演示席刘备应能在同伴濒临放逐时发动共患难替死');
});
