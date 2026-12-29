const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.OBSERVER_GATEWAY_PORT || 8787);
const HOST = process.env.OBSERVER_GATEWAY_HOST || '127.0.0.1';
const TOKEN = process.env.OBSERVER_GATEWAY_TOKEN || crypto.randomBytes(18).toString('hex');
const publicDir = path.join(__dirname, 'public');
const clients = new Map();
const state = { mode: 'auto', owner: null, ownerRole: null, leaseUntil: 0, lastCommand: null };

function authorized(req) {
  const h = req.headers.authorization || '';
  const q = new URL(req.url, `http://${req.headers.host}`).searchParams.get('token');
  return h === `Bearer ${TOKEN}` || q === TOKEN;
}
function json(res, code, data) { res.writeHead(code, {'Content-Type':'application/json; charset=utf-8','Access-Control-Allow-Origin':'*'}); res.end(JSON.stringify(data)); }
function body(req) { return new Promise((resolve,reject)=>{let s=''; req.on('data',c=>s+=c); req.on('end',()=>{try{resolve(s?JSON.parse(s):{})}catch(e){reject(e)}})}); }
function clearExpired() { if (state.owner && Date.now() > state.leaseUntil) { state.owner=null; state.ownerRole=null; state.leaseUntil=0; state.mode='auto'; } }
function canControl(id, role) { clearExpired(); return role === 'host' || (state.mode === 'remote' && state.owner === id); }
function broadcast() { for (const c of clients.values()) c.write(`data: ${JSON.stringify(state)}\n\n`); }

const server = http.createServer(async (req,res)=>{
  const u = new URL(req.url, `http://${req.headers.host}`);
  if (req.method === 'OPTIONS') { res.writeHead(204, {'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Authorization, Content-Type'}); return res.end(); }
  if (u.pathname === '/health') return json(res,200,{ok:true, state});
  if (!authorized(req)) return json(res,401,{error:'unauthorized'});
  clearExpired();
  if (req.method === 'GET' && u.pathname === '/state') return json(res,200,state);
  if (req.method === 'GET' && u.pathname === '/events') {
    res.writeHead(200, {'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive','Access-Control-Allow-Origin':'*'});
    res.write(`data: ${JSON.stringify(state)}\n\n`); clients.set(Symbol(),res); return;
  }
  try {
    const b = await body(req);
    if (req.method === 'POST' && u.pathname === '/claim') {
      const id=String(b.id||''), role=String(b.role||'observer');
      if (!['observer1','observer2'].includes(id) || !['observer'].includes(role)) return json(res,400,{error:'invalid observer slot'});
      if (state.mode==='local') return json(res,409,{error:'local takeover is active',state});
      if (state.owner && state.owner!==id) return json(res,409,{error:'another observer owns control',state});
      state.mode='remote'; state.owner=id; state.ownerRole=role; state.leaseUntil=Date.now()+15000; broadcast(); return json(res,200,state);
    }
    if (req.method === 'POST' && u.pathname === '/heartbeat') {
      if (!canControl(b.id,b.role)) return json(res,403,{error:'control denied',state});
      state.leaseUntil=Date.now()+15000; broadcast(); return json(res,200,state);
    }
    if (req.method === 'POST' && u.pathname === '/release') {
      if (!canControl(b.id,b.role)) return json(res,403,{error:'control denied',state});
      state.mode='auto'; state.owner=null; state.ownerRole=null; state.leaseUntil=0; broadcast(); return json(res,200,state);
    }
    if (req.method === 'POST' && u.pathname === '/local-takeover') {
      state.mode='local'; state.owner='host'; state.ownerRole='host'; state.leaseUntil=Date.now()+86400000; broadcast(); return json(res,200,state);
    }
    if (req.method === 'POST' && u.pathname === '/auto') {
      if (b.role!=='host') return json(res,403,{error:'host only'});
      state.mode='auto'; state.owner=null; state.ownerRole=null; state.leaseUntil=0; broadcast(); return json(res,200,state);
    }
    if (req.method === 'POST' && u.pathname === '/command') {
      if (!canControl(b.id,b.role)) return json(res,403,{error:'control denied',state});
      state.lastCommand={by:b.id||'host', command:String(b.command||''), at:new Date().toISOString()};
      state.leaseUntil=Date.now()+15000; broadcast(); return json(res,200,state);
    }
    return json(res,404,{error:'not found'});
  } catch(e) { return json(res,400,{error:e.message}); }
});

server.listen(PORT,HOST,()=>{
  console.log(`Observer Gateway listening on http://${HOST}:${PORT}`);
  console.log(`Gateway token: ${TOKEN}`);
});
