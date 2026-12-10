$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$dist = Join-Path $root 'dist'
$version = '0.16.13'
$programName = -join [char[]]@(0xD578,0xBC84,0xC2A4,0x20,0xD6A1,0xC2A4,0xD06C,0xB864)
$guideName = -join [char[]]@(0xAE30,0xB2A5,0x20,0xBC0F,0x20,0xC0AC,0xC6A9,0xBC95,0x2E,0x74,0x78,0x74)
$releaseLabel = -join [char[]]@(0xBC30,0xD3EC)
$zipPath = Join-Path $dist "$programName $version $releaseLabel.zip"
$stage = Join-Path $env:TEMP ("hvs-release-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $stage | Out-Null
try {
    $scriptSource = Join-Path $dist 'HentaiVerse-Side-Scroll.user.js'
    $scriptDestination = Join-Path $stage "$programName - HentaiVerse-Side-Scroll.user.js"
    Copy-Item -LiteralPath $scriptSource -Destination $scriptDestination
    Copy-Item -LiteralPath (Join-Path $dist $guideName) -Destination $stage
    if (Test-Path -LiteralPath $zipPath) { Remove-Item -LiteralPath $zipPath -Force }
    Compress-Archive -Path (Join-Path $stage '*') -DestinationPath $zipPath -CompressionLevel Optimal
} finally {
    Remove-Item -LiteralPath $stage -Recurse -Force -ErrorAction SilentlyContinue
}
Write-Output "Zip: $zipPath"
