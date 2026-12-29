param([ValidateSet('local','auto')][string]$Mode='local',[string]$Token=$env:OBSERVER_GATEWAY_TOKEN)
$uri = if($Mode -eq 'local'){'/local-takeover'}else{'/auto'}
Invoke-RestMethod -Uri "http://127.0.0.1:8787$uri" -Method Post -Headers @{Authorization="Bearer $Token"} -ContentType 'application/json' -Body (@{role='host';id='host'}|ConvertTo-Json)
