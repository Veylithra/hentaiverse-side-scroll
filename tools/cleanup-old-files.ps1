# 최신 버전과 관계없는 파일을 휴지통으로 보냅니다(완전 삭제 아님, 휴지통에서 되살릴 수 있음).
$ErrorActionPreference = 'Continue'
Add-Type -AssemblyName Microsoft.VisualBasic
$root = Split-Path -Parent $PSScriptRoot
$latest = '0.15.27'
$m = Select-String -LiteralPath (Join-Path $PSScriptRoot 'package-release.ps1') -Pattern '^\$version\s*=\s*''([^'']+)''' | Select-Object -First 1
if ($m) { $latest = $m.Matches[0].Groups[1].Value }
Write-Output "남길 버전: $latest"
function Trash($p) {
  if (Test-Path -LiteralPath $p -PathType Container) {
    [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory($p, 'OnlyErrorDialogs', 'SendToRecycleBin'); Write-Output "폴더 정리: $p"
  } elseif (Test-Path -LiteralPath $p) {
    [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($p, 'OnlyErrorDialogs', 'SendToRecycleBin'); Write-Output "파일 정리: $p"
  }
}
$dist = Join-Path $root 'dist'
# 1) 예전 배포 zip (최신 버전 zip만 남김)
Get-ChildItem -LiteralPath $dist -Filter '*배포.zip' -File | Where-Object { $_.Name -ne "핸버스 횡스크롤 $latest 배포.zip" } | ForEach-Object { Trash $_.FullName }
# 2) dist 안의 음성 wav와 그 폴더들
Get-ChildItem -LiteralPath $dist -Recurse -Filter '*.wav' -File | ForEach-Object { Trash $_.FullName }
Get-ChildItem -LiteralPath $dist -Directory | Where-Object { -not (Get-ChildItem -LiteralPath $_.FullName -Recurse -File) } | ForEach-Object { Trash $_.FullName }
# 3) 서브컬처 예전 백업·예전 300x480 프레임·예전 정리 스크립트
Trash (Join-Path $root 'assets\characters\packs\subculture-0.15.17.backup.json')
Trash (Join-Path $root 'assets\characters\packs\subculture-0.15.18.backup.json')
Trash (Join-Path $root 'assets\characters\generated-subculture')
Trash (Join-Path $root 'tools\normalize_subculture.py')
# 4) 효과음: 같은 이름의 .ogg가 있으면 예전 .wav는 정리(ogg가 훨씬 가벼움)
$snd = Join-Path $root 'assets\sounds'
if (Test-Path -LiteralPath $snd) { Get-ChildItem -LiteralPath $snd -Recurse -Filter '*.wav' -File | Where-Object { Test-Path -LiteralPath ([IO.Path]::ChangeExtension($_.FullName, '.ogg')) } | ForEach-Object { Trash $_.FullName } }
Write-Output ''
Write-Output '정리 끝. 이 창은 아무 키나 누르면 닫혀요.'
