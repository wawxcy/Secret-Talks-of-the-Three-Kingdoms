import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID as id, randomBytes} from 'node:crypto';
import worker from '../dist/server/index.js';
import {SqliteD1} from '../scripts/sqlite-d1.mjs';

const schema = readFileSync(new URL('../drizzle/0000_rooms.sql', import.meta.url), 'utf8');
function fixture(t) {
  const DB = new SqliteD1();
  DB.db.exec(schema);
  t.after(() => DB.db.close());
  async function call(route, method = 'GET', data, token, headers = {}) {
    const request = new Request('https://miyi.test' + route, {
      method, headers: {
        'Content-Type': 'application/json', 'CF-Connecting-IP': '127.0.0.1',
        ...(token ? {Authorization: 'Bearer ' + token} : {}), ...headers
      },
      body: data ? JSON.stringify(data) : undefined
    });
    const response = await worker.fetch(request, {DB}, {});
    const result = response.headers.get('Content-Type').includes('application/json')
      ? await response.json() : await response.text();
    return {status: response.status, data: result, headers: response.headers};
  }
  return {DB, call};
}
function progress({gameNo, day, phase, stepId}) {
  return {gameNo, day, phase, stepId};
}
async function create(f, demo = false) {
  const result = await f.call('/api/rooms', 'POST', {hostName: '远程主持', demo, requestId: id()});
  assert.equal(result.status, 201);
  const host = result.data;
  const route = '/api/rooms/' + host.code;
  const view = async (token = host.token) => {
    const result = await f.call(route, 'GET', null, token);
    assert.equal(result.status, 200);
    return result.data;
  };
  const state = await view();
  const join = (name, requestId = id()) => f.call(route + '/join', 'POST', {name, inviteKey: state.inviteKey, requestId});
  const send = (seat, data) => f.call(route + '/action', 'POST', data, seat.token);
  return {host, route, state, view, join, send};
}

test('静态页面与 API 同源，公网模式不返回本机地址', async t => {
  const f = fixture(t);
  assert.equal((await f.call('/')).status, 200);
  assert.equal((await f.call('/app.js')).status, 200);
  assert.match((await f.call('/client.js')).data, /requestId/);
  const info = await f.call('/api/info');
  assert.equal(info.data.version, JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version);
  assert.equal(info.data.remote, true);
  assert.deepEqual(info.data.addresses, []);
  assert.equal(info.headers.get('cache-control'), 'no-store');
  assert.equal((await f.call('/data/rooms.json')).status, 404);
});

test('构建后的吕布立绘首次与再次读取均保留 WebP 原始字节，HEAD 不返回正文', async () => {
  const portrait = readFileSync(new URL('../public/lubu.webp', import.meta.url));
  const url = 'https://miyi.test/lubu.webp';
  for (const method of ['HEAD', 'GET', 'GET', 'HEAD']) {
    const response = await worker.fetch(new Request(url, {method}), {}, {});
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'image/webp');
    const body = Buffer.from(await response.arrayBuffer());
    assert.ok(method === 'GET' ? portrait.equals(body) : body.length === 0);
  }
  assert.equal((await worker.fetch(new Request('https://miyi.test/public/lubu.webp'), {}, {})).status, 404);
});

test('创建请求同时重试只建一个房间，重新请求才另开一桌', async t => {
  const f = fixture(t);
  const requestId = randomBytes(16).toString('hex');
  const createRoom = rid => f.call('/api/rooms', 'POST', {requestId: rid, demo: true});
  const results = await Promise.all(Array.from({length: 3}, () => createRoom(requestId)));
  for (const result of results) {
    assert.equal(result.status, 201);
    assert.deepEqual(result.data, results[0].data);
  }
  assert.equal(f.DB.db.prepare('SELECT COUNT(*) AS n FROM rooms').get().n, 1);
  const {code, token} = results[0].data;
  const state = (await f.call('/api/rooms/' + code, 'GET', null, token)).data;
  assert.equal(state.players.length, 8);
  assert(!JSON.stringify(state).includes(requestId));
  assert.notEqual((await createRoom(id())).data.code, code);
  assert.equal((await createRoom('invalid')).status, 400);
});

test('完整邀请凭证用于入席，单独房间码不能加入', async t => {
  const f = fixture(t);
  const room = await create(f);
  const bad = await f.call(room.route + '/join', 'POST', {name: '朋友', requestId: id()});
  assert.equal(bad.status, 403);
  assert.equal((await room.join('朋友')).status, 201);
  assert.equal((await f.call(room.route)).status, 401);
});

