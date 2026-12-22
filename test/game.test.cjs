'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const g = require('../game.cjs');
const host = {host: true, player: null};
const by = (room, hero) => room.players.find(player => player.heroId === hero);
const actor = player => ({host: false, player});
const hostAction = (room, type) => g.action(room, host, {type});
const advance = room => hostAction(room, 'next');
const hostView = room => g.serialize(room, host);
function lobby() {
  const room = g.createRoom();
  room.code = 'ABC234';
  for (let i = 0; i < 8; i++) g.addPlayer(room, `玩家${i + 1}`);
  return room;
}
function prepare(room) {
  for (const player of room.players) g.action(room, actor(player), {type:'ready', ready:true});
}
function room() {
  const game = lobby();
  prepare(game);
  g.start(game);
  advance(game);
  game.players.forEach((p, i) => {
    p.heroId = g.HEROES[i].id;
    p.faction = [0, 7].includes(i) ? 'spy' : 'ally';
  });
  return game;
}
function attack(room, target = 'zhuge', executor = 'cao') {
  g.action(room, actor(by(room, executor)), {
    type: 'attack', attackTarget: by(room, target).id, executor: by(room, executor).id,
    expectedAttackRevision: room.night.attackRevision ?? 0
  });
}
function votePhase(room) {
  room.phase = 'voting';
  room.players.forEach(p => { room.council.votes[p.id] = null; });
}
function intent(room, type) {
  const {gameNo, day, phase, stepId} = hostView(room);
  return {type, requestId: randomUUID(), expected: {gameNo, day, phase, stepId}};
}
function legacyRoom() {
  const game = room();
  delete game.rulesVersion;
  delete game.voteHistory;
  delete game.night.attackRevision;
  delete game.stepId;
  delete game.durations.defense;
  delete game.durations.revote;
  return game;
}

