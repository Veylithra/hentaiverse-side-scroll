$ErrorActionPreference = 'Stop'
# Use the common validated packager: all locales, Korean guide and MIT license.
python (Join-Path $PSScriptRoot 'package-release.py')
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
