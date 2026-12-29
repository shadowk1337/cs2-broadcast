'use strict';

const fs = require('node:fs');
const crypto = require('node:crypto');

const configPath = process.env.APPDATA + '\\obs-studio\\plugin_config\\obs-websocket\\config.json';

function digest(value) {
  return crypto.createHash('sha256').update(value).digest('base64');
}

function readConfig() {
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  if (!config.server_enabled) throw new Error('OBS WebSocket server is disabled');
  return config;
}

function request(ws, requestType, requestData = {}) {
  const requestId = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${requestType} timed out`)), 4000);
    const onMessage = event => {
      let message;
      try { message = JSON.parse(event.data); } catch { return; }
      if (message.op !== 7 || message.d?.requestId !== requestId) return;
      clearTimeout(timer);
      ws.removeEventListener('message', onMessage);
      const status = message.d.requestStatus;
      if (!status?.result) reject(new Error(status?.comment || `${requestType} failed`));
      else resolve(message.d.responseData || {});
    };
    ws.addEventListener('message', onMessage);
    ws.send(JSON.stringify({ op: 6, d: { requestType, requestId, requestData } }));
  });
}

async function withObs(callback) {
  const config = readConfig();
  const ws = new WebSocket(`ws://127.0.0.1:${config.server_port || 4455}`);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('OBS WebSocket connection timed out')), 4000);
    ws.addEventListener('open', () => { clearTimeout(timer); resolve(); });
    ws.addEventListener('error', event => { clearTimeout(timer); reject(event.error || new Error('OBS WebSocket connection failed')); });
  });
  try {
    const hello = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('OBS WebSocket hello timed out')), 4000);
      const onMessage = event => {
        const message = JSON.parse(event.data);
        if (message.op !== 0) return;
        clearTimeout(timer);
        ws.removeEventListener('message', onMessage);
        resolve(message.d);
      };
      ws.addEventListener('message', onMessage);
    });
    const auth = hello.authentication;
    const identify = { rpcVersion: hello.rpcVersion };
    if (auth) identify.authentication = digest(digest(config.server_password + auth.salt) + auth.challenge);
    ws.send(JSON.stringify({ op: 1, d: identify }));
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('OBS WebSocket identify timed out')), 4000);
      const onMessage = event => {
        const message = JSON.parse(event.data);
        if (message.op !== 2) return;
        clearTimeout(timer);
        ws.removeEventListener('message', onMessage);
        resolve();
      };
      ws.addEventListener('message', onMessage);
    });
    return await callback(ws);
  } finally {
    ws.close();
  }
}

async function chooseStinger(preferredName, excludedNames = []) {
  return withObs(async ws => {
    const list = await request(ws, 'GetSceneTransitionList');
    const available = (list.transitions || list.transitionList || [])
      .map(x => x.transitionName)
      .filter(name => /^stinger(?:\s*\(\d+\))?$/i.test(name));
    if (!available.length) throw new Error('No Stinger transitions found');
    const current = list.currentSceneTransitionName;
    const excluded = new Set(excludedNames.map(name => String(name).toLowerCase()));
    const preferred = available.find(name => name.toLowerCase() === String(preferredName || '').toLowerCase());
    const pool = available.filter(name => name !== current && !excluded.has(name.toLowerCase()));
    const fallbackPool = available.filter(name => !excluded.has(name.toLowerCase()));
    const chosen = preferred || (pool.length ? pool : fallbackPool)[Math.floor(Math.random() * (pool.length ? pool : fallbackPool).length)];
    await request(ws, 'SetCurrentSceneTransition', { transitionName: chosen });
    return chosen;
  });
}

module.exports = { chooseStinger };