test('全员亲自准备后独立发放八将与六盟军两内应，读牌不计入首夜', () => {
  const game = lobby();
  const first = game.players[0];
  assert.throws(() => g.start(game), /准备/);
  assert.throws(() => g.action(game, host, {type: 'ready', actAs: first.id, ready: true}), /本人/);
  prepare(game);
  g.action(game, actor(first), {type: 'ready', ready: false});
  assert.equal(hostView(game).players.filter(p => p.ready).length, 7);
  assert.throws(() => g.start(game), /准备/);
  g.action(game, actor(first), {type: 'ready', ready: true});
  g.start(game);
  assert.equal(new Set(game.players.map(p => p.heroId)).size, 8);
  assert.equal(game.players.filter(p => p.faction === 'spy').length, 2);
  assert.equal(game.phase, 'reading');
  assert.equal(hostView(game).duration, 0);
  assert.throws(() => g.submitNight(game, first, {}));
  advance(game);
  assert.equal(game.day, 1);
  assert.equal(game.phase, 'night');
  assert.equal(hostView(game).duration, 45);
  assert.equal(hostView(game).players.filter(p => p.ready).length, 0);
});
test('玩家视图不暴露其他生者阵营、凭证与夜间技能',()=>{const r=room(),p=by(r,'liu');g.castSkill(r,by(r,'zhuge'),[p.id,by(r,'guan').id]);attack(r);const view=g.serialize(r,{host:false,player:p});assert(view.players.every(p=>p.faction===null));assert.equal(view.host,null);assert(!JSON.stringify(view).includes(r.hostToken));for(const x of r.players)assert(!JSON.stringify(view).includes(x.token));assert.equal(view.you.attack,null);assert(!('night' in view));});
test('内应只得到同伴与团队暗杀，不得到他人技能',()=>{const r=room();attack(r);const v=g.serialize(r,{host:false,player:by(r,'cao')});assert.deepEqual(v.you.wolfTeam,[by(r,'cao').id,by(r,'diao').id]);assert(v.you.attack);assert.equal(v.players.find(p=>p.id===by(r,'diao').id).faction,null);});
test('张飞打断诸葛亮，技能消耗；司马懿仍看到其提交过行动',()=>{const r=room();g.castSkill(r,by(r,'zhuge'),[by(r,'cao').id,by(r,'liu').id]);g.castSkill(r,by(r,'zhang'),[by(r,'zhuge').id]);g.castSkill(r,by(r,'sima'),[by(r,'zhuge').id]);attack(r,'guan');g.resolveNight(r);assert(by(r,'zhuge').skillUsed);assert.match(by(r,'zhuge').messages[0].text,/阻断/);assert.match(by(r,'sima').messages[0].text,/有行动/);assert(!by(r,'guan').alive);});
test('观星返回相同与不同阵营，禁止选自己',()=>{const r=room(),p=by(r,'zhuge');assert.throws(()=>g.castSkill(r,p,[p.id,by(r,'liu').id]));g.castSkill(r,p,[by(r,'cao').id,by(r,'diao').id]);attack(r,'liu');g.resolveNight(r);assert.match(p.messages[0].text,/阵营相同/);});
test('鹰视发现暗杀执行者，而非所有内应',()=>{const r=room();g.castSkill(r,by(r,'sima'),[by(r,'cao').id]);attack(r,'liu');g.resolveNight(r);assert.match(by(r,'sima').messages[0].text,/有行动/);const r2=room();g.castSkill(r2,by(r2,'sima'),[by(r2,'diao').id]);attack(r2,'liu');g.resolveNight(r2);assert.match(by(r2,'sima').messages[0].text,/没有行动/);});
test('关羽可自守，守护阻止暗杀',()=>{const r=room(),p=by(r,'guan');g.castSkill(r,p,[p.id]);attack(r,'guan');g.resolveNight(r);assert(p.alive);assert.match(r.logs.at(-1).text,/无人阵亡/);});
test('张飞打断守义时，暗杀正常结算',()=>{const r=room();g.castSkill(r,by(r,'guan'),[by(r,'liu').id]);g.castSkill(r,by(r,'zhang'),[by(r,'guan').id]);attack(r,'liu');g.resolveNight(r);assert(!by(r,'liu').alive);assert(by(r,'guan').skillUsed);});
test('当夜阵亡者已提交的技能照常结算',()=>{const r=room();g.castSkill(r,by(r,'zhuge'),[by(r,'cao').id,by(r,'liu').id]);attack(r,'zhuge');g.resolveNight(r);assert(!by(r,'zhuge').alive);assert.match(by(r,'zhuge').messages[0].text,/阵营不同/);});
test('尚未提交暗杀时阻止夜间结算',()=>{const r=room();assert.throws(()=>g.resolveNight(r),/尚未选择/);assert.equal(r.phase,'night');});
test('修改夜间行动不会提前消耗技能，可撤回',()=>{const r=room(),p=by(r,'guan');g.submitNight(r,p,{useSkill:true,targets:[p.id]});assert(!p.skillUsed);g.submitNight(r,p,{useSkill:false});assert(!r.night.skills[p.id]);assert(r.night.ready[p.id]);});
test('旧局：曹操双票与貂蝉交换同时生效，权重留在曹操身上',()=>{const r=legacyRoom();r.phase='discussion';g.castSkill(r,by(r,'cao'),[]);votePhase(r);g.vote(r,by(r,'cao'),by(r,'zhuge').id);g.vote(r,by(r,'guan'),by(r,'lv').id);g.lockVotes(r);assert.equal(r.phase,'diaochan');g.castSkill(r,by(r,'diao'),[by(r,'cao').id,by(r,'guan').id]);assert.equal(r.lastVote.counts[by(r,'lv').id],2);assert.equal(r.lastVote.counts[by(r,'zhuge').id],1);const b=r.lastVote.ballots.find(b=>b.voter===by(r,'cao').id);assert.equal(b.weight,2);assert.equal(b.originalTarget,by(r,'zhuge').id);assert.equal(b.finalTarget,by(r,'lv').id);assert.equal(r.phase,'rescue');});
test('吕布限定候选，仍允许弃票与自投',()=>{const r=room();r.phase='discussion';g.castSkill(r,by(r,'lv'),[by(r,'cao').id]);votePhase(r);assert.throws(()=>g.vote(r,by(r,'liu'),by(r,'guan').id),/搦战/);g.vote(r,by(r,'lv'),by(r,'lv').id);g.vote(r,by(r,'cao'),null);});
test('刘备替死前候选阵营对玩家隐藏，替死后只亮刘备',()=>{const r=room();votePhase(r);g.vote(r,by(r,'cao'),by(r,'lv').id);g.lockVotes(r);g.action(r,host,{type:'skipSkill'});assert.equal(r.phase,'rescue');assert.equal(g.serialize(r,{host:false,player:by(r,'guan')}).players.find(p=>p.id===by(r,'lv').id).faction,null);g.castSkill(r,by(r,'liu'),[]);assert(!by(r,'liu').alive);assert(by(r,'lv').alive);assert.equal(r.lastVote.saved,by(r,'lv').id);assert.equal(r.phase,'day_result');});
test('刘备本人被放逐时不打开替死窗口',()=>{const r=room();votePhase(r);g.vote(r,by(r,'cao'),by(r,'liu').id);g.lockVotes(r);g.action(r,host,{type:'skipSkill'});assert.equal(r.phase,'day_result');assert(!by(r,'liu').alive);});
test('旧局：平票与全员弃票都无人出局',()=>{for(const tie of [false,true]){const r=legacyRoom();votePhase(r);if(tie){g.vote(r,by(r,'cao'),by(r,'liu').id);g.vote(r,by(r,'guan'),by(r,'lv').id);}g.lockVotes(r);g.action(r,host,{type:'skipSkill'});assert.equal(r.phase,'day_result');assert.equal(r.lastVote.candidate,null);assert.equal(r.players.filter(p=>p.alive).length,8);}});
test('选票缺失需要主持人明确强制结算',()=>{const r=room();r.phase='voting';assert.throws(()=>g.lockVotes(r),/未提交/);g.lockVotes(r,true);assert.equal(Object.keys(r.council.votes).length,8);});
test('普通玩家不能推进阶段、代操作或查看主持信息',()=>{const r=room(),auth={host:false,player:by(r,'liu')};assert.throws(()=>g.action(r,auth,{type:'next'}),/主持人/);assert.throws(()=>g.action(r,auth,{type:'vote',actAs:by(r,'cao').id}),/主持人/);assert.throws(()=>g.authenticate(r,'wrong'),/凭证/);});
test('内应不能暗杀同伴，盟军不能提交暗杀',()=>{const r=room();assert.throws(()=>g.submitAttack(r,by(r,'cao'),{attackTarget:by(r,'diao').id,executor:by(r,'cao').id}),/盟军/);assert.throws(()=>g.submitAttack(r,by(r,'liu'),{attackTarget:by(r,'guan').id,executor:by(r,'cao').id}),/内应/);});
test('内应全灭与人数相等分别正确判断胜负',()=>{const r=room();r.players.filter(p=>p.faction==='spy').forEach(p=>p.alive=false);g.checkWinner(r);assert.equal(r.winner,'ally');assert.equal(r.phase,'ended');const s=room();s.players.filter(p=>p.faction==='ally').slice(0,4).forEach(p=>p.alive=false);g.checkWinner(s);assert.equal(s.winner,'spy');});
test('主持撤销结算恢复阵亡者、行动和未消耗技能',()=>{const r=room();g.castSkill(r,by(r,'zhuge'),[by(r,'cao').id,by(r,'liu').id]);attack(r);g.resolveNight(r);assert(!by(r,'zhuge').alive);g.action(r,host,{type:'undo'});assert.equal(r.phase,'night');assert(by(r,'zhuge').alive);assert(!by(r,'zhuge').skillUsed);assert(r.night.skills[by(r,'zhuge').id]);});
test('新一夜清空临时加票、搦战和行动，保留技能消耗',()=>{const r=room();r.phase='discussion';g.castSkill(r,by(r,'cao'),[]);g.castSkill(r,by(r,'lv'),[by(r,'liu').id]);r.phase='day_result';g.action(r,host,{type:'next'});assert.equal(r.day,2);assert.equal(r.council.doubleVoter,null);assert.equal(r.council.duel,null);assert.deepEqual(r.night.skills,{});assert(by(r,'cao').skillUsed);});
test('八人完整流程可推进到胜负，并保留席位重开',()=>{const r=room();let rounds=0;while(r.phase!=='ended'&&rounds++<8){const spies=r.players.filter(p=>p.alive&&p.faction==='spy'),allies=r.players.filter(p=>p.alive&&p.faction==='ally');r.night.attack={target:allies[0].id,executor:spies[0].id};r.players.forEach(p=>r.night.ready[p.id]=true);g.action(r,host,{type:'next'});if(r.phase==='ended')break;g.action(r,host,{type:'next'});const target=r.players.find(p=>p.alive&&p.faction==='spy');for(const p of r.players.filter(p=>p.alive))g.vote(r,p,target.id);g.action(r,host,{type:'next'});if(r.phase==='diaochan')g.action(r,host,{type:'skipSkill'});if(r.phase==='rescue')g.action(r,host,{type:'skipSkill'});if(r.phase==='day_result')g.action(r,host,{type:'next'});}assert.equal(r.winner,'ally');const tokens=r.players.map(p=>p.token);g.action(r,host,{type:'reset'});assert.equal(r.phase,'lobby');assert.deepEqual(r.players.map(p=>p.token),tokens);assert(r.players.every(p=>!p.faction&&!p.heroId&&!p.skillUsed));assert(!hostView(r).players.some(p=>p.ready));prepare(r);g.action(r,host,{type:'start'});assert.equal(r.gameNo,2);});

