"use strict";

(() => {
  if (!new URLSearchParams(location.search).has("preview")) return;
  const teams = [
    ["CT", "Northline", [
      ["vostok", 100, 4350, 15, 8, "m4a1_silencer", 530, 610],
      ["mira", 74, 2800, 12, 9, "m4a1", 577, 668],
      ["kobalt", 42, 3200, 10, 11, "awp", 680, 275],
      ["tess", 0, 1050, 8, 12, "mp9", 770, 480],
      ["fray", 100, 4650, 14, 10, "m4a1_silencer", 650, 625]
    ]],
    ["T", "Low Orbit", [
      ["lumen", 100, 4700, 16, 10, "ak47", 682, 550],
      ["noir", 56, 2400, 13, 11, "ak47", 732, 510],
      ["steppe", 88, 1250, 11, 12, "galilar", 578, 770],
      ["grain", 0, 3450, 9, 13, "mac10", 680, 620],
      ["neva", 0, 2950, 12, 11, "awp", 550, 690]
    ]]
  ];
  const allplayers = {};
  const config = { num_maps: 3, maplist: ["de_mirage", "de_inferno", "de_ancient"] };
  for (const [teamIndex, [side, name, lineup]] of teams.entries()) {
    const roster = {};
    for (const [playerIndex, [nick, health, money, kills, deaths, gun, x, y]] of lineup.entries()) {
      const slot = 1 + teamIndex * 5 + playerIndex;
      const steamid = `preview-${slot}`;
      roster[steamid] = nick;
      const weapons = { weapon_0: { name: `weapon_${gun}`, type: "Rifle", state: "active", ammo_clip: 17, ammo_reserve: 60 } };
      weapons.weapon_1 = { name: side === "CT" ? "weapon_usp_silencer" : "weapon_glock", type: "Pistol", state: "holstered" };
      if (health > 0) {
        weapons.weapon_2 = { name: "weapon_smokegrenade", type: "Grenade", state: "holstered" };
        if (playerIndex % 2 === 0) weapons.weapon_3 = { name: "weapon_flashbang", type: "Grenade", state: "holstered" };
      }
      if (nick === "noir") weapons.weapon_4 = { name: "weapon_c4", type: "C4", state: "holstered" };
      const state = { health, money, armor: health > 0 ? 100 - 13 * (slot % 4) : 0, helmet: slot % 3 !== 0, equip_value: 3000 + slot * 200 };
      allplayers[steamid] = { steamid, team: side, name: nick, observer_slot: slot % 10, state, match_stats: { kills, deaths, assists: 2 + slot % 5 },
        weapons, position: `${-2087 + x * 4.9}, ${3870 - y * 4.9}, 0` };
    }
    config[`team${teamIndex + 1}`] = { name, players: roster };
  }
  window.hudPreview = { receivedAt: Date.now(), config, gsi: { allplayers, player: allplayers["preview-6"], map: {
    name: "de_inferno", phase: "live", round: 15, team_ct: { score: 8 }, team_t: { score: 7 }
  }, phase_countdowns: { phase: "live", phase_ends_in: "56.0" } } };
})();
