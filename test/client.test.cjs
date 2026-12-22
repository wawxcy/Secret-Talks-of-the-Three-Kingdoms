'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {webcrypto} = require('node:crypto');

const source = readFileSync(join(__dirname, '../public/client.js'), 'utf8');
const player = {code: 'ABC234', kind: 'player', playerId: 'seat3', token: 'player-token'};
const host = {code: 'ABC234', kind: 'host', token: 'host-token'};

function storage() {
  const items = new Map();
  return {
    getItem: key => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, String(value)),
    removeItem: key => items.delete(key)
  };
}

function browser(...replies) {
  const window = {localStorage: storage(), sessionStorage: storage()};
  const sent = [];
  async function fetch(path, options) {
    sent.push({path, body: JSON.parse(options.body), headers: options.headers});
    const reply = replies.shift();
    if (!reply) throw new TypeError('响应丢失');
    return new Response(JSON.stringify(reply.data), {
      status: reply.status ?? 200,
      headers: {'Content-Type': 'application/json; charset=utf-8'}
    });
  }
  // Refreshing the page creates a new JS context but retains both storage areas.
  function refresh() {
    return vm.runInNewContext(source + '\nroomClient', {
      window, fetch, AbortController, setTimeout, clearTimeout, crypto: webcrypto
    });
  }
  return {sent, refresh};
}

test('夜间结算的回执丢失，重试使用相同操作编号与原阶段', async () => {
  const {sent, refresh} = browser(null, {data: {phase: 'discussion'}});
  const client = refresh();
  const expected = {gameNo: 2, day: 1, phase: 'night', stepId: 'night-1'};
  const step = client.step({...expected, players: [player], version: 42});
  const result = await client.action(host, {type: 'next'}, step);
  assert.equal(result.phase, 'discussion');
  assert.equal(sent.length, 2);
  assert.equal(sent[0].path, '/api/rooms/ABC234/action');
  assert.deepEqual(sent[0].body.expected, expected);
  assert.ok(sent[0].body.requestId);
  assert.deepEqual(sent[1].body, sent[0].body);
});

test('入席连续丢包，刷新后补交沿用原编号，成功后再次入席使用新编号', async () => {
  const {sent, refresh} = browser(null, null, {data: player}, {data: player});
  const enter = client => client.join(player.code, '三席', 'invite');
  await assert.rejects(enter(refresh()), {retryable: true});
  assert.equal(sent.length, 2);
  const seat = await enter(refresh());
  assert.equal(seat.playerId, player.playerId);
  assert.ok(sent[0].body.requestId);
  assert.deepEqual(sent[2].body, sent[0].body);
  await enter(refresh());
  assert.notEqual(sent[3].body.requestId, sent[2].body.requestId);
});

test('同一轮投票丢包后改投其他人，应视作新的操作', async () => {
  const {sent, refresh} = browser(null, null, {data: {phase: 'voting'}});
  const client = refresh();
  const expected = {gameNo: 1, day: 1, phase: 'voting', stepId: 'voting-1'};
  const vote = target => client.action(player, {type: 'vote', target}, expected);
  await assert.rejects(vote('seat2'), {retryable: true});
  await vote('seat4');
  assert.equal(sent[2].body.target, 'seat4');
  assert.notEqual(sent[2].body.requestId, sent[0].body.requestId);
});

test('站点主动暂停时直接显示暂停状态，避免反复提交', async () => {
  const {sent, refresh} = browser({status: 503, data: {paused: true, error: '试玩已暂停'}});
  await assert.rejects(refresh().create('主持', false), {
    status: 503, paused: true, retryable: false, message: '试玩已暂停'
  });
  assert.equal(sent.length, 1);
});

test('刷新恢复当前席位，退出后仍可手动恢复，清除失效席位只影响本人', () => {
  const {refresh} = browser();
  const client = refresh();
  client.remember(host);
  client.remember(player);
  const restored = refresh();
  assert.equal(restored.current().token, player.token);
  restored.remember(null);
  assert.equal(restored.current(), null);
  const seat = restored.saved().find(item => item.kind === 'player');
  assert.equal(seat.token, player.token);
  restored.remember(seat);
  assert.equal(restored.saved().length, 2);
  restored.forget(host);
  assert.equal(restored.current().token, player.token);
  assert.equal(restored.saved().length, 1);
  restored.forget(seat);
  assert.equal(refresh().current(), null);
  assert.equal(refresh().saved().length, 0);
});
