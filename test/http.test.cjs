'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {once} = require('node:events');
const game = require('../game.cjs');

function progress({gameNo, day, phase, stepId}) {
  return {gameNo, day, phase, stepId};
}

// PORT 0 keeps the HTTP checks on a temporary loopback port and out of the live room archive.
async function localTable(t, storedRooms = []) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'miyi-http-'));
  const archive = path.join(dataDir, 'rooms.json');
  fs.writeFileSync(archive, JSON.stringify({version: 1, rooms: storedRooms}));
  const oldPort = process.env.PORT;
  const oldDataDir = process.env.SANGUO_DATA_DIR;
  process.env.PORT = '0';
  process.env.SANGUO_DATA_DIR = dataDir;
  let server;
  let base;
  async function close() {
    if (!server?.listening) return;
    const closed = once(server, 'close');
    server.close();
    server.closeAllConnections();
    await closed;
  }
  async function restart() {
    await close();
    delete require.cache[require.resolve('../server.cjs')];
    server = require('../server.cjs');
    if (!server.listening) await once(server, 'listening');
    base = `http://127.0.0.1:${server.address().port}`;
  }
  t.after(async () => {
    await close();
    delete require.cache[require.resolve('../server.cjs')];
    if (oldPort === undefined) delete process.env.PORT;
    else process.env.PORT = oldPort;
    if (oldDataDir === undefined) delete process.env.SANGUO_DATA_DIR;
    else process.env.SANGUO_DATA_DIR = oldDataDir;
    for (const file of [archive, archive + '.tmp']) {
      if (fs.existsSync(file)) fs.unlinkSync(file);
    }
    fs.rmdirSync(dataDir);
  });
  await restart();
  async function call(route, token, data, status = 200) {
    const response = await fetch(base + route, {
      method: data ? 'POST' : 'GET',
      headers: {'Content-Type': 'application/json', ...(token ? {Authorization: 'Bearer ' + token} : {})},
      body: data ? JSON.stringify(data) : undefined
    });
    const result = response.headers.get('Content-Type').includes('application/json')
      ? await response.json() : await response.text();
    assert.equal(response.status, status, `${route} ${response.status} ${result.error || ''}`);
    return result;
  }
  return {call, restart, fetchAsset: (route, method) => fetch(base + route, {method}),
    saved: () => JSON.parse(fs.readFileSync(archive, 'utf8')).rooms};
}

test('HTTP 吕布立绘按 WebP 原始字节传输，HEAD 只返回响应头', async t => {
  const {fetchAsset, call} = await localTable(t);
  const portrait = fs.readFileSync(path.join(__dirname, '../public/lubu.webp'));
  assert.equal(portrait.toString('ascii', 0, 4), 'RIFF');
  assert.equal(portrait.toString('ascii', 8, 12), 'WEBP');
  assert.equal(portrait.readUInt32LE(4) + 8, portrait.length);
  for (const method of ['HEAD', 'GET']) {
    const response = await fetchAsset('/lubu.webp', method);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'image/webp');
    const body = Buffer.from(await response.arrayBuffer());
    assert.ok(method === 'GET' ? portrait.equals(body) : body.length === 0);
  }
  await call('/public/lubu.webp', null, null, 404);
});

