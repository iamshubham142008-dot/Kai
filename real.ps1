$ErrorActionPreference="Stop"
Set-Location $PSScriptRoot
$found=Get-Process -Name ollama -ErrorAction SilentlyContinue
if(!$found){
$env:OLLAMA_HOST="127.0.0.1:11434"
$proc=Start-Process -WindowStyle Hidden -FilePath "$env:LOCALAPPDATA\Programs\Ollama\ollama.exe" -ArgumentList "serve" -PassThru -RedirectStandardOutput "$PWD\localout.txt" -RedirectStandardError "$PWD\localerr.txt"
Start-Sleep -Seconds 2
}
try {node real.cjs; $result=$LASTEXITCODE} finally {if($proc -and !$proc.HasExited){Stop-Process -InputObject $proc}}
exit $result
