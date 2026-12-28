'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');
const game = require('../game.cjs');
const app = new vm.Script(readFileSync(join(__dirname, '../public/app.js'), 'utf8'), {filename: 'app.js'});

const auth = player => ({host: !player, player});
function act(room, player, data) {
  game.action(room, auth(player), data);
  room.version++;
}
function deal(room) {
  for (const p of room.players) act(room, p, {type: 'ready', ready: true});
  act(room, null, {type: 'start'});
  // Repeat the same assignment across games so that changing cards cannot mask a failed reset.
  room.players.forEach((p, i) => {
    p.heroId = game.HEROES[i].id;
    p.faction = ['cao', 'zhuge'].includes(p.heroId) ? 'spy' : 'ally';
  });
}
function night() {
  const room = game.createRoom();
  room.code = 'ABC234';
  for (let i = 1; i <= 8; i++) game.addPlayer(room, `玩家${i}`);
  deal(room);
  act(room, null, {type: 'next'});
  return {room, ...Object.fromEntries(room.players.map(p => [p.heroId, p]))};
}
function teamChoice(room, executor, target) {
  act(room, executor, {type: 'attack', executor: executor.id, attackTarget: target.id,
    expectedAttackRevision: room.night.attackRevision});
}

// Use the real startup, render and event handlers. The room read is a snapshot, just like JSON over HTTP.
async function screen(room, player = null, {reducedMotion = false, localStorage, playback} = {}) {
  const events = {};
  const addEventListener = (name, listener) => { events[name] = listener; };
  const root = {setAttribute() {}, removeAttribute() {}};
  const makeDialog = () => {
    const handlers = {};
    return {
      open: false,
      showModal() { this.open = true; },
      close() { this.open = false; handlers.close?.(); },
      addEventListener(name, listener) { handlers[name] = listener; }
    };
  };
  const dialog = makeDialog(), scene = makeDialog(), skillDialog = makeDialog();
  const toast = {classList: {toggle() {}}};
  const skillPrint = {className: ''}, skillArt = {setAttribute() {}}, skillTitle = {}, skillQuote = {}, skillCall = {}, skillKicker = {}, skillSkip = {focus() {}};
  const nodes = {'#app': root, '#toast': toast, '#confirm-dialog': dialog, '#confirm-ok': {},
    '#career-dialog': makeDialog(), '#career-data': {},
    '#duel-scene': scene, '#duel-opponent': {}, '#duel-skip': {focus() {}},
    '#skill-scene': skillDialog, '#skill-print': skillPrint, '#skill-art': skillArt,
    '#skill-kicker': skillKicker, '#skill-title': skillTitle, '#skill-quote': skillQuote,
    '#skill-call': skillCall, '#skill-skip': skillSkip,
    '#confirm-cancel': {}, '#confirm-title': {}, '#confirm-text': {}};
  const document = {hidden: false, addEventListener, querySelectorAll: () => [], querySelector: selector => nodes[selector] ?? null};
  let offline = false;
  const currentPlayer = () => player && game.authenticate(room, player.token).player;
  const roomClient = {
    info: () => ({addresses: []}), current: () => ({code: room.code}), saved: () => [], remember() {},
    read() {
      if (offline) throw new Error('模拟掉线');
      return structuredClone(game.serialize(room, auth(currentPlayer())));
    },
    step: ({gameNo, day, phase, stepId}) => ({gameNo, day, phase, stepId}),
    action(seat, data, expected) {
      act(room, currentPlayer(), {...data, expected});
      return this.read();
    }
  };
  const playedVoices = [], pendingAudio = [];
  class MockAudio {
    constructor(src) { this.src = src; this.volume = 1; this.currentTime = 0; this.paused = false; }
    play() { this.paused = false; if (playback) playback.audio = this; playedVoices.push(this.src); return Promise.resolve(); }
    pause() { this.paused = true; }
  }
  const context = vm.createContext({
    document, roomClient, window: {localStorage, addEventListener, scrollTo() {}, matchMedia: () => ({matches: reducedMotion}), Audio: MockAudio},
    location: new URL('http://localhost/'), history: {replaceState() {}}, URL, URLSearchParams,
    setInterval(listener, delay) { if (delay === 1200) events.poll = listener; },
    setTimeout(fn, delay) {
      if (playback && fn.name === 'finishScene') { playback.finish = fn; return -1; }
      if (delay > 0 && delay <= 200) { pendingAudio.push(fn); return pendingAudio.length; } return 0; },
    clearTimeout(id) { if (id && pendingAudio[id - 1]) pendingAudio[id - 1] = null; }
  });
  await app.runInContext(context);
  if (playback) playback.preview = id => vm.runInContext(`playSkillScene(${JSON.stringify(id)}, true, null, true)`, context);
  const ui = {
    get html() { return root.innerHTML; },
    get career() { return nodes['#career-data'].innerHTML; },
    get toast() { return toast.textContent; },
    get playing() { return scene.open; },
    get skillPlaying() { return skillDialog.open; },
    get skillTitle() { return skillTitle.textContent; },
    get skillCall() { return skillCall.textContent; },
    get opponent() { return nodes['#duel-opponent'].textContent; },
    get voices() { return playedVoices; },
    flushVoices() { while (pendingAudio.length) { const fn = pendingAudio.shift(); fn?.(); } },
    poll() { return events.poll(); },
    setOffline(value) { offline = value; },
    click(action, extra = {}) {
      if (action === 'skip-duel') assert.ok(scene.open, '当前没有搦战演出可以跳过');
      else if (action === 'skip-skill-scene') assert.ok(skillDialog.open, '当前没有技能演出可以跳过');
      else assert.ok(ui.html.includes(`data-action="${action}"`), `未显示按钮 ${action}`);
      return events.click({target: {closest: () => ({dataset: {action, ...extra}})}});
    },
    confirm(accept = true) {
      assert.ok(dialog.open);
      nodes[accept ? '#confirm-ok' : '#confirm-cancel'].onclick();
    },
    change(field, value) {
      const id = field === 'actor-select' ? field : '';
      assert.ok(ui.html.includes(id ? `id="${id}"` : `data-field="${field}"`), `未显示字段 ${field}`);
      const type = typeof value === 'boolean' ? 'checkbox' : 'select-one';
      events.change({target: {id, dataset: {field}, type, value, checked: value}});
    },
    options(field) {
      const options = ui.html.match(new RegExp(`<select data-field="${field}">(.*?)</select>`, 's'));
      assert.ok(options, `未显示选项 ${field}`);
      return options[1];
    },
    selected(field) {
      return ui.options(field).match(/<option value="([^"]+)" selected>/)?.[1] || '';
    },
    async openHost() {
      const pending = ui.click('toggle-host');
      assert.ok(dialog.open);
      assert.doesNotMatch(ui.html, /host-data-row|actor-select/);
      nodes['#confirm-ok'].onclick();
      await pending;
    },
    blur: () => events.blur(),
    visibility(hidden) {
      document.hidden = hidden;
      return events.visibilitychange();
    }
  };
  return ui;
}

