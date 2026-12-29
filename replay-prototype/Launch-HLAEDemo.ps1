param(
  [Parameter(Mandatory=$true)][string]$DemoFile,
  [string]$HlaePath = $env:HLAE_PATH,
  [string]$Cs2Path = (Join-Path $env:CS2_GAME_DIR "bin\win64\cs2.exe")
)

if (-not (Test-Path -LiteralPath $DemoFile)) { throw "Demo file not found: $DemoFile" }
if (-not (Test-Path -LiteralPath $HlaePath)) { throw "HLAE not found: $HlaePath" }
if (-not (Test-Path -LiteralPath $Cs2Path)) { throw "CS2 not found: $Cs2Path" }

$root = Split-Path -Parent $HlaePath
$hook = Join-Path $root 'AfxHookSource2.dll'
if (-not (Test-Path -LiteralPath $hook)) { $hook = Join-Path $root 'x64\AfxHookSource2.dll' }
if (-not (Test-Path -LiteralPath $hook)) { throw "AfxHookSource2.dll not found under: $root" }
$demo = (Resolve-Path -LiteralPath $DemoFile).Path
$cmdLine = "-steam -insecure -novid -console +playdemo `"$demo`""
$argLine = '-customLoader -noGui -autoStart' +
  ' -hookDllPath "' + $hook + '"' +
  ' -programPath "' + $Cs2Path + '"' +
  ' -cmdLine "' + $cmdLine + '"'

Start-Process -FilePath $HlaePath -ArgumentList $argLine -WorkingDirectory $root
Write-Host "HLAE launch requested"
Write-Host "Demo: $demo"
Write-Host "CS2 is running in -insecure offline mode"