test('个人行动与团队目标分别确认，内应能看到同伴的修改，过期编辑会被拒绝', () => {
  const game = room();
  const caocao = by(game, 'cao');
  const diao = by(game, 'diao');
  const first = by(game, 'guan');
  const second = by(game, 'lv');
  attack(game, 'guan');
  const view = g.serialize(game, actor(diao));
  assert.equal(view.you.attack.target, first.id);
  assert.equal(view.you.attackRevision, 1);
  assert(!view.players.some(p => p.ready));
  const allyView = g.serialize(game, actor(second)).you;
  assert.equal(allyView.attack, null);
  assert.equal(allyView.attackRevision, null);
  const stale = {type: 'attack', executor: caocao.id, attackTarget: first.id, expectedAttackRevision: 1};
  attack(game, 'lv', 'diao');
  g.action(game, actor(caocao), {type:'night', useSkill:false});
  assert.throws(() => g.action(game, actor(caocao), stale), {status: 409});
  assert.throws(() => g.action(game, actor(caocao), {...stale, type:'night'}), /单独/);
  assert.equal(hostView(game).host.night.attack.target, second.id);
  assert.equal(hostView(game).host.night.attackRevision, 2);
  assert.equal(hostView(game).players.filter(p => p.ready).length, 1);
});

test('断喝只反馈武将技能是否被打断，不揭示团队执行者', () => {
  const game = room();
  g.castSkill(game, by(game,'zhang'), [by(game,'cao').id]);
  attack(game);
  g.resolveNight(game);
  const miss = by(game, 'zhang').messages[0].text;
  assert.match(miss, /没有提交武将技能/);
  assert.doesNotMatch(miss, /执行者|内应/);
  assert.equal(by(game, 'zhuge').alive, false);
  const second = room();
  const guan = by(second, 'guan');
  g.castSkill(second, guan, [guan.id]);
  g.castSkill(second, by(second, 'zhang'), [guan.id]);
  attack(second, 'guan');
  g.resolveNight(second);
  assert.match(by(second, 'zhang').messages[0].text, /已阻断/);
});