test('HTTP 九席准备、入席重试、读牌、团队目标、替死、撤销及重启恢复', async t => {
  const {call, restart} = await localTable(t);
  assert.match(await call('/'), /三国密议/);
  assert.match(await call('/client.js'), /requestId/);
  const info = await call('/api/info');
  assert.equal(info.version, require('../package.json').version);
  assert.equal(info.remote, false);
  await call('/data/rooms.json', null, null, 404);
  const creation = {hostName: '纸上点兵', requestId: randomUUID()};
  const owner = await call('/api/rooms', null, creation, 201);
  assert.deepEqual(await call('/api/rooms', null, creation, 201), owner);
  const route = '/api/rooms/' + owner.code;
  const refresh = () => call(route, owner.token);
  await call(route, null, null, 401);
  const join = (data, status = 201) => call(route + '/join', null, data, status);
  const invitations = Array.from({length: 8}, (_, index) => ({name: '席位' + index, requestId: randomUUID()}));
  const seats = await Promise.all(invitations.map(invite => join(invite)));
  assert.equal(new Set(seats.map(seat => seat.playerId)).size, 8);
  assert.deepEqual(await join(invitations[0]), seats[0]);
  await join({name: '第九人', requestId: randomUUID()}, 400);
  let state = await refresh();
  const playerToken = id => seats.find(seat => seat.playerId === id).token;
  const hero = heroId => state.players.find(p => p.heroId === heroId);
  const act = (token, data, status) => call(route + '/action', token, {
    requestId: randomUUID(), expected: progress(state), ...data
  }, status);
  async function host(type, extra = {}) {
    state = await act(owner.token, {type, ...extra});
  }
  await act(seats[0].token, {type: 'start'}, 403);
  await act(owner.token, {type: 'start'}, 400);
  await Promise.all(seats.map(seat => act(seat.token, {type: 'ready', ready: true})));
  await host('start');
  assert.equal(state.phase, 'reading');
  assert.equal(state.duration, 0);
  const playerView = await call(route, seats[0].token);
  assert.equal(playerView.host, null);
  assert(playerView.players.every(p => p.faction === null));
  assert(!JSON.stringify(playerView).includes(owner.token));
  assert(!JSON.stringify(playerView).includes(creation.requestId));
  await host('next');
  assert.equal(state.phase, 'night');
  assert.equal(state.duration, 45);
  const spies = state.host.details.filter(p => p.faction === 'spy');
  const victim = state.players.find(p => p.faction === 'ally' && !['liu', 'cao', 'diao'].includes(p.heroId));
  await Promise.all(seats.map(seat => act(seat.token, {type: 'night', useSkill: false})));
  await act(owner.token, {type: 'next'}, 400);
  const zhuge = hero('zhuge');
  const beforeError = (await refresh()).version;
  await act(playerToken(zhuge.id), {type: 'night', useSkill: true, targets: [zhuge.id, zhuge.id]}, 400);
  assert.equal((await refresh()).version, beforeError);
  const selection = {type: 'attack', attackTarget: victim.id, executor: spies[0].id, expectedAttackRevision: 0};
  await act(playerToken(spies[0].id), selection);
  await act(playerToken(spies[1].id), {...selection, executor: spies[1].id}, 409);
  await act(playerToken(spies[1].id), {type: 'night', useSkill: false});
  assert.equal((await refresh()).host.night.attack.executor, spies[0].id);
  const resolution = {type: 'next', requestId: randomUUID(), expected: progress(state)};
  state = await act(owner.token, resolution);
  assert.equal(state.phase, 'discussion');
  assert.equal((await act(owner.token, resolution)).version, state.version);
  await act(owner.token, {...resolution, requestId: randomUUID()}, 409);
  await act(owner.token, {type: 'next', expected: undefined}, 409);
  await act(playerToken(hero('cao').id), {type: 'skill'});
  await host('next');
  const candidate = state.players.find(p => p.alive && p.heroId !== 'liu');
  const living = state.players.filter(p => p.alive);
  await Promise.all(living.map(p => act(playerToken(p.id), {type: 'vote', target: candidate.id})));
  await host('next');
  assert.equal(state.phase, 'diaochan');
  const pair = living.filter(p => p.heroId !== 'diao').slice(0, 2).map(p => p.id);
  state = await act(playerToken(hero('diao').id), {type: 'skill', targets: pair});
  assert.equal(state.phase, 'rescue');
  assert.equal(state.lastVote.counts[candidate.id], 7);
  const liu = hero('liu');
  const sacrifice = {type: 'skill', requestId: randomUUID(), expected: progress(state)};
  state = await act(playerToken(liu.id), sacrifice);
  assert.equal(state.phase, 'day_result');
  assert.equal(state.lastVote.executed, liu.id);
  assert.equal(state.lastVote.saved, candidate.id);
  await host('undo');
  assert.equal(state.phase, 'rescue');
  assert.equal(state.lastVote.executed, null);
  assert.equal((await act(playerToken(liu.id), sacrifice)).phase, 'rescue');
  await host('skipSkill');
  assert.equal(state.voteHistory[0].executed, candidate.id);
  await restart();
  const restored = await refresh();
  assert.equal(restored.phase, state.phase);
  assert.deepEqual(restored.voteHistory, state.voteHistory);
  assert.equal((await act(owner.token, resolution)).version, state.version);
  assert.deepEqual(await call('/api/rooms', null, creation, 201), owner);
  assert.deepEqual(await join(invitations[0]), seats[0]);
  assert.equal((await call(route, seats[0].token)).you.id, seats[0].playerId);
});

