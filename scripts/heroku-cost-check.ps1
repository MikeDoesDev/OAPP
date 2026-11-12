# Heroku budget guardrail: prices every app, dyno and add-on on the logged-in Heroku account and FAILS when the
# monthly total would exceed the budget (default $12, under the $13/month GitHub Student credit), or when it finds
# anything it cannot price. Read-only: it never changes anything on Heroku.
#
#   powershell -ExecutionPolicy Bypass -File scripts\heroku-cost-check.ps1
#   powershell -ExecutionPolicy Bypass -File scripts\heroku-cost-check.ps1 -Budget 12
# Testing without Heroku: -FixtureDir <folder> containing apps.json and, per app, <app>.ps.json and <app>.addons.json
# (the same JSON the Heroku CLI prints with --json).
param([decimal]$Budget = 12, [string]$FixtureDir = '')
$ErrorActionPreference = 'Stop'

# Monthly maximums (Heroku bills per second up to these). Checked 2026-11-12; update if Heroku changes prices.
$dynoPrices = @{ 'eco' = 5; 'basic' = 7; 'standard-1x' = 25; 'standard-2x' = 50 }
$addonPrices = @{ 'heroku-postgresql:essential-0' = 5; 'heroku-postgresql:essential-1' = 9; 'heroku-postgresql:essential-2' = 20 }
# What this project is allowed to run at all.
$allowedDynos = @('basic')
$allowedAddons = @('heroku-postgresql:essential-0')

function Get-Json([string]$fixture, [string[]]$cliArgs) {
  if ($FixtureDir) {
    $path = Join-Path $FixtureDir $fixture
    if (-not (Test-Path $path)) { return @() }
    return @(Get-Content -Raw $path | ConvertFrom-Json)
  }
  $raw = & heroku @cliArgs 2>$null
  if ($LASTEXITCODE -ne 0) { throw "heroku $($cliArgs -join ' ') failed. Is the Heroku CLI installed and are you logged in (heroku login)?" }
  return @(($raw -join "`n") | ConvertFrom-Json)
}

$problems = New-Object System.Collections.Generic.List[string]
$total = [decimal]0
$apps = Get-Json 'apps.json' @('apps', '--json')
if ($apps.Count -gt 1) { $problems.Add("$($apps.Count) apps on the account; only one is allowed (the credit covers the whole account).") }
$seenAddons = @{}

foreach ($app in $apps) {
  $name = $app.name
  Write-Output "App: $name"
  $dynos = Get-Json "$name.ps.json" @('ps', '--json', '-a', $name)
  $webCount = 0
  foreach ($d in $dynos) {
    $size = ([string]$d.size).ToLowerInvariant()
    $type = [string]$d.type
    if (-not $dynoPrices.ContainsKey($size)) { $problems.Add("$name/$($d.name): unknown dyno size '$($d.size)'"); continue }
    $total += $dynoPrices[$size]
    Write-Output ("  dyno {0,-10} {1,-12} `${2}/month" -f $d.name, $size, $dynoPrices[$size])
    if ($allowedDynos -notcontains $size) { $problems.Add("$name/$($d.name) is '$size'; only Basic is allowed.") }
    if ($type -ne 'web') { $problems.Add("$name has a '$type' process; only web is allowed.") } else { $webCount++ }
  }
  if ($webCount -gt 1) { $problems.Add("$name runs $webCount web dynos; exactly 1 is allowed (heroku ps:scale web=1).") }

  foreach ($a in (Get-Json "$name.addons.json" @('addons', '--json', '-a', $name))) {
    if ($seenAddons.ContainsKey($a.id)) { continue } # an add-on attached to two apps is billed once
    $seenAddons[$a.id] = $true
    $plan = ([string]$a.plan.name).ToLowerInvariant()
    if (-not $addonPrices.ContainsKey($plan)) { $problems.Add("$name add-on '$plan' is not allowed or not priced."); continue }
    $total += $addonPrices[$plan]
    Write-Output ("  add-on {0,-30} `${1}/month" -f $plan, $addonPrices[$plan])
    if ($allowedAddons -notcontains $plan) { $problems.Add("$name add-on '$plan' is not allowed; only heroku-postgresql:essential-0.") }
  }
}

Write-Output ("Estimated monthly maximum: `${0} (budget `${1}, student credit `$13)" -f $total, $Budget)
if ($total -gt $Budget) { $problems.Add("Total `$$total is over the `$$Budget budget.") }
if ($problems.Count -gt 0) {
  Write-Output 'FAIL: fix these before the next billing cycle:'
  $problems | ForEach-Object { Write-Output "  - $_" }
  exit 1
}
Write-Output 'PASS: within budget and only the allowed setup is running.'