function noHostView(ui) {
  assert.doesNotMatch(ui.html, /host-data-row|actor-select|data-action="(?:toggle-host|undo|next|demo-auto|start)"/);
}

test('单人练习由房主自己准备和读牌，暂停时收起夜间行动，恢复后可亲自提交', async () => {
  const room = game.createAutoRoom('玩家甲', true);
  const owner = room.players[0], ui = await screen(room, owner);
  noHostView(ui);
  assert.doesNotMatch(ui.html, /data-action="(?:copy-invite|kick|fill-bots)"/);
  await ui.click('ready');
  assert.equal(room.phase, 'reading');
  assert.doesNotMatch(ui.html, /secret-card|data-action="read-card"/);
  await ui.click('toggle-secret');
  assert.match(ui.html, /secret-card/);
  await ui.click('read-card');
  assert.equal(room.phase, 'night');
  assert.doesNotMatch(ui.html, /secret-card|data-action="submit-night"/);
  await ui.click('toggle-secret');
  assert.match(ui.html, /data-action="submit-night"/);
  await ui.click('timer');
  assert.ok(room.timerPausedAt);
  assert.doesNotMatch(ui.html, /secret-card|data-action="(?:submit-night|submit-attack)"/);
  await ui.click('timer');
  assert.equal(room.timerPausedAt, null);
  assert.doesNotMatch(ui.html, /secret-card|data-action="submit-night"/);
  await ui.click('toggle-secret');
  await ui.click('submit-night');
  assert.equal(room.night.ready[owner.id], true);
  noHostView(ui);
});

test('自动主持多人桌由房主确认补位，其他玩家独立准备和读牌，最后一人确认后双方进入首夜', async () => {
  const room = game.createAutoRoom('房主甲');
  room.code = 'ABC234';
  const guest = game.addPlayer(room, '来客乙');
  const owner = await screen(room, room.players[0]), player = await screen(room, guest);
  noHostView(owner);
  noHostView(player);
  assert.doesNotMatch(player.html, /data-action="(?:kick|fill-bots|copy-invite|timer)"/);
  const cancelled = owner.click('fill-bots');
  owner.confirm(false);
  await cancelled;
  assert.equal(room.players.length,2);
  const fill = owner.click('fill-bots');
  owner.confirm();
  await fill;
  assert.equal(room.players.filter(p => p.simulated).length,6);
  await owner.click('ready');
  assert.equal(room.phase,'lobby');
  await player.poll();
  await player.click('ready');
  await owner.poll();
  assert.equal(room.phase,'reading');
  await player.click('toggle-secret');
  await player.click('read-card');
  assert.equal(room.phase,'reading');
  assert.equal(guest.readCard,true);
  await owner.poll();
  assert.doesNotMatch(owner.html, /secret-card|data-action="read-card"/);
  await owner.click('toggle-secret');
  await owner.click('read-card');
  await player.poll();
  assert.equal(room.phase,'night');
  assert.match(owner.html,/夜间行动/);
  assert.match(player.html,/夜间行动/);
  assert.doesNotMatch(player.html,/data-action="(?:timer|timer-restart|reset)"/);
  noHostView(owner);
  noHostView(player);
});

