const assert=require('node:assert/strict'),windowFor=require('./window.cjs'),cfg=require('./replays.json');
function point(seconds,kills,round=1){
 return {receivedAt:seconds*1000,gsi:{map:{name:'de_mirage',round},player:{steamid:'123',state:{round_kills:kills}}}};
}
// Simulate the 2s GSI heartbeat between state changes.
const check=(...h)=>windowFor(h.flatMap((p,i)=>{
  const rows=[p];
  for(let t=p.receivedAt+2000;t<h[i+1]?.receivedAt;t+=2000)rows.push({...p,receivedAt:t});
  return rows;
}),30000,cfg);
assert.equal(check(point(29,0)).seconds,10);
assert.equal(check(point(28,0),point(29,1)).seconds,6);
assert.equal(check(point(23,0),point(24,1),point(29,2)).seconds,11);
assert.equal(check(point(18,0),point(19,1),point(29,2)).seconds,6);
assert.equal(check(point(12,0),point(13,1),point(19,2),point(24,3),point(29,4)).seconds,16);
assert.equal(check(point(28,0,0),point(29,0)).seconds,2);
const switched=point(29,1);
switched.gsi.player.steamid='456';
const history=[point(21,0),point(22,1),switched];
const late=check(...history);
assert.equal(late.eventMs,22000);
assert.equal(late.tail,3);
assert.equal(late.seconds,10);
assert.equal(windowFor(history,30000,cfg,[{id:'123',time:22100}]).reason,'smoke');
const freeze=point(29,0,2);
freeze.gsi.round={phase:'freezetime'};
assert.equal(check(...history,freeze).eventMs,22000);
assert.equal(check(point(21,0),switched).reason,'manual');
const one=point(16,0),two=point(28,1);
for(const p of [one,two]){
  p.gsi.map.phase='live';p.gsi.player.team='CT';
  p.gsi.allplayers={123:{team:'CT',state:{health:100,round_kills:p.gsi.player.state.round_kills}},
    456:{team:'T',state:{health:100}},789:{team:'T',state:{health:100}}};
}
two.gsi.round={phase:'over',win_team:'CT'};
two.gsi.allplayers[456].state.health=two.gsi.allplayers[789].state.health=0;
assert.equal(check(one,two).reason,'clutch 1v2');
console.log('Clip window tests passed');
