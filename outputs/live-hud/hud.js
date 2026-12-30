"use strict";

const byId = id => document.getElementById(id);
const stage = byId("stage");
const previewMode = new URLSearchParams(location.search).get("preview");
const preview = previewMode !== null || location.protocol === "file:";
const sideNames = { CT: "Спецназ", T: "Террористы" };
const phaseNames = { live: "Раунд", freezetime: "Закупка", warmup: "Разминка", halftime: "Смена сторон", paused: "Пауза", timeout_ct: "Тайм-аут CT", timeout_t: "Тайм-аут T", defuse: "Обезвреживание", bomb: "Бомба установлена", over: "Раунд завершён", gameover: "Карта завершена" };
const mapName = map => String(map ?? "").replace(/^de_/, "").replaceAll("_", " ").replace(/\b[a-z]/g, letter => letter.toUpperCase());
const shown = value => value ?? "—";
const hp = player => player.state?.health;
const num = value => value == null || value === "" || !Number.isFinite(Number(value)) ? undefined : Number(value);
const signatures = new WeakMap();
const moneyFormat = new Intl.NumberFormat("ru-RU");
const utilityNames = new Set(["c4", "decoy", "flashbang", "hegrenade", "incgrenade", "molotov", "smokegrenade"]);
let liveState;

function node(tag, className = "", label) {
  const element = document.createElement(tag);
  element.className = className;
  if (label != null) element.textContent = label;
  return element;
}

function update(element, state, draw) {
  const signature = JSON.stringify(state);
  if (signatures.get(element) === signature) return;
  element.replaceChildren(...draw());
  signatures.set(element, signature);
}

function resize() {
  const scale = Math.min(innerWidth / 1920, innerHeight / 1080);
  stage.style.transform = `translate(${(innerWidth - 1920 * scale) / 2}px, ${(innerHeight - 1080 * scale) / 2}px) scale(${scale})`;
}

function weaponName(item) {
  const key = String(item?.name || "").replace(/^weapon_/, "");
  if (/^(knife|bayonet)/.test(key)) return "knife";
  return /^[a-z0-9_]+$/.test(key) ? key : "";
}

function weaponIcon(item, className = "weapon-icon") {
  const image = node("img", className);
  const key = weaponName(item);
  if(preview)return node("span","demo-icon",({smokegrenade:"S",flashbang:"F",usp_silencer:"USP",m4a1_silencer:"M4A1"})[key]||key.toUpperCase());
  image.alt = "";
  if (key) {
    image.src = `/shared/assets/weapons/${key}.svg`;
    image.addEventListener("error", () => { image.style.visibility = "hidden"; }, { once: true });
  } else image.style.visibility = "hidden";
  return image;
}

function avatar(name, source) {
  const badge = node("span", "avatar");
  badge.append(node("span", "avatar-initials", Array.from(String(name ?? "").trim()).slice(0, 2).join("").toUpperCase() || "·"));
  if (source) {
    const image = node("img");
    image.alt = "";
    image.referrerPolicy = "no-referrer";
    image.src = source;
    image.addEventListener("error", () => image.remove(), { once: true });
    badge.append(image);
  }
  return badge;
}

function inventory(player) {
  const weapons = Object.values(player.weapons ?? {});
  const primary = weapons.find(item => weaponName(item) && !utilityNames.has(weaponName(item)) && !["Knife", "Pistol", "Grenade", "C4", "StackableItem", "Equipment"].includes(item.type));
  const pistol = weapons.find(item => item.type === "Pistol");
  const mainWeapon = primary || pistol || weapons.find(item => item.state === "active" && !utilityNames.has(weaponName(item)));
  const utility = weapons.filter(item => utilityNames.has(weaponName(item)))
    .sort((a, b) => Number(weaponName(b) === "c4") - Number(weaponName(a) === "c4"));
  return { main: weaponName(mainWeapon), secondary: primary ? weaponName(pistol) : "", utility: utility.map(weaponName) };
}

function fillGear({ main, secondary, utility }) {
  const items = [];
  if (main) items.push(weaponIcon({ name: main }));
  if (secondary) items.push(weaponIcon({ name: secondary }, "secondary-icon"));
  if (utility.length) {
    const grenades = node("span", "player-utility");
    grenades.append(...utility.map(name => weaponIcon({ name }, `utility-icon${name === "c4" ? " c4" : ""}`)));
    items.push(grenades);
  }
  return items;
}

