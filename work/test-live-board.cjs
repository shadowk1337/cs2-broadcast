const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const dir = fs.mkdtempSync(path.resolve("work/live-board-test-"));
const allMaps = process.argv.includes("--all-maps");
fs.copyFileSync("outputs/intermission/live-board.cjs", path.join(dir, "live-board.cjs"));
fs.writeFileSync(path.join(dir, "bo3.json"), JSON.stringify({num_maps: 3, maplist: ["de_mirage", "de_inferno", "de_nuke"], clinch_series: !allMaps}));
const proc = spawn(process.execPath, ["live-board.cjs", "bo3.json"], {cwd: dir, env:{...process.env,MATCHZY_OVERLAY_TOKEN:"test-secret"},stdio:"ignore"});
const base = "http://127.0.0.1:3210";
const read = async () => {
  const context = {window:{}};
  vm.runInNewContext(await (await fetch(base+"/live-map.js")).text(),context);
  return context.window.liveMapStats && JSON.parse(JSON.stringify(context.window.liveMapStats));
};
const post = (body,key="test-secret") => fetch("http://127.0.0.1:3211/matchzy",{
  method:"POST",headers:{authorization:"Bearer "+key},body:JSON.stringify(body)
});
const team = (name,score,series_score,players=[]) => ({name,score,series_score,players});
const players = [{name:"Test Player",stats:{kills:23,deaths:15,assists:4,damage:2400,rounds_played:24}}];
async function round(matchid,map_number,a,b,seriesA,seriesB,reverse=false) {
  const stats={matchid,map_number,event:"round_end",round_number:a+b-1,team1:team("Север",a,0,players),team2:team("Юг",b,0,players)};
  const result={matchid,map_number,event:"map_result",team1:team("Север",a,seriesA),team2:team("Юг",b,seriesB)};
  for(const payload of reverse?[result,stats]:[stats,result]) assert.equal((await post(payload)).status,204);
}
async function init(matchid) {
  assert.equal((await post({event:"series_start",matchid,num_maps:3})).status,204);
  for(const [map_number,map_name] of ["de_mirage","de_inferno","de_nuke"].entries()) {
    assert.equal((await post({event:"map_picked",matchid,map_number,map_name})).status,204);
  }
}
(async()=>{
  try {
    for(let i=0;i<30;i++){try{await fetch(base+"/live-version");break}catch{await new Promise(r=>setTimeout(r,100))}}
    assert.equal(await read(),null);
    assert.equal((await post({event:"series_start",matchid:100},"bad")).status,401);
    await init(100);
    await round(100,0,13,11,1,0,true);
    let data=await read();
    assert.equal(data.nextMap,"Inferno");
    assert.equal(data.teams[0].name,"Север");
    assert.equal(data.teams[0].players[0].adr,100);
    await round(100,1,11,13,1,1);
    data=await read();
    assert.equal(data.nextNumber,3);
    assert.equal(data.nextMap,"Nuke");
    assert.deepEqual(data.seriesScore,[1,1]);
    await round(100,2,13,11,2,1);
    assert.equal((await read()).finished,true);
    await init(101);
    assert.equal(await read(),null);
    await round(101,0,13,11,1,0);
    await round(101,1,13,11,2,0);
    assert.equal((await read()).finished,!allMaps);
    assert.equal((await read()).nextMap,allMaps ? "Nuke" : "");
    if (allMaps) {
      await round(101,2,13,11,3,0);
      assert.equal((await read()).finished,true);
    }
    assert.equal((await fetch("http://127.0.0.1:3211/live-map.js")).status,404);
    console.log(`Verified MatchZy webhook auth, out-of-order events, maps 1–3, clean reset and sweep (play all maps: ${allMaps}).`);
  } finally { proc.kill(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
