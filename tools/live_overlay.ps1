$ErrorActionPreference = 'SilentlyContinue'
$root = 'D:\TurtleSim'
$statePath = Join-Path $root 'tools\live\state.json'
$dir = Join-Path $root 'tools\live'
$start = Get-Date
$encoding = New-Object System.Text.UTF8Encoding($false)

function Limit([string]$text, [int]$max) {
  if ($null -eq $text) { return '' }
  if ($text.Length -le $max) { return $text }
  return $text.Substring(0, $max) + '...'
}

while ($true) {
  $state = Get-Content $statePath -Raw -Encoding UTF8 | ConvertFrom-Json
  $lines = [string[]]@(
    ('[TASK] {0}' -f (Limit $state.task 32)),
    ('[PROMPT] {0}' -f (Limit $state.prompt 34)),
    ('[DOING] {0}' -f (Limit $state.action 34)),
    ('[CODE] {0}' -f (Limit $state.code 44)),
    ('[DIFF] {0}' -f (Limit $state.change 44)),
    ('[TOKENS~] {0}' -f $state.tokens),
    ('[AGENT] {0}' -f (Limit $state.agent 34)),
    ('[MODEL] {0}' -f $state.model),
    ('[TIME] {0}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss')),
    ('[REC] {0} min' -f [int]((Get-Date) - $start).TotalMinutes)
  )

  for ($index = 0; $index -lt $lines.Count; $index++) {
    $target = Join-Path $dir ("line-{0}.txt" -f $index)
    $tmp = $target + '.tmp'
    try { [IO.File]::WriteAllText($tmp, $lines[$index], $encoding) } catch { continue }
    for ($try = 0; $try -lt 20; $try++) {
      try {
        Move-Item -Force $tmp $target -ErrorAction Stop
        break
      } catch {
        Start-Sleep -Milliseconds 50
      }
    }
    if (Test-Path $tmp) { Remove-Item $tmp -Force -ErrorAction SilentlyContinue }
  }

  Start-Sleep -Seconds 2
}
