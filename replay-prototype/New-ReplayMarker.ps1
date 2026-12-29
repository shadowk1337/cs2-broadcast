param(
  [Parameter(Mandatory=$true)][string]$Player,
  [Parameter(Mandatory=$true)][string]$SteamId,
  [Parameter(Mandatory=$true)][ValidateSet('A','B')][string]$Team,
  [string]$Note = ''
)

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$file = Join-Path $root 'markers.jsonl'
$now = Get-Date
$item = [ordered]@{
  local_time = $now.ToString('yyyy-MM-dd HH:mm:ss.fff')
  utc_time = $now.ToUniversalTime().ToString('o')
  unix_ms = [DateTimeOffset]$now.ToUniversalTime() | ForEach-Object { $_.ToUnixTimeMilliseconds() }
  player = $Player
  steamid = $SteamId
  team = $Team
  note = $Note
}
($item | ConvertTo-Json -Compress) | Add-Content -LiteralPath $file -Encoding UTF8
Write-Host "Marker saved: $($item.local_time), $Player, team $Team"
