$ErrorActionPreference='Stop'
if(Get-Process obs64 -ErrorAction SilentlyContinue){throw 'Close OBS before setup'}
$base=Join-Path $env:APPDATA 'obs-studio'
$scene=Join-Path $base 'basic\scenes\CS2_BO3.json'
$ini=Join-Path $base 'user.ini'
$lua=(Get-Item (Join-Path $PSScriptRoot 'BO3-Replay.lua')).FullName.Replace('\','/')
$raw=[IO.File]::ReadAllText($scene)
$user=[IO.File]::ReadAllText($ini)
if(!$raw.Contains('"scripts-tool": []') -or !$user.Contains('ExtraBrowserDocks=[]')){throw 'Existing OBS scripts or docks. Use OBS UI to add the script and dock.'}
$backup=Join-Path $PSScriptRoot ('obs-backup-'+(Get-Date -Format 'yyyyMMdd_HHmmss'))
New-Item -ItemType Directory -Path $backup | Out-Null
Copy-Item -LiteralPath $scene,$ini -Destination $backup
$dock=@{title=(-join ([char[]](1055,1086,1074,1090,1086,1088,1099)));url='http://127.0.0.1:3219/';uuid=[guid]::NewGuid().ToString('N')}|ConvertTo-Json -Compress
$scriptData=@{path=$lua;settings=@{}}|ConvertTo-Json -Compress
$raw=$raw.Replace('"scripts-tool": []','"scripts-tool": ['+$scriptData+']')
$null=$raw|ConvertFrom-Json
$user=$user.Replace('ExtraBrowserDocks=[]','ExtraBrowserDocks=['+$dock+']')
[IO.File]::WriteAllText($scene,$raw,[Text.UTF8Encoding]::new($false))
[IO.File]::WriteAllText($ini,$user,[Text.UTF8Encoding]::new($false))
Write-Host "Backup: $backup"
