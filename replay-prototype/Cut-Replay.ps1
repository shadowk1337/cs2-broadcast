param(
  [Parameter(Mandatory=$true)][string]$InputFile,
  [Parameter(Mandatory=$true)][double]$StartSeconds,
  [double]$Duration = 18,
  [int]$AudioTrack = 0,
  [string]$OutputFile = ''
)

$ffmpeg = (Get-Command ffmpeg -ErrorAction Stop).Source
if (-not $OutputFile) {
  $dir = Split-Path -Parent $InputFile
  $base = [IO.Path]::GetFileNameWithoutExtension($InputFile)
  $OutputFile = Join-Path $dir ("{0}_replay_{1:0.000}.mp4" -f $base,$StartSeconds)
}

& $ffmpeg -hide_banner -y -ss $StartSeconds -i $InputFile -t $Duration `
  -map 0:v:0 -map "0:a:$AudioTrack?" -c:v libx264 -preset veryfast -crf 18 `
  -c:a aac -b:a 192k -movflags +faststart $OutputFile
if ($LASTEXITCODE -ne 0) { throw "FFmpeg exited with code $LASTEXITCODE" }
Write-Host "Replay created: $OutputFile"