test('七人首投 4 比 3 → 离间减票 → 按座次自辩 → 加投 → 替死，重进和撤销可还原完整票簿', () => {
  let game = room();
  attack(game, 'sima');
  for (const player of game.players) g.submitNight(game, player, {useSkill: false});
  advance(game);
  const guan = by(game, 'guan').id;
  const lv = by(game, 'lv').id;
  const liu = by(game, 'liu').id;
  const cao = by(game, 'cao').id;
  const diao = by(game, 'diao');
  g.castSkill(game, by(game, 'lv'), [guan]);
  g.castSkill(game, by(game, 'cao'));
  advance(game);
  const ballots = [guan, guan, guan, lv, lv, lv, null];
  game.players.filter(p => p.alive).forEach((p, index) => g.vote(game, p, ballots[index]));
  advance(game);
  assert.equal(game.phase, 'diaochan');
  const locked = g.serialize(game, actor(diao));
  assert.deepEqual(locked.voteHistory, []);
  assert.equal(locked.lastVote, null);
  assert.throws(() => g.castSkill(game, diao, [diao.id, cao]), /自己/);
  assert.throws(() => g.castSkill(game, diao, [cao, cao]), /重复/);
  g.castSkill(game, diao, [cao, liu]);
  assert.equal(game.phase, 'defense');
  assert.deepEqual(game.lastVote.counts, {[guan]: 3, [lv]: 3});
  assert.equal(game.lastVote.ballots.find(b => b.voter === cao).weight, 2);
  assert.deepEqual(game.lastVote.diaochan, {targets: [cao, liu], hit: true, target: guan});
  assert.deepEqual(hostView(game).council.tied, [guan, lv]);
  assert.equal(hostView(game).council.speaker, guan);
  assert.equal(hostView(game).duration, 20);
  assert.throws(() => g.vote(game, by(game, 'cao'), lv));
  const firstSpeech = intent(game, 'next');
  g.withReceipt(game, host, firstSpeech);
  assert.equal(hostView(game).council.speaker, lv);
  assert.throws(() => g.withReceipt(game, host, {...firstSpeech, requestId: randomUUID()}), {status:409});
  advance(game);
  assert.equal(game.phase, 'revote');
  assert.equal(hostView(game).duration, 35);
  assert.equal(hostView(game).council.speaker, null);
  assert(!hostView(game).players.some(p => p.voted));
  assert.throws(() => g.vote(game, by(game, 'cao'), liu), /并列/);
  assert.throws(() => g.lockVotes(game), /未提交/);
  game.players.filter(p => p.alive).forEach((p,i) => g.vote(game,p,i < 4 ? lv : guan));
  game = JSON.parse(JSON.stringify(game));
  advance(game);
  assert.equal(game.phase, 'rescue');
  assert.equal(game.lastVote.candidate, lv);
  assert.deepEqual(game.lastVote.revote.counts, {[lv]:4,[guan]:3});
  assert(game.lastVote.revote.ballots.every(b => b.weight === 1));
  game = JSON.parse(JSON.stringify(game));
  g.castSkill(game, by(game, 'liu'));
  assert.equal(game.phase, 'day_result');
  const history = g.serialize(game, actor(by(game, 'guan'))).voteHistory;
  assert.equal(history.length, 1);
  assert.equal(history[0].saved, lv);
  assert.equal(history[0].executed, liu);
  assert.equal(history[0].revote.ballots.length, 7);
  hostAction(game, 'undo');
  assert.equal(game.phase, 'rescue');
  assert.equal(hostView(game).voteHistory[0].saved, null);
  assert.equal(hostView(game).voteHistory[0].executed, null);
  assert.equal(by(game, 'liu').alive, true);
  hostAction(game, 'undo');
  assert.equal(game.phase, 'revote');
  assert.equal(hostView(game).voteHistory[0].revote, null);
  advance(game);
  g.castSkill(game, by(game, 'liu'));
  advance(game);
  assert.equal(game.day, 2);
  attack(game, 'zhuge');
  g.action(game, host, {type: 'next', force: true});
  advance(game);
  g.action(game, host, {type: 'next', force: true});
  assert.equal(game.phase, 'day_result');
  advance(game);
  assert.equal(game.day, 3);
  assert.equal(hostView(game).voteHistory.length, 2);
  assert.deepEqual(hostView(game).voteHistory[0], history[0]);
  assert.equal(hostView(game).voteHistory[1].day, 2);
  hostAction(game, 'reset');
  assert.deepEqual(hostView(game).voteHistory, []);
});

test('全弃票不加投，离间未命中消耗次数，跳过可保留', () => {
  for (const outcome of ['abstain', 'mismatch', 'skip']) {
    const game = room();
    votePhase(game);
    const diao = by(game, 'diao');
    const first = by(game, 'cao');
    const second = by(game, 'liu');
    if (outcome === 'mismatch') g.vote(game, first, second.id);
    g.lockVotes(game);
    if (outcome === 'skip') hostAction(game, 'skipSkill');
    else g.castSkill(game, diao, [first.id, second.id]);
    assert.equal(game.phase, 'day_result');
    assert.equal(diao.skillUsed, outcome !== 'skip');
    assert.equal(game.lastVote.revote, null);
    if (outcome === 'skip') assert.equal(game.lastVote.diaochan, null);
    else assert.equal(game.lastVote.diaochan.hit, false);
  }
});

