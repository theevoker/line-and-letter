param([switch]$Remove, [switch]$ValidateOnly)
$ErrorActionPreference = 'Stop'
$local = [IO.Path]::GetFullPath($env:LOCALAPPDATA)
$target = [IO.Path]::GetFullPath((Join-Path $local 'LineAndLetterOffline'))
if ([IO.Path]::GetDirectoryName($target) -ne $local) { throw 'Unexpected installation path.' }
$progId = 'LineLetter.WordOffline'
$clsid = '{765B3DEC-93F0-470E-996E-699856050B54}'
$officeKey = "Software\Microsoft\Office\Word\Addins\$progId"
$classKey = "Software\Classes\CLSID\$clsid"
$progKey = "Software\Classes\$progId"
$paneProgId = 'LineLetter.WritingPane'
$paneClsid = '{A3B20E13-0BC8-4F38-8462-1BEDD9406B78}'
$paneClassKey = "Software\Classes\CLSID\$paneClsid"
$paneProgKey = "Software\Classes\$paneProgId"
$files = @('LineLetter.dll','Ribbon.xml','Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll',
           'x86\WebView2Loader.dll','x64\WebView2Loader.dll','arm64\WebView2Loader.dll',
           'web\pane.html','web\pane.css','web\pane.js','web\engine.js','web\phonikud.js','web\data.js',
           'Install-LineAndLetter.ps1','Uninstall Line and Letter.bat','README.txt','Third-party notices.txt',
           'WebView2 LICENSE.txt','WebView2 NOTICE.txt')

function Write-RegistryKey($base, [string]$path, [hashtable]$values) {
  $key = $base.CreateSubKey($path)
  try {
    foreach ($name in $values.Keys) {
      $key.SetValue($name, $values[$name])
    }
  } finally { $key.Dispose() }
}

function Register-ComClass($base, $classKey, $progKey, $progId, $clsid, $typeName) {
  $classRegistration = $registration + @{ Class=$typeName }
  Write-RegistryKey $base $classKey @{ ''=$typeName }
  Write-RegistryKey $base "$classKey\ProgId" @{ ''=$progId }
  Write-RegistryKey $base "$classKey\InprocServer32" ($classRegistration + @{ ''='mscoree.dll'; ThreadingModel='Both' })
  Write-RegistryKey $base "$classKey\InprocServer32\$($assemblyName.Version)" $classRegistration
  Write-RegistryKey $base $progKey @{ ''=$typeName }
  Write-RegistryKey $base "$progKey\CLSID" @{ ''=$clsid }
}

try {
  if (-not $Remove) {
    foreach ($file in $files) {
      if (-not (Test-Path -LiteralPath (Join-Path $PSScriptRoot $file) -PathType Leaf)) { throw "Missing package file: $file" }
    }
  }
  if ($ValidateOnly) { Write-Host 'Package files are present.'; exit 0 }
  if (Get-Process -Name WINWORD -ErrorAction SilentlyContinue) { throw 'Save your work and close Microsoft Word, then run the installer again.' }

  if (-not $Remove) {
    New-Item -ItemType Directory -Force -Path $target | Out-Null
    foreach ($file in $files) {
      $source = Join-Path $PSScriptRoot $file
      $destination = Join-Path $target $file
      if ([IO.Path]::GetFullPath($source) -eq [IO.Path]::GetFullPath($destination)) { continue }
      New-Item -ItemType Directory -Force -Path ([IO.Path]::GetDirectoryName($destination)) | Out-Null
      Copy-Item -LiteralPath $source -Destination $destination -Force
    }
    $assemblyPath = Join-Path $target 'LineLetter.dll'
    $assemblyName = [Reflection.AssemblyName]::GetAssemblyName($assemblyPath)
    $registration = @{
      Assembly=$assemblyName.FullName; RuntimeVersion='v4.0.30319'
      CodeBase=([uri]::new($assemblyPath)).AbsoluteUri
    }
  }

  $views = @([Microsoft.Win32.RegistryView]::Registry32)
  if ([Environment]::Is64BitOperatingSystem) { $views += [Microsoft.Win32.RegistryView]::Registry64 }
  foreach ($view in $views) {
    $base = [Microsoft.Win32.RegistryKey]::OpenBaseKey([Microsoft.Win32.RegistryHive]::CurrentUser, $view)
    try {
      if ($Remove) {
        foreach ($key in @($officeKey,$progKey,$classKey,$paneProgKey,$paneClassKey)) { $base.DeleteSubKeyTree($key, $false) }
      } else {
        Register-ComClass $base $classKey $progKey $progId $clsid 'LineLetter.AddIn'
        Register-ComClass $base $paneClassKey $paneProgKey $paneProgId $paneClsid 'LineLetter.WritingPane'
        Write-RegistryKey $base "$paneClassKey\Control" @{}
        Write-RegistryKey $base $officeKey @{ FriendlyName='Line & Letter'; Description='Offline writing tools'; LoadBehavior=3 }
      }
    } finally { $base.Dispose() }
  }

  if ($Remove) {
    if (Test-Path -LiteralPath $target) {
      if ((Resolve-Path -LiteralPath $target).Path -ne $target -or
          ((Get-Item -LiteralPath $target).Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Unexpected uninstall location.' }
      Set-Location -LiteralPath $local
      Remove-Item -LiteralPath $target -Recurse -Force
    }
    Write-Host 'Line & Letter was removed.'
  } else {
    Write-Host 'Installed for this Windows account. Open desktop Word and look for the Line & Letter ribbon tab.'
  }
} catch {
  Write-Host $_.Exception.Message -ForegroundColor Red
  exit 1
}
