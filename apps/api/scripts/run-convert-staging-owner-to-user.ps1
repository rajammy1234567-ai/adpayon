param(
  [switch]$Apply
)

$ErrorActionPreference = 'Stop'
$apiDir = Split-Path -Parent $PSScriptRoot
$scriptJs = Join-Path $apiDir 'dist\src\scripts\convertStagingSuspendedOwnerToUser.js'

$nodeExe = if (Get-Command node -ErrorAction SilentlyContinue) { (Get-Command node).Source } else { "C:\Program Files\nodejs\node.exe" }
$npmCmd = if (Get-Command npm.cmd -ErrorAction SilentlyContinue) { (Get-Command npm.cmd).Source } else { "C:\Program Files\nodejs\npm.cmd" }

Write-Host "Building @adpayon/api..."
Push-Location $apiDir
try {
  & $npmCmd run build
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} finally {
  Pop-Location
}

if (-not (Test-Path $scriptJs)) {
  Write-Error "Compiled script not found: $scriptJs"
  exit 1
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
$secOwnerMobile = Read-Host "Enter currently configured OWNER_ADMIN_MOBILE (ending in 94) to confirm protection (hidden)" -AsSecureString

try {
  $env:STAGING_MONGODB_URI = Convert-SecureStringPlain $secUri
  $ownerPlain = Convert-SecureStringPlain $secOwnerMobile
  if (-not [string]::IsNullOrWhiteSpace($ownerPlain)) {
    $env:STAGING_OWNER_MOBILE = $ownerPlain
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
  [GC]::Collect()
}
