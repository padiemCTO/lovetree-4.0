<#
.SYNOPSIS
  Open issues and PRs migration from the restricted source repo to the new public repo.

.DESCRIPTION
  The source repo list API returns empty values, so items are read one number at a
  time through batched GraphQL (same pattern as lt-open.ps1).
  Default mode is a dry run: it only reads and writes a local report.
  Pass -Live to actually create issues and PRs in the target repo.
  Each recreated body starts with "옛 #<number>" on the first line.
  No secrets are read, copied, or printed by this script.
#>
param(
  [string]$SourceOwner = "padiem-ai",
  [string]$SourceRepo  = "lovetree-4.0",
  [string]$TargetOwner = "padiemCTO",
  [string]$TargetRepo  = "lovetree-4.0",
  [int]$Max = 4000,
  [string]$OutDir = "$PSScriptRoot\out",
  [switch]$Live
)
$ErrorActionPreference = "Continue"
$Batch = 100

function Invoke-BatchQuery([int]$Start, [int]$End) {
  $parts = @()
  for ($n = $Start; $n -le $End; $n++) {
    $parts += "n${n}: issueOrPullRequest(number:$n){ __typename ... on Issue { number title state body url createdAt updatedAt labels(first:20){nodes{name}} } ... on PullRequest { number title state isDraft body url createdAt updatedAt labels(first:20){nodes{name}} headRefName baseRefName headRefOid } }"
  }
  $q = 'query{ repository(owner:"' + $SourceOwner + '",name:"' + $SourceRepo + '"){ ' + ($parts -join ' ') + ' } }'
  $tmp = [IO.Path]::GetTempFileName()
  [IO.File]::WriteAllText($tmp, $q, (New-Object Text.UTF8Encoding $false))
  $raw = gh api graphql -F "query=@$tmp" 2>$null
  Remove-Item $tmp -ErrorAction SilentlyContinue
  if (-not $raw) { return $null }
  return ($raw | ConvertFrom-Json)
}

# ---- Read phase ----
$items = @()
for ($start = 1; $start -le $Max; $start += $Batch) {
  $end = [Math]::Min($start + $Batch - 1, $Max)
  $obj = Invoke-BatchQuery $start $end
  if ($null -eq $obj -or $null -eq $obj.data.repository) { continue }
  foreach ($p in $obj.data.repository.PSObject.Properties) {
    $v = $p.Value
    if ($null -eq $v -or $v.state -ne "OPEN") { continue }
    $kind = if ($v.__typename -eq "PullRequest") { "pr" } else { "issue" }
    $items += [pscustomobject]@{
      kind       = $kind
      number     = [int]$v.number
      title      = $v.title
      draft      = [bool]$v.isDraft
      body       = $v.body
      url        = $v.url
      createdAt  = $v.createdAt
      updatedAt  = $v.updatedAt
      labels     = @($v.labels.nodes | ForEach-Object { $_.name })
      headRef    = $v.headRefName
      baseRef    = $v.baseRefName
      headRefOid = $v.headRefOid
    }
  }
}
$items = @($items | Sort-Object number)

# ---- Report (dry run writes files only) ----
New-Item -ItemType Directory -Force $OutDir | Out-Null
$jsonPath = Join-Path $OutDir "open-items.json"
[IO.File]::WriteAllText($jsonPath, ($items | ConvertTo-Json -Depth 5), (New-Object Text.UTF8Encoding $false))

$prBranches = @($items | Where-Object kind -eq "pr" | ForEach-Object { $_.headRef } | Select-Object -Unique)
[IO.File]::WriteAllText((Join-Path $OutDir "open-pr-branches.txt"), ($prBranches -join "`n"), (New-Object Text.UTF8Encoding $false))

$lines = @()
$lines += "| kind | old | title | draft | labels | head to base | action |"
$lines += "|---|---|---|---|---|---|---|"
foreach ($it in $items) {
  $t = ($it.title -replace '\|', '\|')
  $lab = ($it.labels -join ", ")
  $hb = if ($it.kind -eq "pr") { "$($it.headRef) -> $($it.baseRef)" } else { "-" }
  $act = "create in target, body first line: 옛 #$($it.number)"
  $lines += "| $($it.kind) | #$($it.number) | $t | $($it.draft) | $lab | $hb | $act |"
}
$tablePath = Join-Path $OutDir "dry-run-table.md"
[IO.File]::WriteAllText($tablePath, ($lines -join "`n"), (New-Object Text.UTF8Encoding $false))

$prCount = @($items | Where-Object kind -eq "pr").Count
$issueCount = @($items | Where-Object kind -eq "issue").Count
Write-Host "mode=$(if ($Live) { 'LIVE' } else { 'DRY-RUN' }) open_total=$($items.Count) pr=$prCount issue=$issueCount"
Write-Host "json=$jsonPath"
Write-Host "table=$tablePath"
Write-Host "branches_file=$OutDir\open-pr-branches.txt branches=$(@($prBranches).Count)"
$lines | ForEach-Object { Write-Host $_ }

if (-not $Live) { return }

# ---- Live phase (move day only; requires -Live) ----
Write-Host "LIVE mode: creating labels and items in $TargetOwner/$TargetRepo"
$existing = gh label list -R "$TargetOwner/$TargetRepo" --json name --jq ".[].name" 2>$null
$allLabels = @($items | ForEach-Object { $_.labels } | Select-Object -Unique)
foreach ($lab in $allLabels) {
  if ($existing -notcontains $lab) {
    gh label create $lab -R "$TargetOwner/$TargetRepo" --force 2>$null | Out-Null
    Write-Host "label created: $lab"
  }
}
foreach ($it in $items) {
  $bodyText = "옛 #$($it.number)`n`n" + $it.body
  $bf = [IO.Path]::GetTempFileName()
  [IO.File]::WriteAllText($bf, $bodyText, (New-Object Text.UTF8Encoding $false))
  $labelArgs = @()
  foreach ($lab in $it.labels) { $labelArgs += @("--label", $lab) }
  if ($it.kind -eq "issue") {
    gh issue create -R "$TargetOwner/$TargetRepo" --title $it.title --body-file $bf @labelArgs
  } else {
    $prArgs = @("pr", "create", "-R", "$TargetOwner/$TargetRepo", "--head", $it.headRef, "--base", $it.baseRef, "--title", $it.title, "--body-file", $bf) + $labelArgs
    if ($it.draft) { $prArgs += @("--draft") }
    gh @prArgs
  }
  Remove-Item $bf -ErrorAction SilentlyContinue
}
Write-Host "LIVE create finished"
