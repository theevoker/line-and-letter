'use strict';
const fs = require('node:fs');
const path = require('node:path');
const release = path.join(__dirname,'downloads');
const archive = fs.readFileSync(path.join(release,'Line and Letter for Word.zip'));
const prologue = [
  '@echo off',
  'setlocal',
  'set "LL_SETUP_SOURCE=%~f0"',
  'powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference=\'Stop\'; $setup=[IO.File]::ReadAllText($env:LL_SETUP_SOURCE); $marker=[regex]::Match($setup,\'(?m)^::LINELETTER-PAYLOAD\\r?$\'); if(-not $marker.Success){throw \'Installer archive is missing\'}; $directory=Join-Path ([IO.Path]::GetTempPath()) (\'LineLetterSetup-\'+[guid]::NewGuid()); New-Item -ItemType Directory -Path $directory | Out-Null; try { $zip=Join-Path $directory \'setup.zip\'; [IO.File]::WriteAllBytes($zip,[Convert]::FromBase64String($setup.Substring($marker.Index+$marker.Length))); Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::ExtractToDirectory($zip,$directory); $p=Start-Process -FilePath (Join-Path $PSHOME \'powershell.exe\') -ArgumentList (\'-NoProfile -ExecutionPolicy Bypass -File \'+[char]34+(Join-Path $directory \'Install-LineAndLetter.ps1\')+[char]34) -Wait -PassThru -NoNewWindow; exit $p.ExitCode } finally { $actual=(Resolve-Path -LiteralPath $directory).Path; if($actual -eq $directory -and [IO.Path]::GetFileName($actual) -like \'LineLetterSetup-*\'){Remove-Item -LiteralPath $actual -Recurse} }"',
  'set "LL_SETUP_EXIT=%ERRORLEVEL%"',
  'if not "%LL_SETUP_EXIT%"=="0" pause',
  'exit /b %LL_SETUP_EXIT%',
  '::LINELETTER-PAYLOAD'
];
const base64 = archive.toString('base64').match(/.{1,120}/g);
fs.writeFileSync(path.join(release,'Install Line and Letter.bat'),prologue.concat(base64).join('\r\n')+'\r\n');