test('HTTP 军令状并发提交，重启后重试只记一次，终局揭晓守义与首投，原席再开清空复盘', async t => {
  const room = game.createRoom();
  room.code = 'ABC234';
  for (let i = 1; i <= 8; i++) game.addPlayer(room, `玩家${i}`);
  const {call, restart} = await localTable(t, [room]);
  const route = '/api/rooms/' + room.code;
  const host = {token: room.hostToken};
  const view = (actor = host) => call(route, actor.token);
  let state = await view();
  const seat = id => room.players.find(p => p.id === id);
  const send = (actor, type, data = {}) => call(route + '/action', actor.token,
    {type, expected: progress(state), requestId: randomUUID(), ...data});
  async function advance(type = 'next') {
    state = await send(host, type);
  }
  async function deal() {
    await Promise.all(room.players.map(p => send(p, 'ready', {ready: true})));
    await advance('start');
  }
  await deal();
  const guan = state.players.find(p => p.heroId === 'guan');
  const victim = state.players.find(p => p.faction === 'ally' && p.id !== guan.id);
  const spies = state.players.filter(p => p.faction === 'spy');
  const pledge = {kind: 'acted', target: guan.id, requestId: randomUUID()};
  for (const spy of spies) {
    await advance();
    await send(seat(spy.id), 'attack', {attackTarget: victim.id, executor: spy.id, expectedAttackRevision: 0});
    await Promise.all(state.players.filter(p => p.alive).map(p => send(seat(p.id), 'night',
      state.day === 1 && p.id === guan.id ? {useSkill: true, targets: [victim.id]} : {useSkill: false})));
    await advance();
    assert.equal(state.phase, 'discussion');
    if (state.day === 1) {
      assert(state.players.every(p => p.alive));
      pledge.expected = progress(state);
      await Promise.all([
        send(seat(victim.id), 'declare', pledge),
        send(seat(guan.id), 'declare', {kind: 'vote', target: spy.id})
      ]);
      const observed = await view(seat(spies.find(p => p.id !== guan.id).id));
      assert.equal(observed.declarations.length, 2);
      assert.equal(observed.recap, null);
      assert.equal(observed.players.find(p => p.id === guan.id).skillUsed, null);
      // The first response was lost. Repeat the original request after a process restart.
      await restart();
      const retry = await send(seat(victim.id), 'declare', pledge);
      assert.equal(retry.version, observed.version);
      assert.deepEqual(retry.declarations, observed.declarations);
    }
    assert.equal((await view(seat(victim.id))).recap, null);
    await advance();
    await Promise.all(state.players.filter(p => p.alive).map(p => send(seat(p.id), 'vote', {target: spy.id})));
    await advance();
    if (state.phase === 'diaochan') await advance('skipSkill');
    if (state.phase === 'rescue') await advance('skipSkill');
    if (state.day === 1) assert.equal(state.recap, null);
  }
  assert.equal(state.phase, 'ended');
  assert.equal(state.winner, 'ally');
  const {nights, verdicts} = state.recap;
  assert.deepEqual(nights.map(n => n.saved), [true, false]);
  assert.equal(nights[0].skills[0].actor, guan.id);
  assert.deepEqual(nights[0].skills[0].targets, [victim.id]);
  assert.equal(verdicts.length, 2);
  assert(verdicts.every(v => v.match === true));
  assert.equal(verdicts.find(v => v.actor === victim.id).actual, 'acted');
  assert.equal(verdicts.find(v => v.actor === guan.id).actual, spies[0].id);
  await restart();
  assert.deepEqual((await view(seat(victim.id))).recap, state.recap);
  await advance('reset');
  await deal();
  assert.equal(state.gameNo, 2);
  const nextGame = await view(seat(victim.id));
  assert.deepEqual(nextGame.declarations, []);
  assert.equal(nextGame.recap, null);
});