test('三人并列只加投一次，演示席遵循限制，再次平票或全弃则无人出局', () => {
  for (const secondTie of [true, false]) {
    const game = room();
    const tied = game.players.slice(0, 3);
    votePhase(game);
    for (const p of tied) g.vote(game, p, p.id);
    g.lockVotes(game);
    hostAction(game, 'skipSkill');
    for (const p of tied) {
      assert.equal(hostView(game).council.speaker, p.id);
      advance(game);
    }
    assert.equal(game.phase, 'revote');
    game.players[7].simulated = true;
    hostAction(game, 'demoAuto');
    assert(game.council.tied.includes(game.council.votes[game.players[7].id]));
    for (const p of game.players) g.vote(game, p, secondTie && tied.includes(p) ? p.id : null);
    advance(game);
    assert.equal(game.phase, 'day_result');
    assert.equal(game.lastVote.executed, null);
    assert.equal(game.lastVote.tie, secondTie);
    assert(game.players.every(p => p.alive));
  }
});

test('无版本存档可分开更新内应选择，重开改用新规则，撤销可恢复旧规则', () => {
  const game = legacyRoom();
  const oldView = hostView(game);
  assert.equal(oldView.rulesVersion, '0.2');
  assert.equal(oldView.stepId, hostView(JSON.parse(JSON.stringify(game))).stepId);
  assert.equal(oldView.heroes.find(h => h.id === 'diao').type, 'two');
  attack(game);
  attack(game, 'guan', 'diao');
  assert.equal(game.night.attack.target, by(game, 'guan').id);
  assert.equal(game.night.attackRevision, 2);
  hostAction(game, 'reset');
  assert.equal(hostView(game).rulesVersion, '0.4');
  hostAction(game, 'undo');
  assert.equal(hostView(game).rulesVersion, '0.2');
  hostAction(game, 'reset');
  prepare(game);
  hostAction(game, 'start');
  assert.equal(game.phase, 'reading');
  assert.equal(hostView(game).rulesVersion, '0.4');
  assert.equal(hostView(game).heroes.find(h => h.id === 'diao').type, 'twoOthers');
});

test('重开换人后不能撤销恢复原席，旧存档中的异席快照也不能覆盖新人', () => {
  const game = room();
  const removed = game.players[2];
  hostAction(game, 'reset');
  const previous = game.history.at(-1);
  assert(hostView(game).host.canUndo);
  g.action(game, host, {type: 'kick', playerId: removed.id});
  assert.equal(hostView(game).host.canUndo, false);
  const newcomer = g.addPlayer(game, '新人');
  assert.throws(() => hostAction(game, 'undo'), /暂无可撤销/);
  game.history.push(previous);
  assert.equal(hostView(game).host.canUndo, false);
  assert.throws(() => hostAction(game, 'undo'), /暂无可撤销/);
  assert.throws(() => g.authenticate(game, removed.token), {status: 401});
  assert.equal(g.authenticate(game, newcomer.token).player.id, newcomer.id);
  assert.equal(game.phase, 'lobby');
  assert.deepEqual(game.players.map(p => p.seat), [1, 2, 3, 4, 5, 6, 7, 8]);
});

test('撤回发牌后玩家取消准备，主持人不能再撤销到旧局或跳过准备重发', () => {
  const game = room();
  hostAction(game, 'reset');
  prepare(game);
  hostAction(game, 'start');
  hostAction(game, 'undo');
  assert.equal(game.phase, 'lobby');
  assert(hostView(game).players.every(p => p.ready));
  const player = game.players[0];
  g.action(game, actor(player), {type: 'ready', ready: false});
  assert.equal(hostView(game).host.canUndo, false);
  assert.throws(() => hostAction(game, 'undo'), /暂无可撤销/);
  assert.throws(() => hostAction(game, 'start'), /准备/);
  g.action(game, actor(player), {type: 'ready', ready: true});
  hostAction(game, 'start');
  assert.equal(game.phase, 'reading');
});

test('演示席自动准备，重复请求不跨阶段，撤销后旧请求与旧快照不能恢复传输元数据', () => {
  const game = g.createRoom();
  hostAction(game, 'demoFill');
  assert(hostView(game).players.every(p => p.ready));
  hostAction(game, 'start');
  const read = intent(game, 'next');
  g.withReceipt(game, host, read);
  hostAction(game, 'demoAuto');
  const advanceNight = intent(game, 'next');
  g.withReceipt(game, host, advanceNight);
  assert.equal(game.phase, 'discussion');
  assert.deepEqual(g.withReceipt(game, host, advanceNight), {skip: true});
  assert.equal(game.phase, 'discussion');
  assert.throws(() => g.withReceipt(game, host, {...advanceNight, requestId: randomUUID()}), {status: 409});
  const snapshot = game.history.at(-1);
  snapshot.receipts = {};
  snapshot.createReceipt = 'old';
  snapshot.joinReceipts = {};
  game.createReceipt = 'current';
  game.joinReceipts = {first: game.players[0].id};
  hostAction(game, 'undo');
  assert.equal(game.phase, 'night');
  assert.equal(game.createReceipt, 'current');
  assert.equal(game.joinReceipts.first, game.players[0].id);
  assert.deepEqual(g.withReceipt(game, host, advanceNight), {skip: true});
  assert.throws(() => g.withReceipt(game, host, {...advanceNight, requestId: randomUUID()}), {status:409});
  assert.throws(() => g.withReceipt(game, host, {type:'next',requestId:randomUUID()}), {status:409});
  hostAction(game, 'reset');
  assert(hostView(game).players.every(p => p.ready));
});

