"use strict";

const board = window.bo3Overlay;
const sceneIndex = ["mirage", "dust2", "inferno"].indexOf(window.location.hash.slice(1));
const externalBackground = new URLSearchParams(window.location.search).get("background") === "external";
const testMatchId = new URLSearchParams(window.location.search).get("test-match");
const testPreview = /^\d+$/.test(testMatchId ?? "");
const fixedScene = Boolean(board && sceneIndex >= 0);
const preMatch = fixedScene && sceneIndex === 0;
const previous = fixedScene ? board.maps[sceneIndex - 1] : null;
const candidates = [window.liveMapStats, window.bo3MapStats?.[sceneIndex - 1], window.mapStats];
const mapData = fixedScene
  ? candidates.find(data => previous && data?.sourceKey === (testPreview ? testMatchId : board.matchId) + "/" + (sceneIndex - 1) &&
      [previous.key, previous.name].some(name => name.toLowerCase() === data.previousMap?.toLowerCase()))
  : window.liveMapStats || window.mapStats;
const waitingForStats = fixedScene && !preMatch && !mapData;
const config = fixedScene ? {
  ...window.match, ...mapData, finished: false, nextNumber: sceneIndex + 1,
  nextMap: board.maps[sceneIndex].name, previousMap: previous?.name,
  teams: mapData?.teams ?? board.teams, seriesScore: mapData?.seriesScore ?? (preMatch ? [0, 0] : null)
} : { ...window.match, ...mapData };
const waitingForLive = Boolean(!fixedScene && window.liveVersion && !window.liveMapStats);
document.body.classList.toggle("live-waiting", waitingForLive);
if (window.liveVersion) window.setInterval(async () => {
  try {
    const version = await fetch("/live-version", { cache: "no-store" });
    if (version.ok && await version.text() !== window.liveVersion) window.location.reload();
  } catch { /* Keep the last complete screen if the local service goes away. */ }
}, 1500);
const numberFormat = new Intl.NumberFormat("ru", { maximumFractionDigits: 1 });
const get = id => document.getElementById(id);
const set = (id, value) => { get(id).textContent = value; };

function node(tag, className = "", value = "") {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = value;
  return element;
}

function updateScale() {
  const scale = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
  get("stage").style.setProperty("--scale", scale);
}

set("event", config.event);
set("previous", preMatch ? "Составы команд" : config.previousMap +
  (mapData || waitingForStats ? " / Итоги карты" : " / Пример статистики"));
set("next-caption", config.finished ? "" : (preMatch ? "" : "Далее / ") + "Карта " + config.nextNumber);
set("next-map", config.finished ? "Серия завершена" : config.nextMap);
if (config.finished) document.querySelector(".phase").textContent = "Итоги серии";
if (waitingForLive) document.querySelector(".phase").textContent = "Ожидаем итогов карты";
if (preMatch) document.querySelector(".phase").textContent = "Скоро начнём";
if (fixedScene && testPreview) document.querySelector(".phase").textContent = "Тестовый матч 1×1";
set("team-one", config.teams[0].name);
set("team-two", config.teams[1].name);
set("series-score", config.seriesScore?.join(" : ") ?? "—");
set("previous-score", preMatch ? "Порядок карт  /  " + board.maps.map(map => map.name).join("  →  ") :
  waitingForStats ? "" : [
  config.previousMap,
  config.teams[0].name,
  config.mapScore.join(" : "),
  config.teams[1].name
].join("  /  "));
updateScale();
window.addEventListener("resize", updateScale);

const players = config.teams.flatMap(team =>
  team.players.map(player => ({ ...player, team: team.name }))
);

function spotlight(title, key, caption) {
  const candidates = players.filter(player => Number.isFinite(player[key]));
  if (!candidates.length) return null;
  const leader = candidates.reduce((best, player) => player[key] > best[key] ? player : best);
  const slide = node("article", "slide spotlight");
  const profile = node("div");
  profile.append(node("div", "overline", title), node("h2", "", leader.name), node("div", "team-name", leader.team));

  const metric = node("div");
  metric.append(node("div", "big-number", numberFormat.format(leader[key])), node("div", "number-caption", caption));

  const secondary = node("div", "secondary");
  const record = node("span");
  record.append("K–D ", node("strong", "", leader.kills + "–" + leader.deaths));
  const adr = node("span");
  adr.append("ADR ", node("strong", "", Number.isFinite(leader.adr) ? numberFormat.format(leader.adr) : "—"));
  secondary.append(record, adr);
  slide.append(profile, metric, secondary);
  return slide;
}

