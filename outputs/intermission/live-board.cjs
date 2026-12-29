"use strict";

const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { randomBytes, timingSafeEqual } = require("node:crypto");

const root = __dirname;
const secret = process.env.MATCHZY_OVERLAY_TOKEN || randomBytes(24).toString("hex");
const localMatchPath = path.join(root, "..", "bo3.json");
const configPath = process.argv[2] || (fs.existsSync(localMatchPath) ? localMatchPath : null);
const config = configPath ? JSON.parse(fs.readFileSync(configPath, "utf8").replace(/^\uFEFF/, "")) : {};
const initialMaps = config.maplist ?? [];
if (!Array.isArray(initialMaps)) throw new Error("The MatchZy configuration must contain maplist.");
const playAllMaps = [false, 0, "false", "0"].includes(config.clinch_series);
const configuredMapCount = Number.isInteger(config.num_maps) && config.num_maps > 0 ? config.num_maps : 3;

const stateFile = path.join(root, ".live-board.json");
const blank = id => ({ id, maps: [...initialMaps], data: {}, published: null });
let state = fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, "utf8")) : blank(null);
function save() {
  const tmp = stateFile + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(state));
  fs.renameSync(tmp, stateFile);
}
const mapLabel = value => String(value).replace(/^de_/, "").replace(/^./, c => c.toUpperCase());
const scores = event => [event.team1.score, event.team2.score];

function publish() {
  const complete = Object.entries(state.data).filter(([, map]) => map.result)
    .sort(([a],[b]) => Number(b) - Number(a));
  if (!complete.length) return;
  const [index, map] = complete[0];
  if (!map.round || scores(map.round).join() !== scores(map.result).join() || !state.maps[index]) return;
  const result = map.result;
  const seriesScore = [result.team1.series_score, result.team2.series_score];
  const mapCount = state.mapCount ?? configuredMapCount;
  const winsToClinch = Math.floor(mapCount / 2) + 1;
  const finished = Number(index) + 1 >= mapCount || (!playAllMaps && seriesScore.some(score => score >= winsToClinch));
  const upcoming = state.maps[Number(index) + 1];
  state.published = {
    sourceKey: state.id + "/" + index, previousMap: mapLabel(state.maps[index]),
    nextMap: finished ? "" : upcoming ? mapLabel(upcoming) : "Карта уточняется",
    nextNumber: Number(index) + 2, finished, seriesScore, mapScore: scores(result),
    teams: [map.round.team1, map.round.team2].map(team => ({
      name: team.name,
      players: team.players.map(({ name, stats }) => ({
        name, kills: stats.kills, deaths: stats.deaths, assists: stats.assists,
        adr: stats.rounds_played > 0 ? Math.round(stats.damage * 10 / stats.rounds_played) / 10 : null
      }))
    }))
  };
}

function accept(event) {
  const id = String(event.matchid);
  if (!/^\d+$/.test(id)) return;
  if (state.id === null || (event.event === "series_start" && state.id !== id)) state = blank(id);
  if (state.id !== id) return;
  const number = event.map_number;
  if (event.event === "series_start") {
    if (Number.isInteger(event.num_maps) && event.num_maps > 0) state.mapCount = event.num_maps;
    save();
    return;
  }
  if (!Number.isInteger(number) || number < 0 || number >= (state.mapCount ?? configuredMapCount)) return;
  if (event.event === "map_picked" && /^[a-z0-9_]+$/i.test(event.map_name)) {
    state.maps[number] = event.map_name;
  } else if (event.event === "map_result" || event.event === "round_end") {
    const teams = [event.team1, event.team2];
    if (!teams.every(team => team && typeof team.name === "string" && Number.isInteger(team.score))) return;
    const slot = state.data[number] ||= {};
    if (event.event === "map_result") {
      if (!teams.every(team => Number.isInteger(team.series_score))) return;
      slot.result = event;
    } else if (teams.every(team => Array.isArray(team.players) && team.players.length &&
      team.players.every(player => typeof player?.name === "string" && player.stats))) {
      if ((slot.round?.round_number ?? -1) <= event.round_number) slot.round = event;
    }
  } else {
    return;
  }
  publish();
  save();
}

http.createServer(async (req, res) => {
  if (req.method !== "POST" || req.url !== "/matchzy") return res.writeHead(404).end();
  const received = Buffer.from(req.headers.authorization || "");
  const expected = Buffer.from("Bearer " + secret);
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) return res.writeHead(401).end();
  try {
    let bytes = 0;
    const parts = [];
    for await (const part of req) {
      bytes += part.length;
      if (bytes > 262144) return res.writeHead(413).end();
      parts.push(part);
    }
    accept(JSON.parse(Buffer.concat(parts)));
    res.writeHead(204).end();
  } catch {
    res.writeHead(400).end();
  }
}).listen(3211, "127.0.0.1");

const types = { ".html":"text/html; charset=utf-8", ".css":"text/css; charset=utf-8", ".js":"text/javascript; charset=utf-8",
  ".mp4":"video/mp4", ".png":"image/png", ".svg":"image/svg+xml", ".woff2":"font/woff2", ".ttf":"font/ttf" };
http.createServer((req, res) => {
  if (req.method !== "GET") return res.writeHead(405).end();
  const url = new URL(req.url, "http://localhost");
  if (url.pathname === "/live-map.js" || url.pathname === "/live-version") {
    const payload = JSON.stringify(state.published);
    const version = require("node:crypto").createHash("sha256").update(payload).digest("hex");
    res.setHeader("Cache-Control", "no-store");
    if (url.pathname === "/live-version") return res.end(version);
    res.setHeader("Content-Type", types[".js"]);
    return res.end("window.liveMapStats=" + payload + ";window.liveVersion=" + JSON.stringify(version) + ";");
  }
  const relative = url.pathname === "/" ? "cinematic.html" : url.pathname.slice(1);
  if (!/^(cinematic\.html|[a-z][a-z-]+\.(js|css)|(?:assets|fonts|media)\/[a-zA-Z0-9_./-]+)$/.test(relative) ||
      relative.split("/").includes("..")) return res.writeHead(404).end();
  const file = path.join(root, relative);
  const type = types[path.extname(file)];
  if (!type || !fs.existsSync(file) || !fs.statSync(file).isFile()) return res.writeHead(404).end();
  const length = fs.statSync(file).size;
  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || "");
  res.setHeader("Content-Type", type);
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Accept-Ranges", "bytes");
  if (range) {
    const start = Number(range[1]);
    const end = range[2] ? Math.min(Number(range[2]), length - 1) : length - 1;
    if (start > end) return res.writeHead(416, { "Content-Range": "bytes */" + length }).end();
    res.writeHead(206, { "Content-Range": `bytes ${start}-${end}/${length}`, "Content-Length": end - start + 1 });
    return fs.createReadStream(file, { start, end }).pipe(res);
  }
  res.setHeader("Content-Length", length);
  fs.createReadStream(file).pipe(res);
}).listen(3210, "127.0.0.1");

console.log("OBS: http://127.0.0.1:3210/cinematic.html");
console.log("MatchZy receiver: http://127.0.0.1:3211/matchzy");
console.log("Authorization header: Bearer " + secret);