test('八人同时加入不覆盖席位，超员被拒绝', async t => {
  const room = await create(fixture(t));
  const results = await Promise.all(Array.from({length: 8}, (_, i) => room.join('玩家' + i)));
  assert(results.every(x => x.status === 201));
  assert.equal(new Set(results.map(x => x.data.playerId)).size, 8);
  assert.equal((await room.view()).players.length, 8);
  assert.equal((await room.join('第九人')).status, 400);
});

test('并发入席重试仅占一个座位，移除后旧请求不能重新入席', async t => {
  const room = await create(fixture(t));
  const rid = randomBytes(16).toString('hex');
  const [first, retry] = await Promise.all([room.join('朋友', rid), room.join('朋友', rid)]);
  assert.equal(first.status, 201);
  assert.deepEqual(first.data, retry.data);
  const state = await room.view();
  assert.equal(state.players.length, 1);
  const removed = await room.send(room.host, {
    type: 'kick', playerId: first.data.playerId, requestId: id(), expected: progress(state)
  });
  assert.equal(removed.status, 200);
  assert.equal((await room.join('朋友', rid)).status, 409);
  assert.equal((await room.view()).players.length, 0);
});

test('公开链接不含主持凭证，玩家不能代操作或获取主持视图', async t => {
  const room = await create(fixture(t));
  const seat = (await room.join('玩家')).data;
  const view = await room.view(seat.token);
  assert.equal(view.host, null);
  assert(!JSON.stringify(view).includes(room.host.token));
  const expected = progress(view);
  assert.equal((await room.send(seat, {type: 'demoFill', requestId: id(), expected})).status, 403);
  assert.equal((await room.send(seat, {type: 'night', actAs: seat.playerId, requestId: id(), expected})).status, 403);
});

test('跨站写入与过大的请求被拒绝', async t => {
  const f = fixture(t);
  assert.equal((await f.call('/api/rooms', 'POST', {hostName: 'x'}, null, {Origin: 'https://other.test'})).status, 403);
  assert.equal((await f.call('/api/rooms', 'POST', {hostName: 'x'.repeat(40000)})).status, 413);
});

test('七天无操作的房间过期', async t => {
  const f = fixture(t);
  const room = await create(f);
  f.DB.db.prepare('UPDATE rooms SET updated_at=? WHERE code=?').run(Date.now() - 8 * 86400000, room.host.code);
  assert.equal((await f.call(room.route, 'GET', null, room.host.token)).status, 404);
});

test('同一来源创建频率受限', async t => {
  const f = fixture(t);
  for (let i = 0; i < 20; i++) assert.equal((await f.call('/api/rooms', 'POST', {})).status, 201);
  assert.equal((await f.call('/api/rooms', 'POST', {})).status, 429);
});

