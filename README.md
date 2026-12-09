# Line & Letter

Line & Letter helps with English and Hebrew writing. This repository contains the standalone website and the offline add-in for desktop Microsoft Word on Windows.

## Website

Download [the standalone website](docs/index.html) and open it in a browser. It includes spelling and writing review, Hebrew niqqud, rhyme search, and rhythm tools. The `docs/` folder also contains the site ready for static hosting.

To rebuild after editing `website/src/`, run `node website/build.cjs` from the repository root.

## Word add-in

Download [the Windows installer](word-addin/downloads/Install%20Line%20and%20Letter.bat). Close Word, run the installer, and reopen Word. The **Line & Letter** ribbon includes Review, Niqqud, Auto Niqqud, Rhyme, and Rhythm. Right-click a Hebrew word to see its niqqud options.

The add-in uses local files and the Microsoft Edge WebView2 Runtime. It requires no web server or administrator setup. The [ZIP package](word-addin/downloads/Line%20and%20Letter%20for%20Word.zip) includes an uninstaller. See the [installation guide](word-addin/installer/README.txt) for details.

To rebuild the installer on Windows, run:

```powershell
node website/build.cjs
powershell -NoProfile -ExecutionPolicy Bypass -File word-addin/build.ps1
```

The first Word build downloads the pinned Microsoft WebView2 SDK. The optional Phonikud model is available from the app or add-in and can be loaded from an existing ONNX file.

[Third-party notices and data attribution](THIRD-PARTY-NOTICES.txt)
