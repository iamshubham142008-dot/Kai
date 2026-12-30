$ErrorActionPreference='Stop'
$targetVersion='2.5.0'
$base=[IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA 'Programs\Kai'))
$resources=Join-Path $base 'resources'
$live=Join-Path $resources 'app'
$incoming=Join-Path $PSScriptRoot 'app'
$guide=Join-Path $base 'User-Guide.md'
$stamp=[Guid]::NewGuid().ToString('N')
$priorName="app-backup-$stamp"
$stageName="app-staging-$stamp"
$stage=Join-Path $resources $stageName
$prior=Join-Path $resources $priorName
function Read-KaiPackageVersion([string]$folder) {
  $info=Get-Content -LiteralPath (Join-Path $folder 'package.json') -Raw | ConvertFrom-Json
  if($info.name -ne 'kai-companion' -or $info.main -ne 'electron/main.cjs'){throw 'This is not a compatible Kai application.'}
  return [string]$info.version
}
function Test-KaiFiles([string]$folder) {
  foreach($entry in $files){
    $file=[IO.Path]::GetFullPath((Join-Path $folder $entry.path))
    if(!$file.StartsWith($folder+'\',[StringComparison]::OrdinalIgnoreCase)){throw 'Invalid package path.'}
    $stream = [IO.File]::OpenRead($file)
    $sha256 = [Security.Cryptography.SHA256]::Create()
    try {
      $digest = [BitConverter]::ToString($sha256.ComputeHash($stream)).Replace('-', '')
    } finally {
      $stream.Dispose()
      $sha256.Dispose()
    }
    if($digest -ne $entry.hash){throw "Verification failed for $($entry.path)"}
  }
}
foreach($folder in @($base,$resources,$live,$incoming)){
  $item=Get-Item -LiteralPath $folder
  if(!$item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Kai requires regular installation directories.'}
}
if(!(Test-Path -LiteralPath (Join-Path $base 'Kai.exe')) -or !(Test-Path -LiteralPath (Join-Path $resources 'python\python.exe'))){throw 'A working Kai Windows installation is required.'}
if(Get-Process -Name Kai -ErrorAction SilentlyContinue){throw 'Quit Kai from its tray menu and retry.'}
$current=Read-KaiPackageVersion $live
if($current -notin @('1.0.0','1.0.1','1.0.2','1.1.0','1.2.0','1.3.0','1.3.1','1.3.2','1.3.3','1.3.4','1.3.5','1.3.6','1.4.0','1.4.1','1.5.0','1.6.0','1.7.0','1.8.0','1.9.0','2.0.0-preview.1','2.0.0','2.1.0','2.2.0')){throw "Unsupported installed version $current."}
if((Read-KaiPackageVersion $incoming) -ne $targetVersion){throw 'The package version does not match.'}
$files=Get-Content -LiteralPath (Join-Path $PSScriptRoot 'manifest.json') -Raw | ConvertFrom-Json
Test-KaiFiles $incoming
if((Test-Path -LiteralPath $prior) -or (Test-Path -LiteralPath $stage)){throw 'Cannot reserve a staging directory.'}
New-Item -ItemType Directory -Path $stage | Out-Null
foreach($entry in $files){
 $dest=Join-Path $stage $entry.path
 [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($dest)) | Out-Null
 Copy-Item -LiteralPath (Join-Path $incoming $entry.path) -Destination $dest
}
Test-KaiFiles $stage
if((Get-Item -LiteralPath $stage).Parent.FullName -ne $resources -or (Get-Item -LiteralPath $live).Parent.FullName -ne $resources){throw 'Unexpected app path.'}
if(Get-Process -Name Kai -ErrorAction SilentlyContinue){throw 'Kai is running. Quit Kai and retry.'}
$oldGuide=Join-Path $base "User-Guide-$stamp.md"
if(Test-Path -LiteralPath $guide){Copy-Item -LiteralPath $guide -Destination $oldGuide}
Rename-Item -LiteralPath $live -NewName $priorName
try {
 Rename-Item -LiteralPath $stage -NewName 'app'
 Test-KaiFiles $live
 Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'User-Guide.md') -Destination $guide -Force
} catch {
 if(Test-Path -LiteralPath $live){Rename-Item -LiteralPath $live -NewName "app-incomplete-$stamp"}
 Rename-Item -LiteralPath $prior -NewName 'app'
 if(Test-Path -LiteralPath $oldGuide){Copy-Item -LiteralPath $oldGuide -Destination $guide -Force}
 throw
}
Write-Output "Kai $targetVersion verified. Previous version saved at $prior"

