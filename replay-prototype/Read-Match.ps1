param([switch]$StatusOnly)
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
function Invoke-ReplayApi([string]$query,[string]$command=''){
    $uri='https://www.myarena.ru/api.php?query='+$query+'&token='+[uri]::EscapeDataString($secret)
    if($command){$uri+='&cmd='+[uri]::EscapeDataString($command)}
    $r=Invoke-RestMethod -Uri $uri -MaximumRedirection 0 -TimeoutSec 8 -Verbose:$false
    if($r.status -ne 'OK'){throw 'API unavailable'}
    return $r
}
try {
    $secret=[Environment]::GetEnvironmentVariable('MYARENA_API_TOKEN','User')
    if(!$secret){throw 'Missing credentials'}
    $tag='rp'+[guid]::NewGuid().ToString('N')
    $begin=$tag+'begin'
    $end=$tag+'end'
    $command="echo $begin;get5_status;replay_roster;echo $end"
    if($StatusOnly){$command="echo $begin;get5_status;echo $end"}
    $sent=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    Invoke-ReplayApi consolecmd $command | Out-Null
    $sampleMs=[math]::Round(($sent+[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())/2)
    foreach($delay in 500,1200,2000){
        Start-Sleep -Milliseconds $delay
        $rows=@(((Invoke-ReplayApi getconsole).console_log -join [Environment]::NewLine) -split '[\r\n]+' | ForEach-Object {$_.Trim()})
        $a=[array]::IndexOf($rows,$begin)
        $b=[array]::IndexOf($rows,$end)
        if($a -ge 0 -and $b -gt $a+1){
            $block=$rows[($a+1)..($b-1)]
            $status=($block | Where-Object {$_ -match '^\{.*"gamestate"'} | Select-Object -First 1) | ConvertFrom-Json
            if(!$status.plugin_version){throw 'Missing status'}
            $line=$block | Where-Object {$_ -match '^REPLAY_ROSTER \{'} | Select-Object -First 1
            $roster=$null
            if($line){$roster=$line.Substring(14) | ConvertFrom-Json}
            @{status=$status;roster=$roster;sampleMs=$sampleMs} | ConvertTo-Json -Depth 8 -Compress
            exit 0
        }
    }
    throw 'No response'
} catch { [Console]::Error.WriteLine('MyArena status unavailable'); exit 1 }
