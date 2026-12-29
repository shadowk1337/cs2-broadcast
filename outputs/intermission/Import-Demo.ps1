[CmdletBinding()]
param([Parameter(Position=0)][string]$Demo)

$ErrorActionPreference = 'Stop'
$consoleUtf8 = New-Object Text.UTF8Encoding($false)
[Console]::InputEncoding = $consoleUtf8
[Console]::OutputEncoding = $consoleUtf8
try {
    if (-not (Get-Command node.exe -ErrorAction SilentlyContinue)) {
        throw 'Node.js is required to read the demo.'
    }
    if (-not $Demo) {
        Add-Type -AssemblyName System.Windows.Forms
        $picker = New-Object System.Windows.Forms.OpenFileDialog
        $picker.Title = 'Select the CS2 demo for the completed map'
        $picker.Filter = 'CS2 demos (*.dem)|*.dem'
        try {
            if ($picker.ShowDialog() -ne [System.Windows.Forms.DialogResult]::OK) { exit 0 }
            $Demo = $picker.FileName
        } finally {
            $picker.Dispose()
        }
    }

    $demoPath = (Get-Item -LiteralPath $Demo).FullName
    $statsPath = Join-Path $PSScriptRoot 'map-stats.js'
    if ((Get-Content -Raw -LiteralPath $statsPath) -match 'window\.mapStats\s*=\s*null') {
        throw 'Import the completed map CSV with Import-MatchZy.cmd first.'
    }

    $dependencies = Join-Path $PSScriptRoot '.demo-parser'
    $modules = Join-Path $dependencies 'node_modules'
    if (-not (Test-Path -LiteralPath (Join-Path $modules '@laihoe/demoparser2/package.json'))) {
        Write-Host 'First run: installing the local demo parser.'
        & npm.cmd install --prefix $dependencies --no-audit --no-fund '@laihoe/demoparser2@0.42.3'
        if ($LASTEXITCODE -ne 0) { throw 'Could not install the demo parser.' }
    }
    $env:NODE_PATH = $modules
    & node.exe (Join-Path $PSScriptRoot 'export-demo-insights.cjs') $demoPath
    if ($LASTEXITCODE -ne 0) { throw 'Demo import failed. Check that the map, score and roster match the CSV.' }
    $insights = Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $PSScriptRoot 'map-insights.js')
    if ($insights -match '"sourceKey":"\d+/([01])"') {
        $index = $Matches[1]
        $content = $insights.Replace('window.mapInsights = ', "window.bo3MapInsights[$index] = ")
        [IO.File]::WriteAllText((Join-Path $PSScriptRoot "map-insights-$index.js"), $content)
    }
    Write-Host 'Demo imported. Refresh the browser source in OBS.'
} catch {
    Write-Host $_.Exception.Message -ForegroundColor Red
    exit 1
}
