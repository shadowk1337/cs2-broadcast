"use strict";

const { randomInt } = require("node:crypto");
const { readFileSync, writeFileSync } = require("node:fs");
const path = require("node:path");

try {
  if (!process.argv[2]) throw new Error("Укажи путь к заполненному bo3.json.");
  const source = path.resolve(process.argv[2]);
  const base = JSON.parse(readFileSync(source, "utf8").replace(/^\uFEFF/, ""));
  const map = "de_inferno";
  const mapIndex = base.maplist?.indexOf(map) ?? -1;
  if (mapIndex < 0 || !base.team1?.players || !base.team2?.players) {
    throw new Error("В bo3.json должны быть Inferno и составы обеих команд.");
  }

  let matchid = randomInt(1000000000, 2147483648);
  while (matchid === Number(base.matchid)) matchid = randomInt(1000000000, 2147483648);
  const bonus = {
    ...base,
    matchid,
    num_maps: 1,
    maplist: [map],
    skip_veto: true,
    min_players_to_ready: base.min_players_to_ready ?? base.players_per_team ?? 5,
    min_spectators_to_ready: base.min_spectators_to_ready ?? 0
  };
  if (base.map_sides?.[mapIndex]) bonus.map_sides = [base.map_sides[mapIndex]];
  else delete bonus.map_sides;
  delete bonus.veto_mode;
  delete bonus.veto_first;

  const destination = path.join(path.dirname(source), "bonus-inferno.json");
  writeFileSync(destination, JSON.stringify(bonus, null, 2) + "\n", { encoding: "utf8", flag: "wx" });
  console.log(destination);
} catch (error) {
  const message = error.code === "EEXIST" ? "bonus-inferno.json уже есть рядом с исходником." : error.message;
  console.error(message);
  process.exitCode = 1;
}
