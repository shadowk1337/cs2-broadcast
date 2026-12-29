// Здесь настройки сцены и демонстрационные цифры.
// Запиши ракурсы в CS2 и положи файлы в media. Для живого захвата задай shots: [].
window.match = {
  event: "ПГЛ Бычьи яйца",
  previousMap: "Mirage",
  nextMap: "Inferno",
  nextNumber: 2,
  seriesScore: [1, 0],
  mapScore: [13, 9],
  slideSeconds: 8,
  shotSeconds: 12,
  shotMap: "Inferno",
  // Optional per-map clips, keyed by CS2 map name, e.g. de_mirage.
  mapShots: {},
  shots: [
    { file: "media/b_plant.mp4", label: "Плент B" },
    { file: "media/a_plant.mp4", label: "Плент A" },
    { file: "media/mid.mp4", cinemaFile: "media/mid-cinema.mp4", label: "Мид" },
    { file: "media/banana.mp4", label: "Банан" },
    { file: "media/ct.mp4", label: "База CT" }
  ],
  teams: [
    {
      name: "Team North",
      players: [
        { name: "Sanya", kills: 24, deaths: 13, adr: 107.4 },
        { name: "Vega", kills: 18, deaths: 15, adr: 86.1 },
        { name: "Miro", kills: 17, deaths: 14, adr: 74.2 },
        { name: "Frost", kills: 14, deaths: 14, adr: 66.5 },
        { name: "Rook", kills: 10, deaths: 16, adr: 54.1 }
      ]
    },
    {
      name: "Team South",
      players: [
        { name: "Dima", kills: 23, deaths: 16, adr: 112.6 },
        { name: "Orbit", kills: 16, deaths: 17, adr: 77.3 },
        { name: "Vlad", kills: 14, deaths: 16, adr: 72.8 },
        { name: "Ash", kills: 11, deaths: 16, adr: 53.0 },
        { name: "Kite", kills: 8, deaths: 18, adr: 44.2 }
      ]
    }
  ]
};
