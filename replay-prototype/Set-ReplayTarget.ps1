param(
  [Parameter(Mandatory=$true)][string]$Player,
  [Parameter(Mandatory=$true)][string]$SteamId,
  [Parameter(Mandatory=$true)][ValidateSet('A','B')][string]$Team
)
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$cfg = [ordered]@{ player=$Player; steamid=$SteamId; team=$Team }
$cfg | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $root 'replay-target.json') -Encoding UTF8
Write-Host "Replay target set: $Player / $SteamId / team $Team"
