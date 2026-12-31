$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted') { throw 'Use the hosted Windows runner' }

# Generate the app's own pixel house. No bundled game assets.
Add-Type -AssemblyName System.Drawing
$image = [Drawing.Bitmap]::new(64,64)
$canvas = [Drawing.Graphics]::FromImage($image)
function Paint-Rect($hex,$x,$y,$width,$height) {
  $brush = [Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml($hex))
  $canvas.FillRectangle($brush,$x,$y,$width,$height)
  $brush.Dispose()
}
$canvas.Clear([Drawing.ColorTranslator]::FromHtml('#302688'))
Paint-Rect '#FFF8E8' 14 31 36 21
Paint-Rect '#302688' 27 37 10 15
for ($i=0; $i -lt 6; $i++) { Paint-Rect '#FFCC65' (28-4*$i) (8+4*$i) (8+8*$i) 4 }
Paint-Rect '#7EE4BE' 7 52 50 4
$handle = [Drawing.Icon]::FromHandle($image.GetHicon())
$file = [IO.File]::Create((Join-Path $PWD 'house.ico'))
$handle.Save($file)
$file.Dispose()
$canvas.Dispose()
$image.Dispose()

dotnet build TangWong.csproj --configuration Release
if ($LASTEXITCODE) { throw 'Build failed' }
$compiler = Join-Path ${env:ProgramFiles(x86)} 'Inno Setup 6\ISCC.exe'
# The hosted runner has it. Without, take the same version rather than whatever is newest that day.
if (!(Test-Path $compiler)) { choco install innosetup --version 6.7.1 --yes --no-progress }
& $compiler Setup.iss
if ($LASTEXITCODE) { throw 'Setup build failed' }
$setup = Resolve-Path release\TangWong-Setup.exe
function Run-Checked($exe, $arguments) {
  $proc = Start-Process -FilePath $exe -ArgumentList $arguments -PassThru
  if (!$proc.WaitForExit(150000)) { $proc.Kill(); throw 'Timed out' }
  if ($proc.ExitCode -ne 0) { throw "Exit code $($proc.ExitCode)" }
}
$dir = Join-Path $env:RUNNER_TEMP 'TW-installed'
Run-Checked $setup "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /DIR=""$dir"""
$installed = Join-Path $dir 'TangWong.exe'
if ((Get-FileHash $installed).Hash -ne (Get-FileHash 'bin\Release\net48\TangWong.exe').Hash) { throw 'App mismatch' }
if (!(Test-Path 'HKCU:\Software\Classes\dev.biggo-analytics.tangwong\shell\open\command')) { throw 'Missing callback registration' }
Run-Checked $installed '--check-webview'
Write-Host 'Installed WebView2 passed navigation, activation, privacy, house links and capture restrictions with audio muted.'
Run-Checked (Join-Path $dir 'unins000.exe') '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART'
if (Test-Path $installed) { throw 'Uninstall failed' }
$hash = (Get-FileHash $setup -Algorithm SHA256).Hash.ToLowerInvariant()
"$hash  TangWong-Setup.exe`n" | Set-Content release\TangWong-Setup.exe.sha256 -Encoding ascii -NoNewline
Write-Host $hash