function describeTeam(side, gsi, players, config) {
  const data = gsi.map[side === "CT" ? "team_ct" : "team_t"] ?? {};
  const configured = [config?.team1, config?.team2].filter(team => team?.name);
  const rosterMatches = configured.map(team => ({ team, count: players.filter(player => Object.hasOwn(team.players ?? {}, player.id)).length }));
  rosterMatches.sort((first, second) => second.count - first.count);
  const match = rosterMatches[0]?.count > (rosterMatches[1]?.count ?? 0) ? rosterMatches[0].team : undefined;
  const providedName = String(data.name ?? "").trim();
  return { side, name: match?.name || providedName || sideNames[side], score: data.score, players, seriesTeam: configured.indexOf(match) };
}

function renderScore(team, id) {
  const target = byId(id);
  target.dataset.side = team.side;
  update(target, [team.name, team.score], () => [node("b", "identity", team.name), node("strong", "", shown(team.score))]);
}

function renderEconomy(teams, gsi) {
  const target = byId("buy-economy");
  target.hidden = gsi.map.phase === "gameover" || gsi.phase_countdowns?.phase !== "freezetime";
  if (target.hidden) return;
  const totals = teams.map(({ side, players }) => {
    const sum = key => {
      const amounts = players.map(player => num(player.state?.[key]));
      return amounts.length && amounts.every(amount => amount !== undefined)
        ? amounts.reduce((total, amount) => total + amount, 0) : undefined;
    };
    return { side, cash: sum("money"), gear: sum("equip_value") };
  });
  target.hidden = totals.every(({ cash, gear }) => cash === undefined && gear === undefined);
  if (target.hidden) return;
  update(target, totals, () => totals.map(({ side, cash, gear }) => {
    const line = node("div", "economy-team");
    line.dataset.side = side;
    for (const [label, amount] of [["Деньги", cash], ["Экипировка", gear]]) {
      const metric = node("span", "economy-metric", label);
      metric.append(node("strong", "", amount === undefined ? "—" : `$${moneyFormat.format(amount)}`));
      line.append(metric);
    }
    return line;
  }));
}

function renderRoster(team, id, selected, avatars) {
  const target = byId(id);
  target.dataset.side = team.side;
  const rows = team.players.slice(0, 5);
  target.hidden = !rows.length;
  update(target, [team.name, rows.map(player => player.id)], () => {
    const head = node("div", "roster-head");
    head.append(node("b", "roster-team", team.name), node("span", "", "Оружие"), node("span", "money", "$"), node("span", "kd", "K/A/D"), node("span", "hp-value", "HP"));
    return [head, ...rows.map(() => {
      const row = node("div", "player-row");
      const identity = node("span", "player-identity");
      identity.append(node("span", "player-name"), node("span", "player-armor"));
      row.append(node("span"), identity, node("span", "player-gear"), node("span", "money"), node("span", "kd"), node("span", "hp-value"), node("span", "health-track"));
      return row;
    })];
  });

  for (const [index, player] of rows.entries()) {
    const row = target.children[index + 1];
    const [portrait, identity, gear, money, stats, health, track] = row.children;
    update(portrait, [player.name, avatars[player.id]], () => [avatar(player.name, avatars[player.id])]);
    identity.firstElementChild.textContent = player.name;
    identity.title = player.name;
    const armor = num(player.state?.armor);
    const helmet = player.state?.helmet === true;
    const armorBadge = identity.lastElementChild;
    armorBadge.hidden = !(armor > 0) || num(hp(player)) === 0;
    if(preview)armorBadge.hidden=true;
    if (!armorBadge.hidden) {
      update(armorBadge, [armor, helmet], () => {
        const icon = node("img");
        icon.src = helmet ? "/equipment/armor_helmet.svg" : "/equipment/kevlar.svg";
        icon.alt = helmet ? "Броня со шлемом" : "Броня";
        return [icon, node("span", "", armor)];
      });
    }
    const equipment = inventory(player);
    update(gear, equipment, () => fillGear(equipment));
    const cash = num(player.state?.money);
    money.textContent = cash == null ? "—" : `$${moneyFormat.format(cash)}`;
    const totals = player.match_stats;
    stats.textContent = totals ? [totals.kills, totals.assists, totals.deaths].map(shown).join(" / ") : "—";
    const playerHealth = num(hp(player));
    health.textContent = shown(playerHealth);
    row.classList.toggle("dead", playerHealth === 0);
    row.classList.toggle("selected", player.id === selected);
    track.hidden = playerHealth == null;
    if (playerHealth != null) {
      track.style.setProperty("--health", `${Math.max(0, Math.min(100, playerHealth))}%`);
      track.setAttribute("role", "meter");
      track.setAttribute("aria-label", "Здоровье");
      track.setAttribute("aria-valuenow", String(playerHealth));
    }
  }
}

