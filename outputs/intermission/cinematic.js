"use strict";

window.buildCinematicSlides = function (config, insights, element, formatNumber) {
  const teams = config.teams;
  const players = teams.flatMap(team => team.players.map(player => ({ ...player, team: team.name })));
  const weaponByPlayer = new Map((insights?.playerWeapons || []).map(player => [player.name, player]));

  function weaponLabel(weapon) {
    const label = element("span", "weapon-label");
    const raw = weapon?.weaponId?.replace(/^weapon_/, "") || "";
    const id = raw.startsWith("knife") ? "knife" : raw;
    if (/^[a-z0-9_]+$/.test(id)) {
      const icon = element("img", "weapon-icon");
      icon.alt = "";
      icon.src = "assets/weapons/" + id + ".svg";
      icon.addEventListener("error", () => { icon.hidden = true; });
      label.append(icon);
    }
    label.append(element("span", "weapon-name", weapon?.weapon ?? "—"));
    return label;
  }

  function slide(kind) {
    const article = element("article", "slide cinematic-slide");
    article.dataset.kind = kind;
    return article;
  }

  function title(text, context = "") {
    const heading = element("div", "cinematic-title");
    heading.append(element("h2", "", text));
    if (context) heading.append(element("span", "", context));
    return heading;
  }

  function spotlight(label, metric, unit) {
    const ranked = players.filter(player => Number.isFinite(player[metric]));
    if (!ranked.length) return null;
    const lead = ranked.reduce((best, player) => player[metric] > best[metric] ? player : best);
    const weapon = weaponByPlayer.get(lead.name);
    const article = slide("spotlight");
    const row = element("div", "cinematic-spotlight");
    const identity = element("div", "cinematic-identity");
    identity.append(element("span", "cinematic-kicker", label), element("h2", "", lead.name),
      element("div", "cinematic-team", lead.team));
    const count = element("div", "cinematic-count");
    count.append(element("strong", "", formatNumber.format(lead[metric])), element("span", "", unit));
    row.append(identity, count);
    const summary = element("div", "cinematic-summary");
    summary.append(element("span", "", "K / D / A"),
      element("strong", "", [lead.kills, lead.deaths, lead.assists ?? "—"].join(" / ")));
    if (weapon?.weapon) summary.append(element("span", "", "Оружие"), weaponLabel(weapon));
    article.append(row, summary);
    return article;
  }

  function teamTable(firstPlayer, weapons) {
    const article = slide("table");
    article.append(title(weapons ? "Лучшее оружие" : "Таблица игроков", weapons ? "По числу фрагов" : ""));
    const columns = element("div", "cinematic-tables");
    for (const team of teams) {
      const section = element("section");
      section.append(element("h3", "", team.name));
      const table = element("table", weapons ? "weapons-table" : "");
      const heading = table.createTHead().insertRow();
      const labels = weapons ? ["Игрок", "Оружие", "Фраги"] : ["Игрок", "K", "D", "A", "ADR"];
      for (const label of labels) {
        const cell = element("th", "", label);
        cell.scope = "col";
        heading.append(cell);
      }
      const rows = table.createTBody();
      const ordered = [...team.players].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
      for (const player of ordered.slice(firstPlayer, firstPlayer + 5)) {
        const row = rows.insertRow();
        const weapon = weaponByPlayer.get(player.name);
        const adr = Number.isFinite(player.adr) ? formatNumber.format(player.adr) : "—";
        if (weapons) {
          const value = element("td");
          value.append(weaponLabel(weapon));
          row.append(element("td", "", player.name), value, element("td", "", weapon?.kills ?? "—"));
        } else {
          for (const value of [player.name, player.kills, player.deaths, player.assists ?? "—", adr]) {
            row.append(element("td", "", value));
          }
        }
      }
      section.append(table);
      columns.append(section);
    }
    article.append(columns);
    return article;
  }

  function duelSlide() {
    const article = slide("duels");
    article.append(title("Очные дуэли", "По взаимным фрагам"));
    const list = element("div", "duel-list");
    for (const duel of insights.duels) {
      const row = element("div", "duel-row");
      const score = element("span", "duel-score");
      const left = element("strong", duel.a > duel.b ? "duel-leader" : "", duel.a);
      score.append(left, element("span", "", ":"), element("strong", "", duel.b));
      row.append(element("span", "duel-player", duel.left), score,
        element("span", "duel-player", duel.right));
      list.append(row);
    }
    article.append(list);
    return article;
  }

  const slides = [
    spotlight("Лидер по фрагам", "kills", "фрагов"),
    spotlight("Лидер по урону", "adr", "средний урон за раунд")
  ];
  if (insights?.duels?.length) slides.push(duelSlide());
  if (insights?.deaths?.length) {
    const map = "de_" + config.previousMap.toLowerCase().trim().replace(/^de_/, "").replace(/^dust\s+ii$/, "dust2");
    const radar = window.cs2Radars?.[map];
    if (radar?.lowerMax != null && insights.deaths.every(point => Number.isFinite(point.z))) {
      const levels = [
        { name: "Верхний уровень", points: insights.deaths.filter(point => point.z >= radar.lowerMax), file: map },
        { name: "Нижний уровень", points: insights.deaths.filter(point => point.z < radar.lowerMax), file: map + "_lower" }
      ];
      for (const level of levels) {
        if (level.points.length) slides.push(heatmapSlide(level.points, element, slide, title, radar, level.file, level.name));
      }
    } else {
      slides.push(heatmapSlide(insights.deaths, element, slide, title, radar, map));
    }
  }

  const pages = Math.ceil(Math.max(...teams.map(team => team.players.length)) / 5);
  for (let index = 0; index < pages; index++) {
    slides.push(teamTable(index * 5, false));
    if (weaponByPlayer.size) slides.push(teamTable(index * 5, true));
  }
  return slides.filter(Boolean);
};

