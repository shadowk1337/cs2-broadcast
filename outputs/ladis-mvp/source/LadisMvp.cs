using CounterStrikeSharp.API.Core;
using CounterStrikeSharp.API.Core.Attributes;
using CounterStrikeSharp.API.Modules.Events;

[MinimumApiVersion(381)]
public sealed class LadisMvp : BasePlugin
{
    private const ulong TargetSteamId = 0; // Set your own SteamID64 before building.
    private const string Anthem = "BO3.Ladis.MVP";

    public override string ModuleName => "Ladis MVP";
    public override string ModuleVersion => "1.0.0";
    public override string ModuleAuthor => "BO3 broadcast";

    public override void Load(bool hotReload)
    {
        RegisterListener<Listeners.OnServerPrecacheResources>(manifest =>
        {
            manifest.AddResource("soundevents/soundevents_addon.vsndevts");
            manifest.AddResource("sounds/bo3_ladis_mvp/anthem.vsnd");
        });
        RegisterEventHandler<EventRoundMvp>(OnRoundMvp, HookMode.Pre);
    }

    private static HookResult OnRoundMvp(EventRoundMvp roundMvp, GameEventInfo info)
    {
        var player = roundMvp.Userid;
        if (player is not { IsValid: true, IsBot: false } || player.SteamID != TargetSteamId)
            return HookResult.Continue;

        if (player.EmitSound(Anthem) != 0)
            roundMvp.Nomusic = 1;

        return HookResult.Continue;
    }
}
