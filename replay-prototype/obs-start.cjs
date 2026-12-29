'use strict';
const fs=require('node:fs'), path=require('node:path');
const pid=Number(process.argv[2]);
if(!Number.isSafeInteger(pid)||pid<=0)throw Error('OBS PID missing');
const out=path.join(require('node:os').homedir(),'Videos','CS2-Replays');
fs.mkdirSync(out,{recursive:true});
const log=path.join(out,'controller.log');
function record(...args){
  const line=args.join(' ').replace(/https?:\/\/\S*token=\S+/ig,'[redacted]');
  fs.appendFileSync(log,new Date().toISOString()+' '+line+'\n');
}
console.log=console.error=console.warn=record;
delete process.env.REPLAY_WARMUP_TEAM;
function alive(){try{process.kill(pid,0);return true}catch{return false}}
if(!alive())process.exit(0);
record('OBS',pid,'controller',process.pid);
const started=Date.now();
setInterval(()=>{
  if(!alive()){record('OBS closed');process.exit(0)}
  if(Date.now()-started>30000){
    let fresh=false;
    try{fresh=Date.now()-fs.statSync(path.join(out,'obs-status.txt')).mtimeMs<20000}catch{}
    if(!fresh){record('OBS script inactive');process.exit(0)}
  }
},1000);
async function start(){
  try{await require('./replay.cjs').watch()}
  catch(e){
    if(e.code==='EADDRINUSE'&&Date.now()-started<5000){setTimeout(start,1000);return}
    record('Startup failed:',e.code||e.message);
    process.exit(1);
  }
}
start();
