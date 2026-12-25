#requires -Version 5.1
[CmdletBinding()]
param(
    [string]$LocalApplicationData = [Environment]::GetFolderPath('LocalApplicationData'),
    [string]$DesktopDirectory = [Environment]::GetFolderPath('DesktopDirectory')
)

$ErrorActionPreference = 'Stop'
$version = '1.3.1'
if ([Environment]::OSVersion.Platform -ne 'Win32NT' -or ![Environment]::Is64BitOperatingSystem) {
    throw 'Kai requires 64-bit Windows.'
}

$localData = Get-Item -LiteralPath $LocalApplicationData
$desktop = Get-Item -LiteralPath $DesktopDirectory
if (!$localData.PSIsContainer -or !$desktop.PSIsContainer) {
    throw 'The application data and desktop paths must be directories.'
}
$programs = Join-Path $localData.FullName 'Programs'
$target = Join-Path $programs 'Kai'
$shortcut = Join-Path $desktop.FullName 'Kai.lnk'
if (Test-Path -LiteralPath $target) {
    throw "A Kai installation already exists at $target. Use the Kai update archive."
}
if (Test-Path -LiteralPath $shortcut) {
    throw "A Kai shortcut already exists at $shortcut. Move it before running this installer."
}

$source = (Get-Item -LiteralPath (Join-Path $PSScriptRoot 'payload')).FullName
$manifest = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'payload-manifest.json') -Raw | ConvertFrom-Json
if ($manifest.version -ne $version -or !$manifest.files) {
    throw 'The Kai installation manifest is missing or incompatible.'
}
$package = Get-Content -LiteralPath (Join-Path $source 'resources\app\package.json') -Raw | ConvertFrom-Json
if ($package.name -ne 'kai-companion' -or $package.version -ne $version) {
    throw 'The Kai application does not match this installer.'
}

$stamp = [Guid]::NewGuid().ToString('N')
$stage = Join-Path $programs "Kai-stage-$stamp"
$stageShortcut = Join-Path $desktop.FullName "Kai-stage-$stamp.lnk"
$committed = $false

try {
    [IO.Directory]::CreateDirectory($stage) | Out-Null
    $seen = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
    foreach ($entry in $manifest.files) {
        $name = [string]$entry.path
        if ($name -notmatch '^[^:\\]+(?:\\[^:\\]+)*$' -or $name -match '(^|\\)\.{1,2}(\\|$)' -or $entry.hash -notmatch '^[A-Fa-f0-9]{64}$') {
            throw 'The Kai installation manifest contains an invalid entry.'
        }
        $inputFile = [IO.Path]::GetFullPath((Join-Path $source $name))
        $outputFile = [IO.Path]::GetFullPath((Join-Path $stage $name))
        if (!$inputFile.StartsWith($source + '\', [StringComparison]::OrdinalIgnoreCase) -or
            !$outputFile.StartsWith($stage + '\', [StringComparison]::OrdinalIgnoreCase) -or !$seen.Add($outputFile)) {
            throw 'The Kai installation manifest contains an invalid path.'
        }
        [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($outputFile)) | Out-Null
        [IO.File]::Copy($inputFile, $outputFile)
        if ((Get-FileHash -LiteralPath $outputFile -Algorithm SHA256).Hash -ne $entry.hash) {
            throw "Verification failed for $name. Extract a fresh copy of the archive."
        }
    }

    foreach ($required in @('Kai.exe', 'resources\app\electron\main.cjs', 'resources\python\python.exe', 'User-Guide.md')) {
        if (!(Test-Path -LiteralPath (Join-Path $stage $required) -PathType Leaf)) {
            throw "The Kai installation package is missing $required."
        }
    }

    $wsh = New-Object -ComObject WScript.Shell
    $link = $wsh.CreateShortcut($stageShortcut)
    $link.TargetPath = Join-Path $target 'Kai.exe'
    $link.WorkingDirectory = $target
    $link.IconLocation = "$($link.TargetPath),0"
    $link.Description = 'Kai desktop companion'
    $link.Save()

    [IO.Directory]::Move($stage, $target)
    $committed = $true
    [IO.File]::Move($stageShortcut, $shortcut)
} catch {
    if ($committed) {
        [IO.Directory]::Move($target, $stage)
    }
    throw
} finally {
    if (Test-Path -LiteralPath $stageShortcut -PathType Leaf) {
        Remove-Item -LiteralPath $stageShortcut
    }
    if (Test-Path -LiteralPath $stage -PathType Container) {
        $stagingDirectory = Get-Item -LiteralPath $stage
        if ($stagingDirectory.FullName -eq $stage -and $stagingDirectory.Parent.FullName -eq $programs -and
            !($stagingDirectory.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            Remove-Item -LiteralPath $stage -Force -Recurse
        }
    }
}

Write-Output "Kai $version was installed at $target. Open Kai from the desktop shortcut."
