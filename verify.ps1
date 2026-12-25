$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
function Test-KaiStep([string]$script){
  node $script
  if ($LASTEXITCODE -ne 0){throw "Failed $script"}
}
node --test app/tests/*.test.cjs > node-results.txt
Get-Content node-results.txt -Tail 11
if ($LASTEXITCODE -ne 0){throw "Node tests failed"}
runtime/resources/python/python.exe -B app/tests/test_backend.py
if ($LASTEXITCODE -ne 0){throw "Python tests failed"}
Test-KaiStep 'smoke.cjs'
Test-KaiStep 'actions-ui.cjs'
Test-KaiStep 'cloud-ui.cjs'
Test-KaiStep 'sensor-ui.cjs'
./real.ps1
if ($LASTEXITCODE -ne 0){throw "Live test failed"}
