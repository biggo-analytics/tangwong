using Microsoft.VisualBasic;
using Microsoft.VisualBasic.ApplicationServices;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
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
        readonly Diagnostics diagnostics = new Diagnostics();
        CoreWebView2 web;
        NotifyIcon bell;
        int lastCall = Environment.TickCount - 5000;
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
            Activated += (_, __) => { ActivatePage(); if (bell != null) bell.Visible = false; };
            FormClosed += (_, __) => { if (bell != null) bell.Dispose(); };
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
                web.Settings.UserAgent += " TangWongWindows/1 TwBuild/windows/" + Diagnostics.VersionName;
                web.Settings.AreHostObjectsAllowed = false;
                // The page may send the app one message, a call notice. Only our own house page is heard (see Called).
                web.Settings.IsWebMessageEnabled = true;
                web.Settings.AreDevToolsEnabled = false;
                web.Settings.AreBrowserAcceleratorKeysEnabled = false;
                web.Settings.IsPasswordAutosaveEnabled = false;
                web.IsMuted = probe;
                web.NavigationStarting += Navigate;
                web.WebMessageReceived += Called;
                web.NavigationCompleted += (sender, e) => {
                    loading = false;
                    if (e.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled) {
                        if (!e.IsSuccess && !probe) _ = diagnostics.Report(Failure.Navigation);
                        hint.Text = e.IsSuccess ? "" : "เชื่อมต่อไม่ได้ กดโหลดใหม่เพื่อลองอีกครั้ง";
                    }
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
                web.ProcessFailed += (sender, e) => {
                    if (!probe) _ = diagnostics.Report(Failure.Renderer);
                    hint.Text = "เว็บหยุดทำงาน กดโหลดใหม่เพื่อลองอีกครั้ง";
                    if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited) web = null;
                };
                web.Navigate(WebSite.Home);
                if (probe) await Smoke();
            } catch (Exception ex) {
                if (probe) { Console.Error.WriteLine(ex.GetType().Name); Close(); return; }
                _ = diagnostics.Report(Failure.Initialization);
                hint.Text = "เปิดเว็บไม่ได้ ตรวจการติดตั้ง Microsoft Edge WebView2";
            }
        }

        /// <summary>Someone calls or asks for you while the window may be behind others: say so on the taskbar and the screen.</summary>
        void Called(object sender, CoreWebView2WebMessageReceivedEventArgs e) {
            if (probe || !WebSite.House(e.Source)) return;
            var notice = CallNotice.Parse(e.WebMessageAsJson);
            if (notice == null) return;
            // looking at the window already: the page shows the call itself
            if (ActiveForm == this && WindowState != FormWindowState.Minimized) return;
            // a page that repeats itself cannot flood the screen
            if (unchecked(Environment.TickCount - lastCall) < 1000) return;
            lastCall = Environment.TickCount;
            if (notice.Urgent) Raise();
            Flash(notice.Urgent);
            Balloon(notice);
        }
        void Raise() {
            if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
            // Windows lets a window take the front only after the user acts; this is the best a program may do
            TopMost = true;
            TopMost = false;
            Activate();
        }
        void Flash(bool untilUsed) {
            var info = new FlashInfo {
                Size = (uint)Marshal.SizeOf(typeof(FlashInfo)), Window = Handle,
                Flags = untilUsed ? 3u | 12u : 3u, Count = untilUsed ? uint.MaxValue : 3, Timeout = 0
            };
            FlashWindowEx(ref info);
        }
        /// <summary>The system's own balloon, which Windows shows as a toast. It needs no app identity from the installer.</summary>
        void Balloon(CallNotice notice) {
            if (bell == null) {
                bell = new NotifyIcon { Icon = Icon, Text = "ตั้งวง" };
                bell.BalloonTipClicked += (_, __) => { Raise(); bell.Visible = false; };
                bell.BalloonTipClosed += (_, __) => bell.Visible = false;
            }
            bell.Visible = true;
            bell.ShowBalloonTip(10000, notice.Title, notice.Body, ToolTipIcon.None);
        }
        [StructLayout(LayoutKind.Sequential)]
        struct FlashInfo { public uint Size; public IntPtr Window; public uint Flags; public uint Count; public uint Timeout; }
        [DllImport("user32.dll")] static extern bool FlashWindowEx(ref FlashInfo info);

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
        async Task Smoke() {
            using (var request = Diagnostics.Request(Failure.Renderer)) {
                if (request.RequestUri.AbsoluteUri != WebSite.Home + "api/client-errors" ||
                    request.Headers.Contains("Cookie") ||
                    !(await request.Content.ReadAsStringAsync()).Contains("renderer_stopped"))
                    throw new InvalidOperationException();
            }
            var house = WebSite.Home + "h/abcde12345";
            if (!web.IsMuted || WebSite.Page("https://other.invalid/") || WebSite.Link(house + "?login=1") ||
                !WebSite.Link(house + "?meet=rm1") || !WebSite.Link(house + "?table=dum-2") ||
                !WebSite.Link(house + "?event=4") || WebSite.Link(house + "?event=0") ||
                !WebSite.Link(house + "?visit=046fc325-0734-4eb4-a020-b31050b14b2f") || WebSite.Link(house + "?visit=invalid") ||
                !WebSite.Link(house + "?task=1.12") || WebSite.Page(WebSite.Home + "api/me") ||
                WebSite.Code(WebSite.Callback + "?code=invalid") != null || WebSite.Destination("//other.invalid") ||
                CallNotice.Parse("{\"kind\":\"call\",\"who\":\"ต้น\",\"at\":1700000000000}")?.Title != "ต้น · โทรหาคุณ" ||
                CallNotice.Parse("{\"kind\":\"shell\",\"who\":\"ต้น\",\"at\":1}") != null ||
                CallNotice.Parse("{\"kind\":\"call\",\"who\":\"ต้น\",\"at\":1,\"url\":\"x\"}") != null ||
                CallNotice.Parse("{\"kind\":\"call\",\"who\":\"  \",\"at\":1}") != null)
                throw new InvalidOperationException();
            await Check("!!document.querySelector('.welcome-join') && navigator.userAgent.includes('TangWongWindows/1')");
            await web.ExecuteScriptAsync("window.addEventListener('tw:active',()=>window.testActive=true)");
            ActivatePage();
            await Check("window.testActive === true");
            web.Navigate(WebSite.Home + "privacy");
            await Check("!!document.querySelector('main.privacy h1')");
            web.GoBack();
            await Check("!!document.querySelector('.welcome-join')");
            Passed = web.IsMuted;
            Close();
        }
    }
}
