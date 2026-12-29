# ServerTickLogger

Version 1.2.0 adds up to five recent through-smoke kills (30 s) to the server-only replay_roster response. Each includes attacker SteamID and age in milliseconds. No voice data is collected.

CounterStrikeSharp plugin for replay alignment. It writes one CSV sample per second with UTC time, Unix milliseconds, map name, `Server.TickCount`, `Server.CurrentTime`, and `Server.TickedTime`.

## Build

```powershell
dotnet restore
dotnet build -c Release
```

Copy the resulting `bin\Release\net8.0\ServerTickLogger.dll` to:

```text
game/csgo/addons/counterstrikesharp/plugins/ServerTickLogger/ServerTickLogger.dll
```

The CSV files are written next to the plugin in its `data` folder. The server command below writes an immediate sample:

```text
replay_tick_now
```
