#!/bin/bash
# This script is only for an ephemeral GitHub-hosted worker. Do not attach to a developer's phone.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted ]] || exit 2
if [[ -n "$PREVIEW_PR" ]]; then
  [[ "$PREVIEW_PR" =~ ^[0-9]+$ ]]
  curl --fail --silent --show-error --retry 14 --retry-delay 8 --retry-all-errors --max-time 10 \
    "https://pr-$PREVIEW_PR-tangwong.biggo-analytics-tech.workers.dev/api/health" | jq -e '.ok == true'
fi
test -c /dev/kvm
if [[ ! -w /dev/kvm ]]; then sudo chown "$(id -u)" /dev/kvm; fi
export ANDROID_SERIAL=emulator-5554
export ANDROID_USER_HOME="$RUNNER_TEMP/android-user"
export ANDROID_AVD_HOME="$ANDROID_USER_HOME/avd"
mkdir -p "$ANDROID_AVD_HOME"
echo no | "$ANDROID_HOME/cmdline-tools/latest/bin/avdmanager" create avd --name tangwong \
  --path "$ANDROID_AVD_HOME/tangwong.avd" \
  --package 'system-images;android-35;google_apis;x86_64' --device pixel_6
test -s "$ANDROID_AVD_HOME/tangwong.avd/config.ini"
# Some command-line tools place the AVD index under XDG_CONFIG_HOME, unlike the emulator.
if [[ ! -s "$ANDROID_AVD_HOME/tangwong.ini" ]]; then
  printf 'avd.ini.encoding=UTF-8\npath=%s\ntarget=android-35\n' "$ANDROID_AVD_HOME/tangwong.avd" > "$ANDROID_AVD_HOME/tangwong.ini"
fi
emulator -list-avds | grep -Fx tangwong
adb start-server
emulator -avd tangwong -port 5554 -no-window -no-audio -no-boot-anim -no-snapshot \
  -camera-back none -camera-front none -gpu swiftshader_indirect -cores 2 -memory 3072 \
  >"$RUNNER_TEMP/emulator.log" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
for ((i=0;i<150;i++)); do
  if ! kill -0 "$pid" 2>/dev/null; then tail -40 "$RUNNER_TEMP/emulator.log"; exit 1; fi
  if [[ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" == 1 ]]; then break; fi
  sleep 2
done
[[ "$(adb shell getprop sys.boot_completed | tr -d '\r')" == 1 ]]
adb shell input keyevent KEYCODE_WAKEUP
adb shell wm dismiss-keyguard
adb shell wm size 1080x1920
adb shell settings put system screen_off_timeout 900000
for ((attempt=0;attempt<40;attempt++)); do
  if adb shell dumpsys connectivity | grep -F 'VALIDATED' >/dev/null && adb shell getprop init.svc.bootanim | grep -F 'stopped' >/dev/null; then break; fi
  sleep 2
done
adb shell input keyevent KEYCODE_WAKEUP
adb shell wm dismiss-keyguard
adb install "$RUNNER_TEMP/TangWong.apk"
pkg=dev.biggoanalytics.tangwong
inspect_version() {
  local code=$1
  adb shell dumpsys package "$pkg" | tr -d '\r' > "$RUNNER_TEMP/$code.pkg"
  grep -F "versionCode=$code minSdk=26 targetSdk=36" "$RUNNER_TEMP/$code.pkg"
  grep -F 'firstInstallTime=' "$RUNNER_TEMP/$code.pkg" > "$RUNNER_TEMP/$code.origin"
  adb shell pm list packages -U "$pkg" | tr -d '\r' | grep -F "package:$pkg uid:" >> "$RUNNER_TEMP/$code.origin"
  adb shell am start -W -n "$pkg/.MainActivity" | grep -F 'Status: ok'
  sleep 3
  adb shell pidof "$pkg"
}
public_screen() {
python3 - <<'PY'
import re,subprocess,time,xml.etree.ElementTree as ET

def adb(*args):
    return subprocess.check_output(['adb','shell',*args],text=True,timeout=24)
def view():
    try:
        adb('uiautomator','dump','/sdcard/tw.xml')
        return list(ET.fromstring(adb('cat','/sdcard/tw.xml')).iter('node'))
    except (ET.ParseError,subprocess.SubprocessError) as e:
        print('Window tree unavailable:', type(e).__name__)
        return []
def label(node):
    return node.get('text','')+' '+node.get('content-desc','')
def center(n):
    limits=[int(num) for num in re.findall(r'-?\d+',n.get('bounds',''))]
    if len(limits)!=4:return None
    x,y,r,b=limits
    if 0<=x<r<=1080 and 110<=y<b<=1920 and b-y>16 and r-x>20:
        return (str((x+r)//2),str((y+b)//2))
    return None
def target(nodes,pat):
    return next((center(n) for n in nodes if re.search(pat,label(n),re.I) and center(n)),None)

start=None
for attempt in range(9):
    time.sleep(2)
    nodes=view()
    if any(re.search('just a moment|verify you are human|cloudflare|checking your browser|กำลังตรวจสอบ|ยืนยันว่าคุณเป็นมนุษย์',label(n),re.I) for n in nodes):
        print('Hosted runner received a site verification challenge. Did not interact with the challenge.')
        break
    start=target(nodes,r'เริ่มใช้งานฟรี|start for free')
    if start:break
print('Node count:',len(nodes),'Native toolbar:',bool(target(nodes,'หน้าหลัก|โหลดใหม่')),'Offline panel:',bool(target(nodes,'เปิดตั้งวงไม่ได้|ลองอีกครั้ง')))
print('Found a visible start control:',bool(start),'WebView nodes:',sum(n.get('class')=='android.webkit.WebView' for n in nodes))
assert not start or all(n.get('package')=='dev.biggoanalytics.tangwong' for n in nodes if center(n) and re.search('เริ่มใช้งานฟรี|start for free',label(n),re.I))
if start:
    adb('input','tap',*start)
    for attempt in range(5):
        time.sleep(2)
        nodes=view()
        field=next((center(n) for n in nodes if n.get('class')=='android.widget.EditText' and center(n)),None)
        if field and target(nodes,'คุณชื่ออะไร|ชื่อที่เพื่อนเรียก|nickname|what is your name'):break
    assert field and target(nodes,'คุณชื่ออะไร|ชื่อที่เพื่อนเรียก|nickname|what is your name'), 'No visible profile field after tapping Start'
    adb('input','tap',*field)
    assert any(n.get('class')=='android.widget.EditText' and n.get('focused')=='true' for n in view()),'Nickname field did not take focus'
    print('Nickname field is visible and takes focus; no data submitted.')
else:
    raise SystemExit('Public landing page could not be verified on this runner.')
PY
}
inspect_version 1
old=0
public_screen || old=$?
adb shell am force-stop "$pkg"
adb install -r "$RUNNER_TEMP/Next.apk"
inspect_version 2
cmp "$RUNNER_TEMP/1.origin" "$RUNNER_TEMP/2.origin"
echo "Confirmed signed public APK in-place update with unchanged uid and first install time"
new=0
public_screen || new=$?
echo "Welcome verification exit codes: 0.1.0=$old 0.1.1=$new"
test "$old" = 0 && test "$new" = 0
