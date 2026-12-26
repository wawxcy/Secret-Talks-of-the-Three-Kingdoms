'use strict';

// The build places this adapter and the UI in a private scope with game and VERSION.
const roomClient = (() => {
  const key = `miyi.solo.${VERSION}:${location.pathname}`;
  let room = null, active = false;
  const marchKey=key+'.conquest';
  const storyKey='miyi.chronicle.v1';
  function book(){
    try{const x=JSON.parse(localStorage.getItem(storyKey));if(x&&Array.isArray(x.clear)&&Array.isArray(x.tasks)&&Array.isArray(x.gifts))return x}catch{}
    return {clear:[],tasks:[],gifts:[]};
  }
  function storySave(){
    if(!room.story||original)return;
    const x=book(),v=game.storyView(room);x.room=room;
    if(v.cleared&&!x.clear.includes(v.i))x.clear.push(v.i);
    if(v.task&&!x.tasks.includes(v.i))x.tasks.push(v.i);
    try{localStorage.setItem(storyKey,JSON.stringify(x))}catch{throw new game.GameError('剧情存档空间不足，请释放本机存储空间')}
  }
  let frames=[],original=null;
  function campaignSave(){
    try{return JSON.parse(localStorage.getItem(marchKey))}catch{return null}
  }
  function keepMarch(){
    if(!room.expedition||original)return;
    const m=room.expedition,previous=campaignSave();
    const best=Math.max(previous?.best||0,m.stage-(m.victory?0:1));
    try{localStorage.setItem(marchKey,JSON.stringify({room,best}))}catch{}
  }
  const decision={night:'入夜',discussion:'军议',voting:'首投',revote:'加投',rescue:'共患难',diaochan:'离间',balance:'制衡',bequest:'遗计'};
  function timeline(){
    if(!room.practice||!room.auto)return {};
    const past=original||room;
    if(past.phase!=='ended')return {};
    return {branching:!!original,origin:{winner:past.winner,days:past.day,
      votes:game.voteHistory(past).map(v=>({day:v.day,executed:v.executed})),
      nodes:frames.map(f=>({day:f.day,name:decision[f.phase]}))}};
  }
  function rewind(value,index){
    if(!room.practice||!room.auto||room.phase!=='ended'&&!original)throw demoOnly();
    const back=index===-1;
    if(back?!original:!Number.isInteger(index)||!frames[index])throw demoOnly();
    const next=structuredClone(back?original:frames[index]);
    if(!back){
      original??=room;
      next.phaseStartedAt=Date.now();next.timerPausedMs=0;next.timerPausedAt=null;
      next.dealId=original.dealId+'-fork-'+room.version;
    }else original=null;
    next.version=room.version;
    commit(next);
    return read(value);
  }
  const demoOnly = () => new game.GameError('离线试玩仅支持单人练习和主持演示。', 403);
  const seat = () => game.creatorSeat(room);
  const matches = value => !!room && value?.code === room.code && value.token === seat().token;
  function soloTable(value) {
    return value?.players?.length === 8 && (!value.auto || value.practice === true) &&
      value.players.every(p => value.auto && p.id === value.ownerId ? !p.simulated : p.simulated === true);
  }
  function authorize(value) {
    if (!room || value?.code !== room.code) throw new game.GameError('这局演示已结束，请重新开始。', 404);
    const who = game.authenticate(room, value.token);
    if (value.kind !== seat().kind || (room.auto ? who.player?.id !== room.ownerId : !who.host)) throw demoOnly();
    return who;
  }
  function read(value) {
    const who = authorize(value);
    if (room.auto && game.tick(room)) commit(room);
    const view = game.serialize(room, who);
    return structuredClone({...view,...timeline(),story:game.storyView(room), remote: false});
  }
  function commit(next) {
    next.version++;
    next.updatedAt = Date.now();
    room = next;keepMarch();storySave();
    if(next.phase==='lobby'||next.phase==='reading')frames=[];
    if(next.practice&&!original&&decision[next.phase]&&frames.at(-1)?.stepId!==next.stepId){
      const f=structuredClone(next);
      frames.push(f);
    }
    save();
  }
  function begin(fresh) {
    fresh.code = 'DEMO' + Array.from(crypto.getRandomValues(new Uint8Array(2)), n => String(2 + n % 8)).join('');
    frames=[];original=null;
    room = fresh;
    active = false;
    save();
    return seat();
  }
  function save() {
    try {
      if (room) sessionStorage.setItem(key, JSON.stringify({room, active, frames, original}));
      else sessionStorage.removeItem(key);
    } catch {
      // Keep playing in memory. A stale snapshot must not replace the current game on reload.
      try { sessionStorage.removeItem(key); } catch {}
    }
  }
  try {
    const previous = JSON.parse(sessionStorage.getItem(key));
    if (soloTable(previous?.room) && /^[A-Z2-9]{6}$/.test(previous.room.code)) {
      room = previous.room;
      frames=(previous.frames||[]).filter(f=>soloTable(f)&&f.code===room.code&&decision[f.phase]);
      original=previous.original?.phase==='ended'&&previous.original.code===room.code&&soloTable(previous.original)?previous.original:null;
      authorize(seat());
      active = previous.active === true;
    }
  } catch { room = null; }

  return {
    solo: true,
    chapters:game.chronicles.map(r=>r.slice(0,6)),
    storyInfo(){
      const {clear,tasks,gifts,room:r}=book();
      return {clear,tasks,gifts,current:r?.story&&r.phase!=='ended'?r.story.i:null};
    },
    storyStart(i,route){
      const x=book();
      if(i===-1&&x.room?.story&&soloTable(x.room)){
        const r=x.room;r.phaseStartedAt=Date.now();r.timerPausedMs=0;if(r.timerPausedAt)r.timerPausedAt=Date.now();
        return begin(r);
      }
      if(!Number.isInteger(i)||i<0||i>=9||i&&!x.clear.includes(i-1))throw demoOnly();
      if(i&&['clue','voice'].includes(route)){x.gifts[i]=route;localStorage.setItem(storyKey,JSON.stringify(x))}
      const seat=begin(game.beginStory(i,x.gifts[i]));storySave();return seat;
    },
    marchInfo(){
      const x=campaignSave();return x?.room?.expedition?{stage:x.room.expedition.stage,best:x.best}:null;
    },
    resumeMarch(){
      const old=campaignSave()?.room;
      if(!old?.expedition||!old.practice||!soloTable(old))throw demoOnly();
      room=old;original=null;frames=[];room.phaseStartedAt=Date.now();room.timerPausedMs=0;
      if(room.timerPausedAt)room.timerPausedAt=Date.now();
      commit(room);return seat();
    },
    info: () => ({version: VERSION, remote: false, addresses: []}),
    current: () => active && room ? seat() : null,
    saved: () => room ? [seat()] : [],
    remember(value) {
      if (value) authorize(value);
      active = !!value;
      save();
    },
    forget(value) {
      if (!matches(value)) return;
      room = null;
      active = false;
      save();
    },
    async join() { throw demoOnly(); },
    async create(name, demo) {
      if (demo !== true) throw demoOnly();
      const fresh = game.createRoom(name);
      game.action(fresh, game.authenticate(fresh, fresh.hostToken), {type: 'demoFill'});
      return begin(fresh);
    },
    async createAuto(name, practice = false, smartBots = true) {
      if (practice !== true) throw demoOnly();
      return begin(game.createAutoRoom(name, true, smartBots !== false));
    },
    read,
    step: ({gameNo, day, phase, stepId}) => ({gameNo, day, phase, stepId}),
    async action(value, data, expected) {
      authorize(value);
      if(data.type==='rewind'){
        if(expected?.stepId!==room.stepId)throw new game.GameError('节点已经变更',409);
        return rewind(value,data.index);
      }
      if(original&&['march','reset'].includes(data.type))throw new game.GameError('请先返回原局');
      // Commit after validation, as the HTTP service does. Neither drafts nor failed actions mutate the room.
      const next = structuredClone(room);
      const who = game.authenticate(next, value.token);
      const requestId = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
      const result = game.advanceRequest(next, who, structuredClone({...data, expected, requestId}));
      if (!soloTable(next)) throw demoOnly();
      if (!result.skip) commit(next);
      if (result.late) throw new game.GameError('倒计时已结束，请核对当前阶段再操作', 409);
      return structuredClone({...game.serialize(room, authorize(value)),...timeline(),story:game.storyView(room), remote: false});
    }
  };
})();
