'use strict';
// node test/simulate-ai.cjs [局数] [起始局号] [--debate]
const debate = process.argv.includes('--debate');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {compileFunction} = require('node:vm');
const crypto = require('node:crypto');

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

function play(index, stats) {
  let now = 1900000000000;
  const engine = {exports: {}}, roll = random(index ^ 0x907);
  const rng = {randomInt: random(index + 700), randomBytes: crypto.randomBytes};
  loadEngine(engine, name => name === 'node:crypto' ? rng : require(name), {now: () => now});
  const game = engine.exports;
  const room = game.createAutoRoom('练习玩家', true, true);
  const owner = room.players[0];
  const auth = p => game.authenticate(room, p.token);
  const act = (p, type, data = {}) => game.action(room, auth(p), {type, ...data});
  const view = () => game.serialize(room, auth(owner));
  const living = () => room.players.filter(p => p.alive);

  act(owner, 'ready', {ready: true});
  assert.equal(room.phase, 'reading');
  act(owner, 'readCard');
  assert.equal(room.phase, 'night');

  let steps = 0;
  while (room.phase !== 'ended' && ++steps < 80) {
    const v = view();
    assert.equal(v.smartBots, true);
    assert.equal(JSON.stringify(v).includes('botMemory'), false);
    if (room.phase === 'night') {
      if (owner.alive) {
        if (v.you.faction === 'spy' && !v.you.attack) {
          const allies = living().filter(p => p.faction === 'ally');
          act(owner, 'attack', {
            attackTarget: allies[roll(allies.length)].id,
            executor: owner.id,
            expectedAttackRevision: v.you.attackRevision
          });
        }
        act(owner, 'night', {useSkill: false});
      }
      now += (view().duration + 1) * 1000;
      assert.equal(game.tick(room), true);
      if (room.phase === 'discussion') {
        for (const s of view().council.speeches) {
          assert.equal(s.kind, 'discussion');
          const keys=['actor','day','id','kind','target','text'];
          const proposal=view().council.pacts.find(p=>p.id===s.id||p.id===s.respondsTo);
          if(proposal?.id===s.id){assert.equal(s.intent,'pact');assert.equal(s.actor,proposal.actor);keys.push('intent')}
          else if(proposal){assert.equal(s.actor,proposal.peer);keys.push('respondsTo')}
          assert.deepEqual(Object.keys(s).sort(),keys.sort());
          stats.speech[room.players.find(p => p.id === s.actor).faction]++;
        }
        if (room.council.doubleVoter) stats.doubleVotes++;
        if (room.council.duel) stats.duels++;
      }
    } else if (room.phase === 'discussion') {
      if (debate && owner.alive) {
        let speech = v.council.speeches[0];
        assert.ok(speech, '存活玩家应有可追问的发言');
        for (const move of ['ask', 'press', (index + room.day) % 2 ? 'support' : 'doubt']) {
          act(owner, 'question', {speechId: speech.id, move});
          const reply = view().council.speeches.at(-1);
          assert.equal(reply.move, move);
          assert.equal(reply.replyTo, speech.id);
          assert.equal(reply.askedBy, owner.id);
          assert.equal(reply.actor, speech.actor);
          assert.ok(reply.text);
          speech = reply;
          stats.replies++;
        }
      }
      act(owner, 'fastForward');
    } else if (room.phase === 'voting' || room.phase === 'revote') {
      if (owner.alive) {
        const opts = room.phase === 'revote' ? room.council.tied : room.council.duel || living().map(p => p.id);
        act(owner, 'vote', {target: opts[roll(opts.length)]});
      }
      now += (view().duration + 1) * 1000;
      assert.equal(game.tick(room), true);
    } else if (room.phase === 'diaochan' || room.phase === 'rescue') {
      if (owner.alive && ((room.phase === 'diaochan' && owner.heroId === 'diao') || (room.phase === 'rescue' && owner.heroId === 'liu'))) {
        act(owner, 'skipSkill');
      } else {
        now += (view().duration + 1) * 1000;
        assert.equal(game.tick(room), true);
      }
    } else {
      now += (view().duration + 1) * 1000;
      assert.equal(game.tick(room), true);
    }
  }
  assert.equal(room.phase, 'ended', `第 ${index} 局未能正常结束`);
  const endView = view();
  stats[room.winner]++;
  stats.nights += room.day;
  stats.nightSkills += endView.recap.nights.reduce((sum, n) => sum + n.skills.length, 0);
  stats.declarations += room.declarations.length;
  stats.diaochan += endView.voteHistory.filter(v => v.diaochan).length;
  stats.rescues += endView.voteHistory.filter(v => v.saved).length;
  stats.revotes += endView.voteHistory.filter(v => v.revote).length;

  // 验证终局原席重开，清空 botMemory 并保留 smartBots 配置
  act(owner, 'reset');
  assert.equal(room.phase, 'lobby');
  assert.deepEqual(room.botMemory, {});
  assert.equal(room.smartBots, true);
  act(owner, 'ready', {ready: true});
  act(owner, 'readCard');
  assert.equal(room.phase, 'night');
  assert.equal(room.gameNo, 2);
}

const total = Number(process.argv[2] || 100);
const start = Number(process.argv[3] || 1);
const stats = {speech:{ally:0,spy:0}, ally: 0, spy: 0, nights: 0, nightSkills: 0, declarations: 0, doubleVotes: 0, duels: 0, diaochan: 0, rescues: 0, revotes: 0};
stats.replies = 0;
for (let i = start; i < start + total; i++) play(i, stats);
if (debate) {
  assert.ok(stats.replies > 0 && stats.replies % 3 === 0);
  console.log('连续三轮问答共收到回应', stats.replies, '次');
}
assert.ok(stats.speech.ally && stats.speech.spy, '双方都应参与军议');
console.log('公开军议发言（终局按实际阵营统计）', stats.speech);
assert.ok(stats.nightSkills > 100, '智能演示席应频繁发动夜间技能');
assert.ok(stats.declarations > 50, '智能演示席应主动立军令状');
assert.ok(stats.doubleVotes > 5 && stats.duels > 5 && stats.diaochan > 5, '智能演示席应覆盖挟令、搦战与离间');
console.log(
  `智能推理演示席模拟 ${total} 局并原席重开通过（${start}–${start + total - 1}）｜` +
  `盟军胜 ${stats.ally}，内应胜 ${stats.spy}，共 ${stats.nights} 夜，夜技 ${stats.nightSkills} 次，` +
  `挟令 ${stats.doubleVotes} 次，搦战 ${stats.duels} 次，离间 ${stats.diaochan} 次，替死 ${stats.rescues} 次，加投 ${stats.revotes} 次，军令状 ${stats.declarations} 份`
);
