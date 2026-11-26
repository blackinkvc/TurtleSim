$ErrorActionPreference = 'SilentlyContinue'
$root = 'D:\TurtleSim'
$liveDir = Join-Path $root 'docs\media\live'
$lineDir = Join-Path $root 'tools\live'
New-Item -ItemType Directory -Force -Path $liveDir | Out-Null

# Create placeholder line files so ffmpeg starts even before the writer runs
for ($index = 0; $index -lt 10; $index++) {
  $file = Join-Path $lineDir ("line-{0}.txt" -f $index)
  if (-not (Test-Path $file)) { Set-Content -Path $file -Value '' -Encoding UTF8 }
}

# Keep the overlay writer running
$overlayRunning = Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" |
  Where-Object { $_.CommandLine -match 'live_overlay\.ps1' }
if (-not $overlayRunning) {
  Start-Process powershell -WindowStyle Hidden -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File','D:\TurtleSim\tools\live_overlay.ps1'
}

# One drawtext per line (this ffmpeg build truncates multi-line textfile to two lines)
$filters = @('scale=1600:-2')
for ($index = 0; $index -lt 10; $index++) {
  $y = 24 + $index * 24
  $filters += "drawtext=fontfile='C\:/Windows/Fonts/msyh.ttc':textfile='D\:/TurtleSim/tools/live/line-$index.txt':reload=1:x=w-tw-24:y=$($y):fontsize=17:fontcolor=white:shadowcolor=black@0.85:shadowx=2:shadowy=2"
}
$vf = $filters -join ','

while ($true) {
  & ffmpeg -hide_banner -loglevel error -nostdin -f gdigrab -framerate 8 -probesize 32 -analyzeduration 0 -i desktop `
    -vf $vf -c:v libx264 -preset veryfast -crf 28 -pix_fmt yuv420p -g 16 `
    -movflags +frag_keyframe+empty_moov+default_base_moof `
    -f segment -segment_time 300 -reset_timestamps 1 -strftime 1 `
    -segment_format_options movflags=+frag_keyframe+empty_moov+default_base_moof `
    "$liveDir\session-%Y%m%d-%H%M%S.mp4"
  Start-Sleep -Seconds 3
}
