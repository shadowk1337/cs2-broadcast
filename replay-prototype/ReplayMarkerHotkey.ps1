$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$cfgPath = Join-Path $root 'replay-target.json'
$markerPath = Join-Path $root 'replay-markers.jsonl'

Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class ReplayHotkeyNative {
  [DllImport("user32.dll")] public static extern bool RegisterHotKey(IntPtr hWnd, int id, uint fsModifiers, uint vk);
  [DllImport("user32.dll")] public static extern bool UnregisterHotKey(IntPtr hWnd, int id);
  [StructLayout(LayoutKind.Sequential)] public struct MSG { public IntPtr hWnd; public uint message; public IntPtr wParam; public IntPtr lParam; public uint time; public int ptX; public int ptY; }
  [DllImport("user32.dll")] public static extern int GetMessage(out MSG lpMsg, IntPtr hWnd, uint min, uint max);
}
'@

$id = 9001
$MOD_CONTROL = 0x0002
$VK_F9 = 0x78
if (-not [ReplayHotkeyNative]::RegisterHotKey([IntPtr]::Zero, $id, $MOD_CONTROL, $VK_F9)) { throw 'Could not register Ctrl+F9' }
Write-Host 'Replay marker is running. Press Ctrl+F9 to save a marker. Press Ctrl+C to stop.'
try {
  while ($true) {
    $msg = New-Object ReplayHotkeyNative+MSG
    if ([ReplayHotkeyNative]::GetMessage([ref]$msg, [IntPtr]::Zero, 0, 0) -le 0) { break }
    if ($msg.message -eq 0x0312 -and $msg.wParam.ToInt32() -eq $id) {
      if (-not (Test-Path $cfgPath)) { Write-Host 'No replay target configured. Use Set-ReplayTarget.ps1 first.'; continue }
      $target = Get-Content $cfgPath -Raw | ConvertFrom-Json
      $now = [DateTimeOffset]::UtcNow
      $item = [ordered]@{
        utc_time=$now.ToString('o'); unix_ms=$now.ToUnixTimeMilliseconds()
        player=$target.player; steamid=$target.steamid; team=$target.team
      }
      ($item | ConvertTo-Json -Compress) | Add-Content -LiteralPath $markerPath -Encoding UTF8
      Write-Host "Marker saved: $($item.utc_time) / $($item.player)"
    }
  }
}
finally { [ReplayHotkeyNative]::UnregisterHotKey([IntPtr]::Zero, $id) | Out-Null }