function heatmapSlide(deaths, element, slide, title, radar, radarFile, level) {
  const article = slide("heatmap");
  const context = deaths.length + " смертей" + (level ? " · " + level : " от соперников");
  article.append(title("Где погибали игроки", context));
  const layout = element("div", "heat-layout");
  const plot = element("div", "heat-plot");
  const canvas = element("canvas", "heat-canvas");
  canvas.width = 422;
  canvas.height = 326;
  canvas.setAttribute("aria-label", "Тепловая карта смертей по координатам закончившейся карты");
  const tooltip = element("span", "heat-tooltip");
  tooltip.hidden = true;
  plot.append(canvas, tooltip);
  const places = new Map();
  for (const point of deaths) {
    if (point.zone) {
      if (!places.has(point.zone)) places.set(point.zone, []);
      places.get(point.zone).push(point);
    }
  }
  const zones = [...places.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 4);
  let plotted = drawDensity(canvas, deaths, places);
  if (radar) {
    const image = new Image();
    image.onload = () => {
      plotted = drawDensity(canvas, deaths, places, { ...radar, image });
      canvas.dataset.radar = radarFile;
    };
    image.src = "assets/radars/" + radarFile + ".png";
  }
  canvas.addEventListener("pointermove", event => {
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) * canvas.width / rect.width;
    const y = (event.clientY - rect.top) * canvas.height / rect.height;
    let nearest = null;
    let radius = 8;
    for (const point of plotted) {
      const distance = Math.hypot(point.x - x, point.y - y);
      if (point.zone && distance < radius) {
        nearest = point;
        radius = distance;
      }
    }
    tooltip.hidden = !nearest;
    if (!nearest) return;
    tooltip.textContent = placeLabel(nearest.zone);
    tooltip.style.left = Math.min(78, nearest.x / canvas.width * 100) + "%";
    tooltip.style.top = nearest.y / canvas.height * 100 + "%";
  });
  canvas.addEventListener("pointerleave", () => { tooltip.hidden = true; });
  const rankings = element("div", "heat-rankings");
  rankings.append(element("span", "cinematic-kicker", "Чаще всего"));
  const max = zones[0]?.[1].length || 1;
  for (const [zone, points] of zones) {
    const row = element("div", "heat-ranking");
    row.append(element("span", "", placeLabel(zone)), element("strong", "", points.length));
    const bar = element("div", "heat-bar");
    bar.style.setProperty("--amount", points.length / max * 100 + "%");
    row.append(bar);
    rankings.append(row);
  }
  const legend = element("p", "heat-legend", "Точка — место гибели. Ярче — больше смертей рядом.");
  rankings.append(legend);
  layout.append(plot, rankings);
  article.append(layout);
  return article;
}

