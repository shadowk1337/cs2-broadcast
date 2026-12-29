"use strict";

// Reads the local cs-hud feed and reports camera decisions without sending game input.
const feed = "ws://127.0.0.1:31982";
const minimumHold = 3200;
const switchMargin = 18;
const recentAction = 1400;
const knownPhases = new Set(["live", "bomb", "defuse"]);
const previous = new Map();
let activeMap, selected, lastCut = 0, lastState = 0;
let socket, retry, stopping = false;

function vector(value) {
  if (typeof value !== "string") return null;
  const coordinates = value.split(",").map(Number);
  return coordinates.length === 3 && coordinates.every(Number.isFinite) ? coordinates : null;
}

function contactScore(player, opponent) {
  if (!player.position || !opponent.position) return 0;
  const offset = opponent.position.map((coordinate, index) => coordinate - player.position[index]);
  const distance = Math.hypot(...offset);
  if (!distance || distance > 1150 || Math.abs(offset[2]) > 120) return 0;
  const aim = player.aim;
  const aimLength = aim && Math.hypot(...aim);
  const alignment = aimLength ? offset.reduce((sum, component, index) => sum + component * aim[index], 0) / (distance * aimLength) : 0;
  return 7 * (1 - distance / 1150) + 32 * Math.max(0, (alignment - 0.75) / 0.25);
}

function reset() {
  previous.clear();
  selected = undefined;
  lastCut = 0;
}

function preview(gsi, now) {
  const phase = gsi.phase_countdowns?.phase;
  const map = gsi.map?.name;
  if (map !== activeMap || now - lastState > 3000) reset();
  activeMap = map;
  lastState = now;
  if (!map || gsi.player?.activity === "menu" || !knownPhases.has(phase)) {
    reset();
    return;
  }
  const players = Object.entries(gsi.allplayers ?? {}).flatMap(([id, entry]) => {
    if (!["CT", "T"].includes(entry.team) || !(entry.state?.health > 0)) return [];
    return [{ id, entry, position: vector(entry.position), aim: vector(entry.forward) }];
  });
  if (!players.length) return;

  const ranked = players.map(player => {
    const { entry, id } = player;
    const last = previous.get(id);
    const { health, round_totaldmg: damage = 0, round_kills: kills = 0 } = entry.state;
    const hurt = last && health < last.health ? now : (last?.hurt ?? 0);
    const hit = last && damage > last.damage ? now : (last?.hit ?? 0);
    const kill = last && kills > last.kills ? now : (last?.kill ?? 0);
    previous.set(id, { health, damage, kills, hurt, hit, kill });

    const enemies = players.filter(candidate => candidate.entry.team !== entry.team);
    const contact = Math.max(0, ...enemies.map(enemy => contactScore(player, enemy)));
    const takesDamage = now - hurt < recentAction;
    const dealsDamage = now - hit < recentAction;
    const madeKill = now - kill < recentAction;
    const objective = String(gsi.bomb?.player ?? "") === id && ["planting", "defusing"].includes(gsi.bomb?.state);
    const clutch = enemies.length > 1 && players.length - enemies.length === 1;
    const score = contact + 18 * takesDamage + 27 * dealsDamage + 17 * madeKill + 90 * objective + 12 * clutch;
    const reason = objective ? "действие с бомбой" : madeKill ? "недавний фраг" : dealsDamage ? "наносит урон" :
      takesDamage ? "под огнём" : contact > 15 ? "возможный контакт" : clutch ? "клатч" : "игрок жив";
    return { player, score, reason, objective };
  }).sort((a, b) => b.score - a.score);

  const best = ranked[0];
  const current = ranked.find(candidate => candidate.player.id === selected);
  if (best.player.id === selected) return;
  if (current && !best.objective && (now - lastCut < minimumHold || best.score < current.score + switchMargin)) return;
  if (!selected) {
    const inGame = ranked.find(candidate => candidate.player.id === String(gsi.player?.steamid));
    if (inGame && !best.objective && best.score < inGame.score + switchMargin) {
      selected = inGame.player.id;
      lastCut = now;
      return;
    }
  }
  selected = best.player.id;
  lastCut = now;
  console.log(`[${new Date(now).toLocaleTimeString("ru-RU")}] ${map} · ${best.player.entry.name} (${best.player.entry.team}) · ${best.reason}`);
}

function connect() {
  socket = new WebSocket(feed);
  socket.addEventListener("open", () => console.log("Поток CS2 подключён. В журнале только рекомендуемые переключения."));
  socket.addEventListener("message", ({ data }) => {
    let message;
    try { message = JSON.parse(data); } catch { return; }
    if (message.event === "state" && message.body?.gsiState) preview(message.body.gsiState, Date.now());
  });
  socket.addEventListener("error", () => {});
  socket.addEventListener("close", () => {
    reset();
    if (!stopping) {
      console.log("Жду локальный cs-hud на порту 31982.");
      retry = setTimeout(connect, 2000);
    }
  });
}

process.on("SIGINT", () => {
  stopping = true;
  clearTimeout(retry);
  socket?.close();
});
connect();