function scoreboard(firstPlayer) {
  const slide = node("article", "slide scoreboards");
  for (const team of config.teams) {
    const column = node("section");
    const table = node("table");
    const heading = table.createTHead().insertRow();
    for (const label of ["Игрок", "K", "D", "A", "ADR"]) {
      const cell = node("th", "", label);
      cell.scope = "col";
      heading.append(cell);
    }

    const rows = table.createTBody();
    const ordered = [...team.players].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
    for (const player of ordered.slice(firstPlayer, firstPlayer + 5)) {
      const row = rows.insertRow();
      const adr = Number.isFinite(player.adr) ? numberFormat.format(player.adr) : "—";
      for (const value of [player.name, player.kills, player.deaths, player.assists ?? "—", adr]) {
        row.append(node("td", "", value));
      }
    }
    column.append(node("h2", "", team.name), table);
    slide.append(column);
  }
  return slide;
}

const scoreboardCount = Math.ceil(Math.max(...config.teams.map(team => team.players.length)) / 5);
const defaultSlides = [
  spotlight("Лидер по фрагам", "kills", "Убийства"),
  spotlight("Лидер по урону", "adr", "Урон за раунд"),
  ...Array.from({ length: scoreboardCount }, (_, index) => scoreboard(index * 5))
].filter(Boolean);
const insights = (fixedScene && window.bo3MapInsights?.[sceneIndex - 1]) || window.mapInsights;
const currentRoster = players.map(player => player.name).sort().join("\0");
const hasCurrentInsights = (!fixedScene || Boolean(mapData)) && insights?.previousMap === (mapData?.previousMap ?? config.previousMap) &&
  insights.mapScore?.join(":") === config.mapScore.join(":") &&
  insights.roster?.join("\0") === currentRoster &&
  (insights.sourceKey ?? null) === (config.sourceKey ?? null);
const preview = [];
if (preMatch) {
  for (const team of board.teams) {
    const slide = node("article", "slide");
    slide.dataset.kind = "preview";
    slide.append(node("h2", "preview-title", team.name));
    const roster = node("ul", "preview-roster");
    for (const player of team.players) roster.append(node("li", "", player.name));
    slide.append(roster);
    preview.push(slide);
  }
}
if (waitingForStats) {
  const slide = node("article", "slide");
  slide.append(node("h2", "preview-title", "Ожидаем статистику"));
  preview.push(slide);
}
const slides = preview.length ? preview : window.buildCinematicSlides
  ? window.buildCinematicSlides(config, hasCurrentInsights ? insights : null, node, numberFormat)
  : defaultSlides;

let slideIndex = 0;
const analysis = document.querySelector(".analysis");
if (slides[0].dataset.kind) analysis.dataset.kind = slides[0].dataset.kind;
const steps = slides.map((slide, index) => {
  get("slides").append(slide);
  const step = node("span", "step");
  get("steps").append(step);
  slide.classList.toggle("active", index === 0);
  slide.setAttribute("aria-hidden", index !== 0);
  step.classList.toggle("current", index === 0);
  return step;
});

function showSlide(index) {
  slides[slideIndex].classList.remove("active");
  slides[slideIndex].setAttribute("aria-hidden", true);
  steps[slideIndex].classList.remove("current");
  slideIndex = index;
  if (slides[index].dataset.kind) analysis.dataset.kind = slides[index].dataset.kind;
  slides[index].classList.add("active");
  slides[index].setAttribute("aria-hidden", false);
  steps[index].classList.add("current");
}

window.setInterval(() => showSlide((slideIndex + 1) % slides.length), config.slideSeconds * 1000);

