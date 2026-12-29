[CmdletBinding()]
param(
    [Parameter(Position=0)][string]$Csv,
    [string]$PreviousMap,
    [string]$NextMap,
    [string]$MapScore,
    [string]$SeriesScore
)

$ErrorActionPreference = 'Stop'

# Windows PowerShell may inherit a legacy console encoding from the launcher.
$consoleUtf8 = New-Object Text.UTF8Encoding($false)
[Console]::InputEncoding = $consoleUtf8
[Console]::OutputEncoding = $consoleUtf8

function Read-Score([string]$Value, [string]$Prompt) {
    if (-not $Value) { $Value = Read-Host $Prompt }
    if ($Value -notmatch '^\s*(\d{1,2})\s*[:-]\s*(\d{1,2})\s*$') {
        throw 'Use the format 13:9, in the team order shown above.'
    }
    return @([int]$Matches[1], [int]$Matches[2])
}

function Read-Stat($Row, [string]$Key) {
    $number = 0
    if (-not [int]::TryParse([string]$Row.$Key, [ref]$number) -or $number -lt 0) {
        throw "Invalid field $Key for player $($Row.name)."
    }
    return $number
}

try {
    $interactiveImport = -not $Csv
    if ($interactiveImport) {
        Add-Type -AssemblyName System.Windows.Forms
        $picker = New-Object System.Windows.Forms.OpenFileDialog
        $picker.Title = 'Select the MatchZy CSV for the completed map'
        $picker.Filter = 'MatchZy CSV (*.csv)|*.csv'
        try {
            if ($picker.ShowDialog() -ne [System.Windows.Forms.DialogResult]::OK) { exit 0 }
            $Csv = $picker.FileName
        } finally {
            $picker.Dispose()
        }
    }

    $file = Get-Item -LiteralPath $Csv
    if ($file.Name -notmatch '^match_data_map(\d+)_(\d+)\.csv$') {
        throw 'Select the original MatchZy file named match_data_map<number>_<ID>.csv.'
    }
    $mapIndex = [int]$Matches[1]
    $matchId = $Matches[2]
    $rows = @(Import-Csv -LiteralPath $file.FullName -Encoding UTF8)
    if (-not $rows.Count) { throw 'The CSV has no players. Check that MatchZy finished exporting it.' }
    $header = $rows[0].PSObject.Properties.Name
    foreach ($key in @('matchid','mapnumber','steamid64','team','name','kills','deaths','assists','damage')) {
        if ($header -notcontains $key) { throw "The CSV is missing the field $key." }
    }
    if ($rows | Where-Object { $_.mapnumber -ne "$mapIndex" -or $_.matchid -ne $matchId }) {
        throw 'The CSV rows contain a different map number or match ID.'
    }

    $players = @($rows | Where-Object { $_.team -and $_.team -ne 'Spectator' })
    $groups = @($players | Group-Object team | Sort-Object Name)
    $ids = @($players.steamid64 | Sort-Object -Unique)
    if ($groups.Count -ne 2 -or $ids.Count -ne $players.Count -or $ids -contains '') {
        throw 'The CSV must contain two teams and unique player SteamIDs.'
    }
    $nextNumber = $mapIndex + 2
    if ($nextNumber -notin @(2, 3)) {
        throw 'Select the first or second map of a BO3.'
    }

    Write-Host "Map $($mapIndex+1), match $matchId."
    Write-Host "Enter scores in this order: $($groups[0].Name) / $($groups[1].Name)"
    $bo3Path = Join-Path (Split-Path $PSScriptRoot) 'bo3.json'
    if (Test-Path -LiteralPath $bo3Path) {
        $bo3 = Get-Content -Raw -Encoding UTF8 -LiteralPath $bo3Path | ConvertFrom-Json
        if ([string]$bo3.matchid -eq $matchId -and $bo3.maplist.Count -ge $nextNumber) {
            $mapNames = @{ de_mirage = 'Mirage'; de_dust2 = 'Dust II'; de_inferno = 'Inferno' }
            if (-not $PreviousMap) { $PreviousMap = $mapNames[[string]$bo3.maplist[$mapIndex]] }
            if (-not $NextMap) { $NextMap = $mapNames[[string]$bo3.maplist[$mapIndex + 1]] }
            if ($PreviousMap -and $NextMap) { Write-Host "$PreviousMap -> $NextMap" }
        }
    }
    if (-not $PreviousMap) { $PreviousMap = Read-Host 'Completed map (e.g. Mirage)' }
    if (-not $NextMap) { $NextMap = Read-Host 'Next map (e.g. Dust II)' }
    if (-not $PreviousMap.Trim() -or -not $NextMap.Trim() -or $PreviousMap.Trim() -eq $NextMap.Trim()) {
        throw 'Enter distinct names for the completed and next maps.'
    }
    $mapResult = Read-Score $MapScore 'Final map score (e.g. 13:9)'
    $seriesResult = Read-Score $SeriesScore 'Series score after this map (e.g. 1:0)'
    $mapRounds = $mapResult[0] + $mapResult[1]
    if ($mapRounds -le 0 -or $mapResult[0] -eq $mapResult[1] -or
        ($seriesResult[0] + $seriesResult[1]) -ne ($mapIndex + 1) -or
        ($mapResult[0] -gt $mapResult[1] -and $seriesResult[0] -eq 0) -or
        ($mapResult[1] -gt $mapResult[0] -and $seriesResult[1] -eq 0)) {
        throw 'The map or series score is invalid for this BO3 intermission.'
    }
    $roundsColumn = @('rounds_played','roundsplayed') | Where-Object { $header -contains $_ } | Select-Object -First 1
    $teams = foreach ($group in $groups) {
        $stats = foreach ($row in $group.Group) {
            $damage = Read-Stat $row 'damage'
            $rounds = if ($roundsColumn) { Read-Stat $row $roundsColumn } else { $mapRounds }
            [ordered]@{
                name = $row.name
                kills = Read-Stat $row 'kills'
                deaths = Read-Stat $row 'deaths'
                assists = Read-Stat $row 'assists'
                adr = if ($rounds -gt 0) { [Math]::Round($damage / $rounds, 1) } else { $null }
            }
        }
        [ordered]@{ name = $group.Name; players = @($stats) }
    }

    $data = [ordered]@{
        sourceKey = "$matchId/$mapIndex"
        previousMap = $PreviousMap.Trim()
        nextMap = $NextMap.Trim()
        nextNumber = $nextNumber
        mapScore = $mapResult
        seriesScore = $seriesResult
        teams = @($teams)
    }
    function Write-StatsFile([string]$Name, [string]$Content) {
        $dest = Join-Path $PSScriptRoot $Name
        $temp = Join-Path $PSScriptRoot ("map-stats-" + [guid]::NewGuid().ToString('N') + ".tmp")
        $backup = "$temp.bak"
        try {
            [IO.File]::WriteAllText($temp, $Content, (New-Object Text.UTF8Encoding($false)))
            if (Test-Path -LiteralPath $dest) {
                [IO.File]::Replace($temp, $dest, $backup)
            } else {
                [IO.File]::Move($temp, $dest)
            }
        } finally {
            if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp }
            if (Test-Path -LiteralPath $backup) { Remove-Item -LiteralPath $backup }
        }
    }
    $dataJson = $data | ConvertTo-Json -Depth 7
    Write-StatsFile "map-stats-$mapIndex.js" "window.bo3MapStats[$mapIndex] = $dataJson;"
    Write-StatsFile 'map-stats.js' "window.mapStats = $dataJson;"
    Write-Host 'CSV imported. It contains the scoreboard and leaders.'
    if ($interactiveImport) {
        $extra = Read-Host 'Add duels, top weapons and heatmap from the matching .dem now? [y/N]'
        if ($extra -match '^y(?:es)?$') {
            & powershell.exe -NoProfile -STA -File (Join-Path $PSScriptRoot 'Import-Demo.ps1')
            if ($LASTEXITCODE -ne 0) {
                Write-Host 'Demo import failed. The CSV scoreboard is still available.' -ForegroundColor Yellow
            }
        }
    }
    Write-Host 'Refresh the browser source in OBS.'
} catch {
    Write-Host $_.Exception.Message -ForegroundColor Red
    exit 1
}