test('八人并发行动，夜间与军令状重试、平票加投、替死撤销、跨三日票簿、终局复盘及原席重开', async t => {
  const room = await create(fixture(t));
  const {host, view, send} = room;
  const seats = await Promise.all(Array.from({length: 8}, async (_, i) => (await room.join('远程玩家' + i)).data));
  let state = await view();
  const seat = player => seats.find(s => s.playerId === player.id);
  const hero = key => state.players.find(p => p.heroId === key);
  const living = () => state.players.filter(p => p.alive);
  const intent = (type, extra = {}) => ({type, expected: progress(state), requestId: id(), ...extra});
  async function act(actor, data, status = 200) {
    const result = await send(actor, data);
    assert.equal(result.status, status, `${state.phase} ${data.type} ${result.data.error || ''}`);
    if (status === 200 && result.data.phase !== 'ended') assert.equal(result.data.recap, null);
    return result.data;
  }
  async function advance(type = 'next') {
    state = await act(host, intent(type));
  }
  async function deal() {
    await Promise.all(seats.map(s => act(s, intent('ready', {ready: true}))));
    await advance('start');
    assert.equal(state.phase, 'reading');
    assert.equal(state.duration, 0);
  }
  async function confirmNight() {
    await Promise.all(living().map(p => act(seat(p), intent('night', {useSkill: false}))));
  }
  async function voteAll(voters, choose) {
    await Promise.all(voters.map((p, i) => act(seat(p), intent('vote', {target: choose(i)}))));
    await advance();
  }

  await act(host, intent('start'), 400);
  await deal();
  await act(host, {type: 'next', requestId: id()}, 409);
  await advance();
  assert.equal(state.duration, 45);
  const spies = living().filter(p => p.faction === 'spy');
  const allies = living().filter(p => p.faction === 'ally');
  const victim = allies.find(p => !['cao', 'liu', 'lv', 'guan', 'diao'].includes(p.heroId));
  const attack = (p, target) => intent('attack', {attackTarget: target.id, executor: p.id, expectedAttackRevision: 0});
  await confirmNight();
  await act(host, intent('next'), 400);
  const competing = await Promise.all(spies.map(p => send(seat(p), attack(p, victim))));
  assert.deepEqual(competing.map(r => r.status).sort(), [200, 409]);
  const accepted = competing.find(r => r.status === 200).data.you.attack;
  await act(seat(spies[1]), intent('night', {useSkill: false}));
  state = await view();
  assert.equal(state.players.filter(p => p.ready).length, 8);
  assert.deepEqual(state.host.night.attack, accepted);
  for (const spy of spies) {
    const {you} = await view(seat(spy).token);
    assert.deepEqual(you.attack, accepted);
    assert.equal(you.attackRevision, 1);
  }
  const allyView = await view(seat(allies[0]).token);
  assert(allyView.players.every(p => p.faction === null));
  assert.equal(allyView.you.attack, null);
  assert.equal(allyView.you.attackRevision, null);

  const resolve = intent('next');
  const [first, repeated] = await Promise.all([act(host, resolve), act(host, resolve)]);
  assert.equal(first.phase, 'discussion');
  assert.equal(first.version, repeated.version);
  await act(host, {...resolve, requestId: id()}, 409);
  state = first;
  const cao = hero('cao'), lv = hero('lv'), guan = hero('guan'), liu = hero('liu'), diao = hero('diao');
  // Two simultaneous promises and a retransmission, before Lü Bu restricts the candidates.
  const pledge = intent('declare', {kind: 'vote', target: guan.id});
  const restricted = intent('declare', {kind: 'vote', target: liu.id});
  await Promise.all([act(seat(cao), pledge), act(seat(lv), restricted), act(seat(cao), pledge)]);
  const observed = await view(seat(victim).token);
  assert.equal(observed.version, first.version + 2);
  assert.equal(observed.recap, null);
  assert.equal(observed.declarations.length, 2);
  for (const [actor, target] of [[cao.id, guan.id], [lv.id, liu.id]]) {
    assert.deepEqual(observed.declarations.find(d => d.actor === actor), {day: 1, actor, kind: 'vote', target});
  }
  await act(seat(cao), intent('declare', {kind: 'abstain', target: null}), 400);
  const command = intent('skill');
  const original = await act(seat(cao), command);
  const retried = await act(seat(cao), command);
  assert.equal(retried.version, original.version);
  assert.equal(retried.logs.filter(x => x.text.includes('发动「挟令」')).length, 1);
  await act(seat(lv), intent('skill', {targets: [guan.id]}));
  await advance();
  assert.equal(state.phase, 'voting');
  const delayed = await act(seat(cao), pledge);
  assert.equal(delayed.version, state.version);
  assert.deepEqual(delayed.declarations, observed.declarations);

  // Six valid first ballots. Cao and two others support Guan, one player abstains.
  const voters = [cao, ...living().filter(p => p.id !== cao.id)];
  await voteAll(voters, i => i < 3 ? guan.id : i < 6 ? lv.id : null);
  assert.equal(state.phase, 'diaochan');
  assert.equal((await view(seat(diao).token)).lastVote, null);
  const pair = voters.slice(0, 3).filter(p => p.id !== diao.id).slice(0, 2).map(p => p.id);
  await act(seat(diao), intent('skill', {targets: pair}));
  state = await view();
  assert.equal(state.lastVote.diaochan.hit, true);
  assert.equal(state.lastVote.ballots.find(b => b.voter === cao.id).weight, 2);
  assert.deepEqual(state.lastVote.counts, {[guan.id]: 3, [lv.id]: 3});
  assert.equal(state.phase, 'defense');
  assert.equal(state.duration, 20);
  const firstSpeaker = state.council.speaker;
  const moveOn = intent('next');
  const simultaneous = await Promise.all([send(host, moveOn), send(host, {...moveOn, requestId: id()})]);
  assert.deepEqual(simultaneous.map(r => r.status).sort(), [200, 409]);
  state = await view();
  assert.equal(state.phase, 'defense');
  assert.notEqual(state.council.speaker, firstSpeaker);
  assert.equal(state.duration, 20);
  await advance();
  assert.equal(state.phase, 'revote');
  await act(seat(cao), intent('vote', {target: liu.id}), 400);
  await voteAll(voters, i => i < 4 ? lv.id : guan.id);
  assert.equal(state.phase, 'rescue');
  assert.deepEqual(state.lastVote.revote.counts, {[lv.id]: 4, [guan.id]: 3});
  assert(state.lastVote.revote.ballots.every(b => b.weight === 1));
  const rescue = intent('skill');
  await act(seat(liu), rescue);
  await act(host, intent('undo'), 409);
  state = await view();
  await advance('undo');
  assert.equal(state.phase, 'rescue');
  assert.equal(state.voteHistory[0].executed, null);
  assert.equal((await act(seat(liu), rescue)).phase, 'rescue');
  await act(seat(liu), intent('skill'));
  state = await view();
  const firstDay = state.lastVote;
  assert.equal(firstDay.executed, liu.id);
  assert.equal(firstDay.saved, lv.id);
  assert.equal((await view(seat(liu).token)).players.find(p => p.id === lv.id).faction, null);

  // Exactly one spy must remain for day three, regardless of Liu Bei's random faction.
  for (const day of [2, 3]) {
    assert.equal(state.phase, 'day_result');
    await advance();
    assert.equal(state.day, day);
    const remainingSpies = living().filter(p => p.faction === 'spy');
    const executor = remainingSpies[0];
    await act(seat(executor), attack(executor, living().find(p => p.faction === 'ally')));
    await confirmNight();
    await advance();
    await advance();
    const target = day === 3 || remainingSpies.length > 1 ? executor.id : null;
    await voteAll(living(), () => target);
    assert.equal(state.lastVote.executed, target);
    assert.equal(state.voteHistory.length, day);
    assert.deepEqual((await view(seat(liu).token)).voteHistory[0], firstDay);
  }
  assert.equal(state.phase, 'ended');
  assert.equal(state.winner, 'ally');
  const {recap} = await view(seat(victim).token);
  assert.deepEqual(recap, state.recap);
  assert.deepEqual(recap.nights.map(n => n.day), [1, 2, 3]);
  assert.equal(recap.nights[0].executor, accepted.executor);
  assert.equal(recap.nights[0].target, victim.id);
  assert.equal(recap.verdicts.length, 2);
  const firstBallot = recap.verdicts.find(v => v.actor === cao.id);
  assert.equal(firstBallot.match, true);
  assert.equal(firstBallot.actual, guan.id);
  const unavailable = recap.verdicts.find(v => v.actor === lv.id);
  assert.equal(unavailable.match, null);
  assert.equal(unavailable.reason, 'duel');
  await advance('undo');
  assert.equal((await view(seat(victim).token)).recap, null);
  await advance();
  assert.deepEqual(state.recap, recap);
  const ids = state.players.map(p => p.id);
  await advance('reset');
  assert.deepEqual(state.players.map(p => p.id), ids);
  assert(state.players.every(p => !p.ready && !p.heroId));
  assert.deepEqual(state.voteHistory, []);
  assert.deepEqual(state.declarations, []);
  await deal();
  assert.equal(state.gameNo, 2);
  assert.equal(state.rulesVersion, '0.4');
  assert.deepEqual((await view(seat(victim).token)).declarations, []);
});