test('搦战演示仅允许主持人在八席均为演示玩家的大厅发起', () => {
  const game = g.createRoom();
  assert.throws(() => hostAction(game, 'demoDuel'), /八个演示席/);
  const real = g.addPlayer(game, '真人');
  g.action(game, actor(real), {type:'ready', ready:true});
  hostAction(game, 'demoFill');
  assert.throws(() => g.action(game, actor(real), {type:'demoDuel'}), {status:403});
  assert.throws(() => hostAction(game, 'demoDuel'), /八个演示席/);
  assert.equal(game.phase, 'lobby');
  assert.equal(game.gameNo, 0);
  g.action(game, host, {type:'kick', playerId:real.id});
  hostAction(game, 'demoFill');
  hostAction(game, 'start');
  assert.throws(() => hostAction(game, 'demoDuel'), /准备阶段/);
  assert.equal(game.phase, 'reading');
});

test('搦战演示首夜按正常规则出局一人，保留五将，重试后仍可一步撤回大厅', () => {
  const game = g.createRoom();
  hostAction(game, 'demoFill');
  const originalSeats = structuredClone(game.players);
  const request = intent(game, 'demoDuel');
  g.withReceipt(game, host, request);
  assert.equal(game.phase, 'discussion');
  assert.equal(game.day, 1);
  assert.equal(game.players.filter(p => p.alive).length, 7);
  for (const hero of ['lv','guan','liu','cao','diao']) {
    assert(by(game, hero).alive);
    assert(!by(game, hero).skillUsed);
  }
  assert.equal(game.council.duel, null);
  assert(hostView(game).players.every(p => p.ready));
  const fallen = game.players.find(p => !p.alive);
  assert.equal(fallen.faction, 'ally');
  assert.equal(game.nightHistory[0].target, fallen.id);
  assert.equal(game.players.find(p => p.id === game.nightHistory[0].executor).faction, 'spy');
  assert.deepEqual(g.withReceipt(game, host, request), {skip:true});
  hostAction(game, 'undo');
  assert.equal(game.phase, 'lobby');
  assert.deepEqual(game.players, originalSeats);
  assert.deepEqual(game.nightHistory, []);
  assert.deepEqual(g.withReceipt(game, host, request), {skip:true});
  assert.equal(game.phase, 'lobby');
});

test('搦战编号随公开对局恢复，改票与撤销投票阶段保留原编号，重新发动才换号', () => {
  let game = g.createRoom();
  hostAction(game, 'demoFill');
  hostAction(game, 'demoDuel');
  const lv = by(game, 'lv').id, guan = by(game, 'guan').id, cao = by(game, 'cao').id;
  const challenge = () => g.action(game, host, {type:'skill', actAs:lv, targets:[guan]});
  challenge();
  const first = hostView(game).council.duelId;
  assert(first);
  game = JSON.parse(JSON.stringify(game));
  assert.equal(g.serialize(game, actor(by(game, 'guan'))).council.duelId, first);
  advance(game);
  const vote = target => g.action(game, host, {type:'vote', actAs:cao, target});
  vote(lv);
  vote(guan);
  assert.throws(() => vote(cao), /搦战/);
  hostAction(game, 'demoAuto');
  assert.equal(game.council.votes[cao], guan);
  assert.equal(hostView(game).players.filter(p => p.voted).length, 7);
  assert.equal(hostView(game).council.duelId, first);
  hostAction(game, 'undo');
  assert.equal(hostView(game).council.duelId, first);
  hostAction(game, 'undo');
  assert.equal(hostView(game).council.duelId, null);
  challenge();
  const second = hostView(game).council.duelId;
  assert(second && second !== first);
  unanimous(game, null);
  advance(game);
  assert.equal(hostView(game).council.duelId, null);
});

function sign(game, hero, kind, target) {
  g.action(game, actor(by(game, hero)), {type: 'declare', kind, target: target ? by(game, target).id : null});
}
function settleNight(game, victim, executor) {
  attack(game, victim, executor);
  g.action(game, host, {type: 'next', force: true});
}
function unanimous(game, hero) {
  advance(game);
  for (const p of game.players.filter(p => p.alive)) g.vote(game, p, hero ? by(game, hero).id : null);
  advance(game);
  if (game.phase === 'diaochan') hostAction(game, 'skipSkill');
  if (game.phase === 'rescue') hostAction(game, 'skipSkill');
}