test('自动房主是盟军时不能看到内应目标、别人的夜间情报和选票，暂停同步隐藏对方操作', async () => {
  const room = game.createAutoRoom('房主甲');
  const owner = room.players[0], spy = game.addPlayer(room, '来客乙');
  act(room, owner, {type:'fillBots'});
  for (const p of [owner,spy]) act(room, p, {type:'ready',ready:true});
  room.players.forEach((p,i) => {
    p.heroId = game.HEROES[i].id;
    p.faction = [1,2].includes(i) ? 'spy' : 'ally';
  });
  spy.heroId = 'zhuge';
  room.players[2].heroId = 'liu';
  for (const p of [owner,spy]) act(room, p, {type:'readCard'});
  const ownerUI = await screen(room,owner), spyUI = await screen(room,spy);
  await spyUI.click('toggle-secret');
  spyUI.change('attackTarget',room.players[3].id);
  spyUI.change('executor',spy.id);
  await spyUI.click('submit-attack');
  assert.equal(room.night.attack.target,room.players[3].id);
  await ownerUI.poll();
  await ownerUI.click('toggle-secret');
  noHostView(ownerUI);
  assert.doesNotMatch(ownerUI.html,/data-field="(?:attackTarget|executor)"|目标为|执行者为|同阵营|tag spy/);
  await ownerUI.click('timer');
  await spyUI.poll();
  assert.doesNotMatch(spyUI.html,/secret-card|同阵营|submit-attack|submit-night|目标为|执行者为/);
  await ownerUI.click('timer');
  await spyUI.poll();
  for (const ui of [ownerUI,spyUI]) {
    await ui.click('toggle-secret');
    if (ui === spyUI) {
      ui.change('useSkill',true);
      ui.change('target1',owner.id);
      ui.change('target2',room.players[4].id);
    }
    await ui.click('submit-night');
  }
  room.phaseStartedAt -= 6000;
  assert.ok(game.tick(room));
  room.version++;
  await ownerUI.poll();
  await spyUI.poll();
  await ownerUI.click('toggle-secret');
  await spyUI.click('toggle-secret');
  assert.match(spyUI.html,/阵营相同/);
  assert.doesNotMatch(ownerUI.html,/阵营相同|私密情报/);
  act(room,owner,{type:'fastForward'});
  await ownerUI.poll();
  await spyUI.poll();
  spyUI.change('voteTarget',owner.id);
  await spyUI.click('submit-vote');
  await ownerUI.poll();
  assert.equal(room.council.votes[spy.id],owner.id);
  assert.equal(ownerUI.selected('voteTarget'),'');
  assert.match(spyUI.html,/当前选票为/);
  assert.doesNotMatch(ownerUI.html,/当前选票为|vote-table|host-data-row/);
});

test('玩家收起密令和切后台会隐藏同伴、夜间操作与目标，迟到的操作回执也不会弹出', async () => {
  const {room, zhuge, cao, liu} = night();
  teamChoice(room, cao, liu);
  const ui = await screen(room, zhuge);
  const hidden = () => {
    assert.match(ui.html, /密令已收起/);
    assert.doesNotMatch(ui.html, /secret-card|同阵营|submit-night|submit-attack|暗杀目标|目标为|执行者/);
  };
  hidden();
  await ui.click('toggle-secret');
  assert.match(ui.html, /你与 玩家\d · 曹操 同阵营/);
  assert.equal(ui.selected('attackTarget'), liu.id);
  await ui.click('toggle-secret');
  hidden();
  await ui.click('toggle-secret');
  const pending = ui.click('submit-attack');
  ui.visibility(true);
  hidden();
  await pending;
  assert.equal(room.night.attack.by, zhuge.id);
  assert.equal(ui.toast, '');
  await ui.visibility(false);
  hidden();
});

test('天亮时先收起情报，手动查看后失焦再次隐藏，公开席位不标夜技消耗', async () => {
  const {room, zhuge, cao, liu, guan} = night();
  act(room, zhuge, {type: 'night', useSkill: true, targets: [cao.id, liu.id]});
  teamChoice(room, cao, guan);
  const ui = await screen(room, zhuge);
  await ui.click('toggle-secret');
  act(room, null, {type: 'next', force: true});
  await ui.visibility(false);
  assert.match(ui.html, /白天军议/);
  assert.doesNotMatch(ui.html, /阵营不同|观星 · 已用|secret-card/);
  await ui.click('toggle-secret');
  assert.match(ui.html, /阵营不同/);
  ui.blur();
  assert.doesNotMatch(ui.html, /阵营不同|secret-card/);
});

test('主持人确认后才能看全阵营和夜间计划，切回公开视图或切后台清空代操作席位', async () => {
  const {room, zhuge, cao, liu} = night();
  teamChoice(room, cao, liu);
  act(room, zhuge, {type: 'night', useSkill: true, targets: [cao.id, liu.id]});
  const ui = await screen(room);
  const shared = () => {
    assert.match(ui.html, /公开视图 · 可共享/);
    assert.doesNotMatch(ui.html, /host-data-row|tag (spy|ally)|actor-select|submit-night|暗杀|执行者|玩家\d · 观星/);
  };
  shared();
  await ui.openHost();
  assert.equal(ui.html.match(/class="tag spy"/g)?.length, 2);
  assert.match(ui.html, /暗杀 玩家\d · 刘备/);
  assert.match(ui.html, /玩家\d · 观星/);
  ui.change('actor-select', zhuge.id);
  assert.equal(ui.selected('target1'), cao.id);
  await ui.click('toggle-host');
  shared();
  await ui.openHost();
  assert.doesNotMatch(ui.html, /submit-night/);
  ui.change('actor-select', zhuge.id);
  ui.visibility(true);
  shared();
  await ui.visibility(false);
  shared();
});

test('轮询错过重开和发牌时，即使第二局武将、阵营和阶段相同，也会收起双端私密视图并清空草稿', async () => {
  const {room, zhuge, cao, liu} = night();
  const player = await screen(room, zhuge);
  const host = await screen(room);
  await host.openHost();
  host.change('actor-select', zhuge.id);
  await player.click('toggle-secret');
  player.change('useSkill', true);
  player.change('target1', cao.id);
  player.change('attackTarget', liu.id);
  act(room, null, {type: 'reset'});
  deal(room);
  act(room, null, {type: 'next'});
  await player.visibility(false);
  await host.visibility(false);
  assert.match(player.html, /ROUND 02/);
  assert.match(host.html, /ROUND 02/);
  assert.doesNotMatch(player.html, /secret-card|submit-attack/);
  assert.doesNotMatch(host.html, /host-data-row|actor-select/);
  await player.click('toggle-secret');
  assert.doesNotMatch(player.html, /data-field="target1"/);
  assert.equal(player.selected('attackTarget'), '');
});

