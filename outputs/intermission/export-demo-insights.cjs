"use strict";

const fs = require("node:fs");
const path = require("node:path");

const [demoFile, statsFile = path.join(__dirname, "map-stats.js"),
  destination = path.join(__dirname, "map-insights.js")] = process.argv.slice(2);
if (!demoFile) {
  console.error("Usage: node export-demo-insights.cjs <map.dem> [map-stats.js] [map-insights.js]");
  process.exit(1);
}

function mapName(value) {
  return value.trim().toLowerCase().replace(/^de_/, "").replace(/^dust\s+ii$/, "dust2");
}

function getBaseStats(file) {
  // The importer writes a single JSON assignment. Read its data without running JavaScript.
  const contents = fs.readFileSync(file, "utf8");
  return JSON.parse(contents.replace(/^\s*window\.mapStats\s*=\s*/, "").replace(/;\s*$/, ""));
}

const weaponNames = {
  ak47: "AK-47", awp: "AWP", deagle: "Desert Eagle", m4a1: "M4A4",
  m4a1_silencer: "M4A1-S", usp_silencer: "USP-S", glock: "Glock-18",
  fiveseven: "Five-SeveN", hkp2000: "P2000", elite: "Dual Berettas",
  incgrenade: "Зажигательная", inferno: "Огонь", hegrenade: "HE Grenade",
  molotov: "Молотов", taser: "Zeus x27", sg556: "SG 553", galilar: "Galil AR",
  tec9: "Tec-9", cz75a: "CZ75-Auto", sawedoff: "Sawed-Off", p250: "P250"
};
const weaponName = name => name.startsWith("knife") || name === "bayonet" ? "Нож" :
  (weaponNames[name] || name.replaceAll("_", " ").toUpperCase());

try {
  const parser = require("@laihoe/demoparser2");
  const stats = getBaseStats(statsFile);
  if (!stats?.previousMap || !stats?.mapScore) throw new Error("Import the completed map's stats first.");
  const header = parser.parseHeader(demoFile);
  if (mapName(header.map_name) !== mapName(stats.previousMap)) {
    throw new Error("The demo map does not match the previous map in map-stats.js.");
  }
  const props = ["team_num", "team_rounds_total", "total_rounds_played", "is_warmup_period"];
  const rawEvents = parser.parseEvents(demoFile, ["round_end", "player_death"],
    ["team_num", "X", "Y", "Z", "last_place_name"], ["is_warmup_period"]);
  const roundEnds = rawEvents.filter(event => event.event_name === "round_end" && !event.is_warmup_period);
  const end = roundEnds.at(-1)?.tick;
  if (!Number.isInteger(end)) throw new Error("No completed competitive rounds were found.");
  const finalRows = parser.parseTicks(demoFile, props, [end, end + 32, end + 96]);
  const finalTick = Math.max(...finalRows.map(row => row.tick));
  const players = finalRows.filter(row => row.tick === finalTick && (row.team_num === 2 || row.team_num === 3));
  const demoScores = [...new Set(players.map(row => row.team_num))].map(team =>
    players.find(row => row.team_num === team).team_rounds_total);
  const scoreKey = scores => [...scores].sort((a, b) => a - b).join(":");
  if (demoScores.length !== 2 || scoreKey(demoScores) !== scoreKey(stats.mapScore) ||
      players[0].total_rounds_played !== stats.mapScore.reduce((a, b) => a + b, 0)) {
    throw new Error("The demo's final score does not match the imported map.");
  }
  const names = new Map(players.map(player => [String(player.steamid), player.name]));
  const csvNames = stats.teams.flatMap(team => team.players.map(player => player.name));
  const demoNames = [...names.values()];
  if (csvNames.length !== demoNames.length || [...csvNames].sort().join("\0") !== demoNames.sort().join("\0")) {
    throw new Error("The demo and imported map do not have the same roster.");
  }

  const weapons = new Map();
  const pairs = new Map();
  const deaths = [];
  for (const event of rawEvents) {
    if (event.event_name !== "player_death" || event.is_warmup_period || event.tick > end) continue;
    const attacker = String(event.attacker_steamid);
    const victim = String(event.user_steamid);
    if (attacker === victim || !names.has(attacker) || !names.has(victim) ||
        ![2, 3].includes(event.attacker_team_num) || ![2, 3].includes(event.user_team_num) ||
        event.attacker_team_num === event.user_team_num) continue;

    const kills = weapons.get(attacker) || new Map();
    if (event.weapon) kills.set(event.weapon, (kills.get(event.weapon) || 0) + 1);
    weapons.set(attacker, kills);

    const [left, right] = [attacker, victim].sort();
    const key = left + ":" + right;
    const pair = pairs.get(key) || { left: names.get(left), right: names.get(right), a: 0, b: 0 };
    pair[attacker === left ? "a" : "b"]++;
    pairs.set(key, pair);

    if (Number.isFinite(event.user_X) && Number.isFinite(event.user_Y)) {
      deaths.push({ x: Math.round(event.user_X), y: Math.round(event.user_Y),
        z: Number.isFinite(event.user_Z) ? Math.round(event.user_Z) : null, zone: event.user_last_place_name || "" });
    }
  }

  if (!deaths.length) throw new Error("No playable death coordinates were found in this demo.");
  const playerWeapons = [...names].map(([id, name]) => {
    const top = [...(weapons.get(id) || [])].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
    return { name, weapon: top ? weaponName(top[0]) : null, weaponId: top?.[0] ?? null, kills: top?.[1] ?? 0 };
  });
  const duels = [...pairs.values()].sort((a, b) => (b.a + b.b) - (a.a + a.b) ||
    Math.abs(b.a - b.b) - Math.abs(a.a - a.b)).slice(0, 4)
    .map(pair => pair.a < pair.b ? { left: pair.right, right: pair.left, a: pair.b, b: pair.a } : pair);

  const payload = { sourceKey: stats.sourceKey, previousMap: stats.previousMap, mapScore: stats.mapScore,
    roster: csvNames.sort(), playerWeapons, duels, deaths };
  fs.writeFileSync(destination, "window.mapInsights = " + JSON.stringify(payload) + ";", "utf8");
  console.log(stats.previousMap + " " + stats.mapScore.join(":") + " · " +
    playerWeapons.length + " players · " + duels.length + " duels · " + deaths.length + " deaths");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
