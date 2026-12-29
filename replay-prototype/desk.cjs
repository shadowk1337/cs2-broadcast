const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {randomUUID}=require('node:crypto');
const windowFor=require('./window.cjs');
const {chooseStinger}=require('./obs-transition.cjs');
function desk(out,cfg,port=3219){
  fs.mkdirSync(out,{recursive:true});
  const token=randomUUID();
  let requested=null,series='',map='',roundKey='';
  const items=new Map(), pending=new Map();
  let session='',phase='',info='Waiting for CS2',notice='',lastSave=0,lastPlay=0,until=0,cutoff=0;
  function write(name,body){
    const dest=path.join(out,name);
    fs.writeFileSync(dest+'.tmp',body);
    fs.renameSync(dest+'.tmp',dest);
  }
  const validFile=f=>typeof f==='string'&&path.dirname(f)===out&&/^Live_[AB]_\d+\.mp4$/.test(path.basename(f))&&fs.existsSync(f);
  function persist(){
    if(!series)return;
    const clips=[...items.values()].filter(x=>x.state==='ready');
    write('replays-'+series+'.json',JSON.stringify({map,roundKey,clips}));
  }
  function selectSeries(id){
    items.clear();pending.clear();requested=null;roundKey='';map='';series=id;
    try{
      const data=JSON.parse(fs.readFileSync(path.join(out,'replays-'+id+'.json'),'utf8'));
      for(const x of data.clips){
        if(!x.map)x.map=data.map||'';
        if(!x.roundKey)x.roundKey=x.warmup?'warmup':String(x.round??'');
        if(validFile(x.file))items.set(x.id,x);
      }
      map=data.map;roundKey=data.roundKey;
    }catch(e){if(e.code!=='ENOENT')console.warn('Replay history unavailable',e.message)}
  }
  function addManual(item,t,warmup){
    if(String(t.matchid)!==series||t.map!==map)return;
    Object.assign(item,{map,warmup,roundKey:warmup?'warmup':String(t.round??'')});
    items.set(item.id,item);
  }
  function roundOf(g,t){
    const r=g?.map?.round??g?.round?.number??g?.round?.round??t?.round;
    return r==null||r===''?'':String(r);
  }
  function status(){
    try{
      const [stamp,state]=fs.readFileSync(path.join(out,'obs-status.txt'),'utf8').trim().split(' ');
      if(Date.now()-stamp*1000<4000)return state;
    }catch{}
    return 'offline';
  }
  function command(action,file=''){
    write('desk.txt',[Math.floor(Date.now()/1000),randomUUID(),action,file,''].join('\n'));
  }
  function observe(history,now,msg){
    info=msg;
    const row=history.at(-1), g=row?.gsi,t=row?.routing;
    if(!g?.map||now-row.receivedAt>3500)return;
    phase=g.phase_countdowns?.phase||g.round?.phase||'';
    until=phase==='freezetime'&&g.phase_countdowns?.phase_ends_in!=null?
      row.receivedAt+1000*Number(g.phase_countdowns.phase_ends_in):0;
    if(!t?.team||!t.matchid||!/^\d+$/.test(String(t.matchid)))return;
    const key=t.matchid+'/'+t.map;
    if(session!==key){
      if(series!==String(t.matchid))selectSeries(String(t.matchid));
      if(map!==t.map){
        for(const [id,x] of items)if(!x.favorite)items.delete(id);
        roundKey='';map=t.map;persist();
      }
      session=key;pending.clear();notice='';write('ready.txt','');
    }
    const warmup=g.map.phase==='warmup'||phase==='warmup';
    const live=g.round?.phase==='live'||phase==='live'||phase==='bomb';
    const next=warmup?'warmup':roundOf(g,t);
    if((live||warmup)&&next!==''&&roundKey!==next){
      roundKey=next;notice='';write('ready.txt','');
      for(const [id,x] of items)if(['error','missed'].includes(x.state))items.delete(id);
      persist();
    }
    const e=windowFor(history,now,cfg,[],true).at(-1);
    if(!e||e.time!==row.receivedAt||e.time<=cutoff||status()!=='ready')return;
    if(!warmup&&next!==''&&String(e.round)!==next)return;
    const id=session+'/'+e.round+'/'+e.id+'/'+e.first;
    if(items.get(id)?.event===e.time)return;
    const item={id,event:e.time,player:t.player,steamid:t.steamid,team:t.team,map,roundKey,warmup,round:e.round,reason:e.reason,count:e.count,state:'buffering'};
    items.set(id,item);
    pending.set(id,{item,e,t,cutoff});
  }
  function tick(now){
    const obs=status();
    if(requested){
      if(obs==='playing'){
        if(!requested.started){
          requested.started=true;
          const item=items.get(requested.id);
          if(item){item.shown=true;persist()}
        }
        notice='Воспроизводится повтор · '+requested.player;
      }else if(requested.started){
        notice=obs==='ready'?'Возврат к игре':'Показ прерван. Проверь сцену OBS.';
        requested=null;
      }else if(now-lastPlay>4500){
        notice='OBS не подтвердил запуск. Проверь сцену Scene и скрипт BO3-Replay.lua.';
        requested=null;
      }
    }
    if(obs!=='ready'){
      cutoff=now;
      for(const x of pending.values())x.item.state='missed';
      pending.clear();
      return;
    }
    for(const [id,x] of pending){
      if(now-x.e.time>23000){x.item.state='missed';pending.delete(id)}
    }
    if(!pending.size||now-lastSave<3000)return;
    const times=Array.from(pending.values(),x=>x.e.time);
    if(now-Math.max(...times)<cfg.afterEvent*1000&&now-Math.min(...times)<10000)return;
    command('save');lastSave=now;
  }
  function claim(at){
    const batch=[];
    for(const [id,x] of pending){
      if(x.e.time>at||at-x.e.time>25000)continue;
      pending.delete(id);
      x.item.state='processing';batch.push(x);
    }
    return batch;
  }
  function publish(item,file,seconds){
    if(items.get(item.id)!==item)return;
    Object.assign(item,{file,seconds:+seconds.toFixed(1),state:'ready'});
    notice='';persist();
  }
  async function play(id){
    if(id==='stop'){command('stop');return}
    const x=items.get(id);
    if(!x?.file||x.state!=='ready'||status()!=='ready'||Date.now()-lastPlay<1000)throw Error('Not ready');
    if(!validFile(x.file)||requested)throw Error('Missing clip or busy');
    lastPlay=Date.now();
    try {
      const preferred=cfg.playerTransitions?.[x.steamid] || cfg.playerTransitions?.[x.player];
      const transition=await chooseStinger(preferred,cfg.randomExcludedTransitions||[]);
      notice='Выбран transition · '+transition;
      console.log('Replay transition:',transition);
    } catch (e) {
      console.warn('Replay transition randomizer unavailable:',e.message);
    }
    command('play',x.file);
    requested={id,player:x.player,started:false};
    notice='Ждём подтверждения OBS · '+x.player;
  }
  const server=http.createServer(async (req,res)=>{
    const send=(code,type,body)=>{res.writeHead(code,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store','X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff'});res.end(body)};
    const host='127.0.0.1:'+server.address().port;
    if(req.headers.host!==host)return send(403,'text/plain','Forbidden');
    try{
      if(req.method==='GET'&&req.url==='/')return send(200,'text/html',fs.readFileSync(path.join(__dirname,'desk.html'),'utf8').replace('DESK_TOKEN',token));
      if(req.method==='GET'&&req.url==='/state'){
        const ordered=[...items.values()].sort((a,b)=>Number(b.event||0)-Number(a.event||0));
        return send(200,'application/json',JSON.stringify({sessionId:token.slice(0,8),phase,map,roundKey,left:Math.max(0,Math.ceil((until-Date.now())/1000)),info,obs:status(),notice,items:ordered.map(({file,...rest})=>rest)}));
      }
      if(req.method==='GET'&&req.url.startsWith('/preview/')){
        const x=items.get(decodeURIComponent(req.url.slice(9)));
        if(!validFile(x?.file)||req.headers['sec-fetch-site']==='cross-site')return send(404,'text/plain','Missing clip');
        const size=fs.statSync(x.file).size;
        const range=req.headers.range,r=/^bytes=(\d+)-(\d*)$/.exec(range||'');
        const start=Number(r?.[1]||0),end=Math.min(Number(r?.[2]||size-1),size-1);
        if(range&&(!r||start>end))return send(416,'text/plain','Invalid range');
        if(r)res.setHeader('Content-Range',`bytes ${start}-${end}/${size}`);
        res.writeHead(r?206:200,{'Content-Type':'video/mp4','Content-Length':end-start+1,'Accept-Ranges':'bytes','Cache-Control':'no-store','Cross-Origin-Resource-Policy':'same-origin'});
        const stream=fs.createReadStream(x.file,{start,end});
        res.on('close',()=>stream.destroy());stream.on('error',()=>res.destroy());stream.pipe(res);return;
      }
      if(req.method==='POST'&&req.headers.origin==='http://'+host&&req.headers['x-replay']===token&&req.url.startsWith('/star/')){
        const x=items.get(decodeURIComponent(req.url.slice(6)));
        if(!validFile(x?.file))throw Error('Missing clip');
        x.favorite=!x.favorite;
        if(!x.favorite&&x.map!==map)items.delete(x.id);
        persist();return send(200,'text/plain','OK');
      }
      if(req.method==='POST'&&req.headers.origin==='http://'+host&&req.headers['x-replay']===token&&req.url.startsWith('/play/')){
        await play(decodeURIComponent(req.url.slice(6)));return send(200,'text/plain','OK');
      }
      send(403,'text/plain','Forbidden');
    }catch{send(409,'text/plain','Clip unavailable')}
  });
  return {server,observe,tick,claim,publish,addManual,items,listen:()=>new Promise((resolve,reject)=>{
    server.once('error',reject);
    server.listen(port,'127.0.0.1',()=>{write('desk.txt','');resolve()});
  })};
}
module.exports=desk;
