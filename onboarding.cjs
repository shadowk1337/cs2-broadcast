'use strict';
const fs=require('node:fs'),path=require('node:path');
const {randomUUID,randomBytes}=require('node:crypto');
const {spawnSync}=require('node:child_process');
const {createInterface}=require('node:readline/promises');
const root=__dirname, local=path.join(root,'local');
const options=path.join(root,'replay-prototype/replays.local.json');
const read=f=>fs.existsSync(f)?JSON.parse(fs.readFileSync(f,'utf8').replace(/^\uFEFF/,'')):{};
const file=(game)=>path.join(game,'csgo/cfg/gamestate_integration_cast_hud.cfg');
const valid=g=>!!g&&fs.existsSync(path.join(g,'bin/win64/cs2.exe'))&&fs.existsSync(path.dirname(file(g)));
function discover(){
  const steam=path.join(process.env['ProgramFiles(x86)']||'C:\\Program Files (x86)','Steam');
  const vdf=path.join(steam,'steamapps/libraryfolders.vdf');
  const dirs=[steam];
  if(fs.existsSync(vdf))for(const m of fs.readFileSync(vdf,'utf8').matchAll(/"path"\s+"([^"]+)"/g))dirs.push(m[1].replaceAll('\\\\','\\'));
  return [process.env.CS2_GAME_DIR,read(options).gameDir,...dirs.map(d=>path.join(d,'steamapps/common/Counter-Strike Global Offensive/game'))].find(valid);
}
function collection(){
  const source=(name,id,settings,mixers=0)=>({name,id,versioned_id:id,uuid:randomUUID(),settings,mixers,volume:1,enabled:true,muted:false});
  const game=source('CS2','game_capture',{capture_mode:'window',window:'Counter-Strike 2:SDL_app:cs2.exe',priority:2});
  const hud=source('GSI HUD','browser_source',{url:'http://127.0.0.1:3212/',width:1920,height:1080});
  const clip=source('BO3 Replay Clip','ffmpeg_source',{is_local_file:true,local_file:'',looping:false,restart_on_activate:true,close_when_inactive:true,hw_decode:true},1);
  const scene=(name,children)=>source(name,'scene',{id_counter:children.length,items:children.map((s,i)=>({
    name:s.name,source_uuid:s.uuid,id:i+1,visible:true,align:5,pos:{x:0,y:0},scale:{x:1,y:1},bounds_type:2,bounds:{x:1920,y:1080},bounds_align:0
  }))});
  const scenes=[scene('Scene',[game,hud]),scene('BO3 Replay',[clip])];
  return {name:'CS2 Broadcast Starter',current_scene:'Scene',current_program_scene:'Scene',scene_order:scenes.map(({name})=>({name})),sources:[game,hud,clip,...scenes]};
}
function prepare(game){
  if(!valid(game))throw Error('Нужна папка game с bin/win64/cs2.exe и csgo/cfg.');
  const dest=file(game);
  if(!fs.existsSync(dest)){
    const text=fs.readFileSync(path.join(root,'outputs/live-hud/gsi.template'),'utf8');
    fs.writeFileSync(dest,text.replace('$token',randomBytes(24).toString('hex')),{flag:'wx'});
  }
  const gsi=fs.readFileSync(dest,'utf8');
  if(!gsi.includes('http://127.0.0.1:3212/gsi')||!/"token"\s*"[a-f0-9]{48}"/.test(gsi))
    throw Error('Найден другой GSI-конфиг. Он сохранён без изменений. Проверь '+dest);
  const opts=read(options);
  if(opts.gameDir!==game){
    const tmp=options+'.tmp';
    fs.writeFileSync(tmp,JSON.stringify({...opts,gameDir:game},null,2),{flag:'wx'});
    fs.renameSync(tmp,options);
  }
  fs.mkdirSync(local,{recursive:true});
  const scenes=path.join(local,'OBS-Starter.json');
  if(!fs.existsSync(scenes))fs.writeFileSync(scenes,JSON.stringify(collection(),null,2),{flag:'wx'});
  fs.writeFileSync(path.join(local,'NEXT.txt'),[
    '1. Перезапусти CS2. В OBS создай отдельный профиль для теста, холст 1920×1080.',
    '2. Scene Collection → Import → '+scenes+'. Выбери CS2 Broadcast Starter. Проверь окно CS2 в источнике CS2.',
    '3. Settings → Output → Advanced → Recording → MKV, треки 1–4. Streaming → Track 1. Replay Buffer → Enable, 30 секунд.',
    '4. В Scene добавь аудиоисточники. В Advanced Audio Properties оставь игру на 1 и 4, кастеров на 1, team1 только на 2, team2 только на 3. Отключи общий Desktop Audio. Сцена BO3 Replay уже содержит медиаплеер.',
    '5. Tools → Scripts → + → '+path.join(root,'replay-prototype/BO3-Replay.lua'),
    '6. Docks → Custom Browser Docks → Повторы → http://127.0.0.1:3219/. Settings → Hotkeys → Save Replay → F8.',
    '7. Зайди в наблюдатели. Проверь http://127.0.0.1:3212/state и индикатор OBS в панели. Для готовых повторов нужны MatchZy, доступ MyArena и игрок из состава.',
    '8. Перед эфиром проверь микшер, голос каждой команды, сохранение клипа и возврат по F9. Не загружай эти локальные файлы на GitHub.'
  ].join('\r\n'));
}
async function main(){
  const game=discover();
  const check=(ok,name,hint)=>console.log((ok?'[OK] ':'[  ] ')+name+(ok?'':' — '+hint));
  check(fs.existsSync('C:\\Program Files\\nodejs\\node.exe'),'Node для OBS','установи Node.js 24 LTS в стандартную папку');
  check(fs.existsSync('C:\\Program Files\\obs-studio\\bin\\64bit\\obs64.exe'),'OBS Studio','проверь путь установки OBS 32');
  for(const exe of ['ffmpeg','ffprobe'])check(spawnSync(exe,['-version'],{windowsHide:true}).status===0,exe,'установи FFmpeg и добавь его в PATH');
  check(game,'CS2 '+(game||''),'укажи папку game в пункте 4');
  check(game&&fs.existsSync(file(game)),'GSI','используй пункт 4');
  check(process.env.MYARENA_API_TOKEN,'MyArena','только для реальных повторов, переменная пользователя Windows MYARENA_API_TOKEN');
  const match=read(path.join(root,'outputs/bo3.json'));
  check(match.matchid&&[match.team1,match.team2].every(t=>Object.keys(t?.players||{}).length&&Object.keys(t.players).every(k=>/^\d{17}$/.test(k))),'Локальный состав','заполни outputs/bo3.json после подготовки');
  if(!process.argv.includes('--prepare'))return;
  const rl=createInterface({input:process.stdin,output:process.stdout});
  try{
    const target=game||path.resolve((await rl.question('Путь к папке game в CS2 → ')).trim().replaceAll('"',''));
    if(!valid(target))throw Error('Не найдена папка игры. Проверь путь.');
    if(!/^y$/i.test((await rl.question('Создать недостающий GSI в '+path.dirname(file(target))+' и локальные файлы проекта? [y/N] ')).trim()))return;
    require('./setup.cjs');prepare(target);
    console.log('Далее открой '+path.join(local,'NEXT.txt'));
  }finally{rl.close()}
}
module.exports={collection,prepare};
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1});