test('军令状仅限军议中存活者，每人每局一次，重试、代签和撤销按席位处理', () => {
  const game = room();
  const cao = by(game, 'cao').id, liu = by(game, 'liu').id;
  assert.throws(() => sign(game, 'cao', 'vote', 'liu'), /军议/);
  settleNight(game, 'sima');
  assert.throws(() => sign(game, 'sima', 'ally', 'liu'), /出局/);
  assert.throws(() => sign(game, 'cao', 'spy', 'sima'), /存活/);
  for (const kind of ['spy', 'ally', 'acted', 'idle']) assert.throws(() => sign(game, 'cao', kind, 'cao'), /自己/);
  assert.throws(() => sign(game, 'cao', 'other', 'liu'), /类型/);
  assert.throws(() => sign(game, 'cao', 'abstain', 'liu'), /不需要目标/);
  assert.throws(() => sign(game, 'cao', 'vote'), /席位/);
  const request = {...intent(game, 'declare'), actAs: cao, kind: 'vote', target: cao};
  assert.throws(() => g.withReceipt(game, actor(by(game,'liu')), request), {status:403});
  g.withReceipt(game, host, request);
  assert.deepEqual(g.withReceipt(game, host, request), {skip:true});
  assert.deepEqual(hostView(game).declarations, [{day:1, actor:cao, kind:'vote', target:cao}]);
  assert.throws(() => sign(game, 'cao', 'vote', 'liu'), /每局/);
  hostAction(game, 'undo');
  assert.deepEqual(g.withReceipt(game, host, request), {skip:true});
  assert.deepEqual(hostView(game).declarations, []);
  sign(game, 'cao', 'ally', 'liu');
  assert.deepEqual(hostView(game).declarations, [{day:1, actor:cao, kind:'ally', target:liu}]);
  unanimous(game, null);
  advance(game);
  settleNight(game, 'zhang');
  assert.throws(() => sign(game, 'cao', 'spy', 'diao'), /每局/);
  sign(game, 'liu', 'spy', 'cao');
  assert.equal(hostView(game).declarations.at(-1).day, 2);
});

test('局终复盘逐夜还原行动，断喝仍算行动，团队只计执行者，提前撤销与重开都收起复盘', () => {
  let game = room();
  const id = hero => by(game, hero).id;
  g.castSkill(game, by(game, 'zhuge'), [id('cao'), id('liu')]);
  g.castSkill(game, by(game, 'zhang'), [id('zhuge')]);
  g.castSkill(game, by(game, 'sima'), [id('zhuge')]);
  g.castSkill(game, by(game, 'guan'), [id('liu')]);
  settleNight(game, 'liu');
  hostAction(game, 'undo');
  assert.deepEqual(game.nightHistory, []);
  settleNight(game, 'liu');
  sign(game, 'cao', 'spy', 'diao');
  sign(game, 'liu', 'ally', 'cao');
  sign(game, 'sima', 'idle', 'zhuge');
  sign(game, 'guan', 'idle', 'diao');
  sign(game, 'zhang', 'acted', 'liu');
  sign(game, 'lv', 'acted', 'cao');
  const view = g.serialize(game, actor(by(game, 'lv')));
  assert.equal(view.recap, null);
  assert.equal(hostView(game).recap, null);
  assert(!('nightHistory' in view));
  assert(view.declarations.every(d => Object.keys(d).length === 4));
  assert.doesNotMatch(JSON.stringify(view), /挡下暗杀|成功阻断技能/);
  unanimous(game, 'cao');
  game = JSON.parse(JSON.stringify(game));
  advance(game);
  settleNight(game, 'liu', 'diao');
  sign(game, 'zhuge', 'idle', 'sima');
  assert.equal(hostView(game).recap, null);
  unanimous(game, 'diao');
  assert.equal(game.winner, 'ally');
  const rec = g.serialize(game, actor(by(game, 'liu'))).recap;
  assert.deepEqual(rec, hostView(game).recap);
  assert.deepEqual(rec.verdicts.map(d => [d.actual, d.match]), [
    ['spy', true], ['spy', false], ['acted', false], ['idle', true], ['idle', false], ['acted', true], ['idle', true]
  ]);
  assert.deepEqual(rec.nights.map(n => [n.day, n.executor, n.target, n.saved]), [
    [1, id('cao'), id('liu'), true], [2, id('diao'), id('liu'), false]
  ]);
  const skills = rec.nights[0].skills;
  assert.equal(skills.length, 4);
  assert.deepEqual(skills.filter(s => s.blocked).map(s => s.actor), [id('zhuge')]);
  assert.deepEqual(skills.find(s => s.actor === id('zhuge')).targets, [id('cao'),id('liu')]);
  assert.match(skills.find(s => s.actor === id('sima')).result, /有行动/);
  assert.match(skills.find(s => s.actor === id('guan')).result, /挡下暗杀/);
  for (const value of [game.hostToken, ...game.players.map(p => p.token)]) assert(!JSON.stringify(rec).includes(value));
  hostAction(game, 'undo');
  assert.equal(hostView(game).recap, null);
  hostAction(game, 'skipSkill');
  assert.deepEqual(hostView(game).recap, rec);
  hostAction(game, 'reset');
  assert.equal(hostView(game).recap, null);
  assert.deepEqual(hostView(game).declarations, []);
  assert.deepEqual(game.nightHistory, []);
  hostAction(game, 'undo');
  assert.deepEqual(hostView(game).recap, rec);
});