function renderFocus(player, observed, avatars) {
  const target = byId("focus");
  target.hidden = !player || hp(player) === 0;
  if (target.hidden) return;
  target.dataset.side = player.team;
  const weapons = Object.values(observed.weapons ?? player.weapons ?? {});
  const weapon = weapons.find(item => item.state === "active");
  const health = observed.state?.health ?? hp(player);
  update(target, [player.id, player.name, avatars[player.id], weaponName(weapon)], () => [
    avatar(player.name, avatars[player.id]), node("strong", "subject", player.name),
    ...(weaponName(weapon) ? [weaponIcon(weapon)] : []), node("span", "focus-health"), node("span", "focus-ammo")
  ]);
  target.querySelector(".focus-health").textContent = health == null ? "" : `${health} HP`;
  const ammo = weapon?.ammo_clip;
  const reserve = weapon?.ammo_reserve;
  const ammoLabel = target.querySelector(".focus-ammo");
  ammoLabel.hidden = ammo == null;
  if (ammo != null) ammoLabel.textContent = reserve == null ? `${ammo}` : `${ammo} / ${reserve}`;
}

function position(value) {
  if (typeof value !== "string") return null;
  const coords = value.split(",").map(num);
  return coords.length === 3 && coords.every(coord => coord !== undefined) ? coords : null;
}

function renderRadar(map, players, observed, bomb) {
  const panel = byId("radar-panel");
  const radar = Object.hasOwn(window.cs2Radars, map) ? window.cs2Radars[map] : null;
  const points = players.map(player => ({ player, coords: position(player.position) })).filter(point => point.coords && point.player.state?.health > 0);
  panel.hidden = !radar || !points.length;
  if (panel.hidden) return;
  const inspected = points.find(({ player }) => player.id === observed)?.coords;
  const lower = radar.lowerMax != null && inspected?.[2] < radar.lowerMax;
  const source = `/shared/assets/radars/${map}${lower ? "_lower" : ""}.png`;
  const radarImage = byId("radar-image");
  if (radarImage.getAttribute("src") !== source) radarImage.src = source;
  const radarFloor = byId("radar-floor");
  radarFloor.hidden = radar.lowerMax == null;
  radarFloor.textContent = lower ? "Нижний уровень" : "Верхний уровень";
  const pins = points.map(({ player, coords }) => ({ coords, side: player.team, selected: player.id === observed }));
  const bombPosition = position(bomb?.position);
  if (bombPosition && ["planted", "dropped", "planting", "defusing"].includes(bomb.state)) pins.push({ coords: bombPosition, key: "B", bomb: true });
  update(byId("radar-points"), [map, lower, pins], () => pins.flatMap(pin => {
    const [x, y, z] = pin.coords;
    if (radar.lowerMax != null && (z < radar.lowerMax) !== lower) return [];
    const left = 100 * (x - radar.x) / (1024 * radar.scale);
    const top = 100 * (radar.y - y) / (1024 * radar.scale);
    if (left < 0 || left > 100 || top < 0 || top > 100) return [];
    const dot = node("span", `pin${pin.selected ? " selected" : ""}${pin.bomb ? " bomb" : ""}`, pin.key);
    dot.dataset.side = pin.side ?? "";
    dot.style.left = `${left}%`;
    dot.style.top = `${top}%`;
    return [dot];
  }));
}

function renderClock({ gsi, receivedAt }) {
  const phase = gsi.map.phase === "gameover" ? "gameover" : gsi.phase_countdowns?.phase ?? gsi.map.phase;
  const seconds = num(gsi.phase_countdowns?.phase_ends_in);
  const tick = ["live", "freezetime", "warmup", "bomb", "defuse", "halftime", "timeout_ct", "timeout_t"].includes(phase);
  const remaining = seconds === undefined ? undefined : Math.max(0, Math.ceil(seconds - (tick && !preview ? Math.max(0, Date.now() - receivedAt) / 1000 : 0)));
  byId("clock").textContent = remaining === undefined || ["over", "paused", "gameover"].includes(phase) ? "—" : `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}`;
  const round = num(gsi.map.round);
  const totalScore = Number(gsi.map.team_ct?.score ?? 0) + Number(gsi.map.team_t?.score ?? 0);
  const roundLabel = round == null ? "Раунд" : `Раунд ${Math.max(1, phase === "over" ? round : totalScore + 1)}`;
  byId("phase").textContent = phase === "live" ? roundLabel : phaseNames[phase] ?? roundLabel;
  byId("clock").parentElement.dataset.bomb = String(phase === "bomb" || (phase === "live" && gsi.round?.bomb === "planted"));
}