test('自动主持同时重试建房只返回房主玩家席，截止时并发刷新与重试只结算一次', async t => {
  const {DB, call} = fixture(t);
  const creation = {auto: true, practice: true, hostName: '房主', requestId: id()};
  const create = () => call('/api/rooms', 'POST', creation);
  const [initial, retried] = await Promise.all([create(), create()]);
  assert.equal(initial.status, 201);
  assert.deepEqual(retried.data, initial.data);
  const owner = initial.data;
  assert.equal(owner.kind, 'player');
  const url = '/api/rooms/' + owner.code;
  const read = async () => (await call(url, 'GET', null, owner.token)).data;
  const send = data => call(url + '/action', 'POST', data, owner.token);
  const expire = () => DB.db.prepare(`UPDATE rooms SET state=json_set(state, '$.phaseStartedAt', ?) WHERE code=?`)
    .run(Date.now() - 300000, owner.code);
  const stored = () => JSON.parse(DB.db.prepare('SELECT state FROM rooms WHERE code=?').get(owner.code).state);
  let state = await read();
  assert.equal(state.practice, true);
  assert.equal(state.you.id, owner.playerId);
  assert.equal(state.host, null);
  assert.equal(state.players.length, 8);
  const intent = (type, opts = {}) => ({type, expected: progress(state), requestId: id(), ...opts});
  state = (await send(intent('ready', {ready: true}))).data;
  assert.equal(state.phase, 'reading');
  state = (await send(intent('readCard'))).data;
  assert.equal(state.phase, 'night');
  if (state.you.faction === 'spy' && !state.you.attack) {
    const target = state.players.find(p => !state.you.wolfTeam.includes(p.id));
    state = (await send(intent('attack', {attackTarget: target.id, executor: owner.playerId,
      expectedAttackRevision: state.you.attackRevision}))).data;
  }
  const submission = intent('night', {useSkill: false});
  state = (await send(submission)).data;
  assert.equal(state.autoCollected, true);
  expire();
  assert.equal((await call(url)).status, 401);
  assert.equal(stored().phase, 'night');
  const [repeat, ...views] = await Promise.all([send(submission), ...Array.from({length: 6}, read)]);
  assert.equal(repeat.status, 200);
  for (const view of [repeat.data, ...views]) {
    assert.equal(view.phase, 'discussion');
    assert.equal(view.version, state.version + 1);
    assert.equal(view.stepId, repeat.data.stepId);
    assert.equal(view.host, null);
  }
  assert.equal(stored().nightHistory.length, 1);
  state = repeat.data;
  expire();
  assert.equal((await send(intent('timer', {mode: 'pause'}))).status, 409);
  assert.equal(stored().phase, 'voting');
  const voting = await read();
  assert.equal(voting.timerPausedAt, null);
  assert.equal(voting.version, state.version + 1);
  assert.deepEqual((await create()).data, owner);
});