test('首投以锁票前最后一票为准，忽略加投，搦战导致承诺失效或主持人代弃均不评对错', () => {
  const game = room();
  const id = hero => by(game, hero).id;
  settleNight(game, 'sima');
  sign(game, 'zhuge', 'vote', 'liu');
  sign(game, 'liu', 'abstain');
  g.castSkill(game, by(game,'lv'), [id('cao')]);
  assert.throws(() => sign(game, 'guan', 'vote', 'diao'), /搦战/);
  sign(game, 'guan', 'abstain');
  sign(game, 'cao', 'vote', 'cao');
  sign(game, 'zhang', 'vote', 'lv');
  sign(game, 'lv', 'vote', 'lv');
  advance(game);
  assert.throws(() => sign(game, 'diao', 'abstain'), /军议/);
  const cast = (hero, target) => g.vote(game, by(game, hero), target && id(target));
  cast('cao', 'lv');
  cast('cao', 'cao');
  cast('zhuge', 'lv');
  cast('guan', null);
  cast('zhang', 'cao');
  cast('diao', 'lv');
  g.lockVotes(game, true);
  hostAction(game, 'skipSkill');
  assert.deepEqual(game.lastVote.forced, [id('liu'), id('lv')]);
  assert.deepEqual(game.lastVote.duel, [id('lv'), id('cao')]);
  assert.deepEqual(game.lastVote.counts, {[id('lv')]:2, [id('cao')]:2});
  advance(game);
  advance(game);
  cast('cao', 'lv');
  cast('lv', 'cao');
  cast('liu', 'cao');
  g.lockVotes(game, true);
  hostAction(game, 'skipSkill');
  assert.equal(game.lastVote.executed, id('cao'));
  assert.equal(game.lastVote.revote.forced.length, 4);
  advance(game);
  settleNight(game, 'zhuge', 'diao');
  unanimous(game, 'diao');
  assert.deepEqual(hostView(game).recap.verdicts.map(d => [d.actual, d.match, d.reason]), [
    [id('lv'), null, 'duel'], [null, null, 'forced'], [null, true, undefined], [id('cao'), true, undefined],
    [id('cao'), false, undefined], [null, null, 'forced']
  ]);
});

test('演示军令状仅由可用演示席签署，每批最多两人，遵守搦战，可整批撤销', () => {
  const game = room();
  for (const hero of ['zhuge', 'sima', 'guan', 'zhang', 'lv']) by(game, hero).simulated = true;
  assert.throws(() => hostAction(game, 'demoDeclare'), /军议/);
  settleNight(game, 'sima');
  assert.throws(() => g.action(game, actor(by(game, 'cao')), {type:'demoDeclare'}), {status:403});
  const zhuge = by(game, 'zhuge').id;
  g.action(game, host, {type:'declare', actAs:zhuge, kind:'abstain'});
  g.castSkill(game, by(game, 'lv'), [by(game, 'cao').id]);
  hostAction(game, 'demoDeclare');
  const [existing, guess, vote] = hostView(game).declarations;
  assert.equal(existing.actor, zhuge);
  assert.equal(guess.actor, by(game, 'guan').id);
  assert.notEqual(guess.target, guess.actor);
  assert(['ally', 'spy'].includes(guess.kind));
  assert.equal(vote.actor, by(game, 'zhang').id);
  assert.equal(vote.kind, 'vote');
  assert(game.council.duel.includes(vote.target));
  assert.deepEqual(game.council.votes, {});
  hostAction(game, 'undo');
  assert.deepEqual(hostView(game).declarations, [existing]);
  hostAction(game, 'demoDeclare');
  hostAction(game, 'demoDeclare');
  assert.equal(hostView(game).declarations.length, 4);
  assert.throws(() => hostAction(game, 'demoDeclare'), /演示席/);
  assert.equal(game.players.filter(p => !p.simulated && game.declarations.some(d => d.actor === p.id)).length, 0);
});

test('V0.3 存档沿用断喝反馈、离间减票与平票自辩，旧局不生成复盘，重开启用军令状', () => {
  const game = room();
  game.rulesVersion = '0.3';
  delete game.declarations;
  delete game.nightHistory;
  const cao = by(game, 'cao').id, liu = by(game, 'liu').id;
  g.castSkill(game, by(game, 'zhang'), [cao]);
  settleNight(game, 'sima');
  assert.match(by(game, 'zhang').messages[0].text, /没有提交武将技能/);
  assert.equal(hostView(game).heroes.find(h => h.id === 'diao').type, 'twoOthers');
  assert.throws(() => sign(game, 'cao', 'vote', 'liu'), /新版/);
  assert.throws(() => hostAction(game, 'demoDeclare'), /新版/);
  advance(game);
  g.vote(game, by(game, 'cao'), cao);
  g.vote(game, by(game, 'liu'), cao);
  g.vote(game, by(game, 'lv'), liu);
  g.lockVotes(game, true);
  g.castSkill(game, by(game, 'diao'), [cao, liu]);
  assert.equal(game.phase, 'defense');
  assert.deepEqual(game.lastVote.counts, {[cao]:1, [liu]:1});
  advance(game);
  advance(game);
  g.vote(game, by(game, 'liu'), cao);
  g.lockVotes(game, true);
  hostAction(game, 'skipSkill');
  advance(game);
  settleNight(game, 'liu', 'diao');
  unanimous(game, 'diao');
  assert.equal(game.phase, 'ended');
  assert.equal(hostView(game).rulesVersion, '0.3');
  assert.equal(hostView(game).recap, null);
  hostAction(game, 'reset');
  assert.equal(hostView(game).rulesVersion, '0.4');
  hostAction(game, 'undo');
  assert.equal(hostView(game).rulesVersion, '0.3');
  assert.equal(hostView(game).recap, null);
});
