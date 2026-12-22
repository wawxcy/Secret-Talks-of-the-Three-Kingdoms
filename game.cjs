'use strict';
const { randomInt, randomBytes } = require('node:crypto');

const RULES = '0.4';
const HEROES = [
  { id:'cao', name:'曹操', title:'乱世雄主', skill:'挟令', timing:'discussion', type:'none', text:'投票前公开发动，本日首投你的一张选票按两票计算。平票加投时每人一票。', color:'#bf7856', glyph:'曹' },
  { id:'liu', name:'刘备', title:'仁义之主', skill:'共患难', timing:'rescue', type:'none', text:'他人即将被放逐、尚未亮身份时，你可以代其出局，让对方存活。', color:'#78a889', glyph:'刘' },
  { id:'zhuge', name:'诸葛亮', title:'卧龙先生', skill:'观星', timing:'night', type:'twoOthers', text:'夜间选择两名其他存活者，天亮私下得知他们的阵营相同还是不同。', color:'#8ca4ce', glyph:'诸' },
  { id:'sima', name:'司马懿', title:'鹰视狼顾', skill:'鹰视', timing:'night', type:'other', text:'夜间选择一名其他存活者，天亮得知他是否提交夜间技能，或担任暗杀执行者。被打断的技能也算行动。', color:'#a899bc', glyph:'司' },
  { id:'guan', name:'关羽', title:'义薄云天', skill:'守义', timing:'night', type:'one', text:'夜间保护一名存活者，可自守。该人本夜免于暗杀。', color:'#85a391', glyph:'关' },
  { id:'zhang', name:'张飞', title:'当阳断喝', skill:'断喝', timing:'night', type:'other', text:'使一名其他存活者本夜的武将技能失效，对方仍消耗技能次数。天亮得知是否打断技能，无法阻止暗杀。', color:'#bd9a67', glyph:'张' },
  { id:'lv', name:'吕布', title:'无双飞将', skill:'搦战', timing:'discussion', type:'other', text:'投票前公开挑战一人，本轮只能投你或对方，也可弃票。', color:'#b67d82', glyph:'吕' },
  { id:'diao', name:'貂蝉', title:'月下离间', skill:'离间', timing:'diaochan', type:'twoOthers', text:'首投锁定后、开票前指定两名其他存活者。若两人投给同一人，该人总票数减一。弃票不算命中，猜错也消耗技能。', color:'#c093ad', glyph:'貂' }
];
const OLD_HEROES = HEROES.map(hero => {
  if (hero.id === 'cao') return {...hero, text: '投票前公开发动，本轮你的一张选票按两票计算。'};
  if (hero.id === 'diao') return {...hero, type: 'two', text: '选票锁定后、公开前，交换两名存活者的投票目标。曹操票权保留，前后选票一并公开。'};
  if (hero.id === 'zhang') return {...hero, text: '使一名其他存活者本夜的武将技能失效，对方仍消耗技能次数。无法阻止暗杀。'};
  return hero;
});
const PHASES = {
  lobby: '会盟准备', reading: '查看身份', night: '夜间行动', discussion: '白天军议', voting: '投票放逐',
  diaochan: '离间窗口', defense: '平票自辩', revote: '平票加投', rescue: '共患难窗口', day_result: '本轮结算', ended: '对局结束'
};
const DURATIONS = {night: 45, discussion: 220, voting: 35, diaochan: 20, defense: 20, revote: 35, rescue: 20, day_result: 30};

class GameError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
function ensure(condition, message, status) {
  if (!condition) throw new GameError(message, status);
}
const uid = () => randomBytes(16).toString('hex');
const token = () => randomBytes(32).toString('hex');
const living = room => room.players.filter(player => player.alive);
const readyAtTable = player => player.simulated || !!player.lobbyReady;
const rulesOf = room => room.phase === 'lobby' ? RULES : room.rulesVersion || '0.2';
const heroesOf = room => rulesOf(room) === '0.2' ? OLD_HEROES : HEROES;
const hasDeclarations = room => rulesOf(room) === '0.4';
const heroOf = (room, player) => heroesOf(room).find(hero => hero.id === player.heroId);
const currentStep = room => room.stepId || `old-${room.gameNo}-${room.day}-${room.phase}`;

function getPlayer(room, id) {
  const player = room.players.find(player => player.id === id);
  ensure(player, '找不到这个席位');
  return player;
}
function shuffle(items) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const other = randomInt(index + 1);
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}
function log(room, text) {
  room.logs.push({id: uid(), day: room.day, phase: room.phase, text, at: Date.now()});
}
function tell(player, room, text, meta = null) {
  const entry = {id: uid(), day: room.day, text, at: Date.now()};
  if (meta) entry.meta = meta;
  player.messages.push(entry);
}
function restartTimer(room) {
  room.phaseStartedAt = Date.now();
  room.timerPausedAt = null;
  room.timerPausedMs = 0;
}
function enter(room, phase) {
  room.phase = phase;
  room.stepId = uid();
  restartTimer(room);
  if (room.auto) {
    room.autoCollected = false;
    if (collecting(room) && living(room).some(p => p.simulated)) demoAuto(room);
    // After the last human is eliminated, the bots may already be done.
    shortenIfCollected(room);
  }
}
function createRoom(hostName = '主持人') {
  return {
    code: '', hostToken: token(), hostName: String(hostName).trim().slice(0, 18) || '主持人',
    createdAt: Date.now(), updatedAt: Date.now(), version: 1, rulesVersion: RULES, stepId: uid(),
    phase: 'lobby', phaseStartedAt: Date.now(), timerPausedAt: null, timerPausedMs: 0,
    day: 0, gameNo: 0, players: [], logs: [], history: [], night: null, council: null,
    lastVote: null, voteHistory: [], declarations: [], nightHistory: [], winner: null, durations: {...DURATIONS},
    botMemory: {}
  };
}
function addPlayer(room, nickname, simulated = false) {
  ensure(room.phase === 'lobby', '本局已经开始，请等待主持人开启新局');
  ensure(room.players.length < 8, '八个席位已经坐满');
  const name = String(nickname || '').trim().slice(0, 18);
  ensure(name, '请填写昵称');
  ensure(!room.players.some(player => player.name === name), '这个昵称已有人使用，请换一个');
  const player = {
    id: uid(), token: token(), name, simulated, seat: room.players.length + 1,
    lobbyReady: simulated, heroId: null, faction: null, alive: true, skillUsed: false, messages: []
  };
  room.players.push(player);
  room.history = [];
  return player;
}
function fillBots(room) {
  ensure(room.phase === 'lobby', '只能在准备阶段填充演示席位');
  let index = room.players.length;
  while (room.players.length < 8) {
    const name = `演示玩家 ${++index}`;
    if (!room.players.some(p => p.name === name)) addPlayer(room, name, true);
  }
}
function createAutoRoom(name, practice = false, smartBots = false) {
  const room = createRoom(String(name ?? '').trim() || '房主');
  delete room.hostToken;
  room.auto = true;
  room.practice = !!practice;
  room.smartBots = !!smartBots;
  room.ownerId = addPlayer(room, room.hostName).id;
  if (room.practice) fillBots(room);
  return room;
}
function creatorSeat(room) {
  if (!room.auto) return {code: room.code, token: room.hostToken, kind: 'host'};
  const owner = getPlayer(room, room.ownerId);
  return {code: room.code, token: owner.token, kind: 'player', playerId: owner.id, name: owner.name};
}

