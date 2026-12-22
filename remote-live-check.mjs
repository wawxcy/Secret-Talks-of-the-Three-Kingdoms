import assert from 'node:assert/strict';
import crypto from 'node:crypto';
process.stdout.write('Ready for private Site verification input (hidden).\n');
if(process.stdin.isTTY)process.stdin.setRawMode(true);
let input='';
const config=await new Promise((resolve,reject)=>{process.stdin.setEncoding('utf8');process.stdin.on('data',chunk=>{input+=chunk;if(/[\r\n]/.test(input)){process.stdin.pause();try{resolve(JSON.parse(input.trim()));}catch(e){reject(e);}}});});
if(process.stdin.isTTY)process.stdin.setRawMode(false);
const origin=new URL(config.url).origin;
async function call(route,method='GET',data,token){
  const response=await fetch(origin+route,{method,redirect:'manual',signal:AbortSignal.timeout(30000),headers:{'Content-Type':'application/json','OAI-Sites-Authorization':'Bearer '+config.serviceToken,...(token?{Authorization:'Bearer '+token}:{})},...(data?{body:JSON.stringify({...data,requestId:data.requestId||crypto.randomUUID()})}:{})});
  if(response.status>=300&&response.status<400)throw Error('Site returned a redirect instead of the game API');
  const text=await response.text();let body;try{body=JSON.parse(text);}catch{throw Error('Site API did not return JSON; HTTP '+response.status);}
  return {status:response.status,data:body};
}
function step({gameNo, day, phase, stepId}) {
  return {gameNo, day, phase, stepId};
}

async function verify() {
  const info = await call('/api/info');
  if (info.data?.paused) {
    console.log('SKIP: cloud service is paused. No room created.');
    return;
  }
  assert.equal(info.status, 200);
  assert.equal(info.data.remote, true);
  assert.match(info.data.version, /^0\.5\.\d+$/);
  console.log(`PASS: V${info.data.version} cloud API is available through owner-private access.`);

  const created = await call('/api/rooms', 'POST', {hostName: '公网接口验证'});
  assert.equal(created.status, 201);
  const host = created.data, route = '/api/rooms/' + host.code;
  async function read(seat) {
    const result = await call(route, 'GET', null, seat.token);
    assert.equal(result.status, 200);
    return result.data;
  }
  let h = await read(host);
  async function act(seat, data) {
    const result = await call(route + '/action', 'POST', {expected: step(h), ...data}, seat.token);
    assert.equal(result.status, 200, `${data.type} failed with HTTP ${result.status}`);
    return result.data;
  }

  assert.equal((await call(route)).status, 401);
  assert.equal((await call(route + '/join', 'POST', {name: '缺少邀请'})).status, 403);
  const joined = await Promise.all(Array.from({length: 8}, (_, i) =>
    call(route + '/join', 'POST', {name: '验证席位' + (i + 1), inviteKey: h.inviteKey})));
  assert(joined.every(r => r.status === 201), 'Concurrent cloud join failed: ' + joined.map(r => r.status).join(','));
  const seats = joined.map(r => r.data);
  const livingSeats = () => seats.filter(s => h.players.some(p => p.id === s.playerId && p.alive));
  h = await read(host);
  assert.equal(h.players.length, 8);
  await Promise.all(seats.map(s => act(s, {type: 'ready', ready: true})));
  h = await read(host);
  assert(h.players.every(p => p.ready));

  // Replay the original request, including the lobby step, after the server has dealt identities.
  const start = {type: 'start', expected: step(h), requestId: crypto.randomUUID()};
  const first = await act(host, start);
  h = await act(host, start);
  assert.equal(h.version, first.version);
  assert.equal(h.stepId, first.stepId);
  assert.equal(h.phase, 'reading');
  assert.equal(h.day, 0);
  assert.equal(h.duration, 0);
  const player = await read(seats[0]);
  assert.equal(player.host, null);
  assert.equal(player.you.id, seats[0].playerId);
  assert(player.players.every(p => p.faction === null));
  assert(!JSON.stringify(player).includes(host.token));
  console.log('PASS: eight simultaneous joins, invitation checks, readiness, private identities and idempotent start.');

  let rounds = 0;
  while (h.phase !== 'ended' && rounds < 5) {
    h = await act(host, {type: 'next'});
    assert.equal(h.phase, 'night');
    assert.equal(h.day, ++rounds);
    const spy = h.players.find(p => p.alive && p.faction === 'spy');
    const allies = h.players.filter(p => p.alive && p.faction === 'ally');
    const victim = allies.find(p => p.heroId !== 'liu') || allies[0];
    const executor = seats.find(s => s.playerId === spy.id);
    const revision = h.host.night.attackRevision;
    await act(executor, {type: 'attack', attackTarget: victim.id, executor: spy.id, expectedAttackRevision: revision});
    await Promise.all(livingSeats().map(s => act(s, {type: 'night', useSkill: false})));
    h = await read(host);
    assert.equal(h.host.night.attack.target, victim.id);
    assert.equal(h.host.night.attack.executor, spy.id);
    assert.equal(h.host.night.attackRevision, revision + 1);
    assert(h.players.every(p => !p.alive || p.ready));

    h = await act(host, {type: 'next'});
    assert.equal(h.phase, 'discussion');
    assert.equal(h.players.find(p => p.id === victim.id).alive, false);
    h = await act(host, {type: 'next'});
    assert.equal(h.phase, 'voting');
    const voters = livingSeats();
    await Promise.all(voters.map(s => act(s, {type: 'vote', target: spy.id})));
    h = await act(host, {type: 'next'});
    if (h.phase === 'diaochan') h = await act(host, {type: 'skipSkill'});
    if (h.phase === 'rescue') h = await act(host, {type: 'skipSkill'});
    assert.equal(h.lastVote.executed, spy.id);
    assert.equal(h.lastVote.counts[spy.id], voters.length);
    assert.equal(h.voteHistory.length, rounds);
    assert.equal(h.voteHistory.at(-1).executed, spy.id);
    assert(['day_result', 'ended'].includes(h.phase));
  }
  assert.equal(h.phase, 'ended');
  assert.equal(h.winner, 'ally');
  console.log('PASS: complete eight-seat cloud match with separate team target, concurrent night actions, ballots and vote history.');
  console.log(JSON.stringify({room: host.code, rounds, winner: h.winner, origin}));
}
try {
  await verify();
} catch (error) {
  console.error('LIVE CHECK FAILED:', error.message);
  process.exitCode = 1;
}
