param([Parameter(Mandatory=$true)][string]$InputFile)
$ffprobe = (Get-Command ffprobe -ErrorAction Stop).Source
& $ffprobe -hide_banner -v error -show_entries stream=index,codec_type,codec_name,channels:format=duration `
  -of default=noprint_wrappers=1 $InputFile
