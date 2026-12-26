'use strict';

// Each tab has one active seat. The device remembers recent seats for recovery.
const roomClient = (() => {
  const currentKey = 'miyi.session';
  const savedKey = 'miyi.sessions';
  const pendingKey = 'miyi.pending';
  let pending = read('sessionStorage', pendingKey, null);

  function read(area, key, fallback) {
    try { return JSON.parse(window[area].getItem(key)) ?? fallback; }
    catch { return fallback; }
  }

  function save(area, key, value) {
    try {
      if (value === null) window[area].removeItem(key);
      else window[area].setItem(key, JSON.stringify(value));
    } catch { /* Storage may be unavailable in a private browsing window. */ }
  }

  function valid(seat) {
    return seat && /^[A-Z2-9]{6}$/.test(seat.code) && typeof seat.token === 'string';
  }

  function saved() {
    const seats = read('localStorage', savedKey, []);
    return Array.isArray(seats) ? seats.filter(valid) : [];
  }

  function current() {
    const seat = read('sessionStorage', currentKey, null);
    return valid(seat) ? seat : null;
  }

  function remember(seat) {
    save('sessionStorage', currentKey, seat);
    if (seat) {
      const others = saved().filter(item => item.token !== seat.token);
      save('localStorage', savedKey, [seat, ...others].slice(0, 12));
    }
  }

  function forget(seat) {
    if (current()?.token === seat.token) remember(null);
    save('localStorage', savedKey, saved().filter(item => item.token !== seat.token));
  }

  // LAN addresses over HTTP may not implement crypto.randomUUID().
  function requestId() {
    return Array.from(crypto.getRandomValues(new Uint8Array(16)), value =>
      value.toString(16).padStart(2, '0')).join('');
  }

  async function request(path, seat, body) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    const headers = {};
    if (seat) headers.Authorization = 'Bearer ' + seat.token;
    if (body) headers['Content-Type'] = 'application/json';
    try {
      const response = await fetch(path, {
        method: body ? 'POST' : 'GET', headers, body,
        signal: controller.signal, cache: 'no-store'
      });
      const isJson = response.headers.get('content-type')?.includes('application/json');
      const data = isJson ? await response.json() : null;
      if (!response.ok || !data) {
        const message = data?.error || (response.redirected || response.status === 403
          ? '请使用受邀邮箱登录，再打开完整邀请链接。' : '连接暂时中断，请重试。');
        const error = new Error(message);
        error.status = response.status;
        error.paused = !!data?.paused;
        error.retryable = !error.paused && (response.status >= 500 || response.status === 408);
        throw error;
      }
      return data;
    } catch (error) {
      if (error.status) throw error;
      throw Object.assign(new Error('网络不稳定，未收到回执。请重试同一操作。'), {retryable: true});
    } finally {
      clearTimeout(timer);
    }
  }

  async function post(path, data, seat = null) {
    // One identifier per intent, including a manual retry after a lost response.
    const signature = JSON.stringify([path, seat?.playerId || seat?.kind, data]);
    if (pending?.signature !== signature) {
      pending = {signature, id: requestId()};
      save('sessionStorage', pendingKey, data.password?null:pending);
    }
    const body = JSON.stringify({...data, requestId: pending.id});
    try {
      let result;
      try { result = await request(path, seat, body); }
      catch (error) {
        if (!error.retryable) throw error;
        result = await request(path, seat, body);
      }
      clearPending();
      return result;
    } catch (error) {
      if (!error.retryable) clearPending();
      throw error;
    }
  }

  function clearPending() {
    pending = null;
    save('sessionStorage', pendingKey, null);
  }

  function step({gameNo, day, phase, stepId}) {
    return {gameNo, day, phase, stepId};
  }

  return {
    saved, current, remember, forget, step,
    info: () => request('/api/info'),
    read: seat => request('/api/rooms/' + seat.code, seat),
    create: (hostName, demo,password) => post('/api/rooms', {hostName, demo,password}),
    createAuto: (name, practice = false, smartBots = true,password) => post('/api/rooms', {hostName: name, auto: true, practice, smartBots,password}),
    join: (code, name, inviteKey,password,spectator) => post(`/api/rooms/${code}/join`, {name, inviteKey,password,spectator}),
    action: (seat, data, expected) => post(`/api/rooms/${seat.code}/action`, {...data, expected}, seat)
  };
})();
