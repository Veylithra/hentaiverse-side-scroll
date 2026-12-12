$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$dist = Join-Path $root 'dist'
$version = '0.16.48'
$zipPath = Join-Path $dist "핸버스 횡스크롤 $version 배포.zip"
$stage = Join-Path $env:TEMP ("hvs-release-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $stage | Out-Null
try {
    $scriptFiles = @(
        @{ Source = 'HentaiVerse-Side-Scroll.user.js'; Name = '핸버스 횡스크롤 - HentaiVerse-Side-Scroll.user.js' },
        @{ Source = 'HentaiVerse-Side-Scroll.en.user.js'; Name = '핸버스 횡스크롤 - HentaiVerse-Side-Scroll.en.user.js' },
        @{ Source = 'HentaiVerse-Side-Scroll.ja.user.js'; Name = '핸버스 횡스크롤 - HentaiVerse-Side-Scroll.ja.user.js' },
        @{ Source = 'HentaiVerse-Side-Scroll.zh-CN.user.js'; Name = '핸버스 횡스크롤 - HentaiVerse-Side-Scroll.zh-CN.user.js' },
        @{ Source = 'HentaiVerse-Side-Scroll.zh-TW.user.js'; Name = '핸버스 횡스크롤 - HentaiVerse-Side-Scroll.zh-TW.user.js' }
    )
    $guideFile = Join-Path $dist '기능 및 사용법.txt'
    $guideCopy = Join-Path $stage '기능 및 사용법.txt'
    foreach ($item in $scriptFiles) { [IO.File]::Copy((Join-Path $dist $item.Source), (Join-Path $stage $item.Name)) }
    [IO.File]::Copy($guideFile, $guideCopy)
    $iconPath = 'C:\Users\ansgy\OneDrive\Desktop\핸버스 관련\이미지\hentaiverse.png'
    $iconEntry = '0.' + (Get-Random -Minimum 10000000 -Maximum 100000000).ToString() + '.png'
    if (Test-Path -LiteralPath $zipPath) { Remove-Item -LiteralPath $zipPath -Force }
    Add-Type -AssemblyName System.IO.Compression
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $archive = [IO.Compression.ZipFile]::Open($zipPath, [IO.Compression.ZipArchiveMode]::Create)
    try {
        if (Test-Path -LiteralPath $iconPath) { [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $iconPath, $iconEntry, [IO.Compression.CompressionLevel]::Optimal) | Out-Null }
        foreach ($item in $scriptFiles) { [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, (Join-Path $stage $item.Name), $item.Name, [IO.Compression.CompressionLevel]::Optimal) | Out-Null }
        [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, (Join-Path $stage '기능 및 사용법.txt'), '기능 및 사용법.txt', [IO.Compression.CompressionLevel]::Optimal) | Out-Null
    } finally { $archive.Dispose() }
} finally {
    Remove-Item -LiteralPath $stage -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Output "Zip: $zipPath"