const collecting = room => ['night', 'voting', 'revote'].includes(room.phase);
function allSubmitted(room) {
  const players = living(room);
  if (room.phase === 'night') return !!room.night.attack && players.every(p => room.night.ready[p.id]);
  return players.every(p => p.id in room.council.votes);
}
function shortenIfCollected(room) {
  if (room.autoCollected || !collecting(room) || !allSubmitted(room)) return;
  // Preserve a nearer deadline. After overtime, give the table one full edit window.
  // Further edits do not restart it. Keep stepId so in-flight edits remain valid.
  const deadline = room.phaseStartedAt + room.timerPausedMs + durationOf(room) * 1000;
  room.autoCollected = true;
  restartTimer(room);
  if (deadline > room.phaseStartedAt) room.phaseStartedAt = Math.min(room.phaseStartedAt, deadline - durationOf(room) * 1000);
}
function durationOf(room) {
  const standard = room.durations?.[room.phase] ?? DURATIONS[room.phase] ?? 0;
  if (!room.auto) return standard;
  const solo = room.players.filter(p => !p.simulated).length === 1;
  if (room.autoCollected) return solo ? 3 : 5;
  if (!solo) return standard;
  if (room.phase === 'discussion') return 30;
  if (room.phase === 'day_result') return 6;
  if (room.phase === 'defense' && getPlayer(room, room.council.speaker).simulated) return 3;
  if (room.phase === 'diaochan' || room.phase === 'rescue') {
    const hero = room.phase === 'diaochan' ? 'diao' : 'liu';
    if (room.players.some(p => p.heroId === hero && p.simulated)) return 3;
  }
  return standard;
}
// A request may arrive after a long disconnect. Advance at most one timed step and
// start its new clock now, giving the next player their whole decision window.
function tick(room) {
  if (!room.auto || room.timerPausedAt != null) return false;
  const seconds = durationOf(room);
  if (!seconds || Date.now() - room.phaseStartedAt - room.timerPausedMs < seconds * 1000) return false;
  if (collecting(room) && !allSubmitted(room)) return false;
  if (room.phase === 'diaochan' || room.phase === 'rescue') {
    if (!room.smartBots || !smartWindow(room)) skipSkill(room, {host: true});
  } else nextPhase(room, false);
  return true;
}

// Only game state travels backwards. Storage revisions, invitation and request receipts survive undo.
const SNAPSHOT_FIELDS = [
  'phase', 'phaseStartedAt', 'timerPausedAt', 'timerPausedMs', 'day', 'gameNo', 'players',
  'logs', 'night', 'council', 'lastVote', 'voteHistory', 'declarations', 'nightHistory', 'winner', 'rulesVersion', 'dealId', 'botMemory'
];
function checkpoint(room) {
  if (room.auto) return;
  const snapshot = Object.fromEntries(SNAPSHOT_FIELDS.map(key => [key, room[key]]));
  room.history.push(structuredClone(snapshot));
  if (room.history.length > 30) room.history.shift();
}
function canUndo(room) {
  // Older saves may retain a snapshot with a different roster after a seat change.
  const seats = room.history.at(-1)?.players;
  return seats?.length === room.players.length && seats.every((seat, index) => seat.id === room.players[index].id);
}
function undo(room) {
  ensure(canUndo(room), '暂无可撤销的主持步骤');
  const snapshot = room.history.pop();
  for (const key of SNAPSHOT_FIELDS) room[key] = snapshot[key];
  room.stepId = uid();
  log(room, '主持人撤销了上一步，请以当前战况为准。');
}
function clearRound(room) {
  room.rulesVersion = RULES;
  room.dealId = null;
  room.winner = null;
  room.day = 0;
  room.logs = [];
  room.night = null;
  room.council = null;
  room.lastVote = null;
  room.voteHistory = [];
  room.declarations = [];
  room.nightHistory = [];
  room.botMemory = {};
  for (const player of room.players) {
    player.lobbyReady = !!player.simulated;
    if (room.auto) player.readCard = false;
    player.alive = true;
    player.heroId = null;
    player.faction = null;
    player.skillUsed = false;
    player.messages = [];
  }
}
function start(room) {
  ensure(room.phase === 'lobby', '当前不是准备阶段');
  ensure(room.players.length === 8, '需要八名玩家全部入席');
  ensure(room.players.every(readyAtTable), '请等所有玩家准备好再发放身份');
  checkpoint(room);
  clearRound(room);
  const heroes = shuffle(HEROES.map(hero => hero.id));
  const factions = shuffle(['ally','ally','ally','ally','ally','ally','spy','spy']);
  room.players.forEach((player, index) => {
    player.heroId = heroes[index];
    player.faction = factions[index];
    if (room.auto) player.readCard = player.simulated;
  });
  room.gameNo++;
  enter(room, 'reading');
  // Undoing a deal and dealing again may repeat the same game number.
  room.dealId = room.stepId;
  log(room, `第 ${room.gameNo} 局身份已发放。请私下看牌，${room.auto ? '全员确认后自动开启第一夜' : '等主持人开启第一夜'}。`);
}
function beginNight(room) {
  room.day++;
  room.night = {skills: {}, ready: {}, attack: null, attackRevision: 0};
  room.council = {
    doubleVoter: null, doubleId: null, duel: null, duelId: null,
    diaochanId: null, rescueId: null, tallyId: null, speeches: [], votes: {}, tied: [], speaker: null
  };
  enter(room, 'night');
  log(room, `第 ${room.day} 夜开始，请秘密提交行动。`);
}
function checkWinner(room) {
  const survivors = living(room);
  const spies = survivors.filter(player => player.faction === 'spy').length;
  if (spies === 0) room.winner = 'ally';
  else if (spies >= survivors.length - spies) room.winner = 'spy';
  if (room.winner) {
    enter(room, 'ended');
    log(room, room.winner === 'ally' ? '内应全部出局，盟军获胜！' : '内应人数达到或超过盟军，内应获胜！');
  }
}
function validateTargets(room, player, targets, kind) {
  ensure(Array.isArray(targets), '请选择目标');
  const count = kind.startsWith('two') ? 2 : kind === 'none' ? 0 : 1;
  ensure(targets.length === count, `需要选择 ${count} 名目标`);
  ensure(new Set(targets).size === targets.length, '目标不能重复');
  for (const id of targets) {
    ensure(getPlayer(room, id).alive, '只能选择存活玩家');
    if (kind === 'other' || kind === 'twoOthers') ensure(id !== player.id, '这个技能不能选择自己');
  }
}
function submitAttack(room, player, data) {
  ensure(room.phase === 'night' && player.alive, '当前无法更新团队目标');
  ensure(player.faction === 'spy', '只有内应可以提交暗杀');
  const target = getPlayer(room, data.attackTarget);
  const executor = getPlayer(room, data.executor);
  ensure(target.alive && target.faction === 'ally', '请暗杀一名存活盟军');
  ensure(executor.alive && executor.faction === 'spy', '执行者必须是存活内应');
  const revision = room.night.attackRevision ?? 0;
  ensure(data.expectedAttackRevision === revision, '同伴已更新团队目标，请核对后再提交', 409);
  room.night.attack = {target: target.id, executor: executor.id, by: player.id};
  room.night.attackRevision = revision + 1;
}
function submitNight(room, player, data) {
  ensure(room.phase === 'night' && player.alive, '当前无法提交夜间行动');
  const targets = data.targets ?? [];
  if (data.useSkill) {
    const hero = heroOf(room, player);
    ensure(hero.timing === 'night', '你的武将技能在白天发动');
    ensure(!player.skillUsed, '本局技能已经使用');
    validateTargets(room, player, targets, hero.type);
  }
  if (data.attackTarget || data.executor) {
    ensure(rulesOf(room) === '0.2', '请单独提交内应团队目标');
    // Legacy clients can supply their original combined choice once, never overwrite a teammate's selection.
    submitAttack(room, player, {...data, expectedAttackRevision: data.expectedAttackRevision ?? 0});
  }
  if (data.useSkill) room.night.skills[player.id] = {targets};
  else delete room.night.skills[player.id];
  room.night.ready[player.id] = true;
}
function resolveNight(room, {saveNight = true} = {}) {
  ensure(room.phase === 'night', '当前不是夜间');
  const {attack, skills} = room.night;
  ensure(attack, '内应尚未选择暗杀目标与执行者，请等待提交或由主持人代填');
  const target = getPlayer(room, attack.target);
  const executor = getPlayer(room, attack.executor);
  ensure(target.alive && target.faction === 'ally', '暗杀目标无效');
  ensure(executor.alive && executor.faction === 'spy', '暗杀执行者无效');
  if (saveNight) checkpoint(room);
  const zhang = living(room).find(player => player.heroId === 'zhang');
  const blocked = zhang && skills[zhang.id]?.targets[0];
  const actions = new Set([...Object.keys(skills), executor.id]);
  let protectedId = null;
  const events = [];
  // Resolve the interruption first, then show the other actions in seat order.
  const actors = living(room).filter(p => skills[p.id]).sort((a, b) => (b === zhang) - (a === zhang));
  for (const player of actors) {
    const id = player.id;
    const {targets} = skills[id];
    const record = result => events.push({actor: id, targets, blocked: id === blocked, result});
    player.skillUsed = true;
    if (id === blocked) {
      record('被「断喝」阻断，次数已消耗');
      tell(player, room, '你的夜间技能被「断喝」阻断，本局技能次数已消耗。', {hero: 'zhang', skill: '断喝阻断', blocked: true});
      continue;
    }
    const first = getPlayer(room, targets[0]);
    const remember = entry => {
      if (!player.simulated) return;
      room.botMemory ??= {};
      room.botMemory[player.id] ??= [];
      room.botMemory[player.id].push({day: room.day, ...entry});
    };
    switch (player.heroId) {
      case 'zhuge': {
        const second = getPlayer(room, targets[1]);
        const same = first.faction === second.faction;
        const comparison = same ? '相同' : '不同';
        record(`阵营${comparison}`);
        remember({skill: 'zhuge', pair: [first.id, second.id], same});
        tell(player, room, `「观星」：${first.name} 与 ${second.name} 的阵营${comparison}。`, {
          hero: 'zhuge', skill: '观星', targets: [first.id, second.id], same
        });
        break;
      }
      case 'sima': {
        const acted = actions.has(first.id);
        const result = acted ? '有行动' : '没有行动';
        record(result);
        remember({skill: 'sima', target: first.id, acted});
        tell(player, room, `「鹰视」：${first.name} 本夜${result}。技能提交与暗杀执行均计入，包含被阻断的技能。`, {
          hero: 'sima', skill: '鹰视', targets: [first.id], acted
        });
        break;
      }
      case 'guan':
        protectedId = first.id;
        record(protectedId === target.id ? '挡下暗杀' : '守护目标未遇暗杀');
        remember({skill: 'guan', target: first.id, saved: protectedId === target.id});
        tell(player, room, `「守义」已生效，本夜守护 ${first.name}。`, {
          hero: 'guan', skill: '守义', targets: [first.id]
        });
        break;
      case 'zhang': {
        const hit = !!skills[first.id];
        record(hit ? '成功阻断技能' : '目标未提交技能');
        remember({skill: 'zhang', target: first.id, blocked: hit});
        const feedback = hit ? `已阻断 ${first.name} 的武将技能` : `${first.name} 本夜没有提交武将技能`;
        const result = rulesOf(room) === '0.2' ? `已指定 ${first.name}` : feedback;
        tell(player, room, `「断喝」${result}。断喝无法阻止暗杀。`, {
          hero: 'zhang', skill: '断喝', targets: [first.id], blocked: rulesOf(room) === '0.2' ? null : hit
        });
        break;
      }
    }
  }
  if (hasDeclarations(room)) room.nightHistory.push({
    day: room.day, executor: executor.id, target: target.id, saved: protectedId === target.id, skills: events
  });
  if (protectedId === target.id) log(room, '昨夜无人阵亡。');
  else {
    target.alive = false;
    log(room, `昨夜 ${target.name}（${heroOf(room, target).name}）阵亡，阵营为盟军。请留 15 秒遗言。`);
  }
  enter(room, 'discussion');
  checkWinner(room);
  if (room.auto && room.smartBots && room.phase === 'discussion') smartDiscussion(room);
}

