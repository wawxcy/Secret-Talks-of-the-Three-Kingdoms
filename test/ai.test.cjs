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
  // 0号内应亲自执行暗杀 6号吕布，同时取消关羽守护与张飞断喝的随机干扰
  delete r.night.skills[r.players[4].id];
  delete r.night.skills[r.players[5].id];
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
  // 曹操被多席点名时允许牺牲同伴。另设无压力的对照回合，检查正常掩护。
  const diao=r.players[7],cao=r.players[0];
  if(r.council.votes[diao.id]===cao.id){
    assert.equal(g.spyPlan(r,diao)?.mode,'sacrifice');
    assert.equal(r.council.review.find(t=>t.actor===diao.id).focus,cao.id);
  }
  r.council.speeches=[];r.declarations=[];r.council.votes={};
  assert.notEqual(g.spyPlan(r,diao)?.mode,'sacrifice');
  const human=r.players[0];
  // Re-enter the voting phase through the same action with a quiet table.
  r.phase='discussion';send(r,0,'fastForward');
  assert.notEqual(r.council.votes[diao.id],human.id);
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

test('V0.7 夜间四将私密消息携带结构化元数据，关羽不提前获知挡刀；智能演示席白天与自辩均发表推理发言', t => {
  const wait = clock(t);
  const r = g.createAutoRoom('练习玩家', true, true);
  send(r, 0, 'ready', {ready: true});
  r.players.forEach((p, i) => {
    p.heroId = g.HEROES[i].id;
    p.faction = (i === 0 || i === 7) ? 'spy' : 'ally';
  });
  send(r, 0, 'readCard');
  // 本用例要在刘备和诸葛亮间平票，排除吕布临时搦战改变候选名单。
  r.players[6].skillUsed=true;
  // 安排夜间四将各自行动：诸葛亮(2)观星(0,1)，司马懿(3)鹰视(0)，关羽(4)守义(6)，张飞(5)断喝(2)
  r.night.skills = {
    [r.players[2].id]: {targets: [r.players[0].id, r.players[1].id]},
    [r.players[3].id]: {targets: [r.players[0].id]},
    [r.players[4].id]: {targets: [r.players[6].id]},
    [r.players[5].id]: {targets: [r.players[2].id]}
  };
  for (const p of r.players) if (p.simulated) r.night.ready[p.id] = true;
  send(r, 0, 'attack', {attackTarget: r.players[6].id, executor: r.players[0].id, expectedAttackRevision: r.night.attackRevision});
  send(r, 0, 'night', {useSkill: false});
  wait(4000);
  assert.equal(g.tick(r), true);
  assert.equal(r.phase, 'discussion');
  // 核对结构化夜间情报元数据
  const zhugeMsg = r.players[2].messages[0];
  assert.deepEqual(zhugeMsg.meta, {hero: 'zhang', skill: '断喝阻断', blocked: true});
  const simaMsg = r.players[3].messages[0];
  assert.deepEqual(simaMsg.meta, {hero: 'sima', skill: '鹰视', targets: [r.players[0].id], acted: true});
  const guanMsg = r.players[4].messages[0];
  assert.deepEqual(guanMsg.meta, {hero: 'guan', skill: '守义', targets: [r.players[6].id]});
  assert.equal('saved' in guanMsg.meta, false, '关羽私密消息不应提前透露是否挡刀');
  const zhangMsg = r.players[5].messages[0];
  assert.deepEqual(zhangMsg.meta, {hero: 'zhang', skill: '断喝', targets: [r.players[2].id], blocked: true});
  // 核对智能演示席白天推理发言（2-3 条且含司马懿线索）
  const speeches = view(r, 0).council.speeches;
  assert.ok(speeches.length >= 2 && speeches.length <= 3, '白天应生成 2-3 条演示席发言');
  assert.ok(speeches.some(s => s.actor === r.players[3].id && s.kind === 'discussion' && s.text.includes('曹操')));
  // 制造平票进入自辩，验证演示席自动生成自辩发言
  r.players[7].skillUsed = true;
  send(r, 0, 'fastForward');
  r.players.forEach((p, i) => { if (p.alive) r.council.votes[p.id] = i < 4 ? r.players[1].id : r.players[2].id; });
  send(r, 0, 'vote', {target: r.players[1].id});
  wait(4000);
  g.tick(r);
  assert.equal(r.phase, 'defense');
  assert.ok(view(r, 0).council.speeches.some(s => s.kind === 'defense'));
});