test('暂停开关封锁页面及全部游戏接口且不访问数据库，关闭后恢复', async () => {
  const env = {SERVICE_PAUSED: 'true', get DB() { throw Error('paused service must not access storage'); }};
  const routes = [
    ['/', 'GET'], ['/app.js', 'GET'], ['/client.js', 'GET'], ['/', 'HEAD'], ['/api/info', 'GET'],
    ['/lubu.webp', 'GET'], ['/lubu.webp', 'HEAD'],
    ['/api/rooms', 'POST'], ['/api/rooms/ABC234/join', 'POST'], ['/api/rooms/ABC234/action', 'POST'],
    ['/api/rooms/ABC234', 'GET']
  ];
  for (const [route, method] of routes) {
    const response = await worker.fetch(new Request('https://miyi.test' + route, {method}), env, {});
    assert.equal(response.status, 503, route);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    if (route.startsWith('/api/')) assert.equal((await response.json()).paused, true);
    else if (method === 'HEAD') assert.equal(await response.text(), '');
    else assert.match(await response.text(), /试玩服务已暂停/);
  }
  const restored = await worker.fetch(new Request('https://miyi.test/api/info'), {SERVICE_PAUSED: 'false'}, {});
  assert.equal(restored.status, 200);
});

test('有口令的远程桌区分观战和玩家，撤销观战令立即失效',async t=>{
 const f=fixture(t),password='专用测试令';
 const host=(await f.call('/api/rooms','POST',{hostName:'主持',password,requestId:id()})).data;
 const route='/api/rooms/'+host.code;
 const view=async token=>f.call(route,'GET',null,token);
 const s=(await view(host.token)).data;
 assert(s.locked);assert(!JSON.stringify(s).includes(password));
 const send=(token,type,data={})=>f.call(route+'/action','POST',{requestId:id(),expected:progress(s),type,...data},token);
 const join=(pw,spectator)=>f.call(route+'/join','POST',{name:'宾客',requestId:id(),password:pw,spectator,inviteKey:s.inviteKey});
 assert.equal((await join('错误口令',false)).status,403);
 assert.equal((await join(password,true)).status,403);
 const options={talk:90,vote:35,watch:true,level:'normal',effects:'short'};
 assert.equal((await send(host.token,'configure',{options})).status,200);
 const watch=(await join(password,true)).data;
 assert.equal(watch.kind,'spectator');
 const v=(await view(watch.token)).data;
 assert.equal(v.players.length,0);assert.equal(v.inviteKey,undefined);assert.equal(v.host,null);assert.equal(v.you,null);
 assert.equal((await send(watch.token,'ready',{ready:true})).status,403);
 const guest=(await join(password,false)).data;
 assert.equal((await send(guest.token,'depart')).data.departed,true);
 assert.equal((await view(guest.token)).status,401);
 assert.equal((await send(host.token,'configure',{options:{...options,watch:false}})).status,200);
 assert.equal((await view(watch.token)).status,401);
});
