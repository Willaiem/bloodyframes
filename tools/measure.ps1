# pwsh tools/measure.ps1 -Out usage.csv -Names chrome,node,polska-fframes   Samples CPU time, memory and GPU load once a second until the file <Out>.stop appears.
param([string]$Out, [string]$Names, [int]$MinutesBack = 0)
$cores = [Environment]::ProcessorCount; $last = @{}; $t0 = Get-Date; "s,cpu_pct,ram_mb,total_cpu_pct,gpu_pct,enc_pct" | Set-Content $Out
$idle0 = (Get-CimInstance Win32_PerfRawData_PerfOS_Processor -Filter "Name='_Total'")
$prev = $t0
while (-not (Test-Path "$Out.stop")) {
  Start-Sleep -Milliseconds 1000; $now = Get-Date; $dt = ($now - $prev).TotalSeconds; $prev = $now; $cpu = 0.0; $ram = 0.0
  foreach ($p in Get-Process -Name ($Names -split ",") -ErrorAction SilentlyContinue) {
    try { if ($p.StartTime -lt $t0.AddMinutes(-$MinutesBack)) { continue }; $c = $p.TotalProcessorTime.TotalSeconds } catch { continue }
    $cpu += $c - ($last[$p.Id] ?? 0); $last[$p.Id] = $c; $ram += $p.PrivateMemorySize64 / 1MB
  }
  $r = Get-CimInstance Win32_PerfRawData_PerfOS_Processor -Filter "Name='_Total'"
  $total = 100 * (1 - ($r.PercentProcessorTime - $idle0.PercentProcessorTime) / ($r.Timestamp_Sys100NS - $idle0.Timestamp_Sys100NS)); $idle0 = $r
  $g = (nvidia-smi --query-gpu=utilization.gpu,utilization.encoder --format=csv,noheader,nounits) -split ',\s*'
  "{0:n1};{1:n1};{2:n0};{3:n1};{4};{5}" -f ($now - $t0).TotalSeconds, (100 * $cpu / $dt / $cores), $ram, $total, $g[0], $g[1] | ForEach-Object { $_ -replace '[,\u00A0\u202F ](?=\d)', '.' -replace ';', ',' } | Add-Content $Out
}
Remove-Item "$Out.stop"
