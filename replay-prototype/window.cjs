// Use only events visible on the observed camera. All times in local milliseconds.
module.exports=function windowFor(history,at,cfg,smokes=[],all=false){
  const rows=history.filter(s=>s.receivedAt<=at);
  const latest=rows.at(-1)?.gsi;
  if(!latest?.map)return all?[]:null;
  let boundary=0,prev,solo,events=[];
  for(const s of rows){
    const g=s.gsi, time=s.receivedAt, m=g?.map, p=g?.player;
    if(!m||m.name!==latest.map.name){
      events=[];prev=solo=null;boundary=time;continue;
    }
    const phase=g.round?.phase||g.phase_countdowns?.phase;
    const freeze=phase==='freezetime';
    const old=prev?.gsi;
    if(old&&old.map.round!==m.round&&phase!=='over'){
      boundary=prev.receivedAt;solo=null;
      if(!freeze)events=[];
    }
    if(freeze){boundary=time;prev=s;solo=null;continue}
    if(phase==='live'&&events.at(-1)?.round!==m.round)events=[];
    if(!p?.steamid){prev=s;continue}
    const id=String(p.steamid),side=p.team;
    const same=String(old?.player?.steamid)===id;
    const stats=(v)=>v?.allplayers?.[id]?.state??v?.player?.state;
    const a=stats(old)?.round_kills,b=stats(g)?.round_kills;
    const kill=same&&time-prev.receivedAt<3500&&Number.isInteger(a)&&Number.isInteger(b)&&b>a;
    const alive=Object.entries(g.allplayers||{}).filter(([,x])=>x.state?.health>0);
    const mates=alive.filter(([,x])=>x.team===side);
    const foes=alive.filter(([,x])=>['T','CT'].includes(x.team)&&x.team!==side);
    const alone=mates.length===1&&mates[0][0]===id;
    if(!alone||solo?.id!==id||!same)solo=null;
    if(alone&&foes.length&&m.phase==='live'&&phase!=='over'&&!solo)
      solo={id,start:time,n:foes.length};
    const won=solo&&g.round?.win_team===side&&old?.round?.win_team!==side;
    if(kill||won){
      const last=events.at(-1);
      const chain=last?.id===id&&last.round===m.round&&time-last.time<=cfg.chainGap*1000&&
        (!all||time-last.first<=(cfg.maxSeconds-cfg.beforeKill-cfg.afterEvent)*1000);
      const smoke=kill&&smokes.some(k=>k.id===id&&Math.abs(k.time-time)<1800);
      let start=time-1000*(smoke?cfg.smokeLead:cfg.beforeKill);
      if(chain)start=Math.min(start,last.start);
      if(solo)start=Math.min(start,solo.start-1000);
      const reason=solo?'clutch 1v'+solo.n:smoke?'smoke':chain?'multi':'kill';
      events.push({id,start:Math.max(boundary,start),time,reason,round:m.round,
        first:chain?last.first:time,count:(chain?last.count:0)+(kill?b-a:0),
        smoke:smoke||(chain&&last.smoke),clutch:!!solo,boundary});
    }
    prev=s;
  }
  if(all)return events;
  const recent=events.filter(e=>at-e.time<=cfg.recentKill*1000);
  const ev=recent.findLast(e=>e.clutch)||recent.findLast(e=>e.smoke)||recent.at(-1);
  if(!ev){
    if(!latest.player)return null;
    return {seconds:boundary?Math.min(cfg.seconds,(at-boundary)/1000):cfg.seconds,reason:'manual',tail:0};
  }
  const end=Math.min(at,ev.time+cfg.afterEvent*1000);
  return {seconds:Math.min(cfg.maxSeconds,(end-ev.start)/1000),reason:ev.reason,
    tail:(at-end)/1000,eventMs:ev.time,smoke:!!ev.smoke};
};