function placeLabel(place) {
  const translated = {
    BombsiteA: "Плент A", BombsiteB: "Плент B", Middle: "Мид", TopofMid: "Верх мида",
    Connector: "Коннектор", PalaceInterior: "Палас", Apartments: "Апартаменты",
    TRamp: "Рампа", CTSpawn: "База CT", TSpawn: "База T", Jungle: "Джангл",
    Catwalk: "Шорт", Window: "Окно", Underpass: "Подземка", TicketBooth: "Тикет",
    Bombsite: "Плент", SnipersNest: "Окно", Shop: "Маркет"
  };
  return translated[place] || place.replace(/([a-z])([A-Z])/g, "$1 $2");
}

function drawDensity(canvas, points, places, radar) {
  const context = canvas.getContext("2d");
  const { width, height } = canvas;
  context.clearRect(0, 0, width, height);
  context.fillStyle = "#15151ac4";
  context.fillRect(0, 0, width, height);
  context.strokeStyle = "#ffffff0e";
  for (let x = 20; x < width; x += 24) {
    context.beginPath(); context.moveTo(x, 0); context.lineTo(x, height); context.stroke();
  }
  for (let y = 16; y < height; y += 24) {
    context.beginPath(); context.moveTo(0, y); context.lineTo(width, y); context.stroke();
  }

  let project;
  if (radar) {
    const size = Math.min(height - 16, width - 16);
    const left = (width - size) / 2;
    const top = (height - size) / 2;
    const ratio = size / 1024;
    project = point => [
      left + (point.x - radar.x) / radar.scale * ratio,
      top + (radar.y - point.y) / radar.scale * ratio
    ];
    context.save();
    context.filter = "grayscale(0.7) brightness(1.42)";
    context.drawImage(radar.image, left, top, size, size);
    context.restore();
  } else {
    const xmin = Math.min(...points.map(point => point.x));
    const xmax = Math.max(...points.map(point => point.x));
    const ymin = Math.min(...points.map(point => point.y));
    const ymax = Math.max(...points.map(point => point.y));
    const scale = Math.min((width - 56) / Math.max(1, xmax - xmin), (height - 44) / Math.max(1, ymax - ymin));
    project = point => [
      width / 2 + (point.x - (xmin + xmax) / 2) * scale,
      height / 2 - (point.y - (ymin + ymax) / 2) * scale
    ];
  }
  const pixels = points.map(point => {
    const [x, y] = project(point);
    return { x, y, zone: point.zone };
  });
  const mask = document.createElement("canvas");
  mask.width = width;
  mask.height = height;
  const density = mask.getContext("2d");
  for (const {x, y} of pixels) {
    const blend = density.createRadialGradient(x, y, 0, x, y, 15);
    blend.addColorStop(0, "#00000034");
    blend.addColorStop(0.35, "#0000001f");
    blend.addColorStop(1, "#00000000");
    density.fillStyle = blend;
    density.fillRect(x - 15, y - 15, 30, 30);
  }
  const raster = density.getImageData(0, 0, width, height);
  for (let offset = 0; offset < raster.data.length; offset += 4) {
    const value = raster.data[offset + 3] / 255;
    raster.data[offset] = Math.round(97 + 152 * value);
    raster.data[offset + 1] = Math.round(121 + 127 * value);
    raster.data[offset + 2] = Math.round(161 + 70 * value);
    raster.data[offset + 3] = Math.round(Math.min(.83, value * 1.22) * 255);
  }
  density.putImageData(raster, 0, 0);
  context.drawImage(mask, 0, 0);
  context.fillStyle = "#fff1dfe8";
  for (const {x, y} of pixels) {
    context.beginPath(); context.arc(x, y, 1.45, 0, Math.PI * 2); context.fill();
  }
  const landmarks = { BombsiteA: "A", BombsiteB: "B", Middle: "Мид" };
  for (const [place, label] of Object.entries(landmarks)) {
    const group = places.get(place);
    if (!group?.length) continue;
    const [x, y] = project({ x: group.reduce((sum, p) => sum + p.x, 0) / group.length,
      y: group.reduce((sum, p) => sum + p.y, 0) / group.length });
    context.font = '600 12px "CS2 HUD", "CS2 Noto", sans-serif';
    const labelWidth = Math.ceil(context.measureText(label).width) + 10;
    const labelY = Math.max(3, y - 25);
    context.fillStyle = "#151317e8";
    context.fillRect(x - labelWidth / 2, labelY, labelWidth, 17);
    context.fillStyle = "#fff0df";
    context.textAlign = "center";
    context.fillText(label, x, labelY + 13);
  }
  return pixels;
}