// History stores completed earlier days, while lastVote remains the one mutable current record.
// This avoids diverging copies after JSON round trips, including a save while Liu Bei is deciding.
function voteHistory(room) {
  return room.lastVote ? [...(room.voteHistory || []), room.lastVote] : [];
}
// Only compare a claim with the corresponding day's evidence once the game ends.
function recap(room, votes) {
  const nights = room.nightHistory;
  const verdicts = room.declarations.map(claim => {
    const {day, actor, kind, target} = claim;
    if (kind === 'vote' || kind === 'abstain') {
      const ballot = votes.find(v => v.day === day);
      const actual = ballot.ballots.find(b => b.voter === actor).originalTarget;
      if (ballot.forced.includes(actor)) return {...claim, actual, match: null, reason: 'forced'};
      if (target && ballot.duel && !ballot.duel.includes(target)) return {...claim, actual, match: null, reason: 'duel'};
      return {...claim, actual, match: actual === target};
    }
    if (kind === 'spy' || kind === 'ally') {
      const actual = getPlayer(room, target).faction;
      return {...claim, actual, match: actual === kind};
    }
    const night = nights.find(n => n.day === day);
    const acted = night.executor === target || night.skills.some(s => s.actor === target);
    const actual = acted ? 'acted' : 'idle';
    return {...claim, actual, match: actual === kind};
  });
  return {nights, verdicts};
}
function finalizeExile(room, replacement = null) {
  const record = room.lastVote;
  if (record.candidate) {
    const candidate = getPlayer(room, record.candidate);
    const player = replacement || candidate;
    player.alive = false;
    record.executed = player.id;
    record.saved = replacement ? candidate.id : null;
    if (replacement && room.council) room.council.rescueId = uid();
    const event = replacement ? `${player.name} 发动「共患难」，代 ${candidate.name} 出局` : `${player.name} 被放逐`;
    log(room, `${event}，阵营为${player.faction === 'ally' ? '盟军' : '内应'}。`);
  } else {
    log(room, record.tie ? '最高票并列，无人被放逐。' : '全员弃票，无人被放逐。');
  }
  enter(room, 'day_result');
  checkWinner(room);
}
function ballotTotals(room, swap) {
  const {votes, doubleVoter} = room.council;
  const ballots = [];
  const counts = {};
  for (const {id} of living(room)) {
    const otherId = swap?.includes(id) ? swap.find(selected => selected !== id) : id;
    const finalTarget = votes[otherId] ?? null;
    const weight = room.phase !== 'revote' && doubleVoter === id ? 2 : 1;
    ballots.push({voter: id, originalTarget: votes[id] ?? null, finalTarget, weight});
    if (finalTarget) counts[finalTarget] = (counts[finalTarget] || 0) + weight;
  }
  return {ballots, counts};
}
function useDiscord(room, targets, counts) {
  const [first, second] = targets.map(id => getPlayer(room, id));
  const {votes} = room.council;
  const target = votes[first.id];
  const hit = !!target && target === votes[second.id];
  if (hit) counts[target]--;
  const result = hit ? `同投 ${getPlayer(room, target).name}，该人减一票` : '未同投一人，票数不变';
  log(room, `貂蝉发动「离间」，${first.name} 与 ${second.name} ${result}。`);
  return {targets, hit, target: hit ? target : null};
}
function startDefense(room, speaker) {
  room.council.speaker = speaker;
  enter(room, 'defense');
  log(room, `请 ${getPlayer(room, speaker).name} 自辩，限时 ${durationOf(room)} 秒。`);
  if (room.auto && room.smartBots) smartDefenseSpeech(room, getPlayer(room, speaker));
}
function advanceDefense(room) {
  const council = room.council;
  const next = council.tied[council.tied.indexOf(council.speaker) + 1];
  if (next) return startDefense(room, next);
  council.speaker = null;
  council.votes = {};
  council.doubleVoter = null;
  enter(room, 'revote');
  log(room, '平票加投开始。每人一票，只能投给并列者，也可弃票。');
}
function tally(room, targets = null) {
  const legacy = rulesOf(room) === '0.2';
  const revote = room.phase === 'revote';
  const swap = legacy ? targets : null;
  const {ballots, counts} = ballotTotals(room, swap);
  const forced = room.council.forced || [];
  if (revote) {
    room.lastVote.revote = {ballots, counts, forced};
    room.council.tallyId = uid();
  } else {
    if (swap) {
      const names = swap.map(id => getPlayer(room, id).name);
      log(room, `貂蝉发动「离间」，交换 ${names.join(' 与 ')} 的投票目标。`);
    }
    const diaochan = targets && !legacy ? useDiscord(room, targets, counts) : null;
    room.council.diaochanId = diaochan ? uid() : null;
    room.council.tallyId = uid();
    room.voteHistory = voteHistory(room);
    room.lastVote = {
      day: room.day, ballots, counts, forced, duel: room.council.duel, swap, diaochan, revote: null,
      candidate: null, executed: null, saved: null, tie: false
    };
  }
  const max = Math.max(0, ...Object.values(counts));
  // Use seat order for every speaker, independent of which ballot arrived first.
  const leaders = living(room).filter(player => max > 0 && counts[player.id] === max);
  room.lastVote.tie = leaders.length > 1;
  if (leaders.length > 1 && !legacy && !revote) {
    room.council.tied = leaders.map(player => player.id);
    log(room, `${leaders.map(player => player.name).join('、')} 并列最高票，按座次自辩。`);
    return startDefense(room, leaders[0].id);
  }
  if (leaders.length !== 1) return finalizeExile(room);
  const candidate = leaders[0];
  room.lastVote.candidate = candidate.id;
  log(room, `${revote ? '加投' : '军议投票'}公布，${candidate.name} 得票最多，进入放逐结算。`);
  const liu = living(room).find(player => player.heroId === 'liu');
  if (liu && !liu.skillUsed && candidate.id !== liu.id) enter(room, 'rescue');
  else finalizeExile(room);
}
function lockVotes(room, force = false) {
  ensure(room.phase === 'voting' || room.phase === 'revote', '当前不是投票阶段');
  const missing = living(room).filter(player => !(player.id in room.council.votes));
  ensure(!missing.length || force, '还有玩家未提交，可等待，或选择将未投票者按弃票结算');
  checkpoint(room);
  room.council.forced = missing.map(p => p.id);
  for (const player of missing) room.council.votes[player.id] = null;
  const diao = living(room).find(player => player.heroId === 'diao');
  if (room.phase === 'voting' && diao && !diao.skillUsed) enter(room, 'diaochan');
  else tally(room);
}
function castSkill(room, player, targets = []) {
  ensure(player.alive, '出局玩家不能发动技能');
  ensure(!player.skillUsed, '本局技能已经使用');
  const hero = heroOf(room, player);
  ensure(hero && hero.timing === room.phase, '当前不是该技能的发动时机');
  if (room.phase === 'night') return submitNight(room, player, {useSkill: true, targets});
  validateTargets(room, player, targets, hero.type);
  checkpoint(room);
  player.skillUsed = true;
  switch (player.heroId) {
    case 'cao':
      room.council.doubleVoter = player.id;
      room.council.doubleId = uid();
      log(room, `${player.name}（曹操）发动「挟令」，本轮首投两票。`);
      break;
    case 'lv':
      room.council.duel = [player.id, targets[0]];
      room.council.duelId = uid();
      log(room, `${player.name}（吕布）向 ${getPlayer(room, targets[0]).name} 搦战，本轮只能投这两人或弃票。`);
      break;
    case 'diao':
      tally(room, targets);
      break;
    case 'liu':
      ensure(room.lastVote.candidate && room.lastVote.candidate !== player.id, '当前无法代替他人出局');
      finalizeExile(room, player);
      break;
  }
}
function vote(room, player, target) {
  const revote = room.phase === 'revote';
  ensure((room.phase === 'voting' || revote) && player.alive, '当前无法投票');
  if (target) {
    ensure(getPlayer(room, target).alive, '只能投存活玩家');
    if (revote) ensure(room.council.tied.includes(target), '加投只能投给并列者');
    else if (room.council.duel) ensure(room.council.duel.includes(target), '搦战生效，本轮只能投两名候选人');
  }
  room.council.votes[player.id] = target || null;
}
function declare(room, entries) {
  ensure(hasDeclarations(room) && room.phase === 'discussion', '军令状仅限新版白天军议时签署');
  for (const {player, kind, target} of entries) {
    ensure(player.alive, '出局玩家不能签署军令状');
    ensure(!room.declarations.some(d => d.actor === player.id), '每人每局只能签署一次军令状');
    ensure(['vote', 'abstain', 'spy', 'ally', 'acted', 'idle'].includes(kind), '请选择军令状类型');
    if (kind === 'abstain') ensure(target === null, '承诺弃票时不需要目标');
    else {
      validateTargets(room, player, [target], kind === 'vote' ? 'one' : 'other');
      if (kind === 'vote' && room.council.duel) ensure(room.council.duel.includes(target), '搦战生效，首投只能选两名候选人');
    }
  }
  checkpoint(room);
  for (const {player, kind, target} of entries) {
    room.declarations.push({day: room.day, actor: player.id, kind, target});
    log(room, `${player.name} 签下了军令状。`);
  }
}
function demoDeclare(room) {
  ensure(hasDeclarations(room) && room.phase === 'discussion', '军令状仅限新版白天军议时签署');
  const active = living(room);
  const bots = active.filter(p => p.simulated && !room.declarations.some(d => d.actor === p.id));
  ensure(bots.length, '没有可以签署军令状的演示席位');
  // Sample public choices only, even though the host has access to all factions.
  const pick = list => list[randomInt(list.length)];
  const first = {player: bots[0], kind: pick(['spy', 'ally']), target: pick(active.filter(p => p !== bots[0])).id};
  const entries = [first];
  if (bots[1]) entries.push({player: bots[1], kind: 'vote', target: pick(room.council.duel || active.map(p => p.id))});
  declare(room, entries);
}
function authenticate(room, credential) {
  ensure(credential, '请先进入房间', 401);
  if (!room.auto && credential === room.hostToken) return {host: true, player: null};
  const player = room.players.find(player => player.token === credential);
  ensure(player, '席位凭证失效，请重新加入或恢复席位', 401);
  return {host: false, player};
}
function nextPhase(room, force) {
  switch (room.phase) {
    case 'reading':
    case 'day_result':
      checkpoint(room);
      return beginNight(room);
    case 'night':
      ensure(force || living(room).every(player => room.night.ready[player.id]), '还有玩家未确认行动，可等待或明确选择提前结算');
      return resolveNight(room);
    case 'discussion':
      checkpoint(room);
      enter(room, 'voting');
      return log(room, '投票开始。选票锁定前可以修改自己的选择。');
    case 'defense':
      checkpoint(room);
      return advanceDefense(room);
    case 'voting':
    case 'revote':
      return lockVotes(room, force);
    default:
      throw new GameError('当前阶段无法直接推进，请先完成相应操作');
  }
}
function demoDuel(room) {
  ensure(room.players.length === 8 && room.players.every(p => p.simulated), '搦战演示需要八个演示席位');
  start(room);
  beginNight(room);
  // Of these three, at least one is an ally, so the five roles in the voting example survive.
  const target = room.players.find(p => p.faction === 'ally' && ['zhuge', 'sima', 'zhang'].includes(p.heroId));
  const executor = room.players.find(p => p.faction === 'spy');
  for (const player of room.players) submitNight(room, player, {useSkill: false});
  submitAttack(room, executor, {attackTarget: target.id, executor: executor.id, expectedAttackRevision: 0});
  // The whole setup is one host action. Keep only the lobby checkpoint made by start().
  resolveNight(room, {saveNight: false});
}
// 智能演示席推理模块：严格仅依据公开记录与当前席位自身私密情报进行决策，绝不读取全局阵营。
function knownFaction(room, viewer, target) {
  if (target.id === viewer.id) return viewer.faction;
  if (!target.alive) return target.faction;
  if (viewer.faction === 'spy' && target.faction === 'spy') return 'spy';
  return null;
}
function botSuspicion(room, bot) {
  const scores = new Map();
  const others = living(room).filter(p => p.id !== bot.id);
  for (const p of others) scores.set(p.id, 0);
  const add = (id, delta) => { if (scores.has(id)) scores.set(id, scores.get(id) + delta); };
  const deadById = new Map(room.players.filter(p => !p.alive).map(p => [p.id, p]));
  const deadSpies = [...deadById.values()].filter(p => p.faction === 'spy').length;
  const votes = voteHistory(room);

  if (bot.faction === 'spy') {
    for (const p of others) {
      if (p.faction === 'spy') { add(p.id, -240); continue; }
      // 内应优先针对情报型与关键白天将
      if (['zhuge', 'sima', 'guan', 'cao'].includes(p.heroId)) add(p.id, 18);
      if (!p.simulated) add(p.id, 10);
    }
    for (const d of room.declarations || []) {
      if (!scores.has(d.actor)) continue;
      const actor = getPlayer(room, d.actor);
      if (actor.faction === 'spy') continue;
      if (d.kind === 'spy' && d.target && getPlayer(room, d.target).faction === 'spy') add(d.actor, 42);
      if (d.kind === 'acted' && d.target && getPlayer(room, d.target).faction === 'spy') add(d.actor, 36);
    }
    return scores;
  }

  // 盟军视角：仅解析自己的私密情报
  const mem = room.botMemory?.[bot.id] || [];
  for (const note of mem) {
    if (note.skill === 'zhuge') {
      const [aId, bId] = note.pair;
      const fa = knownFaction(room, bot, getPlayer(room, aId));
      const fb = knownFaction(room, bot, getPlayer(room, bId));
      if (fa && !fb) add(bId, (note.same ? fa === 'spy' : fa === 'ally') ? 130 : -75);
      else if (fb && !fa) add(aId, (note.same ? fb === 'spy' : fb === 'ally') ? 130 : -75);
      else if (!fa && !fb) {
        const delta = note.same ? -14 : 22;
        add(aId, delta);
        add(bId, delta);
      }
    } else if (note.skill === 'sima') {
      const target = getPlayer(room, note.target);
      const isNightHero = heroOf(room, target)?.timing === 'night';
      if (note.acted && !isNightHero) add(note.target, 140);
      else if (note.acted && isNightHero) add(note.target, 12);
      else if (!note.acted && deadSpies >= 1) add(note.target, -85);
      else if (!note.acted) add(note.target, -12);
    } else if (note.skill === 'guan' && note.saved) {
      add(note.target, -110);
    }
  }

  // 公开历史票簿线索
  for (const record of votes) {
    const rounds = [record, record.revote].filter(Boolean);
    for (const round of rounds) {
      for (const b of round.ballots) {
        if (!scores.has(b.voter)) continue;
        if (!b.finalTarget) { add(b.voter, 6); continue; }
        const dead = deadById.get(b.finalTarget);
        if (dead?.faction === 'spy') add(b.voter, -28);
        else if (dead?.faction === 'ally') add(b.voter, 12);
      }
    }
  }

  // 公开军令状线索
  for (const d of room.declarations || []) {
    const deadTarget = d.target ? deadById.get(d.target) : null;
    if (deadTarget && scores.has(d.actor)) {
      if (d.kind === 'spy') add(d.actor, deadTarget.faction === 'spy' ? -32 : 18);
      if (d.kind === 'ally') add(d.actor, deadTarget.faction === 'spy' ? 48 : -14);
    }
    if (d.target && scores.has(d.target) && d.actor !== bot.id) {
      const trust = scores.get(d.actor) ?? 0;
      if (d.kind === 'acted' && heroOf(room, getPlayer(room, d.target))?.timing !== 'night' && trust <= 15) add(d.target, 34);
      if (d.kind === 'spy' && trust <= -20) add(d.target, 24);
      if (d.kind === 'ally' && trust <= -20) add(d.target, -22);
    }
  }
  return scores;
}
function pickByScore(ids, scores, preferHigh = true) {
  const ranked = [...ids].sort((a, b) => {
    const diff = (scores.get(b) ?? 0) - (scores.get(a) ?? 0);
    return preferHigh ? diff : -diff;
  });
  if (ranked.length <= 1) return ranked[0];
  const top = scores.get(ranked[0]) ?? 0;
  const second = scores.get(ranked[1]) ?? 0;
  if (Math.abs(top - second) >= 35) return ranked[0];
  const pool = ranked.filter(id => Math.abs((scores.get(id) ?? 0) - top) <= 18).slice(0, 3);
  return pool[randomInt(pool.length)];
}
function smartNight(room, bots) {
  const active = living(room);
  const spies = bots.filter(p => p.faction === 'spy');
  const humanSpy = room.auto && active.some(p => p.faction === 'spy' && !p.simulated);
  if (spies.length && !humanSpy && !room.night.attack) {
    const spyLead = spies[0];
    const scores = botSuspicion(room, spyLead);
    const allies = active.filter(p => p.faction === 'ally').map(p => p.id);
    const targetId = pickByScore(allies, scores, true);
    const lastExec = room.nightHistory?.at(-1)?.executor;
    const executor = spies.find(s => s.id !== lastExec) || spies[randomInt(spies.length)];
    submitAttack(room, executor, {
      attackTarget: targetId, executor: executor.id, expectedAttackRevision: room.night.attackRevision ?? 0
    });
  }
  for (const bot of bots) {
    const hero = heroOf(room, bot);
    let useSkill = false, targets = [];
    if (hero.timing === 'night' && !bot.skillUsed) {
      const scores = botSuspicion(room, bot);
      const others = active.filter(p => p.id !== bot.id).map(p => p.id);
      if (hero.id === 'zhuge' && others.length >= 2 && (room.day > 1 || randomInt(100) < 80)) {
        const pool = [...others].sort((a, b) => Math.abs(scores.get(a) ?? 0) - Math.abs(scores.get(b) ?? 0));
        const pickPool = pool.slice(0, Math.min(4, pool.length));
        const first = pickPool[randomInt(pickPool.length)];
        const rest = pickPool.filter(id => id !== first);
        targets = [first, rest[randomInt(rest.length)]];
        useSkill = true;
      } else if (hero.id === 'sima' && others.length >= 1 && (room.day > 1 || randomInt(100) < 75)) {
        const dayHeroes = others.filter(id => heroOf(room, getPlayer(room, id))?.timing !== 'night');
        const pool = dayHeroes.length ? dayHeroes : others;
        targets = [pickByScore(pool, scores, true)];
        useSkill = true;
      } else if (hero.id === 'guan' && (room.day > 1 || randomInt(100) < 60)) {
        const candidates = active.map(p => p.id);
        const preferred = bot.faction === 'ally'
          ? candidates.filter(id => id === bot.id || ['zhuge', 'sima'].includes(getPlayer(room, id).heroId) || (scores.get(id) ?? 0) <= -20)
          : [bot.id];
        targets = [preferred.length ? preferred[randomInt(preferred.length)] : pickByScore(candidates, scores, false)];
        useSkill = true;
      } else if (hero.id === 'zhang' && others.length >= 1 && (room.day > 1 || randomInt(100) < 50)) {
        const nightTargets = others.filter(id => heroOf(room, getPlayer(room, id))?.timing === 'night' &&
          (bot.faction !== 'spy' || getPlayer(room, id).faction !== 'spy'));
        const pool = nightTargets.length ? nightTargets : others;
        targets = [pickByScore(pool, scores, true)];
        useSkill = true;
      }
    }
    submitNight(room, bot, {useSkill, targets});
  }
}
function smartDiscussion(room) {
  const bots = living(room).filter(p => p.simulated);
  if (!bots.length) return;
  // 1. 曹操「挟令」与吕布「搦战」按线索节制发动
  const cao = bots.find(p => p.heroId === 'cao' && !p.skillUsed);
  if (cao) {
    const scores = botSuspicion(room, cao);
    const maxScore = Math.max(-999, ...scores.values());
    if ((maxScore >= 25 || room.day >= 2) && randomInt(100) < 65) castSkill(room, cao, []);
  }
  const lv = bots.find(p => p.heroId === 'lv' && !p.skillUsed);
  if (lv) {
    const scores = botSuspicion(room, lv);
    const others = living(room).filter(p => p.id !== lv.id).map(p => p.id);
    if (others.length) {
      const rival = pickByScore(others, scores, true);
      const topScore = scores.get(rival) ?? 0;
      if ((topScore >= 35 || (lv.faction === 'spy' && room.day >= 2)) && randomInt(100) < 42) {
        castSkill(room, lv, [rival]);
      }
    }
  }
  // 2. 有把握的演示席公开立军令状，为桌面提供可追问线索（每日最多 2 人）
  if (!hasDeclarations(room)) return;
  const entries = [];
  const available = bots.filter(p => !room.declarations.some(d => d.actor === p.id));
  for (const bot of shuffle(available)) {
    if (entries.length >= 2) break;
    const others = living(room).filter(p => p.id !== bot.id).map(p => p.id);
    if (!others.length) continue;
    const scores = botSuspicion(room, bot);
    const mem = (room.botMemory?.[bot.id] || []).filter(m => m.day === room.day);
    // 司马懿昨夜查到关键信息，优先直接立状
    const simaNote = mem.find(m => m.skill === 'sima' && others.includes(m.target));
    if (simaNote && bot.faction === 'ally') {
      entries.push({player: bot, kind: simaNote.acted ? 'acted' : 'idle', target: simaNote.target});
      continue;
    }
    const topTarget = pickByScore(others, scores, true);
    const topScore = scores.get(topTarget) ?? 0;
    if (bot.faction === 'ally' && topScore >= 35) {
      entries.push({player: bot, kind: 'spy', target: topTarget});
      continue;
    }
    const safeTarget = pickByScore(others, scores, false);
    const safeScore = scores.get(safeTarget) ?? 0;
    if (bot.faction === 'ally' && safeScore <= -50 && randomInt(100) < 70) {
      entries.push({player: bot, kind: 'ally', target: safeTarget});
      continue;
    }
    if (entries.length === 0 && randomInt(100) < (bot.faction === 'spy' ? 40 : 28)) {
      const votePool = room.council.duel || others;
      const target = pickByScore(votePool, scores, true);
      if (target) entries.push({player: bot, kind: 'vote', target});
    }
  }
  if (entries.length) declare(room, entries);
  smartSpeeches(room);
}
function heroTitle(room, id) {
  const p = getPlayer(room, id);
  return heroOf(room, p)?.name || p.name;
}
function smartSpeeches(room) {
  const bots = living(room).filter(p => p.simulated);
  if (!bots.length) return;
  room.council.speeches ??= [];
  const spoken = new Set();
  const addSpeech = (bot, kind, target, text) => {
    if (spoken.has(bot.id) || room.council.speeches.length >= 3) return;
    spoken.add(bot.id);
    room.council.speeches.push({id: uid(), day: room.day, actor: bot.id, kind, target: target ?? null, text});
  };
  const active = living(room);
  // 1. 优先让昨夜获得直接情报的盟军演示席发言提供可追问线索
  for (const bot of shuffle(bots)) {
    if (bot.faction !== 'ally') continue;
    const todayMem = (room.botMemory?.[bot.id] || []).filter(m => m.day === room.day);
    for (const note of todayMem) {
      if (note.skill === 'sima') {
        const target = getPlayer(room, note.target);
        if (!target.alive) continue;
        const name = heroTitle(room, target.id);
        const isNightHero = heroOf(room, target)?.timing === 'night';
        if (note.acted && !isNightHero) addSpeech(bot, 'intel', target.id, `昨夜我用鹰视盯了${name}，白天将竟有夜间行动，多半是内应执行暗杀，今天先出他！`);
        else if (note.acted) addSpeech(bot, 'intel', target.id, `昨夜鹰视看到${name}有行动，请他说明自己是否交了夜技。`);
        else addSpeech(bot, 'intel', target.id, `昨夜我盯了${name}，他整夜没有动静，今天可以暂且放一放。`);
      } else if (note.skill === 'zhuge') {
        const [aId, bId] = note.pair;
        const aName = heroTitle(room, aId), bName = heroTitle(room, bId);
        if (!note.same) addSpeech(bot, 'intel', aId, `昨夜观星所见，${aName}与${bName}阵营不同，二人之中必有一名内应，先听双方表态。`);
        else addSpeech(bot, 'intel', aId, `昨夜观星显示${aName}与${bName}阵营相同，若其中一人可疑，另一人也得一并细看。`);
      } else if (note.skill === 'guan' && note.saved) {
        const name = heroTitle(room, note.target);
        addSpeech(bot, 'intel', note.target, `昨夜平安无事，我心里已有数，今日先稳住局势，别误伤${name}。`);
      } else if (note.skill === 'zhang' && note.blocked) {
        const name = heroTitle(room, note.target);
        addSpeech(bot, 'intel', note.target, `昨夜我一声断喝，确实打断了${name}的夜技，他昨夜动过手。`);
      }
    }
  }
  // 2. 补充至 2-3 条公开推理或内应伪装发言（同日模板去重，避免两将撞句）
  const usedSpy = new Set(), usedAlly = new Set();
  const pickUnique = (list, used) => {
    const avail = list.map((_, i) => i).filter(i => !used.has(i));
    const idx = avail.length ? avail[randomInt(avail.length)] : randomInt(list.length);
    used.add(idx);
    return list[idx];
  };
  for (const bot of shuffle(bots)) {
    if (room.council.speeches.length >= 3) break;
    if (spoken.has(bot.id)) continue;
    const others = active.filter(p => p.id !== bot.id).map(p => p.id);
    if (!others.length) continue;
    const scores = botSuspicion(room, bot);
    const pool = room.council.duel ? room.council.duel.filter(id => id !== bot.id) : others;
    const focusId = pickByScore(pool.length ? pool : others, scores, true);
    const focusName = heroTitle(room, focusId);
    const focusScore = scores.get(focusId) ?? 0;
    if (bot.faction === 'spy') {
      const lines = [
        `先别急着一窝蜂跟票，我倒觉得${focusName}的立场有些含糊，先听他解释。`,
        `现在实锤还不多，盲目冲票容易误伤盟军，我先重点盯着${focusName}。`,
        `从刚才的局势看，${focusName}的存在感太低了，今天建议把票往他身上压一压。`,
        `各位稳住阵脚，别被带偏了节奏，我这票暂时偏向${focusName}。`
      ];
      addSpeech(bot, 'bluff', focusId, pickUnique(lines, usedSpy));
    } else if (focusScore >= 30) {
      addSpeech(bot, 'deduce', focusId, `综合前几轮线索与站边来看，${focusName}的嫌疑最大，我今天准备主投他。`);
    } else if (room.council.duel) {
      addSpeech(bot, 'deduce', focusId, `吕布已立下战书，二选一的话我更怀疑${focusName}，再看看其余人表态。`);
    } else {
      const lines = [
        `首轮线索还不算全，大家不妨多对照军令状，我暂且留心${focusName}的动向。`,
        `结合昨夜出局情况看，我先记${focusName}一笔，等投票前再看是否改票。`,
        `目前场上风声很紧，${focusName}还没给足交代，我倾向先听听他的态度。`,
        `若无人跳出铁证，这一轮我准备试探一下${focusName}的反应。`,
        `先别急着散票，大伙可以一起复盘下昨夜动静，我先看着${focusName}。`
      ];
      addSpeech(bot, 'deduce', focusId, pickUnique(lines, usedAlly));
    }
  }
}
function smartDefenseSpeech(room, bot) {
  if (!bot?.simulated) return;
  room.council.speeches ??= [];
  const rivalId = (room.council.tied || []).find(id => id !== bot.id);
  const rivalName = rivalId ? heroTitle(room, rivalId) : '对手';
  const myName = heroTitle(room, bot.id);
  const text = bot.faction === 'spy'
    ? `我${myName}绝非内应，这轮平票明显有人在浑水摸鱼，请各位加投${rivalName}，别中了圈套！`
    : `我是盟军${myName}，若把我放逐只会白白送内应节奏，建议各位把加投票集中给${rivalName}。`;
  room.council.speeches.push({id: uid(), day: room.day, actor: bot.id, kind: 'defense', target: rivalId ?? null, text});
}
function smartVote(room, bot, options) {
  const scores = botSuspicion(room, bot);
  const nonSelf = options.filter(id => id !== bot.id);
  const pool = nonSelf.length ? nonSelf : options;
  return pickByScore(pool, scores, true);
}
function smartWindow(room) {
  if (room.phase === 'diaochan') {
    const diao = living(room).find(p => p.heroId === 'diao' && p.simulated && !p.skillUsed);
    if (!diao) return false;
    const others = living(room).filter(p => p.id !== diao.id);
    if (others.length < 2) return false;
    if (room.day === 1 && randomInt(100) >= 60) return false;
    // 绝不偷看未公开选票：仅依据公开军令状与推理倾向猜测哪两人最可能同投一人
    const scores = botSuspicion(room, diao);
    const likelyVoters = [...others].sort((a, b) => {
      const da = room.declarations.some(d => d.actor === a.id && d.day === room.day) ? 1 : 0;
      const db = room.declarations.some(d => d.actor === b.id && d.day === room.day) ? 1 : 0;
      if (db !== da) return db - da;
      // 内应貂蝉优先拆盟军票，盟军貂蝉优先拆可疑阵营或盲跟票
      const sa = scores.get(a.id) ?? 0, sb = scores.get(b.id) ?? 0;
      return diao.faction === 'spy' ? sb - sa : Math.abs(sb) - Math.abs(sa);
    });
    castSkill(room, diao, [likelyVoters[0].id, likelyVoters[1].id]);
    return true;
  }
  if (room.phase === 'rescue') {
    const liu = living(room).find(p => p.heroId === 'liu' && p.simulated && !p.skillUsed);
    const candidateId = room.lastVote?.candidate;
    if (!liu || !candidateId || candidateId === liu.id) return false;
    const candidate = getPlayer(room, candidateId);
    const shouldSave = liu.faction === 'spy'
      ? candidate.faction === 'spy' && randomInt(100) < 80
      : (botSuspicion(room, liu).get(candidateId) ?? 0) <= -30 && randomInt(100) < 75;
    if (!shouldSave) return false;
    castSkill(room, liu, []);
    return true;
  }
  return false;
}
function demoAuto(room) {
  ensure(['night', 'voting', 'revote'].includes(room.phase), '演示自动填入只适用于夜间与投票');
  const bots = living(room).filter(player => player.simulated);
  ensure(bots.length, '没有存活的演示席位');
  if (room.phase === 'night') {
    if (room.smartBots) return smartNight(room, bots);
    const executor = bots.find(player => player.faction === 'spy');
    const humanSpy = room.auto && living(room).some(p => p.faction === 'spy' && !p.simulated);
    if (executor && !humanSpy && !room.night.attack) {
      const allies = living(room).filter(player => player.faction === 'ally');
      submitAttack(room, executor, {
        attackTarget: allies[randomInt(allies.length)].id,
        executor: executor.id, expectedAttackRevision: room.night.attackRevision ?? 0
      });
    }
    for (const bot of bots) room.night.ready[bot.id] = true;
    return;
  }
  const options = room.phase === 'revote' ? room.council.tied : room.council.duel || living(room).map(player => player.id);
  for (const bot of bots) {
    if (!(bot.id in room.council.votes)) {
      vote(room, bot, room.smartBots ? smartVote(room, bot, options) : options[randomInt(options.length)]);
    }
  }
}
function skipSkill(room, auth) {
  ensure(['diaochan', 'rescue'].includes(room.phase), '当前没有待处理技能');
  const heroId = room.phase === 'diaochan' ? 'diao' : 'liu';
  ensure(auth.host || auth.player?.heroId === heroId, '只有相应武将或主持人可以跳过', 403);
  checkpoint(room);
  if (room.phase === 'diaochan') tally(room);
  else finalizeExile(room);
}
function validateStep(room, expected) {
  ensure(expected && expected.gameNo === room.gameNo && expected.day === room.day &&
    expected.phase === room.phase && expected.stepId === currentStep(room),
  '对局已进入下一步，请核对当前阶段再操作', 409);
}
function action(room, auth, data) {
  if (room.auto) ensure(!auth.host && auth.player && !auth.player.simulated, '自动主持房间只能使用自己的玩家席位', 403);
  performAction(room, auth, data);
  if (!room.auto) return;
  if (room.phase === 'lobby' && room.players.length === 8 && room.players.every(readyAtTable)) start(room);
  else if (room.phase === 'reading' && room.players.every(p => p.readCard)) beginNight(room);
  else shortenIfCollected(room);
}
function performAction(room, auth, data) {
  const requireHost = () => ensure(auth.host, '只有主持人可以执行此操作', 403);
  const requireOwner = () => ensure(room.auto && room.ownerId === auth.player?.id, '只有自动主持房间的房主可以执行此操作', 403);
  if (data.expected !== undefined) validateStep(room, data.expected);
  if (data.actAs) requireHost();
  if (room.auto && room.timerPausedAt != null && data.type !== 'timer') throw new GameError('对局已暂停，请等待房主恢复计时');
  const actor = data.actAs ? getPlayer(room, data.actAs) : auth.player;
  const seat = () => {
    ensure(actor, '请选择一个玩家席位');
    return actor;
  };
  switch (data.type) {
    case 'ready':
      ensure(room.phase === 'lobby' && typeof data.ready === 'boolean', '仅可在准备阶段修改准备状态');
      ensure(!auth.host && actor && !actor.simulated, '需由玩家本人确认准备', 403);
      // A host undo must never override the table's latest readiness decisions.
      if (readyAtTable(actor) !== data.ready) room.history = [];
      actor.lobbyReady = data.ready;
      break;
    case 'start':
      requireHost();
      start(room);
      break;
    case 'readCard':
      ensure(room.auto && room.phase === 'reading', '请在自动主持发牌后确认读牌');
      seat().readCard = true;
      break;
    case 'fillBots':
      requireOwner();
      fillBots(room);
      break;
    case 'botMode':
      requireOwner();
      ensure(room.phase === 'lobby' && typeof data.smartBots === 'boolean', '仅可在准备阶段切换演示席策略');
      room.smartBots = data.smartBots;
      break;
    case 'demoFill':
      requireHost();
      fillBots(room);
      break;
    case 'kick':
      if (room.auto) {
        requireOwner();
        ensure(!room.practice && data.playerId !== room.ownerId, '只能在多人房间移除其他席位');
      } else requireHost();
      ensure(room.phase === 'lobby', '开局后不能移除席位');
      getPlayer(room, data.playerId);
      room.players = room.players.filter(p => p.id !== data.playerId);
      room.players.forEach((p, i) => { p.seat = i + 1; });
      room.history = [];
      break;
    case 'night': return submitNight(room, seat(), data);
    case 'attack': return submitAttack(room, seat(), data);
    case 'declare': return declare(room, [{player: seat(), kind: data.kind, target: data.target ?? null}]);
    case 'demoDeclare':
      requireHost();
      return demoDeclare(room);
    case 'demoDuel':
      requireHost();
      return demoDuel(room);
    case 'vote': return vote(room, seat(), data.target);
    case 'skill': return castSkill(room, seat(), data.targets ?? []);
    case 'skipSkill': return skipSkill(room, auth);
    case 'fastForward':
      requireOwner();
      ensure(['discussion','day_result'].includes(room.phase), '仅可提前结束军议或本轮结算');
      return nextPhase(room, false);
    case 'next':
      requireHost();
      return nextPhase(room, data.force === true);
    case 'demoAuto':
      requireHost();
      return demoAuto(room);
    case 'undo':
      requireHost();
      return undo(room);
    case 'reset':
      if (room.auto) {
        requireOwner();
        ensure(room.phase === 'ended', '自动主持房间需要等到终局再开');
      } else requireHost();
      checkpoint(room);
      clearRound(room);
      enter(room, 'lobby');
      break;
    case 'timer':
      if (room.auto) {
        requireOwner();
        ensure(durationOf(room) > 0, '当前阶段没有倒计时');
        ensure(['pause','restart'].includes(data.mode), '计时操作无效');
      } else requireHost();
      if (data.mode === 'restart') restartTimer(room);
      else if (room.timerPausedAt != null) {
        room.timerPausedMs += Date.now() - room.timerPausedAt;
        room.timerPausedAt = null;
      } else room.timerPausedAt = Date.now();
      break;
    default: throw new GameError('未知操作');
  }
}