test('同一局号撤回发牌并重发，即使错过大厅和读牌也不能保留上次的展开状态', async () => {
  const {room, zhuge} = night();
  const player = await screen(room, zhuge);
  const host = await screen(room);
  await host.openHost();
  await player.click('toggle-secret');
  const original = room.gameNo;
  act(room, null, {type:'undo'});
  act(room, null, {type:'undo'});
  deal(room);
  act(room, null, {type:'next'});
  assert.equal(room.gameNo, original);
  await player.visibility(false);
  await host.visibility(false);
  assert.doesNotMatch(player.html, /secret-card|submit-attack/);
  assert.doesNotMatch(host.html, /host-data-row|actor-select/);
});

test('普通刷新保留未交草稿，同伴改选只更新团队栏，重新载入可找回已交个人行动和最新团队选择', async () => {
  const {room, zhuge, cao, liu, guan, lv} = night();
  const ui = await screen(room, zhuge);
  await ui.click('toggle-secret');
  ui.change('useSkill', true);
  ui.change('target1', cao.id);
  ui.change('target2', liu.id);
  ui.change('attackTarget', lv.id);
  ui.change('executor', zhuge.id);
  act(room, liu, {type: 'night', useSkill: false});
  await ui.visibility(false);
  assert.equal(ui.selected('attackTarget'), lv.id);
  assert.equal(ui.selected('executor'), zhuge.id);
  assert.equal(ui.selected('target1'), cao.id);
  teamChoice(room, cao, guan);
  await ui.visibility(false);
  assert.match(ui.html, /同伴刚更新/);
  assert.equal(ui.selected('attackTarget'), guan.id);
  assert.equal(ui.selected('executor'), cao.id);
  assert.equal(ui.selected('target1'), cao.id);
  assert.equal(ui.selected('target2'), liu.id);
  await ui.click('submit-night');
  assert.equal(room.night.attackRevision, 1);
  assert.equal(room.night.attack.by, cao.id);
  const restored = await screen(room, zhuge);
  assert.doesNotMatch(restored.html, /secret-card|submit-attack/);
  await restored.click('toggle-secret');
  assert.equal(restored.selected('target1'), cao.id);
  assert.equal(restored.selected('target2'), liu.id);
  assert.equal(restored.selected('attackTarget'), guan.id);
  assert.equal(restored.selected('executor'), cao.id);
  restored.change('attackTarget', lv.id);
  await restored.click('submit-attack');
  assert.equal(room.night.attackRevision, 2);
  assert.equal(room.night.attack.target, lv.id);
  assert.deepEqual([...room.night.skills[zhuge.id].targets], [cao.id, liu.id]);
});

test('玩家立状需确认，阵营和夜间行动只在局终对照。主持人代操作与演示席立状互不覆盖', async () => {
  const {room, zhuge, cao, liu, guan, diao, sima} = night();
  act(room, guan, {type:'night', useSkill:true, targets:[liu.id]});
  teamChoice(room, cao, liu);
  act(room, null, {type:'next', force:true});
  diao.simulated = sima.simulated = true;
  const player = await screen(room, zhuge), host = await screen(room);
  player.change('orderKind', 'acted');
  player.change('orderTarget', guan.id);
  const cancelled = player.click('declare');
  player.confirm(false);
  await cancelled;
  assert.equal(room.declarations.length, 0);
  const pending = player.click('declare');
  player.confirm();
  await pending;
  assert.match(player.html, /我认为关羽昨夜有行动/);
  assert.doesNotMatch(player.html, /data-action="declare"|挡下暗杀|实况 ·|终局复盘/);
  await host.visibility(false);
  assert.match(host.html, /我认为关羽昨夜有行动/);
  assert.doesNotMatch(host.html, /actor-select|挡下暗杀|实况 ·|终局复盘/);
  await host.click('demo-declare');
  assert.equal(room.declarations.length, 3);
  assert.doesNotMatch(host.html, /demo-declare/);
  await host.openHost();
  host.change('actor-select', cao.id);
  host.change('orderKind','abstain');
  assert.doesNotMatch(host.html, /data-field="orderTarget"/);
  const delegated = host.click('declare');
  host.confirm();
  await delegated;
  assert.equal(room.declarations.at(-1).target, null);
  assert.equal(room.declarations.at(-1).actor, cao.id);
  await player.visibility(false);
  assert.match(player.html, /我首投弃票/);
  assert.doesNotMatch(player.html, /实况 ·|终局复盘/);
});

test('军议时吕布改变候选人，首投声明不能沿用原目标，判断阵营仍可选其他存活者', async () => {
  const {room, zhuge, cao, liu, guan, lv} = night();
  teamChoice(room, cao, liu);
  act(room, null, {type:'next', force:true});
  const player = await screen(room, zhuge);
  player.change('orderKind', 'vote');
  player.change('orderTarget', guan.id);
  act(room, lv, {type:'skill', targets:[cao.id]});
  await player.visibility(false);
  assert.equal(player.selected('orderTarget'), '');
  assert.match(player.html, /data-action="declare" disabled/);
  player.change('orderKind', 'ally');
  player.change('orderTarget', guan.id);
  assert.equal(player.selected('orderTarget'), guan.id);
  const pending = player.click('declare');
  act(room, null, {type:'next'});
  await player.visibility(false);
  await pending;
  assert.equal(room.declarations.length, 0);
  assert.match(player.html, /提交选票/);
});

test('玩家错过军议直接刷新到投票，自动收起新收到的夜间情报', async () => {
  const {room, zhuge, cao, liu, guan} = night();
  act(room, zhuge, {type:'night', useSkill:true, targets:[cao.id, liu.id]});
  teamChoice(room, cao, guan);
  const player = await screen(room, zhuge);
  await player.click('toggle-secret');
  act(room, null, {type:'next', force:true});
  act(room, null, {type:'next'});
  await player.visibility(false);
  assert.match(player.html, /提交选票/);
  assert.doesNotMatch(player.html, /阵营不同|secret-card/);
});

