param(
  [Parameter(Mandatory=$true)][string]$DemoFile,
  [ValidatePattern('^7656119\d{10}$')][string]$SteamId = '',
  [int]$PlayerIndex = 0,
  [int]$StartTick = -1,
  [int]$StartDemoTick = -1,
  [int]$GameTickOffset = 0,
  [string]$PlayerLabel = 'player',
  [int]$DurationSeconds = 15,
  [int]$TickRate = 64,
  [string]$OutputFolder = (Join-Path $HOME "Videos\HLAE_Replays"),
  [string]$HlaePath = $env:HLAE_PATH,
  [string]$Cs2Path = (Join-Path $env:CS2_GAME_DIR "bin\win64\cs2.exe")
)

if (-not (Test-Path -LiteralPath $DemoFile)) { throw "Demo file not found: $DemoFile" }
if ([string]::IsNullOrWhiteSpace($SteamId) -and $PlayerIndex -le 0) { throw 'Provide either -SteamId or -PlayerIndex' }
if (-not [string]::IsNullOrWhiteSpace($SteamId) -and $PlayerIndex -gt 0) { throw 'Use either -SteamId or -PlayerIndex, not both' }
if ($StartTick -lt 0 -and $StartDemoTick -lt 0) { throw 'Provide either -StartTick or -StartDemoTick' }
if ($StartTick -ge 0 -and $StartDemoTick -ge 0) { throw 'Use either -StartTick or -StartDemoTick, not both' }
if (-not (Test-Path -LiteralPath $HlaePath)) { throw "HLAE not found: $HlaePath" }
if (-not (Test-Path -LiteralPath $Cs2Path)) { throw "CS2 not found: $Cs2Path" }
$root = Split-Path -Parent $HlaePath
$hook = Join-Path $root 'x64\AfxHookSource2.dll'
if (-not (Test-Path -LiteralPath $hook)) { throw "AfxHookSource2.dll not found: $hook" }
New-Item -ItemType Directory -Force -Path $OutputFolder | Out-Null

$gameDir = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $Cs2Path))
$cfgDir = Join-Path $gameDir 'csgo\cfg'
New-Item -ItemType Directory -Force -Path $cfgDir | Out-Null
$demo = (Resolve-Path -LiteralPath $DemoFile).Path
$stamp = Get-Date -Format 'yyyyMMdd_HHmmss'
$takeFolder = Join-Path $OutputFolder ("replay_{0}_{1}" -f $PlayerLabel,$stamp)
New-Item -ItemType Directory -Force -Path $takeFolder | Out-Null
$output = $takeFolder.Replace('\','/')
$scheduleTick = if ($StartDemoTick -ge 0) { $GameTickOffset + $StartDemoTick } else { $StartTick }
$endTick = $scheduleTick + ($DurationSeconds * $TickRate)
$povCommand = if ($PlayerIndex -gt 0) { "mirv_pov $PlayerIndex" } else { "mirv_pov x$SteamId" }

# This CFG is executed before the demo starts. No simulated keyboard input is used.
$cfg = Join-Path $cfgDir 'replay_by_steamid.cfg'
$lines = @(
  $povCommand,
  'mirv_cmd enabled 1',
  'mirv_cmd clear',
  'mirv_streams record screen enabled 1',
  'mirv_streams record screen settings afxFfmpegYuv420p',
  "mirv_streams record fps $TickRate",
  "mirv_streams record name `"$output`"",
  "mirv_cmd addAtTick $scheduleTick `"mirv_streams record start`"",
  "mirv_cmd addAtTick $endTick `"mirv_streams record end`""
)
Set-Content -LiteralPath $cfg -Value $lines -Encoding ASCII

$cmdLine = "-steam -insecure -novid -console +exec replay_by_steamid.cfg +playdemo `"$demo`""
$argLine = '-customLoader -noGui -autoStart' +
  ' -hookDllPath "' + $hook + '"' +
  ' -programPath "' + $Cs2Path + '"' +
  ' -cmdLine "' + $cmdLine + '"'

Write-Host "Starting offline HLAE render"
Write-Host "Player SteamID: $SteamId"
Write-Host "Scheduled ticks: $StartTick-$endTick"
Write-Host "Output folder: $output"
Start-Process -FilePath $HlaePath -ArgumentList $argLine -WorkingDirectory $root | Out-Null
