#requires -Version 7.0
$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    $options = @(
        '-m PyInstaller --onedir --windowed --noconfirm --clean'
        '--collect-submodules phonenumbers.data'
        '--name AddressGenerator --icon assets/app.ico --add-data "static;static"'
        '--hidden-import uvicorn.logging --hidden-import uvicorn.loops.auto'
        '--hidden-import uvicorn.protocols.http.auto --hidden-import uvicorn.protocols.websockets.auto'
        '--hidden-import uvicorn.lifespan.on launcher.py'
    )
    New-Item -ItemType Directory -Force build | Out-Null
    $build = Start-Process .\.venv\Scripts\python.exe -ArgumentList $options -WorkingDirectory $PSScriptRoot `
        -WindowStyle Hidden -Wait -PassThru -RedirectStandardError "$PSScriptRoot\build\pyinstaller.log"
    if ($build.ExitCode -ne 0) { throw "PyInstaller failed ($($build.ExitCode)). See build\pyinstaller.log" }
    Get-Item dist\AddressGenerator\AddressGenerator.exe
}
finally {
    Pop-Location
}
