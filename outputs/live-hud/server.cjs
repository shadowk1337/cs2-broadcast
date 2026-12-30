"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { timingSafeEqual } = require("node:crypto");

const cfgPath = process.argv[2];
const matchPath = process.argv[3] || path.join(__dirname, "..", "bo3.json");
const match = fs.existsSync(matchPath) ? JSON.parse(fs.readFileSync(matchPath, "utf8").replace(/^\uFEFF/, "")) : null;
const teamInfo = team => team ? { name: team.name, players: team.players || {} } : null;
const config = match ? { num_maps: match.num_maps, maplist: match.maplist, team1: teamInfo(match.team1), team2: teamInfo(match.team2) } : null;
const token = cfgPath ? fs.readFileSync(cfgPath, "utf8").match(/"token"\s*"([a-f0-9]{48})"/)?.[1] : undefined;
if (cfgPath && !token) throw new Error("HUD token missing from GSI config.");
let state = { receivedAt: 0, gsi: null, config };
const avatars = new Map();
const avatarHost = /^(?:avatars\.(?:akamai\.|fastly\.|cloudflare\.)?steamstatic\.com|steamcdn-a\.akamaihd\.net|cdn\.(?:akamai|fastly)\.steamstatic\.com)$/;

async function findAvatar(id) {
  try {
    const response = await fetch(`https://steamcommunity.com/profiles/${id}/?xml=1`, { signal: AbortSignal.timeout(6000), redirect: "error" });
    if (!response.ok) return;
    const xml = await response.text();
    const source = xml.match(/<avatarMedium>\s*(?:<!\[CDATA\[)?(https:\/\/[^\s<\]]+)/i)?.[1];
    if (!source) return;
    const url = new URL(source);
    if (avatarHost.test(url.hostname) && /\/[a-f0-9]{40}_medium\.jpg$/i.test(url.pathname)) avatars.set(id, url.href);
  } catch {
    // The overlay uses initials when Steam does not provide an avatar.
  }
}

function prepareAvatars(ids) {
  for (const id of ids) {
    if (!/^7656119\d{10}$/.test(id) || avatars.has(id) || avatars.size >= 64) continue;
    avatars.set(id, null);
    void findAvatar(id);
  }
}

for (const team of [config?.team1, config?.team2]) prepareAvatars(Object.keys(team?.players ?? {}));

const types = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".png": "image/png", ".ttf": "font/ttf" };
const local = new Set(["/index.html", "/hud.css", "/hud.js", "/preview.js", "/preview-inferno.jpg", "/equipment/kevlar.svg", "/equipment/armor_helmet.svg"]);
const shared = /^\/shared\/(?:fonts\/(?:cs2\.css|notosans-(?:regular|bold)\.ttf)|assets\/(?:radars\.js|radars\/[a-z0-9_]+\.png|weapons\/[a-z0-9_]+\.svg))$/;
const localHost = /^(127\.0\.0\.1|localhost):3212$/;

async function receive(req, res) {
  if (!token) return res.writeHead(503).end();
  let bytes = 0;
  const parts = [];
  try {
    for await (const part of req) {
      bytes += part.length;
      if (bytes > 262144) return res.writeHead(413, { Connection: "close" }).end();
      parts.push(part);
    }
    const payload = JSON.parse(Buffer.concat(parts));
    const provided = payload?.auth?.token;
    if (typeof provided !== "string" || !/^[a-f0-9]{48}$/.test(provided) || !timingSafeEqual(Buffer.from(provided), Buffer.from(token))) return res.writeHead(401).end();
    const { provider, map, allplayers, player, phase_countdowns, bomb, round } = payload;
    if (Number(provider?.appid) !== 730 || (allplayers != null && typeof allplayers !== "object")) return res.writeHead(400).end();
    state = { receivedAt: Date.now(), config, gsi: { map, allplayers, player, phase_countdowns, bomb, round } };
    if (allplayers) prepareAvatars(Object.keys(allplayers).slice(0, 32));
    res.writeHead(204).end();
  } catch {
    res.writeHead(400).end();
  }
}

http.createServer((req, res) => {
  if (!localHost.test(req.headers.host || "")) return res.writeHead(403).end();
  res.setHeader("X-Content-Type-Options", "nosniff");
  const pathname = new URL(req.url, "http://127.0.0.1:3212").pathname;
  if (req.method === "POST" && pathname === "/gsi") return void receive(req, res);
  if (req.method !== "GET") return res.writeHead(405).end();
  if (pathname === "/state") {
    const body = JSON.stringify({ ...state, avatars: Object.fromEntries(avatars) });
    return res.writeHead(200, { "Cache-Control": "no-store", "Content-Type": "application/json; charset=utf-8" }).end(body);
  }
  const requested = pathname === "/" ? "/index.html" : pathname.replace(/^\/intermission\//, "/shared/");
  const file = local.has(requested) ? path.join(__dirname, requested.slice(1))
    : shared.test(requested) ? path.join(__dirname, "..", "intermission", requested.slice("/shared/".length)) : null;
  if (!file) return res.writeHead(404).end();
  fs.readFile(file, (error, body) => {
    if (error) return res.writeHead(404).end();
    res.writeHead(200, { "Content-Type": types[path.extname(file)], "Cache-Control": "no-cache" }).end(body);
  });
}).listen(3212, "127.0.0.1", () => {
  console.log("OBS 1920x1080: http://127.0.0.1:3212/");
  console.log("Preview: http://127.0.0.1:3212/?preview");
  console.log(cfgPath ? "Waiting for CS2 Game State Integration" : "Preview only (no GSI config supplied)");
});
