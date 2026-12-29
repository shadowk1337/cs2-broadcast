import {spawn} from "node:child_process";
import {resolve,join} from "node:path";
import {pathToFileURL} from "node:url";
import {tmpdir} from "node:os";
import {mkdtempSync,writeFileSync} from "node:fs";
import {once} from "node:events";
import {setTimeout as sleep} from "node:timers/promises";
const out=resolve("outputs/dark-metal");
const browser=spawn("C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",["--headless=new","--disable-gpu","--allow-file-access-from-files","--remote-debugging-port=19418","--user-data-dir="+mkdtempSync(join(tmpdir(),"metal-render-")),"about:blank"],{stdio:"ignore"});
let sock, encoder;
try{
 let page;for(let i=0;i<80&&!page;i++){try{page=(await(await fetch("http://127.0.0.1:19418/json/list")).json()).find(x=>x.type==="page")}catch{}await sleep(100)}
 sock=new WebSocket(page.webSocketDebuggerUrl);await once(sock,"open");let n=0;const waiting=new Map();
 sock.onmessage=({data})=>{const r=JSON.parse(data);if(waiting.has(r.id)){waiting.get(r.id)(r);waiting.delete(r.id)}};
 const call=(method,params)=>new Promise(done=>{waiting.set(++n,done);sock.send(JSON.stringify({id:n,method,params}))});
 const ev=async expression=>{const r=await call("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true});if(r.result.exceptionDetails)throw Error(r.result.exceptionDetails.exception?.description);return r.result.result.value};
 await call("Page.navigate",{url:pathToFileURL(join(out,"index.html")).href+"?render"});
 for(let i=0;i<60&&!await ev('typeof window.render==="function"');i++)await sleep(120);
 encoder=spawn("ffmpeg",["-hide_banner","-loglevel","error","-y","-f","image2pipe","-framerate","30","-vcodec","mjpeg","-i","pipe:0","-c:v","libx264","-preset","veryfast","-crf","17","-pix_fmt","yuv420p","-movflags","+faststart",join(out,"Dark-Metal.mp4")],{stdio:["pipe","ignore","inherit"]});
 const end=once(encoder,"close");
 for(let i=0;i<570;i++){
   const data=await ev('render('+i+'/30);document.querySelector("canvas").toDataURL("image/jpeg",.96)');
   const bytes=Buffer.from(data.split(",")[1],"base64");if(i===216)writeFileSync(join(out,"score.jpg"),bytes);
   if(!encoder.stdin.write(bytes))await once(encoder.stdin,"drain");
 }
 encoder.stdin.end();if((await end)[0])throw Error("Video encoding failed");
}finally{sock?.close();browser.kill();encoder?.kill()}
