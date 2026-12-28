'use strict';
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {randomInt}=require('node:crypto');
const game=require('./game.cjs');
const {version}=require('./package.json');
const routes = {
  ...Object.fromEntries(['overture','day','night','vote','ally','spy'].map(key=>[`/audio/score/${key}.mp3`,[`audio/score/${key}.mp3`,'audio/mpeg']])),
  '/camp.webp': ['camp.webp','image/webp'],
  '/faces0.webp':['faces0.webp','image/webp'],
  '/faces1.webp':['faces1.webp','image/webp'],
  '/pose0.webp':['pose0.webp','image/webp'],
  '/pose1.webp':['pose1.webp','image/webp'],
  '/pose2.webp':['pose2.webp','image/webp'],
  '/pose3.webp':['pose3.webp','image/webp'],
  '/audio/voices/doubt19.mp3':['audio/voices/doubt19.mp3','audio/mpeg'],
  '/audio/voices/defense19.mp3':['audio/voices/defense19.mp3','audio/mpeg'],
  '/faces3.webp':['faces3.webp','image/webp'],
  '/faces2.webp':['faces2.webp','image/webp'],
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/qr.js': ['qr.js', 'text/javascript; charset=utf-8'],
  '/client.js': ['client.js', 'text/javascript; charset=utf-8'],
  '/replay.js': ['replay.js','text/javascript; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
  '/lubu.webp': ['lubu.webp', 'image/webp'],
  '/heroes/zhao.webp': ['heroes/zhao.webp', 'image/webp'],
  '/audio/voices/zhao.mp3': ['audio/voices/zhao.mp3', 'audio/mpeg'],
  '/heroes/zhou.webp': ['heroes/zhou.webp', 'image/webp'],
  '/audio/voices/zhou.mp3': ['audio/voices/zhou.mp3', 'audio/mpeg'],
  '/heroes/guo.webp': ['heroes/guo.webp', 'image/webp'],
  '/audio/voices/guo.mp3': ['audio/voices/guo.mp3', 'audio/mpeg'],
  '/heroes/xiang.webp': ['heroes/xiang.webp', 'image/webp'],
  '/heroes/xun.webp': ['heroes/xun.webp', 'image/webp'],
  '/heroes/huang.webp': ['heroes/huang.webp', 'image/webp'],
  '/heroes/jia.webp': ['heroes/jia.webp', 'image/webp'],
  '/heroes/sun.webp': ['heroes/sun.webp', 'image/webp'],
  '/audio/voices/xiang.mp3': ['audio/voices/xiang.mp3', 'audio/mpeg'],
  '/audio/voices/xun.mp3': ['audio/voices/xun.mp3', 'audio/mpeg'],
  '/audio/voices/huang.mp3': ['audio/voices/huang.mp3', 'audio/mpeg'],
  '/audio/voices/jia.mp3': ['audio/voices/jia.mp3', 'audio/mpeg'],
  '/audio/voices/sun.mp3': ['audio/voices/sun.mp3', 'audio/mpeg'],
  '/heroes/cao.webp': ['heroes/cao.webp', 'image/webp'],
  '/heroes/guan.webp': ['heroes/guan.webp', 'image/webp'],
  '/heroes/liu.webp': ['heroes/liu.webp', 'image/webp'],
  '/heroes/zhuge.webp': ['heroes/zhuge.webp', 'image/webp'],
  '/heroes/sima.webp': ['heroes/sima.webp', 'image/webp'],
  '/heroes/zhang.webp': ['heroes/zhang.webp', 'image/webp'],
  '/heroes/diao.webp': ['heroes/diao.webp', 'image/webp'],
  '/audio/voices/lv.mp3': ['audio/voices/lv.mp3', 'audio/mpeg'],
  '/audio/voices/cao.mp3': ['audio/voices/cao.mp3', 'audio/mpeg'],
  '/audio/voices/diao_hit.mp3': ['audio/voices/diao_hit.mp3', 'audio/mpeg'],
  '/audio/voices/diao_miss.mp3': ['audio/voices/diao_miss.mp3', 'audio/mpeg'],
  '/audio/voices/liu.mp3': ['audio/voices/liu.mp3', 'audio/mpeg'],
  '/audio/voices/zhuge.mp3': ['audio/voices/zhuge.mp3', 'audio/mpeg'],
  '/audio/voices/sima.mp3': ['audio/voices/sima.mp3', 'audio/mpeg'],
  '/audio/voices/guan.mp3': ['audio/voices/guan.mp3', 'audio/mpeg'],
  '/audio/voices/zhang.mp3': ['audio/voices/zhang.mp3', 'audio/mpeg']
};
const PORT=Number(process.env.PORT||4318);
const DATA=process.env.SANGUO_DATA_DIR||path.join(__dirname,'data');
fs.mkdirSync(DATA,{recursive:true});
const SAVE=path.join(DATA,'rooms.json');
let rooms=new Map();
try{const saved=JSON.parse(fs.readFileSync(SAVE,'utf8'));for(const r of saved.rooms||[])if(r.updatedAt>Date.now()-7*86400000)rooms.set(r.code,r);}catch(e){if(e.code!=='ENOENT'){console.error('无法读取存档，已停止启动：',e.message);process.exit(1);}}
const addresses=()=>{
  if (PORT === 0) return [];
  const entries=Object.entries(os.networkInterfaces()).flatMap(([name,items])=>(items||[]).filter(x=>x.family==='IPv4'&&!x.internal&&/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(x.address)).map(x=>({name,address:x.address})));
  const physical=entries.filter(x=>!/VMware|vEthernet|Virtual|Loopback|TAP|TUN|WSL/i.test(x.name));
  return [...new Set((physical.length?physical:entries).map(x=>`http://${x.address}:${PORT}`))];
};
function save(){const tmp=SAVE+'.tmp';fs.writeFileSync(tmp,JSON.stringify({version:1,rooms:[...rooms.values()]}));fs.renameSync(tmp,SAVE);}
function reply(res,status,value){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value));}
function getRoom(code){const r=rooms.get(code);if(!r)throw new game.GameError('房间不存在，请检查房间码',404);return r;}
async function body(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 32768) throw new game.GameError('请求内容过大', 413);
    chunks.push(chunk);
  }
  try {
    const data = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    if (data && typeof data === 'object' && !Array.isArray(data)) return data;
  } catch {}
  throw new game.GameError('请求格式有误');
}

