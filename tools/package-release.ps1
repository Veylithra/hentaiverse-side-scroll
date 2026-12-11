$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$dist = Join-Path $root 'dist'
$version = '0.16.16'
$zipPath = Join-Path $dist "핸버스 횡스크롤 $version 배포.zip"
$stage = Join-Path $env:TEMP ("hvs-release-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $stage | Out-Null
try {
    Copy-Item (Join-Path $dist 'HentaiVerse-Side-Scroll.user.js') (Join-Path $stage '핸버스 횡스크롤 - HentaiVerse-Side-Scroll.user.js')
    Copy-Item (Join-Path $dist '기능 및 사용법.txt') $stage
    if (Test-Path -LiteralPath $zipPath) { Remove-Item -LiteralPath $zipPath -Force }
    Compress-Archive -Path (Join-Path $stage '*') -DestinationPath $zipPath -CompressionLevel Optimal
} finally {
    Remove-Item -LiteralPath $stage -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Output "Zip: $zipPath"
