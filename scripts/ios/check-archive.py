"""Validate an iOS archive on a hosted runner without exporting or distributing it."""
import plistlib
from pathlib import Path
import subprocess
import sys


def require(ok, reason):
    if not ok:
        raise SystemExit(reason)


archive = Path(sys.argv[1])
app = archive / 'Products/Applications/TangWong.app'
info = plistlib.loads((app / 'Info.plist').read_bytes())
metadata = plistlib.loads((archive / 'Info.plist').read_bytes())['ApplicationProperties']
bundle = 'dev.biggo-analytics.tangwong'
require(info['CFBundleIdentifier'] == metadata['CFBundleIdentifier'] == bundle, 'Wrong application ID')
require(info['CFBundlePackageType'] == 'APPL' and info['CFBundleExecutable'] == 'TangWong', 'Wrong product')
require(info['TangWongHost'] == 'tangwong.biggo-analytics.dev', 'Unexpected release host')
require(info['CFBundleSupportedPlatforms'] == ['iPhoneOS'], 'Expected the iPhone device target')
require(info['UIDeviceFamily'] == [1], 'Expected an iPhone app')
require(int(info['DTSDKName'].removeprefix('iphoneos').split('.')[0]) >= 26, 'Old iOS SDK')
require(info['MinimumOSVersion'] == '16.4', 'Deployment target changed')
require((app / 'Assets.car').is_file() and info.get('CFBundleIcons'), 'Missing application icon')
require(not (app / 'LocalProbe.html').exists(), 'Debug resource included in archive')
binary = app / 'TangWong'
require(b'--smoke-test' not in binary.read_bytes(), 'Test entry point in device release')
subprocess.run(['xcrun', 'lipo', str(binary), '-verify_arch', 'arm64'], check=True)
print('Validated iPhone archive', info['CFBundleShortVersionString'], 'build', info['CFBundleVersion'], info['DTSDKName'])
