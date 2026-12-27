[Setup]
AppId=dev.biggoanalytics.tangwong
AppName=TangWong
AppVersion=0.1.0
AppPublisher=BIGGO ANALYTICS COMPANY LIMITED
AppPublisherURL=https://tangwong.biggo-analytics.dev/
DefaultDirName={localappdata}\Programs\TangWong
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
DisableProgramGroupPage=yes
OutputBaseFilename=TangWong-Setup
OutputDir=release
SetupIconFile=house.ico
UninstallDisplayIcon={app}\TangWong.exe
Compression=lzma2
SolidCompression=yes
MinVersion=10.0.19041

[Files]
Source: "bin\Release\net48\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs; Excludes: "*.pdb,*.xml"

[Icons]
Name: "{userprograms}\TangWong"; Filename: "{app}\TangWong.exe"

[Registry]
Root: HKCU; Subkey: "Software\Classes\dev.biggo-analytics.tangwong"; ValueType: string; ValueData: "URL:TangWong login"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\dev.biggo-analytics.tangwong"; ValueType: string; ValueName: "URL Protocol"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\dev.biggo-analytics.tangwong\shell\open\command"; ValueType: string; ValueData: """{app}\TangWong.exe"" ""%1"""