// Both transports perform this check inside the same room update as the action.
// A retry may arrive after this very action advanced the game to a new phase.
function receiptKey(auth, data) {
  const requestId = data?.requestId;
  ensure(typeof requestId === 'string' && /^[a-zA-Z0-9-]{16,80}$/.test(requestId), '缺少有效的操作编号，请刷新后重试');
  return `${auth.host ? 'host' : auth.player.id}:${requestId}`;
}
function hasReceipt(room, auth, data) {
  const key = receiptKey(auth, data);
  return !!room.receipts?.[key];
}
function withReceipt(room, auth, data) {
  const key = receiptKey(auth, data);
  if (room.receipts?.[key]) return {skip: true};
  ensure(data.expected, '缺少对局进度，请刷新后重试', 409);
  action(room, auth, data);
  room.receipts ??= {};
  room.receipts[key] = true;
  for (const old of Object.keys(room.receipts).slice(0, -100)) delete room.receipts[old];
  return {};
}
// Transports must persist a clock advance before reporting a stale action. A
// retry whose receipt already exists instead receives the latest room view.
function advanceRequest(room, auth, data) {
  if (tick(room)) return {late: data != null && !hasReceipt(room, auth, data)};
  return data == null ? {skip: true} : withReceipt(room, auth, data);
}
function serialize(room, auth) {
  ensure(!room.auto || !auth.host, '自动主持房间没有主持席', 403);
  const me = auth.player;
  const ended = room.phase === 'ended';
  const lobby = room.phase === 'lobby';
  const {night, council} = room;
  const votes = voteHistory(room);
  const players = room.players.map(player => ({
    id: player.id, seat: player.seat, name: player.name, simulated: player.simulated,
    heroId: player.heroId, alive: player.alive,
    faction: !player.alive || ended || auth.host ? player.faction : null,
    skillUsed: auth.host || player.id === me?.id || heroOf(room, player)?.timing !== 'night' ? player.skillUsed : null,
    ready: lobby ? readyAtTable(player) : !!night?.ready[player.id], readCard: !!player.readCard,
    voted: !!council && player.id in council.votes
  }));
  function privatePlayer(player) {
    const spy = player.faction === 'spy' && !lobby;
    const seesAttack = auth.host || (spy && player.alive);
    return {
      id: player.id, heroId: player.heroId, faction: player.faction, skillUsed: player.skillUsed,
      messages: player.messages, nightSkill: night?.skills[player.id] || null, nightReady: !!night?.ready[player.id],
      vote: council?.votes[player.id],
      wolfTeam: spy ? room.players.filter(p => p.faction === 'spy').map(p => p.id) : [],
      attack: seesAttack ? night?.attack || null : null,
      attackRevision: seesAttack ? night?.attackRevision ?? 0 : null
    };
  }
  return {
    code: room.code, hostName: room.hostName, version: room.version, rulesVersion: rulesOf(room),
    auto: !!room.auto, ownerId: room.ownerId ?? null, practice: !!room.practice, smartBots: !!room.smartBots,
    autoCollected: !!room.autoCollected, serverNow: Date.now(),
    gameNo: room.gameNo, dealId: room.dealId ?? null, phase: room.phase, phaseName: PHASES[room.phase], day: room.day, stepId: currentStep(room),
    phaseStartedAt: room.phaseStartedAt, timerPausedAt: room.timerPausedAt, timerPausedMs: room.timerPausedMs || 0,
    duration: durationOf(room),
    players, heroes: heroesOf(room), logs: room.logs.slice(-120), lastVote: room.lastVote,
    voteHistory: votes, winner: room.winner, declarations: room.declarations || [],
    recap: ended && hasDeclarations(room) ? recap(room, votes) : null,
    council: council ? {
      doubleVoter: council.doubleVoter, doubleId: council.doubleId ?? null,
      duel: council.duel, duelId: council.duelId ?? null,
      diaochanId: council.diaochanId ?? null, rescueId: council.rescueId ?? null, tallyId: council.tallyId ?? null,
      speeches: council.speeches || [],
      tied: council.tied || [], speaker: council.speaker || null
    } : null,
    isHost: auth.host, you: me ? privatePlayer(me) : null,
    host: auth.host ? {
      details: room.players.map(privatePlayer), night: night ? {...night, attackRevision: night.attackRevision ?? 0} : null,
      votes: council?.votes || {}, canUndo: canUndo(room)
    } : null
  };
}
module.exports={
  HEROES, PHASES, GameError, createRoom, createAutoRoom, creatorSeat, addPlayer, start, action, tick, hasReceipt, withReceipt, advanceRequest, authenticate,
  serialize, resolveNight, lockVotes, castSkill, submitNight, submitAttack, vote, checkWinner
};