function render(state) {
  const { gsi, config, avatars = {} } = state;
  if (!gsi?.map?.name || !gsi.allplayers || (!preview && Date.now() - state.receivedAt > 7000)) {
    stage.hidden = true;
    return;
  }
  const players = Object.entries(gsi.allplayers).filter(([, player]) => sideNames[player.team])
    .map(([id, player]) => ({ ...player, id })).sort((a, b) => (a.observer_slot || 10) - (b.observer_slot || 10));
  if (!players.length) { stage.hidden = true; return; }
  stage.hidden = false;
  const teams = ["CT", "T"].map(side => describeTeam(side, gsi, players.filter(player => player.team === side), config));
  if (teams[0].seriesTeam === 1 && teams[1].seriesTeam === 0) teams.reverse();
  const selected = players.find(player => player.id === gsi.player?.steamid);
  for (const [index, label] of ["left", "right"].entries()) {
    renderScore(teams[index], `score-${label}`);
    renderRoster(teams[index], `roster-${label}`, selected?.id, avatars);
  }
  renderEconomy(teams, gsi);
  const configured = Array.isArray(config?.maplist) && config.maplist.includes(gsi.map.name) ? config.maplist : [];
  const mapIndex = configured.indexOf(gsi.map.name);
  const series = configured.length > 1 ? `Карта ${mapIndex + 1} из ${config.num_maps ?? configured.length}` : "";
  update(byId("maps"), [gsi.map.name, series], () => {
    const title = node("span", "map-tag current", mapName(gsi.map.name));
    return series ? [title, node("span", "series-map", series)] : [title];
  });
  renderFocus(selected, gsi.player, avatars);
  if(!preview)renderRadar(gsi.map.name, players, selected?.id, gsi.bomb);
  renderClock(state);
}

async function poll() {
  try {
    const response = await fetch("/state", { cache: "no-store", signal: AbortSignal.timeout(2500) });
    if (!response.ok) throw new Error("HUD state unavailable");
    liveState = await response.json();
    render(liveState);
  } catch {
    if (!liveState || Date.now() - liveState.receivedAt > 7000) stage.hidden = true;
  } finally {
    setTimeout(poll, 120);
  }
}

window.addEventListener("resize", resize);
resize();
async function previewWithRoster() {
  try {
    const response = await fetch("/state", { cache: "no-store", signal: AbortSignal.timeout(2500) });
    if (!response.ok) return;
    const { config, avatars = {} } = await response.json();
    const gsi = structuredClone(previewState.gsi);
    for (const [side, team] of [["CT", config?.team1], ["T", config?.team2]]) {
      const sample = Object.entries(gsi.allplayers).filter(([, player]) => player.team === side);
      const roster = Object.entries(team?.players ?? {});
      for (const [index, [id, player]] of sample.entries()) {
        if (!roster[index]) continue;
        const [steamid, name] = roster[index];
        const replacement = { ...player, steamid, name };
        delete gsi.allplayers[id];
        gsi.allplayers[steamid] = replacement;
        if (gsi.player.steamid === id) gsi.player = replacement;
      }
    }
    render({ ...previewState, gsi, config: config ?? previewState.config, avatars });
  } catch {
    // Keep the sample visible if the local service is unavailable.
  }
}

let previewState;
if (preview) {
  previewState = window.hudPreview;
  if (previewMode === "buy") {
    previewState = structuredClone(previewState);
    previewState.gsi.phase_countdowns = { phase: "freezetime", phase_ends_in: "12.0" };
    for (const player of Object.values(previewState.gsi.allplayers)) {
      player.state.health = 100;
    }
  }
  stage.classList.add("preview");
  render(previewState);
  if (location.protocol!=="file:" && (previewMode === "roster" || previewMode === "buy")) void previewWithRoster();
} else poll();
