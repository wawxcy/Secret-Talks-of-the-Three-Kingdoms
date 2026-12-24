const test=require('node:test');
const assert=require('node:assert/strict');
const game=require('../game.cjs');
test('同局面下八将的站队不同，刘备重视旁证，吕布不轻易改口，关羽更看重承诺',()=>{
  const base=new Map([['a',0],['b',0],['c',0]]);
  const statements=[{own:true,target:'a',stance:1},{actor:'c',target:'b',stance:1},{actor:'d',target:'b',stance:1}];
  const judge=h=>game.personalScores(h,base,statements,null);
  const scores=game.HEROES.map(h=>[...judge(h.id).values()].join(','));
  assert.equal(new Set(scores).size,8);
  assert.ok(judge('liu').get('b')>judge('liu').get('a'));
  assert.ok(judge('lv').get('b')<judge('lv').get('a'));
  assert.ok(game.personalScores('guan',base,[],'c').get('c')>game.personalScores('zhang',base,[],'c').get('c'));
  assert.ok(game.personalScores('zhang',base,Array(30).fill(statements[1]),null).get('b')<50);
  assert.equal(base.get('b'),0);
});

test('六种表态生成公开记录和回应，拒绝重复、越权与无凭据揭穿', () => {
  for (const intent of ['accuse','defend','protect','rally','expose','probe']) {
    const {room, send, view, ids} = practice();
    const target = ids[1];
    const speak = () => send('speak', {intent,target});
    assert.throws(speak, /军议/);
    room.phase = 'discussion';
    if (intent === 'expose') {
      assert.throws(speak, /改票/);
      room.councilHistory = [{day:1,lines:[],evidence:[{actor:target, broken:true, fact:'刘备改票。'}]}];
    }
    speak();
    const [line,reply] = view().council.speeches;
    assert.equal(line.intent, intent);
    assert.equal(line.actor, ids[0]);
    assert.equal(reply.respondsTo, line.id);
    assert.ok(reply.text);
    assert.throws(speak, /相同/);
    assert.throws(() => send('question',{speechId:line.id}), /演示/);
    send('question',{speechId:reply.id});
    send('speak',{intent:'probe',target:ids[2]});
    assert.throws(() => send('question',{speechId:reply.id,move:'press'}), /三次/);
    assert.equal(view().council.speeches.length,5);
  }
});

test('搦战限制拉票，阵亡和暂停不能发言', () => {
  const {room,send,ids} = practice();
  room.phase = 'discussion';
  room.council.duel = [ids[6],ids[5]];
  assert.throws(() => send('speak',{intent:'rally',target:ids[4]}), /搦战/);
  room.timerPausedAt = Date.now();
  assert.throws(() => send('speak',{intent:'defend'}), /暂停/);
  room.timerPausedAt = null;
  room.players[0].alive = false;
  assert.throws(() => send('speak',{intent:'defend'}), /存活/);
  assert.deepEqual(room.council.speeches, []);
});

test('同一场争议中八将使用不同证据，司马懿次日发力，刘备护弱，关羽重诺', () => {
  const {room,ids} = practice();
  const [self,a,b,c] = ids;
  const base = new Map([[a,0],[b,17],[c,0]]);
  const lines = [{actor:a,target:self,stance:1,intent:'rally'}, {actor:a,target:c,stance:1},
    {actor:b,target:c,stance:1}, {actor:b,target:c,stance:-1}];
  room.councilHistory = [{day:1, evidence:[{actor:a,broken:true},{actor:c,broken:false}]}];
  room.lastVote = {day:1, ballots:[{voter:c,finalTarget:self}]};
  const decide = heroId => game.personalityChoice(room,{id:self,heroId},base,lines);
  assert.equal(decide('sima').get(b), 17);
  room.day = 2;
  assert.ok(decide('sima').get(b)>17);
  assert.ok(decide('liu').get(c)<0);
  assert.ok(decide('guan').get(a)>decide('zhuge').get(a));
  assert.ok(decide('lv').get(c)>0);
  assert.ok(decide('zhang').get(a)>decide('cao').get(a));
  assert.ok(decide('diao').get(b)>17);
  assert.equal(new Set(game.HEROES.map(h => [...decide(h.id).values()].join(','))).size,8);
  assert.deepEqual([...base.values()],[0,17,0]);
});

test('三档难度和四个挑战锁定开局、判定、原席重开与清空', () => {
  for (const difficulty of ['easy','normal','hard']) {
    for (const [mission, hero] of Object.entries({stars:'zhuge', guard:'guan', duel:'lv', lone:'sima'})) {
      const room = game.createAutoRoom('习武', true, true);
      const owner = room.players[0];
      const auth = game.authenticate(room,owner.token);
      const send = (type, data = {}) => game.action(room,auth,{type,...data});
      const view = () => game.serialize(room,auth);
      const configure = () => send('practiceSettings',{difficulty,mission});
      configure();
      send('ready',{ready:true});
      assert.throws(configure, /准备/);
      assert.equal(owner.heroId,hero);
      assert.equal(new Set(room.players.map(p=>p.heroId)).size,8);
      assert.equal(owner.faction,mission === 'lone' ? 'spy':'ally');
      assert.equal(room.players.filter(p=>p.alive).length,mission === 'lone' ? 5:8);
      assert.equal(view().training.passed,null);
      send('readCard');
      room.phase = 'discussion';
      assert.equal(view().duration,difficulty === 'easy' ? 60:30);
      room.phase = 'ended';
      room.winner = 'ally';
      assert.equal(view().training.passed,false);
      const spy = room.players.find(p=>p.faction === 'spy');
      if (mission === 'lone') room.winner = 'spy';
      if (mission === 'duel') room.lastVote = {day:1,duel:[owner.id,spy.id],executed:spy.id};
      if (mission === 'guard') room.nightHistory = [{day:1,saved:true,skills:[]}];
      if (mission === 'stars') {
        room.nightHistory = [{day:1,skills:[{actor:owner.id,blocked:true}]}];
        assert.equal(view().training.passed,false);
        room.nightHistory[0].skills[0].blocked=false;
      }
      assert.equal(view().training.passed,true);
      send('reset');
      assert.equal(view().training.mission,mission);
      assert.ok(room.players.every(p=>p.alive && !p.retired));
      send('botMode',{smartBots:false});
      assert.equal(view().training.mission,'');
    }
  }
});

