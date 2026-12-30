const fs=require('node:fs'), path=require('node:path');
const {execFile,spawn}=require('node:child_process');
const run=require('node:util').promisify(execFile);
const wait=require('node:timers/promises').setTimeout;
const dir=path.join(require('node:os').homedir(),'Videos'), out=path.join(dir,'CS2-Replays');
const cfg={...require('./replays.json'),...(fs.existsSync(path.join(__dirname,'replays.local.json'))?require('./replays.local.json'):{})};
const windowFor=require('./window.cjs');
const side=x=>({ct:'CT',t:'T',terrorist:'T','counter-terrorist':'CT'})[String(x).toLowerCase()];
const norm=x=>String(x||'').trim().toLowerCase();
async function readMatch(statusOnly=false){
  const since=Date.now();
  const args=['-NoProfile','-NonInteractive','-File',path.join(__dirname,'Read-Match.ps1')];
  if(statusOnly)args.push('-StatusOnly');
  const {stdout}=await run('powershell.exe',args,{timeout:25000,windowsHide:true});
  return {...JSON.parse(stdout.trim()),since};
}
function target(s,at,testTeam,remote){
  const {map:m,player:p}=s?.gsi||{};
  if(!m?.name||!p?.name||!['T','CT'].includes(p.team)||!(at>=s.receivedAt&&at-s.receivedAt<3500))return null;
  const name=m['team_'+p.team.toLowerCase()]?.name;
  const id=String(p.steamid||'');
  const status=remote?.status, roster=remote?.roster;
  const base={player:p.name,steamid:id,map:m.name,round:m.round,gsi_ms:s.receivedAt,
    matchid:status?.matchid,config:status?.loaded_config_file,team:null};
  const fail=source=>({...base,source});
  if(!status||at-remote.since>30000||at<remote.since)return fail('no fresh MyArena status');
  if(status.gamestate==='none'){
    if(m.phase==='warmup'&&['A','B'].includes(testTeam))return {...base,team:testTeam,source:'warmup test'};
    return fail('no active MatchZy match');
  }
  if(!status.team1||!status.team2||status.matchid==null)return fail('missing teams');
  const keys=['A','B'];
  const named=keys.filter(k=>norm(name)&&norm(status[cfg[k]].name)===norm(name));
  const sides=keys.filter(k=>side(status[cfg[k]].side)===p.team);
  if(roster){
    const rows=roster.players.filter(r=>r.id===id);
    if(roster.map!==m.name||rows.length!==1||rows[0].side!==p.team)return fail('roster mismatch');
  }
  if(name&&named.length!==1)return fail('unknown team name');
  if(sides.length!==1||named.length&&named[0]!==sides[0])return fail('side mismatch');
  if(!roster&&!name)return fail('waiting for team names or replay_roster');
  return {...base,team:sides[0],source:roster?'MyArena SteamID':'MatchZy + GSI name'};
}
async function probe(f){
  return JSON.parse((await run('ffprobe',['-v','error','-show_streams','-show_format','-of','json',f])).stdout);
}
async function build(file,team,sec=cfg.seconds,take,offset=0,smart=false,tail=0){
  if(!['A','B'].includes(team)||!(sec>0&&sec<=90&&offset>=0))throw Error('Invalid clip parameters');
  const info=await probe(file);
  function track(n){
    const a=info.streams.filter(x=>x.codec_type==='audio'&&x.tags?.title==='Track'+n);
    if(a.length!==1)throw Error('Expected OBS Track'+n);
    return '0:'+a[0].index;
  }
  const d=Number(info.format.duration)-tail;
  if(tail>0&&d<2)throw Error('Event outside OBS buffer');
  let start=take?Number(offset):Math.max(0,d-sec), copy=false;
  if(smart&&!take&&info.streams.find(x=>x.codec_type==='video')?.codec_name==='h264'){
    const {stdout}=await run('ffprobe',['-v','error','-select_streams','v:0','-show_entries','packet=pts_time,flags','-of','csv=p=0',file]);
    const key=stdout.split(/\r?\n/).filter(x=>x.includes('K')).map(parseFloat)
      .find(t=>t>=start&&t-start<2.2&&d-t>=3);
    if(key!==undefined){start=key;copy=true}
  }
  const len=Math.min(sec,d-start);
  if(!(len>0))throw Error('No audio at offset');
  const args=['-nostdin','-v','error','-n','-ss',String(start),'-i',file];
  if(take)for(const f of ['video.mp4','audio.wav']){
    const src=path.join(take,f);
    if(!(Number((await probe(src)).format.duration)>=len-0.1))throw Error('Take too short');
    args.push('-i',src);
  }
  const game=take?'2:a:0':track(4), voice=track(team==='A'?2:3);
  fs.mkdirSync(out,{recursive:true});
  const dest=path.join(out,(take?'POV_':'Live_')+team+'_'+Date.now());
  args.push('-filter_complex','['+game+']volume=0.55[g];[g]['+voice+']amix=inputs=2:duration=longest:normalize=0,alimiter=limit=0.95:latency=1[a]',
    '-map',take?'1:v:0':'0:v:0','-map','[a]','-t',String(len),'-c:v',...(copy?['copy']:process.env.REPLAY_CPU?
      ['libx264','-preset','veryfast','-crf','18','-threads','4','-pix_fmt','yuv420p']:
      ['h264_nvenc','-preset','p1','-rc','constqp','-qp','20','-profile:v','high','-bf','0','-g','60','-pix_fmt','yuv420p']),
    '-c:a','aac','-b:a','192k','-movflags','+faststart',dest+'.partial.mp4');
  try{await run('ffmpeg',args,{timeout:120000})}
  catch(err){
    if(copy||process.env.REPLAY_CPU)throw err;
    try{fs.unlinkSync(dest+'.partial.mp4')}catch{}
    process.env.REPLAY_CPU='1';
    return build(file,team,sec,take,offset,smart,tail);
  }
  const check=await probe(dest+'.partial.mp4');
  if(!check.streams.some(x=>x.codec_type==='video')||check.streams.filter(x=>x.codec_type==='audio').length!==1||
     !(Math.abs(Number(check.format.duration)-len)<0.3)){
       if(copy)return build(file,team,sec,take,offset,false,tail);
       throw Error('Invalid output');
     }
  fs.renameSync(dest+'.partial.mp4',dest+'.mp4');
  return dest+'.mp4';
}
async function watch(fetchMatch=readMatch){
  const desk=require('./desk.cjs')(out,cfg);
  await desk.listen();
  console.log('OBS dock: http://127.0.0.1:3219/');
  const testTeam=process.env.REPLAY_WARMUP_TEAM;
  if(testTeam)console.log('TEST: unmapped warmup players only ->',testTeam);
  let remote, lastStatus='', skipRoster=false;
  async function refresh(){
    let msg='MyArena unavailable. Auto mix suspended.';
    try{
      remote=await fetchMatch(skipRoster);
      skipRoster=!remote.roster&&!skipRoster;
      const st=remote.status;
      msg=st.gamestate==='none'?'MyArena: no active match':
        [st.loaded_config_file,st.matchid,st.gamestate,'A / Track 2',st[cfg.A]?.name,'B / Track 3',st[cfg.B]?.name,remote.roster?'SteamID check':'GSI names only'].join(' | ');
    }catch{remote=null}
    if(lastStatus!==msg)console.log(lastStatus=msg);
    setTimeout(refresh,12000);
  }
  refresh();
  const get=async()=> (await fetch('http://127.0.0.1:3212/state',{signal:AbortSignal.timeout(800)})).json();
  try{await get()}catch{
    const gsi=path.join(process.env.CS2_GAME_DIR||cfg.gameDir||'', 'csgo/cfg/gamestate_integration_cast_hud.cfg');
    if(!fs.existsSync(gsi))throw Error('Missing GSI config');
    const child=spawn(process.execPath,[path.resolve(__dirname,'../outputs/live-hud/server.cjs'),gsi,path.resolve(__dirname,cfg.match)],{stdio:'inherit',windowsHide:true});
    process.on('exit',()=>child.kill());
  }
  const history=[];
  let last='';
  async function poll(){
    let msg='GSI unavailable';
    try{
      const s=await get(), t=target(s,Date.now(),testTeam,remote);
      if(history.at(-1)?.receivedAt!==s.receivedAt)history.push({...s,routing:t});
      while(history.length&&history[0].receivedAt<Date.now()-40000)history.shift();
      msg=t?t.player+' / '+(t.team||'unmapped')+' / '+t.source:'Waiting for spectator data';
      if(!testTeam)desk.observe(history,Date.now(),msg);
    }catch{desk.observe([],Date.now(),msg)}
    if(msg!==last)console.log(last=msg);
    setTimeout(poll,150);
  }
  poll();
  fs.mkdirSync(out,{recursive:true});
  fs.writeFileSync(path.join(out,'ready.txt'),'');
  const list=()=>fs.readdirSync(dir).filter(n=>/^Replay[ _].*\.(mkv|mp4)$/i.test(n));
  const seen=new Set(list());
  let queue=Promise.resolve();
  async function finish(file,team,clip,at,item){
    for(let i=0;i<60;i++){
      const size=fs.statSync(file).size;
      await wait(400);
      if(!size||size!==fs.statSync(file).size)continue;
      let meta;
      try{meta=await probe(file)}catch{continue}
      if(item&&Number(meta.format.duration)<clip.tail+Math.min(clip.seconds,3))throw Error('Buffer too short');
      const ready=await build(file,team,clip.seconds,null,0,true,clip.tail);
      console.log('Ready:',ready);
      if(item){
        const info=await probe(ready);
        desk.publish(item,ready,Number(info.format.duration));
        return;
      }
      return;
    }
    throw Error('File not finalized');
  }
  console.log('OBS: Start Replay Buffer. Automatic with BO3-Replay.lua, F8 for manual clips.');
  setInterval(()=>{
    try{desk.tick(Date.now())}catch(e){console.warn(e.message)}
    for(const n of list()){
      if(seen.has(n))continue;
      seen.add(n);
      const file=path.join(dir,n);
      try{
        const at=fs.statSync(file).birthtimeMs;
        fs.writeFileSync(path.join(out,'ready.txt'),'');
        const rows=history.filter(s=>s.receivedAt<=at);
        const initial=windowFor(rows,at,cfg);
        const cached=remote;
        const batch=desk.claim(at);
        const update=(batch.length||initial?.eventMs)&&cached?.roster?.smoke
          ?fetchMatch().catch(()=>null):null;
        queue=queue.then(async()=>{
          const live=await update;
          const valid=live?.roster&&live.roster.map===rows.at(-1)?.gsi?.map?.name&&
            live.status.matchid===cached?.status?.matchid;
          const smoke=valid?(live.roster.smoke||[]).map(k=>({id:k.id,time:live.sampleMs-k.age})):[];
          if(batch.length){
            for(const {item,e,t,cutoff} of batch){
              if(desk.items.get(item.id)!==item)continue;
              try{
                const ev=windowFor(rows,e.time,cfg,smoke,true).at(-1)??e;
                const end=Math.min(at,e.time+cfg.afterEvent*1000);
                const clip={eventMs:e.time,tail:(at-end)/1000,seconds:Math.min(cfg.maxSeconds,(end-Math.max(cutoff,ev.start))/1000),reason:ev.reason,smoke:ev.smoke};
                item.smoke=!!ev.smoke;
                fs.appendFileSync(path.join(out,'markers.jsonl'),JSON.stringify({file,unix_ms:Math.round(at),...t,clip})+'\n');
                await finish(file,t.team,clip,at,item);
              }catch(err){item.state='error';console.error(err.message)}
            }
            return;
          }
          const clip=smoke.length?windowFor(rows,at,cfg,smoke):initial;
          const snapshot=clip?.eventMs?rows.findLast(s=>s.receivedAt===clip.eventMs):rows.at(-1);
          let t=clip?.eventMs?snapshot.routing:target(snapshot,at,testTeam,cached);
          if(clip?.eventMs&&t?.matchid!==cached?.status?.matchid){
            console.warn('Match changed. Original saved:',file);return;
          }
          if(t?.source==='no fresh MyArena status'&&Date.now()-at<5000){
            const fresh=await fetchMatch().catch(()=>null);
            if(fresh&&Date.now()-at<10000&&fresh.roster)
              t=target(snapshot,at,testTeam,{...fresh,since:at});
          }
          fs.appendFileSync(path.join(out,'markers.jsonl'),JSON.stringify({file,unix_ms:Math.round(at),...t,clip})+'\n');
          if(!t?.team||!clip||clip.seconds<1){console.warn('Skipped:',t?.source, file);return}
          console.log('Processing:',t.player,t.team,clip.reason,clip.seconds+'s');
          let item;
          if(!testTeam){
            item={id:'manual-'+at,event:at,player:t.player,team:t.team,round:t.round,reason:clip.reason,state:'processing'};
            desk.addManual(item,t,snapshot?.gsi?.map?.phase==='warmup');
          }
          try{await finish(file,t.team,clip,at,item)}catch(err){if(item)item.state='error';throw err}
        }).catch(e=>console.error(e.message));
      }catch(e){console.error(e.message)}
    }
  },350);
}
module.exports={build,target,readMatch,watch};
if(require.main===module)(process.argv[2]?build(...process.argv.slice(2)).then(console.log):watch()).catch(e=>{console.error(e.message);process.exitCode=1});
