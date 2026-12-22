'use strict';

// The build places this adapter and the UI in a private scope with game and VERSION.
const roomClient = (() => {
  const key = `miyi.solo.${VERSION}:${location.pathname}`;
  let room = null, active = false;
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
    return structuredClone({...view, remote: false});
  }
  function commit(next) {
    next.version++;
    next.updatedAt = Date.now();
    room = next;
    save();
  }
  function begin(fresh) {
    fresh.code = 'DEMO' + Array.from(crypto.getRandomValues(new Uint8Array(2)), n => String(2 + n % 8)).join('');
    room = fresh;
    active = false;
    save();
    return seat();
  }
  function save() {
    try {
      if (room) sessionStorage.setItem(key, JSON.stringify({room, active}));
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
      authorize(seat());
      active = previous.active === true;
    }
  } catch { room = null; }

  return {
    solo: true,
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
      // Commit after validation, as the HTTP service does. Neither drafts nor failed actions mutate the room.
      const next = structuredClone(room);
      const who = game.authenticate(next, value.token);
      const requestId = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
      const result = game.advanceRequest(next, who, structuredClone({...data, expected, requestId}));
      if (!soloTable(next)) throw demoOnly();
      if (!result.skip) commit(next);
      if (result.late) throw new game.GameError('倒计时已结束，请核对当前阶段再操作', 409);
      return structuredClone({...game.serialize(room, authorize(value)), remote: false});
    }
  };
})();
