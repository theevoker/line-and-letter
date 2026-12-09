param([string]$SdkArchive)
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$stage = Join-Path $root '.build'
$sdk = Join-Path $stage 'sdk'
$package = Join-Path $stage 'package'
$downloads = Join-Path $root 'downloads'
New-Item -ItemType Directory -Force $stage,$package,$downloads | Out-Null

if (-not $SdkArchive) {
  $SdkArchive = Join-Path $stage 'webview2.zip'
  if (-not (Test-Path -LiteralPath $SdkArchive)) {
    Invoke-WebRequest -UseBasicParsing -Uri 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.3351.48/microsoft.web.webview2.1.0.3351.48.nupkg' -OutFile $SdkArchive
  }
}
if ((Get-FileHash -LiteralPath $SdkArchive -Algorithm SHA256).Hash -ne 'AD98E9D951361E62B6EDC137273EC1787242C5C28539C1A101F98A1E07D060F9') {
  throw 'Unexpected Microsoft WebView2 SDK checksum.'
}
Expand-Archive -LiteralPath $SdkArchive -DestinationPath $sdk -Force
Copy-Item (Join-Path $root 'installer/*') $package -Force
Copy-Item -LiteralPath (Join-Path $root 'src/Ribbon.xml') -Destination $package -Force
Copy-Item -LiteralPath (Join-Path $root 'src/web') -Destination $package -Recurse -Force
Copy-Item (Join-Path $sdk 'lib/net462/Microsoft.Web.WebView2.Core.dll'),(Join-Path $sdk 'lib/net462/Microsoft.Web.WebView2.WinForms.dll') $package -Force
Copy-Item -LiteralPath (Join-Path $sdk 'LICENSE.txt') -Destination (Join-Path $package 'WebView2 LICENSE.txt') -Force
Copy-Item -LiteralPath (Join-Path $sdk 'NOTICE.txt') -Destination (Join-Path $package 'WebView2 NOTICE.txt') -Force
foreach ($arch in 'x86','x64','arm64') {
  $loader = Join-Path $package $arch
  New-Item -ItemType Directory -Force $loader | Out-Null
  Copy-Item -LiteralPath (Join-Path $sdk "build/native/$arch/WebView2Loader.dll") -Destination $loader -Force
}

node (Join-Path $root 'build-data.cjs') (Join-Path $package 'web')
if ($LASTEXITCODE) { throw 'Word add-in data generation failed.' }
$csc = Join-Path $env:WINDIR 'Microsoft.NET/Framework/v4.0.30319/csc.exe'
Push-Location $root
try {
  & $csc /nologo /codepage:65001 /target:library /out:.build\package\LineLetter.dll /reference:System.Web.Extensions.dll /reference:Microsoft.CSharp.dll /reference:.build\package\Microsoft.Web.WebView2.Core.dll /reference:.build\package\Microsoft.Web.WebView2.WinForms.dll src\AddIn.cs
  if ($LASTEXITCODE) { throw 'Word add-in compilation failed.' }
} finally { Pop-Location }
Compress-Archive -Path (Join-Path $package '*') -DestinationPath (Join-Path $downloads 'Line and Letter for Word.zip') -Force
node (Join-Path $root 'package.cjs')
if ($LASTEXITCODE) { throw 'Installer packaging failed.' }
