'use strict';
const $ = selector => document.querySelector(selector);
const root = $('#app');
const currentRules = '0.4';
const solo = !!roomClient.solo;
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let tracking=null,roundTrip=null;
let session = null, state = null, info = {addresses: []};
let entryTab = 'create', seats = [], busy = false, polling = false, connected = true;
let actorId = '', hostReveal = false, secretReveal = false, ballotDay = null;
let drafts = new Map(), toastTimer, confirmResolve, lastAdvance = 0, privacyEpoch = 0;
const person = id => state?.players.find(p => p.id === id);
const getHero = id => state?.heroes.find(h => h.id === id);
const isHost = () => !!state?.isHost;
const isOwner = () => state?.auto && state.ownerId === state.you?.id;
const canInvite = () => !solo && (isHost() || (isOwner() && !state.practice));
const onePlayer = () => state.auto && state.players.filter(p => !p.simulated).length === 1;
const voting = () => ['voting', 'revote'].includes(state.phase);
const alive = () => state.players.filter(p => p.alive);
const actor = () => isHost() ? (hostReveal && state.host.details.find(p => p.id === actorId)) : state?.you;
const heroName = id => getHero(person(id)?.heroId)?.name || person(id)?.name || '未知席位';
const hasOrders = () => state?.rulesVersion === currentRules && state.preset!=='beginner';
const allDemo = () => isHost() && state.players.length === 8 && state.players.every(p => p.simulated);
const activeDuel = () => ['discussion','intrigue','voting','diaochan','balance','defense','revote','rescue'].includes(state?.phase) && state.council?.duel;
const scene = $('#duel-scene');
const skillScene = $('#skill-scene');
let lite=false,pace='normal';
try{const k=window.localStorage?.getItem('miyi.effects');if(['quick','skip'].includes(k))pace=k}catch{}
try{lite=window.localStorage?.getItem('miyi.light')==='1'}catch{}
const motionQuery=window.matchMedia?.('(prefers-reduced-motion: reduce)');
const reducedMotion={get matches(){return lite||pace==='skip'||['short','off'].includes(state?.options?.effects)||motionQuery?.matches},addEventListener(...args){motionQuery?.addEventListener?.(...args)}};
let sceneTimer, skillTimer, revealTimer, resumeOnly = false, lastSync = 0, serverOffset = 0;
let revealTallyId = null, muted = false, guideOff = false, notesVisible = true, notesDealId = null;
let notes = new Map();
try { muted = window.localStorage?.getItem('miyi.mute') === '1'; } catch {}
try { guideOff = window.localStorage?.getItem('miyi.guideOff') === '1'; } catch {}
const NOTE_CYCLE = ['', 'suspect', 'trust', 'checked','danger','unclear'];
const NOTE_META = {danger:{label:'高疑',cls:'note-danger'},unclear:{label:'待核',cls:'note-unclear'},suspect: {label: '可疑', cls: 'note-suspect'}, trust: {label: '可信', cls: 'note-trust'}, checked: {label: '已验', cls: 'note-checked'}};
function noteStorageKey(dealId) { return `miyi.notes.${dealId}.${noteSeat}`; }
let noteSeat='';
function loadNotes(dealId,seat='') {
  noteSeat=seat;
  notes.clear();
  notesDealId = dealId || null;
  if (!dealId) return;
  try {
    const raw = JSON.parse(window.sessionStorage?.getItem(noteStorageKey(dealId)) || 'null');
    if (raw && typeof raw === 'object') for (const [k, v] of Object.entries(raw)) if (NOTE_META[v]) notes.set(k, v);
  } catch {}
}
function saveNotes() {
  if (!notesDealId) return;
  try {
    const obj = Object.fromEntries(notes.entries());
    if (Object.keys(obj).length) window.sessionStorage?.setItem(noteStorageKey(notesDealId), JSON.stringify(obj));
    else window.sessionStorage?.removeItem(noteStorageKey(notesDealId));
  } catch {}
}

// 零依赖电影级多轨国风 Web Audio 音效引擎（大殿混响 + 动态滤波 + 金属/风声噪音 + 五声音阶）
const channels = {music:'配乐',ambient:'环境',effects:'音效',voices:'配音'};
const levels = {music:32,ambient:48,effects:65,voices:90};
try {
  const saved = JSON.parse(window.localStorage.getItem('miyi.mix') || '{}');
  for (const key of Object.keys(levels)) if (Number.isFinite(saved[key])) levels[key]=Math.max(0,Math.min(100,saved[key]));
} catch {}
const volume = key => muted || document.hidden ? 0 : levels[key]/100;
const score = (() => {
  let unlocked = false, active = null, track = '', deadline = 0;
  function sync() {
    if (!unlocked || !document.createElement) return;
    const phase=state?.phase;
    let key = !phase || phase==='lobby' ? 'overture' : phase==='ended' ? state.winner :
      ['reading','night'].includes(phase) ? 'night' : 'day';
    const left = state ? state.duration-(Date.now()+serverOffset-state.phaseStartedAt-state.timerPausedMs)/1000 : 0;
    if (state && voting() && left<=9.35 && left>0) key='vote';
    if (state && voting() && left<=0) key='';
    if (state?.timerPausedAt || document.hidden || muted || !key) { active?.pause(); return; }
    const changed = track !== key;
    if (changed) {
      active?.pause();
      track=key;
      active=document.createElement('audio');
      active.src=typeof SCORE_ASSETS !== 'undefined' ? SCORE_ASSETS[key] : '/audio/score/'+key+'.mp3';
      active.loop=['overture','day','night'].includes(key);
      deadline=0;
    }
    const targetGain=volume(key==='night'?'ambient':key==='vote'?'effects':'music');
    if(changed&&key==='vote')sfx.play('final');
    if(changed&&typeof requestAnimationFrame==='function'&&key!=='vote'){
      const a=active,start=performance.now();
      a.volume=0;
      const fade=now=>{if(a!==active||muted||document.hidden)return;
        const f=Math.min(1,Math.max(0,(now-start)/580));a.volume=f*volume(key==='night'?'ambient':'music');
        if(f<1)requestAnimationFrame(fade)};
      requestAnimationFrame(fade);
    }else active.volume=targetGain;
    if (key==='vote' && (changed || Math.abs(deadline-left-active.currentTime)>.65)) {
      active.currentTime=Math.max(0,9.35-left);
      deadline=9.35;
    }
    if (active.paused && !active.ended) active.play().catch(()=>{});
  }
  function unlock(){unlocked=true;sync()}
  return {sync,unlock};
})();
function updateMix() {
  sfx.adjust();
  voice.adjust();
  score.sync();
}
function showMix() {
  $('#mix-sliders').innerHTML=Object.entries(channels).map(([key,label])=>
    `<label>${label}<input type="range" min="0" max="100" value="${levels[key]}" data-mix="${key}"><output>${levels[key]}%</output></label>`).join('');
  $('#mix-sliders').insertAdjacentHTML('beforeend','<fieldset class="motion-settings"><legend>演出速度</legend>'+[['normal','标准'],['quick','快速'],['skip','跳过']].map(([k,t])=>'<button class="small" data-action="pace" data-id="'+k+'" aria-pressed="'+(pace===k)+'">'+t+'</button>').join('')+'<button class="small" data-action="lite" aria-pressed="'+lite+'">低性能模式</button></fieldset>');
  $('#mix-sliders').insertAdjacentHTML('beforeend',pactAudioSettings());
  if(!$('#mix-dialog').open)$('#mix-dialog').showModal();
}
document.addEventListener('input',event=>{
  const el=event.target, channel=el.dataset?.mix;
  if(!Object.hasOwn(channels,channel))return;
  levels[channel]=Number(el.value);
  el.nextElementSibling.textContent=el.value+'%';
  try {window.localStorage.setItem('miyi.mix',JSON.stringify(levels))} catch {}
  updateMix();
});
document.addEventListener('pointerdown',score.unlock,{once:true});
document.addEventListener('visibilitychange',updateMix);
const sfx = (() => {
  let ctx = null, bus = null, noiseBuf = null;
  function ensureBus() {
    if (muted) return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ctx) {
      try {
        ctx = new AudioCtx();
        const master = ctx.createGain();
        master.gain.value = volume('effects');
        master.connect(ctx.destination);
        const dry = ctx.createGain();
        dry.gain.value = 0.9;
        dry.connect(master);
        let wet = dry;
        if (typeof ctx.createConvolver === 'function') {
          const sr = ctx.sampleRate, len = Math.floor(sr * 1.35);
          const ir = ctx.createBuffer(2, len, sr);
          for (let ch = 0; ch < 2; ch++) {
            const data = ir.getChannelData(ch);
            for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.7);
          }
          const conv = ctx.createConvolver();
          conv.buffer = ir;
          const lp = ctx.createBiquadFilter();
          lp.type = 'lowpass'; lp.frequency.value = 2500;
          const wetGain = ctx.createGain();
          wetGain.gain.value = 0.28;
          conv.connect(lp); lp.connect(wetGain); wetGain.connect(master);
          wet = conv;
        }
        const nLen = Math.floor(ctx.sampleRate * 1.4);
        noiseBuf = ctx.createBuffer(1, nLen, ctx.sampleRate);
        const nd = noiseBuf.getChannelData(0);
        for (let i = 0; i < nLen; i++) nd[i] = Math.random() * 2 - 1;
        bus = {ctx, dry, wet, master};
      } catch { return null; }
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return bus;
  }
  function connectOut(b, node, sendWet = true) {
    node.connect(b.dry);
    if (sendWet && b.wet !== b.dry) node.connect(b.wet);
  }
  // 真实金属钟磬 / 编钟 / 刀鸣（非谐波泛音叠奏）
  function bell(freq, dur, gain = 0.08, delay = 0, ratios = [1, 2.01, 2.76, 4.18]) {
    const b = ensureBus(); if (!b) return;
    const t = b.ctx.currentTime + delay;
    ratios.forEach((r, idx) => {
      const osc = b.ctx.createOscillator(), amp = b.ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq * r, t);
      const partGain = gain / Math.pow(idx + 1, 1.35);
      const partDur = dur / (1 + idx * 0.45);
      amp.gain.setValueAtTime(0.0001, t);
      amp.gain.linearRampToValueAtTime(partGain, t + 0.006);
      amp.gain.exponentialRampToValueAtTime(0.0001, t + partDur);
      osc.connect(amp); connectOut(b, amp, true);
      osc.start(t); osc.stop(t + partDur + 0.04);
    });
  }
  // 古筝 / 琵琶清越丝弦弹拨（动态低通扫频）
  function pluck(freq, dur = 0.7, gain = 0.075, delay = 0) {
    const b = ensureBus(); if (!b) return;
    const t = b.ctx.currentTime + delay;
    const osc = b.ctx.createOscillator(), sub = b.ctx.createOscillator();
    const lp = b.ctx.createBiquadFilter(), amp = b.ctx.createGain();
    osc.type = 'triangle'; osc.frequency.setValueAtTime(freq, t);
    sub.type = 'sine'; sub.frequency.setValueAtTime(freq * 2, t);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(Math.min(5200, freq * 6), t);
    lp.frequency.exponentialRampToValueAtTime(Math.max(480, freq * 1.35), t + dur * 0.65);
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.linearRampToValueAtTime(gain, t + 0.004);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(lp); sub.connect(lp); lp.connect(amp); connectOut(b, amp, true);
    osc.start(t); sub.start(t); osc.stop(t + dur + 0.03); sub.stop(t + dur + 0.03);
  }
  // 沉稳战鼓 / 重击低频（纯正弦下潜 + 短鼓皮击打噪点，绝不发闷）
  function impact(startHz, endHz, dur = 0.45, gain = 0.16, delay = 0) {
    const b = ensureBus(); if (!b) return;
    const t = b.ctx.currentTime + delay;
    const osc = b.ctx.createOscillator(), amp = b.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startHz, t);
    osc.frequency.exponentialRampToValueAtTime(endHz, t + dur * 0.6);
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.linearRampToValueAtTime(gain, t + 0.008);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(amp); connectOut(b, amp, true);
    osc.start(t); osc.stop(t + dur + 0.03);
    if (noiseBuf) {
      const src = b.ctx.createBufferSource(), bp = b.ctx.createBiquadFilter(), na = b.ctx.createGain();
      src.buffer = noiseBuf;
      bp.type = 'bandpass'; bp.frequency.setValueAtTime(startHz * 2.2, t); bp.Q.value = 1.6;
      na.gain.setValueAtTime(0.0001, t);
      na.gain.linearRampToValueAtTime(gain * 0.35, t + 0.004);
      na.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
      src.connect(bp); bp.connect(na); connectOut(b, na, false);
      src.start(t); src.stop(t + 0.08);
    }
  }
  // 刀锋破空 / 烈风 / 雷鸣气浪（滤波噪声扫频）
  function whoosh(fromHz, toHz, q = 3.2, dur = 0.34, gain = 0.09, delay = 0) {
    const b = ensureBus(); if (!b || !noiseBuf) return;
    const t = b.ctx.currentTime + delay;
    const src = b.ctx.createBufferSource(), bp = b.ctx.createBiquadFilter(), amp = b.ctx.createGain();
    src.buffer = noiseBuf;
    bp.type = 'bandpass'; bp.Q.value = q;
    bp.frequency.setValueAtTime(fromHz, t);
    bp.frequency.exponentialRampToValueAtTime(toHz, t + dur);
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.linearRampToValueAtTime(gain, t + dur * 0.22);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(bp); bp.connect(amp); connectOut(b, amp, true);
    src.start(t); src.stop(t + dur + 0.04);
  }
  return {
    warm() { ensureBus(); },
    adjust() { if (bus) bus.master.gain.value = volume('effects'); },
    play(kind) {
      if (muted) return;
      try {
        if(kind==='speaker')pluck(494,.26,.024);
        else if(kind==='final'){impact(90,42,.36,.11,0);impact(92,40,.44,.09,.24)}
        else if (kind === 'drum') { impact(125, 46, 0.55, 0.16, 0); impact(96, 40, 0.5, 0.12, 0.22); }
        else if (kind === 'chime') { bell(523.25, 0.95, 0.07, 0); bell(659.25, 1.1, 0.06, 0.11); bell(783.99, 1.25, 0.055, 0.22); }
        else if(kind==='bamboo'){whoosh(800,2700,1.8,0.19,0.04,0);for(let i=0;i<6;i++)impact(600-i*30,170,.05,.02,i*.038);impact(136,70,.22,.09,.24)}
        else if (kind === 'paper') { whoosh(1600, 4200, 1.4, 0.12, 0.055, 0); }
        else if (kind === 'seal-ally') {impact(290,119,.11,.07,.17);bell(660,.54,.038,.23)}
        else if (kind === 'seal-spy') {impact(175,63,.27,.09,.17);bell(196,.52,.04,.23)}
        else if (kind === 'wood') { impact(460, 190, 0.07, 0.09, 0); }
        else if (kind === 'victory') {
          impact(110, 48, 0.6, 0.15, 0);
          [392, 440, 523.25, 659.25, 783.99].forEach((f, i) => bell(f, 1.1, 0.055, i * 0.09));
        }
      } catch {}
    },
    skill(heroId, hit = true) {
      if (muted) return;
      try {
        const tuning={xiang:784,xun:523,huang:330,jia:147,sun:220,zhou:587,guo:440,zhao:392}[heroId];
        if(tuning){
          pluck(tuning,.78,.075);bell(tuning*1.5,.68,.04,.14);
          if(['huang','xiang'].includes(heroId))whoosh(480,3800,2,.32,.09,.06);
          else if(['jia','sun'].includes(heroId))impact(128,45,.4,.08,.13);
          else pluck(tuning*2,.42,.054,.24);
        }else if (heroId === 'lv') {
          // 吕布搦战：重战鼓 + 方天画戟破空双啸 + 金铁清鸣
          impact(140, 44, 0.55, 0.18, 0);
          whoosh(460, 4200, 4.2, 0.28, 0.11, 0.02);
          whoosh(3200, 880, 3.5, 0.24, 0.08, 0.16);
          bell(880, 0.95, 0.075, 0.08, [1, 2.15, 3.12]);
          bell(1318.5, 0.85, 0.05, 0.15, [1, 2.04, 2.91]);
        } else if (heroId === 'cao') {
          // 曹操挟令：青铜编钟重叩 + 虎符金石双响
          impact(112, 42, 0.65, 0.17, 0);
          bell(220, 1.35, 0.09, 0.02, [1, 2.0, 2.75, 4.1]);
          bell(329.6, 1.2, 0.07, 0.09, [1, 2.02, 2.9]);
          bell(1480, 0.45, 0.045, 0.14, [1, 2.4]);
          bell(1760, 0.55, 0.045, 0.22, [1, 2.3]);
        } else if (heroId === 'diao') {
          // 貂蝉离间：古筝五声琶音 + 轻纱拂风 + 命中玉碎叮响
          whoosh(900, 2800, 2.4, 0.42, 0.05, 0);
          const notes = hit ? [587.33, 659.25, 783.99, 880, 987.77, 1174.66] : [880, 783.99, 659.25, 587.33];
          notes.forEach((f, i) => pluck(f, 0.78, 0.07, i * 0.055));
          if (hit) bell(2349.3, 0.9, 0.045, 0.34, [1, 2.1]);
        } else if (heroId === 'liu') {
          // 刘备共患难：仁厚庄重金玉和弦 + 护主共鸣
          impact(108, 52, 0.65, 0.15, 0);
          [293.66, 440, 587.33, 739.99].forEach((f, i) => bell(f, 1.25, 0.06, i * 0.065, [1, 2.0, 3.0]));
          pluck(587.33, 0.9, 0.06, 0.18);
        } else if (heroId === 'zhuge') {
          // 诸葛亮观星：星辰玉磬五声上行 + 羽扇微风
          whoosh(650, 1900, 1.8, 0.36, 0.04, 0);
          [880, 987.77, 1174.66, 1318.5].forEach((f, i) => bell(f, 0.95, 0.05, i * 0.075, [1, 2.01, 3.02]));
        } else if (heroId === 'sima') {
          // 司马懿鹰视：幽暗低频铺底 + 锐利寒芒扫频
          impact(86, 48, 0.65, 0.13, 0);
          whoosh(1200, 4400, 5.2, 0.34, 0.075, 0.04);
          bell(1174.66, 0.85, 0.055, 0.12, [1, 2.38, 3.7]);
        } else if (heroId === 'guan') {
          // 关羽守义：青龙刀鸣金属长音 + 沉稳护体
          impact(122, 54, 0.48, 0.14, 0);
          whoosh(520, 3200, 4.0, 0.26, 0.085, 0.03);
          bell(587.33, 1.05, 0.07, 0.06, [1, 2.08, 3.16]);
          bell(1174.66, 0.9, 0.045, 0.14, [1, 2.02]);
        } else if (heroId === 'zhang') {
          // 张飞断喝：重雷双连战鼓爆击 + 震撼冲击波
          impact(165, 38, 0.52, 0.2, 0);
          impact(145, 36, 0.58, 0.18, 0.09);
          whoosh(220, 1800, 1.6, 0.35, 0.12, 0.02);
          bell(392, 0.7, 0.065, 0.06, [1, 2.32, 3.45]);
        }
      } catch {}
    }
  };
})();

// 八将专属台词音频播报（预加载对象池 + 零首播延迟 + 在线/离线统一，绝不叠音）
const galleryHeroes = [{"id":"cao","name":"曹操","title":"乱世雄主","skill":"挟令","text":"投票前公开发动，本日首投你的一张选票按两票计算。平票加投时每人一票。","tips":["先立投票军令状，让同伴判断是否跟票。","在票数接近时出手，别过早暴露想保的人。"],"quote":"奉天子以令不臣，此票重逾千钧！"},
{"id":"liu","name":"刘备","title":"仁义之主","skill":"共患难","text":"他人即将被放逐、尚未亮身份时，你可以代其出局，让对方存活。","tips":["先看谁曾用线索指中内应，再考虑替死。","替同伴出局前，算清余下人数。"],"quote":"既同席谋国，安忍独生！"},
{"id":"zhuge","name":"诸葛亮","title":"卧龙先生","skill":"观星","text":"夜间选择两名其他存活者，天亮私下得知他们的阵营相同还是不同。","tips":["把可疑者与可信者放在一起观星。","先听两人发言，再决定是否公开结果。"],"quote":"夜观天象，忠奸自明。"},
{"id":"sima","name":"司马懿","title":"鹰视狼顾","skill":"鹰视","text":"夜间选择一名其他存活者，天亮得知他是否提交夜间技能，或担任暗杀执行者。被打断的技能也算行动。","tips":["有行动也可能是夜技，先核对武将。","用真实的行动消息争取信任。"],"quote":"暗夜动静，尽收眼底。"},
{"id":"guan","name":"关羽","title":"义薄云天","skill":"守义","text":"夜间保护一名存活者，可自守。该人本夜免于暗杀。","tips":["优先保护公开过可靠情报的武将。","自守可以掩饰本夜的行动。"],"quote":"义之所在，吾往守之！"},
{"id":"zhang","name":"张飞","title":"当阳断喝","skill":"断喝","text":"使一名其他存活者本夜的武将技能失效，对方仍消耗技能次数。天亮得知是否打断技能，无法阻止暗杀。","tips":["留意打断了谁，次日询问对方。","优先打断查验，避开同伴。"],"quote":"燕人张飞在此，何人敢动！"},
{"id":"lv","name":"吕布","title":"无双飞将","skill":"搦战","text":"投票前公开挑战一人，本轮只能投你或对方，也可弃票。","tips":["找出前后矛盾的人，再把自己押上去。","抓住军议质疑的焦点发起搦战。"],"quote":"今日帐前，你我二人，必去其一！"},
{"id":"diao","name":"貂蝉","title":"月下离间","skill":"离间","text":"首投锁定后、开票前指定两名其他存活者。若两人投给同一人，该人总票数减一。弃票不算命中，猜错也消耗技能。","tips":["从两份投票军令状推断谁会一起投。","用减票把同伴送进加投。"],"quote":"一言动千钧，双票化虚无。"},
{"id":"zhao","name":"赵云","title":"常山孤胆","skill":"龙胆","text":"夜间护卫另一人。若其遭暗杀，你代其阵亡。守义优先，未遇袭也消耗次数。","tips":["护送最能提供证据的盟友，先算代死代价。","代死会公开你的阵营，慎重使用。"],"quote":"有我在，休伤同袍！"},
{"id":"zhou","name":"周瑜","title":"江东都督","skill":"反间","text":"指定另外两人各自秘密选择一名怀疑对象。只公开是否一致，终局公开选择。","tips":["点两名立场相似的人，密选后分别追问。","让意见相左的人互相解释，别急着替人作证。"],"quote":"两位将军，怀疑谁？"},
{"id":"guo","name":"郭嘉","title":"颍川奇佐","skill":"遗计","text":"出局而胜负未分时，选择一名存活者查验，再指定另一名存活者密收结果。","tips":["将查验交给有公信力的人，收信者可能也是内应。","用真实查验为同伴提供掩护。"],"quote":"这封密信，交给你了。"},
{"id":"sun","name":"孙权","title":"江东雄主","skill":"制衡","text":"首投唯一最高且有次高票时，令最高与全部并列次高者重新受投，每人一票。","tips":["次高票有嫌疑人时，再考虑救下领票者。","先看加投范围里有几名盟军。"],"quote":"且慢，诸位再议！"}];
galleryHeroes.push({"id":"xiang","name":"孙尚香","title":"江东弓姬","skill":"枭姬","text":"预指一人。若当夜你遇袭身亡，公开此人是否有夜间行动。","quote":"纵使身陷重围，我亦不会束手待毙！","tips":["关注可疑夜间执行者，临终留下行动线索。","预判查验型武将的行动。"]},
{"id":"xun","name":"荀彧","title":"颍川令君","skill":"王佐","text":"密查三名其他存活者，得知其中是否有内应。","quote":"观人察势，方知天下之谋。","tips":["交叉核对三人的旧票，别把命中当作单人查验。","利用三人范围分散对同伴的怀疑。"]},
{"id":"huang","name":"黄忠","title":"定军老将","skill":"定军","text":"指定他人立刻锁定首投，搦战令原票失效时可重交。","quote":"老夫这一箭，便要看你如何抉择！","tips":["优先锁定已立状的可疑席位。","让可能跟票的盟军尽早决定。"]},
{"id":"jia","name":"贾诩","title":"帷幕毒士","skill":"毒计","text":"遮蔽一席，使当夜针对该席的查验仅显示情报受阻。","quote":"真真假假之间，诸位又能信得几分？","tips":["慎选目标，避免干扰己方查验。","保护同伴或令旁人受疑。"]});
const persona={xiang:['不惧围困，伺机反击',3,4,5,4,4,2],xun:['审察群议，逐一排疑',4,5,2,2,1,3],huang:['守阵待机，一箭定局',3,4,4,3,3,2],jia:['静察疑点，隐蔽意图',1,5,2,4,2,5],"cao":["宁疑勿纵，善用试探",1,5,4,4,4,5],"liu":["宽仁重诺，先听辩解",5,2,1,3,1,2],"zhuge":["逐条核证，谋定后动",3,5,2,1,2,3],"sima":["耐心观望，伺机发难",1,5,1,1,1,5],"guan":["重诺守义，追究背约",4,3,3,3,4,1],"zhang":["直言快语，受激必争",3,2,5,5,5,1],"lv":["好胜敢斗，当面还击",2,2,5,5,4,3],"diao":["善解人意，借力周旋",3,4,2,3,3,5],"zhao":["慎选同伴，出手护人",4,4,2,2,1,1],"zhou":["争先定调，针锋相对",2,4,5,3,4,4],"guo":["另辟蹊径，敢押险招",3,3,4,5,2,4],"sun":["权衡利害，择机转向",3,4,3,2,2,3]};
const councilVoices={xun:['doubt19','何以为证？'],zhao:['defense19','听我一言！']};
function gallery(id='zhao'){
  const h=galleryHeroes.find(x=>x.id===id);
  if(!h)return;
  const records=careerRows().filter(r=>r.hero===h.name);
  const cards=galleryHeroes.map(g=>'<button data-action="gallery" data-id="'+g.id+'" aria-pressed="'+(h===g)+'"><i class="speech-avatar hero-'+g.id+'"></i>'+g.name+'</button>').join('');
  const art=id==='lv'?'lubu':id;
  $('#gallery-main').innerHTML='<nav class="scroll-heroes">'+cards+'</nav><article class="hero-bio">'+
    '<div class="bio-art" style="background-image:linear-gradient(transparent 35%, #0a0c11ed),var(--'+art+'-art)"><span>'+h.title+'</span><h2>'+h.name+' · '+h.skill+'</h2></div>'+
    '<div class="face-study">'+expression(id,true)+'<span>质疑　·　沉思</span>'+expression(id,false)+'</div><div class="mood-row">'+['愤怒','冷笑','惊讶'].map(k=>'<span>'+expression(id,k)+k+'</span>').join('')+'</div>'+(councilVoices[id]?'<button class="small" data-action="audition" data-id="'+id+'">听军议 · '+councilVoices[id][1]+'</button>':'')+'<p>'+h.text+'</p><p><b>军议性格　</b>'+persona[id][0]+'</p><div class="temper-grid">'+['信任','警惕','攻势','冒险','记仇','伪装'].map((n,i)=>'<span>'+n+' <b>'+persona[id][i+1]+'/5</b></span>').join('')+'</div><p><b>盟军　</b>'+h.tips[0]+'</p><p><b>内应　</b>'+h.tips[1]+'</p>'+
    masteryBar(h.name)+'<p class="tiny muted">近期出场 '+records.length+' 局 · 胜 '+records.filter(r=>r.won).length+' 局 · 挑战通过 '+records.filter(r=>r.passed).length+' 次</p>'+
    '<button class="primary" data-action="gallery-preview" data-id="'+id+'">试看「'+h.skill+'」</button> <span class="tiny">含台词 · 随音量设置</span></article>';
  if(!$('#gallery').open)$('#gallery').showModal();
}
const VOICE_KEYS = ['doubt19','defense19','xiang','xun','huang','jia','zhao','zhou','guo','sun','lv', 'cao', 'diao_hit', 'diao_miss', 'liu', 'zhuge', 'sima', 'guan', 'zhang'];
const SCENE_MS = {xiang:5200,xun:4200,huang:4800,jia:5700,zhao:3300,zhou:3300,guo:3300,sun:3300,lv: 3050, cao: 3550, diao_hit: 2950, diao_miss: 2500, liu: 2850};
const nightLines = {
  xiang:'纵使身陷重围，我亦不会束手待毙！',
  xun:'观人察势，方知天下之谋。',
  jia:'真真假假之间，诸位又能信得几分？',
  zhao:'有我在，休伤同袍！',
  zhuge: '夜观天象，忠奸自明。',
  sima: '暗夜动静，尽收眼底。',
  guan: '义之所在，吾往守之！',
  zhang: '燕人张飞在此，何人敢动！'
};
function privateNight(kind) {
  return !isHost() && secretReveal && state?.phase === 'night' && !state.timerPausedAt &&
    !document.hidden && state.you?.heroId === kind && !!state.you?.nightSkill && Object.hasOwn(nightLines, kind);
}
const voice = (() => {
  const pool = new Map();
  let current = null, delayTimer = null, warmed = false;
  function getAudio(key) {
    if (typeof window.Audio !== 'function') return null;
    if (!pool.has(key)) {
      const src = pactAudio(key)?.src || (typeof VOICE_ASSETS !== 'undefined' && VOICE_ASSETS[key]) || `/audio/voices/${key}.mp3`;
      const a = new window.Audio(src);
      a.preload = 'auto';
      a.volume = voiceLevel(key);
      pool.set(key, a);
    }
    return pool.get(key);
  }
  function preload() {
    if (warmed || muted || typeof window.Audio !== 'function') return;
    warmed = true;
    for (const key of VOICE_KEYS) {
      try {
        const a = getAudio(key);
        if (a && typeof a.load === 'function') a.load();
      } catch {}
    }
  }
  function stop() {
    clearTimeout(delayTimer);
    delayTimer = null;
    if (current) {
      try { current.pause(); current.currentTime = 0; } catch {}
      current = null;
    }
  }
  function play(key, delay = 60) {
    stop();
    if (muted || !key || typeof window.Audio !== 'function') return;
    const a = getAudio(key);
    if (!a) return;
    const start = () => {
      if (muted || document.hidden) return;
      try {
        current = a; current.mixKey=key;
        a.currentTime = 0;
        a.volume = voiceLevel(key);
        const p = a.play();
        if (p?.catch) p.catch(() => {});
      } catch {}
    };
    if (delay <= 0) start();
    else delayTimer = setTimeout(start, delay);
  }
  function playing(key) {
    return !!current && current === pool.get(key) && !current.paused && !current.ended;
  }
  return {preload, play, stop, playing, forget(key){stop();pool.delete(key)}, adjust(){ if(current)current.volume=voiceLevel(current.mixKey); }};
})();

// Presentation stays outside #app: unrelated room updates cannot restart the scene.
function closeDuel() {
  clearTimeout(sceneTimer);
  voice.stop();
  if (scene?.open) scene.close();
}
function closeSkillScene() {
  clearTimeout(skillTimer);
  const targets = $('#skill-targets');
  if (targets) targets.innerHTML = '';
  voice.stop();
  if (skillScene?.open) skillScene.close();
}
function closeScenes() { closeDuel(); closeSkillScene(); }
function playDuel(manual = false) {
  const pair = activeDuel();
  if (!pair || !scene || scene.open || skillScene?.open || confirmResolve || $('#rules')?.open || document.hidden) return;
  const still = reducedMotion?.matches;
  if (still && (!manual || state?.options?.effects==='off')) return;
  const dur = pace==='quick'?1000:SCENE_MS.lv;
  scene.style?.setProperty?.('--scene-dur', `${dur}ms`);
  $('#duel-opponent').textContent = heroName(pair[1]);
  const rival=$('#rival-cut');if(rival)rival.innerHTML=expression(person(pair[1]).heroId,'惊讶');
  $('#duel-skip').textContent = still ? '返回军议' : '跳过 ››';
  scene.showModal();
  sfx.skill('lv');
  voice.play('lv', 60);
  if (!still) sceneTimer = setTimeout(closeDuel, dur);
}
function playSkillScene(kind, manual = false, day = null, preview = false) {
  if (!skillScene || skillScene.open || scene?.open || confirmResolve || $('#rules')?.open || document.hidden) return;
  const still = reducedMotion?.matches;
  if (still && (!manual || state?.options?.effects==='off')) return;
  const records = state?.voteHistory?.length ? state.voteHistory : (state?.lastVote ? [state.lastVote] : []);
  const vote = day != null ? records.find(r => r.day === day) : state?.lastVote;
  let kicker = '', title = '', quote = '', call = '', theme = '', aria = '', voiceKey = kind, diaoHit = true;
  if(preview || ['zhou','guo','sun','huang'].includes(kind)){
    const h=galleryHeroes.find(g=>g.id===kind);
    kicker=h.title+' · '+h.name;title=h.skill;quote=h.quote;aria=h.name;
    theme='night-print theme-'+kind;
    if(kind==='diao')voiceKey='diao_hit';
    call=preview?'武将图鉴 · 演出预览':({huang:kind==='huang'?'定军 · '+heroName(state.council.pin)+'的首投将锁定':'',zhou:'两席密选 · 只公开是否一致',guo:'遗计已密授 · 收信者请查看密令',sun:'最高与次高重新受投 · 每人一票'})[kind];
  } else if (kind === 'diao') {
    const d = vote?.diaochan;
    if (!d) return;
    diaoHit = !!d.hit;
    voiceKey = diaoHit ? 'diao_hit' : 'diao_miss';
    const pair = d.targets.map(id => heroName(id)).join(' 与 ');
    kicker = '月下离间 · 貂蝉';
    title = '离间';
    if (d.hit) {
      const after = vote.counts[d.target];
      quote = '一言动千钧，双票化虚无。';
      call = `${pair} 同投 ${heroName(d.target)} · 总票数 ${after + 1} → ${after}`;
    } else {
      quote = '月下轻试，惜未成隙。';
      call = `${pair} 未同投一人 · 票数照计`;
    }
    theme = 'theme-diao';
    aria = '汉韵高髻、身披烟霞绛紫纱衣的貂蝉';
  } else if (kind === 'liu') {
    if (!vote?.saved || !vote?.executed) return;
    const liu = person(vote.executed);
    const camp = liu?.faction === 'spy' ? '内应' : '盟军';
    kicker = '仁义之主 · 刘备';
    title = '共患难';
    quote = '既同席谋国，安忍独生！';
    call = `刘备代 ${heroName(vote.saved)} 出局（刘备为${camp}，${heroName(vote.saved)} 身份仍隐）`;
    theme = 'theme-liu';
    aria = '青玉发冠、身着翠绿织金蜀锦的刘备';
  } else if (kind === 'cao') {
    if (!state?.council?.doubleVoter && !manual) return;
    kicker = '乱世雄主 · 曹操';
    title = '挟令';
    quote = '奉天子以令不臣，此票重逾千钧！';
    call = '曹操发动挟令 · 本日首投一票计两票（弃票计零票）';
    theme = 'theme-cao';
    aria = '玄冠暗金甲胄的曹操';
  } else if (privateNight(kind)) {
    const hero = getHero(kind);
    kicker = hero.title + ' · ' + hero.name;
    title = hero.skill;
    quote = nightLines[kind];
    call = '密令已交 · 天亮后查看结果';
    theme = 'night-print theme-' + kind;
    aria = hero.name + ' · 夜间密令';
  } else return;
  const dur = pace==='quick'?1000:SCENE_MS[voiceKey] || 3000;
  skillScene.style?.setProperty?.('--scene-dur', `${dur}ms`);
  const print = $('#skill-print');
  if (print) print.className = `skill-print ${theme}`;
  const art = $('#skill-art');
  if (art) art.setAttribute('aria-label', aria);
  $('#skill-kicker').textContent = kicker;
  $('#skill-title').textContent = title;
  $('#skill-quote').textContent = quote;
  $('#skill-call').textContent = call;
  const targets = $('#skill-targets');
  if (targets) {
    const ids = preview ? [] : privateNight(kind) ? state.you.nightSkill.targets : kind === 'diao' ? vote.diaochan.targets : [];
    targets.innerHTML = ids.map(id => `<span><i class="speech-avatar hero-${person(id).heroId}"></i>${esc(heroName(id))}</span>`).join('');
  }
  $('#skill-skip').textContent = still ? '返回战局' : '跳过 ››';
  skillScene.showModal();
  sfx.skill(kind, diaoHit);
  voice.play(voiceKey, 60);
  if (!still) {
    // A cold audio device can start late. Only automatic dismissal may wait for the tail.
    const waitForVoice = pace === 'normal' && (voiceKey === 'xun' || voiceKey === 'jia');
    const deadline = Date.now() + dur + 1200;
    function finishScene() {
      if (waitForVoice && voice.playing(voiceKey) && Date.now() < deadline) {
        skillTimer = setTimeout(finishScene, 60);
      } else closeSkillScene();
    }
    skillTimer = setTimeout(finishScene, dur);
  }
}
scene?.addEventListener('cancel', closeDuel);
skillScene?.addEventListener('cancel', closeSkillScene);
reducedMotion?.addEventListener?.('change', closeScenes);

function quickDuel() {
  if (!allDemo() || state.phase !== 'discussion' || activeDuel()) return null;
  const lv = alive().find(p => p.heroId === 'lv' && !p.skillUsed);
  const guan = alive().find(p => p.heroId === 'guan');
  return lv && guan ? {type:'skill', actAs:lv.id, targets:[guan.id]} : null;
}
function label(id) {
  const p = person(id);
  return !id ? '弃票' : p ? `${p.name} · ${getHero(p.heroId)?.name || '待亮将'}` : '未知席位';
}
function toast(text) {
  const el = $('#toast');
  el.textContent = text;
  el.classList.toggle('toast-visible', !!text);
  clearTimeout(toastTimer);
  if (text) toastTimer = setTimeout(() => toast(''), 3400);
}
function confirmBox(title, text) {
  $('#confirm-title').textContent = title;
  $('#confirm-text').textContent = text;
  $('#confirm-dialog').showModal();
  return new Promise(resolve => { confirmResolve = resolve; });
}
function finishConfirm(value) {
  $('#confirm-dialog').close();
  $('#confirm-text').textContent = '';
  $('#confirm-title').textContent = '';
  confirmResolve?.(value);
  confirmResolve = null;
}
$('#confirm-cancel').onclick = () => finishConfirm(false);
$('#confirm-ok').onclick = () => finishConfirm(true);
$('#confirm-dialog').addEventListener('cancel', () => finishConfirm(false));

function conceal() {
  $('.treaty-cue')?.remove();
  const talks=$('.secret-talk');if(talks)talks.open=false;
  const kit=$('details.kit');if(kit)kit.open=false;
  $('.bamboo-strip')?.remove();
  $('#dispatch')?.remove();
  closeBook();
  privacyEpoch++;
  if (confirmResolve) finishConfirm(false);
  hostReveal = secretReveal = false;
  if (notes.size) notesVisible = false;
  actorId = '';
  toast('');
}
function away() {
  const redraw = hostReveal || secretReveal || (notesVisible && notes.size > 0);
  closeScenes();
  if (document.hidden) resumeOnly = true;
  conceal();
  if (redraw) renderGame();
}
window.addEventListener('blur', away);
window.addEventListener('pagehide', away);
document.addEventListener('visibilitychange', () => document.hidden ? away() : refresh());

function receive(next) {
  const prev = state;
  if (prev && next.version < prev.version) return;
  const now = Date.now();
  serverOffset = next.serverNow ? next.serverNow - now : 0;
  const live = connected && !document.hidden && !resumeOnly && (solo || now - lastSync < 5500);
  lastSync = now;
  resumeOnly = document.hidden;
  connected = true;
  if (prev?.version === next.version && prev.council?.floor===next.council?.floor) return updateClock();
  if(next.spectator){state=next;return renderGame()}
  if (prev?.stepId !== next.stepId) {
    closeBook();
    pinnedSpeech = null;
    if (next.phase === 'discussion') gridMode = false;
    if (confirmResolve) finishConfirm(false);
    drafts.clear();
    actorId = '';
    if (!prev || prev.gameNo !== next.gameNo || prev.dealId !== next.dealId || ['lobby', 'reading', 'ended'].includes(next.phase) ||
        prev.you?.heroId !== next.you?.heroId || prev.you?.faction !== next.you?.faction) conceal();
    // A slow client can miss the discussion entirely, including the first appearance of a night report.
    if (next.phase === 'discussion' || prev?.phase === 'night' || next.day !== prev?.day) secretReveal = false;
  }
  if (next.auto && next.timerPausedAt && !prev?.timerPausedAt) conceal();
  if (prev?.dealId !== next.dealId || prev?.gameNo !== next.gameNo || prev?.lastVote?.day !== next.lastVote?.day ||
      prev?.phase !== next.phase && (prev?.phase === 'ended' || next.phase === 'ended')) {
    ballotDay = null;
    revealTallyId = null;
    clearTimeout(revealTimer);
  }
  if (noteSeat!==(next.you?.id||'') || notesDealId !== (next.dealId || null) || next.phase === 'lobby' || next.phase === 'ended') {
    loadNotes(next.phase === 'lobby' || next.phase === 'ended' ? null : next.dealId,next.you?.id||'');
    notesVisible = notes.size === 0;
  }
  const newTally = next.phase!=='ended' && live && !reducedMotion?.matches && next.council?.tallyId && next.council.tallyId !== prev?.council?.tallyId &&
    prev?.dealId === next.dealId && prev?.day === next.day && ['discussion','voting','diaochan','defense','revote'].includes(prev?.phase);
  if (newTally) {
    revealTallyId = next.council.tallyId;
    clearTimeout(revealTimer);
    const plan=callOrder(next.lastVote?.revote||next.lastVote,pace);
    revealTimer = setTimeout(() => { revealTallyId = null; renderGame(); }, plan.end+700);
  }
  if(live && !reducedMotion.matches && prev?.dealId===next.dealId){
    const event=pactChange(prev,next);
    if(event)pactCue(event);
  }
  if(next.dealId!==prev?.dealId){silenced.clear();seenDispatch=null}
  if(next.phase!==prev?.phase)$('#dispatch')?.remove();
  const newest = next.council?.speeches?.at(-1);
  if (next.phase === 'discussion' && (newest?.replyTo || newest?.respondsTo || newest?.intent) &&
      newest.id !== prev?.council?.speeches?.at(-1)?.id) pinnedSpeech = newest.id;
  logCareer(prev, next);
  try{trackReview(next,now)}catch{recordFault('storage')}
  state = next;
  renderGame();
  if(live&&!reducedMotion.matches&&next.phase==='lobby'&&prev?.phase==='lobby')for(const p of next.players){
    const prior=prev.players.find(old=>p.id===old.id);
    if(!prior||p.ready&&!prior.ready)document.querySelector('[data-seat-id="'+p.id+'"]')?.classList.add(prior?'ready-print':'seat-arrival');
  }
  if(live&&prev?.dealId===next.dealId&&next.day===prev?.day)fieldEffects(prev,next);
  if($('#intel-book')?.open)openBook();
  if($('#dispatch')?.open)showDispatch();
  if (live && prev?.dealId === next.dealId && !reducedMotion?.matches) {
    for (const seat of next.players) {
      if (!seat.alive && prev?.players.find(p => p.id === seat.id)?.alive) {
        $(`[data-seat-id="${seat.id}"]`)?.classList.add('departing');
      }
    }
  }
  if (next.auto && prev && prev.stepId !== next.stepId && !document.hidden) window.scrollTo(0, 0);
  const duelChanged = next.council?.duelId && next.council.duelId !== prev?.council?.duelId;
  const doubleChanged = next.council?.doubleId && next.council.doubleId !== prev?.council?.doubleId;
  const diaoChanged = next.council?.diaochanId && next.council.diaochanId !== prev?.council?.diaochanId;
  const rescueChanged = next.council?.rescueId && next.council.rescueId !== prev?.council?.rescueId;
  if (scene?.open && (!activeDuel() || duelChanged)) closeDuel();
  if (prev?.dealId !== next.dealId || prev?.day !== next.day ||
      (prev?.phase === 'night' && !privateNight(prev.you?.heroId))) closeSkillScene();
  // A restored save, late join or undo can contain an earlier cast. Only a live cast gets a cut-in.
  if (live && prev?.phase==='lobby'&&next.phase==='lobby'&&!next.practice) {
    const changes=next.players.filter(p=>!prev.players.some(o=>o.id===p.id)).map(p=>p.name+' 入席')
      .concat(prev.players.filter(p=>!next.players.some(o=>o.id===p.id)).map(p=>p.name+' 离席'));
    if(changes.length)toast(changes.join(' · '));
  }
  if (live && prev?.dealId === next.dealId && prev?.day === next.day) {
    if(next.phase==='discussion'&&prev.phase==='discussion'&&!document.hidden&&!reducedMotion.matches&&pace==='normal'&&newest?.id&&newest.id!==prev.council?.speeches?.at(-1)?.id){
      const id=person(newest.actor)?.heroId;
      if(id==='xun'&&(/证|疑|查|依据/.test(newest.text)||newest.stance>0))voice.play('doubt19');
      if(id==='zhao'&&(newest.respondsTo||newest.intent==='defend'))voice.play('defense19');
    }
    if(next.council?.pin && !prev.council?.pin) playSkillScene('huang');
    else if(next.phase==='intrigue' && prev.phase==='discussion') playSkillScene('zhou');
    else if(prev.phase==='balance' && next.lastVote?.balance && next.phase==='revote') playSkillScene('sun');
    else if(prev.phase==='bequest' && next.players.some(p=>p.heroId==='guo' && p.skillUsed)) playSkillScene('guo');
    else if (duelChanged && ['night','discussion'].includes(prev?.phase) && ['discussion','voting'].includes(next.phase)) playDuel();
    else if (diaoChanged && ['discussion','voting','diaochan'].includes(prev?.phase)) playSkillScene('diao');
    else if (rescueChanged && ['voting','diaochan','defense','revote','rescue'].includes(prev?.phase)) playSkillScene('liu');
    else if (doubleChanged && ['night','discussion'].includes(prev?.phase) && next.phase === 'discussion') playSkillScene('cao');
    else if (prev?.phase !== next.phase) {
      if (next.phase === 'night') sfx.play('drum');
      else if (next.phase === 'discussion') sfx.play('chime');
    }
  }
}
function leave() {
  $('#meeting-setup')?.remove();
  closeScenes();
  clearTimeout(revealTimer);
  conceal();
  state = session = ballotDay = revealTallyId = null;
  score.sync();
  lastAdvance = 0;
  drafts.clear();
  roomClient.remember(null);
  if (!solo) history.replaceState({}, '', '/');
  entryTab = 'create';
  renderLanding();
  window.scrollTo(0, 0);
}
async function refresh() {
  if (!session || busy || polling || document.hidden) return;
  const active = session;
  polling = true;
  try {
    const sentAt=Date.now();
    const next = await roomClient.read(active);
    if(active===session&&!solo)roundTrip=Math.max(0,Date.now()-sentAt);
    if (active === session && !busy) receive(next);
  } catch (error) {
    if (active !== session || busy) return;
    if ([401, 404].includes(error.status)) {
      roomClient.forget(active);
      leave();
      toast(error.message);
    } else {
      connected = false;
      recordFault('network');away();
      updateClock();
    }
  } finally { polling = false; }
}
async function act(data, expected, message) {
  if (busy || !session) return false;
  const active = session, epoch = privacyEpoch;
  const observed=tracking&&state?.you&&state.phase!=='ended'&&tracking.key===reportKey(state)?tracking:null;
  if(observed)observed.tries++;
  busy = true;
  root.setAttribute('aria-busy', 'true');
  try {
    const next = await roomClient.action(active, data, expected);
    if (active !== session) return false;
    if(next.departed){roomClient.forget(active);leave();return true}
    if (data.type === 'next') lastAdvance = Date.now();
    else if (['demoAuto','demoDeclare','demoDuel','undo','reset'].includes(data.type)) lastAdvance = 0;
    receive(next);
    if (message && epoch === privacyEpoch) toast(message);
    return true;
  } catch (error) {
    if (active !== session) return false;
    if(observed&&error.status>=400&&error.status<500)observed.rejected++;
    if (error.retryable || error.paused) {connected = false;recordFault('retry')}
    updateClock();
    if (epoch === privacyEpoch) toast(error.message);
    if (error.status === 409) setTimeout(refresh, 0);
    return false;
  } finally {
    busy = false;
    root.removeAttribute('aria-busy');
  }
}

function header(inRoom = false) {
  const version = esc(info.version || currentRules);
  const mode = inRoom && state.auto ? (state.practice ? '单人练习' : isOwner() ? '房主玩家' : '玩家席') : solo ? '单人试玩' : inRoom ? (isHost() ? '主持席' : '玩家席') : '群雄会盟';
  return `<header class="topbar"><div class="brand"><div class="seal">密议</div><div><div class="brand-name">三国密议</div><div class="brand-sub">THE COUNCIL OF EIGHT</div></div></div>
    <div class="top-actions"><span class="tag">${mode} · V${version}</span>${inRoom&&!solo?'<small class="latency" id="ping">测速中</small>':''}
    <button class="secondary small sfx-btn${muted ? ' muted-off' : ''}" data-action="toggle-sfx" aria-pressed="${!muted}" title="${muted ? '开启氛围音效' : '关闭氛围音效'}">${muted ? '静音' : '音效'}</button>
    ${inRoom && state.you && state.dealId && !isHost() && !['reading','ended'].includes(state.phase)?'<button class="small secondary book-opener" data-action="book">军情簿</button>':''}
    ${inRoom&&state.chat&&!['reading','lobby'].includes(state.phase)?'<button class="secondary small" data-action="dispatch">传书'+unreadDispatch()+'</button>':''}
    <button class="secondary small" data-action="gallery">图鉴</button>
    <button class="secondary small" data-action="mix" aria-label="分轨音量">音量</button>
    ${!inRoom || (state.phase === 'ended' && !isHost()) ? '<button class="secondary small" data-action="career">战绩</button>' : ''}
    ${!inRoom?'<button class="secondary small" data-action="learn">初入军营</button>':''}
    <button class="secondary small" data-action="rules"><svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="M10 5Q7 2 2 3v12q5-1 8 2 3-3 8-2V3q-5-1-8 2Zm0 0v12"/></svg>玩法手札</button>${inRoom ? '<button class="secondary small" data-action="home">回到入口</button>' : ''}</div></header>`;
}
const soloNote = () => state?.practice ? (state.smartBots ? '你与七个智能推理演示席 · 自动主持' : '你与七个演示席 · 自动主持') : '单人试玩 · 八个演示席';
function footer() {
  return `<footer class="footer"><span>三国密议 / 八将一席，各怀心事</span><span id="connection" class="connection">${solo ? soloNote() : session ? '● 服务已连接' : '8 人局 · 6 名盟军 / 2 名内应'}</span></footer>`;
}
function roomParam() { return solo ? '' : (new URLSearchParams(location.search).get('room') || '').toUpperCase(); }
const arrow = '<svg aria-hidden="true" width="28" height="14" viewBox="0 0 28 14" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M1 7h25l-6-6m6 6-6 6"/></svg>';
function renderSolo() {
  root.innerHTML = `<div class="cover" data-lite="${lite||pace==='skip'}"><div class="cover-portrait" aria-hidden="true">${campSky()}<div class="ink-banks"></div></div>
    <div class="cover-shell">${header()}
      <main class="cover-content">
        <div class="brush-kicker">运筹帷幄 <i></i> 逐鹿中原</div>
        <h1 class="cover-title">三国密议<span class="small-seal">八席</span></h1>
        <div class="cover-pair">六名盟军 <span>与</span> 两名内应</div>
        <p>军帐里混入了两名内应。<br>夜里用计，白天听辩，投票找出他们。</p>
        <button class="small first-road" data-action="learn">初次入席 · 跟着演练学一局</button>
        <div class="cover-actions command-hall">
          ${roomClient.marchInfo?.()?'<button class="resume-solo" data-action="march-load">逐鹿中原 · 继续征战</button>':''}
          ${seats.length ? '<button class="resume-solo" data-action="resume" data-index="0">继续上局</button>' : ''}
          <button class="gold-action" data-action="direct-play">快速开局 ${arrow}</button>
          <div class="camp-paths">
          <button data-action="create-practice">自由练习<small>点将与难度</small></button>
          <button data-action="chronicle">天下大势<small>三章九关</small></button>
          <button data-action="direct-march">逐鹿中原<small>五关征战</small></button>
          <button data-action="direct-daily">每日演武<small>今日挑战</small></button>
          <button class="cases-entry" data-action="cases">残局破阵 <small>三十局 · 每日精选</small></button>
          </div>
          <div class="camp-small"><button data-action="friends-help">好友开房</button><button data-action="create-duel">吕布搦战</button><button data-action="create-demo">人工主持</button></div>
        </div>
      </main>
      <footer class="cover-footer"><span>单人练习 <i></i> 七席陪练</span><span class="edition">群雄聚首 · V${esc(info.version)}</span></footer>
    </div></div>`;
}
const roomPass='<label class="field">临时房间口令（可选）<input name="password" type="password" minlength="4" maxlength="48" autocomplete="off" placeholder="4 至 48 位，请勿复用账号密码"></label>';
function renderLanding() {
  const room = roomParam();
  const invite = new URLSearchParams(location.search).get('invite');
  const joining = entryTab === 'join';
  const auto = entryTab === 'auto';
  seats = roomClient.saved().filter(s => !room || s.code === room);
  if (solo) return renderSolo();
  const resumes = !seats.length ? '' : `<div class="resume-list"><span class="eyebrow">继续会盟</span>
    ${seats.slice(0, room ? 12 : 3).map((s, i) => `<div class="resume-item"><span class="tiny muted">${esc(s.code)} · ${s.kind === 'host' ? '主持人' : esc(s.name || '玩家')}</span><button class="text-button tiny" data-action="resume" data-index="${i}">恢复席位 →</button></div>`).join('')}</div>`;
  const joinField = info.remote ? `<span>完整邀请链接</span><input type="url" name="inviteLink" value="${room && invite ? esc(location.href) : ''}" placeholder="粘贴主持人发来的完整链接" autocomplete="off" required>`
    : `<span>六位会盟令 · 房间码</span><input class="room-input" name="room" maxlength="6" value="${esc(room)}" placeholder="例如 AB3K7N" autocomplete="off" required pattern="[A-Za-z2-9]{6}">`;
  root.innerHTML = `<div class="wrap">${header()}<main class="landing ${room ? 'by-invite' : ''}"><section class="intro"><span class="eyebrow">THE COUNCIL OF EIGHT · 群雄会盟</span>
    <h1>八将入席<br><span>谁与君同谋</span></h1><p class="landing-desc">武将人尽皆知，阵营藏在心里。<br>白天，立一纸军令状，押上你的判断。<br>等到终局，再看谁说了实话。</p>
    <button class="chapter" data-action="create-duel"><span class="chapter-art" aria-hidden="true"></span><span>单人演示 · 直达军议<b>吕布挑战关羽</b></span>${arrow}</button></section>
    <section class="panel entry-panel"><div class="entry-tabs"><button data-action="tab-create" class="${!joining && !auto ? 'selected' : ''}">人工主持</button><button data-action="tab-auto" class="${auto ? 'selected' : ''}">自动主持</button><button data-action="tab-join" class="${joining ? 'selected' : ''}">凭令入席</button></div>
    ${room ? resumes : ''}${joining ? `<form id="join-form"><label class="field">${joinField}</label>
      <label class="field"><span>你的昵称</span><input name="name" maxlength="18" placeholder="让同桌认出你" autocomplete="nickname" required></label>
      ${roomPass}<label><input name="watch" type="checkbox"> 只观战，不占席</label><button type="submit" class="primary wide">加入会盟 →</button><p class="entry-note">${info.remote ? '用受邀邮箱登录，打开完整链接。' : '请和主持人连接同一局域网。'}加入大家的语音通话后，点击「我已准备」。</p></form>` :
    auto ? `<form id="auto-form"><label class="field"><span>你的昵称</span><input name="name" maxlength="18" placeholder="你将成为一号玩家" autocomplete="nickname" required></label>
      ${roomPass}<button type="submit" class="primary wide">创建房间并入席 ↗</button><p class="entry-note">邀请七位朋友，空位可用演示席补齐。你和其他玩家一样只看自己的密令。全员准备后自动发牌。</p></form>` :
    `<form id="create-form"><label class="field"><span>主持人称呼</span><input name="hostName" maxlength="18" value="主持人" autocomplete="nickname" required></label>
      ${roomPass}<button type="submit" class="primary wide">创建房间 ↗</button><p class="entry-note">你是第九位主持人，邀请八名玩家入席。<br>提前约好语音通话，网页负责发牌、行动与结算。</p></form>`}
    ${auto ? `<div class="demo-entry"><div><div class="tiny">一个人先当武将</div><div class="tiny muted">你和七个智能推理演示席，自动主持</div></div><button class="secondary small" data-action="create-practice">亲自入席</button></div>` : `<div class="demo-entry"><div><div class="tiny">一个人先走一局</div><div class="tiny muted">八个演示席自动就位，由你主持</div></div><button class="secondary small" data-action="create-demo">单人演示</button></div>`}
    ${room ? '' : resumes}</section></main>${footer()}</div>`;
}
function parseInvite(form) {
  if (!info.remote) return {code: form.get('room').trim().toUpperCase()};
  let url;
  try { url = new URL(form.get('inviteLink').trim()); }
  catch { throw new Error('请粘贴主持人发来的完整邀请链接。'); }
  if (url.origin !== location.origin) throw new Error('请直接打开主持人发来的链接加入。');
  const code = (url.searchParams.get('room') || '').toUpperCase(), inviteKey = url.searchParams.get('invite');
  if (!/^[A-Z2-9]{6}$/.test(code) || !inviteKey) throw new Error('邀请信息不完整，请重新复制整条链接。');
  return {code, inviteKey};
}
async function enterRoom(getSeat, demoDuel = false) {
  if (busy) return;
  busy = true;
  let seat;
  root.setAttribute('aria-busy', 'true');
  try {
    seat = await getSeat();
    roomClient.remember(seat);
    let next = await roomClient.read(seat), shortcutError;
    if (demoDuel && next.phase === 'lobby') {
      // Keep the existing demo room available if the shortcut fails while connecting.
      try { next = await roomClient.action(seat, {type:'demoDuel'}, roomClient.step(next)); }
      catch (error) { shortcutError = error.message; }
    }
    if(session&&session!==seat){conceal();state=null;drafts.clear();actorId=''}
    session = seat;
    info.remote = next.remote;
    if (!solo) history.replaceState({}, '', '/?room=' + seat.code);
    receive(next);
    if (shortcutError) toast(shortcutError);
    window.scrollTo(0, 0);
  } catch (error) {
    if (seat && [401,404].includes(error.status)) roomClient.forget(seat);
    if (seat || !root.firstElementChild) renderLanding();
    toast(error.message);
  } finally {
    busy = false;
    root.removeAttribute('aria-busy');
  }
}
document.addEventListener('submit', event => {
  event.preventDefault();
  const form = new FormData(event.target);
  if (event.target.id === 'create-form') return enterRoom(() => roomClient.create(form.get('hostName'), false,form.get('password')));
  if (event.target.id === 'auto-form') return enterRoom(() => roomClient.createAuto(form.get('name').trim(), false, true,form.get('password')));
  if (event.target.id === 'join-form') return enterRoom(async () => {
    const {code, inviteKey} = parseInvite(form), name = form.get('name').trim();
    const spectator=form.has('watch');
    const existing = !spectator&&roomClient.saved().find(s => s.code === code && s.kind === 'player' && s.name === name);
    return existing || {...await roomClient.join(code, name, inviteKey,form.get('password'),spectator), name};
  });
});
function currentForm() {
  const a = actor();
  if (!a) return {};
  if (!drafts.has(a.id)) drafts.set(a.id, {
    useSkill: !!a.nightSkill, target1: a.nightSkill?.targets[0] || '', target2: a.nightSkill?.targets[1] || '',target3:a.nightSkill?.targets[2]||'',
    voteTarget: a.vote || '', attackRevision: -1, orderKind: 'spy', orderTarget: ''
  });
  const draft = drafts.get(a.id);
  if (a.faction === 'spy' && draft.attackRevision !== a.attackRevision) {
    draft.teamChanged = draft.attackRevision !== -1 && a.attack?.by !== a.id;
    draft.attackRevision = a.attackRevision;
    draft.attackTarget = a.attack?.target || '';
    draft.executor = a.attack?.executor || '';
  }
  return draft;
}
function optionList(ids, value, placeholder = '请选择目标') {
  return `<option value="">${placeholder}</option>` + ids.map(id => `<option value="${id}" ${id === value ? 'selected' : ''}>${esc(label(id))}</option>`).join('');
}
function targetFields(type, f) {
  if (type === 'none') return '';
  const a = actor(), two = type.startsWith('two')||type==='threeOthers';
  const ids = alive().filter(p => !['other','twoOthers','threeOthers'].includes(type) || p.id !== a.id).map(p => p.id);
  return `<div class="selection-row ${two ? '' : 'one'}"><label class="field"><span>${two ? '第一名目标' : '行动目标'}</span><select data-field="target1">${optionList(ids, f.target1)}</select></label>
    ${two ? `<label class="field"><span>第二名目标</span><select data-field="target2">${optionList(ids, f.target2)}</select></label>` : ''}${type==='threeOthers'?`<label class="field"><span>第三名目标</span><select data-field="target3">${optionList(ids,f.target3)}</select></label>`:''}</div>`;
}
function skillInfo(h, used) {
  return `<div class="skill-heading"><div class="skill-emblem">${h.glyph}</div><div><div class="skill-title">${h.skill}</div><div class="tiny muted">${h.name} · ${used ? '本局已用' : '全局限一次'}</div></div></div><p class="skill-description">${esc(h.text)}</p>${skillTutor(h)}`;
}
function messages(a) {
  return a.messages.map(m => {
    const meta = m.meta;
    if (!meta) return `<div class="message"><span class="message-day">第 ${m.day} 夜 · 私密情报</span>${esc(m.text)}</div>`;
    let badge = '', cls = '';
    if (meta.hero === 'zhuge') { badge = meta.same ? '阵营相同' : '阵营不同'; cls = meta.same ? 'good' : 'warn'; }
    else if (meta.hero === 'sima') { badge = meta.acted ? '昨夜有行动' : '昨夜无行动'; cls = meta.acted ? 'gold' : 'good'; }
    else if (meta.hero === 'guo') {badge=meta.spy?'内应':'盟军';cls=meta.spy?'warn':'good';}
    else if (meta.hero === 'guan') { badge = '守义生效'; cls = 'good'; }
    else if (meta.hero === 'zhang' && meta.skill === '断喝阻断') { badge = '技能被阻断'; cls = 'warn'; }
    else if (meta.hero === 'zhang') { badge = meta.blocked === true ? '成功阻断' : meta.blocked === false ? '目标未施技' : '已指定目标'; cls = meta.blocked ? 'gold' : ''; }
    return `<article class="intel-card intel-${esc(meta.hero)}" aria-label="第 ${m.day} 夜${esc(meta.skill)}情报">
      <div class="intel-avatar hero-${esc(meta.hero)}" aria-hidden="true"></div>
      <div class="intel-body"><div class="intel-head"><span class="intel-day">第 ${m.day} ${meta.hero==='guo'?'日':'夜'} · ${esc(meta.skill)}</span>${badge ? `<span class="intel-verdict ${cls}">${badge}</span>` : ''}</div>
      <p class="intel-text">${esc(m.text)}</p></div></article>`;
  }).join('');
}
function trainingPanel() {
  const settings = state.training;
  if (!settings || !state.smartBots) return '';
  const {levels, challenges, difficulty, mission, passed} = settings;
  const level = levels.find(l => l.id === difficulty);
  const active = challenges.find(c => c.id === mission);
  if (state.phase === 'lobby') {
    const cleared = new Set(careerRows().filter(r => r.passed && r.difficulty === difficulty).map(r => r.mission));
    const cards = [{id:'',name:'自由练习',goal:'随机抽取身份和武将，按阵营胜负结算。'}, ...challenges.filter(c=>!c.roster)];
    return `<section class="panel training"><div class="panel-head"><h2>单人演武</h2>
      <span class="tiny muted">近 200 局 · 本难度通关 ${cleared.size} / ${challenges.length}</span></div>
      ${solo?conquestSetup():''}
      <div class="levels">${['easy','normal','hard','genius'].map(id=>levels.find(l=>l.id===id)).filter(Boolean).map(l => `<button data-action="level" data-id="${l.id}" aria-pressed="${difficulty === l.id}">${l.name}</button>`).join('')}</div>
      <p class="tiny muted">${esc(level.hint)}</p>
      <div class="practice-start">
        <div><b>${settings.daily?'今日演武 · ':''}${active?esc(active.name):'自由练习'}</b><small>${esc(active?.goal||'随机抽取身份和武将，按阵营胜负结算。')}</small></div>
        <button class="primary" data-action="ready">${active ? '开始挑战' : '我已准备'}</button>
      </div>
      <nav class="practice-nav" aria-label="演武设置"><button data-action="jump" data-id=".daily">每日演武</button><button data-action="jump" data-id=".chapters">八场战役</button>${!active?'<button data-action="jump" data-id=".lineup">点将台</button><button data-action="jump" data-id=".weather-setup">战场风云</button>':''}</nav>
      <div class="missions">${cards.map(c => `<button data-action="mission" data-id="${c.id}" aria-pressed="${mission === c.id}">
        ${c.hero ? `<i class="speech-avatar hero-${c.hero}"></i>` : '<i class="lot">令</i>'}
        <b>${c.name}</b><small>${cleared.has(c.id) ? '已通关' : c.hero ? getHero(c.hero).name : '随机'}</small></button>`).join('')}</div>
      ${todayPanel(settings)}<h3 class="campaign-head">三国战役 <small>每关三颗星 · 主目标达成后计算加星</small></h3>
      <div class="missions chapters">${challenges.filter(c=>c.roster).sort((a,b)=>a.order-b.order).map(c=>{
       const best=Math.max(0,...careerRows().filter(r=>r.mission===c.id&&r.difficulty===difficulty).map(r=>r.stars||0));
       return '<button data-action="mission" data-id="'+c.id+'" aria-pressed="'+(mission===c.id)+'"><i class="speech-avatar hero-'+c.hero+'"></i><b>'+c.order+' · '+c.name+'</b><small>'+(c.order<3?'入门':c.order<6?'进阶':'挑战')+' · '+getHero(c.hero).name+' · '+(c.side==='spy'?'内应':'盟军')+' '+'★'.repeat(best)+'☆'.repeat(3-best)+'</small></button>';
      }).join('')}</div>
      ${active?.story?'<div class="war-story"><p>'+active.story+'</p><small>加星 · '+active.bonus.join('　/　')+'</small></div>':''}
      ${active?'<button class="secondary wide" data-action="jump" data-id=".practice-start">返回开局 · '+esc(active.name)+'</button>':''}</section>`;
  }
  const tip = difficulty === 'easy' && state.phase === 'discussion'
    ? '先问票向，再看首投。只有白天技能的武将若被指夜间行动，要核实情报来源。' : '';
  if (!active && !tip) return '';
  const outcome = passed === null ? '' : passed ? ' · 挑战成功' : ' · 挑战未完成';
  return `<section class="notice training-goal"><b>${esc(active?.name || '自由练习')} · ${level.name}${outcome}</b>
    ${active?.story?'<div class="war-story">'+(settings.campaign?'<b>'+'★'.repeat(settings.campaign.stars)+'☆'.repeat(3-settings.campaign.stars)+'</b> '+[active.goal,...active.bonus].map((t,i)=>(settings.campaign.conditions[i]?'✓ ':'○ ')+t).join(' · '):active.story+'　加星 · '+active.bonus.join(' / '))+'</div>':''}
    ${settings.progress?`<div class="march-track">${esc(settings.progress)}</div>`:''}${!passed&&settings.campaign?'<b>未达成 · '+esc(active.goal)+'</b>':active ? `<div>${esc(active.goal)}</div>` : ''}${tip ? `<div>${tip}</div>` : ''}</section>`;
}

function privatePanel() {
  const a = state.you;
  if (!a || state.phase === 'ended') return '';
  const p = person(a.id);
  if (state.phase === 'lobby') {
    const hint = state.practice ? (state.smartBots
      ? '你是 1 号玩家。七个演示席已启用「智能推理」，会依自身情报施技、立军令状与推理投票。'
      : '你是 1 号玩家。七个演示席已准备，点击下方按钮随机抽取武将和阵营。')
      : p.ready ? state.auto ? '等其余玩家准备好，系统就会发牌。' : '准备好了，等主持人发放身份。'
      : '请先加入朋友的语音通话，确认能听见彼此。';
    const aiRow = state.auto && isOwner() ? `<div class="ai-toggle-row"><div><b>演示席策略 · ${state.smartBots ? '智能推理' : '基础随机'}</b><small>${state.smartBots ? '会发动武将技能、立军令状并按线索投票' : '保留技能、随机投票，适合熟悉规则'}</small></div><button class="secondary small" data-action="toggle-bot-mode">切为${state.smartBots ? '基础随机' : '智能推理'}</button></div>` : '';
    return `<section class="panel private-panel"><div class="panel-head"><h2>${esc(p.name)} · ${p.seat} 号席</h2><span class="tag active">${p.ready ? '已准备' : '待准备'}</span></div>
      <p class="section-caption">${hint}</p>${aiRow}${state.training && state.smartBots ? '' : `<button class="${p.ready ? 'secondary' : 'primary'} wide" data-action="ready">${p.ready ? '取消准备' : '我已准备'}</button>`}
      ${state.auto && isOwner() && state.players.length < 8 ? '<button class="secondary wide fill-bots" data-action="fill-bots">用演示席补齐空位</button>' : ''}</section>`;
  }
  const h = getHero(a.heroId);
  const freshIntel = state.phase === 'discussion' && a.messages?.some(m => m.day === state.day);
  const content = secretReveal ? `<div class="secret-scroll"><div class="secret-card ${a.faction}"><span class="eyebrow">${h.name} · ${esc(p.name)}</span><div class="faction-name">${a.faction === 'ally' ? '盟军' : '内应'}</div>
    <i class="letter-portrait speech-avatar hero-${h.id}" aria-hidden="true"></i><div class="tiny">${a.faction === 'ally' ? '找出并放逐全部内应。' : state.training?.mission === 'lone' ? '你是唯一存活的内应。设法与最后一名盟军对峙。' : `你与 ${a.wolfTeam.filter(id => id !== a.id).map(id => esc(label(id))).join('、')} 同阵营。<br>内应人数达到或超过盟军即获胜。`}</div></div>${messages(a)}</div>`
    : `<div class="secret-envelope" data-action="toggle-secret" role="button" tabindex="0" aria-label="拆封密函"><div class="wax-seal" aria-hidden="true">密</div><div class="envelope-title">密令已收起 · 轻触拆封</div><div class="envelope-sub">请在独处时查看身份、行动与情报</div>${freshIntel ? `<div class="intel-dot"><i></i>收到第 ${state.day} 夜私密情报</div>` : ''}</div>`;
  const read = state.auto && state.phase === 'reading';
  const confirm = !read ? '' : p.readCard ? '<p class="submit-status">✓ 已读，等其他人看完密令。</p>'
    : secretReveal ? '<button class="primary wide read-card" data-action="read-card">我已读完，收起密令</button>' : '<p class="tiny gold">查看身份后，请确认已读。</p>';
  return `<section class="panel private-panel"><div class="panel-head"><h2>你的密令</h2><span class="tag">${p.seat} 号席 · ${h.name}</span></div>
    <button class="${secretReveal ? 'secondary' : 'primary'} wide" data-action="toggle-secret">${secretReveal ? '收起密令' : state.phase === 'night' && p.alive ? '查看身份与夜间行动' : '查看身份'}</button>${content}${confirm}${secretReveal?schemePanel(a,p):''}</section>`;
}
function nightActions(a, h, f) {
  const canUse = h.timing === 'night' && !a.skillUsed&&(h.id!=='xun'||alive().length>=4);
  let html = skillInfo(h, a.skillUsed);
  if (canUse) html += `<label class="checkline"><input type="checkbox" data-field="useSkill" ${f.useSkill ? 'checked' : ''}><span>本夜发动「${h.skill}」</span></label>${f.useSkill ? targetFields(h.type, f) : '<p class="tiny muted">保留技能，今晚只确认个人行动。</p>'}`;
  else html += `<p class="tiny muted">${a.skillUsed ? '技能已用。' : '技能在白天发动。'}请确认个人行动。</p>`;
  html += `<button class="primary wide" data-action="submit-night">${a.nightReady ? '更新个人行动' : '确认个人行动'}</button>${a.nightReady ? `<div class="submit-status">✓ 已提交${a.nightSkill ? '「' + h.skill + '」' : '个人行动'}，夜间结算前可以修改。</div>` : ''}`;
  if (privateNight(h.id)) html += `<button class="replay-chip" data-action="replay-skill" data-kind="${h.id}">重看「${h.skill}」</button>`;
  if (a.faction !== 'spy') return html;
  const targets = alive().filter(p => !a.wolfTeam.includes(p.id)).map(p => p.id);
  const team = alive().filter(p => a.wolfTeam.includes(p.id)).map(p => p.id);
  return `${html}<div class="divider"></div><h3 class="gold">内应暗杀 · 团队共用</h3>
    <p class="tiny muted">${team.length === 1 ? '请选自己执行。' : '两人只需提交一份。'}执行者会被「鹰视」记为有行动。修改个人行动不会改变这份选择。</p>
    <div class="notice">${f.teamChanged ? '同伴刚更新了选择，请重新核对。<br>' : ''}${a.attack ? `目标为 ${esc(label(a.attack.target))}，由 ${esc(label(a.attack.executor))} 执行。` : '尚未提交团队目标与执行者。'}</div>
    <div class="selection-row"><label class="field"><span>暗杀目标</span><select data-field="attackTarget">${optionList(targets, f.attackTarget, '选择盟军')}</select></label>
    <label class="field"><span>暗杀执行者</span><select data-field="executor">${optionList(team, f.executor, '选择内应')}</select></label></div>
    <button class="primary wide" data-action="submit-attack">${a.attack ? '更新' : '确认'}团队选择</button>`;
}
const orderKinds = {
  spy: '我怀疑他是内应', ally: '我相信他是盟军',
  acted: '我认为他昨夜有行动', idle: '我认为他昨夜没有行动',
  vote: '我首投此人', abstain: '我首投弃票'
};
function orderWords({kind, target}) {
  const name = target && heroName(target);
  return {
    spy: `我怀疑${name}是内应`, ally: `我相信${name}是盟军`,
    acted: `我认为${name}昨夜有行动`, idle: `我认为${name}昨夜没有行动`,
    vote: `我首投${name}`, abstain: '我首投弃票'
  }[kind];
}
function orderTargets(kind, id) {
  if (kind === 'abstain') return [];
  if (kind === 'vote' && state.council.duel) return state.council.duel;
  return alive().filter(p => kind === 'vote' || p.id !== id).map(p => p.id);
}
function orderForm(a, f) {
  if (!hasOrders()) return '';
  const placed = state.declarations.find(d => d.actor === a.id);
  if (placed) return `<p class="submit-status">已于第 ${placed.day} 日立状「${esc(orderWords(placed))}」。本局仅此一次。</p>`;
  const kind = f.orderKind;
  const targets = orderTargets(kind, a.id);
  const hint = ['acted','idle'].includes(kind) ? '发动夜间技能或执行暗杀都算行动，技能被打断也算。'
    : ['vote','abstain'].includes(kind) ? '立状后仍需亲自投票。锁票前可以改票，按当日首投核对。' : '点名一位在场武将，公开说出你对其阵营的判断。';
  const ready = kind === 'abstain' || targets.includes(f.orderTarget);
  return `<div class="order-form">
    <div class="panel-head"><h3>立军令状</h3><span class="tiny muted">自愿 · 每局一次</span></div>
    <div class="selection-row ${targets.length ? '' : 'one'}"><label class="field"><span>公开表态</span><select data-field="orderKind">${Object.entries(orderKinds).map(([value, text]) => `<option value="${value}" ${kind === value ? 'selected' : ''}>${text}</option>`).join('')}</select></label>
    ${targets.length ? `<label class="field"><span>点名武将</span><select data-field="orderTarget">${optionList(targets, f.orderTarget, '选择武将')}</select></label>` : ''}</div>
    <div class="order-bottom"><span class="tiny muted">${hint}</span><button data-action="declare" ${ready ? '' : 'disabled'}>公开立状</button></div></div>`;
}
function actualWords(v) {
  if(v.reason==='feint')return '声东击西 · 免评';
  if (v.reason === 'forced') return '未交选票，主持人按弃票结算';
  if (['vote','abstain'].includes(v.kind)) {
    const actual = v.actual ? `首投${heroName(v.actual)}` : '首投弃票';
    return v.reason === 'duel' ? `搦战限制了候选人，${actual}` : actual;
  }
  return heroName(v.target) + {spy:'是内应', ally:'是盟军', acted:'当夜有行动', idle:'当夜没有行动'}[v.actual];
}
function orderRow(d, reveal) {
  const author = person(d.actor);
  const verdict = d.match === null ? '免评' : d.match ? '相符' : '不符';
  const stamp = d.match === null ? '' : d.match ? 'ally' : 'spy';
  return `<div class="order-row"><div class="order-author"><b>${esc(heroName(d.actor))}</b><small>${author.seat} 号席</small></div>
    <div>「${esc(orderWords(d))}」${reveal ? `<small>实况 · ${esc(actualWords(d))}</small>` : ''}</div>
    ${reveal ? `<span class="tag ${stamp}">${verdict}</span>` : `<span class="tiny muted">第 ${d.day} 日</span>`}</div>`;
}
let gridMode = false, pinnedSpeech = null;
const inCouncil = () => ['discussion','defense'].includes(state.phase);
const moves = {ask:'追问依据', press:'问投谁', doubt:'公开质疑', support:'支持'};
const intentions = {accuse:'指控', defend:'辩解', protect:'保人', rally:'拉票', expose:'揭穿', probe:'试探'};
function myTurns() {
  return state.council.speeches.filter(s => s.askedBy === state.you.id || (s.intent && !s.freeQuestion && s.actor === state.you.id));
}
const treatyNames={ally:'请求结盟 · 共同保护',joint:'联合指控 · 同投一人',vouch:'公开担保 · 不投此人',turn:'策反试探 · 劝人改投'};
function releaseButtons(t,me){
 if(state.weather?.key!=='renew'||!t.peer||t.status!=='sealed'||![t.peer,t.actor].includes(me))return '';
 if(t.answered)return ' · 维持原约';
 if(t.request===me)return ' · 解约候复';
 return (t.request?['yes','no']:['ask']).map(k=>'<button class="small" data-action="releasePact" data-id="'+t.id+'" data-answer="'+k+'">'+({yes:'同意解约',no:'维持原约',ask:'申请解约'})[k]+'</button>').join('');
}
function freeInquiry(){
 return state.weather?.key==='beacon'&&!state.council.speeches.some(s=>s.actor===state.you.id&&s.freeQuestion);
}
function treaties(){
 if(state.preset==='beginner')return '';
 if(state.phase!=='discussion')return '';
 const me=state.you?.id, can=person(me)?.alive&&!state.timerPausedAt;
 const pacts=state.council.pacts||[],f=currentForm(),kind=f.pactKind||'ally';
 const entries=pacts.map(x=>'<div class="parchment '+x.status+'"><b>'+esc(heroName(x.actor))+'</b>'+(x.peer?' 邀 '+esc(heroName(x.peer)):'')+' · '+treatyNames[x.kind].split(' · ')[0]+' · '+esc(heroName(x.target))+
 (can&&x.status==='pending'&&x.peer===me?'<div class="moves"><button class="ask" data-action="seal" data-id="'+esc(x.id)+'">应允</button><button class="ask" data-action="refuse" data-id="'+esc(x.id)+'">婉拒</button></div>':' <b>'+({sealed:'已立约',refused:'谢绝',pending:'待答复',released:'已解约'})[x.status]+'</b>')+releaseButtons(x,me)+'</div>').join('');
 const ids=alive().map(p=>p.id).filter(id=>id!==me);
 const form=can&&!state.council.cards?.some(x=>x.key==='block'&&!x.denied&&x.ids[0]===me)&&myTurns().length<(state.turnLimit||3)&&pacts.filter(x=>x.actor===me).length<(state.treatyLimit||1)?'<div class="pact-form"><select aria-label="提议" data-field="pactKind">'+Object.entries(treatyNames).map(([k,v])=>'<option value="'+k+'" '+(k===kind?'selected':'')+'>'+v+'</option>').join('')+'</select>'+
 (kind==='vouch'?'':'<select aria-label="邀请谁" data-field="pactPeer">'+optionList(ids,f.pactPeer,'邀请谁')+'</select>')+
 '<select aria-label="针对谁" data-field="pactTarget">'+optionList(ids,f.pactTarget,'针对谁')+'</select><button class="secondary" data-action="propose">公开提议</button></div><small>每次提议占一次发言。应允免费，首投可反悔，锁票后核对。</small>':'';
 return entries||form?'<section class="panel diplomacy"><div class="panel-head"><h2>合纵连横</h2><span class="tag">公开盟约</span></div>'+entries+(form?'<details class="accord" '+(f.pactPeer||f.pactTarget||f.pactKind||state.story?'open':'')+'><summary>提出盟约</summary>'+form+'</details>':'')+'</section>':'';
}
function readCouncil(text,seats,context,history=[],day=1){
 const parts=text.split(/[，,。；;！？!?]|但是|不过|改为/).map(s=>s.trim()).filter(Boolean);
 const details=parts.map(s=>({text:s,...parseClause(s,seats,context)}));
 const full=parseClause(text,seats,context);
 const last=details.at(-1);
 const shift=/改口|刚才.*错|收回|改为|但是|不过/.test(text);
 const d=shift&&last?.target&&last.intent?{...full,...last}:full;
 const refDay=day-(d.time==='昨日'?1:d.time==='前日'?2:0);
 const ref=history.find(h=>h.day===refDay)?.lines.findLast(s=>s.actor===d.target);
 if(ref&&d.time!=='本轮')d.reference='第'+refDay+'日公开发言（供对照） '+ref.text;
 if(shift)d.nuance='改口';
 return {...d,details};
}
function parseClause(text,seats,context){
 const alias={cao:'孟德|曹孟德|曹贼',liu:'玄德|刘皇叔',guan:'云长|关二爷|关公',zhang:'翼德',lv:'奉先|温侯',zhuge:'孔明|卧龙',sima:'仲达',diao:'貂蝉',zhao:'子龙',zhou:'公瑾|周郎',guo:'奉孝',sun:'仲谋',xun:'文若',jia:'文和',huang:'汉升',xiang:'孙夫人|香香'};
 const hits=seats.map(p=>[p.id,text.search(new RegExp([p.name,alias[p.heroId],p.seat+'号',p.seat+'席'].filter(Boolean).join('|')))]).filter(x=>x[1]>=0).sort((a,b)=>a[1]-b[1]).map(x=>x[0]);
 if(!hits.length&&/他|她|此人/.test(text)&&seats.some(p=>p.id===context))hits.push(context);
 const choices=[['defend',/我不是内应|我没动|为自己|我是盟军/],['protect',/相信|担保|支持|保住|好人|我保|无辜/],['rally',/号票|我投|首投|一起投|放逐/],['expose',/改票|变票/],['accuse',/怀疑|内应|可疑|勾结|一伙|互保|有鬼|质疑|狼/],['probe',/试探|怎么看|为何|为什么|说说|交代/]];
 const tags=choices.filter(([,re])=>re.test(text)).map(x=>x[0]);
 let intent=tags.includes('defend')?'defend':tags.length===1&&!/不信|不投|别投|不是|未必|不怀疑|不支持|反对|不觉得/.test(text)?tags[0]:'';
 let nuance='';
 if(/没说|没指控|没有说|不曾说|不认为|不觉得|并非/.test(text)){intent='probe';nuance='否认指控'}
 else if(/不怀疑/.test(text)){intent='';nuance='否认怀疑，立场待确认'}
 else if(/先别投|暂缓|先不投|别急着投|先听.{0,8}解释/.test(text)){intent='probe';nuance='暂缓放逐'}
 else if(/如果|假如|倘若/.test(text)&&hits.length===2){intent='probe';nuance='条件假设'}
 else if(/改票|变票/.test(text)&&/怎么|为何|为什么|理由|突然/.test(text)){intent='probe';nuance='追问票向'}
 else if(/昨天|昨日|前天|前日/.test(text)&&/查过|说过|不是说|说了/.test(text)){intent='probe';nuance='核对旧话'}
 return {intent,nuance,target:hits[0]||'',peer:intent==='accuse'&&hits.length===2?hits[1]:'',time:/昨日|昨天|昨晚/.test(text)?'昨日':/前天|前日/.test(text)?'前日':'本轮',evidence:/互保|保对方|互相支持/.test(text)?'相互支持':/票/.test(text)?'票向':/盟约|背约/.test(text)?'盟约':'口头判断',uncertain:!intent||hits.length>2||!hits.length&&intent!=='defend'};
}
function plainSpeech(f){
 const d=f.parsed,ids=alive().map(p=>p.id).filter(id=>id!==state.you.id);
 return '<details class="say-free" '+(d||f.words?'open':'')+'><summary>自由发言 · 本地识别</summary><input data-field="words" maxlength="120" placeholder="我怀疑曹操和司马懿是一伙的" value="'+esc(f.words)+'"><button data-action="parse-speech">识别发言</button>'+
 (d?'<p>'+d.details.map(c=>esc(c.text)+' → '+esc(c.nuance||intentions[c.intent]||'待核对')).join('<br>')+'</p>'+(d.reference?'<p>'+esc(d.reference)+'</p>':'')+'<p>'+(d.nuance?esc(d.nuance)+' · ':'')+'公开主意图 · '+d.time+' · '+d.evidence+' · '+(d.uncertain?'请手动指定意图和对象':'核对后再公开')+'</p><label>意图<select data-field="speechIntent"><option value="">请选择</option>'+Object.entries(intentions).map(([k,v])=>'<option value="'+k+'" '+(d.intent===k?'selected':'')+'>'+v+'</option>').join('')+'</select></label><label>对象<select data-field="speechFirst">'+optionList(ids,d.target)+'</select></label><label>关联质疑（可选）<select data-field="speechPeer">'+optionList(ids,d.peer,'不关联')+'</select></label><button class="primary" data-action="confirm-speech">确认公开原文与立场</button>':'')+'</details>';
}
function speakPanel() {
  if (state.phase !== 'discussion' || !state.you || !person(state.you.id)?.alive) return '';
  const turns = myTurns();
  if (turns.length >= (state.turnLimit||3)) return '<p class="notice">今日发言已用完，可在帐前议事回看各席回应。</p>';
  const f = currentForm();
  const intent = f.intent || 'accuse';
  const conflict = id => (state.pastCouncils || []).flatMap(h => h.conflicts).reverse().find(c => c.actor === id);
  const ids = alive().filter(p => p.id !== state.you.id &&
    (intent !== 'expose' || conflict(p.id)) &&
    (intent !== 'rally' || !activeDuel() || activeDuel().includes(p.id))).map(p => p.id);
  const target = intent === 'defend' ? state.you.id : f.speakTarget;
  const valid = intent === 'defend' || ids.includes(target);
  const used = turns.some(t => t.intent === intent && t.target === target);
  const hint = intent === 'expose' ? (!ids.length ? '暂无可核实的改票记录。' : conflict(target)?.fact || '选择改票武将，引用当日首投。')
    : intent === 'rally' ? '公开宣布首投意向，开票后可核对。' : '回应与主动发言共用当日次数。';
  return `<section class="panel statement"><div class="panel-head"><h2>我要发言</h2><span class="tag">今日余 ${(state.turnLimit||3)-turns.length} 次</span></div>
    ${plainSpeech(f)}<div class="statement-fields"><select data-field="intent" aria-label="发言方式">
    ${Object.entries(intentions).map(([key,label]) => `<option value="${key}" ${key === intent ? 'selected' : ''}>${label}</option>`).join('')}</select>
    ${intent === 'defend' ? '<span class="gold">为自己辩解</span>' : `<select data-field="speakTarget" aria-label="向谁发言">${optionList(ids,target,'选择武将')}</select>`}
    <button class="primary" data-action="speak" ${!valid || used || state.timerPausedAt ? 'disabled' : ''}>公开发言</button></div>
    <small class="muted">${used ? '你已作过相同表态。' : esc(hint)}</small></section>`;
}
function askButton(s) {
  if (!person(s?.actor)?.simulated) return '';
  if (!s?.target || state.phase !== 'discussion' || !state.smartBots || !state.auto || state.timerPausedAt || !person(state.you?.id)?.alive) return '';
  const turns = myTurns();
  if (turns.length>=(state.turnLimit||3)) return '';
  const actions = Object.entries(moves).filter(([k])=>!(s.replyTo && k==='ask') &&
    !turns.some(t=>t.actor===s.actor && (t.move||'ask')===k));
  if(!actions.length) return '';
  return `<div class="moves">${actions.map(([k,label])=>`<button class="ask" data-action="question" data-move="${k}" data-id="${esc(s.id)}" aria-label="${label} · ${esc(heroName(s.actor))}">${label}</button>`).join('')}<small>余 ${(state.turnLimit||3)-turns.length} 次</small></div>`;
}
function floorView() {
  const c = state.council;
  const list = c.speeches || [];
  const fixed = state.phase === 'defense' ? c.speaker : c.floor;
  if (fixed) return {actor:fixed, line:list.findLast(s => s.actor === fixed && (state.phase !== 'defense' || s.kind === 'defense'))};
  const elapsed = (state.timerPausedAt ?? Date.now() + serverOffset) - state.phaseStartedAt - (state.timerPausedMs || 0);
  const index = reducedMotion?.matches ? 0 : Math.min(list.length - 1, Math.floor(Math.max(0,elapsed)/7000));
  const line = list.find(s => s.id === pinnedSpeech) || list[index];
  return {actor:line?.actor, line};
}
const faceOrder=['cao','liu','zhuge','sima','guan','zhang','lv','diao','zhao','zhou','guo','sun','xiang','xun','huang','jia'];
function expression(id,angry){
 const index=faceOrder.indexOf(id);
 if(index<0||lite)return '<i class="speech-avatar hero-'+esc(id)+'"></i>';
 const row=['愤怒','冷笑','惊讶'].indexOf(angry);
 if(row>=0)return '<i class="mood-face" role="img" aria-label="'+angry+'" style="background-image:var(--pose'+Math.floor(index/4)+');background-position:'+((index%4)*100/3)+'% '+(row*50)+'%"></i>';
 return '<i class="face-cut" style="background-image:var(--faces'+Math.floor(index/4)+');background-position:'+((index%4)*100/3)+'% '+(angry?0:100)+'%"></i>';
}
function spotlight({actor,line}){
 if(!actor||!line||lite)return '';
 const origin=state.council.speeches.find(l=>l.id===(line.topic||line.respondsTo||line.replyTo));
 const opponent=origin?.actor===actor?state.council.speeches.find(l=>l.id===line.respondsTo)?.actor:origin?.actor||line.target;
 const pair=person(opponent)&&opponent!==actor&&(origin||line.citation||line.intent==='pact'||line.intent==='accuse'||line.intent==='interrogate');
 const fierce=line.feeling==='愤怒'||line.feeling==='警惕'||['joint','press','accuse','counter','doubt','expose','rally'].includes(line.position||line.citation?.mode||line.move||line.intent)||/质疑|可疑|敢|怀疑/.test(line.text);
 const side=(id,hot)=>'<div>'+expression(person(id).heroId,id===actor?({愤怒:'愤怒',得意:'冷笑',慌乱:'惊讶'}[line.feeling]||(line.intent==='stratagem'?'冷笑':hot)):fierce?'惊讶':hot)+'<b>'+esc(heroName(id))+'</b></div>';
 const evidence=line.citation?.quote||origin?.citation?.quote;
 const called=origin&&line.respondsTo;
 const excerpt=called?line.text:(origin||line).text;
 const proof=evidence||((called||line.topic)&&origin?.text!==excerpt?origin?.text:null);
 return '<div class="face-off'+(fierce?' heated':'')+(pair?' crossed':'')+'">'+side(actor,fierce)+'<div><small>'+(line.feeling?esc(line.feeling)+' · ':'')+(line.topic?'舌战 · 第 '+line.round+' 轮':line.citation?'帐前对质':pair?'两席交锋':'主将陈词')+'</small><p>'+esc(excerpt.slice(0,120))+'</p>'+(proof?'<small class="proof-strip">原话 · '+esc(proof.slice(0,80))+'</small>':'')+'</div>'+(pair?side(opponent,!fierce):'')+'</div>';
}
function floorText({actor, line}) {
  const p = person(actor);
  const title = state.phase === 'defense' ? '平票自辩' : line?.askedBy ? '回应' + heroName(line.askedBy) + ' · ' + (moves[line.move]||'追问') : '帐前发言';
  const message = line ? line.text : p ? '请通过语音发言，众将暂听。' : '各席可自由发言，逐一核对昨夜的线索。';
  const list = state.council.speeches || [];
  const browse = state.phase === 'discussion' && !state.council.floor && list.length > 1;
  return `<span class="floor-label">${p ? p.seat + ' 号席 · ' + esc(title) : '第 ' + state.day + ' 日 · ' + alive().length + ' 人在席'}</span>
    <strong>${p ? esc(heroName(actor)) : '自由军议'}</strong>
    <p>${esc(message)}</p>
    <div class="floor-tools">${browse ? `<button data-action="speech-prev" aria-label="上一条发言">‹</button><small>${list.indexOf(line)+1} / ${list.length}</small><button data-action="speech-next" aria-label="下一条发言">›</button>` : ''}${askButton(line)}</div>`;
}
function movingPortrait(id,seat){
 if(reducedMotion.matches||!faceOrder.includes(id))return '';
 const cloth={zhuge:'#9bbdb6',cao:'#792e28',lv:'#cb3421',diao:'#d38394',guan:'#285745',zhang:'#423423',liu:'#76865b',sima:'#48648a',sun:'#583668',huang:'#be8733',xiang:'#d43a2a',jia:'#705684',xun:'#6aada3',zhao:'#6e95b2',zhou:'#c73724',guo:'#6a7c9c'}[id];
 return '<span class="bust" aria-hidden="true" style="--delay:-'+seat*.62+'s;--silk:'+cloth+'"><i></i>'+expression(id,true)+'<svg viewBox="0 0 100 100" preserveAspectRatio="none"><path fill="var(--silk)" d="M0 50 Q15 58 31 83 L54 100H0Z"/><path fill="none" stroke="#ecc37e" stroke-width=".8" d="M0 54 Q15 61 28 86 M0 57 Q11 61 23 86"/></svg><em></em></span>';
}
function councilTable() {
  const view = floorView();
  const mine=state.players.findIndex(p=>p.id===state.you?.id);
  const seats = Array.from({length:8},(_,i)=>state.players[mine<0?i:(i+mine+3)%8]).map(p => {
    const h = getHero(p.heroId), me = p.id === state.you?.id;
    const note = notesVisible && NOTE_META[notes.get(p.id)];
    const duel = activeDuel();
    const contender = duel && duel.includes(p.id);
    const called = view.actor === p.id;
    const badge = !p.alive ? (p.faction === 'spy' ? '内应' : '盟军') + ' · 出局'
      : contender ? (p.id === duel[0] ? '挑战者' : '应战者') : state.council.doubleVoter === p.id ? '挟令 ×2' : '';
    const canMark = !isHost() && !me && (notesVisible || !notes.size);
    return `<article class="hero-card ring-seat ${me?'self':''} ${called?'speaking':''} ${view.line?.target===p.id?'mentioned':''} ${!p.alive?'dead':''} ${contender?'duel-candidate':duel?'duel-dim':''}" data-seat-id="${p.id}">
      <button class="seat-face speech-avatar hero-${h.id} ${me?myFrame(h.name):''}" data-action="point" data-id="${p.id}" aria-label="点选${h.name}">${p.alive?movingPortrait(h.id,p.seat):''}</button>
      <span class="seat-no">${p.seat}${me?' · 你':''}</span>
      ${badge ? `<small class="seat-badge">${badge}</small>` : ''}
      <div class="seat-caption"><b>${h.name}</b>${canMark ? `<button class="note-btn ${note?.cls||''}" data-action="cycle-note" data-id="${p.id}" aria-label="${h.name}私密笔记，${note?.label||'添加标记'}">${note?.label||'＋'}</button>` : ''}</div>
      <span class="seat-user" title="${esc(p.name)}">${esc(p.name)}</span>
    </article>`;
  }).join('');
  return `<div class="war-table"><div class="map-disc" aria-hidden="true"><i></i><svg class="contours" viewBox="0 0 540 380" preserveAspectRatio="none"><path d="M-5 265 Q115 181 183 230 T325 159 T550 103" stroke="#74a6ae" stroke-width="13"/><path d="M-5 264 Q115 180 183 229 T325 158 T550 102" stroke="#b5d9cc" stroke-width="2"/><path stroke="#e1c887" stroke-dasharray="5 9" d="M96 101 L275 60 433 255 199 320Z"/><g fill="#b55335" stroke="#ffda97"><circle cx="96" cy="101" r="6"/><circle cx="433" cy="255" r="6"/></g></svg></div>${seats}
    <div class="floor" data-line="${view.line?.id || ''}">${floorText(view)}</div></div><div id="portraits">${spotlight(view)}</div>`;
}
function councilTools() {
  if (!inCouncil()) return '';
  const chair = state.phase === 'discussion' && (isHost() || isOwner() && !state.practice);
  return `${chair ? `<label class="floor-pick">点将<select aria-label="指定发言人" data-field="floor" ${state.timerPausedAt ? 'disabled' : ''}>${optionList(alive().map(p=>p.id),state.council.floor,'自由军议')}</select></label>` : ''}
    <button class="secondary small" data-action="lite">${lite?'恢复演出':'精简演出'}</button><button class="secondary small" data-action="switch-board">${gridMode ? '返回围桌' : '席位详情'}</button>`;
}
// Only the active quote and its portrait change on a timer. Do not rebuild action forms.
function followFloor() {
  const el = $('.war-table .floor');
  if (!el || !inCouncil() || el.matches(':focus-within')) return;
  const view = floorView();
  if (el.dataset.line === (view.line?.id || '')) return;
  if(view.line&&!document.hidden&&!state.timerPausedAt&&state.options?.effects!=='off')sfx.play('speaker');
  el.dataset.line = view.line?.id || '';
  el.innerHTML = floorText(view);
  const stage=$('#portraits');if(stage)stage.innerHTML=spotlight(view);
  for (const card of document.querySelectorAll('.ring-seat')) card.classList.toggle('speaking',card.dataset.seatId === view.actor);
}
function councilArchive(day) {
  const record = state.pastCouncils?.find(h => h.day === day);
  const lines = record?.lines || (state.phase === 'ended' && state.day === day ? state.council?.speeches : []);
  if (!lines?.length) return '';
  return `<details class="honors"><summary>第 ${day} 日发言 · ${lines.length} 条</summary>
    ${(record?.conflicts || []).map(c => `<p class="notice">${esc(c.fact)}</p>`).join('')}
    ${lines.map(s => `<p><b class="gold">${esc(heroName(s.actor))}</b>　${esc(s.text)}</p>`).join('')}</details>`;
}
let ledgerTab='public',ledgerFocus='',bookCache=new Map();
function closeBook(){
  const book=$('#intel-book');
  if(book?.open)book.close();
  if($('#book-content'))$('#book-content').innerHTML='';
  ledgerTab='public';ledgerFocus='';
}
function savedLines(change){
  const key='miyi.favorites.'+state.dealId+'.'+state.you.id;
  let list=bookCache.get(key);
  if(!list){
    try{list=JSON.parse(window.sessionStorage?.getItem(key)||'[]');}catch{}
    if(!Array.isArray(list))list=[];
  }
  const ids=new Set(list);
  if(change){
    if(ids.has(change))ids.delete(change);else ids.add(change);
    bookCache.set(key,[...ids]);
    try{window.sessionStorage?.setItem(key,JSON.stringify([...ids]));}catch{}
  }
  return ids;
}
function citeButton(kind,id,day,actor){
  if(!state.you || state.phase!=='discussion' || state.timerPausedAt || !person(state.you.id)?.alive || !person(actor)?.alive || actor===state.you.id || myTurns().length>=(state.turnLimit||3))return '';
  return '<button class="pin-line cite-open" data-action="cite-open" data-kind="'+kind+'" data-id="'+esc(id)+'" data-day="'+day+'" data-actor="'+esc(actor)+'">引用对质</button>';
}
function pinButton(s){
  if(!s.id)return '';
  const on=savedLines().has(s.id);
  return '<button class="pin-line" data-action="book-pin" data-id="'+esc(s.id)+'" aria-pressed="'+on+'">'+(s.intent==='stratagem'?(on?'★ 已标待核':'☆ 标为待核'):(on?'★ 已收藏':'☆ 收藏'))+'</button>'+citeButton('speech',s.id,s.day,s.actor);
}
function bookLines(){
  const unique=new Map();
  for(const s of [...(state.pastCouncils||[]).flatMap(d=>d.lines),...(state.council?.speeches||[])])if(s.id)unique.set(s.id,s);
  return [...unique.values()];
}
function promiseState(order){
  const v=state.voteHistory.find(v=>v.day===order.day);
  if(!['vote','abstain'].includes(order.kind)){
    const verdict=state.recap?.verdicts.find(d=>d.actor===order.actor && d.day===order.day);
    return verdict ? verdict.match?'属实':'不符':'终局核实';
  }
  if(!v)return '待开票';
  if(v.forced?.includes(order.actor) || (v.duel && order.target && !v.duel.includes(order.target)))return '免评';
  if(v.cards?.some(x=>x.actor===order.actor&&x.key==='feint'))return '锦囊免评';
  if(v.fog||v.ballots.some(b=>b.voter===order.actor&&b.masked))return '暂未揭晓';
  return v.ballots.find(b=>b.voter===order.actor)?.originalTarget===order.target?'履约':'改投';
}
function relations(focus){
  const lines=bookLines(),links=[];
  for(const s of lines){
    if(s.actor===s.target || !s.target)continue;
    const stance={confront:({accept:'援护',why:'追问',counter:'质疑',accuse:'质疑'})[s.citation?.mode],protect:'援护',accuse:'质疑',expose:'质疑',rally:'拉票',probe:'试探'}[s.intent]||'提及';
    links.push([s.actor,s.target,stance,s.day]);
    if(s.askedBy)links.push([s.askedBy,s.actor,s.move==='support'?'援护':s.move==='doubt'?'质疑':'追问',s.day]);
  }
  for(const v of state.voteHistory)for(const round of [v,v.revote].filter(Boolean))
    for(const b of round.ballots)if(b.finalTarget && b.voter!==b.finalTarget)links.push([b.voter,b.finalTarget,round===v?'首投':'加投',v.day]);
  for(const d of state.declarations)if(d.target && ['spy','ally'].includes(d.kind))links.push([d.actor,d.target,d.kind==='spy'?'质疑':'援护',d.day]);
  const related=links.filter(([a,b])=>a===focus||b===focus);
  const nodes=state.players.map((p,i)=>{
    const angle=i*Math.PI/4-Math.PI/2;
    return {id:p.id,x:170+126*Math.cos(angle),y:137+110*Math.sin(angle)};
  });
  const point=id=>nodes.find(n=>n.id===id);
  const edges=related.map(([a,b,kind])=>{
    const u=point(a),v=point(b);
    return '<line x1="'+u.x+'" y1="'+u.y+'" x2="'+v.x+'" y2="'+v.y+'" stroke="'+(kind==='援护'?'#86d7b0':['提及','追问','试探'].includes(kind)?'#c9ad76':'#ef8c77')+'" stroke-width="2"/>';
  }).join('');
  const dots=nodes.map(p=>'<g><rect x="'+(p.x-29)+'" y="'+(p.y-15)+'" width="58" height="30" rx="8" fill="'+(p.id===focus?'#754828':'#22272c')+'" stroke="#b79a68"/><text x="'+p.x+'" y="'+(p.y+5)+'" fill="#ffebc8" text-anchor="middle" font-size="14">'+esc(heroName(p.id))+'</text></g>').join('');
  return '<div class="links-view"><svg viewBox="0 0 340 275" aria-label="选中武将的公开关系">'+edges+dots+'</svg><div><small>青 · 援护　朱 · 投票或质疑　金 · 交谈</small>'+
    (related.map(([a,b,kind,d])=>'<p>第 '+d+' 日　'+esc(heroName(a))+' → '+esc(heroName(b))+' · '+kind+'</p>').join('')||'<p>暂无相关记录</p>')+'</div></div>';
}
function bookBody(){
  const tabs={public:'公议',links:'关系',saved:'收藏',secret:'私记'};
  const nav=Object.entries(tabs).map(([k,v])=>'<button data-action="book-tab" data-id="'+k+'" aria-pressed="'+(ledgerTab===k)+'">'+v+'</button>').join('');
  const roster=state.players.map(p=>'<button data-action="book-focus" data-id="'+p.id+'" aria-pressed="'+(ledgerFocus===p.id)+'"><i class="speech-avatar hero-'+p.heroId+'"></i>'+esc(heroName(p.id))+'</button>').join('');
  const names=id=>id?esc(heroName(id)):'弃票';
  const rows=bookLines(), stars=savedLines();
  const speech=s=>'<p class="fact"><b>第 '+s.day+' 日 · '+names(s.actor)+'</b> '+pinButton(s)+'<br>'+esc(s.text)+'</p>';
  let body='';
  if(ledgerTab==='links')body=relations(ledgerFocus);
  else if(ledgerTab==='secret'){
    body='<p class="tiny muted">标记仅供自己参考，重复点选可清除。切到后台自动收起。</p><div class="private-grades">'+state.players.filter(p=>p.id!==state.you.id).map(p=>'<div><b>'+names(p.id)+'</b>'+
      ['danger','suspect','unclear','trust','checked'].map(k=>'<button data-action="book-grade" data-id="'+p.id+'" data-grade="'+k+'" aria-pressed="'+(notes.get(p.id)===k)+'">'+NOTE_META[k].label+'</button>').join('')+'</div>').join('')+'</div><h3>我的密报</h3>'+(messages(state.you)||'<p>尚无密报</p>');
  }else if(ledgerTab==='saved')body=rows.filter(s=>stars.has(s.id)).map(speech).join('')||'<p>在「帐前议事」点 ☆ 收藏，再到这里对照。</p>';
  else {
    const id=ledgerFocus;
    const orders=state.declarations.filter(d=>d.actor===id).map(d=>'<p class="fact">第 '+d.day+' 日 · '+esc(orderWords(d))+'　<b>'+promiseState(d)+'</b>'+citeButton('order',id,d.day,id)+'</p>').join('');
    const votes=state.voteHistory.flatMap(v=>[v,v.revote].filter(Boolean).map(round=>{
      const ballot=round.ballots.find(b=>b.voter===id);
      const voters=round.ballots.filter(b=>b.finalTarget===id).map(b=>names(b.voter));
      return '<p class="fact">第 '+v.day+' 日 · '+(round===v?'首投':'加投')+' → '+(ballot?.masked||v.fog&&round===v?'暂隐':ballot?names(ballot.finalTarget):'未在场')+(ballot&&!ballot.masked?citeButton(round===v?'first':'runoff',id,v.day,id):'')+'<br><small>投给此席　'+(voters.join('、')||'无人')+'</small></p>';
    })).join('');
    body='<h3>'+names(id)+' · 军令状与票向</h3>'+(orders+votes||'<p>等待立状或开票</p>')+'<h3>相关发言</h3>'+(rows.filter(s=>s.actor===id||s.target===id).map(speech).join('')||'<p>暂无记录</p>');
  }
  return '<nav>'+nav+'</nav>'+(['links','public'].includes(ledgerTab)?'<div class="book-roster">'+roster+'</div>':'')+body;
}
function openBook(){
  if(!state?.you||isHost()||!state.dealId||['reading','ended'].includes(state.phase))return;
  if(!person(ledgerFocus))ledgerFocus=state.you.id;
  const dialog=$('#intel-book'),pos=dialog.scrollTop;
  $('#book-content').innerHTML=bookBody();
  if(!dialog.open)dialog.showModal();
  dialog.scrollTop=pos;
}
function handleBook(type,d){
  if(type==='book-close')return closeBook();
  if(type==='book-pin'){
    savedLines(d.id);renderGame();if(!$('#intel-book').open)return;
  }
  if(type==='book-focus')ledgerFocus=d.id;
  if(type==='book-tab'){
    ledgerTab=d.id;
    if(d.id==='links' && !state.voteHistory.length && !bookLines().some(s=>s.actor===ledgerFocus||s.target===ledgerFocus))
      ledgerFocus=bookLines().find(s=>s.target && s.target!==s.actor)?.actor || ledgerFocus;
  }
  if(type==='book-grade'){
    if(notes.get(d.id)===d.grade)notes.delete(d.id);else notes.set(d.id,d.grade);
    notesVisible=false;saveNotes();renderGame();
  }
  openBook();
}
$('#intel-book')?.addEventListener('cancel',closeBook);
function forum(s,list){
  if(s.topic){
    const root=list.find(l=>l.id===s.topic);
    return '<small class="debate-link">第 '+s.round+' 轮 · 论'+esc(heroName(root?.actor))+'所言「'+esc(root?.text.slice(0,28))+'…」</small>';
  }
  if(state.phase!=='discussion'||!person(state.you?.id)?.alive||s.actor===state.you.id||!person(s.actor)?.alive||myTurns().length>=(state.turnLimit||3))return '';
  const prior=list.filter(l=>l.topic===s.id&&l.intent==='debate');
  if(prior.length>=3)return '<small>三轮已毕</small>';
  return '<div class="moves"><small>舌战 · '+(prior.length+1)+'</small>'+Object.entries({back:'声援',press:'逼问票向',audit:'请人核票',proof:'要求举证',bond:'请求担保',withdraw:'撤回支持',silent:'暂不表态'}).filter(([k])=>!prior.some(l=>l.actor===state.you.id&&l.position===k)).map(([k,label])=>'<button class="ask" data-action="debate" data-id="'+esc(s.id)+'" data-move="'+k+'">'+label+'</button>').join('')+'</div>';
}
function speechesPanel() {
  const list = state.council?.speeches;
  if (!list?.length || !['discussion','defense','voting','revote'].includes(state.phase)) return '';
  const items = list.map(s => {
    const p = person(s.actor);
    const h = getHero(p?.heroId);
    const kindLabel = s.kind === 'defense' ? '平票自辩' : '帐前议事';
    return `<article class="speech-item${s.kind === 'defense' ? ' defense-speech' : ''}">
      <div class="speech-avatar hero-${esc(h?.id || 'lv')}" aria-hidden="true"></div>
      <div><div class="speech-meta"><b>${esc(h?.name || p?.name || '未知席位')}</b><small>${p?.seat || '?'} 号席 · ${esc(p?.name || '')}</small><span class="tag ${s.kind === 'defense' ? 'active' : ''}">${kindLabel}</span></div>
      <p class="speech-bubble">「${esc(s.text)}」</p>${forum(s,list)}${state.you && !isHost()?pinButton(s):''}${s.askedBy ? `<small>回应${esc(heroName(s.askedBy))} · ${moves[s.move]||"追问"}</small>${askButton(s)}` : askButton(s)}</div></article>`;
  }).join('');
  const past = (state.pastCouncils || []).map(h => councilArchive(h.day)).join('');
  return `<section class="panel speeches" aria-label="帐前议事发言"><div class="panel-head"><h2>帐前议事</h2><span class="tag ai-badge">今日 ${list.length} 条</span></div><div class="speech-list">${items}</div>${past}</section>`;
}
function coachBanner() {
  if (state?.training && state.phase === 'lobby' && state.smartBots) return '';
  if (guideOff || !state) return '';
  const {phase} = state;
  const tips = {
    lobby: isHost() ? '补足或等待八席全部准备后，点击右侧「发放身份」开局。' : '点击「我已准备」即可发牌；若要调整 AI 难度，可在大厅切换演示席策略。',
    reading: isHost() ? '等各位玩家私下看完密令后，点击「开始首夜」进入第 1 夜。' : '轻触火漆密函查看你的武将与阵营；记清后点击「我已读完，收起密令」。',
    night: isHost() ? '等待全员确认个人行动且团队选择就绪后，结算夜间进入白天。' : '先拆封密函确认今晚个人行动（夜间将可选发动技能）；若有团队选择也请在密函内完成。',
    discussion: state.smartBots && state.auto ? '查看发言栏今日剩余次数。先追问依据，再问他想投谁。质疑或支持也会影响旁人的判断。' : '结合昨夜出局和军令状寻找内应。曹操和吕布可以在军议时发动技能。',
    voting: '在「你的行动」中提交你的放逐票或弃票，锁票前随时可改票。',
    revote: '加投仅限投给指定候选人或弃票，曹操双票与貂蝉离间不再触发。',
    diaochan: '首投已锁定，正在等待貂蝉决定是否发动「离间」减票。',
    defense: '最高票并列，请按座次听取并列者自辩，随后进入全桌加投。',
    rescue: '唯一放逐人选已定，正在等待刘备决定是否发动「共患难」替死。',
    day_result: '核对下方军议票簿与离间/替死结果，随后自动或由主持人开启下一夜。',
    ended: '点击上方「关键转折」或日期按钮逐日复盘全桌行动与军令状核对，看完可原席重开。'
  };
  const tip = tips[phase];
  if (!tip) return '';
  return `<div class="coach-bar" role="note"><div><b>本步提示</b>${tip}</div><button type="button" class="secondary small" data-action="hide-guide">不再提示</button></div>`;
}
function ordersPanel() {
  if (!hasOrders() || state.phase === 'ended' || ['lobby','reading','night'].includes(state.phase)) return '';
  const all = state.declarations;
  if (!all.length && state.phase !== 'discussion') return '';
  const content = [...all].reverse().map(d => orderRow(d, false)).join('');
  const hint = isHost() && !hostReveal ? '打开私密视图可代操作。' : '';
  return `<section class="panel orders" aria-label="公开军令状"><div class="panel-head"><h2>军令状</h2><span class="tag active">全桌公开 · ${all.length} / 8</span></div>
    ${content || `<p class="tiny muted">军议中可以判断他人的阵营、昨夜行动，或承诺首投。每人每局一次，终局揭晓。${hint}</p>`}</section>`;
}
function actorActions(a, p, h) {
  if (state.phase === 'intrigue' && state.inquiry.targets.includes(a.id)) {
    if (a.suspicion) return '<p>密选已提交，等候结果。</p>';
    return '<h3>反间 · 你怀疑谁？</h3>' + targetFields('other',currentForm()) + '<button class="primary" data-action="suspect">提交密选</button>';
  }
  if (['bequest','balance'].includes(state.phase) && h.timing === state.phase) {
    return skillInfo(h,false) + targetFields(h.type,currentForm()).replace('第一名目标','查验对象').replace('第二名目标','收信人') +
      '<div class="button-row"><button class="primary" data-action="use-skill">发动' + h.skill + '</button><button class="secondary" data-action="skip-skill">跳过</button></div>';
  }
  if (!p.alive) return '<div class="waiting">已出局，请在遗言后静观战局。</div>';
  const f = currentForm();
  if (state.phase === 'reading') return `${skillInfo(h, false)}<p class="tiny muted">读牌不限时，${state.auto ? '所有人确认后自动开启第一夜。' : '等主持人开启第一夜。'}</p>`;
  if (state.phase === 'night') return nightActions(a, h, f);
  if (state.phase === 'discussion') {
    const daytime = h.timing === 'night' ? '<div class="notice">天已亮。私密情报可在密令中查看，请通过语音参与军议。</div>'
      : skillInfo(h, a.skillUsed) + (h.timing === 'discussion' && !a.skillUsed
      ? `${targetFields(h.type, f)}<button class="primary" data-action="use-skill">公开发动「${h.skill}」</button>`
      : '<div class="notice">轮到你时，谈谈昨夜的线索和你怀疑的人。</div>');
    return (state.council.pin===p.id?pinBallot(p,a,f):'')+(isHost()||h.timing==='night'?daytime:'<details class="field-skill" '+(h.timing==='discussion'&&!a.skillUsed?'open':'')+'><summary>'+h.skill+' · '+(a.skillUsed?'已用':h.timing==='discussion'?'现在可用':'技能说明')+'</summary>'+daytime+'</details>') + orderForm(a, f);
  }
  if (voting()) {
    const runoff = state.phase === 'revote';
    if(!runoff&&state.council.pin===p.id)return pinBallot(p,a,f);
    const ids = runoff ? state.council.tied : state.council.duel || alive().map(p => p.id);
    return `<h3>${runoff ? (state.lastVote?.balance ? '制衡加投' : '平票加投') : '写下你的放逐票'}</h3><p class="tiny muted">${runoff ? '只能投给候选者，每人一票。再次平票则无人出局。' : state.council.duel ? '搦战生效，只能选择两名候选人。' : '可以投给任何存活者，包括自己。'}可弃票，锁票前可以修改。</p>
      ${ballotPicker(ids,f,a)}<label class="field"><span>投票目标</span><select data-field="voteTarget">${optionList(ids, f.voteTarget, '弃票')}</select></label>
      <button class="primary wide" data-action="submit-vote">${p.voted ? '修改选票' : '提交选票'}</button>${p.voted ? `<div class="submit-status">✓ 当前选票为 ${esc(label(a.vote))}</div>` : ''}`;
  }
  if (['rescue', 'diaochan'].includes(state.phase) && h.timing === state.phase && !a.skillUsed) {
    const saving = h.id === 'liu';
    return `<h3>${saving ? '共患难 · 是否替死' : '离间 · 选票已锁定'}</h3>
      ${saving ? `<div class="notice">${esc(label(state.lastVote.candidate))} 即将被放逐，阵营尚未公开。</div>` : ''}
      <p class="skill-description">${esc(h.text)}</p>${skillTutor(h)}${targetFields(h.type, f)}
      <div class="button-row"><button class="primary" data-action="use-skill">${saving ? '代其出局' : '发动离间'}</button><button class="secondary" data-action="skip-skill">跳过并保留技能</button></div>`;
  }
  return '';
}
function actionPanel() {
  if (['lobby', 'ended'].includes(state.phase) || (state.auto && state.timerPausedAt != null)) return '';
  if (isHost() && !hostReveal) return '';
  const prefix = isHost() ? `<label class="field"><span>选择要代操作的席位</span><select id="actor-select">${optionList(state.players.map(p => p.id), actorId, '选择一名武将')}</select></label>` : '';
  const a = actor(), p = person(a?.id), h = getHero(a?.heroId);
  const hidden = !isHost() && state.phase === 'night' && !secretReveal;
  const body = hidden || !a ? '' : kitPanel(a,p)+actorActions(a, p, h);
  if (!prefix && !body) return '';
  return `<section class="panel" id="action-panel"><div class="panel-head"><h2>${isHost() ? '主持人代操作' : '你的行动'}</h2>${p ? `<span class="tag">${p.seat} 号席 · ${h.name}</span>` : ''}</div>
    ${prefix}${body}${isHost() && a ? messages(a) : ''}</section>`;
}
function board() {
  const lobby = state.phase === 'lobby';
  const pair = activeDuel();
  return Array.from({length: 8}, (_, index) => {
    const p = state.players[index];
    const number = String(index + 1).padStart(2,'0');
    if (!p) return `<div class="hero-card empty"><span class="seat">席位 ${number}</span><div class="empty-avatar">待</div><span class="tiny">静候群雄</span></div>`;
    const h = getHero(p.heroId), me = state.you?.id === p.id;
    const reveal = !p.alive || state.phase === 'ended' || hostReveal;
    const used = p.skillUsed && (h?.timing !== 'night' || hostReveal);
    const speaker = state.council?.speaker === p.id;
    const doubled = state.council?.doubleVoter === p.id && ['discussion','voting','diaochan'].includes(state.phase);
    const role = pair && (pair[0] === p.id ? '挑战者' : pair[1] === p.id ? '应战者' : '');
    const focus = !pair ? '' : role ? 'duel-candidate' : 'duel-dim';
    const status = lobby ? (p.ready ? '已准备' : '未准备') : state.auto && state.phase === 'reading' ? (p.readCard ? '已读' : '看牌中') : !p.alive ? '已出局' : speaker ? '自辩中'
      : state.phase === 'night' ? (p.ready ? '已确认' : '待行动') : voting() ? (p.voted ? '已投票' : '待投票') : '在席';
    const badge = reveal && p.faction ? `<span class="tag ${p.faction}">${p.faction === 'ally' ? '盟军' : '内应'}</span>` : '<span class="tag">身份未明</span>';
    const artClass = h ? `has-art hero-${h.id}${h.id === 'lv' ? ' lv-card' : ''}` : '';
    const canNote = !isHost() && !lobby && state.phase !== 'ended' && !me;
    const noteVal = canNote && notesVisible ? (notes.get(p.id) || '') : '';
    const noteInfo = NOTE_META[noteVal];
    const noteBar = canNote && (notesVisible || !notes.size) ? `<div class="note-row"><span class="note-hint">私密笔记</span><button type="button" class="note-btn ${noteInfo ? noteInfo.cls : ''}" data-action="cycle-note" data-id="${p.id}">${noteInfo ? noteInfo.label : '+ 标记'}</button></div>` : '';
    return `<article class="hero-card ${!p.alive ? 'dead' : ''} ${me ? 'self' : ''} ${speaker ? 'speaking' : ''} ${doubled ? 'double-active' : ''} ${focus} ${artClass} ${markedNight(p.id)?'night-mark':''}" data-seat-id="${p.id}" style="--order:${p.seat};--hero-color:${h?.color || '#b7aa88'}">
      <span class="seat">${number} / ${role || (p.simulated ? 'DEMO' : 'SEAT')}</span><span class="card-status ${lobby && !p.ready ? 'pending' : ''}">${status}</span>
      ${canPoint(p)?'<button class="point-grid" data-action="point" data-id="'+p.id+'">点选</button>':''}<div class="glyph" aria-hidden="true">${h ? '' : '将'}</div><h3 class="hero-name">${h?.name || '待亮将'}${doubled ? '<span class="double-badge">挟令 ×2</span>' : ''}</h3>
      <div class="player-name">${esc(p.name)}${me ? '<span class="own-indicator">· 你</span>' : ''}</div>
      <div class="hero-bottom">${lobby ? `<span class="hero-skill">${p.simulated ? '演示席' : p.id === state.ownerId ? '房主' : '玩家席'}</span>${canInvite() && !me ? `<button class="text-button tiny" data-action="kick" data-id="${p.id}">移出席位</button>` : ''}` : `<span class="hero-skill">${h.skill}${used ? ' · 已用' : ''}</span>${badge}`}</div>${noteBar}</article>`;
  }).join('');
}
function hostDetails() {
  if (!hostReveal) return '';
  const {details, night, votes} = state.host;
  const rows = details.map(d => `<div class="host-data-row"><span>${esc(label(d.id))}</span><span>${d.faction === 'ally' ? '盟军' : '内应'}${d.skillUsed ? ' / 技能已用' : ''}</span></div>`).join('');
  let plans = '';
  if (state.phase === 'night') {
    plans = `<div class="notice">${night.attack ? `暗杀 ${esc(label(night.attack.target))}<br>执行者为 ${esc(label(night.attack.executor))}` : '请内应选定目标和执行者。'}</div>`;
    plans += Object.entries(night.skills).map(([id,s]) => `<div class="host-data-row"><span>${esc(person(id).name)} · ${getHero(person(id).heroId).skill}</span><span>${s.targets.map(id => esc(person(id).name)).join('、')}</span></div>`).join('');
  } else if (voting()) {
    plans = Object.entries(votes).map(([id,t]) => `<div class="host-data-row"><span>${esc(person(id).name)}</span><span>${esc(label(t))}</span></div>`).join('');
  }
  return `<div class="host-data">${rows}</div>${plans ? `<div class="host-data">${plans}</div>` : ''}`;
}
function outstanding() {
  return alive().filter(p => voting() ? !p.voted : !p.ready);
}
function hostPanel() {
  const {phase, council, players, host, duration} = state;
  const lobby = phase === 'lobby', night = phase === 'night', ended = phase === 'ended';
  const needTeam = night && !host.night.attack;
  const missing = outstanding(), total = lobby ? 8 : alive().length, done = alive().length - missing.length;
  const moreSpeakers = phase === 'defense' && council.speaker !== council.tied.at(-1);
  const nextLabels = {reading:'开始首夜 · 45 秒', night:'结算夜间行动', discussion:'结束军议，开启投票',
    voting:'锁定首投并结算', defense:moreSpeakers ? '请下一位自辩' : '开启平票加投', revote:'锁定加投并结算', day_result:'进入下一夜'};
  let progress = '';
  if (lobby || night || voting()) {
    progress = `<div class="progress-line"><span>${lobby ? '准备就绪' : night ? '个人行动' : '已交选票'}</span><span class="status-count">${done} / ${total}</span></div>
      <div class="progress"><div style="width:${total ? done / total * 100 : 0}%"></div></div>
      ${missing.length ? `<p class="tiny muted">等待 ${missing.map(p => esc(p.name)).join('、')}</p>` : ''}
      ${night ? `<div class="progress-line team ${needTeam ? 'pending' : ''}"><span>团队选择</span><span>${needTeam ? '待确认 · 暂不可结算' : '已确认'}</span></div>` : ''}`;
  }
  let controls = '';
  if (lobby) controls = `<button class="primary" data-action="start" ${done < 8 ? 'disabled' : ''}>发放身份</button>${players.length < 8 ? '<button class="secondary span-all" data-action="fill-demo">补足演示席位</button>' : ''}`;
  else if (ended) controls = '<button class="primary" data-action="reset">保留席位，再开一局</button>';
  else if (nextLabels[phase]) controls = `<button class="primary" data-action="next" ${needTeam ? 'disabled' : ''}>${nextLabels[phase]} →</button>`;
  else if (['intrigue','balance','bequest'].includes(phase)) controls = '<button class="secondary" data-action="skip-skill">结束技能窗口</button>';
  else if (phase === 'diaochan' || phase === 'rescue') controls = `<button class="primary" data-action="skip-skill">跳过${phase === 'diaochan' ? '离间' : '共患难'}窗口 →</button>`;
  if ((night || voting()) && alive().some(p => p.simulated)) controls += '<button class="secondary span-all" data-action="demo-auto">自动填入演示席位</button>';
  if (hasOrders() && phase === 'discussion') {
    const available = alive().filter(p => p.simulated && !state.declarations.some(d => d.actor === p.id));
    if (available.length) controls += `<button class="secondary span-all" data-action="demo-declare">演示席立状 · ${Math.min(2,available.length)} 人</button>`;
  }
  if (duration) controls += `<button class="secondary small" data-action="timer">${state.timerPausedAt ? '继续计时' : '暂停计时'}</button><button class="secondary small" data-action="timer-restart">重新计时</button>`;
  if (!lobby || host.canUndo) controls += `<button class="secondary small" data-action="undo" ${host.canUndo ? '' : 'disabled'}>撤销上一步</button>`;
  if (!lobby && !ended) controls += '<button class="secondary small" data-action="reset">重开本局</button>';
  const caption = lobby ? '八名玩家全部准备后即可发牌。演示席自动准备。' : ended ? '复盘结束后可以保留原席再开。' : phase === 'reading' ? '请大家私下看牌，确认看完再开始计时。' : allDemo() && voting() ? '可以在私密视图中代投，再自动补齐其余选票。' : '时间到后由你推进。需要代操作时，先切到私密视图。';
  return `<section class="panel host-panel"><div class="panel-head"><h2>主持台</h2><span class="tiny gold">${esc(state.hostName)}</span></div>
    <p class="section-caption">${caption}</p>${progress}<div class="host-actions">${controls}</div>
    ${!lobby && !ended ? `<div class="divider"></div><div class="panel-head"><span class="tiny ${hostReveal ? 'pending' : 'muted'}">${hostReveal ? '私密视图 · 请勿共享' : '公开视图 · 可共享'}</span><button class="small" data-action="toggle-host">${hostReveal ? '切回公开视图' : '打开私密视图'}</button></div>${hostDetails()}` : ''}
    </section>`;
}
function reviewDay() {
  const {nights} = state.recap;
  return nights.find(n => n.day === ballotDay) || nights[0];
}
function recapHighlights() {
  const {nights, verdicts} = state.recap;
  const items = [];
  for (const n of nights) {
    if(n.escort)items.push({day:n.day,text:'赵云「龙胆」代'+heroName(n.target)+'阵亡'});
    if (n.saved) items.push({day: n.day, text: `关羽「守义」挡下暗杀，保住${heroName(n.target)}`});
    const blocked = n.skills.find(s => s.blocked);
    if (blocked) items.push({day: n.day, text: `张飞「断喝」打断了${heroName(blocked.actor)}的夜间技能`});
    const vote = state.voteHistory.find(v => v.day === n.day);
    if (vote?.duel) items.push({day: n.day, text: `吕布向${heroName(vote.duel[1])}发动「搦战」，锁定双人候选`});
    const dbl = vote?.ballots.find(b => b.weight === 2 && b.finalTarget);
    if (dbl) items.push({day: n.day, text: `曹操发动「挟令」，向${heroName(dbl.finalTarget)}投出双票`});
    if(vote?.balance)items.push({day:n.day,text:'孙权「制衡」重投，原领票者为'+heroName(vote.balance.original)});
    if (vote?.diaochan?.hit) items.push({day: n.day, text: `貂蝉「离间」命中，减掉${heroName(vote.diaochan.target)}一票${vote.revote && !vote.balance ? '并打出平票加投' : ''}`});
    if (vote?.saved && vote?.executed) items.push({day: n.day, text: `刘备发动「共患难」，代${heroName(vote.saved)}出局`});
  }
  for (const v of verdicts) {
    if (v.match === true && ['spy','acted'].includes(v.kind)) {
      items.push({day: v.day, text: `${heroName(v.actor)}立状「${orderWords(v)}」一语中的`});
    }
  }
  if (!items.length) return '';
  return `<div class="turning-points" aria-label="关键转折回合"><div class="turning-head"><strong>本局关键转折</strong><span class="tiny muted">点击直达当日详情</span></div>
    <ul class="turning-list">${items.slice(0, 6).map(item => `<li class="turning-item"><span><b>第 ${item.day} 日</b>${esc(item.text)}</span><button type="button" data-action="select-day" data-day="${item.day}">查看第 ${item.day} 日</button></li>`).join('')}</ul></div>`;
}
// Pick one verifiable moment from the final record for each seat.
function evaluateSeat(game, player) {
  if (player.retired) return {day:1, title:'开场已离席', reason:'残局开始前已出局', hit:null};
  const {id, heroId, faction} = player;
  const name = target => {
    const seat = game.players.find(p => p.id === target);
    return game.heroes.find(h => h.id === seat?.heroId)?.name || '该席';
  };
  const moment = (day, title, reason, hit = null) => ({day, title, reason, hit});
  for (const night of game.recap.nights) {
    const skill = night.skills.find(s => s.actor === id);
    if (!skill) continue;
    const target = name(skill.targets[0]);
    if (skill.blocked) return moment(night.day, '受制断喝', '夜技被张飞打断', ['guan','zhao'].includes(heroId) ? false : null);
    if (heroId === 'zhao') return moment(night.day,'龙胆护主',target + ' · '+skill.result,night.escort===id);
    if (heroId === 'guan') return night.saved
      ? moment(night.day, '一夫当关', '守义挡下对' + target + '的暗杀', true)
      : moment(night.day, '持刀守夜', '守护的' + target + '当夜平安', false);
    if (heroId === 'zhang') {
      const hit = night.skills.some(s => s.actor === skill.targets[0] && s.blocked);
      return hit ? moment(night.day, '声震军帐', '断喝打断了' + target + '的夜技', true)
        : moment(night.day, '横矛试探', target + '当夜没有发动技能', false);
    }
    if(heroId==='xiang')return moment(night.day,'枭姬示警',target+' · '+skill.result,['有行动','无行动'].includes(skill.result));
    if(heroId==='xun')return moment(night.day,'王佐察人',skill.targets.map(name).join('、')+' · '+skill.result,skill.result==='至少一名内应');
    if(heroId==='jia')return moment(night.day,'毒计遮掩',target+' · '+skill.result,night.skills.some(s=>s.result==='情报受阻'&&s.targets.includes(skill.targets[0])));
    const title = heroId === 'zhuge' ? '观星辨势' : '鹰视探营';
    return moment(night.day, title, skill.targets.map(name).join('与') + ' · ' + skill.result);
  }
  for (const vote of game.voteHistory) {
    const {day, duel, diaochan, saved, executed} = vote;
    if(heroId==='huang'&&vote.pin)return moment(day,'定军锁票','锁定'+name(vote.pin)+'的首投');
    if(vote.balance?.actor===id)return moment(day,'制衡重议','让'+vote.balance.candidates.map(name).join('、')+'重新受投',vote.candidate!==vote.balance.original);
    if (heroId === 'liu' && saved && executed === id) return moment(day, '以身相代', '发动共患难，代' + name(saved) + '出局');
    if (heroId === 'lv' && duel) return moment(day, '阵前搦战', '向' + name(duel[1]) + '发起挑战，锁定两席');
    if (heroId === 'diao' && diaochan) return diaochan.hit
      ? moment(day, '巧施离间', '使' + name(diaochan.target) + '少得一票', true)
      : moment(day, '离间落空', '所选两席未同投一人', false);
    const double = vote.ballots.find(b => b.voter === id && b.weight === 2);
    if (double) return moment(day, '挟令诸侯', double.finalTarget ? '双票投给' + name(double.finalTarget) : '发动挟令后弃票');
  }
  const claim = game.recap.verdicts.find(v => v.actor === id && v.match === true);
  if (claim) return ['vote', 'abstain'].includes(claim.kind)
    ? moment(claim.day, '一诺千金', '按军令状兑现首投承诺')
    : moment(claim.day, '料事如神', '对' + name(claim.target) + '的判断得到印证');
  for (const vote of game.voteHistory) {
    const ballot = (vote.revote || vote).ballots.find(b => b.voter === id);
    const target = game.players.find(p => p.id === ballot?.finalTarget);
    if (target && target.faction !== faction) return moment(vote.day, '剑指敌营', '投给敌方的' + name(target.id));
  }
  const event=game.recap.extraEvents?.find(e=>e.actor===id);
  if(event?.kind==='guo')return moment(event.day,'遗计托孤','将'+name(event.checked)+'的查验交给'+name(event.recipient));
  if(event?.kind==='zhou')return moment(event.day,'反间问心',event.same==null?'未收齐密选':event.same?'两席同疑一人':'两席各有所疑',event.same!=null);
  const death = game.recap.nights.find(n => !n.saved && (n.escort || n.target) === id);
  if (death) return moment(death.day, '夜袭遇伏', '当夜遭遇暗杀，转入观战');
  const exile = game.voteHistory.find(v => v.executed === id);
  if (exile) return moment(exile.day, '众议出局', '在当日投票后出局');
  return moment(game.day, '留守终局', '存活至本局结束');
}

function honors() {
  const rows = state.players.map(p => {
    const entry = evaluateSeat(state, p);
    return `<button class="honor" data-action="select-day" data-day="${entry.day}">
      <strong>${esc(heroName(p.id))}${p.id === state.you?.id ? ' · 你' : ''}</strong>
      <span>${esc(entry.title)}<small>${esc(entry.reason)}</small></span><small>第 ${entry.day} 日 ›</small></button>`;
  });
  return `<details class="honors"><summary>八将评功 · 点击称号回看当日</summary>${rows.join('')}</details>`;
}

const careerKey = 'miyi.career.v1';
let careerCache = [], memoryOnly = false;
function careerRows() {
  if (!memoryOnly) {
    try {
      const data = JSON.parse(window.localStorage.getItem(careerKey) || '[]');
      if (Array.isArray(data)) careerCache = data.filter(row => row && typeof row.key === 'string').slice(0, 200);
    } catch { memoryOnly = true; }
  }
  return careerCache;
}

const medals={
  eyes:['火眼金睛','同局两轮有效投票都投中内应'],
  pledge:['一诺千金','兑现公开军令状并获胜'],
  lone:['孤狼逆转','完成孤身入局挑战'],
  duel:['无双飞将','搦战并亲手投出一名内应'],
  master:['十二将通晓','亲自使用十二位武将各打完一局'],
  debate:['舌战群儒','同日主动发言或追问三次'],
  expose:['识破奸计','以盟军身份立状指认内应且命中'],
  faith:['千金一诺','一局两次履行公开盟约'],
  league:['合纵连横','与他人共同履约并获胜'],
  fire:['反间之王','周瑜反间探得分歧并获胜'],
  reversal:['绝地翻盘','首轮并列最高，逃过加投并获胜'],
  veil:['瞒天过海','以内应身份存活获胜且从未被投'],
  decide:['一票定乾坤','以盟军单票助放逐内应，领先次名一票'],
  streak:['战无不胜','连续获胜三局'],
  veteran:['三国名将','至少三位武将达到登堂入室'],
  shield:['义薄云天','关羽成功守住目标'],
  letter:['遗策定局','郭嘉遗计查出内应并赢得胜利'],
  rescue:['舍生取义','刘备为盟军代死'],
  stars:['将星璀璨','战役取得三星'],
  versatile:['文武双全','同一武将用两种阵营各胜一局']
};
function earnedMedals(game,p) {
  const ids=[];
  const spy=id=>game.players.find(x=>x.id===id)?.faction==='spy';
  const hits=game.voteHistory.filter(v=>(v.revote||v).ballots.some(b=>b.voter===p.id && spy(b.finalTarget)));
  if(p.faction==='ally' && hits.length>=2)ids.push('eyes');
  if(game.winner===p.faction && game.recap.verdicts.some(v=>v.actor===p.id && v.match===true))ids.push('pledge');
  if(game.training?.mission==='lone' && game.training.passed)ids.push('lone');
  if(hits.some(v=>v.duel?.[0]===p.id && v.executed===v.duel[1]))ids.push('duel');
  const won=game.winner===p.faction,days=game.voteHistory,events=game.recap.extraEvents||[];
  const pacts=days.flatMap(v=>v.pacts||[]).filter(x=>!x.broken&&!x.exempt);
  const kept=pacts.filter(x=>x.actor===p.id);
  if(game.pastCouncils?.some(d=>d.lines.filter(l=>l.askedBy===p.id||l.actor===p.id&&l.intent).length>=3))ids.push('debate');
  if(p.faction==='ally'&&game.recap.verdicts.some(v=>v.actor===p.id&&v.kind==='spy'&&v.match))ids.push('expose');
  if(kept.length>=2)ids.push('faith');
  if(won&&kept.some(k=>pacts.some(other=>other.id===k.id&&other.actor!==p.id)))ids.push('league');
  if(won&&events.some(e=>e.actor===p.id&&e.kind==='zhou'&&e.same===false))ids.push('fire');
  if(won&&days.some(v=>v.revote&&v.executed!==p.id&&!v.balance&&v.counts?.[p.id]>0&&Math.max(...Object.values(v.counts))===v.counts[p.id]))ids.push('reversal');
  if(won&&p.faction==='spy'&&p.alive&&days.length&&!days.some(v=>[v,v.revote].some(t=>t?.ballots.some(b=>b.finalTarget===p.id))))ids.push('veil');
  if(p.faction==='ally'&&hits.some(v=>{
    const t=v.revote||v,b=t.ballots.find(x=>x.voter===p.id),a=Object.values(t.counts||{}).sort((x,y)=>y-x);
    return v.executed===b.finalTarget&&b.weight===1&&a.length>=2&&a[0]===a[1]+1;
  }))ids.push('decide');
  if(p.heroId==='guan'&&game.recap.nights?.some(n=>n.saved))ids.push('shield');
  if(won&&events.some(e=>e.actor===p.id&&e.kind==='guo'&&spy(e.checked)))ids.push('letter');
  if(p.heroId==='liu'&&days.some(v=>v.executed===p.id&&v.saved&&!spy(v.saved)))ids.push('rescue');
  if(game.training?.campaign?.stars===3)ids.push('stars');
  return ids;
}
// Older, evicted deals contribute only anonymous completion flags.
let archive={heroes:[],badges:[]};
function readArchive(){
  if(memoryOnly)return archive;
  try{
    const saved=JSON.parse(window.localStorage.getItem('miyi.archive.v1')||'null');
    if(Array.isArray(saved?.heroes) && Array.isArray(saved?.badges))archive=saved;
  }catch{}
  return archive;
}
function medalPanel(){
  const old=readArchive(),rows=careerRows();
  const heroes=new Set([...old.heroes,...rows.map(r=>r.hero)]);
  const claimed=new Set([...old.badges,...rows.flatMap(r=>r.badges||[])]);
  const count=galleryHeroes.filter(h=>heroes.has(h.name)).length;
  if(count>=12)claimed.add('master');
  const all=rows.concat(old.history||[]);
  if(all.some((r,i)=>r.won&&all[i+1]?.won&&all[i+2]?.won))claimed.add('streak');
  if(galleryHeroes.filter(h=>mastery(h.name,all).rank>=2).length>=3)claimed.add('veteran');
  if(galleryHeroes.some(h=>new Set(all.filter(r=>r.hero===h.name&&r.won).map(r=>r.faction)).size===2))claimed.add('versatile');
  return '<details class="badge-list"><summary>个人成就 · '+claimed.size+' / 20　武将历练 '+count+' / '+galleryHeroes.length+'</summary>'+
    Object.entries(medals).map(([key,[name,rule]])=>'<div><b class="'+(claimed.has(key)?'gold':'muted')+'">'+(claimed.has(key)?'已达成':'未达成')+' · '+name+'</b><small>'+rule+'</small></div>').join('')+'</details>';
}
function logCareer(prev, next) {
  if(next.branching||next.expedition||next.story)return;
  if (next.isHost || !next.you || !next.dealId || next.phase === 'lobby') return;
  const finished = next.phase === 'ended';
  if (!finished && prev?.dealId === next.dealId && prev.phase !== 'ended') return;
  const key = next.dealId + '/' + next.you.id;
  const rows = careerRows();
  const old = rows.find(r => r.key === key);
  const archived=readArchive();
  if(archived.history?.some(r=>r.key===key))return;
  if (!finished && !old) return;
  const remaining = rows.filter(r => r.key !== key);
  if (finished) {
    if (!next.recap || !next.winner || old?.step === next.stepId) return;
    const player = next.players.find(p => p.id === next.you.id);
    if (!player || player.simulated) return;
    const {title, hit} = evaluateSeat(next, player);
    const hero = next.heroes.find(h => h.id === player.heroId);
    remaining.unshift({key, step: next.stepId, mode: next.practice ? 'practice' : 'table',
      daily:next.training?.daily?.day,used:!!player.skillUsed,at:Date.now(),badges:earnedMedals(next,player), hero: hero.name, faction: player.faction, won: next.winner === player.faction,
      date: new Date().toLocaleDateString('zh-CN'), title, hit,
      difficulty:next.training?.difficulty, mission:next.training?.mission, passed:next.training?.passed,
      stars:next.training?.campaign?.stars,missionName:next.training?.challenges.find(c => c.id === next.training.mission)?.name});
  }
  if(remaining.length>200) {
    const old=readArchive(), retired=remaining.slice(200);
    archive={history:[...retired,...(old.history||[])].map(compactRow),heroes:[...new Set([...old.heroes,...retired.map(r=>r.hero)])],
      badges:[...new Set([...old.badges,...retired.flatMap(r=>r.badges||[])])]};
    try{window.localStorage.setItem('miyi.archive.v1',JSON.stringify(archive));}catch{memoryOnly=true;}
  }
  careerCache = remaining.slice(0, 200);
  try { window.localStorage.setItem(careerKey, JSON.stringify(careerCache)); }
  catch { memoryOnly = true; }
}

function compactRow(r){
 const {key,hero,won,used,faction,at,badges,daily,stars}=r;
 return {key,hero,won,used,faction,at,badges,daily,stars};
}
const ranks=['初出茅庐','略有小成','登堂入室','炉火纯青','出神入化'],threshold=[0,25,80,180,360];
function mastery(name,rows=careerRows().concat(readArchive().history||[])){
 const played=rows.filter(r=>r.hero===name),wins=played.filter(r=>r.won).length,skills=played.filter(r=>r.used).length;
 const xp=played.length*5+skills*3+wins*5;
 const rank=threshold.filter(n=>xp>=n).length-1;
 return {name,rank,xp,wins,skills,n:played.length,title:ranks[rank]};
}
function masteryBar(name,rows){
 const m=mastery(name,rows),max=threshold[m.rank+1]||m.xp;
 return '<div class="master-rank tier'+m.rank+'"><b>'+esc(name)+' · '+m.title+'</b>　'+m.xp+(m.rank===4?' · 满阶':' / '+max)+'<progress value="'+m.xp+'" max="'+max+'"></progress><small>出场 '+m.n+' · 发动 '+m.skills+' · 胜率 '+(m.n?Math.round(m.wins*100/m.n)+'%':'—')+'</small></div>';
}
function chosen(){
 try{return window.localStorage.getItem('miyi.frame')||''}catch{return ''}
}
function myFrame(name){
 const id=chosen();if(!id)return '';
 const h=galleryHeroes.find(h=>h.id===id);
 return h?'honor-ring tier'+mastery(h.name).rank:'';
}
function wear(id){
 if(id&&!galleryHeroes.some(h=>h.id===id&&mastery(h.name).n))return;
 try{window.localStorage.setItem('miyi.frame',id)}catch{return toast('设置未能保存')}
 if(state)renderGame();showCareer();
}
function growthPanel(rows){
 const all=careerRows().concat(readArchive().history||[]);
 const fav=galleryHeroes.map(h=>mastery(h.name,rows)).sort((a,b)=>b.n-a.n)[0];
 const chosenHero=galleryHeroes.find(h=>h.id===chosen());
 const spy=rows.filter(r=>r.faction==='spy').length;
 const frame=chosenHero?chosenHero.name+' · '+mastery(chosenHero.name,all).title:'素面';
 return '<section class="profile"><h3>我的将印　'+esc(frame)+'</h3><p>常用武将 '+(fav?.n?fav.name:'—')+' · 盟军 '+(rows.length-spy)+' 局 · 内应 '+spy+' 局</p>'+
 '<details><summary>十六将熟练度与头像框</summary><p class="tiny">每局出场 +5、发动技能 +3、胜利 +5。称号与边框仅本人可见。</p><button class="small" data-action="wear" data-hero="">卸下将印</button>'+
 galleryHeroes.map(h=>'<div class="rank-line">'+masteryBar(h.name,all)+'<button data-action="wear" data-hero="'+h.id+'" '+(all.some(r=>r.hero===h.name)?'':'disabled')+'>'+(chosenHero===h?'已佩戴':'佩戴')+'</button></div>').join('')+'</details>'+
 '<button class="small" data-action="save-profile">导出战绩</button> <button class="small" data-action="load-profile">合并存档</button></section>';
}
function packageProfile(){
 return {format:'miyi-career',version:2,rows:careerRows(),archive:readArchive(),frame:chosen()};
}
function mergeProfile(raw){
 if(Array.isArray(raw))raw={format:'miyi-career',version:1,rows:raw};
 if(raw?.format!=='miyi-career'||![1,2].includes(raw.version)||!Array.isArray(raw.rows))throw Error('格式不符');
 const heroes=galleryHeroes.map(h=>h.name),old=readArchive(),input=raw.archive||{};
 const known=rows=>rows.filter(x=>typeof x==='string'&&Object.hasOwn(medals,x));
 const byId=new Map(),toText=x=>typeof x==='string'?x.slice(0,100):'';
 const local=careerRows().concat(old.history||[]);
 for(const r of local)byId.set(r.key,r);
 const incoming=raw.rows.concat(input.history||[]);
 if(incoming.length>12000)throw Error('存档过大');
 for(const r of incoming){
  if(!r||typeof r.key!=='string'||!r.key||r.key.length>160||!heroes.includes(r.hero)||!['ally','spy'].includes(r.faction)||typeof r.won!=='boolean')throw Error('战绩条目无效');
  if(byId.has(r.key))continue;
  const row={key:r.key,hero:r.hero,won:r.won,faction:r.faction,mode:r.mode==='practice'?'practice':'table',at:Number.isSafeInteger(r.at)?r.at:0,
    daily:Number.isSafeInteger(r.daily)?r.daily:undefined,used:r.used===true,passed:r.passed===true,hit:typeof r.hit==='boolean'?r.hit:null,stars:[1,2,3].includes(r.stars)?r.stars:0,badges:known(r.badges||[])};
  for(const k of ['title','date','step','mission','difficulty','missionName'])row[k]=toText(r[k]);
  byId.set(row.key,row);
 }
 const sorted=[...byId.values()].sort((a,b)=>(b.at||0)-(a.at||0));
 const rows=sorted.slice(0,200),retired=sorted.slice(200);
 const next={history:retired.map(compactRow),heroes:[...new Set([...old.heroes,...(input.heroes||[]).filter(h=>heroes.includes(h)),...retired.map(r=>r.hero)])],
 badges:[...new Set([...old.badges,...known(input.badges||[]),...retired.flatMap(r=>r.badges||[])])]};
 const storage=window.localStorage,keys=[careerKey,'miyi.archive.v1','miyi.frame'],before=keys.map(k=>storage.getItem(k));
 try{
  storage.setItem(keys[0],JSON.stringify(rows));storage.setItem(keys[1],JSON.stringify(next));
  if(!chosen()&&galleryHeroes.some(h=>h.id===raw.frame&&sorted.some(r=>r.hero===h.name)))storage.setItem(keys[2],raw.frame);
 }catch(e){
  keys.forEach((k,i)=>{if(before[i]==null)storage.removeItem(k);else storage.setItem(k,before[i])});throw e;
 }
 careerCache=rows;archive=next;memoryOnly=false;return sorted.length-local.length;
}
function saveProfile(){
 const a=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify(packageProfile())],{type:'application/json'}));
 a.href=url;a.download='三国密议-战绩.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function loadProfile(){
 const f=document.createElement('input');f.type='file';f.accept='.json,application/json';
 f.onchange=async()=>{
  if(!f.files?.length)return;
  try{
   if(f.files[0].size>5*1024*1024)throw Error();
   const raw=JSON.parse(await f.files[0].text()),n=mergeProfile(raw);
   showCareer();toast('合并完成，新增 '+n+' 局');
  }catch{toast('导入失败，请检查战绩文件和浏览器存储空间')}
 };f.click();
}
function showCareer(filter = 'all') {
  const modes = {all:'全部', practice:'单人练习', table:'房间对局'};
  const rows = careerRows().filter(row => filter === 'all' || row.mode === filter);
  const wins = rows.filter(r => r.won).length;
  const attempts = rows.filter(r => typeof r.hit === 'boolean');
  const hits = attempts.filter(r => r.hit).length;
  const percent = (n, total) => total ? Math.round(100 * n / total) + '%' : '—';
  const tabs = Object.entries(modes).map(([mode, label]) =>
    `<button data-action="career" data-filter="${mode}" aria-pressed="${filter === mode}">${label}</button>`).join('');
  const history = rows.map(row =>
    `<div class="career-row"><strong class="${row.won ? 'gold' : 'muted'}">${row.won ? '胜' : '负'}</strong>
    <span>${esc(row.hero)} · ${row.faction === 'ally' ? '盟军' : '内应'}<small>${esc(row.title)}</small>
      ${row.missionName ? `<small>${esc(row.missionName)} · ${row.passed ? '已通关' : '未完成'}</small>` : ''}</span>
    <span>${esc(modes[row.mode])}<small>${esc(row.date)}</small></span></div>`).join('');
  $('#career-data').innerHTML = `<div class="ledger-days">${tabs}</div>
    <div class="career-stats"><span>${rows.length} 局 · ${wins} 胜</span><span>胜率 ${percent(wins, rows.length)}</span>
    <span>技能命中 ${hits}/${attempts.length}</span></div>
    <button data-action="analysis-open">对局统计与反馈</button>${growthPanel(rows)}${medalPanel()}<p class="tiny muted">成就累计全部模式。技能命中含守义、断喝、离间、龙胆、反间完成、制衡改判、枭姬示警、王佐探到内应与毒计阻断查验。仅计自己入席的最近 200 局，${memoryOnly ? '当前仅在本页保留。' : '保存在当前浏览器。'}</p>
    ${history || '<p class="notice">还没有对局记录。亲自入席打完一局，就能在这里查看战绩。</p>'}`;
  const dialog = $('#career-dialog');
  if (!dialog.open) dialog.showModal();
}

// End-of-game sandbox. Only reads the published ledger, never calls a room action.
function branchResult(game,day,edit={}){
  if(game.phase!=='ended')throw Error('终局后才能推演');
  const vote=game.voteHistory.find(r=>r.day===day);
  if(!vote)throw Error('该日没有投票');
  const ids=vote.ballots.map(b=>b.voter), players=new Map(game.players.map(p=>[p.id,p]));
  const side=id=>players.get(id).faction;
  const leaders=counts=>{
    const max=Math.max(0,...Object.values(counts));
    return max?ids.filter(id=>counts[id]===max):[];
  };
  const original=new Map(vote.ballots.map(b=>[b.voter,b.originalTarget]));
  const second=edit.round==='runoff';
  if(edit.voter && !ids.includes(edit.voter))throw Error('投票者当日已出局');
  if(edit.voter && !second){
    if(edit.target && !(vote.duel||ids).includes(edit.target))throw Error('不是合法候选人');
    original.set(edit.voter,edit.target||null);
  }
  const first={},recast={};
  for(const b of vote.ballots){
    const from=vote.swap?.includes(b.voter)?vote.swap.find(id=>id!==b.voter):b.voter;
    const target=original.get(from);
    if(target)first[target]=(first[target]||0)+b.weight;
  }
  const pair=vote.diaochan?.targets;
  const reduced=pair && original.get(pair[0]) && original.get(pair[0])===original.get(pair[1])?original.get(pair[0]):null;
  if(reduced)first[reduced]--;
  const top=leaders(first);
  const tied=top.length>1 && game.rulesVersion!=='0.2';
  const runner=Math.max(0,...Object.values(first).filter(v=>v<first[top[0]]));
  const balance=!!vote.balance && top.length===1 && runner>0;
  const pool=balance?ids.filter(id=>first[id]>=runner):tied?top:[];
  if(second && !pool.length)throw Error('本轮无需加投');
  const nextBallots=[];
  let projected=0;
  if(pool.length){
    for(const id of ids){
      const recorded=vote.revote?.ballots.find(b=>b.voter===id);
      let target=recorded?.finalTarget;
      if(second && edit.voter===id){
        if(edit.target && !pool.includes(edit.target))throw Error('加投人选不符');
        target=edit.target||null;
      }else if(!recorded || (target && !pool.includes(target))){
        projected++;
        target=pool.includes(original.get(id))?original.get(id):null;
      }
      nextBallots.push({voter:id,originalTarget:target||null,finalTarget:target||null,weight:1});
      if(target)recast[target]=(recast[target]||0)+1;
    }
  }
  const final=pool.length?leaders(recast):top;
  const candidate=final.length===1?final[0]:null;
  const saved=!!candidate && candidate===vote.saved;
  const executed=saved?vote.executed:candidate;
  const active=ids.filter(id=>id!==executed);
  const count=()=>[active.filter(id=>side(id)==='ally').length,active.filter(id=>side(id)==='spy').length];
  const outcome=()=>{const [a,s]=count();return !s?'ally':s>=a?'spy':null};
  const after=count(),immediate=outcome();
  const path=[];
  // A reproducible continuation under explicit assumptions. Accumulate only branch ballots.
  let prior=pool.length?recast:first;
  for(let n=day+1;!outcome() && active.length && n<=day+8;n++){
    const allies=active.filter(id=>side(id)==='ally');
    const danger=id=>(prior[id]||0);
    const victim=allies.sort((a,b)=>danger(a)-danger(b))[0];
    active.splice(active.indexOf(victim),1);
    const step={day:n,victim,counts:{},executed:null};
    if(!outcome()){
      for(const voter of active){
        const eligible=active.filter(id=>id!==voter && (side(voter)!=='spy'||side(id)==='ally'));
        const preferred=original.get(voter);
        const ranked=eligible.sort((a,b)=>danger(b)-danger(a));
        const target=eligible.includes(preferred)?preferred:ranked[0];
        if(target)step.counts[target]=(step.counts[target]||0)+1;
      }
      const high=leaders(step.counts);
      if(high.length===1){step.executed=high[0];active.splice(active.indexOf(step.executed),1);}
      prior=step.counts;
    }
    step.after=count();path.push(step);
  }
  const fork={...vote,ballots:vote.ballots.map(b=>({...b,originalTarget:original.get(b.voter),finalTarget:original.get(vote.swap?.includes(b.voter)?vote.swap.find(id=>id!==b.voter):b.voter)})),
    counts:first,candidate,executed,saved:saved?candidate:null,balance:balance?{...vote.balance,original:top[0],candidates:pool}:null,
    revote:pool.length?{ballots:nextBallots,counts:recast,forced:[]}:null,forced:vote.forced?.filter(id=>second||id!==edit.voter)||[],
    diaochan:pair?{...vote.diaochan,hit:!!reduced,target:reduced||null}:null};
  return {fork,first,recast,pool,balance,reduced,projected,candidate,executed,saved,after,immediate,path,winner:outcome()};
}
function continuation(alt){
 if(typeof replayBattle!=='function'||state.rulesVersion==='0.2'||alt.immediate)return '';
 const result=replayBattle(state,alt);
 const path=result.steps.map(s=>{
   const line=s.actions?s.actions.map(id=>esc(getHero(id).name)+'「'+esc(getHero(id).skill)+'」').join('、'):
     'victim' in s?s.victim?esc(heroName(s.victim))+'阵亡':'平安夜':
     (s.exile?'放逐'+esc(heroName(s.exile)):'无人出局')+' · '+Object.entries(s.counts).map(([id,n])=>esc(heroName(id))+n+'票').join(' ');
   return '<li>第 '+s.day+' 日　'+line+'</li>';
 }).join('');
 return '<details class="active-fork" open><summary>全技能续局 · '+(result.winner==='ally'?'盟军胜':'内应胜')+'</summary><ol>'+path+'</ol><small>沿用改票日及此前的作战记录。此后由本机陪练接管所有存活席，未用的技能仍可发动。按公开发言还原部分记忆，每次使用相同的模拟随机序列。</small></details>';
}
function branchPanel(vote){
  if(!vote || state.phase!=='ended')return '';
  const original=branchResult(state,vote.day);
  const selected=state.you?.id;
  const initial=vote.ballots.find(b=>b.voter===selected)||vote.ballots[0];
  const who=id=>id?esc(heroName(id)):'无人';
  const opt=(id,label,active)=>'<option value="'+esc(id)+'" '+(active?'selected':'')+'>'+label+'</option>';
  const roster=vote.ballots.map(b=>opt(b.voter,who(b.voter),b===initial)).join('');
  const summary=vote.executed?who(vote.executed)+'（'+(person(vote.executed).faction==='ally'?'盟军':'内应')+'）出局':'无人出局';
  const actor=person(initial.voter);
  const hit=initial.finalTarget;
  const reason=vote.forced?.includes(initial.voter)?'未交选票，按弃票计':hit?'首投'+who(hit)+'（'+(person(hit).faction==='spy'?'内应':'盟军')+'）':'选择弃票';
  return '<section class="war-game" data-review="'+vote.day+'"><div class="panel-head"><h3>战局推演 · 第 '+vote.day+' 日</h3><span class="tag">仅本机</span></div>'+
    '<p>原局　'+summary+'，余 '+original.after[0]+' 盟军 / '+original.after[1]+' 内应。</p><p class="tiny muted">'+who(actor.id)+reason+'。'+
    (original.after[0]-original.after[1]===1 && !original.immediate?'此时若再失一名盟军，内应即胜。':'')+'</p>'+
    '<div class="war-fields"><label>轮次<select id="branch-round"><option value="first">首投</option>'+(vote.revote?'<option value="runoff">加投</option>':'')+'</select></label>'+
    '<label>改谁的票<select id="branch-voter">'+roster+'</select></label><label>改投给<select id="branch-target"></select></label></div>'+
    '<div class="button-row"><button class="primary small" data-action="branch-run">推演这一票</button><button class="secondary small" data-action="branch-reset">还原选票</button></div>'+
    '<div id="branch-results" aria-live="polite"></div><p class="tiny muted">其余选票与技能尽量沿用原局。重新计算离间和制衡，刘备只救原人选。出现新加投时保留合法原票，不合条件者沿用合法首投或弃票。推演不计战绩。</p></section>';
}
function updateBranch(reset=false){
  const root=$('.war-game');
  if(!root || state.phase!=='ended')return;
  const vote=state.voteHistory.find(v=>v.day===Number(root.dataset.review));
  const second=$('#branch-round').value==='runoff';
  const who=id=>id?esc(heroName(id)):'弃票';
  const voter=$('#branch-voter').value;
  const ballot=(second?vote.revote:vote).ballots.find(b=>b.voter===voter);
  const original=branchResult(state,vote.day);
  const options=second?original.pool:vote.duel||vote.ballots.map(b=>b.voter);
  const target=$('#branch-target');
  if(reset){
    target.innerHTML=[null,...options].map(id=>'<option value="'+esc(id)+'" '+(id===ballot.originalTarget?'selected':'')+'>'+who(id)+'</option>').join('');
    $('#branch-results').innerHTML='<small>原票 · '+who(voter)+' → '+who(ballot.originalTarget)+'</small>';
    return;
  }
  const alt=branchResult(state,vote.day,{round:second?'runoff':'first',voter,target:target.value||null});
  const tally=obj=>Object.entries(obj).map(([id,n])=>who(id)+' '+n+'票').join('　')||'全员弃票';
  const out=id=>id?who(id)+'出局':'无人出局';
  const result=alt.winner==='spy'?'内应胜':'盟军胜';
  const trace=alt.path.map(p=>'<li>第 '+p.day+' 夜 · '+who(p.victim)+'阵亡'+(Object.keys(p.counts).length?'，军议'+out(p.executed):'')+'　'+p.after.join(' / ')+'</li>').join('');
  $('#branch-results').innerHTML='<p>'+who(voter)+'　'+who(ballot.originalTarget)+' → '+who(target.value)+'</p>'+
    '<p>首投　'+tally(alt.first)+(alt.reduced?'　离间减去'+who(alt.reduced)+'一票':'')+'</p>'+
    (alt.pool.length?'<p>'+(alt.balance?'制衡':'平票')+'加投　'+tally(alt.recast)+(alt.projected?' · '+alt.projected+' 张按假设补投':'')+'</p>':'')+
    '<strong>当轮'+(alt.projected?'估计':'结算')+' · '+out(alt.executed)+'　'+alt.after.join(' / ')+'</strong>'+
    '<p>'+(alt.executed===vote.executed?'与原局出局结果相同。':'原局为'+out(vote.executed)+'。')+(alt.saved?'刘备代死。':'')+'</p>'+
    continuation(alt)+(alt.immediate?'<b>'+result+'</b>':'<details><summary>对照 · 免技能简化走法 · '+result+'</summary><ol>'+trace+'</ol><small>示例假设后续不再发动技能。内应夜袭上轮得票最少的盟军，白天沿用可投的首投，否则追投上轮高票者，同分按座次选择。内应只投盟军，平票按无人出局推演。</small></details>');
}
// Compare only first-hand, structured bot reports against revealed facts. A quotation is not a fresh claim.
function misleadingReports(n,lines,players,events){
 const byId=id=>players.find(p=>p.id===id);
 const discrepancies=[];
 for(const line of lines){
   if(!byId(line.actor)?.simulated||line.intent||line.respondsTo||line.replyTo||line.citation||line.topic)continue;
   const move=n.skills.find(s=>s.actor===line.actor&&!s.blocked);
   const target=line.target;
   let actual='';
   if(move&&line.text.includes('我昨夜观星，')){
     const same=byId(move.targets[0]).faction===byId(move.targets[1]).faction;
     if(line.text.includes('阵营相同')!==same)actual=same?'实际同阵营':'实际不同阵营';
   }else if(move&&line.text.includes('我用鹰视盯了')){
     const acted=n.executor===move.targets[0]||n.skills.some(s=>s.actor===move.targets[0]);
     if(line.text.includes('昨夜他有行动')!==acted)actual=acted?'实际有行动':'实际无行动';
   }else if(move&&line.text.includes('用了断喝，')){
     const hit=n.skills.some(s=>s.actor===move.targets[0]&&s.blocked);
     if(line.text.includes('，打断了他的技能')!==hit)actual=hit?'实际打断了技能':'实际未打断技能';
   }else if(move&&line.text.includes('昨夜平安，我守的是')&&target!==move.targets[0]){
     actual='实际守护 '+byId(move.targets[0]).seat+' 号席';
   }else if(line.text.includes('我收到一封遗计密信。')&&events.some(e=>e.kind==='guo'&&e.day<=n.day&&e.checked===target&&e.recipient===line.actor)){
     const spy=byId(target).faction==='spy';
     if(line.text.includes('是内应。')!==spy)actual=spy?'信中为内应':'信中为盟军';
   }
   if(actual)discrepancies.push({actor:line.actor,text:line.text,actual});
 }
 return discrepancies;
}
function afterAction(){
 const name=id=>id?esc(heroName(id)):'弃票';
 const tactics=state.recap.tactics||[],names={focus:'集火陷害',split:'声东击西',shield:'瞒天过海',wait:'潜伏观望',sacrifice:'牺牲同伴',cover:'掩护同伴',bluff:'虚实试探',duel:'借势搦战',divide:'挑动争议'};
 const frames=[];
 const byDay=[];
 for(const n of state.recap.nights){
   const day=n.day,v=state.voteHistory.find(v=>v.day===day);
   const add=(stage,caption,detail='')=>frames.push({day,stage,caption,detail});
   for(const s of n.skills)add('夜间行动',name(s.actor)+' · '+getHero(person(s.actor).heroId).skill,s.targets.map(name).join('、')+'　'+esc(s.result));
   add('夜袭',name(n.executor)+' → '+name(n.target),n.saved?'守义挡下夜袭':name(n.escort||n.target)+'阵亡');
   const past=state.pastCouncils.find(h=>h.day===day);
   const lines=past?.lines||(state.day===day?state.council?.speeches:[])||[];
   const plans=tactics.filter(t=>t.day===day&&t.plan);
   const contradictions=state.recap.verdicts.filter(d=>d.day===day&&d.match===false).map(d=>name(d.actor)+'的军令状与结果不符');
   for(const item of misleadingReports(n,lines,state.players,state.recap.extraEvents||[])){
     contradictions.push(name(item.actor)+'「'+esc(item.text)+'」 · '+esc(item.actual));
   }
   const response=l=>lines.filter(s=>s.respondsTo===l.id||s.replyTo===l.id||s.topic===l.id||s.citation?.id===l.id).length;
   const key=lines.slice().sort((a,b)=>response(b)-response(a))[0];
   for(const d of state.recap.verdicts.filter(d=>d.day===day))add('军令状',name(d.actor),esc(orderWords(d))+' · '+(d.match===null?'免评':d.match?'符合实况':'与实况不符'));
   for(const l of lines.filter(l=>l.kind!=='defense'))add('军议',name(l.actor),esc(l.text));
   const later=[];
   for(const e of (state.recap.extraEvents||[]).filter(e=>e.day===day)){
     if(e.kind==='guo'&&e.actor===v?.executed){later.push(e);continue}
     add(e.kind==='guo'?'遗计':'反间',name(e.actor),e.kind==='guo'?name(e.checked)+'的阵营密告'+name(e.recipient):e.targets.map((id,i)=>name(id)+' → '+(e.choices[i]?name(e.choices[i]):'未交')).join('、'));
   }
   if(v){
     const votes=r=>r.ballots.map(b=>name(b.voter)+' → '+name(b.finalTarget)+(b.weight===2?' ×2':'')).join('　');
     add('首投',v.duel?'搦战限定 '+v.duel.map(name).join('、'):'八席票簿',votes(v)+(v.diaochan?.hit?' · 离间减票':''));
     for(const l of lines.filter(l=>l.kind==='defense'))add('自辩',name(l.actor),esc(l.text));
     if(v.revote)add(v.balance?'制衡加投':'平票加投','再议',votes(v.revote));
     add('结算',v.executed?name(v.executed)+'出局':'无人出局',v.saved?'替'+name(v.saved)+'出局':'');
     for(const e of later)add('遗计',name(e.actor),name(e.checked)+'的阵营密告'+name(e.recipient));
     contradictions.push(...(v.pacts||[]).filter(r=>r.broken).map(r=>esc(r.fact)));
   }
   const human=state.you?.id,ballot=v&&(v.revote||v).ballots.find(b=>b.voter===human);
   let choice='';
   if(ballot && !(v.revote||v).forced?.includes(human)){
     const target=ballot.finalTarget;
     const other=branchResult(state,day,{round:v.revote?'runoff':'first',voter:human,target:null});
     choice='<p>你的'+(v.revote?'加投':'首投')+' · '+name(target)+(target?'（'+(person(target).faction==='spy'?'内应':'盟军')+'）':'')+
       (!target?'。可在下方推演另一种选择。':other.executed===v.executed?'。仅撤回这一票，出局结果不变。':'。若改成弃票，按推演规则将'+(other.executed?'放逐'+name(other.executed):'无人出局')+'。')+'</p>';
   }
   byDay.push('<div class="war-story"><b>第 '+day+' 日</b>'+choice+
     (key&&response(key)?'<p>引发回应最多 · '+name(key.actor)+'「'+esc(key.text)+'」 · '+response(key)+' 条相关发言</p>':'')+
     (plans.length?'<p>内应陪练投票策略 · '+plans.map(t=>name(t.actor)+(t.round==='revote'?'加投':'首投')+'时'+names[t.plan]+(t.focus?'（'+name(t.focus)+'）':'')).join('，')+'</p>':'')+
     (contradictions.length?'<p class="gold">'+contradictions.join('，')+'</p>':'')+'</div>');
 }
 const history=state.players.map(p=>{
   const entries=tactics.filter(t=>t.actor===p.id).map(t=>{
     if(t.round==='discussion')return '<p>第 '+t.day+' 日军议 · '+esc(t.mind?.name)+' · '+esc(t.mind?.why)+'</p>';
     const prior=tactics.filter(old=>old.actor===p.id&&old.day<t.day&&old.assess?.length).at(-1);
     const items=t.assess.map(([id,n,end])=>{
       const prev=prior?.assess.find(s=>s[0]===id)?.[1];
       const diff=prev===undefined?'':n===prev?'持平':n>prev?'↑'+(n-prev):'↓'+(prev-n);
       return name(id)+' '+n+' '+diff+' → '+end;
     });
     return '<p>第 '+t.day+' 日'+(t.round==='revote'?'加投':'首投')+' · 选'+name(t.chosen)+(t.mind?'<br>'+esc(t.mind.name)+' · '+esc(t.mind.why):'')+(t.theory?'<br>候选 '+t.theory.count+' 组 · 首要推测 '+t.theory.pair.map(name).join('、'):'')+'<br>'+items.join('　')+'</p>';
   });
   if(!entries.length){
     for(const v of state.voteHistory){
       const b=v.ballots.find(b=>b.voter===p.id);if(b)entries.push('<p>第 '+v.day+' 日公开首投 · '+name(b.finalTarget)+'</p>');
     }
   }
   return '<details><summary>'+name(p.id)+(p.simulated?' · 陪练判断':' · 公开行为')+'</summary>'+ (entries.join('')||'未进入投票')+'</details>';
 }).join('');
 reelFrames=frames;
 return '<details class="review-theatre"><summary data-action="reel-open">全局回放 · '+frames.length+' 个片段</summary><div class="film"></div>'+
   '<div class="button-row"><button class="secondary small" data-action="reel-prev">上一幕</button><button class="primary small" data-action="reel-play">播放</button><button class="secondary small" data-action="reel-next">下一幕</button><span id="frame-num">1 / '+frames.length+'</span></div>'+
   '<input type="range" aria-label="回放进度" id="frame-seek" min="0" max="'+(frames.length-1)+'" value="0"></details>'+
   '<details class="review-theatre"><summary>关键决策与内应战术</summary>'+byDay.join('')+'</details>'+
   '<details class="review-theatre"><summary>逐日信任变化</summary><small>陪练的嫌疑分越高越可疑。箭头显示与前日的差值，右侧为考虑性格和发言后的投票分。内应含战术偏好。真人仅列实际首投。</small>'+history+'</details>';
}
let reelTimer,reelFrames=[];
function moveReel(n){
 const slider=$('#frame-seek');if(!slider)return clearInterval(reelTimer);
 const frames=reelFrames;
 const i=Math.max(0,Math.min(frames.length-1,n));
 const s=frames[i];if(!s)return;
 $('.film').innerHTML='<article><small>第 '+s.day+' 日 · '+s.stage+'</small><h3>'+s.caption+'</h3><p>'+s.detail+'</p></article>';slider.value=i;$('#frame-num').textContent=(i+1)+' / '+frames.length;
 const play=$('[data-action="reel-play"]');
 if(i===frames.length-1){clearInterval(reelTimer);play.textContent='重播'}
}
document.addEventListener('input',event=>{if(event.target.id==='frame-seek')moveReel(Number(event.target.value))});
function postGameLinks(){
  const roster=state.players.map(p=>'<button type="button" class="secondary small" data-action="review-link" data-id="'+p.id+'">'+esc(heroName(p.id))+' · '+(p.faction==='spy'?'内应':'盟军')+'</button>').join('');
  return '<details class="post-map"><summary>身份与关系回顾</summary><div class="button-row">'+roster+'</div><div id="review-links">'+relations(state.you?.id||state.players[0].id)+'</div></details>';
}
function playerReview(game,id,lines){
 const me=game.players.find(p=>p.id===id);
 const target=k=>game.players.find(p=>p.id===k);
 const claims=game.recap.verdicts.filter(v=>v.actor===id&&['spy','ally'].includes(v.kind)&&typeof v.match==='boolean');
 const votes=[],pacts=[],missed=[];
 for(const v of game.voteHistory){
   pacts.push(...(v.pacts||[]).filter(p=>p.actor===id&&!p.exempt));
   for(const r of [v,v.revote].filter(Boolean)){
     const b=r.ballots.find(b=>b.voter===id);
     if(!b||r.forced?.includes(id))continue;
     const who=target(b.originalTarget);
     if(!who)continue;
     const good=who.faction!==me.faction;votes.push(good);
     if(!good&&who.id===v.executed)missed.push({day:v.day,id:who.id});
   }
 }
 const challenged=new Set(lines.filter(l=>l.actor===id&&['accuse','expose','interrogate'].includes(l.intent)).map(l=>l.target));
 const pressure=[...challenged].filter(k=>target(k)?.faction==='spy').length;
 const camp=new Set(lines.filter(l=>l.target===id&&l.actor!==id&&l.intent==='protect'&&target(l.actor)?.faction==='ally').map(l=>l.actor));
 const backers=new Set(game.recap.verdicts.filter(v=>v.kind==='ally'&&v.target===id&&target(v.actor)?.faction==='ally').map(v=>v.actor));
 const ratio=(a,b)=>b?a+' / '+b+' · '+Math.round(a*100/b)+'%':'暂无样本';
 return {judged:ratio(claims.filter(v=>v.match).length,claims.length),
   voted:ratio(votes.filter(Boolean).length,votes.length),queried:ratio(pressure,challenged.size),
   promises:ratio(pacts.filter(p=>!p.broken).length,pacts.length),missed,
   fooled:me.faction==='spy'?new Set([...camp,...backers]).size:null,
   tip:missed.length?(me.faction==='ally'?'回看放逐同阵营武将前，是否有独立证据支持那一票。':'复核切割同伴后拿到的信任，是否值得失去一张同阵营票。'):
    pacts.some(p=>p.broken)?'回看背约那一轮。若临时改票，可以先向盟友解释。':!claims.length?'用军令状记录一次阵营判断，终局就能核对准确率。':'对照下一轮的票向，看看谁在关键时刻改变了立场。'};
}
function reviewCard(){
 if(!state.you||state.isHost||state.spectator||state.phase!=='ended'||!state.recap)return '';
 const me=person(state.you.id),v=playerReview(state,me.id,bookLines());
 const h=getHero(me.heroId),skill=evaluateSeat(state,me);
 return '<details class="review-theatre after-report"><summary>我的表现 · '+h.name+'</summary><div class="review-metrics">'+
 [['阵营判断',v.judged],['投向对方',v.voted],['质疑命中内应',v.queried],['盟约履行',v.promises]].map(([k,n])=>'<div><small>'+k+'</small><b>'+n+'</b></div>').join('')+
 '</div><small>判断取可核验的阵营军令状。投票按首投和加投的原始选择，剔除弃票和代填。质疑按主动质疑、追查及质询的不同对象计。受限免评不计盟约。</small>'+
 (v.fooled===null?'':'<p>伪装效果 · '+v.fooled+' 名盟军曾公开支持你或立状认你为盟军。这里只记公开行为，无法判断对方是否真信。</p>')+
 '<p>武将技能 · '+esc(h.skill)+'　'+(me.skillUsed?'已发动'+(skill.hit==null?'':skill.hit?' · 命中':' · 未命中'):'未发动')+'</p>'+
 '<p class="notice">'+v.tip+'</p>'+v.missed.map(m=>'<button data-action="select-day" data-day="'+m.day+'">第 '+m.day+' 日 · 投中同阵营出局者 '+esc(heroName(m.id))+'</button>').join('')+'</details>';
}
function replayMind(){
 if(state.phase!=='ended'||!state.recap)return '';
 const all=state.recap.tactics||[];
 const seats=state.players.filter(p=>p.simulated||all.some(t=>t.actor===p.id));
 if(!seats.length)return '';
 const index=n=>Math.round(100/(1+Math.exp(-n/36)));
 const name=id=>esc(heroName(id));
 return '<details class="review-theatre mind-history"><summary>陪练决策回放 · 逐席查看</summary><p>金色行标出最终选择。盟军的条形图显示调整前的嫌疑，内应显示投票目标优先级。原始分经非线性换算到 0–100，50 为中性，不代表身份概率。</p>'+
 seats.map(p=>{
   const spy=p.faction==='spy',rows=all.filter(t=>t.actor===p.id),last=new Map();
   return '<details class="brain"><summary>'+name(p.id)+' · '+(spy?'内应 / 目标优先级':'盟军 / 嫌疑')+'</summary>'+
    (rows.map(t=>{
      const entries=(t.assess||[]).map(([id,before,after])=>{
        const n=index(spy?after:before),old=last.get(id);last.set(id,n);
        const reasons=t.observations?.find(x=>x.id===id)?.reasons||[];
        return {id,n,old,reasons,priority:index(after),evidence:t.observations?.find(x=>x.id===id)?.delta||0};
      }).sort((a,b)=>b.n-a.n);
      const selected=entries.find(e=>e.id===t.chosen),top=Math.max(...entries.map(e=>e.priority));
      const record=state.voteHistory.find(v=>v.day===t.day);
      const limits=t.round==='revote'?'加投只可选择入围者。':record?.duel?'搦战限定两名候选人。':'';
      const message=selected?'<p class="mind-reason">'+(spy?'':('初始嫌疑 '+selected.n+' → '))+'最终优先级 '+selected.priority+'。'+limits+
        (selected.priority===top?'该席位列最高优先级。':'陪练会在允许的候选中按性格和难度保留选择余地。')+'</p>':'';
      const label={discussion:'军议',voting:'首投',revote:'加投'}[t.round]||'决策';
      return '<div class="thought"><b>第 '+t.day+' 日 · '+label+'　'+(t.round==='discussion'?'提及':'投向')+name(t.chosen)+'</b>'+message+
      (t.mind?'<p>'+esc(t.mind.name)+' · '+esc(t.mind.why)+'</p>':'')+
      (t.theory?'<small>仍考虑 '+t.theory.count+' 种组合，首要推测为 '+t.theory.pair.map(name).join('、')+'</small>':'')+
      entries.map(e=>'<div class="suspicion'+(e.id===t.chosen?' picked':'')+'"><span>'+name(e.id)+'</span><meter min="0" max="100" value="'+e.n+'"></meter><b>'+e.n+'</b><small>'+(e.old==null?'初见':e.old===e.n?'持平':(e.old<e.n?'↑':'↓')+Math.abs(e.n-e.old))+'</small></div>'+
        (e.reasons.length?'<small>'+e.reasons.map(esc).join(' · ')+(e.evidence?'（观察修正 '+(e.evidence>0?'+':'')+e.evidence+' 原始分）':'')+'</small>':'')).join('')+'</div>';
    }).join('')||'<p>本局没有该席的投票决策记录。</p>')+'</details>';
 }).join('')+'</details>';
}
function recapPanel() {
  if (state.phase !== 'ended' || !state.recap?.nights.length) return '';
  const {nights, verdicts} = state.recap;
  const night = reviewDay();
  const daily = verdicts.filter(v => v.day === night.day);
  const days = nights.map(n => `<button type="button" data-action="select-day" data-day="${n.day}" aria-pressed="${n === night}">第 ${n.day} 日</button>`).join('');
  const names = ids => ids.map(id => esc(heroName(id))).join('、');
  const events = night.skills.map(s => `<li><b>${esc(heroName(s.actor))} · ${esc(getHero(person(s.actor).heroId).skill)}</b>
    <span>${names(s.targets)}<small class="${s.blocked ? 'blocked' : ''}">${esc(s.result)}</small></span></li>`).join('');
  const vote = state.voteHistory.find(v => v.day === night.day);
  const double = vote?.ballots.find(b => b.weight === 2);
  const extra = (state.recap.extraEvents || []).filter(e => e.day === night.day).map(e => e.kind === 'zhou'
    ? '反间 · ' + e.targets.map((id,i)=>esc(heroName(id)) + ' 怀疑 ' + (e.choices[i] ? esc(heroName(e.choices[i])) : '未交')).join('，')
    : '遗计 · 查验' + esc(heroName(e.checked)) + '，密告' + esc(heroName(e.recipient)));
  const actions = [...extra,vote?.balance && '制衡 · ' + names(vote.balance.candidates) + ' 重新受投',vote?.duel && `搦战 · ${names(vote.duel)} 成为仅有的两名候选人`,
    double && `挟令 · 曹操${double.finalTarget ? `投给${esc(heroName(double.finalTarget))}，计两票` : '弃票，未计票'}`].filter(Boolean);
  return `<section class="panel review" aria-label="终局复盘"><div class="panel-head"><h2>终局复盘</h2><span class="tiny muted">${nights.length} 夜 · ${verdicts.length} 份军令状</span></div>
    ${recapHighlights()}
    ${honors()}${battlePanel()}${reviewCard()}${replayMind()}
    ${postGameLinks()}${afterAction()}
    <div class="ledger-days" role="group" aria-label="选择复盘日期">${days}</div>
    ${branchPanel(vote)}
    ${councilArchive(night.day)}
    <h3>第 ${night.day} 夜 · ${night.saved ? '无人阵亡' : `${esc(heroName(night.escort || night.target))}阵亡`}</h3>
    <ul class="night-trail">${events}<li><b>${esc(heroName(night.executor))} · 执行暗杀</b><span>${esc(heroName(night.target))}<small>${night.saved ? '守义生效，目标存活' : night.escort ? '赵云代为阵亡' : '暗杀成功'}</small></span></li></ul>
    ${vote ? `<h3>第 ${night.day} 日 · 军令状</h3>${daily.map(v => orderRow(v, true)).join('') || '<p class="tiny muted">本日无人立状。</p>'}
      ${actions.length ? `<div class="notice">${actions.join('<br>')}</div>` : ''}` : '<p class="notice">夜间结算后已分胜负，当日未进入军议和投票。</p>'}
  </section>`;
}
function votingResult() {
  const records = state.voteHistory?.length ? state.voteHistory : [state.lastVote];
  const publicDays = records.filter(record => record?.ballots && (
    record.day < state.day || ['defense','balance','bequest','revote','rescue','day_result','ended'].includes(state.phase)
  ));
  const reviewing = state.phase === 'ended' && state.recap?.nights.length;
  const vote = reviewing ? publicDays.find(record => record.day === reviewDay().day)
    : publicDays.find(record => record.day === ballotDay) || publicDays.at(-1);
  if (!vote) return '';

  const current = vote.day === state.day;
  const deliberating = current && ['defense', 'revote'].includes(state.phase);
  const runoff = deliberating ? null : vote.revote;
  const heroName = id => esc(getHero(person(id)?.heroId)?.name || person(id)?.name || '未知席位');
  const listNames = ids => ids.map(heroName).join('、');

  function outcome() {
    if (vote.saved) return `${heroName(vote.executed)} 发动「共患难」，代 ${heroName(vote.saved)} 出局`;
    if (vote.executed) return `${heroName(vote.executed)} 被放逐`;
    if(current && state.phase==='balance')return heroName(vote.candidate)+' 领票，等待孙权决定是否制衡';
    if (deliberating) {
      if(vote.balance)return '孙权制衡 · '+listNames(vote.balance.candidates)+' 重新受投';
      const leaders = listNames(state.council.tied);
      return state.phase === 'defense'
        ? `${leaders} 票数并列，${heroName(state.council.speaker)} 正在自辩`
        : `${leaders} 票数并列，等待加投结果`;
    }
    if (vote.candidate) return `${heroName(vote.candidate)} 得票最高，等待刘备决定是否代其出局`;
    const round = runoff || vote;
    const reason = Object.keys(round.counts).length ? '最高票并列' : '全员弃票';
    return `${runoff ? '加投' : '首投'}${reason}，无人出局`;
  }

  function totals(round, title) {
    const entries = Object.entries(round.counts).sort((a, b) => b[1] - a[1]);
    const tally = entries.map(([id, count]) => `
      <span class="vote-chip ${count === entries[0][1] ? 'leader' : ''}">${heroName(id)} <b>${esc(count)}</b> 票</span>
    `).join('');
    return `<div class="vote-totals"><span class="muted">${title}</span>${tally || '全员弃票'}</div>`;
  }

  function adjustment() {
    if (vote.swap) return `离间 · ${listNames(vote.swap)} 交换了投票目标`;
    const change = vote.diaochan;
    if (!change) return '';
    const pair = listNames(change.targets);
    if (!change.hit) return `离间落空 · ${pair} 没有同投一人，票数照计`;
    const count = vote.counts[change.target];
    return `离间命中 · ${pair} 同投 ${heroName(change.target)}，得票从 ${esc(count + 1)} 票减至 ${esc(count)} 票`;
  }

  function choice(id, forced) {
    if (forced) return '<span class="muted">未交 · 按弃票</span>';
    return id ? heroName(id) : '<span class="muted">弃票</span>';
  }

  const changed = adjustment();
  const secondVotes = new Map(runoff?.ballots.map(ballot => [ballot.voter, ballot.finalTarget]));
  const pivotal=decidingBallots(runoff||vote),calls=callOrder(runoff||vote,pace);
  const isRevealing = !!revealTallyId && current && state.council?.tallyId === revealTallyId && !reviewing && !reducedMotion?.matches;
  const rows = (vote.fog&&runoff?runoff.ballots.map(b=>({voter:b.voter})):vote.ballots).map((ballot, idx) => {
    const voter = person(ballot.voter);
    const target = vote.swap ? ballot.originalTarget : ballot.finalTarget;
    const weight = ballot.weight === 2 ? `<span class="ledger-weight">${ballot.finalTarget ? '挟令 ×2' : '挟令未计票'}</span>` : '';
    return `<tr class="${pivotal.has(ballot.voter)?'swing':''}" style="--row:${idx};--call:${calls.times[idx]||0}ms">
      <th scope="row">${heroName(ballot.voter)}${pivotal.has(ballot.voter)?'<small class="pivotal">关键票</small>':''}<small>${esc(voter?.name)}</small></th>
      <td>${vote.fog||ballot.masked?'暂隐':choice(target, vote.forced?.includes(ballot.voter))}${vote.swap ? '' : weight}</td>
      ${vote.swap ? `<td class="${target !== ballot.finalTarget ? 'changed' : ''}">${choice(ballot.finalTarget)}${weight}</td>` : ''}
      ${runoff ? `<td>${choice(secondVotes.get(ballot.voter), runoff.forced?.includes(ballot.voter))}</td>` : ''}
    </tr>`;
  }).join('');

  const days = publicDays.map(record => `
    <button type="button" data-action="select-day" data-day="${esc(record.day)}" aria-pressed="${record === vote}">第 ${esc(record.day)} 日</button>
  `).join('');
  const replayLiu = vote.saved ? `<button type="button" class="replay-chip" data-action="replay-skill" data-kind="liu" data-day="${esc(vote.day)}">回看共患难</button>` : '';
  const replayDiao = vote.diaochan ? `<button type="button" class="replay-chip" data-action="replay-skill" data-kind="diao" data-day="${esc(vote.day)}">回看离间</button>` : '';
  return `<section class="panel ledger${isRevealing ? ' revealing' : ''}" style="--rows:${vote.ballots.length};--verdict:${calls.end}ms" aria-label="军议票簿">
    <div class="panel-head">
      <h2>军议票簿</h2>
      <div class="ledger-tools">${isRevealing ? '<button type="button" class="replay-chip" data-action="skip-reveal">立即展开全部</button>' : ''}${!reviewing && publicDays.length > 1 ? `<div class="ledger-days" role="group" aria-label="查看日期">${days}</div>` : `<span class="tag">第 ${esc(vote.day)} 日</span>`}</div>
    </div>
    <div class="ledger-result-bar"><p class="ledger-result">${outcome()}</p>${replayLiu}${vote.executed ? '<span class="exile-seal">放逐</span>' : ''}</div>
    ${vote.executed?'<div class="farewell">'+expression(person(vote.executed).heroId,false)+'<div><b>'+heroName(vote.executed)+' · '+(person(vote.executed).faction==='spy'?'内应':'盟军')+'</b><p>'+esc([...((state.pastCouncils||[]).find(h=>h.day===vote.day)?.lines|| (state.day===vote.day?state.council?.speeches||[]:[]))].reverse().find(s=>s.actor===vote.executed)?.text||'此席未留发言。')+'</p><small>当日最后发言</small></div></div>':''}
    ${isRevealing?'<div class="tally-track">'+(runoff||vote).ballots.map((b,i)=>'<span class="'+(pivotal.has(b.voter)?'deciding':'')+'" style="--n:'+i+';--call:'+calls.times[i]+'ms">'+(b.masked?'暂隐':heroName(b.voter)+' → '+(b.finalTarget?heroName(b.finalTarget)+' +'+b.weight:'弃票'))+'</span>').join('')+'</div>':''}
    ${recountNote(vote)}${vote.fog?'<p>大雾弥漫 · 首投明细次日揭晓</p>':''}${totals(vote, '首投')}
    ${(vote.pacts||[]).map(r=>'<p class="parchment '+(r.broken?'broken':'')+'">'+esc(r.fact)+'</p>').join('')}
    ${changed ? `<div class="ledger-adjustment"><span>${changed}</span>${replayDiao}</div>` : ''}
    ${runoff ? totals(runoff, '加投') : ''}
    <table class="vote-table" aria-label="第 ${esc(vote.day)} 日公开选票">
      <thead><tr>
        <th scope="col">投票人</th><th scope="col">${vote.swap ? '原票' : '首投'}</th>
        ${vote.swap ? '<th scope="col">交换后</th>' : ''}
        ${runoff ? '<th scope="col">加投</th>' : ''}
      </tr></thead>
      <tbody>${rows}</tbody>
    </table>
  </section>`;
}
function invitations() {
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  const bases = !state.remote && local && info.addresses?.length ? info.addresses : [location.origin];
  return bases.map(base => {
    const url = new URL('/', base);
    url.searchParams.set('room', state.code);
    if (state.remote) url.searchParams.set('invite', state.inviteKey);
    return url.href;
  });
}
function joinHint() {
  return (state.remote ? '请用受邀邮箱登录，打开完整邀请链接。' : '请与主持人连接同一局域网，再打开链接。') + '填写昵称，加入大家约好的语音通话后，点击「我已准备」。';
}
function invitePanel() {
  if (!canInvite() || state.phase !== 'lobby' || allDemo()) return '';
  return `<section class="panel invite-panel"><div class="panel-head"><h2>邀群雄入席</h2><span class="room-code">${state.code}</span></div>
    <p class="section-caption">${state.locked?'请另行告知朋友本桌临时口令。':''}${joinHint()}</p>${invitations().map((url,i) => `${qrCode(url)}<div class="invite-row"><div class="network-links">${esc(url)}</div><button class="small" data-action="copy-invite" data-index="${i}">复制邀请</button></div>`).join('')}</section>`;
}
async function copyInvite(i) {
  const text = `三国密议 · 会盟令 ${state.code}\n${invitations()[i]}\n${joinHint()}\n${presetLabel(state.preset)} · 六名盟军找出两名内应，打开链接后填昵称，入席后点准备。${state.locked?'临时口令另发。':''}`;
  try { await navigator.clipboard.writeText(text); }
  catch {
    const el = document.createElement('textarea');
    el.value = text;
    el.style.cssText = 'position:fixed;opacity:0';
    document.body.appendChild(el);
    el.select();
    try { if (!document.execCommand('copy')) throw new Error(); }
    catch { return toast('请长按邀请链接，手动复制。'); }
    finally { el.remove(); }
  }
  toast('已复制邀请链接和语音集合说明');
}
function duelBanner() {
  const pair = activeDuel();
  const setup = allDemo() && state.phase === 'lobby';
  if (!pair && !setup && !quickDuel()) return '';
  const rival = pair ? heroName(pair[1]) : '关羽';
  const names = pair ? pair.map(id => `${person(id).seat} 号 ${heroName(id)}`) : ['吕布', '关羽'];
  const action = setup ? 'demo-duel' : pair ? 'replay-duel' : 'cast-duel';
  const button = setup ? '直达首日军议' : pair ? (reducedMotion?.matches ? '查看立绘' : '回看演出') : '发动「搦战」';
  const hint = setup ? '结算首夜后，七人进入军议。' : !pair ? '代吕布下战书，限定本轮候选人。'
    : ['discussion','voting'].includes(state.phase) ? `存活者可投吕布、${rival}，也可弃票。` : '今日搦战 · 两名候选人';
  return `<section class="duel-banner ${pair ? 'in-play' : ''}" aria-label="搦战" aria-live="polite">
    <div class="duel-thumb" aria-hidden="true"></div>
    <div class="matchup"><small>${pair ? '搦战已发动' : '单人演示 · 吕布搦战'}</small>
      <h2>${esc(names[0])} <span>对</span> ${esc(names[1])}</h2><p>${esc(hint)}</p></div>
    <button class="${pair ? 'secondary' : 'gold-action'}" data-action="${action}">${button}${pair ? '' : arrow}</button></section>`;
}
function phaseNote() {
  const {council, phase} = state;
  if (phase === 'lobby') return '';
  const names = ids => ids.map(id => esc(label(id))).join('、');
  let text = '';
  if (phase === 'intrigue') text = '反间 · ' + names(state.inquiry.targets) + ' 各自密选一名怀疑对象，已交 ' + state.inquiry.submitted.length + ' / 2。';
  else if (phase === 'balance') text = '孙权可发动制衡，限定加投人选为 ' + names(state.shortlist);
  else if (phase === 'bequest') text = '郭嘉可查验一名存活者，并把结果交给另一名存活者。';
  else if (phase === 'discussion' && state.inquiry) text = '反间 · ' + names(state.inquiry.targets) + (state.inquiry.same == null ? ' 未收齐' : state.inquiry.same ? ' 怀疑同一人' : ' 怀疑不同的人');
  else if (phase === 'defense') {
    const order = council.tied.indexOf(council.speaker) + 1;
    text = `第 ${order} / ${council.tied.length} 位 · 请 <strong>${esc(label(council.speaker))}</strong> 自辩 ${state.duration} 秒。全部说完后加投一次。`;
  } else if (phase === 'revote') text = `仅可投给 ${names(council.tied)}，也可弃票。每人一票，再次平票则无人出局。`;
  else if (phase === 'diaochan') text = '选票已锁定，等待貂蝉决定是否发动「离间」。';
  else if (phase === 'rescue') text = `${esc(label(state.lastVote.candidate))} 得票最高，等待刘备决定是否发动「共患难」。`;
  else if (phase === 'day_result') text = state.lastVote?.executed
    ? `${esc(label(state.lastVote.executed))} 出局。${onePlayer() ? '本轮票簿已公开。' : '请留 15 秒遗言，随后进入下一夜。'}`
    : state.auto ? '本轮无人被放逐，稍后自动进入下一夜。' : '本轮无人被放逐。请主持人开启下一夜。';
  else if (['discussion','voting'].includes(phase)) {
    const effects = [];
    if (council.doubleVoter) effects.push('曹操已发动挟令，首投计两票。<button type="button" class="replay-chip" data-action="replay-skill" data-kind="cao">回看挟令</button>');
    if (phase === 'discussion') {
      const dawn = [...state.logs].reverse().find(l => l.day === state.day && l.phase === 'night' && l.text.startsWith('昨夜'));
      if (dawn) effects.unshift(esc(dawn.text));
    }
    text = effects.join(' ') || (council.duel ? '' : phase === 'discussion' ? '请依次发言，自由讨论。' : '请每位存活玩家提交选票，可自投或弃票。');
  }
  return text ? `<div class="notice phase-note">${text}</div>` : '';
}
function autoGuide() {
  if (state.training && state.phase === 'lobby' && state.smartBots) return '';
  if (!state.auto) return '';
  const {phase, players, duration, autoCollected} = state;
  const paused = state.timerPausedAt != null, owner = isOwner(), active = person(state.you.id).alive;
  const waiting = players.filter(p => phase === 'reading' ? !p.readCard : p.alive && (phase === 'night' ? !p.ready : !p.voted));
  let line, buttons = '';
  if (paused) line = (owner||state.steward===state.you.id) ? '已暂停，继续后大家才能提交行动。' : '已暂停，等待房主恢复计时。';
  else if (phase === 'lobby') line = state.practice ? '演示席自动行动和投票。准备后就能看牌。' : '八人准备好后自动发牌。房主也参与推理。';
  else if (phase === 'reading') line = `读牌不限时，还等 ${waiting.length} 人确认。`;
  else if (phase === 'ended') line = owner ? '本局已结束。保留座次，再抽一次武将和阵营。' : '一起翻看票簿，等房主开启新局。';
  else if (autoCollected) line = phase === 'night' ? '夜间行动已收齐，倒计时结束后天亮。' : '选票已收齐，倒计时结束前可以改票。';
  else if (phase === 'night' || voting()) {
    const task = phase === 'night' ? '行动' : '选票';
    line = `等待${task}，到时未交齐会继续等。`;
    if (waiting.length) line = `还差 ${waiting.length} 份${task}，到时未交齐会继续等。`;
    if (phase === 'night' && !secretReveal && active && !state.you.nightReady) line = '请先打开密令，确认今晚的行动。';
    if (phase === 'night' && secretReveal && state.you.faction === 'spy' && active && !state.you.attack) line = '请选择暗杀目标和执行者。';
  } else if (phase === 'discussion') line = active ? '军议结束后自动投票。可以立军令状，也可以先观察。' : '你已出局，可以旁观军议并查阅票簿。';
  else if (phase === 'defense') line = '按座次轮流自辩，最后一位说完自动加投。';
  else if (phase === 'day_result') line = '倒计时结束后进入下一夜。';
  else if (phase === 'intrigue') line = '到时未收齐则作废。密选对象终局揭晓。';
  else if (phase === 'bequest') line = '遗计限本次出局发动，超时放弃。';
  else line = '到时未发动将跳过，保留本局技能。';
  if ((owner||state.steward===state.you.id) && duration) {
    if (!paused && ['discussion','day_result'].includes(phase)) buttons += `<button class="primary small" data-action="fast-forward">${phase === 'discussion' ? '提前投票' : '进入下一夜'}</button>`;
    buttons += `<button class="secondary small" data-action="timer">${paused ? '继续计时' : '暂停计时'}</button>`;
    if (paused) buttons += '<button class="secondary small" data-action="timer-restart">重新计时</button>';
  }
  if(phase==='night'&&state.you?.nightReady&&!autoCollected)line='个人行动已交。请核对团队选择，等待其他席位。';
  if (owner && phase === 'ended'&&!state.branching&&!state.expedition) buttons = '<button class="primary small" data-action="reset">保留席位，再开一局</button>';
  return `<section class="auto-guide${paused ? ' paused' : ''}" aria-label="自动主持"><div class="guide-line"><b>自动主持</b>${state.smartBots && state.players.some(p => p.simulated) ? '<span class="tag ai-badge">智能推理 AI</span>' : ''}<span>${line}</span></div>${buttons ? `<div class="guide-tools">${buttons}</div>` : ''}</section>`;
}
function logsPanel() {
  return `<section class="panel"><div class="panel-head"><h2>会盟纪事</h2><span class="tiny muted">公开记录</span></div>
    <div class="timeline">${[...state.logs].reverse().map(l => `<div class="log-item"><span class="log-day">${l.day ? 'D' + String(l.day).padStart(2,'0') : '序'}</span><span class="log-text">${esc(l.text)}</span></div>`).join('') || '<div class="timeline-empty">发牌后，这里会记录每次公开行动。</div>'}</div></section>`;
}
function winningMoment() {
  if (!state.winner || !state.recap) return '';
  const events = [];
  for (const night of state.recap.nights) {
    if (night.saved) {
      const guard = state.players.find(p => p.heroId === 'guan');
      events.push({id:guard.id, day:night.day, reason:'守义救下' + heroName(night.target), score:4});
    } else {
      if(night.escort)events.push({id:night.escort,day:night.day,reason:'龙胆代护'+heroName(night.target),score:4});
      else events.push({id:night.executor, day:night.day, reason:'夜袭' + heroName(night.target), score:2});
    }
    const vote = state.voteHistory.find(v => v.day === night.day);
    if (!vote?.executed || person(vote.executed).faction === state.winner) continue;
    for (const b of (vote.revote || vote).ballots) {
      if (b.finalTarget !== vote.executed) continue;
      const doubled = b.weight === 2;
      events.push({id:b.voter, day:night.day, reason:(doubled ? '挟令双票投中' : '投中') + heroName(b.finalTarget), score:doubled ? 5 : 3});
    }
  }
  const best = events.filter(e => person(e.id)?.faction === state.winner)
    .sort((a,b) => b.score - a.score || b.day - a.day)[0];
  if (!best) return '';
  return `<button class="battle-star" data-action="select-day" data-day="${best.day}">
    <i class="speech-avatar hero-${person(best.id).heroId}" aria-hidden="true"></i><b>本局关键人物 · ${esc(heroName(best.id))}</b>　第 ${best.day} 日 · ${esc(best.reason)} ›</button>`;
}

const lineupNames={classic:'经典八将',random:'随机八将',custom:'自选八将',draft:'轮流选将'};
let selection=null;
function lineupPanel(){
  if(state.training?.mission || !state.lineup)return '';
  const {mode,ids,warning}=state.lineup, edit=isOwner()||isHost();
  const hint={classic:'沿用原八将。',random:'十六抽八，至少一位查验将，守护最多两位，干预投票最多三位。仅有鹰视时避开搦战、离间、制衡齐出的组合。',draft:'按座次从三位武将中选一位，全员选完再发阵营。',custom:ids.map(id=>getHero(id).name).join(' · ')};
  const options=Object.entries(lineupNames).map(([key,name])=>'<button class="small '+(mode===key?'primary':'secondary')+'" data-action="lineup" data-id="'+key+'">'+name+'</button>').join('');
  const picker=selection && edit ? '<div class="pool">'+state.heroes.map(h=>'<button data-action="roster-toggle" data-id="'+h.id+'" aria-pressed="'+selection.includes(h.id)+'">'+h.name+'<small>'+h.skill+'</small></button>').join('')+
    '</div><button class="primary" data-action="roster-apply" '+(selection.length===8?'':'disabled')+'>确认阵容 · '+selection.length+' / 8</button> <button class="secondary" data-action="roster-cancel">取消</button>':'';
  return '<section class="panel lineup"><div class="panel-head"><h2>点将台</h2><span class="tag">'+lineupNames[mode]+'</span></div>'+
    (edit?'<div class="button-row">'+options+'</div>':'')+'<p class="tiny muted">'+hint[mode]+(edit?' 更改阵容后需重新准备。':'')+'</p>'+
    (edit?'<div class="button-row"><button class="secondary small" data-action="all-stars">群英荟萃 · 四位新将</button><button class="secondary small" data-action="new-generals">四将同台 · 载入推荐阵容</button><button class="secondary small" data-action="guard-generals">守义援军 · 载入推荐阵容</button></div>':'')+
    (selection||mode==='custom'||mode==='classic'?formationPanel(selection||(mode==='classic'?state.heroes.slice(0,8).map(h=>h.id):ids)):'')+
    (state.lineup.assessment?'<p class="notice">查验 '+state.lineup.assessment.info+' · 保护 '+state.lineup.assessment.guard+' · 控票 '+state.lineup.assessment.control+'　'+esc(state.lineup.assessment.advice)+'</p>':'')+
    (state.lineup.watch?'<p class="notice">这套阵容没有观星，建议结合公开票型判断。建议换入诸葛亮补充查验，或用「守义援军」练习防守。</p>':
    (warning?'<p class="notice">此阵容查验偏少或守护、改票集中。可换入诸葛亮或郭嘉，也能直接开实验局。</p>':''))+picker+'</section>';
}
function draftPanel(){
  const {picked,choices,current}=state.draft,p=person(current);
  const gallery=choices.map(id=>{
    const h=getHero(id);
    return '<button data-action="pick-hero" data-id="'+id+'"><i class="speech-avatar hero-'+id+'"></i><b>'+h.name+' · '+h.skill+'</b><small>'+esc(h.text)+'</small></button>';
  }).join('');
  const rows=picked.map((id,i)=>(i+1)+' 席 · '+getHero(id).name).join('　');
  return '<div class="wrap">'+header(true)+'<div id="offline" hidden>正在重连</div><section class="panel"><h1 class="phase-title">轮流选将</h1><p>'+p.seat+' 号席 · '+esc(p.name)+' 选将中</p><p class="tiny muted">全部选完再发阵营。'+(state.auto?'每席 30 秒，超时自动选第一位。':'主持人可代选。')+'</p><b id="clock"></b><small id="clock-label"></small><div class="draft-grid">'+gallery+'</div><p>'+rows+'</p></section>'+footer()+'</div>';
}
function renderGame() {
  reelFrames=[];
  if(reelTimer!=null){clearInterval(reelTimer);reelTimer=null}
  if (!state) return;
  const previousTools=$('.wrap')?.dataset?.step===state.stepId&&state.stepId&&!document.hidden&&!state.timerPausedAt?
   ['.strategies','.secret-talk','.kit','.accord','.say-free','.field-skill'].map(k=>[k,$(k)?.open,Array.from($(k)?.querySelectorAll?.('select')||[],s=>s.value)]):[];
  $('#point-menu')?.remove();
  const {phase, code, players, gameNo, day, winner} = state;
  if(state.spectator){root.innerHTML=watchTable();return}
  if(phase==='draft'){root.innerHTML=draftPanel();updateClock();return;}
  if(phase!=='lobby' || state.training?.mission)selection=null;
  const lobby = phase === 'lobby';
  const description = lobby ? `入席 ${players.length} / 8 · 已准备 ${players.filter(p => p.ready).length} / 8` : phase === 'reading' ? '私下查看身份与技能 · 读牌不限时' : `第 ${day} ${phase === 'night' ? '夜' : '日'} · ${alive().length} 人存活 · ${winner ? '一起复盘' : state.auto ? `你在 ${person(state.you.id).seat} 号席` : '由主持人推进'}`;
  const victors = winner ? players.filter(p=>p.faction===winner).map(p=>
    `<span class="victor"><i class="speech-avatar hero-${p.heroId}"></i>${esc(heroName(p.id))}</span>`).join('') : '';
  const result = winner ? `<div class="winner ${winner === 'spy' ? 'spy-winner' : ''}"><span class="eyebrow">${winner==='ally'?'晨光破雾 · 营门重开':'暗旗易帜 · 大营失守'}</span><h2>${winner === 'ally' ? '盟军获胜' : '内应获胜'}</h2><div class="tiny">${winner === 'ally' ? '内应已经全部出局。' : '内应人数已达到或超过盟军。'}全部阵营已公开，可以一起复盘。</div><div class="victors">${victors}</div>${finalRoster(players)}${winningMoment()}${decisionTrace()}</div>` : '';
  const noteToggle = !isHost() && !lobby && !winner && notes.size
    ? `<button type="button" class="secondary small" data-action="toggle-notes">${notesVisible ? '隐蔽我的笔记' : '显示我的笔记'}</button>` : '';
  const circle = inCouncil() && !gridMode;
  const boardPanel = `<section class="panel board-panel ${circle?'round-panel':''}"><div class="panel-head"><div><h2>${circle?'帐前军议':'群雄席位'}</h2><div class="tiny muted">${lobby ? state.auto ? '全员准备后自动发牌' : '八人准备就绪后，由主持人发牌' : circle ? '按席位顺时针落座 · 金框为当前发言人' : winner ? '终局亮牌 · 全部阵营已公开' : '武将公开 · 生者藏阵营 · 出局亮身份'}</div></div><div class="board-tools">${noteToggle}${councilTools()}<span class="tag">${lobby ? '静候会盟' : '八将一席'}</span></div></div>${circle ? councilTable() : `<div class="board">${board()}</div>`}</section>`;
  const main = lobby && state.training && state.smartBots ? trainingPanel() + boardPanel
    : winner && state.recap ? recapPanel() + whisperPanel() + votingResult() + boardPanel
    : inCouncil() ? boardPanel + whisperPanel() + strategyPanel() + treaties() + speakPanel() + actionPanel() + speechesPanel() + ordersPanel() + votingResult()
    : actionPanel() + speechesPanel() + (activeDuel() || quickDuel() ? boardPanel + ordersPanel() : ordersPanel() + boardPanel) + votingResult();
  const mood = lobby ? 'lobby' : phase === 'ended' ? 'ended' : ['night','reading'].includes(phase) ? 'night' : ['voting','diaochan','balance','revote','rescue'].includes(phase) ? 'vote' : 'day';
  const moodBadge = mood === 'night' ? '<span class="mood-pill night">烛火营帐 · 夜</span>' : mood === 'day' ? '<span class="mood-pill day">八将议事 · 昼</span>' : mood === 'vote' ? '<span class="mood-pill vote">锁票决断</span>' : '';
  const focus = document.activeElement, focusId = focus?.dataset.field, selectedActor = focus?.id === 'actor-select';
  root.innerHTML = `<div class="wrap" data-step="${esc(state.stepId)}" data-speed="${pace}" data-lite="${lite||state.options?.effects==='off'||state.options?.effects==='short'}" data-mood="${mood}">${header(true)}<div id="offline" class="notice danger-note" role="status" hidden>连接中断，正在找回原席位。<button class="small" data-action="retry">立即重连</button></div>
    ${mood==='night'?'<div class="night-watch" aria-hidden="true"><i></i><b class="flame"></b><b class="fireflies"></b></div>':''}
    <section class="status-strip"><div><span class="eyebrow">${gameNo && !lobby ? 'ROUND ' + String(gameNo).padStart(2,'0') : 'THE COUNCIL'} / ${state.practice ? '单人练习' : solo ? '单人演示' : '房间 ' + code}</span>
    <h1 class="phase-title">${esc(state.phaseName)}${moodBadge}</h1><div class="phase-sub">${description}</div></div>
    <div class="clock-wrap"><div id="clock" class="clock">${winner ? `${alive().filter(p => p.faction === 'ally').length} : ${alive().filter(p => p.faction === 'spy').length}` : '— —'}</div><div id="clock-label" class="tiny muted">${winner ? '存活盟军 / 内应' : lobby ? '等待发牌' : phase === 'reading' ? '尚未计时' : '阶段计时'}</div></div></section>
    ${voting()?'<div class="sealed-count" aria-label="本轮投票进度">'+alive().map(p=>'<i class="'+(p.voted?'sealed':'')+'"></i>').join('')+'<span>已封票 '+alive().filter(p=>p.voted).length+' / '+alive().length+'</span></div>':''}${result}${winner&&reviewAllowed(state)?ratingPanel():''}${storyPanel()}${marchPanel()}${rewindPanel()}${lobby ? '' : trainingPanel()}${coachBanner()}${autoGuide()}${duelBanner()}${phaseNote()}${state.rulesVersion === '0.2' ? '<div class="notice">本局沿用 V0.2 的换票与平票规则，重开后启用新版。</div>' : ''}
    ${state.rulesVersion === '0.3' ? '<div class="notice">本局沿用 V0.3 规则，重开后可立军令状、查看终局复盘。</div>' : ''}
    <main data-table="${circle}" class="layout ${winner && state.recap ? 'reviewing' : ''}"><div class="main-stack">${lobby?rulesPanel()+rhythmPanel()+lineupPanel()+weatherSettings():weatherCard()+beginnerGuide()}${main}</div>
    <aside class="side-stack">${isHost() ? hostPanel() : privatePanel()}${management()}${invitePanel()}${logsPanel()}</aside></main>${commandBar()}${footer()}</div>`;
  for(const [key,open,values] of previousTools){
    const panel=$(key);if(!panel||!open)continue;
    panel.open=true;
    if(key==='.kit'||key==='.say-free'||key==='.secret-talk'||key==='.strategies')panel.querySelectorAll('select').forEach((s,i)=>{
      if(values[i]&&[...s.options].some(o=>o.value===values[i]))s.value=values[i];
    });
  }
  if(state.options?.ordered&&phase==='discussion'){
    const id=state.council?.floor;
    if(id&&state.you&&state.you.id!==id)for(const b of root.querySelectorAll('[data-action="speak"],[data-action="stratagem"],[data-action="propose"],[data-action="question"],[data-action="debate"],[data-action="cite-send"]')){
      b.disabled=true;b.title='当前由'+heroName(id)+'发言';
    }
  }
  if(winner && state.recap)updateBranch(true);
  markEntrances();
  if (focusId) $(`[data-field="${focusId}"]`)?.focus({preventScroll:true});
  if (selectedActor) $('#actor-select')?.focus({preventScroll:true});
  updateClock();
}
function updateClock() {
  if($('#dispatch')?.open && $('#mail-channel')?.querySelector('option[value=farewell]')&&state?.chat?.until<=Date.now()+serverOffset)showDispatch();
  if (!state || !$('#clock')) return;
  score.sync();
  followFloor();
  const el = $('#clock');
  if (state.duration) {
    const now = state.timerPausedAt ?? (Date.now() + serverOffset);
    const elapsed = Math.max(0, now - state.phaseStartedAt - state.timerPausedMs);
    const left = Math.max(0, state.duration - Math.floor(elapsed / 1000));
    el.textContent = [Math.floor(left/60), left%60].map(n => String(n).padStart(2,'0')).join(':');
    el.classList.toggle('expired', left === 0);
    $('#clock-label').textContent = state.auto ? state.timerPausedAt != null ? '对局已暂停'
      : !left && !state.autoCollected && (state.phase === 'night' || voting()) ? '等候补交'
        : state.autoCollected ? '即将锁定' : '自动推进'
      : state.timerPausedAt ? '主持人已暂停' : !left ? '等待主持人推进' : '阶段参考计时';
  }
  $('#offline').hidden = connected;
  $('#connection').textContent = solo ? soloNote() : connected ? '● 服务已连接'+(roundTrip==null?'':' · '+roundTrip+' ms') : '● 连接中断，正在重连';
  $('#connection').classList.toggle('bad', !connected);
  if($('#table-check'))$('#table-check').textContent=!connected?'网络中断，请重连':roundTrip==null?'正在检查连接':roundTrip>650?'网络较慢，建议检查连接再准备':'已连接 · 往返 '+roundTrip+' ms';
  if($('#ping'))$('#ping').textContent=!connected?'重连中':roundTrip==null?'测速中':roundTrip+' ms';
}
function rules() {
  const legacy = state?.rulesVersion === '0.2';
  $('#rules-content').innerHTML = `<div class="rule-section"><h3>一、八将一席 · V${esc(state?.rulesVersion || currentRules)}</h3>
    <p>八位玩家可用「传书」讨论，也可约好语音通话。可另请一位朋友主持，也可选择自动主持，房主自己入席。公开武将、秘密阵营分别随机分配，六名盟军对两名互相认识的内应。每名武将的技能每局限一次。</p>
    <p>盟军放逐所有内应即获胜。存活内应人数达到或超过盟军，内应获胜。出局者公开阵营，留 15 秒遗言后观战。</p>
    <h3>二、入席与夜间行动</h3><p>八人准备好后发牌。大家私下读完密令，再开启 45 秒的第一夜。每人确认个人行动，内应还需共同选定一个盟军目标和一名执行者，任一在场内应可提交团队选择。</p>
    <p>先结算断喝，再处理情报、守义和暗杀。当夜阵亡者已提交的技能照常结算，被打断也消耗次数。天亮后请私下查看情报。</p>
    <p><strong>内应密谋</strong>　夜间打开密令，可选分头指认、集火、牺牲自己、掩护、劝战、离间或观望。向同伴提议后等待答复，改提会替换旧方案。只有本夜的存活内应能操作。密谋不会自动提交夜袭或代替真人投票。</p>
    <h3>三、军议与投票</h3><p>白天依次发言、自由讨论。曹操可在军议时发动挟令，吕布可发起搦战限定候选人。每人可自投、弃票或在锁票前改票。</p>
    ${!state || hasOrders() ? `<p><strong>军令状</strong>　军议时每名存活者可以公开立状，每局一次。可判断他人的阵营、昨夜是否行动，或承诺自己的首投。提交夜间技能或执行暗杀均算行动，被断喝打断也算。仅确认保留技能不算。</p>
    <p>立状不代替投票，也不会限制改票。终局按日对照事实，只看锁定的首投，不看加投。事后搦战导致原目标不可选，或未交票被主持人按弃票结算，均为免评。结果不改变胜负。</p>` : ''}
    ${legacy ? '<p>锁票后、公开前，貂蝉可交换两名存活者的投票目标。票权留在投票人身上。平票或全员弃票时无人出局。</p>' : `<p>首投锁票后，貂蝉在开票前指定另外两名存活者。两人同投一人，该人总票数减一，涉及曹操也只减一。弃票不算命中。猜错消耗技能，跳过则保留。</p>
    <p>最高正票数并列时，按座次各自辩 20 秒，再由全部存活者向并列者加投一次。加投每人一票，不再发动挟令和离间。加投仍平票，或任一轮全员弃票，则无人出局。</p>`}
    <p>确定唯一放逐人选后，刘备可以替别人出局。只亮出实际出局者的阵营，然后判断胜负。军议票簿可逐日回看。</p>
    <h3>四、武将技能</h3>${state ? state.heroes.map(h => `<div class="rule-hero"><strong>${h.name} · ${h.skill} ${h.style ? "「"+h.style+"」" : ""}</strong><p>${esc(h.text)}${state.players.find(p=>p.heroId===h.id)?.pace?` · 本局节奏 ${state.players.find(p=>p.heroId===h.id).pace}`:""}</p></div>`).join('') : '<p>曹操加票、刘备替死、诸葛亮比较阵营、司马懿观察行动、关羽守护、张飞干扰、吕布限定候选、貂蝉猜票。进房后可在这里查看详细规则。</p>'}
    <h3>五、主持与演示</h3><p><strong>自动主持</strong>　全员准备后自动发牌。私下查看身份并确认已读，大家读完后进入第一夜。缺夜间行动、团队选择或选票时等待补交。收齐后最多留 5 秒修改。军议和自辩到时推进，离间和共患难逾时保留技能。房主可暂停计时或提前结束军议及本轮结算。</p>
    <p><strong>新将顺序</strong>　夜间先断喝，再守义，最后龙胆。白天反间只公开是否一致。锁票后依次为离间、制衡或平票自辩、加投、共患难。郭嘉出局且胜负未定时才能发动遗计。</p>
    <p><strong>围桌军议</strong>　金框标出发言席，点左右箭头翻看发言。主持人或多人房主可点将，平票时按自辩顺序自动聚焦。切到「席位详情」可核对完整信息。</p>
    <p><strong>追问与表态</strong>　存活玩家默认每天可发言三次。点击武将头像选择「当面质询」，可问夜间行动、立状意愿，或对照他过去的票向和前后表态。选「我要发言」可以指控、辩解、保人、拉票、揭穿或试探。对智能演示席的追问、质疑、支持也计入次数。同一武将的每种问法每天限一次。拉票会公开首投意向，揭穿可以引用以往说法与首投的出入。</p>
    <p><strong>单人演武</strong>　准备时选择难度和挑战。初出茅庐的军议为 60 秒，自由练习首夜免遭暗杀。其他三档默认军议 30 秒。运筹帷幄和天纵奇才的盟军陪练会从合法线索推测双内应组合，可在终局查看。挑战目标与阵营胜负分别结算。通关标记取自当前浏览器最近 200 局战绩。</p>
    <p><strong>每日演武</strong>　北京时间零点更新战役与难度。同日可重试，其他席位随机分配身份。完成一局记录参与天数，最高三星。选择普通关卡或切换难度后退出每日模式。</p>
    <p><strong>战场风云</strong>　自由练习或多人准备时可启用风云模式，或勾选事件。每局最多两件，每天最多一件。固定挑战关闭事件。大雾延迟公布首投明细，急令缩短军议，夜谈增加一次发言，会盟增加一次提议，军纪公示首投履约，流言重提原话，神速缩短离间、制衡和共患难窗口，战鼓多一轮自辩。</p>
    <p><strong>亲自入席与智能演示席</strong>　单人练习默认开启「智能推理」演示席：各演示席仅依据自己合法可见的公开票簿、军令状和私密查验情报，会主动发动夜间技能、在「帐前议事」发表推理线索或平票自辩、立军令状并按线索投票，并在合适时机触发挟令、搦战、离间与共患难。房主在大厅阶段也可切换回「基础随机」模式。</p>
    <p><strong>军情簿与对质</strong>　入席读牌后从顶栏打开军情簿。公议按席查阅票向与军令状，关系图显示公开交谈和投票。白天点「引用对质」可引用发言、原票、加投或军令状，回应与追问共用当日发言机会。终局在复盘里选择日期，可改一张票试算。</p>
    <p><strong>秘密锦囊</strong>　自由对局可开启，每席一张，军议时在「你的行动」拆开。无懈可击自动抵消一次针对自己的锦囊。瞒天过海延至次日揭票，隔岸观火只向本人报告是否同投一人。声东击西免评当日投票军令状。借刀杀人点名两席，请前者评价后者。反客为主可免费反问质询者。以逸待劳多一次发言，釜底抽薪阻止一席发起新盟约。</p>
    <p><strong>私密推理笔记与新手引导</strong>　可在私记标记「高疑 / 可疑 / 待核 / 可信 / 已验」。已验是个人笔记。标记和收藏仅存本机当前标签页，切后台自动隐蔽，开新局单独记录。${guideOff ? '<button type="button" class="secondary small" data-action="show-guide" style="margin-left:8px">重新开启新手引导</button>' : ''}</p>
    <p><strong>人工主持</strong>　计时仅供参考。共享屏幕时使用公开视图。停止共享后可打开私密视图，选择武将代操作。撤销可回退上一步结算或公开技能，已经看到的情报无法收回。换人或重新准备后不能撤回旧局。</p>
    <p>「吕布挑战关羽」可直达首日军议。点击「发动搦战」，七名存活者都可投两人之一或弃票。回看演出只在本机播放。要挑战其他武将，请打开私密视图，选吕布代为发动。</p>
    <p>单人演示可自动填入演示席位的夜间确认与选票。想试指定技能，可在私密视图手动代填，再自动补齐。遇到离间或共患难，主持人可代为发动或选择跳过。</p>
    ${!state || hasOrders() ? '<p>军议时点「演示席立状」可让最多两名演示玩家表态。自动立状和自动投票各自随机选择，便于比较不同结果。撤销可收回上一次立状，已读到的信息无法收回。</p>' : ''}</div>`;
  $('#rules').showModal();
}
document.addEventListener('input',e=>{const k=e.target.dataset?.field;if((k==='words'||k?.startsWith('letter'))&&state?.you)currentForm()[k]=e.target.value});
document.addEventListener('keydown', event => {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  const el = event.target.closest?.('.secret-envelope[data-action="toggle-secret"]');
  if (!el) return;
  event.preventDefault();
  el.click();
});
document.addEventListener('change', event => {
  const el = event.target;
  if(el.dataset?.dub)return importPactDub(event);
  if(['branch-round','branch-voter'].includes(el.id))return updateBranch(true);
  if (el.id === 'actor-select') { actorId = el.value; return renderGame(); }
  const key = el.dataset.field;
  if (key === 'floor') return act({type:'floor',playerId:el.value || null},roomClient.step(state));
  if (!key || !actor()) return;
  const f = currentForm();
  f[key] = el.type === 'checkbox' ? el.checked : el.value;
  if(state.phase==='night')markNight();
  if (key === 'voteTarget')refreshBallot(f.voteTarget);
  if (key === 'orderKind' && !orderTargets(f.orderKind, actor().id).includes(f.orderTarget)) f.orderTarget = '';
  if (key === 'intent') f.speakTarget = '';
  if (['useSkill','orderKind','orderTarget','intent','speakTarget','pactKind'].includes(key)) renderGame();
});
document.addEventListener('click', async event => {
  const b = event.target.closest('[data-action]');
  if (!b || b.disabled) return;
  const type = b.dataset.action;
  if(type==='pact-preview')return pactCue(b.dataset.id,true);
  if(type==='pact-clear'){try{localStorage.removeItem('miyi.dub.'+b.dataset.id);voice.forget(b.dataset.id);showMix()}catch{toast('本机存储不可用')}return}
  if(type==='cases')return caseMenu();
  if(type==='case-open')return openCase(Number(b.dataset.n));
  if(type==='analysis-open')return analysisDialog();
  if(type==='rating-save')return saveRating();
  if(type==='battle-save')return saveBattle(b);
  if(type==='report-save')return exportReport();
  if(type==='analysis-close')return $('#analysis-dialog')?.close();
  if(type==='setup-room')return setupRoom();
  if(type==='load-room')return setupRoom(savedTable());
  if(type==='dispatch')return showDispatch();
  if(type==='ballot-pick'||(type==='point'&&voting()&&$('[data-field=voteTarget]'))){
    const field=$('[data-field=voteTarget]'),id=b.dataset.id;
    if(!field||![...field.options].some(o=>o.value===id))return toast('该席不在本轮候选范围内');
    field.value=id;currentForm().voteTarget=id;refreshBallot(id);
    if(type==='point')jumpPanel('#action-panel');return;
  }
  if(type==='point')return pointSeat(b.dataset.id);
  if(type==='jump')return jumpPanel(b.dataset.id);
  if(type==='learn')return teach(0);
  score.unlock();
  if(type.startsWith('reel-')){
    const slider=$('#frame-seek'),play=$('[data-action="reel-play"]'),i=Number(slider.value);
    clearInterval(reelTimer);
    const pause=play.textContent==='暂停';play.textContent='播放';
    if(type==='reel-open')return moveReel(i);
    if(type!=='reel-play')return moveReel(i+(type==='reel-next'?1:-1));
    if(!pause){
      if(i>=Number(slider.max))moveReel(0);
      play.textContent='暂停';
      reelTimer=setInterval(()=>{if(!slider.closest('details').open){clearInterval(reelTimer);play.textContent='播放';return}moveReel(Number(slider.value)+1)},3000);
    }
    return;
  }
  if(type==='pace'){
    pace=b.dataset.id;try{window.localStorage?.setItem('miyi.effects',pace)}catch{}
    closeScenes();showMix();if(state)renderGame();return;
  }
  if(type==='lite'){
    lite=!lite;try{window.localStorage?.setItem('miyi.light',lite?'1':'0')}catch{}
    closeScenes();if($('#mix-dialog')?.open)showMix();return state?renderGame():renderLanding();
  }
  if(type==='propose'&&!busy){
    const f=currentForm();
    return act({type,kind:f.pactKind||'ally',target:f.pactTarget,peer:f.pactPeer},roomClient.step(state),'已公开提议');
  }
  if(['seal','refuse'].includes(type)&&!busy)return act({type:'answerPact',id:b.dataset.id,accept:type==='seal'},roomClient.step(state),'已答复');
  if(type==='debate'&&!busy)return act({type,id:b.dataset.id,move:b.dataset.move},roomClient.step(state),'请诸位议一议');
  if(type==='cite-open'){
    const {kind,id,day,actor}=b.dataset;
    const menu=document.createElement('span');menu.className='citation-menu';
    const choices={why:'追问依据',counter:'要求旁证',accept:'暂时接受',accuse:'公开指控'};
    menu.innerHTML='<small>向'+esc(heroName(actor))+'引用第 '+Number(day)+' 日记录 · 占一次发言</small>'+
      Object.entries(choices).map(([k,v])=>'<button class="secondary small" data-action="cite-send" data-kind="'+kind+'" data-id="'+esc(id)+'" data-day="'+Number(day)+'" data-mode="'+k+'">'+v+'</button>').join('');
    b.replaceWith(menu);return;
  }
  if(type==='cite-send'){
    if(busy)return;
    const {kind,id,day,mode}=b.dataset;
    closeBook();
    return act({type:'confront',ref:{kind,id,day:Number(day)},mode},roomClient.step(state),'已引用公开记录');
  }
  if(type.startsWith('book'))return handleBook(type,b.dataset);
  if(type==='gallery')return gallery(b.dataset.id);
  if(type==='audition'){sfx.warm();return voice.play(councilVoices[b.dataset.id][0],0)}
  if(type==='gallery-close'){voice.stop();return $('#gallery').close()}
  if(type==='gallery-preview'){sfx.warm();voice.preload();return playSkillScene(b.dataset.id,true,null,true);}
  if(type==='save-profile')return saveProfile();
  if(type==='load-profile')return loadProfile();
  if(type==='wear')return wear(b.dataset.hero);
  if (type === 'career') return showCareer(b.dataset.filter);
  if (type === 'close-career') return $('#career-dialog').close();
  if (type==='mix') return showMix();
  if (type==='close-mix') {voice.stop();return $('#mix-dialog').close()}
  if (type !== 'toggle-sfx') { sfx.warm(); voice.preload(); }
  if (type === 'skip-duel') return closeDuel();
  if (type === 'replay-duel') return playDuel(true);
  if (type === 'skip-skill-scene') return closeSkillScene();
  if (type === 'replay-skill') return playSkillScene(b.dataset.kind, true, b.dataset.day ? Number(b.dataset.day) : null);
  if (type === 'skip-reveal') { revealTallyId = null; clearTimeout(revealTimer); return renderGame(); }
  if (type === 'toggle-sfx') {
    muted = !muted;
    updateMix();
    try { window.localStorage?.setItem('miyi.mute', muted ? '1' : '0'); } catch {}
    if (muted) voice.stop();
    else sfx.play('wood');
    return state ? renderGame() : renderLanding();
  }
  if (type === 'hide-guide' || type === 'show-guide') {
    guideOff = type === 'hide-guide';
    try { window.localStorage?.setItem('miyi.guideOff', guideOff ? '1' : '0'); } catch {}
    if (type === 'show-guide') $('#rules')?.close();
    return state ? renderGame() : renderLanding();
  }
  if (type === 'switch-board') { gridMode = !gridMode; return renderGame(); }
  if (type === 'speech-prev' || type === 'speech-next') {
    const list = state.council.speeches;
    const index = list.findIndex(s => s.id === $('.floor')?.dataset.line);
    pinnedSpeech = list[(index + (type === 'speech-next' ? 1 : -1) + list.length) % list.length].id;
    renderGame();
    $(`[data-action="${type}"]`)?.focus?.({preventScroll:true});
    return;
  }
  if (type === 'toggle-notes') {
    notesVisible = !notesVisible;
    return renderGame();
  }
  if (type === 'cycle-note') {
    const id = b.dataset.id;
    if (!id) return;
    notesVisible = true;
    const cur = notes.get(id) || '';
    const next = NOTE_CYCLE[(NOTE_CYCLE.indexOf(cur) + 1) % NOTE_CYCLE.length];
    if (next) notes.set(id, next); else notes.delete(id);
    saveNotes();
    sfx.play('wood');
    return renderGame();
  }
  if (type === 'rules') return rules();
  if (type === 'close-rules') return $('#rules').close();
  if (type === 'toggle-secret' && secretReveal || type === 'toggle-host' && hostReveal) return away();
  if (busy || confirmResolve) return;
  if (['tab-create','tab-auto','tab-join'].includes(type)) {
    entryTab = type.slice(4);
    if (entryTab !== 'join') history.replaceState({}, '', '/');
    return renderLanding();
  }
  if(type==='friends-help')return confirmBox('好友开房 · 局域网','在项目文件夹双击 start.cmd，保持窗口开启。选择人工或自动主持建房，复制大厅中的局域网邀请链接，或请同一网络的好友扫码入席。此离线页仅供单人使用。');
  if(['direct-play','direct-daily','direct-march'].includes(type)){
    if(seats.length&&!await confirmBox('开启新局','会替换本标签页的上一局，独立剧情和征战记录保留。'))return;
    await enterRoom(()=>roomClient.createAuto('练习玩家',true,true));
    if(state?.phase!=='lobby'||!state.practice)return;
    if(type==='direct-march'){const el=$('.conquest');el.open=true;return jumpPanel('.conquest')}
    if(type==='direct-daily'&&!await act({type:'daily'},roomClient.step(state)))return;
    return act({type:'ready',ready:true},roomClient.step(state));
  }
  if(type==='chronicle'){if(state)leave();return showStory()}
  if(type==='chronicle-back')return renderLanding();
  if(type==='chronicle-play'){
    const n=Number(b.dataset.n),saved=roomClient.storyInfo();
    if(n>=0&&saved.current!=null&&!await confirmBox('重新开战','会覆盖未完的剧情对局，已解锁的关卡和称号保留。'))return;
    return enterRoom(()=>roomClient.storyStart(n,b.dataset.route));
  }
  if(type==='march-load'){
    if(await confirmBox('继续征战','将载入本机最近的征战进度，替换当前标签页的练习。'))return enterRoom(()=>roomClient.resumeMarch());
    return;
  }
  if (type === 'resume') return enterRoom(() => seats[Number(b.dataset.index)]);
  if (['create-demo','create-duel','create-practice'].includes(type)) {
    if (solo && seats.length && !await confirmBox('开始新的演示', '这会替换当前标签页保存的上一局，是否继续？')) return;
    if (type === 'create-practice') return enterRoom(() => roomClient.createAuto('练习玩家', true, true));
    return enterRoom(() => roomClient.create('演示主持', true), type === 'create-duel');
  }
  if (!state) return;
  if (type === 'home') return leave();
  if (type === 'retry') return refresh();
  if (type === 'copy-invite') return copyInvite(Number(b.dataset.index));
  if (type === 'toggle-secret') { secretReveal = true; sfx.play('paper');sfx.play(state.you?.faction==='ally'?'seal-ally':'seal-spy');renderGame();$('.secret-scroll')?.classList.add('fresh-letter');return; }
  if (type === 'toggle-host') {
    if (await confirmBox('打开主持私密视图', '将显示所有阵营、私密行动与代操作面板。请先停止屏幕共享。')) {
      hostReveal = true;
      renderGame();
    }
    return;
  }
  if(type==='branch-run'||type==='branch-reset')return updateBranch(type==='branch-reset');
  if(type==='review-link' && state.phase==='ended')return $('#review-links').innerHTML=relations(b.dataset.id);
  if (type === 'select-day') {
    ballotDay = Number(b.dataset.day);
    renderGame();
    if (b.classList?.contains('honor') || b.classList?.contains('battle-star')) $('.review .ledger-days')?.scrollIntoView({block:'center'});
    return;
  }
  const expected = roomClient.step(state);
  const send = (data, message) => act(data, expected, message);
  const ask = async (title, text, data) => { if (await confirmBox(title, text)) await send(data); };
  switch (type) {
    case 'depart':return ask('确认离席','原凭证将失效，可凭令重新入席。',{type});
    case 'handover':return ask('移交房主','继续以普通玩家身份对局。',{type,id:b.dataset.id});
    case 'daily':return send({type});
    case 'level':
    case 'mission':
      return send({type:'practiceSettings', difficulty:type === 'level' ? b.dataset.id : state.training.difficulty,
        mission:type === 'mission' ? b.dataset.id : state.training.mission});
    case 'march':{
      const hero=$('#march-hero')?.value;
      if(hero&&roomClient.marchInfo()&&!await confirmBox('重新出征','新征程将覆盖上次征战存档，保留最佳纪录。'))return;
      return send({type,hero,reward:b.dataset.reward});
    }
    case 'swapKit':return send({type});
    case 'rewind':return send({type,index:Number(b.dataset.index)});
    case 'kits':return send({type,on:!state.kits});
    case 'releasePact':return send({type,id:b.dataset.id,answer:b.dataset.answer});
    case 'oneBot':return send({type});
    case 'exchange':return send({type,id:b.dataset.id});
    case 'exchangeReply':return send({type,id:b.dataset.id,accept:b.dataset.accept==='yes'});
    case 'rhythm':return send({type,mode:b.dataset.id});
    case 'preset':return send({type,preset:b.dataset.id},'规则已更新，请重新准备');
    case 'events':return send({type,mode:b.dataset.mode,keys:Array.from(document.querySelectorAll('.omen-pool input:checked'),e=>e.value)},'已调整玩法');
    case 'scheme':return send({type,mode:$('#scheme-mode').value,target:$('#scheme-target').value,previous:b.dataset.id||null});
    case 'answerScheme':return send({type,id:b.dataset.id,accept:b.dataset.answer==='yes'});
    case 'question': return send({type:'question',speechId:b.dataset.id,move:b.dataset.move},'对方已回应，详见帐前议事');
    case 'stratagem':return send({type,kind:$('#trick-kind').value,target:$('#trick-target').value});
    case 'whisper':{
      const row=b.closest('.talk-row'),mode=b.dataset.mode;
      const id=b.dataset.id;
      const data={type,id,mode:mode||row.querySelector('.talk-mode').value,target:row.querySelector('select.talk-target')?.value};
      if(!mode){
        data.index=Number(b.dataset.index);data.text=row.querySelector('input').value.trim();
        if(!data.text)return toast('请先写下要说的话');
        if(data.mode!=='talk'&&!data.target)return toast('请选所谈武将');
      }
      const draft=currentForm();if(await send(data)){delete draft['letter'+id];renderGame()}return;
    }
    case 'parse-speech':{
      const f=currentForm();f.words=$('[data-field=words]').value.trim();
      if(!f.words)return toast('请先写一句话');
      const seats=alive().filter(p=>p.id!==state.you.id).map(p=>({...p,name:getHero(p.heroId).name}));
      f.parsed=readCouncil(f.words,seats,state.council.speeches.at(-1)?.actor,state.pastCouncils,state.day);f.checked=f.words;
      return renderGame();
    }
    case 'confirm-speech':{
      const f=currentForm(),value=k=>$('[data-field='+k+']').value;
      if(f.checked!==value('words').trim())return toast('文字改过了，请重新识别');
      const intent=value('speechIntent'),target=value('speechFirst'),peer=intent==='accuse'?value('speechPeer'):'';
      if(!intent||intent!=='defend'&&!target)return toast('请确认意图与对象');
      if(await send({type:'speak',intent,target,peer,words:f.checked},'发言已公开')){delete f.parsed;delete f.words;renderGame()}return;
    }
    case 'speak': {
      const form = currentForm();
      return send({type:'speak', intent:form.intent || 'accuse', target:form.speakTarget},'发言已公开');
    }
    case 'read-card':
      if (!secretReveal) return;
      conceal();
      renderGame();
      return send({type:'readCard'});
    case 'fill-bots': return ask('补齐演示席', '演示席会自动准备、行动和投票。全员准备后立即发牌。', {type:'fillBots'});
    case 'toggle-bot-mode': return send({type:'botMode', smartBots: !state.smartBots}, `演示席已切换为「${state.smartBots ? '基础随机' : '智能推理'}」`);
    case 'fast-forward': {
      const action = {type:'fastForward'};
      if (onePlayer()) return send(action);
      return state.phase === 'discussion' ? ask('提前开启投票', '这会结束所有人的军议和立状时间，进入投票。', action)
        : ask('提前进入下一夜', '确认大家已看过票簿、说完遗言。', action);
    }
    case 'demo-duel': return send({type:'demoDuel'});
    case 'cast-duel': {
      const skill = quickDuel();
      if (skill) return send(skill);
      return;
    }
    case 'guard-generals':
      selection=null;
      return send({type:'lineup',mode:'custom',ids:['diao','guan','guo','sun','zhang','zhao','zhou','zhuge']},'守义援军已入选');
    case 'all-stars':
      selection=null;
      return send({type:'lineup',mode:'custom',ids:['xiang','xun','huang','jia','liu','guan','zhou','cao']},'孙尚香、荀彧、黄忠、贾诩已入选');
    case 'new-generals':
      selection=null;
      return send({type:'lineup',mode:'custom',ids:['guo','liu','lv','sun','zhang','zhao','zhou','zhuge']},'赵云、周瑜、郭嘉、孙权已入选');
    case 'lineup':
      if(b.dataset.id==='custom'){selection=state.lineup.ids.length?[...state.lineup.ids]:state.heroes.slice(0,8).map(h=>h.id);return renderGame();}
      selection=null;
      return send({type:'lineup',mode:b.dataset.id});
    case 'roster-toggle': {
      const id=b.dataset.id;
      if(selection.includes(id))selection=selection.filter(x=>x!==id);
      else if(selection.length<8)selection.push(id);
      else return toast('请先移除一位武将');
      return renderGame();
    }
    case 'roster-cancel':selection=null;return renderGame();
    case 'roster-apply':{
      const ids=selection;selection=null;return send({type:'lineup',mode:'custom',ids});
    }
    case 'pick-hero':return send({type:'pickHero',hero:b.dataset.id});
    case 'ready': return send({type, ready: !person(state.you.id).ready});
    case 'kick': return ask('移出席位', `将 ${person(b.dataset.id).name} 移出准备房间？`, {type, playerId:b.dataset.id});
    case 'fill-demo': return ask('补足演示席位', '空位将填入标为 DEMO 的演示玩家。需要让真人入席时，可以先移出演示玩家。', {type:'demoFill'});
    case 'start': return ask('发放身份', '即将随机分配八将和阵营。请每人私下查看密令，读完牌后由你开启第一夜。', {type});
    case 'next': {
      if (Date.now() - lastAdvance < 550) return toast('已进入新阶段。请核对进度，再点一次继续。');
      const missing = state.phase === 'night' || voting() ? outstanding() : [];
      if (missing.length) return ask('提前结算', `${missing.map(p => p.name).join('、')} 尚未${voting() ? '投票，将按弃票处理。' : '确认个人行动，将保留技能。'}确定继续？`, {type, force:true});
      return send({type});
    }
    case 'demo-auto': return send({type:'demoAuto'}, '已补齐演示席位的行动');
    case 'demo-declare': return send({type:'demoDeclare'}, '演示席已立状，投票仍由各席自行决定');
    case 'undo': return ask('撤销上一步', '将撤回最近一次推进、结算、公开技能或立状。已经看到的情报无法收回，请先和大家确认。', {type});
    case 'reset': return ask('保留席位，重开本局', `将清空本局行动、军令状与复盘。真人玩家重新准备后，可按 V${currentRules} 规则发牌。`, {type});
    case 'timer': case 'timer-restart': return send({type:'timer', mode:type === 'timer' ? 'pause' : 'restart'});
    case 'skip-skill': return isHost() ? ask('跳过技能窗口', '请先与对应玩家确认。密选未收齐会作废，遗计跳过后无法再发动。', {type:'skipSkill'}) : send({type:'skipSkill'});
  }
  const a = actor();
  if (!a) return;
  const f = currentForm(), h = getHero(a.heroId), acting = isHost() ? {actAs:a.id} : {};
  const targets = h.type === 'none' ? [] : [f.target1, f.target2,f.target3].filter(Boolean);
  if(type==='card')return send({type,...acting,ids:Array.from(document.querySelectorAll('.kit-choice'),s=>s.value)},'锦囊已发动');
  if(type==='cardAnswer')return send({type,...acting,stance:Number(b.dataset.n)});
  if (type === 'submit-night') {
    const used = !!f.useSkill, heroId = h.id, epoch = privacyEpoch, step = state.stepId;
    const ok = await send({type:'night', ...acting, useSkill:used, targets:used ? targets : []}, '个人行动已提交');
    if (ok && !isHost() && epoch === privacyEpoch && step === state?.stepId && secretReveal && !document.hidden) {
      if (used && privateNight(heroId)) {
        if (state.options?.effects!=='off'&&reducedMotion?.matches) { sfx.skill(heroId); voice.play(heroId); }
        else playSkillScene(heroId);
      } else sfx.play('wood');
    }
    return;
  }
  if (type === 'submit-attack') {
    if (!f.attackTarget || !f.executor) return toast('请选择目标和执行者');
    return send({type:'attack', ...acting, attackTarget:f.attackTarget, executor:f.executor, expectedAttackRevision:f.attackRevision}, '已提交团队选择');
  }
  if (type === 'submit-vote'&&state.preset==='beginner'&&(!f.voteTarget||f.voteTarget===a.id))
    return ask('核对选票',f.voteTarget?'你选择了自己。确认投自己一票吗？':'没有选择武将。确认弃票吗？',{type:'vote',...acting,target:f.voteTarget||null});
  if (type === 'submit-vote') { sfx.play('wood'); return send({type:'vote', ...acting, target:f.voteTarget || null}, '选票已提交，锁定前可以修改'); }
  if (type === 'declare') {
    const data = {type, ...acting, kind:f.orderKind, target:f.orderKind === 'abstain' ? null : f.orderTarget};
    if (data.kind !== 'abstain' && !orderTargets(data.kind, a.id).includes(data.target)) return toast('请重新选择立状目标');
    return ask('公开立下军令状', `${label(a.id)}「${orderWords(data)}」。全桌立即可见，每局一次。立状后仍须投票，终局再核对。`, data);
  }
  if (type === 'suspect') return send({type, ...acting, target:f.target1},'密选已提交');
  if (type === 'use-skill') {
    const data = {type:'skill', ...acting, targets};
    if (h.id === 'liu') return ask('发动共患难', `刘备将代 ${label(state.lastVote.candidate)} 出局，并公开自己的阵营。`, data);
    return send(data, h.id === 'lv' ? '' : '技能已发动');
  }
});
async function boot() {
  const room = roomParam(), current = roomClient.current();
  if (room) entryTab = 'join';
  try { info = await roomClient.info(); }
  catch (error) {
    info.remote = new URLSearchParams(location.search).has('invite');
    toast(error.message);
  }
  const matches = roomClient.saved().filter(s => s.code === room);
  const knownTab = current && (!room || current.code === room) &&
    !(current.kind === 'host' && new URLSearchParams(location.search).has('invite'));
  const resume = knownTab ? current : matches.length === 1 && matches[0].kind === 'player' ? matches[0] : null;
  if (resume) await enterRoom(() => resume);
  else renderLanding();
  if (!solo) setInterval(refresh, 1200);
  else setInterval(() => {
    if (!state?.auto || !state.duration || state.timerPausedAt != null) return;
    if (Date.now() >= state.phaseStartedAt + state.timerPausedMs + state.duration * 1000 &&
        (state.autoCollected || (state.phase !== 'night' && !voting()))) refresh();
  }, 250);
  setInterval(updateClock, 500);
}


// A scripted table, isolated from saved practice games and live rooms.
const academy=[
 ['奉命入营','拆开密令','八人中六名盟军、两名内应。阵营与武将分开发放。你扮演诸葛亮，身份只给自己看。'],
 ['夜观天象','观星 · 点曹操','首夜，查验两名其他武将的阵营是否相同。先点曹操。'],
 ['夜观天象','观星 · 再点刘备','点刘备，再将两人的阵营作比较。观星每局只能使用一次。'],
 ['帐前军议','听取军议','观星结果为阵营不同。关羽昨夜守护成功，无人阵亡。刘备说自己是盟军，曹操却说他俩同阵营。'],
 ['疑云初现','标记高疑 · 曹操','点曹操，在军情簿中将他记为高疑。这个标记只有你能看见。'],
 ['舌战群儒','引用对质','曹操说「我和刘备同属盟军」。这与观星结果不符，引用他的原话，要求提供旁证。'],
 ['军令如山','立状 · 首投曹操','曹操改口「我只是猜测」。当众许诺你的票向。立状后仍需亲自投票。'],
 ['军令如山','投票 · 曹操','现在投出放逐票。锁票前可以改票，结算时按首投核对军令状。'],
 ['军令如山','投票 · 貂蝉','曹操以五票出局，亮明内应。次夜张飞阵亡，司马懿查到貂蝉有行动。貂蝉只能白天用技能，夜里行动意味着她执行了暗杀。'],
 ['真相大白','重温教学','盟军获胜。第一日观星拆穿曹操与刘备同阵营的说法。次日貂蝉四票出局。下次遇到公开查验报告，要记得报告人也可能说谎。']
];
let teachHints=true;
function teach(step){
 const chapter=[1,2,2,3,4,5,6,6,6,7][step], [title,label,body]=academy[step];
 const ids=['cao','liu','sima','guan','zhang','lv','diao','zhuge'];
 const target=({1:'cao',2:'liu',4:'cao',7:'cao',8:'diao'})[step];
 let dialog=$('#academy');
 if(!dialog){
  dialog=document.createElement('dialog');dialog.id='academy';dialog.setAttribute('aria-label','初入军营');document.body.append(dialog);
  dialog.addEventListener('click',e=>{
   const b=e.target.closest('[data-lesson]');if(!b)return;
   const k=b.dataset.lesson;
   if(k==='exit'){dialog.close();return}
   if(k==='hint'){teachHints=!teachHints;teach(Number(dialog.dataset.step));return}
   if(k==='wrong'){dialog.querySelector('output').textContent='再看一下线索，'+academy[Number(dialog.dataset.step)][1]+'。';return}
   teach((Number(dialog.dataset.step)+1)%academy.length);
  });
 }
 dialog.dataset.step=step;
 const seats=ids.map(id=>{
  const hero=galleryHeroes.find(g=>g.id===id),out=step>=8&&['zhang','cao'].includes(id)||step===9&&id==='diao';
  const status=out||step===9?(['cao','diao'].includes(id)?'内应':'盟军'):id==='zhuge'&&step?'你 · 盟军':id==='cao'&&step>=5?'高疑':id==='cao'&&step===2?'已选':'';
  return '<button class="'+(target===id&&teachHints?'lit':'')+'" data-lesson="'+(target===id?'next':'wrong')+'" '+(!target||out?'disabled':'')+'><i class="speech-avatar hero-'+id+'"></i>'+hero.name+'<small>'+status+'</small></button>';
 }).join('');
 dialog.innerHTML='<div class="panel-head"><span>初入军营 · '+chapter+' / 7</span><button class="small secondary" data-lesson="hint">'+(teachHints?'关闭':'开启')+'提示</button><button class="small secondary" data-lesson="exit">'+(step===9?'完成教学':'跳过')+'</button></div><progress max="10" value="'+(step+1)+'"></progress><h2>'+title+'</h2><div class="training-table">'+seats+'</div><p>'+body+'</p><output></output>'+(target?'<strong>↑ '+label+'</strong>':'<button class="primary wide" data-lesson="next">'+label+'</button>')+'<small>教学演练 · 固定剧情，不计战绩</small>';
 if(!dialog.open)dialog.showModal();
}

function canPoint(p){return !!state.you&&p.alive&&!['ended','lobby','reading'].includes(state.phase)}
function commandBar(){
 if(!state.you||['reading','lobby','ended'].includes(state.phase))return '';
 const links=[...(state.you.card&&!state.you.card.spent&&state.phase==='discussion'?[['.kit','锦囊']]:[]),['.board-panel','席位'],['.private-panel','密令'],['#action-panel',voting()?'投票':'行动'],['.statement','发言'],...(state.preset!=='beginner'&&state.phase==='discussion'&&person(state.you.id)?.alive?[[ '.secret-talk','密谈']]:[]),['.diplomacy','盟约'],['.speeches','军议'],['.ledger','票簿']];
 return '<nav class="war-dock" aria-label="军议快捷栏">'+links.filter(([key])=>inCouncil()||!['.statement','.diplomacy','.speeches'].includes(key)).map(([key,title])=>'<button data-action="jump" data-id="'+key+'">'+title+'</button>').join('')+'<button data-action="book">军情簿</button></nav>';
}
function jumpPanel(key){
 if(key==='.secret-talk'&&$('.secret-talk'))$('.secret-talk').open=true;
 if(key==='.kit'&&$('.kit'))$('.kit').open=true;
 const el=$(key);
 if(!el)return toast('此阶段暂无该项操作');
 if(key==='.diplomacy'&&el.querySelector('.accord'))el.querySelector('.accord').open=true;
 if(key==='#action-panel'&&el.querySelector('.field-skill'))el.querySelector('.field-skill').open=true;
 el.scrollIntoView({block:'center',behavior:reducedMotion.matches?'instant':'smooth'});
 el.classList.add('point-lit');setTimeout(()=>el.classList.remove('point-lit'),1200);
}
function pointSeat(id){
 const seat=person(id);if(!canPoint(seat)||state.timerPausedAt)return;
 $('#point-menu')?.remove();
 const menu=document.createElement('dialog');menu.id='point-menu';
 const me=id===state.you.id,options=[];
 const field=k=>$('[data-field="'+k+'"]');
 const legal=k=>field(k)&&[...field(k).options].some(o=>o.value===id);
 const add=(k,label)=>options.push('<button class="secondary" data-pick="'+k+'">'+label+'</button>');
 for(const [k,label] of Object.entries({voteTarget:'选为投票目标',target1:'技能 · 第一目标',target2:'技能 · 第二目标',attackTarget:'夜袭目标',orderTarget:'军令状点名'}))if(legal(k))add(k,label);
 if(!me&&state.phase==='discussion'){
   if(state.council.questions?.[id]?.length&&seat.alive&&(freeInquiry()||myTurns().length<(state.turnLimit||3)))add('interrogate','当面质询');
   if(field('intent')){add('accuse','质疑');add('protect','声援')}
   if(field('pactKind')){add('vouch','担保');add('ally','邀约结盟')}
 }
 if(!me)add('mark','私密标记');
 menu.innerHTML='<div class="panel-head"><h2>'+esc(heroName(id))+' · '+seat.seat+' 号席</h2><button class="secondary small" data-pick="close">返回</button></div><p>'+esc(getHero(seat.heroId).text)+'</p><div class="pick-list">'+options.join('')+'</div><small>选择目标后请在行动栏确认。</small>';
 menu.onclick=e=>{
  const k=e.target.closest('[data-pick]')?.dataset.pick;if(!k)return;menu.close();
  if(k==='close')return;
  if(k==='interrogate')return askGeneral(id);
  if(k==='mark')return $('[data-action="cycle-note"][data-id="'+id+'"]')?.click()||undefined;
  const f=currentForm();let dest='#action-panel';
  if(['accuse','protect'].includes(k)){f.intent=k;f.speakTarget=id;dest='.statement'}
  else if(['vouch','ally'].includes(k)){f.pactKind=k;f.pactPeer=k==='ally'?id:'';f.pactTarget=k==='vouch'?id:'';dest='.diplomacy'}
  else if(legal(k))f[k]=id;
  renderGame();jumpPanel(dest);
 };
 document.body.append(menu);menu.showModal();
}

const silenced=new Set();
let seenDispatch=null;
const channelName={open:'军议 · 全桌',spy:'内应密谈 · 仅存活内应',gallery:'观战 · 出局席',farewell:'遗言 · 全桌可见'};
function unreadDispatch(){
 const lines=state.chat.messages.filter(m=>!silenced.has(m.actor));
 const count=lines.slice(lines.findIndex(m=>m.id===seenDispatch)+1).filter(m=>m.actor!==state.you?.id).length;
 return count?' · '+count:'';
}
function showDispatch(){
 const {messages,muted,until}=state.chat;
 const modes=state.chat.modes.filter(k=>k!=='farewell'||until>Date.now()+serverOffset);
 let d=$('#dispatch');
 if(!d){
  d=document.createElement('dialog');d.id='dispatch';document.body.append(d);
  d.innerHTML='<div class="panel-head"><h2>军中传书</h2><button class="secondary small" id="mail-close">收起</button></div><div class="mail-list"></div><div id="mail-compose"></div><p id="mail-error" role="status"></p><details><summary>管理发言</summary><div id="mail-controls"></div></details>';
  d.querySelector('#mail-close').onclick=()=>d.close();
  d.addEventListener('close',()=>d.remove());
  d.onclick=async e=>{
   const b=e.target.closest('button');if(!b)return;
   const {mute,hide,quick,quote}=b.dataset;
   if(hide){silenced.has(hide)?silenced.delete(hide):silenced.add(hide);return showDispatch()}
   if(mute)return act({type:'muteSeat',target:mute,on:!state.chat.muted.includes(mute)},roomClient.step(state));
   if(quick){$('#mail-body').value=quick;$('#mail-body').focus()}
   if(quote){const m=state.chat.messages.find(m=>m.id===quote);if(!m)return;
    $('#mail-channel').value=m.channel;d.dataset.ref=quote;$('#mail-reply').textContent='引用 '+heroName(m.actor)+' · '+m.text.slice(0,38)+' ×'}
   if(b.id==='mail-reply'){d.dataset.ref='';b.textContent=''}
   if(b.id==='mail-send'){
    const field=$('#mail-body'),channel=$('#mail-channel').value;
    const ok=await act({type:'chat',text:field.value,mention:$('#mail-to').value,ref:d.dataset.ref,channel},roomClient.step(state));
    if(!d.open)return;
    $('#mail-error').textContent=ok?'':'请检查发言权限、字数或稍后再试。';
    if(ok){field.value='';d.dataset.ref='';if($('#mail-reply'))$('#mail-reply').textContent=''}
   }
  };
 }
 const w=d.querySelector('#mail-compose'),mode=modes.join('/')+muted.includes(state.you?.id);
 if(mode!==w.dataset.mode){
  w.dataset.mode=mode;d.dataset.ref='';
  w.innerHTML=muted.includes(state.you?.id)?'主持人已禁言本席。':!modes.length?'当前仅可阅读。':'<div class="selection-row"><select id="mail-channel" aria-label="频道">'+modes.map(k=>'<option value="'+k+'">'+channelName[k]+'</option>').join('')+'</select><select id="mail-to" aria-label="提及">'+optionList(state.players.map(p=>p.id),'','@ 武将')+'</select></div><div class="moves">'+['抱拳 · 在下愿闻其详。','拍案 · 此言荒谬！','怀疑 · 阁下所言疑点颇多。','赞同 · 正合我意。','催促 · 军情紧急！','挑衅 · 敢当面对质吗？'].map(t=>'<button class="ask" data-quick="'+t+'">'+t.split(' ')[0]+'</button>').join('')+'</div><button class="text-button" id="mail-reply"></button><textarea id="mail-body" maxlength="160" placeholder="每封最多 160 字，间隔 1.5 秒"></textarea><button class="primary wide" id="mail-send">发出</button>';
  if($('#mail-channel'))$('#mail-channel').onchange=()=>{d.dataset.ref='';$('#mail-reply').textContent='';$('#mail-body').value=''};
 }
 const send=$('#mail-send');
 if(send){
  const waiting=state.options?.ordered&&state.phase==='discussion'&&person(state.you?.id)?.alive&&state.council?.floor!==state.you?.id;
  send.disabled=!!waiting;
  send.textContent=waiting?'等候发言 · 当前为'+heroName(state.council.floor):'发出';
 }
 const box=d.querySelector('.mail-list');
 const pinned=box.scrollHeight-box.clientHeight-box.scrollTop<36;
 box.innerHTML=messages.filter(m=>!silenced.has(m.actor)).map(m=>'<article><small>第'+m.day+'日 · '+channelName[m.channel]+'</small><p><b>'+esc(heroName(m.actor))+'</b> '+(m.mention?'@'+esc(heroName(m.mention))+' ':'')+esc(m.text)+'</p>'+(m.quote?'<small>引 '+esc(heroName(m.quote.actor))+'「'+esc(m.quote.text)+'」</small>':'')+(modes.includes(m.channel)&&$('#mail-channel')?'<button class="text-button" data-quote="'+m.id+'">引用</button>':'')+'</article>').join('')||'<p>暂无来信</p>';
 $('#mail-controls').innerHTML=state.players.filter(p=>p.id!==state.you?.id).map(p=>'<p>'+esc(heroName(p.id))+' <button class="secondary small" data-hide="'+p.id+'">'+(silenced.has(p.id)?'取消屏蔽':'屏蔽')+'</button>'+(isOwner()||isHost()?'<button class="secondary small" data-mute="'+p.id+'">'+(muted.includes(p.id)?'解除禁言':'禁言')+'</button>':'')+'</p>').join('');
 seenDispatch=messages.at(-1)?.id;
 const trigger=$('[data-action=dispatch]');if(trigger)trigger.textContent='传书';
 if(!d.open)d.showModal();if(pinned)box.scrollTop=box.scrollHeight;
}

function qrCode(url){
 if(typeof InviteQR==='undefined')return '';
 try{
  const q=new InviteQR(-1,1);q.addData(url);q.make();const n=q.getModuleCount();let path='';
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(q.isDark(y,x))path+='M'+x+' '+y+'h1v1h-1z';
  return '<details class="scan"><summary>扫码入席</summary><svg width="192" role="img" aria-label="本桌邀请二维码" shape-rendering="crispEdges" viewBox="-4 -4 '+(n+8)+' '+(n+8)+'" style="background:white"><path fill="black" d="'+path+'"/></svg></details>';
 }catch{return ''}
}
function tableLeague(){
 const rows=state.players.filter(p=>p.table?.games).sort((a,b)=>b.table.wins-a.table.wins||a.table.losses-b.table.losses||a.seat-b.seat);
 if(!rows.length)return '';
 return '<section class="league"><h3>本桌战榜</h3><small>按胜场排序 · 离席后不保留</small>'+rows.map((p,i)=>'<div><b>'+(i+1)+'</b><span>'+esc(p.name)+(p.simulated&&!p.proxy?' · AI':'')+'</span><strong>'+p.table.wins+' 胜 '+p.table.losses+' 负</strong></div>').join('')+'</section>';
}
function spectatorReview(){
 if(state.phase!=='ended')return '';
 const who=id=>id?esc(heroName(id)):'弃票';
 return '<section class="watch-ledger"><h2>终局复盘 · '+(state.winner==='spy'?'内应':'盟军')+'胜</h2>'+state.voteHistory.map(v=>{
 const night=state.recap?.nights?.find(x=>x.day===v.day);
 const line=r=>r.ballots.map(b=>who(b.voter)+' → '+who(b.finalTarget)+(b.weight===2?' ×2':'')).join('　');
 return '<h3>第 '+v.day+' 日</h3>'+(night?'<p>夜袭 '+who(night.target)+' · '+(night.saved?'平安':who(night.escort||night.target)+'出局')+'</p>':'')+'<p>首投　'+line(v)+'</p>'+(v.revote?'<p>加投　'+line(v.revote)+'</p>':'')+'<b>'+(v.executed?who(v.executed)+'出局':'无人出局')+'</b>';
 }).join('')+'</section>';
}
function watchTable(){
 const name=id=>esc(person(id)?.name||'');
 return '<main class="panel watch"><button data-action="home">离开观战</button><h2>观战 · '+esc(state.phaseName)+'</h2><p>只读席 · '+state.players.length+' / 8 人</p>'+
 state.players.map(p=>'<p>'+p.seat+' 席 · '+name(p.id)+' '+esc(state.heroes.find(h=>h.id===p.heroId)?.name||'')+(p.alive?'':' · 出局')+(p.faction?(p.faction==='ally'?' · 盟军':' · 内应'):'')+'</p>').join('')+
 spectatorReview()+tableLeague()+(state.phase==='ended'?whisperPanel():'')+'<h3>公开军议</h3>'+ [...(state.council?.speeches||[]),...state.chat.messages].map(m=>'<p>'+name(m.actor)+'　'+esc(m.text||'')+'</p>').join('')+logsPanel()+'</main>';
}
function management(){
 if(solo||state.practice||allDemo())return '';
 const lobby=state.phase==='lobby',o=state.options,manage=isOwner()||isHost();
 const notes=state.players.filter(p=>p.proxy||p.offline).map(p=>esc(p.name)+(p.proxy?' · 临时代管':' · 离线')).join('，');
 return '<section class="panel room-options">'+(lobby?'<h3>准备进度 · '+state.players.filter(p=>p.ready).length+'/8</h3><div class="ready-line">'+Array.from({length:8},(_,i)=>'<i class="'+(state.players[i]?.ready?'present':'')+'">'+(i+1)+'</i>').join('')+'</div>':'')+(lobby||state.phase==='ended'?tableLeague():'')+'<h3>本桌约定</h3>'+seatTools(lobby,manage)+'<p>'+(state.locked?'口令入席':'凭令入席')+' · '+(o?.watch?'允许观战':'谢绝观战')+' · '+(o?.proxy?'离线 60 秒代管':'断线等候')+'</p>'+
 (o?'<p>陪练 · '+({easy:'入门',normal:'标准',hard:'困难',genius:'天纵奇才'})[o.level]+'　军议 '+o.talk+' 秒 · 投票 '+o.vote+' 秒 · '+(o.ordered?'依次发言':'自由发言')+'</p>':'')+
 (o?.ordered&&state.council?.floor?'<strong>轮到 '+esc(person(state.council.floor)?.name)+' 发言</strong>':'')+
 (notes?'<p>'+notes+'</p>':'')+(lobby&&manage?'<button data-action="setup-room">房间设置</button>':'')+
 (lobby&&!manage?'<button data-action="depart">退出席位</button>':'')+
 (isOwner()?state.players.filter(p=>!p.simulated&&p.id!==state.you.id).map(p=>'<button class="small" data-action="handover" data-id="'+p.id+'">移交给 '+esc(p.name)+'</button>').join(''):'')+'</section>';
}
function setupRoom(saved){
 const d=document.createElement('dialog'),o=saved||state.options||{talk:120,vote:35,level:'normal',effects:'full'};
 d.id='meeting-setup';
 function pick(key,title,values,labels=values){
  return '<label class="field">'+title+'<select name="'+key+'">'+values.map((x,i)=>'<option value="'+x+'" '+(x===o[key]?'selected':'')+'>'+labels[i]+'</option>').join('')+'</select></label>';
 }
 const flag=(k,title)=>'<label><input type="checkbox" name="'+k+'" '+(o[k]?'checked':'')+'> '+title+'</label>';
 d.innerHTML='<h2>本桌约定</h2><form>'+pick('talk','军议秒数',[30,60,90,120,180])+pick('vote','投票秒数',[20,35,60])+pick('level','陪练难度',['easy','normal','hard','genius'],['入门','标准','困难','天纵奇才'])+pick('effects','演出',['full','short','off'],['完整','精简','关闭'])+flag('watch','允许持令者只读观战')+flag('ordered','按存活席位平分军议时间')+(state.auto?flag('proxy','离线 60 秒后临时代管'):'')+'<label><input type="checkbox" name="remember">设为本机常用设置</label><p class="tiny">保存后真人需重新准备。</p><button class="primary">保存设置</button><button type="button">取消</button></form>';
 d.querySelector('[type=button]').onclick=()=>d.close();
 d.onclose=()=>d.remove();
 d.querySelector('form').onsubmit=async e=>{
  e.preventDefault();e.stopPropagation();const f=new FormData(e.target);
  const options={...Object.fromEntries(f),talk:+f.get('talk'),vote:+f.get('vote'),watch:f.has('watch'),ordered:f.has('ordered'),proxy:f.has('proxy')};
  delete options.remember;
  if(await act({type:'configure',options},roomClient.step(state),'设置已生效')){
    if(f.has('remember'))try{window.localStorage.setItem('miyi.table20',JSON.stringify(options))}catch{toast('浏览器未能保存常用设置')}
    d.close();renderGame();
  }
 };
 document.body.append(d);d.showModal();
}

function formationScore(ids){
 const count=(...pool)=>pool.filter(h=>ids.includes(h)).length;
 const check=count('sima','guo','zhuge','xun'),protect=count('liu','guan','zhao'),control=count('diao','cao','sun','lv','huang');
 const values=[Math.min(10,check*3+count('zhou')),Math.min(10,protect*3+count('zhang')),Math.min(10,control*3),Math.min(10,count('zhou','zhang','guo','sima','zhuge')*2+count('diao','sun'))];
 const stars=Math.max(1,5-(check===0?2:0)-(protect===0||protect>2?1:0)-(control>3||control===0?1:0)-(check<2&&control>=3?1:0));
 const advice=check<1||check<2&&control>=3?'查验线索偏少，换入诸葛亮或郭嘉。':!protect?'可以换入关羽，提高生存能力。':protect>2?'保护技能集中，建议换入司马懿。':control>3?'改票技能较多，可换入周瑜。':!control?'加入曹操或孙权，增加票型变化。':'查验和保护均有覆盖，留意技能使用顺序。';
 return {values,stars,advice};
}
function formationPanel(ids){
 const {values,stars,advice}=formationScore(ids),complete=ids.length===8;
 const rates={'diao+guan+liu+lv+sima+sun+zhang+zhou':'41.43% → V0.15.7 复测 49.38%','cao+guo+liu+lv+sima+sun+zhao+zhou':'46.06%'};
 const rate=rates[ids.slice().sort().join('+')];
 return '<div class="formation"><b>阵容评估 · '+(complete?'★'.repeat(stars)+'☆'.repeat(5-stars):'已选 '+ids.length+' / 8')+'</b>'+
 ['情报获取','生存保护','投票干预','身份博弈'].map((k,i)=>'<label>'+k+'<progress value="'+values[i]+'" max="10"></progress>'+values[i]+'</label>').join('')+
 '<small>'+(complete?advice:'选满八人显示建议。')+' 星级衡量技能搭配。'+(rate?' V0.14.7 同阵容 5 万局盟军胜率 '+rate+'。':'')+'</small></div>';
}

function askGeneral(id){
 const menu=document.createElement('dialog');menu.id='point-menu';
 $('#point-menu')?.remove();
 const questions=state.council.questions[id],step=roomClient.step(state);
 menu.innerHTML='<div class="panel-head"><h2>质询 · '+esc(heroName(id))+'</h2><button class="small">返回</button></div><p>选择一题当众发问。'+(freeInquiry()?'本次免费质询。':'计入今日发言次数。')+'</p>'+
 questions.map(q=>'<button class="secondary wide inquiry" data-query="'+q.key+'">'+(q.key==='switch'?'前后异议 · ':'')+esc(q.text)+'</button>').join('');
 menu.onclick=async e=>{
  const b=e.target.closest('button');if(!b)return;
  const key=b.dataset.query;menu.close();
  if(key&&await act({type:'interrogate',target:id,key},step,'已当众质询'))jumpPanel('.speeches');
 };
 document.body.append(menu);menu.showModal();
}

function schemePanel(a,p){
 if(state.preset==='beginner')return '';
 if(!p.alive||a.faction!=='spy'||!['night','discussion'].includes(state.phase))return '';
 const peer=alive().find(x=>x.id!==a.id&&a.wolfTeam.includes(x.id)),q=a.scheme;
 const ids=alive().map(x=>x.id).filter(id=>!a.wolfTeam.includes(id));
 const record=state.voteHistory.at(-1);
 const names={split:'声东击西 · 你指目标，同伴另指一席',focus:'集火陷害 · 集中投票',sacrifice:'弃车保帅 · 由你主动牺牲',shield:'瞒天过海 · 同伴支持目标',duel:'借刀杀人 · 劝吕布搦战',divide:'离间群雄 · 质疑担保关系',wait:'静观其变 · 暂不指定票向'};
 const name=id=>esc(heroName(id));
 let s='';
 if(!peer){
  const pledges=(state.declarations||[]).filter(d=>d.actor===a.id);
  s='<p>本人军令状 '+pledges.length+' 份 · 上轮得票 '+(record?.counts[a.id]||0)+'</p>'+
   ids.map(id=>'<p>'+name(id)+' · 上轮得票 '+(record?.counts[id]||0)+' · '+((record?.revote||record)?.ballots.find(b=>b.voter===id)?.finalTarget===a.id?'曾投你':'未投你')+'</p>').join('')+
   '<small>只剩你一人。留意旧票，先回应已公开的承诺。</small>';
 }else{
  if(q)s+='<p>'+name(q.actor)+(q.counter?' 改提 ':' 提议 ')+names[q.mode].split(' · ')[0]+(q.target?' · '+name(q.target):'')+(q.alternate?' / '+name(q.alternate):'')+' · '+({pending:'待答复',accepted:'已同意',refused:'未同意'})[q.status]+'</p>';
  if(state.phase==='night'&&!state.timerPausedAt){
   if(q?.status==='pending'&&q.peer===a.id)s+=['yes','no'].map((x,i)=>'<button class="small" data-action="answerScheme" data-answer="'+x+'" data-id="'+q.id+'">'+(i?'拒绝':'接受')+'</button>').join(' ');
   s+='<label class="field">次日战术<select id="scheme-mode">'+Object.entries(names).map(([k,n])=>'<option value="'+k+'">'+n+'</option>').join('')+'</select></label>'+
    '<label class="field">目标（牺牲或观望时忽略）<select id="scheme-target">'+ids.map(id=>'<option value="'+id+'">'+name(id)+'</option>').join('')+'</select></label>'+
    '<button class="secondary wide" data-action="scheme" data-id="'+(q?.id||'')+'">提出战术</button><small>本夜有效，约定只作建议。夜袭与投票仍需单独提交。</small>';
  }else if(!q)s='本日没有约定。';
 }
 return '<div class="scheme"><b>'+(peer?'帷幕密谋 · '+name(peer.id):'孤狼残局')+'</b>'+s+'</div>';
}

function weatherSettings(){
 if(!state.eventList||state.training?.mission||['beginner','standard'].includes(state.preset))return '';
 const mode=state.events.mode,keys=state.events.keys;
 const options=Object.entries(state.eventList).map(([key,[name,text]])=>'<label><input type="checkbox" value="'+key+'" '+(keys.includes(key)?'checked':'')+'> '+name+'<small>'+text+'</small></label>').join('');
 return '<section class="panel weather-setup"><h3>秘密锦囊 · '+(state.kits?'已启用':'未启用')+'</h3><p>每席一张，军议时使用。无懈可击自动生效。</p>'+(isHost()||isOwner()?'<button data-action="kits">'+(state.kits?'关闭':'开启')+'锦囊</button>':'')+'<h3>战场风云 · '+({classic:'经典模式',storm:'风云模式',tides:'纵横六变',custom:'自定义'})[mode]+'</h3><p class="tiny">每局最多两次，不重复。六变包含大雾、加辩、密使、限时、质询与解约。单人挑战沿用原关卡规则。</p>'+
 (isHost()||isOwner()?'<div class="button-row"><button data-action="events" data-mode="classic">经典模式</button><button data-action="events" data-mode="storm">风云模式</button><button data-action="events" data-mode="tides">纵横六变</button></div><details class="omen-pool"><summary>自选事件</summary>'+options+'<button data-action="events" data-mode="custom">应用所选</button></details>':keys.map(k=>state.eventList[k][0]).join(' · '))+'</section>';
}
function weatherCard(){
 if(!state.eventList||!state.weather&&!state.omens?.length)return '';
 const entries=state.phase==='ended'?state.omens:state.weather?[state.weather]:[];
 return entries.map(e=>{
  const [title,rule]=state.eventList[e.key];
  const audit=e.key==='discipline'&&state.voteHistory.some(v=>v.day===e.day)?state.declarations.filter(d=>d.day===e.day&&['vote','abstain'].includes(d.kind)).map(d=>esc(heroName(d.actor))+' · '+promiseState(d)).join('　')||'当日无人承诺首投。':'';
  return '<section class="omen"><small>第 '+e.day+' 日 · 风云令</small><h3>'+title+'</h3>'+rule+
    (e.quote?'<p>第 '+e.quote.day+' 日 · '+esc(heroName(e.quote.actor))+'「'+esc(e.quote.text)+'」</p>':'')+(audit?'<p>'+audit+'</p>':'')+'</section>';
 }).join('');
}

function todayPanel(settings){
 const t=settings.today;if(!t)return '';
 const c=settings.challenges.find(x=>x.id===t.mission),active=settings.daily?.day===t.day;
 const runs=careerRows().concat(readArchive().history||[]).filter(r=>Number.isInteger(r.daily));
 const done=new Set(runs.map(r=>r.daily));
 let streak=0;for(let d=done.has(t.day)?t.day:t.day-1;done.has(d);d--)streak++;
 const best=Math.max(0,...runs.filter(r=>r.daily===t.day).map(r=>r.stars||0));
 return '<div class="daily"><small>每日演武 · '+new Date(t.day*86400000).toISOString().slice(0,10)+' · 北京时间零点更新</small><h3>'+c.name+' · '+getHero(c.hero).name+' · '+(c.side==='spy'?'内应':'盟军')+'</h3><p>'+c.goal+'</p><p>'+settings.levels.find(l=>l.id===t.difficulty).name+' · 最佳 '+best+' 星 · 连续参与 '+streak+' 天</p><button class="secondary" data-action="daily" aria-pressed="'+active+'">'+(active?'今日演武已选定':'选择今日演武')+'</button></div>';
}

// Map-space coordinates match the original 1672 × 941 camp backdrop.
function campSky(){
 if(reducedMotion.matches)return '';
 const pennant=(x,y,w,delay)=>'<g transform="translate('+x+' '+y+') scale('+w+')" opacity=".85">'+
   '<path fill="url(#silk)" d="M0 0Q13 -3 26 5T50 8L72 4 52 14 67 24Q52 16 36 19T0 15Z">'+
   '<animate attributeName="d" begin="'+delay+'s" dur="3.3s" repeatCount="indefinite" values="'+
   ['M0 0Q13 -3 26 5T50 8L72 4 52 14 67 24Q52 16 36 19T0 15Z','M0 0Q13 7 26 2T50 3L70 10 54 11 70 17Q50 22 36 18T0 15Z','M0 0Q13 5 26 6T50 4L72 1 53 9 63 20Q52 14 36 21T0 15Z','M0 0Q13 -3 26 5T50 8L72 4 52 14 67 24Q52 16 36 19T0 15Z'].join(';')+'"/></path></g>';
 return '<svg class="camp-sky" viewBox="0 0 1672 941" preserveAspectRatio="xMidYMid slice" aria-hidden="true">'+
 '<defs><linearGradient id="silk"><stop stop-color="#49190f"/><stop offset=".45" stop-color="#8a3726"/><stop offset=".7" stop-color="#552012"/><stop offset="1" stop-color="#893320"/></linearGradient>'+
 '<radialGradient id="fire-light"><stop stop-color="#ffd384" stop-opacity=".65"/><stop offset="1" stop-color="#fa6a05" stop-opacity="0"/></radialGradient>'+
 '<radialGradient id="cloud"><stop stop-color="#ebe2cf" stop-opacity=".23"/><stop offset="1" stop-color="#999285" stop-opacity="0"/></radialGradient></defs>'+
 '<ellipse class="valley" cx="811" cy="264" rx="426" ry="64" fill="url(#cloud)"/><ellipse class="valley far" cx="1040" cy="189" rx="386" ry="39" fill="url(#cloud)"/>'+
 pennant(669,320,.93,-.8)+pennant(807,317,.71,-1.2)+
 '<g fill="url(#fire-light)"><circle class="torch" cx="272" cy="362" r="128"/><circle class="torch near" cx="268" cy="541" r="89"/><circle class="torch" cx="870" cy="363" r="39"/></g>'+
 Array.from({length:14},(_,i)=>'<circle class="cinder" cx="'+(220+(i*31)%118)+'" cy="'+(520-i*14)+'" r="'+(.7+i%3*.4)+'" fill="#ffd181" style="animation-delay:-'+i*.6+'s"/>').join('')+'</svg>';
}
function markEntrances(){
 const id=state.dealId||state.code,day=id+'/'+state.day;
 if(state.weather&&markEntrances.weather!==day&&$('.omen')){
  markEntrances.weather=day;$('.omen').classList.add('unfurl');
  if(!document.hidden&&!reducedMotion.matches)sfx.play(state.weather.key==='drums'?'drum':'paper');
 }
 if(state.winner&&markEntrances.result!==id){
  markEntrances.result=id;$('.winner')?.classList.add('triumph');
 }
}
function decisionTrace(){
 if(!state.recap)return '';
 const notable=[];
 for(const v of state.voteHistory){
  const add=(what)=>notable.push('<button class="record-token" data-action="select-day" data-day="'+v.day+'">第 '+v.day+' 日 · '+esc(what)+' ›</button>');
  if(v.saved)add('刘备替'+heroName(v.saved)+'出局');
  else if(v.balance&&v.candidate!==v.balance.original)add('制衡改变放逐结果');
  else if(v.revote&&v.executed)add('加投放逐'+heroName(v.executed));
  else if(v.diaochan?.hit)add('离间减票');
  else if(v.duel&&v.executed)add('搦战放逐'+heroName(v.executed));
  else if(v.pacts?.some(x=>x.broken))add('盟约生变');
 }
 return notable.length?'<nav class="decision-trace" aria-label="关键决策直达票簿">'+notable.slice(-3).join('')+'</nav>':'';
}

function kitPanel(a,p){
 if(!p?.alive||!a.card||state.phase!=='discussion')return '';
 const ask=state.council.cards?.find(x=>x.key==='press'&&!x.denied&&x.ids[0]===a.id&&!x.answered);
 const {key,spent,info:[title,text,count]}=a.card;
 const ids=state.players.filter(x=>x.alive&&x.id!==a.id).map(x=>x.id);
 const form=Array.from({length:count},(_,n)=>'<select class="kit-choice" aria-label="锦囊目标'+(n+1)+'">'+optionList(ids,'',key==='press'?(n?'被评价者':'请谁表态'):'选择第'+(n+1)+'席')+'</select>').join('');
 return (ask?'<div class="notice">借刀杀人 · 对'+heroName(ask.ids[1])+'的态度<div class="button-row">'+['信任','保留','怀疑'].map((t,i)=>'<button data-action="cardAnswer" data-n="'+(i-1)+'">'+t+'</button>').join('')+'</div></div>':'')+
 (spent?'<p class="tiny">锦囊已于第 '+spent+' 日使用</p>':'<details class="kit"><summary>拆开本席锦囊</summary><b>'+title+'</b><p>'+text+'</p>'+(key==='ward'?'自动生效':form+'<button data-action="card">发动'+title+'</button>')+'</details>');
}

function rewindPanel(){
 const o=state.origin;
 if(!o||!solo)return '';
 const side=s=>s==='ally'?'盟军':'内应';
 const history=a=>a.map(x=>'第'+x.day+'日 '+(x.executed?heroName(x.executed)+'出局':'无人出局')).join(' · ');
 const done=state.phase==='ended';
 return '<section class="panel rewind"><h3>'+(state.branching?'重演中 · 独立于原局':'时光回溯')+'</h3>'+
 (state.branching?'<button data-action="rewind" data-index="-1">返回原局</button>':'')+
 (done?'<p>原局 · '+side(o.winner)+'胜 · '+history(o.votes)+'</p>'+
 (state.branching?'<p>重演 · '+side(state.winner)+'胜 · '+history(state.voteHistory)+'</p>':'')+
 '<details><summary>选择重演节点</summary><p>从这里重新决策。后续陪练会重新行动，重演不计战绩、星级或成就。</p><div class="button-row">'+o.nodes.map((x,i)=>'<button data-action="rewind" data-index="'+i+'">第'+x.day+'日 · '+esc(x.name)+'</button>').join('')+'</div></details>':'<small> 不计正式战绩</small>')+'</section>';
}

function conquestSetup(){
 const last=roomClient.marchInfo?.();
 return '<details class="conquest"><summary>逐鹿中原 · 五关征战'+(last?'　最佳 '+last.best+'/5':'')+'</summary>'+
 '<p>选一名主将连战五关，每关重抽阵营。取胜后选奖励，第四关起全员配锦囊。单独存档，不计常规战绩。</p>'+
 '<select id="march-hero" aria-label="征战主将">'+state.heroes.map(h=>'<option value="'+h.id+'">'+esc(h.name)+'</option>').join('')+'</select>'+
 '<button data-action="march">挥师出征</button>'+(last?'<button data-action="march-load">继续第 '+last.stage+' 关</button>':'')+'</details>';
}
function marchPanel(){
 const m=state.expedition;if(!m)return '';
 const end=state.phase==='ended',next=end&&m.victory&&m.stage<5;
 const label=m.victory?(m.stage===5?(m.trail.length===5?'五战全胜 · 天下无双':'五关得胜 · 逐鹿霸主'):'此关告捷'):(m.lives?'惜败，可重整旗鼓':'此役止步');
 const reward=k=>'<button data-action="march" data-reward="'+k+'"><b>'+m.gifts[k][0]+'</b><small>'+m.gifts[k][1]+'</small></button>';
 return '<section class="panel expedition"><strong>逐鹿中原 · 第 '+m.stage+' 关　'+(end?label:m.stages[m.stage-1])+'</strong>'+
 '<div class="march-map"><svg viewBox="0 0 600 64" preserveAspectRatio="none" aria-hidden="true"><path fill="#656544" opacity=".45" d="M0 44L50 19 66 29 106 12 146 36 172 24 232 50 318 5 381 26 409 15 513 52 565 13 600 20V64H0Z"/><path d="M40 41Q140 7 187 35T305 40T437 37T553 27" fill="none" stroke="#ccb880" stroke-dasharray="5 4" stroke-width="2"/></svg><ol>'+m.stages.map((s,i)=>'<li class="'+(i+1===m.stage?'current':i<m.stage?'taken':'')+'">'+s+'</li>').join('')+'</ol></div>'+
 '<small>重试 '+m.lives+' 次　'+(m.gift?m.gifts[m.gift][0]+' · '+m.gifts[m.gift][1]:'')+(m.preview?'　首日 · '+m.preview:'')+'</small>'+
 (m.signal?'<p>'+esc(m.signal)+'</p>':'')+
 (m.second&&state.phase==='reading'&&secretReveal?'<p>当前锦囊 · '+state.you.card.info[0]+'　直接确认读牌可保留</p><button data-action="swapKit">改选'+m.second+'</button>':'')+
 (end&&!state.branching?'<p>'+m.trail.map(t=>'第'+t.stage+'关 '+(t.won?'胜':'负')+' · '+t.days+'日').join('　')+'</p>'+
 (next?'<p>选择一项奖励，进入下一关</p><div class="march-rewards">'+m.offers.map(reward).join('')+'</div>':!m.victory&&m.lives?'<button data-action="march" data-reward="again">东山再起</button>':'')+
 '<button class="small" data-action="reset">返回演武大厅</button>':'')+'</section>';
}

const tacticNames={veil:'瞒天过海',watch:'隔岸观火',feint:'声东击西',press:'借刀杀人',reply:'反客为主',ward:'无懈可击',rest:'以逸待劳',block:'釜底抽薪'};
function fieldEffects(prev,next){
 if(!prev||document.hidden||reducedMotion.matches||next.spectator||next.phase==='ended')return;
 const former=prev.council?.cards||[];
 const events=(next.council?.cards||[]).filter(c=>!former.some(x=>x.actor===c.actor));
 if(!events.length)return;
 const card=events.find(c=>c.actor===next.you?.id)||events.at(-1);
 document.querySelector('.bamboo-strip')?.remove();
 const el=document.createElement('div');
 el.className='bamboo-strip';el.setAttribute('role','status');
 el.innerHTML='<small>'+esc(heroName(card.actor))+' · 军议用计</small><b>'+esc(tacticNames[card.key])+'</b><i>'+(card.denied?'无懈':'计')+'</i>';
 document.body.append(el);sfx.play('bamboo');
 setTimeout(()=>el.remove(),pace==='quick'?820:2000);
}
function recountNote(v){
 const notes=[];
 if(v.diaochan?.hit)notes.push('离间 · '+heroName(v.diaochan.target)+' '+(v.counts[v.diaochan.target]+1)+' → '+v.counts[v.diaochan.target]+' 票');
 if(v.balance)notes.push('制衡 · 首投最高 '+heroName(v.balance.original)+'，重开加投');
 if(v.saved)notes.push('共患难 · '+heroName(v.executed)+' 代 '+heroName(v.saved)+' 出局');
 if(v.ballots.some(b=>b.masked))notes.push('瞒天过海 · 暂隐的首投将在次日揭晓');
 return (v.cards||[]).map(c=>'<span class="card-mark">'+heroName(c.actor)+' · '+esc(tacticNames[c.key])+(c.denied?'（已抵消）':'')+'</span>').join('')+
 (notes.length?'<div class="turn-seal">'+(v.saved?expression(person(v.saved).heroId,false):'')+'<b>'+notes.join('<br>')+'</b></div>':'');
}

function pinBallot(p,a,f){
 const ids=state.council.duel||alive().map(x=>x.id);
 if(p.voted)return '<div class="notice">定军 · 首投已锁定，搦战令目标失效时可重选。</div>';
 return '<div class="notice">黄忠定军 · 请提前锁定首投，提交后不能修改。'+ballotPicker(ids,f,a)+'<select data-field="voteTarget">'+optionList(ids,f.voteTarget,'弃票')+'</select><button data-action="submit-vote">锁定首投</button></div>';
}

function showStory(){
 const {clear,tasks,current}=roomClient.storyInfo(),chapters=roomClient.chapters;
 root.innerHTML='<main class="chronicle"><button data-action="chronicle-back">‹ 返回军帐</button><h1>天下大势</h1><p>完成任务或赢得对局即可前进。九枚印记集齐，方见另一段结局。剧情对局独立存档。</p>'+
 (current!=null?'<button class="primary" data-action="chronicle-play" data-n="-1">继续 · '+esc(chapters[current][0])+'</button>':'')+
 (tasks.length===9?'<div class="notice">隐藏结局 · 青史留名<br>你将九卷密议藏入竹简，留下每个人的证词。史官终于读懂了那九场胜负背后的选择。获得称号「执简人」。</div>':'')+
 ['黄巾之后','赤壁风云','魏廷暗潮'].map((name,c)=>'<h2>第'+(c+1)+'章 · '+name+'</h2><p>'+['群雄未起，先有桃园的一盏酒。','江风乍起，谁能说动东吴？','刀兵暂歇，真正的较量移到了帷幕之后。'][c]+'</p><div class="story-grid">'+chapters.slice(3*c,3*c+3).map(([title,id,who,line,goal],k)=>{
 const n=3*c+k,open=!n||clear.includes(n-1),hero=galleryHeroes.find(h=>h.id===id);
 return '<article><div class="story-art" style="background-image:linear-gradient(90deg,#14100fee,transparent 93%),var(--'+id+'-art)"><small>'+hero.name+' · '+(tasks.includes(n)?'已获印记':clear.includes(n)?'已通关':open?'可出征':'未解锁')+'</small><h3>'+title+'</h3></div><p>'+who+'「'+line+'」</p><p>任务 · '+goal+'</p>'+
 (open?n?'<small>承接上关，选择本局援助</small><div><button data-action="chronicle-play" data-n="'+n+'" data-route="clue">密报 · 知一盟军</button> <button data-action="chronicle-play" data-n="'+n+'" data-route="voice">辩才 · 每日多言一次</button></div>':'<button data-action="chronicle-play" data-n="0">桃园起誓</button>':'<small>先通过上一关</small>')+'</article>'
 }).join('')+'</div>').join('')+'</main>';
 window.scrollTo(0,0);
}
function storyPanel(){
 const v=state.story;if(!v||!roomClient.chapters)return '';
 const [title,,who,line,goal,end]=roomClient.chapters[v.i];
 return '<section class="notice"><b>天下大势 · '+title+'</b>　'+goal+
 (state.phase==='reading'?'<p>'+who+'「'+line+'」</p>':'')+
 (state.phase==='ended'?'<p>'+(state.branching?'推演结局不计入存档。':v.task?'印记已得 · '+end:v.won?'胜局通关。重演可补取印记。':'此战失利，暂且回营重整。')+'</p><button data-action="chronicle">查看章节与后续</button>':'')+'</section>';
}

// End-of-game diagnostics contain only enumerated game data. Never copy a room or an error message.
function reviewAllowed(s){
 return !!(s?.you&&s.dealId&&s.recap&&s.phase==='ended'&&!s.branching&&!s.isHost&&!s.spectator);
}
function reportRows(){
 try{const list=JSON.parse(localStorage.getItem('miyi.reviews.v1'));return Array.isArray(list)?list.slice(0,100):[]}catch{return []}
}
function reportKey(s){return s.dealId+'/'+s.you.id}
function recordFault(code){
 if(tracking&&['network','retry','script'].includes(code)&&!tracking.errors.includes(code))tracking.errors.push(code);
}
window.addEventListener('error',()=>recordFault('script'));
window.addEventListener('unhandledrejection',()=>recordFault('script'));
function sanitizedReport(raw){
 const hero=id=>galleryHeroes.some(h=>h.id===id)?id:null;
 const int=n=>Number.isSafeInteger(n)&&n>=0&&n<1e7?n:0;
 const array=v=>Array.isArray(v)?v.slice(0,160):[];
 const phases='reading night discussion voting revote defense diaochan rescue balance intrigue bequest day_result'.split(' ');
 return {
  version:/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(String(raw.version))?String(raw.version):'unknown',
  mode:['practice','story','march','room'].includes(raw.mode)?raw.mode:'practice',
  hero:hero(raw.hero),won:raw.won===true,used:raw.used===true,hit:typeof raw.hit==='boolean'?raw.hit:null,
  kit:typeof raw.kit==='boolean'?raw.kit:null,lineup:array(raw.lineup).map(hero).filter(Boolean).slice(0,8),
  seconds:Object.fromEntries(phases.filter(k=>Number.isFinite(raw.seconds?.[k])).map(k=>[k,int(raw.seconds[k])])),
  paceStats:raw.paceStats?{
   wait:int(raw.paceStats.wait),tries:int(raw.paceStats.tries),rejected:Math.min(int(raw.paceStats.tries),int(raw.paceStats.rejected)),
   lines:int(raw.paceStats.lines),repeats:Math.min(int(raw.paceStats.lines),int(raw.paceStats.repeats))
  }:null,
  partial:!!raw.partial,errors:array(raw.errors).filter(k=>['network','retry','script'].includes(k)),
  skills:array(raw.skills).filter(x=>hero(x?.hero)).map(x=>({day:int(x.day),hero:hero(x.hero),phase:phases.includes(x.phase)?x.phase:'discussion'})),
  votes:array(raw.votes).map(x=>({day:int(x?.day),runoff:!!x?.runoff,ballots:array(x?.ballots).slice(0,8).map(b=>[hero(b?.[0]),hero(b?.[1]),b?.[2]===2?2:1])})),
  scores:array(raw.scores).slice(0,6).map(v=>int(v)>=1&&v<=5?v:0)
 };
}
function repeatedSpeech(s){
 const bots=new Set(s.players.filter(p=>p.simulated).map(p=>p.id)),byActor=new Map(),seen=new Set();
 let lines=0,repeats=0;
 for(const l of [...(s.pastCouncils||[]).flatMap(d=>d.lines),...(s.council?.speeches||[])]){
  if(!bots.has(l.actor)||!l.id||seen.has(l.id)||typeof l.text!=='string')continue;
  seen.add(l.id);
  const text=l.text.replace(/[\s\p{P}]/gu,'');
  if(!text)continue;
  if(!byActor.has(l.actor))byActor.set(l.actor,new Set());
  const said=byActor.get(l.actor);
  lines++;if(said.has(text))repeats++;said.add(text);
 }
 return {lines,repeats};
}
function observePace(c,s,now){
 if(c.phase&&!c.paused){
  const delta=Math.max(0,now-c.at);
  c.ms[c.phase]=(c.ms[c.phase]||0)+delta;
  if(c.due!=null)c.waitMs+=Math.max(0,now-Math.max(c.due,c.at));
 }
 c.at=now;c.phase=s.phase;c.paused=s.timerPausedAt!=null;
 const timed=s.auto&&!s.autoCollected&&['night','voting','revote'].includes(s.phase)&&s.duration>0;
 c.due=timed&&Number.isFinite(s.phaseStartedAt)?now+s.phaseStartedAt+(s.timerPausedMs||0)+s.duration*1000-(s.serverNow??now):null;
}
function reviewSnapshot(s,clock,version){
 const p=s.players.find(x=>x.id===s.you.id),id=k=>s.players.find(x=>x.id===k)?.heroId;
 const votes=[],skills=[];
 const skill=(day,hero,phase)=>{if(hero&&!skills.some(x=>x.hero===hero))skills.push({day,hero,phase})};
 for(const n of s.recap.nights)for(const row of n.skills)skill(n.day,id(row.actor),'night');
 for(const e of s.recap.extraEvents||[])skill(e.day,id(e.actor),e.kind==='guo'?'bequest':'intrigue');
 for(const v of s.voteHistory){
  for(const [r,runoff] of [[v,false],[v.revote,true]])if(r)votes.push({day:v.day,runoff,ballots:r.ballots.map(b=>[id(b.voter),id(b.finalTarget),b.weight])});
  if(v.pin)skill(v.day,'huang','discussion');
  if(v.duel)skill(v.day,'lv','discussion');
  if(v.ballots.some(b=>b.weight===2))skill(v.day,'cao','discussion');
  if(v.diaochan)skill(v.day,'diao','diaochan');
  if(v.balance)skill(v.day,'sun','balance');
  if(v.saved)skill(v.day,'liu','rescue');
 }
 const order=['night','discussion','intrigue','diaochan','balance','rescue','bequest'];
 skills.sort((a,b)=>a.day-b.day||order.indexOf(a.phase)-order.indexOf(b.phase));
 return sanitizedReport({version,hero:p.heroId,won:s.winner===p.faction,used:p.skillUsed,hit:evaluateSeat(s,p).hit,
  kit:s.you.card?!!s.you.card.spent:null,mode:s.story?'story':s.expedition?'march':s.practice?'practice':'room',
  lineup:s.players.map(p=>p.heroId).sort(),seconds:Object.fromEntries(Object.entries(clock.ms).map(([k,v])=>[k,Math.round(v/1000)])),
  paceStats:{...repeatedSpeech(s),tries:clock.tries,rejected:clock.rejected,wait:Math.round(clock.waitMs/1000)},
  errors:clock.errors,partial:clock.partial,skills,votes});
}
function trackReview(s,now){
 if(!s.you||!s.dealId||s.branching||s.isHost||s.spectator||s.phase==='lobby')return;
 const key=reportKey(s);
 if(tracking?.key!==key)tracking={key,ms:{},errors:[],partial:s.phase!=='reading',at:now,tries:0,rejected:0,waitMs:0};
 const c=tracking;
 observePace(c,s,now);
 if(!reviewAllowed(s))return;
 const rows=reportRows();if(rows.some(r=>r.key===key))return;
 const data=reviewSnapshot(s,c,info.version);
 localStorage.setItem('miyi.reviews.v1',JSON.stringify([{key,data},...rows].slice(0,100)));
}
function ratingPanel(){
 const data=reportRows().find(x=>x.key===reportKey(state))?.data;
 if(!data)return '';
 return '<details class="panel rating"><summary>本局反馈 · 自愿填写 · 仅保存在本机</summary><p>1 分最低，5 分最高。可只选感兴趣的项目。</p><div class="rate-items">'+
 ['趣味','阵营平衡','陪练表现','操作顺手','节奏','再玩意愿'].map((name,i)=>'<label>'+name+'<select aria-label="'+name+'">'+[0,1,2,3,4,5].map(v=>'<option value="'+v+'" '+(v===data.scores?.[i]?'selected':'')+'>'+(v?v+' 分':'跳过')+'</option>').join('')+'</select></label>').join('')+
 '</div><div class="button-row"><button data-action="rating-save">保存评分</button><button data-action="analysis-open">本机统计</button><button data-action="report-save">导出本局诊断</button></div><p class="tiny">文件包含版本、阵容、本人武将与胜负、各阶段用时、技能、票簿、补交等待、操作与重复发言次数、异常类别和已保存评分。请自行决定是否分享。</p></details>';
}
function saveRating(){
 if(!reviewAllowed(state))return;
 const rows=reportRows(),r=rows.find(x=>x.key===reportKey(state));if(!r)return;
 r.data.scores=Array.from(document.querySelectorAll('.rate-items select'),s=>Number(s.value));
 try{localStorage.setItem('miyi.reviews.v1',JSON.stringify(rows));toast('已保存在本机')}catch{toast('本机空间不足，未保存')}
}
function exportReport(){
 if(!reviewAllowed(state))return;
 const r=reportRows().find(x=>x.key===reportKey(state));if(!r)return;
 const data=JSON.stringify(sanitizedReport(r.data),null,2),a=document.createElement('a');
 const url=URL.createObjectURL(new Blob([data],{type:'application/json'}));a.href=url;a.download='三国密议-本局诊断.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}

function analysisDialog(){
 const d=document.createElement('dialog');d.id='analysis-dialog';document.body.append(d);
 const rows=reportRows().filter(r=>r?.data).map(r=>sanitizedReport(r.data)),sample=rows.filter(r=>!r.partial);
 const pct=(n,t)=>t?Math.round(n/t*100)+'%':'—',avg=a=>a.length?(a.reduce((s,x)=>s+x,0)/a.length).toFixed(1):'—';
 const kits=rows.filter(r=>r.kit!==null),stars=rows.map(r=>r.scores[5]).filter(Boolean);
 const timed=sample.filter(x=>x.paceStats),stats=timed.map(x=>x.paceStats);
 const sum=key=>stats.reduce((n,x)=>n+x[key],0);
 const stage=(...phases)=>avg(timed.map(x=>phases.reduce((n,k)=>n+(x.seconds[k]||0),0)));
 const combos=new Map();
 for(const r of rows){
  const key=r.lineup.map(id=>galleryHeroes.find(h=>h.id===id).name).join(' · ');
  const item=combos.get(key)||[0,0];item[0]++;item[1]+=+r.won;combos.set(key,item);
 }
 d.innerHTML='<button class="small" data-action="analysis-close">返回</button><h2>本机军报 · '+rows.length+' 局</h2><p>最近 100 局亲自入席记录，含剧情和征战。时长按本页完整观察的对局估算，扣除主持暂停。</p>'+
 '<div class="survey-grid"><span>平均用时<b>'+avg(sample.map(x=>Object.values(x.seconds).reduce((a,b)=>a+b,0)/60))+' 分钟</b></span><span>锦囊使用<b>'+pct(kits.filter(x=>x.kit).length,kits.length)+'</b></span><span>再玩意愿<b>'+avg(stars)+' / 5</b></span></div>'+
 '<details class="rhythm-report"><summary>节奏与操作 · '+stats.length+' 局完整记录</summary><p>每局累计均值　夜间 '+stage('night')+' 秒　军议 '+stage('discussion')+' 秒　投票含加投 '+stage('voting','revote')+' 秒</p>'+
 '<p>等候补交 '+avg(stats.map(x=>x.wait))+' 秒 / 局　｜　请求被拒 '+sum('rejected')+' / '+sum('tries')+'　｜　陪练原话重复 '+pct(sum('repeats'),sum('lines'))+'（'+sum('repeats')+' / '+sum('lines')+'）</p>'+
 '<p class="tiny">补交按本机观察的夜间与投票超时估算，不计暂停和锁票。请求只计入席后的操作，拒绝按 4xx 响应统计。重复按同一陪练在本局公开军议中去掉标点和空格后的相同发言计算，仅保留次数。</p></details>'+
 '<p>个人选将与战绩 · 命中只计可明确判断的技能，未使用或不适用显示 —。</p><table><thead><tr><th>武将</th><th>出场</th><th>胜率</th><th>发动</th><th>命中</th></tr></thead><tbody>'+
 galleryHeroes.map(h=>{const all=rows.filter(r=>r.hero===h.id),t=all.filter(r=>r.hit!==null&&r.used);
 return '<tr><td>'+h.name+'</td><td>'+all.length+' · '+pct(all.length,rows.length)+'</td><td>'+pct(all.filter(x=>x.won).length,all.length)+'</td><td>'+pct(all.filter(x=>x.used).length,all.length)+'</td><td>'+pct(t.filter(x=>x.hit).length,t.length)+'</td></tr>'}).join('')+
 '</tbody></table><h3>常用阵容 · 个人胜率</h3>'+([...combos].sort((a,b)=>b[1][0]-a[1][0]).slice(0,5).map(([k,[n,w]])=>'<p>'+k+'<br>'+n+' 局 · '+pct(w,n)+'</p>').join('')||'打完首局后可查看。')+
 '<h3>自愿反馈 · 均分</h3>'+['趣味','阵营平衡','陪练表现','操作顺手','节奏','再玩意愿'].map((name,i)=>{const a=rows.map(x=>x.scores[i]).filter(Boolean);return '<p>'+name+'　'+avg(a)+'　（'+a.length+' 份）</p>'}).join('');
 d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();
}

// Each file is a closed puzzle. A letter is a seat, lower case means the seat is an ally.
const warCases=[
 ['最后一箭','黄忠','刘备 曹操 司马懿',1,'a AB=','你是黄忠，刘备已亮明盟军。对照昨夜的观星记录，定军应锁哪名内应？'],
 ['孤骑归营','赵云','吕布 张飞 孙权',1,'b BC=','夜行归来，谁是暗哨？'],
 ['青灯密信','郭嘉','曹操 刘备 贾诩 周瑜',1,'AD= b','密信落在案头。找出唯一的内应。'],
 ['桃林疑云','张飞','关羽 黄忠 赵云 貂蝉',1,'AC= d','三人并骑而来，谁在传递假令？'],
 ['破晓之前','诸葛亮','曹操 关羽 张飞 司马懿',1,'AB! a CD=','谁昨夜为敌军开了城门？'],
 ['三封急报','荀彧','郭嘉 黄忠 赵云 周瑜 孙权',1,'ABC0 d','三封军报已校验。哪一席是内应？'],
 ['守住辕门','关羽','曹操 刘备 赵云',0,'guard','内应夜袭刘备，赵云对刘备使用龙胆。你想让两人都存活，守义给谁？'],
 ['断喝先声','张飞','贾诩 诸葛亮 荀彧',0,'block','贾诩遮住了诸葛亮和荀彧都要查的一席。只有一次断喝，打断谁能让两人都拿到结果？'],
 ['夜行无踪','司马懿','孙权 刘备 黄忠',0,'watch','三席夜间均无武将技能。鹰视查到刘备有行动，且当晚仅有刺杀执行算行动。谁执行了刺杀？'],
 ['挟令破局','曹操','张飞 吕布 孙权',0,'double','首投其余票已定，三人分别得 2、1、0 票。你有双票，想让一名原来落后者独自领先，应投谁？'],
 ['两票之间','貂蝉','周瑜 孙权 郭嘉',0,'reduce','首投三人分别得 2、3、1 票。你已知投票明细，离间应让谁减一票才能触发平票？'],
 ['替身疑案','刘备','诸葛亮 黄忠 孙权',0,'rescue','诸葛亮首轮最高，制衡后黄忠独自最高。若此时发动共患难，你替谁出局？'],
 ['盟书缺角','刘备','张飞 诸葛亮 贾诩 孙权',1,'AB= A>d','签约时一人承诺只投盟军。军令已核实，找出内应。'],
 ['弃票之谜','曹操','司马懿 刘备 荀彧 张飞',1,'AB! C>b d','核对第二天票簿，找出内应。'],
 ['护盟一诺','赵云','刘备 孙权 关羽 贾诩 曹操',1,'AD= BE! C>b c','第三日的盟书可用于排除一席。谁在暗中通敌？'],
 ['旧票新证','周瑜','贾诩 孙权 黄忠 貂蝉',1,'CD= a A!b','昨日已核实的军令明确指向谁？'],
 ['同车异路','张飞','诸葛亮 郭嘉 荀彧 黄忠 贾诩',2,'AB= AC! CD= e E>c','内应有两人，请选出一对。'],
 ['暗盟裂痕','吕布','刘备 贾诩 张飞 曹操 黄忠',2,'A!d BD= CE= a','只有两人同属敌营，核对军令找出这一对。'],
 ['两份口供','曹操','刘备 张飞 周瑜 贾诩',1,'A:b B:a C:b D:b','按口供找到内应。'],
 ['失踪的令牌','贾诩','荀彧 孙权 黄忠 吕布',1,'A:d B:d C:d D:b','窃取令牌的人说了假话。'],
 ['声东击西','荀彧','孙权 黄忠 张飞 司马懿 曹操',1,'A:c B:c C:d D:c e','谁谎报了粮草去向？'],
 ['两面之辞','孙权','张飞 贾诩 郭嘉 荀彧 曹操',2,'A:b B:a C:d D:e E:d b','两名内应的证词均为假，选出两人。'],
 ['苦肉疑兵','周瑜','荀彧 黄忠 曹操 刘备 吕布',2,'A:d B:c C:a D:a E:d b','选出串通报假信的两人。'],
 ['潜伏之狼','司马懿','曹操 吕布 刘备 黄忠 荀彧',2,'A:b B:a C:e D:c E:c a','谁在借同伴的证言隐藏身份？'],
 ['江东谍影','孙尚香','孙权 黄忠 赵云 刘备 曹操 贾诩',2,'AB! CE= BDF1 A:c d','哪两人换走了船上的旗号？'],
 ['子午奇谋','诸葛亮','刘备 赵云 张飞 孙权 贾诩 吕布',2,'AF= BC! BDE1 D:c A:e','两份阵营查验与证词相互牵制，选出两名内应。'],
 ['孤城决计','刘备','关羽 曹操 贾诩 孙权 张飞 黄忠',2,'AB! AD= CE! C:f B>e','从旧票、口供和阵营查验找出两名内应。'],
 ['空城夜鼓','诸葛亮','司马懿 曹操 张飞 黄忠 郭嘉 贾诩',2,'BE! DF= A:e C:b ACF1 d B>e','谁在敲响假军鼓？选出两人。'],
 ['渡江密令','贾诩','曹操 刘备 孙权 张飞 黄忠 周瑜',2,'ADE1 CD! AB= F:e CE= B>d','确认两名传递密令者。'],
 ['最后的军议','荀彧','刘备 曹操 郭嘉 诸葛亮 吕布 孙权 贾诩',2,'AG= CD! EF= A:b BEG1 A!d F>c','最后两名内应仍在席上。核对三日军报，找出他们。']
];
function caseProof(n){
 const [title,hero,list,count,raw,goal]=warCases[n],names=list.split(' '),answers=[],notes=[];
 if(!count){
  const instructions={
    guard:['守义优先于龙胆，挡下暗杀后无需代死。','刘备'],
    block:['打断遮蔽的来源，两个查验都会生效。','贾诩'],
    watch:['三名候选人都不能在夜间发动武将技，唯一行动者就是行刺者。','刘备'],
    double:['把双票加到一票者身上，计数变为 2、3、0。','吕布'],
    reduce:['扣掉最高者一票才会出现 2、2、1。','孙权'],
    rescue:['制衡后按加投结果确定替死对象。','黄忠']
  };
  const [explain,answer]=instructions[raw];
  const valid=names.filter((name,k)=>{
   const totals=[2,1,0].map((v,i)=>v+(i===k?2:0)),cut=[2,3,1].map((v,i)=>v-(i===k?1:0));
   return ({guard:name==='刘备',block:name==='贾诩',watch:[false,true,false][k],double:k!==0&&totals.filter(t=>t>=totals[k]).length===1,reduce:cut.filter(x=>x===Math.max(...cut)).length===2,rescue:[1,4,2][k]===4})[raw];
  });
  if(valid.length!==1||valid[0]!==answer)throw Error(title);
  return {title,hero,goal,notes:['只考虑题面给出的技能和票数。'],options:names,answers:valid,hint:'先排除不会改变题目目标的操作。',explain};
 }
 const tests=raw.split(' ').map(rule=>{
  const ids=rule.match(/[a-g]/gi).map(c=>c.toUpperCase().charCodeAt(0)-65),[a,b]=ids;
  const x=names[a],y=names[b];
  if(rule.length===1){notes.push('已核验 · '+x+'是盟军');return bits=>!bits[a]}
  if(rule.includes(':')){notes.push('口供 · '+x+'指认'+y+'是内应');return bits=>bits[a]!==bits[b]}
  if(rule.includes('>')||/![a-g]/.test(rule)){
   const spy=rule.includes('!');
   notes.push('昨日首投 · '+x+'投给'+y+'，密报确认该票投给了'+(spy?'内应':'盟军'));return bits=>bits[b]===spy
  }
  if(ids.length===3){const any=rule.endsWith('1');notes.push('三人密报 · '+ids.map(i=>names[i]).join('、')+(any?'中有内应':'均为盟军'));return bits=>ids.some(i=>bits[i])===any}
  const same=rule.endsWith('=');notes.push('阵营核验 · '+x+'与'+y+(same?'同阵营':'不同阵营'));return bits=>(bits[a]===bits[b])===same;
 });
 const options=[],counts=tests.map(()=>0);
 for(let i=1;i<2**names.length;i++){
  const bits=names.map((_,j)=>!!(i&(1<<j)));if(bits.filter(Boolean).length!==count)continue;
  const label=names.filter((_,j)=>bits[j]).join('、');options.push(label);
  if(tests.every((fn,k)=>{if(!fn(bits))return false;counts[k]++;return true}))answers.push(label);
 }
 const reveal=notes.find((_,k)=>counts[k]<options.length);
 return {title,hero,goal,answers,options,notes,rule:'候选人中有 '+count+' 名内应。核验和密报均属实。'+(raw.includes(':')?'本题约定盟军口供全真，内应口供全假。':''),
 hint:'先用这条记录排除不符的组合。'+reveal,explain:notes.map((x,k)=>x+' → 剩 '+counts[k]+' 种').join('。')};
}
function caseStars(){
 try{const x=JSON.parse(localStorage.getItem('miyi.cases.18'));if(Array.isArray(x))return x.map(n=>[1,2,3].includes(n)?n:0)}catch{}
 return [];
}
function caseMenu(){
 const stars=caseStars(),daily=Math.floor((Date.now()+28800000)/86400000)%30;
 const tile=n=>'<button data-action="case-open" data-n="'+n+'">'+String(n+1).padStart(2,'0')+'　'+warCases[n][0]+'<small>'+('★'.repeat(stars[n]||0)||'未破')+'</small></button>';
 root.innerHTML='<main class="chronicle case-page"><button data-action="chronicle-back">‹ 回到军帐</button><h1>残局破阵</h1><p>独立推理题 · '+stars.filter(Boolean).length+' / 30　每日精选按北京时间更新</p>'+tile(daily)+
 ['初入战阵','略施小计','投票与盟约','真假口供','神机妙算'].map((label,j)=>'<h2>'+label+'</h2><div class="case-list">'+Array.from({length:6},(_,k)=>tile(j*6+k)).join('')+'</div>').join('')+'</main>';window.scrollTo(0,0)
}
function openCase(n){
 if(!Number.isInteger(n)||!warCases[n])return;
 const c=caseProof(n),hero=galleryHeroes.find(h=>h.name===c.hero);
 let mistakes=0,hints=0;
 root.innerHTML='<main class="chronicle case-page"><button data-action="cases">‹ 题册</button><div class="case-hero" style="--hero:var(--'+(hero.id==='lv'?'lubu':hero.id)+'-art)"><small>第 '+(n+1)+' 局　·　'+c.hero+'</small><h1>'+c.title+'</h1></div><p>'+c.goal+'</p><p>'+(c.rule||'')+'</p><ol>'+c.notes.map(line=>'<li>'+line+'</li>').join('')+'</ol><button id="case-help">提示 · 每用一次减一星</button><p id="case-hint"></p><p id="case-note" role="status">答错减一星，可继续尝试。保留最高分。</p><div class="case-list">'+c.options.map((name,i)=>'<button data-choice="'+i+'">'+name+'</button>').join('')+'</div></main>';
 window.scrollTo(0,0);
 $('#case-help').onclick=()=>{hints++;$('#case-hint').textContent=hints===1?c.hint:c.explain;$('#case-help').disabled=hints>=2};
 root.querySelectorAll('[data-choice]').forEach(b=>b.onclick=()=>{
   if(c.options[Number(b.dataset.choice)]!==c.answers[0]){b.disabled=true;mistakes++;$('#case-note').textContent='这一选项不符，请对照案卷再试。';return}
   const stars=caseStars(),score=Math.max(1,3-hints-mistakes);stars[n]=Math.max(score,stars[n]||0);
   let msg='';try{localStorage.setItem('miyi.cases.18',JSON.stringify(stars))}catch{msg='本机存档空间不足'}
   $('.case-list').innerHTML='<h2>'+('★'.repeat(score))+'　'+c.answers[0]+'</h2><p>'+c.explain+'</p><button data-action="case-open" data-n="'+((n+1)%30)+'">下一局</button>';
   $('#case-help').disabled=true;$('#case-note').textContent='破局成功　'+msg;$('#case-note').scrollIntoView({block:'center'});
 });
}
boot();

function whisperPanel(){
 if(state.preset==='beginner')return '';
 const ended=state.phase==='ended',me=state.you?.id;
 if(!ended&&(state.phase!=='discussion'||!me||!person(me)?.alive))return '';
 const rows=(state.whispers||[]).filter(t=>ended||t.day===state.day);
 if(ended&&!rows.length)return '';
 const seats=ended?[]:alive().map(p=>p.id),name=id=>esc(heroName(id));
 const ask=!ended&&rows.filter(t=>t.from===me).length<(state.whisperLimit||1);
 const pending=rows.filter(t=>t.status==='pending'&&t.to===me||t.status==='open'&&me===(t.lines.length%2?t.to:t.from)).length;
 return '<details class="panel secret-talk"><summary>'+(ended?'终局密谈卷宗':'帐后密谈'+(pending?' · 待回复 '+pending:''))+'</summary><p class="tiny">'+(ended?'密谈已解封。请对照票簿核实双方承诺。':'发起即用一次机会，每人各说三句。双方可转述或说谎，终局公开全文。')+'</p>'+
 (ask?'<div class="talk-row"><select class="talk-target">'+optionList(seats.filter(id=>id!==me),'','选择密谈对象')+'</select><button data-action="whisper" data-mode="invite">递出密函</button></div>':'')+
 rows.map(t=>{
 const reply=!ended&&t.status==='open'&&me===(t.lines.length%2?t.to:t.from);
 return '<article class="talk-row"><div class="talk-pair">'+expression(person(t.from).heroId,false)+'<span>密<br>函</span>'+expression(person(t.to).heroId,false)+'</div><b>第'+t.day+'日 · '+name(t.from)+' 与 '+name(t.to)+' · '+({open:'交谈中',done:'已结束',pending:'候复',no:'婉拒'})[t.status]+'</b>'+
 t.lines.map(l=>'<p class="whisper-line '+(l.actor===t.from?'sender':'recipient')+'"><strong>'+name(l.actor)+'</strong> '+({intel:'情报',help:'求援',vote:'约票'}[l.kind]||'')+(l.target?'〔'+name(l.target)+'〕':'')+esc(l.text)+'</p>').join('')+
 (!ended&&t.status==='pending'&&me===t.to?['yes','no'].map(k=>'<button data-action="whisper" data-id="'+t.id+'" data-mode="'+k+'">'+(k==='yes'?'接受':'婉拒')+'</button>').join(''):'')+
 (reply?'<select class="talk-mode"><option value="talk">交谈</option><option value="intel">交换情报</option><option value="help">请求协助</option><option value="vote">约定首投</option></select><select class="talk-target">'+optionList(seats,'','所谈武将（交谈可不选）')+'</select><input data-field="letter'+t.id+'" maxlength="100" placeholder="写下密谈内容" value="'+esc(currentForm()['letter'+t.id]||'')+'"><button data-action="whisper" data-index="'+t.lines.length+'" data-id="'+t.id+'">私下发送</button>':'')+'</article>';
 }).join('')+'</details>';
}

function strategyPanel(){
 if(['standard','beginner'].includes(state.preset))return '';
 const me=state.you?.id;
 if(!me||state.phase!=='discussion'||!person(me)?.alive||myTurns().some(s=>s.intent==='stratagem')||myTurns().length>=state.turnLimit)return '';
 const names={report:'传称查出内应',frame:'引用昨日首投，怀疑借刀杀人',feign:'示好套取情报',cut:'断交并主张放逐',shield:'以名誉反向担保',bait:'诱使对方今夜对我用技'};
 if(state.day===1)delete names.frame;
 return '<details class="panel strategies"><summary>虚实计 · 当众放话</summary><p class="tiny">每日一次，占一次发言。计策名称仅自己可见，全桌看到的是待核口供。对方可以要求举证。</p><div class="talk-row"><select id="trick-kind" aria-label="计策">'+Object.entries(names).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')+'</select><select id="trick-target" aria-label="放话对象">'+optionList(alive().map(p=>p.id).filter(id=>id!==me),'')+'</select><button data-action="stratagem">公开这条口供</button></div></details>';
}

function decidingBallots(round){
 const result=new Set();
 if(!round?.counts||round.fog||round.ballots?.some(b=>b.masked))return result;
 const [[lead,total]=[],[,second=0]=[]]=Object.entries(round.counts).sort((a,b)=>b[1]-a[1]);
 if(!lead||total<=second)return result;
 for(const b of round.ballots||[])if(b.finalTarget===lead&&total-(b.weight??1)<=second)result.add(b.voter);
 return result;
}

function rulesPanel(){
 if(state.training?.mission||state.expedition||state.story)return '';
 const selected=state.preset||'custom';
 const rules={beginner:['新手','只用武将技、发言和投票。自动主持配入门陪练。'],standard:['标准','加上军令状、盟约和私下密谈。'],strategy:['谋略','再加虚实计、锦囊与纵横六变。'],custom:['自定义','沿用自由规则，可单独开关锦囊和事件。']};
 return '<section class="panel preset-panel"><h3>本局规则 · '+rules[selected][0]+'</h3><p>'+rules[selected][1]+'</p>'+
 ((isOwner()||isHost())?'<div class="preset-grid">'+Object.entries(rules).map(([k,[name]])=>'<button data-action="preset" data-id="'+k+'" aria-pressed="'+(k===selected)+'">'+name+'</button>').join('')+'</div>':'')+'</section>';
}
function skillTutor(h){
 if(state?.preset!=='beginner')return '';
 const info=galleryHeroes.find(g=>g.id===h.id);
 const tip=i=>String(info?.tips?.[i]||h.text).replaceAll('军令状','公开表态').replaceAll('立状','表态').replaceAll('盟约','承诺');
 return '<details class="study"><summary>怎样用好「'+esc(h.skill)+'」</summary><p>盟军 · '+esc(tip(0))+'</p><p>内应 · '+esc(tip(1))+'</p></details>';
}
function beginnerGuide(){
 if(state.preset!=='beginner'||state.phase==='ended')return '';
 const glossary={夜袭:'两名内应一起选一席，指定一人执行。',放逐:'白天投票，得票最高者可能出局。',加投:'最高票相同时，听完自辩再从候选人中投一次。',胜负:'内应全部出局，盟军获胜。存活内应达到存活盟军人数，内应获胜。'};
 return '<section class="panel orientation"><b>新手指引 · '+esc(({reading:'私下查看身份',night:'先确认个人行动，再核对团队选择',discussion:'点一位武将，问他为何这样判断',voting:'点头像选人，还需确认投票',revote:'只能从候选人中选'})[state.phase]||state.phaseName)+'</b><div>'+Object.entries(glossary).map(([k,v])=>'<details><summary>'+k+'</summary>'+v+'</details>').join('')+'</div></section>';
}

function presetLabel(key){return ({beginner:'新手局',standard:'标准局',strategy:'谋略局'})[key]||'自定义局'}
function savedTable(){
 try{return JSON.parse(window.localStorage.getItem('miyi.table20')||'null')}catch{return null}
}
function seatTools(lobby,manage){
 const me=state.you?.id,x=state.exchange;
 const seatName=id=>esc(person(id)?.name||'席位已变更');
 let html=state.steward?'<p>'+seatName(state.steward)+' 暂代控场，仅可控时和推进军议。房主回桌自动交还。</p>':'';
 if(!lobby)return html;
 html+='<p id="table-check">正在检查连接</p><div class="seat-tools">';
 if(me&&!x)html+=state.players.filter(p=>p.id!==me&&!p.simulated).map(p=>'<button class="small" data-action="exchange" data-id="'+p.id+'">与 '+p.seat+' 席换座</button>').join('');
 if(x){
  html+='<p>'+seatName(x.from)+' 申请与 '+seatName(x.to)+' 换座 · 30 秒内有效</p>';
  if(x.to===me)html+='<button data-action="exchangeReply" data-accept="yes" data-id="'+x.id+'">同意换座</button>';
  if([x.from,x.to].includes(me))html+='<button data-action="exchangeReply" data-accept="no" data-id="'+x.id+'">'+(x.from===me?'撤回申请':'婉拒')+'</button>';
 }
 if(manage&&state.players.length<8)html+='<button class="small" data-action="oneBot">增加一名陪练</button>';
 if(manage&&savedTable())html+='<button class="small" data-action="load-room">载入常用设置</button>';
 return html+'</div>';
}

function rhythmPanel(){
 if(state.training?.mission||state.story||state.expedition)return '';
 const tunes=[['quick','快速','60 / 20'],['standard','标准','120 / 35'],['deep','深度','180 / 60']];
 return '<section class="panel"><h3>对局节奏</h3><p class="tiny">军议 / 投票秒数 · '+(state.rhythm?'事件可能临时调整时限':'当前沿用房间时限')+'</p><div class="rhythm">'+tunes.map(([key,title,d])=>'<button data-action="rhythm" data-id="'+key+'" aria-pressed="'+(state.rhythm===key)+'" '+(isHost()||isOwner()?'':'disabled')+'>'+title+'<small>'+d+'</small></button>').join('')+'</div></section>';
}
function ballotPicker(ids,f,a){
 const pinned=state.phase!=='revote'&&state.council.pin===a.id;
 const weight=state.phase!=='revote'&&state.council.doubleVoter===a.id?2:1;
 return '<div class="ballot-grid">'+ids.map(id=>'<button type="button" data-action="ballot-pick" data-id="'+id+'" aria-pressed="'+(f.voteTarget===id)+'"><i class="speech-avatar hero-'+person(id).heroId+'"></i>'+esc(heroName(id))+'</button>').join('')+'</div><p class="vote-summary"><strong id="vote-preview">'+(f.voteTarget?esc(heroName(f.voteTarget)):'弃票')+'</strong> · 有效票重 '+weight+' · '+(pinned?'定军，提交即锁定':'锁票前可改')+'</p>';
}
function refreshBallot(id){
 const preview=$('#vote-preview');
 if(!preview)return;
 preview.textContent=id?heroName(id):'弃票';
 for(const b of document.querySelectorAll('.ballot-grid button'))b.setAttribute('aria-pressed',String(id===b.dataset.id));
}


// 群英盛宴。音量表以每轨实测均方电平为依据，强音衰减，弱音保留峰值余量。
function voiceLevel(key){
 const mean={cao:-28.3,defense19:-18.7,diao_hit:-19.4,diao_miss:-21.8,doubt19:-20,guan:-25.5,guo:-17.3,huang:-31,jia:-20.3,liu:-25.4,lv:-24.8,sima:-26.1,sun:-18.1,xiang:-29.6,xun:-19.4,zhang:-22.2,zhao:-17.4,zhou:-17.6,zhuge:-24.3};
 return Math.min(1,volume('voices')*Math.min(1.48,10**((-23-(mean[key]??-23))/20)));
}
function pactChange(prev,next){
 if(!prev||next.dealId!==prev.dealId||prev.day!==next.day||next.spectator)return '';
 if(next.lastVote?.pacts?.some(p=>p.broken&&!prev.lastVote?.pacts?.some(q=>q.id===p.id&&q.actor===p.actor&&q.broken)))return 'betray20';
 if(next.council?.pacts?.some(p=>p.status==='sealed'&&!prev.council?.pacts?.some(q=>q.id===p.id&&q.status==='sealed')))return 'pledge20';
 return '';
}
function pactLine(key){return key==='pledge20'?'好，一言为定。':'原来如此。'}
function pactAudio(key){
 if(!['pledge20','betray20'].includes(key))return null;
 try{
  const a=JSON.parse(localStorage.getItem('miyi.dub.'+key));
  if(a?.ms>=250&&a.ms<=5000&&typeof a.src==='string'&&a.src.length<=370000&&/^data:audio\/(wav|mpeg|ogg|mp4|x-wav|webm);base64,[A-Za-z0-9+/=]+$/.test(a.src))return a;
 }catch{}
 return null;
}
function pactAudioSettings(){
 return '<details class="dub"><summary>结盟与背约 · 本机配音</summary><p>导入与字幕一致的音频，最长 5 秒、256 KB。仅存当前浏览器，不进入战报。</p>'+
 ['pledge20','betray20'].map(k=>'<div><b>'+(k==='pledge20'?'结盟':'背约')+' · '+pactLine(k)+'</b><label>选择录音<input type="file" data-dub="'+k+'" accept="audio/*"></label><button class="small" data-action="pact-preview" data-id="'+k+'">'+(pactAudio(k)?'试听配音':'试听音效')+'</button>'+(pactAudio(k)?'<button class="small" data-action="pact-clear" data-id="'+k+'">清除</button>':'')+'</div>').join('')+'<output role="status"></output></details>';
}
async function importPactDub(e){
 const el=e.target,key=el.dataset?.dub,file=key&&el.files?.[0];if(!file)return;
 const msg=$('.dub output');
 try{
  if(!['pledge20','betray20'].includes(key)||file.size>262144||!/^audio\/(wav|mpeg|ogg|mp4|x-wav|webm)$/.test(file.type))throw Error();
  const decoder=new OfflineAudioContext(1,1,24000);
  const sample=await decoder.decodeAudioData(await file.arrayBuffer());
  if(sample.duration<.25||sample.duration>5)throw Error();
  const src=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file)});
  if(!el.isConnected||!$('#mix-dialog').open)return;
  localStorage.setItem('miyi.dub.'+key,JSON.stringify({src,ms:Math.round(sample.duration*1000)}));
  voice.forget(key);showMix();$('.dub').open=true;$('.dub output').textContent='已保存在本机，可试听。';
 }catch{msg.textContent='未保存。请检查存储空间，选择 0.25 至 5 秒、256 KB 以内的 MP3 或 WAV。'}
 el.value='';
}
function pactCue(key,preview=false){
 if(document.hidden)return;
 const clip=pactAudio(key),ok=key==='pledge20';
 sfx.play(ok?'wood':'drum');
 if(clip)voice.play(key,0);
 if(preview){$('.dub output').textContent=pactLine(key)+(muted?'（当前静音）':'');return}
 document.querySelector('.treaty-cue')?.remove();
 const cue=document.createElement('div');cue.className='treaty-cue'+(ok?'':' ruptured');cue.setAttribute('role','status');
 cue.textContent=(ok?'结盟':'背约')+'　「'+pactLine(key)+'」';
 document.body.append(cue);setTimeout(()=>cue.remove(),Math.max(clip?.ms||0,pace==='quick'?950:1900));
}
function callOrder(round,speed){
 const swing=decidingBallots(round),quick=speed==='quick',times=[];let end=0;
 for(const b of round?.ballots||[]){times.push(end);end+=quick?85:swing.has(b.voter)?460:180}
 return {times,end};
}
function markedNight(id){
 if(state?.phase!=='night'||!(secretReveal||hostReveal))return false;
 const f=currentForm();
 return (f.useSkill&&[f.target1,f.target2,f.target3].includes(id))||f.attackTarget===id;
}
function markNight(){
 for(const c of document.querySelectorAll('[data-seat-id]'))c.classList.toggle('night-mark',!!markedNight(c.dataset.seatId));
}
function finalRoster(players){
 return '<div class="unfurled">'+players.map((p,i)=>'<span style="--n:'+i+'" class="'+(p.faction==='spy'?'enemy':'')+'">'+esc(heroName(p.id))+'<b>'+(p.faction==='spy'?'内应':'盟军')+'</b></span>').join('')+'</div>';
}


// 战后论功。只把枚举与计数交给画布，绝不转存玩家输入。
function battleSummary(s){
 if(!reviewAllowed(s))return null;
 const me=s.players.find(p=>p.id===s.you.id),hero=galleryHeroes.find(h=>h.id===me?.heroId);
 if(!hero||me.retired)return null;
 const id=me.id,won=me.faction===s.winner,spy=me.faction==='spy',camp=k=>s.players.find(p=>p.id===k)?.faction;
 const votes=s.voteHistory||[],nights=s.recap.nights||[],titles=[],claims=s.recap.verdicts||[];
 const marks=claims.filter(c=>c.actor===id&&['spy','ally'].includes(c.kind)&&typeof c.match==='boolean');
 const number=n=>Number.isSafeInteger(n)&&n>0&&n<=100?n:0;
 const add=(title,why)=>{if(!titles.some(t=>t.title===title))titles.push({title,why})};
 let count=0,hits=0,kept=0,broken=0;
 if(marks.length>=2&&marks.every(c=>c.match))add('神机妙算','至少两次阵营判断，全部命中');
 if(spy&&won&&me.alive&&claims.some(c=>c.kind==='ally'&&c.target===id&&camp(c.actor)==='ally'))add('瞒天过海','曾有盟军立状认你为盟军，存活获胜');
 const deaths=new Map();
 const lost=(k,d,at)=>{if(k&&!deaths.has(k))deaths.set(k,{day:number(d),at})};
 for(const n of nights){
  if(!n.saved)lost(n.escort||n.target,n.day,'夜间');
  if(camp(n.target)===me.faction&&((n.saved&&me.heroId==='guan'&&n.skills?.some(x=>x.actor===id&&!x.blocked))||n.escort===id))add('义薄云天','夜间成功保护同阵营武将');
 }
 for(const v of votes){
  const d='第 '+number(v.day)+' 日',r=v.revote||v;
  lost(v.executed,v.day,'军议');
  if(v.saved&&v.executed===id&&camp(v.saved)===me.faction)add('义薄云天',d+'代同阵营武将出局');
  for(const t of [v,v.revote].filter(Boolean)){
   const b=t.ballots.find(x=>x.voter===id);
   if(!b||t.forced?.includes(id)||!camp(b.originalTarget))continue;
   count++;if(camp(b.originalTarget)!==me.faction)hits++;
   if(r===t&&b.weight===1&&v.executed===b.finalTarget&&b.finalTarget===b.originalTarget&&camp(b.finalTarget)!==me.faction&&decidingBallots(r).has(id))
    add('一票定江山',d+'投中出局对手，撤去此票会平票');
  }
  if(won&&!v.balance&&v.revote&&v.executed!==id&&v.counts?.[id]>0&&Math.max(...Object.values(v.counts))===v.counts[id])
   add('绝地翻盘',d+'首投并列最高，加投脱险并获胜');
  for(const t of v.pacts||[])if(t.actor===id&&!t.exempt){
   if(t.broken){broken++;add('反目成仇',d+'本人投票与已生效的盟约不符')}else kept++;
  }
  if(spy&&camp(v.executed)==='ally'&&s.pastCouncils?.some(c=>c.day===v.day&&c.lines.some(l=>l.actor===id&&l.target===v.executed&&['accuse','expose'].includes(l.intent)))&&
    r.ballots.some(b=>camp(b.voter)==='ally'&&b.finalTarget===v.executed&&!r.forced?.includes(b.voter)))
    add('借刀杀人',d+'你指控的盟军被同伴投中并出局');
 }
 if(won&&me.alive&&s.players.filter(p=>p.faction===me.faction&&p.alive).length===1)add('孤胆英雄','终局本方仅你存活，取得胜利');
 const departure=deaths.get(id);
 const last=me.alive?number(s.day):departure?.day||0;
 const score=(won?40:0)+(me.alive?15:0)+(me.skillUsed?15:0)+(count?Math.round(30*hits/count):0);
 return {hero:hero.id,name:hero.name,skill:hero.skill,used:!!me.skillUsed,camp:spy?'内应':'盟军',won,score,hits,count,kept,broken,
  turns:number(s.day),last,exit:me.alive?'存活至终局':departure?'第 '+last+' 日 · '+departure.at+'出局':'已出局',titles};
}
function battlePanel(){
 const b=battleSummary(state);if(!b)return '';
 return '<section class="dispatch-report"><div><small>三国密议　/　个人战报</small><h3>'+b.name+' · '+(b.titles[0]?.title||b.exit)+'</h3><p>'+b.camp+'　'+(b.won?'胜':'败')+'　｜　投中对手 '+b.hits+' / '+b.count+'</p></div><strong>'+b.score+'<small> 分</small></strong>'+
 '<div class="roll-titles">'+b.titles.map(t=>'<p><b>'+t.title+'</b>　'+t.why+'</p>').join('')+
 '<details><summary>查看计分与导出范围</summary>胜方 40 分，存活 15 分，发动技能 15 分，原始选票投中对方的比例折算 30 分，四舍五入。弃票、代填不计，有效票为零时该项为零。分数仅供本局回顾。称号记录事件先后，不推断动机。图片仅含武将和本局统计，最多展示三项称号。</details></div>'+
 '<button class="primary" data-action="battle-save">保存个人战报 · PNG</button></section>';
}
async function battlePicture(b){
 const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1440;
 const c=canvas.getContext('2d'),gold='#e4bf7f',paper='#f9eed5',accent=b.camp==='盟军'?'#183b3a':'#54251f';
 const fill=(color,x,y,w,h)=>{c.fillStyle=color;c.fillRect(x,y,w,h)};
 const type=(t,x,y,size,color=paper,align='left')=>{c.fillStyle=color;c.font='600 '+size+'px "KaiTi","STKaiti","Microsoft YaHei",serif';c.textAlign=align;c.fillText(t,x,y,align==='center'?285:900)};
 fill('#111b1e',0,0,1080,1440);fill(accent,0,0,1080,840);
 const img=new Image();
 try{
  const art=getComputedStyle(document.documentElement).getPropertyValue('--'+(b.hero==='lv'?'lubu':b.hero)+'-art').trim();
  const url=art.match(/^url\(["']?([^"')]+)/)?.[1];
  if(!url||!(/^data:image\/webp;base64,/.test(url)||/^\/(heroes\/)?[a-z]+\.webp$/.test(url)))throw Error();
  img.src=url;await img.decode();c.drawImage(img,315,0,830,830);
 }catch{type(b.name[0],590,470,340,'#ffffff25')}
 const fade=c.createLinearGradient(300,0,790,0);fade.addColorStop(0,accent);fade.addColorStop(1,accent+'00');fill(fade,0,0,1080,840);
 const shade=c.createLinearGradient(0,360,0,770);shade.addColorStop(0,'#111b1e00');shade.addColorStop(1,'#111b1e');fill(shade,0,360,1080,485);
 c.lineWidth=2;c.strokeStyle=gold;c.strokeRect(36,36,1008,1368);c.strokeRect(45,45,990,1350);
 type('三 国 密 议',88,130,40,gold);type('群雄聚首    /    个人战报',90,191,26);
 type(b.name,80,392,112);type(b.camp+'   ·   '+(b.won?'获胜':'落败'),92,487,52,gold);
 type('历经 '+b.turns+' 日    '+b.exit,90,570,34);
 fill('#9b422c',90,626,176,58);type('战后论功',109,667,34);
 type(b.titles[0]?.title||'八席会盟',90,791,82,gold);
 type('本局 '+b.score+' 分',765,782,38);
 fill(gold,92,837,892,1);
 for(const [i,[name,value]] of [['投中对手',b.hits+' / '+b.count],[b.skill,b.used?'已发动':'未发动'],['盟约履行',b.kept+' / '+(b.kept+b.broken)]].entries()){
  type(name,238+300*i,909,32,gold,'center');type(value,238+300*i,984,48,paper,'center');
 }
 fill(gold,92,1034,892,1);
 const marks=b.titles.length?b.titles:[{title:'军议记录',why:b.count?'本人有效选票 '+b.count+' 张，投向对方 '+b.hits+' 张':'本局无有效主动选票'}];
 marks.slice(0,3).forEach((m,i)=>{type(m.title,93,1113+i*69,34,gold);type(m.why,310,1113+i*69,29)});
 type('胜方 40  ·  存活 15  ·  发动技能 15  ·  票向命中率 × 30',93,1343,27,'#afbaac');
 return canvas;
}
async function saveBattle(button){
 const b=battleSummary(state);if(!b)return;
 const key=reportKey(state);button.disabled=true;
 try{
  const canvas=await battlePicture(b);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
  if(!blob)throw Error();
  if(!reviewAllowed(state)||reportKey(state)!==key)return;
  const link=document.createElement('a'),url=URL.createObjectURL(blob);
  link.href=url;link.download='三国密议-'+b.name+'-个人战报.png';link.click();setTimeout(()=>URL.revokeObjectURL(url),15000);
 }catch{toast('战报保存失败，请检查浏览器的下载权限。')}finally{button.disabled=false}
}
