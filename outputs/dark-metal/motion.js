const ctx = document.querySelector("canvas").getContext("2d", {alpha:false});
const art = new Image();
art.src = "horns.png";
const match = window.bo3MapStats[0];
const leader = match.teams.flatMap(team => team.players.map(p => ({...p, team:team.name}))).sort((a,b) => b.kills-a.kills)[0];
const paper="#eeeae2", gold="#c8ac89", quiet="#bab6af", rule="#57534c";
const sans='"CS2 Noto", sans-serif', serif='"Times New Roman",serif';
const clamp=x=>Math.max(0,Math.min(1,x));
const ease=x=>1-Math.pow(1-clamp(x),4);
const smooth=x=>{x=clamp(x);return x*x*(3-2*x)};
const length=19;
function text(s,x,y,size,opts={}) {
  ctx.save();
  ctx.fillStyle=opts.color||paper;
  ctx.font=(opts.italic?"italic ":"")+(opts.bold?"700 ":"400 ")+size+"px "+(opts.font||sans);
  ctx.textAlign=opts.align||"left";
  ctx.letterSpacing=(opts.space||0)+"px";
  ctx.fillText(String(s),x,y,opts.max||1800);
  ctx.restore();
}
function line(x,y,w,alpha=1){ctx.save();ctx.globalAlpha*=alpha;ctx.fillStyle=rule;ctx.fillRect(x,y,w,2);ctx.restore()}
function sweep(t,start,end,draw){
  if(t<start||t>=end)return;
  const enter=ease((t-start)/.78),exit=smooth((t-end+.49)/.49);
  ctx.save();ctx.globalAlpha*=enter*(1-exit);ctx.translate(0,28*(1-enter)-15*exit);draw();ctx.restore();
}
function revealWord(s,x,y,size,t,opts){
  const k=ease(t/.88); ctx.save();ctx.beginPath();ctx.rect(x-12,y-size-8,1500,size+28);ctx.clip();
  text(s,x,y+(1-k)*size*1.22,size,opts);ctx.restore();
}
function background(t){
  const pull=ease(t/3.3),track=smooth((t-3.5)/13);
  const w=1920*(1.55-.55*pull+.095*track),h=w*art.height/art.width;
  const x=1920-w+225*pull+25*track,y=(1080-h)*.42+8*Math.sin(t*.38);
  ctx.fillStyle="#080808";ctx.fillRect(0,0,1920,1080);
  ctx.drawImage(art,x,y,w,h);
  const shade=ctx.createLinearGradient(0,0,1670,0);
  shade.addColorStop(0,"#090a09");shade.addColorStop(.36,"#090a09f2");shade.addColorStop(.61,"#090a097a");shade.addColorStop(1,"#090a0900");
  ctx.fillStyle=shade;ctx.fillRect(0,0,1920,1080);
  const sx=-1350+3300*smooth(t/3.1)+120*Math.sin(t*.53);
  const glint=ctx.createLinearGradient(sx,700,sx+1200,300);
  glint.addColorStop(0,"#0000006e");glint.addColorStop(.47,"#00000005");glint.addColorStop(1,"#0000006e");
  ctx.fillStyle=glint;ctx.fillRect(0,0,1920,1080);
}
function render(t){
  t=t%length;ctx.globalAlpha=1;background(t);
  const left=104,right=1816;
  if(t<4.2){
    ctx.save();ctx.globalAlpha=1-smooth((t-3.55)/.65);
    revealWord("П Г Л",left,325,31,t-.12,{color:gold,bold:true});
    revealWord("БЫЧЬИ",left-4,505,168,t-.27,{bold:true,space:-7});
    revealWord("Яйца",left,685,211,t-.45,{font:serif,italic:true,space:-7});
    ctx.restore();
  }
  sweep(t,3.8,18.75,()=>{
    text("ПГЛ   /   БЫЧЬИ ЯЙЦА",left,104,27,{bold:true,space:2});
    text("COUNTER-STRIKE  2",right,104,23,{align:"right",color:quiet,space:3});
    line(left,140,right-left);
    line(left,916,right-left);
    text("СЕРИЯ",left,985,21,{color:gold,space:3});
    text(match.seriesScore.join(" : "),left+132,990,38,{bold:true});
    text("СЛЕДУЮЩАЯ КАРТА",right-210,985,22,{color:quiet,space:2,align:"right"});
    text(match.nextMap,right,993,52,{italic:true,font:serif,align:"right"});
  });
  sweep(t,4.0,10.65,()=>{ text("ИТОГ КАРТЫ",left,320,26,{color:gold,space:4});text(match.previousMap,left-5,435,118,{font:serif,italic:true}); });
  match.teams.forEach((team,i)=>sweep(t,4.17+i*.15,10.65,()=>{
    const y=610+i*149;
    line(left,y-117,832);
    text(team.name,left,y,60,{bold:i===0,max:614,color:i===0?paper:quiet,space:-1});
    text(match.mapScore[i],left+832,y+3,105,{align:"right",bold:true,space:-5,color:i===0?paper:quiet});
  }));
  sweep(t,10.55,18.62,()=>{
    text("ЛИДЕР ПО УБИЙСТВАМ",left,320,26,{color:gold,space:4});
    text(leader.name,left-4,465,108,{font:serif,italic:true,max:980,space:-3});
    text(leader.team,left,532,35,{color:quiet});
  });
  const stats=[[leader.kills,"УБИЙСТВА"],[leader.deaths,"СМЕРТИ"],[leader.adr.toLocaleString("ru-RU"),"ADR"]];
  stats.forEach(([v,label],i)=>sweep(t,10.9+.105*i,18.62,()=>{
    const x=left+292*i;line(x,625,254);
    text(v,x,745,92,{bold:true,space:-4});text(label,x,796,24,{color:quiet,space:2});
  }));
  const black=1-Math.min(smooth(t/.48),smooth((length-t)/.55));
  ctx.fillStyle="rgba(5,5,5,"+black+")";ctx.fillRect(0,0,1920,1080);
}
window.ready=Promise.all([art.decode(),document.fonts.load('400 24px "CS2 Noto"'),document.fonts.load('700 24px "CS2 Noto"')]).then(()=>{
  window.render=render;
  if(location.search.includes("render")){render(0);return}
  const start=performance.now();function frame(now){render((now-start)/1000);requestAnimationFrame(frame)}requestAnimationFrame(frame);
});
