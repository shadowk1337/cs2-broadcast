param(
    [string]$Cs2Cfg = "$env:CS2_GAME_DIR\csgo\cfg",
    [string]$MatchConfig,
    [switch]$PreviewOnly
)

$ErrorActionPreference = 'Stop'
$server = Join-Path $PSScriptRoot 'server.cjs'
if ($PreviewOnly) {
    & node $server
    exit $LASTEXITCODE
}

if (-not (Test-Path -LiteralPath $Cs2Cfg -PathType Container)) {
    throw "CS2 cfg folder not found. Use -Cs2Cfg with the path to game\csgo\cfg."
}
$gsiFile = Join-Path $Cs2Cfg 'gamestate_integration_cast_hud.cfg'
if (-not (Test-Path -LiteralPath $gsiFile)) {
    $tokenBytes = New-Object byte[] 24
    $random = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try { $random.GetBytes($tokenBytes) } finally { $random.Dispose() }
    $token = [BitConverter]::ToString($tokenBytes).Replace('-', '').ToLowerInvariant()
    @"
"CS2 Cast HUD"
{
    "uri" "http://127.0.0.1:3212/gsi"
    "timeout" "1.5"
    "buffer" "0.06"
    "throttle" "0.10"
    "heartbeat" "2.0"
    "auth" { "token" "$token" }
    "data"
    {
        "provider" "1"
        "map" "1"
        "round" "1"
        "player_id" "1"
        "player_state" "1"
        "player_weapons" "1"
        "allplayers_id" "1"
        "allplayers_state" "1"
        "allplayers_match_stats" "1"
        "allplayers_weapons" "1"
        "allplayers_position" "1"
        "phase_countdowns" "1"
        "bomb" "1"
    }
}
"@ | Set-Content -LiteralPath $gsiFile -Encoding ASCII
    Write-Host 'CS2 GSI config installed. Restart CS2 to load it.'
}
if ($MatchConfig) {
    $MatchConfig = (Resolve-Path -LiteralPath $MatchConfig).ProviderPath
    & node $server $gsiFile $MatchConfig
} else {
    & node $server $gsiFile
}
exit $LASTEXITCODE