// Older local clients did not send an ID for create/join. Only replay requests
// that carry a full random ID; credentials come from the game engine.
function entryRequestId(data) {
  if (data.requestId === undefined) return null;
  const valid = /^(?:[0-9a-f]{32}|[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i;
  if (typeof data.requestId !== 'string' || !valid.test(data.requestId)) {
    throw new game.GameError('操作编号无效，请刷新页面后重试');
  }
  return data.requestId;
}

function roomState(code, token, data) {
  const current = getRoom(code);
  const room = current.auto || data ? structuredClone(current) : current;
  const result = game.advanceRequest(room, game.authenticate(room, token), data);
  if (!result.skip) commit(room);
  // An expired timer advances the room even when this particular action was too late.
  if (result.late) throw new game.GameError('倒计时已结束，请核对当前阶段再操作', 409);
  if(data?.type==='depart')return {departed:true};
  return {...game.serialize(room, game.authenticate(room, token)), remote: false};
}

async function createRoom(data) {
  const lock={};await game.roomPassword(lock,data.password,true);
  const requestId = entryRequestId(data);
  if (requestId) {
    const previous = [...rooms.values()].find(room => room.createReceipt === requestId);
    if (previous) return previous;
  }
  if (rooms.size >= 100) throw new game.GameError('本机房间数量已达上限，请清理历史存档');
  const room = data.auto === true ? game.createAutoRoom(data.hostName, data.practice === true, data.smartBots === true) : game.createRoom(data.hostName);
  room.lock=lock.lock;
  room.code = newCode();
  room.createReceipt = requestId;
  if (!room.auto && data.demo) game.action(room, {host: true, player: null}, {type: 'demoFill'});
  commit(room);
  return room;
}

async function joinRoom(code, data) {
  await game.roomPassword(getRoom(code),data.password);
  if(data.spectator===true)return game.observer(getRoom(code));
  const requestId = entryRequestId(data);
  const room = structuredClone(getRoom(code));
  room.joinReceipts ??= {};
  const previousId = requestId && room.joinReceipts[requestId];
  if (previousId) {
    const previous = room.players.find(player => player.id === previousId);
    if (!previous) throw new game.GameError('原席位已由主持人移除，请重新入席', 409);
    return previous;
  }
  const player = game.addPlayer(room, data.name);
  if (requestId) room.joinReceipts[requestId] = player.id;
  commit(room);
  return player;
}
function newCode(){const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';let code;do{code=Array.from({length:6},()=>alphabet[randomInt(alphabet.length)]).join('');}while(rooms.has(code));return code;}
function commit(r){r.version++;r.updatedAt=Date.now();const old=rooms.get(r.code);rooms.set(r.code,r);try{save();}catch(e){if(old)rooms.set(r.code,old);else rooms.delete(r.code);throw e;}}
const server=http.createServer(async(req,res)=>{
  try{
    const u=new URL(req.url,'http://localhost');
    if(u.pathname==='/api/info'&&req.method==='GET')return reply(res,200,{name:'三国密议',version,remote:false,port:server.address().port,addresses:addresses()});
    if(u.pathname==='/api/rooms'&&req.method==='POST'){
      const r = await createRoom(await body(req));
      return reply(res,201,game.creatorSeat(r));
    }
    const match=u.pathname.match(/^\/api\/rooms\/([A-Z2-9]{6})(?:\/(join|action))?$/);
    if(match){
      const [,code,operation]=match;
      if(operation==='join'&&req.method==='POST'){
        const player = await joinRoom(code, await body(req));
        return reply(res, 201, {code, token: player.token, kind: player.spectator?'spectator':'player', playerId: player.id});
      }
      const authToken=(req.headers.authorization||'').replace(/^Bearer /,'');
      if (!operation && req.method === 'GET') return reply(res, 200, roomState(code, authToken));
      if(operation==='action'&&req.method==='POST'){
        return reply(res, 200, roomState(code, authToken, await body(req)));
      }
    }
    if(req.method!=='GET'&&req.method!=='HEAD')return reply(res,405,{error:'请求方式不支持'});
    const route=routes[u.pathname];if(!route)return reply(res,404,{error:'页面不存在'});
    const [file, mime] = route;
    const content = req.method === 'HEAD' ? undefined : await fs.promises.readFile(path.join(__dirname,'public',file));
    res.writeHead(200,{'Content-Type':mime,'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; img-src 'self' data:; media-src 'self' data:; connect-src 'self'; frame-ancestors 'none'"});res.end(content);
  }catch(e){if(!e.status)console.error(e);reply(res,e.status||500,{error:e.status?e.message:'服务暂时无法保存或处理操作，请查看主持机日志'});}
});
server.listen(PORT,PORT===0?'127.0.0.1':'0.0.0.0',()=>{
  if(PORT===0)return;
  fs.writeFileSync(path.join(__dirname,'server.pid'),String(process.pid));
  console.log(`\n三国密议已启动\n本机：http://localhost:${PORT}\n${addresses().map(a=>'局域网：'+a).join('\n')}\n存档：${SAVE}\n保持此服务运行，主持人与玩家通过网页加入。\n`);
});
server.on('error',e=>{console.error(e.code==='EADDRINUSE'?`端口 ${PORT} 已占用。若本机服务已经运行，请直接打开 http://localhost:${PORT}；否则设置 PORT 使用其他端口。`:e);process.exitCode=1;});
module.exports=server;
