param(
  [Parameter(Mandatory = $true)][string]$PdfPath,
  [int]$MaxPages = 25,
  [int]$RenderWidth = 1800
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Data.Pdf.PdfDocument, Windows.Data.Pdf, ContentType = WindowsRuntime]
$null = [Windows.Data.Pdf.PdfPageRenderOptions, Windows.Data.Pdf, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType = WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine, Windows.Media.Ocr, ContentType = WindowsRuntime]
$null = [Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime]

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]
$asTaskAction = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction'
})[0]

function Await-Op($op, [Type]$resultType) {
  $netTask = $asTaskGeneric.MakeGenericMethod($resultType).Invoke($null, @($op))
  $netTask.Wait() | Out-Null
  return $netTask.Result
}
function Await-Action($act) {
  $netTask = $asTaskAction.Invoke($null, @($act))
  $netTask.Wait() | Out-Null
}

try {
  $resolved = [IO.Path]::GetFullPath($PdfPath)
  if (!(Test-Path -LiteralPath $resolved -PathType Leaf)) {
    throw "PDF file not found."
  }
  $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
  if ($null -eq $engine) {
    $lang = New-Object Windows.Globalization.Language('en-US')
    $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($lang)
  }
  if ($null -eq $engine) {
    throw "No Windows OCR language pack installed."
  }

  $file = Await-Op ([Windows.Storage.StorageFile]::GetFileFromPathAsync($resolved)) ([Windows.Storage.StorageFile])
  $pdf = Await-Op ([Windows.Data.Pdf.PdfDocument]::LoadFromFileAsync($file)) ([Windows.Data.Pdf.PdfDocument])
  $total = [int]$pdf.PageCount
  $limit = [Math]::Min($total, [Math]::Max(1, $MaxPages))
  $pages = @()

  for ($i = 0; $i -lt $limit; $i++) {
    $page = $pdf.GetPage([uint32]$i)
    $stream = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
    try {
      $opts = New-Object Windows.Data.Pdf.PdfPageRenderOptions
      $w = [Math]::Max(1, [int]$page.Size.Width)
      $opts.DestinationWidth = [uint32]([Math]::Min(2200, [Math]::Max($w * 2, $RenderWidth)))
      Await-Action ($page.RenderToStreamAsync($stream, $opts))
      $decoder = Await-Op ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
      $bitmap = Await-Op ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
      try {
        $ocrResult = Await-Op ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
        $lines = @()
        foreach ($ln in $ocrResult.Lines) {
          if ($ln.Text) { $lines += $ln.Text }
        }
        $text = ($lines -join "`n").Trim()
        if ($text) {
          $pages += @{ page = ($i + 1); text = $text }
        }
      } finally {
        $bitmap.Dispose()
      }
    } finally {
      $stream.Dispose()
      $page.Dispose()
    }
  }

  @{
    ok = $true
    engine = 'winrt-ocr'
    lang = $engine.RecognizerLanguage.LanguageTag
    totalPages = $total
    scannedPages = $limit
    pages = $pages
  } | ConvertTo-Json -Depth 4 -Compress
} catch {
  @{
    ok = $false
    error = $_.Exception.Message
  } | ConvertTo-Json -Depth 3 -Compress
  exit 1
}
