param(
  [switch]$Apply,
  [switch]$RotateDemoPassword
)

$ErrorActionPreference = 'Stop'
$apiDir = Split-Path -Parent $PSScriptRoot
$scriptJs = Join-Path $apiDir 'dist\src\scripts\cleanupStagingAdminSessions.js'

$nodeExe = if (Get-Command node -ErrorAction SilentlyContinue) { (Get-Command node).Source } else { "C:\Program Files\nodejs\node.exe" }
$npmCmd = if (Get-Command npm.cmd -ErrorAction SilentlyContinue) { (Get-Command npm.cmd).Source } else { "C:\Program Files\nodejs\npm.cmd" }

if (-not (Test-Path $scriptJs)) {
  Write-Host "Building @adpayon/api first..."
  Push-Location $apiDir
  try {
    & $npmCmd run build
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
  } finally {
    Pop-Location
  }
}

function Convert-SecureStringPlain([Security.SecureString]$sec) {
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
  try {
    return [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
  } finally {
    if ($bstr -ne [IntPtr]::Zero) {
      [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    }
  }
}

$secUri = Read-Host "Enter staging MongoDB URI for adpayon_client_staging (hidden)" -AsSecureString
$secOwnerMobile = Read-Host "Optional: Enter your current Owner Super Admin mobile to protect, or press Enter (hidden)" -AsSecureString
$secDemoPwd = $null
if ($Apply -and $RotateDemoPassword) {
  $secDemoPwd = Read-Host "Enter NEW >=12 char password for Client Demo Admin (hidden)" -AsSecureString
}

try {
  $env:STAGING_MONGODB_URI = Convert-SecureStringPlain $secUri
  $ownerPlain = Convert-SecureStringPlain $secOwnerMobile
  if (-not [string]::IsNullOrWhiteSpace($ownerPlain)) {
    $env:STAGING_OWNER_MOBILE = $ownerPlain
  }
  if ($null -ne $secDemoPwd) {
    $env:STAGING_DEMO_NEW_PASSWORD = Convert-SecureStringPlain $secDemoPwd
  }

  $nodeArgs = @($scriptJs)
  if ($Apply) {
    $nodeArgs += '--apply'
  } else {
    $nodeArgs += '--dry-run'
  }

  Push-Location $apiDir
  try {
    & $nodeExe @nodeArgs
    exit $LASTEXITCODE
  } finally {
    Pop-Location
  }
} finally {
  Remove-Item Env:STAGING_MONGODB_URI -ErrorAction SilentlyContinue
  Remove-Item Env:STAGING_OWNER_MOBILE -ErrorAction SilentlyContinue
  Remove-Item Env:STAGING_DEMO_NEW_PASSWORD -ErrorAction SilentlyContinue
  [GC]::Collect()
}
