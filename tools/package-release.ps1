$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$dist = Join-Path $root 'dist'
$version = '0.16.24'
$zipPath = Join-Path $dist "핸버스 횡스크롤 $version 배포.zip"
$stage = Join-Path $env:TEMP ("hvs-release-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $stage | Out-Null
try {
    $scriptFile = Join-Path $dist 'HentaiVerse-Side-Scroll.user.js'
    $scriptCopy = Join-Path $stage '핸버스 횡스크롤 - HentaiVerse-Side-Scroll.user.js'
    $guideFile = Join-Path $dist '기능 및 사용법.txt'
    $guideCopy = Join-Path $stage '기능 및 사용법.txt'
    [IO.File]::Copy($scriptFile, $scriptCopy)
    [IO.File]::Copy($guideFile, $guideCopy)
    if (Test-Path -LiteralPath $zipPath) { Remove-Item -LiteralPath $zipPath -Force }
    Add-Type -AssemblyName System.IO.Compression
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $archive = [IO.Compression.ZipFile]::Open($zipPath, [IO.Compression.ZipArchiveMode]::Create)
    try {
        [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, (Join-Path $stage '핸버스 횡스크롤 - HentaiVerse-Side-Scroll.user.js'), '핸버스 횡스크롤 - HentaiVerse-Side-Scroll.user.js', [IO.Compression.CompressionLevel]::Optimal) | Out-Null
        [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, (Join-Path $stage '기능 및 사용법.txt'), '기능 및 사용법.txt', [IO.Compression.CompressionLevel]::Optimal) | Out-Null
    } finally { $archive.Dispose() }
} finally {
    Remove-Item -LiteralPath $stage -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Output "Zip: $zipPath"
