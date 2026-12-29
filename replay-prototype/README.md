# Replay prototype

## Быстрый повтор во время игры

Открой OBS с коллекцией CS2 BO3. BO3-Replay.lua запускает контроллер и Replay Buffer автоматически. При выходе из OBS автоматически запущенный контроллер завершает работу. Start-Replays.cmd оставлен для ручного запуска при сбое контроллера. Используется GSI cast_hud на 127.0.0.1:3212.
Состав для повторов берётся с MyArena. В replays.json A соответствует team1, B соответствует team2.
Поле match используется только для старого HUD. Локальные списки не влияют на выбор дорожки.
Нужен MYARENA_API_TOKEN в переменных пользователя Windows. Обнови ServerTickLogger до 1.1.0
и до начала эфира перезапусти OBS. Контроллер сверяет SteamID подключённых игроков и текущую сторону
с get5_status. Без плагина 1.1 требуется совпадение названия и стороны из GSI и MatchZy.
После ответа опрос повторяется через 12 секунд. При конфликте или отсутствии матча остаётся оригинал.
В OBS включи запись MKV с Track1–4. На 2 только A, 3 только B, 4 только игра.
В эфир и Twitch VOD командные дорожки не отправляй. Если буфер выключен, нажми Start Replay Buffer.
Открой Docks > Повторы. Если настройки сброшены, проверь BO3-Replay.lua в Tools > Scripts и панель «Повторы» с URL http://127.0.0.1:3219/ в Docks > Custom Browser Docks. Не добавляй панель как источник трансляции.
Перед матчем проверь обычный режим OBS, сцену Scene, Replay Buffer и индикатор панели. Если панель открылась раньше сервера, обнови её.
Автоматический захват идёт для наблюдаемых убийств и клатчей. Серии объединяются. Для пометки дыма нужен ServerTickLogger 1.2.0. Сохраняй вручную через F8, если автоматика пропустила эпизод. Оригиналы OBS и готовые MP4 остаются на диске.
На фризтайме нажми «В эфир» у нужного клипа. Показ на сцене BO3 Replay, только звук клипа на дорожке 1. Микрофон и сокастеры из Scene не добавляются. Возврат по завершении, кнопке панели или F9. Проверь сначала без эфира.

«Раунд» обновляется с началом следующего активного раунда. В «Истории» остаются готовые клипы текущей карты. Нажми ☆ до смены карты, чтобы оставить момент в «Избранном» на всю серию. Повторное нажатие убирает звезду. Если карта уже сменилась, клип исчезнет из панели, а MP4 останется на диске.
«Предпросмотр» показывает видео без звука внутри панели. Щелчок по видео ставит его на паузу. Галочка «Показано» означает, что OBS переключился на сцену повтора. Клип можно показать ещё раз.
История и отметки сохраняются в Videos/CS2-Replays/replays-<matchid>.json. Для каждой новой серии используй уникальный matchid, одинаковый для всех её карт.
Test-Team-A.cmd не публикует файл для F9. При запуске нового контроллера закрой прежнее окно.
Время метки основано на создании файла, возможна погрешность при смене камеры.
Картинка эфира сохраняется вместе с HUD. Перед показом проверь клип.
Если команда неизвестна, собери вручную из папки replay-prototype:

```powershell
node replay.cjs "C:\path\Replay test.mkv" A 12
```

Для уже отрендеренного HLAE take укажи длительность, папку с video.mp4 и audio.wav и время начала отрезка в записи OBS в секундах:

```powershell
node replay.cjs "C:\path\match.mkv" B 12 "C:\path\take0001" 45.5
```

Автосинхронизация DEM и OBS пока отсутствует. Старые скрипты ниже для F8 не нужны.

Это первый прототип. Он проверяет две базовые части системы: метку момента и вырезку клипа из записи OBS с выбранной аудиодорожкой.

## 1. Проверить дорожки записи

```powershell
.\Inspect-Recording.ps1 -InputFile "C:\путь\к\записи.mkv"
```

## 2. Поставить метку момента

```powershell
.\New-ReplayMarker.ps1 -Player "Asian Bullet" -SteamId "7656119..." -Team A -Note "важный раунд"
```

Метки записываются в `markers.jsonl`.

## 3. Вырезать реплей

```powershell
.\Cut-Replay.ps1 -InputFile "C:\путь\к\записи.mkv" -StartSeconds 1250 -Duration 18 -AudioTrack 1
```

Нумерация аудиодорожек начинается с нуля. Пока игрок и время вводятся вручную. Следующий этап подключит горячую клавишу и SteamID текущего наблюдаемого игрока.

## 4. Open a demo on a player's POV

Close the normal CS2 client first, then run:

```powershell
.\Play-DemoPOV.ps1 `
  -DemoFile "C:\path\to\match.dem" `
  -Player "Player Name"
```

This launches an offline `-insecure` CS2 client and requests the selected player's POV. It does not connect to a server. Automatic video rendering will be added after playback is verified.

## 5. Launch through HLAE

```powershell
.\Launch-HLAEDemo.ps1 `
  -DemoFile "C:\path\to\match.dem"
```

The HLAE hook must load before the demo is played. Do not use this launcher to connect to a live server.

## 6. Event-driven controller

```powershell
.\Start-ReplayController.ps1 `
  -DemoFile "C:\path\to\match.dem" `
  -Player "Hugg" `
  -StartTick 12345 `
  -DurationSeconds 10
```

The controller waits for demo playback and player-entity output in `console.log`. It then selects the player and starts a HLAE screen recording. No fixed demo-load delay is used.

## 7. Production render by SteamID

```powershell
.\Render-ReplayBySteamId.ps1 `
  -DemoFile "C:\path\to\match.dem" `
  -SteamId "10001" `
  -StartTick 12345 `
  -PlayerLabel "Hugg" `
  -DurationSeconds 15
```

This version does not send keyboard input to CS2. It writes a CFG with `mirv_pov x<SteamID>` and tick-scheduled `mirv_streams` commands, then launches the offline HLAE client.

## 8. Marker hotkey

Set the player before the match:

```powershell
.\Set-ReplayTarget.ps1 -Player "Hugg" -SteamId "7656119..." -Team A
```

Start the marker listener:

```powershell
.\ReplayMarkerHotkey.ps1
```

Press `Ctrl+F9` during the match. Markers are saved to `replay-markers.jsonl` with UTC time and the selected player. The downloaded server CSV will later map each marker to its exact `Server.TickCount`.

