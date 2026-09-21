[CmdletBinding()]
param(
  [string]$ServiceUrl = "http://127.0.0.1:47821",
  [string]$Remote = "zhixu-b2:zhixu-backups-2026-9x7m",
  [switch]$UseExistingBackup
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

function Find-Rclone {
  $command = Get-Command rclone.exe -ErrorAction SilentlyContinue
  if ($command) { return $command.Source }

  $link = Join-Path $env:LOCALAPPDATA "Microsoft\WinGet\Links\rclone.exe"
  if (Test-Path -LiteralPath $link -PathType Leaf) { return $link }

  $packageRoot = Join-Path $env:LOCALAPPDATA "Microsoft\WinGet\Packages"
  if (Test-Path -LiteralPath $packageRoot -PathType Container) {
    $candidate = Get-ChildItem -LiteralPath $packageRoot -Directory -Filter "Rclone.Rclone_*" -ErrorAction SilentlyContinue |
      ForEach-Object { Get-ChildItem -LiteralPath $_.FullName -File -Filter "rclone.exe" -Recurse -ErrorAction SilentlyContinue } |
      Sort-Object -Property LastWriteTime -Descending |
      Select-Object -First 1
    if ($candidate) { return $candidate.FullName }
  }

  throw "rclone.exe was not found. Install rclone or add it to PATH."
}

function Invoke-Rclone {
  param(
    [Parameter(Mandatory = $true)]
    [string[]]$Arguments,
    [switch]$Capture
  )

  if ($Capture) {
    $output = @(& $script:RclonePath @Arguments 2>&1)
    if ($LASTEXITCODE -ne 0) {
      throw "rclone failed with exit code $LASTEXITCODE.`n$($output -join [Environment]::NewLine)"
    }
    return @($output | ForEach-Object { [string]$_ })
  }

  & $script:RclonePath @Arguments
  if ($LASTEXITCODE -ne 0) {
    throw "rclone failed with exit code $LASTEXITCODE."
  }
}

function Get-BackupFromService {
  param([switch]$UseExisting)

  if ($UseExisting) {
    $status = Invoke-RestMethod -Uri "$ServiceUrl/api/storage" -Method Get -TimeoutSec 30
    $backup = $status.storage.latestFullBackup
    if (-not $backup) { throw "No verified local full backup is available." }
    return $backup
  }

  Write-Host "Creating and verifying a fresh local full backup..."
  $created = Invoke-RestMethod -Uri "$ServiceUrl/api/backups/full" -Method Post -TimeoutSec 1800
  if (-not $created.backup) { throw "The service did not return a full backup." }
  return $created.backup
}

$script:RclonePath = Find-Rclone
$remoteRoot = $Remote.TrimEnd("/")
$remoteFullRoot = "$remoteRoot/backups/full"

Write-Host "Checking the Backblaze B2 lifecycle policy..."
$lifecycleText = (Invoke-Rclone -Arguments @("backend", "lifecycle", $remoteRoot) -Capture) -join [Environment]::NewLine
$lifecycleRules = @($lifecycleText | ConvertFrom-Json)
$hasDeletionRule = @($lifecycleRules | Where-Object {
  $_.fileNamePrefix -eq "" -and $_.daysFromHidingToDeleting -eq 1
}).Count -gt 0
if (-not $hasDeletionRule) {
  throw "The bucket must delete hidden versions after 1 day before cloud backup can run."
}

$backup = Get-BackupFromService -UseExisting:$UseExistingBackup
$backupPath = [System.IO.Path]::GetFullPath([string]$backup.path)
$backupName = [string]$backup.name
if ($backupName -notmatch '^zhixu-full-[0-9T-]+-[a-f0-9]+$') {
  throw "The local full backup name is not recognized: $backupName"
}
if (-not (Test-Path -LiteralPath $backupPath -PathType Container)) {
  throw "The local full backup directory does not exist: $backupPath"
}
if (-not (Test-Path -LiteralPath (Join-Path $backupPath "manifest.json") -PathType Leaf)) {
  throw "The local full backup has no manifest.json: $backupPath"
}

$destination = "$remoteFullRoot/$backupName"
Write-Host "Uploading verified backup to $destination"
Invoke-Rclone -Arguments @(
  "copy", $backupPath, $destination,
  "--checksum", "--fast-list", "--transfers", "4", "--checkers", "8",
  "--stats", "30s", "--stats-one-line"
)

Write-Host "Checking every uploaded object..."
Invoke-Rclone -Arguments @(
  "check", $backupPath, $destination,
  "--checksum", "--checkers", "8", "--stats", "30s", "--stats-one-line"
)

Write-Host "The new cloud backup is verified. Removing older cloud backups..."
$remoteDirectories = Invoke-Rclone -Arguments @("lsf", $remoteFullRoot, "--dirs-only") -Capture
foreach ($line in $remoteDirectories) {
  $name = $line.Trim().TrimEnd("/")
  if (-not $name -or $name -eq $backupName) { continue }
  if ($name -notmatch '^zhixu-full-[0-9T-]+-[a-f0-9]+$') {
    Write-Warning "Skipping an unrecognized remote directory: $name"
    continue
  }
  Invoke-Rclone -Arguments @("purge", "$remoteFullRoot/$name", "--b2-hard-delete")
}

$summary = Invoke-Rclone -Arguments @("size", $destination, "--json") -Capture
Write-Host "Cloud backup completed successfully."
$summary -join [Environment]::NewLine
