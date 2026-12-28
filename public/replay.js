// Generated from game.cjs and scripts/continue.js by build-solo.mjs
function replayBattle(view,branch){let seed=4901+branch.fork.day;const sim=(()=>{
'use strict';
function randomInt(max){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(seed/4294967296*max)}
function randomBytes(n) {
  const bytes = crypto.getRandomValues(new Uint8Array(n));
  return {toString: () => Array.from(bytes, x => x.toString(16).padStart(2, '0')).join('')};
}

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
const EXTRA_HEROES = [
  {id:'zhao',name:'赵云',title:'常山孤胆',skill:'龙胆',timing:'night',type:'other',text:'夜间护卫另一人。若其遭暗杀，你代其阵亡。守义优先，未遇袭也消耗次数。',color:'#9bbfdd',glyph:'赵'},
  {id:'zhou',name:'周瑜',title:'江东都督',skill:'反间',timing:'discussion',type:'twoOthers',text:'指定另外两人各自秘密选择一名怀疑对象。只公开是否一致，终局公开选择。',color:'#e89378',glyph:'周'},
  {id:'guo',name:'郭嘉',title:'颍川奇佐',skill:'遗计',timing:'bequest',type:'twoOthers',text:'出局而胜负未分时，选择一名存活者查验，再指定另一名存活者密收结果。',color:'#a1bac8',glyph:'郭'},
  {id:'sun',name:'孙权',title:'江东雄主',skill:'制衡',timing:'balance',type:'none',text:'首投唯一最高且有次高票时，令最高与全部并列次高者重新受投，每人一票。',color:'#c6a0e6',glyph:'孙'}
];
EXTRA_HEROES.push({"id":"xiang","name":"孙尚香","title":"江东弓姬","skill":"枭姬","timing":"night","type":"other","text":"预指一人。若当夜你遇袭身亡，公开此人是否有夜间行动。","color":"#df7661","glyph":"弓"},
{"id":"xun","name":"荀彧","title":"颍川令君","skill":"王佐","timing":"night","type":"threeOthers","text":"密查三名其他存活者，得知其中是否有内应。","color":"#82cabb","glyph":"荀"},
{"id":"huang","name":"黄忠","title":"定军老将","skill":"定军","timing":"discussion","type":"other","text":"指定他人立刻锁定首投，搦战令原票失效时可重交。","color":"#ddb566","glyph":"黄"},
{"id":"jia","name":"贾诩","title":"帷幕毒士","skill":"毒计","timing":"night","type":"other","text":"遮蔽一席，使当夜针对该席的查验仅显示情报受阻。","color":"#aa89cb","glyph":"贾"});
const ALL_HEROES = [...HEROES,...EXTRA_HEROES];
const OLD_HEROES = HEROES.map(hero => {
  if (hero.id === 'cao') return {...hero, text: '投票前公开发动，本轮你的一张选票按两票计算。'};
  if (hero.id === 'diao') return {...hero, type: 'two', text: '选票锁定后、公开前，交换两名存活者的投票目标。曹操票权保留，前后选票一并公开。'};
  if (hero.id === 'zhang') return {...hero, text: '使一名其他存活者本夜的武将技能失效，对方仍消耗技能次数。无法阻止暗杀。'};
  return hero;
});
const PHASES = {
  draft:'轮流选将', intrigue:'反间密选', bequest:'遗计托付', balance:'制衡窗口',
  lobby: '会盟准备', reading: '查看身份', night: '夜间行动', discussion: '白天军议', voting: '投票放逐',
  diaochan: '离间窗口', defense: '平票自辩', revote: '平票加投', rescue: '共患难窗口', day_result: '本轮结算', ended: '对局结束'
};
const DURATIONS = {night:45, discussion:220, voting:35, diaochan:20, defense:20, revote:35, rescue:20, day_result:30,
  draft:30, intrigue:25, bequest:25, balance:20};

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
const heroesOf = room => rulesOf(room) === '0.2' ? OLD_HEROES : ALL_HEROES;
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
function addOneBot(room){
 let n=1;while(room.players.some(p=>p.name==='演示玩家 '+n))n++;
 return addPlayer(room,'演示玩家 '+n,true);
}
function seatsRequest(room,p,d){
 ensure(room.phase==='lobby'&&!room.practice&&!p.simulated,'请在多人大厅亲自换座');
 const offer=room.exchange;
 if(d.type==='exchange'){
  const other=getPlayer(room,d.id);
  ensure(other!==p&&!other.simulated,'只可与另一名真人协商');
  ensure(!offer||Date.now()>=offer.until,'已有换座申请，请先处理');
  room.exchange={id:uid(),from:p.id,to:other.id,until:Date.now()+30000};
  return;
 }
 ensure(offer&&offer.id===d.id&&[offer.from,offer.to].includes(p.id)&&Date.now()<offer.until,'换座已失效');
 ensure(typeof d.accept==='boolean'&&(!d.accept||p.id===offer.to),'仅受邀人可确认');
 if(d.accept){
  const a=getPlayer(room,offer.from),b=getPlayer(room,offer.to);
  [room.players[a.seat-1],room.players[b.seat-1]]=[b,a];[a.seat,b.seat]=[b.seat,a.seat];
  a.lobbyReady=b.lobbyReady=false;room.history=[];
 }
 room.exchange=null;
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
  if (room.practice) room.difficulty = 'normal';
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
 const normal=baseDuration(room);
 if(room.weather?.key==='urgent'&&room.phase==='discussion')return Math.ceil(normal*2/3);
 if(room.weather?.key==='fast'&&['rescue','balance','diaochan'].includes(room.phase))return Math.ceil(normal/2);
 return normal;
}
const RHYTHM={
 quick:{night:30,discussion:60,voting:20,revote:20,defense:12,day_result:10},
 standard:{night:45,discussion:120,voting:35,revote:35,defense:20,day_result:20},
 deep:{night:75,discussion:180,voting:60,revote:60,defense:35,day_result:30}
};
function baseDuration(room) {
  const tuned=room.mission||room.story||room.expedition?null:RHYTHM[room.rhythm]?.[room.phase];
  const standard = tuned ?? room.durations?.[room.phase] ?? DURATIONS[room.phase] ?? 0;
  if (!room.auto) return standard;
  if (['bequest','balance'].includes(room.phase) && specialActor(room)?.simulated) return 3;
  if (room.phase === 'intrigue' && room.intrigue.targets.every(id => getPlayer(room,id).simulated)) return 3;
  const solo = room.players.filter(p => !p.simulated).length === 1;
  if (room.autoCollected) return solo ? 3 : 5;
  if (tuned&&!(solo&&room.phase==='defense'&&getPlayer(room,room.council.speaker).simulated))return tuned;
  if (!solo||room.options&&['discussion','voting','revote'].includes(room.phase)) return standard;
  if (room.phase === 'discussion') return room.practice && room.difficulty === 'easy' ? 60 : 30;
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
  if (room.phase === 'draft') {
    chooseHero(room,room.draft.choices[0]);
  } else if (room.phase === 'intrigue') {
    finishIntrigue(room);
  } else if (room.phase === 'balance' || room.phase === 'bequest') {
    if (!room.smartBots || !specialDecision(room)) skipSkill(room,{host:true});
  } else if (room.phase === 'diaochan' || room.phase === 'rescue') {
    if (!room.smartBots || !smartWindow(room)) skipSkill(room, {host: true});
  } else nextPhase(room, false);
  return true;
}

// Only game state travels backwards. Storage revisions, invitation and request receipts survive undo.
const SNAPSHOT_FIELDS = [
  'whispers','weather','omens','scheme','chat','muted','draft','lineup','intrigue','legacyWindow','extraEvents',
  'councilHistory',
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
const CARDS={
 veil:['瞒天过海','首投个人明细次日揭晓',0],watch:['隔岸观火','密查两席首投是否同投一人',2],
 feint:['声东击西','今日投票军令状免于违约评判',0],press:['借刀杀人','请第一席公开表态对第二席的看法',2],
 reply:['反客为主','被当面质询后，免费反问对方一次',0],ward:['无懈可击','自动抵消一次针对你的锦囊',0],
 rest:['以逸待劳','今日多一次发言',0],block:['釜底抽薪','禁止一席今日新提盟约',1]
};
const STAGES=['初入乱世','群雄并起','暗流涌动','奇谋百出','问鼎天下'];
const GIFTS={
 clue:['知己知彼','首日汇总公开质疑与声援'],extra:['能言善辩','首日多一次发言'],
 swap:['锦囊妙计','下一关从两张锦囊中选一张'],forecast:['运筹帷幄','提前得知下一关首日事件'],retry:['东山再起','此后落败可重试一关']
};
const chronicles=[
["桃园结义","liu","关羽","大哥，军中耳目众多。云长与翼德，等你一句话。","与关羽、张飞结盟，一人做盟友，一人做守护目标。","一纸盟书系住三人，北上路上多了两骑。","liu guan zhang cao zhao xiang sima sun"],
["诸侯会盟","cao","荀彧","盟书已立，有人却在暗改粮道。主公，请看今夜之后谁最急着定罪。","首投指中内应并使其当日出局。","假传军令的人露了马脚，虎牢关的战鼓响了。","cao xun zhou liu guan zhao huang sima"],
["三英战吕布","guan","张飞","有人要夜袭大哥，天亮后吕布还会来叫阵。二哥，今夜全看你了！","首夜守住刘备，令他活过吕布首日搦战。","青龙偃月刀横在阵前，三骑并辔归营。","guan liu zhang lv cao xun zhou huang"],
["舌战群儒","zhuge","鲁肃","江东诸公各执一词，孔明可敢当堂质询，争来一位盟友？","发起质询，再取得一份对方接受的结盟。","席上质难渐息，东吴肯与刘备同守长江。","zhuge sun zhou guo sima jia zhao xiang"],
["群英会","zhou","蒋干","公瑾，故人来访，何妨共饮一杯？","反间两人并取得两份不同答复。","酒杯一落，两封密函却指向不同的人。","zhou cao sun guo xun diao huang zhao"],
["火烧赤壁","sun","周瑜","东风将至，主公若要改变军议，只剩这次机会。","发动制衡，令原首位在加投后免于放逐。","江上火起，险些被逐的将领守住了渡口。","sun zhou huang cao liu xun guo xiang"],
["王佐之才","xun","曹操","文若，帐外三封急报，你可有办法缩小查验范围？","用王佐查到至少一名内应，避开遮蔽。","三封急报相互印证，许都的城门及时落锁。","xun cao guan zhao xiang huang sima jia"],
["毒士之谋","jia","密使","同伴已藏进营中。先生，今夜该替谁遮住行迹？","以内应身份施毒计保护另一名内应，使其活到天亮。","烛光渐暗，巡营的人从两人身边走过。","jia xun cao zhuge guo huang zhao zhou"],
["高平陵之变","sima","司马师","父亲，城门已闭。谁趁夜调兵，谁又在按兵不动？","鹰视查到有行动的目标，并赢下此局。","洛阳城门重开，昨夜的调兵令已被收入案卷。","sima cao huang xun zhuge guan zhao sun"]
];
function beginStory(i,gift){
 const row=chronicles[i];ensure(Number.isInteger(i)&&row,'战役不存在');
 const r=createAutoRoom('主将',true,true);
 r.story={i,gift:gift==='voice'?'voice':gift==='clue'?'clue':'',pact:false,asked:false};
 r.difficulty='easy';r.lineup={mode:'custom',ids:row[6].split(' ')};
 r.players[0].lobbyReady=true;start(r);
 const hero=row[1],others=shuffle(row[6].split(' ').filter(x=>x!==hero));
 r.players.forEach((p,n)=>{p.heroId=n?others[n-1]:hero;p.faction='ally'});
 const eligible=shuffle(r.players.slice(1).filter(p=>![0,2].includes(i)||!['liu','guan','zhang'].includes(p.heroId)));
 const spies=i===7?[r.players[0],eligible[0]]:eligible.slice(0,2);
 spies.forEach(p=>p.faction='spy');
 if(gift==='clue')tell(r.players[0],r,'前关密报 · '+heroTitle(r,eligible.at(-1).id)+'是盟军。');
 return r;
}
function storyView(r){
 if(!r.story)return null;
 const {i,gift,pact,asked}=r.story;
 if(r.phase!=='ended')return {i,gift};
 const me=r.players[0],won=r.winner===me.faction,rows=voteHistory(r),nights=r.nightHistory;
 const check=s=>s.actor===me.id&&!s.blocked;
 const task=!![
  pact,
  rows.some(v=>v.executed&&getPlayer(r,v.executed).faction==='spy'&&v.ballots.some(b=>b.voter===me.id&&b.finalTarget===v.executed)),
  nights[0]?.saved&&rows.length&&rows[0].executed!==r.players.find(p=>p.heroId==='liu')?.id,
  pact&&asked,
  r.extraEvents?.some(e=>e.kind==='zhou'&&e.actor===me.id&&e.same===false),
  rows.some(v=>v.balance?.actor===me.id&&v.executed!==v.balance.original),
  nights.some(n=>n.skills.some(s=>check(s)&&s.result==='至少一名内应')),
  nights.some(n=>n.veil&&getPlayer(r,n.veil).faction==='spy'&&n.target!==n.veil),
  won&&nights.some(n=>n.skills.some(s=>check(s)&&s.result==='有行动'))
 ][i];
 return {i,gift,won,task,cleared:task||won};
}
function expedition(r,hero,reward){
 ensure(r.practice&&r.auto&&r.players.length===8,'仅限单人练习');
 let m=r.expedition;
 if(!m){
  ensure(r.phase==='lobby'&&heroPool.includes(hero),'请在大厅点将');
  m={hero,stage:1,lives:0,trail:[]};r.expedition=m;
 }else{
  ensure(r.phase==='ended','本关尚未结束');
  if(m.victory){
   ensure(m.stage<5&&m.offers.includes(reward),'请选择本次奖励');
   m.stage++;if(reward==='retry')m.lives++;
  }else{
   ensure(m.lives>0&&reward==='again','没有重试机会');m.lives--;reward=null;
  }
  clearRound(r);enter(r,'lobby');
 }
 m.gift=m.stage>1?reward:null;m.victory=null;m.offers=[];m.alternate=null;m.forecast=null;
 r.daily=null;r.mission='';r.smartBots=true;r.difficulty=['normal','normal','hard','hard','genius'][m.stage-1];
 r.lineup={mode:m.stage===1?'classic':'random',ids:[]};
 r.kits=m.stage>=4||m.gift==='swap';
 eventsConfig(r,m.stage>=3?'storm':'classic');
 const owner=getPlayer(r,r.ownerId);owner.lobbyReady=true;
 start(r);
 if(m.gift==='forecast'&&r.events.keys.length)m.forecast=shuffle(r.events.keys.filter(k=>k!=='rumor'))[0];
 if(m.gift==='swap')m.alternate=shuffle(r.players.filter(p=>p!==owner))[0].card.key;
}
function award(r){
 const m=r.expedition;
 if(!m||m.victory!==null)return;
 m.victory=r.winner===getPlayer(r,r.ownerId).faction;
 m.trail.push({stage:m.stage,won:m.victory,days:r.day});
 if(m.victory&&m.stage<5)m.offers=shuffle(Object.keys(GIFTS).filter(k=>m.stage>1||k!=='forecast')).slice(0,3);
}
function marchView(r){
 const m=r.expedition;
 if(!m)return;
 const lines=r.council?.speeches||[];
 const signal=m.gift==='clue'&&r.day===1&&r.phase==='discussion'?living(r).map(p=>{
  const on=lines.filter(s=>s.target===p.id);
  return heroTitle(r,p.id)+' '+on.filter(s=>s.stance>0).length+' 疑 / '+on.filter(s=>s.stance<0).length+' 保';
 }).join(' · '):'';
 return {...m,signal,stages:STAGES,gifts:GIFTS,preview:m.forecast&&WEATHER[m.forecast][0],second:m.alternate&&CARDS[m.alternate][0]};
}
function issueCards(r){
 if(!r.kits||r.mission)return;
 const deck=shuffle(Object.keys(CARDS));
 for(const p of r.players)p.card={key:deck.pop(),spent:0};
}
function trickToday(r,key,id){
 return r.council?.cards?.find(c=>c.key===key&&!c.denied&&c.day===r.day&&(!id||c.actor===id));
}
function cardLine(r,p,target,text,stance=0){
 r.council.speeches.push({id:uid(),day:r.day,kind:'discussion',actor:p.id,target,text,stance});
}
function answerCard(r,p,stance){
 const c=r.council?.cards?.find(x=>!x.denied&&x.key==='press'&&x.ids[0]===p.id&&!x.answered);
 ensure(r.phase==='discussion'&&c&&p.alive&&[-1,0,1].includes(stance),'当前没有待回应的锦囊');
 checkpoint(r);c.answered=true;
 cardLine(r,p,c.ids[1],'我对'+heroTitle(r,c.ids[1])+['暂且信任。','保留判断。','仍有疑虑。'][stance+1],stance);
}
function playCard(r,p,ids=[]){
 const key=p.card?.key;
 ensure(r.phase==='discussion'&&p.alive&&key&&!p.card.spent&&key!=='ward','锦囊须在军议中使用，且每局一次');
 const q=r.council.speeches.findLast(s=>s.intent==='interrogate'&&s.target===p.id);
 if(key==='reply'){ensure(q,'须先受到当面质询');ids=[q.actor]}
 ensure(Array.isArray(ids)&&ids.length===(key==='reply'?1:CARDS[key][2])&&new Set(ids).size===ids.length&&ids.every(id=>id!==p.id&&getPlayer(r,id).alive),'请选择不同的其他存活席位');
 if(key==='feint')ensure(r.declarations.some(x=>x.actor===p.id&&x.day===r.day&&['vote','abstain'].includes(x.kind)),'请先立下投票或弃票军令状');
 checkpoint(r);
 const counter=ids.slice(0,key==='press'?1:2).map(id=>getPlayer(r,id)).find(x=>x.card?.key==='ward'&&!x.card.spent);
 p.card.spent=r.day;
 if(counter)counter.card.spent=r.day;
 const record={key,actor:p.id,ids,day:r.day,denied:counter?.id};
 (r.council.cards??=[]).push(record);
 log(r,heroTitle(r,p.id)+'发动「'+CARDS[key][0]+'」'+(counter?'，被'+heroTitle(r,counter.id)+'的无懈可击抵消。':key==='block'?'，'+heroTitle(r,ids[0])+'今日不能发起新盟约。':'。'));
 if(counter)return;
 if(key==='reply'||key==='press'){
  const peer=getPlayer(r,ids[0]),subject=ids[1]||p.id;
  cardLine(r,p,peer.id,heroTitle(r,peer.id)+'，'+(key==='reply'?'你既质询我，可敢说明你的依据？':'请表明对'+heroTitle(r,subject)+'的态度。'));
  if(peer.simulated){
   const n=botSuspicion(r,peer).get(subject)||0;
   if(key==='press')answerCard(r,peer,Math.abs(n)<6?0:Math.sign(n));
   else cardLine(r,peer,subject,n>10?'我仍有疑心，容我等到揭票再断。':'我只想听你说清原委。');
  }
 }
}
function botCards(r,bots){
 for(const p of bots){
  const k=p.card?.key;
  if(!k||p.card.spent||['ward','reply'].includes(k)||r.day===1&&randomInt(100)<52)continue;
  if(k==='feint'&&!r.declarations.some(x=>x.actor===p.id&&x.day===r.day&&['vote','abstain'].includes(x.kind)))continue;
  const ids=shuffle(living(r).filter(x=>x!==p).map(x=>x.id)).slice(0,CARDS[k][2]);
  if(ids.length===CARDS[k][2])playCard(r,p,ids);
 }
}
function reportWatch(r,ballots){
 const w=trickToday(r,'watch');if(!w)return;
 const [a,b]=w.ids.map(id=>ballots.find(x=>x.voter===id)?.originalTarget);
 tell(getPlayer(r,w.actor),r,'隔岸观火 · '+w.ids.map(id=>heroTitle(r,id)).join('与')+(a&&a===b?'同投一人。':'未同投一人。'));
}

function tableScore(room,p){
 const finished=room.phase==='ended'&&!!room.winner;
 const games=(p.tableGames||0)+Number(finished),wins=(p.tableWins||0)+Number(finished&&p.faction===room.winner);
 return {games,wins,losses:games-wins};
}
function clearRound(room) {
  room.weather=null;room.omens=[];
  room.scheme=null;
  room.draft=null;
  room.intrigue = null;
  room.legacyWindow = null;
  room.extraEvents = [];
  room.rulesVersion = RULES;
  room.dealId = null;
  room.winner = null;
  room.exchange=null;room.whispers=[];room.chat=[];room.muted=[];
  room.day = 0;
  room.logs = [];
  room.night = null;
  room.council = null;
  room.lastVote = null;
  room.voteHistory = [];
  room.declarations = [];
  room.councilHistory = [];
  room.nightHistory = [];
  room.botMemory = {};
  for (const player of room.players) {
    player.lobbyReady = !!player.simulated;
    if (room.auto) player.readCard = false;
    player.alive = true;
    if(player.proxy){delete player.proxy;player.simulated=false;player.lobbyReady=false}
    delete player.farewell;delete player.lastChat;
    delete player.retired;delete player.card;
    player.heroId = null;
    player.faction = null;
    player.skillUsed = false;
    player.messages = [];
  }
}
const LEVELS = {
  easy: {name:'初出茅庐', bluff:15, hint:'军议 60 秒，内应较少说谎。自由练习首夜免遭暗杀。'},
  normal: {name:'群雄逐鹿', bluff:60, hint:'军议 30 秒。武将结合技能、发言和票簿判断。'},
  genius:{name:'天纵奇才',bluff:86,hint:'推演内应组合，复核历次投票并预判残局。'},
  hard: {name:'运筹帷幄', bluff:78, hint:'内应更善伪装，众将会抓住失信记录，集中投向高嫌疑席。'}
};
const ROAD=['lettertrap','edict','hulao','gaoping','chain','guandu','chibi','wuzhang'];
function marchProgress(r){
 if(!ROAD.includes(r.mission)||r.phase==='lobby')return '';
 const me=getPlayer(r,r.ownerId),day=r.day,used=me.skillUsed?'已发动':'待发动';
 const poll=r.extraEvents?.find(e=>e.kind==='zhou'&&e.actor===me.id&&e.same!==null);
 const talked=[...(r.councilHistory||[]).filter(c=>c.day===poll?.day).flatMap(c=>c.lines),...(day===poll?.day?r.council?.speeches||[]:[])].some(s=>s?.actor===me.id&&s.intent||s?.askedBy===me.id);
 const v=voteHistory(r),trap=v.find(x=>x.day===poll?.day);
 const progress={
  lettertrap:poll?'反间已收齐 · '+(talked?'已发言':'须当日发言')+(trap?(trap.executed?' · 已放逐':' · 无人出局'):''):'先发动反间，等两人密选',
  edict:'共患难'+used+' · 先核实最高票者的公开发言',
  chain:'离间'+used+' · 留意公开约票的两席',
  gaoping:'首投已结算 '+Math.min(2,v.length)+'/2 日 · 避免成为最高票',
  guandu:'前两日已结算 '+v.filter(x=>x.day<=2).length+'/2 · 挟令'+used,
  hulao:'搦战'+used+' · '+(me.alive?'仍在场':'已离席'),
  wuzhang:'观星'+used+' · 全场剩余 '+living(r).length+' 席'
 };
 progress.chibi=progress.lettertrap+(poll?' · 第 '+(poll.day+1)+' 日结束前投中内应':'');
 return progress[r.mission];
}
const CAMPAIGNS={
 edict:{hero:'liu',name:'衣带密诏',roster:'liu cao zhuge zhang guan sun sima lv',story:'夜半，密诏从衣带中拆出。刘备须从众议声中救下真正的盟友。',goal:'首夜免袭。发动共患难替一名盟军出局。',bonus:['被救者存活至终局','盟军获胜']},
 chain:{hero:'diao',side:'spy',name:'连环计',roster:'diao lv zhou sun cao guan guo zhao',story:'红烛将尽，营中争端已起。貂蝉潜入军帐，借同票之势扰乱放逐。',goal:'以内应身份发动离间并命中同票。',bonus:['当日放逐盟军','内应获胜']},
 lettertrap:{hero:'zhou',side:'spy',name:'蒋干盗书',roster:'zhou cao guan diao zhuge guo zhao sun',story:'案上一封疑书，引得诸将互相猜忌。周瑜暗中试探，再将众议引向盟军。',goal:'以内应身份收齐反间回答，当日发言并促成一名盟军出局。',bonus:['反间答案不同','内应获胜']},
 gaoping:{hero:'sima',side:'spy',name:'高平陵之变',roster:'sima cao liu zhang lv diao guan zhuge',story:'城门紧闭，群臣不知军令出自谁手。司马懿须隐藏意图，待时而动。',goal:'以司马懿的内应阵营取胜。',bonus:['前两日首投均未并列或独占最高票','两名内应都活到终局']},
 hulao:{hero:'lv',name:'虎牢关之战',roster:'lv liu zhang guan cao diao sima zhao',story:'关前战鼓催阵。先锋吕布须当众点将，逼内应应战。',goal:'首夜免袭。搦战并活过那轮放逐。',bonus:['对手是内应且被放逐','盟军获胜']},
 guandu:{hero:'cao',name:'官渡疑云',roster:'cao guo sima zhang guan liu sun zhao',story:'乌巢粮道泄密，军报只够撑过两日。曹操须在第二日落幕前锁定内应。',goal:'首夜免袭。前两日内投中被放逐的内应，或以挟令双票投中内应。',bonus:['用挟令的双票命中当日被放逐的内应','盟军获胜']},
 chibi:{hero:'zhou',name:'赤壁暗谋',roster:'zhou sun cao guo diao zhuge zhao guan',story:'连营灯火忽明忽暗。周瑜设下反间计，须辨出谁在借风点火。',goal:'首夜免袭。收齐反间密选，当天发言，最迟次日投中内应。',bonus:['两人密选不同','盟军获胜']},
 wuzhang:{hero:'zhuge',name:'五丈原残局',roster:'zhuge sima guan zhao cao guo liu zhang',story:'粮道已断，两名盟军离营。四名盟军对两名内应，一步之差便会失守。',goal:'首夜免袭。以四对二的残局赢得盟军胜利。',bonus:['观星未被打断','本人存活至终局']}
};
const MISSIONS = {
  ...CAMPAIGNS,
  escort:{name:'长坂援军',hero:'zhao',replace:'guan',goal:'以赵云发动龙胆，成功代一名盟军承受暗杀。'},
  inquiry:{name:'赤壁问心',hero:'zhou',replace:'zhang',goal:'反间得到不同答案后，在当天投中并放逐一名内应。'},
  letter:{name:'临终密信',hero:'guo',replace:'zhuge',goal:'郭嘉出局后用遗计查出内应，之后该内应被放逐。'},
  balance:{name:'江东再议',hero:'sun',replace:'lv',goal:'用制衡改判，保住原本领票的盟军，并放逐另一人。'},
  stars:{name:'卧龙出山', hero:'zhuge', goal:'以诸葛亮完成一次有效观星，并带领盟军获胜。'},
  lone:{name:'孤身入局', hero:'sima', goal:'司马懿是仅存的内应。从四名盟军包围中逆转取胜。'},
  duel:{name:'辕门搦战', hero:'lv', goal:'以吕布挑战一名内应，并在当日放逐对方。'},
  guard:{name:'义薄云天', hero:'guan', goal:'以关羽成功挡下一次暗杀，并赢得盟军胜利。'}
};
function setupMission(room) {
  const mission = MISSIONS[room.mission];
  if (!room.practice || !mission) return;
  const owner = getPlayer(room,room.ownerId);
  if(mission.roster){
    const ids=mission.roster.split(' ');
    room.players.forEach((p,i)=>p.heroId=ids[i]);
    log(room,mission.story);
  }
  if(mission.replace)room.players.find(p=>p.heroId===mission.replace).heroId=mission.hero;
  const hero = room.players.find(p => p.heroId === mission.hero);
  [owner.heroId,hero.heroId] = [hero.heroId,owner.heroId];
  const faction = room.mission === 'lone' || mission.side==='spy' ? 'spy' : 'ally';
  if (owner.faction !== faction) {
    const substitute = shuffle(room.players.filter(p => p.faction === faction))[0];
    [owner.faction,substitute.faction] = [substitute.faction,owner.faction];
  }
  if(room.mission==='wuzhang'){
    for(const p of shuffle(room.players.filter(p=>p!==owner && p.faction==='ally')).slice(0,2)){
      p.alive=false;p.retired=true;
    }
  }
  if (room.mission === 'lone') {
    const allies = shuffle(room.players.filter(p => p.faction === 'ally'));
    for (const player of room.players) {
      if (player !== owner && (player.faction === 'spy' || allies.slice(0,2).includes(player))) {
        player.alive = false;
        player.retired = true;
      }
    }
    log(room, '残局开场，两名盟军和一名内应已出局，五人继续军议。');
  }
}
function campaignScore(room){
 if(!room.practice||!CAMPAIGNS[room.mission]||room.phase!=='ended')return null;
 const owner=getPlayer(room,room.ownerId),me=owner.id,won=room.winner==='ally';
 const votes=voteHistory(room),spy=id=>!!id&&getPlayer(room,id).faction==='spy';
 const hit=b=>b.voter===me&&spy(b.finalTarget);
 const duel=votes.find(v=>v.duel?.[0]===me);
 const poll=room.extraEvents?.find(e=>e.kind==='zhou'&&e.actor===me&&e.same!==null);
 const lines=room.councilHistory.find(c=>c.day===poll?.day)?.lines||(room.day===poll?.day?room.council?.speeches:[])||[];
 const rescue=votes.find(v=>v.executed===me&&v.saved&&!spy(v.saved));
 const discord=votes.find(v=>v.diaochan?.hit);
 const trap=votes.find(v=>v.day===poll?.day);
 const conditions={
   edict:[!!rescue,!!rescue&&getPlayer(room,rescue.saved).alive,won],
   chain:[!!discord,!!discord?.executed&&!spy(discord.executed),!won],
   lettertrap:[!!trap?.executed&&!spy(trap.executed)&&lines.some(s=>s.actor===me&&s.intent||s.askedBy===me),poll?.same===false,!won],
   gaoping:[!won,!votes.slice(0,2).some(v=>v.counts[me]>0&&v.counts[me]===Math.max(...Object.values(v.counts))),living(room).filter(p=>p.faction==='spy').length===2],
   hulao:[!!duel&&duel.executed!==me,!!duel&&duel.executed===duel.duel[1]&&spy(duel.executed),won],
   guandu:[votes.some(v=>v.day<=2&&((v.revote||v).ballots.some(b=>hit(b)&&b.finalTarget===v.executed)||v.ballots.some(b=>hit(b)&&b.weight===2))),
   votes.some(v=>v.ballots.some(b=>hit(b)&&b.weight===2&&b.finalTarget===v.executed)),won],
   chibi:[!!poll&&lines.some(s=>s.actor===me&&s.intent||s.askedBy===me)&&votes.some(v=>v.day>=poll.day&&v.day<=poll.day+1&&[...v.ballots,...(v.revote?.ballots||[])].some(hit)),poll?.same===false,won],
   wuzhang:[won,room.nightHistory.some(n=>n.skills.some(s=>s.actor===me&&!s.blocked)),owner.alive]
 }[room.mission];
 return {stars:conditions[0]?conditions.filter(Boolean).length:0,conditions};
}
function missionResult(room) {
  if (!room.practice || !room.mission || room.phase !== 'ended') return null;
  const owner = getPlayer(room,room.ownerId);
  const won = owner.faction === room.winner;
  if(CAMPAIGNS[room.mission])return campaignScore(room).stars>0;
  switch (room.mission) {
    case 'escort':return room.nightHistory.some(n=>n.escort===owner.id);
    case 'inquiry':return room.extraEvents.some(e=>e.kind==='zhou' && e.actor===owner.id && e.same===false &&
      voteHistory(room).some(v=>v.day===e.day && v.executed && getPlayer(room,v.executed).faction==='spy' &&
        (v.revote || v).ballots.some(b=>b.voter===owner.id && b.finalTarget===v.executed)));
    case 'letter':return room.extraEvents.some(e=>e.kind==='guo' && e.actor===owner.id && getPlayer(room,e.checked).faction==='spy' &&
      voteHistory(room).some(v=>v.day>=e.day && v.executed===e.checked));
    case 'balance':return voteHistory(room).some(v=>v.balance?.actor===owner.id && v.executed && v.candidate && v.candidate!==v.balance.original &&
      v.executed!==v.balance.original && getPlayer(room,v.balance.original).faction==='ally');
    case 'stars': return won && room.nightHistory.some(n => n.skills.some(s => s.actor === owner.id && !s.blocked));
    case 'lone': return won && owner.alive;
    case 'duel': return voteHistory(room).some(v => v.duel?.[0] === owner.id && v.executed === v.duel[1]
      && getPlayer(room,v.executed).faction === 'spy');
    case 'guard': return won && room.nightHistory.some(n => n.saved);
    default: return null;
  }
}
function dailyChallenge(now=Date.now()){
 const day=Math.floor((now+28800000)/86400000);
 const list=Object.keys(CAMPAIGNS);
 return {day,mission:list[day%list.length],difficulty:['normal','hard','easy','genius'][(day+Math.floor(day/8))%4]};
}
function practiceSettings(room) {
  if (!room.practice) return null;
  return {today:dailyChallenge(),daily:room.daily||null,difficulty:room.difficulty || 'normal', mission:room.mission || '', passed:missionResult(room), campaign:campaignScore(room),progress:marchProgress(room),
    levels:Object.entries(LEVELS).map(([id,{name,hint}]) => ({id,name,hint})),
    challenges:Object.entries(MISSIONS).map(([id,m]) => ({id,...m,order:ROAD.indexOf(id)+1}))};
}

const classicIds=HEROES.map(h=>h.id);
const heroPool=ALL_HEROES.map(h=>h.id);
// A secret opinion poll is useful, but cannot establish an alignment by itself.
function scarceIntel(ids) {
  return !ids.includes('zhuge') && !ids.includes('guo');
}
function recommended(ids) {
  const count=list=>list.filter(h=>ids.includes(h)).length;
  return count(['zhuge','sima','guo','xun'])>0 && !(scarceIntel(ids) && count(['lv','diao','sun'])===3) && count(['liu','guan','zhao'])<=2 && count(['cao','lv','diao','sun','huang'])<=3;
}
function lineupAdvice(ids) {
  const n=group=>group.filter(id=>ids.includes(id)).length;
  const info=n(['zhuge','sima','guo','xun']), control=n(['diao','lv','sun','cao','huang']), guard=n(['zhao','liu','guan']);
  const advice=!info?'建议换入诸葛亮或司马懿提供线索。':!ids.includes('zhuge')&&control>=3?'改票手段多，建议用诸葛亮替换一名控票武将。':guard>2?'保护过多，可换入查验武将。':'可按喜好调整，郭嘉需要出局才能查验。';
  return {info,control,guard,advice};
}
// Weigh one public claim per source. An accusation remains a claim, even for a daytime hero.
const TRAITS={xiang:['不惧围困，伺机反击',3,4,5,4,4,2],xun:['审察群议，逐一排疑',4,5,2,2,1,3],huang:['守阵待机，一箭定局',3,4,4,3,3,2],jia:['静察疑点，隐蔽意图',1,5,2,4,2,5],"cao":["宁疑勿纵，善用试探",1,5,4,4,4,5],"liu":["宽仁重诺，先听辩解",5,2,1,3,1,2],"zhuge":["逐条核证，谋定后动",3,5,2,1,2,3],"sima":["耐心观望，伺机发难",1,5,1,1,1,5],"guan":["重诺守义，追究背约",4,3,3,3,4,1],"zhang":["直言快语，受激必争",3,2,5,5,5,1],"lv":["好胜敢斗，当面还击",2,2,5,5,4,3],"diao":["善解人意，借力周旋",3,4,2,3,3,5],"zhao":["慎选同伴，出手护人",4,4,2,2,1,1],"zhou":["争先定调，针锋相对",2,4,5,3,4,4],"guo":["另辟蹊径，敢押险招",3,3,4,5,2,4],"sun":["权衡利害，择机转向",3,4,3,2,2,3]};
function disposition(id,faction){
 const [style,trust,vigilance,attack,risk,grudge,deceit]=TRAITS[id];
 const spy=faction==='spy';
 return {style,trust:spy?Math.max(1,trust-1):trust,vigilance,attack,risk,grudge,deceit:spy?deceit:0};
}
// The tempo is drawn once per deal, independently of faction. Keep it through reconnects.
function nature(p,day=1){
 const base=disposition(p.heroId,p.faction),m=p.tempo||0;
 const clamp=n=>Math.max(1,Math.min(5,n));
 const late=p.heroId==='sima'?(day===1?-1:2):0;
 return {...base,attack:clamp(base.attack+m+late),risk:clamp(base.risk+m),
   trust:clamp(base.trust-m),vigilance:clamp(base.vigilance-m),
   deceit:base.deceit?clamp(base.deceit+m):0,
   pace:['沉着','持中','果决'][m+1],eagerness:6*m+2*(base.risk-3)+late*3};
}
function intelWeight(room,bot,add) {
  const hasSeer=room.players.some(p=>p.heroId==='zhuge');
  const seen=new Set();
  for(const s of room.council?.speeches||[]){
    if(!s.stance||seen.has(s.actor)||s.actor===bot.id||earlierConflict(room,s.actor))continue;
    const t=room.players.find(p=>p.id===s.target);
    if(!t?.alive)continue;
    if(s.source==='sima' && heroOf(room,t).timing!=='night')add(t.id,s.stance>0?32:-9);
    else if(s.source==='guo')add(t.id,32*s.stance);
    else if(s.source==='guan' && s.stance<0)add(t.id,-26);
    else continue;
    seen.add(s.actor);
  }
  // A living non-night hero surviving the usual attacks is only weak circumstantial evidence.
  for(const p of living(room)){
    if(room.day>1 && ['guan','sima','cao','zhuge'].includes(p.heroId))add(p.id,Math.min(33,(hasSeer?6:scarceIntel(room.players.map(x=>x.heroId))?12:6)*(room.day-1)));
  }
}
function setLineup(room,mode,ids) {
  ensure(room.phase==='lobby' && ['classic','random','custom','draft'].includes(mode),'请在准备时选择有效阵容');
  if(mode==='custom') ensure(Array.isArray(ids) && ids.length===8 && new Set(ids).size===8 && ids.every(id=>heroPool.includes(id)),'请选八位不同的武将');
  // Flag the pattern seen in the fixed-roster replays, while still allowing experimental tables.
  const watch=mode==='custom' && !ids.includes('zhuge') && (ids.includes('liu') || !ids.includes('guo'));
  room.lineup={mode,ids:mode==='custom'?ids.slice():[],assessment:mode==='custom'?lineupAdvice(ids):null,watch,warning:mode==='custom'&&!recommended(ids)};
  room.mission='';room.daily=null;
  room.history=[];
  for(const p of room.players) if(!p.simulated)p.lobbyReady=false;
}
function draftStep(room) {
  const d=room.draft;
  while(d.picked.length<8){
    d.choices=shuffle(heroPool.filter(id=>!d.picked.includes(id))).slice(0,3);
    if(!room.players[d.picked.length].simulated)return enter(room,'draft');
    d.picked.push(d.choices[0]);
  }
  room.draft=null;
  deal(room,d.picked);
}
function chooseHero(room,id){
  ensure(room.phase==='draft' && room.draft.choices.includes(id),'请从本次三位武将中选择');
  checkpoint(room);
  room.draft.picked.push(id);
  draftStep(room);
}
function start(room) {
  ensure(room.phase === 'lobby', '当前不是准备阶段');
  ensure(room.players.length === 8, '需要八名玩家全部入席');
  ensure(room.players.every(readyAtTable), '请等所有玩家准备好再发放身份');
  if(room.daily)ensure(room.daily.day===dailyChallenge().day,'已跨日，请重新点选今日演武或普通战役');
  checkpoint(room);
  clearRound(room);
  const {mode,ids}=room.lineup || {};
  if(mode==='draft'){
    room.draft={picked:[],choices:[]};
    return draftStep(room);
  }
  let heroes;
  if(mode==='random') {
    do { heroes=shuffle([...heroPool]).slice(0,8); } while(!recommended(heroes));
  } else heroes=shuffle([...(mode==='custom'?ids:classicIds)]);
  deal(room,heroes);
}
function deal(room,heroes){
  if(room.expedition){
    const id=room.expedition.hero,i=heroes.indexOf(id);
    if(i>=0)heroes[i]=heroes[0];
    heroes[0]=id;
  }
  const factions = shuffle(['ally','ally','ally','ally','ally','ally','spy','spy']);
  room.players.forEach((player, index) => {
    player.heroId = heroes[index];
    player.faction = factions[index];
    player.tempo=randomInt(3)-1;
    if (room.auto) player.readCard = player.simulated;
  });
  room.gameNo++;
  setupMission(room);issueCards(room);
  enter(room, 'reading');
  // Undoing a deal and dealing again may repeat the same game number.
  room.dealId = room.stepId;
  log(room, `第 ${room.gameNo} 局身份已发放。请私下看牌，${room.auto ? '全员确认后自动开启第一夜' : '等主持人开启第一夜'}。`);
}
const TIDES=['fog','drums','messenger','urgent','beacon','renew'];
const WEATHER={
 fog:['大雾弥漫','首投只公布计数，次日或终局揭晓明细。'],
 urgent:['军情告急','本日军议限时缩短三分之一。'],
 candle:['秉烛夜谈','每席多一次发言机会。'],
 discipline:['军纪严明','日结时专列首投承诺与履约情况。'],
 league:['群雄会盟','每席今天可发起两次盟约。'],
 rumor:['营中流言','旧日原话重现，邀众人评议。'],
 fast:['兵贵神速','离间、制衡与共患难窗口减半。'],
 drums:['战鼓齐鸣','同票自辩额外增加一轮。'],
 messenger:['密使来访','每人可再主动发起一次密谈。'],
 beacon:['烽火连营','今日首次点将质询不占发言名额。'],
 renew:['盟书重订','双人盟约可提出一次解约，双方同意后免除履约义务。']
};
const simpleRules=r=>r.preset==='beginner'&&!r.mission&&!r.story&&!r.expedition;
function selectRules(r,preset){
 ensure(r.phase==='lobby'&&!r.story&&!r.expedition&&!r.mission&&['beginner','standard','strategy','custom'].includes(preset),'请在自由开局前选择规则');
 r.preset=preset;
 r.kits=preset==='strategy';
 eventsConfig(r,r.kits?'tides':'classic');
 if(r.auto){
  r.smartBots=true;
  r.difficulty=preset==='beginner'?'easy':'normal';
  if(r.options)r.options.level=r.difficulty;
 }
}
function eventsConfig(room,mode,keys){
 ensure(room.phase==='lobby'&&['classic','storm','custom','tides'].includes(mode),'请在准备阶段选择玩法');
 const pool=mode==='custom'?keys:mode==='classic'?[]:mode==='tides'?TIDES:Object.keys(WEATHER).slice(0,8);
 ensure(Array.isArray(pool)&&pool.length<=Object.keys(WEATHER).length&&(mode!=='custom'||pool.length)&&new Set(pool).size===pool.length&&pool.every(k=>typeof k==='string'&&Object.hasOwn(WEATHER,k)),'请选择不同的有效事件');
 room.events={mode,keys:[...pool]};room.history=[];
 for(const p of room.players)if(!p.simulated)p.lobbyReady=false;
}
function drawWeather(room){
 room.weather=null;
 if(!room.events?.keys?.length||room.mission||room.omens.length>=2)return;
 const lines=(room.councilHistory||[]).flatMap(d=>d.lines).filter(l=>l.kind==='discussion'&&l.text);
 const keys=room.events.keys.filter(k=>!room.omens.some(e=>e.key===k)&&(k!=='rumor'||lines.length));
 if(!keys.length)return;
 const key=(room.day===1&&room.expedition?.forecast)||keys[randomInt(keys.length)],e={key,day:room.day};
 if(key==='rumor'){
  const l=lines[randomInt(lines.length)];e.quote={actor:l.actor,text:l.text,day:l.day};
 }
 room.weather=e;room.omens.push(e);
 log(room,'战场风云 · '+WEATHER[key][0]+'。'+WEATHER[key][1]);
}
const turnLimit=(room,id)=>(room.story?.gift==='voice'&&id===room.ownerId?1:0)+(room.weather?.key==='candle'?4:3)+(id&&trickToday(room,'rest',id)?1:0)+(room.day===1&&room.expedition?.gift==='extra'&&id===room.ownerId?1:0);
const treatyLimit=room=>room.weather?.key==='league'?2:1;
function beginNight(room) {
  room.scheme=null;
  rememberCouncil(room);
  room.day++;
  drawWeather(room);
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
    enter(room, 'ended');award(room);
    log(room, room.winner === 'ally' ? '内应全部出局，盟军获胜！' : '内应人数达到或超过盟军，内应获胜！');
  }
}
function validateTargets(room, player, targets, kind) {
  ensure(Array.isArray(targets), '请选择目标');
  const count = kind==='threeOthers'?3:kind.startsWith('two') ? 2 : kind === 'none' ? 0 : 1;
  ensure(targets.length === count, `需要选择 ${count} 名目标`);
  ensure(new Set(targets).size === targets.length, '目标不能重复');
  for (const id of targets) {
    ensure(getPlayer(room, id).alive, '只能选择存活玩家');
    if (kind === 'other' || kind.endsWith('Others')) ensure(id !== player.id, '这个技能不能选择自己');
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
  const jia=living(room).find(p=>p.heroId==='jia'&&p.id!==blocked);
  const veil=jia&&skills[jia.id]?.targets[0];
  const actions = new Set([...Object.keys(skills), executor.id]);
  let protectedId = null;
  let escort = null;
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
    if(['xun','zhuge','sima'].includes(player.heroId)&&veil&&targets.includes(veil)){
      record('情报受阻');tell(player,room,'查验未果 · 情报受阻。',{obscured:true});continue;
    }
    switch (player.heroId) {
      case 'jia':record('遮蔽生效');tell(player,room,'毒计已布下。');break;
      case 'xiang':{
        const fallen=target===player&&!actors.some(p=>p.id!==blocked&&['guan','zhao'].includes(p.heroId)&&skills[p.id].targets[0]===id);
        const result=!fallen?'未触发':first.id===veil?'情报受阻':actions.has(first.id)?'有行动':'无行动';
        record(result);
        if(fallen)log(room,'孙尚香临终发动枭姬 · '+heroTitle(room,first.id)+'当夜'+result);
        tell(player,room,'枭姬 · '+result);break;
      }
      case 'xun':{
        const any=targets.some(t=>getPlayer(room,t).faction==='spy');
        const result=any?'至少一名内应':'均为盟军';
        record(result);remember({skill:'xun',targets,any});
        tell(player,room,'王佐 · '+targets.map(t=>heroTitle(room,t)).join('、')+'中'+result,{hero:'xun',skill:'王佐',targets,any});break;
      }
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
      case 'zhao':
        escort = {actor:player, target:first.id};
        record('护卫待命');
        break;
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
  const rescued = escort?.target === target.id && protectedId !== target.id;
  const victim = rescued ? escort.actor : target;
  if (escort) {
    const event = events.find(e => e.actor === escort.actor.id);
    event.result = rescued ? '代为阵亡' : protectedId === escort.target && escort.target === target.id ? '守义先行挡刀' : '护卫目标未遇暗杀';
    tell(escort.actor,room,'「龙胆」' + event.result);
  }
  if (hasDeclarations(room)) room.nightHistory.push({
    ...(veil?{veil}:{}), ...(rescued ? {escort:victim.id} : {}),
    day: room.day, executor: executor.id, target: target.id, saved: protectedId === target.id, skills: events
  });
  if (protectedId === target.id) log(room, '昨夜无人阵亡。');
  else {
    victim.alive = false;victim.farewell=Date.now()+15000;
    const reason = rescued ? '赵云发动龙胆，代' + heroTitle(room,target.id) + '阵亡' : victim.name + '（' + heroTitle(room,victim.id) + '）阵亡';
    log(room, '昨夜 ' + reason + '，阵营为' + (victim.faction === 'ally' ? '盟军' : '内应') + '。请留 15 秒遗言。');
  }
  enter(room, 'discussion');
  checkWinner(room);
  if (openLegacy(room, victim, 'discussion')) return;
  if (room.auto && room.smartBots && room.phase === 'discussion') smartDiscussion(room);
}

// History stores completed earlier days, while lastVote remains the one mutable current record.
// This avoids diverging copies after JSON round trips, including a save while Liu Bei is deciding.
function voteHistory(room) {
  if(!room.lastVote)return [];
  const v=room.lastVote;
  const concealed=room.weather?.key==='fog'&&room.day===v.day&&room.phase!=='ended';
  const mask=room.day===v.day&&room.phase!=='ended'&&v.cards?.find(x=>x.key==='veil')?.actor;
  if(mask&&!concealed)return [...(room.voteHistory||[]),{...v,ballots:v.ballots.map(b=>b.voter===mask?{voter:mask,masked:true}:b),pacts:v.pacts?.filter(x=>x.actor!==mask),forced:v.forced.filter(id=>id!==mask),diaochan:null}];
  return [...(room.voteHistory||[]),concealed?{...v,fog:true,ballots:[],forced:[],diaochan:null,swap:null,pacts:[]}:v];
}
// Only compare a claim with the corresponding day's evidence once the game ends.
function recap(room, votes) {
  const nights = room.nightHistory;
  const verdicts = room.declarations.map(claim => {
    const {day, actor, kind, target} = claim;
    if (kind === 'vote' || kind === 'abstain') {
      const ballot = votes.find(v => v.day === day);
      const actual = ballot.ballots.find(b => b.voter === actor).originalTarget;
      if(ballot.cards?.some(x=>x.key==='feint'&&x.actor===actor))return {...claim,actual,match:null,reason:'feint'};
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
  const tactics=(room.councilHistory||[]).flatMap(h=>h.review||[]).concat(room.council?.review||[]);
  return {nights, verdicts,tactics,extraEvents:room.extraEvents || []};
}
function finalizeExile(room, replacement = null) {
  const record = room.lastVote;
  if(room.council?.pacts?.length)record.pacts=auditPacts(room,record);
  if (record.candidate) {
    const candidate = getPlayer(room, record.candidate);
    const player = replacement || candidate;
    player.alive = false;
    record.executed = player.id;player.farewell=Date.now()+15000;
    record.saved = replacement ? candidate.id : null;
    if (replacement && room.council) room.council.rescueId = uid();
    const event = replacement ? `${player.name} 发动「共患难」，代 ${candidate.name} 出局` : `${player.name} 被放逐`;
    log(room, `${event}，阵营为${player.faction === 'ally' ? '盟军' : '内应'}。`);
  } else {
    log(room, record.tie ? '最高票并列，无人被放逐。' : '全员弃票，无人被放逐。');
  }
  enter(room, 'day_result');
  checkWinner(room);
  if (record.executed) openLegacy(room, getPlayer(room,record.executed), 'day_result');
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
  log(room, room.weather?.key==='fog'||trickToday(room,'veil')?'貂蝉发动「离间」，明细次日公布。':`貂蝉发动「离间」，${first.name} 与 ${second.name} ${result}。`);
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
  if(room.weather?.key==='drums'&&!council.encore){
    council.encore=true;log(room,'战鼓齐鸣，再辩一轮。');return startDefense(room,council.tied[0]);
  }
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
    reportWatch(room,ballots);
    room.lastVote = {
      day: room.day, ...(room.council.pin?{pin:room.council.pin}:{}), ...(room.council.cards?{cards:room.council.cards}:{}), ballots, counts, forced, duel: room.council.duel, swap, diaochan, revote: null,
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
  const sun = living(room).find(p => p.heroId === 'sun' && !p.skillUsed);
  const second = Math.max(0, ...Object.values(counts).filter(n => n < max));
  if (!revote && sun && second > 0) {
    room.council.shortlist = living(room).filter(p => counts[p.id] >= second).map(p => p.id);
    return enter(room,'balance');
  }
  offerRescue(room);
}
function offerRescue(room) {
  const candidate = getPlayer(room,room.lastVote.candidate);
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
  if (room.phase === 'bequest') return leaveLetter(room,player,targets);
  ensure(player.alive, '出局玩家不能发动技能');
  ensure(!player.skillUsed, '本局技能已经使用');
  const hero = heroOf(room, player);
  ensure(hero && hero.timing === room.phase, '当前不是该技能的发动时机');
  if (room.phase === 'night') return submitNight(room, player, {useSkill: true, targets});
  validateTargets(room, player, targets, hero.type);
  checkpoint(room);
  player.skillUsed = true;
  switch (player.heroId) {
    case 'huang':{
      const peer=getPlayer(room,targets[0]);
      room.council.pin=peer.id;
      log(room,'黄忠定军 · '+heroTitle(room,peer.id)+'须提前锁定首投。');
      if(peer.simulated)vote(room,peer,smartVote(room,peer,room.council.duel||living(room).map(x=>x.id)));
      return;
    }
    case 'zhou': return startIntrigue(room,player,targets);
    case 'sun': {
      const c = room.council;
      room.lastVote.balance = {actor:player.id, original:room.lastVote.candidate, candidates:c.shortlist};
      room.lastVote.candidate = null;
      c.tied = c.shortlist;
      c.doubleVoter = null;
      c.votes = {};
      c.forced = [];
      log(room,'孙权发动制衡，最高与次高票者重新受投。');
      return enter(room,'revote');
    }
    case 'cao':
      room.council.doubleVoter = player.id;
      room.council.doubleId = uid();
      log(room, `${player.name}（曹操）发动「挟令」，本轮首投两票。`);
      break;
    case 'lv':
      room.council.duel = [player.id, targets[0]];
      room.council.duelId = uid();
      const pinned=room.council.pin;
      if(pinned&&room.council.votes[pinned]&&!room.council.duel.includes(room.council.votes[pinned]))delete room.council.votes[pinned];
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
  const pinned=room.council?.pin===player.id&&!revote;
  if(pinned)ensure(!(player.id in room.council.votes),'定军已锁定首投');
  ensure((room.phase === 'voting' || revote || pinned&&room.phase==='discussion') && player.alive, '当前无法投票');
  if (target) {
    ensure(getPlayer(room, target).alive, '只能投存活玩家');
    if (revote) ensure(room.council.tied.includes(target), room.lastVote?.balance ? '制衡加投只能投给指定候选人' : '加投只能投给并列者');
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
async function roomPassword(room,value,creating=false){
 if(creating&&!value||!creating&&!room.lock)return;
 ensure(typeof value==='string'&&value.length>=4&&value.length<=48,'请输入 4 至 48 位房间口令',403);
 const salt=creating?uid():room.lock.salt;
 const bytes=s=>new TextEncoder().encode(s);
 const key=await crypto.subtle.importKey('raw',bytes(value),'PBKDF2',false,['deriveBits']);
 const proof=Array.from(new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:bytes(salt),iterations:100000},key,256))).join('.');
 if(creating)room.lock={proof,salt};else ensure(proof===room.lock.proof,'房间口令不正确',403);
}
function observer(room){
 ensure(room.options?.watch&&room.watchKey,'本桌未开放观战',403);
 return {token:room.watchKey,spectator:true};
}
function meetingSettings(room,x){
 ensure(room.phase==='lobby'&&!room.practice,'只能在多人准备阶段设置');
 ensure(x&&[30,60,90,120,180].includes(x.talk)&&[20,35,60].includes(x.vote)&&Object.hasOwn(LEVELS,x.level)
 &&['full','short','off'].includes(x.effects),'设置无效');
 room.rhythm=null;
 room.options={talk:x.talk,vote:x.vote,watch:x.watch===true,proxy:x.proxy===true&&!!room.auto,ordered:x.ordered===true,effects:x.effects,level:x.level};
 room.watchKey=room.options.watch?room.watchKey||token():null;
 room.difficulty=x.level;
 if(room.auto)room.smartBots=true;
 room.durations.discussion=x.talk;room.durations.voting=x.vote;room.durations.revote=x.vote;
 for(const p of room.players)if(!p.simulated||p.proxy){p.lobbyReady=false;p.seenAt=Date.now()}
 room.history=[];
}
function floorSeat(room){
 if(!room.options?.ordered||room.phase!=='discussion')return null;
 const list=living(room);
 const elapsed=(room.timerPausedAt||Date.now())-room.phaseStartedAt-room.timerPausedMs;
 return list[Math.min(list.length-1,Math.floor(Math.max(0,elapsed)*list.length/(durationOf(room)*1000)))]?.id;
}
function presence(room,auth){
 if(room.practice||(!room.auto&&!room.options))return false;
 const now=Date.now(),me=auth.player;
 let dirty=false;
 if(me&&(me.proxy||!me.seenAt||now-me.seenAt>=10000)){
  me.seenAt=now;dirty=true;
  if(me.proxy){me.simulated=false;delete me.proxy;log(room,me.name+' 已返回原席。')}
 }
 if(room.exchange&&now>=room.exchange.until){room.exchange=null;dirty=true}
 if(room.auto){
  const owner=getPlayer(room,room.ownerId);
  if(!owner.seenAt){owner.seenAt=now;dirty=true}
  const next=now-owner.seenAt>=60000?room.players.find(p=>!p.simulated&&p.id!==owner.id&&now-p.seenAt<20000)?.id:null;
  if((room.steward||null)!==(next||null)){room.steward=next||null;dirty=true}
 }
 if(room.phase==='lobby'||room.phase==='ended'||!room.options?.proxy||room.timerPausedAt)return dirty;
 for(const p of room.players){
  if(p.simulated||now-(p.seenAt??room.phaseStartedAt)<60000)continue;
  p.proxy=true;p.simulated=true;dirty=true;
  log(room,p.name+' 已离线 60 秒，由演示席临时接管。');
  if(room.phase==='reading')p.readCard=true;
  if(p.alive&&room.phase==='night'&&!room.night.ready[p.id])room.night.ready[p.id]=true;
 }
 if(dirty&&room.players.some(p=>p.proxy)){
  if(room.phase==='reading'&&room.players.every(p=>p.readCard))beginNight(room);
  if(room.phase==='night'&&!room.night.attack){
   const spies=living(room).filter(p=>p.faction==='spy');
   if(spies.length&&spies.every(p=>p.simulated)){
    const target=living(room).find(p=>p.faction==='ally');
    submitAttack(room,spies[0],{attackTarget:target.id,executor:spies[0].id,expectedAttackRevision:room.night.attackRevision||0});
   }
  }
  if(['voting','revote'].includes(room.phase)&&living(room).some(p=>p.proxy))demoAuto(room);
  shortenIfCollected(room);
 }
 return dirty;
}
function authenticate(room, credential) {
  ensure(credential, '请先进入房间', 401);
  if(room.watchKey&&credential===room.watchKey&&room.options?.watch)return {host:false,player:null,spectator:true};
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
  room.lineup=null;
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
// Preserve public words at the end of each day. Never copy private skill notes to the transcript.
function rememberCouncil(room) {
  const vote = room.lastVote;
  if (!vote || vote.day !== room.day || !room.council?.speeches) return;
  const lines = room.council.speeches.map(s => ({...publicSpeech(s), stance:s.stance || 0, comparison:s.comparison,...(s.intent==='stratagem'?{position:s.position}:{})}));
  const evidence = [];
  const reports = new Map();
  for (const s of lines) {
    if (s.kind !== 'discussion' || s.intent==='pact'||room.council.pacts?.some(p=>p.id===s.respondsTo)) continue;
    if (s.move === 'press' || s.intent === 'rally') reports.set(s.actor, s);
    if (s.stance < 0 && s.target !== s.actor) reports.set(s.actor, s);
  }
  for (const order of room.declarations || []) {
    if (order.day !== room.day) continue;
    if (['vote','abstain','ally'].includes(order.kind)) {
      reports.set(order.actor, {...order, stance:order.kind === 'ally' ? -1 : 1});
    }
  }
  for (const report of reports.values()) {
    const {actor, target} = report;
    if(['vote','abstain'].includes(report.kind)&&trickToday(room,'feint',actor))continue;
    const ballot = vote.ballots.find(b => b.voter === actor);
    if (!ballot || vote.forced?.includes(actor) || (target && vote.duel && !vote.duel.includes(target))) continue;
    const actual = ballot.originalTarget;
    const defended = report.stance < 0;
    if (defended && actual !== target) continue;
    const broken = defended || actual !== target;
    const voteName = id => id ? '投' + heroTitle(room, id) : '弃票';
    const said = defended ? '保过' + heroTitle(room, target) : '说要' + voteName(target);
    const fact = heroTitle(room, actor) + '第' + room.day + '日' + said + '，首投却' + voteName(actual) + '。';
    evidence.push({actor, broken, fact:broken ? fact : ''});
  }
  room.councilHistory ??= [];
  for(const r of vote.pacts||[])if(!r.exempt)evidence.push(r);
  room.councilHistory.push({day:room.day, lines, evidence, review:room.council.review||[]});
}

function weighComparison(room, bot, line, add) {
  if (!line.comparison || bot.faction !== 'ally' || line.actor === bot.id) return;
  const reporter = getPlayer(room,line.actor);
  if (!reporter.alive && reporter.faction === 'spy') return;
  const {pair,same} = line.comparison;
  const [a,b] = pair.map(id => knownFaction(room,bot,getPlayer(room,id)));
  if (a && b) {
    if ((a === b) !== same) add(reporter.id,110);
  } else if (a || b) {
    const suspect = ((a || b) === 'spy') === same;
    const contradicted = earlierConflict(room,reporter.id);
    const corroborated = room.declarations.some(d => d.actor !== reporter.id && d.target === (a ? pair[1] : pair[0])
      && d.kind === (suspect ? 'spy' : 'ally'));
    const weight = !reporter.alive ? 72 : contradicted ? 4 : corroborated ? 40 : 26;
    add(a ? pair[1] : pair[0], suspect ? weight : -weight * 0.6);
  }
}

// Derive testimony separately for each seat. These notes never travel in a public view.
function recollect(room, observer) {
  const memory=new Map();
  const pact=new Map(), partners=new Map();
  const remember=id=>{
    if(!memory.has(id))memory.set(id,{against:0,help:0,broken:0,kept:0,paired:0,shifts:0,days:[]});
    return memory.get(id);
  };
  const ledger=voteHistory(room);
  for(const day of room.councilHistory || []){
    const trust=new Set(), seen=new Set();
    for(const item of day.evidence){
      const rec=remember(item.actor);
      if(item.broken)rec.broken++;else rec.kept++;
    }
    for(const line of day.lines){
      if(!line.target || line.actor===line.target || line.kind==='defense')continue;
      const key=line.actor+'|'+line.target;
      if(line.stance<0)trust.add(key);
      if(line.target===observer.id && line.stance && !seen.has(key)){
        seen.add(key);
        const rec=remember(line.actor);
        if(line.stance>0)rec.against++;else rec.help++;
        rec.days.push(day.day);
      }
      if(line.askedBy && line.actor===observer.id && ['doubt','support'].includes(line.move)){
        const rec=remember(line.askedBy);
        if(line.move==='doubt')rec.against++;else rec.help++;
      }
    }
    for(const key of trust){
      const [a,b]=key.split('|');
      if(trust.has(b+'|'+a))pact.set(key,(pact.get(key)||0)+1);
    }
    const vote=ledger.find(v=>v.day===day.day);
    if(!vote)continue;
    const ballots=vote.ballots.filter(b=>b.finalTarget && !vote.forced?.includes(b.voter));
    for(const b of ballots){
      if(b.finalTarget===observer.id)remember(b.voter).against++;
      for(const other of ballots)if(b!==other && b.finalTarget===other.finalTarget){
        const key=b.voter+'|'+other.voter;
        partners.set(key,(partners.get(key)||0)+1);
      }
      if(vote.revote && !vote.revote.forced?.includes(b.voter) && vote.revote.ballots.some(x=>x.voter===b.voter && x.finalTarget && x.finalTarget!==b.finalTarget)
        && vote.revote.ballots.some(x=>x.finalTarget===b.finalTarget)) remember(b.voter).shifts++;
    }
  }
  for(const [key,n] of pact){
    const [a,b]=key.split('|');
    if(b!==observer.id && (n>1 || partners.get(key)>=2))remember(a).paired++;
  }
  return memory;
}
function memoryInfluence(room,observer,add){
  if(!room.councilHistory?.length)return;
  const hero=observer.heroId;
  for(const [id,m] of recollect(room,observer)){
    const grudge=[0,1,2,3,9,12][TRAITS[hero]?.[5]||3];
    const gratitude=hero==='liu'?14:hero==='cao'?1:5;
    const promise=['guan','zhuge','guo'].includes(hero)?10:4;
    const coordination=['zhou','cao','sima'].includes(hero)?16:6;
    const swing=['sun','zhou'].includes(hero)?6:1;
    const evidence=m.against*grudge-m.help*gratitude+(m.broken-m.kept)*promise+m.paired*coordination+m.shifts*swing;
    add(id,Math.max(-23,Math.min(32,evidence)));
  }
}
function publicDoubt(room, bot, add) {
  for (const line of room.council?.speeches || []) weighComparison(room,bot,line,add);
  for (const day of room.councilHistory || []) {
    for (const item of day.evidence) add(item.actor, item.broken ? 19 : -8);
    const seen = new Set();
    for (const s of day.lines) {
      if (s.askedBy && s.actor === bot.id) {
        if (s.move === 'doubt') add(s.askedBy, 7);
        if (s.move === 'support') add(s.askedBy, -5);
      }
      weighComparison(room,bot,s,add);
      if (!s.stance || !s.target || seen.has(s.actor + '/' + s.target)) continue;
      seen.add(s.actor + '/' + s.target);
      const target = getPlayer(room, s.target);
      if (!target.alive) add(s.actor, s.stance * (target.faction === 'spy' ? -6 : 3));
      else if (target.id === bot.id) add(s.actor, s.stance * 6);
    }
  }
}

function earlierConflict(room, actor) {
  for (const day of [...(room.councilHistory || [])].reverse()) {
    const found = day.evidence.find(e => e.actor === actor && e.broken);
    if (found) return found.fact;
  }
  return '';
}

// Derived from team membership and public discussion. No pending ballots or other players' notes.
const schemes=['split','focus','sacrifice','shield','duel','divide','wait'];
function secretCouncil(room,player,data){
 ensure(room.phase==='night'&&player.alive&&player.faction==='spy'&&!player.simulated,'仅存活内应可在夜间密谋');
 const other=living(room).find(p=>p!==player&&p.faction==='spy');
 ensure(other,'只剩你一名内应');
 const prev=room.scheme;
 if(data.type==='answerScheme'){
  ensure(prev&&prev.id===data.id&&prev.peer===player.id&&prev.status==='pending'&&typeof data.accept==='boolean','战术提案已变更');
  prev.status=data.accept?'accepted':'refused';return;
 }
 ensure((prev?.id||null)===(data.previous||null),'同伴已更新战术，请重新确认');
 const mode=data.mode;
 ensure(schemes.includes(mode),'未知战术');
 const seats=living(room),targets=seats.filter(p=>p.faction==='ally');
 const target=mode==='sacrifice'?player:mode==='wait'?null:targets.find(p=>p.id===data.target);
 ensure(target||mode==='wait','请另选存活的盟军目标');
 const lead=seats.find(p=>p.heroId==='lv'&&!p.skillUsed);
 if(mode==='duel')ensure(lead&&lead!==target,'需要尚可搦战的吕布，且不能点他自己');
 const spare=targets.find(p=>p!==target);
 const plan=room.scheme={id:uid(),day:room.day,actor:player.id,peer:other.id,mode,target:target?.id||null,
  alternate:mode==='split'?spare?.id:null,status:'pending'};
 if(!other.simulated)return;
 const risk=disposition(other.heroId,'spy'),prior=voteHistory(room).at(-1)?.counts||{};
 if(mode==='sacrifice'&&risk.risk<=2&&(prior[player.id]||0)<2){plan.status='refused';return}
 if((mode==='focus'&&risk.attack<3&&(prior[target.id]||0)===0)||(mode==='duel'&&lead===other)){
   Object.assign(plan,{actor:other.id,peer:player.id,mode:'wait',target:null,status:'pending',counter:true});return;
 }
 plan.status='accepted';
}
// Shared pressure is computed from public material only, never unsealed votes.
function diversion(r,b){
 if(b.faction!=='spy'||!b.alive||!r.smartBots||r.difficulty==='easy')return;
 const live=living(r),mate=live.find(p=>p!==b&&p.faction==='spy');
 const lines=r.council?.speeches||[],last=voteHistory(r).at(-1);
 const heat=p=>new Set(lines.filter(s=>s.stance>0&&s.target===p.id&&s.actor!==p.id).map(s=>s.actor)).size;
 const ranked=live.filter(p=>p!==b&&p!==mate).map(p=>({id:p.id,score:heat(p)*4+(last?.counts[p.id]||0)+(earlierConflict(r,p.id)?3:0)})).sort((a,b)=>b.score-a.score);
 const lead=ranked[0];
 if(!lead)return;
 if(mate&&heat(mate)&&lead.score)return {name:'围魏救赵',target:lead.id,why:'同伴受压，转查公开争议'};
 if(mate&&live.length>5&&heat(b)>=2&&!heat(mate))return {name:'李代桃僵',target:mate.id,why:'自身受压，公开与同伴切割'};
 if(mate&&live.length>5&&!heat(mate)&&b.seat<mate.seat&&nature(b,r.day).deceit>=4)
   return {name:'苦肉计',target:mate.id,why:'试探同伴以分散关联'};
 if(lead.score)return {name:'欲擒故纵',target:lead.id,why:'顺着公开票向争取信任'};
}
function spyPlan(room,bot){
  if(bot.faction!=='spy'||!bot.alive)return null;
  const seats=living(room), partner=seats.find(p=>p.id!==bot.id && p.faction==='spy');
  const others=seats.filter(p=>p.faction!=='spy');
  const pact=room.scheme;
  if(pact?.day===room.day&&pact.status==='accepted'&&partner){
    let {target,mode}=pact;
    if(mode==='split'&&bot.id===pact.peer)target=pact.alternate;
    if(mode==='wait')return {mode};
    if(target!==bot.id&&seats.some(p=>p.id===target))return {mode,target,agreed:true};
  }
  const lines=room.council?.speeches||[], last=voteHistory(room).at(-1);
  const threats=id=>new Set(lines.filter(l=>l.target===id && l.stance>0 && l.actor!==bot.id).map(l=>l.actor)).size;
  const pressure=partner?threats(partner.id):0;
  const exposed=partner && (earlierConflict(room,partner.id) || (last?.counts[partner.id]||0)>=3);
  if(partner && seats.length>4 && (pressure>=2 || exposed && pressure))
    return {mode:'sacrifice',target:partner.id};
  if(partner && (pressure || exposed || (last?.counts[partner.id]||0)>=1))return {mode:'cover',target:partner.id};
  const note=room.botMemory?.[bot.id]?.find(n=>n.day===room.day && ['sima','zhuge','guo'].includes(n.skill));
  if(note)return {mode:'bluff',target:note.target||note.pair[0]};
  const lv=others.find(p=>p.heroId==='lv' && !p.skillUsed);
  const candidates=others.filter(p=>p!==lv);
  const disputed=candidates.find(p=>earlierConflict(room,p.id)||threats(p.id));
  if(lv && disputed && !room.council.duel)return {mode:'duel',target:disputed.id};
  const clash=lines.find(s=>s.stance>0 && s.actor!==s.target && others.some(p=>p.id===s.actor) && others.some(p=>p.id===s.target));
  if(clash)return {mode:'divide',target:clash.target,rival:clash.actor};
  const target=others.slice().sort((a,b)=>(last?.counts[b.id]||0)-(last?.counts[a.id]||0) || a.seat-b.seat)[0];
  return {mode:'wait',target:target?.id};
}
function feintPlan(room,bot,plan){
 if(!plan||plan.agreed||!room.smartBots||room.difficulty==='easy'||bot.faction!=='spy')return;
 const seats=living(room),mate=seats.find(p=>p!==bot&&p.faction==='spy');
 const lines=room.council?.speeches||[],me=bot.id;
 const heat=id=>lines.filter(x=>x.actor!==me&&x.target===id&&x.stance>0).length;
 if(mate&&seats.length<=5&&['voting','revote'].includes(room.phase))return '末轮冲票';
 if(plan.mode==='sacrifice')return '倒钩';
 if(plan.mode==='bluff')return '虚假查验';
 if(mate&&seats.length>=6&&heat(mate.id)===1&&TRAITS[bot.heroId][6]>=4)return '狼踩狼';
 if(heat(me)&&room.day>1)return '伪装失误';
 if(!heat(me)&&TRAITS[bot.heroId][2]>=4&&plan.mode==='wait')return '深水潜伏';
}
function tacticalSpeech(room,bot){
  const plan=spyPlan(room,bot);
  if(!plan || !plan.target || plan.mode==='bluff')return;
  const gambit=feintPlan(room,bot,plan);
  if(gambit==='狼踩狼'){
   const target=living(room).find(p=>p!==bot&&p.faction==='spy').id;
   return {target,stance:1,text:heroTitle(room,target)+'，我可没说要保你。你倒说说，谁能为你作证？',gambit};
  }
  if(gambit==='伪装失误')return {target:plan.target,stance:0,text:'先前是我看走眼了。容我再听听'+heroTitle(room,plan.target)+'的解释。',gambit};
  if(gambit==='深水潜伏')return {target:plan.target,stance:0,text:'此时下断语还早，我等开票再说。',gambit};
  const trick=!plan.agreed&&diversion(room,bot);
  if(trick){
   const n=heroTitle(room,trick.target);
   const word={'苦肉计':n+'，我倒想听你先表态。敢与我各自立状么？','李代桃僵':'冲我来的问题我来答。'+n+'，你我各说各的，不劳你担保。','围魏救赵':'先别忙着定案，'+n+'的说法也该核一核。','欲擒故纵':'我愿先听诸位的，拿'+n+'的口供对照票簿。'};
   return {target:trick.target,stance:1,text:word[trick.name]};
  }
  const target=plan.target,n=heroTitle(room,target);
  switch(plan.mode){
    case 'shield':return {target,stance:-1,text:'我愿先保'+n+'一轮。总要听听他的说法。'};
    case 'focus':case 'split':return {target,stance:1,text:'我先把票压在'+n+'身上。请他交代昨天的打算。'};
    case 'sacrifice':return {target,stance:1,text:'我先把票压在'+n+'身上。谁有线索能替他作证？'};
    case 'cover':return {target,stance:-1,text:'我愿意先保'+n+'一轮。总要给人一个辩解的机会。'};
    case 'duel':return {target,stance:1,text:'我对'+n+'还有疑心。吕布若要下战书，可敢点他的名？',lure:true};
    case 'divide':return {target,stance:1,text:!plan.rival?'我对'+n+'的说法存疑。先前替他担保的，现在还愿意吗？':heroTitle(room,plan.rival)+'刚才质疑了'+n+'，请两位各自讲清依据。'};
    case 'wait':return {target,stance:0,text:'我想听'+n+'先说。若今日只能投一人，你选谁？'};
  }
}
function coverStory(room, bot) {
  if (bot.faction !== 'spy') return;
  const planned=tacticalSpeech(room,bot);
  if(planned)return planned;
  const partner = living(room).find(p => p.id !== bot.id && p.faction === 'spy');
  if (!partner) return;
  const votes = voteHistory(room).at(-1);
  const pressure = votes?.counts[partner.id] || 0;
  const conflict = earlierConflict(room, partner.id);
  const name = heroTitle(room, partner.id);
  if (conflict || pressure >= 3) {
    return {target:partner.id, stance:1, text:(conflict || name + '上次首投得了' + pressure + '票。') + '今日得给个交代，我也要听。'};
  }
  if (pressure || room.council.speeches.some(s => s.target === partner.id && s.stance > 0)) {
    return {target:partner.id, stance:-1, text:'我愿先保' + name + '一轮。谁能说清，最早提议投他的是谁？'};
  }
}

function botSuspicion(room, bot) {
  const scores = new Map();
  const others = living(room).filter(p => p.id !== bot.id);
  for (const p of others) scores.set(p.id, 0);
  const add = (id, delta) => { if (scores.has(id)) scores.set(id, scores.get(id) + delta); };
  const deadById = new Map(room.players.filter(p => !p.alive).map(p => [p.id, p]));
  const deadSpies = [...deadById.values()].filter(p => p.faction === 'spy').length;
  const votes = voteHistory(room);

  publicDoubt(room, bot, add);
  memoryInfluence(room,bot,add);
  const inquiry=room.council?.inquiry;
  if(inquiry?.same) {
    // Only a participant knows which name the pair agreed on.
    const own=room.botMemory?.[bot.id]?.find(n=>n.skill==='zhou' && n.day===room.day);
    if(own)add(own.target,12);
  }
  for(const record of votes) {
    if(!record.balance || !record.executed || record.executed===record.balance.original)continue;
    const lost=deadById.get(record.executed);
    if(lost)add(record.balance.actor,lost.faction==='spy'?-17:10);
  }
  if (['hard','genius'].includes(room.difficulty)) {
    for (const p of others) if (earlierConflict(room, p.id)) add(p.id, 24);
  }
  if (bot.faction === 'spy') {
    for (const p of others) {
      if (p.faction === 'spy') {
        const exposed = earlierConflict(room, p.id) || votes.at(-1)?.counts[p.id] >= 3;
        add(p.id, exposed && room.phase === 'voting' ? 14 : -240);
        continue;
      }
      // 内应优先针对情报型与关键白天将
      if (['zhuge', 'sima', 'guan', 'cao'].includes(p.heroId)) add(p.id, scarceIntel(room.players.map(x=>x.heroId)) ? 21 : 18);
      if (!p.simulated && ['hard','genius'].includes(room.difficulty)) add(p.id, 10);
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

  intelWeight(room,bot,add);
  // 盟军视角：仅解析自己的私密情报
  const mem = room.botMemory?.[bot.id] || [];
  for (const note of mem) {
    if(note.skill==='xun')for(const id of note.targets)add(id,note.any?6:-180);
    if(note.skill==='guo')add(note.target,note.spy?190:-135);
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
        if (dead?.faction === 'spy') add(b.voter, -11);
        else if (dead?.faction === 'ally') add(b.voter, 3);
      }
    }
  }

  // 信息不足时，复核曾经投向自己、追随已亮明内应的人。仅看已结算票簿。
  if(scarceIntel(room.players.map(p=>p.heroId))){
    for(const v of votes){
      const ballots=(v.revote||v).ballots;
      const attacks=ballots.filter(b=>b.finalTarget&&deadById.get(b.voter)?.faction==='spy').map(b=>b.finalTarget);
      for(const b of ballots){
        if(b.finalTarget===bot.id)add(b.voter,9);
        if(attacks.includes(b.finalTarget))add(b.voter,13);
      }
    }
  }
  // 线索稀少时复核已亮身份内应的旧票。防止倒钩，二次同投不叠加。
  if(!room.players.some(p=>p.heroId==='zhuge')){
    const checked=new Set();
    for(const v of votes){
      const ballots=(v.revote||v).ballots;
      for(const b of ballots){
        if(!b.finalTarget||!scores.has(b.finalTarget)||!deadById.has(b.voter)||deadById.get(b.voter).faction!=='spy'||checked.has(b.finalTarget))continue;
        checked.add(b.finalTarget);add(b.finalTarget,-25);
      }
    }
    for(const p of others){
      const exposed=(room.councilHistory||[]).flatMap(d=>d.lines).find(s=>s.actor===p.id&&s.stance<0&&deadById.get(s.target)?.faction==='spy');
      if(exposed)add(p.id,14);
    }
  }
  // 已公开的违约可以质疑，强制改投或未投不计。
  for (const d of room.declarations || []) {
    if (!['vote','abstain'].includes(d.kind)) continue;
    if (room.councilHistory?.some(day => day.day === d.day)) continue;
    const record = votes.find(v => v.day === d.day);
    if (!record || (d.target && record.duel && !record.duel.includes(d.target))) continue;
    const ballot = record.ballots.find(b => b.voter === d.actor);
    if (ballot && !record.forced?.includes(d.actor) && ballot.originalTarget !== d.target) add(d.actor, 20);
  }
  // 公开军令状线索
  for (const d of room.declarations || []) {
    if (deadById.get(d.actor)?.faction === 'spy') {
      if(d.kind==='ally')add(d.target,14);
      if(d.kind==='spy')add(d.target,-12);
      continue;
    }
    const deadTarget = d.target ? deadById.get(d.target) : null;
    if (deadTarget && scores.has(d.actor)) {
      if (d.kind === 'spy') add(d.actor, deadTarget.faction === 'spy' ? -19 : 10);
      if (d.kind === 'ally') add(d.actor, deadTarget.faction === 'spy' ? 48 : -14);
    }
    if (d.target && scores.has(d.target) && d.actor !== bot.id) {
      const trust = scores.get(d.actor) ?? 0;
      if (d.kind === 'acted' && heroOf(room, getPlayer(room, d.target))?.timing !== 'night' && trust <= 15) add(d.target, 37);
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
  const pool = ranked.filter(id => Math.abs((scores.get(id) ?? 0) - top) <= 18);
  return pool[randomInt(pool.length)];
}
function smartNight(room, bots) {
  const active = living(room);
  const spies = bots.filter(p => p.faction === 'spy');
  const scarce=scarceIntel(active.map(p=>p.heroId));
  const humanSpy = room.auto && active.some(p => p.faction === 'spy' && !p.simulated);
  if (spies.length && !humanSpy && !room.night.attack) {
    const spyLead = spies[0];
    const scores = botSuspicion(room, spyLead);
    const allies = active.filter(p => p.faction === 'ally').map(p => p.id);
    const targets = room.day === 1 && (room.difficulty === 'easy' && !room.mission || !!CAMPAIGNS[room.mission])
      ? allies.filter(id => id !== room.ownerId) : allies;
    if(room.difficulty!=='easy'){
      const guarded=room.day===1&&active.some(p=>p.faction==='ally'&&['guan','zhao'].includes(p.heroId));
      const priority=guarded?{zhang:7,liu:9,diao:6,guo:-46,zhao:6,sima:1,zhuge:1,guan:-3,cao:-1}:{sima:24,zhuge:25,cao:22,guan:8,guo:-46,zhao:5};
      for(const p of active)if(scores.has(p.id))scores.set(p.id,scores.get(p.id)+(priority[p.heroId]||0));
    }
    const targetId = room.day===1&&room.story?.i===0?targets.find(id=>!['guan','zhang'].includes(getPlayer(room,id).heroId)):room.day===1&&room.story?.i===2?active.find(x=>x.heroId==='liu').id:pickByScore(targets.length ? targets : allies, scores, true);
    const lastExec = room.nightHistory?.at(-1)?.executor;
    const executor = spies.find(s=>heroOf(room,s).timing==='night'&&s.heroId==='zhang')||spies.find(s => s.id !== lastExec) || spies[randomInt(spies.length)];
    submitAttack(room, executor, {
      attackTarget: targetId, executor: executor.id, expectedAttackRevision: room.night.attackRevision ?? 0
    });
  }
  for (const bot of bots) {
    const hero = heroOf(room, bot);
    if(room.day===1&&[0,2].includes(room.story?.i)&&bot.heroId==='zhang'){
      submitNight(room,bot,{useSkill:false});continue;
    }
    let useSkill = false, targets = [];
    if (hero.timing === 'night' && !bot.skillUsed) {
      const scores = botSuspicion(room, bot);
      const others = active.filter(p => p.id !== bot.id).map(p => p.id);
      const urge=nature(bot,room.day).eagerness;
      if(hero.id==='xun'&&others.length>=3){
        targets=shuffle(others).slice(0,3);useSkill=true;
      }else if(hero.id==='jia'||hero.id==='xiang'){
        const peer=bot.faction==='spy'&&hero.id==='jia'&&others.find(id=>getPlayer(room,id).faction==='spy');
        targets=[peer||pickByScore(others,scores)];useSkill=true;
      }else if (hero.id === 'zhuge' && others.length >= 2 && (room.day > 1 || randomInt(100) < 80+urge)) {
        const pool = [...others].sort((a, b) => Math.abs(scores.get(a) ?? 0) - Math.abs(scores.get(b) ?? 0));
        const pickPool = pool.slice(0, Math.min(4, pool.length));
        const first = pickPool[randomInt(pickPool.length)];
        const rest = pickPool.filter(id => id !== first);
        targets = [first, rest[randomInt(rest.length)]];
        useSkill = true;
      } else if (hero.id === 'sima' && others.length >= 1 && (room.day > 1 || scarce || randomInt(100) < 75+urge)) {
        const dayHeroes = others.filter(id => heroOf(room, getPlayer(room, id))?.timing !== 'night');
        const pool = dayHeroes.length ? dayHeroes : others;
        targets = [pickByScore(pool, scores, true)];
        useSkill = true;
      } else if (hero.id === 'guan' && (scarce || room.day > 1 || randomInt(100) < 60+urge)) {
        const candidates = active.map(p => p.id);
        const danger = new Map(active.map(p => {
          const valuable = ['zhuge','sima','cao','guan'].includes(p.heroId);
          const witness = room.declarations.some(d => d.actor === p.id && ['acted','spy'].includes(d.kind));
          return [p.id, (scarce && p.heroId==='sima' ? 60 : valuable ? 24 : 0) + (witness ? 10 : 0) - Math.min(35,scores.get(p.id) || 0)];
        }));
        targets = [bot.faction === 'ally' ? pickByScore(candidates,danger) : bot.id];
        useSkill = true;
      } else if (hero.id==='zhao' && bot.faction==='ally' && others.length && (room.day>1 || randomInt(100)<65)) {
        const danger=new Map(others.map(id=>[id,
          (['zhuge','sima','cao','guan'].includes(getPlayer(room,id).heroId)?28:0)
          + (room.declarations.some(d=>d.actor===id && d.kind==='spy')?22:0) - (scores.get(id)||0)]));
        targets=[pickByScore(others,danger)];
        useSkill=danger.get(targets[0])>=0;
        if(!useSkill)targets=[];
      } else if (hero.id==='zhang' && bot.faction==='ally' && scarce) {
        // With few sources of evidence, do not blindly interrupt the only investigator.
        const threats=others.filter(id=>heroOf(room,getPlayer(room,id))?.timing==='night' && scores.get(id)>=32);
        if(threats.length){targets=[pickByScore(threats,scores)];useSkill=true;}
      } else if (hero.id === 'zhang' && others.length >= 1 && (room.day > 1 || randomInt(100) < 50)) {
        const nightTargets = others.filter(id => heroOf(room, getPlayer(room, id))?.timing === 'night' &&
          (bot.faction !== 'spy' || getPlayer(room, id).faction !== 'spy'));
        const pool = nightTargets.length ? nightTargets : others;
        targets = [pickByScore(pool, scores, true)];
        useSkill = true;
      }
    }
    if(useSkill&&['sima','zhang'].includes(hero.id)){
      const lure=room.councilHistory?.at(-1)?.lines.findLast(s=>s.intent==='stratagem'&&s.position==='bait'&&s.target===bot.id);
      if(lure&&getPlayer(room,lure.actor).alive&&nature(bot,room.day).risk>=3&&
         (bot.faction!=='spy'||getPlayer(room,lure.actor).faction!=='spy'))targets=[lure.actor];
    }
    submitNight(room, bot, {useSkill, targets});
  }
}
function smartDiscussion(room) {
  const bots = living(room).filter(p => p.simulated);
  if (!bots.length) return;
  const archer=bots.find(p=>p.heroId==='huang'&&!p.skillUsed);
  if(archer)castSkill(room,archer,[pickByScore(living(room).filter(x=>x!==archer).map(x=>x.id),botSuspicion(room,archer))]);
  // 1. 曹操「挟令」与吕布「搦战」按线索节制发动
  const cao = bots.find(p => p.heroId === 'cao' && !p.skillUsed);
  if (cao) {
    const scores = botSuspicion(room, cao);
    const maxScore = Math.max(-999, ...scores.values());
    if ((maxScore >= 25 || room.day >= 2) && randomInt(100) < 65) castSkill(room, cao, []);
  }
  const lv = bots.find(p => p.heroId === 'lv' && !p.skillUsed);
  if(lv&&room.story?.i===2&&room.day===1)castSkill(room,lv,[room.ownerId]);
  else if (lv) {
    const scores = botSuspicion(room, lv);
    const others = living(room).filter(p => p.id !== lv.id).map(p => p.id);
    if (others.length) {
      const counts = voteHistory(room).at(-1)?.counts || {};
      const pressure = new Map(others.map(id => [id,(scores.get(id) || 0) + (counts[id] || 0) * 14]));
      const rival = pickByScore(others, pressure, true);
      const topScore = scores.get(rival) ?? 0;
      const challenged = voteHistory(room).at(-1)?.ballots.some(b => b.voter === rival && b.finalTarget === lv.id);
      const exposed = (counts[rival] || 0) > (counts[lv.id] || 0);
      const favorable = lv.faction === 'spy' ? exposed || topScore >= 45 : topScore >= 35 || challenged;
      if (favorable && randomInt(100) < (exposed ? 80 : 42)) {
        castSkill(room, lv, [rival]);
      }
    }
  }
  // 2. 有把握的演示席公开立军令状，为桌面提供可追问线索（每日最多 2 人）
  if (!hasDeclarations(room)) return;
  const entries = [];
  const available = simpleRules(room)?[]:bots.filter(p => !room.declarations.some(d => d.actor === p.id));
  for (const bot of shuffle(available)) {
    if (entries.length >= 2) break;
    const others = living(room).filter(p => p.id !== bot.id).map(p => p.id);
    if (!others.length) continue;
    const scores = botSuspicion(room, bot);
    const mem = (room.botMemory?.[bot.id] || []).filter(m => m.day === room.day);
    // 司马懿昨夜查到关键信息，优先直接立状
    const simaNote = mem.find(m => m.skill === 'sima' && others.includes(m.target));
    if (simaNote) {
      const acted = bot.faction === 'spy' && randomInt(100) < 75 ? getPlayer(room,simaNote.target).faction==='ally' : simaNote.acted;
      entries.push({player: bot, kind: acted ? 'acted' : 'idle', target: simaNote.target});
      continue;
    }
    const topTarget = pickByScore(others, scores, true);
    const topScore = scores.get(topTarget) ?? 0;
    if (bot.faction==='spy'&&getPlayer(room,topTarget).faction==='spy')continue;
    if (topScore >= 35 || (bot.faction === 'spy' && topScore >= 0 && randomInt(100) < 22)) {
      entries.push({player: bot, kind: 'spy', target: topTarget});
      continue;
    }
    const safeTarget = pickByScore(others, scores, false);
    const safeScore = scores.get(safeTarget) ?? 0;
    if (bot.faction!=='spy' && safeScore <= -50 && randomInt(100) < 60) {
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
  if(!simpleRules(room))initiative(room,bots);
  if(room.kits&&room.phase==='discussion')botCards(room,bots);
  // The challenged ally decides for himself. A public invitation can also come from another ally.
  const bait=room.council.speeches.find(s=>s.lure && s.actor!==lv?.id && s.target!==lv?.id);
  if(bait && lv && !lv.skillUsed && !room.council.duel && botSuspicion(room,lv).get(bait.target)>=0 && randomInt(100)<45)
    castSkill(room,lv,[bait.target]);
  const zhou=bots.find(p=>p.heroId==='zhou' && !p.skillUsed);
  if(zhou && (room.day>1 || randomInt(100)<62)){
    const ids=living(room).filter(p=>p!==zhou).map(p=>p.id);
    const scores=botSuspicion(room,zhou);
    const first=pickByScore(ids,scores);
    const rest=ids.filter(id=>id!==first);
    if(rest.length)castSkill(room,zhou,[first,pickByScore(rest,scores)]);
  }
}
function heroTitle(room, id) {
  const p = getPlayer(room, id);
  return heroOf(room, p)?.name || p.name;
}
// 两阵营使用同一套公开口径。私下是否说谎只影响这一次陈述，不存入发言记录。
function publicSpeech({id, day, actor, kind, target, text, replyTo, askedBy, move, intent, respondsTo, citation, topic, round, position, feeling, freeQuestion}) {
  return {id, day, actor, kind: kind === 'defense' ? 'defense' : 'discussion', target: target ?? null, text,
    ...(freeQuestion?{freeQuestion:true}:{}),
    ...(topic ? {topic,round,position} : {}),
    // Do not transmit the hidden gambit behind a public statement.
    ...(feeling ? {feeling} : {}),
    ...(citation ? {citation} : {}), ...(intent ? {intent} : {}), ...(respondsTo ? {respondsTo} : {}),
    ...(replyTo ? {replyTo, askedBy, move:move || 'ask'} : {})};
}
function claimFor(room, bot, note) {
  const name = id => heroTitle(room, id);
  const threshold=Math.max(0,LEVELS[room.difficulty || 'normal'].bluff+(nature(bot,room.day).deceit-3)*5);
  const invert = bot.faction==='spy' && randomInt(100)<(spyPlan(room,bot)?.mode==='bluff' ? Math.min(90,threshold+5) : threshold);
  const id = note.target;
  if(note.skill==='xun'){
    const any=invert?!note.any:note.any;
    return {gambit:invert?'虚假查验':undefined,target:note.targets[0],stance:any?0:-1,text:'我查了'+note.targets.map(name).join('、')+'，'+(any?'其中至少有一名内应。':'三位都是盟军。')};
  }
  if(note.skill==='guo' && getPlayer(room,id).alive) {
    if(randomInt(100)<(bot.faction==='spy'?35:12))return;
    const accused=invert?!note.spy:note.spy;
    return {gambit:invert?'虚假查验':undefined,target:id,stance:accused?1:-1,text:'我收到一封遗计密信。信上说'+name(id)+'是'+(accused?'内应。请他回应。':'盟军。我愿保他。')};
  }
  if (note.skill === 'sima' && getPlayer(room, id).alive) {
    const declared = room.declarations.find(d => d.actor === bot.id && d.target === id && d.day === room.day && ['acted','idle'].includes(d.kind));
    const acted = declared ? declared.kind === 'acted' : invert ? !note.acted : note.acted;
    const question = acted ? '请他把昨夜的事说清楚。' : '先别急着投他。';
    return {gambit:invert?'虚假查验':undefined,target:id, stance:acted ? 1 : -1, text:`我用鹰视盯了${name(id)}，昨夜他${acted ? '有行动' : '没有行动'}。${question}`};
  }
  if (note.skill === 'zhuge') {
    const [a,b] = note.pair;
    const same = invert ? !note.same : note.same;
    return {gambit:invert?'虚假查验':undefined,target:a, comparison:{pair:[a,b], same}, stance:0, text:`我昨夜观星，${name(a)}和${name(b)}阵营${same ? '相同' : '不同'}。${same ? '看两人的票能否对得上。' : '两人里必有一个内应。'}`};
  }
  if (note.skill === 'guan' && note.saved) {
    const choices = living(room).filter(p => p.id !== id);
    const guard = invert && choices.length ? choices[randomInt(choices.length)].id : id;
    return {target:guard, stance:-1, text:`昨夜平安，我守的是${name(guard)}。我愿意先保他一轮。`};
  }
  if (note.skill === 'zhang' && getPlayer(room, id).alive) {
    const blocked = invert && heroOf(room, getPlayer(room,id)).timing === 'night' ? !note.blocked : note.blocked;
    return {target:id, stance:0, text:`我昨晚对${name(id)}用了断喝，${blocked ? '打断了他的技能。他原本想对谁出手？' : '没打断技能。行刺可不受断喝影响。'}`};
  }
}
function smartSpeeches(room) {
  const bots = shuffle(living(room).filter(p => p.simulated));
  const priority = p => room.botMemory?.[p.id]?.some(m=>m.skill==='guo' && m.reportDay===room.day) ? 2 : ['sima','zhuge'].includes(p.heroId) ? 1 : 0;
  bots.sort((a,b) => priority(b) - priority(a));
  const speeches = room.council.speeches = [];
  const title = id => heroTitle(room, id);
  const said = bot => speeches.some(s => s.actor === bot.id);
  const say = (bot, {target, text, stance, source, comparison, lure, gambit}) => {
    if(gambit)(room.council.review??=[]).push({actor:bot.id,day:room.day,round:'discussion',chosen:target,assess:[],mind:{name:gambit,why:text}});
    const t = TEMPER[bot.heroId];
    text = t.lead + text;
    speeches.push({id:uid(), day:room.day, actor:bot.id, kind:'discussion', target, text, stance, source, comparison, lure});
  };
  // 两名有线索者优先，留一席应答。两边都能报告同一类技能。
  for (const bot of bots) {
    const memory=room.botMemory?.[bot.id] || [];
    const note=memory.find(m=>m.skill==='guo' && m.reportDay===room.day) || memory.find(m=>m.day===room.day && m.skill!=='zhou');
    const claim = note && claimFor(room, bot, note);
    if (claim) say(bot, {...claim, source:note.skill});
    if (speeches.length >= 2) break;
  }
  const openings = shuffle([
    n => `我想听${n}先说。若今日只能投一人，你选谁？`,
    n => `我先把票压在${n}身上。谁有线索能替他作证？`,
    n => `我对${n}还有疑心。先听他的解释，再决定改不改票。`
  ]);
  const priorityOf=b=>nature(b,room.day).attack+(b.heroId==='sima'&&room.day>1?2:0);
  const responders = shuffle(bots).sort((a,b)=>priorityOf(b)-priorityOf(a));
  while (speeches.length < 3) {
    const challenged = speeches.find(s => s.stance > 0 && bots.some(b => b.id === s.target && !said(b)));
    const eligible=responders.filter(b=>!said(b));
    const bot = eligible.find(b=>b.id===challenged?.target)||eligible.find(b=>b.faction!=='spy'||feintPlan(room,b,spyPlan(room,b))!=='深水潜伏')||eligible[0];
    if (!bot) break;
    const story = (!challenged || (bot.faction==='spy' && spyPlan(room,bot)?.mode==='cover')) && (room.difficulty !== 'easy' || randomInt(100)<20) && coverStory(room, bot);
    if (story) {
      say(bot, story);
      continue;
    }
    const scores = botSuspicion(room, bot);
    const choices = (room.council.duel || [...scores.keys()]).filter(id => id !== bot.id);
    const mistake=bot.faction==='ally'&&!challenged&&crossCheck(room,bot,speeches).find(s=>s.id===bot.id);
    const disputed = choices.find(id => earlierConflict(room, id) && scores.get(id) >= 0);
    const target = disputed || pickByScore(choices, scores);
    if (!target) break;
    if(mistake){
      const ask=nature(bot,room.day).attack>=4?'你先把今日的票说清。':'可否说说你今日的判断？';
      say(bot,{target,text:mistake.reason+title(target)+'，'+ask,stance:0});continue;
    }
    const n = title(target);
    const record = voteHistory(room).at(-1);
    const ballot = (record?.revote || record)?.ballots.find(b => b.voter === target);
    const voted = ballot?.finalTarget && getPlayer(room, ballot.finalTarget);
    const order = room.declarations.find(d => d.actor === target && d.kind === 'spy' && !getPlayer(room,d.target).alive);
    let text;
    const previous=(record?.revote||record)?.ballots.find(b=>b.voter===bot.id)?.finalTarget;
    const old=previous&&getPlayer(room,previous);
    const evidence=record?.pacts?.find(x=>x.actor===target&&x.broken);
    if(!challenged&&evidence&&nature(bot,room.day).vigilance>=3){
      text='第'+record.day+'日，'+evidence.fact+'。今日若再许诺，谁肯担保？';
    }else if(!challenged&&old&&!old.alive&&old.faction==='ally'&&randomInt(100)<(nature(bot,room.day).trust*10+30)){
      text='昨天我错投了'+title(old.id)+'，这笔账我认。今天我想先核对'+n+'的说法。';
    }else if(!challenged&&old?.alive&&previous!==target&&scores.get(previous)<scores.get(target)-12){
      text='昨天我投了'+title(previous)+'，今天我改看'+n+'。请诸位把两人的票放在一起看。';
    }else if (disputed && !challenged) {
      text = earlierConflict(room, disputed) + '既然改了主意，可否说说缘由？';
    } else if (challenged) {
      text = `${title(challenged.actor)}，你的怀疑有何凭据？我更想听听${n}的说法。`;
    } else if (order && getPlayer(room,order.target).faction === 'ally') {
      text = `${n}曾立状指认${title(order.target)}，结果对方是盟军。这一笔怎么算？`;
    } else if (voted && !voted.alive && voted.faction === 'ally') {
      text = `上轮${n}投了${title(voted.id)}，出局的可是盟军。为何投他？`;
    } else if (room.council.duel) {
      text = `战书已下，二选一我倾向投${n}。你们怎么看？`;
    }
    if(!text && !room.council.duel && !challenged && living(room).some(p=>p.heroId==='lv' && p.id!==target && p!==bot && !p.skillUsed) && randomInt(100)<14){
      say(bot,{target,stance:1,text:'我对'+n+'还有疑心。吕布若要下战书，可敢点他的名？',lure:true});continue;
    }
    const clash=speeches.find(s=>s.target===target && s.actor!==bot.id && s.actor!==target && s.stance>0);
    if(!text && clash)text=title(clash.actor)+'刚才质疑了'+n+'，请两位各自讲清依据。';
    if(!text && !challenged && bot.faction==='ally' && randomInt(100)<18){
      const defended=pickByScore(choices,scores,false);
      if(scores.get(defended)<0){
        say(bot,{target:defended,stance:-1,text:'我愿意先保'+title(defended)+'一轮。总要给人一个辩解的机会。'});continue;
      }
    }
    if(!text&&nature(bot,room.day).attack>=3&&randomInt(100)<42){
      say(bot,{target,stance:1,text:'我暂押'+n+'。先别跟票，谁愿替他作保？我会把答复和首投放在一起看。',lure:true});continue;
    }
    if (!text && bot.heroId === 'cao') text = '今日我先点' + n + '。有意同投的，先说说各自的理由。';
    if (!text && bot.heroId === 'sima' && room.day >= 2) text = '眼下众说纷纭。今日该请' + n + '亮明立场了。';
    if (!text && bot.heroId === 'liu' && speeches.some(s => s.target === target && s.stance > 0) && scores.get(target) < 20) {
      say(bot, {target, stance:-1, text:'我愿意先保' + n + '。总要给人一个辩解的机会。'});
      continue;
    }
    if (!text) text = `我想听${n}说说。${TEMPER[bot.heroId].ask}`;
    const repeated=room.councilHistory?.slice(-2).some(h=>h.lines.some(s=>s.actor===bot.id&&s.text.endsWith(text)));
    if(speeches.length>=2&&!challenged&&!order&&!room.council.duel&&nature(bot,room.day).attack<=2&&Math.abs(scores.get(target))<5)break;
    if (repeated&&speeches.length>=2&&Math.abs(scores.get(target))<8)break;
    if (repeated||speeches.some(s=>s.text.endsWith(text))) text = openings.pop()(n);
    say(bot, {target, text, stance:1});
  }
}
function turnsUsed(speeches, id) {
  return speeches.filter(s => s.askedBy === id || (s.actor === id && s.intent && !s.freeQuestion)).length;
}

// Use only public turns directed at this seat, once per day. Keep facts outside flavour text.
const voices20={
 cao:['好，我记你这份人情。','再疑我一次也无妨，且看你拿什么服众。'],
 liu:['多谢相助，我仍愿听听两边的道理。','我愿再解释一遍，还请容人把话说完。'],
 guan:['今日相助之情，关某记下了。','关某行事，敢让诸位逐条核对。'],
 zhang:['嘿，总算有人替俺说话了！','又是俺？把凭据摆上来！'],
 zhuge:['多一人相助，仍要多一重印证。','旧疑未解，今日可有新证？'],
 sima:['此时替我解围，倒有意思。','阁下如此留心于我，所求为何？'],
 lv:['痛快！这份情我领了。','不服便当面来问！'],
 diao:['难得有人肯听妾身说话。','又问起此事，可是有人从中挑拨？'],
 zhao:['承蒙信任，云当据实相告。','我愿再答，莫让真凶乘隙。'],
 zhou:['公瑾谢过。且留一分余地。','所疑仍旧，何不换个角度？'],
 guo:['好意我领了，也许还能再试一人。','再想一步，若有人乐见你我相争呢？'],
 sun:['有你这句话，我便放心几分。','同一个疑点，可有第二人印证？'],
 xiang:['好，算你有眼光。','要问就问个明白，我奉陪！'],
 xun:['多谢。我愿与君同查。','我愿将事情从头梳理。'],
 huang:['老夫承你这份情。','老夫再答一次也无妨。'],
 jia:['这份人情，日后如何还呢？','盯着我，旁人倒是清静了。']
};
function addressCouncil(r,b,peer,stance,base){
 const lines=r.council?.speeches||[],before=[];
 for(const d of r.councilHistory||[]){
  if(d.day>=r.day)continue;
  const prior=d.lines.findLast(s=>s.actor===peer&&s.target===b.id&&publicPosition(s));
  const reply=d.lines.findLast(s=>s.actor===b.id&&s.askedBy===peer&&['support','doubt'].includes(s.move));
  if(prior||reply)before.push({day:d.day,sign:prior?publicPosition(prior):reply.move==='support'?-1:1});
 }
 const last=before.at(-1),favoured=stance<0;
 const familiar=last&&stance?('第'+last.day+'日你'+(last.sign>0?'质疑过我':'帮我说过话')+(last.sign*stance<0?'，今日却改了口。':'。')):'';
 const repeat=lines.some(s=>s.actor===b.id&&s.text.includes(base))||
  r.councilHistory?.at(-1)?.lines.some(s=>s.actor===b.id&&s.text.includes(base));
 const prefix=familiar&&last.sign*stance<0?'你为何改了主意？':voices20[b.heroId][favoured?0:1];
 const tag=earlierConflict(r,peer)&&favoured?'只是旧账还得对照票簿。':'';
 if(!repeat&&!familiar)return base;
 const candidate=familiar+prefix+tag+base;
 return lines.some(l=>l.actor===b.id&&l.text===candidate)?'第'+r.day+'日，再问一句。'+base:candidate;
}
function answerStatement(room, line) {
  const bots = living(room).filter(p => p.simulated);
  if (!room.smartBots || !bots.length) return;
  const bot = bots.find(p => p.id === line.target) || bots.find(p => p.id !== line.target);
  const t = TEMPER[bot.heroId];
  const speaker = heroTitle(room, line.actor);
  const named = heroTitle(room, line.target);
  const personal = bot.id === line.target;
  const suspect = botSuspicion(room, bot);
  const pool = (room.council.duel || [...suspect.keys()]).filter(id => id !== bot.id);
  const choice = pickByScore(pool, suspect);
  const other = heroTitle(room, choice);
  const evidence = earlierConflict(room, line.actor);
  let target = choice, stance = 1, text;
  if(line.intent==='probe'&&/没说|没有说|不怀疑|不认为|不觉得|并非|没指控|不曾说/.test(line.text)){
    stance=0;text='听明白了，'+speaker+'并未认定'+named+'有罪。我想听的是，你现在信谁？';
  }else if(line.intent==='probe'&&/先别投|暂缓|先不投|别急着投|解释/.test(line.text)){
    stance=0;text=personal?'容我说完。我的疑点在'+other+'，先听听他的票向。':'我愿听'+named+'解释，再决定首投。';
  }else if(line.intent==='probe'&&/改票|变票|查过|说过|不是说|说了/.test(line.text)){
    const day=room.day-(/前日|前天/.test(line.text)?2:1);
    const past=room.councilHistory.find(h=>h.day===day)?.lines.findLast(l=>l.actor===line.target);
    const vote=voteHistory(room).find(v=>v.day===day)?.ballots.find(b=>b.voter===line.target&&!b.masked);
    text=/改票|变票/.test(line.text)?(earlierConflict(room,line.target)|| (vote?'第'+day+'日'+named+'首投'+(vote.originalTarget?heroTitle(room,vote.originalTarget):'弃票')+'，这不能单独证明改票。':'没有可用的旧票，别急着下定论。')):
      (past?'第'+day+'日'+named+'说过「'+past.text.slice(0,66)+'」。口供还要有旁证。':'这一天没有他的公开发言可核对。');
    stance=0;
  }else if (line.intent === 'expose') {
    const temperament=nature(bot,room.day);
    text = personal ? (temperament.deceit>=4?'改票确有其事。可有人趁我改票，悄悄把票投给了'+other+'？去核一核。':temperament.attack>=4?'我改过票。你敢把自己的票也摆出来吗？':'先前那句承诺我没做到。请看我今天的票。')
      : named + '，这笔账得说清楚。你是听了谁的话才改票？';
    if (!personal) target = line.target;
  } else if (line.intent === 'defend') {
    target = line.actor;
    stance = suspect.get(line.actor) > 12 ? 1 : 0;
    text = evidence || (stance ? '我仍怀疑' + speaker + '。给个可以对照的票向吧。'
      : '我先听完' + speaker + '的解释。再请' + other + '说说看法。');
  } else if (line.intent === 'probe') {
    text = '若暂且信' + named + '，我会先查' + other + '。你愿意公开你的判断吗？';
    if (choice === line.target) {
      text = '我还信不过' + named + '。谁能拿出一条旁证？';
    }
  } else if (line.intent === 'protect') {
    text = (personal ? '多谢' + speaker + '替我说话。' : '你保' + named + '，可有旁证？') + '我更在意' + other + '的票向。';
  } else if (personal) {
    text = (evidence || speaker + '，你说我可疑，凭的是哪件事？') + '我倒想先听' + other + '说清楚。';
  } else {
    const agree = choice === line.target;
    text = agree ? '我也怀疑' + named + '，开票后咱们对一对。' : '我还要听' + named + '解释。眼下我更想投' + other + '。';
  }
  room.council.speeches.push({id:uid(), day:room.day, kind:'discussion', actor:bot.id,
    respondsTo:line.id, target, stance, text:personal?addressCouncil(room,bot,line.actor,line.stance,t.reply+text):t.reply+text});
}

// Reconstruct citations from the public record. Never accept a client-supplied quote.
function publicEvidence(room,ref){
  ensure(ref && typeof ref.id==='string' && Number.isInteger(ref.day) && ref.day>=1 && ref.day<=room.day,'无效证据');
  const day=ref.day,stamp='第'+day+'日', name=id=>heroTitle(room,id);
  if(ref.kind==='speech'){
    const lines=day===room.day?room.council.speeches:room.councilHistory.find(d=>d.day===day)?.lines;
    const s=lines?.find(s=>s.id===ref.id);
    ensure(s,'没有这条公开发言');
    const excerpt=s.text.length<=76?s.text:s.text.slice(0,75)+'…';
    return {actor:s.actor,quote:stamp+'发言「'+excerpt+'」',line:s};
  }
  if(ref.kind==='order'){
    const d=room.declarations.find(d=>d.actor===ref.id && d.day===day);
    ensure(d,'未找到这份军令状');
    const n=d.target?name(d.target):'';
    const words={spy:'怀疑'+n+'是内应',ally:'相信'+n+'是盟军',acted:'认为'+n+'昨夜有行动',idle:'认为'+n+'昨夜无行动',vote:'承诺首投'+n,abstain:'承诺弃票'};
    return {actor:d.actor,quote:stamp+'军令状「'+words[d.kind]+'」',order:d};
  }
  ensure(['first','runoff'].includes(ref.kind) && day<room.day,'只能引用已开票的往日记录');
  const vote=voteHistory(room).find(v=>v.day===day);
  const round=ref.kind==='first'?vote:vote?.revote;
  const b=round?.ballots.find(b=>b.voter===ref.id);
  ensure(b,'没有这张公开选票');
  const forced=!!round.forced?.includes(b.voter);
  return {actor:b.voter,quote:stamp+(ref.kind==='first'?'首投':'加投')+(forced?'未交，按弃票计':b.finalTarget?'投给'+name(b.finalTarget):'弃票'),ballot:b,forced,vote};
}
// Only plain public facts enter the dialogue renderer. New renderers can consume this same packet.
// Every explanation is reconstructed from completed public records and the current exchange.
function reaction(room,bot,turn){
 const lines=room.council.speeches;
 const self=turn.target===bot.id,peer=self?turn.actor:turn.target;
 const prior=lines.filter(x=>x!==turn&&x.actor===turn.actor&&x.target===turn.target&&x.intent==='debate'&&x.topic===turn.topic);
 const yesterday=voteHistory(room).find(v=>v.day===room.day-1);
 const ballot=yesterday?.ballots.find(b=>b.voter===peer&&!b.masked&&!yesterday.forced?.includes(peer));
 const fact=earlierConflict(room,peer);
 const backed=turn.position==='back';
 const repeated=prior.some(x=>['press','withdraw','proof'].includes(x.position));
 const attack=TRAITS[bot.heroId][3],caution=TRAITS[bot.heroId][2];
 const evidence=fact|| (ballot?publicEvidence(room,{kind:'first',id:peer,day:yesterday.day}).quote:'');
 const mood=backed?(prior.length&&self?'得意':'信任'):self&&repeated?(attack>=4?'愤怒':'慌乱'):
  self&&attack>=4&&turn.position==='press'?'愤怒':fact||ballot?.originalTarget===bot.id||caution>=4?'警惕':'冷静';
 const words={冷静:'把前后两句话分开看。',警惕:'我还留着一个疑问。',愤怒:'休要咄咄逼人！',慌乱:'且慢，容我理一理。',信任:'这句声援我记下了。',得意:'看来方才的话没有白说。'};
 const shift=prior.at(-1)?.position==='back'&&!backed?'方才还在声援，如今又有疑问？':repeated&&self?'这个话头还要追下去？':'';
 return {mood,evidence,lead:shift+words[mood]};
}
function argumentPacket(room,root,speaker,side,round){
  const fact=publicEvidence(room,{kind:'speech',day:room.day,id:root.id});
  const ballots=voteHistory(room).at(-1);
  const ballot=ballots?.ballots.find(b=>b.voter===root.actor);
  const point=earlierConflict(room,root.actor) || (ballot && !ballots.forced?.includes(root.actor)?
    '第'+ballots.day+'日首投，'+heroTitle(room,root.actor)+(ballot.originalTarget?'投给了'+heroTitle(room,ballot.originalTarget):'弃票')+'。':'');
  return {quote:fact.quote,point,side,round,speaker:speaker.heroId,subject:heroTitle(room,root.actor),self:speaker.id===root.actor,
    focus:root.target?heroTitle(room,root.target):'这桩事'};
}
function argue({point,side,round,speaker,subject,self,focus,tone=''}){
 const t=TEMPER[speaker], risk=TRAITS[speaker][3];
 const opening=self?['我说的正是'+focus+'。','再说一句，方才的判断我认。','我把话放在这里。']:
    [subject+'，且慢。','诸位再想一想。','我来作最后一问。'];
 const detail=point || (self?'诸位可把我的原话和今日首投对照。':'今日这番话，开票后自可核实。');
 const words=side>0?(self?'质疑我，也该拿出票簿来。':risk>3?'请他现在就表明票向。':'我对他的说法还有疑问。')
   :side<0?(self?'多谢作证，诸位也请另找旁证。':'眼下我愿暂信他一回。'):'单凭这句话，还断不了阵营。';
 return t.reply+tone+opening[round-1]+detail+words;
}
const TREATIES={ally:'请求结盟',joint:'联合指控',vouch:'公开担保',turn:'策反试探'};
function answerPact(room,pact,player,accept){
 ensure(room.phase==='discussion' && player.alive && player.id===pact?.peer && pact.status==='pending' && typeof accept==='boolean','这份邀约已失效或不属于你');
 pact.status=accept?'sealed':'refused';
 if(room.story&&accept&&pact.kind==='ally'&&pact.actor===room.ownerId&&
 (room.story.i===3&&room.story.asked||room.story.i===0&&['guan','zhang'].every(h=>[pact.peer,pact.target].some(id=>getPlayer(room,id).heroId===h))))room.story.pact=true;
 const positive=pact.kind==='joint'||pact.kind==='turn';
 room.council.speeches.push({id:uid(),actor:player.id,day:room.day,kind:'discussion',target:pact.target,respondsTo:pact.id,
   stance:accept?(positive?1:-1):0,text:accept?TEMPER[player.heroId].reply+(positive?'我同意首投':'此轮我不会投')+heroTitle(room,pact.target)+'。':'我不接这份约，容我自行判断。'});
}
// An initiative uses only the speaker's own suspicion and the public ledger.
function initiative(room,bots){
 const c=room.council,live=living(room);
 if(c.pacts?.length||live.length<3||room.mission||room.options?.ordered)return;
 const prior=voteHistory(room).at(-1);
 const last=prior?.revote||prior;
 const previous=room.councilHistory?.at(-1)?.lines||[];
 const available=shuffle(bots.filter(b=>!c.speeches.some(s=>s.actor===b.id)&&!previous.some(s=>s.actor===b.id&&s.intent==='pact')));
 for(const b of available){
  const t=nature(b,room.day);
  if(randomInt(100)>(prior?15:5)+t.attack*3+t.trust*2)continue;
  const scores=botSuspicion(room,b);
  const ids=[...scores.keys()].filter(id=>!c.duel||c.duel.includes(id));
  if(!ids.length)continue;
  const high=pickByScore(ids,scores),low=pickByScore(ids,scores,false);
  const protect=low!==high&&scores.get(low)<0&&(t.trust>=t.attack||randomInt(100)<36);
  const target=protect?low:high;
  const peers=live.filter(p=>p!==b&&p.id!==target);
  const dissent=peers.filter(p=>last?.ballots.some(v=>v.voter===p.id&&v.finalTarget&&v.finalTarget!==target&&getPlayer(room,v.finalTarget)?.alive));
  const turn=!protect&&dissent.length&&t.attack+t.deceit>=4&&randomInt(100)<60;
  const group=turn?dissent:peers;
  const peer=group.find(p=>!p.simulated&&randomInt(100)<60)||group.slice().sort((a,b)=>scores.get(a.id)-scores.get(b.id))[0];
  const kind=protect?(randomInt(100)<50?'ally':'vouch'):turn?'turn':'joint';
  if(!prior&&c.speeches.length>=2&&kind!=='vouch'&&peer.simulated)return;
  if(!prior&&c.speeches.length>=3){
   const tail=c.speeches.at(-1);
   if(tail.source||tail.lure)return;
   c.speeches.pop();
  }
  propose(room,b,{kind,peer:peer.id,target},true);
  return;
 }
}
function propose(room,player,{kind,peer,target},internal=false){
 ensure(room.phase==='discussion'&&player.alive&&(!player.simulated||internal)&&typeof kind==='string'&&Object.hasOwn(TREATIES,kind),'仅军议时可提议');
 ensure(trickToday(room,'block')?.ids[0]!==player.id,'釜底抽薪生效，今日不能发起新盟约');
 const c=room.council, list=c.pacts??=[];
 ensure(list.filter(x=>x.actor===player.id).length<treatyLimit(room)&&turnsUsed(c.speeches,player.id)<turnLimit(room,player.id),'提议需保留发言次数和盟约名额');
 const person=getPlayer(room,target),single=kind==='vouch',partner=single?null:getPlayer(room,peer);
 ensure(person.alive&&person!==player&&(single||partner.alive&&partner!==person&&partner!==player),'请指定不同的存活武将');
 const positive=kind==='joint'||kind==='turn';
 ensure(!positive||!c.duel||c.duel.includes(target),'请从搦战对象中选择');
 const pact={id:uid(),kind,actor:player.id,peer:partner?.id||null,target,status:single?'sealed':'pending'};
 list.push(pact);
 const name=heroTitle(room,target);
 c.speeches.push({id:pact.id,day:room.day,actor:player.id,target,kind:'discussion',intent:'pact',stance:positive?1:-1,
   text:TREATIES[kind]+' · '+(single?'我为'+name+'担保，首投不投他。':heroTitle(room,peer)+'，'+({ally:'你我共保',joint:'请同我首投',turn:'请改变立场，随我改投'}[kind])+name+'，意下如何？')});
 if(!partner?.simulated)return;
 const scores=botSuspicion(room,partner),risk=nature(partner,room.day);
 const worth=(positive?1:-1)*(scores.get(target)||0)-(scores.get(player.id)||0)*0.45;
 const bluff=partner.faction==='spy' && randomInt(100)<risk.deceit*12;
 const sworn=room.story?.i===0&&player.id===room.ownerId&&kind==='ally'&&['guan','zhang'].every(id=>[partner.heroId,person.heroId].includes(id));
 answerPact(room,pact,partner,sworn||bluff||worth>=(kind==='turn'?12:6)-risk.trust*3);
}
function auditPacts(room,vote){
 const results=[];
 for(const pact of room.council?.pacts||[]){
   if(pact.status!=='sealed')continue;
   const positive=['joint','turn'].includes(pact.kind);
   for(const actor of [pact.actor,pact.peer].filter(Boolean)){
     const ballot=vote.ballots.find(b=>b.voter===actor);
     const exempt=!ballot||vote.forced?.includes(actor)||positive&&vote.duel&&!vote.duel.includes(pact.target);
     const broken=!exempt && (ballot.originalTarget===pact.target)!==positive;
     const fact=heroTitle(room,actor)+' · '+TREATIES[pact.kind]+'（'+heroTitle(room,pact.target)+'）'+(exempt?'免评':broken?'背约':'守约');
     results.push({id:pact.id,actor,broken,exempt:!!exempt,fact});
   }
 }
 return results;
}
function stratagem(r,p,d){
 ensure(r.phase==='discussion'&&p.alive&&!p.simulated&&!r.muted?.includes(p.id),'请在军议时亲自发言');
 const lines=r.council.speeches;
 ensure(turnsUsed(lines,p.id)<turnLimit(r,p.id)&&!lines.some(s=>s.actor===p.id&&s.intent==='stratagem'),'今日用计次数已尽');
 const q=getPlayer(r,d.target),name=heroTitle(r,q.id);
 ensure(q.alive&&q!==p,'请选择其他存活武将');
 const kinds={
  report:'我有查验消息，'+name+'是内应。',
  frame:'我怀疑'+name+'在借刀杀人，请诸位追查。',
  feign:'我愿与'+name+'共进退，请把你的消息告诉我。',
  cut:'此前的交情到此为止，我主张今日放逐'+name+'。',
  shield:'我以名誉担保，'+name+'绝非内应。',
  bait:name+'，今夜请把技能留给我，明日自见分晓。'
 };
 ensure(typeof d.kind==='string'&&Object.hasOwn(kinds,d.kind),'请选择计策');
 const root={actor:p.id,target:q.id,id:uid(),day:r.day,kind:'discussion',intent:'stratagem',position:d.kind,
  stance:['shield','feign'].includes(d.kind)?-1:d.kind==='bait'?0:1,text:'〔待核口供〕'+kinds[d.kind]};
 if(d.kind==='frame'){
  const ref={kind:'first',id:q.id,day:r.day-1};
  const fact=publicEvidence(r,ref);
  ensure(!fact.forced&&!fact.ballot.masked,'没有可引的有效票据');
  root.text='〔公开票簿〕'+name+fact.quote+'。'+root.text;
  root.citation={...ref,quote:fact.quote,mode:'accuse'};
 }
 lines.push(root);
 if(!r.smartBots)return;
 const hearers=living(r).filter(x=>x.simulated);
 const reply=hearers.find(x=>x===q)||hearers[0];
 if(!reply)return;
 const earlier=r.councilHistory?.flatMap(h=>h.lines).findLast(x=>x.actor===p.id&&x.target===q.id&&publicPosition(x)*root.stance<0);
 const response=earlier?'你第'+earlier.day+'日的说法恰好相反，凭什么改口？':
  ({report:'查验是哪一夜？还有谁能印证？',frame:'这张票我认，动机却还得另查。',feign:'先把你的票向说清，再谈合作。',cut:'你急于划清界限，先解释之前的立场。',shield:'凭何作保？我只看你开票时怎么做。',bait:'技能何时动用，我自有分寸。'})[d.kind];
 lines.push({actor:reply.id,target:p.id,id:uid(),kind:'discussion',day:r.day,respondsTo:root.id,stance:earlier?1:0,text:TEMPER[reply.heroId].reply+(reply===q?response:'此话涉及'+name+'，我要求举证。')});
}
function publicPosition(s){
 if(s.intent==='stratagem')return ['shield','feign'].includes(s.position)?-1:s.position==='bait'?0:1;
 if(['accuse','expose','rally'].includes(s.intent))return 1;
 if(s.intent==='protect')return -1;
 if(s.intent==='pact')return /联合指控|策反试探/.test(s.text)?1:-1;
 if(s.intent==='debate')return s.position==='back'?-1:s.position==='press'?1:0;
 if(s.intent||s.topic)return 0;
 if(/我愿意?先保|此轮我不会投/.test(s.text))return -1;
 if(/把票压在|我同意首投|二选一我倾向投/.test(s.text))return 1;
 return 0;
}
function questionsFor(room,id){
 const prev=voteHistory(room).filter(v=>v.day<room.day).at(-1);
 const vote=(prev?.revote||prev)?.ballots.find(b=>b.voter===id);
 const past=(room.councilHistory||[]).flatMap(d=>d.lines).filter(s=>s.actor===id&&s.target&&publicPosition(s));
 const now=room.council.speeches.filter(s=>s.actor===id&&s.target&&publicPosition(s));
 const items=[];
 for(const a of past.slice().reverse()){
  const b=now.find(s=>s.target===a.target&&publicPosition(s)===-publicPosition(a));
  if(b){items.push({key:'switch',target:a.target,text:'第'+a.day+'日你说「'+a.text+'」今日却说「'+b.text+'」为何改变立场？'});break}
 }
 if(vote)items.push({key:'vote',target:vote.finalTarget,text:'第'+prev.day+'日你为何'+(vote.finalTarget?'投了'+heroTitle(room,vote.finalTarget):'弃票')+'？'});
 const support=now.concat(past).find(s=>publicPosition(s)<0);
 if(support)items.push({key:'support',target:support.target,text:'你说「'+support.text+'」现在仍愿替'+heroTitle(room,support.target)+'担保吗？'});
 items.push({key:'night',text:'昨夜有何行动，可愿当众说明？'});if(!simpleRules(room))items.push({key:'pledge',text:'今天愿意立军令状表明票向吗？'});
 return items;
}
function interrogate(room,p,{target,key}){
 ensure(room.phase==='discussion'&&p.alive&&!p.simulated,'仅在军议时质询');
 const called=getPlayer(room,target),lines=room.council.speeches;
 ensure(called.alive&&called!==p,'请选择其他存活者');
 const q=questionsFor(room,target).find(x=>x.key===key);
 const extra=room.weather?.key==='beacon'&&!lines.some(s=>s.actor===p.id&&s.freeQuestion);
 ensure(q&&(extra||turnsUsed(lines,p.id)<turnLimit(room,p.id))&&!lines.some(s=>s.actor===p.id&&s.intent==='interrogate'&&s.target===target&&s.position===key),'问题已失效、重复或发言次数已用完');
 if(room.story&&p.id===room.ownerId)room.story.asked=true;
 const root={id:uid(),day:room.day,kind:'discussion',actor:p.id,intent:'interrogate',freeQuestion:extra,target,position:key,stance:0,text:heroTitle(room,target)+'，'+q.text};
 lines.push(root);
 if(!called.simulated||!room.smartBots)return;
 const scores=botSuspicion(room,called),risk=scores.get(q.target)||0;
 const name=q.target?heroTitle(room,q.target):'此席',pledge=room.declarations.find(d=>d.actor===target);
 const voted=q.target&&getPlayer(room,q.target);
 const text={
  vote:!voted?'我当时没有把握，弃票也要担责。':!voted.alive&&voted.faction==='ally'?'我错投了'+name+'，这笔账我认。':risk>5?'我仍怀疑'+name+'，请查他与谁同投。':'那一票只代表当时的判断，今天我要重新核对。',
  switch:risk>5?'我今天对'+name+'仍有疑心，愿听他说明。':'我重新看了票簿，不能沿用昨天的判断。请看我今天投谁。',
  support:risk>10?'我收回对'+name+'的支持，今天请他自辩。':'我仍愿意听'+name+'把话说完，但担保要等我亲自落印。',
  night:called.faction==='spy'&&nature(called,room.day).deceit>=4?'昨夜我一直按兵未动。你有相反的证据吗？':room.botMemory?.[target]?.some(n=>n.day===room.day)?'我手上有昨夜的线索。先让其他人表态，我再决定是否公开。':'我不打算交代夜里的细节，先拿公开证据说话。',
  pledge:pledge?'我在第'+pledge.day+'日已立状，请核对原文。':nature(called,room.day).risk>=3?'我愿意表态，但请以稍后实际军令为准。':'现在押票太早，我先保留意见。'
 }[key];
 const tone=reaction(room,called,root);
 lines.push({id:uid(),day:room.day,kind:'discussion',actor:target,target:p.id,respondsTo:root.id,stance:0,feeling:tone.mood,text:TEMPER[called.heroId].reply+tone.lead+text+(tone.evidence?'也请核对，'+tone.evidence:'')});
 if(called.card?.key==='reply'&&!called.card.spent)playCard(room,called);
 const third=living(room).find(x=>x.simulated&&x!==called&&x!==p);
 if(!third)return;
 const suspicion=botSuspicion(room,third).get(target)||0;
 if(Math.abs(suspicion)<5)return;
 lines.push({id:uid(),day:room.day,kind:'discussion',actor:third.id,target,respondsTo:root.id,stance:Math.sign(suspicion),text:suspicion>0?'这番解释还不够。请把证据摆上来。':'我赞同先查明票簿，不能只凭一句话定罪。'});
}
function debate(room,player,{id,move}){
 const prompts={back:['我支持这番话，请诸位再看原文。',-1],press:['我质疑这番话。敢拿你的票向作证吗？',1],audit:['请旁人对照票簿，这番话能否成立？',0],proof:['请拿出对应的公开证据。',0],bond:['你可愿为这番话担保？',0],withdraw:['我撤回对这番话的支持。',1],silent:['此事我暂不表态。',0]};
 ensure(room.phase==='discussion' && player.alive && !player.simulated,'仅存活玩家可参与军议');
 const lines=room.council.speeches,root=lines.find(l=>l.id===id && !l.topic && l.day===room.day);
 ensure(root && root.actor!==player.id && getPlayer(room,root.actor).alive,'请选择另一名存活者的发言');
 ensure(typeof move==='string'&&Object.hasOwn(prompts,move),'未知辩论方式');
 const prior=lines.filter(l=>l.topic===id && l.intent==='debate');
 ensure(prior.length<3 && turnsUsed(lines,player.id)<turnLimit(room,player.id),'每个议题和个人均限三次');
 ensure(!prior.some(l=>l.actor===player.id && l.position===move),'本轮已表达过这项意见');
 const round=prior.length+1,[text,stance]=prompts[move];
 const turn={id:uid(),kind:'discussion',intent:'debate',position:move,day:room.day,actor:player.id,target:root.actor,topic:id,round,stance,text:heroTitle(room,root.actor)+'，'+text};
 lines.push(turn);
 if(move==='silent'||!room.smartBots)return;
 const bots=living(room).filter(p=>p.simulated);
 const defendant=bots.find(p=>p.id===root.actor);
 const third=bots.filter(p=>p!==defendant).sort((a,b)=>Number(lines.some(l=>l.topic===id&&l.actor===a.id))-Number(lines.some(l=>l.topic===id&&l.actor===b.id))||TRAITS[b.heroId][3]-TRAITS[a.heroId][3]);
 for(const bot of [defendant,...third.slice(0,move==='audit'?2:1)].filter(Boolean)){
   const suspicion=botSuspicion(room,bot).get(root.actor)||0;
   const side=bot===defendant?stance:suspicion>10?1:suspicion< -8?-1:0;
   const packet=argumentPacket(room,root,bot,side,round),tone=reaction(room,bot,turn);
   if(tone.evidence)packet.point=tone.evidence;
   packet.tone=tone.lead;
   lines.push({id:uid(),kind:'discussion',actor:bot.id,topic:id,round,day:room.day,target:bot===defendant?player.id:root.actor,
     respondsTo:turn.id,stance:side,feeling:tone.mood,text:argue(packet)});
 }
}
function confront(room,player,{ref,mode}){
  ensure(room.phase==='discussion' && player.alive && !player.simulated,'只能在军议时对质');
  const questions={why:'当时有何依据？',counter:'这条线索还说服不了我，请给出旁证。',accept:'我暂时接受你的解释。',accuse:'我怀疑你的立场，请当众回应。'};
  ensure(typeof mode==='string' && Object.hasOwn(questions,mode),'请选择对质方式');
  const lines=room.council.speeches;
  ensure(turnsUsed(lines,player.id)<turnLimit(room,player.id),'今天已用完发言次数（三次或事件额外一次）');
  const fact=publicEvidence(room,ref);
  const actor=getPlayer(room,fact.actor);
  ensure(actor.alive && actor!==player,'只能与另一名存活武将对质');
  const key=[ref.kind,ref.day,ref.id,mode].join('/');
  ensure(!lines.some(l=>l.actor===player.id && l.citeKey===key),'已用相同证据提出过此问题');
  const stance=mode==='accept'?-1:mode==='why'?0:1;
  const line={id:uid(),actor:player.id,target:actor.id,day:room.day,kind:'discussion',intent:'confront',stance,citeKey:key,
    citation:{kind:ref.kind,id:ref.id,day:ref.day,mode},text:heroTitle(room,actor.id)+'，'+fact.quote+'。'+questions[mode]};
  lines.push(line);
  if(!actor.simulated||!room.smartBots)return;
  const prev=voteHistory(room).find(v=>v.day===ref.day);
  const first=prev?.ballots.find(b=>b.voter===actor.id);
  const commitment=room.declarations.find(d=>d.actor===actor.id && d.day===ref.day && ['vote','abstain'].includes(d.kind));
  const conflict=room.councilHistory.find(h=>h.day===ref.day)?.evidence.find(e=>e.actor===actor.id && e.broken);
  const name=id=>heroTitle(room,id);
  let reply;
  if(mode==='accept')reply='多谢。我的话到底有几分可信，还请对照下一轮票簿。';
  else if(fact.forced || prev?.forced?.includes(actor.id) && ref.kind!=='runoff')reply=(ref.kind==='runoff'?'那轮加投':'那轮首投')+'我没能交票，簿上按弃票计，不能拿它断定我的立场。';
  else if(commitment?.target && prev?.duel && !prev.duel.includes(commitment.target))
    reply='搦战只准投'+prev.duel.map(name).join('、')+'。我原先承诺投的'+name(commitment.target)+'已不在其中。';
  else if(conflict)reply=conflict.fact+'我改了判断，你可以继续问我的票向。';
  else if(fact.ballot){
    const other=fact.ballot.finalTarget && getPlayer(room,fact.ballot.finalTarget);
    reply=!other?'这一轮我选择弃票，凭当时的线索我不愿点名。':
      !other.alive?'我投的'+name(other.id)+'后来亮明是'+(other.faction==='spy'?'内应':'盟军')+'。这一票可以复查。':
      '我当时盯的是'+name(other.id)+'，他还在席上，何不也听他解释？';
  }else if(first && commitment && first.originalTarget===commitment.target)reply='对照当日首投，我履行了这份军令状。我也愿听你为何质疑。';
  else if(fact.line?.target && fact.line.target!==actor.id){
    const other=fact.line.target;
    const witness=lines.find(s=>s!==line && s.actor!==actor.id && s.target===other && s.stance>0);
    reply=witness?name(witness.actor)+'今天也质疑过'+name(other)+'。我们可以各自说说理由。':
      '当时我谈的是'+name(other)+'。这只是我的判断，你若有相反的证据，请拿出来。';
  }else reply='我的判断可能有错。你可以对照我的首投，看看我是否言行一致。';
  lines.push({id:uid(),day:room.day,actor:actor.id,kind:'discussion',target:player.id,stance:0,respondsTo:line.id,text:TEMPER[actor.heroId].reply+reply});
}
function speak(room, player, {intent, target, words:raw, peer}) {
  ensure(room.phase === 'discussion' && player.alive && !player.simulated, '存活玩家可在白天军议发言');
  const speeches = room.council.speeches ??= [];
  ensure(turnsUsed(speeches, player.id)<turnLimit(room,player.id), '今天已用完发言次数（三次或事件额外一次）');
  const self = intent === 'defend';
  const person = self ? player : getPlayer(room, target);
  ensure(person.alive && (self || person.id !== player.id), '请选择其他存活武将');
  ensure(!speeches.some(s => s.actor === player.id && s.intent === intent && s.target === person.id && !(intent==='probe' && typeof raw==='string' && !s.text.startsWith('「'+raw.trim()+'」'))), '你已作过相同表态');
  const name = heroTitle(room, person.id);
  const fact = earlierConflict(room, person.id);
  if (intent === 'expose') ensure(fact, '尚无可核实的改票记录');
  if (intent === 'rally') ensure(!room.council.duel || room.council.duel.includes(person.id), '请在搦战两席中选择');
  const words = {
    accuse:'我怀疑' + name + '是内应。请你说说，今日最想投谁？',
    defend:'我为自己辩一句。昨夜有动静也可能是武将技，请拿公开线索来对质。',
    protect:'我愿保' + name + '一轮。今日先听听其他人的说法。',
    rally:'我今日首投' + name + '，请诸位随我同投。',
    expose:fact + '请当众解释为何改票。',
    probe:'若' + name + '是盟军，诸位还会怀疑谁？'
  };
  ensure(Object.hasOwn(words, intent) && typeof intent === 'string', '请选择发言方式');
  const stance = ['defend','protect'].includes(intent) ? -1 : intent === 'probe' ? 0 : 1;
  const line = {id:uid(), day:room.day, actor:player.id, kind:'discussion', target:person.id,
    intent, text:words[intent], stance};
  if(raw!==undefined){
    ensure(!room.muted?.includes(player.id),'你已被禁言',403);
    ensure(typeof raw==='string'&&raw.trim()&&raw.length<=120&&!/[\u0000-\u001f\u202a-\u202e]/.test(raw),'请输入 1 至 120 字单行发言');
    if(peer){
      const ally=getPlayer(room,peer);
      ensure(intent==='accuse'&&ally.alive&&ally!==person&&ally!==player,'关联质疑需要两名不同的其他存活武将');
      line.peer=peer;
    }
    line.text='「'+raw.trim()+'」 · '+({accuse:'质疑',protect:'支持',probe:'试探',defend:'自辩',expose:'追查改票',rally:'号票'})[intent]+name+(peer?'与'+heroTitle(room,peer):'');
  }
  speeches.push(line);
  answerStatement(room, line);
  if(line.peer&&room.smartBots&&getPlayer(room,line.peer).simulated){
   const second=getPlayer(room,line.peer);
   speeches.push({actor:second.id,id:uid(),day:room.day,kind:'discussion',target:player.id,respondsTo:line.id,stance:0,
    text:TEMPER[second.heroId].reply+'我与'+name+'是否同行，请把两人的旧票逐日对照。'});
  }
}

function questionBot(room, player, speechId, move = 'ask') {
  ensure(room.auto && room.smartBots && room.phase === 'discussion' && player.alive, '仅存活玩家可在白天军议追问');
  ensure(['ask','press','doubt','support'].includes(move), '请选择发言方式');
  const {speeches} = room.council;
  const speech = speeches.find(s => s.id === speechId);
  ensure(speech && (!speech.replyTo || move !== 'ask'), '请选择本轮的演示席发言');
  const bot = getPlayer(room,speech.actor);
  ensure(bot.alive && bot.simulated && speech.target, '请选择在席演示武将');
  const turns = speeches.filter(s=>s.askedBy===player.id);
  ensure(turnsUsed(speeches, player.id)<turnLimit(room,player.id),'今天已用完发言次数（三次或事件额外一次）');
  ensure(!turns.some(s => s.actor === bot.id && (s.move || 'ask') === move), '同一武将每种问法每天仅一次');
  const target = getPlayer(room, speech.target);
  const name = heroTitle(room, target.id);
  const order = room.declarations.find(d => d.actor === target.id);
  const last = voteHistory(room).at(-1);
  const ballot = (last?.revote || last)?.ballots.find(b => b.voter === target.id);
  const claim = room.declarations.find(d => d.actor === bot.id && d.day === room.day);
  let text;
  if (speech.source === 'sima') {
    text = heroOf(room, target).timing === 'night' ? `${name}有夜技。鹰视只看得出动静，分不清他用的是技能还是暗杀。`
      : `${name}只有白天技能。若昨夜有行动，就只能是执行暗杀。没有动静也不能排除他是另一个内应。`;
  } else if (speech.source === 'zhuge') {
    text = '观星只能比对两人，不能直接验出内应。等其中一人亮明阵营，再用我的话推另一人。';
  } else if (speech.source === 'zhang') {
    text = '断喝能拦武将技，却拦不住行刺。谁要拿这句话给自己洗清嫌疑，我就要追问他了。';
  } else if (speech.source === 'guan') {
    text = `昨夜没有人阵亡，所以我才保${name}。你若怀疑我的话，等终局对照守义记录。`;
  } else if (earlierConflict(room, target.id)) {
    text = earlierConflict(room, target.id) + '我想核实，是什么让他改了票。';
  } else if (order) {
    const n = order.target && heroTitle(room, order.target);
    const words = {spy:`怀疑${n}是内应`, ally:`相信${n}是盟军`, acted:`断言${n}昨夜有行动`, idle:`断言${n}昨夜没行动`, vote:`承诺首投${n}`, abstain:'承诺弃票'};
    text = `${name}第${order.day}日立过军令状，${words[order.kind]}。记下这句话，再对照他的票。`;
  } else if (ballot) {
    text = `翻翻第${last.day}日的票簿，${name}${ballot.finalTarget ? '投了' + heroTitle(room, ballot.finalTarget) : '弃了票'}。我想听听他当时的理由。`;
  } else if (claim?.kind === 'vote') {
    text = `我已立状，首投${heroTitle(room,claim.target)}。若不是战书逼我改票，到时拿票簿问我。`;
  } else {
    const other = speeches.find(s => s.actor !== bot.id && s.target === target.id && !s.replyTo);
    text = other ? `${heroTitle(room,other.actor)}也提到了${name}。两个人提及他，并不能证明他是哪一边。`
      : `眼下还没有${name}的票可查。我想听他先报一个怀疑的人，开票后再看他说到做到没有。`;
  }
  const t = TEMPER[bot.heroId];
  let focus = target.id, stance = 0;
  if (move === 'press') {
    const scores = botSuspicion(room, bot);
    const pool = (room.council.duel || [...scores.keys()]).filter(id=>id !== bot.id);
    const promise = room.declarations.find(d=>d.actor===bot.id && d.day===room.day && d.kind==='vote');
    focus = promise && pool.includes(promise.target) ? promise.target : pickByScore(pool,scores);
    stance = 1;
    text = t.lead + (promise?.target === focus ? '军令已立，我首投' : '非要我现在选，我会投') +
      heroTitle(room,focus) + '。开票时你尽可查我的票。';
  } else if (move === 'doubt') {
    const challenge = earlierConflict(room, bot.id);
    text = t.reply + (challenge ? challenge + '我确实改过主意，且看我今天的票。' :
      ballot ? `上回${name}${ballot.finalTarget ? '投了'+heroTitle(room,ballot.finalTarget) : '弃票'}，这可有票簿为证。你作何解释？`
      : `不信我也罢。你敢当众立状，写下你对${name}的判断吗？`);
  } else if (move === 'support') {
    text = t.lead + `多谢${heroTitle(room,player.id)}。先听听其余人怎么说，别让我们的两句话替全桌定案。`;
  }
  if(simpleRules(room))text=text.replace(/你敢当众立状，写下/,'你敢当众说出');
  if(['support','doubt'].includes(move))text=addressCouncil(room,bot,player.id,move==='support'?-1:1,text);
  speeches.push({id:uid(), day:room.day, actor:bot.id, kind:'discussion', target:focus, stance,
    replyTo:speech.id, askedBy:player.id, move, text});
}
function smartDefenseSpeech(room, bot) {
  if (!bot?.simulated) return;
  const speeches = room.council.speeches ??= [];
  const rival = pickByScore(room.council.tied.filter(id => id !== bot.id), botSuspicion(room, bot));
  const n = heroTitle(room, rival);
  const lines = [
    `我若是内应，何必站到明处？请回头看看${n}这轮投给了谁。`,
    `我不认这顶帽子。请把我的军议发言和票簿放在一起看，加投我选${n}。`,
    `这轮出我，内应就少了一个对手。请再想想${n}的立场。`
  ];
  speeches.push({id:uid(), day:room.day, actor:bot.id, kind:'defense', target:rival, text:TEMPER[bot.heroId].reply + lines[randomInt(lines.length)], stance:1});
}
// 性格跟随武将。决策只接收该席自己的判断、公开表态和公开票簿。
const TEMPER = {
 xiang:{style:'果敢',own:18,crowd:5,promise:32,lead:'且听我说！',ask:'敢当众表态吗？',reply:'有话直说。'},
 xun:{style:'慎思',own:18,crowd:5,promise:32,lead:'彧有一问。',ask:'可有旁证？',reply:'还请细思。'},
 huang:{style:'坚毅',own:18,crowd:5,promise:32,lead:'老夫直言。',ask:'此票可敢先定？',reply:'老夫在此。'},
 jia:{style:'善谋',own:18,crowd:5,promise:32,lead:'倒也未必。',ask:'若他所言不实呢？',reply:'此处有疑。'},
  zhao:{style:'果敢', own:17,crowd:6,promise:42,lead:'云愿请命。',ask:'昨夜谁值得护卫？',reply:'请据实相告。'},
  zhou:{style:'洞察', own:20,crowd:5,promise:28,lead:'且听公瑾一言。',ask:'谁与你同心？',reply:'两相印证，自有分晓。'},
  guo:{style:'奇谋', own:16,crowd:4,promise:23,lead:'嘉有一计。',ask:'若此人无辜，又当如何？',reply:'不妨再推一步。'},
  sun:{style:'权衡', own:12,crowd:8,promise:32,lead:'诸位暂缓。',ask:'次高票者又当如何？',reply:'容我权衡。'},
  cao:   {style:'多疑', own:22, crowd:4, promise:20, lead:'诸位莫急。', ask:'若今日由你定夺，你要放逐谁？', reply:'此话我先记下，开票再见分晓。'},
  liu:   {style:'宽厚', own:9, crowd:9, promise:40, lead:'诸位且听我一言。', ask:'若有人能为他作证，还请直言。', reply:'容我多问一句，莫要误伤同袍。'},
  zhuge: {style:'审慎', own:18, crowd:3, promise:36, lead:'依亮之见，', ask:'把昨夜所见与今日所言对照，哪一处说不通？', reply:'一事归一事，先核实先后次序。'},
  sima:  {style:'深藏', own:14, crowd:2, promise:26, lead:'且慢。', ask:'我倒要看看，谁会先替他开口。', reply:'我只说所见，余下的，请诸位自断。'},
  guan:  {style:'重诺', own:25, crowd:4, promise:56, lead:'关某有言在先。', ask:'敢不敢立下军令状？', reply:'既有一言在先，就该守信。'},
  zhang: {style:'直率', own:10, crowd:13, promise:18, lead:'都听好了！', ask:'有话直说，莫绕弯子！', reply:'少拿空话来搪塞俺！'},
  lv:    {style:'好胜', own:31, crowd:3, promise:24, lead:'帐前论个明白！', ask:'可敢当面与我对质？', reply:'有胆便冲我来！'},
  diao:  {style:'善察', own:13, crowd:7, promise:30, lead:'有件事倒有趣。', ask:'方才替他说话的人，如今也肯与他同投么？', reply:'换个角度想，谁最盼着我们争执？'}
};
function personalScores(heroId, base, speeches, pledge) {
  const t = TEMPER[heroId];
  const out = new Map(base);
  for (const s of speeches) {
    if (!s.stance || !out.has(s.target)) continue;
    const trust = base.get(s.actor) ?? 0;
    const weight = s.own ? t.own : trust > 25 ? 0 : trust < -15 ? t.crowd + 7 : t.crowd;
    // 反复追问同一席不能让弱线索覆盖硬证据。
    const limit = 42;
    const start = base.get(s.target);
    out.set(s.target, Math.max(start-limit,Math.min(start+limit,out.get(s.target)+s.stance*weight)));
  }
  if (pledge && out.has(pledge)) out.set(pledge,out.get(pledge)+t.promise);
  return out;
}
// Each personality uses the same public material. A player's own assessment stays private.
function personalityChoice(room, bot, base, statements) {
  const scores = new Map(base);
  const shift = (id, points) => {
    if (scores.has(id)) scores.set(id, scores.get(id) + points);
  };
  const last = voteHistory(room).at(-1);
  const pressure = new Map();
  for (const line of statements) {
    if (line.stance > 0 && line.actor !== line.target) {
      if (!pressure.has(line.target)) pressure.set(line.target, new Set());
      pressure.get(line.target).add(line.actor);
    }
  }
  const held = room.councilHistory?.flatMap(day => day.evidence) || [];
  const opponents = pressure.get(bot.id) || new Set();
  switch (bot.heroId) {
    case 'zhao':
      for(const s of statements)if(s.stance<0 && (base.get(s.target)||0)<0)shift(s.actor,-10);
      break;
    case 'zhou':
      for(const s of statements)if(room.council?.inquiry?.targets.includes(s.actor) && s.stance>0)shift(s.target,9);
      break;
    case 'guo':
      for(const e of held)if(e.broken)shift(e.actor,18);
      break;
    case 'sun':
      for(const [id,voices] of pressure)if(voices.size>=2 && (base.get(id)||0)<10)shift(id,-12);
      break;
    case 'cao':
      // Distrust rivals organizing votes and insist on the target of one's own call.
      for (const line of statements) {
        if (line.intent === 'rally') shift(line.actor, 14);
        if (line.own && line.stance > 0) shift(line.target, 13);
      }
      break;
    case 'liu':
      for (const [id, voices] of pressure) {
        if (voices.size >= 2 && base.get(id) < 20) shift(id, -22);
      }
      for (const s of statements) if (s.target === bot.id && s.stance < 0) shift(s.actor,-14);
      break;
    case 'zhuge':
      for (const e of held) if (e.broken) shift(e.actor, 24);
      for (const b of last?.ballots || []) {
        const eliminated = b.finalTarget && getPlayer(room,b.finalTarget);
        if (eliminated && !eliminated.alive) shift(b.voter, eliminated.faction === 'spy' ? -16 : 11);
      }
      break;
    case 'sima':
      if (room.day >= 2) {
        for (const [id, value] of base) if (value > 15) shift(id, 22);
      } else {
        for (const [id, voices] of pressure) if (voices.size > 1) shift(id, -9);
      }
      break;
    case 'guan':
      for (const e of held) shift(e.actor, e.broken ? 34 : -17);
      break;
    case 'zhang':
      for (const actor of opponents) shift(actor, 33);
      break;
    case 'lv':
      for (const actor of opponents) shift(actor, 19);
      for (const b of last?.ballots || []) if (b.finalTarget === bot.id) shift(b.voter, 22);
      break;
    case 'diao':
      for (const [id, voices] of pressure) {
        const defenders = statements.filter(s => s.target === id && s.stance < 0 && s.actor !== id);
        if (!defenders.length) continue;
        shift(id, 12);
        for (const s of defenders) shift(s.actor, voices.size > 1 ? 17 : 9);
      }
      break;
  }
  return scores;
}

// The solver receives no live opponent alignments, submitted votes or other seats' notes.
// Enumerate the two original spies, including exposed dead spies.
function hypotheses(seats,self,notes,ballots,prior,genius=false){
 const pool=seats.filter(p=>p.id!==self&&(p.alive||p.publicSide==='spy'));
 const known=pool.filter(p=>!p.alive);
 const rows=[];
 for(let i=0;i<pool.length;i++)for(let j=i+1;j<pool.length;j++){
  const pair=[pool[i].id,pool[j].id],spy=id=>pair.includes(id);
  if(known.some(p=>!spy(p.id)))continue;
  if(notes.some(n=>n.skill==='xun'?n.targets.some(spy)!==n.any:n.skill==='zhuge'?(spy(n.pair[0])===spy(n.pair[1]))!==n.same:
    n.skill==='guo'?spy(n.target)!==n.spy:
    n.skill==='sima'&&n.acted&&seats.find(p=>p.id===n.target)?.dayHero&&!spy(n.target)))continue;
  let rating=pair.reduce((s,id)=>s+Math.min(55,Math.max(-55,prior.get(id)||0)),0);
  for(const round of ballots){
   const a=round.find(b=>b.voter===pair[0])?.finalTarget,b=round.find(b=>b.voter===pair[1])?.finalTarget;
   if(a&&a===b)rating+=genius?18:11;
   if(a===pair[1]||b===pair[0])rating-=genius?4:10;
  }
  rows.push({pair,rating});
 }
 return rows.sort((a,b)=>b.rating-a.rating);
}
function deductions(room,bot,prior,scores){
 if(bot.faction!=='ally'||!['hard','genius'].includes(room.difficulty))return;
 const genius=room.difficulty==='genius';
 const seats=room.players.map(p=>({id:p.id,alive:p.alive,publicSide:p.alive?null:p.faction,dayHero:heroOf(room,p)?.timing!=='night'}));
 const ballots=voteHistory(room).filter(v=>v.day<room.day).flatMap(v=>v.revote?[v.ballots,v.revote.ballots]:[v.ballots]);
 const rows=hypotheses(seats,bot.id,room.botMemory?.[bot.id]||[],ballots,prior,genius);
 if(!rows.length)return;
 const t=nature(bot,room.day);
 const mass=rows.map(row=>Math.exp((row.rating-rows[0].rating)/(genius?23:32)));
 const total=mass.reduce((a,b)=>a+b,0),alive=seats.filter(p=>p.alive);
 const urgent=genius&&alive.length<=5;
 for(const [id,n] of scores){
  const hit=rows.reduce((s,row,i)=>s+(row.pair.includes(id)?mass[i]:0),0);
  const risk=hit/total;
  // Value a forced elimination above popularity. In a small endgame, project a wrong exile and the following night.
  const loss=urgent&&rows.some(r=>r.pair.filter(x=>alive.some(p=>p.id===x)).length*2>=alive.length-2);
  const delta=Math.round((risk-0.3)*(t.vigilance*2+(loss?42:genius?24:10)));
  scores.set(id,hit===0?-510:hit===total?510:n+delta);
 }
 return {pair:rows[0].pair,count:rows.length};
}
function ruse(room,bot,pact){
 const partner=bot.id===pact.peer?pact.actor:pact.peer;
 if(!partner)return null;
 const breach=voteHistory(room).flatMap(v=>v.pacts||[]).find(x=>x.actor===partner&&x.broken);
 const t=nature(bot,room.day);
 if(breach&&t.vigilance>=3)return {name:'将计就计',against:partner,why:breach.fact};
 if(bot.faction==='spy'&&pact.peer===bot.id&&t.deceit>=3&&(living(room).length<=5||room.day>=2)&&pact.kind==='ally')
   return {name:'假意结盟',against:pact.target,why:'先答应共保，再于首投转向'};
 return null;
}
// Evaluate changes of position from public statements and completed ballots only.
// Only sealed history and the observer's own reports enter this chain.
function crossCheck(room,bot,lines=[]){
 const notes=[],live=living(room),past=voteHistory(room);
 const add=(id,delta,reason)=>notes.push({id,delta,reason});
 for(const day of room.councilHistory||[]){
  if(day.day>=room.day)continue;
  const tally=past.find(v=>v.day===day.day);
  if(!tally||tally.fog)continue;
  for(const b of tally.ballots){
   if(b.masked||!b.originalTarget||tally.forced?.includes(b.voter))continue;
   const claim=day.lines.findLast(s=>s.actor===b.voter&&s.target===b.originalTarget&&s.stance);
   if(!claim)continue;
   const name=heroTitle(room,b.originalTarget),out=room.players.find(p=>p.id===b.originalTarget&&!p.alive);
   if(bot.faction==='ally'&&b.voter===bot.id&&out?.faction==='ally'&&claim.stance>0){
    add(bot.id,0,'第'+day.day+'日我疑过并投了'+name+'，如今他已亮明盟军，我收回判断。');
    continue;
   }
   if(!live.some(p=>p.id===b.voter))continue;
   if(claim.stance<0&&lines.some(s=>s.actor===b.voter&&s.target===b.originalTarget&&s.stance<0)){
    add(b.voter,nature(bot,room.day).vigilance,'第'+day.day+'日保过'+name+'又投他，今天却再度作保。');
   }
   if(out?.faction==='ally'&&claim.stance>0&&day.lines.some(s=>s.actor===bot.id&&s.target===out.id&&s.stance>0&&s.respondsTo===claim.id&&claim.id))
    add(b.voter,2,'第'+day.day+'日我跟着他怀疑'+name+'，已证实误判，降低对转述的信任。');
  }
 }
 if(bot.faction==='spy'){
  const heat=new Set(lines.filter(s=>s.target===bot.id&&s.stance>0).map(s=>s.actor)).size;
  const prior=past.findLast(v=>v.day<room.day)?.ballots.filter(b=>!b.masked&&b.originalTarget===bot.id).length||0;
  add(bot.id,0,'暴露风险 · 上次首投收到'+prior+'票，今日被'+heat+'人质疑。');
 }
 return notes;
}
function scrutiny(room,bot,scores,statements,chain=crossCheck(room,bot,statements)){
 const notes=new Map(),traits=TRAITS[bot.heroId], ledger=voteHistory(room);
 function mark(id,weight,reason){
  if(!scores.has(id))return;
  if(!notes.has(id))notes.set(id,{id,delta:0,reasons:[]});
  const entry=notes.get(id);
  if(entry.reasons.includes(reason))return;
  entry.reasons.push(reason);entry.delta+=weight;
 }
 for(const x of chain)if(x.id!==bot.id)mark(x.id,x.delta,x.reason);
 for(const report of room.botMemory?.[bot.id]||[]){
  if(report.skill==='guo'||(report.skill==='guan'&&report.saved))
   mark(report.target,0,'本人收到确切情报，优先于转述和猜测');
 }
 const pressure=new Map();
 for(const line of statements){
  if(!line.target||line.target===line.actor||(!line.stance&&!line.comparison))continue;
  const last=pressure.get(line.actor);
  if(last&&last.target===line.target&&last.stance*line.stance<0)
    mark(line.actor,traits[2],'同日对同一人先后表达相反立场');
  if(line.comparison?.pair?.length===2){
    const pair=line.comparison.pair.map(id=>room.players.find(p=>p.id===id));
    if(pair.every(p=>p&&!p.alive)&&line.comparison.same!==(pair[0].faction===pair[1].faction))
      mark(line.actor,8,'观星说法与已公开的两席阵营矛盾');
  }
  pressure.set(line.actor,line);
 }
 for(const v of ledger){
  if(v.day>=room.day)continue;
  for(const b of v.ballots){
   if(!b.finalTarget||b.masked||v.forced?.includes(b.voter)||!scores.has(b.voter))continue;
   const out=room.players.find(p=>p.id===b.finalTarget&&!p.alive);
   const old=pressure.get(b.voter);
   if(out?.faction==='spy')mark(b.voter,-traits[1],'第'+v.day+'日曾投中现已公开的内应');
   if(out?.faction==='ally'&&v.executed===out.id&&old?.stance>0)
     mark(b.voter,1,'第'+v.day+'日误投盟军，单次误判不足以定罪');
   if(old?.target===b.finalTarget&&old.stance<0)
     mark(b.voter,2,'第'+v.day+'日投过今日所保之人，需问转向理由');
  }
  for(const p of v.pacts||[])if(p.broken)mark(p.actor,traits[4],'第'+v.day+'日未依约投票');
 }
 for(const x of notes.values()){
  const n=scores.get(x.id);
  x.delta=Math.abs(n)>=90||bot.faction==='spy'?0:Math.max(-6,Math.min(8,x.delta));
  scores.set(x.id,n+x.delta);
 }
 return [...notes.values()];
}
function smartVote(room, bot, options) {
  const pledge = room.phase === 'voting' && room.declarations.find(d => d.day === room.day && d.actor === bot.id && d.kind === 'vote');
  const statements = (room.council.speeches || []).map(s=>({...s,own:s.actor===bot.id}));
  for (const s of room.council.speeches || []) {
    if (!s.askedBy || !['support','doubt'].includes(s.move)) continue;
    statements.push({actor:s.askedBy,target:s.actor,stance:s.move==='doubt'?1:-1});
  }
  const prior=botSuspicion(room,bot);
  const base = personalityChoice(room, bot, prior, statements);
  if (['hard','genius'].includes(room.difficulty)) {
    // A public attempt to lead a vote draws scrutiny, especially if a prior target flipped ally.
    for (const line of statements) {
      if (line.intent !== 'rally' || !base.has(line.actor)) continue;
      const misled = voteHistory(room).some(v => v.executed && getPlayer(room,v.executed).faction === 'ally'
        && v.ballots.some(b => b.voter === line.actor && b.finalTarget === v.executed));
      base.set(line.actor,base.get(line.actor) + (misled ? 10 : 2));
    }
  }
  // Practice assistance uses only the speaker and their public stance.
  if (room.difficulty === 'easy' || room.difficulty === 'normal') {
    for (const line of statements) {
      if (line.actor !== room.ownerId || !base.has(line.target) || !line.stance) continue;
      base.set(line.target, base.get(line.target) + (room.difficulty === 'easy' ? 5 : 2) * line.stance);
    }
    if (base.has(room.ownerId)) base.set(room.ownerId, base.get(room.ownerId) - (room.difficulty === 'easy' ? 7 : 3));
  }
  const scores = personalScores(bot.heroId,base,statements,pledge?.target);
  let mind;
  const trait=nature(bot,room.day);
  // Count each public voice once. Never override a known side or a decisive private report.
  const heard=new Set();
  for(const s of statements){
    if(!s.stance || heard.has(s.actor) || s.actor===bot.id)continue;
    heard.add(s.actor);
    const id=s.target===bot.id?s.actor:s.target;
    if(!scores.has(id) || Math.abs(base.get(id))>=90)continue;
    const reaction=s.target===bot.id ? (s.stance>0?trait.attack-2:1-trait.trust)
      : (base.get(s.actor)||0)>12 ? 2-trait.vigilance : trait.trust-3;
    scores.set(id,scores.get(id)+reaction*(s.target===bot.id?1:s.stance));
  }
  const probe=room.council.speeches.find(s=>s.actor===bot.id&&s.lure);
  if(probe){
    const responses=statements.filter(s=>s.actor!==bot.id&&s.target===probe.target&&s.stance<0&&scores.has(s.actor));
    for(const id of new Set(responses.map(s=>s.actor))){
      if(Math.abs(base.get(id))<90)scores.set(id,scores.get(id)+(base.get(probe.target)>12?7:-2));
    }
    if(responses.length)mind={name:'诱导暴露',why:'试探后有其他席位出面作保'};
  }
  const plan=spyPlan(room,bot);
  if(plan && scores.has(plan.target)){
    const weight=room.difficulty==='easy'?0.35:room.difficulty==='genius'?1.15:room.difficulty==='hard'?1:0.7;
    if(plan.mode==='sacrifice' && room.phase==='voting')scores.set(plan.target,65*weight);
    if(plan.mode==='divide' || plan.mode==='duel')scores.set(plan.target,scores.get(plan.target)+13*weight);
    if(plan.mode==='wait' && living(room).length<=5)scores.set(plan.target,scores.get(plan.target)+12*weight);
    if(plan.agreed&&['split','focus','divide','duel'].includes(plan.mode))scores.set(plan.target,105);
    if(plan.mode==='shield')scores.set(plan.target,-100);
    if(plan.mode==='cover')scores.set(plan.target,-240);
  }
  if(room.phase==='voting')for(const pact of room.council.pacts||[]){
    if(pact.status!=='sealed'||(pact.peer!==bot.id&&pact.actor!==bot.id)||!scores.has(pact.target)||Math.abs(base.get(pact.target))>=90)continue;
    const sign=['joint','turn'].includes(pact.kind)?1:-1;
    const trick=ruse(room,bot,pact);
    if(trick&&scores.has(trick.against)&&Math.abs(base.get(trick.against))<90){
      mind=trick;
      scores.set(trick.against,scores.get(trick.against)+(trick.name==='将计就计'?16:32));
      continue;
    }
    const past=voteHistory(room).flatMap(v=>v.pacts||[]);
    const partner=pact.actor===bot.id?pact.peer:pact.actor;
    const unreliable=past.some(r=>partner&&r.actor===partner&&r.broken);
    const weight=bot.faction==='spy' ? Math.max(0,9-trait.deceit*2) : (unreliable?4:12+trait.trust*4);
    scores.set(pact.target,scores.get(pact.target)+sign*weight);
  }
  // A private, conclusive read overrides public pressure. A promise cannot outweigh a known ally.
  if(bot.faction==='ally'){
    for(const m of room.botMemory?.[bot.id]||[]){
      if(m.skill==='guo'&&scores.has(m.target))scores.set(m.target,m.spy?500:-500);
      if(m.skill==='guan'&&m.saved&&scores.has(m.target))scores.set(m.target,-500);
      if(m.skill==='sima'&&m.acted&&scores.has(m.target)&&heroOf(room,getPlayer(room,m.target)).timing!=='night')scores.set(m.target,500);
    }
  }
  if(bot.faction==='spy'&&!plan?.agreed){
    const trick=diversion(room,bot);
    if(trick){
      mind=trick;
      const mate=getPlayer(room,trick.target).faction==='spy';
      if(!mate)scores.set(trick.target,scores.get(trick.target)+74);
      if(plan?.mode==='sacrifice'&&trick.name==='围魏救赵')scores.set(plan.target,0);
    }
  }
  if(bot.faction==='spy'&&!plan?.agreed&&room.smartBots){
    const candidates=living(room).filter(p=>p.faction!=='spy'&&options.includes(p.id));
    const support=id=>statements.reduce((n,s)=>n+(s.target===id&&s.stance?(s.stance>0?2:-1):0),0)+
      room.declarations.filter(d=>d.target===id&&['vote','spy','acted'].includes(d.kind)).length*2;
    candidates.sort((a,b)=>support(b.id)-support(a.id)||(prior.get(b.id)||0)-(prior.get(a.id)||0));
    const best=candidates[0];
    if(best&&living(room).some(p=>p!==bot&&p.faction==='spy')&&(plan?.mode!=='sacrifice'||support(best.id)>=2||living(room).length<=5)){
      const joint=candidates.filter(x=>support(x.id)===support(best.id)).sort((a,b)=>a.seat-b.seat)[0];
      if(joint)scores.set(joint.id,220);
    }
  }
  const ploy=feintPlan(room,bot,plan);
  if(ploy==='末轮冲票'){
   const rush=living(room).filter(p=>p.faction==='ally'&&options.includes(p.id)).sort((a,b)=>statements.filter(s=>s.stance>0&&s.target===b.id).length-statements.filter(s=>s.stance>0&&s.target===a.id).length||a.seat-b.seat)[0];
   if(rush){scores.set(rush.id,330);mind={name:ploy,why:'按公开质疑数集中选票'};}
  }else if(ploy==='倒钩'&&options.includes(plan.target)){
   scores.set(plan.target,310);mind={name:ploy,why:'同伴已被多人指控，投他换取信任'};
  }
  for(const s of statements)if(s.peer&&scores.has(s.peer)&&Math.abs(scores.get(s.peer))<90)scores.set(s.peer,scores.get(s.peer)+2);
  for(const claim of statements.filter(x=>x.intent==='stratagem')){
    if(!scores.has(claim.actor)||Math.abs(scores.get(claim.actor))>=90)continue;
    const known=base.get(claim.target);
    if(bot.faction==='ally'&&Math.abs(known)>=90&&known*claim.stance<0)
      scores.set(claim.actor,scores.get(claim.actor)+trait.vigilance*3);
    else if(claim.position==='shield'&&trait.vigilance>=4&&scores.has(claim.target)&&Math.abs(known)<90)
      scores.set(claim.target,scores.get(claim.target)+4);
  }
  const chain=crossCheck(room,bot,statements);
  for(const t of room.whispers||[])if(t.day===room.day&&t.to===bot.id&&bot.faction==='ally'){
    const offer=t.lines.findLast(x=>x.agreed&&x.actor===bot.id);
    if(offer&&Math.abs(scores.get(offer.target))<90)scores.set(offer.target,scores.get(offer.target)+trait.trust*2);
  }
  const observations=scrutiny(room,bot,scores,statements,chain);
  const selfNote=chain.find(x=>x.id===bot.id);
  if(selfNote)mind={name:mind?.name||(bot.faction==='spy'?'审时度势':'改判'),why:[mind?.why,selfNote.reason].filter(Boolean).join(' ')};
  const theory=deductions(room,bot,prior,scores);
  const nonSelf = options.filter(id => id !== bot.id);
  if (!nonSelf.length) return options[0];
  const best = Math.max(...nonSelf.map(id => scores.get(id)));
  const margin = ['hard','genius'].includes(room.difficulty) ? 0 : bot.faction === 'spy' && room.difficulty === 'easy' ? 36 : 2+trait.risk;
  const tied = nonSelf.filter(id => scores.get(id) >= best - margin);
  const chosen=tied[randomInt(tied.length)];
  // Private until recap. Store one compact assessment per voting seat and round.
  (room.council.review??=[]).push({day:room.day,actor:bot.id,round:room.phase,chosen,plan:plan?.mode,
    mind:mind||(plan?.mode==='sacrifice'?{name:'弃车保帅',why:plan.agreed?'依照密谋执行':'同伴受压，考虑切割'}:undefined),
    focus:plan?.target,theory,observations,assess:[...prior].map(([id,n])=>[id,n,scores.get(id)])});
  return chosen;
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
    // An ally should not cancel two publicly pledged votes against her own prime suspect.
    const danger = pickByScore(others.map(p=>p.id),scores);
    const avoids = new Set(room.declarations.filter(d=>d.day===room.day && d.kind==='vote' && d.target===danger).map(d=>d.actor));
    const pool = diao.faction==='ally' ? others.filter(p=>!avoids.has(p.id)) : others;
    if(pool.length<2)return false;
    const likelyVoters = [...pool].sort((a, b) => {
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
    const credible = !earlierConflict(room,candidate.id) && voteHistory(room).some(v =>
      v.day < room.day && v.executed && getPlayer(room,v.executed).faction === 'spy'
      && (v.revote || v).ballots.some(b => b.voter === candidate.id && b.finalTarget === v.executed));
    const shouldSave = liu.faction === 'spy'
      ? candidate.faction === 'spy' && randomInt(100) < 80
      : (credible || (botSuspicion(room, liu).get(candidateId) ?? 0) <= -14) && randomInt(100) < 85;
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
function specialActor(room) {
  const hero = {bequest:'guo',balance:'sun'}[room.phase];
  return hero && room.players.find(p => p.heroId === hero);
}
function openLegacy(room, victim, after) {
  if (room.winner || victim.alive || victim.heroId !== 'guo' || victim.skillUsed || living(room).length < 2) return false;
  room.legacyWindow = {after};
  enter(room,'bequest');
  log(room,'郭嘉可留下遗计。');
  return true;
}
function closeLegacy(room) {
  const {after} = room.legacyWindow;
  room.legacyWindow = null;
  enter(room,after);
  if (after === 'discussion' && room.auto && room.smartBots) smartDiscussion(room);
}
function leaveLetter(room,player,targets) {
  ensure(player === specialActor(room) && !player.alive && !player.skillUsed,'仅出局的郭嘉可托付遗计');
  validateTargets(room,player,targets,'twoOthers');
  checkpoint(room);
  const [checked,recipient] = targets.map(id => getPlayer(room,id));
  player.skillUsed = true;
  if(room.legacyWindow.after==='discussion'&&room.nightHistory.at(-1)?.veil===checked.id){
    for(const x of [player,recipient])tell(x,room,'遗计密信 · 情报受阻。');
    log(room,'郭嘉已密授遗计。');return closeLegacy(room);
  }
  const text = '遗计密信 · ' + heroTitle(room,checked.id) + '的阵营为' + (checked.faction === 'spy' ? '内应' : '盟军');
  tell(recipient,room,text,{hero:'guo',targets:[checked.id],spy:checked.faction==='spy',skill:'遗计'});
  if(recipient.simulated){
    ((room.botMemory??={})[recipient.id]??=[]).push({skill:'guo',day:room.day,reportDay:room.day+(room.legacyWindow.after==='day_result'?1:0),target:checked.id,spy:checked.faction==='spy'});
  }
  tell(player,room,text + '，已交付' + heroTitle(room,recipient.id));
  (room.extraEvents ??= []).push({kind:'guo',day:room.day,actor:player.id,checked:checked.id,recipient:recipient.id});
  log(room,'郭嘉已密授遗计。');
  closeLegacy(room);
}
function startIntrigue(room,player,targets) {
  const elapsed = Date.now() - room.phaseStartedAt - (room.timerPausedMs || 0);
  room.intrigue = {actor:player.id,targets,answers:{},elapsed};
  enter(room,'intrigue');
  log(room,'周瑜发动反间，请两名被点武将秘密选择怀疑对象。');
  for (const id of targets) {
    const p = getPlayer(room,id);
    if (!room.auto || !p.simulated) continue;
    const choices = living(room).filter(q => q.id !== id).map(q => q.id);
    room.intrigue.answers[id] = room.smartBots ? pickByScore(choices,botSuspicion(room,p)) : choices[randomInt(choices.length)];
  }
}
function submitSuspicion(room,player,target) {
  const poll = room.intrigue;
  ensure(room.phase === 'intrigue' && poll.targets.includes(player.id),'仅反间指定席位可密选');
  ensure(!poll.answers[player.id],'已密选');
  validateTargets(room,player,[target],'other');
  checkpoint(room);
  poll.answers[player.id] = target;
  if (poll.targets.every(id => poll.answers[id])) finishIntrigue(room);
}
function finishIntrigue(room) {
  const {actor,targets,answers,elapsed} = room.intrigue;
  const choices = targets.map(id => answers[id] || null);
  const same = choices.every(Boolean) ? choices[0] === choices[1] : null;
  (room.extraEvents ??= []).push({kind:'zhou',day:room.day,actor,targets,choices,same});
  for(const id of targets)if(answers[id] && getPlayer(room,id).simulated){
    ((room.botMemory??={})[id]??=[]).push({skill:'zhou',day:room.day,target:answers[id]});
  }
  room.council.inquiry = {actor,targets,same};
  room.intrigue = null;
  enter(room,'discussion');
  room.phaseStartedAt -= Math.max(0, Math.min(elapsed,(durationOf(room)-5)*1000));
  log(room, '反间密选' + (same === null ? '未收齐，作废。' : same ? '一致。' : '不一致。'));
}
function specialDecision(room) {
  const bot=specialActor(room);
  if(!bot?.simulated || bot.skillUsed)return false;
  const scores=botSuspicion(room,bot);
  if(room.phase==='bequest'){
    const ids=living(room).map(p=>p.id);
    const checked=pickByScore(ids,scores);
    const recipient=pickByScore(ids.filter(id=>id!==checked),scores,false);
    if(!recipient)return false;
    castSkill(room,bot,[checked,recipient]);
    return true;
  }
  const high=room.lastVote.candidate;
  const alternatives=room.council.shortlist.filter(id=>id!==high && id!==bot.id);
  const shouldSave=bot.faction==='spy' ? getPlayer(room,high).faction==='spy'
    : high===bot.id || alternatives.some(id=>(scores.get(id)||0)>(scores.get(high)||0)+12);
  if(shouldSave){castSkill(room,bot);return true;}
  return false;
}

function skipSkill(room, auth) {
  if (['bequest','balance','intrigue'].includes(room.phase)) {
    ensure(auth.host || specialActor(room)?.id === auth.player?.id, '只能由对应武将或主持人处理',403);
    checkpoint(room);
    if (room.phase === 'intrigue') return finishIntrigue(room);
    return room.phase === 'balance' ? offerRescue(room) : closeLegacy(room);
  }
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
  ensure(!auth.spectator,'观战席只读',403);
  if(room.options?.ordered&&room.phase==='discussion'&&['chat','card','cardAnswer','speak','stratagem','confront','debate','question','propose','interrogate'].includes(data.type)&&auth.player?.alive)
    ensure(floorSeat(room)===auth.player.id,'还没轮到本席发言');
  if (room.auto) ensure(!auth.host && auth.player && !auth.player.simulated, '自动主持房间只能使用自己的玩家席位', 403);
  performAction(room, auth, data);
  if (!room.auto) return;
  if (room.phase === 'lobby' && room.players.length === 8 && room.players.every(readyAtTable)) start(room);
  else if (room.phase === 'reading' && room.players.every(p => p.readCard)) beginNight(room);
  else shortenIfCollected(room);
}
const whisperLimit=r=>r.weather?.key==='messenger'?2:1;
function privateTalks(r,p){
 return (r.whispers||[]).filter(t=>r.phase==='ended'||(p&&[t.from,t.to].includes(p.id)));
}
function whisper(r,p,d){
 ensure(r.phase==='discussion'&&p.alive&&!p.simulated&&!r.muted?.includes(p.id),'仅未被禁言的存活玩家可在军议密谈');
 const all=r.whispers??=[];
 if(d.mode==='invite'){
  const q=getPlayer(r,d.target);
  ensure(q!==p&&q.alive&&!q.proxy&&!r.muted?.includes(q.id),'请选择可交谈的其他存活席');
  ensure(all.filter(t=>t.day===r.day&&t.from===p.id).length<whisperLimit(r),'今日密谈机会已用完');
  const refused=q.simulated&&earlierConflict(r,p.id)&&nature(q,r.day).trust<=2;
  all.push({id:uid(),day:r.day,from:p.id,to:q.id,status:q.simulated?(refused?'no':'open'):'pending',lines:[]});
  return;
 }
 const t=privateTalks(r,p).find(t=>t.id===d.id&&t.day===r.day);
 ensure(t,'此密谈不可用');
 if(['yes','no'].includes(d.mode)){
  ensure(p.id===t.to&&t.status==='pending','邀请已失效');
  t.status=d.mode==='yes'?'open':'no';return;
 }
 ensure(t.status==='open'&&t.lines.length<6&&t.lines.length===d.index&&p.id===(d.index%2?t.to:t.from),'请等对方回复或刷新密谈');
 const q=getPlayer(r,p.id===t.to?t.from:t.to);
 ensure(q.alive&&!q.proxy,'对方暂时无法回复');
 ensure(['intel','help','vote','talk'].includes(d.mode)&&typeof d.text==='string'&&d.text.trim()&&d.text.length<=100&&!/[\x00-\x1f\u202a-\u202e]/.test(d.text),'请写 1 至 100 字密谈');
 const target=d.mode==='talk'?null:getPlayer(r,d.target);
 ensure(!target||target.alive,'目标已出局');
 t.lines.push({actor:p.id,text:d.text.trim(),kind:d.mode,target:target?.id});
 if(q.simulated){
  const scores=botSuspicion(r,q),trait=nature(q,r.day);
  const agree=target&&target!==q&&((scores.get(target.id)||0)>-trait.trust*2||q.faction==='spy');
  const n=target?heroTitle(r,target.id):'';
  const answer=({vote:agree?'好，首投我会考虑'+n+'。':'我不会把这一票许给你。',help:agree?'我会留意'+n+'，别当众提我。':'这件事我不能应下。',intel:'关于'+n+'，我还得对照票簿。你有何凭据？',talk:['说下去，你想让我帮谁？','你说的我记下了。要约定票向吗？','话到此处，帐前见。'][d.index/2]})[d.mode];
  t.lines.push({actor:q.id,text:TEMPER[q.heroId].reply+answer,kind:'reply',target:target?.id,agreed:!!agree&&d.mode==='vote'});
 }
 if(t.lines.length===6)t.status='done';
}
function chatModes(room,p){
 if(!p||['ended','draft','lobby','reading'].includes(room.phase))return [];
 if(!p.alive)return p.farewell?['farewell','gallery']:['gallery'];
 if(room.phase==='night')return p.faction==='spy'?['spy']:[];
 if(['discussion','defense'].includes(room.phase))return ['open'];
 return [];
}
function chatView(room,auth){
 const p=auth.player,modes=chatModes(room,p);
 const messages=(room.chat||[]).filter(m=>m.channel==='open'||m.channel==='farewell'||modes.includes(m.channel));
 return {modes,messages,muted:room.muted||[],until:p?.farewell||0};
}
function chatSend(room,p,data){
 const {channel,text,ref,mention}=data;
 ensure(channel!=='farewell'||p.farewell>Date.now(),'遗言时间已结束');
 ensure(!p.simulated&&chatModes(room,p).includes(channel),'此时不能向该频道发言',403);
 ensure(!room.muted?.includes(p.id),'你已被禁言',403);
 ensure(typeof text==='string'&&text.trim()&&text.length<=160,'请输入 1 至 160 个字符');
 ensure(!p.lastChat||Date.now()-p.lastChat>=1500,'发言太快，请稍候');
 const cited=ref&&room.chat?.find(m=>m.id===ref&&m.channel===channel);
 ensure(!ref||cited,'引用已失效');
 if(mention)getPlayer(room,mention);
 const entry={id:uid(),day:room.day,actor:p.id,text:text.trim(),channel,at:Date.now(),
  mention:mention||null,quote:cited?{actor:cited.actor,text:cited.text.slice(0,70)}:null};
 p.lastChat=entry.at;if(channel==='farewell')delete p.farewell;
 room.chat=[...(room.chat||[]),entry].slice(-160);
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
  if(simpleRules(room))ensure(!['declare','demoDeclare','whisper','propose','answerPact','releasePact','stratagem','scheme','answerScheme'].includes(data.type),'新手局只开放技能、发言与投票');
  if(room.preset==='standard'&&!room.mission)ensure(data.type!=='stratagem','标准局未开启虚实计');
  if(['kits','events'].includes(data.type))ensure(!['beginner','standard'].includes(room.preset),'请先选择谋略或自定义模式');
  switch (data.type) {
    case 'exchange':case 'exchangeReply':
      ensure(!auth.host&&!data.actAs,'须由玩家本人换座');return seatsRequest(room,seat(),data);
    case 'oneBot':
      if(room.auto)requireOwner();else requireHost();
      ensure(!room.practice,'仅用于好友房');addOneBot(room);return;
    case 'rhythm':{
      if(room.auto)requireOwner();else requireHost();
      ensure(room.phase==='lobby'&&!room.mission&&!room.story&&!room.expedition&&typeof data.mode==='string'&&Object.hasOwn(RHYTHM,data.mode),'无效节奏');
      room.rhythm=data.mode;
      if(room.options){room.options.talk=RHYTHM[data.mode].discussion;room.options.vote=RHYTHM[data.mode].voting}
      for(const p of room.players)if(!p.simulated)p.lobbyReady=false;
      room.history=[];return;
    }
    case 'preset':
      if(room.auto)requireOwner();else requireHost();
      return selectRules(room,data.preset);
    case 'lineup':
      if(room.auto)requireOwner();else requireHost();
      return setLineup(room,data.mode,data.ids);
    case 'pickHero':
      ensure(room.phase==='draft' && (auth.host || room.players[room.draft.picked.length].id===seat().id),'还没有轮到你选将');
      return chooseHero(room,data.hero);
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
    case 'scheme':case 'answerScheme':ensure(!auth.host&&!data.actAs,'只限本人密谋');return secretCouncil(room,seat(),data);
    case 'interrogate':return interrogate(room,seat(),data);
    case 'question': return questionBot(room, seat(), data.speechId, data.move);
    case 'suspect': return submitSuspicion(room,seat(),data.target);
    case 'whisper':ensure(!auth.host&&!data.actAs,'密谈仅限本人');return whisper(room,seat(),data);
    case 'chat':ensure(!auth.host&&!data.actAs,'请本人发言');return chatSend(room,seat(),data);
    case 'muteSeat':{
      if(room.auto)requireOwner();else requireHost();getPlayer(room,data.target);
      ensure(typeof data.on==='boolean','无效禁言设置');
      room.muted=(room.muted||[]).filter(id=>id!==data.target);
      if(data.on)room.muted.push(data.target);
      return;
    }
    case 'stratagem':ensure(!auth.host&&!data.actAs,'仅本人可发布口供');return stratagem(room,seat(),data);
    case 'propose':return propose(room,seat(),data);
    case 'releasePact':{
      const p=seat(),t=room.council?.pacts?.find(x=>x.id===data.id);
      ensure(!auth.host&&!data.actAs&&room.phase==='discussion'&&room.weather?.key==='renew'&&p.alive&&
        !p.simulated&&t?.status==='sealed'&&t.peer&&[t.peer,t.actor].includes(p.id),'无法协商解约');
      if(!t.request){
        ensure(data.answer==='ask','请先提出解约');
        t.request=p.id;
        const other=getPlayer(room,p.id===t.peer?t.actor:t.peer);
        if(other.simulated&&!other.proxy)t.status=nature(other,room.day).trust>=4?'sealed':'released';
        if(other.simulated&&!other.proxy)t.answered=true;
      }else{
        ensure(!t.answered&&t.request!==p.id&&['yes','no'].includes(data.answer),'仅另一方可以回应一次');
        t.answered=true;if(data.answer==='yes')t.status='released';
      }
      log(room,heroTitle(room,p.id)+' · '+(t.status==='released'?'双方解约':t.answered?'维持原约':'提出解约'));
      return;
    }
    case 'answerPact':return answerPact(room,room.council?.pacts?.find(x=>x.id===data.id),seat(),data.accept);
    case 'debate':return debate(room,seat(),data);
    case 'confront':return confront(room,seat(),data);
    case 'speak': return speak(room, seat(), data);
    case 'floor':
      if (room.auto) requireOwner(); else requireHost();
      ensure(room.phase === 'discussion', '仅在白天军议时可以点将');
      if (data.playerId !== null) ensure(getPlayer(room, data.playerId).alive, '请点选存活武将');
      room.council.floor = data.playerId;
      break;
    case 'daily':{
      requireOwner();
      ensure(room.practice&&room.phase==='lobby','每日挑战仅限单人准备阶段');
      const daily=dailyChallenge();
      room.preset=null;room.mission=daily.mission;room.daily=daily;room.lineup=null;
      room.difficulty=daily.difficulty;room.smartBots=true;return;
    }
    case 'practiceSettings':
      requireOwner();
      ensure(room.practice && room.phase === 'lobby', '仅在单人练习准备时设置难度与挑战');
      ensure(typeof data.difficulty === 'string' && Object.hasOwn(LEVELS, data.difficulty), '无效难度');
      ensure(typeof data.mission === 'string' && (!data.mission || Object.hasOwn(MISSIONS, data.mission)), '无效挑战');
      room.difficulty = data.difficulty;
      room.daily=null;room.mission = data.mission;
      if(data.mission){room.lineup=null;room.preset=null;}
      room.smartBots = true;
      break;
    case 'botMode':
      requireOwner();
      ensure(room.phase === 'lobby' && typeof data.smartBots === 'boolean', '仅可在准备阶段切换演示席策略');
      room.smartBots = data.smartBots;
      if (!room.smartBots && room.practice) {
        room.mission = '';room.daily=null;
        room.difficulty = 'normal';
      }
      break;
    case 'demoFill':
      requireHost();
      fillBots(room);
      break;
    case 'march':
      requireOwner();return expedition(room,data.hero,data.reward);
    case 'swapKit':{
      requireOwner();const m=room.expedition;
      ensure(room.phase==='reading'&&m?.alternate,'请在读牌时选择锦囊');
      const other=room.players.find(p=>p.card.key===m.alternate);
      [other.card,actor.card]=[actor.card,other.card];m.alternate=null;break;
    }
    case 'kits':
      if(room.auto)requireOwner();else requireHost();
      ensure(room.phase==='lobby'&&!room.mission&&typeof data.on==='boolean','只可在自由开局前配置锦囊');
      room.kits=data.on;break;
    case 'card':return playCard(room,seat(),data.ids);
    case 'cardAnswer':return answerCard(room,seat(),data.stance);
    case 'events':
      if(room.auto)requireOwner();else requireHost();
      return eventsConfig(room,data.mode,data.keys);
    case 'configure':
      if(room.auto)requireOwner();else requireHost();
      return meetingSettings(room,data.options);
    case 'handover':{
      requireOwner();const next=getPlayer(room,data.id);
      ensure(!next.simulated&&next!==auth.player,'请指定另一名真人');
      room.ownerId=next.id;room.hostName=next.name;room.steward=null;next.seenAt=Date.now();return;
    }
    case 'depart':{
      ensure(room.phase==='lobby'&&!room.practice&&auth.player&&auth.player.id!==room.ownerId,'请先移交房主或等到准备阶段');
      room.exchange=null;room.players=room.players.filter(p=>p!==auth.player);room.players.forEach((p,i)=>p.seat=i+1);room.history=[];return;
    }
    case 'kick':
      if (room.auto) {
        requireOwner();
        ensure(!room.practice && data.playerId !== room.ownerId, '只能在多人房间移除其他席位');
      } else requireHost();
      ensure(room.phase === 'lobby', '开局后不能移除席位');
      getPlayer(room, data.playerId);
      room.exchange=null;room.players = room.players.filter(p => p.id !== data.playerId);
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
      if(!room.steward||room.steward!==auth.player?.id)requireOwner();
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
      if(!room.practice&&room.phase==='ended')for(const p of room.players){
        const {games,wins}=tableScore(room,p);p.tableGames=games;p.tableWins=wins;
      }
      if(room.expedition||room.story){
        delete room.story;delete room.expedition;room.kits=false;room.lineup=null;room.events=null;room.difficulty='normal';
      }
      clearRound(room);
      enter(room, 'lobby');
      break;
    case 'timer':
      if (room.auto) {
        if(!room.steward||room.steward!==auth.player?.id)requireOwner();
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
  ensure(!auth.spectator||!data,'观战席只读',403);
  const phaseBefore=room.phase;
  const touched=presence(room,auth);
  if(room.phase!==phaseBefore)return {late:!!data};
  if (tick(room)) return {late: data != null && !hasReceipt(room, auth, data)};
  return data == null ? {skip: !touched} : withReceipt(room, auth, data);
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
    ...(!room.practice?{table:tableScore(room,player)}:{}),
    heroId: player.heroId, alive: player.alive,
    ...(player.proxy?{proxy:true}:{}),...(room.options&&player.seenAt&&Date.now()-player.seenAt>20000?{offline:true}:{}),
    ...(player.retired ? {retired:true} : {}),
    ...(ended&&player.simulated?{pace:nature(player,room.day).pace}:{}),
    faction: !player.alive || ended || auth.host ? player.faction : null,
    skillUsed: ended || auth.host || player.id === me?.id || heroOf(room, player)?.timing !== 'night' ? player.skillUsed : null,
    ready: lobby ? readyAtTable(player) : !!night?.ready[player.id], readCard: !!player.readCard,
    voted: !!council && player.id in council.votes
  }));
  function privatePlayer(player) {
    const spy = player.faction === 'spy' && !lobby;
    const seesAttack = auth.host || (spy && player.alive);
    return {
      id: player.id, heroId: player.heroId, faction: player.faction, skillUsed: player.skillUsed,
      card:player.card?{...player.card,info:CARDS[player.card.key]}:undefined,
      messages: player.messages, nightSkill: night?.skills[player.id] || null, nightReady: !!night?.ready[player.id],
      vote: council?.votes[player.id],
      suspicion:room.intrigue?.answers[player.id] ?? null,
      ...(spy&&player.alive&&!ended&&auth.player?.id===player.id?{scheme:room.scheme||null}:{}),
      wolfTeam: spy ? room.players.filter(p => p.faction === 'spy').map(p => p.id) : [],
      attack: seesAttack ? night?.attack || null : null,
      attackRevision: seesAttack ? night?.attackRevision ?? 0 : null
    };
  }
  return {
    code: room.code, hostName: room.hostName, version: room.version, rulesVersion: rulesOf(room),
    auto: !!room.auto, ownerId: room.ownerId ?? null, practice: !!room.practice, smartBots: !!room.smartBots,
    options:room.options,spectator:!!auth.spectator,locked:!!room.lock,
    exchange:lobby?room.exchange||null:null,steward:room.steward||null,
    rhythm:room.rhythm||null,preset:room.preset||null,training:practiceSettings(room),chat:chatView(room,auth),whispers:privateTalks(room,me),whisperLimit:whisperLimit(room),
    lineup:room.lineup || {mode:'classic',ids:[]},
    draft:room.draft ? {picked:room.draft.picked,current:room.players[room.draft.picked.length].id,
      choices:auth.host || me?.id===room.players[room.draft.picked.length].id ? room.draft.choices : []} : null,
    inquiry:room.intrigue ? {targets:room.intrigue.targets,submitted:Object.keys(room.intrigue.answers)} : council?.inquiry || null,
    shortlist:room.phase === 'balance' ? council.shortlist : null,
    autoCollected: !!room.autoCollected, serverNow: Date.now(),
    gameNo: room.gameNo, dealId: room.dealId ?? null, phase: room.phase, phaseName:room.phase==='revote' && room.lastVote?.balance ? '制衡加投' : PHASES[room.phase], day: room.day, stepId: currentStep(room),
    phaseStartedAt: room.phaseStartedAt, timerPausedAt: room.timerPausedAt, timerPausedMs: room.timerPausedMs || 0,
    duration: durationOf(room),
    players, heroes: heroesOf(room).map(h=>({...h,style:TRAITS[h.id][0]})), logs: room.logs.slice(-120), lastVote: votes.at(-1)||null,
    events:room.events||{mode:'classic',keys:[]},weather:room.weather,omens:room.omens||[],turnLimit:turnLimit(room,me?.id),treatyLimit:treatyLimit(room),
    expedition:marchView(room),kits:!!room.kits&&!room.mission,
    eventList:lobby||room.weather||ended?WEATHER:undefined,
    voteHistory: votes, winner: room.winner, declarations: room.declarations || [],
    pastCouncils: (room.councilHistory || []).map(h => ({day:h.day, lines:h.lines.map(publicSpeech),
      conflicts:h.evidence.filter(e => e.broken).map(e => ({actor:e.actor, fact:e.fact}))})),
    recap: ended && hasDeclarations(room) ? recap(room, votes) : null,
    council: council ? {
      pin:council.pin, doubleVoter: council.doubleVoter, doubleId: council.doubleId ?? null,
      duel: council.duel, duelId: council.duelId ?? null,
      diaochanId: council.diaochanId ?? null, rescueId: council.rescueId ?? null, tallyId: council.tallyId ?? null,
      questions:room.phase==='discussion'&&me?.alive?Object.fromEntries(living(room).filter(p=>p!==me).map(p=>[p.id,questionsFor(room,p.id)])):undefined,
      cards:council.cards||[],
      pacts:council.pacts||[],
      speeches: (council.speeches || []).map(publicSpeech),
      floor: room.phase === 'discussion' ? floorSeat(room)??council.floor ?? null : null,
      tied: council.tied || [], speaker: council.speaker || null
    } : null,
    isHost: auth.host, you: me ? privatePlayer(me) : null,
    host: auth.host ? {
      details: room.players.map(privatePlayer), night: night ? {...night, attackRevision: night.attackRevision ?? 0} : null,
      votes: council?.votes || {}, canUndo: canUndo(room)
    } : null
  };
}
// Recreate only what had happened when this first vote or runoff was resolved.
// This function runs inside an isolated copy of the game engine in the browser.
function continueAfterVote(view,branch){
  ensure(view.phase==='ended' && view.recap && view.rulesVersion!=='0.2','仅支持终局推演');
  const fork=structuredClone(branch.fork),day=fork.day;
  ensure(view.voteHistory.some(v=>v.day===day),'未找到投票日');
  const room=createRoom('演算');
  clearRound(room);
  Object.assign(room,{auto:true,smartBots:true,phase:'day_result',day,gameNo:1,difficulty:view.training?.difficulty||'normal',
    players:view.players.map(p=>({id:p.id,seat:p.seat,heroId:p.heroId,name:p.name,faction:p.faction,simulated:true,messages:[],skillUsed:false,
      alive:fork.ballots.some(b=>b.voter===p.id)&&fork.executed!==p.id})),
    lastVote:fork,voteHistory:structuredClone(view.voteHistory.filter(v=>v.day<day)),
    nightHistory:structuredClone(view.recap.nights.filter(n=>n.day<=day)),
    declarations:structuredClone(view.declarations.filter(d=>d.day<=day))});
  delete fork.pacts;
  const player=id=>getPlayer(room,id),used=h=>{const p=room.players.find(p=>p.heroId===h);if(p)p.skillUsed=true};
  const note=(id,n)=>((room.botMemory[id]??=[]).push(n));
  for(const n of room.nightHistory)for(const a of n.skills){
    const p=player(a.actor);p.skillUsed=true;
    if(a.blocked)continue;
    const [t,u]=a.targets,base={day:n.day,skill:p.heroId,target:t};
    if(p.heroId==='zhuge')note(p.id,{...base,pair:[t,u],same:player(t).faction===player(u).faction});
    if(p.heroId==='sima')note(p.id,{...base,acted:n.executor===t||n.skills.some(s=>s.actor===t)});
    if(p.heroId==='guan')note(p.id,{...base,saved:n.saved&&t===n.target});
    if(p.heroId==='zhang')note(p.id,{...base,blocked:n.skills.some(s=>s.actor===t)});
  }
  for(const v of voteHistory(room)){
    if(v.duel)used('lv');if(v.diaochan)used('diao');if(v.saved)used('liu');
    if(v.balance)used('sun');if(v.ballots.some(b=>b.weight===2))used('cao');
  }
  for(const e of view.recap.extraEvents||[]){
    if(e.day>day)continue;
    const nightDeath=room.nightHistory.some(n=>n.day===day&&!n.saved&&(n.escort||n.target)===e.actor);
    if(e.kind==='guo' && e.day===day&&!nightDeath)continue;
    used(e.kind);
    if(e.kind==='guo')note(e.recipient,{skill:'guo',target:e.checked,day:e.day,reportDay:e.day,spy:player(e.checked).faction==='spy'});
    if(e.kind==='zhou')e.targets.forEach((id,i)=>{if(e.choices[i])note(id,{skill:'zhou',target:e.choices[i],day:e.day})});
  }
  // Public speeches for the old days, never later-day turns or private room data.
  const speeches=d=>structuredClone(view.pastCouncils.find(h=>h.day===d)?.lines||(view.day===d?view.council?.speeches:[])||[])
    .map(s=>({...s,stance:['protect','back','support','accept'].includes(s.citation?.mode||s.position||s.move||s.intent)?-1:
      ['rally','accuse','press','expose','doubt','counter'].includes(s.citation?.mode||s.position||s.move||s.intent)?1:0}));
  room.councilHistory=view.pastCouncils.filter(h=>h.day<day).map(h=>({day:h.day,lines:speeches(h.day),evidence:h.conflicts.map(e=>({...e,broken:true}))}));
  room.council={speeches:speeches(day),votes:{},tied:[]};
  checkWinner(room);
  if(fork.executed)openLegacy(room,player(fork.executed),'day_result');
  const steps=[];
  for(let i=0;!room.winner&&i<120;i++){
    const phase=room.phase;
    const available=room.players.filter(p=>!p.skillUsed);
    room.phaseStartedAt=Date.now()-86400000;
    ensure(tick(room),'演算遇到等待窗口');
    const actions=available.filter(p=>p.skillUsed).map(p=>p.heroId);
    if(actions.length)steps.push({day:room.day,phase,actions});
    if(phase==='night'){
      const n=room.nightHistory.at(-1);
      steps.push({day:room.day,victim:n.saved?null:n.escort||n.target});
    }
    if(room.lastVote?.day>day&&['day_result','ended','bequest'].includes(room.phase)&&!steps.some(s=>s.day===room.day&&'exile' in s)){
      steps.push({day:room.day,exile:room.lastVote.executed||null,counts:(room.lastVote.revote||room.lastVote).counts});
    }
  }
  ensure(room.winner,'推演超过轮次上限');
  return {winner:room.winner,steps};
}

return {continueAfterVote};
})();return sim.continueAfterVote(view,branch)}
