using System.Globalization;
using CounterStrikeSharp.API;
using CounterStrikeSharp.API.Core;
using CounterStrikeSharp.API.Modules.Timers;
using Microsoft.Extensions.Logging;

namespace ServerTickLogger;

public sealed class ServerTickLoggerPlugin : BasePlugin
{
    private readonly object _fileLock = new();
    private CounterStrikeSharp.API.Modules.Timers.Timer? _timer;
    private string _currentFile = string.Empty;
    private string PluginDirectory => Path.GetDirectoryName(ModulePath) ?? ModulePath;

    public override string ModuleName => "Server Tick Logger";
    public override string ModuleVersion => "1.2.0";
    private readonly Queue<(string Id, long Time)> _smokes = new();
    public override string ModuleAuthor => "Codex";
    public override string ModuleDescription => "Writes UTC time and CS2 Server.TickCount for replay alignment";

    public override void Load(bool hotReload)
    {
        Directory.CreateDirectory(Path.Combine(PluginDirectory, "data"));
        OpenFile();
        RegisterListener<Listeners.OnMapStart>(_ => _smokes.Clear());
        RegisterEventHandler<EventPlayerDeath>((e, _) =>
        {
            if (e.Thrusmoke && e.Attacker is { IsValid:true, IsBot:false } p &&
                e.Userid is { IsValid:true } victim && victim.TeamNum != p.TeamNum)
            {
                _smokes.Enqueue((p.SteamID.ToString(CultureInfo.InvariantCulture), Environment.TickCount64));
                while (_smokes.Count > 5) _smokes.Dequeue();
            }
            return HookResult.Continue;
        });
        _timer = AddTimer(1.0f, WriteSample, TimerFlags.REPEAT);
        AddCommand("replay_tick_now", "Write an immediate UTC/tick sample", (_, _) => WriteSample());
        AddCommand("replay_roster", "Connected players by side", (caller, info) =>
        {
            if (caller != null) return;
            var players = Utilities.GetPlayers()
                .Where(p => p.IsValid && !p.IsBot && p.SteamID != 0 && p.TeamNum is 2 or 3)
                .Select(p => new { id = p.SteamID.ToString(CultureInfo.InvariantCulture),
                    side = p.TeamNum == 2 ? "T" : "CT" }).ToArray();
            var now = Environment.TickCount64;
            var smoke = _smokes.Where(k => now-k.Time < 30000)
                .Select(k => new { id=k.Id, age=now-k.Time }).ToArray();
            info.ReplyToCommand("REPLAY_ROSTER " + System.Text.Json.JsonSerializer.Serialize(
                new { map = Server.MapName, tick = Server.TickCount, players, smoke }));
        });
        Logger.LogInformation("ServerTickLogger loaded. Writing to {File}", _currentFile);
    }

    private void OpenFile()
    {
        var map = SafeFilePart(Server.MapName) ?? "unknown_map";
        var date = DateTime.UtcNow.ToString("yyyyMMdd_HHmmss", CultureInfo.InvariantCulture);
        _currentFile = Path.Combine(PluginDirectory, "data", $"ticklog_{map}_{date}.csv");
        File.WriteAllText(_currentFile,
            "utc_iso,unix_ms,map,server_tick,current_time,ticked_time\n");
    }

    private void WriteSample()
    {
        try
        {
            var now = DateTimeOffset.UtcNow;
            var line = string.Join(",",
                now.ToString("O", CultureInfo.InvariantCulture),
                now.ToUnixTimeMilliseconds().ToString(CultureInfo.InvariantCulture),
                SafeCsv(Server.MapName ?? "unknown_map"),
                Server.TickCount.ToString(CultureInfo.InvariantCulture),
                Server.CurrentTime.ToString(CultureInfo.InvariantCulture),
                Server.TickedTime.ToString(CultureInfo.InvariantCulture));
            lock (_fileLock) File.AppendAllText(_currentFile, line + Environment.NewLine);
        }
        catch (Exception ex)
        {
            Logger.LogError(ex, "Failed to write tick sample");
        }
    }

    private static string SafeCsv(string? value) => "\"" + (value ?? string.Empty).Replace("\"", "\"\"") + "\"";
    private static string? SafeFilePart(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        return string.Join("_", value.Split(Path.GetInvalidFileNameChars()));
    }
}