test('新旧发言在所有玩家视角都去掉阵营提示和内部推断', () => {
  const r = g.createAutoRoom('练习玩家',true,true);
  send(r,0,'ready',{ready:true});
  send(r,0,'readCard');
  r.council.speeches = ['intel','bluff','deduce','discussion','defense'].map((kind,i)=>({
    id:String(i), actor:r.players[i+1].id, day:1, kind, text:'我的看法', target:r.players[0].id,
    source:'sima', stance:1, faction:'spy'
  }));
  for (let i=0;i<8;i++) {
    const speeches = view(r,i).council.speeches;
    assert.deepEqual(speeches.map(s=>s.kind),['discussion','discussion','discussion','discussion','defense']);
    for (const s of speeches) assert.deepEqual(Object.keys(s).sort(),['actor','day','id','kind','target','text']);
  }
});

test('内应也能报鹰视，追问按存活席限次，同桌收到相同回应，点将限房主', t => {
  const wait=clock(t);
  const r=g.createAutoRoom('甲',false,true);
  g.addPlayer(r,'乙');
  send(r,0,'fillBots');
  for(const i of [0,1]) send(r,i,'ready',{ready:true});
  r.players.forEach((p,i)=>{
    p.heroId=g.HEROES[i].id;
    p.faction=[0,3].includes(i)?'spy':'ally';
  });
  for(const i of [0,1]) send(r,i,'readCard');
  const [cao,liu,,sima,,,lv] = r.players;
  r.night.skills={[sima.id]:{targets:[cao.id]}};
  send(r,0,'attack',{attackTarget:lv.id,executor:cao.id,expectedAttackRevision:r.night.attackRevision});
  for(const i of [0,1]) send(r,i,'night',{useSkill:false});
  wait(6000);
  g.tick(r);
  const claim=view(r,1).council.speeches.find(s=>s.actor===sima.id);
  assert.match(claim.text,/鹰视/);
  assert.equal(claim.kind,'discussion');
  assert.throws(()=>send(r,1,'floor',{playerId:liu.id}),{status:403});
  assert.throws(()=>send(r,0,'floor',{playerId:lv.id}),/存活/);
  send(r,0,'floor',{playerId:liu.id});
  assert.equal(view(r,1).council.floor,liu.id);
  const ask=()=>send(r,1,'question',{speechId:claim.id});
  ask();
  const reply=view(r,0).council.speeches.at(-1);
  assert.equal(reply.replyTo,claim.id);
  assert.equal(reply.askedBy,liu.id);
  assert.deepEqual(reply,view(r,1).council.speeches.at(-1));
  assert.throws(ask,/一次/);
  send(r,1,'question',{speechId:reply.id,move:'press'});
  const named=view(r,1).council.speeches.at(-1);
  assert.match(named.text,/投/);
  assert.ok(r.players.some(p=>p.id===named.target && p.alive));
  send(r,1,'question',{speechId:named.id,move:'doubt'});
  assert.equal(view(r,0).council.speeches.at(-1).move,'doubt');
  assert.throws(()=>send(r,1,'question',{speechId:claim.id,move:'support'}),/三次/);
  assert.throws(()=>send(r,0,'question',{speechId:claim.id,move:'other'}),/方式/);
  assert.throws(()=>send(r,0,'question',{speechId:reply.id}),/本轮/);
  send(r,0,'fastForward');
  assert.throws(ask,/军议/);
  assert.equal(view(r,1).council.floor,null);
});