test('HTTP 旧版在途存档继续原投票规则，重开后启用读牌和新版技能', async t => {
  const legacy = game.createRoom();
  legacy.code = 'ABC234';
  const who = {host: true, player: null};
  game.action(legacy, who, {type: 'demoFill'});
  game.action(legacy, who, {type: 'start'});
  game.action(legacy, who, {type: 'next'});
  legacy.phase = 'voting';
  legacy.history = [];
  for (const field of ['stepId', 'rulesVersion', 'voteHistory']) delete legacy[field];
  for (const player of legacy.players) delete player.lobbyReady;
  const [first, second] = legacy.players;
  legacy.players.forEach((p, index) => { legacy.council.votes[p.id] = index < 4 ? first.id : second.id; });
  const {call} = await localTable(t, [legacy]);
  const route = '/api/rooms/' + legacy.code;
  let state = await call(route, legacy.hostToken);
  async function act(type) {
    state = await call(route + '/action', legacy.hostToken, {type, expected: progress(state), requestId: randomUUID()});
  }
  assert.equal(state.rulesVersion, '0.2');
  await act('next');
  await act('skipSkill');
  assert.equal(state.phase, 'day_result');
  assert.equal(state.lastVote.executed, null);
  await act('reset');
  await act('start');
  assert.equal(state.phase, 'reading');
  assert.equal(state.rulesVersion, '0.4');
  assert.equal(state.voteHistory.length, 0);
});

test('HTTP 自动房建房重试返回同一玩家席，补演示席、准备和读牌后只能操作自己的武将', async t => {
  const {call, restart} = await localTable(t);
  const creation = {hostName: '君候', auto: true, requestId: randomUUID()};
  const owner = await call('/api/rooms', null, creation, 201);
  assert.equal(owner.kind, 'player');
  assert.equal(owner.name, creation.hostName);
  await restart();
  assert.deepEqual(await call('/api/rooms', null, creation, 201), owner);
  const route = '/api/rooms/' + owner.code;
  let state = await call(route, owner.token);
  assert.equal(state.auto, true);
  assert.equal(state.ownerId, owner.playerId);
  assert.equal(state.players.length, 1);
  const act = (seat, data, status) => call(route + '/action', seat.token,
    {expected: progress(state), requestId: randomUUID(), ...data}, status);
  const guest = await call(route + '/join', null, {name: '军师', requestId: randomUUID()}, 201);
  await act(guest, {type: 'fillBots'}, 403);
  state = await act(owner, {type: 'fillBots'});
  assert.equal(state.players.filter(p => p.simulated).length, 6);
  await act(guest, {type: 'ready', ready: true});
  state = await act(owner, {type: 'ready', ready: true});
  assert.equal(state.phase, 'reading');
  assert.equal(state.host, null);
  assert.equal(state.isHost, false);
  assert.ok(state.players.every(p => p.faction === null));
  await act(owner, {type: 'readCard'});
  state = await act(guest, {type: 'readCard'});
  assert.equal(state.phase, 'night');
  await act(owner, {type: 'night', actAs: guest.playerId}, 403);
  await act(owner, {type: 'next', force: true}, 403);
  await act(guest, {type: 'timer', mode: 'pause'}, 403);
  assert.equal((await call(route, owner.token)).version, state.version);
});

test('HTTP 倒计时会等未提交者，过期操作先结算并持久化，房主出局后重连仍能观战', async t => {
  const room = game.createAutoRoom('房主', true);
  room.code = 'AUTO22';
  const owner = game.creatorSeat(room);
  const who = game.authenticate(room, owner.token);
  game.action(room, who, {type: 'ready', ready: true});
  room.players.forEach((p, i) => { p.faction = [1, 2].includes(i) ? 'spy' : 'ally'; });
  game.action(room, who, {type: 'readCard'});
  room.night.attack.target = owner.playerId;
  room.phaseStartedAt -= 60000;
  const {call, saved, restart} = await localTable(t, [room]);
  const route = '/api/rooms/' + room.code;
  const read = () => call(route, owner.token);
  const act = (data, status) => call(route + '/action', owner.token, data, status);
  const waiting = await read();
  assert.equal(waiting.phase, 'night');
  assert.equal(waiting.version, room.version);
  const night = {type: 'night', useSkill: false, expected: progress(waiting), requestId: randomUUID()};
  const collected = await act(night);
  assert.equal(collected.autoCollected, true);
  assert.equal(collected.duration, 3);
  // Move only this test's clock, preserving the receipt from the submitted action.
  const now = Date.now;
  t.mock.method(Date, 'now', () => now() + 60000);
  await call(route, null, null, 401);
  assert.equal(saved()[0].phase, 'night');
  await act({...night, requestId: randomUUID()}, 409);
  assert.equal(saved()[0].phase, 'discussion');
  await restart();
  const restored = await act(night);
  assert.equal(restored.version, collected.version + 1);
  assert.equal(restored.players.find(p => p.id === owner.playerId).alive, false);
  assert.equal(restored.host, null);
  assert.equal((await read()).phase, 'discussion');
});
