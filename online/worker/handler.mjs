const EXPIRE_MS=7*86400000;
const security={
  'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
};
const respond=(status,data)=>new Response(JSON.stringify(data),{status,headers:{...security,'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});
const requireThat=(value,message,status=400)=>{if(!value)throw new game.GameError(message,status);};
const hex=n=>Array.from(crypto.getRandomValues(new Uint8Array(n)),x=>x.toString(16).padStart(2,'0')).join('');
const primary=env=>env.DB.withSession?env.DB.withSession('first-primary'):env.DB;
async function readBody(request){
  requireThat(Number(request.headers.get('content-length')||0)<=32768,'请求内容过大',413);
  const reader=request.body?.getReader();let size=0;const chunks=[];
  if(reader){while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>32768){await reader.cancel();throw new game.GameError('请求内容过大',413);}chunks.push(value);}}
  const joined=new Uint8Array(size);let offset=0;for(const chunk of chunks){joined.set(chunk,offset);offset+=chunk.byteLength;}
  try{const data=JSON.parse(new TextDecoder().decode(joined)||'{}');requireThat(data&&typeof data==='object'&&!Array.isArray(data),'请求格式有误');return data;}catch(e){if(e instanceof game.GameError)throw e;throw new game.GameError('请求格式有误');}
}
async function limit(db,request,scope,max){
  const ip=request.headers.get('CF-Connecting-IP')||'local-preview';const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(ip));
  const id=scope+':'+Array.from(new Uint8Array(digest).slice(0,12),x=>x.toString(16).padStart(2,'0')).join('');const now=Date.now(),expiry=now+600000;
  const row=await db.prepare('INSERT INTO rate_limits (key,hits,expires_at) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET hits=CASE WHEN rate_limits.expires_at<? THEN 1 ELSE rate_limits.hits+1 END, expires_at=CASE WHEN rate_limits.expires_at<? THEN excluded.expires_at ELSE rate_limits.expires_at END RETURNING hits').bind(id,expiry,now,now).first();
  requireThat(row.hits<=max,'操作过于频繁，请稍后再试',429);
}
async function load(db,code){const row=await db.prepare('SELECT state,revision,updated_at FROM rooms WHERE code=?').bind(code).first();requireThat(row&&row.updated_at>Date.now()-EXPIRE_MS,'房间不存在或已过期，请让主持人重新发送邀请',404);return {room:JSON.parse(row.state),revision:row.revision};}
function auth(request,room){return game.authenticate(room,(request.headers.get('Authorization')||'').replace(/^Bearer /,''));}
function publicState(room,who){return {...game.serialize(room,who),remote:true,inviteKey:who.spectator?undefined:room.inviteKey};}
async function mutate(db,code,change){
  for(let attempt=0;attempt<16;attempt++){
    const {room,revision}=await load(db,code);const result=await change(room);
    if(result.skip)return {room,value:result.value};
    room.version=revision+1;room.updatedAt=Date.now();
    const update=await db.prepare('UPDATE rooms SET state=?,revision=?,updated_at=? WHERE code=? AND revision=?').bind(JSON.stringify(room),room.version,room.updatedAt,code,revision).run();
    if(update.meta.changes===1)return {room,value:result.value,late:result.late};
  }
  throw new game.GameError('同桌操作较多，请稍后重试；本次行动尚未提交',409);
}
function entryRequestId(data) {
  const valid = /^(?:[0-9a-f]{32}|[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i;
  requireThat(typeof data.requestId === 'string' && valid.test(data.requestId), '操作编号无效，请刷新页面后重试');
  return data.requestId;
}

async function create(db, data) {
  // V0.2 did not send a creation ID. A private random ID preserves that path.
  const requestId = data.requestId === undefined ? hex(16) : entryRequestId(data);
  await db.prepare('DELETE FROM rooms WHERE updated_at<?').bind(Date.now() - EXPIRE_MS).run();
  await db.prepare('DELETE FROM rate_limits WHERE expires_at<?').bind(Date.now() - 600000).run();
  const room = data.auto === true ? game.createAutoRoom(data.hostName, data.practice === true, data.smartBots === true) : game.createRoom(data.hostName);
  room.createReceipt = requestId;
  await game.roomPassword(room,data.password,true);
  room.inviteKey = hex(24);
  if (!room.auto && data.demo) game.action(room, {host: true, player: null}, {type: 'demoFill'});

  // A duplicate create can arrive while the first response is still in flight.
  // Check and reserve the ID in a single SQLite write, independent of room credentials.
  const insert = db.prepare(`
    INSERT OR IGNORE INTO rooms(code, state, revision, updated_at)
    SELECT ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM rooms) < 512
      AND NOT EXISTS (SELECT 1 FROM rooms WHERE json_extract(state, '$.createReceipt') = ?)
  `);
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 8; attempt++) {
    const bytes = crypto.getRandomValues(new Uint8Array(6));
    room.code = Array.from(bytes, x => alphabet[x % alphabet.length]).join('');
    const result = await insert.bind(room.code, JSON.stringify(room), room.version, room.updatedAt, requestId).run();
    if (result.meta.changes === 1) return game.creatorSeat(room);
    const previous = await db.prepare(`
      SELECT state
      FROM rooms WHERE json_extract(state, '$.createReceipt') = ?
    `).bind(requestId).first();
    if (previous) return game.creatorSeat(JSON.parse(previous.state));
    const total = await db.prepare('SELECT COUNT(*) AS count FROM rooms').first();
    requireThat(total.count < 512, '试玩房间暂时已满，请稍后再试', 503);
  }
  throw new game.GameError('暂时无法创建房间，请重试', 503);
}
async function handle(request,env){
  if(env.SERVICE_PAUSED==='true'){
    const pausedUrl=new URL(request.url);
    if(pausedUrl.pathname.startsWith('/api/'))return respond(503,{paused:true,error:'试玩服务已暂停，请等待主持人重新开放'});
    return new Response(request.method==='HEAD'?null:'<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>三国密议 · 试玩已暂停</title><body style="background:#111827;color:#f3f4f6;font:18px/1.8 system-ui;margin:0;display:grid;place-items:center;min-height:100vh"><main style="padding:32px;text-align:center"><h1>三国密议</h1><p>试玩服务已暂停</p><p>请等待主持人重新开放后再来体验。</p></main></body></html>',{status:503,headers:{...security,'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Retry-After':'3600'}});
  }
  const url=new URL(request.url),method=request.method;
  if(method==='POST'){
    const origin=request.headers.get('Origin');requireThat(!origin||origin===url.origin,'请从游戏页面提交操作',403);
  }
  if(url.pathname==='/api/info'&&method==='GET')return respond(200,{name:'三国密议',version:VERSION,remote:true,addresses:[]});
  if(url.pathname==='/api/rooms'&&method==='POST'){
    const db=primary(env);
    await limit(db,request,'create',20);const data=await readBody(request);return respond(201,await create(db,data));
  }
  const match=url.pathname.match(/^\/api\/rooms\/([A-Z2-9]{6})(?:\/(join|action))?$/);
  if(match){
    const db=primary(env);
    const [,code,operation]=match;
    if(operation==='join'&&method==='POST'){
      await limit(db,request,'join',60);const data=await readBody(request),rid=entryRequestId(data);
      const {room,value}=await mutate(db,code,async r=>{
        requireThat(typeof data.inviteKey==='string'&&data.inviteKey===r.inviteKey,'邀请链接不完整或已失效，请复制主持人发来的完整链接',403);
        await game.roomPassword(r,data.password);
        if(data.spectator===true)return {skip:true,value:game.observer(r)};
        r.joinReceipts ??= {};
        const previous = r.joinReceipts[rid];
        if (previous) {
          const player = r.players.find(p => p.id === previous);
          requireThat(player, '原席位已由主持人移除，请重新入席', 409);
          return {skip: true, value: player};
        }
        const p=game.addPlayer(r,data.name);r.joinReceipts[rid]=p.id;return {value:p};
      });
      return respond(201,{code:room.code,token:value.token,kind:value.spectator?'spectator':'player',playerId:value.id});
    }
    if ((!operation && method === 'GET') || (operation === 'action' && method === 'POST')) {
      const data = operation ? await readBody(request) : undefined;
      // Read, check time, and advance at most once per revision across simultaneous requests.
      const {room, late} = await mutate(db, code, current => game.advanceRequest(current, auth(request, current), data));
      requireThat(!late, '倒计时已结束，请核对当前阶段再操作', 409);
      if(data?.type==='depart')return respond(200,{departed:true});
      return respond(200,publicState(room,auth(request,room)));
    }
  }
  if(url.pathname.startsWith('/api/'))return respond(404,{error:'接口不存在'});
  if(method!=='GET'&&method!=='HEAD')return respond(405,{error:'请求方式不支持'});
  const asset=ASSETS[url.pathname];if(!asset)return respond(404,{error:'页面不存在'});
  // Decode the portrait once, on the first GET in this Worker isolate.
  if (method === 'GET' && asset.base64) {
    const binary = atob(asset.base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    asset.body = bytes;
    delete asset.base64;
  }
  return new Response(method==='HEAD'?null:asset.body,{headers:{...security,'Content-Type':asset.mime,'Cache-Control':'no-cache'}});
}
export default {async fetch(request,env){try{return await handle(request,env);}catch(error){if(!error.status)console.error('miyi request failed',error.name);return respond(error.status||500,{error:error.status?error.message:'服务暂时繁忙，请稍后重试'});}}};
export {game};