test('挑战仅限单人准备阶段，非法难度和挑战拒绝写入', () => {
  for (const single of [true,false]) {
    const room = game.createAutoRoom('练习',single,true);
    const auth = game.authenticate(room,room.players[0].token);
    const choose = (difficulty,mission) => game.action(room,auth,{type:'practiceSettings',difficulty,mission});
    if (single) {
      assert.throws(()=>choose('other','stars'), /难度/);
      assert.throws(()=>choose('easy','constructor'), /挑战/);
    } else assert.throws(()=>choose('hard','stars'), /单人/);
    assert.equal(room.mission,undefined);
  }
});

test('终局完整统计夜技，白天只对本人公开，初级自由练习首夜保护玩家', () => {
  for (let i=0; i<24; i++) {
    const room = game.createAutoRoom('训练',true,true);
    const auth = game.authenticate(room,room.players[0].token);
    const send = data => game.action(room,auth,data);
    const view = () => game.serialize(room,auth);
    send({type:'practiceSettings',difficulty:'easy',mission:''});
    send({type:'ready',ready:true});
    send({type:'readCard'});
    assert.notEqual(room.night.attack?.target,room.ownerId);
    const hero = room.players.find(p => p.simulated && p.heroId === 'guan') ||
      room.players.find(p => p.simulated && p.heroId === 'zhang');
    const used = () => view().players.find(p => p.id === hero.id).skillUsed;
    hero.skillUsed = true;
    assert.equal(used(),null);
    room.phase = 'ended';
    assert.equal(used(),true);
  }
});

test('核对观星只使用本人已知身份，活人隐藏阵营变化不影响判断，公开矛盾后质疑报告人', () => {
  const {room,ids} = practice();
  const observer = room.players[1];
  const line = {actor:ids[2],comparison:{pair:[ids[1],ids[3]],same:false}};
  const evaluate = () => {
    const shifts = [];
    game.weighComparison(room,observer,line,(id,delta)=>shifts.push([id,delta]));
    return shifts;
  };
  const before = evaluate();
  assert.ok(before[0][1] > 0);
  room.players[3].faction = 'ally';
  assert.deepEqual(evaluate(),before);
  room.players[3].alive = false;
  assert.deepEqual(evaluate(),[[ids[2],110]]);
  room.players[3].alive = true;
  room.players[2].alive = false;
  room.players[2].faction = 'spy';
  assert.deepEqual(evaluate(),[]);
});

function practice() {
  const room = game.createAutoRoom('演武', true, true);
  const auth = game.authenticate(room, room.players[0].token);
  const send = (type, data = {}) => game.action(room, auth, {type, ...data});
  const view = () => game.serialize(room, auth);
  send('ready', {ready:true});
  room.players.forEach((p,i) => {
    p.heroId = game.HEROES[i].id;
    p.faction = [0,3].includes(i) ? 'spy' : 'ally';
  });
  send('readCard');
  return {room, send, view, ids:room.players.map(p => p.id)};
}

test('跨日发言与票簿核对，排除强制票和搦战，刷新保留，原席重开清空', () => {
  const {room, send, view, ids} = practice();
  room.phase = 'day_result';
  room.council.speeches = [1,2,3,4].map(i => ({
    id:'talk'+i, day:1, kind:'discussion', actor:ids[i], target:ids[i===4 ? 7 : 6],
    text:'公开票向', move:'press', replyTo:'old', askedBy:ids[0], stance:1, source:'private'
  }));
  room.lastVote = {day:1, duel:[ids[5],ids[6]], forced:[ids[2]], counts:{},
    ballots:ids.map((voter,i)=>({voter, originalTarget:i===3 ? ids[6] : ids[5]}))};
  send('fastForward');
  const history = view().pastCouncils[0];
  assert.equal(history.lines.length, 4);
  assert.deepEqual(history.conflicts.map(c=>c.actor), [ids[1]]);
  assert.match(history.conflicts[0].fact, /刘备.*吕布.*张飞/);
  assert.doesNotMatch(JSON.stringify(history), /private|stance|source/);
  const copy = JSON.parse(JSON.stringify(room));
  assert.deepEqual(game.serialize(copy, game.authenticate(copy,copy.players[0].token)).pastCouncils,[history]);
  room.phase = 'ended';
  send('reset');
  assert.deepEqual(view().pastCouncils, []);
});
