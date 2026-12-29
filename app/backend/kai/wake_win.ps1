param(
  [Parameter(Mandatory = $true)][string]$WavPath,
  [Parameter(Mandatory = $true)][string]$WakeWord
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Speech

try {
  $word = $WakeWord.Trim().ToLower()
  if (!$word -or $word.Length -gt 24) {
    @{ ok = $true; matched = $false; confidence = 0 } | ConvertTo-Json -Compress
    exit 0
  }
  $choices = New-Object System.Speech.Recognition.Choices
  $phrases = @($word, "hey $word", "hi $word", "ok $word", "okay $word")
  foreach ($p in $phrases) { $choices.Add($p) }
  $gbExact = New-Object System.Speech.Recognition.GrammarBuilder
  $gbExact.Append($choices)
  $grammarExact = New-Object System.Speech.Recognition.Grammar($gbExact)
  $grammarExact.Name = 'KaiWakeExact'
  $grammarExact.Priority = 0

  $gbPrefix = New-Object System.Speech.Recognition.GrammarBuilder
  $gbPrefix.Append($choices)
  $gbPrefix.AppendDictation()
  $grammarPrefix = New-Object System.Speech.Recognition.Grammar($gbPrefix)
  $grammarPrefix.Name = 'KaiWakePrefix'
  $grammarPrefix.Priority = 0

  # Competing general dictation grammar prevents forcing unrelated speech onto the wake phrase.
  $grammarReject = New-Object System.Speech.Recognition.DictationGrammar
  $grammarReject.Name = 'KaiReject'
  $grammarReject.Weight = 0.6
  $grammarReject.Priority = 0

  $engine = New-Object System.Speech.Recognition.SpeechRecognitionEngine
  try {
    $engine.LoadGrammar($grammarExact)
    $engine.LoadGrammar($grammarPrefix)
    $engine.LoadGrammar($grammarReject)
    $engine.SetInputToWaveFile($WavPath)
    $res = $engine.Recognize()
    if ($null -ne $res -and $res.Grammar.Name -ne 'KaiReject') {
      $isPrefix = $res.Grammar.Name -eq 'KaiWakePrefix'
      $matchedConf = [double]$res.Confidence
      $hasTrailing = $false
      if ($isPrefix -and $res.Words -and $res.Words.Count -gt 0) {
        $first = $res.Words[0].Text.ToLower()
        $wakeCount = if ($first -in @('hey','hi','ok','okay')) { 2 } else { 1 }
        $hasTrailing = $res.Words.Count -gt $wakeCount
        $minWakeConf = 1.0
        $n = [Math]::Min($wakeCount, $res.Words.Count)
        for ($i = 0; $i -lt $n; $i++) {
          $wc = [double]$res.Words[$i].Confidence
          if ($wc -lt $minWakeConf) { $minWakeConf = $wc }
        }
        $matchedConf = $minWakeConf
      }
      if ($matchedConf -ge 0.48) {
        @{ ok = $true; matched = $true; phrase = $res.Text; confidence = [Math]::Round($matchedConf, 3); hasTrailing = $hasTrailing; grammar = $res.Grammar.Name } | ConvertTo-Json -Compress
      } else {
        @{ ok = $true; matched = $false; confidence = [Math]::Round($matchedConf, 3); phrase = $res.Text; grammar = $res.Grammar.Name } | ConvertTo-Json -Compress
      }
    } else {
      $conf = if ($res) { [Math]::Round($res.Confidence, 3) } else { 0 }
      $txt = if ($res) { $res.Text } else { '' }
      @{ ok = $true; matched = $false; confidence = $conf; rejected = $txt } | ConvertTo-Json -Compress
    }
  } finally {
    $engine.Dispose()
  }
} catch {
  @{ ok = $false; matched = $false; error = $_.Exception.Message } | ConvertTo-Json -Compress
}
