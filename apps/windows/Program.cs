using Microsoft.VisualBasic;
using Microsoft.VisualBasic.ApplicationServices;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace TangWong {
    internal sealed class Program : WindowsFormsApplicationBase {
        [STAThread] static int Main(string[] args) {
            Application.EnableVisualStyles();
            if (args.Length == 1 && args[0] == "--check-webview") {
                WebSite.Origin = WebSite.Probe;
                using (var test = new Window(true)) {
                    Application.Run(test);
                    return test.Passed ? 0 : 1;
                }
            }
            new Program().Run(args);
            return 0;
        }
        Program() {
            IsSingleInstance = true;
            StartupNextInstance += (_, e) => {
                if (e.CommandLine.Count == 1) ((Window)MainForm).Callback(e.CommandLine[0]);
                e.BringToForeground = true;
            };
        }
        protected override void OnCreateMainForm() => MainForm = new Window(false);
    }

    internal sealed class Window : Form {
        readonly WebView2 browser = new WebView2 { Dock = DockStyle.Fill, AllowExternalDrop = false };
        readonly ToolStrip bar = new ToolStrip { GripStyle = ToolStripGripStyle.Hidden, Padding = new Padding(6) };
        readonly ToolStripLabel hint = new ToolStripLabel();
        readonly bool probe;
        CoreWebView2 web;
        SignIn login;
        bool exchanging, loading, sleeping;
        string pending = WebSite.Home;
        internal bool Passed { get; private set; }

        internal Window(bool test) {
            probe = test;
            Text = "ตั้งวง · TangWong";
            Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            ClientSize = new Size(1120, 780);
            MinimumSize = new Size(420, 480);
            StartPosition = FormStartPosition.CenterScreen;
            AutoScaleMode = AutoScaleMode.Dpi;
            bar.Items.Add("หน้าหลัก", null, (_, __) => Home());
            bar.Items.Add("เปิดลิงก์", null, (_, __) => Link());
            bar.Items.Add("โหลดใหม่", null, (_, __) => Reload());
            bar.Items.Add(hint);
            Controls.Add(browser);
            Controls.Add(bar);
            Shown += async (_, __) => await Start();
            Activated += (_, __) => ActivatePage();
            Resize += async (_, __) => await ManageIdle();
            FormClosing += (_, e) => {
                if (!probe && e.CloseReason == CloseReason.UserClosing && !ConfirmLeave()) e.Cancel = true;
            };
        }

        string Current => browser.Source?.AbsoluteUri;
        bool ConfirmLeave() => !WebSite.House(Current) || MessageBox.Show(this, "การสนทนาและการแชร์จอจะหยุดลง ออกจากบ้านนี้ไหม",
            "ตั้งวง", MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) == DialogResult.Yes;
        void Go(string url) {
            if (web == null || !WebSite.Page(url) || exchanging || !ConfirmLeave()) return;
            login = null;
            web.Navigate(url);
        }
        void Home() => Go(WebSite.Home);
        void Reload() {
            if (web == null) { Application.Restart(); return; }
            Go(WebSite.Page(Current) && !loading && hint.Text.Length == 0 ? Current : pending);
        }
        void Link() {
            var url = Interaction.InputBox("วางลิงก์ชวน ข้อความ หรืองานจากตั้งวง ตรวจสอบผู้ส่งก่อนเปิด", "เปิดลิงก์บ้าน").Trim();
            if (WebSite.Link(url)) Go(url);
            else if (url.Length != 0) hint.Text = "ตรวจสอบลิงก์อีกครั้ง";
        }
        protected override bool ProcessCmdKey(ref Message msg, Keys key) {
            if (key == (Keys.Control | Keys.L)) Link();
            else if (key == (Keys.Control | Keys.R) || key == Keys.F5) Reload();
            else if (key == (Keys.Control | Keys.Shift | Keys.H)) Home();
            else return base.ProcessCmdKey(ref msg, key);
            return true;
        }

        async Task Start() {
            try {
                var data = Path.Combine(probe ? Path.GetTempPath() : Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    probe ? "TangWong-CI-" + Guid.NewGuid().ToString("N") : @"TangWong\Browser");
                var config = new CoreWebView2EnvironmentOptions(probe ? "--mute-audio" : null);
                var environment = await CoreWebView2Environment.CreateAsync(null, data, config);
                await browser.EnsureCoreWebView2Async(environment);
                web = browser.CoreWebView2;
                web.Settings.UserAgent += " TangWongWindows/1";
                web.Settings.AreHostObjectsAllowed = false;
                web.Settings.IsWebMessageEnabled = false;
                web.Settings.AreDevToolsEnabled = false;
                web.Settings.AreBrowserAcceleratorKeysEnabled = false;
                web.Settings.IsPasswordAutosaveEnabled = false;
                web.IsMuted = probe;
                web.NavigationStarting += Navigate;
                web.NavigationCompleted += (_, e) => {
                    loading = false;
                    if (e.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled)
                        hint.Text = e.IsSuccess ? "" : "เชื่อมต่อไม่ได้ กดโหลดใหม่เพื่อลองอีกครั้ง";
                };
                web.NewWindowRequested += (_, e) => {
                    e.Handled = true;
                    if (!probe && e.IsUserInitiated) {
                        if (WebSite.Page(e.Uri)) BeginInvoke((Action)(() => Go(e.Uri)));
                        else if (WebSite.External(e.Uri)) External(e.Uri);
                    }
                };
                web.PermissionRequested += (_, e) => {
                    if (probe || !WebSite.House(Current) || !WebSite.Owned(e.Uri) ||
                        (e.PermissionKind != CoreWebView2PermissionKind.Microphone &&
                         e.PermissionKind != CoreWebView2PermissionKind.Camera &&
                         e.PermissionKind != CoreWebView2PermissionKind.ClipboardRead))
                        e.State = CoreWebView2PermissionState.Deny;
                    // Leave allowed kinds to the runtime's own permission prompt.
                };
                web.DownloadStarting += (_, e) => {
                    e.Cancel = probe || !WebSite.House(Current) || !(WebSite.Attachment(e.DownloadOperation.Uri) ||
                        e.DownloadOperation.Uri.StartsWith("blob:" + WebSite.Home, StringComparison.Ordinal));
                };
                web.ProcessFailed += (_, e) => {
                    hint.Text = "เว็บหยุดทำงาน กดโหลดใหม่เพื่อลองอีกครั้ง";
                    if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited) web = null;
                };
                web.Navigate(WebSite.Home);
                if (probe) await Smoke();
            } catch (Exception ex) {
                if (probe) { Console.Error.WriteLine(ex.GetType().Name); Close(); return; }
                hint.Text = "เปิดเว็บไม่ได้ ตรวจการติดตั้ง Microsoft Edge WebView2";
            }
        }

        void External(string url) {
            try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); }
            catch { hint.Text = "เปิดเบราว์เซอร์ไม่ได้"; }
        }
        void Navigate(object sender, CoreWebView2NavigationStartingEventArgs e) {
            if (WebSite.Page(e.Uri) || (WebSite.House(Current) && WebSite.Attachment(e.Uri))) {
                if (WebSite.Page(e.Uri)) { pending = e.Uri; loading = true; hint.Text = "กำลังเปิด…"; }
                return;
            }
            e.Cancel = true;
            if (probe || !e.IsUserInitiated || e.IsRedirected) return;
            if (WebSite.Login(e.Uri, out var provider, out var next)) BeginLogin(provider, next);
            else if (WebSite.External(e.Uri)) External(e.Uri);
        }
        async void BeginLogin(string provider, string next) {
            if (exchanging) return;
            var flow = new SignIn(web);
            login = flow;
            try {
                var url = await flow.Start(provider, next);
                if (login == flow && !IsDisposed) External(url);
            } catch { if (login == flow) { login = null; hint.Text = "เริ่มเข้าสู่ระบบไม่ได้"; } }
        }
        internal async void Callback(string raw) {
            var code = WebSite.Code(raw);
            if (login == null || exchanging || code == null || web == null) return;
            var flow = login;
            exchanging = true;
            login = null;
            try {
                var url = await flow.Finish(code);
                if (!IsDisposed) web.Navigate(url);
            } catch { hint.Text = "เข้าสู่ระบบไม่สำเร็จ ลองอีกครั้ง"; }
            finally { exchanging = false; }
        }
        async void ActivatePage() {
            if (web == null || WindowState == FormWindowState.Minimized) return;
            try {
                if (sleeping) { web.Resume(); sleeping = false; }
                if (WebSite.Page(Current) && !loading) await web.ExecuteScriptAsync("window.dispatchEvent(new Event('tw:active'))");
            } catch { hint.Text = "กดโหลดใหม่เพื่อลองอีกครั้ง"; }
        }
        async Task ManageIdle() {
            if (web == null) return;
            if (WindowState != FormWindowState.Minimized) { browser.Visible = true; ActivatePage(); return; }
            if (Current != WebSite.Home || login != null || exchanging || loading || web.IsDocumentPlayingAudio) return;
            try {
                browser.Visible = false;
                sleeping = await web.TrySuspendAsync();
                if (WindowState != FormWindowState.Minimized) { browser.Visible = true; ActivatePage(); }
            } catch { browser.Visible = true; }
        }
        async Task Check(string js) {
            for (int n = 0; n < 120; n++) {
                if (!loading && await web.ExecuteScriptAsync(js) == "true") return;
                await Task.Delay(250);
            }
            throw new TimeoutException();
        }
        async Task CaptureWelcome(string name) {
            if (!probe || !web.IsMuted || Current != WebSite.Home) throw new InvalidOperationException();
            await Check("document.fonts.status==='loaded' && !!document.querySelector('.welcome-join') && !document.querySelector('.home') && document.querySelector('.welcome-garden')?.naturalWidth>0");
            var folder = Path.Combine(Environment.GetEnvironmentVariable("RUNNER_TEMP"), "native-proof");
            Directory.CreateDirectory(folder);
            using (var file = File.Create(Path.Combine(folder,"windows-" + name + ".png"))) {
                await web.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, file);
            }
        }
        async Task Smoke() {
            var house = WebSite.Home + "h/abcde12345";
            if (!web.IsMuted || WebSite.Page("https://other.invalid/") || WebSite.Link(house + "?login=1") ||
                !WebSite.Link(house + "?task=1.12") || WebSite.Page(WebSite.Home + "api/me") ||
                WebSite.Code(WebSite.Callback + "?code=invalid") != null || WebSite.Destination("//other.invalid"))
                throw new InvalidOperationException();
            await Check("!!document.querySelector('.welcome-join') && navigator.userAgent.includes('TangWongWindows/1')");
            await CaptureWelcome("welcome");
            await Check(@"(() => {
const root = document.querySelector('main.welcome');
const button = root?.querySelector('.welcome-actions button');
const seen = el => {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  const hit = document.elementFromPoint(r.x + r.width/2, r.y + r.height/2);
  return r.width > 30 && r.height > 20 && el.contains(hit);
};
if (!root || !button || !innerWidth || innerHeight < 200 || Math.abs(root.clientHeight - (visualViewport?.height || innerHeight)) > 2 || root.scrollWidth > root.clientWidth + 1 || document.querySelector('#downloads') || !document.querySelector('.welcome-garden')?.naturalWidth) return false;
button.scrollIntoView({block:'center', behavior:'instant'});
if (!seen(button)) return false;
button.click();
return true;
})()");
            await Check(@"(() => {
const field=document.querySelector('.welcome-join input[autocomplete=nickname]');
if (!field) return false;
const r=field.getBoundingClientRect();
if (!r.width || !r.height || document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)!==field) return false;
field.value='TW-DRAFT';
field.dispatchEvent(new Event('input',{bubbles:true}));
field.blur();
return true;
})()");
            await web.ExecuteScriptAsync("window.addEventListener('tw:active',()=>window.testActive=true)");
            ActivatePage();
            await Check("window.testActive === true");
            await Check(@"document.querySelector('.welcome-join input[autocomplete=nickname]')?.value==='TW-DRAFT'");
            await Check(@"(() => {
const el=document.querySelector('.welcome-join button[type=submit]');
if (!el || el.disabled) return false;
el.scrollIntoView({block:'center',behavior:'instant'});
const r=el.getBoundingClientRect();
return r.width>30 && r.height>20 && el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
})()");
            await CaptureWelcome("profile");
            ClientSize = new Size(440, 540);
            await Check("innerWidth < 500 && innerHeight > 300");
            await Check(@"(() => {
const root = document.querySelector('main.welcome');
const button = root?.querySelector('.welcome-actions button');
const seen = el => {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  const hit = document.elementFromPoint(r.x + r.width/2, r.y + r.height/2);
  return r.width > 30 && r.height > 20 && el.contains(hit);
};
if (!root || !button || !innerWidth || innerHeight < 200 || Math.abs(root.clientHeight - (visualViewport?.height || innerHeight)) > 2 || root.scrollWidth > root.clientWidth + 1 || document.querySelector('#downloads') || !document.querySelector('.welcome-garden')?.naturalWidth) return false;
button.scrollIntoView({block:'center', behavior:'instant'});
if (!seen(button)) return false;
button.click();
return true;
})()");
            await Check(@"document.querySelector('.welcome-join input[autocomplete=nickname]')?.value==='TW-DRAFT'");
            await Check(@"(() => {
const el=document.querySelector('.welcome-join button[type=submit]');
if (!el || el.disabled) return false;
el.scrollIntoView({block:'center',behavior:'instant'});
const r=el.getBoundingClientRect();
return r.width>30 && r.height>20 && el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
})()");
            await CaptureWelcome("narrow");
            ClientSize = new Size(1120, 780);
            await Check("innerWidth > 800");
            web.Navigate(WebSite.Home + "privacy");
            await Check("!!document.querySelector('main.privacy h1')");
            web.GoBack();
            await Check("!!document.querySelector('.welcome-join')");
            Passed = web.IsMuted;
            Close();
        }
    }
}
