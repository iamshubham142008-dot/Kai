$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Devices.Geolocation.Geolocator, Windows.Devices.Geolocation, ContentType = WindowsRuntime]
$null = [Windows.Devices.Geolocation.Geoposition, Windows.Devices.Geolocation, ContentType = WindowsRuntime]
$null = [Windows.Devices.Geolocation.GeolocationAccessStatus, Windows.Devices.Geolocation, ContentType = WindowsRuntime]

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]
function Await-Op($op, [Type]$resultType, [int]$timeoutMs = 8000) {
  $netTask = $asTaskGeneric.MakeGenericMethod($resultType).Invoke($null, @($op))
  if (!$netTask.Wait($timeoutMs)) { throw "Location lookup timed out." }
  return $netTask.Result
}

try {
  $access = Await-Op ([Windows.Devices.Geolocation.Geolocator]::RequestAccessAsync()) ([Windows.Devices.Geolocation.GeolocationAccessStatus]) 5000
  if ($access -ne [Windows.Devices.Geolocation.GeolocationAccessStatus]::Allowed) {
    @{ ok = $false; denied = $true; error = "Windows Location access is disabled in System Settings." } | ConvertTo-Json -Compress
    exit 0
  }
  $locator = New-Object Windows.Devices.Geolocation.Geolocator
  $locator.DesiredAccuracyInMeters = [uint32]1000
  $pos = Await-Op ($locator.GetGeopositionAsync()) ([Windows.Devices.Geolocation.Geoposition]) 8000
  @{
    ok = $true
    source = 'windows'
    lat = [Math]::Round($pos.Coordinate.Point.Position.Latitude, 4)
    lon = [Math]::Round($pos.Coordinate.Point.Position.Longitude, 4)
  } | ConvertTo-Json -Compress
} catch {
  @{ ok = $false; error = $_.Exception.Message } | ConvertTo-Json -Compress
}
