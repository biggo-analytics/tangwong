using System;
using System.Collections.Generic;
using System.Net.Http;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

namespace TangWong {
    internal enum Failure { Navigation, Renderer, Initialization }

    // The window owns a single budget across WebView recreation. No page URLs or exception text.
    internal sealed class Diagnostics {
        static readonly Version version = typeof(Diagnostics).Assembly.GetName().Version;
        internal static string VersionName => version.ToString(3);
        readonly HashSet<Failure> sent = new HashSet<Failure>();
        bool paused;

        internal static HttpRequestMessage Request(Failure failure) {
            string code;
            switch (failure) {
                case Failure.Navigation: code = "navigation_failed"; break;
                case Failure.Renderer: code = "renderer_stopped"; break;
                case Failure.Initialization: code = "initialization_failed"; break;
                default: throw new ArgumentOutOfRangeException(nameof(failure));
            }
            var body = new JavaScriptSerializer().Serialize(new {
                platform = "windows", source = "webview", code,
                app_version = VersionName, build = version.Revision.ToString()
            });
            var request = new HttpRequestMessage(HttpMethod.Post, WebSite.Home + "api/client-errors");
            request.Headers.Add("Origin", WebSite.Origin);
            request.Content = new StringContent(body, Encoding.UTF8, "application/json");
            return request;
        }

        internal async Task Report(Failure failure) {
            if (paused || sent.Count >= 3 || !sent.Add(failure)) return;
            try {
                using (var http = new HttpClient(new HttpClientHandler {
                    UseCookies = false, AllowAutoRedirect = false, UseDefaultCredentials = false
                }) { Timeout = TimeSpan.FromSeconds(4) })
                using (var request = Request(failure))
                using (var result = await http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead)) {
                    if ((int)result.StatusCode != 204) paused = true;
                }
            } catch (Exception) { /* Diagnostics must never interrupt navigation or trigger retries. */ }
        }
    }
}
