<#
  Build a standalone Windows x64 bundle for Kai 1.5.0 using an existing Kai runtime
  (Electron executable + bundled Python environment). Produces Releases/1.5.0/Kai-1.5.0-Windows-x64.zip.
  Note: Code-signing (Authenticode) requires your own EV/OV certificate (.pfx / signtool.exe).
#>
param(
  [string]$RuntimeDir = (Join-Path $env:LOCALAPPDATA 'Programs\Kai'),
  [string]$OutDir = (Join-Path (Split-Path $PSScriptRoot -Parent) 'Releases\1.5.0')
)
$ErrorActionPreference = 'Stop'
$exe = Join-Path $RuntimeDir 'Kai.exe'
$py = Join-Path $RuntimeDir 'resources\python\python.exe'
if (!(Test-Path $exe) -or !(Test-Path $py)) {
  throw "Kai runtime not found at $RuntimeDir. Supply -RuntimeDir pointing to an installed Kai folder."
}
$stage = Join-Path ([IO.Path]::GetTempPath()) ("kai-150-pkg-" + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $stage | Out-Null
try {
  Write-Output "Staging runtime..."
  Copy-Item -Path $exe -Destination $stage
  Get-ChildItem -Path $RuntimeDir -File | Where-Object { $_.Name -match '\.(dll|pak|bin|dat|json)$' } | Copy-Item -Destination $stage
  $resStage = Join-Path $stage 'resources'
  New-Item -ItemType Directory -Path $resStage | Out-Null
  foreach ($extra in @('locales', 'resources\python')) {
    $src = Join-Path $RuntimeDir $extra
    if (Test-Path $src) {
      $dst = Join-Path $stage $extra
      Copy-Item -Path $src -Destination $dst -Recurse
    }
  }
  Copy-Item -Path (Join-Path $PSScriptRoot 'app') -Destination (Join-Path $resStage 'app') -Recurse
  Copy-Item -Path (Join-Path $PSScriptRoot 'User-Guide.md') -Destination $stage
  New-Item -ItemType Directory -Path $OutDir -Force | Out-Null
  $zip = Join-Path $OutDir 'Kai-1.5.0-Windows-x64.zip'
  if (Test-Path $zip) { Remove-Item $zip -Force }
  Compress-Archive -Path (Join-Path $stage '*') -DestinationPath $zip -CompressionLevel Optimal
  $hash = (Get-FileHash -Path $zip -Algorithm SHA256).Hash
  Add-Content -Path (Join-Path $OutDir 'SHA256SUMS.txt') -Value "$hash  Kai-1.5.0-Windows-x64.zip"
  Write-Output "Built $zip ($hash)"
} finally {
  Remove-Item -Path $stage -Recurse -Force -ErrorAction SilentlyContinue
}
