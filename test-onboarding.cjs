const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bo3 starter '));
try{
  const game=path.join(dir,'game');
  for(const name of ['outputs/live-hud','replay-prototype','game/csgo/cfg','game/bin/win64'])
    fs.mkdirSync(path.join(dir,name),{recursive:true});
  for(const name of ['onboarding.cjs','outputs/live-hud/gsi.template'])
    fs.copyFileSync(path.join(__dirname,name),path.join(dir,name));
  fs.writeFileSync(path.join(game,'bin/win64/cs2.exe'),'');
  const {prepare}=require(path.join(dir,'onboarding.cjs'));
  const opts=path.join(dir,'replay-prototype/replays.local.json');
  fs.writeFileSync(opts,JSON.stringify({beforeKill:9}));
  prepare(game);
  const scene=path.join(dir,'local/OBS-Starter.json');
  const gsi=path.join(game,'csgo/cfg/gamestate_integration_cast_hud.cfg');
  const first=fs.readFileSync(gsi,'utf8'),layout=fs.readFileSync(scene,'utf8');
  assert.match(first,/"token" "[0-9a-f]{48}"/);
  assert(!layout.includes(first.match(/[0-9a-f]{48}/)[0]));
  const sources=JSON.parse(layout).sources;
  assert.equal(sources.find(x=>x.name==='BO3 Replay Clip').mixers,1);
  for(const s of sources.filter(x=>x.id==='scene'))
    for(const i of s.settings.items)assert(sources.some(x=>x.uuid===i.source_uuid));
  prepare(game);
  assert.equal(fs.readFileSync(gsi,'utf8'),first);
  assert.equal(fs.readFileSync(scene,'utf8'),layout);
  assert.deepEqual(JSON.parse(fs.readFileSync(opts)),{beforeKill:9,gameDir:game});
  fs.writeFileSync(gsi,'other');
  assert.throws(()=>prepare(game));
  assert.equal(fs.readFileSync(gsi,'utf8'),'other');
  console.log('Starter setup and existing config protection passed');
}finally{
  if(path.dirname(dir)===path.resolve(os.tmpdir()) && path.basename(dir).startsWith('bo3 starter '))fs.rmSync(dir,{recursive:true});
}