test('主持人连按推进有提示，补齐演示席后可以立即锁票', async () => {
  const {room, cao, liu} = night();
  for (const p of room.players) p.simulated = true;
  teamChoice(room, cao, liu);
  act(room, null, {type:'next', force:true});
  const host = await screen(room);
  await host.click('next');
  await host.click('next');
  assert.equal(room.phase,'voting');
  assert.match(host.toast, /已进入新阶段/);
  await host.click('demo-auto');
  await host.click('next');
  assert.equal(room.phase,'diaochan');
});

function checkDuelBoard(ui) {
  assert.equal(ui.html.match(/\bduel-candidate\b/g)?.length, 2);
  assert.equal(ui.html.match(/\bduel-dim\b/g)?.length, 6);
  assert.match(ui.html, /挑战者/);
  assert.match(ui.html, /应战者/);
}

test('全演示席可直达军议并挑战关羽，跳过、回看不改变战况，撤销技能恢复原席位', async () => {
  const room = game.createRoom();
  act(room, null, {type:'demoFill'});
  const host = await screen(room);
  await host.click('demo-duel');
  assert.equal(room.phase, 'discussion');
  assert.equal(host.playing, false);
  await host.click('cast-duel');
  assert.equal(host.playing, true);
  assert.match(host.opponent, /关羽/);
  const version = room.version;
  await host.click('skip-duel');
  assert.equal(host.playing, false);
  checkDuelBoard(host);
  assert.doesNotMatch(host.html, /host-data-row|actor-select|data-action="cast-duel"/);
  await host.click('replay-duel');
  assert.equal(host.playing, true);
  await host.click('skip-duel');
  assert.equal(room.version, version);
  const undo = host.click('undo');
  host.confirm();
  await undo;
  assert.doesNotMatch(host.html, /duel-candidate|duel-dim|data-action="replay-duel"/);
  await host.click('cast-duel');
  assert.equal(host.playing, true);
});

