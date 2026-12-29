<#
  Build a standalone Windows x64 bundle for Kai 2.0.0-preview.1 using an existing Kai runtime.
  Optionally signs executables via Authenticode signtool.exe (-CertPath / -PfxPassword)
  and signs SHA256SUMS.txt with Ed25519 (-Ed25519Key) via sign-release.py.
#>
param(
  [string]$RuntimeDir = (Join-Path $env:LOCALAPPDATA 'Programs\Kai'),
  [string]$OutDir = (Join-Path (Split-Path $PSScriptRoot -Parent) 'Releases\2.0.0-preview.1'),
  [string]$CertPath = '',
  [string]$PfxPassword = '',
  [string]$Ed25519Key = ''
)
$ErrorActionPreference = 'Stop'
$exe = Join-Path $RuntimeDir 'Kai.exe'
$py = Join-Path $RuntimeDir 'resources\python\python.exe'
if (!(Test-Path $exe) -or !(Test-Path $py)) {
  throw "Kai runtime not found at $RuntimeDir."
}

function Find-SignTool {
  $cmd = Get-Command signtool.exe -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  $kits = Join-Path ${env:ProgramFiles(x86)} 'Windows Kits\10\bin'
  if (Test-Path $kits) {
    $found = Get-ChildItem $kits -Recurse -Filter 'signtool.exe' -ErrorAction SilentlyContinue |
      Where-Object { $_.FullName -match '\\x64\\' } | Sort-Object FullName -Descending | Select-Object -First 1
    if ($found) { return $found.FullName }
  }
  return $null
}

$stage = Join-Path ([IO.Path]::GetTempPath()) ("kai-180-pkg-" + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $stage | Out-Null
try {
  Copy-Item -Path $exe -Destination $stage
  Get-ChildItem -Path $RuntimeDir -File | Where-Object { $_.Name -match '\.(dll|pak|bin|dat|json)$' } | Copy-Item -Destination $stage
  $resStage = Join-Path $stage 'resources'
  New-Item -ItemType Directory -Path $resStage | Out-Null
  foreach ($extra in @('locales', 'resources\python')) {
    $src = Join-Path $RuntimeDir $extra
    if (Test-Path $src) {
      Copy-Item -Path $src -Destination (Join-Path $stage $extra) -Recurse
    }
  }
  Copy-Item -Path (Join-Path (Split-Path $PSScriptRoot -Parent) 'app') -Destination (Join-Path $resStage 'app') -Recurse
  Copy-Item -Path (Join-Path $PSScriptRoot 'User-Guide.md') -Destination $stage

  if ($CertPath) {
    $st = Find-SignTool
    if (!$st) { throw "signtool.exe not found. Install the Windows SDK Signing Tools." }
    $signArgs = @('sign', '/fd', 'SHA256', '/tr', 'http://timestamp.digicert.com', '/td', 'SHA256', '/f', $CertPath)
    if ($PfxPassword) { $signArgs += @('/p', $PfxPassword) }
    $signArgs += (Join-Path $stage 'Kai.exe')
    & $st @signArgs
    if ($LASTEXITCODE -ne 0) { throw "signtool failed with exit $LASTEXITCODE" }
    Write-Output "Authenticode-signed Kai.exe"
  }

  New-Item -ItemType Directory -Path $OutDir -Force | Out-Null
  $zip = Join-Path $OutDir 'Kai-2.0.0-preview.1-Windows-x64.zip'
  if (Test-Path $zip) { Remove-Item $zip -Force }
  Compress-Archive -Path (Join-Path $stage '*') -DestinationPath $zip -CompressionLevel Optimal
  $hash = (Get-FileHash -Path $zip -Algorithm SHA256).Hash
  $sums = Join-Path $OutDir 'SHA256SUMS.txt'
  Add-Content -Path $sums -Value "$hash  Kai-2.0.0-preview.1-Windows-x64.zip"

  if ($Ed25519Key -and (Test-Path $Ed25519Key)) {
    & $py -B (Join-Path $PSScriptRoot 'sign-release.py') sign --sums $sums --key $Ed25519Key
  }
  Write-Output "Built $zip ($hash)"
} finally {
  Remove-Item -Path $stage -Recurse -Force -ErrorAction SilentlyContinue
}
