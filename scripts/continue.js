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
