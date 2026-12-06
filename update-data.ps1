# Builds data/stocks.json from two public sources:
#  1) Latest "코스피 상대강도" post on https://dalinaum.github.io/rs/ — only the published score table is read (no code is copied).
#  2) FinanceDataReader's KRX-DESC listing (the same daily CSV that fdr.StockListing('KRX-DESC') downloads) for 업종(Industry).
# Usage: powershell -ExecutionPolicy Bypass -File update-data.ps1
$ErrorActionPreference = 'Stop'
$UA = @{ 'User-Agent' = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
function Get-Text([string]$url, [hashtable]$headers = $UA) {
  $r = Invoke-WebRequest -UseBasicParsing -Headers $headers -Uri $url
  [Text.Encoding]::UTF8.GetString($r.RawContentStream.ToArray())
}
function Strip([string]$s) { [Net.WebUtility]::HtmlDecode(($s -replace '<[^>]+>', '')).Trim() }

# ---- 1) latest KOSPI RS post ----
$site = 'https://dalinaum.github.io'
$index = Get-Text "$site/rs/"
$posts = [regex]::Matches($index, '/rs/rs/(\d{4})/(\d{2})/(\d{2})/kospi-rs\.html') | ForEach-Object { $_.Value } | Sort-Object -Unique -Descending
if (-not $posts) { throw 'No KOSPI RS post found on the index page.' }
$postPath = $posts[0]
$m = [regex]::Match($postPath, '(\d{4})/(\d{2})/(\d{2})')
$rsDate = "$($m.Groups[1].Value)-$($m.Groups[2].Value)-$($m.Groups[3].Value)"
$postUrl = "$site$postPath"
Write-Host "RS post: $postUrl"
$page = Get-Text $postUrl
$title = Strip ([regex]::Match($page, '(?s)<h1[^>]*>(.*?)</h1>').Groups[1].Value)
$table = [regex]::Match($page, '(?s)<table.*?</table>').Value
$rows = [regex]::Matches($table, '(?s)<tr>(.*?)</tr>')
$rs = [ordered]@{}
foreach ($row in $rows) {
  $cells = [regex]::Matches($row.Groups[1].Value, '(?s)<td[^>]*>(.*?)</td>') | ForEach-Object { Strip $_.Groups[1].Value }
  if ($cells.Count -lt 6) { continue }
  $sm = [regex]::Match($cells[5], '^(\d+)\s*(?:.*?\(([+-]\d+)\))?')
  if (-not $sm.Success) { continue }
  $rs[$cells[0]] = [ordered]@{
    c = $cells[0]; n = $cells[1]; rs = [int]$sm.Groups[1].Value
    d = if ($sm.Groups[2].Success) { [int]$sm.Groups[2].Value } else { 0 }
    y = $cells[4]; p = $cells[3]
  }
}
Write-Host "RS rows: $($rs.Count)"

# ---- 2) FDR KRX-DESC (same source as fdr.StockListing('KRX-DESC')) ----
$descBase = 'https://raw.githubusercontent.com/FinanceData/fdr_krx_data_cache/refs/heads/master/data/listing/desc/'
$dates = @()
try {
  $j = Invoke-RestMethod -Headers @{ 'User-Agent' = $UA['User-Agent']; 'Referer' = 'https://data.krx.co.kr/contents/MDC/MDI/outerLoader/index.cmd' } -Uri 'http://data.krx.co.kr/comm/bldAttendant/executeForResourceBundle.cmd?baseName=krx.mdc.i18n.component&key=B128.bld'
  $w = [string]$j.result.output[0].max_work_dt
  if ($w -match '^\d{8}$') { $dates += "$($w.Substring(0,4))-$($w.Substring(4,2))-$($w.Substring(6,2))" }
} catch { Write-Host "KRX work date lookup failed, falling back to recent dates" }
for ($i = 0; $i -le 14; $i++) { $dates += (Get-Date).AddDays(-$i).ToString('yyyy-MM-dd') }
$csv = $null
foreach ($d in ($dates | Select-Object -Unique)) {
  try { $csv = Get-Text "$descBase$d.csv"; $descDate = $d; break } catch { }
}
if (-not $csv) { throw 'Could not download KRX-DESC listing.' }
$descUrl = "$descBase$descDate.csv"
Write-Host "KRX-DESC: $descUrl"
$desc = @{}
foreach ($r in ($csv.TrimStart([char]0xFEFF) | ConvertFrom-Csv)) { $desc[$r.Code] = $r }

# ---- join ----
$stocks = @()
$missing = 0
foreach ($s in $rs.Values) {
  $info = $desc[$s.c]
  if ($info -and $info.Market -ne 'KOSPI') { continue }
  $s.i = ''; $s.pr = ''
  if ($info -and $info.Industry) { $s.i = $info.Industry; $s.pr = $info.Products }
  else {
    # Preferred shares (e.g. 005935 삼성전자우) are not in the listing with an 업종: use the common share (last char -> 0).
    $common = $desc[$s.c.Substring(0, 5) + '0']
    if ($common -and $common.Industry) { $s.i = $common.Industry; $s.pr = $common.Products; $s.pf = 1 } else { $missing++ }
  }
  $stocks += [pscustomobject]$s
}
Write-Host "Joined: $($stocks.Count) KOSPI stocks, $missing without listing info"

$out = [ordered]@{
  rs = [ordered]@{ date = $rsDate; title = $title; url = $postUrl; site = "$site/rs/" }
  desc = [ordered]@{ date = $descDate; url = $descUrl; via = 'FinanceDataReader StockListing(''KRX-DESC'')'; repo = 'https://github.com/FinanceData/FinanceDataReader' }
  updated = (Get-Date).ToString('yyyy-MM-dd HH:mm')
  stocks = $stocks
}
$dir = Join-Path $PSScriptRoot 'data'
New-Item -ItemType Directory -Force $dir | Out-Null
$json = $out | ConvertTo-Json -Depth 5 -Compress
[IO.File]::WriteAllText((Join-Path $dir 'stocks.json'), $json, (New-Object Text.UTF8Encoding $false))
Write-Host "Wrote data/stocks.json ($([math]::Round($json.Length/1KB)) KB)"