test('正常对局可搦战曹操，其他玩家只能投吕布、曹操或弃票，日结后清除席位高亮', async () => {
  const {room, cao, liu, guan, lv} = night();
  teamChoice(room, cao, liu);
  act(room, null, {type:'next', force:true});
  const challenger = await screen(room, lv), voter = await screen(room, guan);
  assert.doesNotMatch((await screen(room)).html, /data-action="cast-duel"/);
  challenger.change('target1', cao.id);
  await challenger.click('use-skill');
  await voter.poll();
  for (const ui of [challenger, voter]) {
    assert.equal(ui.playing, true);
    assert.match(ui.opponent, /曹操/);
    await ui.click('skip-duel');
    checkDuelBoard(ui);
  }
  act(room, null, {type:'next'});
  await voter.poll();
  assert.equal(voter.playing, false);
  checkDuelBoard(voter);
  const options = voter.options('voteTarget');
  assert.match(options, /弃票/);
  assert.deepEqual([...options.matchAll(/<option value="([^"]*)"/g)].map(m => m[1]).sort(), ['', lv.id, cao.id].sort());
  voter.change('voteTarget', lv.id);
  await voter.click('submit-vote');
  assert.equal(room.council.votes[guan.id], lv.id);
  assert.equal(voter.playing, false);
  act(room, null, {type:'next', force:true});
  act(room, null, {type:'skipSkill'});
  await voter.poll();
  assert.equal(room.phase, 'day_result');
  assert.doesNotMatch(voter.html, /duel-candidate|duel-dim|data-action="replay-duel"/);
  act(room, null, {type:'reset'});
  await voter.poll();
  assert.doesNotMatch(voter.html, /duel-candidate|duel-dim|data-action="demo-duel"/);
});

test('刷新、切回前台或掉线后重连只恢复搦战席位，撤销推进也不重播', async () => {
  const {room, cao, liu, guan, lv} = night();
  teamChoice(room, cao, liu);
  act(room, null, {type:'next', force:true});
  const background = await screen(room, cao), reconnect = await screen(room, guan);
  background.visibility(true);
  reconnect.setOffline(true);
  await reconnect.poll();
  act(room, lv, {type:'skill', targets:[guan.id]});
  reconnect.setOffline(false);
  await reconnect.poll();
  await background.visibility(false);
  const fresh = await screen(room, lv);
  for (const ui of [fresh, background, reconnect]) {
    checkDuelBoard(ui);
    assert.equal(ui.playing, false);
  }
  act(room, null, {type:'next'});
  await fresh.poll();
  act(room, null, {type:'undo'});
  await fresh.poll();
  checkDuelBoard(fresh);
  assert.equal(fresh.playing, false);
});

test('系统开启减少动态效果时，搦战直接显示候选人与投票提示', async () => {
  const {room, cao, liu, guan, lv} = night();
  teamChoice(room, cao, liu);
  act(room, null, {type:'next', force:true});
  const ui = await screen(room, cao, {reducedMotion:true});
  act(room, lv, {type:'skill', targets:[guan.id]});
  await ui.poll();
  assert.equal(ui.playing, false);
  checkDuelBoard(ui);
  assert.match(ui.html, /弃票/);
});

test('战绩按入席者和局号保存，掉线重进不重复，撤销终局后移除并按新结算重记', async () => {
  const {room, cao, guan, zhang, liu, lv, diao} = night();
  const data = new Map();
  const localStorage = {getItem: k => data.get(k), setItem: (k,v) => data.set(k,v)};
  const history = () => JSON.parse(data.get('miyi.career.v1') || '[]');
  const advance = () => act(room, null, {type:'next', force:true});
  act(room, guan, {type:'night', useSkill:true, targets:[liu.id]});
  act(room, zhang, {type:'night', useSkill:true, targets:[guan.id]});
  teamChoice(room, cao, liu);
  advance();
  for (const target of [diao, zhang, lv]) {
    advance();
    advance();
    if (room.phase === 'diaochan') act(room, null, {type:'skipSkill'});
    advance();
    teamChoice(room, cao, target);
    advance();
  }
  assert.equal(room.phase, 'ended');
  await screen(room, null, {localStorage});
  assert.equal(history().length, 0);
  const ui = await screen(room, zhang, {localStorage});
  assert.equal(ui.html.match(/class="honor"/g).length, 8);
  await screen(room, zhang, {localStorage});
  assert.equal(history().length, 1);
  assert.equal(history()[0].hit, true);
  await ui.click('career', {filter:'table'});
  assert.match(ui.career, /声震军帐/);
  await ui.click('career', {filter:'practice'});
  assert.doesNotMatch(ui.career, /声震军帐/);
  act(room, null, {type:'undo'});
  await ui.visibility(false);
  assert.equal(history().length, 0);
  advance();
  await ui.poll();
  assert.equal(history().length, 1);
  await screen(room, guan, {localStorage});
  assert.equal(history()[0].hit, false);
  assert.equal(history().length, 2);
});

test('末夜直接判胜，复盘日期与票簿联动，撤销后公共视图重新隐藏夜间行动', async () => {
  const {room, cao, liu, guan, zhang, diao, lv} = night();
  const advance = () => act(room, null, {type:'next', force:true});
  act(room, guan, {type:'night', useSkill:true, targets:[liu.id]});
  act(room, zhang, {type:'night', useSkill:true, targets:[guan.id]});
  teamChoice(room, cao, liu);
  advance();
  act(room, lv, {type:'declare', kind:'idle', target:guan.id});
  for (const victim of [diao, zhang, lv]) {
    advance();
    advance();
    if (room.phase === 'diaochan') act(room, null, {type:'skipSkill'});
    advance();
    teamChoice(room, cao, victim);
    advance();
  }
  assert.equal(room.phase,'ended');
  const ui = await screen(room, liu);
  assert.match(ui.html, /终局复盘/);
  assert.match(ui.html, />2 : 2</);
  assert.match(ui.html, /成功阻断技能/);
  assert.match(ui.html, /实况 · 关羽当夜有行动/);
  assert.match(ui.html, /第 1 日公开选票/);
  await ui.click('select-day', {day:'2'});
  assert.match(ui.html, /第 2 日公开选票/);
  assert.doesNotMatch(ui.html, /成功阻断技能|实况 · 关羽/);
  await ui.click('select-day', {day:'4'});
  assert.match(ui.html, /当日未进入军议和投票/);
  assert.doesNotMatch(ui.html, /公开选票|军议票簿/);
  act(room, null, {type:'undo'});
  await ui.visibility(false);
  assert.match(ui.html, /夜间行动/);
  assert.doesNotMatch(ui.html, /执行暗杀|终局复盘|实况 ·|成功阻断技能/);
});

test('V0.6 八将立绘卡、昼夜氛围、密函情报提示、挟令/离间/共患难演出与逐张揭票完整联动', async () => {
  const {room, cao, liu, zhuge, guan, lv, diao} = night();
  act(room, zhuge, {type:'night', useSkill:true, targets:[cao.id, liu.id]});
  teamChoice(room, cao, room.players[5]);
  const ui = await screen(room, zhuge);
  assert.match(ui.html, /data-mood="night"/);
  assert.match(ui.html, /hero-cao.*hero-liu.*hero-zhuge.*hero-sima.*hero-guan.*hero-zhang.*hero-lv.*hero-diao/s);
  assert.match(ui.html, /secret-envelope/);
  // 天亮进入军议：切换白天氛围，密函显示新情报金点但仍不泄露正文
  act(room, null, {type:'next', force:true});
  await ui.poll();
  assert.match(ui.html, /data-mood="day"/);
  assert.match(ui.html, /收到第 1 夜私密情报/);
  assert.doesNotMatch(ui.html, /阵营不同/);
  // 曹操发动挟令：实时弹出挟令演出，席位卡挂挟令×2徽章
  act(room, cao, {type:'skill'});
  await ui.poll();
  assert.equal(ui.skillPlaying, true);
  assert.equal(ui.skillTitle, '挟令');
  assert.match(ui.html, /挟令 ×2/);
  await ui.click('skip-skill-scene');
  assert.equal(ui.skillPlaying, false);
  // 首投锁票并由貂蝉发动离间命中：弹出离间演出，同时票簿启动逐张揭票并支持展开与回看
  act(room, null, {type:'next'});
  for (const p of room.players) if (p.alive) act(room, p, {type:'vote', target: p === diao ? guan.id : lv.id});
  act(room, null, {type:'next'});
  assert.equal(room.phase, 'diaochan');
  act(room, diao, {type:'skill', targets:[cao.id, liu.id]});
  await ui.poll();
  assert.equal(ui.skillPlaying, true);
  assert.equal(ui.skillTitle, '离间');
  assert.match(ui.skillCall, /同投 吕布/);
  assert.match(ui.html, /panel ledger revealing/);
  await ui.click('skip-skill-scene');
  await ui.click('skip-reveal');
  assert.doesNotMatch(ui.html, /panel ledger revealing/);
  // 回看离间演出
  await ui.click('replay-skill', {kind:'diao', day:'1'});
  assert.equal(ui.skillPlaying, true);
  await ui.click('skip-skill-scene');
  // 刘备发动共患难替死：弹出共患难演出并强调被救者身份仍隐
  assert.equal(room.phase, 'rescue');
  act(room, liu, {type:'skill'});
  await ui.poll();
  assert.equal(ui.skillPlaying, true);
  assert.equal(ui.skillTitle, '共患难');
  assert.match(ui.skillCall, /身份仍隐/);
  await ui.click('skip-skill-scene');
  // 音效静音切换正常
  assert.match(ui.html, /data-action="toggle-sfx" aria-pressed="true"/);
  await ui.click('toggle-sfx');
  assert.match(ui.html, /data-action="toggle-sfx" aria-pressed="false"/);
});

test('V0.6 减少动态效果时不自动弹出挟令/离间/共患难演出，也不启用逐张揭票动画', async () => {
  const {room, cao, liu, lv, diao} = night();
  teamChoice(room, cao, room.players[5]);
  act(room, null, {type:'next', force:true});
  const ui = await screen(room, lv, {reducedMotion:true});
  act(room, cao, {type:'skill'});
  await ui.poll();
  assert.equal(ui.skillPlaying, false);
  act(room, null, {type:'next'});
  for (const p of room.players) if (p.alive) act(room, p, {type:'vote', target: lv.id});
  act(room, null, {type:'next'});
  act(room, diao, {type:'skill', targets:[cao.id, liu.id]});
  await ui.poll();
  assert.equal(ui.skillPlaying, false);
  assert.doesNotMatch(ui.html, /panel ledger revealing/);
});

test('V0.7 夜间情报专属卡片、帐前发言、新手引导收起、私密推理笔记与终局关键转折联动', async () => {
  const {room, cao, liu, zhuge, sima, guan, zhang, lv, diao} = night();
  act(room, zhuge, {type:'night', useSkill:true, targets:[cao.id, liu.id]});
  act(room, sima, {type:'night', useSkill:true, targets:[cao.id]});
  act(room, guan, {type:'night', useSkill:true, targets:[lv.id]});
  teamChoice(room, cao, lv);
  const zhugeUI = await screen(room, zhuge);
  act(room, null, {type:'next', force:true});
  await zhugeUI.poll();
  // 新手引导默认显示，可一键关闭
  assert.match(zhugeUI.html, /coach-bar/);
  await zhugeUI.click('hide-guide');
  assert.doesNotMatch(zhugeUI.html, /coach-bar/);
  // 拆封密函后呈现诸葛亮观星专属情报卡，失焦瞬间隐藏
  await zhugeUI.click('toggle-secret');
  assert.match(zhugeUI.html, /intel-card intel-zhuge/);
  assert.match(zhugeUI.html, /阵营不同/);
  // 玩家本地私密推理笔记：点击标记可疑 -> 可信 -> 失焦自动隐蔽 -> 手动显示
  await zhugeUI.click('cycle-note', {id: cao.id});
  assert.match(zhugeUI.html, /note-suspect.*可疑/s);
  await zhugeUI.click('cycle-note', {id: cao.id});
  assert.match(zhugeUI.html, /note-trust.*可信/s);
  zhugeUI.blur();
  assert.doesNotMatch(zhugeUI.html, /intel-card|note-trust/);
  await zhugeUI.click('toggle-notes');
  assert.match(zhugeUI.html, /note-trust/);
  // 注入一条演示席发言，验证帐前议事面板渲染
  room.council.speeches = [{id: 'sp1', day: 1, actor: sima.id, kind: 'intel', target: cao.id, text: '昨夜鹰视看到曹操有行动！'}];
  room.version++;
  await zhugeUI.poll();
  assert.match(zhugeUI.html, /帐前议事/);
  assert.match(zhugeUI.html, /昨夜鹰视看到曹操有行动/);
  // 走到终局：首日放逐曹操，次日放逐诸葛亮，验证终局关键转折摘要（关羽挡刀）与跳转按钮
  act(room, null, {type:'next'});
  for (const p of room.players) if (p.alive) act(room, p, {type:'vote', target: cao.id});
  act(room, null, {type:'next'});
  if (room.phase === 'diaochan') act(room, null, {type:'skipSkill'});
  if (room.phase === 'rescue') act(room, null, {type:'skipSkill'});
  act(room, null, {type:'next'});
  teamChoice(room, zhuge, zhang);
  act(room, null, {type:'next', force:true});
  act(room, null, {type:'next'});
  for (const p of room.players) if (p.alive) act(room, p, {type:'vote', target: zhuge.id});
  act(room, null, {type:'next'});
  if (room.phase === 'diaochan') act(room, null, {type:'skipSkill'});
  if (room.phase === 'rescue') act(room, null, {type:'skipSkill'});
  assert.equal(room.phase, 'ended');
  await zhugeUI.poll();
  assert.match(zhugeUI.html, /本局关键转折/);
  assert.match(zhugeUI.html, /关羽「守义」挡下暗杀/);
  await zhugeUI.click('select-day', {day:'2'});
  assert.match(zhugeUI.html, /第 2 日公开选票/);
});

test('技能发动同步播放对应武将台词音频，静音与切后台立即停播且不泄密', async () => {
  const {room, cao, liu, zhuge, guan, lv, diao} = night();
  teamChoice(room, cao, room.players[5]);
  const ui = await screen(room, zhuge);
  // 夜间玩家本人发动观星 -> 触发诸葛亮专属配音
  await ui.click('toggle-secret');
  ui.change('useSkill', true);
  ui.change('target1', cao.id);
  ui.change('target2', liu.id);
  await ui.click('submit-night');
  ui.flushVoices();
  assert.deepEqual(ui.voices, ['/audio/voices/zhuge.mp3']);
  // 白天公开发动吕布搦战、曹操挟令、貂蝉离间命中、刘备共患难 -> 依次触发对应配音
  act(room, null, {type:'next', force:true});
  await ui.poll();
  act(room, lv, {type:'skill', targets:[guan.id]});
  await ui.poll();
  ui.flushVoices();
  assert.equal(ui.voices.at(-1), '/audio/voices/lv.mp3');
  await ui.click('skip-duel');
  act(room, cao, {type:'skill'});
  await ui.poll();
  ui.flushVoices();
  assert.equal(ui.voices.at(-1), '/audio/voices/cao.mp3');
  await ui.click('skip-skill-scene');
  act(room, null, {type:'next'});
  for (const p of room.players) if (p.alive) act(room, p, {type:'vote', target: p === diao ? guan.id : lv.id});
  act(room, null, {type:'next'});
  act(room, diao, {type:'skill', targets:[cao.id, liu.id]});
  await ui.poll();
  ui.flushVoices();
  assert.equal(ui.voices.at(-1), '/audio/voices/diao_hit.mp3');
  await ui.click('skip-skill-scene');
  act(room, liu, {type:'skill'});
  await ui.poll();
  ui.flushVoices();
  assert.equal(ui.voices.at(-1), '/audio/voices/liu.mp3');
  // 开启静音后回看不再播放配音
  await ui.click('skip-skill-scene');
  await ui.click('toggle-sfx');
  const countBefore = ui.voices.length;
  await ui.click('replay-skill', {kind:'liu', day:'1'});
  ui.flushVoices();
  assert.equal(ui.voices.length, countBefore);
});

test('密令已合上时，失焦和切后台也必须立即收起笔记，不随下一次轮询重现', async () => {
  const {room, cao, liu} = night();
  const ui = await screen(room, liu);
  await ui.click('cycle-note', {id:cao.id});
  assert.match(ui.html,/note-suspect/);
  assert.doesNotMatch(ui.html,/class="secret-card/);
  ui.blur();
  assert.doesNotMatch(ui.html,/note-suspect/);
  room.version++;
  await ui.poll();
  assert.doesNotMatch(ui.html,/note-suspect/);
  await ui.click('toggle-notes');
  assert.match(ui.html,/note-suspect/);
  ui.visibility(true);
  assert.doesNotMatch(ui.html,/note-suspect/);
  await ui.visibility(false);
  assert.doesNotMatch(ui.html,/note-suspect/);
});

test('四种夜技仅提交者可见，可重看，失焦关闭，天亮不再播放', async () => {
  for (const key of ['sima','zhuge','guan','zhang']) {
    const table = night();
    const {room, cao, liu, lv} = table;
    const me = table[key];
    const player = await screen(room, me);
    const guest = await screen(room, liu);
    const host = await screen(room);
    await player.click('toggle-secret');
    player.change('useSkill', true);
    player.change('target1',cao.id);
    if (key==='zhuge') player.change('target2',liu.id);
    await player.click('submit-night');
    assert.ok(player.skillPlaying);
    assert.equal(player.skillTitle,game.HEROES.find(h=>h.id===key).skill);
    assert.doesNotMatch(player.skillCall,/成功|命中|阵营|有行动/);
    for (const other of [guest,host]) {
      await other.poll();
      other.flushVoices();
      assert.ok(!other.skillPlaying);
      assert.deepEqual(other.voices,[]);
    }
    player.blur();
    player.flushVoices();
    assert.ok(!player.skillPlaying);
    assert.deepEqual(player.voices,[]);
    await player.click('toggle-secret');
    await player.click('replay-skill',{kind:key});
    assert.ok(player.skillPlaying);
    teamChoice(room,cao,lv);
    act(room,null,{type:'next',force:true});
    await player.poll();
    assert.ok(!player.skillPlaying);
    assert.doesNotMatch(player.html,/重看「/);
  }
});

test('少动效时夜技不自动弹窗，手动重看可退出', async () => {
  const {room,zhang,liu} = night();
  const ui = await screen(room,zhang,{reducedMotion:true});
  await ui.click('toggle-secret');
  ui.change('useSkill',true);
  ui.change('target1',liu.id);
  await ui.click('submit-night');
  assert.ok(!ui.skillPlaying);
  await ui.click('replay-skill',{kind:'zhang'});
  assert.ok(ui.skillPlaying);
  await ui.click('skip-skill-scene');
  assert.ok(!ui.skillPlaying);
});

test('主持点将在玩家端同步，切换详情保留标记，开始投票后解除点将', async () => {
  const {room,cao,liu,guan,lv} = night();
  teamChoice(room,cao,lv);
  act(room,null,{type:'next',force:true});
  const host=await screen(room), guest=await screen(room,liu);
  assert.equal(guest.html.match(/class="hero-card ring-seat/g).length,8);
  assert.doesNotMatch(guest.html,/data-field="floor"/);
  await host.change('floor',guan.id);
  await guest.poll();
  assert.match(guest.html,/ring-seat [^"]*speaking[^"]*" data-seat-id="[^"]+"/);
  assert.match(guest.html,/<strong>关羽<\/strong>/);
  await guest.click('cycle-note',{id:guan.id});
  await guest.click('switch-board');
  assert.match(guest.html,/note-suspect/);
  assert.doesNotMatch(guest.html,/class="war-table"/);
  act(room,null,{type:'next'});
  await guest.poll();
  assert.equal(game.serialize(room,auth(liu)).council.floor,null);
});

for (const id of ['xun', 'jia']) {
  test(`V0.18.4 ${id} 标准演出等候语音自然结束，跳过时立即停声`, async () => {
    const {room, cao} = night();
    const playback = {};
    const ui = await screen(room, cao, {playback});
    playback.preview(id);
    ui.flushVoices();
    assert.equal(playback.audio.src, `/audio/voices/${id}.mp3`);
    playback.finish();
    assert.equal(ui.skillPlaying, true);
    playback.audio.ended = true;
    playback.finish();
    assert.equal(ui.skillPlaying, false);
    playback.audio.ended = false;
    playback.preview(id);
    ui.flushVoices();
    assert.equal(playback.audio.paused, false);
    await ui.click('skip-skill-scene');
    assert.equal(playback.audio.paused, true);
    assert.equal(ui.skillPlaying, false);
  });
}