function createShot(shot) {
  const layer = node("div", "shot");
  const isVideo = /\.(mp4|webm)$/i.test(shot.file);
  const media = node(isVideo ? "video" : "img");
  const entry = { ...shot, layer, media, isVideo, ready: false, failed: false };
  media.addEventListener(isVideo ? "loadeddata" : "load", () => {
    entry.ready = true;
    startFirstShot();
  });
  media.addEventListener("error", () => {
    entry.failed = true;
    startFirstShot();
  });
  if (isVideo) {
    media.muted = true;
    media.playsInline = true;
    media.preload = "auto";
    media.loop = Boolean(shot.loop);
    if (shot.loop) {
      media.classList.add("loop-background");
      media.addEventListener("playing", () => media.classList.add("playing"));
      media.addEventListener("error", () => media.classList.remove("playing"));
    }
  } else {
    media.alt = "";
  }
  layer.append(media);
  get("landscape").append(layer);
  media.src = shot.file;
  return entry;
}

let activeShot = null;
let shotTimer;
let allowInitialFallback = false;
get("stage").style.setProperty("--shot-time", config.shotSeconds + "s");
const normalizeMap = name => name.trim().toLowerCase().replace(/^de_/, "");
const nextKey = "de_" + normalizeMap(config.nextMap);
const configuredShots = fixedScene ? [board.maps[sceneIndex].shot] : config.mapShots?.[nextKey] ?? (
  !config.shotMap || normalizeMap(config.shotMap) === normalizeMap(config.nextMap) ? config.shots : []
);
const showMapFootage = !externalBackground && !config.finished && !waitingForLive && configuredShots.length > 0;
if (fixedScene && !externalBackground) get("landscape").classList.add("map-backdrop", "map-backdrop-" + sceneIndex);
get("stage").classList.toggle("awaiting-footage", !externalBackground &&
  ((config.shots.length > 0 && !showMapFootage) || waitingForLive));
const shotFiles = configuredShots.map(shot => window.buildCinematicSlides && shot.cinemaFile
  ? { ...shot, file: shot.cinemaFile } : shot);
const shots = showMapFootage ? shotFiles.map(createShot) : [];

if (fixedScene && shots[0]?.isVideo) {
  const media = shots[0].media;
  let lastTime = -1;
  let stalledChecks = 0;
  window.setInterval(() => {
    if (document.hidden) {
      stalledChecks = 0;
      return;
    }
    if (!media.paused && media.currentTime !== lastTime) {
      lastTime = media.currentTime;
      stalledChecks = 0;
      return;
    }
    if (++stalledChecks < 3) return;
    stalledChecks = 0;
    media.classList.remove("playing");
    if (media.error || !media.paused || media.readyState < 2) media.load();
    media.play().catch(() => { /* Keep the map backdrop until playback recovers. */ });
  }, 1000);
}

function startFirstShot() {
  if (activeShot || !shots.length) return;
  const preferred = shots[0];
  if (preferred.ready) showShot(preferred);
  else if (preferred.failed || allowInitialFallback) {
    const ready = shots.find(shot => shot.ready);
    if (ready) showShot(ready);
  }
}

if (shots.length) window.setTimeout(() => {
  allowInitialFallback = true;
  startFirstShot();
}, 1200);

function showShot(shot) {
  const previous = activeShot;
  window.clearTimeout(shotTimer);
  activeShot = shot;
  if (shot.isVideo) {
    shot.media.currentTime = 0;
    shot.media.play().catch(error => console.warn("Фоновое видео:", error));
  }
  const duration = shot.isVideo && Number.isFinite(shot.media.duration)
    ? Math.min(config.shotSeconds, shot.media.duration)
    : config.shotSeconds;
  if (!shot.loop) shotTimer = window.setTimeout(advanceShot, Math.max(1.3, duration) * 1000);
  if (shot === previous) return;
  shot.layer.style.zIndex = "2";
  shot.layer.classList.add("visible");
  set("shot-label", shot.label);
  if (previous) {
    previous.layer.style.zIndex = "1";
    window.setTimeout(() => {
      if (previous === activeShot) return;
      previous.layer.classList.remove("visible");
      if (previous.isVideo) previous.media.pause();
    }, 1200);
  }
}

function advanceShot() {
  const available = shots.filter(shot => shot.ready);
  const index = available.indexOf(activeShot);
  showShot(available[(index + 1) % available.length]);
}
